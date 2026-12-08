#!/usr/bin/env node
/**
 * REQ item 258 (f): pull the production turns an admin added to the evaluation set (`/admin/ask`, "הוספה לסט הבדיקה")
 * into .ai-eval/prod-cases.json (gitignored: real members' words), for `node scripts/ai-eval/run.mjs --model <id> --prod`.
 *
 *   node scripts/ai-eval/pull-prod.mjs            # production (read-only: one SELECT through `supabase db query --linked`)
 *   node scripts/ai-eval/pull-prod.mjs --db-url <postgres url>   # a local stack instead (testing)
 *
 * Cases are kept by turn id and merged: a case stays in the file after production deletes the conversation (one month),
 * and a turn whose expectation was removed on the screen is dropped. Each case carries the context the conversation ran
 * with and, for a later turn, the draft before it and the earlier messages.
 */
import { execFileSync } from "node:child_process";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..", "..");
const out = join(root, ".ai-eval", "prod-cases.json");
const dbUrlAt = process.argv.indexOf("--db-url");
const dbUrl = dbUrlAt >= 0 ? process.argv[dbUrlAt + 1] : null;

const SQL = `select t.id, t.user_text, t.eval_expect, t.draft_in, t.position, t.prompt_version, c.context,
  to_char(t.created_at at time zone 'Asia/Jerusalem', 'YYYY-MM-DD') as day,
  (select coalesce(jsonb_agg(p.user_text order by p.position), '[]'::jsonb) from public.ask_turns p
    where p.conversation_id = t.conversation_id and p.position < t.position) as messages
from public.ask_turns t join public.ask_conversations c on c.id = t.conversation_id
where t.eval_expect is not null
order by t.eval_added_at`;
// turns whose expectation was taken off the set (still in production) — dropped from the file
const CLEARED = `select coalesce(jsonb_agg(id), '[]'::jsonb) as ids from public.ask_turns where eval_expect is null and eval_added_at is null`;

function query(sql) {
  const args = ["supabase", "db", "query", ...(dbUrl ? ["--db-url", dbUrl] : ["--linked"]), "--output-format", "json", sql];
  const text = execFileSync("npx", args, { cwd: root, encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] });
  const parsed = JSON.parse(text.slice(text.indexOf("{"), text.lastIndexOf("}") + 1));
  return parsed.rows ?? parsed;
}

const parse = (v) => (typeof v === "string" ? JSON.parse(v) : v);
const rows = query(SQL);
const clearedIds = new Set(parse(query(CLEARED)[0]?.ids) ?? []);

const existing = existsSync(out) ? JSON.parse(readFileSync(out, "utf8")).cases ?? [] : [];
const byTurn = new Map(existing.filter((c) => !clearedIds.has(c.turn_id)).map((c) => [c.turn_id, c]));
let added = 0, skipped = 0;
for (const r of rows) {
  const context = parse(r.context);
  if (!context) { skipped++; continue; } // ran before contexts were kept (2026-12-08)
  const position = Number(r.position);
  const c = {
    id: `prod-${r.day}-${String(r.id).slice(0, 8)}`,
    turn_id: r.id,
    asked_with: r.prompt_version,
    text: r.user_text,
    context,
    ...(position > 1 ? { previous: { draft: parse(r.draft_in), messages: parse(r.messages) ?? [] } } : {}),
    expect: parse(r.eval_expect),
  };
  if (!byTurn.has(r.id)) added++;
  byTurn.set(r.id, c);
}
mkdirSync(dirname(out), { recursive: true });
writeFileSync(out, JSON.stringify({ _comment: "Production evaluation cases (REQ item 258 f). Real members' words — never commit.", cases: [...byTurn.values()] }, null, 2));
console.log(`${byTurn.size} production cases (${added} new${skipped ? `, ${skipped} without a saved context skipped` : ""}) → .ai-eval/prod-cases.json`);
