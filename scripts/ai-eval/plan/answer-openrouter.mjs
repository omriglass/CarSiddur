#!/usr/bin/env node
/**
 * AI2 eval on a free OpenRouter model: answer every <id>.prompt.txt in <dir> (from `run.mjs --emit <dir>`) that has no
 * <id>.answer.txt yet, then score with `run.mjs --score <dir>`. Resumable: a day's free quota ends the run, the next day
 * continues where it stopped.
 *
 *   node scripts/ai-eval/plan/answer-openrouter.mjs --model <id>:free --dir <dir> [--max <n>] [--delay <ms>]
 */
import { existsSync, readdirSync, writeFileSync } from "node:fs";
import { readFileSync } from "node:fs";
import { join } from "node:path";

import { jsonText, openRouterChat } from "../openrouter.mjs";

const arg = (name) => { const i = process.argv.indexOf(`--${name}`); return i >= 0 ? process.argv[i + 1] : null; };
const model = arg("model"); const dir = arg("dir");
if (!model || !dir) { console.error("--model <id>:free --dir <dir>"); process.exit(2); }
const max = Number(arg("max") ?? Infinity); const delay = Number(arg("delay") ?? 3500);
const todo = readdirSync(dir).filter((f) => f.endsWith(".prompt.txt")).map((f) => f.slice(0, -".prompt.txt".length))
  .filter((id) => !existsSync(join(dir, `${id}.answer.txt`))).slice(0, max);
console.log(`${todo.length} prompts to answer on ${model}`);
const latencies = [];
for (const [i, id] of todo.entries()) {
  if (i > 0) await new Promise((r) => setTimeout(r, delay));
  const started = Date.now();
  try {
    const text = await openRouterChat({ model, user: readFileSync(join(dir, `${id}.prompt.txt`), "utf8") });
    writeFileSync(join(dir, `${id}.answer.txt`), jsonText(text));
    latencies.push(Date.now() - started);
    console.log(`ok    ${id}  (${Date.now() - started} ms)`);
  } catch (e) {
    console.log(`fail  ${id}  ${String(e.message ?? e).slice(0, 200)}`);
    if (/HTTP 429/.test(String(e.message))) { console.log("stopping: rate limit (the day's free quota?)"); break; }
  }
}
latencies.sort((a, b) => a - b);
if (latencies.length) console.log(`median latency ${latencies[Math.floor(latencies.length / 2)]} ms`);
