// REQ item 258 (f), UX_FLOWS §5 Admin: the admin review screen of chat turns (`/admin/ask`) - which turns went wrong,
// problems first, and a turn's right answer in the evaluation format of `scripts/ai-eval/` (cases.json `expect`).
// Pure; no Hebrew.
import type { AskDraft } from "./types";

export type ReviewProblem = "corrected" | "thumbs" | "abandoned" | "flagged";
export type ReviewFilter = ReviewProblem | "all";
export type ReviewOutcome = "open" | "to_form" | "done" | "cancelled" | "closed";

export interface ReviewTurn {
  id: string;
  conversationId: string;
  position: number;
  createdAt: string;
  memberName: string | null;
  userText: string;
  draft: AskDraft | null;
  draftIn: AskDraft | null;
  flags: string[];
  error: string | null;
  promptVersion: string;
  model: string;
  thumbsDown: boolean;
  evalExpect: Record<string, unknown> | null;
  outcome: ReviewOutcome;
  /** What the member finally sent vs what the chat understood (form field → from / to). */
  diff: Record<string, { from: unknown; to: unknown }> | null;
  /** The member's rides as the conversation saw them (null once its context was cleared). */
  rides: unknown[] | null;
}

/** Our checks' flags that are not a problem: the draft kept from the turn before. A model that was down is not one either. */
const QUIET_FLAGS = new Set(["kept_previous", "intent_kept"]);
const isProblemFlag = (flag: string) => !QUIET_FLAGS.has(flag) && !flag.startsWith("model_failed:");

/** A conversation not finished after this long was left (the chat closed, the form never sent). */
const ABANDONED_AFTER_MS = 60 * 60 * 1000;

/** Each turn's problems. A conversation's correction and abandonment belong to its last turn with a new / edit draft. */
export function problemsOf(turns: readonly ReviewTurn[], now: Date): Map<string, Set<ReviewProblem>> {
  const lastDraftTurn = new Map<string, ReviewTurn>();
  for (const t of turns) {
    if (t.draft?.intent !== "new_request" && t.draft?.intent !== "edit_request") continue;
    const seen = lastDraftTurn.get(t.conversationId);
    if (!seen || seen.position < t.position) lastDraftTurn.set(t.conversationId, t);
  }
  const out = new Map<string, Set<ReviewProblem>>();
  for (const t of turns) {
    const problems = new Set<ReviewProblem>();
    if (t.thumbsDown) problems.add("thumbs");
    if (t.error || t.flags.some(isProblemFlag)) problems.add("flagged");
    if (lastDraftTurn.get(t.conversationId)?.id === t.id) {
      if (t.diff && Object.keys(t.diff).length > 0) problems.add("corrected");
      const stale = now.getTime() - Date.parse(t.createdAt) > ABANDONED_AFTER_MS;
      if (t.outcome !== "done" && (t.outcome === "cancelled" || t.outcome === "closed" || stale)) problems.add("abandoned");
    }
    out.set(t.id, problems);
  }
  return out;
}

/** The screen's list: the filter applied, turns with more problems first, then the newest. */
export function reviewRows(turns: readonly ReviewTurn[], filter: ReviewFilter, now: Date): { turn: ReviewTurn; problems: ReviewProblem[] }[] {
  const problems = problemsOf(turns, now);
  return turns
    .map((turn) => ({ turn, problems: [...(problems.get(turn.id) ?? [])] }))
    .filter((row) => (filter === "all" ? true : row.problems.includes(filter)))
    .sort((a, b) => b.problems.length - a.problems.length || b.turn.createdAt.localeCompare(a.turn.createdAt) || a.turn.id.localeCompare(b.turn.id));
}

/** The fields an evaluation case may check (scripts/ai-eval/run.mjs scores each). */
export const EXPECT_FIELDS = [
  "intent", "date", "date_to", "time_mode", "time", "return_time", "return_time_mode", "trip_type", "destination", "origin",
  "stops", "people", "remove_people", "extra_adults", "needs", "errand", "flex", "window", "return_date", "ride_type",
  "child_seats", "boosters", "car", "repeat_weeks", "fallback", "riders", "for_person", "guests", "keep_car", "driver",
  "ride_description", "target_ride", "ride_choices", "ask",
] as const;
export type ExpectField = (typeof EXPECT_FIELDS)[number];

type Place = { text?: string | null; list_name?: string | null } | null | undefined;
const placeExpect = (p: Place) => (p?.list_name ? p.list_name : { list_name: null, text_contains: p?.text ?? "" });
const withoutNulls = (o: Record<string, unknown>) => Object.fromEntries(Object.entries(o).filter(([, v]) => v !== null && v !== undefined));

/** The model's draft as an evaluation expectation (what the admin corrects): every field it set, in the scorer's format. */
export function draftToExpect(draft: AskDraft | null): Record<string, unknown> {
  if (!draft) return { intent: "unclear" };
  const d = draft as unknown as Record<string, unknown>;
  const out: Record<string, unknown> = {};
  for (const field of EXPECT_FIELDS) {
    const value = d[field];
    if (value === null || value === undefined || (Array.isArray(value) && value.length === 0)) continue;
    if (field === "destination" || field === "origin") out[field] = placeExpect(value as Place);
    else if (field === "stops") {
      out[field] = (draft.stops ?? []).map((s) => withoutNulls({ leg: s.leg, place: s.list_name ?? s.text, time: s.time ?? null }));
    } else if (field === "riders") out[field] = (draft.riders ?? []).map((r) => withoutNulls({ ...r }));
    else if (field === "fallback") out[field] = withoutNulls({ ...(value as Record<string, unknown>) });
    else if (field === "ride_description") out[field] = { contains: value };
    else out[field] = value;
  }
  return out;
}

/** A value in the field-by-field editor: plain words for a string, JSON for anything else. */
export function formatExpectValue(value: unknown): string {
  return typeof value === "string" ? value : JSON.stringify(value);
}
/** Back from the editor: JSON when it reads as JSON (numbers, null, lists, objects), else the words as a string. */
export function parseExpectValue(text: string): unknown {
  const trimmed = text.trim();
  if (trimmed === "") return null;
  try { return JSON.parse(trimmed); } catch { return trimmed; }
}
