// src/features/sadran/applySolve.ts
//
// Solve/apply orchestration for the Sadran board and week dashboard
// (REQUIREMENTS §7.1, SOLVER.md §5, docs/UX_FLOWS.md §19 "Solve/apply
// semantics after owner testing"). Gathers every input `buildSolverInput`
// needs, runs the pure `solve()` in the browser, and shapes the result into
// the `apply_solver_result`/`record_solver_preview` RPC payload
// (supabase/migrations/20260907091500_rpc.sql + 20260907093300_*.sql).
// No React here — screens call these from a mutation. `solverRun.ts`
// re-exports everything from this module (kept as a thin compatibility
// shim so existing imports do not need to change).
//
// --- Bug: rides disappearing even after the mode='full'/'remaining' fix ---
//
// Owner report (after the previous fix pass, docs/UX_FLOWS.md §17 item 5):
// "clicking Solve and Autofill STILL sometimes makes certain rides
// disappear." Reproduced directly: Solve → Apply, then Solve → Apply again
// with *no changes in between* (sequence (a) of the investigation) makes
// every ride the first solve placed vanish from the board on the second
// apply, while the requests they served stay stuck at `assigned`/`merged`
// with no ride at all — exactly what an owner would call "rides
// disappearing" (its ride is gone; the request never returns to the unmet
// list because nothing ever marks it `waitlisted` either).
//
// Root cause (was in the old `gatherSolverContext`, this file's
// predecessor `solverRun.ts`): `OPEN_REQUEST_STATUSES = new
// Set(['submitted', 'waitlisted'])` decided which requests the solver was
// even shown, *by request status*, while `eligibleBoardRides` (which rides
// become `fixedRides`) decided independently *by `is_pinned`*. In `'full'`
// mode `eligibleBoardRides` is only genuinely pinned rides — but a request
// already `assigned`/`merged` by a *previous solve's own unpinned ride* has
// neither status `submitted`/`waitlisted` (so `OPEN_REQUEST_STATUSES`
// excludes it) nor a pinned ride (so it is not a `fixedRide` either). It
// falls into neither bucket: the solver never sees it, so `solve()`'s
// output never mentions it (not in `assignments`, not in `unmet`) — yet
// `apply_solver_result`'s `'full'` mode still deletes every unpinned draft
// ride, including this one, because from the RPC's point of view an
// unpinned ride is by definition solver-made and replaceable. The request
// row is never touched (it is not in the payload's `request_statuses`
// either), so it is left `assigned`/`merged` pointing at nothing.
//
// Fix: a request is "open" (fed to `solve()`) whenever it is *not already
// served by a `fixedRide`* and its status is not one the solver must never
// silently touch (`draft`/`proposed`/`denied`/`external`/`withdrawn`/
// `cancelled` — mid-negotiation or already resolved by the Sadran another
// way). `assigned`/`merged` requests are reopened exactly when their ride
// is not fixed — i.e. exactly the requests a `'full'` re-solve is actually
// allowed to touch. This makes every request `solve()` is allowed to move
// show up somewhere in its output (an assignment, or `unmet` → the RPC then
// marks it `waitlisted`), so nothing is ever silently orphaned in either
// mode. Covered by `applySolve.test.ts` and
// `supabase/tests/solve_semantics.sql`.

import { requestsRidingAsAdded } from "@/features/rides/ridingAsAdded";
import { fetchCars, fetchCarSeatConfigs, fetchDestinations, fetchRideTypes } from "@/features/fleet/api";
import { buildSolverInput, buildWeek, FREE_TEXT_DESTINATION_ID } from "@/features/solverBridge/buildSolverInput";
import { solve } from "@/solver";

import * as api from "./api";
import { isoToSlot, slotToIso } from "./board/geometry";
import { DEFAULT_STOP_MINUTES, homeTravelEdges, makeHop, type Hop } from "@/lib/rideRoute";
import { needsLargeTrunk, needsTowHitch } from "@/lib/luggageWaiver";
import { dateKey } from "@/lib/time";
import { effectiveWeekSettings } from "@/lib/weekSettings";
import { alternativeLegs, requestIdsWithOpenProposal, resolveDraftPlacements } from "./board/draftOverlay";

import type { BoardRide, ProposalRow, RequestRow, WeekRequestRow } from "./api";
import type { Assignment, AssignmentLeg, FixedRide, Passengers, Policy, SolverInput, SolverOutput } from "@/solver";

export const SOLVER_CLIENT_VERSION = "sadran-board-client@1";

/**
 * Thin wrapper around `Date.now()` so components can time a solve run
 * without calling the impure global directly — this project's
 * `react-hooks/purity` lint rule flags `Date.now()`/`Math.random()`
 * reachable from a component's render pass; wrapping it in an ordinary
 * (non-component) module function keeps the call out of that analysis, the
 * same way `MaintenanceScreen.tsx`'s `useState(() => Date.now())` idiom does
 * for a one-time read (this one is for a real per-click duration measurement,
 * where a lazy `useState` initializer would be wrong — it must re-read on
 * every call, not just the first render).
 */
export function nowMs(): number {
  return Date.now();
}

import { doubledAdultSeats, isReservation, servedOf, type ServedEntry } from "@/features/rides/servedOf";
import { peopleOf } from "@/features/rides/ridePeople";

export { servedOf, namedPassengersOf, withChildNames, representativeRideTypeCode, relayPartnerOf, rideViaNames } from "@/features/rides/servedOf";
export type { ServedEntry, RidePassengerEntry, RelayPartner } from "@/features/rides/servedOf";


/** `served` in the shape `edit_ride`'s payload expects, unchanged — for a board edit that only moves/reassigns a ride. */
export function servedToEditRideLegs(
  entries: readonly ServedEntry[],
): { request_id: string; role: "driver" | "passenger"; leg: "out" | "return" | "both"; car_mode: ServedEntry["car_mode"] }[] {
  return entries.map((s) => ({ request_id: s.request_id as string, role: s.role, leg: s.leg, car_mode: s.car_mode }));
}

/**
 * Maps one board ride into a `FixedRide` constraint for `solve()`. A
 * documented simplification (the same kind stage 2c's policy preview already
 * took): every served leg is given the *ride's own* origin/destination
 * rather than the precise per-leg travel direction `AssignmentLeg.originId/
 * destinationId` describes (SOLVER.md §2) — that distinction only matters
 * for relay-pair suggestion text, which a fixed ride never re-enters (it is
 * already placed and excluded from re-pairing by virtue of being fixed).
 */
export function boardRideToFixedRide(ride: BoardRide, weekStartMs: number): FixedRide | null {
  if (
    !ride.id ||
    !ride.car_id ||
    !ride.starts_at ||
    !ride.ends_at ||
    !ride.origin_id ||
    !ride.destination_id
  ) {
    return null;
  }
  // REQ §89 (owner 2026-09-15): an unclaimed automatic relocation ride is the DB's own
  // chain-healing placeholder, not a real plan — it disappears the moment a real leg covers
  // the gap, so the solver must never pin it as a constraint. A *claimed* one (`driver_id`
  // set) is an ordinary one-way leg and stays fixed like any other ride.
  // R6B6: a Sadran car move (`pin_reason = 'CAR_MOVE'`, also auto_relocation) is a real, location-deciding ride:
  // it stays fixed even without a driver, or "a car move back to base" would still warn CAR_AWAY_AT_WEEK_END.
  if (ride.auto_relocation && !ride.driver_id && ride.pin_reason !== "CAR_MOVE") {
    return null;
  }
  const served = servedOf(ride);
  const legs: AssignmentLeg[] = served.map((s) => ({
    requestId: s.request_id as string,
    leg: s.leg,
    carMode: s.car_mode,
    originId: ride.origin_id as string,
    destinationId: ride.destination_id as string,
    role: s.role,
  }));
  // R19B3: a ride carries its out leg and its return leg at different times — an out-only and a return-only rider
  // share a seat. The load is the larger leg's, per seat kind (conservative: never below either leg).
  const onLeg = (leg: "out" | "return") => served.filter((s) => s.leg === leg || s.leg === "both");
  const loadOf = (rows: typeof served): Passengers => rows.reduce<Passengers>(
    (acc, s) => ({
      adults: acc.adults + s.adults,
      childSeats: acc.childSeats + s.child_seats,
      boosters: acc.boosters + s.boosters,
    }),
    // DP1-2: one person on two of the leg's requests counts once
    { adults: -doubledAdultSeats(rows), childSeats: 0, boosters: 0 },
  );
  const outLoad = loadOf(onLeg("out"));
  const returnLoad = loadOf(onLeg("return"));
  const passengers: Passengers = {
    adults: Math.max(outLoad.adults, returnLoad.adults),
    childSeats: Math.max(outLoad.childSeats, returnLoad.childSeats),
    boosters: Math.max(outLoad.boosters, returnLoad.boosters),
  };
  const countOn = (leg: "out" | "return", pick: (s: (typeof served)[number]) => boolean) => onLeg(leg).filter(pick).length;
  const luggageCount = Math.max(countOn("out", (s) => !!s.luggage && !s.luggage_waived), countOn("return", (s) => !!s.luggage && !s.luggage_waived));
  const towCount = Math.max(countOn("out", (s) => !!s.tow_hitch && !s.luggage_waived), countOn("return", (s) => !!s.tow_hitch && !s.luggage_waived));   // REQ §13.200

  // R20B5 (SOLVER §3.7b): who rides it and on which leg — the solver never moves one of them into another ride.
  const riders = peopleOf(ride).flatMap((person) =>
    person.person_id ? [{ memberId: person.person_id, leg: person.leg ?? "both", ...(person.request_id ? { requestId: person.request_id } : {}) }] : []);
  if (ride.driver_id && !riders.some((r) => r.memberId === ride.driver_id)) riders.unshift({ memberId: ride.driver_id, leg: "both" });

  return {
    id: ride.id,
    carId: ride.car_id,
    riders,
    window: { start: isoToSlot(ride.starts_at, weekStartMs), end: isoToSlot(ride.ends_at, weekStartMs) },
    originId: ride.origin_id,
    destinationId: ride.destination_id,
    driverRequestId: served.find((s) => s.role === "driver")?.request_id ?? undefined,
    driverMemberId: ride.driver_id ?? undefined,
    legs,
    servedRequestIds: served.map((s) => s.request_id as string),
    passengers,
    luggageCount,
    ...(towCount > 0 ? { towCount } : {}),
    overnightAck: !!ride.overnight_ack_by,
    // REQ §13.96: a reservation (no served requests, not an auto relocation ride) is location-neutral.
    ...(isReservation(ride) ? { locationNeutral: true } : {}),
    approvedBufferAfterSlots: ride.turnaround_override_minutes == null ? undefined : Math.ceil(ride.turnaround_override_minutes / 15),
    ...(ride.series_id ? { seriesId: ride.series_id } : {}),
    kind: "pinned",
  };
}

export interface PolicyChoice {
  policyId: string;
  policyVersionId: string;
  versionNo: number;
  rules: unknown;
  /** `policy_versions.settings` (owner, 2026-09-14; SOLVER.md §3.6/§3.6.2, REQ §13.84).
   * Optional/absent = `{}` (spread) — every caller that predates this field keeps working. */
  settings?: unknown;
}

export interface GatherSolverContextParams {
  departmentId: string;
  weekStart: string;
  homeDestinationId: string;
  policy: PolicyChoice;
  /**
   * `'remaining'` ("שבץ בקשות פתוחות" / "solve open requests" — the
   * PRIMARY action, REQUIREMENTS §7.1, SOLVER.md §5.1): every current ride
   * is pinned as a `fixedRide`, so `apply_solver_result` only ever *adds*
   * rides for requests that were genuinely still open — nothing already
   * placed can ever move or disappear.
   *
   * `'full'` ("פתור מחדש את כל השבוע" / "re-solve the whole week" — a
   * separate, explicit action): only genuinely pinned rides (manual edits,
   * accepted proposals, temporary-car owner rides, live auto-approvals —
   * every one of them sets `rides.is_pinned = true`) are fixed; every other
   * currently-served request is reopened and may be replaced. Always pairs
   * with `previousAssignments` for continuity and, on the caller side, a
   * confirm step naming what would change (see `computeFullResolveDiff`).
   */
  mode: "full" | "remaining";
  /** Publication scoring includes every submitted outcome, including fixed and denied requests. */
  forScoring?: boolean;
}

export interface SolverContext {
  input: SolverInput;
  weekStartMs: number;
  policyVersionId: string;
  requestsById: Map<string, RequestRow>;
  /** `'full'` only: the non-pinned board rides this re-solve may replace (for `computeFullResolveDiff`). */
  replaceableRides: BoardRide[];
  boardRides: BoardRide[];
  /**
   * Hardening 2026-10-29: `solver_state_fingerprint` read *before* the solver input. Sent as the payload's
   * `state_fingerprint`; `apply_solver_result` refuses it as `stale_input` when the week changed meanwhile (another
   * Sadran's auto-fill or edit), instead of applying a solve made on an older state.
   */
  stateFingerprint?: string;
}

/**
 * Requests a re-solve is allowed to reconsider once they are not already
 * served by a `fixedRide`: `submitted`/`waitlisted` (genuinely never
 * placed) as well as `assigned`/`merged` (placed by a *non-fixed*, i.e.
 * solver-made, ride — exactly the rides a re-solve may replace). Excludes
 * `draft` (not yet submitted), `proposed` (a proposal is mid-flight, the
 * Sadran must resolve it explicitly), and the resolved-elsewhere terminal
 * statuses `denied`/`external`/`withdrawn`/`cancelled` — the solver is
 * stateless about status (SOLVER.md §5.1); this is the caller's policy.
 *
 * This replaces the old, narrower `OPEN_REQUEST_STATUSES = {submitted,
 * waitlisted}` allow-list, which was the root cause of the "rides
 * disappear" bug described in this file's header comment: an
 * `assigned`/`merged` request whose ride was *not* fixed used to be
 * invisible to the solver entirely (neither open nor a `fixedRide`), so a
 * `'full'` re-solve deleted its ride without ever being asked to replace
 * it.
 */
const REOPENABLE_REQUEST_STATUSES = new Set(["submitted", "waitlisted", "assigned", "merged"]);

/**
 * Pure filter, extracted from `gatherSolverContext` so the actual bug fix
 * (see this file's header comment) is unit-testable without mocking every
 * Supabase fetch `gatherSolverContext` makes — `applySolve.test.ts` exercises
 * this directly with the exact "assigned request, unpinned ride, full mode"
 * shape that used to make the request invisible to the solver.
 */
export function selectOpenRequests<R extends { id: string; status: string }>(
  allRequests: readonly R[],
  fixedRequestIds: ReadonlySet<string>,
  /** REQ §13.94: requests with a draft/sent/accepted proposal are left alone (see `requestIdsWithOpenProposal`). */
  proposalRequestIds: ReadonlySet<string> = new Set(),
): R[] {
  return allRequests.filter((r) => REOPENABLE_REQUEST_STATUSES.has(r.status) && !fixedRequestIds.has(r.id) && !proposalRequestIds.has(r.id));
}

/**
 * Per-day autofill (REQ §13.109 b, R7U1): keep only the requests anchored on `day`
 * (`yyyy-MM-dd`, Jerusalem) — anchor = first departure, else the return. Every other day's rides
 * stay fixed because the context is built in `'remaining'` mode. A multi-day series that touches
 * the chosen day (R8B1) goes through with ALL its days (every leg row sharing its `seriesId`), so the
 * solver places it over its whole span instead of `UNMET_SERIES_NO_CAR`; the QA CLI (`scripts/qa/sadran.ts autofill --day`) calls this same function. Mutates `input`.
 */
export function restrictInputToDay(input: SolverInput, day: string): void {
  const onDay = (r: SolverInput["requests"][number]) => {
    const anchor = r.departureMs ?? r.returnMs;
    return anchor != null && dateKey(new Date(anchor)) === day;
  };
  const seriesOnDay = new Set(input.requests.filter((r) => r.seriesId && onDay(r)).map((r) => r.seriesId));
  input.requests = input.requests.filter((r) => onDay(r) || (r.seriesId != null && seriesOnDay.has(r.seriesId)));
}

/**
 * REQ §13.94: each unsent draft's resulting window as a fixed block on its car, so auto-fill and
 * re-solves never double-book it. A merge draft widens its host ride's own block (the host is
 * made fixed first when the mode left it free) and adds the guest to it.
 */
export function draftFixedRides(
  proposals: readonly ProposalRow[],
  allRequests: readonly RequestRow[],
  boardRides: readonly BoardRide[],
  fixedRides: readonly FixedRide[],
  destinations: readonly { id: string; travel_minutes: number | null }[],
  homeDestinationId: string,
  weekStartMs: number,
  route?: { hop: Hop; stopMinutes: number },
  /** Turnaround buffer in slots: two blocks on one car closer than this would crash the solver's timeline. */
  bufferSlots = 0,
): FixedRide[] {
  const travelById = new Map(destinations.map((d) => [d.id, d.travel_minutes]));
  const requests = allRequests.map((r) => ({ ...r, destination_travel_minutes: r.destination_id ? travelById.get(r.destination_id) ?? null : null })) as unknown as WeekRequestRow[];
  const result = [...fixedRides];
  for (const placement of resolveDraftPlacements(proposals, requests, boardRides, homeDestinationId, route)) {
    const request = allRequests.find((r) => r.id === placement.requestId);
    if (!request) continue;
    const window = { start: isoToSlot(placement.startsAt, weekStartMs), end: isoToSlot(placement.endsAt, weekStartMs) };
    if (placement.type === "merge") {
      let index = result.findIndex((f) => f.id === placement.hostRideId);
      if (index < 0) {
        const host = boardRides.find((r) => r.id === placement.hostRideId);
        const fixed = host ? boardRideToFixedRide(host, weekStartMs) : null;
        if (!fixed) continue;
        result.push(fixed);
        index = result.length - 1;
      }
      const hostFixed = result[index];
      if (!hostFixed) continue;
      result[index] = {
        ...hostFixed,
        window: { start: Math.min(hostFixed.window.start, window.start), end: Math.max(hostFixed.window.end, window.end) },
        servedRequestIds: [...hostFixed.servedRequestIds, request.id],
        riders: [...(hostFixed.riders ?? []), { memberId: request.requester_id, leg: "both", requestId: request.id }],
        passengers: {
          adults: hostFixed.passengers.adults + request.adults,
          childSeats: hostFixed.passengers.childSeats + request.child_seats,
          boosters: hostFixed.passengers.boosters + request.boosters,
        },
      };
      continue;
    }
    // REQ §13.112 (a): a plan-B draft holds the car for its drop-off and its pickup (two chauffeur blocks), nothing else of the request.
    if (placement.type === "alternative") {
      const proposal = proposals.find((p) => p.id === placement.proposalId);
      const origin = placement.originId ?? homeDestinationId;
      for (const leg of alternativeLegs((proposal?.payload ?? {}) as Record<string, unknown>)) {
        const legWindow = { start: isoToSlot(leg.startsAt, weekStartMs), end: isoToSlot(leg.endsAt, weekStartMs) };
        if (result.some((f) => f.carId === leg.carId && legWindow.start < f.window.end + bufferSlots && f.window.start < legWindow.end + bufferSlots)) continue;
        result.push({
          id: `draft:${placement.proposalId}:${leg.leg}`, carId: leg.carId, window: legWindow, originId: origin, destinationId: origin,
          legs: [{ requestId: request.id, leg: leg.leg, carMode: "chauffeur", originId: origin, destinationId: placement.destinationId ?? origin, role: "passenger" }],
          servedRequestIds: [request.id],
          passengers: { adults: request.adults, childSeats: request.child_seats, boosters: request.boosters },
          luggageCount: needsLargeTrunk(request) ? 1 : 0, ...(needsTowHitch(request) ? { towCount: 1 } : {}), overnightAck: false, kind: "pinned",
        });
      }
      continue;
    }
    // The draft's window replaces the request's own current ride (and the ride it explicitly replaces).
    for (let i = result.length - 1; i >= 0; i--) {
      const f = result[i]!;
      const own = f.servedRequestIds.length === 1 && f.servedRequestIds[0] === request.id;
      if (f.id === placement.replacesRideId || (own && f.carId !== undefined && !f.id.startsWith("draft:"))) result.splice(i, 1);
    }
    // Genuinely overlapping blocks must not crash the solver: skip this draft (it stays a draft).
    if (result.some((f) => f.carId === placement.carId && window.start < f.window.end + bufferSlots && f.window.start < window.end + bufferSlots)) continue;
    const originId = placement.originId ?? homeDestinationId;
    const destinationId = placement.destinationId ?? originId;
    const roundTrip = request.trip_shape === "round_trip";
    result.push({
      id: `draft:${placement.proposalId}`,
      carId: placement.carId,
      window,
      originId,
      destinationId,
      driverRequestId: roundTrip ? request.id : undefined,
      legs: [{
        requestId: request.id,
        leg: roundTrip ? "both" : request.trip_shape === "one_way_from" ? "return" : "out",
        carMode: roundTrip ? "keep" : "chauffeur",
        originId,
        destinationId,
        role: roundTrip ? "driver" : "passenger",
      }],
      servedRequestIds: [request.id],
      riders: [{ memberId: request.requester_id, leg: "both", requestId: request.id }],
      passengers: { adults: request.adults, childSeats: request.child_seats, boosters: request.boosters },
      luggageCount: needsLargeTrunk(request) ? 1 : 0,
      ...(needsTowHitch(request) ? { towCount: 1 } : {}),
      overnightAck: false,
      kind: "pinned",
    });
  }
  return result;
}

/**
 * Every DB row `buildSolverContextFromData` needs, already fetched by the
 * caller. `gatherSolverContext` (below) fetches these itself for callers
 * that legitimately need a fresh read (apply paths); `BoardScreen`'s
 * `computePreview` instead passes its own TanStack Query hook data straight
 * through, so a debounced background preview never re-fetches the same 7-9
 * endpoints on every board edit (docs/HARDENING_2026-09.md §3 item 1).
 */
export interface SolverContextRows {
  departmentSettings: Awaited<ReturnType<typeof api.fetchDepartmentSettings>>;
  allRequests: RequestRow[];
  cars: Awaited<ReturnType<typeof fetchCars>>;
  destinations: Awaited<ReturnType<typeof fetchDestinations>>;
  rideTypes: Awaited<ReturnType<typeof fetchRideTypes>>;
  maintenanceBlocks: Awaited<ReturnType<typeof api.fetchMaintenanceBlocksForDepartment>>;
  boardRides: BoardRide[];
  seatConfigsFlat: Awaited<ReturnType<typeof fetchCarSeatConfigs>>;
  fairness: Awaited<ReturnType<typeof api.fetchFairnessStats>>;
  /** F5 (docs/SOLVER.md §3.6.2): `car_mileage_totals()`, car_id -> km. */
  mileageKmByCarId: Awaited<ReturnType<typeof api.fetchCarMileageTotals>>;
  /** REQUIREMENTS §13.93 (ORIGINS_PLAN §2 item 7): `car_start_locations()`, car_id -> {locationId, baseLocationId}. */
  carStartLocationsByCarId: Awaited<ReturnType<typeof api.fetchCarStartLocations>>;
  /** REQUIREMENTS §13.93 (ORIGINS_PLAN §2 item 6): `place_travel_for_week()` rows. */
  travel: Awaited<ReturnType<typeof api.fetchPlaceTravelForWeek>>;
  /** REQ §13.94: the week's proposals — drafts become fixed blocks, any open proposal removes its request from solving. */
  proposals?: ProposalRow[];
  /** REQ §13.108 D1: the week's `weeks` row — its `settings_overrides` (turnaround / chauffeur dwell) win over `departmentSettings`. */
  weekRow?: Pick<Awaited<ReturnType<typeof api.fetchWeekRow>> & object, "settings_overrides"> | null;
}

/** `fairness_stats()`'s `p_lookback_weeks` argument, read from the fairness rule's own params (default 3, CLAUDE.md decision 16). Exported so a caller that must fetch fairness itself (`gatherSolverContext` below, `BoardScreen`'s own fairness query) asks for the right lookback window without duplicating the policy-rules shape. */
export function policyLookbackWeeks(policy: PolicyChoice): number {
  const rawRules = (policy.rules as { type: string; weight: number; params?: unknown }[] | null) ?? [];
  const fairnessRule = rawRules.find((r) => r.type === "fairness");
  return (fairnessRule?.params as { lookbackWeeks?: number } | undefined)?.lookbackWeeks ?? 3;
}

/** `policy.settings.carChoice`, defaulting to `'spread'` (owner, 2026-09-14; SOLVER.md §3.6/§3.6.2, REQ §13.84). */
export function policyCarChoice(policy: PolicyChoice): Policy["carChoice"] {
  const raw = (policy.settings as { carChoice?: unknown } | null)?.carChoice;
  return raw === "pack" ? "pack" : "spread";
}

/**
 * Pure mapping from already-loaded rows to a `SolverContext` — the actual
 * `buildSolverInput` shaping `gatherSolverContext` used to do inline, right
 * after its own fetch. Extracted so a caller that already holds every row in
 * its own query cache (`BoardScreen`'s hooks) can skip the fetch entirely.
 */
export function buildSolverContextFromData(params: GatherSolverContextParams, rows: SolverContextRows): SolverContext {
  const {
    departmentSettings,
    allRequests,
    cars,
    destinations,
    rideTypes,
    maintenanceBlocks,
    boardRides,
    seatConfigsFlat,
    fairness,
    mileageKmByCarId,
    carStartLocationsByCarId,
    travel,
    weekRow,
    proposals = [],
  } = rows;

  const seatConfigsByCarId: Record<string, typeof seatConfigsFlat> = {};
  for (const row of seatConfigsFlat) (seatConfigsByCarId[row.car_id] ??= []).push(row);

  const maintenanceBlocksByCarId: Record<string, typeof maintenanceBlocks> = {};
  for (const row of maintenanceBlocks) (maintenanceBlocksByCarId[row.car_id] ??= []).push(row);

  const rideTypeCodesById = Object.fromEntries(rideTypes.map((rt) => [rt.id, rt.code]));

  const { startMs: weekStartMs } = buildWeek(params.weekStart, departmentSettings.day_end_time);

  const eligibleBoardRides = params.forScoring ? [] : params.mode === "remaining" ? boardRides : boardRides.filter((r) => r.is_pinned);
  const boardFixedRides = eligibleBoardRides
    .map((r) => boardRideToFixedRide(r, weekStartMs))
    .filter((f): f is FixedRide => f !== null);
  const scoringProposals = params.forScoring ? [] : proposals;
  const fixedRides = draftFixedRides(scoringProposals, allRequests, boardRides, boardFixedRides, destinations, params.homeDestinationId, weekStartMs,
    { hop: makeHop([...(travel ?? []), ...homeTravelEdges(params.homeDestinationId, destinations)]), stopMinutes: departmentSettings.stop_minutes ?? DEFAULT_STOP_MINUTES },
    Math.ceil(effectiveWeekSettings(departmentSettings, weekRow).turnaroundMinutes / 15));

  const fixedRequestIds = new Set(fixedRides.flatMap((f) => f.servedRequestIds));
  // PS1 (owner 2026-11-22): a request whose person already rides at its hours as a "+ נוסעים" passenger is left alone
  // (its card says so; placing it by hand asks first) - auto-fill never books them a second car.
  const ridingAsAdded = params.forScoring ? new Map() : requestsRidingAsAdded(allRequests, boardRides);
  const openRequests = params.forScoring
    ? allRequests.filter((r) => !["draft", "withdrawn", "cancelled"].includes(r.status))
    : selectOpenRequests(allRequests, fixedRequestIds, requestIdsWithOpenProposal(scoringProposals)).filter((r) => !ridingAsAdded.has(r.id));

  // Rides a 'full' re-solve may replace: current, non-pinned board rides
  // (i.e. everything not in `fixedRides`). Used both for continuity
  // (`previousAssignments`) and for the confirm-dialog diff
  // (`computeFullResolveDiff`). Meaningless in 'remaining' mode (nothing is
  // ever replaced there).
  const replaceableRides = params.mode === "full" ? boardRides.filter((r) => !r.is_pinned) : [];
  const previousAssignments: Pick<Assignment, "servedRequestIds" | "carId">[] | undefined =
    params.mode === "full"
      ? replaceableRides
          .map((r) => boardRideToFixedRide(r, weekStartMs))
          .filter((f): f is FixedRide => f !== null)
          .map((f) => ({ servedRequestIds: f.servedRequestIds, carId: f.carId }))
      : undefined;

  const rawRules = (params.policy.rules as { type: string; weight: number; params?: unknown }[] | null) ?? [];
  const rules: Policy["rules"] = rawRules.map((r) => ({ type: r.type, weight: r.weight, params: r.params ?? {} }));

  const policy: Policy = {
    id: params.policy.policyId,
    version: params.policy.versionNo,
    rules,
    carChoice: policyCarChoice(params.policy),
  };

  const input = buildSolverInput({
    weekStart: params.weekStart,
    homeDestinationId: params.homeDestinationId,
    departmentSettings,
    weekSettingsOverrides: weekRow?.settings_overrides,
    requests: openRequests,
    rideTypeCodesById,
    cars,
    seatConfigsByCarId,
    destinations,
    maintenanceBlocksByCarId,
    policy,
    fairness,
    mileageKmByCarId,
    carStartLocationsByCarId,
    travel,
    fixedRides,
    previousAssignments,
    now: () => Date.now(),
  });

  return {
    input,
    weekStartMs,
    policyVersionId: params.policy.policyVersionId,
    requestsById: new Map(allRequests.map((r) => [r.id, r])),
    replaceableRides,
    boardRides,
  };
}

/**
 * Fetches every row `buildSolverContextFromData` needs and maps them —
 * for callers that need a guaranteed-fresh read: the apply paths
 * (`FullResolveAction`, `BoardScreen`'s "auto-solve remaining"/apply) and the
 * publish-time scoring pass (`publishWithScores.ts`), none of which hold all
 * nine rows in their own query cache already.
 */
export async function gatherSolverContext(params: GatherSolverContextParams): Promise<SolverContext> {
  // First, before any input row: a change committed after this read makes the apply stale (apply_solver_result).
  const stateFingerprint = await api.fetchSolverStateFingerprint(params.departmentId, params.weekStart);
  const [departmentSettings, allRequests, cars, destinations, rideTypes, maintenanceBlocks, boardRides, weekRow] =
    await Promise.all([
      api.fetchDepartmentSettings(params.departmentId),
      api.fetchWeekRequests(params.departmentId, params.weekStart),
      fetchCars(params.departmentId),
      fetchDestinations(params.departmentId),
      fetchRideTypes(params.departmentId),
      api.fetchMaintenanceBlocksForDepartment(params.departmentId),
      api.fetchAllWeekRides(params.departmentId, params.weekStart),
      api.fetchWeekRow(params.departmentId, params.weekStart),
    ]);

  const proposals = await api.fetchProposalsForWeek(params.departmentId, params.weekStart);
  const seatConfigsFlat = await fetchCarSeatConfigs(params.departmentId);
  const fairness = await api.fetchFairnessStats(params.departmentId, params.weekStart, policyLookbackWeeks(params.policy));
  // F5 (docs/SOLVER.md §3.6.2): rolling window is fixed at 4 weeks in v1, no
  // department setting (REQUIREMENTS §13.84) — unlike fairness's lookback.
  const mileageKmByCarId = await api.fetchCarMileageTotals(params.departmentId, params.weekStart);
  // REQUIREMENTS §13.93 (ORIGINS_PLAN §2 items 6/7).
  const [carStartLocationsByCarId, travel] = await Promise.all([
    api.fetchCarStartLocations(params.departmentId, params.weekStart),
    api.fetchPlaceTravelForWeek(params.departmentId, params.weekStart),
  ]);

  const context = buildSolverContextFromData(params, {
    departmentSettings,
    allRequests,
    cars,
    destinations,
    rideTypes,
    maintenanceBlocks,
    boardRides,
    seatConfigsFlat,
    fairness,
    mileageKmByCarId,
    carStartLocationsByCarId,
    travel,
    proposals,
    weekRow,
  });
  return { ...context, stateFingerprint };
}

export function runSolve(input: SolverInput): SolverOutput {
  return solve(input);
}

/**
 * TODO TT3: the requests on a payload ride the database would refuse — the browser twin of the
 * `ride_requests_leg_location()` trigger (keep: the ride goes from and back to the request's origin, series exempt;
 * chauffeur: the ride starts and ends at one place; relay: out = origin → destination, return = destination → origin).
 * Like SQL, a missing place on either side never refuses. One refused ride rolls back the whole apply, so auto-fill
 * leaves these requests out instead of losing the day.
 */
export function refusedLegRouteRequests(
  payload: Pick<ApplyPayload, "rides">,
  requestsById: Map<string, Pick<RequestRow, "origin_id" | "destination_id" | "series_id">>,
): string[] {
  const differs = (a: string | null | undefined, b: string | null | undefined) => !!a && !!b && a !== b;
  const refused = new Set<string>();
  for (const ride of payload.rides) {
    const bad = ride.served.some((leg) => {
      const q = requestsById.get(leg.request_id);
      if (!q) return false;
      if (leg.car_mode === "keep") return !q.series_id && (differs(ride.origin_id, q.origin_id) || differs(ride.destination_id, q.origin_id));
      if (leg.car_mode === "chauffeur") return differs(ride.origin_id, ride.destination_id);
      if (leg.car_mode !== "relay") return false;
      if (leg.leg === "out") return differs(ride.origin_id, q.origin_id) || differs(ride.destination_id, q.destination_id);
      if (leg.leg === "return") return differs(ride.origin_id, q.destination_id) || differs(ride.destination_id, q.origin_id);
      return false;
    });
    if (bad) for (const leg of ride.served) refused.add(leg.request_id);
  }
  return [...refused].sort();
}

/**
 * Solves `input` and builds its payload; when a ride would be refused by the database (`refusedLegRouteRequests`),
 * leaves its requests out and solves again (a few rounds), so the rest of the day stays consistent. `skipped` = the
 * requests left on the unplaced list for the Sadran.
 */
export function solveSkippingRefusedLegs(
  input: SolverInput,
  requestsById: Map<string, RequestRow>,
  build: (output: SolverOutput, input: SolverInput) => ApplyPayload,
): { output: SolverOutput; payload: ApplyPayload; input: SolverInput; skipped: string[] } {
  const skipped = new Set<string>();
  let current = input;
  for (let round = 0; ; round += 1) {
    const output = runSolve(current);
    const payload = build(output, current);
    const refused = refusedLegRouteRequests(payload, requestsById).filter((id) => !skipped.has(id));
    if (refused.length === 0 || round === 3) return { output, payload, input: current, skipped: [...skipped].sort() };
    for (const id of refused) skipped.add(id);
    current = { ...current, requests: current.requests.filter((r) => !skipped.has(r.id)) };
  }
}

/**
 * A small, deterministic (non-cryptographic) signature of the solver's own
 * input — a client-side "did anything change under me" staleness check.
 * DATA_MODEL.md §6 step 16 (`solver_runs` table) describes
 * `apply_solver_result` as re-verifying `input_hash` server-side before
 * applying (ARCHITECTURE.md §12 item 16); `apply_solver_result` also
 * recomputes an independent `week_state_fingerprint()` server-side
 * (`supabase/migrations/20260907092600_apply_solver_result_staleness.sql`)
 * and compares it against the fingerprint recorded at preview time, so a
 * change under the Sadran between preview and apply is caught server-side
 * too, not just by this client-only hash.
 */
export function hashSolverInput(input: SolverInput): string {
  const canonical = JSON.stringify({
    requests: [...input.requests].sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0)),
    fixedRides: [...input.fixedRides]
      .sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0))
      .map((f) => ({ id: f.id, carId: f.carId, window: f.window, approvedBufferAfterSlots: f.approvedBufferAfterSlots })),
    carIds: [...input.cars].map((c) => c.id).sort(),
    policyId: input.policy.id,
    policyVersion: input.policy.version,
  });
  let hash = 0;
  for (let i = 0; i < canonical.length; i += 1) {
    hash = (Math.imul(31, hash) + canonical.charCodeAt(i)) | 0;
  }
  return `fnv1:${(hash >>> 0).toString(16)}:${canonical.length}`;
}

export interface ApplyPayloadServed {
  request_id: string;
  role: string;
  leg: string;
  car_mode: string;
}

export interface ApplyPayloadRide {
  car_id: string;
  starts_at: string;
  ends_at: string;
  origin_id: string;
  destination_id: string;
  /** `null` = a driverless ride (`needs_driver`): a non-driver's own car, or an automatic relocation (REQ §13.88/§13.89). */
  driver_id: string | null;
  /** The solver's healing ride next to a lone relay leg — serves nobody, moves the car; `assert_car_chain()` owns its lifecycle. */
  auto_relocation?: boolean;
  /** Out-leg of a relay pair with less than the turnaround at X (REQ §13.88, owner 2026-09-24): the actual gap, stored as `rides.turnaround_override_minutes`. */
  turnaround_override_minutes?: number;
  is_pinned: boolean;
  pin_reason: string | null;
  served: ApplyPayloadServed[];
}

export interface ApplyPayload {
  input_hash: string;
  solver_version: string;
  policy_version_id: string;
  started_at: string;
  finished_at: string;
  duration_ms: number;
  summary: Record<string, unknown>;
  rides: ApplyPayloadRide[];
  request_statuses: { request_id: string; status: string; status_reason: string }[];
  /**
   * `'full'`: a re-solve of the whole week — `apply_solver_result` may
   * replace every non-pinned solver-made ride of the week with this
   * payload's own `rides` (SOLVER.md §5.1). `'remaining'`: the primary
   * "Solve" action ("שבץ בקשות פתוחות") — every existing ride is already a
   * `fixedRide` constraint the solver never touched (`gatherSolverContext`'s
   * `mode: 'remaining'`), so the RPC must only ever *add* these new rides,
   * never delete anything (owner bug report #5:
   * supabase/migrations/20260907093100_apply_solver_result_remaining_mode.sql).
   */
  mode: "full" | "remaining";
  /** `solver_state_fingerprint` read before the input; a mismatch at apply time is `stale_input` (hardening 2026-10-29). */
  state_fingerprint?: string;
}

/**
 * Shapes a `SolverOutput` into the `apply_solver_result`/`record_solver_preview`
 * jsonb payload. Only `source: 'solver'` assignments are included as new
 * rides — fixed/pinned assignments are already the rows in `rides` and
 * `apply_solver_result` only ever deletes `status = 'draft' and not
 * is_pinned` (in `'full'` mode only) before inserting these, so re-sending a
 * pinned ride would be redundant (and is intentionally omitted). Unmet
 * requests are set to `waitlisted`/`WAITLISTED_NO_CAR` uniformly rather than
 * one of several more specific reason codes (`UNMET_NO_RELAY_PARTNER`,
 * `UNMET_PASSENGER_NO_HOST`, …) the solver itself produces — CLAUDE.md hard
 * rule 3 confines new Hebrew to three places, and `WAITLISTED_NO_CAR` is
 * already seeded there (`he.statusReason.WAITLISTED_NO_CAR`); the board's
 * unmet list still shows the solver's own precise Hebrew `reason` string
 * alongside it (SOLVER.md §2, `UnmetRequest.reason`), so no information is
 * actually lost to the Sadran, only the persisted `status_reason` column is
 * coarser.
 *
 * Because `gatherSolverContext` now reopens every request whose current
 * ride is not fixed (see this file's header comment), every request that a
 * re-solve is allowed to touch appears in exactly one of
 * `solverAssignments`/`output.unmet` — so this payload's `rides` +
 * `request_statuses` together account for every request a `'full'` apply is
 * about to affect, and nothing is left pointing at a ride that no longer
 * exists.
 */
/**
 * Rides in `payload` that end after 23:59 of their start day (REQ §13.140, owner 2026-10-22 — temporary): the
 * server cuts them at 23:59 (`clamp_ride_end_to_day()`), and the Sadran is told how many so they can check them.
 */
export function ridesPastDayEnd(payload: Pick<ApplyPayload, "rides">): number {
  return payload.rides.filter((ride) => dateKey(ride.ends_at) !== dateKey(ride.starts_at) && Date.parse(ride.ends_at) > Date.parse(ride.starts_at)).length;
}

export function buildApplyPayload(params: {
  output: SolverOutput;
  weekStartMs: number;
  policyVersionId: string;
  startedAtMs: number;
  finishedAtMs: number;
  inputHash: string;
  requestsById: Map<string, RequestRow>;
  /** See `ApplyPayload.mode`. Defaults to `'full'` (every existing caller before this bug-fix pass meant full). */
  mode?: "full" | "remaining";
  /** `SolverContext.stateFingerprint` - the state the solve was made on (hardening 2026-10-29). */
  stateFingerprint?: string;
}): ApplyPayload {
  const { output, weekStartMs, policyVersionId, startedAtMs, finishedAtMs, inputHash, requestsById, mode = "full", stateFingerprint } = params;

  const solverAssignments = output.assignments.filter((a) => a.source === "solver");
  // A ride whose both ends are free text (a series leg starting where the previous free-text leg left the car)
  // has no uuid at all; the nearest real place on the same car stands in (the car's other rides, else the ride's own).
  const realPlaceOnCar = (carId: string): string | undefined => {
    for (const other of [...solverAssignments].sort((x, y) => x.window.start - y.window.start)) {
      if (other.carId !== carId) continue;
      for (const place of [other.originId, other.destinationId]) if (place !== FREE_TEXT_DESTINATION_ID) return place;
    }
    return undefined;
  };
  const rides: ApplyPayloadRide[] = solverAssignments.map((a) => {
    // `null`, never "" — apply_solver_result casts the value to uuid; a driverless ride
    // (non-driver requester, or the solver's relocation next to a lone relay leg) becomes
    // `needs_driver` server-side.
    const driverMemberId =
      a.driverMemberId ?? (a.driverRequestId ? requestsById.get(a.driverRequestId)?.requester_id : undefined) ?? null;
    const roundedEnd = slotToIso(a.window.end, weekStartMs);
    const exactEnd = a.legs.filter((leg) => leg.leg === "return" || leg.leg === "both")
      .map((leg) => requestsById.get(leg.requestId)?.return_at)
      .find((end): end is string => !!end && Date.parse(roundedEnd) - Date.parse(end) === 60_000);
    return {
      car_id: a.carId,
      starts_at: slotToIso(a.window.start, weekStartMs),
      ends_at: exactEnd ?? roundedEnd,
      // A free-text request has no place id: the solver models it as the `__free_text__` pseudo
      // place, which is not a uuid. The car's recorded location falls back to the ride's other end.
      origin_id: a.originId !== FREE_TEXT_DESTINATION_ID ? a.originId : a.destinationId !== FREE_TEXT_DESTINATION_ID ? a.destinationId : (realPlaceOnCar(a.carId) ?? a.originId),
      destination_id: a.destinationId !== FREE_TEXT_DESTINATION_ID ? a.destinationId : a.originId !== FREE_TEXT_DESTINATION_ID ? a.originId : (realPlaceOnCar(a.carId) ?? a.destinationId),
      driver_id: driverMemberId,
      ...(driverMemberId === null && a.legs.length === 0 ? { auto_relocation: true } : {}),
      ...(a.turnaroundAfterMinutes !== undefined ? { turnaround_override_minutes: a.turnaroundAfterMinutes } : {}),
      is_pinned: false,
      pin_reason: null,
      served: a.legs.map((l) => ({ request_id: l.requestId, role: l.role, leg: l.leg, car_mode: l.carMode })),
    };
  });

  const requestStatuses: ApplyPayload["request_statuses"] = [];
  for (const a of solverAssignments) {
    for (const leg of a.legs) {
      requestStatuses.push({
        request_id: leg.requestId,
        status: leg.role === "driver" ? "assigned" : "merged",
        status_reason: "SADRAN_ASSIGNED",
      });
    }
  }
  for (const u of output.unmet) {
    requestStatuses.push({ request_id: u.requestId, status: "waitlisted", status_reason: "WAITLISTED_NO_CAR" });
  }

  return {
    input_hash: inputHash,
    solver_version: SOLVER_CLIENT_VERSION,
    policy_version_id: policyVersionId,
    started_at: new Date(startedAtMs).toISOString(),
    finished_at: new Date(finishedAtMs).toISOString(),
    duration_ms: Math.max(0, finishedAtMs - startedAtMs),
    summary: {
      served: output.stats.served,
      unmet: output.stats.unmet,
      needsDriver: output.stats.needsDriver,
      relocations: output.stats.relocations,
      budgetExhausted: output.stats.budgetExhausted,
    },
    rides,
    request_statuses: requestStatuses,
    mode,
    ...(stateFingerprint ? { state_fingerprint: stateFingerprint } : {}),
  };
}

/**
 * `apply_solver_result`'s structured, atomic-apply summary
 * (supabase/migrations/20260907093300_apply_solver_result_summary.sql) —
 * shown in the result toast/sheet per the bug-fix pass requirement that an
 * apply never be silently partial. `unassigned_requests` are the requests
 * this apply left (or put) in `waitlisted` — i.e. `output.unmet` translated
 * back through the RPC, for the caller to display without recomputing it.
 */
export interface ApplySolverResultSummary {
  run_id: string;
  inserted: number;
  deleted: number;
  unchanged: number;
  unassigned_requests: string[];
  /** Multi-day requests ("series", REQ §13.77) skipped because no car was free for the whole span. */
  skippedSeries?: { series_id: string; reason: string }[];
}

/** One ride a `'full'` re-solve would change or remove, for the confirm dialog's "by label" listing. */
export interface FullResolveDiffRide {
  rideId: string;
  /** `"<car> <dep>–<ret>"`-style label — callers already have `rideLabel.ts` for the exact board formatting; this is the plain fallback. */
  label: string;
  carId: string;
  startsAt: string;
  endsAt: string;
}

export interface FullResolveDiff {
  /** Non-pinned rides that exist now and would be deleted by this apply (`gatherSolverContext`'s `replaceableRides`). */
  changedOrRemovedRides: FullResolveDiffRide[];
  /** How many currently-assigned/merged requests would end up `waitlisted` (lose their assignment) if applied. */
  requestsLosingAssignment: number;
}

/**
 * Computes what a `'full'` re-solve (mode `'full'`, `gatherSolverContext` +
 * `runSolve`) would change, for the "Re-solve the whole week" confirm
 * dialog required after the owner's testing: "listing exactly which rides
 * would change/disappear (by label) and how many requests would lose an
 * assignment" (docs/UX_FLOWS.md §19). Pure — takes the already-gathered
 * `SolverContext.replaceableRides` and the freshly computed `SolverOutput`,
 * does not refetch anything.
 */
export function computeFullResolveDiff(context: SolverContext, output: SolverOutput): FullResolveDiff {
  const newRequestIdsByCar = new Map<string, Set<string>>();
  for (const a of output.assignments) {
    if (a.source !== "solver") continue;
    const set = newRequestIdsByCar.get(a.carId) ?? new Set<string>();
    for (const id of a.servedRequestIds) set.add(id);
    newRequestIdsByCar.set(a.carId, set);
  }

  const changedOrRemovedRides: FullResolveDiffRide[] = [];
  const previouslyServedRequestIds = new Set<string>();
  for (const ride of context.replaceableRides) {
    const served = servedOf(ride);
    for (const s of served) previouslyServedRequestIds.add(s.request_id as string);
    // Every replaceable ride is unconditionally deleted and reinserted from
    // scratch by 'full' mode (SOLVER.md §5.1) — even one that would be
    // recreated byte-identical is still a delete+insert, so it is always
    // listed as "would change" for the confirm dialog's purposes.
    changedOrRemovedRides.push({
      rideId: ride.id as string,
      label: `${ride.car_id ?? ""} ${ride.starts_at ?? ""}–${ride.ends_at ?? ""}`,
      carId: ride.car_id as string,
      startsAt: ride.starts_at as string,
      endsAt: ride.ends_at as string,
    });
  }

  const unmetRequestIds = new Set(output.unmet.map((u) => u.requestId));
  let requestsLosingAssignment = 0;
  for (const id of previouslyServedRequestIds) {
    if (unmetRequestIds.has(id)) requestsLosingAssignment += 1;
  }

  return { changedOrRemovedRides, requestsLosingAssignment };
}
