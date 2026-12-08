#!/usr/bin/env node
/**
 * AI2 eval (REQ item 287): score the plan prompt on the plan cases (cases.json) over the showcase week
 * (fixture-context.json, built by build-context.mjs).
 *
 *   node scripts/ai-eval/plan/run.mjs --emit <dir> [--only a,b]     one <id>.prompt.txt per case (for agents / an outside model)
 *   node scripts/ai-eval/plan/run.mjs --score <dir> [--only a,b]    read <id>.answer.txt (the raw answer) and score it
 *   node scripts/ai-eval/plan/run.mjs --apply <dir> --dept <id> --as <sadran id> [--container <c>]
 *        run each answered plan on the disposable stack: dry run → apply → undo → the week equals the week before
 *
 * Owner 2026-12-08: the cases run on Claude Haiku agents first (each answers the prompt file into the answer file),
 * then once on the Google model (a --model mode comes with the edge function). Scored by EFFECT — what would change
 * (a car per ride, hours, a merge, a person added, …) — so two moves and one swap with the same result both pass;
 * "form" says whether the plan used the same ops as expected (swaps and merges preferred). Results go to the dir.
 */
import { execFileSync } from "node:child_process";
import { mkdirSync, readFileSync, writeFileSync, existsSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

import { normalizePlan, parsePlanAnswer, planPromptText, resolvePlanSteps, PLAN_PROMPT_VERSION } from "../../../supabase/functions/_shared/askPlan.ts";

const here = dirname(fileURLToPath(import.meta.url));
const arg = (name) => { const i = process.argv.indexOf(`--${name}`); return i >= 0 ? process.argv[i + 1] : null; };
const { context } = JSON.parse(readFileSync(join(here, "fixture-context.json"), "utf8"));
const only = arg("only")?.split(",");
const cases = JSON.parse(readFileSync(join(here, "cases.json"), "utf8")).cases.filter((c) => !only || only.includes(c.id));

// ------------------------------------------------------------ descriptors (cases) → refs

const personRef = (name) => context.people.find((p) => p.name === name)?.ref;
function resolve(value) {
  if (typeof value !== "string") return value;
  const [kind, rest] = [value.slice(0, value.indexOf(":")), value.slice(value.indexOf(":") + 1)];
  if (kind === "p") return personRef(rest) ?? `?${value}`;
  if (kind === "car") return context.cars.find((c) => c.name.includes(rest))?.ref ?? `?${value}`;
  if (kind === "ride" || kind === "req") {
    const [name, day, time] = rest.split("@");
    const who = personRef(name);
    if (kind === "ride") {
      const rides = context.rides.filter((r) => r.day === day && r.requests.some((q) => q.requester === who) && (!time || r.start === time));
      return rides.length === 1 ? rides[0].ref : `?${value}(${rides.length})`;
    }
    const reqs = new Set([
      ...context.rides.filter((r) => r.day === day && (!time || r.start === time)).flatMap((r) => r.requests.filter((q) => q.requester === who).map((q) => q.ref)),
      ...context.waiting.filter((q) => q.day === day && q.requester === who && (!time || q.start === time)).map((q) => q.ref),
    ]);
    return reqs.size === 1 ? [...reqs][0] : `?${value}(${reqs.size})`;
  }
  return value;
}
const resolveStep = (step) => Object.fromEntries(Object.entries(step).map(([k, v]) => [k, Array.isArray(v) ? v.map(resolve) : resolve(v)]));

// ------------------------------------------------------------ effects

const rideByRef = new Map(context.rides.map((r) => [r.ref, r]));
function effects(steps) {
  const out = new Set();
  for (const s of steps) {
    switch (s.op) {
      case "swap_cars":
        for (const r of context.rides) {
          if (r.day !== s.day || (r.car !== s.car_a && r.car !== s.car_b)) continue;
          if (s.from && r.start < s.from) continue;
          if (s.until && r.start >= s.until) continue;
          out.add(`car ${r.ref}=${r.car === s.car_a ? s.car_b : s.car_a}`);
        }
        break;
      case "move_ride": {
        const r = rideByRef.get(s.ride);
        if (s.car) out.add(`car ${s.ride}=${s.car}`);
        if (s.start || s.end) out.add(`hours ${s.ride}=${s.start ?? r?.start}-${s.end ?? r?.end}`);
        break;
      }
      case "edit_request":
        if (s.start) out.add(`request ${s.request} start=${s.start}`);
        if (s.end) out.add(`request ${s.request} end=${s.end}`);
        if (s.trip_type) out.add(`request ${s.request} trip=${s.trip_type}`);
        break;
      case "merge": out.add(`merge ${s.request}>${s.into} ${s.legs ?? "both"}`); break;
      case "unmerge": out.add(`unmerge ${s.request}<${s.ride}`); break;
      case "add_people": for (const p of s.people) out.add(`add ${p}>${s.ride} ${s.legs ?? "both"}`); break;
      case "remove_person": out.add(`remove ${s.person}<${s.ride}`); break;
      case "set_driver": out.add(`driver ${s.ride}=${s.person}`); break;
      case "place_waiting":
        out.add(`place ${s.request}>${s.car}`);
        if (s.start || s.end) out.add(`place-hours ${s.request}=${s.start ?? ""}-${s.end ?? ""}`);
        break;
      case "car_move": out.add(`carmove ${s.car} ${s.day} ${s.at}>${s.to}`); break;
      default: out.add(`? ${s.op}`);
    }
  }
  return out;
}
const sameSet = (a, b) => a.size === b.size && [...a].every((x) => b.has(x));
const ops = (steps) => steps.map((s) => s.op).sort().join(",");


// The whole week as a checksum: rides (car, hours, status, driver, links, named passengers), requests, live proposals.
const SHAPE_SQL = `select md5(coalesce((select string_agg(concat_ws('|', r.id, r.car_id, r.starts_at, r.ends_at, r.status, r.driver_id, r.needs_driver,
  (select string_agg(concat(rr.request_id, rr.role, rr.leg), ',' order by rr.request_id, rr.leg) from ride_requests rr where rr.ride_id = r.id),
  (select string_agg(coalesce(rp.person_id::text, rp.display_name), ',' order by rp.id) from ride_passengers rp where rp.ride_id = r.id)), ';' order by r.id)
  from rides r where r.department_id = ':dept' and r.week_start = ':week' and r.status <> 'cancelled'), '')
  || coalesce((select string_agg(concat_ws('|', q.id, q.status, q.depart_at, q.return_at, q.trip_type), ';' order by q.id) from requests q
      where q.department_id = ':dept' and q.week_start = ':week'), '')
  || coalesce((select string_agg(concat(c.request_id, c.profile_id), ';' order by c.request_id, c.profile_id) from request_companions c
      join requests q on q.id = c.request_id where q.department_id = ':dept' and q.week_start = ':week'), '')
  || coalesce((select string_agg(concat(p.id, p.status), ';' order by p.id) from proposals p
      where p.department_id = ':dept' and p.week_start = ':week' and p.status::text not in ('withdrawn', 'discarded')), ''));`;

// ------------------------------------------------------------ modes

const emitDir = arg("emit");
const scoreDir = arg("score");
if (emitDir) {
  mkdirSync(emitDir, { recursive: true });
  for (const c of cases) writeFileSync(join(emitDir, `${c.id}.prompt.txt`), planPromptText(context, [c.text]));
  console.log(`${cases.length} prompts in ${emitDir} (prompt ${PLAN_PROMPT_VERSION})`);
} else if (scoreDir) {
  const rows = [];
  for (const c of cases) {
    const file = join(scoreDir, `${c.id}.answer.txt`);
    if (!existsSync(file)) { rows.push({ id: c.id, ok: false, why: "no answer" }); continue; }
    let plan, flags;
    try {
      ({ plan, flags } = normalizePlan(parsePlanAnswer(readFileSync(file, "utf8")), context));
    } catch (error) {
      rows.push({ id: c.id, ok: false, why: `unreadable: ${error.message}` });
      continue;
    }
    if (c.expect === "unclear") {
      rows.push({ id: c.id, ok: plan.intent === "unclear", form: true, why: plan.intent === "unclear" ? "" : `planned ${ops(plan.steps)}`, flags });
      continue;
    }
    const alternatives = (c.any_of ?? [c.expect]).map((steps) => steps.map(resolveStep));
    const bad = alternatives.flat().flatMap((s) => Object.values(s).flat().filter((v) => typeof v === "string" && v.startsWith("?")));
    if (bad.length) { rows.push({ id: c.id, ok: false, why: `case refs do not resolve: ${bad.join(" ")}` }); continue; }
    const got = effects(plan.steps);
    const match = alternatives.find((steps) => sameSet(effects(steps), got));
    rows.push({
      id: c.id, ok: plan.intent === "plan" && !!match, form: !!match && ops(match) === ops(plan.steps),
      why: match ? "" : `got [${[...got].join("; ")}] want [${[...effects(alternatives[0])].join("; ")}]${plan.intent !== "plan" ? ` (intent ${plan.intent}: ${plan.note ?? ""})` : ""}`,
      flags,
    });
  }
  const passed = rows.filter((r) => r.ok).length;
  const formOk = rows.filter((r) => r.ok && r.form).length;
  for (const r of rows) console.log(`${r.ok ? (r.form ? "PASS" : "pass") : "FAIL"} ${r.id}${r.why ? `  ${r.why}` : ""}${r.flags?.length ? `  flags=${r.flags.join(",")}` : ""}`);
  console.log(`\n${passed}/${rows.length} right effect; ${formOk} also in the preferred form (PASS); prompt ${PLAN_PROMPT_VERSION}`);
  writeFileSync(join(scoreDir, "score.json"), JSON.stringify({ prompt: PLAN_PROMPT_VERSION, passed, formOk, total: rows.length, rows }, null, 1));
} else if (arg("apply")) {
  // Owner 2026-12-08: "make sure undo undoes it". Each answered plan runs on the fixture week of the disposable stack as
  // the showcase Sadran (opted in), through the server: dry run → apply → undo, and the week must then equal the week
  // before (a checksum of every ride, link, passenger, request and live proposal). Never the owner's stack.
  const dir = arg("apply");
  const container = arg("container") ?? "supabase_db_carshare-sqltest";
  const dept = arg("dept");
  const week = context.week[0].date;
  const sadran = arg("as");
  if (!dept || !sadran || container.includes("carshare-nevo")) { console.error("--dept <id> --as <sadran profile id> on a disposable stack"); process.exit(2); }
  const { refs } = JSON.parse(readFileSync(join(here, "fixture-context.json"), "utf8"));
  const psql = (sql, asSadran = false) => execFileSync("docker", ["exec", "-i", container, "psql", "-U", "postgres", "-At", "-v", "ON_ERROR_STOP=1"], {
    encoding: "utf8",
    input: asSadran
      ? `begin;\nset local role authenticated;\nselect set_config('request.jwt.claims', '{"sub":"${sadran}","role":"authenticated"}', true) is null;\n`
        + `select set_config('request.headers', '{"x-app-surface":"board"}', true) is null;\n${sql};\ncommit;\n`
      : sql,
  }).trim().split("\n").filter((l) => !["f", "BEGIN", "COMMIT", "SET"].includes(l)).join("\n");
  const shape = () => psql(SHAPE_SQL.replaceAll(":dept", dept).replaceAll(":week", week));
  const q = (s) => `'${s.replaceAll("'", "''")}'`;
  const rows = [];
  for (const c of cases) {
    const file = join(dir, `${c.id}.answer.txt`);
    if (!existsSync(file) || c.expect === "unclear") continue;
    const { plan } = normalizePlan(parsePlanAnswer(readFileSync(file, "utf8")), context);
    if (plan.intent !== "plan") { rows.push({ id: c.id, ok: false, why: "no plan" }); continue; }
    const steps = JSON.stringify(resolvePlanSteps(plan.steps, refs, context));
    const before = shape();
    const call = (apply, fp) => JSON.parse(psql(`select ask_plan_run(${q(dept)}, ${q(week)}, ${q(steps)}::jsonb, ${apply}, ${fp ? q(fp) : "null"}, null, '{}', ${q(c.text)}, 'plan')::text`, true));
    let dry, applied, undone, after;
    try {
      dry = call(false);
      if (dry.status !== "checked") {
        rows.push({ id: c.id, ok: true, applied: false, why: `refused by the server: ${dry.steps.filter((s) => !s.ok).map((s) => `${s.op} ${s.error}`).join("; ")}` });
        if (shape() !== before) rows.push({ id: c.id, ok: false, why: "a refused dry run changed the week" });
        continue;
      }
      applied = call(true, dry.fingerprint);
      const changed = shape() !== before;
      undone = JSON.parse(psql(`select ask_plan_undo(${q(applied.plan_id)})::text`, true));
      after = shape();
      rows.push({ id: c.id, ok: applied.status === "applied" && changed && after === before, applied: true,
        why: applied.status !== "applied" ? `apply ${applied.status}` : !changed ? "apply changed nothing" : after !== before ? "UNDO DID NOT RESTORE THE WEEK" : "" });
    } catch (error) {
      rows.push({ id: c.id, ok: false, why: `error: ${String(error.stderr ?? error.message).split("\n").find((l) => l.includes("ERROR")) ?? error.message}` });
      if (shape() !== before) { console.error(`STOP: ${c.id} left the week changed`); break; }
    }
  }
  for (const r of rows) console.log(`${r.ok ? (r.applied ? "UNDO-OK" : "refused") : "FAIL"} ${r.id}${r.why ? `  ${r.why}` : ""}`);
  const restored = rows.filter((r) => r.ok && r.applied).length;
  console.log(`\n${restored} applied and undone back to the same week; ${rows.filter((r) => r.ok && !r.applied).length} refused by the server (nothing changed); ${rows.filter((r) => !r.ok).length} failed`);
  writeFileSync(join(dir, "apply-undo.json"), JSON.stringify({ prompt: PLAN_PROMPT_VERSION, rows }, null, 1));
} else {
  console.error("--emit <dir>, --score <dir> or --apply <dir> --dept <id> --as <sadran>");
  process.exit(2);
}
