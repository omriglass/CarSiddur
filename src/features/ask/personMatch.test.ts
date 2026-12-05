import { describe, expect, it } from "vitest";

import { matchDraftPeople, personQuestion, renamePerson } from "./personMatch";
import type { AskDraft } from "./types";

const draft = (over: Partial<AskDraft>): AskDraft => ({
  intent: "new_request", target_ride: null, ride_choices: [], flags: [], people: [], remove_people: [], stops: [], needs: [], ...over,
});
const directory = [
  { id: "p-dana-c", name: "Dana Cohen", kind: "member" as const },
  { id: "p-dana-l", name: "Dana Levi", kind: "member" as const },
  { id: "p-omer", name: "Omer Bar", kind: "member" as const },
  { id: "c-noa", name: "Noa Glass", kind: "child" as const },
];
const none = new Set<string>();

describe("matchDraftPeople", () => {
  it("completes a name that fits one person in the department, even one the model did not know", () => {
    const { draft: out, people } = matchDraftPeople({ draft: draft({ people: ["Omer"], riders: [{ name: "Omer", leg: "out", board_at: null, alight_at: null }] }),
      people: {}, directory, typed: ["with Omer"], chosen: none });
    expect(out.people).toEqual(["Omer Bar"]);
    expect(out.riders?.[0]?.name).toBe("Omer Bar");
    expect(people["Omer Bar"]).toEqual({ id: "p-omer", kind: "member" });
  });

  it("leaves a name that fits several people as typed, and asks about it", () => {
    const { draft: out, people } = matchDraftPeople({ draft: draft({ people: ["Dana"] }), people: {}, directory, typed: ["with Dana"], chosen: none });
    expect(out.people).toEqual(["Dana"]);
    expect(personQuestion(out, people, directory)).toEqual({ asked: "Dana", candidates: [directory[0], directory[1]] });
  });

  it("undoes the model's guess when only the first name was typed and it fits others", () => {
    const { draft: out, people } = matchDraftPeople({ draft: draft({ people: ["Dana Cohen"] }),
      people: { "Dana Cohen": { id: "p-dana-c", kind: "member" } }, directory, typed: ["to Haifa with dana tomorrow"], chosen: none });
    expect(out.people).toEqual(["Dana"]);
    expect(personQuestion(out, people, directory)?.asked).toBe("Dana");
  });

  it("keeps a known name the member wrote in full, or picked in the chat", () => {
    const known = { "Dana Cohen": { id: "p-dana-c", kind: "member" as const } };
    expect(matchDraftPeople({ draft: draft({ people: ["Dana Cohen"] }), people: known, directory, typed: ["with Dana Cohen"], chosen: none }).draft.people)
      .toEqual(["Dana Cohen"]);
    expect(matchDraftPeople({ draft: draft({ people: ["Dana Cohen"] }), people: known, directory, typed: ["with Dana"], chosen: new Set(["Dana Cohen"]) }).draft.people)
      .toEqual(["Dana Cohen"]);
  });

  it("leaves an unknown name, a siddur question and guests alone", () => {
    expect(matchDraftPeople({ draft: draft({ people: ["Ruth"] }), people: {}, directory, typed: ["Ruth"], chosen: none }).draft.people).toEqual(["Ruth"]);
    const siddur = draft({ intent: "siddur_question", people: ["Dana"] });
    expect(matchDraftPeople({ draft: siddur, people: {}, directory, typed: ["Dana"], chosen: none }).draft).toBe(siddur);
    expect(personQuestion(siddur, {}, directory)).toBeNull();
    expect(personQuestion(draft({ guests: ["Dana"] }), {}, directory)).toBeNull();
  });
});

describe("renamePerson", () => {
  it("renames the person everywhere on the request", () => {
    const out = renamePerson(draft({ people: ["Dana", "Noa Glass"], for_person: "Dana", riders: [{ name: "Dana", leg: "return", board_at: null, alight_at: null }] }),
      "Dana", "Dana Levi");
    expect(out.people).toEqual(["Dana Levi", "Noa Glass"]);
    expect(out.for_person).toBe("Dana Levi");
    expect(out.riders?.[0]?.name).toBe("Dana Levi");
  });
});
