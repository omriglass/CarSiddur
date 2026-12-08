import { describe, expect, it } from "vitest";

import { he, tv } from "@/i18n/he";

import { gapLabel, gapRefusal, stopPassengers, stopPlaceOf, stopSummaryLines } from "./rideStop";

const base = { ok: true, after: 0, from_name: "מצר", to_name: "בנימינה", added_minutes: 10, eta: "2026-12-10T06:20:00Z",
  starts_at: "2026-12-10T05:15:00Z", ends_at: "2026-12-10T15:00:00Z", new_starts_at: "2026-12-10T05:00:00Z", new_ends_at: "2026-12-10T15:00:00Z",
  notify: ["נגה"] };

describe("rideStop", () => {
  it("takes a list place by id and free text trimmed", () => {
    expect(stopPlaceOf({ presetId: "p1", name: "x" })).toEqual({ placeId: "p1", placeText: null });
    expect(stopPlaceOf({ freeText: "  הבית של דנה " })).toEqual({ placeId: null, placeText: "הבית של דנה" });
    expect(stopPlaceOf({ freeText: " " })).toBeNull();
    expect(stopPlaceOf(null)).toBeNull();
  });

  it("people get off at the stop on the way there and on at it on the way back", () => {
    const people = [{ person_id: "a", display_name: "נגה", seat_kind: "adult" as const, leg: "both" as const, board_place_id: "old" }];
    expect(stopPassengers(people, "out", { placeId: "p1", placeText: null })).toEqual([
      { person_id: "a", child_id: undefined, display_name: "נגה", seat_kind: "adult", leg: "out", alight_place_id: "p1" }]);
    expect(stopPassengers(people, "return", { placeId: null, placeText: "שם" })[0]).toMatchObject({ leg: "return", board_place_text: "שם" });
  });

  it("names the gap and lists the moved start and who is told", () => {
    expect(gapLabel(base)).toBe("בין מצר לבנימינה");
    const lines = stopSummaryLines(base);
    expect(lines[0]).toContain("~");
    expect(lines[0]).toContain("במקום");
    expect(lines[1]).toContain("נגה");
    expect(stopSummaryLines({ ...base, new_starts_at: base.starts_at, notify: [] })).toEqual([expect.not.stringContaining("במקום"), he.rideStop.nobody]);
    // people added with the stop: everyone on the ride is told, each name once
    expect(stopSummaryLines(base, ["נגה", "דנה"])[1]).toBe(tv("rideStop.told", { names: "נגה, דנה" }));
  });

  it("says why a gap cannot be used", () => {
    expect(gapRefusal(base)).toBeNull();
        expect(gapRefusal({ ...base, ok: false, error: "something" })).toBe(he.errors.invalidRideStop);
  });
});
