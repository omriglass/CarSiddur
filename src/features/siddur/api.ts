import { supabase } from "@/integrations/supabase/client";
import { AppError, rpc, toAppError } from "@/lib/rpc";
import { fetchWeekPart } from "@/features/rides/api";
import { isMyDraftRide } from "@/features/rides/myRides";
import { carOnDay, carReplacedKey, siddurCarName, siddurCarParts, type CarLabelParts } from "@/lib/siddurCarName";
import { dateKey } from "@/lib/time";
import { ensureOncePerSession } from "./ensureWeeksCache";

import type { Database } from "@/integrations/supabase/types";
import type { CarType } from "@/lib/enums";

/**
 * The only file in the `siddur` feature that calls `supabase.from`/`.rpc`.
 * Covers `departments`, `weeks` and the published-siddur read views —
 * reference data several features (Home, board, the Sadran tab gate) all
 * need, so it lives here rather than duplicated per feature.
 */
export type Department = Database["public"]["Tables"]["departments"]["Row"];
export type Week = Database["public"]["Tables"]["weeks"]["Row"];
export type BoardRide = Database["public"]["Views"]["v_board_rides"]["Row"] & {
  /** R23U2: a sent, unanswered shift holds this ride - drawn at its current hours, marked "ממתין לתשובה" (siddur only). */
  awaiting_answer?: boolean;
};
export type MyUpcomingRide = BoardRide & {
  car_name: string | null;
  /** RC2: the car as it reads on the ride's day ("(חלופי)" per day). */
  car_parts?: CarLabelParts;
  car_type: CarType | null;
  /** REQ §13.176: my own part of someone else's ride (picked up on the way back, e.g.); absent = the whole ride. */
  my_part?: { starts_at: string; ends_at: string };
};

/**
 * Every upcoming/ongoing ride I am on: I drive it, a request of mine (as requester or companion) is on it,
 * or I am named on it as a `ride_passengers.person_id` (F3, 20260914120000_ride_passengers.sql — a
 * Sadran-made reservation with no request behind it, e.g.). Two calls: (1) the `my_upcoming_rides` RPC
 * (security invoker, so RLS decides visibility exactly as for a direct view read) — it collects my ride
 * ids first and reads the `v_board_rides` view for just those, instead of aggregating every ride of the
 * week and filtering `people` afterwards; (2) one `cars` lookup for the resulting car ids.
 */
export async function fetchMyUpcomingRides(profileId: string, departmentId?: string): Promise<MyUpcomingRide[]> {
  const now = new Date().toISOString();
  // One call: `my_upcoming_rides` (20261028110000, security invoker — same RLS as the old queries) finds my ride ids
  // (driver / own or companion request / named passenger) first and reads `v_board_rides` for just those.
  const { data, error } = await supabase.rpc("my_upcoming_rides", { p_department_id: departmentId, p_now: now });
  if (error) throw toAppError(error);
  const rides: BoardRide[] = [];
  for (const ride of data ?? []) {
    // The one selection rule (`features/rides/myRides.ts`): a draft ride only when I drive or am named on it.
    if (ride.id && (ride.status !== "draft" || isMyDraftRide(ride, profileId))) rides.push(ride);
  }
  const [withCars, parts] = await Promise.all([withCarNames(rides, departmentId), fetchMyRideParts(rides.flatMap((ride) => ride.id ? [ride.id] : []))]);
  return withCars.map((ride) => {
    const part = ride.id ? parts.get(ride.id) : undefined;
    return part ? { ...ride, my_part: part } : ride;
  });
}

/** REQ §13.176: my own part of each ride, for the rides where it is not the whole ride (`my_ride_parts`). */
async function fetchMyRideParts(rideIds: string[]): Promise<Map<string, { starts_at: string; ends_at: string }>> {
  const parts = new Map<string, { starts_at: string; ends_at: string }>();
  if (!rideIds.length) return parts;
  const { data, error } = await supabase.rpc("my_ride_parts", { p_ride_ids: rideIds });
  if (error) throw toAppError(error);
  for (const part of data ?? []) {
    if (part.ride_id && !part.whole && part.starts_at && part.ends_at) parts.set(part.ride_id, { starts_at: part.starts_at, ends_at: part.ends_at });
  }
  return parts;
}

/** DB3/NS1: the rides still ahead on these cars — what else is on my car during my ride. */
export async function fetchRidesOnCars(carIds: readonly string[]): Promise<BoardRide[]> {
  if (!carIds.length) return [];
  // PF2: find the rides on the plain table, then read their stored rows (`board_rides_by_ids`) — the
  // `v_board_rides` view rebuilt every ride (983 ms average in production, ~10 ms this way on a copy).
  const { data: ids, error } = await supabase.from("rides").select("id").in("car_id", [...carIds])
    .gte("ends_at", new Date().toISOString()).neq("status", "cancelled");
  if (error) throw toAppError(error);
  if (!ids?.length) return [];
  const { data, error: rowsError } = await supabase.rpc("board_rides_by_ids", { p_ride_ids: ids.map((row) => row.id) });
  if (rowsError) throw toAppError(rowsError);
  return data ?? [];
}

async function withCarNames(rideList: BoardRide[], departmentId?: string): Promise<MyUpcomingRide[]> {
  const rides = new Map<string, BoardRide>();
  for (const ride of rideList) if (ride.id) rides.set(ride.id, ride);

  const carIds = [...new Set([...rides.values()].flatMap((ride) => ride.car_id ? [ride.car_id] : []))];
  const carRowsById = new Map<string, { id: string; name: string; type: CarType; access_code: string | null; is_replaced: boolean; replacement_code: string | null; replacement_plate: string | null }>();
  let replacedDays = new Map<string, string | null>();
  if (carIds.length) {
    const days = [...rides.values()].flatMap((ride) => ride.starts_at ? [dateKey(ride.starts_at)] : []).sort();
    const [{ data: carRows, error: carError }, replaced] = await Promise.all([
      supabase.from("cars")
        .select("id, name, type, codes:car_access_codes(access_code, is_replaced, replacement_code, replacement_plate)")
        .in("id", carIds),
      // RC2: "(חלופי)" per ride day
      days.length ? rpc("car_replaced_days", { p_car_ids: carIds, p_from: days[0]!, p_to: days[days.length - 1]! }) : Promise.resolve([]),
    ]);
    if (carError) throw toAppError(carError);
    replacedDays = new Map((replaced ?? []).map((row) => [carReplacedKey(row.car_id, row.day), row.plate] as const));
    for (const car of carRows ?? []) {
      const codes = Array.isArray(car.codes) ? car.codes[0] : car.codes;
      carRowsById.set(car.id, {
        id: car.id, name: car.name, type: car.type,
        access_code: codes?.access_code ?? null,
        is_replaced: codes?.is_replaced ?? false,
        replacement_code: codes?.replacement_code ?? null,
        replacement_plate: codes?.replacement_plate ?? null,
      });
    }
  }
  const today = dateKey(new Date());
  const carOf = (ride: BoardRide) => {
    const car = carRowsById.get(ride.car_id ?? "");
    return car ? carOnDay(car, replacedDays, ride.starts_at ? dateKey(ride.starts_at) : null, today) : null;
  };
  return [...rides.values()]
    .filter((ride) => !departmentId || ride.department_id === departmentId)
    .sort((a, b) => (a.starts_at ?? "").localeCompare(b.starts_at ?? "") || (a.id ?? "").localeCompare(b.id ?? ""))
    .map((ride) => {
      const car = carOf(ride);
      return { ...ride, car_name: car ? siddurCarName(car) : null, car_parts: car ? siddurCarParts(car) : undefined, car_type: car?.type ?? null };
    });
}

export interface MyChild {
  id: string;
  name: string;
}

/** My children (`child_guardians` rows are readable by their own guardian only — RLS). */
export async function fetchMyChildren(profileId: string): Promise<MyChild[]> {
  const { data, error } = await supabase.from("child_guardians")
    .select("child_id, child:children!child_guardians_child_id_fkey(full_name)")
    .eq("profile_id", profileId);
  if (error) throw toAppError(error);
  return (data ?? []).map((row) => ({ id: row.child_id, name: row.child?.full_name ?? "" }));
}

/**
 * Display-only "children's rides" (owner 2026-10-16, REQ §13.128): upcoming published rides with one of my children
 * on them (`people` child row — a request's `request_children` included), plus the rides of the children's OTHER
 * guardians (`guardianIds` from `my_co_guardians`: `child_guardians` hides their rows from members under RLS).
 */
export async function fetchMyChildrenRides(childIds: readonly string[], departmentId?: string, guardianIds: readonly string[] = []): Promise<MyUpcomingRide[]> {
  if (!childIds.length && !guardianIds.length) return [];
  // One call (`rides_with_people`, PF1): upcoming confirmed/flagged rides I may see with one of them in `people`.
  const { data, error } = await supabase.rpc("rides_with_people", {
    p_person_ids: [...guardianIds], p_child_ids: [...childIds], p_department_id: departmentId, p_now: new Date().toISOString(),
  });
  if (error) throw toAppError(error);
  return withCarNames(data ?? [], departmentId);
}

/** Profile ids of the other guardians of my children in the department (REQ §13.134); empty when none. */
export async function fetchMyCoGuardianIds(departmentId: string): Promise<string[]> {
  const rows = await rpc("my_co_guardians", { p_department_id: departmentId });
  return [...new Set((rows ?? []).map((row) => row.profile_id))].sort();
}

// `RideChange`, `RideMove` and the ride-change/passenger-list/notes RPCs moved to
// `src/features/rides/api.ts` (REFACTOR_BACKLOG "R8: break the siddur ⇄ sadran import cycle") —
// they are shared by both the siddur and sadran board, not siddur-specific.

export async function fetchDepartments(): Promise<Department[]> {
  const { data, error } = await supabase.from("departments").select("*").eq("is_active", true);
  if (error) throw toAppError(error);
  return data ?? [];
}

export async function fetchCurrentWeekStart(): Promise<string> {
  // Zero-argument RPC: `rpc<T>()`'s generic Args type is `never` here, so
  // this one call goes straight through supabase-js instead of the helper.
  const { data, error } = await supabase.rpc("current_week_start");
  if (error) throw toAppError(error);
  return data;
}

async function runEnsureDepartmentWeeks(departmentId: string): Promise<void> {
  try {
    await rpc("ensure_department_weeks", { p_department_id: departmentId });
  } catch (error) {
    // Published schedules remain readable across departments; catch-up only mutates memberships.
    if (!(error instanceof AppError) || error.code !== "not_authorized") throw error;
  }
}

/** At most once per department per session (`ensureWeeksCache.ts`), not before every week read. */
export function ensureDepartmentWeeks(departmentId: string): Promise<void> {
  return ensureOncePerSession(departmentId, runEnsureDepartmentWeeks);
}

export async function fetchWeeks(departmentId: string): Promise<Week[]> {
  await ensureDepartmentWeeks(departmentId);
  const { data, error } = await supabase
    .from("weeks")
    .select("*")
    .eq("department_id", departmentId)
    .order("week_start", { ascending: true });
  if (error) throw toAppError(error);
  return data ?? [];
}

/**
 * `week_start` values currently `open` or `live` for a department — the set
 * `useIsSadranAnywhere` checks against to decide whether the Sadran tab
 * shows (UX_FLOWS.md §2.2: "while assigned to at least one department/week").
 */
export async function fetchOpenAndLiveWeekStarts(departmentId: string): Promise<string[]> {
  await ensureDepartmentWeeks(departmentId);
  const { data, error } = await supabase
    .from("weeks")
    .select("week_start")
    .eq("department_id", departmentId)
    .in("phase", ["open", "solving", "published", "live"]);
  if (error) throw toAppError(error);
  return (data ?? []).map((row) => row.week_start);
}

/**
 * The rides of a department/week as the caller may see them — exactly the `v_board_rides` rows for that
 * week, read through `week_board_rides` (20261028120000, security invoker: same RLS, each table read once).
 */
export async function fetchBoardRides(departmentId: string, weekStart: string): Promise<BoardRide[]> {
  // R23U2: asked together with the rides (one call); the mark is a hint, so its failure never hides the rides
  const [rides, awaiting] = await Promise.all([
    fetchWeekPart<BoardRide[]>(departmentId, weekStart, "rides"),
    fetchWeekPart<string[]>(departmentId, weekStart, "awaitingAnswer").catch(() => [] as string[]),
  ]);
  if (!awaiting?.length) return rides;
  const held = new Set(awaiting);
  return rides.map((ride) => (ride.id && held.has(ride.id) ? { ...ride, awaiting_answer: true } : ride));
}

/** A single ride for the ride-detail sheet / "ask to join" prefill (`?ride=<id>`). */
export async function fetchBoardRideById(rideId: string): Promise<BoardRide | null> {
  // `board_rides_by_ids` (PF1): the same row as `v_board_rides`, without the view's planning cost.
  const { data, error } = await supabase.rpc("board_rides_by_ids", { p_ride_ids: [rideId] }).maybeSingle();
  if (error) throw toAppError(error);
  return data ?? null;
}

/** Car type/owner for a ride's car — used to word the "ask to join" confirmation (REQ §13.43). */
export async function fetchCarForRide(carId: string): Promise<{ type: CarType; ownerId: string | null } | null> {
  const { data, error } = await supabase.from("cars").select("type, owner_id").eq("id", carId).maybeSingle();
  if (error) throw toAppError(error);
  return data ? { type: data.type, ownerId: data.owner_id } : null;
}

/** Where a shared car is right now (away from home) — the board's location badge (REQ §5.4/§7.4). */
export type CarLocation = Database["public"]["Views"]["v_car_locations"]["Row"];

export async function fetchCarLocations(departmentId: string, weekStart: string): Promise<CarLocation[]> {
  return fetchWeekPart<CarLocation[]>(departmentId, weekStart, "carLocations");
}

/** `car_start_locations()` (REQ §13.93): where each car stands at the week's start, keyed by car id (location null-safe). */
export async function fetchCarStartLocationIds(departmentId: string, weekStart: string): Promise<Record<string, string>> {
  const rows = await rpc("car_start_locations", { p_department_id: departmentId, p_week_start: weekStart });
  return Object.fromEntries((rows ?? []).map((row) => [row.car_id, row.location_id]));
}

// `RidePassengerInput`, `addRidePassengers()`, `removeRidePerson()` moved to
// `src/features/rides/api.ts` alongside `RideMove`/`RideChange` (R8, same reason).
