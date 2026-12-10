import { fetchWeekPart } from "@/features/rides/api";
import { ensureDepartmentWeeks } from "@/features/siddur/api";
import { supabase } from "@/integrations/supabase/client";
import { REQUEST_COLUMNS, type ReadableRequestRow } from "@/lib/requestColumns";
import { rpc, toAppError } from "@/lib/rpc";
import { withPersonBusyRetry } from "@/lib/personBusy";
import { withRideAgreementRetry } from "@/lib/rideMoveAgreement";
import { withSmallTrunkRetry } from "@/lib/smallTrunk";

import { parseServerMergePreview, type ServerMergePreview } from "./board/mergeProposal";

import type { Database, Json } from "@/integrations/supabase/types";
import type { LegCarMode, NotificationChannel, ProposalType, RideLeg, RideRole, TripType } from "@/lib/enums";

/**
 * The only file in the `sadran` feature that calls `supabase.from`/`.rpc`
 * (ui-dev.md "Structure"). Covers every screen (dashboard, board, proposal
 * composer, contested claims, publish, change log) since they all share the
 * same `(departmentId, weekStart)` scope and many of the same tables.
 */
export type WeekRow = Database["public"]["Tables"]["weeks"]["Row"];
/** A request as the board reads it: the readable columns plus the private note from `request_notes` (REQ §13.153). */
export type RequestRow = ReadableRequestRow & { notes: string | null };
export type DepartmentSettingsRow = Database["public"]["Tables"]["department_settings"]["Row"];
export type MaintenanceBlockRow = Database["public"]["Tables"]["car_maintenance_blocks"]["Row"];
export type SolverRunRow = Database["public"]["Tables"]["solver_runs"]["Row"];
export type ProposalRow = Database["public"]["Tables"]["proposals"]["Row"];
export type ProposalPartyRow = Database["public"]["Tables"]["proposal_parties"]["Row"];
export type FreedSlotOfferRow = Database["public"]["Tables"]["freed_slot_offers"]["Row"];
export type FreedSlotClaimRow = Database["public"]["Tables"]["freed_slot_claims"]["Row"];
export type SiddurVersionRow = Database["public"]["Tables"]["siddur_versions"]["Row"];
export type AuditLogRow = Database["public"]["Tables"]["audit_log"]["Row"];
export type NotificationTemplateRow = Database["public"]["Tables"]["notification_templates"]["Row"];
export type PolicyRow = Database["public"]["Tables"]["policies"]["Row"];
export type PolicyVersionRow = Database["public"]["Tables"]["policy_versions"]["Row"];
export type BoardRide = Database["public"]["Views"]["v_board_rides"]["Row"];

/**
 * `requests` plus the joined names the board/dashboard need to show *which*
 * request is unmet (owner bug report #1: the unmet list/counters must be
 * usable without a solver run, straight from persisted data) — embedded via
 * PostgREST's FK-embed syntax rather than a new view/migration, since every
 * relationship already exists (`requests.requester_id -> profiles`,
 * `.destination_id -> destinations`, `.ride_type_id -> ride_types`) and RLS
 * on the joined tables already allows a signed-in Sadran to read them (the
 * same tables `v_board_rides`/`fetchProfilesByIds`/`fetchRideTypes` already
 * join/select). `requests` has two FKs to `profiles` (`requester_id`,
 * `filed_by`), so the embed must name the constraint explicitly
 * (`!requests_requester_id_fkey`) — same convention as
 * `features/requests/api.ts`'s `EDIT_SELECT`. Also embeds `request_children`
 * → `children.full_name` (child-display bugfix) so the unmet list can show
 * a child's actual name instead of always falling back to
 * `he.ridePublicDetails.unnamedChild`; RLS on `request_children` already
 * allows this for a Sadran/admin managing the week (`can_manage_week`), the
 * same condition this function is used under.
 */
/**
 * REQ §13.112 (a): a request's plan B (`request_alternatives`, one row per request — an object through the unique FK)
 * with the drop place's own name; `null` when none. `applied_at` set = an accepted plan B already serves the request.
 */
export interface RequestAlternativeEmbed {
  drop_place_id: string | null;
  drop_place_text: string | null;
  arrive_by: string;
  pickup: boolean;
  pickup_at: string | null;
  /** Pickup from another place than the drop place (REQ §13.112 a); both null = the drop place. */
  pickup_place_id?: string | null;
  pickup_place_text?: string | null;
  applied_at: string | null;
  drop_place?: { name: string } | null;
  pickup_place?: { name: string } | null;
}

export const REQUEST_ALTERNATIVE_EMBED = `alternative:request_alternatives(drop_place_id, drop_place_text, arrive_by, pickup, pickup_at, pickup_place_id, pickup_place_text, applied_at, drop_place:destinations!request_alternatives_place_fk(name), pickup_place:destinations!request_alternatives_pickup_place_fk(name))`;

export interface WeekRequestRow extends RequestRow {
  /** REQ §13.112 (a): the member's plan B, when they stated one. */
  alternative: RequestAlternativeEmbed | null;
  companions?: { profile_id: string; name: string }[];
  /** Named children (`request_children` → `children.full_name`), distinct from the guessed "unnamed child" fallback (`he.ridePublicDetails.unnamedChild`). */
  childNames?: string[];
  requester_full_name: string | null;
  /** Owner 2026-10-16: who filed the request when that is not the requester (`requests.filed_by`); the unmet card's detail line. */
  filer_full_name: string | null;
  /** REQ §88 (owner 2026-09-15): `profiles.does_not_drive` for the requester. */
  requester_does_not_drive: boolean;
  /** REQ §13.88 (owner 2026-09-16, E1): ids of named companions (`request_companions`) who are eligible drivers. */
  driving_companion_ids: string[];
  destination_resolved_name: string | null;
  destination_travel_minutes: number | null;
  ride_type_code: string | null;
  ride_type_name_he: string | null;
  /** Quick-request-from-empty-slot (UX_FLOWS.md §18) — the car the member asked for, if any. */
  preferred_car_name: string | null;
  /** REQUIREMENTS §13.93: resolved origin name (list place) — `null` leaves `origin_text` (free text) as the only label. */
  origin_resolved_name: string | null;
  /**
   * REQUIREMENTS §13.93 "Multi-stop rides": raw `request_stops` rows — the unmet card's "דרך: …"
   * line (`UnmetList.tsx`, names) and the solver-bridge feeder (`buildSolverInput.ts`). No `active`
   * column on the table: use `isActiveStop(stop, request.return_at != null)`.
   */
  stops: { leg: "out" | "return"; position: number; active?: boolean; place_id: string | null; place_text?: string | null; fixed_anchor?: "arrive" | "leave" | null; fixed_at?: string | null; flex_minutes?: number | null; place?: { name: string } | null }[];
}

// The board's requests with their embedded names are the `requests` part of `week_parts()` (20261112233000):
// the columns of `REQUEST_COLUMNS` plus the embedded rows of `WeekRequestJoinRow` below.

interface WeekRequestJoinRow extends RequestRow {
  alternative: RequestAlternativeEmbed | null;
  companions: { profile_id: string; profile: { full_name: string; does_not_drive: boolean } | null }[];
  request_children: { child: { full_name: string } | null }[];
  requester: { full_name: string; does_not_drive: boolean } | null;
  filer: { full_name: string } | null;
  destination: { name: string; travel_minutes: number | null } | null;
  origin: { name: string } | null;
  ride_type: { code: string; name_he: string } | null;
  preferred_car: { name: string } | null;
  stops: { leg: "out" | "return"; position: number; active?: boolean; place_id: string | null; place_text?: string | null; fixed_anchor?: "arrive" | "leave" | null; fixed_at?: string | null; flex_minutes?: number | null; place?: { name: string } | null }[];
}

/** Ids of `companions` whose profile is an eligible driver (`!does_not_drive`), REQ §13.88. */
function drivingCompanionIdsOf(companions: { profile_id: string; profile: { does_not_drive: boolean } | null }[]): string[] {
  return companions.flatMap((person) => person.profile && !person.profile.does_not_drive ? [person.profile_id] : []);
}

function flattenWeekRequest(row: WeekRequestJoinRow): WeekRequestRow {
  const { requester, filer, destination, origin, ride_type, preferred_car, companions, request_children, ...rest } = row;
  return {
    ...rest,
    requester_full_name: requester?.full_name ?? null,
    filer_full_name: filer?.full_name ?? null,
    /** REQ §88: `Request.canDrive = !requester.does_not_drive` (solverBridge/buildSolverInput.ts). */
    requester_does_not_drive: requester?.does_not_drive ?? false,
    /** REQ §13.88 (owner 2026-09-16, E1): -> solver `Request.drivingCompanionIds`. */
    driving_companion_ids: drivingCompanionIdsOf(companions ?? []),
    companions: (companions ?? []).flatMap((person) => person.profile ? [{ profile_id: person.profile_id, name: person.profile.full_name }] : []),
    childNames: (request_children ?? []).flatMap((entry) => entry.child?.full_name ? [entry.child.full_name] : []),
    destination_resolved_name: destination?.name ?? rest.destination_text ?? null,
    destination_travel_minutes: destination?.travel_minutes ?? null,
    ride_type_code: ride_type?.code ?? null,
    ride_type_name_he: ride_type?.name_he ?? null,
    preferred_car_name: preferred_car?.name ?? null,
    origin_resolved_name: origin?.name ?? rest.origin_text ?? null,
  } as WeekRequestRow;
}

// ---------------------------------------------------------------------------
// Week / phase overrides
// ---------------------------------------------------------------------------

export async function fetchWeekRow(departmentId: string, weekStart: string): Promise<WeekRow | null> {
  await ensureDepartmentWeeks(departmentId);
  return fetchWeekPart<WeekRow | null>(departmentId, weekStart, "week");
}

// ---------------------------------------------------------------------------
// Requests / board reads (rides come from `v_board_rides`, RLS already scopes
// drafts to the Sadran/driver only — supabase/migrations/20260907091400_rls.sql
// `rides_select` — so this is safe to reuse from a signed-in Sadran session)
// ---------------------------------------------------------------------------

/**
 * Solver-bridge feeder (`buildSolverInput`'s `requests` param, `applySolve.ts`): plain
 * `requests` columns plus the two extra fields the solver needs from `profiles`/
 * `request_companions` — `requester_does_not_drive` (REQ §88 — `Request.canDrive =
 * !requester.does_not_drive`) and `driving_companion_ids` (REQ §13.88, owner 2026-09-16, E1 —
 * ids of this request's named companions who are eligible drivers, mapped straight onto
 * `Request.drivingCompanionIds`). Kept as a light embed (just the two ids/flags it needs)
 * rather than `WEEK_REQUEST_SELECT`'s full join set (names/destinations/children) since this
 * runs on every solve.
 */
export type RequestRowWithDriverFlag = RequestRow & {
  requester_does_not_drive: boolean;
  /** Names merge hosts in the solver's reasons (`buildSolverInput` maps it onto `Request.memberName`). */
  requester_full_name: string | null;
  driving_companion_ids: string[];
  /** REQUIREMENTS §13.93 "Multi-stop rides": -> `buildSolverInput`'s `Request.stops`. */
  stops?: { leg: "out" | "return"; position: number; active?: boolean; place_id: string | null; fixed_anchor?: "arrive" | "leave" | null; flex_minutes?: number | null }[];
  /** REQ §13.112 (a): -> `buildSolverInput`'s `Request.alternative`. */
  alternative?: RequestAlternativeEmbed | null;
};

export async function fetchWeekRequests(departmentId: string, weekStart: string): Promise<RequestRowWithDriverFlag[]> {
  const { data, error } = await supabase
    .from("requests")
    .select(`${REQUEST_COLUMNS},
      requester:profiles!requests_requester_id_fkey(full_name, does_not_drive),
      companions:request_companions(profile_id, profile:profiles!request_companions_profile_id_fkey(does_not_drive)),
      stops:request_stops(leg, position, place_id, place_text, fixed_anchor, flex_minutes, place:destinations(name)),
      ${REQUEST_ALTERNATIVE_EMBED}`)
    .eq("department_id", departmentId)
    .eq("week_start", weekStart);
  if (error) throw toAppError(error);
  const notes = await fetchRequestNotes((data ?? []) as unknown as { id: string; version: number }[]);
  return ((data ?? []) as unknown as (ReadableRequestRow & {
    requester: { full_name: string; does_not_drive: boolean } | null;
    companions: { profile_id: string; profile: { does_not_drive: boolean } | null }[];
    stops: { leg: "out" | "return"; position: number; active?: boolean; place_id: string | null; place_text?: string | null; fixed_anchor?: "arrive" | "leave" | null; fixed_at?: string | null; flex_minutes?: number | null; place?: { name: string } | null }[];
  })[]).map(
    ({ requester, companions, ...rest }) => ({
      ...rest,
      notes: notes.get(rest.id) ?? null,
      requester_does_not_drive: requester?.does_not_drive ?? false,
      requester_full_name: requester?.full_name ?? null,
      driving_companion_ids: drivingCompanionIdsOf(companions ?? []),
    }),
  );
}

/**
 * Same rows as `fetchWeekRequests`, plus the requester/destination/ride-type
 * names the board's `UnmetList` and the dashboard's counters need (bug #1) —
 * a separate function (rather than changing `fetchWeekRequests` itself)
 * because `solverRun.ts#gatherSolverContext` only needs the plain columns
 * `buildSolverInput` maps and re-fetching with joins there would be wasted
 * work on every solve.
 */
export async function fetchWeekRequestsWithNames(
  departmentId: string,
  weekStart: string,
): Promise<WeekRequestRow[]> {
  const rows = await fetchWeekPart<Omit<WeekRequestJoinRow, "notes">[]>(departmentId, weekStart, "requests");
  const notes = await fetchRequestNotes(rows);
  return rows.map((row) => flattenWeekRequest({ ...row, notes: notes.get(row.id) ?? null }));
}

/**
 * REQ §13.153: `requests.notes` is not readable as a column; `request_notes` returns the notes of the requests the
 * caller may edit (the week's Sadran: all of them).
 *
 * Perf (2026-10-29): every update of a request bumps its `version`, so a note read for `(request, version)` stays
 * right until the request changes. Only requests not seen at their current version are asked for; a board change
 * that touches two requests reads two notes, not the whole week's. Memory only, per signed-in user.
 */
const notesCache = new Map<string, string | null>();
let notesCacheUser: string | undefined;

async function fetchRequestNotes(rows: readonly { id: string; version: number }[]): Promise<Map<string, string>> {
  if (rows.length === 0) return new Map();
  const { data: session } = await supabase.auth.getSession();
  const user = session.session?.user.id;
  if (user !== notesCacheUser) {
    notesCache.clear();
    notesCacheUser = user;
  }
  const keyOf = (row: { id: string; version: number }) => `${row.id}:${row.version}`;
  const missing = rows.filter((row) => !notesCache.has(keyOf(row)));
  if (missing.length > 0) {
    const data = await rpc("request_notes", { p_request_ids: missing.map((row) => row.id) });
    const fetched = new Map((data ?? []).map((row) => [row.request_id, row.notes]));
    for (const row of missing) notesCache.set(keyOf(row), fetched.get(row.id) ?? null);
  }
  const notes = new Map<string, string>();
  for (const row of rows) {
    const note = notesCache.get(keyOf(row));
    if (note) notes.set(row.id, note);
  }
  return notes;
}

// ---------------------------------------------------------------------------
// Department settings / maintenance blocks / policy (for `buildSolverInput`)
// ---------------------------------------------------------------------------

export async function fetchDepartmentSettings(departmentId: string): Promise<DepartmentSettingsRow> {
  const { data, error } = await supabase
    .from("department_settings")
    .select("*")
    .eq("department_id", departmentId)
    .single();
  if (error) throw toAppError(error);
  return data;
}

export async function fetchMaintenanceBlocksForDepartment(departmentId: string): Promise<MaintenanceBlockRow[]> {
  const { data, error } = await supabase
    .from("car_maintenance_blocks")
    .select("*")
    .eq("department_id", departmentId);
  if (error) throw toAppError(error);
  return data ?? [];
}

export interface ActivePolicy {
  policyId: string;
  name: string;
  policyVersionId: string;
  versionNo: number;
  rules: unknown;
  /** `policy_versions.settings` (owner, 2026-09-14; SOLVER.md §3.6/§3.6.2, REQ §13.84) — `{ carChoice?: 'pack' | 'spread' }`, absent/`{}` = spread. */
  settings: unknown;
}

interface ActivePolicyJoinRow {
  id: string;
  name: string;
  current_version_id: string | null;
  current_version: PolicyVersionRow | PolicyVersionRow[] | null;
}

/**
 * The selected department's active policy. One request via a PostgREST FK
 * embed (`policies.current_version_id -> policy_versions.id`, constraint
 * `policies_current_version_fk`) instead of the policy row then its version
 * as two sequential round trips (docs/HARDENING_2026-09.md §3 item 3).
 */
export async function fetchActivePolicy(departmentId: string): Promise<ActivePolicy | null> {
  const { data, error } = await supabase
    .from("policies")
    .select("id, name, current_version_id, current_version:policy_versions!policies_current_version_fk(*)")
    .eq("department_id", departmentId)
    .eq("is_active", true)
    .maybeSingle();
  if (error) throw toAppError(error);

  const policyRow = data as unknown as ActivePolicyJoinRow | null;
  const version = Array.isArray(policyRow?.current_version) ? policyRow?.current_version[0] : policyRow?.current_version;
  if (!policyRow?.current_version_id || !version) return null;

  return {
    policyId: policyRow.id,
    name: policyRow.name,
    policyVersionId: version.id,
    versionNo: version.version_no,
    rules: version.rules,
    settings: version.settings,
  };
}

export interface PolicyOption {
  policyId: string;
  name: string;
  policyVersionId: string;
  versionNo: number;
  rules: unknown;
  isActive: boolean;
  /** `policy_versions.note` (board policy-versions dialog, UX_FLOWS.md §4.2) — free text, may be empty. */
  note: string | null;
  /** `policy_versions.created_at`, Asia/Jerusalem-formatted by the caller (`src/lib/time.ts`). */
  createdAt: string;
  /** `policy_versions.settings` (owner, 2026-09-14; SOLVER.md §3.6/§3.6.2, REQ §13.84). */
  settings: unknown;
}

/** Policies belonging to this department for the board switcher. */
export async function fetchPolicyOptions(departmentId: string): Promise<PolicyOption[]> {
  const { data: policies, error } = await supabase
    .from("policies")
    .select("id, name, current_version_id, is_active, department_id")
    .eq("department_id", departmentId);
  if (error) throw toAppError(error);

  const versionIds = (policies ?? []).map((p) => p.current_version_id).filter((id): id is string => !!id);
  if (versionIds.length === 0) return [];
  const { data: versions, error: versionsError } = await supabase
    .from("policy_versions")
    .select("*")
    .in("id", versionIds);
  if (versionsError) throw toAppError(versionsError);
  const versionById = new Map((versions ?? []).map((v) => [v.id, v]));

  return (policies ?? [])
    .filter((p) => p.current_version_id && versionById.has(p.current_version_id))
    .map((p) => {
      const version = versionById.get(p.current_version_id as string)!;
      return {
        policyId: p.id,
        name: p.name,
        policyVersionId: version.id,
        versionNo: version.version_no,
        rules: version.rules,
        isActive: p.is_active,
        note: version.note,
        createdAt: version.created_at,
        settings: version.settings,
      };
    });
}

export async function fetchFairnessStats(
  departmentId: string,
  weekStart: string,
  lookbackWeeks: number,
): Promise<Database["public"]["Functions"]["fairness_stats"]["Returns"]> {
  const { data, error } = await supabase.rpc("fairness_stats", {
    p_department_id: departmentId,
    p_week_start: weekStart,
    p_lookback_weeks: lookbackWeeks,
  });
  if (error) throw toAppError(error);
  return data ?? [];
}

/**
 * `car_mileage_totals()` (F5, docs/SOLVER.md §3.6.2): rolling-window km per
 * shared car, fed into `buildSolverInput`'s `mileageKmByCarId` so the solver
 * can prefer the less-driven car among otherwise-equally-acceptable ones.
 * The window is a fixed 4 weeks in v1 (no department setting, REQUIREMENTS
 * §13.84) — unlike `fairness_stats`, callable by any department member.
 */
export async function fetchCarMileageTotals(departmentId: string, weekStart: string): Promise<Record<string, number>> {
  const { data, error } = await supabase.rpc("car_mileage_totals", {
    p_department_id: departmentId,
    p_week_start: weekStart,
    p_weeks: 4,
  });
  if (error) throw toAppError(error);
  return Object.fromEntries((data ?? []).map((row) => [row.car_id, Number(row.km)]));
}

/**
 * `car_start_locations()` (REQUIREMENTS §13.93, docs/ORIGINS_PLAN_2026-10.md
 * §2 item 7): where each shared/temporary car is at week start — fed into
 * `buildSolverInput`'s `carStartLocationsByCarId` -> `Car.startLocationId`.
 * Keyed by `car_id`; a car left out of the map defaults to the department
 * home, as before this field existed.
 */
export async function fetchCarStartLocations(
  departmentId: string,
  weekStart: string,
): Promise<Record<string, { locationId: string; baseLocationId: string }>> {
  const rows = await rpc("car_start_locations", { p_department_id: departmentId, p_week_start: weekStart });
  return Object.fromEntries(
    (rows ?? []).map((row) => [row.car_id, { locationId: row.location_id, baseLocationId: row.base_location_id }]),
  );
}

/**
 * `place_travel_for_week()` (REQUIREMENTS §13.93, ORIGINS_PLAN §2 item 6):
 * every distinct (origin, destination) travel figure the week's requests
 * need beyond the home<->destination lookup already covered by
 * `destinations` rows — fed into `buildSolverInput`'s `travel` ->
 * `SolverInput.travel`, read only via the solver's own `travelBetween()`.
 */
export async function fetchPlaceTravelForWeek(
  departmentId: string,
  weekStart: string,
): Promise<{ fromId: string; toId: string; distanceKm?: number; travelMinutes?: number }[]> {
  const rows = await rpc("place_travel_for_week", { p_department_id: departmentId, p_week_start: weekStart });
  return (rows ?? []).map((row) => ({
    fromId: row.origin_id,
    toId: row.destination_id,
    distanceKm: row.distance_km ?? undefined,
    travelMinutes: row.travel_minutes ?? undefined,
  }));
}

// ---------------------------------------------------------------------------
// Solver runs (Run solver / record preview / apply draft)
// ---------------------------------------------------------------------------

export async function fetchLatestSolverRun(departmentId: string, weekStart: string): Promise<SolverRunRow | null> {
  const { data, error } = await supabase
    .from("solver_runs")
    .select("*")
    .eq("department_id", departmentId)
    .eq("week_start", weekStart)
    .order("finished_at", { ascending: false })
    .limit(1)
    .maybeSingle();
  if (error) throw toAppError(error);
  return data;
}

/** The week's request/ride versions, read before the solver input (hardening 2026-10-29; see `SolverContext.stateFingerprint`). */
export async function fetchSolverStateFingerprint(departmentId: string, weekStart: string): Promise<string> {
  return rpc("solver_state_fingerprint", { p_department_id: departmentId, p_week_start: weekStart });
}

export async function recordSolverPreview(departmentId: string, weekStart: string, payload: Json): Promise<string> {
  return rpc("record_solver_preview", { p_department_id: departmentId, p_week_start: weekStart, p_payload: payload });
}

/**
 * `apply_solver_result`'s return shape changed from a bare run-id uuid to a
 * structured summary jsonb (bug-fix pass, `supabase/migrations/
 * 20260907093300_apply_solver_result_atomic_summary.sql`) so the caller can
 * show exactly what an apply did — never a silently partial result. See
 * `applySolve.ts`'s `ApplySolverResultSummary`.
 */
export interface ApplySolverResultResponse {
  run_id: string;
  inserted: number;
  deleted: number;
  unchanged: number;
  unassigned_requests: string[];
  /**
   * Multi-day requests ("series", REQ §13.77) this apply could not place on the car the
   * solver chose for the whole span — their legs return to `submitted`/`SERIES_CAR_
   * UNAVAILABLE`; the rest of the solve still applied (20260910093500_apply_solver_result_
   * series.sql).
   */
  skippedSeries?: { series_id: string; reason: string }[];
}

export async function applySolverResult(
  departmentId: string,
  weekStart: string,
  payload: Json,
): Promise<ApplySolverResultResponse> {
  const result = await rpc("apply_solver_result", {
    p_department_id: departmentId,
    p_week_start: weekStart,
    p_payload: payload,
  });
  return result as unknown as ApplySolverResultResponse;
}

// ---------------------------------------------------------------------------
// Single-ride edits (board drag/resize/reassign/pin/cancel, RideSheet)
// ---------------------------------------------------------------------------

export interface EditRideServedLeg {
  request_id: string;
  role: RideRole;
  leg?: RideLeg;
  car_mode: LegCarMode;
  detour_minutes?: number;
}

export interface EditRideInput {
  id?: string;
  department_id: string;
  week_start: string;
  car_id: string;
  starts_at: string;
  ends_at: string;
  origin_id: string;
  destination_id: string;
  driver_id: string | null;
  needs_driver?: boolean;
  allow_conflict?: boolean;
  notes?: string | null;
  overflow_allowed?: boolean;
  is_pinned?: boolean;
  pin_reason?: string | null;
  served?: EditRideServedLeg[];
  /** REQ §13.111 (a): the Sadran accepted a car without a large trunk for the large-luggage request(s) this edit places. */
  allow_small_trunk?: boolean;
  /** REQ §13.190: a member agreed with the car's next ride to leave less than the turnaround before it. */
  allow_short_turnaround?: boolean;
}

export async function editRide(input: EditRideInput, expectedVersion?: number): Promise<string> {
  // REQ §13.111 (a): a car without a large trunk for a large-luggage request asks "לשבץ בכל זאת?" and retries with the flag.
  // REQ §13.179 (b): a member moving a ride others ride on asks "דיברת עם X על השינוי?" and retries with `agreed`.
  return withRideAgreementRetry((agreed) => withSmallTrunkRetry((allowSmallTrunk) => rpc("edit_ride", {
    p_ride: { ...input, ...(allowSmallTrunk ? { allow_small_trunk: true } : {}), ...(agreed ? { agreed: true } : {}) } as unknown as Json,
    p_expected_version: expectedVersion,
  })));
}

/** REQ §13.103 b: "the car was moved from A to B" - a ride that decides where the car is from then on. */
export interface MarkCarMoveInput { carId: string; fromPlaceId: string; toPlaceId: string; at: string; minutes: number; peopleIds?: string[] }

/** OB1: place a multi-day request by hand - every day of the series on `carId` (refused unless the car is free on all of them). */
export async function placeSeriesOnCar(seriesId: string, carId: string, allowSmallTrunk = false): Promise<void> {
  await withSmallTrunkRetry((retryAllow) => rpc("place_series_on_car", { p_series_id: seriesId, p_car_id: carId, p_allow_small_trunk: allowSmallTrunk || retryAllow }));
}

export async function markCarMove(input: MarkCarMoveInput): Promise<string> {
  return rpc("mark_car_move", {
    p_car_id: input.carId, p_from_place: input.fromPlaceId, p_to_place: input.toPlaceId,
    p_at: input.at, p_minutes: input.minutes, p_people: input.peopleIds ?? [],
  });
}

/** The ride's current `version` (undo of a placement reads it fresh so a later edit does not make the undo stale). */
export async function fetchRideVersion(rideId: string): Promise<number> {
  const { data, error } = await supabase.from("rides").select("version").eq("id", rideId).single();
  if (error) throw toAppError(error);
  return data.version;
}

/** SB7: a reservation's people join a ride and the reservation is removed, in one transaction. */
export async function reservationIntoRide(reservationId: string, reservationVersion: number, rideId: string, rideVersion: number): Promise<void> {
  await withPersonBusyRetry((allowBusy) => rpc("reservation_into_ride", {
    p_reservation_id: reservationId, p_reservation_version: reservationVersion, p_ride_id: rideId, p_ride_version: rideVersion, p_allow_busy: allowBusy,
  }));
}

export async function unassignRide(rideId: string, expectedVersion: number): Promise<void> {
  await rpc("unassign_ride", { p_ride_id: rideId, p_expected_version: expectedVersion });
}

/** REQ §13.194: undo of removing a reservation - the same ride comes back; returns its new version. */
/** TODO UN1: the caller's audit marker on the week, and the transactions after `after` (oldest first). */
export async function boardChangesSince(departmentId: string, weekStart: string, after?: number): Promise<{ marker: number; txids: number[] }> {
  const data = await rpc("board_changes_since", { p_department_id: departmentId, p_week_start: weekStart, ...(after !== undefined ? { p_after: after } : {}) });
  const value = (data ?? {}) as { marker?: number; txids?: number[] };
  return { marker: Number(value.marker ?? 0), txids: (value.txids ?? []).map(Number) };
}

/** TODO UN1: reverses an action's transactions (newest first, atomically); returns the undo's own transaction (undoing that is the redo). */
export async function undoBoardChange(departmentId: string, weekStart: string, txids: readonly number[]): Promise<number> {
  return Number(await rpc("undo_board_change", { p_department_id: departmentId, p_week_start: weekStart, p_txids: [...txids] }));
}

export async function restoreRemovedReservation(rideId: string): Promise<number> {
  return rpc("restore_removed_reservation", { p_ride_id: rideId });
}

/**
 * REQ §13.105 c: join a הקפצה's drop-off ride and pickup ride (the request's two single-request chauffeur
 * rides) into one ride, by hand (`join_drop_off_legs`). `rideId`/`expectedVersion` are the ride the Sadran
 * opened; returns the surviving (drop-off) ride id.
 */
export async function joinDropOffLegs(requestId: string, rideId: string, expectedVersion: number): Promise<string> {
  return withSmallTrunkRetry((allowSmallTrunk) => rpc("join_drop_off_legs", { p_request_id: requestId, p_ride_id: rideId, p_expected_version: expectedVersion, p_allow_small_trunk: allowSmallTrunk }));
}

/**
 * REQ §13.94 (G10): take an applied merge's added person back out of the ride (Sadran only): the
 * host window shrinks to its base route, the request returns to `submitted` (unmet) and the
 * person is notified. `p_expected_version` is the ride's.
 */
/** Owner 2026-11-09: "split only x" - a named companion gets a request of their own with that request's details, waiting. */
export async function splitRideCompanion(rideId: string, expectedVersion: number, requestId: string, profileId: string): Promise<string> {
  return rpc("split_ride_companion", { p_ride_id: rideId, p_expected_version: expectedVersion, p_request_id: requestId, p_profile_id: profileId });
}

export async function unmergeRequest(rideId: string, requestId: string, expectedVersion: number): Promise<void> {
  await rpc("unmerge_request", { p_ride_id: rideId, p_request_id: requestId, p_expected_version: expectedVersion });
}

/**
 * REQ §13.95 (H3): the Sadran changes a request's trip type directly (`set_request_trip_type`).
 * `ride_id` is set when the request was re-placed on a ride (it stayed on the car); absent when it
 * went back to the unmet list. Errors: `trip_type_needs_return`, `non_driver_needs_drop_off`.
 */
export interface SetTripTypeResult {
  status: string;
  rideId: string | null;
  /** `false` when the request already had that trip type (nothing happened). */
  changed: boolean;
  /** The kept return time SQL put back when switching from one-way to a round trip (`restored_return_at`), if any. */
  restoredReturnAt: string | null;
  /** REQ §13.98: with no known return, SQL set one (~2h after arrival, flexible all day) — `defaulted_return_at`. */
  defaultedReturnAt: string | null;
}

/** OW1 (REQ §13.210): `car_next_ride_elsewhere` from a change to one way is a question; `allowCarAway` is the yes. */
export async function setRequestTripType(requestId: string, tripType: TripType, expectedVersion: number, keepCar = false, allowCarAway = false): Promise<SetTripTypeResult> {
  const raw = await rpc("set_request_trip_type", { p_request_id: requestId, p_trip_type: tripType, p_expected_version: expectedVersion, p_keep_car: keepCar, ...(allowCarAway ? { p_allow_car_away: true } : {}) });
  const body = raw && typeof raw === "object" && !Array.isArray(raw) ? (raw as Record<string, Json | undefined>) : {};
  return { status: typeof body.status === "string" ? body.status : "", rideId: typeof body.ride_id === "string" ? body.ride_id : null, changed: body.changed !== false, restoredReturnAt: typeof body.restored_return_at === "string" ? body.restored_return_at : null,
    defaultedReturnAt: typeof body.defaulted_return_at === "string" ? body.defaulted_return_at : null };
}

export interface SwitchPlanResult { status: string; rideId: string | null; plan: string; notified: boolean }

/** REQ §13.126 (h): the Sadran moves a request to its plan B (`alternative`) or back to the original trip (`main`). */
export async function switchRequestPlan(requestId: string, to: "alternative" | "main", expectedVersion: number): Promise<SwitchPlanResult> {
  const raw = await rpc("switch_request_plan", { p_request_id: requestId, p_to: to, p_expected_version: expectedVersion });
  const body = raw && typeof raw === "object" && !Array.isArray(raw) ? (raw as Record<string, Json | undefined>) : {};
  return { status: typeof body.status === "string" ? body.status : "", rideId: typeof body.ride_id === "string" ? body.ride_id : null,
    plan: typeof body.plan === "string" ? body.plan : "", notified: body.notified === true };
}

/** One day (leg) of a multi-day request, as far as the Sadran's RLS lets this client see it. */
export interface SeriesLeg {
  id: string;
  seriesIndex: number;
  seriesCount: number;
  departAt: string;
  returnAt: string;
  status: string;
  version: number;
}

/** REQ §13.101 (j, QF5): every leg of a multi-day request, ordered by day (legs in weeks this client cannot read are absent). */
export async function fetchSeriesLegs(seriesId: string): Promise<SeriesLeg[]> {
  const { data, error } = await supabase
    .from("requests")
    .select("id, series_index, series_count, depart_at, return_at, status, version")
    .eq("series_id", seriesId)
    .order("depart_at", { ascending: true });
  if (error) throw toAppError(error);
  return (data ?? []).flatMap((row) => (row.depart_at && row.return_at ? [{
    id: row.id, seriesIndex: row.series_index ?? 1, seriesCount: row.series_count ?? 1,
    departAt: row.depart_at, returnAt: row.return_at, status: row.status, version: row.version,
  }] : []));
}

/** REQ §13.101 (c): assign a volunteer driver to a needs-driver ride, or (`driverId` null) take a volunteer off again. */
export async function setRideDriver(rideId: string, driverId: string | null, expectedVersion: number): Promise<void> {
  // The RPC accepts a null driver (back to needs-driver); the generated Args type marks it required.
  // REQ §13.176: a driver busy elsewhere at that time (their own part of that ride) is a question, then the same call.
  await withPersonBusyRetry((allowBusy) => rpc("set_ride_driver", {
    p_ride_id: rideId, p_driver_id: driverId as unknown as string, p_expected_version: expectedVersion, p_allow_busy: allowBusy,
  }));
}

/** R20U7: the department's members busy during the ride by the same check `set_ride_driver` asks about (any week or department). */
export async function fetchRideBusyPeople(rideId: string): Promise<string[]> {
  return (await rpc("ride_busy_people", { p_ride_id: rideId })) ?? [];
}

/** REQ §13.101 (e): the Sadran withdraws a request as a duplicate; the member is notified and may answer "not a duplicate". */
export async function withdrawDuplicateRequest(requestId: string, expectedVersion: number): Promise<void> {
  await rpc("withdraw_duplicate_request", { p_request_id: requestId, p_expected_version: expectedVersion });
}

/**
 * REQ §13.162 (b): the Sadran closes a waiting request ("הנסיעה כבר לא רלוונטית"): `cancelled` /
 * `CLOSED_BY_SADRAN`, with its series days and plan-B pair; the member is told once, with `reason`.
 */
export async function closeRequest(requestId: string, expectedVersion: number, reason: string): Promise<void> {
  await rpc("close_request", { p_request_id: requestId, p_expected_version: expectedVersion, p_reason: reason });
}

/** REQ §13.162 (d): undo a close (mistakes only) - back to the waiting list, the member's close notice is taken back. */
export async function restoreClosedRequest(requestId: string, expectedVersion: number): Promise<void> {
  await rpc("restore_closed_request", { p_request_id: requestId, p_expected_version: expectedVersion });
}

/**
 * REQ §13.162 (a): the board's "בטל נסיעה" - the ride is cancelled (every day of a series ride); each request on it
 * goes back to the waiting list unless it is in `closeRequestIds` ("הנסיעה כבר לא רלוונטית"), which closes it.
 * O29-2 (3): with `continueRequestIds` ("ממשיך/ה בנסיעה") the ride is kept for those and only the others leave it.
 */
export async function sadranCancelRide(rideId: string, reason: string, expectedVersion: number, closeRequestIds: readonly string[],
  continueRequestIds: readonly string[] = []): Promise<void> {
  await rpc("sadran_cancel_ride", {
    p_ride_id: rideId, p_reason: reason, p_expected_version: expectedVersion,
    p_close_request_ids: [...closeRequestIds], p_continue_request_ids: [...continueRequestIds],
  });
}

/**
 * A named person or child on a ride with no `requests` row behind them (F3,
 * 20260914120000_ride_passengers.sql). The reusable base for both the board reservation
 * dialog's optional people picker and the not-yet-built "+ נוסעים" button (docs/TODO.md).
 */
export interface RidePassengerInput {
  person_id?: string;
  child_id?: string;
  display_name: string;
  seat_kind: "adult" | "child_seat" | "booster";
}

/** Replaces a ride's named-passenger list in one transaction; see `set_ride_passengers()`. */
export async function setRidePassengers(rideId: string, expectedVersion: number, passengers: RidePassengerInput[]): Promise<void> {
  await rpc("set_ride_passengers", { p_ride_id: rideId, p_expected_version: expectedVersion, p_passengers: passengers as unknown as Json });
}

// ---------------------------------------------------------------------------
// Proposals (composer, list)
// ---------------------------------------------------------------------------

export async function fetchProposalsForWeek(departmentId: string, weekStart: string): Promise<ProposalRow[]> {
  return fetchWeekPart<ProposalRow[]>(departmentId, weekStart, "proposals");
}

export async function fetchProposalParties(proposalId: string): Promise<ProposalPartyRow[]> {
  const { data, error } = await supabase.from("proposal_parties").select("*").eq("proposal_id", proposalId);
  if (error) throw toAppError(error);
  return data ?? [];
}

/** REQ §13.101 b: one WhatsApp text per party of a merge proposal (`{{link}}` left for the composer to fill). */
export async function fetchProposalPartyTexts(proposalId: string): Promise<Record<string, string>> {
  const rows = await rpc("proposal_party_texts", { p_proposal_id: proposalId });
  return Object.fromEntries((rows ?? []).flatMap((row) => (row.profile_id && row.body ? [[row.profile_id, row.body] as const] : [])));
}

/** R5B5: the server's merge preview (window + the joiner's own times) - the single source for every merge text. */
/**
 * PF1: previews asked for in the same tick (the popup's legs, every open merge of the board) go out as ONE
 * `merge_previews` call instead of one request each in parallel. Each caller still gets its own result or its own
 * error (an item's refusal arrives as that item's `error`, shaped like a failed call), so hooks and cache keys are
 * unchanged.
 */
export function fetchMergePreview(rideId: string, requestId: string, leg: RideLeg): Promise<ServerMergePreview | null> {
  return new Promise((resolve, reject) => {
    pendingMergePreviews.push({ rideId, requestId, leg, resolve, reject });
    if (pendingMergePreviews.length === 1) setTimeout(() => void flushMergePreviews(), 0);
  });
}

interface PendingMergePreview {
  rideId: string; requestId: string; leg: RideLeg;
  resolve: (preview: ServerMergePreview | null) => void;
  reject: (error: unknown) => void;
}
let pendingMergePreviews: PendingMergePreview[] = [];
/** The server takes up to 60 specs per call. */
const MERGE_PREVIEW_BATCH = 50;

async function flushMergePreviews(): Promise<void> {
  const batch = pendingMergePreviews;
  pendingMergePreviews = [];
  // One call after another, never in parallel: the point is one API connection at a time.
  for (let start = 0; start < batch.length; start += MERGE_PREVIEW_BATCH) {
    const chunk = batch.slice(start, start + MERGE_PREVIEW_BATCH);
    try {
      const raw = await rpc("merge_previews", {
        p_specs: chunk.map((item) => ({ ride_id: item.rideId, request_id: item.requestId, leg: item.leg })),
      });
      const items = Array.isArray(raw) ? raw : [];
      chunk.forEach((item, index) => {
        const answer = items[index];
        if (!answer || typeof answer !== "object" || Array.isArray(answer)) item.reject(toAppError(new Error("merge_previews: missing item")));
        else if (answer.error) item.reject(toAppError(answer.error));
        else item.resolve(parseServerMergePreview(answer.preview ?? null));
      });
    } catch (error) {
      chunk.forEach((item) => item.reject(error));
    }
  }
}

export interface CreateProposalInput {
  requestId: string;
  rideId: string | null;
  type: ProposalType;
  payload: Json;
  reasonHe: string;
  partyProfileIds?: string[];
  createdVia?: string;
}

export async function createProposal(input: CreateProposalInput): Promise<string> {
  // REQ §13.111 (a): a shift/merge onto a car without a large trunk asks "לשבץ בכל זאת?" and retries with `allow_small_trunk` in the payload.
  return withSmallTrunkRetry((allowSmallTrunk) => rpc("create_proposal", {
    p_request_id: input.requestId,
    p_ride_id: input.rideId as unknown as string,
    p_type: input.type,
    p_payload: allowSmallTrunk && input.payload && typeof input.payload === "object" && !Array.isArray(input.payload)
      ? { ...input.payload, allow_small_trunk: true } : input.payload,
    p_reason_he: input.reasonHe,
    p_party_profile_ids: input.partyProfileIds ?? [],
    p_created_via: input.createdVia ?? "sadran",
  }));
}

/** REQ §13.112 (e), R10B6/R10F1: another pending proposal (sent / accepted, not yet applied) already holds a car this proposal wants. */
export interface ProposalCarConflict {
  proposal_id: string;
  request_id: string;
  type: string;
  status: string;
  /** The holder: the requester of the other proposal's request. */
  requester_name: string;
  car_id: string;
  car_name: string;
  /** The overlapping part of the two holds (ISO instants). */
  from_at: string;
  to_at: string;
}

export interface SendProposalResult {
  proposal_token: string;
  party_tokens: Record<string, string>;
  /** Informational, repeats `proposal_car_conflicts` at send time (empty = none); a sent proposal is never refused for it. */
  car_conflicts?: ProposalCarConflict[];
}

/** The preview the board shows before sending ("ההצעה של X כבר מחזיקה את <car> …"). */
export async function proposalCarConflicts(proposalId: string): Promise<ProposalCarConflict[]> {
  const result = await rpc("proposal_car_conflicts", { p_proposal_id: proposalId });
  return (result ?? []) as unknown as ProposalCarConflict[];
}

export async function sendProposal(
  proposalId: string,
  sentVia: NotificationChannel[] = [],
  replacement?: { id: string; version: number },
): Promise<SendProposalResult> {
  const result = await rpc("send_proposal", {
    p_proposal_id: proposalId, p_sent_via: sentVia,
    p_replace_proposal_id: replacement?.id,
    p_replace_expected_version: replacement?.version,
  });
  return result as unknown as SendProposalResult;
}

export async function recordAnswerOnBehalf(
  proposalId: string,
  profileId: string,
  accept: boolean,
  note?: string,
): Promise<void> {
  await rpc("record_answer_on_behalf", {
    p_proposal_id: proposalId,
    p_profile_id: profileId,
    p_accept: accept,
    p_note: note,
  });
}

/** REQ §13.94: Sadran discards an unsent draft (`draft` -> `withdrawn`). */
export async function discardProposal(proposalId: string): Promise<void> {
  await rpc("discard_proposal", { p_proposal_id: proposalId });
}

export type AgreeOfflineResult =
  | { status: "applied" }
  | { status: "withdrawn_stale"; reason: string }
  /** REQ §13.138 (f): agreed, but another pending proposal still holds its room — applied as soon as that one applies. */
  | { status: "waiting"; waitingFor: string[] };

/**
 * REQ §13.138 (a, b) "כן, כבר סיכמנו": applies the draft (or sent proposal) as if every party accepted, on any day; no
 * proposal or answer notice. A proposal that no longer applies comes back `withdrawn_stale` with the reason.
 */
export async function agreeProposalOffline(proposalId: string): Promise<AgreeOfflineResult> {
  const data = await rpc("agree_proposal_offline", { p_proposal_id: proposalId });
  const result = (data ?? {}) as { status?: string; reason?: string; waiting_for?: string[] };
  if (result.status === "waiting") return { status: "waiting", waitingFor: result.waiting_for ?? [] };
  return result.status === "withdrawn_stale"
    ? { status: "withdrawn_stale", reason: result.reason ?? "" }
    : { status: "applied" };
}

export type SendDraftResult =
  | { proposal_id: string; day: string; ok: true; party_tokens: Record<string, string>; car_conflicts: unknown[] }
  | { proposal_id: string; day: string; ok: false; error: string };

/** What "שלח הצעות / עדכונים" leaves out: held-notice keys (`recipient:kind:subject`) and draft proposal ids. */
export interface SendAllSkips {
  keys: string[];
  proposals: string[];
}

/**
 * REQ §13.138 (d) "שלח הצעות / עדכונים": sends the week's Sadran drafts for `days` (null = every day), one result each,
 * then delivers the held board notices; skipped items stay drafts / stay held.
 */
export async function sendAllBoardChanges(departmentId: string, weekStart: string, days: string[] | null, skips: SendAllSkips): Promise<{ proposals: SendDraftResult[]; delivered: number }> {
  const data = await rpc("send_all_board_changes", {
    p_department_id: departmentId, p_week_start: weekStart, p_days: days ?? undefined,
    p_skip_keys: skips.keys.length ? skips.keys : undefined, p_skip_proposals: skips.proposals.length ? skips.proposals : undefined,
  }) as { proposals?: SendDraftResult[]; delivered?: number } | null;
  return { proposals: Array.isArray(data?.proposals) ? data.proposals : [], delivered: data?.delivered ?? 0 };
}

/** TODO SA2: one notice "send" would deliver, as its recipient will read it; `keys` = what unticking it skips. */
export interface SendAllPreviewItem {
  id: string;
  recipient_id: string;
  recipient_name: string;
  event: string;
  title: string;
  body: string;
  /** Held-notice keys, or `proposal:<id>` for a draft proposal's notice. */
  keys: string[];
}

/** TODO SA2: the send for `days`, rolled back on the server — nothing is sent. */
export async function previewSendAll(departmentId: string, weekStart: string, days: string[] | null): Promise<SendAllPreviewItem[]> {
  const data = await rpc("preview_send_all", { p_department_id: departmentId, p_week_start: weekStart, p_days: days ?? undefined });
  return (Array.isArray(data) ? data : []) as unknown as SendAllPreviewItem[];
}

/** REQ §13.138 (c): one held board notice — who it is for, what about, which day (null = week-level). */
export type HeldNotice = Pick<Database["public"]["Tables"]["held_notices"]["Row"], "id" | "day" | "recipient_id" | "subject_kind" | "subject_id">;

export async function fetchHeldNotices(departmentId: string, weekStart: string): Promise<HeldNotice[]> {
  return fetchWeekPart<HeldNotice[]>(departmentId, weekStart, "heldNotices");
}

/** REQ §13.138 (d, e): delivers the held board notices of `days` (null = all); resolves how many notices went out. */
export async function flushHeldNotices(departmentId: string, weekStart: string, days: string[] | null): Promise<number> {
  return await rpc("flush_held_notices", { p_department_id: departmentId, p_week_start: weekStart, p_days: days ?? undefined });
}

/** REQ §13.94: Sadran cancels a sent/accepted proposal (`-> withdrawn`, tokens revoked, no message to the member). */
export async function withdrawProposal(proposalId: string): Promise<void> {
  await rpc("withdraw_proposal", { p_proposal_id: proposalId });
}

export async function applyProposal(proposalId: string): Promise<string> {
  return rpc("apply_proposal", { p_proposal_id: proposalId });
}

/** The 5 seeded `wa.*` variants (UX_FLOWS.md §6.2) — `external`/`chauffeur` are documented but not seeded (stage 2b report). */
export async function fetchWhatsappTemplates(): Promise<NotificationTemplateRow[]> {
  const { data, error } = await supabase
    .from("notification_templates")
    .select("*")
    .eq("event", "proposal_received")
    .eq("channel", "whatsapp");
  if (error) throw toAppError(error);
  return data ?? [];
}

// ---------------------------------------------------------------------------
// Contested freed slots
// ---------------------------------------------------------------------------

/** A freed-car offer with the car's name and the cancelled ride's hours (R17U4: the decision card names them). */
export type FreedOfferWithCar = FreedSlotOfferRow & {
  car: { name: string } | null;
  cancelled_ride: { starts_at: string; ends_at: string } | null;
};

export async function fetchFreedOffersForWeek(departmentId: string, weekStart: string): Promise<FreedOfferWithCar[]> {
  return fetchWeekPart<FreedOfferWithCar[]>(departmentId, weekStart, "freedOffers");
}

/** QA run 17 R17B5: rank a waiting freed car again (new waiting-list requests since it was freed). */
export async function refreshFreedOffer(offerId: string): Promise<void> {
  await rpc("refresh_freed_offer", { p_offer_id: offerId });
}

/** REQ §13.168: one candidate of a freed-car offer — who, their times (a plan-B request: its main trip), and whether they stepped out. */
export interface FreedOfferCandidate {
  requestId: string;
  profileId: string;
  name: string;
  claimStatus: FreedSlotClaimRow["status"];
  planB: boolean;
  departAt: string | null;
  returnAt: string | null;
  /** Where the trip goes — for a plan-B candidate the main trip's destination (owner 2026-11-01). */
  destination: string | null;
}

export async function fetchFreedOfferCandidates(offerId: string): Promise<FreedOfferCandidate[]> {
  const { data, error } = await supabase
    .from("freed_slot_claims")
    .select(
      `request_id, profile_id, status,
       request:requests!freed_slot_claims_request_id_fkey(depart_at, return_at, served_by_alternative, destination_text,
         destination:destinations!requests_destination_id_fkey(name),
         requester:profiles!requests_requester_id_fkey(full_name),
         alternative:request_alternatives!request_alternatives_request_id_fkey(original_main))`,
    )
    .eq("offer_id", offerId);
  if (error) throw toAppError(error);
  interface Raw {
    request_id: string;
    profile_id: string;
    status: FreedSlotClaimRow["status"];
    request: {
      depart_at: string | null;
      return_at: string | null;
      served_by_alternative: boolean;
      destination_text: string | null;
      destination: { name: string | null } | null;
      requester: { full_name: string | null } | null;
      alternative: { original_main: { depart_at?: string; return_at?: string; destination_id?: string | null; destination_text?: string | null } | null } | null;
    } | null;
  }
  const rows = (data ?? []) as unknown as Raw[];
  // a plan-B request's own destination is its drop place: name the main trip's destination instead
  const mainDestinationIds = [...new Set(rows.flatMap((row) => {
    const id = row.request?.served_by_alternative ? row.request.alternative?.original_main?.destination_id : null;
    return id ? [id] : [];
  }))];
  const mainNames = new Map<string, string>();
  if (mainDestinationIds.length > 0) {
    const { data: places, error: placesError } = await supabase.from("destinations").select("id, name").in("id", mainDestinationIds);
    if (placesError) throw toAppError(placesError);
    for (const place of places ?? []) mainNames.set(place.id, place.name);
  }
  return rows.map((row) => {
    const planB = !!row.request?.served_by_alternative;
    const main = planB ? row.request?.alternative?.original_main ?? null : null;
    const destination = main
      ? (main.destination_id ? mainNames.get(main.destination_id) ?? null : main.destination_text ?? null)
      : row.request?.destination?.name ?? row.request?.destination_text ?? null;
    return {
      requestId: row.request_id,
      profileId: row.profile_id,
      name: row.request?.requester?.full_name ?? "",
      claimStatus: row.status,
      planB,
      departAt: main?.depart_at ?? row.request?.depart_at ?? null,
      returnAt: main?.return_at ?? row.request?.return_at ?? null,
      destination,
    };
  });
}

/** REQ §13.168 (d): give the car to one listed option (one request or several one after another). */
export async function awardFreedOption(offerId: string, requestIds: string[]): Promise<void> {
  await rpc("award_freed_option", { p_offer_id: offerId, p_request_ids: requestIds });
}

/** REQ §13.168 (d): send several candidates to a contested group ("בדיון") holding this car. */
export async function discussFreedCandidates(offerId: string, requestIds: string[]): Promise<string> {
  return rpc("discuss_freed_candidates", { p_offer_id: offerId, p_request_ids: requestIds });
}

export async function closeOffer(offerId: string): Promise<void> {
  await rpc("close_offer", { p_offer_id: offerId });
}

// ---------------------------------------------------------------------------
// Publish
// ---------------------------------------------------------------------------

export async function fetchSiddurVersions(departmentId: string, weekStart: string): Promise<SiddurVersionRow[]> {
  const { data, error } = await supabase
    .from("siddur_versions")
    .select("*")
    .eq("department_id", departmentId)
    .eq("week_start", weekStart)
    .order("version_no", { ascending: false });
  if (error) throw toAppError(error);
  return data ?? [];
}

export async function fetchLatestSiddurVersion(departmentId: string, weekStart: string): Promise<SiddurVersionRow | null> {
  const versions = await fetchSiddurVersions(departmentId, weekStart);
  return versions[0] ?? null;
}

export async function fetchPublishFingerprint(departmentId: string, weekStart: string): Promise<string> {
  return rpc("publish_scores_fingerprint", { p_department_id: departmentId, p_week_start: weekStart });
}

export interface PublicationDay {
  day: string;
  published: boolean;
  requestCount: number;
  /**
   * "Nobody placed this request" plus "an assigned request's legs are not
   * all covered" combined — kept for backward-compatible display; no longer
   * a blocker (REQ §13.75, DATA_MODEL.md §7.4a "`publication_readiness()`
   * gained a key"). `incompleteAssignments` below is the actual defect
   * (`ready`/publication blocks on it instead).
   */
  unresolvedRequests: number;
  /** The real defect split out of `unresolvedRequests`: an assigned/merged request whose legs are not all covered. `ready` keys off this, not `unresolvedRequests`. */
  incompleteAssignments: number;
  /** R8B2 (REQ §13.115): requests of the day still `submitted` (nobody solved/reviewed them) - `ready` requires 0. Absent on an older server. */
  unsolvedRequests?: number;
  /** R5U3: external/denied requests - answered, not "unresolved". */
  answeredRequests?: number;
  pendingProposals: number;
  /** REQ §13.94: unsent draft proposals of this day — `ready` requires 0 and `publish_siddur` raises `publication_drafts`. */
  draftProposals: number;
  /** REQ §13.138 (g): board updates not yet sent ("שלח את כל ההצעות") — `ready` requires 0, `publish_siddur` raises `publication_held_notices`. Absent on an older server. */
  heldNotices?: number;
  /** REQ §13.112 (a): plan-B proposals (draft / sent / accepted) not yet answered - `ready` requires 0 and `publish_siddur` raises `publication_alternatives_pending` (not bypassable). */
  alternativeProposals?: number;
  missingDriverRides: number;
  conflictRides: number;
  ready: boolean;
}
/** R12M3: `allowDriverless` = the Sadran confirmed "publish although some rides have no driver" (`p_allow_driverless`). */
export interface PublicationOptions { days?: string[]; allowUnanswered?: boolean; allowDriverless?: boolean }

/** R12B6 (REQ §13.119): one ride that blocks publication, with every reason (`publication_conflicts`). */
export interface PublicationConflict {
  ride_id: string;
  car_id: string;
  car_name: string;
  starts_at: string;
  ends_at: string;
  reasons: string[];
  other_ride_ids: string[];
}

export async function fetchPublicationConflicts(departmentId: string, weekStart: string, days: string[]): Promise<PublicationConflict[]> {
  return await rpc("publication_conflicts", { p_department_id: departmentId, p_week_start: weekStart, p_days: days }) as unknown as PublicationConflict[];
}

export async function fetchPublicationReadiness(departmentId: string, weekStart: string): Promise<PublicationDay[]> {
  return await rpc("publication_readiness", { p_department_id: departmentId, p_week_start: weekStart }) as unknown as PublicationDay[];
}

export async function reopenWeek(departmentId: string, weekStart: string, phase: "open" | "solving", expectedFingerprint: string): Promise<void> {
  await rpc("reopen_week", { p_department_id: departmentId, p_week_start: weekStart, p_phase: phase, p_expected_fingerprint: expectedFingerprint });
}

/**
 * UP1 (owner 2026-12-01): "ביטול פרסום ימים" - the chosen published days go back to draft (hidden from members, every
 * assignment kept) and the people on their rides are told. `dryRun` changes nothing and only counts who would be told.
 */
export async function unpublishDays(departmentId: string, weekStart: string, days: string[], expectedFingerprint: string | null, dryRun = false): Promise<{ people: number }> {
  const result = await rpc("unpublish_days", {
    p_department_id: departmentId, p_week_start: weekStart, p_days: days, p_expected_fingerprint: expectedFingerprint ?? "", p_dry_run: dryRun,
  });
  return { people: Number((result as { people?: number } | null)?.people ?? 0) };
}

/**
 * F2 (docs/TODO.md 2026-09-14): Sadran-only "change this week's request-closing time"
 * action, reached from the board's kebab menu (`SetWeekCloseAction`). `closeAt` is an ISO
 * instant already snapped to the 15-minute grid in Asia/Jerusalem; the RPC re-validates the
 * range and grid server-side and flips `open`/`solving` to match, same as
 * `advance_week_phases()` would once the deadline elapses.
 */
export async function setWeekCloseAt(departmentId: string, weekStart: string, closeAt: string): Promise<void> {
  await rpc("set_week_close_at", { p_department_id: departmentId, p_week_start: weekStart, p_close_at: closeAt });
}

/** Close an open (e.g. reopened) week's request window now, without publishing (`close_week_requests`). */
export async function closeWeekRequests(departmentId: string, weekStart: string): Promise<void> {
  await rpc("close_week_requests", { p_department_id: departmentId, p_week_start: weekStart });
}

/** R20B7 (owner 2026-11-14): mark every pending proposal of these days agreed with the member, so the days can be published. */
export async function agreeProposalsOffline(departmentId: string, weekStart: string, days: string[]): Promise<{ applied: number; waiting: number; withdrawnStale: number }> {
  const data = (await rpc("agree_proposals_offline", { p_department_id: departmentId, p_week_start: weekStart, p_days: days })) as
    { applied?: number; waiting?: number; withdrawn_stale?: number } | null;
  return { applied: data?.applied ?? 0, waiting: data?.waiting ?? 0, withdrawnStale: data?.withdrawn_stale ?? 0 };
}

export async function publishSiddur(departmentId: string, weekStart: string, scores: Json, fingerprint: string, policyScores: Json, options: PublicationOptions = {}): Promise<string> {
  return rpc("publish_siddur", { p_department_id: departmentId, p_week_start: weekStart,
    p_profile_scores: scores, p_expected_fingerprint: fingerprint, p_policy_scores: policyScores,
    p_days: options.days, p_allow_unanswered: options.allowUnanswered ?? false, p_allow_driverless: options.allowDriverless ?? false });
}

/** All non-cancelled rides of the week, for the board, the publish diff and blocking-conflicts checks (`week_board_rides` = the week's `v_board_rides` rows, same RLS). */
export async function fetchAllWeekRides(departmentId: string, weekStart: string): Promise<BoardRide[]> {
  return fetchWeekPart<BoardRide[]>(departmentId, weekStart, "rides");
}

// ---------------------------------------------------------------------------
// Change log
// ---------------------------------------------------------------------------

// ---------------------------------------------------------------------------
// Profiles (recipient names/phones for the proposal composer)
// ---------------------------------------------------------------------------

export interface ProfileContact {
  id: string;
  full_name: string;
  phone: string | null;
}

export async function fetchProfilesByIds(profileIds: string[]): Promise<ProfileContact[]> {
  if (profileIds.length === 0) return [];
  const { data, error } = await supabase.from("profiles").select("id, full_name").in("id", profileIds);
  if (error) throw toAppError(error);
  const rows = data ?? [];
  const phones = await rpc("profile_phones", { p_ids: profileIds });
  const phoneById = new Map((phones ?? []).map((row) => [row.id, row.phone]));
  return rows.map((row) => ({ ...row, phone: phoneById.get(row.id) ?? null }));
}

export async function fetchAuditLog(departmentId: string, weekStart: string): Promise<AuditLogRow[]> {
  const { data, error } = await supabase
    .from("audit_log")
    .select("*")
    .eq("department_id", departmentId)
    .eq("week_start", weekStart)
    .order("at", { ascending: false })
    .limit(300);
  if (error) throw toAppError(error);
  return data ?? [];
}

/** R20M1 (REQ item 233): what others did on the week's published days — the board strip "since you last looked". */
export type BoardLiveEventKind = "driver_left" | "driver_handed" | "cancelled" | "freed_placed" | "freed_none" | "joined" | "proposal_expired";
export interface BoardLiveEvent {
  /** The audit row; later events have larger ids. */
  id: number;
  kind: BoardLiveEventKind;
  at: string;
  /** The ride to open on the board; null when it is gone (a cancel). */
  ride_id: string | null;
  starts_at: string | null;
  /** freed_none (R20H4): the end of the freed hours; null for the other kinds. */
  ends_at?: string | null;
  car_name: string | null;
  person_name: string | null;
  /** driver_handed: the new driver. */
  other_name: string | null;
  /** joined: whose ride it was. */
  owner_name: string | null;
  /** joined: everyone added in that one action. */
  names: string[] | null;
}
export interface BoardLiveEvents {
  /** The caller's marker: events with a larger id are new to them. */
  seenAuditId: number;
  /** Newest first, at most 50, the last 7 days. */
  events: BoardLiveEvent[];
}

export async function fetchBoardLiveEvents(departmentId: string, weekStart: string): Promise<BoardLiveEvents> {
  const raw = await fetchWeekPart<{ seen_audit_id?: number | string; events?: BoardLiveEvent[] } | null>(departmentId, weekStart, "liveEvents");
  return {
    seenAuditId: Number(raw?.seen_audit_id ?? 0),
    events: (raw?.events ?? []).map((event) => ({ ...event, id: Number(event.id) })),
  };
}

/** R20H3: an unplaced one-way leg back from the dropped leg's destination that fits the same car with it. */
export interface OneWayPartner { request_id: string; requester_name: string | null; depart_at: string; origin_name: string | null; destination_name: string | null }
export async function fetchOneWayPartner(requestId: string, carId: string, outDepartAt: string): Promise<OneWayPartner | null> {
  const data = await rpc("one_way_partner", { p_request_id: requestId, p_car_id: carId, p_out_dep: outDepartAt });
  return (data as OneWayPartner | null) ?? null;
}

/** R20H3: "לשבץ את שתיהן" — both legs on the car in one call. */
export async function placeOneWayPair(outId: string, returnId: string, carId: string, outDepartAt: string): Promise<{ out_ride_id: string; return_ride_id: string }> {
  return (await rpc("place_one_way_pair", { p_out: outId, p_return: returnId, p_car: carId, p_out_dep: outDepartAt })) as { out_ride_id: string; return_ride_id: string };
}

/** R20M1: opening the strip — everything up to now counts as seen; resolves the new marker. */
export async function markBoardSeen(departmentId: string, weekStart: string): Promise<number> {
  return Number(await rpc("mark_board_seen", { p_department_id: departmentId, p_week_start: weekStart }));
}

// ---------------------------------------------------------------------------
// AI2 / AI3 (REQ items 287, 288): plans in words — the week as the model sees it, the server's dry run / apply, undo
// ---------------------------------------------------------------------------

/** The raw week (`ask_plan_context`, opted-in Sadran only); `buildPlanContext` turns it into refs. */
export async function fetchAskPlanContext(departmentId: string, weekStart: string): Promise<unknown> {
  return rpc("ask_plan_context", { p_department_id: departmentId, p_week_start: weekStart });
}

export interface AskPlanStepResult { i: number; op: string; ok: boolean; status?: "done" | "draft" | "waiting"; people?: string[]; error?: string; detail?: string | null }
export interface AskPlanRideView {
  car_id: string | null; starts_at: string; ends_at: string; status: string; driver_id: string | null; needs_driver: boolean;
  origin: string | null; destination: string | null; people: string[];
}
export interface AskPlanRunResult {
  status: "checked" | "refused" | "applied" | "stale";
  plan_id?: string | null; txid?: number | null; fingerprint: string;
  steps?: AskPlanStepResult[];
  changes?: { ride_id: string; before: AskPlanRideView | null; after: AskPlanRideView | null }[];
  told?: string[]; waiting_before?: number; waiting_after?: number;
  /** AI3 (REQ item 288 f): requests served after the plan and not before, and the reverse (the policy score per alternative). */
  served_gained?: string[]; served_lost?: string[];
}

export interface AskPlanRunInput {
  departmentId: string; weekStart: string; steps: Record<string, unknown>[]; apply: boolean;
  fingerprint?: string; agreed?: string[] | null; accept?: string[]; text?: string; source?: "plan" | "fix"; idea?: string | null; summary?: Json;
}

/** The dry run (apply = false: nothing stays) or the all-or-nothing apply of a plan. */
export async function askPlanRun(input: AskPlanRunInput): Promise<AskPlanRunResult> {
  return (await rpc("ask_plan_run", {
    p_department_id: input.departmentId, p_week_start: input.weekStart, p_steps: input.steps as unknown as Json, p_apply: input.apply,
    ...(input.fingerprint ? { p_fingerprint: input.fingerprint } : {}),
    ...(input.agreed ? { p_agreed: input.agreed } : {}),
    p_accept: input.accept ?? [], p_text: input.text ?? "", p_source: input.source ?? "plan",
    ...(input.idea ? { p_idea: input.idea } : {}),
    ...(input.summary ? { p_summary: input.summary } : {}),
  })) as unknown as AskPlanRunResult;
}

/** AI3 (REQ item 288 f): the agent asked through Gemini (`ask-fix`); `week` is the raw week it saw, `answer` its JSON. */
export interface AskFixAgentResult { run_id: string | null; answer: unknown; week: unknown; model: string; checks: number }
/** A failed agent run: the function's machine code (the board words one message for all of them). */
export class AskFixAgentError extends Error {}

export async function askFixAgent(input: { departmentId: string; weekStart: string; problem: string }): Promise<AskFixAgentResult> {
  const { data, error } = await supabase.functions.invoke("ask-fix", {
    body: { department_id: input.departmentId, week_start: input.weekStart, problem: input.problem },
  });
  if (error) {
    let code = "network";
    const context = (error as { context?: unknown }).context;
    if (context instanceof Response) {
      try { code = (await context.json())?.error?.code ?? "unavailable"; } catch { /* a gateway error has no payload */ }
    }
    throw new AskFixAgentError(code);
  }
  return data as AskFixAgentResult;
}

/** The copy/paste path's run log (the Gemini path is logged by the edge function). */
export async function askFixLog(input: { departmentId: string; weekStart: string; problem: string; answer: unknown; promptVersion: string }): Promise<string> {
  return (await rpc("ask_fix_log", {
    p_department_id: input.departmentId, p_week_start: input.weekStart, p_source: "paste", p_problem: input.problem,
    p_raw_answer: (input.answer ?? null) as Json, p_prompt_version: input.promptVersion,
  })) as string;
}

/** How many alternatives the board showed, and which one the Sadran picked (1-based) with the applied plan. */
export async function askFixOutcome(runId: string, outcome: { shown?: number; picked?: number; planId?: string }): Promise<void> {
  await rpc("ask_fix_outcome", {
    p_run_id: runId,
    ...(outcome.shown !== undefined ? { p_shown: outcome.shown } : {}),
    ...(outcome.picked !== undefined ? { p_picked: outcome.picked } : {}),
    ...(outcome.planId ? { p_plan_id: outcome.planId } : {}),
  });
}

/** Undo (or redo) a whole plan. */
export async function askPlanUndo(planId: string, redo = false): Promise<void> {
  await rpc("ask_plan_undo", { p_plan_id: planId, p_redo: redo });
}

export type BoardPlanRow = Database["public"]["Tables"]["board_plans"]["Row"];

/** The week's plans, newest first (the change log's "תוכניות"). */
export async function fetchBoardPlans(departmentId: string, weekStart: string): Promise<BoardPlanRow[]> {
  const { data, error } = await supabase.from("board_plans").select("*")
    .eq("department_id", departmentId).eq("week_start", weekStart).order("created_at", { ascending: false });
  if (error) throw error;
  return data ?? [];
}
