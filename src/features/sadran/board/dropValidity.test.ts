import { describe, expect, it } from "vitest";

import {
  carLocationAt,
  carPlaceBefore,
  chauffeurCarElsewhere,
  connectsOtherLeg,
  isDropTargetValid,
  isUnmetDropValid,
  mergedSeatNeed,
  passengersOf,
  originMismatch,
  seatsFit,
  strandsNextRide,
  unavailable,
  unmetCandidateWindow,
  placedStartVersusDrop,
  minutesIso,
  unmetMergeHost,
  unmetPlacement,
  unmetRequestPassengers,
  rideShiftPayload,
  unmetShiftPayload,
  type BoardDropContext,
} from "./dropValidity";
import { slotToIso } from "./geometry";
import { mergedHostWindow } from "./dropValidity";
import { mergeInvalidReason } from "./mergeProposal";
import { makeHop } from "@/lib/rideRoute";
import type { UnmetListItem } from "./components/UnmetList";
import type { BoardRide, MaintenanceBlockRow, WeekRequestRow } from "../api";
import type { Car } from "@/features/fleet/api";

function ride(fields: Partial<BoardRide> & { id: string; car_id: string }): BoardRide {
  return { needs_driver: false, served: [{ request_id: "r-default", role: "driver", leg: "both" }], starts_at: null, ends_at: null, driver_id: null, ...fields } as unknown as BoardRide;
}

function car(id: string, status: Car["status"] = "active"): Car {
  return { id, status } as unknown as Car;
}

function request(fields: Partial<WeekRequestRow> & { id: string }): WeekRequestRow {
  return {
    trip_shape: "one_way_to", depart_at: null, return_at: null, adults: 1, child_seats: 0, boosters: 0,
    destination_travel_minutes: 30, flex_depart_early: "00:00:00", flex_depart_late: "00:00:00",
    flex_return_early: "00:00:00", flex_return_late: "00:00:00", status: "submitted",
    ...fields,
  } as unknown as WeekRequestRow;
}

function baseContext(overrides: Partial<BoardDropContext> = {}): BoardDropContext {
  return {
    rides: [],
    requests: [],
    cars: [car("car1")],
    maintenanceBlocks: [],
    seatConfigsByCarId: new Map([["car1", [{ adults: 6, child_seats: 2, boosters: 2 }]], ["car2", [{ adults: 6, child_seats: 2, boosters: 2 }]]]),
    unmetItems: [],
    selectedDay: "2026-09-13",
    chauffeurDwellMinutes: 10,
    ...overrides,
  };
}

describe("mergedSeatNeed - one person counts once (CM1, REQ item 260 a)", () => {
  const host = ride({ id: "h", car_id: "car1", driver_id: "me", served: [{ request_id: "a", role: "driver", leg: "both", adults: 4, child_seats: 0, boosters: 0 }],
    people: [{ key: "driver:me", source: "driver", request_id: null, ride_passenger_id: null, person_id: "me", child_id: null, display_name: "x", seat_kind: "adult", added_by: null, removable: false }] } as Partial<BoardRide> & { id: string; car_id: string });
  it("the driver's own second request takes no second seat", () => {
    expect(mergedSeatNeed(host, request({ id: "b", requester_id: "me", adults: 2 })).adults).toBe(5);
  });
  it("a companion already on the ride takes no second seat; someone else does", () => {
    expect(mergedSeatNeed(host, request({ id: "c", requester_id: "dana", adults: 2, companions: [{ profile_id: "me", name: "x" }] })).adults).toBe(5);
    expect(mergedSeatNeed(host, request({ id: "d", requester_id: "dana", adults: 2 })).adults).toBe(6);
  });
});

describe("passengersOf - one person counts once (DP1-2, REQ item 277)", () => {
  // the production shape: עומר on his own request and named as אלי's companion - four people, not five seats
  const shared = ride({ id: "p", car_id: "car1", driver_id: "aviv", served: [
    { request_id: "own", requester_id: "aviv", role: "driver", leg: "both", adults: 1, child_seats: 0, boosters: 0 },
    { request_id: "eli", requester_id: "eli", role: "passenger", leg: "both", adults: 2, child_seats: 0, boosters: 0, companions: [{ profile_id: "omer", name: "x" }] },
    { request_id: "omer", requester_id: "omer", role: "passenger", leg: "both", adults: 1, child_seats: 0, boosters: 0 },
    { request_id: "katya", requester_id: "katya", role: "passenger", leg: "out", adults: 1, child_seats: 0, boosters: 0 },
  ] } as Partial<BoardRide> & { id: string; car_id: string });
  it("a companion who also rides on their own request takes one seat", () => {
    expect(passengersOf(shared).adults).toBe(4);
  });
  it("a volunteer driver named as a companion is not counted twice either", () => {
    const chauffeur = ride({ id: "c", car_id: "car1", driver_id: "vol", served: [
      { request_id: "a", requester_id: "a", role: "passenger", leg: "both", adults: 2, child_seats: 0, boosters: 0, companions: [{ profile_id: "vol", name: "x" }] },
    ] } as Partial<BoardRide> & { id: string; car_id: string });
    expect(passengersOf(chauffeur).adults).toBe(2);
  });
  it("without requester ids (an older row) nothing changes", () => {
    const old = ride({ id: "o", car_id: "car1", served: [
      { request_id: "a", role: "driver", leg: "both", adults: 2, child_seats: 0, boosters: 0, companions: [{ profile_id: "x", name: "x" }] },
      { request_id: "b", role: "passenger", leg: "both", adults: 1, child_seats: 0, boosters: 0 },
    ] } as Partial<BoardRide> & { id: string; car_id: string });
    expect(passengersOf(old).adults).toBe(3);
  });
});

describe("seatsFit", () => {
  it("refuses a car with no seat configuration on record (SQL car_fits / solver fits, REQ item 108 D3)", () => {
    expect(seatsFit(baseContext({ seatConfigsByCarId: new Map() }), "car1", { adults: 1, childSeats: 0, boosters: 0 })).toBe(false);
  });

  it("does not block on a missing configuration while the configurations are still loading", () => {
    expect(seatsFit(baseContext({ seatConfigsByCarId: new Map(), seatConfigsLoaded: false }), "car1", { adults: 5, childSeats: 2, boosters: 2 })).toBe(true);
  });

  it("rejects a need that exceeds every configured seat set", () => {
    const ctx = baseContext({ seatConfigsByCarId: new Map([["car1", [{ adults: 4, child_seats: 1, boosters: 1 }]]]) });
    expect(seatsFit(ctx, "car1", { adults: 5, childSeats: 0, boosters: 0 })).toBe(false);
  });

  it("accepts when at least one configuration fits", () => {
    const ctx = baseContext({
      seatConfigsByCarId: new Map([["car1", [{ adults: 2, child_seats: 0, boosters: 0 }, { adults: 6, child_seats: 2, boosters: 2 }]]]),
    });
    expect(seatsFit(ctx, "car1", { adults: 5, childSeats: 1, boosters: 1 })).toBe(true);
  });
});

describe("unavailable (maintenance/active only — REQUIREMENTS §13.93)", () => {
  const WEEK_START_MS = Date.parse("2026-09-13T00:00:00.000Z");

  it("never blocks on an away window any more — a manual ride move is always allowed location-wise", () => {
    const ctx = baseContext({
      awayByCarId: new Map([["car1", [{ locationId: "away-dest", window: { start: 32, end: 48 } }]]]),
      weekStartMs: WEEK_START_MS,
    });
    // Slots 32..48 = away; a manual ride move into it is still allowed (chain-break warning
    // shown afterwards instead) — only `isUnmetDropValid` gates a *new* request card on origin.
    expect(unavailable(ctx, "car1", slotToIso(36, WEEK_START_MS), slotToIso(40, WEEK_START_MS))).toBe(false);
  });

  it("is a no-op when weekStartMs/awayByCarId are omitted (callers that never built a conflict scan)", () => {
    const ctx = baseContext();
    expect(unavailable(ctx, "car1", "2026-09-13T06:00:00.000Z", "2026-09-13T07:00:00.000Z")).toBe(false);
  });
});

describe("unavailable - maintenance follows SQL rides_before_write (REQ item 108 c, D3)", () => {
  const block = (startsAt: string, endsAt: string): MaintenanceBlockRow => ({ car_id: "car1", starts_at: startsAt, ends_at: endsAt }) as unknown as MaintenanceBlockRow;
  const RIDE_START = "2026-09-13T08:00:00.000Z";
  const RIDE_END = "2026-09-13T10:00:00.000Z";

  it("refuses a block that overlaps the ride itself", () => {
    const ctx = baseContext({ maintenanceBlocks: [block("2026-09-13T09:00:00.000Z", "2026-09-13T12:00:00.000Z")] });
    expect(unavailable(ctx, "car1", RIDE_START, RIDE_END)).toBe(true);
  });

  it("refuses a block that starts within the turnaround after the ride's end", () => {
    const ctx = baseContext({ turnaroundMinutes: 30, maintenanceBlocks: [block("2026-09-13T10:15:00.000Z", "2026-09-13T12:00:00.000Z")] });
    expect(unavailable(ctx, "car1", RIDE_START, RIDE_END)).toBe(true);
  });

  it("allows a block that starts exactly when the turnaround ends, and counts the week's own turnaround", () => {
    const blocks = [block("2026-09-13T10:30:00.000Z", "2026-09-13T12:00:00.000Z")];
    expect(unavailable(baseContext({ turnaroundMinutes: 30, maintenanceBlocks: blocks }), "car1", RIDE_START, RIDE_END)).toBe(false);
    expect(unavailable(baseContext({ turnaroundMinutes: 60, maintenanceBlocks: blocks }), "car1", RIDE_START, RIDE_END)).toBe(true);
    // the default turnaround is 30 minutes
    expect(unavailable(baseContext({ maintenanceBlocks: blocks }), "car1", RIDE_START, RIDE_END)).toBe(false);
  });

  it("has no buffer before the ride: a block ending exactly at the ride's start is fine", () => {
    const ctx = baseContext({ maintenanceBlocks: [block("2026-09-13T06:00:00.000Z", RIDE_START)] });
    expect(unavailable(ctx, "car1", RIDE_START, RIDE_END)).toBe(false);
  });

  it("ignores another car's block", () => {
    const ctx = baseContext({ maintenanceBlocks: [{ ...block("2026-09-13T09:00:00.000Z", "2026-09-13T12:00:00.000Z"), car_id: "car2" } as MaintenanceBlockRow] });
    expect(unavailable(ctx, "car1", RIDE_START, RIDE_END)).toBe(false);
  });
});

describe("originMismatch (REQUIREMENTS §13.93)", () => {
  const WEEK_START_MS = Date.parse("2026-09-13T00:00:00.000Z");

  it("rejects a request whose origin differs from where the car actually is (in an away window)", () => {
    const ctx = baseContext({
      awayByCarId: new Map([["car1", [{ locationId: "harish", window: { start: 32, end: 48 } }]]]),
      weekStartMs: WEEK_START_MS,
      homeDestinationId: "home",
    });
    expect(originMismatch(ctx, "car1", "home", slotToIso(36, WEEK_START_MS))).toBe(true);
    expect(originMismatch(ctx, "car1", "harish", slotToIso(36, WEEK_START_MS))).toBe(false);
  });

  it("matches the car's own base outside any away window", () => {
    const ctx = baseContext({
      carBaseLocationId: new Map([["car1", "binyamina"]]),
      weekStartMs: WEEK_START_MS,
      homeDestinationId: "home",
    });
    expect(originMismatch(ctx, "car1", "binyamina", slotToIso(10, WEEK_START_MS))).toBe(false);
    expect(originMismatch(ctx, "car1", "home", slotToIso(10, WEEK_START_MS))).toBe(true);
  });

  it("never blocks when the context has no location data loaded yet", () => {
    const ctx = baseContext();
    expect(originMismatch(ctx, "car1", "home", "2026-09-13T06:00:00.000Z")).toBe(false);
  });
});

describe("strandsNextRide - reservations (REQ §13.96)", () => {
  it("a following reservation labelled elsewhere never strands the ride", () => {
    const ctx = { rides: [ride({ id: "res", car_id: "car1", starts_at: "2026-09-13T11:00:00.000Z", origin_id: "haifa", served: [] } as unknown as Partial<BoardRide> & { id: string; car_id: string })] } as unknown as BoardDropContext;
    expect(strandsNextRide(ctx, "car1", "home", "2026-09-13T09:00:00.000Z")).toBe(false);
  });
});

describe("strandsNextRide (REQUIREMENTS §13.93)", () => {
  it("rejects a one-way drop that would leave the car somewhere its next ride doesn't start", () => {
    const ctx = baseContext({
      rides: [ride({ id: "next1", car_id: "car1", origin_id: "home", starts_at: "2026-09-13T10:00:00.000Z", ends_at: "2026-09-13T11:00:00.000Z" })],
    });
    expect(strandsNextRide(ctx, "car1", "harish", "2026-09-13T09:00:00.000Z")).toBe(true);
    expect(strandsNextRide(ctx, "car1", "home", "2026-09-13T09:00:00.000Z")).toBe(false);
  });

  it("never blocks when there is no later ride on that car", () => {
    const ctx = baseContext();
    expect(strandsNextRide(ctx, "car1", "harish", "2026-09-13T09:00:00.000Z")).toBe(false);
  });
});

describe("isDropTargetValid", () => {
  it("rejects an unmet request card dropped on a phantom lane", () => {
    const ctx = baseContext();
    expect(isDropTargetValid(ctx, "request:r1", "phantom:0", 480, 510)).toBe(false);
  });

  it("rejects a ride placement whose target seats are too small", () => {
    const host = ride({ id: "host1", car_id: "car1", driver_id: "driver1", needs_driver: false,
      starts_at: "2026-09-13T06:00:00.000Z", ends_at: "2026-09-13T07:00:00.000Z", served: [] });
    const guestRequest = request({ id: "guest-req", adults: 4, trip_shape: "one_way_to", depart_at: "2026-09-13T06:20:00.000Z", destination_travel_minutes: 30 });
    const source = ride({ id: "guest1", car_id: "phantom:0", needs_driver: true, driver_id: null,
      starts_at: "2026-09-13T06:15:00.000Z", ends_at: "2026-09-13T06:45:00.000Z",
      served: [{ request_id: "guest-req", role: "driver", leg: "both", car_mode: "chauffeur", adults: 4, child_seats: 0, boosters: 0, luggage: false }] });
    const ctx = baseContext({
      rides: [host, source],
      requests: [guestRequest],
      seatConfigsByCarId: new Map([["car1", [{ adults: 2, child_seats: 0, boosters: 0 }]]]),
    });
    expect(isDropTargetValid(ctx, "guest1", "car1", 375, 405, "host1")).toBe(false);
  });

  it("accepts a normal ride move onto a free, available car", () => {
    const moved = ride({ id: "moved1", car_id: "car2", driver_id: "driver1", needs_driver: false,
      starts_at: "2026-09-13T06:00:00.000Z", ends_at: "2026-09-13T07:00:00.000Z", served: [] });
    const ctx = baseContext({ rides: [moved] });
    expect(isDropTargetValid(ctx, "moved1", "car1", 400, 460)).toBe(true);
  });
});

describe("isUnmetDropValid", () => {
  function unmetItem(req: WeekRequestRow): UnmetListItem {
    return { request: req, destinationName: "—" };
  }

  it("rejects placing an unmet request onto a car with a maintenance block covering the window", () => {
    // depart_at 08:00Z = 11:00 Asia/Jerusalem (UTC+3 in September) = minute 660 of the day;
    // the standalone chauffeur window (travel 30min out + 30min back + 10min dwell, snapped to
    // 15 minutes) is minute 660-735, i.e. 08:00Z-09:15Z — the maintenance block sits inside it.
    const req = request({ id: "r1", trip_shape: "one_way_to", depart_at: "2026-09-13T08:00:00.000Z", destination_travel_minutes: 30 });
    const block: MaintenanceBlockRow = { car_id: "car1", starts_at: "2026-09-13T08:30:00.000Z", ends_at: "2026-09-13T08:45:00.000Z" } as unknown as MaintenanceBlockRow;
    const ctx = baseContext({ maintenanceBlocks: [block] });
    expect(isUnmetDropValid(ctx, unmetItem(req), "car1", 660)).toBe(false);
  });

  it("rejects a merge whose expanded window overlaps another ride on the same car", () => {
    const host = ride({ id: "host1", car_id: "car1", driver_id: "driver1", needs_driver: false,
      starts_at: "2026-09-13T08:00:00.000Z", ends_at: "2026-09-13T09:00:00.000Z" });
    const other = ride({ id: "other1", car_id: "car1", driver_id: "driver2", needs_driver: false,
      starts_at: "2026-09-13T08:30:00.000Z", ends_at: "2026-09-13T09:30:00.000Z", served: [] });
    const req = request({ id: "r1", trip_shape: "one_way_to", depart_at: "2026-09-13T08:15:00.000Z", destination_travel_minutes: 30 });
    const ctx = baseContext({ rides: [host, other] });
    expect(isUnmetDropValid(ctx, unmetItem(req), "car1", 495, "host1")).toBe(false);
  });

  it("accepts a valid merge placement with no overlap and seats to spare", () => {
    const host = ride({ id: "host1", car_id: "car1", driver_id: "driver1", needs_driver: false,
      starts_at: "2026-09-13T08:00:00.000Z", ends_at: "2026-09-13T09:00:00.000Z", served: [] });
    const req = request({ id: "r1", trip_shape: "one_way_to", depart_at: "2026-09-13T08:15:00.000Z", destination_travel_minutes: 30 });
    const ctx = baseContext({ rides: [host] });
    expect(isUnmetDropValid(ctx, unmetItem(req), "car1", 495, "host1")).toBe(true);
  });

  it("rejects a no-host drop whose standalone window overlaps an existing ride on the target car", () => {
    // No `hostRideId` -> no merge host; the target car already has a ride sitting inside the
    // standalone chauffeur window this request would need.
    const existing = ride({ id: "existing1", car_id: "car1", driver_id: "driver1", needs_driver: false,
      starts_at: "2026-09-13T08:00:00.000Z", ends_at: "2026-09-13T09:00:00.000Z", served: [] });
    const req = request({ id: "r1", trip_shape: "one_way_to", depart_at: "2026-09-13T08:00:00.000Z", destination_travel_minutes: 30 });
    const ctx = baseContext({ rides: [existing] });
    expect(isUnmetDropValid(ctx, unmetItem(req), "car1", 660)).toBe(false);
  });

  it("accepts a no-host drop onto a car with a free window (no overlap)", () => {
    const existing = ride({ id: "existing1", car_id: "car1", driver_id: "driver1", needs_driver: false,
      starts_at: "2026-09-13T06:00:00.000Z", ends_at: "2026-09-13T07:00:00.000Z", served: [] });
    const req = request({ id: "r1", trip_shape: "one_way_to", depart_at: "2026-09-13T08:00:00.000Z", destination_travel_minutes: 30 });
    const ctx = baseContext({ rides: [existing] });
    expect(isUnmetDropValid(ctx, unmetItem(req), "car1", 660)).toBe(true);
  });
});

describe("unmet placement by trip type (REQUIREMENTS §13.93)", () => {
  const item = (req: WeekRequestRow): UnmetListItem => ({ request: req, destinationName: "—" });
  const ctx = baseContext({ homeDestinationId: "home", carBaseLocationId: new Map([["car1", "home"]]), weekStartMs: Date.parse("2026-09-13T00:00:00.000Z") });
  const departAt = "2026-09-13T08:00:00.000Z";
  const base = { id: "r1", depart_at: departAt, origin_id: "kfar", destination_id: "haifa" };

  it("round trip: origin = destination = the request's origin, requester drives, keep", () => {
    const req = request({ ...base, trip_type: "round_trip", trip_shape: "round_trip", return_at: "2026-09-13T12:00:00.000Z" });
    expect(unmetPlacement(ctx, req, "car1", departAt)).toEqual({ originId: "kfar", destinationId: "kfar", driverIsRequester: true, served: { role: "driver", leg: "both", car_mode: "keep" } });
  });

  it("round trip without its own origin falls back to the department home", () => {
    const req = request({ id: "r1", depart_at: departAt, origin_id: null, trip_type: "round_trip", trip_shape: "round_trip" });
    expect(unmetPlacement(ctx, req, "car1", departAt)?.originId).toBe("home");
  });

  it("one way: origin -> destination, requester drives as the driver on a relay leg, window = departure + route minutes", () => {
    const req = request({ ...base, trip_type: "one_way", trip_shape: "one_way_to", destination_travel_minutes: 30 });
    expect(unmetPlacement(ctx, req, "car1", departAt)).toEqual({ originId: "kfar", destinationId: "haifa", driverIsRequester: true, served: { role: "driver", leg: "out", car_mode: "relay" } });
    // Not the chauffeur window (2 x 30 + dwell): the requester drives out and stays there.
    expect(unmetCandidateWindow(ctx, item(req), 660, true)).toEqual({ startsAt: "2026-09-13T08:00:00.000Z", endsAt: "2026-09-13T08:30:00.000Z" });
    expect(unmetRequestPassengers(req)).toEqual({ adults: 1, childSeats: 0, boosters: 0 });
  });

  it("one way without a list destination cannot be placed", () => {
    const req = request({ ...base, destination_id: null, trip_type: "one_way", trip_shape: "one_way_to" });
    expect(unmetPlacement(ctx, req, "car1", departAt)).toBeNull();
  });

  it("drop-off: a chauffeur ride whose places are where the car is, not the department home", () => {
    const req = request({ ...base, trip_type: "drop_off", trip_shape: "one_way_to" });
    const away = baseContext({ homeDestinationId: "home", carBaseLocationId: new Map([["car1", "home"]]), weekStartMs: Date.parse("2026-09-13T00:00:00.000Z"),
      awayByCarId: new Map([["car1", [{ locationId: "kfar", window: { start: 0, end: 96 } }]]]) });
    expect(unmetPlacement(away, req, "car1", departAt)).toEqual({ originId: "kfar", destinationId: "kfar", driverIsRequester: false, served: { role: "passenger", leg: "out", car_mode: "chauffeur" } });
    expect(unmetCandidateWindow(ctx, item(req), 660, true)).toEqual({ startsAt: "2026-09-13T08:00:00.000Z", endsAt: "2026-09-13T09:15:00.000Z" });
    expect(unmetRequestPassengers(req).adults).toBe(2);
  });

  it("drop-off with pickup (round-trip shape) places only the out leg as a chauffeur leg", () => {
    const req = request({ ...base, trip_type: "drop_off", trip_shape: "round_trip", return_at: "2026-09-13T12:00:00.000Z" });
    expect(unmetPlacement(ctx, req, "car1", departAt)?.served).toEqual({ role: "passenger", leg: "out", car_mode: "chauffeur" });
    expect(unmetCandidateWindow(ctx, item(req), 660, true)).toEqual({ startsAt: "2026-09-13T08:00:00.000Z", endsAt: "2026-09-13T09:15:00.000Z" });
  });

  it("a drop on a ride is a merge attempt for every trip type (R2B7), but never onto a ride serving the same request", () => {
    const host = ride({ id: "host1", car_id: "car1", driver_id: "d", needs_driver: false, starts_at: departAt, ends_at: "2026-09-13T09:00:00.000Z" });
    const withHost = baseContext({ rides: [host] });
    expect(unmetMergeHost(withHost, item(request({ ...base, trip_type: "round_trip", trip_shape: "round_trip" })), "car1", 0, "host1")?.id).toBe("host1");
    expect(unmetMergeHost(withHost, item(request({ ...base, trip_type: "drop_off", trip_shape: "round_trip" })), "car1", 0, "host1")?.id).toBe("host1");
    expect(unmetMergeHost(withHost, item(request({ ...base, trip_type: "one_way", trip_shape: "one_way_to" })), "car1", 0, "host1")?.id).toBe("host1");
  });

  it("R7B10: a cancelled ride is never a merge host - the drop is a plain placement", () => {
    const cancelled = ride({ id: "gone", car_id: "car1", driver_id: "d", needs_driver: false, status: "cancelled", starts_at: departAt, ends_at: "2026-09-13T09:00:00.000Z" });
    const withGone = baseContext({ rides: [cancelled] });
    expect(unmetMergeHost(withGone, item(request({ ...base, trip_type: "round_trip", trip_shape: "round_trip" })), "car1", 0, "gone")).toBeUndefined();
  });

  it("the beyond-flex shift payload carries car and times only, never places", () => {
    const window = { startsAt: departAt, endsAt: "2026-09-13T12:00:00.000Z" };
    const round = request({ ...base, trip_type: "round_trip", trip_shape: "round_trip", return_at: window.endsAt });
    expect(unmetShiftPayload(round, "car1", window, unmetPlacement(ctx, round, "car1", departAt)!)).toEqual({ car_id: "car1", depart_at: departAt, return_at: window.endsAt });
    const oneWay = request({ ...base, trip_type: "one_way", trip_shape: "one_way_to" });
    expect(unmetShiftPayload(oneWay, "car1", window, unmetPlacement(ctx, oneWay, "car1", departAt)!)).toEqual({ car_id: "car1", depart_at: departAt });
    // R4B3/R4B4: a drop-off shift carries its car; one leg of a split drop-off carries that leg
    const dropOff = { ...oneWay, trip_type: "drop_off" as const };
    expect(unmetShiftPayload(dropOff, "car1", window)).toEqual({ car_id: "car1", depart_at: window.startsAt });
    expect(unmetShiftPayload({ ...dropOff, trip_shape: "one_way_from" }, "car1", window, undefined, "return")).toEqual({ car_id: "car1", return_at: window.endsAt, leg: "return" });
    const drop = request({ ...base, trip_type: "drop_off", trip_shape: "one_way_to" });
    expect(unmetShiftPayload(drop, "car1", window, unmetPlacement(ctx, drop, "car1", departAt)!)).toEqual({ car_id: "car1", depart_at: departAt });
  });
});

describe("merge validity and connected legs (REQ §13.95)", () => {
  const route = {
    hop: makeHop([
      { fromId: "H", toId: "D", travelMinutes: 60 },
      { fromId: "H", toId: "T", travelMinutes: 20 },
      { fromId: "T", toId: "D", travelMinutes: 45 },
      { fromId: "H", toId: "AF", travelMinutes: 45 },
      { fromId: "D", toId: "AF", travelMinutes: 40 },
    ]),
    stopMinutes: 5, homeId: "H", detourLimitMinutes: 20,
  };
  const host = ride({ id: "host1", car_id: "car1", driver_id: "driver1", needs_driver: false, origin_id: "H", destination_id: "D",
    starts_at: "2026-09-13T04:15:00.000Z", ends_at: "2026-09-13T07:00:00.000Z", served: [] } as Partial<BoardRide> & { id: string; car_id: string });
  const guest = (over: Partial<WeekRequestRow>) => request({ id: "g1", trip_type: "one_way", trip_shape: "one_way_to", depart_at: "2026-09-13T04:30:00.000Z", ...over } as Partial<WeekRequestRow> & { id: string });

  it("a bus-station detour moves the merged window's start earlier", () => {
    const ctx = baseContext({ rides: [host], route });
    const window = mergedHostWindow(ctx, host, guest({ origin_id: "T", destination_id: "D" }), "out");
    expect(window).toEqual({ startsAt: "2026-09-13T04:00:00.000Z", endsAt: "2026-09-13T07:00:00.000Z" });
  });

  it("a guest boarding at the base's final destination is not a valid merge target", () => {
    const g = guest({ origin_id: "D", destination_id: "AF" });
    expect(mergeInvalidReason(host, g, "out", route)).toBe("boards_at_end");
    const ctx = baseContext({ rides: [host], route });
    expect(isUnmetDropValid(ctx, { request: g, destinationName: "—" }, "car1", 495, "host1")).toBe(false);
  });

  it("a detour over the department limit is not a valid merge target", () => {
    const g = guest({ origin_id: "AF", destination_id: "D" });
    expect(mergeInvalidReason(host, g, "out", route)).toBe("detour_too_long");
  });

  it("recognises the car that already carries a הקפצה's other leg", () => {
    const first = ride({ id: "r-out", car_id: "car1", driver_id: "u1", status: "confirmed",
      served: [{ request_id: "g1", role: "driver", leg: "out", car_mode: "chauffeur", adults: 1, child_seats: 0, boosters: 0, luggage: false }] } as unknown as Partial<BoardRide> & { id: string; car_id: string });
    const item = { request: guest({ trip_type: "drop_off", trip_shape: "one_way_from" }), leg: "return" as const, destinationName: "—" };
    expect(connectsOtherLeg({ rides: [first] }, item, "car1")).toBe(true);
    expect(connectsOtherLeg({ rides: [first] }, item, "car2")).toBe(false);
    expect(connectsOtherLeg({ rides: [] }, item, "car1")).toBe(false);
  });
});

import { legStartPlaceId } from "./dropValidity";
import { requestWithinFlex } from "./phantomLanes";

describe("legStartPlaceId (R2B8)", () => {
  const base = { origin_id: "O", destination_id: "D" };
  it("uses the leg's real start place", () => {
    expect(legStartPlaceId({ ...base, trip_shape: "round_trip", trip_type: "round_trip" }, "H")).toBe("O");
    expect(legStartPlaceId({ ...base, trip_shape: "one_way_from", trip_type: "one_way" }, "H")).toBe("D");
    expect(legStartPlaceId({ origin_id: null, destination_id: "D", trip_shape: "round_trip", trip_type: "round_trip" }, "H")).toBe("H");
  });
  it("does not constrain a chauffeur (הקפצה) leg", () => {
    expect(legStartPlaceId({ ...base, trip_shape: "one_way_from", trip_type: "drop_off" }, "H")).toBeNull();
    expect(legStartPlaceId({ ...base, trip_shape: "one_way_to", trip_type: "drop_off" }, "H")).toBeNull();
  });
});

describe("requestWithinFlex chauffeur pickup (R2B9)", () => {
  it("judges a pickup ride's end against the return time and flexibility", () => {
    const req = { trip_shape: "round_trip", trip_type: "drop_off", depart_at: "2026-10-12T05:00:00.000Z", return_at: "2026-10-12T10:00:00.000Z", flex_return_early: "00:00:00", flex_return_late: "00:30:00", flex_depart_early: "00:00:00", flex_depart_late: "00:00:00" } as never;
    // ride 09:30-10:00 ends at the return time: within flexibility
    expect(requestWithinFlex(req, "2026-10-12T09:30:00.000Z", "2026-10-12T10:00:00.000Z", "return", true)).toBe(true);
    expect(requestWithinFlex(req, "2026-10-12T09:30:00.000Z", "2026-10-12T11:00:00.000Z", "return", true)).toBe(false);
  });
});

describe("R3B3/R3B4 (QA run 3)", () => {
  const departAt = "2026-09-13T08:00:00.000Z"; // minute 660 (11:00 Jerusalem)
  const base = { id: "r1", origin_id: "home", destination_id: "dest", depart_at: departAt, return_at: null };
  const away = baseContext({ homeDestinationId: "home", carBaseLocationId: new Map([["car1", "hadera"]]), weekStartMs: Date.parse("2026-09-13T00:00:00.000Z") });

  it("R3B3: a הקפצה cannot take a car parked at a place that is neither its origin nor destination", () => {
    const dropOff = request({ ...base, trip_type: "drop_off", trip_shape: "one_way_from" });
    expect(chauffeurCarElsewhere(away, dropOff, "car1", departAt)).toBe(true);
    expect(isUnmetDropValid({ ...away, unmetItems: [] }, { request: dropOff, destinationName: "—" }, "car1", 660)).toBe(false);
    // a car at the leg's origin or destination is fine; other trip types are not gated here
    expect(chauffeurCarElsewhere({ ...away, carBaseLocationId: new Map([["car1", "dest"]]) }, dropOff, "car1", departAt)).toBe(false);
    expect(chauffeurCarElsewhere(away, request({ ...base, trip_type: "round_trip", trip_shape: "round_trip" }), "car1", departAt)).toBe(false);
  });

  it("R20H3 (owner 2026-11-15): a one-way leg from where the car is not standing stays a target (the drop asks); a round trip does not", () => {
    const oneWay = request({ ...base, trip_type: "one_way", trip_shape: "one_way_to" });
    expect(isUnmetDropValid({ ...away, unmetItems: [] }, { request: oneWay, destinationName: "—" }, "car1", 660)).toBe(true);
    const roundTrip = request({ ...base, trip_type: "round_trip", trip_shape: "round_trip", return_at: "2026-09-13T12:00:00.000Z" });
    expect(isUnmetDropValid({ ...away, unmetItems: [] }, { request: roundTrip, destinationName: "—" }, "car1", 660)).toBe(false);
  });

  it("R3B4: a nearby drop snaps to the requested time, unless that slot is taken and the dropped one is free", () => {
    const item: UnmetListItem = { request: request({ ...base, trip_type: "round_trip", trip_shape: "one_way_to" }), destinationName: "—" };
    const free = baseContext({ selectedDay: "2026-09-13" });
    expect(unmetCandidateWindow(free, item, 675, false, "car1")?.startsAt).toBe(departAt);
    expect(unmetCandidateWindow(free, item, 660, false, "car1")?.startsAt).toBe(departAt);
    // The car is busy at the requested start (until 08:10Z) - the Sadran's later drop stands.
    const busy = baseContext({
      selectedDay: "2026-09-13",
      rides: [ride({ id: "busy", car_id: "car1", starts_at: "2026-09-13T07:30:00.000Z", ends_at: "2026-09-13T08:10:00.000Z", status: "confirmed" })],
    });
    expect(unmetCandidateWindow(busy, item, 675, false, "car1")?.startsAt).toBe("2026-09-13T08:15:00.000Z");
  });
});

describe("carLocationAt - week-start location (REQ §13.93)", () => {
  const WEEK_START_MS = Date.parse("2026-09-13T00:00:00.000Z");
  const at = slotToIso(36, WEEK_START_MS);
  it("a car with no scan entry (no rides this week) stands where the week started, not at its base", () => {
    const ctx = baseContext({
      awayByCarId: new Map(),
      carStartLocationId: new Map([["car1", "harish"]]),
      carBaseLocationId: new Map([["car1", "home"]]),
      weekStartMs: WEEK_START_MS,
      homeDestinationId: "home",
    });
    expect(carLocationAt(ctx, "car1", at)).toBe("harish");
  });
  it("a scanned car with no away window here is at its base", () => {
    const ctx = baseContext({
      awayByCarId: new Map([["car1", []]]),
      carStartLocationId: new Map([["car1", "harish"]]),
      carBaseLocationId: new Map([["car1", "home"]]),
      weekStartMs: WEEK_START_MS,
      homeDestinationId: "home",
    });
    expect(carLocationAt(ctx, "car1", at)).toBe("home");
  });
});

describe("placedStartVersusDrop (R14B7)", () => {
  it("reports a drop that snapped to another start, and a drop that did not", () => {
    const ctx = { selectedDay: "2026-09-13" };
    const at = (m: number) => minutesIso(ctx, m);
    expect(placedStartVersusDrop(ctx, { startsAt: at(810) }, 825)).toEqual({ startMinutes: 810, moved: true });
    expect(placedStartVersusDrop(ctx, { startsAt: at(825) }, 825)).toEqual({ startMinutes: 825, moved: false });
  });
});

describe("rideShiftPayload (R16B4)", () => {
  const ride = { id: "r1", starts_at: "2026-10-11T10:00:00.000Z", ends_at: "2026-10-11T11:00:00.000Z", origin_id: "dest", destination_id: "home" };
  const dropOff = { depart_at: "2026-10-11T04:30:00.000Z", return_at: "2026-10-11T11:00:00.000Z", trip_type: "drop_off", trip_shape: "round_trip" } as Pick<WeekRequestRow, "depart_at" | "return_at" | "trip_type" | "trip_shape">;
  it("one leg of a הקפצה: that leg and its own time moved by the drag, no places, no other leg", () => {
    expect(rideShiftPayload(ride, dropOff, "return", "carA", "2026-10-11T12:00:00.000Z", "2026-10-11T13:00:00.000Z")).toEqual({
      car_id: "carA", ride_id: "r1", leg: "return", return_at: "2026-10-11T13:00:00.000Z",
      ride_starts_at: "2026-10-11T12:00:00.000Z", ride_ends_at: "2026-10-11T13:00:00.000Z",
    });
    const out = rideShiftPayload({ ...ride, starts_at: "2026-10-11T04:30:00.000Z", ends_at: "2026-10-11T05:30:00.000Z" }, dropOff, "out", "carA", "2026-10-11T05:00:00.000Z", "2026-10-11T06:00:00.000Z");
    expect(out).toMatchObject({ leg: "out", depart_at: "2026-10-11T05:00:00.000Z" });
    expect(out).not.toHaveProperty("return_at");
  });
  it("a ride carrying both legs keeps the window and places", () => {
    expect(rideShiftPayload(ride, { ...dropOff, trip_type: "round_trip" }, "both", "carA", "2026-10-11T12:00:00.000Z", "2026-10-11T13:00:00.000Z")).toEqual({
      car_id: "carA", depart_at: "2026-10-11T12:00:00.000Z", return_at: "2026-10-11T13:00:00.000Z", origin_id: "dest", destination_id: "home", ride_id: "r1",
    });
  });
});

describe("carPlaceBefore (R23B2)", () => {
  const home = "home";
  const at = (hhmm: string) => `2026-09-14T${hhmm}:00.000Z`;
  const moveToHaifa = ride({ id: "move", car_id: "car1", starts_at: at("05:00"), ends_at: at("05:30"), origin_id: home, destination_id: "haifa", served: [], auto_relocation: true } as Partial<BoardRide> & { id: string; car_id: string });
  const reservation = ride({ id: "held", car_id: "car1", starts_at: at("08:00"), ends_at: at("10:00"), origin_id: home, destination_id: home, served: [] });

  it("is where the last real ride left the car, even while a reservation covers that time", () => {
    const ctx = baseContext({ rides: [moveToHaifa, reservation], homeDestinationId: home });
    expect(carPlaceBefore(ctx, "car1", at("08:00"))).toBe("haifa");
  });

  it("ignores the ride being moved and falls back to where the week found the car", () => {
    const ctx = baseContext({ rides: [moveToHaifa], homeDestinationId: home, carStartLocationId: new Map([["car1", "hadera"]]) });
    expect(carPlaceBefore(ctx, "car1", at("08:00"), "move")).toBe("hadera");
  });
});
