import { describe, expect, it } from "vitest";

import { REQUEST_FORM_DEFAULTS, type RequestFormValues } from "@/features/requests/schema";

import { applyDraftEdit, draftToNewRequest, formDiff, sentSnapshot, toQuarter, weekStartOfDay } from "./draftToForm";
import type { AskDraft } from "./types";

const catalog = {
  destinations: [{ id: "d-haifa", name: "חיפה" }, { id: "d-bin", name: "בנימינה" }],
  people: { Noa: { id: "c-noa", kind: "child" as const }, Dana: { id: "p-dana", kind: "member" as const }, Yael: null },
};
const draft = (over: Partial<AskDraft>): AskDraft => ({
  intent: "new_request", target_ride: null, ride_choices: [], flags: [], people: [], remove_people: [], stops: [], needs: [], ...over,
});
const base: RequestFormValues = {
  ...REQUEST_FORM_DEFAULTS, departmentId: "dep", weekStart: "2026-11-22", day: "2026-11-23", dayIndex: 1, rideTypeId: "rt",
  destination: { presetId: "d-haifa", name: "חיפה" }, origin: { freeText: "" }, companions: ["p-x"], children: [], childSeats: 0,
};

describe("draftToNewRequest", () => {
  it("fills day, week, arrive-by time, place and trip type", () => {
    const { patch, weekStart } = draftToNewRequest(draft({ date: "2026-11-26", time: "09:50", time_mode: "arrive_by",
      destination: { text: "binyamina", list_name: "בנימינה" }, trip_type: "drop_off" }), catalog);
    expect(weekStart).toBe("2026-11-22");
    expect(patch).toMatchObject({ day: "2026-11-26", departAnchor: "arrive", arriveByTime: "09:45",
      destination: { presetId: "d-bin", name: "בנימינה" }, tripType: "drop_off", dropOffPickup: false, tripShape: "one_way_to" });
  });

  it("keeps an unlisted place as typed text and an unknown or ambiguous name out of the form", () => {
    const { patch, unresolved } = draftToNewRequest(draft({ destination: { text: "the clinic", list_name: null },
      people: ["Dana", "Noa", "Yael", "Avi"], needs: ["large_trunk"], time: "10:00", return_time: "13:10" }), catalog);
    expect(patch.destination).toEqual({ freeText: "the clinic" });
    expect(patch).toMatchObject({ companions: ["p-dana"], children: ["c-noa"], childSeats: 1, luggage: true,
      departAnchor: "leave", departTime: "10:00", returnTime: "13:15" });
    expect(unresolved).toEqual(["Yael", "Avi"]);
  });

  it("rounds to the 15-minute grid and finds the Sunday", () => {
    expect(toQuarter("23:55")).toBe("23:45");
    expect(toQuarter("09:59", "down")).toBe("09:45");
    expect(weekStartOfDay("2026-11-28")).toBe("2026-11-22");
    expect(weekStartOfDay("2026-11-22")).toBe("2026-11-22");
  });
});

describe("applyDraftEdit", () => {
  it("changes only what the draft changes", () => {
    const { values } = applyDraftEdit(base, draft({ intent: "edit_request", return_time: "13:00" }), catalog);
    expect(values).toEqual({ ...base, returnAnchor: "arrive", returnTime: "13:00" });
  });

  it("adds stops and people, removes people, switches the trip type", () => {
    const { values } = applyDraftEdit(base, draft({ intent: "edit_request", trip_type: "one_way",
      stops: [{ leg: "return", text: "supermarket", list_name: null }], people: ["Noa"], remove_people: ["Dana"] }),
      { ...catalog, people: { ...catalog.people, Dana: { id: "p-x", kind: "member" } } });
    expect(values).toMatchObject({ tripType: "one_way", tripShape: "one_way_to", returnStops: [{ freeText: "supermarket" }],
      companions: [], children: ["c-noa"], childSeats: 1 });
  });
});

describe("the return hour, the driver and the details for everyone (owner 2026-12-05)", () => {
  it("'leaving Haifa at 13' fills the form's leave-there hour; a back-home hour clears it", () => {
    const { patch } = draftToNewRequest(draft({ time: "09:00", return_time: "13:05", return_time_mode: "leave" }), catalog);
    expect(patch).toMatchObject({ returnAnchor: "leave", leaveDestTime: "13:00" });
    expect(patch.returnTime).toBeUndefined();
    const leaving = { ...base, returnAnchor: "leave" as const, leaveDestTime: "13:00", returnTime: "14:00" };
    expect(applyDraftEdit(leaving, draft({ intent: "edit_request", return_time: "15:00" }), catalog).values)
      .toMatchObject({ returnAnchor: "arrive", returnTime: "15:00", leaveDestTime: undefined });
  });

  it("'Dana will drive' picks her, adding her to the ride; 'I'll drive' is the member; a child or unknown name is left out", () => {
    const dana = applyDraftEdit(base, draft({ intent: "edit_request", driver: "Dana" }), catalog, { selfId: "p-me", requesterId: "p-me" });
    expect(dana.values).toMatchObject({ driverId: "p-dana", companions: ["p-x", "p-dana"] });
    const me = applyDraftEdit({ ...base, includeMe: false }, draft({ intent: "edit_request", driver: "me" }), catalog, { selfId: "p-me", requesterId: "p-me" });
    expect(me.values).toMatchObject({ driverId: "p-me", includeMe: true, companions: ["p-x"] });
    const companion = applyDraftEdit(base, draft({ intent: "edit_request", driver: "me" }), catalog, { selfId: "p-x", requesterId: "p-owner" });
    expect(companion.values).toMatchObject({ driverId: "p-x", companions: ["p-x"] });
    const child = applyDraftEdit(base, draft({ intent: "edit_request", driver: "Noa" }), catalog);
    expect(child.values.driverId).toBeUndefined();
    expect(child.unresolved).toEqual(["Noa"]);
  });

  it("the details for everyone fill the ride's description, new or edited", () => {
    expect(draftToNewRequest(draft({ ride_description: "We meet at the gate" }), catalog).patch.rideDescription).toBe("We meet at the gate");
    expect(applyDraftEdit(base, draft({ intent: "edit_request", ride_description: "Bring a coat" }), catalog).values.rideDescription).toBe("Bring a coat");
  });
});

describe("formDiff", () => {
  it("lists the fields the member changed in the form, and the snapshot never carries the note", () => {
    const understood = { day: "2026-11-23", departTime: "10:00" };
    const sent = { ...base, notes: "secret", departTime: "10:30" };
    expect(formDiff(understood, sent)).toEqual({ departTime: { from: "10:00", to: "10:30" } });
    expect(sentSnapshot(sent)).not.toHaveProperty("notes");
  });
});

describe("flexibility and a window into the form", () => {
  it("fills both legs, or the one leg said; all day is 'any'", () => {
    expect(draftToNewRequest(draft({ flex: { leg: "both", early_minutes: 30, late_minutes: 60, all_day: false } }), catalog).patch)
      .toMatchObject({ flexDepartEarly: 30, flexDepartLate: 60, flexReturnEarly: 30, flexReturnLate: 60 });
    const back = draftToNewRequest(draft({ flex: { leg: "return", early_minutes: null, late_minutes: null, all_day: true } }), catalog).patch;
    expect(back).toMatchObject({ flexReturnEarly: "any", flexReturnLate: "any" });
    expect(back).not.toHaveProperty("flexDepartEarly");
  });

  it("a window opens the form in window mode; an edit takes the flexibility too", () => {
    expect(draftToNewRequest(draft({ window: { hours: 3, start: "09:00", end: "13:00" } }), catalog).patch)
      .toMatchObject({ timeMode: "window", windowHours: 3, windowStart: "09:00", windowEnd: "13:00" });
    const { values } = applyDraftEdit(base, draft({ intent: "edit_request", flex: { leg: "out", early_minutes: 15, late_minutes: 15, all_day: false } }), catalog);
    expect(values).toMatchObject({ flexDepartEarly: 15, flexDepartLate: 15, flexReturnEarly: base.flexReturnEarly });
  });
});

describe("the rest of the form (chat = form)", () => {
  const lists = { ...catalog, rideTypes: [{ id: "rt-health", name: "Health" }], cars: [{ id: "car-skoda", name: "Skoda" }] };
  it("ride type, car, several days, seats, repeat, guests, keep car", () => {
    const { patch } = draftToNewRequest(draft({ date: "2026-11-23", ride_type: "Health", car: "Skoda", return_date: "2026-11-25",
      people: ["Noa"], child_seats: 1, boosters: 2, repeat_weeks: 2, guests: ["Ruth", "Avi"], keep_car: true }), lists);
    expect(patch).toMatchObject({ rideTypeId: "rt-health", preferredCarId: "car-skoda", preferSpecificCar: true, returnDay: "2026-11-25",
      children: ["c-noa"], childSeats: 2, legacyChildSeats: 1, boosters: 2, repeatWeekly: true, repeatEveryWeeks: 2, guestNames: "Ruth\nAvi", keepCarAtDestination: true });
    expect(draftToNewRequest(draft({ repeat_weeks: 1 }), lists).patch).not.toHaveProperty("repeatEveryWeeks");
  });

  it("plan B, 'I'll manage', filing for someone else", () => {
    expect(draftToNewRequest(draft({ fallback: { kind: "manage", place: null, arrive_by: null, pickup_at: null, pickup_place: null } }), lists).patch.fallback).toBe("manage");
    const { patch } = draftToNewRequest(draft({ fallback: { kind: "alternative", place: { text: "x", list_name: "בנימינה" }, arrive_by: "08:50", pickup_at: "13:05", pickup_place: null } }), lists);
    expect(patch).toMatchObject({ fallback: "alternative", altPlace: { presetId: "d-bin", name: "בנימינה" }, altArriveBy: "08:45", altPickup: true, altPickupAt: "13:00" });
    const behalf = draftToNewRequest(draft({ for_person: "Dana", people: ["Noa"] }), lists);
    expect(behalf.patch).toMatchObject({ includeMe: false, companions: ["p-dana"] });
    expect(draftToNewRequest(draft({ for_person: "Yael" }), lists).unresolved).toContain("Yael");
  });

  it("one-leg riders become rider rows; stop hours are keyed by leg and place", () => {
    const { patch } = draftToNewRequest(draft({ people: ["Dana"], guests: ["Ruth"],
      riders: [{ name: "Dana", leg: "return", board_at: "חיפה", alight_at: null }, { name: "Ruth", leg: "out", board_at: null, alight_at: "the mall" }],
      stops: [{ leg: "out", text: "post", list_name: null, time: "10:05", time_mode: "arrive_by" }] }), lists);
    expect(patch.riders).toEqual([
      { rider_key: "companion:p-dana", leg: "return", rides: true, board_place_id: "d-haifa", board_place_text: null, alight_place_id: null, alight_place_text: null },
      { rider_key: "companion:p-dana", leg: "out", rides: false },
      { rider_key: "guest:1", leg: "out", rides: true, board_place_id: null, board_place_text: null, alight_place_id: null, alight_place_text: "the mall" },
      { rider_key: "guest:1", leg: "return", rides: false },
    ]);
    expect(patch.stopHours).toEqual({ "out|t:post": { anchor: "arrive", time: "10:00", flex: 0, stay: null } });
  });

  it("an edit adds guests and seats on top of the request's own", () => {
    const { values } = applyDraftEdit({ ...base, guestNames: "Ruth", children: ["c-noa"], childSeats: 1 }, draft({ intent: "edit_request", guests: ["Avi"], child_seats: 1, ride_type: "Health" }), lists);
    expect(values).toMatchObject({ guestNames: "Ruth\nAvi", childSeats: 2, legacyChildSeats: 1, rideTypeId: "rt-health" });
  });
});

