import { describe, expect, it } from "vitest";

import type { BoardRide } from "@/features/siddur/api";
import { tv } from "@/i18n/he";

import type { MyRequestRow, TemplateSuggestion } from "../api";
import { weekDayKeys } from "./dayColumns";
import { isMyBoardRide, maintenanceCards, requestBlockKind, requestBlocks, rideBlocks, rideWithCarLabel, suggestionBlocks, visibleStartMinutes, withLanes } from "./myWeekItems";

const week = weekDayKeys("2026-10-11");
const NOW = Date.parse("2026-10-11T06:00:00Z");

function request(over: Partial<MyRequestRow>): MyRequestRow {
  return {
    id: "r1", departmentId: "d", weekStart: "2026-10-11", status: "submitted", statusReason: null,
    departAt: "2026-10-12T05:00:00Z", returnAt: "2026-10-12T09:00:00Z", tripType: "round_trip", destination: "חיפה",
    originId: null, originText: null, originName: null, stops: [], legs: [], ride: null, pendingProposal: null,
    seriesId: null, seriesIndex: null, seriesCount: null,
    ...over,
  } as unknown as MyRequestRow;
}

function ride(over: Partial<BoardRide>): BoardRide {
  return {
    id: "ride1", status: "confirmed", car_id: "car1", starts_at: "2026-10-13T05:00:00Z", ends_at: "2026-10-13T08:00:00Z",
    driver_id: null, served: [], passengers: [], needs_driver: false, notes: null, destination_name: "חיפה", origin_name: "נבו",
    series_index: null, series_count: null,
    ...over,
  } as unknown as BoardRide;
}

describe("requestBlockKind", () => {
  it("maps filed and waiting requests", () => {
    expect(requestBlockKind(request({ status: "submitted" }), NOW)).toBe("request");
    expect(requestBlockKind(request({ status: "draft" }), NOW)).toBe("request");
    expect(requestBlockKind(request({ status: "waitlisted" }), NOW)).toBe("waiting");
    expect(requestBlockKind(request({ status: "external" }), NOW)).toBe("waiting");
  });

  it("hides cancelled, withdrawn and denied", () => {
    for (const status of ["cancelled", "withdrawn", "denied"] as const) {
      expect(requestBlockKind(request({ status }), NOW)).toBeNull();
    }
  });

  it("leaves a placed request to its ride", () => {
    expect(requestBlockKind(request({ status: "assigned" }), NOW)).toBeNull();
    expect(requestBlockKind(request({ status: "merged" }), NOW)).toBeNull();
  });

  it("shows only a proposal still awaiting my answer as a proposal", () => {
    const pending = { id: "p", type: "shift", reasonHe: "", expiresAt: null } as MyRequestRow["pendingProposal"];
    expect(requestBlockKind(request({ status: "proposed", pendingProposal: pending }), NOW)).toBe("proposal");
    const expired = { id: "p", type: "shift", reasonHe: "", expiresAt: "2026-10-10T00:00:00Z" } as MyRequestRow["pendingProposal"];
    expect(requestBlockKind(request({ status: "proposed", pendingProposal: expired }), NOW)).toBe("request");
    expect(requestBlockKind(request({ status: "proposed", pendingProposal: null }), NOW)).toBe("request");
  });
});

describe("requestBlocks", () => {
  it("skips a request already served by a ride drawn in the view, per request id, series legs included (one item per trip)", () => {
    expect(requestBlocks([request({})], week, null, NOW, new Set(["r1"]))).toEqual([]);
    const leg2 = request({ id: "leg2", seriesId: "s", seriesIndex: 2, seriesCount: 2 });
    expect(requestBlocks([request({}), leg2], week, null, NOW, new Set(["leg2"]))).toHaveLength(1);
    expect(requestBlocks([request({})], week, null, NOW, new Set(["other"]))).toHaveLength(1);
  });

  it("draws a request from its out time to its return time on its day", () => {
    const [entry] = requestBlocks([request({})], week, null, NOW);
    expect(entry?.block).toMatchObject({ id: "request:r1", carId: "2026-10-12", startMinutes: 480, endMinutes: 720, kind: "request" });
    expect(entry?.target).toMatchObject({ type: "request" });
  });

  it("names the owner of a request I may edit as their editor (REQ §13.202)", () => {
    const [entry] = requestBlocks([request({ editorOf: "דנה" })], week, null, NOW);
    expect(entry?.block.label).toContain(tv("myWeek.kidRideOf", { name: "דנה" }));
  });

  it("draws a request I may only edit in its own look; my own request not (owner 2026-11-09)", () => {
    expect(requestBlocks([request({ editorOf: "דנה" })], week, null, NOW)[0]?.block.othersRequest).toBe(true);
    // REQ item 295: named on it myself - drawn as my own, not as the owner's
    expect(requestBlocks([request({ editorOf: "דנה", companionOf: "דנה" })], week, null, NOW)[0]?.block.othersRequest).toBeUndefined();
    expect(requestBlocks([request({})], week, null, NOW)[0]?.block.othersRequest).toBeUndefined();
  });

  it("a request only my child ties me to is the child's, muted and not the teal editable look (REQ §13.202 j)", () => {
    const [entry] = requestBlocks([request({ childOf: "נועה" })], week, null, NOW);
    expect(entry?.block.label).toContain(tv("myWeek.kidRideOf", { name: "נועה" }));
    expect(entry?.block).toMatchObject({ muted: true });
    expect(entry?.block.othersRequest).toBeUndefined();
  });

  it("lists who rides on a request block (owner 2026-11-09)", () => {
    const [entry] = requestBlocks([request({ companionNames: ["אבי"], childNames: ["נועה"], extraAdults: 1 })], week, null, NOW);
    expect(entry?.block.passengerSummary).toContain("אבי");
    expect(entry?.block.passengerSummary).toContain("נועה");
    expect(requestBlocks([request({})], week, null, NOW)[0]?.block.passengerSummary).toBeUndefined();
  });

  it("drops a request on a day already gone, keeping today onward (owner 2026-10-13)", () => {
    const tuesdayMorning = Date.parse("2026-10-13T06:00:00Z");
    expect(requestBlocks([request({})], week, null, tuesdayMorning)).toEqual([]);
    const today = requestBlocks([request({ departAt: "2026-10-13T08:00:00+03:00", returnAt: "2026-10-13T12:00:00+03:00" })], week, null, tuesdayMorning);
    expect(today).toHaveLength(1);
  });

  it("gives a one-way request a one-hour block", () => {
    const [entry] = requestBlocks([request({ returnAt: null })], week, null, NOW);
    expect(entry?.block).toMatchObject({ startMinutes: 480, endMinutes: 540 });
  });

  it("targets the proposal for an awaiting proposal and skips hidden rows", () => {
    const pending = { id: "p", type: "shift", reasonHe: "", expiresAt: null } as MyRequestRow["pendingProposal"];
    const blocks = requestBlocks([
      request({ id: "a", status: "proposed", pendingProposal: pending }),
      request({ id: "b", status: "withdrawn" }),
    ], week, null, NOW);
    expect(blocks).toHaveLength(1);
    expect(blocks[0]?.block.kind).toBe("proposal");
    expect(blocks[0]?.target.type).toBe("proposal");
  });

  it("skips a request with no time at all", () => {
    expect(requestBlocks([request({ departAt: null, returnAt: null })], week, null, NOW)).toEqual([]);
  });
});

describe("suggestionBlocks", () => {
  it("draws a dotted suggestion on its day", () => {
    const suggestion = { templateId: "t1", weekStart: "2026-10-11", destinationName: "חיפה", destinationText: null, originId: null, originText: null, originName: null, stops: [], departAt: "2026-10-14T05:00:00Z", returnAt: "2026-10-14T10:00:00Z" } as unknown as TemplateSuggestion;
    const [entry] = suggestionBlocks([suggestion], week, null);
    expect(entry?.block).toMatchObject({ id: "suggestion:t1:2026-10-11", carId: "2026-10-14", kind: "suggestion", startMinutes: 480, endMinutes: 780 });
    expect(entry?.target).toEqual({ type: "suggestion", suggestion });
  });
});

describe("rideBlocks", () => {
  it("labels each ride with its car and skips cancelled rides (a draft ride only arrives here when it is mine)", () => {
    const blocks = rideBlocks(
      [ride({}), ride({ id: "x", status: "cancelled" }), ride({ id: "y", status: "draft" })],
      week,
      () => "route",
    );
    expect(blocks.map((b) => b.block.id)).toEqual(["ride:ride1", "ride:y"]);
    // Owner 2026-10-11: a served ride carries its public notes, as on the siddur; a reservation's notes are its label.
    const served = [{ request_id: "q1", role: "driver", requester: "דנה", adults: 1, child_seats: 0, boosters: 0, car_mode: "keep", leg: "both" }];
    const noted = rideBlocks([ride({ notes: "המפתח אצל דנה", served } as unknown as Partial<BoardRide>)], week, () => "route");
    expect(noted[0]?.block.description).toContain("המפתח אצל דנה");
    expect(rideBlocks([ride({ notes: "שמירת זמן" })], week, () => "route")[0]?.block.description ?? "").not.toContain("שמירת זמן");
    expect(blocks[0]?.block).toMatchObject({ carId: "2026-10-13", startMinutes: 480, endMinutes: 660, isMine: true });
  });

  it("marks tight rides and draws related rides muted, named and never mine", () => {
    const blocks = rideBlocks(
      [ride({ id: "a" }), ride({ id: "b" })],
      week,
      () => "route",
      undefined,
      { tightIds: new Set(["a"]), related: new Map([["b", [{ kind: "child" as const, name: "Noa" }]]]) },
    );
    expect(blocks[0]?.block).toMatchObject({ tightSchedule: true, isMine: true, muted: false });
    expect(blocks[1]?.block).toMatchObject({ tightSchedule: false, isMine: false, muted: true });
    expect(blocks[1]?.block.label).toContain("Noa");
  });

  it("includes the car name in the label", () => {
    expect(rideWithCarLabel("", "route")).toBe("route");
    expect(rideWithCarLabel("קורולה", "route")).toContain("קורולה");
  });
});

describe("isMyBoardRide", () => {
  it("recognises driver, passenger-by-request and named passenger", () => {
    const ids = new Set(["mine"]);
    expect(isMyBoardRide(ride({ driver_id: "me" }), "me", ids)).toBe(true);
    expect(isMyBoardRide(ride({ served: [{ request_id: "mine", role: "passenger" }] as unknown as BoardRide["served"] }), "me", ids)).toBe(true);
    expect(isMyBoardRide(ride({ passengers: [{ person_id: "me" }] as unknown as BoardRide["passengers"] }), "me", ids)).toBe(true);
    // Owner 2026-10-16: a companion on someone else's request is on the ride's people list.
    expect(isMyBoardRide(ride({ driver_id: "other", people: [{ key: "companion:me", source: "companion", request_id: "q", ride_passenger_id: null, person_id: "me", child_id: null, display_name: "Me", seat_kind: "adult", added_by: null, removable: true }] as unknown as BoardRide["people"] }), "me", ids)).toBe(true);
    expect(isMyBoardRide(ride({ driver_id: "other" }), "me", ids)).toBe(false);
    expect(isMyBoardRide(ride({ driver_id: "me" }), undefined, ids)).toBe(false);
  });
});

describe("withLanes", () => {
  it("puts a ride and a request that overlap on one day side by side", () => {
    const rides = rideBlocks([ride({ starts_at: "2026-10-12T05:00:00Z", ends_at: "2026-10-12T08:00:00Z" })], week, () => "x");
    const requests = requestBlocks([request({})], week, null, NOW);
    const laned = withLanes([...rides, ...requests]);
    expect(laned.map((e) => e.block.laneCount)).toEqual([2, 2]);
    expect(new Set(laned.map((e) => e.block.lane))).toEqual(new Set([0, 1]));
  });
});

describe("visibleStartMinutes", () => {
  it("keeps the board start unless an item begins earlier", () => {
    const early = rideBlocks([ride({ starts_at: "2026-10-13T02:30:00Z" })], week, () => "x"); // 05:30
    expect(visibleStartMinutes(early, 360)).toBe(300);
    expect(visibleStartMinutes(rideBlocks([ride({})], week, () => "x"), 360)).toBe(360);
    expect(visibleStartMinutes([], 360)).toBe(360);
  });
});

describe("maintenanceCards (DB3)", () => {
  it("a טיפול across two days is one muted card per day, and a tap does nothing", () => {
    // 2026-10-13 10:00 to 2026-10-14 12:00 Jerusalem (UTC+3)
    const cards = maintenanceCards([{ id: "m1", starts_at: "2026-10-13T07:00:00Z", ends_at: "2026-10-14T09:00:00Z" }], week, "טיפול");
    expect(cards.map((c) => [c.block.carId, c.block.startMinutes, c.block.endMinutes])).toEqual([["2026-10-13", 600, 1440], ["2026-10-14", 0, 720]]);
    expect(cards.every((c) => c.target.type === "maintenance" && c.block.muted && c.block.label === "טיפול")).toBe(true);
    expect(new Set(cards.map((c) => c.block.id)).size).toBe(2);
  });
});
