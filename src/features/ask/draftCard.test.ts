import { describe, expect, it } from "vitest";

import { he, tv } from "@/i18n/he";

import { buildDraftCard, rideChoices, rideLabel } from "./draftCard";
import type { AskDraft, AskRide } from "./types";

const draft = (over: Partial<AskDraft>): AskDraft => ({
  intent: "new_request", target_ride: null, ride_choices: [], flags: [], people: [], remove_people: [], stops: [], needs: [], ...over,
});
const rides: AskRide[] = [
  { ref: "RIDE_1", date: "2026-11-22", weekday: "Sunday", start: "08:00", end: "12:00", trip_type: "round_trip", origin: "נבו", destination: "חיפה", stops: [], people: [] },
  { ref: "RIDE_2", date: "2026-11-22", weekday: "Sunday", start: "16:00", end: "18:00", trip_type: "round_trip", origin: "נבו", destination: "בנימינה", stops: [], people: [] },
];

describe("buildDraftCard", () => {
  it("marks what is missing and asks the model's question", () => {
    const card = buildDraftCard(draft({ date: "2026-11-23", ask: "what_place" }), null, rides)!;
    expect(card.kind).toBe("new");
    expect(card.rows.find((r) => r.key === "where")?.value).toBeNull();
    expect(card.question).toBe("what_place");
    expect(card.complete).toBe(false);
  });

  it("never asks when they come back, shows an estimated return as such, and highlights what the turn changed", () => {
    const first = draft({ date: "2026-11-23", destination: { text: "בנימינה", list_name: "בנימינה" }, time: "10:00", time_mode: "arrive_by" });
    const card = buildDraftCard(first, null, rides)!;
    expect(card.question).toBeNull();
    expect(card.rows.find((r) => r.key === "time")?.value).toBe("להגיע עד 10:00");
    const estimated = buildDraftCard({ ...first, return_time: "13:00" }, null, rides, { draft: true })!;
    expect(estimated.rows.find((r) => r.key === "back")?.value).toBe(tv("ask.backAssumed", { time: "13:00" }));
    expect(estimated.complete).toBe(true);
    const second = buildDraftCard({ ...first, return_time: "14:00" }, first, rides)!;
    expect(second.question).toBeNull();
    expect(second.complete).toBe(true);
    expect(second.rows.filter((r) => r.changed).map((r) => r.key)).toEqual(["back"]);
    expect(second.summary).toContain("בנימינה");
  });

  it("an edit shows the ride and the change as before → after", () => {
    const card = buildDraftCard(draft({ intent: "edit_request", target_ride: "RIDE_1", return_time: "13:00",
      stops: [{ leg: "return", text: "סופר", list_name: null }] }), null, rides)!;
    expect(card.kind).toBe("edit");
    expect(card.rows[0]?.value).toBe(rideLabel(rides[0]!));
    expect(card.rows.find((r) => r.key === "back")).toMatchObject({ value: "13:00", old: "12:00" });
    expect(card.rows.find((r) => r.key === "stops")?.value).toContain("לא ברשימה");
  });

  it("no card for a find / cancel / unclear answer, and the ride chips only when asked", () => {
    expect(buildDraftCard(draft({ intent: "unclear" }), null, rides)).toBeNull();
    const asking = draft({ intent: "edit_request", ask: "which_ride", ride_choices: ["RIDE_2", "RIDE_1"] });
    expect(buildDraftCard(asking, null, rides)).toBeNull();
    expect(rideChoices(asking, rides).map((r) => r.ref)).toEqual(["RIDE_2", "RIDE_1"]);
  });
});

describe("buildDraftCard: the leave hour, the driver, the details for everyone", () => {
  it("shows each in the approved words (owner 2026-12-05)", () => {
    const fresh = buildDraftCard(draft({ date: "2026-11-23", destination: { text: "חיפה", list_name: "חיפה" }, time: "09:00",
      return_time: "13:00", return_time_mode: "leave", ride_description: "נפגשים בשער" }), null, rides)!;
    expect(fresh.rows.find((r) => r.key === "back")?.value).toBe(tv("requestSentence.recapLeaveThere", { time: "13:00" }));
    expect(fresh.rows.find((r) => r.key === "description")).toMatchObject({ label: he.quickRequest.rideDescription, value: "“נפגשים בשער”" });
    const edit = buildDraftCard(draft({ intent: "edit_request", target_ride: "RIDE_1", driver: "דנה כהן" }), null, rides)!;
    expect(edit.rows.find((r) => r.key === "driver")).toMatchObject({ label: he.ask.row.driver, value: "דנה כהן" });
    const me = buildDraftCard(draft({ intent: "edit_request", target_ride: "RIDE_1", driver: "me" }), null, rides)!;
    expect(me.rows.find((r) => r.key === "driver")?.value).toBe(he.requestSentence.me);
  });
});

describe("buildDraftCard: flexibility", () => {
  const ready = draft({ date: "2026-11-23", destination: { text: "x", list_name: "x" }, time: "10:00", return_time: "12:00" });
  it("asks once it may, when nothing else is open, without blocking the form", () => {
    expect(buildDraftCard(ready, null, rides)!.question).toBeNull();
    const card = buildDraftCard(ready, null, rides, {}, { askFlex: true })!;
    expect(card.question).toBe("what_flex");
    expect(card.complete).toBe(true);
    expect(buildDraftCard({ ...ready, time: null, ask: "what_time" }, null, rides, {}, { askFlex: true })!.question).toBe("what_time");
    expect(buildDraftCard({ ...ready, flex: { leg: "both", early_minutes: 0, late_minutes: 0, all_day: false } }, null, rides, {}, { askFlex: true })!.question).toBeNull();
  });

  it("shows the flexibility row and a window in place of the times", () => {
    const flexRow = (flex: AskDraft["flex"]) => buildDraftCard({ ...ready, flex }, null, rides)!.rows.find((r) => r.key === "flex")?.value;
    expect(flexRow({ leg: "both", early_minutes: 60, late_minutes: 60, all_day: false })).toBe(tv("requestSentence.flexBrief", { amount: he.requestSentence.flexChip["60"] }));
    expect(flexRow({ leg: "both", early_minutes: 0, late_minutes: 0, all_day: false })).toBe(he.ask.flexNone);
    expect(flexRow({ leg: "out", early_minutes: null, late_minutes: null, all_day: true })).toBe(tv("ask.flexOut", { flex: he.requestSentence.flexChip.any }));
    const windowCard = buildDraftCard({ ...ready, time: null, return_time: null, window: { hours: 3, start: "09:00", end: "13:00" } }, null, rides)!;
    expect(windowCard.rows.find((r) => r.key === "time")?.value).toBe(`${tv("requestSentence.window.hours", { n: "3" })} ${he.requestSentence.window.between} 09:00 ${he.requestSentence.window.forPrefix}13:00`);
    expect(windowCard.rows.some((r) => r.key === "back")).toBe(false);
    expect(windowCard.complete).toBe(true);
  });
});

describe("buildDraftCard: the rest of the form", () => {
  const ready = draft({ date: "2026-11-22", destination: { text: "x", list_name: "x" }, time: "10:00", return_time: "12:00" });
  const value = (over: Partial<AskDraft>, key: string) => buildDraftCard({ ...ready, ...over }, null, rides)!.rows.find((r) => r.key === key)?.value;
  it("shows each field in the form's words", () => {
    expect(value({ return_date: "2026-11-24" }, "until")).toContain(tv("request.multiDayBadge", { count: "3" }));
    expect(value({ ride_type: "Health" }, "rideType")).toBe("Health");
    expect(value({ car: "Skoda" }, "car")).toBe(tv("excelExport.sentence.preferredCar", { name: "Skoda" }));
    expect(value({ repeat_weeks: 2 }, "repeat")).toBe(tv("request.repeatEvery", { weeks: he.request.repeatWeeksTwo }));
    expect(value({ fallback: { kind: "manage", place: null, arrive_by: null, pickup_at: null, pickup_place: null } }, "fallback")).toBe(he.planB.kind.manage);
    expect(value({ fallback: { kind: "alternative", place: { text: "B", list_name: "B" }, arrive_by: "09:00", pickup_at: "13:00", pickup_place: null } }, "fallback"))
      .toBe(`${he.planB.kind.alternative} ${he.planB.toPrefix}B ${he.planB.untilPrefix} 09:00 ${he.planB.pickupWords} ${he.planB.samePlaceChip} ${he.planB.atPrefix}13:00`);
    expect(value({ keep_car: true }, "where")).toContain(tv("keepCar.note", { place: "x" }));
  });
  it("the who row: filed for someone, guests, one-leg riders and seats", () => {
    const who = value({ for_person: "Dana", people: ["Dana"], guests: ["Ruth"], riders: [{ name: "Ruth", leg: "return", board_at: null, alight_at: null }], child_seats: 1 }, "who");
    expect(who).toBe(`${tv("request.filedFor", { name: "Dana" })}, Ruth (${he.addPassengers.part.return}) · ${tv("rideDetail.person.childSeats", { count: "1" })}`);
    expect(value({ stops: [{ leg: "out", text: "post", list_name: "post", time: "10:00", time_mode: "arrive_by" }] }, "stops")).toBe(`post (${tv("ask.arriveBy", { time: "10:00" })})`);
  });
});

