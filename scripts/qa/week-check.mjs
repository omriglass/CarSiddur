#!/usr/bin/env node
// QS1 / DP1-8: the whole-week check of a QA mock week (docs/QA_SIMULATION.md §3 4b). Read-only; disposable stacks only.
//   npm run qa:week-check -- --out <dir>     (department and week from <dir>/world.json; or --dept <id> --week <date>)
// Prints every finding with the people's names and the notices they got about it; writes <out>/week-check.txt.
// Exit 0 always: the lead judges the findings (some are expected, e.g. a ride still looking for a driver).
import { execFileSync } from "node:child_process";
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

import { DISPOSABLE_DB_CONTAINER } from "./lib/stack.mjs";

const here = path.dirname(fileURLToPath(import.meta.url));
const args = process.argv.slice(2);
const opt = (name) => { const i = args.indexOf(`--${name}`); return i >= 0 ? args[i + 1] : undefined; };
const out = opt("out") ?? process.env.QA_OUT;
const world = out && existsSync(path.join(out, "world.json")) ? JSON.parse(readFileSync(path.join(out, "world.json"), "utf8")) : null;
const dept = opt("dept") ?? world?.department?.id;
const week = opt("week") ?? world?.weekStart;
const container = process.env.SUPABASE_DB_CONTAINER ?? DISPOSABLE_DB_CONTAINER;
if (!dept || !week) { console.error("usage: week-check.mjs --out <dir> | --dept <id> --week <yyyy-mm-dd>"); process.exit(2); }
if (/carshare-nevo$/.test(container)) { console.error("REFUSED: the owner's stack"); process.exit(3); }

const psql = (sql, vars) => execFileSync("docker", ["exec", "-i", container, "psql", "-q", "-U", "postgres", "-At", "-v", "ON_ERROR_STOP=1",
  ...Object.entries(vars).flatMap(([k, v]) => ["-v", `${k}=${v}`]), "-f", "-"], { input: sql, encoding: "utf8", maxBuffer: 64 * 1024 * 1024 });

const rows = psql(readFileSync(path.join(here, "week-check.sql"), "utf8"), { dept, week })
  .split("\n").filter((l) => l.startsWith("FINDING|")).map((l) => {
    const [, code, person, request, ride, day, detail, told] = l.split("|");
    return { code, person, request, ride, day, detail, told };
  });
const ids = [...new Set(rows.map((r) => r.person).filter((p) => /^[0-9a-f-]{36}$/.test(p)))];
const names = new Map(ids.length ? psql("select id || '|' || coalesce(full_name, email) from public.profiles where id = any(:'ids'::uuid[]);", { ids: `{${ids.join(",")}}` })
  .split("\n").filter(Boolean).map((l) => l.split("|")) : []);
const short = (id) => (id && id !== "-" ? id.slice(-8) : "-");

const lines = [`WEEK CHECK ${dept.slice(-8)} ${week}: ${rows.length} finding(s)`];
for (const code of [...new Set(rows.map((r) => r.code))]) {
  const of = rows.filter((r) => r.code === code);
  lines.push(`${code} (${of.length})`);
  for (const r of of) lines.push(`  ${r.day} ${names.get(r.person) ?? short(r.person)} req ${short(r.request)} ride ${short(r.ride)}: ${r.detail} [told: ${r.told}]`);
}
const text = lines.join("\n");
console.log(text);
if (out) writeFileSync(path.join(out, "week-check.txt"), text + "\n");
