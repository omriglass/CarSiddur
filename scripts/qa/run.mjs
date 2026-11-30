#!/usr/bin/env node
// Launcher for the QA CLIs (`npm run qa:sadran -- ...`, `qa:member`). Points the app's own
// modules (src/lib/env.ts -> supabase client) at the DISPOSABLE stack and refuses the owner's
// stack (port 54321) before anything runs. Usage: node scripts/qa/run.mjs <sadran|member> [args]
//
// QS1 / DP1-8: around every command that can change something, the launcher snapshots what each person sees of the
// QA week before and after (scripts/qa/lib/sideEffects.mjs) and prints "SIDE EFFECTS": everyone other than the actor
// whose view changed and how they heard (sent / held / digest / seen at publish / SILENT). Each line is appended to
// <out>/side-effects.jsonl. Off with QA_SIDE_EFFECTS=0 (race.mjs: two commands at once would mix their effects).
import { execFileSync, spawn } from "node:child_process";
import { appendFileSync, existsSync, readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

import { effectsJsonl, formatSideEffects, sideEffects, snapshot } from "./lib/sideEffects.mjs";
import { assertDisposable, DISPOSABLE_DB_CONTAINER, qaEnv } from "./lib/stack.mjs";

const [tool, ...rest] = process.argv.slice(2);
if (tool !== "sadran" && tool !== "member") {
  console.error("usage: run.mjs <sadran|member> <command> [args]");
  process.exit(2);
}
const env = qaEnv();
assertDisposable(env.VITE_SUPABASE_URL);
const root = fileURLToPath(new URL("../../", import.meta.url));

// ---- side-effect check setup (never fails the command itself) ------------------------------------------------------
const READ_ONLY = {
  sadran: new Set(["week", "day", "requests", "proposals", "contacts", "messages"]),
  member: new Set(["inbox", "proposals", "messages", "my-rides", "siddur", "groups"]),
};
const VALUE_FLAGS = new Set(["--out", "--dept", "--week", "--as", "--email", "--password", "--at", "--surface"]);
const flag = (name) => { const i = rest.indexOf(name); return i >= 0 ? rest[i + 1] : undefined; };
const command = rest.find((word, i) => !word.startsWith("--") && !VALUE_FLAGS.has(rest[i - 1]));
let effects = null;
try {
  const changing = command && !READ_ONLY[tool].has(command) && !rest.includes("--dry-run") && process.env.QA_SIDE_EFFECTS !== "0";
  const out = flag("--out") ?? process.env.QA_OUT;
  const worldFile = out && path.join(out, "world.json");
  if (changing && worldFile && existsSync(worldFile)) {
    const world = JSON.parse(readFileSync(worldFile, "utf8"));
    const container = process.env.SUPABASE_DB_CONTAINER ?? DISPOSABLE_DB_CONTAINER;
    const dept = world.department?.id;
    const week = /^\d{4}-\d{2}-\d{2}$/.test(flag("--week") ?? "") ? flag("--week") : (process.env.QA_WEEK ?? world.weekStart);
    const email = tool === "member" ? flag("--as") : (flag("--email") ?? world.sadran?.email);
    const actorId = email
      ? execFileSync("docker", ["exec", "-i", container, "psql", "-q", "-U", "postgres", "-At", "-v", `email=${email}`, "-f", "-"],
          { input: "select id from public.profiles where lower(email) = lower(:'email');", encoding: "utf8" }).trim() || null
      : null;
    if (dept && week) effects = { container, dept, week, actorId, out, before: snapshot({ container, dept, week }) };
  }
} catch (e) {
  console.error(`(side-effect check off for this command: ${e.message.split("\n")[0]})`);
}

const child = spawn(
  "npx",
  ["vite-node", "-c", "scripts/qa/vite.config.ts", `scripts/qa/${tool}.ts`, "--", ...rest],
  { cwd: root, stdio: "inherit", env: { ...process.env, ...env } },
);
child.on("exit", (code) => {
  if (effects) {
    try {
      const found = sideEffects(effects);
      const text = formatSideEffects(found);
      if (text) console.log(`\n${text}`);
      if (found.length) {
        appendFileSync(path.join(effects.out, "side-effects.jsonl"), effectsJsonl(found, { tool, command, args: rest.join(" "), actor: effects.actorId, exit: code }));
      }
    } catch (e) {
      console.error(`(side-effect check failed: ${e.message.split("\n")[0]})`);
    }
  }
  process.exit(code ?? 1);
});
