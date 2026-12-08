// REQ item 258 (AI1): the only place the Ask-in-words feature calls Supabase (the `ask` edge function and its RPCs).
import { supabase } from "@/integrations/supabase/client";
import { rpc, toAppError } from "@/lib/rpc";

import type { ReviewOutcome, ReviewTurn } from "./askReview";
import type { AskDraft, AskErrorCode, AskTurnResult } from "./types";

export interface AskAccess { hidden: boolean; disclaimerAckAt: string | null }

/** The member's own opt-in row (RLS: own or admin); null = not opted in by an admin. */
export async function fetchAskAccess(profileId: string): Promise<AskAccess | null> {
  const { data, error } = await supabase.from("ask_access").select("hidden, disclaimer_ack_at").eq("profile_id", profileId).maybeSingle();
  if (error) throw toAppError(error);
  return data ? { hidden: data.hidden, disclaimerAckAt: data.disclaimer_ack_at } : null;
}

/** A failed turn: the function's machine code (worded by the app), and the conversation it belonged to. */
export class AskTurnError extends Error {
  constructor(readonly code: AskErrorCode | "network", readonly conversationId: string | null = null) { super(code); }
}

async function functionError(error: { context?: unknown }): Promise<AskTurnError> {
  if (error.context instanceof Response) {
    try {
      const body = await error.context.json();
      return new AskTurnError(body?.error?.code ?? "unavailable", body?.conversation_id ?? null);
    } catch { /* a gateway error has no function payload */ }
  }
  return new AskTurnError("network");
}

/** Is the service usable now (key set, accepted, quota left)? Never spends generation quota. */
export async function probeAsk(): Promise<{ available: boolean; code?: string }> {
  const { data, error } = await supabase.functions.invoke("ask", { body: { probe: true } });
  if (error) return { available: false, code: (await functionError(error)).code };
  return { available: data?.available === true, code: data?.code };
}

export async function sendAskTurn(input: {
  departmentId: string; message: string; conversationId: string | null; draft?: AskDraft | null;
}): Promise<AskTurnResult> {
  const { data, error } = await supabase.functions.invoke("ask", {
    body: {
      department_id: input.departmentId,
      message: input.message,
      ...(input.conversationId ? { conversation_id: input.conversationId } : {}),
      ...(input.draft ? { draft: input.draft } : {}),
    },
  });
  if (error) throw await functionError(error);
  return data as AskTurnResult;
}

export const setMyAskHidden = (hidden: boolean) => rpc("set_my_ask_hidden", { p_hidden: hidden });
export const ackAskDisclaimer = () => rpc("ack_ask_disclaimer", undefined as never);
export const markAskTurn = (turnId: string, thumbsDown: boolean) => rpc("mark_ask_turn", { p_turn_id: turnId, p_thumbs_down: thumbsDown });
export const adminSetAskAccess = (profileId: string, enabled: boolean) => rpc("admin_set_ask_access", { p_profile_id: profileId, p_enabled: enabled });

export type AskOutcome = "to_form" | "done" | "cancelled" | "closed";
export function finishAskConversation(conversationId: string, outcome: AskOutcome, extra: { requestId?: string; sent?: unknown; diff?: unknown } = {}) {
  return rpc("finish_ask_conversation", {
    p_conversation_id: conversationId,
    p_outcome: outcome,
    ...(extra.requestId ? { p_request_id: extra.requestId } : {}),
    ...(extra.sent !== undefined ? { p_sent: extra.sent as never } : {}),
    ...(extra.diff !== undefined ? { p_diff: extra.diff as never } : {}),
  });
}

/** REQ item 258 (f): every turn of the last month for the admin review screen (RLS: admins read all). */
export async function fetchAskReviewTurns(since: Date): Promise<ReviewTurn[]> {
  const { data, error } = await supabase
    .from("ask_turns")
    .select("id, conversation_id, position, created_at, user_text, draft, draft_in, flags, error, prompt_version, model, thumbs_down, eval_expect, "
      + "profiles!ask_turns_profile_id_fkey(full_name), ask_conversations(outcome, diff, my_rides:context->my_rides)")
    .gte("created_at", since.toISOString())
    .order("created_at", { ascending: false })
    .limit(1000);
  if (error) throw toAppError(error);
  type Row = {
    id: string; conversation_id: string; position: number; created_at: string; user_text: string; draft: unknown; draft_in: unknown;
    flags: string[]; error: string | null; prompt_version: string; model: string; thumbs_down: boolean; eval_expect: unknown;
    profiles: { full_name: string | null } | null; ask_conversations: { outcome: string; diff: unknown; my_rides: unknown } | null;
  };
  return (data as unknown as Row[]).map((r) => ({
    id: r.id, conversationId: r.conversation_id, position: r.position, createdAt: r.created_at, userText: r.user_text,
    memberName: r.profiles?.full_name ?? null, draft: (r.draft as AskDraft | null) ?? null, draftIn: (r.draft_in as AskDraft | null) ?? null,
    flags: r.flags ?? [], error: r.error, promptVersion: r.prompt_version, model: r.model, thumbsDown: r.thumbs_down,
    evalExpect: (r.eval_expect as Record<string, unknown> | null) ?? null,
    outcome: (r.ask_conversations?.outcome ?? "open") as ReviewOutcome,
    diff: (r.ask_conversations?.diff as ReviewTurn["diff"]) ?? null,
    rides: Array.isArray(r.ask_conversations?.my_rides) ? r.ask_conversations.my_rides : null,
  }));
}

/** Add a turn to the evaluation set with its right answer, or take it off (null). Admin only. */
export const setAskEvalCase = (turnId: string, expect: Record<string, unknown> | null) =>
  rpc("set_ask_eval_case", { p_turn_id: turnId, p_expect: expect as never });
