import { createClient } from "npm:@supabase/supabase-js@2";
import { optionalEnv, requireEnv } from "../_shared/env.ts";
import { getUserFromJwt } from "../_shared/supabaseAdmin.ts";
import type { PlanRawWeek } from "../_shared/askPlan.ts";
import { FixError, handleAskFix, type FixDryRun } from "./handler.ts";

/** AI3's model (REQ item 288 f, owner 2026-12-10): a stronger model than the chat's, on its own free-tier quota.
 * ASK_FIX_MODEL / ASK_FIX_FALLBACK_MODEL override ("" turns the fallback off); "openrouter:<model id>" runs on OpenRouter
 * with OPENROUTER_API_KEY (owner 2026-12-11). */
const DEFAULT_MODEL = "gemini-3.8-flash";
const DEFAULT_FALLBACK_MODEL = "gemini-3.5-flash";
const CODES = ["not_authorized", "ask_not_enabled", "week_archived"];

/** Every database call runs as the Sadran: the same guard and permissions as the board. */
function caller(jwt: string) {
  return createClient(requireEnv("SUPABASE_URL"), requireEnv("SUPABASE_ANON_KEY"), {
    global: { headers: { Authorization: `Bearer ${jwt}`, "x-app-surface": "board" } },
    auth: { persistSession: false, autoRefreshToken: false },
  });
}
function rpcError(error: { message?: string }): Error {
  const code = CODES.find((c) => error.message === c);
  return code ? new FixError(code) : new Error(error.message ?? "rpc_failed");
}

Deno.serve((req: Request) => handleAskFix(req, {
  authenticate: async (jwt) => (await getUserFromJwt(jwt))?.id ?? null,
  loadWeek: async (jwt, departmentId, weekStart) => {
    const { data, error } = await caller(jwt).rpc("ask_plan_context", { p_department_id: departmentId, p_week_start: weekStart });
    if (error) throw rpcError(error);
    return data as PlanRawWeek;
  },
  dryRun: async (jwt, departmentId, weekStart, steps) => {
    const { data, error } = await caller(jwt).rpc("ask_plan_run",
      { p_department_id: departmentId, p_week_start: weekStart, p_steps: steps, p_apply: false });
    if (error) throw rpcError(error);
    return data as FixDryRun;
  },
  logRun: async (jwt, departmentId, weekStart, problem, run) => {
    const { data, error } = await caller(jwt).rpc("ask_fix_log", {
      p_department_id: departmentId, p_week_start: weekStart, p_source: "gemini", p_problem: problem,
      p_raw_answer: run.raw_answer, p_model: run.model, p_prompt_version: run.prompt_version, p_tool_calls: run.tool_calls,
      p_flags: run.flags, p_error: run.error, p_latency_ms: run.latency_ms,
    });
    if (error) throw rpcError(error);
    return data as string;
  },
  apiKey: optionalEnv("GEMINI_API_KEY"),
  openRouterKey: optionalEnv("OPENROUTER_API_KEY"),
  openRouterReasoning: optionalEnv("ASK_FIX_REASONING") || undefined,
  model: optionalEnv("ASK_FIX_MODEL", DEFAULT_MODEL),
  fallbackModel: Deno.env.get("ASK_FIX_FALLBACK_MODEL") ?? DEFAULT_FALLBACK_MODEL,
  fetch,
}));
