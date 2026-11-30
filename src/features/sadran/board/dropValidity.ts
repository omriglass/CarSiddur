/**
 * Pure drag/drop validity logic for the board (extracted from `BoardScreen.tsx`,
 * docs/REFACTOR_PLAN_2026-09-11.md seam E1(c)). No React, no Supabase — every
 * closure the component used to read (rides, requests, cars, maintenance
 * blocks, seat configs, the currently selected day, the chauffeur-dwell
 * setting, the unmet-request list) is passed in explicitly via
 * `BoardDropContext`. Behaviour is unchanged; this is a mechanical hoist.
 *
 * ADVISORY ONLY (REQ item 108 e, TODO M1/D3): this is the board's instant, approximate
 * drag highlight, a TypeScript twin of rules the database owns. The server's verdict decides
 * on drop - the merge popup and composer read `merge_preview` (`ok`/`code`) and every write
 * re-checks in SQL (`_merge_check`, `rides_before_write`, `assert_*`). Keep the twin no
 * stricter than SQL; where the two differ, SQL is right.
 */
import { mayUseCar, type PrivateCarUsers } from "@/lib/carOwners";
import { fromZonedTime } from "date-fns-tz";

import { formatMinutes } from "@/components/timeField15Format";
import { needsLargeTrunk, needsTowHitch, type LuggageFields } from "@/lib/luggageWaiver";
import { TZ, dateKey } from "@/lib/time";
import type { Car } from "@/features/fleet/api";

import { servedOf } from "../applySolve";
import { doubledAdultSeats, isReservation } from "@/features/rides/servedOf";
import { peopleOf } from "@/features/rides/ridePeople";
import { isoToDayMinutes, slotToIso, wouldOverlap } from "./geometry";
import { defaultMergeLeg, mergeInvalidReason, mergeLegForCard, previewMerge, type MergeLeg, type MergeRouteContext } from "./mergeProposal";
import { unmetItemId } from "./unmetLegs";
import { requestStart, requestWindow, requesterDrives, standaloneChauffeurWindow, tripTypeOf } from "./phantomLanes";
import type { UnmetListItem } from "./components/UnmetList";

import type { BoardRide, MaintenanceBlockRow, WeekRequestRow } from "../api";
import type { Window } from "@/solver";

export interface SeatConfig {
  adults: number;
  child_seats: number;
  boosters: number;
}

export interface SeatNeed {
  adults: number;
  childSeats: number;
  boosters: number;
}

/** Everything the drop-validity functions below used to read off `BoardScreen`'s closure. */
export interface BoardDropContext {
  rides: BoardRide[];
  requests: WeekRequestRow[];
  cars: Car[];
  maintenanceBlocks: MaintenanceBlockRow[];
  seatConfigsByCarId: Map<string, SeatConfig[]>;
  /**
   * `false` while the seat configurations are still loading: a car with no configuration then
   * is "unknown", not "refused". Omitted/`true` = loaded: a car with NO configuration fits nobody
   * (SQL `car_fits`, solver `fits`).
   */
  seatConfigsLoaded?: boolean;
  unmetItems: UnmetListItem[];
  selectedDay: string;
  chauffeurDwellMinutes: number;
  /** The week's turnaround buffer (REQ item 108 a) - the maintenance check counts it after a ride's end. Default 30. */
  turnaroundMinutes?: number;
  /** The signed-in profile: the owner of a private car may place anything on their own car (REQ §13.129). */
  viewerId?: string;
  /** PE1 (REQ item 263): who besides the owners may use each private car (`private_car_users`). */
  privateCarUsers?: PrivateCarUsers;
  /**
   * Per car, windows where the car is away from its base (REQUIREMENTS §13.93;
   * `board/geometry.ts`'s `scanBoardConflicts` — same data the grid's "away" band draws).
   * Omit to skip the origin check (e.g. a context built before `conflictScan` is ready).
   */
  awayByCarId?: Map<string, { locationId: string; window: Window }[]>;
  /** Needed to convert `awayByCarId`'s slot-index windows into the ISO timestamps `carLocationAt` compares against. */
  weekStartMs?: number;
  /** Each car's own base (REQUIREMENTS §13.93), already defaulted to the department home by the caller. */
  carBaseLocationId?: Map<string, string>;
  /** Where each car stands at the week's start (`car_start_locations()`); the fallback for a car the away scan has no entry for. */
  carStartLocationId?: ReadonlyMap<string, string>;
  /** The department home — the implicit origin of a request with no `origin_id` of its own. */
  homeDestinationId?: string;
  /**
   * REQ §13.94 (G10): travel data for the merged-ride preview. A merge keeps the host's start and
   * grows its end only by the added driving; without it the preview is the host's own window.
   */
  route?: MergeRouteContext;
}

/** The window of `host` once `request` joins (REQ §13.94/§13.95): start earlier by the added out-leg driving, end later by the added return-leg driving. */
export function mergedHostWindow(ctx: BoardDropContext, host: BoardRide, request: WeekRequestRow | undefined, leg: MergeLeg): { startsAt: string; endsAt: string } | null {
  if (!host.starts_at || !host.ends_at) return null;
  const preview = ctx.route && request ? previewMerge(host, request, leg, ctx.route) : null;
  return { startsAt: preview?.startsAt ?? host.starts_at, endsAt: preview?.endsAt ?? host.ends_at };
}

/**
 * Where `carId` is at `atIso` (REQUIREMENTS §13.93): inside one of its away windows, that
 * window's location; otherwise its own base (`carBaseLocationId`, already defaulted to home by
 * the caller). `null` when the context wasn't built with enough data to know (skips the check).
 */
export function carLocationAt(ctx: BoardDropContext, carId: string, atIso: string): string | null {
  if (ctx.weekStartMs == null) return null;
  const at = Date.parse(atIso);
  const away = (ctx.awayByCarId?.get(carId) ?? []).find((w) => {
    const start = Date.parse(slotToIso(w.window.start, ctx.weekStartMs as number));
    const end = Date.parse(slotToIso(w.window.end, ctx.weekStartMs as number));
    return start <= at && at < end;
  });
  if (away) return away.locationId;
  // A car with no entry in the away scan (no rides this week) still stands where last week left it.
  if (!ctx.awayByCarId?.has(carId)) {
    const start = ctx.carStartLocationId?.get(carId);
    if (start) return start;
  }
  return ctx.carBaseLocationId?.get(carId) ?? ctx.homeDestinationId ?? null;
}

/**
 * REQ §13.99 (QB20/P1): only a private (temporary) car's owner puts requests on it. `true` when
 * `carId` is a temporary car and `requesterId` is not its owner - the Sadran may not drop or
 * merge that request onto it (ask-to-join goes to the owner instead).
 * PE1 (REQ item 263): "owner" here is anyone the car's level lets use it (`mayUseCar`).
 */
export function privateCarBlocks(ctx: Pick<BoardDropContext, "cars" | "viewerId" | "privateCarUsers">, carId: string, requesterId: string | null | undefined): boolean {
  const car = ctx.cars.find((c) => c.id === carId);
  // REQ §13.129 (a): the viewer may use this private car - they may place anyone's request/ride on it (after a confirmation).
  if (car?.type === "temporary" && mayUseCar(car, ctx.viewerId, ctx.privateCarUsers)) return false;
  return !!car && car.type === "temporary" && !mayUseCar(car, requesterId, ctx.privateCarUsers);
}

/** Same rule for a ride moved to another car: its driver must be the car's owner. */
export function privateCarBlocksRide(ctx: Pick<BoardDropContext, "cars" | "viewerId" | "privateCarUsers">, ride: Pick<BoardRide, "car_id" | "driver_id">, carId: string): boolean {
  return ride.car_id !== carId && privateCarBlocks(ctx, carId, ride.driver_id);
}

export function passengersOf(ride: BoardRide): SeatNeed {
  const served = servedOf(ride);
  return served.reduce(
    (acc, s) => ({ adults: acc.adults + s.adults, childSeats: acc.childSeats + s.child_seats, boosters: acc.boosters + s.boosters }),
    // DP1-2: one person on two of the ride's requests counts once
    { adults: (served.length && !served.some((entry) => entry.role === "driver") ? 1 : 0) - doubledAdultSeats(served, ride.driver_id), childSeats: 0, boosters: 0 },
  );
}

/**
 * The seats of `host` with `request` on it (CM1, REQ item 260 a): one person counts once - the request's requester or a
 * named companion already on the host takes no second seat. Children are matched by the server only (`_ride_seat_dupes`);
 * this is the instant drag highlight, the server decides.
 */
export function mergedSeatNeed(host: BoardRide, request: Pick<WeekRequestRow, "requester_id" | "adults" | "child_seats" | "boosters" | "companions">): SeatNeed {
  const need = passengersOf(host);
  const onHost = new Set([host.driver_id, ...peopleOf(host).map((person) => person.person_id)].filter((id): id is string => !!id));
  const shared = [request.requester_id, ...(request.companions ?? []).map((person) => person.profile_id)].filter((id) => onHost.has(id)).length;
  return { adults: need.adults + Math.max(request.adults - shared, 0), childSeats: need.childSeats + request.child_seats, boosters: need.boosters + request.boosters };
}

/** How many of `ride`'s served requests still need a large trunk (large luggage that was not waived by hand, REQ §13.111 a). */
export function luggageCountOf(ride: BoardRide): number {
  return servedOf(ride).filter((entry) => entry.luggage && !entry.luggage_waived).length;
}

/**
 * REQ item 21 (2026-10-07): large luggage is a yes/no match - a large-luggage request goes only on
 * a car with the `large_trunk` feature, and any number of them may share that car (no per-car
 * count). `incoming` is the number of luggage requests being added.
 *
 * REQ §13.111 (a): this is no longer a reason to refuse a drop - whoever places by hand may waive it
 * ("לשבץ בכל זאת", server `allow_small_trunk`). The drop stays valid and the board asks first; only the
 * automatic checks (`carFreeForSpan`: a free car to offer) still treat it as unsuitable.
 */
export function luggageWarns(ctx: Pick<BoardDropContext, "cars">, carId: string, incoming: number): boolean {
  if (incoming <= 0) return false;
  const car = ctx.cars.find((c) => c.id === carId);
  // REQ §13.206 (b): a private car meets every car need - its owner knows what it carries.
  return !car || (car.type !== "temporary" && !car.features.includes("large_trunk"));
}

/** REQ §13.200: how many of `ride`'s served requests still need a towing car (towing that was not waived by hand). */
export function towCountOf(ride: BoardRide): number {
  return servedOf(ride).filter((entry) => entry.tow_hitch && !entry.luggage_waived).length;
}

/**
 * REQ §13.200: a towing request goes only on a car with the `tow_hitch` feature, and the hitch carries one
 * towing request per ride: `incoming` towing requests added to `existing` already on the ride. Like
 * `luggageWarns`, a warning the Sadran may accept ("לשבץ בכל זאת"), not a refusal.
 */
export function towWarns(ctx: Pick<BoardDropContext, "cars">, carId: string, incoming: number, existing = 0): boolean {
  if (incoming <= 0) return false;
  const car = ctx.cars.find((c) => c.id === carId);
  if (car?.type === "temporary") return false;   // REQ §13.206 (b)
  return !car || !car.features.includes("tow_hitch") || incoming + existing > 1;
}

/**
 * The requests among `requests` that would need the waiver on `carId` (they still need a large trunk or a
 * towing car and the car has none) - what the board's "צריך תא מטען גדול / רכב גורר" confirmation is about.
 * `existingTow` = towing requests already riding the ride they are dropped onto (the hitch holds one).
 */
export function requestsNeedingSmallTrunkWaiver<T extends LuggageFields>(ctx: Pick<BoardDropContext, "cars">, carId: string, requests: readonly T[], existingTow = 0): T[] {
  const luggageNeeding = requests.filter((request) => needsLargeTrunk(request));
  const towNeeding = requests.filter((request) => needsTowHitch(request));
  const luggageWarn = luggageWarns(ctx, carId, luggageNeeding.length);
  const towWarn = towWarns(ctx, carId, towNeeding.length, existingTow);
  return requests.filter((request) => (luggageWarn && needsLargeTrunk(request)) || (towWarn && needsTowHitch(request)));
}

/** REQ §13.101 (j): can `carId` take `request` for the whole `[startsAt, endsAt)` span (active, no maintenance, no ride, luggage ok)? Only this week's rides are known here - the server re-checks. */
export function carFreeForSpan(ctx: BoardDropContext, carId: string, startsAt: string, endsAt: string, hasLuggage: boolean, originId?: string | null, hasTow = false): boolean {
  // R2B5: only a car that is at the series' starting place when the span begins (not one parked away).
  if (originId && originMismatch(ctx, carId, originId, startsAt)) return false;
  if (unavailable(ctx, carId, startsAt, endsAt) || luggageWarns(ctx, carId, hasLuggage ? 1 : 0) || towWarns(ctx, carId, hasTow ? 1 : 0)) return false;
  const car = ctx.cars.find((c) => c.id === carId);
  if (!car || car.type === "temporary") return false;
  return !wouldOverlap({ startsAt, endsAt }, ctx.rides.filter((ride) => ride.car_id === carId && ride.status !== "cancelled" && ride.starts_at && ride.ends_at)
    .map((ride) => ({ startsAt: ride.starts_at!, endsAt: ride.ends_at! })), 0);
}

/**
 * Does any of `carId`'s seat configurations fit `need`? A car with NO configuration fits nobody
 * (SQL `car_fits`, solver `fits` - REQ item 108 D3), except while the configurations are still
 * loading (`seatConfigsLoaded === false`), when the answer is unknown and nothing is blocked.
 */
export function seatsFit(ctx: BoardDropContext, carId: string, need: SeatNeed): boolean {
  const configs = ctx.seatConfigsByCarId.get(carId) ?? [];
  if (configs.length === 0) return ctx.seatConfigsLoaded === false;
  return configs.some((c) => c.adults >= need.adults && c.child_seats >= need.childSeats && c.boosters >= need.boosters);
}

/**
 * Maintenance/active-status only — **not** location-aware (REQUIREMENTS §13.93: a Sadran
 * manual ride move is always allowed regardless of where the car currently is; it produces a
 * chain-break warning afterwards instead of being blocked, SOLVER.md §1.3a `chainBreaks()`).
 * The origin-at-this-time check for a genuinely new placement lives in `isUnmetDropValid`
 * (`carLocationAt`) — only an *unmet request* card is location-gated on drop.
 */
/** A drop a person makes by hand: only an inactive car refuses it - maintenance asks when saving (DB3). */
export function carInactive(ctx: BoardDropContext, carId: string): boolean {
  return ctx.cars.find((car) => car.id === carId)?.status !== "active";
}

export function unavailable(ctx: BoardDropContext, carId: string, startsAt: string, endsAt: string): boolean {
  if (ctx.cars.find((car) => car.id === carId)?.status !== "active") return true;
  // Same rule as SQL `rides_before_write` (REQ item 108 c): the ride blocks the car until its end PLUS the turnaround buffer
  // (a block may not start within the turnaround after the ride), and nothing before its start.
  const bufferedEnd = new Date(Date.parse(endsAt) + (ctx.turnaroundMinutes ?? 30) * 60_000).toISOString();
  if (wouldOverlap({ startsAt, endsAt: bufferedEnd }, ctx.maintenanceBlocks.filter((block) => block.car_id === carId)
    .map((block) => ({ startsAt: block.starts_at, endsAt: block.ends_at })), 0)) return true;
  return false;
}

export function mergeCandidateForRide(ctx: BoardDropContext, rideId: string, carId: string, _startsAt: string, _endsAt: string, hostRideId?: string) {
  const source = ctx.rides.find((ride) => ride.id === rideId);
  if (!source?.needs_driver || !hostRideId) return null;
  const host = ctx.rides.find((ride) => ride.id !== rideId && ride.car_id === carId && ride.starts_at && ride.ends_at
    && ride.id === hostRideId && !!ride.driver_id && !ride.needs_driver && !isReservation(ride));
  const guest = source ? servedOf(source).find((entry) => entry.role === "driver") ?? servedOf(source)[0] : undefined;
  if (!source?.starts_at || !source.ends_at || !host?.starts_at || !host.ends_at || !guest) return null;
  const request = ctx.requests.find((request) => request.id === guest.request_id);
  const window = mergedHostWindow(ctx, host, request, guest.leg ?? (request ? defaultMergeLeg(request) : "both"));
  return window ? { host, source, request, window } : null;
}

/** Shared timestamp conversion for the current day and snapped preview/drop windows. */
export function minutesIso(ctx: Pick<BoardDropContext, "selectedDay">, minutes: number): string {
  const date = new Date(`${ctx.selectedDay}T12:00:00Z`);
  date.setUTCDate(date.getUTCDate() + Math.floor(minutes / 1440));
  const time = formatMinutes(((minutes % 1440) + 1440) % 1440);
  return fromZonedTime(`${date.toISOString().slice(0, 10)}T${time}:00`, TZ).toISOString();
}

/** Validate the live preview window, including phantom requests dragged into real cars. */
export function isDropTargetValid(ctx: BoardDropContext, rideId: string, carId: string, startMinutes: number, endMinutes: number, hostRideId?: string): boolean {
  if (carId.startsWith("phantom:")) return !rideId.startsWith("request:");
  if (rideId.startsWith("request:")) {
    const item = ctx.unmetItems.find((item) => unmetItemId(item) === rideId);
    return !!item && isUnmetDropValid(ctx, item, carId, startMinutes, hostRideId);
  }
  if (startMinutes < 0 || endMinutes > 1439 || endMinutes <= startMinutes || carInactive(ctx, carId)) return false;
  const ride = ctx.rides.find((r) => r.id === rideId);
  if (ride && privateCarBlocksRide(ctx, ride, carId)) return false;
  if (!ride?.starts_at || !ride.ends_at) return true;
  const merge = mergeCandidateForRide(ctx, rideId, carId, minutesIso(ctx, startMinutes), minutesIso(ctx, endMinutes), hostRideId);
  if (merge) {
    if (!merge.host.driver_id || merge.host.needs_driver || !merge.request || mergeInvalidReason(merge.host, merge.request, defaultMergeLeg(merge.request), ctx.route) || unavailable(ctx, carId, merge.window.startsAt, merge.window.endsAt)) return false;
    if (!seatsFit(ctx, carId, mergedSeatNeed(merge.host, merge.request))) return false;
    return !wouldOverlap(merge.window, ctx.rides.filter((other) => other.id !== rideId && other.id !== merge.host.id && other.car_id === carId && other.starts_at && other.ends_at)
      .map((other) => ({ startsAt: other.starts_at!, endsAt: other.ends_at! })), 0);
  }
  if (!seatsFit(ctx, carId, passengersOf(ride))) return false;
  return true;
}

/**
 * REQ §13.95 (H2): a הקפצה's second leg dropped on the car that already carries its other leg
 * becomes a connected pair driven by the requester (SQL connects it inside `edit_ride`). Between
 * the legs the car waits at the destination, so none of the "car must be at the origin" /
 * "wrap window" rules apply to that drop.
 */
export function connectsOtherLeg(ctx: Pick<BoardDropContext, "rides">, item: UnmetListItem, carId: string): boolean {
  if (!item.leg || tripTypeOf(item.request) !== "drop_off") return false;
  return ctx.rides.some((ride) => ride.car_id === carId && ride.status !== "cancelled"
    && servedOf(ride).some((entry) => entry.request_id === item.request.id));
}

export function unmetRequestPassengers(r: WeekRequestRow): SeatNeed {
  // The requester's own seat is counted in `adults` when they drive (round trip, one way); a
  // drop-off needs a separate driver seat.
  return { adults: r.adults + (requesterDrives(r) ? 0 : 1), childSeats: r.child_seats, boosters: r.boosters };
}

export function unmetCandidateWindow(ctx: BoardDropContext, item: UnmetListItem, minutes: number, standalone = false, carId?: string): { startsAt: string; endsAt: string } | null {
  const req = item.request;
  const passenger = requestWindow(req);
  // Only a drop-off (הקפצה) is a chauffeur ride with its own wider window; a one-way trip is
  // the requester driving departure -> departure + route minutes, a round trip its whole span.
  const chauffeur = standalone && tripTypeOf(req) === "drop_off";
  const original = chauffeur ? standaloneChauffeurWindow(req, ctx.chauffeurDwellMinutes) : passenger;
  if (!original || !passenger || !requestStart(req) || dateKey(new Date(requestStart(req)!)) !== ctx.selectedDay) return null;
  const duration = (Date.parse(original.endsAt) - Date.parse(original.startsAt)) / 60_000;
  const requestedMinutes = isoToDayMinutes(passenger.startsAt, ctx.selectedDay);
  const offset = chauffeur && req.trip_shape === "one_way_from" ? (Date.parse(passenger.startsAt) - Date.parse(original.startsAt)) / 60_000 : 0;
  const windowAt = (at: number) => {
    const start = at - offset;
    return start < 0 || start + duration > 1439 ? null : { startsAt: minutesIso(ctx, start), endsAt: minutesIso(ctx, start + duration) };
  };
  // A drop near the requested time snaps to it - unless that slot is taken on the car while the dropped
  // time is free (R3B4: the Sadran placed it later on purpose).
  if (Math.abs(minutes - requestedMinutes) <= 15 && minutes !== requestedMinutes) {
    const snapped = windowAt(requestedMinutes);
    const dropped = windowAt(minutes);
    if (snapped && !(carId && dropped && carBusy(ctx, carId, snapped) && !carBusy(ctx, carId, dropped))) return snapped;
    return dropped;
  }
  return windowAt(minutes);
}

/**
 * R14B7: the minute of the day a placed window really starts at, and whether that differs from the minute the Sadran
 * dropped it on (a drop within 15 minutes of the requested time snaps to it; a chauffeur window may start earlier).
 */
export function placedStartVersusDrop(ctx: Pick<BoardDropContext, "selectedDay">, window: { startsAt: string }, droppedMinutes: number): { startMinutes: number; moved: boolean } {
  const startMinutes = isoToDayMinutes(window.startsAt, ctx.selectedDay);
  return { startMinutes, moved: startMinutes !== droppedMinutes };
}

/** The car is in maintenance/inactive or already has a ride overlapping `window`. */
function carBusy(ctx: BoardDropContext, carId: string, window: { startsAt: string; endsAt: string }): boolean {
  return unavailable(ctx, carId, window.startsAt, window.endsAt)
    || wouldOverlap(window, ctx.rides.filter((ride) => ride.car_id === carId && ride.status !== "cancelled" && !!ride.starts_at && !!ride.ends_at)
      .map((ride) => ({ startsAt: ride.starts_at!, endsAt: ride.ends_at! })), 0);
}

export function unmetMergeHost(ctx: BoardDropContext, item: UnmetListItem, carId: string, _minutes: number, hostRideId?: string) {
  // R2B7: a drop on a ride is a merge attempt for every trip type (round trips included).
  if (!hostRideId) return undefined;
  return ctx.rides.find((ride) => ride.id === hostRideId && ride.status !== "cancelled" && ride.car_id === carId && !isReservation(ride)
    && !servedOf(ride).some((entry) => entry.request_id === item.request.id));
}

export function unmetPreviewWindow(ctx: BoardDropContext, item: UnmetListItem, carId: string, minutes: number, hostRideId?: string) {
  const host = unmetMergeHost(ctx, item, carId, minutes, hostRideId);
  return host?.starts_at && host.ends_at
    ? mergedHostWindow(ctx, host, item.request, mergeLegForCard(item.request, item.leg ?? null))
    : unmetCandidateWindow(ctx, item, minutes, !connectsOtherLeg(ctx, item, carId), carId);
}

/**
 * R2B8: where the car must be when the request's leg starts, or `null` when the car's own place
 * does not matter. A return-only leg (pickup) starts at the pickup place (the request's destination);
 * a הקפצה is a chauffeur ride that starts wherever the car is sent from (the placement takes the
 * car's own location), so nothing is checked; every other leg starts at the request's origin.
 */
export function legStartPlaceId(request: Pick<WeekRequestRow, "origin_id" | "destination_id" | "trip_shape" | "trip_type">, homeId?: string | null): string | null {
  if (tripTypeOf(request) === "drop_off") return null;
  if (request.trip_shape === "one_way_from") return request.destination_id ?? null;
  return request.origin_id ?? homeId ?? null;
}

/**
 * REQUIREMENTS §13.93 (ORIGINS_PLAN §5): an unmet request card may only be dropped on a car
 * that is actually at the request's own origin when it would depart — mirrors
 * `CarTimeline.isFree`'s own origin check (SOLVER.md §1.3a), reimplemented against the board's
 * already-fetched rides/away-windows rather than a full solver timeline. `null` from
 * `carLocationAt` (not enough data loaded yet) never blocks — same "skip, don't false-positive"
 * spirit as the rest of this module before `conflictScan` is ready.
 */
/**
 * R23B2: where the car stands when a ride starts at `atIso` - where its last real ride on the car ended (a reservation
 * holds time only and never decides it), else where the week found it. Unlike `carLocationAt`, it does not fall back
 * to the base while another block (e.g. the reservation being overwritten) covers that time.
 */
export function carPlaceBefore(ctx: BoardDropContext, carId: string, atIso: string, excludeRideId?: string): string | null {
  const at = Date.parse(atIso);
  const previous = ctx.rides
    .filter((r) => r.id !== excludeRideId && r.status !== "cancelled" && !isReservation(r) && r.car_id === carId && r.ends_at && Date.parse(r.ends_at) <= at)
    .sort((a, b) => Date.parse(b.ends_at as string) - Date.parse(a.ends_at as string))[0];
  if (previous?.destination_id) return previous.destination_id;
  return ctx.carStartLocationId?.get(carId) ?? ctx.carBaseLocationId?.get(carId) ?? ctx.homeDestinationId ?? null;
}

export function originMismatch(ctx: BoardDropContext, carId: string, originId: string, atIso: string): boolean {
  const location = carLocationAt(ctx, carId, atIso);
  return location != null && location !== originId;
}

/**
 * R3B3: a הקפצה leg is a chauffeur ride from where the car is, and the server only accepts it when
 * that place is the leg's origin or destination (`ride_requests` leg-location check). A car parked
 * anywhere else cannot take it - the preview must be red and the drop refused up front.
 * Always `false` for other trip types and when the car's place is unknown.
 */
export function chauffeurCarElsewhere(ctx: BoardDropContext, req: WeekRequestRow, carId: string, atIso: string): boolean {
  if (tripTypeOf(req) !== "drop_off") return false;
  const where = carLocationAt(ctx, carId, atIso);
  if (!where) return false;
  const places = [req.origin_id ?? ctx.homeDestinationId, req.destination_id].filter((p): p is string => !!p);
  return places.length > 0 && !places.includes(where);
}

/**
 * REQUIREMENTS §13.93: a request that leaves the car somewhere other than where it started
 * (today, only an explicit one-way — `trip_type === 'one_way'`) strands the car's *next* scheduled
 * ride when that ride starts elsewhere — mirrors `CarTimeline.isFree(..., endLocationId)`. No next
 * ride at all never strands. Automatic placement refuses it; a Sadran's drop asks (CH1).
 */
export function strandsNextRide(ctx: BoardDropContext, carId: string, endLocationId: string, afterIso: string, excludeRideId?: string): boolean {
  return strandedNextRide(ctx, carId, endLocationId, afterIso, excludeRideId) !== null;
}

/** The car's next ride that would not find the car where it starts (`strandsNextRide`), or null. */
export function strandedNextRide(ctx: BoardDropContext, carId: string, endLocationId: string, afterIso: string, excludeRideId?: string): BoardRide | null {
  const next = ctx.rides
    .filter((r) => r.id !== excludeRideId && !isReservation(r) && r.car_id === carId && r.starts_at && Date.parse(r.starts_at) >= Date.parse(afterIso))
    .sort((a, b) => Date.parse(a.starts_at as string) - Date.parse(b.starts_at as string))[0];
  return next && next.origin_id != null && next.origin_id !== endLocationId ? next : null;
}

/** Why a merge is refused (R2M3/R2B17) - keys of `he.mergedRide.invalid`; the server's reason codes map to the same texts in `lib/rpc.ts`. */
export type MergeRefusal = "boards_at_end" | "detour_too_long" | "luggage_needs_large_trunk" | "private_car" | "seats_full" | "car_unavailable" | "time_overlap";

/**
 * The first reason `request` (on `leg`) may not join `host`, in the order a person would check it:
 * a private car, the route (boards at the end / detour), luggage, seats, maintenance, then another
 * ride on the same car in the merged window. `null` = valid. `excludeRideIds` are rides that stop
 * counting (a needs-driver ride being merged away).
 */
export function mergeRefusalReason(ctx: BoardDropContext, host: BoardRide, request: WeekRequestRow, leg: MergeLeg, excludeRideIds: readonly string[] = []): MergeRefusal | null {
  const carId = host.car_id;
  if (!carId) return null;
  if (privateCarBlocks(ctx, carId, request.requester_id)) return "private_car";
  const route = mergeInvalidReason(host, request, leg, ctx.route);
  if (route) return route;
  const window = mergedHostWindow(ctx, host, request, leg);
  if (!seatsFit(ctx, carId, mergedSeatNeed(host, request))) return "seats_full";
  if (!window) return null;
  if (unavailable(ctx, carId, window.startsAt, window.endsAt)) return "car_unavailable";
  const others = ctx.rides.filter((ride) => ride.id !== host.id && !excludeRideIds.includes(ride.id as string) && ride.car_id === carId && ride.status !== "cancelled" && ride.starts_at && ride.ends_at)
    .map((ride) => ({ startsAt: ride.starts_at!, endsAt: ride.ends_at! }));
  return wouldOverlap(window, others, 0) ? "time_overlap" : null;
}

/** Includes the whole chauffeur return block or expanded host, using actual
 * overlap rather than rejecting coordinator-approved short turnaround gaps. */
export function isUnmetDropValid(ctx: BoardDropContext, item: UnmetListItem, carId: string, minutes: number, hostRideId?: string): boolean {
  const window = unmetPreviewWindow(ctx, item, carId, minutes, hostRideId);
  if (privateCarBlocks(ctx, carId, item.request.requester_id)) return false;
  if (!window || carId.startsWith("phantom:") || unavailable(ctx, carId, window.startsAt, window.endsAt)) return false;
  const host = unmetMergeHost(ctx, item, carId, minutes, hostRideId);
  // A merge boards the guest *en route* (REQ §13.94): where the car is and where it ends are the
  // host's business, not the guest's origin/destination.
  const originId = legStartPlaceId(item.request, ctx.homeDestinationId);
  const connects = !host && connectsOtherLeg(ctx, item, carId);
  // R20H3 (owner 2026-11-15): a one-way leg from where the car is not standing stays a valid target too - the drop asks.
  if (!host && !connects && originId && tripTypeOf(item.request) !== "one_way" && originMismatch(ctx, carId, originId, window.startsAt)) return false;
  if (!host && !connects && chauffeurCarElsewhere(ctx, item.request, carId, window.startsAt)) return false;
  // CH1 (REQ §13.93, owner 2026-11-07): a one-way leg that would strand the car's next ride stays a valid target —
  // the drop asks "לשבץ בכל זאת?" (useBoardDnd) instead of refusing.
  if (host && mergeRefusalReason(ctx, host, item.request, mergeLegForCard(item.request, item.leg ?? null))) return false;
  const need = host ? passengersOf(host) : { adults: 1, childSeats: 0, boosters: 0 };
  if (!seatsFit(ctx, carId, host || !(requesterDrives(item.request) || connects)
    ? { adults: need.adults + item.request.adults, childSeats: need.childSeats + item.request.child_seats, boosters: need.boosters + item.request.boosters }
    : unmetRequestPassengers(item.request))) return false;
  // Without a merge host, `others` is every ride already on the target car — a plain drop
  // still needs to fit into that car's existing schedule, not just clear maintenance blocks
  // (previously this branch short-circuited to valid and let the SQL reject the overlap,
  // showing a green target followed by an error toast).
  const others = ctx.rides.filter((ride) => ride.id !== host?.id && ride.car_id === carId && ride.starts_at && ride.ends_at)
    .map((ride) => ({ startsAt: ride.starts_at!, endsAt: ride.ends_at! }));
  return !wouldOverlap(window, others, 0);
}

export interface UnmetPlacement {
  originId: string;
  destinationId: string;
  /** The requester drives (round trip, one way) or nobody does yet (drop-off: a chauffeur ride awaiting a driver). */
  driverIsRequester: boolean;
  served: { role: "driver" | "passenger"; leg: "out" | "return" | "both"; car_mode: "keep" | "relay" | "chauffeur" };
}

/**
 * How an unmet request card dropped on `carId` becomes a ride, by the member-facing trip type
 * (REQ §13.93; replaces the old `trip_shape` + department-home placement):
 * - `round_trip`: origin = destination = the request's origin, requester drives, `keep`.
 * - `one_way` (הלוך בלבד): origin -> destination, requester drives, `relay` (the car stays there).
 * - `drop_off` (הקפצה): a chauffeur ride; the ride's origin/destination is where the car is at the
 *   window start. With pickup (round-trip shape) only the out leg is placed (the card is one
 *   whole request; the return leg stays to be placed afterwards).
 * `null` when a one-way request has no destination place (free text cannot be a ride's end).
 */
export function unmetPlacement(ctx: BoardDropContext, req: WeekRequestRow, carId: string, windowStartIso: string): UnmetPlacement | null {
  const home = ctx.homeDestinationId;
  const origin = req.origin_id ?? home;
  if (!origin) return null;
  const type = tripTypeOf(req);
  if (type === "round_trip") {
    return { originId: origin, destinationId: origin, driverIsRequester: true, served: { role: "driver", leg: "both", car_mode: "keep" } };
  }
  const leg = req.trip_shape === "one_way_from" ? "return" : "out";
  if (type === "one_way") {
    if (!req.destination_id) return null;
    return { originId: origin, destinationId: req.destination_id, driverIsRequester: true, served: { role: "driver", leg, car_mode: "relay" } };
  }
  const where = carLocationAt(ctx, carId, windowStartIso) ?? (leg === "return" ? req.destination_id : origin) ?? origin;
  return { originId: where, destinationId: where, driverIsRequester: false, served: { role: "passenger", leg, car_mode: "chauffeur" } };
}

/**
 * The `shift` proposal payload for an unmet drop that falls outside the request's flexibility:
 * car + times (and the leg) only. Never places: `apply_proposal` writes a shift's places onto the
 * request, so a ride's own places (home/home for a round trip) would overwrite its destination.
 * Places change only through the explicit ride-detail route edit.
 */
export function unmetShiftPayload(req: WeekRequestRow, carId: string, window: { startsAt: string; endsAt: string }, _placement?: UnmetPlacement, leg?: "out" | "return"): Record<string, unknown> {
  const type = tripTypeOf(req);
  if (type === "round_trip") return { car_id: carId, depart_at: window.startsAt, return_at: window.endsAt };
  if (type === "one_way") return req.trip_shape === "one_way_from"
    ? { car_id: carId, return_at: window.endsAt }
    : { car_id: carId, depart_at: window.startsAt };
  // R4B3/R4B4: a drop-off shift carries its car (drawn on it) and, for one leg of a split drop-off, that leg.
  const pickup = req.trip_shape === "one_way_from";
  return { car_id: carId, ...(pickup ? { return_at: window.endsAt } : { depart_at: window.startsAt }), ...(leg ? { leg } : {}) };
}

/**
 * R16B4: the `shift` payload for dragging / resizing a placed ride beyond its flexibility. A ride that carries
 * the request's both legs sends the ride's window and places, as before. A ride that carries ONE leg (one half of a
 * הקפצה, a relay leg) sends that leg and that leg's own time moved by the drag (`depart_at` + the start's move for
 * the out leg, `return_at` + the end's move for the return leg) — never the other leg's time, never the ride's
 * places (`apply_proposal` writes a shift's places onto the request). `ride_starts_at`/`ride_ends_at` = the leg ride as
 * drawn: the server holds exactly that window and frees the ride's old time (`_proposal_car_holds`, `_sync_draft_hold`).
 */
export function rideShiftPayload(
  ride: Pick<BoardRide, "id" | "starts_at" | "ends_at" | "origin_id" | "destination_id">,
  req: Pick<WeekRequestRow, "depart_at" | "return_at" | "trip_type" | "trip_shape"> | undefined,
  leg: "out" | "return" | "both" | undefined,
  carId: string,
  newStartsAt: string,
  newEndsAt: string,
): Record<string, unknown> {
  if (!req || (leg !== "out" && leg !== "return")) {
    return { car_id: carId, depart_at: newStartsAt, return_at: newEndsAt, origin_id: ride.origin_id, destination_id: ride.destination_id, ride_id: ride.id };
  }
  const moved = (base: string | null, from: string | null, to: string) =>
    new Date(Date.parse(base ?? from ?? to) + (from ? Date.parse(to) - Date.parse(from) : 0)).toISOString();
  return {
    car_id: carId, ride_id: ride.id, ride_starts_at: newStartsAt, ride_ends_at: newEndsAt,
    ...(tripTypeOf(req) === "drop_off" ? { leg } : {}),
    ...(leg === "out" ? { depart_at: moved(req.depart_at, ride.starts_at, newStartsAt) } : { return_at: moved(req.return_at, ride.ends_at, newEndsAt) }),
  };
}
