// REQ item 258 (d): the chat's handoff turned into what `RequestForm` applies — on a new form's empty values, or on
// the edited request's loaded values. `understood` = the fields the chat set (the "what was finally sent" diff).
import type { RequestFormValues } from "@/features/requests/schema";

import { applyDraftEdit, draftToNewRequest, type AskCatalog, type AskEditWho } from "./draftToForm";
import type { AskFormHandoff } from "./types";

export interface AskPrefill {
  conversationId: string;
  summary: string;
  /** REQ item 258 (j): submit once the form is ready; the form shows only for a missing field or its own questions. */
  autoSubmit: boolean;
  /** `who`: an edit's member and the request's requester ("I'll drive"). */
  apply: (values: RequestFormValues, who?: AskEditWho) => { values: RequestFormValues; understood: Partial<RequestFormValues> };
}

export type AskFormLists = Omit<AskCatalog, "people">;

export function newRequestPrefill(handoff: AskFormHandoff, lists: AskFormLists): AskPrefill {
  const { patch } = draftToNewRequest(handoff.draft, { ...lists, people: handoff.people });
  return {
    conversationId: handoff.conversationId,
    summary: handoff.summary,
    autoSubmit: !!handoff.send,
    apply: (values) => ({ values: { ...values, ...patch }, understood: patch }),
  };
}

export function editPrefill(handoff: AskFormHandoff, lists: AskFormLists): AskPrefill {
  return {
    conversationId: handoff.conversationId,
    summary: handoff.summary,
    autoSubmit: !!handoff.send,
    apply: (values, who) => {
      const next = applyDraftEdit(values, handoff.draft, { ...lists, people: handoff.people }, who).values;
      const understood = Object.fromEntries(
        (Object.keys(next) as (keyof RequestFormValues)[])
          .filter((key) => JSON.stringify(next[key] ?? null) !== JSON.stringify(values[key] ?? null))
          .map((key) => [key, next[key]]),
      ) as Partial<RequestFormValues>;
      return { values: next, understood };
    },
  };
}

/** The handoff in router state (`navigate(…, { state: { from, ask } })`), checked loosely: it is our own object. */
export function readAskHandoff(state: unknown): AskFormHandoff | null {
  if (!state || typeof state !== "object") return null;
  const ask = (state as { ask?: AskFormHandoff }).ask;
  return ask && typeof ask.conversationId === "string" && ask.draft && typeof ask.draft === "object" ? ask : null;
}
