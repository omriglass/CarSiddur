// REQ item 258 (d): a checked chat draft → the regular request form's values. Pure. Only what the draft says is set;
// the form's own defaults (origin, ride type, flexibility…) stay, and the member sees everything before sending.
// Names come back to ids through the function's `people` refs (never guessed: an ambiguous or unknown name is left out
// and listed in `unresolved`); places by the department list's exact name, else as typed text.
import type { DestinationValue } from "@/components/DestinationCombobox";
import type { RequestFormValues } from "@/features/requests/schema";
import type { FlexValue } from "@/components/flexibilityValues";
import { guestPassengerNames } from "@/features/requests/quickRequest";
import type { RiderRow } from "@/features/requests/riders";
import { stopHoursKey } from "@/features/requests/stopHours";
import { tripTypeToLegacyFields } from "@/features/requests/tripType";
import { dateKey, weekStartFor } from "@/lib/time";

import type { AskDraft, AskPersonRef, AskPlaceRef } from "./types";

export interface AskCatalog {
  destinations: readonly { id: string; name: string }[];
  people: Record<string, AskPersonRef | null>;
  /** Ride types and cars by name (owner 2026-12-05, chat = form); absent = not matched. */
  rideTypes?: readonly { id: string; name: string }[];
  cars?: readonly { id: string; name: string }[];
}

/** The Sunday (week key) of a `YYYY-MM-DD` day. */
export function weekStartOfDay(day: string): string {
  return dateKey(weekStartFor(new Date(`${day}T12:00:00+02:00`)));
}

/** The form's 15-minute grid: the nearest quarter (an arrive-by time rounds down, so the member is never late). */
export function toQuarter(time: string, mode: "nearest" | "down" = "nearest"): string {
  const [h = 0, m = 0] = time.split(":").map(Number);
  const total = h * 60 + m;
  let q = mode === "down" ? Math.floor(total / 15) * 15 : Math.round(total / 15) * 15;
  if (q >= 24 * 60) q = 24 * 60 - 15;
  return `${String(Math.floor(q / 60)).padStart(2, "0")}:${String(q % 60).padStart(2, "0")}`;
}

export function placeValue(ref: AskPlaceRef | null | undefined, destinations: AskCatalog["destinations"]): DestinationValue | null {
  if (!ref) return null;
  const listed = ref.list_name ? destinations.find((d) => d.name === ref.list_name) : undefined;
  if (listed) return { presetId: listed.id, name: listed.name };
  const text = (ref.text ?? "").trim();
  return text ? { freeText: text } : null;
}

export function resolvePeople(names: readonly string[], people: AskCatalog["people"]) {
  const companions: string[] = [];
  const children: string[] = [];
  const unresolved: string[] = [];
  for (const name of names) {
    const ref = people[name];
    if (!ref) unresolved.push(name);
    else if (ref.kind === "child") children.push(ref.id);
    else companions.push(ref.id);
  }
  return { companions, children, unresolved };
}

const uniq = (ids: readonly string[]) => [...new Set(ids)];

function stopValues(draft: AskDraft, leg: "out" | "return", destinations: AskCatalog["destinations"]): DestinationValue[] {
  return (draft.stops ?? []).filter((s) => s.leg === leg).map((s) => placeValue(s, destinations)).filter((v): v is DestinationValue => !!v);
}

function tripFields(tripType: NonNullable<AskDraft["trip_type"]>, hasReturn: boolean): Partial<RequestFormValues> {
  const dropOffPickup = tripType === "drop_off" && hasReturn;
  const legacy = tripTypeToLegacyFields(tripType, dropOffPickup);
  return { tripType, dropOffPickup, tripShape: legacy.tripShape, needsCarAtDestination: legacy.needsCarAtDestination, oneWayCarMode: legacy.oneWayCarMode };
}

function timeFields(draft: AskDraft): Partial<RequestFormValues> {
  const out: Partial<RequestFormValues> = {};
  if (draft.time) {
    if (draft.time_mode === "arrive_by") Object.assign(out, { departAnchor: "arrive", arriveByTime: toQuarter(draft.time, "down") });
    else Object.assign(out, { departAnchor: "leave", departTime: toQuarter(draft.time) });
  }
  // "יוצאים מחיפה ב־13": the hour they leave the place; the form works out when the car is back (REQ §13.110 b)
  if (draft.return_time && draft.return_time_mode === "leave") Object.assign(out, { returnAnchor: "leave", leaveDestTime: toQuarter(draft.return_time) });
  else if (draft.return_time) Object.assign(out, { returnAnchor: "arrive", returnTime: toQuarter(draft.return_time), leaveDestTime: undefined });
  return out;
}

/** The flexibility said in words → the form's four fields (both legs, or the one leg said). */
export function flexFields(flex: AskDraft["flex"]): Partial<RequestFormValues> {
  if (!flex) return {};
  const value = (m: number | null): FlexValue => (flex.all_day ? "any" : ([0, 15, 30, 60, 120].includes(m ?? 0) ? (m ?? 0) : 120) as FlexValue);
  const early = value(flex.early_minutes);
  const late = value(flex.late_minutes);
  return {
    ...(flex.leg !== "return" ? { flexDepartEarly: early, flexDepartLate: late } : {}),
    ...(flex.leg !== "out" ? { flexReturnEarly: early, flexReturnLate: late } : {}),
  };
}

/** "N hours between A and B" → the form's time window (a round trip; the hours stay empty when not said). */
function windowFields(window: AskDraft["window"]): Partial<RequestFormValues> {
  if (!window) return {};
  return { timeMode: "window", windowStart: toQuarter(window.start, "down"), windowEnd: toQuarter(window.end), ...(window.hours ? { windowHours: window.hours } : {}) };
}

/** A place said in words ("↑חיפה") → the list place of that name, else the words. */
function wordsPlace(text: string | null, destinations: AskCatalog["destinations"]): { id: string | null; text: string | null } {
  if (!text) return { id: null, text: null };
  const listed = destinations.find((d) => d.name === text);
  return listed ? { id: listed.id, text: null } : { id: null, text };
}

/** "Dana only on the way back" → the form's rider rows (REQ item 246 h): the leg ridden, the other leg not. */
function riderRows(draft: AskDraft, catalog: AskCatalog, guests: readonly string[], hasReturn: boolean): RiderRow[] | undefined {
  const rows: RiderRow[] = [];
  for (const part of draft.riders ?? []) {
    const ref = catalog.people[part.name];
    const guest = guests.indexOf(part.name);
    const key = ref ? `${ref.kind === "child" ? "child" : "companion"}:${ref.id}` : guest >= 0 ? `guest:${guest + 1}` : null;
    if (!key) continue;
    const board = wordsPlace(part.board_at, catalog.destinations);
    const alight = wordsPlace(part.alight_at, catalog.destinations);
    rows.push({ rider_key: key, leg: part.leg, rides: true, board_place_id: board.id, board_place_text: board.text, alight_place_id: alight.id, alight_place_text: alight.text });
    if (hasReturn) rows.push({ rider_key: key, leg: part.leg === "out" ? "return" : "out", rides: false });
  }
  return rows.length ? rows : undefined;
}

/** The stops' fixed hours ("at the post office by 10") → the form's stop hours. */
function stopHoursFields(draft: AskDraft, destinations: AskCatalog["destinations"], current: RequestFormValues["stopHours"]): Partial<RequestFormValues> {
  const timed = (draft.stops ?? []).filter((stop) => stop.time);
  if (!timed.length) return {};
  const hours = { ...(current ?? {}) };
  for (const stop of timed) {
    const value = placeValue(stop, destinations);
    if (value) hours[stopHoursKey(stop.leg, value)] = { anchor: stop.time_mode === "depart" ? "leave" : "arrive", time: toQuarter(stop.time as string), flex: 0, stay: null };
  }
  return { stopHours: hours };
}

/** The form's other fields (owner 2026-12-05): ride type, preferred car, several days, plan B / "אסתדר", keep the car. */
function moreFields(draft: AskDraft, catalog: AskCatalog): Partial<RequestFormValues> {
  const out: Partial<RequestFormValues> = {};
  const rideType = draft.ride_type ? catalog.rideTypes?.find((t) => t.name === draft.ride_type) : undefined;
  if (rideType) out.rideTypeId = rideType.id;
  const car = draft.car ? catalog.cars?.find((c) => c.name === draft.car) : undefined;
  if (car) Object.assign(out, { preferredCarId: car.id, preferSpecificCar: true });
  if (draft.return_date) out.returnDay = draft.return_date;
  if (draft.keep_car) out.keepCarAtDestination = true;
  if (draft.ride_description) out.rideDescription = draft.ride_description;
  if (draft.fallback?.kind === "manage") out.fallback = "manage";
  if (draft.fallback?.kind === "alternative") {
    const place = placeValue(draft.fallback.place, catalog.destinations);
    const pickupPlace = placeValue(draft.fallback.pickup_place, catalog.destinations);
    Object.assign(out, {
      fallback: "alternative",
      ...(place ? { altPlace: place } : {}),
      ...(draft.fallback.arrive_by ? { altArriveBy: toQuarter(draft.fallback.arrive_by, "down") } : {}),
      altPickup: !!draft.fallback.pickup_at,
      ...(draft.fallback.pickup_at ? { altPickupAt: toQuarter(draft.fallback.pickup_at) } : {}),
      ...(pickupPlace ? { altPickupPlace: pickupPlace } : {}),
    });
  }
  return out;
}

/** A new request: the form's values from the draft (on top of the form's empty values). */
export function draftToNewRequest(draft: AskDraft, catalog: AskCatalog): { patch: Partial<RequestFormValues>; weekStart: string | null; unresolved: string[] } {
  const patch: Partial<RequestFormValues> = { ...timeFields(draft), ...flexFields(draft.flex), ...windowFields(draft.window) };
  if (draft.date) Object.assign(patch, { day: draft.date, returnDay: draft.date });
  const destination = placeValue(draft.destination, catalog.destinations);
  if (destination) patch.destination = destination;
  const origin = placeValue(draft.origin, catalog.destinations);
  if (origin) patch.origin = origin;
  if (draft.trip_type) Object.assign(patch, tripFields(draft.trip_type, !!draft.return_time));
  patch.outStops = stopValues(draft, "out", catalog.destinations);
  patch.returnStops = stopValues(draft, "return", catalog.destinations);
  const { companions, children, unresolved } = resolvePeople(draft.people ?? [], catalog.people);
  if (companions.length) patch.companions = uniq(companions);
  if (children.length) Object.assign(patch, { children: uniq(children), childSeats: uniq(children).length });
  if (draft.extra_adults && draft.extra_adults > 0) patch.extraAdults = Math.min(draft.extra_adults, 7);
  if (draft.needs?.includes("large_trunk")) patch.luggage = true;
  if (draft.needs?.includes("tow_hitch")) patch.towHitch = true;
  // filed for someone else: they are the first named member, "אני" is out (REQ §13.127)
  if (draft.for_person) {
    const ref = catalog.people[draft.for_person];
    if (ref && ref.kind !== "child") Object.assign(patch, { includeMe: false, companions: uniq([ref.id, ...(patch.companions ?? [])]) });
    else unresolved.push(draft.for_person);
  }
  const guests = draft.guests ?? [];
  if (guests.length) patch.guestNames = guests.join("\n");
  // Unnamed child seats are the form's `legacyChildSeats` (what `payloadSeatCounts` sends); `childSeats` is the total.
  if (draft.child_seats) Object.assign(patch, { legacyChildSeats: draft.child_seats, childSeats: (patch.children?.length ?? 0) + draft.child_seats });
  if (draft.boosters) patch.boosters = draft.boosters;
  if (draft.repeat_weeks) Object.assign(patch, { repeatWeekly: true, ...(draft.repeat_weeks > 1 ? { repeatEveryWeeks: draft.repeat_weeks } : {}) });
  const hasReturn = !draft.trip_type || draft.trip_type === "round_trip" || !!draft.return_time;
  const riders = riderRows(draft, catalog, guests, hasReturn);
  if (riders) patch.riders = riders;
  Object.assign(patch, moreFields(draft, catalog), stopHoursFields(draft, catalog.destinations, undefined));
  return { patch, weekStart: draft.date ? weekStartOfDay(draft.date) : null, unresolved };
}

/** Who is editing whose request: "me" in the chat's "who drives" is the member (`selfId`). */
export interface AskEditWho { selfId?: string | null; requesterId?: string | null }

/** An edit: the change applied to the request's own form values (only what the draft changes). */
export function applyDraftEdit(values: RequestFormValues, draft: AskDraft, catalog: AskCatalog, who: AskEditWho = {}): { values: RequestFormValues; unresolved: string[] } {
  const next: RequestFormValues = { ...values, ...timeFields(draft), ...flexFields(draft.flex), ...windowFields(draft.window) };
  if (draft.trip_type && draft.trip_type !== values.tripType) {
    Object.assign(next, tripFields(draft.trip_type, draft.trip_type === "drop_off" ? !!(draft.return_time ?? values.returnTime) : true));
  }
  const addOut = stopValues(draft, "out", catalog.destinations);
  const addReturn = stopValues(draft, "return", catalog.destinations);
  if (addOut.length) next.outStops = [...values.outStops, ...addOut];
  if (addReturn.length) next.returnStops = [...values.returnStops, ...addReturn];
  const add = resolvePeople(draft.people ?? [], catalog.people);
  const remove = resolvePeople(draft.remove_people ?? [], catalog.people);
  const removed = new Set([...remove.companions, ...remove.children]);
  next.companions = uniq([...values.companions, ...add.companions]).filter((id) => !removed.has(id));
  const children = uniq([...values.children, ...add.children]).filter((id) => !removed.has(id));
  if (children.length !== values.children.length || children.some((id, i) => id !== values.children[i])) {
    next.childSeats = Math.max(0, values.childSeats + (children.length - values.children.length));
  }
  next.children = children;
  if (draft.needs?.includes("large_trunk")) next.luggage = true;
  if (draft.needs?.includes("tow_hitch")) next.towHitch = true;
  const guests = uniq([...guestPassengerNames(values.guestNames ?? ""), ...(draft.guests ?? [])]);
  if (draft.guests?.length) next.guestNames = guests.join("\n");
  if (draft.child_seats) {
    next.legacyChildSeats = (values.legacyChildSeats ?? 0) + draft.child_seats;
    next.childSeats = next.children.length + next.legacyChildSeats;
  }
  if (draft.boosters) next.boosters = draft.boosters;
  const riders = riderRows(draft, catalog, guests, next.tripType === "round_trip" || !!next.returnTime);
  if (riders) next.riders = [...(values.riders ?? []).filter((r) => !riders.some((n) => n.rider_key === r.rider_key)), ...riders];
  Object.assign(next, moreFields(draft, catalog), stopHoursFields(draft, catalog.destinations, values.stopHours));
  const unresolved = [...add.unresolved, ...remove.unresolved];
  // "דנה תנהג": the form's "מי נוהג/ת?" (REQ §13.169 b); a driver not on the ride yet comes along
  if (draft.driver) {
    const ref = draft.driver.toLowerCase() === "me" ? (who.selfId ? { id: who.selfId, kind: "member" as const } : null) : catalog.people[draft.driver];
    if (!ref || ref.kind === "child") unresolved.push(draft.driver);
    else {
      if (ref.id === who.requesterId) next.includeMe = true;
      else if (!next.companions.includes(ref.id)) next.companions = [...next.companions, ref.id];
      next.driverId = ref.id;
    }
  }
  return { values: next, unresolved };
}

/** REQ item 258 (f): what the member finally sent vs what the chat understood — the measured model error. */
const DIFF_FIELDS = [
  "day", "departAnchor", "departTime", "arriveByTime", "returnTime", "tripType", "destination", "origin",
  "outStops", "returnStops", "companions", "children", "extraAdults", "luggage", "towHitch",
  "flexDepartEarly", "flexDepartLate", "flexReturnEarly", "flexReturnLate", "timeMode", "windowHours", "windowStart", "windowEnd",
  "returnDay", "rideTypeId", "childSeats", "legacyChildSeats", "boosters", "preferredCarId", "repeatWeekly", "repeatEveryWeeks", "fallback", "altPlace",
  "altArriveBy", "altPickup", "altPickupAt", "altPickupPlace", "keepCarAtDestination", "guestNames", "includeMe", "riders", "stopHours",
  "returnAnchor", "leaveDestTime", "driverId", "rideDescription",
] as const;

export function formDiff(understood: Partial<RequestFormValues>, sent: RequestFormValues): Record<string, { from: unknown; to: unknown }> {
  const diff: Record<string, { from: unknown; to: unknown }> = {};
  for (const key of DIFF_FIELDS) {
    if (!(key in understood)) continue;
    const from = understood[key];
    const to = sent[key];
    if (JSON.stringify(from ?? null) !== JSON.stringify(to ?? null)) diff[key] = { from: from ?? null, to: to ?? null };
  }
  return diff;
}

/** The sent values kept with the conversation — the diff fields only (never the note to the Sadran). */
export function sentSnapshot(sent: RequestFormValues): Record<string, unknown> {
  return Object.fromEntries(DIFF_FIELDS.map((key) => [key, sent[key] ?? null]));
}
