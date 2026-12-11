/**
 * OpenRouter for the AI evals (owner 2026-12-11: free OpenRouter models only — never a paid one). The key is
 * OPENROUTER_API_KEY in supabase/functions/.env (gitignored) or the environment; it is never printed.
 * The free tier allows 50 requests a day across all free models (1,000 after a one-time credit), 20 a minute.
 */
import { existsSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..", "..");
export const OPENROUTER_PREFIX = "openrouter:";

export function openRouterKey() {
  if (process.env.OPENROUTER_API_KEY) return process.env.OPENROUTER_API_KEY;
  const envFile = join(root, "supabase", "functions", ".env");
  const line = existsSync(envFile) ? readFileSync(envFile, "utf8").split("\n").find((l) => l.startsWith("OPENROUTER_API_KEY=")) : null;
  const value = line?.slice("OPENROUTER_API_KEY=".length).trim().replace(/^["']|["']$/g, "");
  if (value) return value;
  console.error("OPENROUTER_API_KEY is not set (supabase/functions/.env or the environment).");
  process.exit(2);
}

/** Gemini's schema dialect ("OBJECT", nullable) → JSON Schema. */
export function jsonSchema(schema) {
  if (Array.isArray(schema)) return schema.map(jsonSchema);
  if (!schema || typeof schema !== "object") return schema;
  const out = {};
  for (const [k, v] of Object.entries(schema)) {
    if (k === "nullable") continue;
    out[k] = k === "type" && typeof v === "string" ? v.toLowerCase() : jsonSchema(v);
  }
  if (schema.nullable && typeof out.type === "string") out.type = [out.type, "null"];
  return out;
}

/** The model's text with a code fence or chatter around the JSON removed. */
export function jsonText(text) {
  const fenced = text.match(/```(?:json)?\s*([\s\S]*?)```/);
  const body = (fenced ? fenced[1] : text).trim();
  const start = body.indexOf("{");
  const end = body.lastIndexOf("}");
  return start >= 0 && end > start ? body.slice(start, end + 1) : body;
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

/** One chat call; `model` without the prefix. Retries a rate limit a few times (free models share upstream pools). */
export async function openRouterChat({ model, system, user, schema, timeoutMs = 120_000 }) {
  if (model.endsWith(":free") === false) throw new Error(`not a free model: ${model} (owner 2026-12-11: free models only)`);
  const key = openRouterKey();
  for (let attempt = 0; ; attempt++) {
    const res = await fetch("https://openrouter.ai/api/v1/chat/completions", {
      method: "POST", signal: AbortSignal.timeout(timeoutMs),
      headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json", "X-Title": "carsiddur-eval" },
      body: JSON.stringify({
        model, temperature: 0,
        messages: [...(system ? [{ role: "system", content: system }] : []), { role: "user", content: user }],
        ...(schema ? { response_format: { type: "json_schema", json_schema: { name: "answer", strict: false, schema: jsonSchema(schema) } } } : {}),
      }),
    });
    const body = await res.json().catch(() => ({}));
    if (res.status === 429 && attempt < 3) {
      console.log(`        HTTP 429 (${body?.error?.metadata?.limit_source ?? "rate limit"}), retrying in ${20 * (attempt + 1)} s`);
      await sleep(20_000 * (attempt + 1));
      continue;
    }
    if (!res.ok || body.error) throw new Error(`HTTP ${res.status}: ${body?.error?.message ?? "unknown error"} ${body?.error?.metadata?.raw ?? ""}`.trim());
    return body.choices?.[0]?.message?.content ?? "";
  }
}
