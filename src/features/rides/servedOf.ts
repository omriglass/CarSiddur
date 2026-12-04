// Pure reader of `v_board_rides.served` — deliberately free of any solver/React/Supabase
// import so Home, the siddur and the ride sheets (eager member bundle) can use it without
// dragging `src/solver/**` into the first paint (owner, 2026-09-14: bundle-size cleanup).
// `applySolve.ts` re-exports it so every existing `from "../applySolve"`/`solverRun` import
// keeps working.
import { isActiveStop } from "@/lib/routeStops";
import { parseRideRoute, routeViaNames } from "@/lib/rideRoute";

import type { BoardRide } from "./api";

export interface ServedEntry {
  ride_description?: string | null;
  guest_passenger_names?: string[];
  companions?: { profile_id: string; name: string }[];
  request_id: string | null;
  role: "driver" | "passenger";
  leg: "out" | "return" | "both";
  /**
   * REQ §13.179 (d): the part of THIS ride the request rides (`v_board_rides.people[].leg`): `leg` itself, except a
   * reversed one-way guest (a pickup from the ride's destination back to its start) rides the way back. Read for
   * display ("(חזור)"); `leg` stays the request's own leg everywhere else.
   */
  ride_leg?: "out" | "return" | "both";
  car_mode: "keep" | "relay" | "passenger" | "chauffeur";
  adults: number;
  child_seats: number;
  boosters: number;
  luggage: boolean;
  /** REQ §13.111 (a): the large-trunk requirement of this request was waived by hand (`v_board_rides.served[].luggage_waived`). */
  luggage_waived?: boolean;
  /** REQ §13.200: the request needs a towing car (`v_board_rides.served[].tow_hitch`); waived together with luggage. */
  tow_hitch?: boolean;
  /** `v_board_rides.served[].requester` — the request's `profiles.full_name` (board label, bug #3). */
  requester?: string | null;
  /** `v_board_rides.served[].requester_id` — who filed it for themselves; with `companions`, the people it seats (DP1-2). */
  requester_id?: string | null;
  /** `v_board_rides.served[].destination` — `coalesce(destinations.name, requests.destination_text)`. */
  destination?: string | null;
  /** `v_board_rides.served[].ride_type` — `ride_types.code` (visual pass: ride-type block coloring, `src/lib/rideTypeColors.ts`). Already selected by the view; no new query needed. */
  ride_type?: string | null;
  /** REQUIREMENTS §13.93 (`v_board_rides.served[].origin_id/origin_text/origin_name`): the request's own origin, distinct from the ride's own `origin_id` (where the car starts). */
  origin_id?: string | null;
  origin_text?: string | null;
  origin_name?: string | null;
  /** REQUIREMENTS §13.93 `v_board_rides.served[].trip_type` — drives `src/lib/rideLabel.ts`'s driver-label wording. */
  trip_type?: "round_trip" | "one_way" | "drop_off" | null;
  /** REQ §13.126 (g) `v_board_rides.served[].keep_car_at_destination`: a drop_off with the flag reads as a round trip with a note. */
  keep_car_at_destination?: boolean;
  /**
   * Named children (`request_children` → `children.full_name`). Mapped directly from
   * `v_board_rides.served[].child_names`
   * (`supabase/migrations/20260909094000_add_child_names_to_published_views.sql`) by
   * `servedOf()` below — every reader of `servedOf()` gets child names for free, no
   * further join needed. `withChildNames()` remains a *second*, sadran-board-only
   * enrichment path (joining against a separately-fetched `WeekRequestRow[]`,
   * `features/sadran/api.ts`'s `WEEK_REQUEST_SELECT`) — harmless to run on top of this
   * (it only overwrites when it has its own non-empty names), kept as-is.
   */
  childNames?: string[];
  /**
   * REQUIREMENTS §13.93 "Multi-stop rides": this request's own out/return waypoints, already
   * leg+position-ordered (`v_board_rides.served[].stops`, `request_stop_etas()`) — read via
   * `@/lib/routeStops`' `parseRouteStops()`/`routeStopNames()`, never indexed directly.
   */
  stops?: { leg: "out" | "return"; position: number; place_id: string | null; place_text: string | null; name: string; eta: string | null; active?: boolean }[];
}

/** Reads `v_board_rides.served` (a jsonb aggregate, RideDetailSheet.tsx uses the same shape) into typed rows. */
export function servedOf(ride: BoardRide): ServedEntry[] {
  const raw = (ride.served as unknown as (ServedEntry & { child_names?: string[] })[] | null) ?? [];
  const rideLegs = new Map<string, ServedEntry["leg"]>();
  for (const person of (Array.isArray(ride.people) ? ride.people : []) as { request_id?: unknown; leg?: unknown }[]) {
    if (typeof person?.request_id === "string" && (person.leg === "out" || person.leg === "return" || person.leg === "both")) {
      rideLegs.set(person.request_id, person.leg);
    }
  }
  return raw
    .filter((s) => !!s.request_id)
    .map((s) => {
      const rideLeg = rideLegs.get(s.request_id as string);
      const entry = rideLeg ? { ...s, ride_leg: rideLeg } : s;
      return s.child_names?.length ? { ...entry, childNames: s.child_names } : entry;
    });
}

/**
 * REQ §13.96: a Sadran reservation ("שמירת זמן") is a ride with no served request that is not an
 * automatic relocation ride. It holds the car for *time* only: its places carry no meaning, so it
 * never changes where the car is.
 */
export function isReservation(ride: Pick<BoardRide, "served" | "auto_relocation">): boolean {
  return !ride.auto_relocation && servedOf(ride as BoardRide).length === 0;
}

/** DB3-R (REQ item 285): a reservation with nobody on it - the server's `rides.holds_time_only`. */
export function holdsTimeOnly(ride: Pick<BoardRide, "served" | "auto_relocation" | "driver_id" | "people">): boolean {
  return isReservation(ride) && !ride.driver_id && !(Array.isArray(ride.people) && ride.people.length > 0);
}

/**
 * DB3-R: the empty reservations that share time with a ride on the same car ("לשבץ בכל זאת — שמירת הזמן נשארת"). They
 * are drawn as a faded band behind the ride and are never a conflict.
 */
export function underlayRideIds(rides: readonly Pick<BoardRide, "id" | "car_id" | "starts_at" | "ends_at" | "status" | "served" | "auto_relocation" | "driver_id" | "people">[]): Set<string> {
  const live = rides.filter((r) => r.id && r.car_id && r.starts_at && r.ends_at && r.status !== "cancelled");
  const out = new Set<string>();
  for (const hold of live) {
    if (!holdsTimeOnly(hold)) continue;
    const from = Date.parse(hold.starts_at!);
    const to = Date.parse(hold.ends_at!);
    if (live.some((r) => r.id !== hold.id && r.car_id === hold.car_id && !holdsTimeOnly(r)
      && Date.parse(r.starts_at!) < to && from < Date.parse(r.ends_at!))) out.add(hold.id!);
  }
  return out;
}

/** `v_board_rides.relay_partner` (REQUIREMENTS §13.93 "Display"): the paired relay leg (out ↔
 *  return) on the same car, same day — its ride id, driver (or first requester) name and time.
 *  Null when this ride carries no relay leg, or no matching ride was found yet. */
export interface RelayPartner {
  ride_id: string;
  name: string;
  at: string;
}

/** Reads `v_board_rides.relay_partner` into a typed value — same idiom as `servedOf()`. */
export function relayPartnerOf(ride: BoardRide, rides?: readonly Pick<BoardRide, "id" | "needs_driver" | "driver_id">[]): RelayPartner | null {
  const raw = ride.relay_partner as unknown as RelayPartner | null;
  if (!raw?.ride_id) return null;
  // R2B19: when the partner ride still has no driver, the name is a passenger on it - not the person
  // who leaves/brings the car - so the label falls back to the place-only wording.
  const partnerRide = rides?.find((candidate) => candidate.id === raw.ride_id);
  if (partnerRide && (partnerRide.needs_driver || !partnerRide.driver_id)) return null;
  return raw;
}

/** A `ride_passengers` row (F3, 20260914120000_ride_passengers.sql) — a named person or child on a ride with no `requests` row behind them. */
export interface RidePassengerEntry {
  id: string;
  person_id: string | null;
  child_id: string | null;
  display_name: string;
  seat_kind: "adult" | "child_seat" | "booster";
  /** Who added this row — the "+ נוסעים" button, 20260914170000_add_ride_passengers_rpc.sql; lets the UI show a remove (×) to the adder, not just the driver/named person/week manager. */
  added_by: string | null;
}

/** Reads `v_board_rides.passengers` (a jsonb aggregate, same idiom as `servedOf()`) into typed rows. */
export function namedPassengersOf(ride: BoardRide): RidePassengerEntry[] {
  return (ride.passengers as unknown as RidePassengerEntry[] | null) ?? [];
}

/**
 * Attaches named children to already-`servedOf()`'d entries by matching
 * `request_id` against a `WeekRequestRow[]` (which already embeds
 * `request_children` → `children.full_name`, `features/sadran/api.ts`) —
 * works for the Sadran board (RLS already lets a manager of the week read
 * every request's `request_children` rows) since `requestsQuery` there
 * fetches every request in the week, served or not. Does **not** help the
 * read-only published siddur for a non-Sadran member: `v_board_rides` itself
 * has no child-name column, and `request_children`'s RLS only allows the
 * requester or a week manager to read it (no "published" policy exists yet,
 * unlike `request_companions_published_select`) — that gap needs a
 * migration (see UX_FLOWS.md / hand-off notes), not more client code.
 */
export function withChildNames(entries: readonly ServedEntry[], requests: readonly { id: string; childNames?: string[] }[]): ServedEntry[] {
  if (!entries.length) return entries as ServedEntry[];
  const byId = new Map(requests.map((r) => [r.id, r.childNames ?? []]));
  return entries.map((entry) => {
    const names = entry.request_id ? byId.get(entry.request_id) : undefined;
    return names?.length ? { ...entry, childNames: names } : entry;
  });
}

/**
 * One `ride_types.code` to color the whole block/card by (visual pass,
 * `src/lib/rideTypeColors.ts`): the driver's own request, or the first
 * served passenger if there's no driver leg for some reason, or `null` (the
 * caller's color map falls back to `"other"`). A merged ride can serve
 * requests of different types — this is a deliberate single-color
 * simplification, same spirit as `boardRideToFixedRide`'s origin/destination
 * one above.
 */
export function representativeRideTypeCode(served: readonly ServedEntry[]): string | null {
  const driver = served.find((s) => s.role === "driver");
  return driver?.ride_type ?? served[0]?.ride_type ?? null;
}

/**
 * The places a ride passes through, by name, per leg (owner 2026-10-05: the board/siddur card shows
 * the stops, not a count — "דרך: פתח תקווה, תל אביב"). Reads the ride's own route
 * (`v_board_rides.route`, which also carries a merged passenger's boarding/alighting places); falls
 * back to the served requests' own active stops when the route is absent.
 */
export function rideViaNames(ride: { route?: unknown } & Parameters<typeof servedOf>[0]): { out: string[]; return: string[] } {
  // QB24: a relay ride carries one leg only - its out-leg half must not list the return stops and
  // the return-leg half must not list the out stops (the served entry's `leg` says which it is).
  const entries = servedOf(ride);
  const legs = servedLegs(entries);
  const fromRoute = routeViaNames(parseRideRoute(ride.route));
  if (fromRoute.out.length || fromRoute.return.length) {
    return { out: legs.out ? fromRoute.out : [], return: legs.return ? fromRoute.return : [] };
  }
  const via = { out: [] as string[], return: [] as string[] };
  for (const entry of entries) {
    for (const stop of [...(entry.stops ?? [])].sort((a, b) => a.position - b.position)) {
      if (!isActiveStop(stop) || !stop.name || !entryCoversLeg(entry, stop.leg)) continue;
      const list = via[stop.leg];
      if (list[list.length - 1] !== stop.name) list.push(stop.name);
    }
  }
  return via;
}

/** QB24: does this served entry's `leg` (out / return / both) cover `leg`? */
export function entryCoversLeg(entry: Pick<ServedEntry, "leg">, leg: "out" | "return"): boolean {
  return entry.leg === "both" || entry.leg === leg || !entry.leg;
}

/** Which legs the ride's served entries cover; a ride with no served entry covers both. */
function servedLegs(entries: readonly Pick<ServedEntry, "leg">[]): { out: boolean; return: boolean } {
  if (!entries.length) return { out: true, return: true };
  return { out: entries.some((entry) => entryCoversLeg(entry, "out")), return: entries.some((entry) => entryCoversLeg(entry, "return")) };
}

/**
 * DP1-2 (owner 2026-11-26, REQ item 277): one person on two of `entries` (requester or named companion — e.g. a
 * companion who also rides on their own request) counts once. Returns the adult seats `entries`' sum counts twice,
 * plus one when the ride's volunteer driver (no driver request: the sum adds a seat for them) is named as a companion.
 * Children are matched by the server only (`_ride_seat_dupes`). The server decides; this keeps the board's and the
 * solver bridge's sums from showing a full car that is not.
 */
export function doubledAdultSeats(entries: readonly Pick<ServedEntry, "requester_id" | "companions" | "role">[], driverId?: string | null): number {
  const seen = new Set<string>();
  let doubled = 0;
  for (const entry of entries) {
    for (const id of [entry.requester_id, ...(entry.companions ?? []).map((c) => c.profile_id)]) {
      if (!id) continue;
      if (seen.has(id)) doubled += 1;
      else seen.add(id);
    }
  }
  const volunteer = entries.length > 0 && !entries.some((entry) => entry.role === "driver");
  if (volunteer && driverId && entries.some((entry) => (entry.companions ?? []).some((c) => c.profile_id === driverId))) doubled += 1;
  return doubled;
}
