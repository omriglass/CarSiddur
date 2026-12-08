// AI3 (REQ item 288): our checks on a fix answer — distinct alternatives only, the history hint in refs and never in the
// card, the prompt text. Fixture: the AI2 showcase week (fake data, scripts/ai-eval/plan/fixture-context.json).
import { describe, expect, it } from "vitest";

import fixture from "../../scripts/ai-eval/plan/fixture-context.json";
import { fixHistory, fixPromptText, fixShape, normalizeFix } from "../../supabase/functions/_shared/askFix";
import { parsePlanAnswer, resolvePlanSteps, type PlanContext, type PlanRawWeek, type PlanRefs } from "../../supabase/functions/_shared/askPlan";

const context = fixture.context as unknown as PlanContext;
const refs = fixture.refs as unknown as PlanRefs;
const waiting = context.waiting[0]!;

describe("normalizeFix", () => {
  it("keeps distinct alternatives and drops one that only moves the same steps to other hours", () => {
    const { alternatives, nearCopies } = normalizeFix({
      alternatives: [
        { title: "a", idea: "x", steps: [{ op: "place_waiting", request: waiting.ref, car: "c1", start: "08:15" }] },
        { title: "b", idea: "y", steps: [{ op: "place_waiting", request: waiting.ref, car: "c1", start: "08:30" }] },
        { title: "c", idea: "z", steps: [{ op: "place_waiting", request: waiting.ref, car: "c2" }] },
      ],
    }, context);
    expect(alternatives.map((a) => a.title)).toEqual(["a", "c"]);
    expect(nearCopies).toBe(1);
  });

  it("drops unknown refs like a plan, keeps at most three, and passes the note", () => {
    const { alternatives, note } = normalizeFix({
      alternatives: [
        { title: "bad", idea: "", steps: [{ op: "place_waiting", request: "q999", car: "c1" }] },
        ...["c1", "c2", "c3", "c4"].map((car) => ({ title: car, idea: "", steps: [{ op: "place_waiting", request: waiting.ref, car }] })),
      ],
      note: " n ",
    }, context);
    expect(alternatives.map((a) => a.title)).toEqual(["c1", "c2"]);
    expect(note).toBe("n");
  });

  it("an empty answer is no alternative with the model's note", () => {
    expect(normalizeFix({ alternatives: [], note: "x" }, context)).toEqual({ alternatives: [], note: "x", nearCopies: 0 });
  });
});

describe("fixShape", () => {
  it("ignores hours and step order", () => {
    expect(fixShape([{ op: "move_ride", ride: "r1", start: "08:00" }, { op: "set_driver", ride: "r2", person: "p1" }]))
      .toBe(fixShape([{ op: "set_driver", ride: "r2", person: "p1" }, { op: "move_ride", ride: "r1", start: "09:15" }]));
  });
});

describe("fixHistory", () => {
  const raw = (history: PlanRawWeek["history"]) => ({ history } as unknown as PlanRawWeek);
  it("names people by ref and keeps only people and places of this week", () => {
    const [ref, id] = Object.entries(refs.people)[0]!;
    const place = context.rides[0]!.places[1]!;
    const history = fixHistory(raw({
      weeks: 8,
      people: [{ id, requests: 6, cancelled: 4, cancelled_last_day: 3, changes_accepted: 1, changes_declined: 0 }, { id: "not-here", requests: 9, cancelled: 0, cancelled_last_day: 0, changes_accepted: 0, changes_declined: 0 }],
      places: [{ place, requests: 10, cancelled: 0 }, { place: "elsewhere", requests: 7, cancelled: 2 }],
    }), refs, context);
    expect(history?.people).toEqual({ [ref]: { requests: 6, cancelled: 4, cancelled_last_day: 3, changes_accepted: 1, changes_declined: 0 } });
    expect(Object.keys(history?.places ?? {})).toEqual([place]);
    expect(JSON.stringify(history)).not.toContain(id);
  });

  it("is absent without history", () => {
    expect(fixHistory(raw(null), refs, context)).toBeNull();
  });
});

describe("fixPromptText", () => {
  it("puts the history in a private section only when given", () => {
    expect(fixPromptText(context, "x")).not.toContain("HISTORY (private");
    expect(fixPromptText(context, "x", { weeks: 8, people: {}, places: {} })).toContain("HISTORY (private, never mention)");
  });
});

describe("resolvePlanSteps", () => {
  it("turns refs into ids and days into dates", () => {
    const [step] = resolvePlanSteps([{ op: "swap_cars", day: "d1", car_a: "c1", car_b: "c2" }], refs, context);
    expect(step).toEqual({ op: "swap_cars", day: context.week[1]!.date, car_a: refs.cars.c1, car_b: refs.cars.c2 });
  });
});

describe("parsePlanAnswer (pasted from a chat app)", () => {
  // the owner's paste 2026-12-08: markdown-escaped brackets
  const pasted = String.raw`{"alternatives":\[{"title":"t1","idea":"i1","steps":\[\]},{"title":"t2","idea":"i2","steps":\[\]}\],"note":null}`;
  it("undoes markdown escapes, keeps real JSON escapes", () => {
    expect(parsePlanAnswer(pasted)).toEqual({ alternatives: [{ title: "t1", idea: "i1", steps: [] }, { title: "t2", idea: "i2", steps: [] }], note: null });
    expect(parsePlanAnswer(String.raw`{"note":"a \"b\"\nc"}`)).toEqual({ note: 'a "b"\nc' });
  });
  it("reads fenced answers, invisible characters and typographic quotes", () => {
    expect(parsePlanAnswer("text\n```json\n{\u200f\"a\":1}\n```")).toEqual({ a: 1 });
    expect(parsePlanAnswer("{\u201ca\u201d:\u00a02}")).toEqual({ a: 2 });
  });
});

describe("normalizeFix: ideas without steps", () => {
  it("are not alternatives; when nothing else is left they become the note", () => {
    const fix = normalizeFix({ alternatives: [{ title: "t1", idea: "i1", steps: [] }, { title: "t2", idea: "i2", steps: [] }], note: null }, context);
    expect(fix.alternatives).toEqual([]);
    expect(fix.note).toBe("t1: i1 · t2: i2");
  });
});
