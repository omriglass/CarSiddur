// src/features/solverBridge/buildSolverInput.ts
//
// Maps raw Supabase rows (requests, cars, seat configs, destinations,
// department_settings, ride_types, maintenance blocks, fairness_stats rows)
// into a pure `SolverInput` (docs/SOLVER.md §2). This is the *only* bridge
// between the DB shape and `src/solver`'s plain types — kept generic and
// reusable on purpose (CLAUDE.md: "the DB→solver mapping lives in the board
// feature ... never inside src/solver"; stage 2c places it here instead of
// `features/board/solverInput.ts` because the admin policy editor's "test on
// last week" preview needs the exact same mapping the Sadran board will need
// later — see docs/UX_FLOWS.md §12 stage 2c note).
//
// No React, no supabase-js calls here: callers (admin policy preview, later
// the board) fetch the rows and pass them in; this module is pure data
// shaping, safe to unit test with plain fixtures.

import { addDays, format, parseISO } from "date-fns";
import { fromZonedTime } from "date-fns-tz";

import { needsLargeTrunk, needsTowHitch } from "@/lib/luggageWaiver";
import { isActiveStop } from "@/lib/routeStops";
import { TZ, weekdayIndex } from "@/lib/time";
import { effectiveWeekSettings } from "@/lib/weekSettings";

import type {
  Assignment,
  Car as SolverCar,
  DayBounds,
  Destination as SolverDestination,
  Flexibility,
  FixedRide,
  Policy,
  Request as SolverRequest,
  SolverConfig,
  SolverInput,
  SolverStats,
  TravelEdge,
  Window,
} from "@/solver";

import type { Database, Json } from "@/integrations/supabase/types";
import type { ReadableRequestRow } from "@/lib/requestColumns";

/** Every readable column — the solver never needs the private note (REQ §13.153). */
export type RequestRow = ReadableRequestRow;
export type CarRow = Database["public"]["Tables"]["cars"]["Row"];
export type SeatConfigRow = Database["public"]["Tables"]["car_seat_configs"]["Row"];
export type DestinationRow = Database["public"]["Tables"]["destinations"]["Row"];
export type DepartmentSettingsRow = Database["public"]["Tables"]["department_settings"]["Row"];
export type MaintenanceBlockRow = Database["public"]["Tables"]["car_maintenance_blocks"]["Row"];
export type FairnessRow = Database["public"]["Functions"]["fairness_stats"]["Returns"][number];

/** The columns of a `request_alternatives` row the solver bridge reads (REQ §13.112 a). */
export interface AlternativeBridgeRow {
  drop_place_id: string | null;
  drop_place_text: string | null;
  arrive_by: string;
  pickup: boolean;
  pickup_at: string | null;
  pickup_place_id?: string | null;
  pickup_place_text?: string | null;
  applied_at?: string | null;
}

/** Sentinel destination id for requests with free-text (unclassified) destinations. */
export const FREE_TEXT_DESTINATION_ID = "__free_text__";

const SLOT_MS = 15 * 60 * 1000;
const SLOTS_PER_DAY = 96;

/** `'0' | '15 min' | '30 min' | '1 hour' | '2 hours' | '1 day'` (requests_flex_*_ck) -> minutes, or `'day'`. */
export function parseFlexInterval(raw: string | null | undefined): number | "day" {
  if (!raw) return 0;
  const value = raw.trim().toLowerCase();
  if (value.includes("day")) return "day";
  const hms = /^(\d+):(\d+):(\d+)/.exec(value);
  if (hms) return Number(hms[1]) * 60 + Number(hms[2]);
  if (value === "0" || value === "00:00:00") return 0;
  return 0;
}

/** `"HH:MM"` or `"HH:MM:SS"` (Postgres `time`) -> minutes since midnight. */
export function parseTimeToMinutes(raw: string | null | undefined): number {
  if (!raw) return 0;
  const match = /^(\d+):(\d+)/.exec(raw.trim());
  if (!match) return 0;
  return Number(match[1]) * 60 + Number(match[2]);
}

function epochMs(dateStr: string | null | undefined): number | undefined {
  if (!dateStr) return undefined;
  const parsed = Date.parse(dateStr);
  return Number.isNaN(parsed) ? undefined : parsed;
}

function slotIndex(dateStr: string, weekStartMs: number): number {
  return Math.round((Date.parse(dateStr) - weekStartMs) / SLOT_MS);
}

/**
 * Full Sunday..Saturday week of 96-slot (midnight-to-midnight) days, matching
 * `src/solver/__fixtures__/gen.ts`'s `makeWeekDays()` convention rather than
 * `department_settings.board_start_time` — a documented simplification since
 * this mapper only powers an ad-hoc client-side preview, never the persisted
 * board (UX_FLOWS.md §12 stage 2c note).
 */
/**
 * The week's days in slots from its Sunday 00:00 (Asia/Jerusalem). Each day starts at its own local midnight, so the
 * week the clocks change has one 25-hour (autumn) or 23-hour (spring) day — 2026-10-22: fixed 96-slot days put every
 * day after the autumn change an hour early, and a ride to 23:59 "crossed its day" (`RIDE_OUTSIDE_DAY`).
 */
export function buildWeek(weekStart: string, dayEndTime: string): { startMs: number; days: DayBounds[] } {
  const startMs = fromZonedTime(`${weekStart}T00:00:00`, TZ).getTime();
  const dayEndMinutes = Math.min(SLOTS_PER_DAY - 1, Math.floor(parseTimeToMinutes(dayEndTime) / 15)) * 15;
  const dayEndClock = `${String(Math.floor(dayEndMinutes / 60)).padStart(2, "0")}:${String(dayEndMinutes % 60).padStart(2, "0")}:00`;
  // Slot of a local wall-clock time on the week's `dayIndex`-th day (floored: a time in the skipped spring hour lands before it).
  const localSlot = (dayIndex: number, clock: string) =>
    Math.floor((fromZonedTime(`${format(addDays(parseISO(weekStart), dayIndex), "yyyy-MM-dd")}T${clock}`, TZ).getTime() - startMs) / SLOT_MS);
  const days: DayBounds[] = Array.from({ length: 7 }, (_, dayIndex) => {
    const start = localSlot(dayIndex, "00:00:00");
    const end = localSlot(dayIndex + 1, "00:00:00");
    return {
      dayIndex: dayIndex as DayBounds["dayIndex"],
      startSlot: start,
      endSlot: end,
      dayEndSlot: Math.min(end - 1, localSlot(dayIndex, dayEndClock)),
    };
  });
  return { startMs, days };
}

function flexOf(early: string | null, late: string | null): Flexibility {
  return { earlierMin: parseFlexInterval(early), laterMin: parseFlexInterval(late) };
}

/** A request stop's stated hour (REQ item 246): `arrive` = arrive by, `leave` = leave at, widened by `flex_minutes`. */
export interface StatedStopHour {
  leg: "out" | "return";
  fixed_anchor?: "arrive" | "leave" | null;
  flex_minutes?: number | null;
}

/**
 * REQ item 246 (a) / silent drops item 4 (owner 2026-11-24): a stop's stated hour never moves beyond its flexibility, so
 * the solver may shift that leg only as far as the tightest stated stop on it allows - later for an arrive-by (arriving
 * early is always fine), either way for a leave-at. Active stops only (the caller filters).
 */
export function clampFlexToStops(flex: Flexibility, stops: readonly StatedStopHour[], leg: "out" | "return"): Flexibility {
  let { earlierMin, laterMin } = flex;
  const cap = (value: number | "day", limit: number) => (value === "day" ? limit : Math.min(value, limit));
  for (const stop of stops) {
    if (stop.leg !== leg || !stop.fixed_anchor) continue;
    const limit = Math.max(0, stop.flex_minutes ?? 0);
    laterMin = cap(laterMin, limit);
    if (stop.fixed_anchor === "leave") earlierMin = cap(earlierMin, limit);
  }
  return { earlierMin, laterMin };
}

export interface BuildSolverInputParams {
  weekStart: string;
  homeDestinationId: string;
  departmentSettings: Pick<
    DepartmentSettingsRow,
    "turnaround_minutes" | "detour_limit_minutes" | "detour_limit_km" | "chauffeur_dwell_minutes" | "day_end_time" | "stop_minutes"
  >;
  /**
   * The week's `weeks.settings_overrides` (REQ §13.108 D1): its `turnaround_minutes` /
   * `chauffeur_dwell_minutes` win over `departmentSettings` (`effectiveWeekSettings`), exactly as
   * SQL `required_turnaround_minutes()` does. Omitted = no override.
   */
  weekSettingsOverrides?: Json | null;
  /**
   * Plain `requests` rows, optionally carrying `requester_does_not_drive` — REQ §88 (owner
   * 2026-09-15): `Request.canDrive = !requester_does_not_drive` — and `driving_companion_ids`,
   * the ids of this request's named companions (`request_companions`) who are eligible
   * drivers, i.e. `!profile.does_not_drive` (REQ §13.88, owner 2026-09-16, E1: "a driving
   * companion becomes the driver automatically" — mapped straight onto the solver's
   * `Request.drivingCompanionIds`). Both callers that feed the real solver/board preview embed
   * both (`sadran/api.ts`'s `fetchWeekRequests` and `fetchWeekRequestsWithNames`); callers that
   * don't (e.g. the admin policy preview's own plain `requests` fetch) simply leave every
   * request driving with no driving companions, same as before either field existed.
   */
  requests: (RequestRow & {
    requester_does_not_drive?: boolean;
    /** Requester's display name -> `Request.memberName` (reason texts only, SOLVER §3.13a); omit and merge hosts read as their car name. */
    requester_full_name?: string | null;
    driving_companion_ids?: string[];
    /**
     * `request_stops` rows (REQUIREMENTS §13.93 "Multi-stop rides", docs/ORIGINS_PLAN_2026-10.md
     * §6.1) -> `Request.stops`. Omit (or leave empty) for a request with no stops, exactly as
     * before this field existed.
     */
    stops?: { leg: "out" | "return"; position: number; active?: boolean; place_id: string | null; fixed_anchor?: "arrive" | "leave" | null; flex_minutes?: number | null }[];
    /**
     * `request_alternatives` row (REQ §13.112 a: plan B, one per request) -> `Request.alternative`; only read for a
     * `fallback = 'alternative'` round trip / one-way request that is not yet served by it.
     */
    alternative?: AlternativeBridgeRow | null;
  })[];
  /** `ride_type_id -> code` (policy `rideType` rule params are keyed by `ride_types.code`, SOLVER.md §4.3). */
  rideTypeCodesById: Record<string, string>;
  cars: CarRow[];
  seatConfigsByCarId: Record<string, SeatConfigRow[]>;
  destinations: DestinationRow[];
  maintenanceBlocksByCarId?: Record<string, MaintenanceBlockRow[]>;
  policy: Policy;
  /** `fairness_stats()` rows for the policy's `lookbackWeeks`; omit for an all-0.5 default. */
  fairness?: FairnessRow[];
  companionsByRequestId?: Record<string, string[]>;
  /**
   * `car_mileage_totals()` rows (F5, docs/SOLVER.md §3.6.2): rolling-window
   * km per car, keyed by `car_id` (odometer-derived for the whole department
   * or the ride-distance estimate for all — the SQL decides, REQ item 150 g). Omit entirely (or pass `{}`) to leave
   * every car's `mileageKm` undefined — car choice is then identical to
   * before this feature existed (docs/SOLVER.md §3.6.2 "opt-in").
   */
  mileageKmByCarId?: Record<string, number>;
  now?: () => number;
  /**
   * Already-placed rides to seed as constraints (pinned rides, accepted
   * proposals, temporary-car-owner rides — SOLVER.md §5.1 "solve remaining
   * only"/re-solve semantics). Defaults to `[]`, this function's original
   * behavior (stage 2c's policy preview never needed fixed rides); the
   * Sadran board (stage 2b) is the first caller that does. Callers are
   * responsible for excluding the requests these rides already serve from
   * `requests` — the solver itself does not cross-reference the two arrays
   * (SOLVER.md §5.1: "the caller decides which requests are open").
   */
  fixedRides?: FixedRide[];
  /**
   * `car_start_locations(p_department_id, p_week_start)` rows, keyed by
   * `car_id` (REQUIREMENTS §13.93, docs/ORIGINS_PLAN_2026-10.md §2 item 7):
   * `locationId` -> `Car.startLocationId`, `baseLocationId` -> (unused here;
   * `cars.base_location_id` on the car row itself is the source of truth for
   * `Car.baseLocationId` — see `car.base_location_id` below). Omit (or leave
   * a car out of the map) to default to the department home, as before this
   * field existed.
   */
  carStartLocationsByCarId?: Record<string, { locationId: string; baseLocationId: string }>;
  /**
   * `place_travel_for_week(p_department_id, p_week_start)` rows (REQUIREMENTS
   * §13.93, ORIGINS_PLAN §2 item 6) -> `SolverInput.travel`, read only via
   * `travelBetween()`. Omit for `[]` (every non-home-origin leg then falls
   * back to `config.defaultTravelMinutes`, as before this field existed).
   */
  travel?: TravelEdge[];
  /**
   * Continuity hints for a full re-solve (SOLVER.md §5.1: "a full re-run ...
   * supplies the previous draft as `previousAssignments` so continuity ...
   * minimizes churn", `greedy.ts`'s `continuityRank`). Bug-fix pass
   * (docs/UX_FLOWS.md §19 "Solve/apply semantics after owner testing"):
   * every non-pinned ride that existed before a full re-solve — the ones a
   * full re-solve is allowed to replace — is passed here so the solver
   * prefers to keep each request's members on the same car rather than
   * reshuffling everyone. Omit for `'remaining'` mode (nothing is replaced
   * there, so there is nothing to keep continuity with).
   */
  previousAssignments?: Pick<Assignment, "servedRequestIds" | "carId">[];
}

/** `Request.fallback` / `.alternative` / `.servedByAlternative` of one request row (REQ §13.112). */
function fallbackOf(r: BuildSolverInputParams["requests"][number]): Pick<SolverRequest, "fallback" | "alternative" | "servedByAlternative"> {
  // REQ §13.126 g: a kept-car trip (two-way drop_off + keep_car_at_destination) carries a plan B like a round trip.
  const planBTrip = r.trip_type === "round_trip" || r.trip_type === "one_way" || (r.trip_type === "drop_off" && !!r.keep_car_at_destination);
  const active = planBTrip && !r.series_id && !r.served_by_alternative;
  const fallback = active && r.fallback !== "none" ? r.fallback : undefined;
  const alt = r.alternative;
  const alternative =
    fallback === "alternative" && alt && !alt.applied_at && epochMs(alt.arrive_by) !== undefined
      ? {
          dropPlaceId: alt.drop_place_id ?? FREE_TEXT_DESTINATION_ID,
          dropPlaceIsFreeText: !alt.drop_place_id,
          dropPlaceText: alt.drop_place_text ?? undefined,
          arriveByMs: epochMs(alt.arrive_by) as number,
          pickupMs: alt.pickup ? epochMs(alt.pickup_at) : undefined,
          ...(alt.pickup && alt.pickup_place_id ? { pickupPlaceId: alt.pickup_place_id } : {}),
          ...(alt.pickup && !alt.pickup_place_id && alt.pickup_place_text ? { pickupPlaceIsFreeText: true, pickupPlaceText: alt.pickup_place_text } : {}),
        }
      : undefined;
  return {
    ...(fallback ? { fallback } : {}),
    ...(alternative ? { alternative } : {}),
    ...(r.served_by_alternative ? { servedByAlternative: true } : {}),
    // the pickup-leg sibling of a plan B with a pickup from another place: the pair counts once (REQ §13.112 a)
    ...(r.plan_b_parent_id ? { planBSibling: true } : {}),
  };
}

function toSolverDestination(row: DestinationRow): SolverDestination {
  return {
    id: row.id,
    name: row.name || undefined,
    zone: row.zone,
    distanceKm: row.distance_km ?? undefined,
    travelMinutes: row.travel_minutes ?? undefined,
    publicTransportScore:
      row.public_transport_score !== null && row.public_transport_score !== undefined
        ? row.public_transport_score / 5
        : undefined,
  };
}

function toWindow(startsAt: string, endsAt: string, weekStartMs: number): Window {
  return { start: slotIndex(startsAt, weekStartMs), end: slotIndex(endsAt, weekStartMs) };
}

/**
 * `fairness_stats()` -> 0..1 priority boost from granted ride-hours only.
 * The most-served member in the lookback gets 0; no granted history is a
 * neutral 0.5 for everyone. Request volume never enters this calculation.
 */
export function fairnessDeficits(rows: FairnessRow[]): Record<string, { deficit: number }> {
  const maxGrantedHours = Math.max(0, ...rows.map((row) => Number(row.granted_hours) || 0));
  if (maxGrantedHours === 0) return Object.fromEntries(rows.map((row) => [row.profile_id, { deficit: 0.5 }]));
  return Object.fromEntries(rows.map((row) => [row.profile_id, {
    deficit: Math.min(1, Math.max(0, 1 - (Number(row.granted_hours) || 0) / maxGrantedHours)),
  }]));
}

/** Builds a pure `SolverInput` for one department/week from raw Supabase rows. */
/**
 * REQ item 291 (owner 2026-12-09): a driving requester with no preferred car leans, silently, towards the active shared
 * cars of their department they are responsible for (`cars.responsible_id`). Not for a הקפצה or a non-driver.
 */
function responsibleCarsOf(
  r: Pick<RequestRow, "requester_id" | "department_id" | "preferred_car_id" | "trip_type" | "destination_id"> & { requester_does_not_drive?: boolean },
  cars: CarRow[],
): { responsibleCarIds?: string[] } {
  if (r.requester_does_not_drive) return {};
  if (r.trip_type !== "round_trip" && !(r.trip_type === "one_way" && r.destination_id)) return {};
  if (r.preferred_car_id && cars.some((car) => car.id === r.preferred_car_id && car.department_id === r.department_id && car.type === "shared" && car.status === "active")) return {};
  const ids = cars
    .filter((car) => car.responsible_id === r.requester_id && car.department_id === r.department_id && car.type === "shared" && car.status === "active")
    .map((car) => car.id)
    .sort();
  return ids.length > 0 ? { responsibleCarIds: ids } : {};
}

export function buildSolverInput(params: BuildSolverInputParams): SolverInput {
  const { week, startMs: weekStartMs } = (() => {
    const built = buildWeek(params.weekStart, params.departmentSettings.day_end_time);
    return { week: built, startMs: built.startMs };
  })();

  const destinationsById: Record<string, SolverDestination> = {};
  for (const row of params.destinations) destinationsById[row.id] = toSolverDestination(row);
  const needsFreeTextEntry = params.requests.some((r) => !r.destination_id || (r.alternative && !r.alternative.drop_place_id));
  if (needsFreeTextEntry && !destinationsById[FREE_TEXT_DESTINATION_ID]) {
    destinationsById[FREE_TEXT_DESTINATION_ID] = { id: FREE_TEXT_DESTINATION_ID, zone: "unknown" };
  }

  // REQ §13.154 (g): the Jerusalem weekdays of each request — of every leg of a multi-day request together.
  const weekdaysByKey = new Map<string, Set<number>>();
  for (const r of params.requests) {
    const days = weekdaysByKey.get(r.series_id ?? r.id) ?? new Set<number>();
    for (const at of [r.depart_at, r.return_at]) if (at) days.add(weekdayIndex(at));
    weekdaysByKey.set(r.series_id ?? r.id, days);
  }

  const requests: SolverRequest[] = params.requests
    .filter((r) => r.status !== "draft")
    .map((r) => {
      const oneWayCarMode =
        r.one_way_car_mode === "relay" || r.one_way_car_mode === "passenger" ? r.one_way_car_mode : undefined;
      const activeStops = (r.stops ?? []).filter((stop) => isActiveStop(stop, r.return_at != null));
      return {
        id: r.id,
        memberId: r.requester_id,
        memberName: r.requester_full_name || undefined,
        destinationText: r.destination_text || undefined,
        originText: r.origin_text || undefined,
        departmentId: r.department_id,
        destinationId: r.destination_id ?? FREE_TEXT_DESTINATION_ID,
        rideType: params.rideTypeCodesById[r.ride_type_id] ?? "other",
        tripShape: r.trip_shape,
        // REQUIREMENTS §13.93 (ORIGINS_PLAN §4 item 1): `origin_id` is null for a
        // free-text origin (then `origin_text` is set) or for a legacy/pre-backfill
        // row (home default) — only the free-text case sets `originIsFreeText`.
        originId: r.origin_id ?? undefined,
        originIsFreeText: !r.origin_id && !!r.origin_text,
        destinationIsFreeText: !r.destination_id,
        // Always passed explicitly (never left to the solver's own legacy-field
        // derivation): a stored `trip_type = 'one_way'` has legacy `trip_shape =
        // 'one_way_to'`, which `effectiveTripType()` would otherwise derive to
        // `drop_off` if `tripType` were omitted (ORIGINS_PLAN §4 item 1).
        // A free-text destination is not a place a car can stay at (REQ §13.58: it can never
        // relay), so a `one_way` to one is placed as a chauffeur ride (`drop_off`).
        tripType: r.trip_type === "one_way" && !r.destination_id ? "drop_off" : r.trip_type,
        oneWayCarMode,
        // REQ §88 (owner 2026-09-15): everyone can drive unless they said otherwise in their
        // profile; `undefined` here (field not selected by this particular caller) also means
        // "can drive" — see `canDrive?: boolean`'s own doc comment in `src/solver/types.ts`.
        canDrive: r.requester_does_not_drive ? false : undefined,
        drivingCompanionIds: r.driving_companion_ids?.length ? r.driving_companion_ids : undefined,
        departureMs: epochMs(r.depart_at),
        returnMs: epochMs(r.return_at),
        flexDeparture: clampFlexToStops(flexOf(r.flex_depart_early, r.flex_depart_late), activeStops, "out"),
        flexReturn: clampFlexToStops(flexOf(r.flex_return_early, r.flex_return_late), activeStops, "return"),
        // REQ §13.112 (c): a window request ("N hours between A and B") moves as one block.
        durationLocked: r.duration_locked ? true : undefined,
        // REQ §13.112 (a)/(b): only a round trip / one-way (no multi-day series, not already served by its plan B) has an
        // active fallback; a stored plan B of a request that became a הקפצה stays dormant (REQ §13.97).
        ...fallbackOf(r),
        passengers: { adults: r.adults, childSeats: r.child_seats, boosters: r.boosters },
        coRiderMemberIds: params.companionsByRequestId?.[r.id] ?? [],
        luggage: needsLargeTrunk(r),   // REQ §13.111 (a): a waived request is solved as one without large luggage
        ...(needsTowHitch(r) ? { towHitch: true } : {}),   // REQ §13.200: same for towing (waived -> false)
        needsCarAtDestination: r.needs_car_at_destination,
        // REQ §13.126 g: the car waits at the destination between the two legs on purpose.
        keepCarAtDestination: r.keep_car_at_destination ? true : undefined,
        preferredCarId: params.cars.some((car) => car.id === r.preferred_car_id && car.department_id === r.department_id && car.type === "shared" && car.status === "active")
          ? r.preferred_car_id ?? undefined : undefined,
        // REQ item 291: the shared cars the requester is responsible for — only with no preferred car, when they drive.
        ...responsibleCarsOf(r, params.cars),
        submittedAtMs: epochMs(r.submitted_at ?? r.created_at) ?? weekStartMs,
        isLate: r.is_late,
        manualBoost:
          r.manual_boost && r.manual_boost !== 0
            ? { value: r.manual_boost, reason: r.manual_boost_reason ?? "" }
            : undefined,
        plannedAhead: r.reserved_at
          ? { reservedAtMs: Date.parse(r.reserved_at), weekdays: [...(weekdaysByKey.get(r.series_id ?? r.id) ?? [])].sort() }
          : undefined,
        // Multi-day series (SOLVER.md §3.x): one request row per calendar day
        // sharing series_id; the solver only sees the legs inside this week.
        // Legs in another week are handled by SQL's place_series() after
        // apply_solver_result — see DATA_MODEL.md for the column definitions.
        seriesId: r.series_id ?? undefined,
        seriesIndex: r.series_index ?? undefined,
        seriesCount: r.series_count ?? undefined,
        // REQUIREMENTS §13.93 "Multi-stop rides": array order = route order per leg
        // (`src/solver/travel.ts`'s `legRoute()` filters by leg, so only the within-leg
        // relative order matters) — sorted by `position` since the embed itself carries no
        // ordering guarantee.
        // REQ §13.97: only active stops (a one-way request keeps its return stops dormant).
        stops: r.stops?.some((s) => isActiveStop(s, r.return_at != null))
          ? r.stops
              .filter((s) => isActiveStop(s, r.return_at != null))
              .sort((a, b) => a.leg.localeCompare(b.leg) || a.position - b.position)
              .map((s) => ({ leg: s.leg, locationId: s.place_id ?? undefined }))
          : undefined,
      } satisfies SolverRequest;
    });

  // `startLocationId` (SOLVER.md §3.x, Car.startLocationId) now comes from the
  // `car_start_locations()` RPC when the caller fetches and passes it in
  // (REQUIREMENTS §13.93, ORIGINS_PLAN §2 item 7); omitted (or a car left out
  // of the map), it defaults to home (src/solver/timeline.ts) exactly as
  // before this field existed. The hard guarantee that a continuing series'
  // car is actually where the previous week's SQL `place_series()` left it is
  // still `assert_car_chain()` in SQL, not this mapper (CLAUDE.md decision 14,
  // SOLVER.md §1.3.8).
  const cars: SolverCar[] = params.cars.map((car) => ({
    id: car.id,
    name: car.name,
    type: car.type,
    ownerMemberId: car.owner_id ?? undefined,
    seatConfigs: (params.seatConfigsByCarId[car.id] ?? []).map((sc) => ({
      adults: sc.adults,
      childSeats: sc.child_seats,
      boosters: sc.boosters,
    })),
    features: car.features,
    luggageCapacity: car.features.includes("large_trunk") ? 1 : 0,
    ...(car.features.includes("tow_hitch") ? { towHitch: true } : {}),   // REQ §13.200
    maintenance: (params.maintenanceBlocksByCarId?.[car.id] ?? []).map((b) =>
      toWindow(b.starts_at, b.ends_at, weekStartMs),
    ),
    mileageKm: params.mileageKmByCarId?.[car.id],
    startLocationId: params.carStartLocationsByCarId?.[car.id]?.locationId,
    // REQUIREMENTS §13.93: `cars.base_location_id` (null = home, CarRow already
    // carries it since every caller selects the full row).
    // Prefer `car_start_locations().base_location_id` (= SQL `car_base_location()`: the car's
    // base, else — for a temporary car — its owner's default origin, else home), so the
    // TEMP_CAR_AWAY invariant agrees with SQL.
    baseLocationId:
      params.carStartLocationsByCarId?.[car.id]?.baseLocationId ?? car.base_location_id ?? undefined,
  }));

  const fairness: SolverStats["fairness"] = fairnessDeficits(params.fairness ?? []);

  const weekSettings = effectiveWeekSettings(params.departmentSettings, { settings_overrides: params.weekSettingsOverrides });

  const config: SolverConfig = {
    bufferMinutes: weekSettings.turnaroundMinutes,
    detour: {
      maxMinutes: params.departmentSettings.detour_limit_minutes,
      maxKm: params.departmentSettings.detour_limit_km,
    },
    beyondFlexMaxMinutes: 120,
    defaultTravelMinutes: 60,
    chauffeurDwellMinutes: weekSettings.chauffeurDwellMinutes,
    // REQUIREMENTS §13.93 "Multi-stop rides" (ORIGINS_PLAN §6.2): `department_settings.
    // stop_minutes` -> dwell time per stop, read by `legRouteMinutes()`/`stopEtas()`.
    stopMinutes: params.departmentSettings.stop_minutes,
    improvementBudget: 5000,
    perRequestBudget: 200,
    externalHints: { cabMaxMinutes: 90, rentalMinHours: 30, ptMinScore: 0.6 },
  };

  return {
    week,
    homeLocationId: params.homeDestinationId,
    cars,
    requests,
    fixedRides: params.fixedRides ?? [],
    destinations: destinationsById,
    policy: params.policy satisfies Policy,
    stats: { fairness, usualCarId: {} },
    config,
    travel: params.travel,
    now: params.now,
    previousAssignments: params.previousAssignments,
  };
}
