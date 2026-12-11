/**
 * AI3 (REQ item 288 f, owner 2026-12-10): the "סוכן חכם" asked through Gemini instead of the copy/paste path. The model
 * gets the same prompt as the pasted one (`askFix.ts`) and one read-only tool, `check_plan`: it may dry-run a plan it
 * thinks of on the server (`ask_plan_run`, apply = false — runs as the Sadran and rolls back) and see what is refused
 * and how many requests would still wait, then refine before answering. Our checks still decide: the browser checks
 * every alternative again exactly as a pasted answer, and nothing is applied without the Sadran's choice.
 *
 *   POST { department_id, week_start, problem }
 *   → 200 { run_id, answer, week, model, checks }   answer = the model's JSON ({ alternatives, note }), week = the raw
 *        week it was asked about (the browser builds the same refs from it)
 *   → 4xx/503 { error: { code } }                   codes only, no Hebrew (the app words them)
 *
 * Every run — also a failed one — is logged as the Sadran (`ask_fix_log`).
 */
import { corsHeaders } from "../_shared/cors.ts";
import { bearerToken } from "../_shared/request.ts";
import { buildPlanContext, normalizePlan, parsePlanAnswer, resolvePlanSteps, PLAN_RESPONSE_SCHEMA, type PlanContext, type PlanRawWeek, type PlanRefs } from "../_shared/askPlan.ts";
import { FIX_PROMPT_VERSION, FIX_RULES, fixHistory, fixUserText } from "../_shared/askFix.ts";

export interface FixDryRun {
  status: string;
  steps?: { i: number; op: string; ok: boolean; error?: string }[];
  waiting_before?: number; waiting_after?: number;
  served_gained?: string[]; served_lost?: string[];
}
export interface FixRunLog {
  raw_answer: unknown; model: string | null; prompt_version: string; tool_calls: unknown[]; flags: string[];
  error: string | null; latency_ms: number;
}
export class FixError extends Error {}

export interface FixDependencies {
  authenticate: (jwt: string) => Promise<string | null>;
  /** `ask_plan_context` as the Sadran (refuses anyone the admin did not opt in, or who does not manage the week). */
  loadWeek: (jwt: string, departmentId: string, weekStart: string) => Promise<PlanRawWeek>;
  /** `ask_plan_run(apply = false)` as the Sadran: nothing stays. */
  dryRun: (jwt: string, departmentId: string, weekStart: string, steps: Record<string, unknown>[]) => Promise<FixDryRun>;
  /** `ask_fix_log` as the Sadran; returns the run id. */
  logRun: (jwt: string, departmentId: string, weekStart: string, problem: string, run: FixRunLog) => Promise<string>;
  /** Gemini's key. */
  apiKey: string;
  /** OpenRouter's key, for a model named "openrouter:<id>". */
  openRouterKey?: string;
  /** OpenRouter's reasoning effort ("low" | "medium" | "high"); unset = the model's default. A free thinking model may
   * think past the two-minute budget on its default. */
  openRouterReasoning?: string;
  model: string;
  fallbackModel?: string;
  fetch: typeof fetch;
  now?: () => Date;
  /** Tests only. */
  deadlineMs?: number;
}

const GEMINI = "https://generativelanguage.googleapis.com/v1beta/models";
const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const isoDate = /^\d{4}-\d{2}-\d{2}$/;
/** Tool rounds before the model must answer, and dry runs in all (each one is a server transaction). */
const MAX_ROUNDS = 3;
const MAX_CHECKS = 8;
/** The whole run, under the platform's request limit (150 s). */
const DEADLINE_MS = 110_000;
const STATUS: Record<string, number> = { not_authorized: 403, ask_not_enabled: 403, week_archived: 409 };

export const TOOL_RULES = `TOOL: before answering you may call check_plan with an alternative's steps (the same step objects as in the answer). The app
runs them on the real week and rolls everything back: it tells you which step would be refused and why (an error code such
as overlap, seats, detour, needs_large_trunk, turnaround, not_where_the_car_is) and how many requests would still wait.
Check ALL your alternatives in ONE turn (one check_plan call per alternative, side by side), then fix or drop the refused
ones and answer — at most one more turn of checks. Then answer with the JSON only.`;

const ANSWER_NOW = "No more checks. Answer now with the JSON object only (the alternatives you checked, or a note).";

export const CHECK_PLAN_TOOL = {
  name: "check_plan",
  description: "Dry-run one alternative's steps on the real week (nothing is saved). Returns per step ok/error and the waiting count before/after.",
  parameters: { type: "object", properties: { steps: PLAN_RESPONSE_SCHEMA.properties.steps }, required: ["steps"] },
};

function response(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), { status, headers: { ...corsHeaders, "Content-Type": "application/json" } });
}
function failure(code: string, status: number, extra: Record<string, unknown> = {}) {
  return response({ error: { code }, ...extra }, status);
}

type Part = { text?: string; thought?: boolean; functionCall?: { name: string; args?: Record<string, unknown> }; [k: string]: unknown };
type Content = { role: "user" | "model"; parts: Part[] };
type Failure = { error: string; status?: number; detail?: string };
// eslint-disable-next-line @typescript-eslint/no-explicit-any -- two providers' response shapes, read defensively with ?.
type Json = any;

/** One model turn, whichever provider: the tool calls it asked for, and its text. */
interface Turn { calls: { id: string; name: string; args: Record<string, unknown> | undefined }[]; text: string; shape: string }
/** A conversation with one model: `ask` sends what is pending, `reply` queues the tool results (and a note). */
interface Conversation {
  ask(closing: boolean, timeoutMs: number): Promise<Turn | Failure>;
  reply(results: { id: string; name: string; out: Record<string, unknown> }[], note?: string): void;
}

/** "openrouter:<model id>" runs on OpenRouter (owner 2026-12-11: cheaper and free models); anything else is a Gemini model. */
export const providerOf = (model: string): "openrouter" | "gemini" => (model.startsWith("openrouter:") ? "openrouter" : "gemini");
const keyFor = (deps: FixDependencies, model: string) => (providerOf(model) === "openrouter" ? deps.openRouterKey ?? "" : deps.apiKey);

async function post(deps: FixDependencies, url: string, headers: Record<string, string>, body: unknown, timeoutMs: number): Promise<{ json: Json } | Failure> {
  let res: Response;
  const signal = AbortSignal.timeout(Math.max(1_000, timeoutMs));
  try {
    res = await deps.fetch(url, {
      method: "POST", headers: { "Content-Type": "application/json", ...headers }, body: JSON.stringify(body), signal,
    });
  } catch {
    return { error: "timeout" };
  }
  if (res.status === 429) return { error: "quota", status: 429 };
  if (!res.ok) {
    // the provider's own reason (machine text, no member data), kept in the run's flags
    const detail = (await res.text().catch(() => "")).replace(/\s+/g, " ").slice(0, 200);
    return { error: "unavailable", status: res.status, detail };
  }
  // a slow model may still be sending when the time runs out: that is a timeout, not a bad answer
  try { return { json: await res.json() }; } catch { return { error: signal.aborted ? "timeout" : "bad_answer" }; }
}

function geminiConversation(deps: FixDependencies, model: string, system: string, user: string): Conversation {
  const contents: Content[] = [{ role: "user", parts: [{ text: user }] }];
  const base = { systemInstruction: { parts: [{ text: system }] }, tools: [{ functionDeclarations: [CHECK_PLAN_TOOL] }] };
  return {
    async ask(closing, timeoutMs) {
      const body = { ...base, contents, ...(closing ? { toolConfig: { functionCallingConfig: { mode: "NONE" } } } : {}) };
      const res = await post(deps, `${GEMINI}/${encodeURIComponent(model)}:generateContent`, { "x-goog-api-key": deps.apiKey }, body, timeoutMs);
      if ("error" in res) return res;
      const candidate = res.json?.candidates?.[0];
      const content = candidate?.content;
      if (!content || !Array.isArray(content.parts)) return { error: `bad_answer:${candidate?.finishReason ?? res.json?.promptFeedback?.blockReason ?? "empty"}` };
      const parts = content.parts as Part[];
      // Gemini 3 needs its own parts back verbatim (thought signatures) in the next turn
      contents.push({ role: "model", parts });
      return {
        calls: parts.filter((p) => p.functionCall).map((p, i) => ({ id: String(i), name: p.functionCall!.name, args: p.functionCall!.args })),
        text: parts.filter((p) => typeof p.text === "string" && !p.thought).map((p) => p.text).join(""),
        shape: `${candidate?.finishReason ?? ""}:${parts.map((p) => (p.functionCall ? "call" : p.thought ? "thought" : "text")).join("+")}`,
      };
    },
    reply(results, note) {
      const parts: Part[] = results.map((r) => ({ functionResponse: { name: r.name, response: r.out } }));
      if (note) parts.push({ text: note });
      contents.push({ role: "user", parts });
    },
  };
}

/** Gemini's schema dialect → plain JSON Schema (drops `nullable`, which OpenAI-style tool schemas do not know). */
function jsonSchema(schema: unknown): unknown {
  if (Array.isArray(schema)) return schema.map(jsonSchema);
  if (!schema || typeof schema !== "object") return schema;
  return Object.fromEntries(Object.entries(schema).filter(([k]) => k !== "nullable").map(([k, v]) => [k, jsonSchema(v)]));
}

const OPENROUTER = "https://openrouter.ai/api/v1/chat/completions";

function openRouterConversation(deps: FixDependencies, model: string, system: string, user: string): Conversation {
  type Message = { role: string; content?: string | null; tool_calls?: unknown[]; tool_call_id?: string; [k: string]: unknown };
  const messages: Message[] = [{ role: "system", content: system }, { role: "user", content: user }];
  const tools = [{ type: "function", function: { ...CHECK_PLAN_TOOL, parameters: jsonSchema(CHECK_PLAN_TOOL.parameters) } }];
  return {
    async ask(closing, timeoutMs) {
      const body = {
        model: model.slice("openrouter:".length), messages, tools, tool_choice: closing ? "none" : "auto",
        ...(deps.openRouterReasoning ? { reasoning: { effort: deps.openRouterReasoning } } : {}),
      };
      const res = await post(deps, OPENROUTER, { Authorization: `Bearer ${deps.openRouterKey ?? ""}`, "X-Title": "carsiddur" }, body, timeoutMs);
      if ("error" in res) return res;
      const choice = res.json?.choices?.[0];
      const message = choice?.message as Message | undefined;
      if (!message) return { error: `bad_answer:${res.json?.error?.code ?? choice?.finish_reason ?? "empty"}` };
      messages.push({ role: "assistant", content: message.content ?? "", ...(message.tool_calls ? { tool_calls: message.tool_calls } : {}) });
      const calls = ((message.tool_calls ?? []) as { id: string; function?: { name?: string; arguments?: string } }[]).map((c) => {
        let args: Record<string, unknown> | undefined;
        try { args = JSON.parse(c.function?.arguments ?? "{}"); } catch { args = undefined; }
        return { id: c.id, name: c.function?.name ?? "", args };
      });
      const text = typeof message.content === "string" ? message.content : "";
      return { calls, text, shape: `${choice?.finish_reason ?? ""}:${calls.length ? "call" : ""}${text ? "+text" : ""}` };
    },
    reply(results, note) {
      for (const r of results) messages.push({ role: "tool", tool_call_id: r.id, content: JSON.stringify(r.out) });
      if (note) messages.push({ role: "user", content: note });
    },
  };
}

/** What the model hears back from one check: refs only, machine codes only. */
async function runCheck(deps: FixDependencies, jwt: string, departmentId: string, weekStart: string,
  args: Record<string, unknown> | undefined, context: PlanContext, refs: PlanRefs): Promise<Record<string, unknown>> {
  const { plan, flags } = normalizePlan({ intent: "plan", steps: args?.steps, note: null }, context);
  if (plan.intent !== "plan" || plan.steps.length === 0) return { ok: false, error: "no_usable_step", dropped: flags };
  try {
    const result = await deps.dryRun(jwt, departmentId, weekStart, resolvePlanSteps(plan.steps, refs, context));
    const refused = (result.steps ?? []).filter((s) => !s.ok).map((s) => ({ step: s.i, op: s.op, error: s.error ?? "refused" }));
    return {
      ok: result.status === "checked" && refused.length === 0, refused,
      waiting_before: result.waiting_before, waiting_after: result.waiting_after,
      ...(flags.length ? { dropped: flags } : {}),
    };
  } catch (e) {
    return { ok: false, error: e instanceof Error ? e.message.slice(0, 80) : "check_failed" };
  }
}

/** The tool loop on one model; `null` answer = the model failed (the caller may try the fallback). */
async function agent(deps: FixDependencies, model: string, jwt: string, departmentId: string, weekStart: string,
  context: PlanContext, refs: PlanRefs, userText: string, deadline: number, toolCalls: unknown[], flags: string[]):
  Promise<{ answer: unknown | null; error: string | null; unread?: string }> {
  const system = `${FIX_RULES}\n\n${TOOL_RULES}`;
  const chat = providerOf(model) === "openrouter"
    ? openRouterConversation(deps, model, system, userText)
    : geminiConversation(deps, model, system, userText);
  let checks = toolCalls.length;
  let slowest = 0;
  // closing: the model was told to answer now; it may still ask for a check (Gemini does not always honour mode NONE) —
  // each such call is refused with "answer now", at most twice
  let closing = 0;
  for (let round = 0; round <= MAX_ROUNDS + 2; round++) {
    const remaining = deadline - Date.now();
    if (remaining < 5_000) return { answer: null, error: "timeout" };
    // the last round, out of checks, or not enough time for one more look after this call: the model must answer now
    // (a thinking model takes ~30 s a turn; the answer must still fit)
    if (!closing && (round >= MAX_ROUNDS || checks >= MAX_CHECKS || (round > 0 && remaining < 2.2 * slowest))) closing = 1;
    const callStarted = Date.now();
    const turn = await chat.ask(closing > 0, remaining - 2_000);
    slowest = Math.max(slowest, Date.now() - callStarted);
    if ("error" in turn) {
      flags.push(`model_failed:${model}:${turn.error}${turn.status ? `:${turn.status}` : ""}`);
      if (turn.detail) flags.push(`model_error:${turn.detail}`);
      return { answer: null, error: turn.error.startsWith("bad_answer") ? "bad_answer" : turn.error };
    }
    if (turn.calls.length === 0 || closing > 2) {
      try {
        return { answer: parsePlanAnswer(turn.text), error: null };
      } catch {
        flags.push(`bad_answer:${model}:${turn.shape}`);
        return { answer: null, error: "bad_answer", unread: turn.text.slice(0, 4000) };
      }
    }
    const results: { id: string; name: string; out: Record<string, unknown> }[] = [];
    for (const call of turn.calls) {
      let out: Record<string, unknown>;
      if (call.name !== "check_plan") out = { ok: false, error: "unknown_tool" };
      else if (closing || checks >= MAX_CHECKS) out = { ok: false, error: "no_more_checks" };
      else {
        checks++;
        out = await runCheck(deps, jwt, departmentId, weekStart, call.args, context, refs);
        toolCalls.push({ model, round, args: call.args ?? null, result: out });
      }
      results.push({ id: call.id, name: call.name, out });
    }
    if (closing) closing++;
    chat.reply(results, closing ? ANSWER_NOW : undefined);
  }
  return { answer: null, error: "timeout" };
}

export async function handleAskFix(req: Request, deps: FixDependencies): Promise<Response> {
  if (req.method === "OPTIONS") return response({ ok: true });
  if (req.method !== "POST") return failure("method_not_allowed", 405);
  const jwt = bearerToken(req);
  const profileId = jwt ? await deps.authenticate(jwt) : null;
  if (!jwt || !profileId) return failure("not_authorized", 401);

  let body: Record<string, unknown>;
  try { body = await req.json(); } catch { return failure("invalid_request", 400); }
  const departmentId = body?.department_id;
  const weekStart = body?.week_start;
  const problem = typeof body?.problem === "string" ? body.problem.trim() : "";
  if (typeof departmentId !== "string" || !uuid.test(departmentId) || typeof weekStart !== "string" || !isoDate.test(weekStart)
    || !problem || problem.length > 2000) {
    return failure("invalid_request", 400);
  }
  if (!keyFor(deps, deps.model)) return failure("ask_not_configured", 503);

  let raw: PlanRawWeek;
  try {
    raw = await deps.loadWeek(jwt, departmentId, weekStart);
  } catch (e) {
    const code = e instanceof FixError ? e.message : null;
    if (code && STATUS[code]) return failure(code, STATUS[code]);
    return failure("unavailable", 503);
  }
  const started = Date.now();
  const deadline = started + (deps.deadlineMs ?? DEADLINE_MS);
  const { context, refs } = buildPlanContext(raw, deps.now?.() ?? new Date());
  const userText = fixUserText(context, problem, fixHistory(raw, refs, context));
  const toolCalls: unknown[] = [];
  const flags: string[] = [];

  let model = deps.model;
  let run = await agent(deps, model, jwt, departmentId, weekStart, context, refs, userText, deadline, toolCalls, flags);
  const fallback = deps.fallbackModel;
  if (run.answer === null && fallback && fallback !== deps.model && keyFor(deps, fallback) && run.error !== "timeout" && deadline - Date.now() > 20_000) {
    model = fallback;
    run = await agent(deps, model, jwt, departmentId, weekStart, context, refs, userText, deadline, toolCalls, flags);
  }

  let runId: string | null = null;
  try {
    runId = await deps.logRun(jwt, departmentId, weekStart, problem, {
      // an unreadable answer is kept as its text, to see what went wrong
      raw_answer: run.answer ?? (run.unread !== undefined ? { unread: run.unread } : null), model, prompt_version: FIX_PROMPT_VERSION, tool_calls: toolCalls, flags,
      error: run.error, latency_ms: Date.now() - started,
    });
  } catch {
    // the Sadran still gets the answer; a lost log line is not worth failing the run
  }
  if (run.answer === null) return failure(run.error ?? "unavailable", 503, { run_id: runId });
  return response({ run_id: runId, answer: run.answer, week: raw, model, checks: toolCalls.length });
}
