// REQ item 258 (AI1, owner 2026-12-05): "איזה/איזו דנה?" — a name in the chat's draft becomes a person in the app,
// against the whole department (and the member's children), never sent to the model. Pure.
// - A name the function already knows (a usual ride partner / child) stays — unless the member typed only part of it
//   ("דנה") and that part fits other people too: then the model guessed, and the name goes back to what was typed.
// - Any other name: one person fits → that person (full name); several → the chat asks, chips with the full names;
//   none → left as typed (the form leaves it out, as before).
// - A person the member picked in the chat is never second-guessed afterwards.
// Siddur questions are not matched here: they list every fitting person's rides (owner 2026-12-05).
import { nameMatches } from "./siddurQuestion";
import type { AskDraft, AskPersonRef } from "./types";

export interface AskDirectoryPerson { id: string; name: string; kind: AskPersonRef["kind"] }

export interface PersonQuestion {
  /** The name as it stands in the draft (what the member typed). */
  asked: string;
  candidates: AskDirectoryPerson[];
}

type People = Record<string, AskPersonRef | null>;

const fits = (asked: string, directory: readonly AskDirectoryPerson[]) => directory.filter((p) => nameMatches(asked, p.name));

/** The names of a draft that mean people on the request (not guests, not people being removed from a ride). */
function draftNames(draft: AskDraft): string[] {
  const driver = draft.driver && draft.driver.toLowerCase() !== "me" ? [draft.driver] : [];
  return [...new Set([...(draft.people ?? []), ...(draft.riders ?? []).map((r) => r.name), ...(draft.for_person ? [draft.for_person] : []), ...driver])];
}

/** Every mention of `from` in the draft's people fields becomes `to`. */
export function renamePerson(draft: AskDraft, from: string, to: string): AskDraft {
  const swap = (name: string) => (name === from ? to : name);
  return {
    ...draft,
    people: [...new Set((draft.people ?? []).map(swap))],
    riders: (draft.riders ?? []).map((r) => ({ ...r, name: swap(r.name) })),
    for_person: draft.for_person ? swap(draft.for_person) : draft.for_person,
    driver: draft.driver ? swap(draft.driver) : draft.driver,
  };
}

/**
 * A fresh answer's draft checked against the department: unique names completed, model guesses undone. `typed` is the
 * member's own messages so far; `chosen` the full names they picked in the chat.
 */
export function matchDraftPeople(input: {
  draft: AskDraft;
  people: People;
  directory: readonly AskDirectoryPerson[];
  typed: readonly string[];
  chosen: ReadonlySet<string>;
}): { draft: AskDraft; people: People } {
  const { directory, chosen } = input;
  if (input.draft.intent !== "new_request" && input.draft.intent !== "edit_request") return { draft: input.draft, people: input.people };
  const text = input.typed.join(" ").toLowerCase();
  let draft = input.draft;
  const people: People = { ...input.people };
  for (const name of draftNames(draft)) {
    if (chosen.has(name)) continue;
    if (people[name]) {
      // a known person: did the member write the whole name, or only part of it that fits others too?
      const words = name.trim().split(/\s+/);
      const said = words.filter((w) => text.includes(w.toLowerCase()));
      if (said.length === 0 || said.length === words.length) continue;
      const asked = said.join(" ");
      if (fits(asked, directory).length > 1) draft = renamePerson(draft, name, asked);
      continue;
    }
    const found = fits(name, directory);
    const only = found.length === 1 ? found[0] : undefined;
    if (!only) continue;
    // two people with the same full name stay unresolved (the map is by name)
    if (directory.filter((p) => p.name === only.name).length > 1) continue;
    people[only.name] = { id: only.id, kind: only.kind };
    if (only.name !== name) draft = renamePerson(draft, name, only.name);
  }
  return { draft, people };
}

/** The first name in the draft that fits several people — the chat asks about it. */
export function personQuestion(draft: AskDraft, people: People, directory: readonly AskDirectoryPerson[]): PersonQuestion | null {
  if (draft.intent !== "new_request" && draft.intent !== "edit_request") return null;
  for (const name of draftNames(draft)) {
    if (people[name]) continue;
    const candidates = fits(name, directory);
    if (candidates.length > 1) return { asked: name, candidates };
  }
  return null;
}
