#!/usr/bin/env node
/**
 * AI2 eval (REQ item 287): read the fixture week (the showcase department on a disposable stack) through the raw
 * context query and write the model's context + refs to scripts/ai-eval/plan/fixture-context.json. Read-only. The
 * showcase is fake data (scripts/qa/showcase-data.json), so the file may be committed.
 *
 *   node scripts/ai-eval/plan/build-context.mjs --container supabase_db_carshare-sqltest --dept <id> --week <yyyy-mm-dd>
 */
import { execFileSync } from "node:child_process";
import { readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

import { buildPlanContext } from "../../../supabase/functions/_shared/askPlan.ts";

const here = dirname(fileURLToPath(import.meta.url));
const arg = (name) => { const i = process.argv.indexOf(`--${name}`); return i >= 0 ? process.argv[i + 1] : null; };
const container = arg("container") ?? "supabase_db_carshare-sqltest";
const dept = arg("dept");
const week = arg("week");
if (!dept || !week) { console.error("--dept and --week are required"); process.exit(2); }
const raw = JSON.parse(execFileSync("docker", ["exec", "-i", container, "psql", "-U", "postgres", "-At", "-v", `dept=${dept}`, "-v", `week=${week}`],
  { input: readFileSync(join(here, "context.sql")), encoding: "utf8" }));
// "now" = the Saturday evening before the week, so "מחר" is d0 in every case.
const now = new Date(`${raw.days[0].date}T00:00:00+02:00`);
now.setUTCHours(now.getUTCHours() - 4);
const { context, refs } = buildPlanContext(raw, now);
writeFileSync(join(here, "fixture-context.json"), JSON.stringify({ context, refs }, null, 1) + "\n");
console.log(`rides ${context.rides.length}, waiting ${context.waiting.length}, cars ${context.cars.length}, people ${context.people.length}`);
