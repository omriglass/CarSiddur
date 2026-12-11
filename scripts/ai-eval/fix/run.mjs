#!/usr/bin/env node
/**
 * AI3 eval (REQ item 288 f): ask the `ask-fix` edge function each case of cases.json on the AI3 showcase week and score
 * what comes back by EFFECT, through the server's own dry run (nothing is saved). Owner 2026-12-10: the evals decide
 * whether the lite model is enough or the stronger (20 calls a day) models are needed.
 *
 *   node --experimental-strip-types scripts/ai-eval/fix/run.mjs --api <url> --anon <key> --dept <id> --week <date>
 *        --email <sadran> --password <pw> --out <dir> [--label <model name>] [--only a,b]
 *
 * The model is whatever the served function uses (`ASK_FIX_MODEL` / `ASK_FIX_FALLBACK_MODEL` in its env file;
 * `openrouter:<model id>` with `OPENROUTER_API_KEY` runs on OpenRouter). Each case
 * costs 1–4 model calls of that model's daily quota — count before running (memory: ai-eval-quota). A disposable stack
 * only: the week must be the showcase week (`qa:showcase --data scripts/qa/ai3-crowded-data.json`, then autofill).
 */
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { createClient } from "@supabase/supabase-js";

import { buildPlanContext, resolvePlanSteps } from "../../../supabase/functions/_shared/askPlan.ts";
import { normalizeFix } from "../../../supabase/functions/_shared/askFix.ts";

const here = dirname(fileURLToPath(import.meta.url));
const arg = (name) => { const i = process.argv.indexOf(`--${name}`); return i >= 0 ? process.argv[i + 1] : null; };
const need = (name) => arg(name) ?? (console.error(`--${name} is required`), process.exit(2));
const api = need("api"); const anon = need("anon"); const dept = need("dept"); const week = need("week");
const out = need("out"); const label = arg("label") ?? "model";
const only = arg("only")?.split(",");
const cases = JSON.parse(readFileSync(join(here, "cases.json"), "utf8")).cases.filter((c) => !only || only.includes(c.id));

const client = createClient(api, anon, { auth: { persistSession: false } });
const { data: session, error: signInError } = await client.auth.signInWithPassword({ email: need("email"), password: need("password") });
if (signInError) throw signInError;
const token = session.session.access_token;

/** The checked day (d2 = the week's Tuesday) as a date. */
const dayDate = (raw, day) => raw.days[Number(day.slice(1))]?.date;
const jerusalemDate = (iso) => new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Jerusalem" }).format(new Date(iso));

function check(spec, raw, result) {
  if (!result || result.status !== "checked") return false;
  const idOf = (name) => raw.members.find((m) => m.name === name)?.id;
  const date = dayDate(raw, spec.day ?? "d2");
  if (spec.waiting_down) return result.waiting_after < result.waiting_before;
  if (spec.serve) {
    const wanted = new Set(spec.serve.map(idOf));
    const ids = (raw.waiting ?? []).filter((q) => wanted.has(q.requester_id) && q.depart_at && jerusalemDate(q.depart_at) === date).map((q) => q.id);
    return ids.some((id) => (result.served_gained ?? []).includes(id));
  }
  // the day's rides after the plan: the ones it changed, the rest as they were
  const changed = new Map((result.changes ?? []).map((c) => [c.ride_id, c.after]));
  const after = (raw.rides ?? []).filter((r) => jerusalemDate(r.starts_at) === date && r.status !== "cancelled")
    .map((r) => (changed.has(r.id) ? changed.get(r.id) : { car_id: r.car_id, people: (r.people ?? []).map((p) => p.person_id), status: r.status }))
    .concat([...changed.entries()].filter(([id, v]) => v && !(raw.rides ?? []).some((r) => r.id === id)).map(([, v]) => v))
    .filter((r) => r && r.status !== "cancelled");
  if (spec.apart) {
    const [a, b] = spec.apart.map(idOf);
    return !after.some((r) => r.people.includes(a) && r.people.includes(b));
  }
  if (spec.off_car) {
    const person = idOf(spec.off_car[0]);
    const car = raw.cars.find((c) => c.name.includes(spec.off_car[1]))?.id;
    const before = (raw.rides ?? []).filter((r) => jerusalemDate(r.starts_at) === date && r.car_id === car && (r.people ?? []).some((p) => p.person_id === person));
    return before.length > 0 && before.every((r) => !changed.has(r.id) || !changed.get(r.id) || changed.get(r.id).car_id !== car);
  }
  return false;
}

mkdirSync(out, { recursive: true });
const results = [];
for (const c of cases) {
  const started = Date.now();
  const res = await fetch(`${api}/functions/v1/ask-fix`, {
    method: "POST",
    headers: { Authorization: `Bearer ${token}`, apikey: anon, "Content-Type": "application/json" },
    body: JSON.stringify({ department_id: dept, week_start: week, problem: c.text }),
  });
  const body = await res.json();
  const row = { id: c.id, status: res.status, seconds: Math.round((Date.now() - started) / 100) / 10, model: body.model ?? null, checks: body.checks ?? null,
    error: body.error?.code ?? null, alternatives: 0, passing: 0, pass: false, answer: body.answer ?? null };
  if (res.ok) {
    const raw = body.week;
    const { context, refs } = buildPlanContext(raw, new Date());
    const fix = normalizeFix(body.answer, context);
    row.alternatives = fix.alternatives.length;
    row.note = fix.note;
    row.verdicts = [];
    for (const alt of fix.alternatives) {
      const { data, error } = await client.rpc("ask_plan_run", {
        p_department_id: dept, p_week_start: week, p_steps: resolvePlanSteps(alt.plan.steps, refs, context), p_apply: false,
      });
      const ok = !error && data?.status === "checked";
      const good = !error && check(c.check, raw, data);
      row.verdicts.push({ title: alt.title, ok, good, refused: (data?.steps ?? []).filter((s) => !s.ok).map((s) => s.error), waiting: data ? `${data.waiting_before}->${data.waiting_after}` : null });
      if (ok) row.passing++;
      if (ok && good) row.pass = true;
    }
  }
  results.push(row);
  console.log(`${row.pass ? "PASS" : "fail"}  ${c.id.padEnd(18)} ${String(row.status)} ${row.seconds}s model=${row.model} checks=${row.checks} alts=${row.alternatives} passing=${row.passing}${row.error ? ` error=${row.error}` : ""}`);
}
const passed = results.filter((r) => r.pass).length;
console.log(`\n${label}: ${passed}/${results.length} cases fixed`);
const file = join(out, `${label}-${new Date().toISOString().slice(0, 16).replace(/[:T]/g, "-")}.json`);
writeFileSync(file, JSON.stringify({ label, passed, total: results.length, results }, null, 2));
console.log(file);
