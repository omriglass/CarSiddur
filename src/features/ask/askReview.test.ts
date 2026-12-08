import { describe, expect, it } from "vitest";

import { draftToExpect, formatExpectValue, parseExpectValue, problemsOf, reviewRows, type ReviewTurn } from "./askReview";
import type { AskDraft } from "./types";

const NOW = new Date("2026-12-08T12:00:00Z");
const draft = (over: Partial<AskDraft>): AskDraft => ({ intent: "new_request", target_ride: null, ride_choices: [], flags: [], ...over }) as AskDraft;
let n = 0;
function turn(over: Partial<ReviewTurn> = {}): ReviewTurn {
  n++;
  return {
    id: `t${n}`, conversationId: "c1", position: 1, createdAt: "2026-12-08T11:30:00Z", memberName: "x", userText: "x",
    draft: draft({}), draftIn: null, flags: [], error: null, promptVersion: "v", model: "m", thumbsDown: false,
    evalExpect: null, outcome: "done", diff: null, rides: null, ...over,
  };
}

describe("review problems", () => {
  it("marks 👎 and our checks' flags on the turn, but not a kept draft or a model that was down", () => {
    const thumbs = turn({ thumbsDown: true });
    const flagged = turn({ conversationId: "c2", flags: ["date_dropped"] });
    const quiet = turn({ conversationId: "c3", flags: ["kept_previous", "model_failed:m:unavailable:503"] });
    const failed = turn({ conversationId: "c4", draft: null, error: "unavailable" });
    const p = problemsOf([thumbs, flagged, quiet, failed], NOW);
    expect([...p.get(thumbs.id)!]).toEqual(["thumbs"]);
    expect([...p.get(flagged.id)!]).toEqual(["flagged"]);
    expect(p.get(quiet.id)!.size).toBe(0);
    expect([...p.get(failed.id)!]).toEqual(["flagged"]);
  });

  it("puts a correction and an abandoned conversation on its last new / edit turn only", () => {
    const first = turn({ conversationId: "c5", position: 1, diff: { returnTime: { from: "14:00", to: "15:00" } } });
    const last = turn({ conversationId: "c5", position: 2, diff: { returnTime: { from: "14:00", to: "15:00" } } });
    const question = turn({ conversationId: "c5", position: 3, draft: draft({ intent: "siddur_question" }), diff: { a: { from: 1, to: 2 } } });
    const p = problemsOf([first, last, question], NOW);
    expect(p.get(first.id)!.size).toBe(0);
    expect([...p.get(last.id)!]).toEqual(["corrected"]);
    expect(p.get(question.id)!.size).toBe(0);
  });

  it("calls a conversation abandoned when closed or cancelled, or left open for an hour; a question alone never", () => {
    const closed = turn({ conversationId: "c6", outcome: "closed" });
    const recentOpen = turn({ conversationId: "c7", outcome: "to_form" });
    const oldOpen = turn({ conversationId: "c8", outcome: "to_form", createdAt: "2026-12-08T10:00:00Z" });
    const askOnly = turn({ conversationId: "c9", outcome: "closed", draft: draft({ intent: "find_ride" }) });
    const p = problemsOf([closed, recentOpen, oldOpen, askOnly], NOW);
    expect([...p.get(closed.id)!]).toEqual(["abandoned"]);
    expect(p.get(recentOpen.id)!.size).toBe(0);
    expect([...p.get(oldOpen.id)!]).toEqual(["abandoned"]);
    expect(p.get(askOnly.id)!.size).toBe(0);
  });

  it("lists problems first, then the newest, and filters", () => {
    const fine = turn({ conversationId: "d1", createdAt: "2026-12-08T11:59:00Z" });
    const one = turn({ conversationId: "d2", thumbsDown: true, createdAt: "2026-12-08T11:00:00Z" });
    const two = turn({ conversationId: "d3", thumbsDown: true, flags: ["time_dropped"], createdAt: "2026-12-08T10:59:00Z" });
    expect(reviewRows([fine, one, two], "all", NOW).map((r) => r.turn.id)).toEqual([two.id, one.id, fine.id]);
    expect(reviewRows([fine, one, two], "flagged", NOW).map((r) => r.turn.id)).toEqual([two.id]);
  });
});

describe("the right answer", () => {
  it("turns the draft into the evaluation format, only what it set", () => {
    expect(draftToExpect(draft({
      date: "2026-12-09", time: "10:00", time_mode: "arrive_by", destination: { text: "בנימינה", list_name: "בנימינה" },
      origin: { text: "מצר", list_name: null }, people: ["דנה כהן"], guests: [],
      stops: [{ leg: "out", text: "זכרון", list_name: "זכרון יעקב", time: "09:00", time_mode: "arrive_by" }],
      riders: [{ name: "רות", leg: "return", board_at: null, alight_at: "בנימינה" }],
      fallback: { kind: "manage", place: null, arrive_by: null, pickup_at: null, pickup_place: null },
      ride_description: "נפגשים בשער", flags: ["kept_previous"],
    } as Partial<AskDraft>))).toEqual({
      intent: "new_request", date: "2026-12-09", time: "10:00", time_mode: "arrive_by", destination: "בנימינה",
      origin: { list_name: null, text_contains: "מצר" }, people: ["דנה כהן"],
      stops: [{ leg: "out", place: "זכרון יעקב", time: "09:00" }],
      riders: [{ name: "רות", leg: "return", alight_at: "בנימינה" }],
      fallback: { kind: "manage" }, ride_description: { contains: "נפגשים בשער" },
    });
    expect(draftToExpect(null)).toEqual({ intent: "unclear" });
  });

  it("edits a field as words or JSON", () => {
    expect(formatExpectValue("10:00")).toBe("10:00");
    expect(formatExpectValue(["a", "b"])).toBe('["a","b"]');
    expect(parseExpectValue("10:00")).toBe("10:00");
    expect(parseExpectValue("2026-12-09")).toBe("2026-12-09");
    expect(parseExpectValue("2")).toBe(2);
    expect(parseExpectValue(" null ")).toBeNull();
    expect(parseExpectValue("")).toBeNull();
    expect(parseExpectValue('{"list_name":null,"text_contains":"מצר"}')).toEqual({ list_name: null, text_contains: "מצר" });
  });
});
