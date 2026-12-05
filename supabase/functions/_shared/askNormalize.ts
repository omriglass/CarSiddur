/**
 * AI1 (docs/TODO.md "Ask in words"): our code's side of every turn — the model proposes, this checks and completes.
 * - The model never chooses between rides: it lists every ride the message could mean (`matching_rides`); a target is
 *   set only when exactly one fits, otherwise the app asks "which ride?".
 * - Arithmetic is ours: relative shifts and durations become times here, not in the model.
 * - Anything outside the context is dropped: a date not in the calendar, a place name not on the list, an unknown ride.
 * - A follow-up keeps the previous draft: what the new answer leaves empty is taken from it (the model is asked to
 *   return the whole draft, this makes sure).
 * - Flexibility is snapped to the form's grid (15 / 30 / 60 / 120 minutes, or all day); a time window is kept only for a
 *   round trip. The app, not the model, decides when to ask about flexibility ("what_flex", asked once).
 * - `flags` records what was dropped or decided here, for the conversation record (REQ item 258 f).
 * Pure (no Deno/Node APIs) so the evaluation runner scores exactly what the edge function will return.
 */
import type { AskContext } from "./askPrompt.ts";

export type AskIntent = "new_request" | "find_ride" | "edit_request" | "cancel_request" | "ride_info" | "siddur_question" | "unclear";
/** "what_flex" is asked by the app only (once, a new request for a day not published yet) — never by the model. */
export type AskQuestion = "which_ride" | "what_day" | "what_place" | "what_time" | "what_flex";
export interface AskPlaceRef { text: string; list_name: string | null }
/** How flexible the member is about the hours, per leg; in the draft the minutes are on the form's grid. */
export interface AskFlex { leg: "both" | "out" | "return"; early_minutes: number | null; late_minutes: number | null; all_day: boolean }
/** "I need the car for N hours between A and B" (the form's time window; a round trip only). */
export interface AskWindow { hours: number | null; start: string; end: string }
/** "If there is no car": "אסתדר", or plan B — a drop-off to `place` by `arrive_by`, optionally picked up at `pickup_at`. */
export interface AskFallback {
  kind: "manage" | "alternative";
  place: AskPlaceRef | null;
  arrive_by: string | null;
  pickup_at: string | null;
  pickup_place: AskPlaceRef | null;
}
/** A person who rides one leg only, optionally getting on / off at a place on it (words; matched in the app). */
export interface AskRiderPart { name: string; leg: "out" | "return"; board_at: string | null; alight_at: string | null }
export interface AskStop { leg: "out" | "return"; text: string; list_name: string | null; time?: string | null; time_mode?: "arrive_by" | "depart" | null }

export interface AskModelAnswer {
  intent: AskIntent;
  matching_rides?: string[];
  date?: string | null;
  /** siddur_question: the last day of the range (null: one day, or none said). */
  date_to?: string | null;
  time_mode?: "depart" | "arrive_by" | null;
  time?: string | null;
  return_time?: string | null;
  /** REQ item 258 (owner 2026-12-05): "leave" = return_time is when they leave the place (the form's "יציאה משם"). */
  return_time_mode?: "back" | "leave" | null;
  trip_type?: "round_trip" | "one_way" | "drop_off" | null;
  destination?: AskPlaceRef | null;
  origin?: AskPlaceRef | null;
  stops?: AskStop[];
  people?: string[];
  remove_people?: string[];
  extra_adults?: number | null;
  needs?: ("large_trunk" | "tow_hitch")[];
  start_shift_minutes?: number | null;
  end_shift_minutes?: number | null;
  duration_minutes?: number | null;
  /** The member goes shopping: the app's estimated return allows a shopping stop (owner 2026-11-20). */
  errand?: "shopping" | null;
  flex?: AskFlex | null;
  window?: AskWindow | null;
  /** REQ item 258 (owner 2026-12-05, chat = form): the rest of the form's fields. */
  return_date?: string | null;
  ride_type?: string | null;
  child_seats?: number | null;
  boosters?: number | null;
  car?: string | null;
  repeat_weeks?: number | null;
  fallback?: AskFallback | null;
  riders?: AskRiderPart[];
  for_person?: string | null;
  guests?: string[];
  keep_car?: boolean | null;
  /** edit_request: who drives from now on — a name, or "me" (the form's "מי נוהג/ת?"). */
  driver?: string | null;
  /** The words everyone on the ride sees (the form's "תיאור הנסיעה"); never the note to the Sadran. */
  ride_description?: string | null;
  ask?: AskQuestion | null;
}

export interface AskDraft extends Omit<AskModelAnswer, "matching_rides"> {
  target_ride: string | null;
  /** The rides a "which ride?" question offers (empty unless asked); for ride_info, the rides the question is about. */
  ride_choices: string[];
  /** What our checks dropped or decided (date_dropped, place_unlisted, time_dropped, ride_unknown, ride_ambiguous, kept_previous, intent_kept). */
  flags: string[];
}

const SCALARS = ["date", "date_to", "time_mode", "time", "return_time", "trip_type", "destination", "origin", "extra_adults", "errand", "flex", "window",
  "return_date", "ride_type", "child_seats", "boosters", "car", "repeat_weeks", "fallback", "for_person", "keep_car", "driver", "ride_description"] as const;
const LISTS = ["people", "remove_people", "stops", "needs", "riders", "guests"] as const;

/** A follow-up answer completed from the previous draft (same intent; an "unclear" answer keeps the draft's intent). */
function withPrevious(answer: AskModelAnswer, previous: AskDraft | null | undefined, flags: string[]): AskModelAnswer {
  if (!previous || previous.intent === "unclear") return answer;
  const merged: AskModelAnswer = { ...answer };
  if (merged.intent === "unclear") { merged.intent = previous.intent; flags.push("intent_kept"); }
  if (merged.intent !== previous.intent) return merged;
  let kept = false;
  for (const key of SCALARS) {
    if ((merged[key] ?? null) === null && (previous[key] ?? null) !== null) {
      if (key === "return_time" && merged.trip_type === "one_way") continue;
      (merged as unknown as Record<string, unknown>)[key] = previous[key];
      kept = true;
    }
  }
  // how the return hour reads goes with the hour: a new hour without "leave" is a back-home hour
  if ((answer.return_time ?? null) !== null) merged.return_time_mode = answer.return_time_mode ?? null;
  else if ((merged.return_time_mode ?? null) === null && previous.return_time_mode) merged.return_time_mode = previous.return_time_mode;
  for (const key of LISTS) {
    if (!(merged[key]?.length) && previous[key]?.length) { (merged as unknown as Record<string, unknown>)[key] = previous[key]; kept = true; }
  }
  if (!(merged.matching_rides?.length) && previous.target_ride) { merged.matching_rides = [previous.target_ride]; kept = true; }
  if (kept) flags.push("kept_previous");
  return merged;
}

const TIME_RE = /^([01]\d|2[0-3]):[0-5]\d$/;

function toMinutes(time: string): number {
  const [h = 0, m = 0] = time.split(":").map(Number);
  return h * 60 + m;
}
function fromMinutes(total: number): string | null {
  if (total < 0 || total >= 24 * 60) return null;
  return `${String(Math.floor(total / 60)).padStart(2, "0")}:${String(total % 60).padStart(2, "0")}`;
}
const validTime = (t: string | null | undefined) => (t && TIME_RE.test(t) ? t : null);

/** The form's flexibility grid (minutes); more than two hours is capped there (the form has nothing in between). */
const FLEX_GRID = [0, 15, 30, 60, 120] as const;
function snapFlex(minutes: number | null | undefined, flags: string[]): number {
  const m = Math.abs(Math.round(minutes ?? 0));
  if (m > 120) { flags.push("flex_capped"); return 120; }
  return FLEX_GRID.find((g) => g >= m) ?? 120;
}
function checkFlex(flex: AskFlex | null | undefined, flags: string[]): AskFlex | null {
  if (!flex) return null;
  const leg = flex.leg === "out" || flex.leg === "return" ? flex.leg : "both";
  if (flex.all_day) return { leg, early_minutes: null, late_minutes: null, all_day: true };
  return { leg, early_minutes: snapFlex(flex.early_minutes, flags), late_minutes: snapFlex(flex.late_minutes, flags), all_day: false };
}
const quarter = (t: string, mode: "up" | "down") => {
  const m = toMinutes(t);
  return fromMinutes(mode === "up" ? Math.ceil(m / 15) * 15 : Math.floor(m / 15) * 15);
};
function checkWindow(window: AskWindow | null | undefined, flags: string[]): AskWindow | null {
  if (!window) return null;
  const start = validTime(window.start) && quarter(window.start, "down");
  const end = validTime(window.end) && quarter(window.end, "up");
  if (!start || !end || end <= start) { flags.push("window_dropped"); return null; }
  // hours longer than the window are kept as said: the form shows "too short" to the member
  return { hours: window.hours && window.hours > 0 ? Math.min(12, Math.ceil(window.hours)) : null, start, end };
}

const count = (n: number | null | undefined) => (n && n > 0 ? Math.min(8, Math.round(n)) : null);
const words = (s: string | null | undefined) => (s ?? "").trim() || null;

function checkFallback(fallback: AskFallback | null | undefined, names: Set<string>, flags: string[]): AskFallback | null {
  if (!fallback || (fallback.kind !== "manage" && fallback.kind !== "alternative")) return null;
  if (fallback.kind === "manage") return { kind: "manage", place: null, arrive_by: null, pickup_at: null, pickup_place: null };
  const times = [fallback.arrive_by, fallback.pickup_at].filter(Boolean);
  if (times.some((t) => !validTime(t))) flags.push("time_dropped");
  return {
    kind: "alternative",
    place: checkPlace(fallback.place, names),
    arrive_by: validTime(fallback.arrive_by),
    pickup_at: validTime(fallback.pickup_at),
    pickup_place: fallback.pickup_at ? checkPlace(fallback.pickup_place, names) : null,
  };
}

function checkPlace(ref: AskPlaceRef | null | undefined, names: Set<string>): AskPlaceRef | null {
  if (!ref || !(ref.text ?? "").trim()) return ref?.list_name && names.has(ref.list_name) ? { text: ref.list_name, list_name: ref.list_name } : null;
  return { text: ref.text.trim(), list_name: ref.list_name && names.has(ref.list_name) ? ref.list_name : null };
}

export function normalizeAnswer(modelAnswer: AskModelAnswer, context: AskContext, previous?: AskDraft | null): AskDraft {
  const flags: string[] = [];
  const answer = withPrevious(modelAnswer, previous, flags);
  const names = new Set(context.places.flatMap((p) => [p.name]));
  const dates = new Set(context.calendar.map((d) => d.date));
  const today = context.now.split("T")[0];
  const rides = new Map(context.my_rides.map((r) => [r.ref, r]));
  const rideTypes = new Set(context.ride_types ?? []);
  const cars = new Set(context.cars ?? []);

  const { matching_rides: matching = [], ...rest } = answer;
  delete (rest as Partial<AskDraft>).target_ride;
  delete (rest as Partial<AskDraft>).ride_choices;
  delete (rest as Partial<AskDraft>).flags;
  if ((answer.date && !dates.has(answer.date)) || (answer.date_to && !dates.has(answer.date_to))) flags.push("date_dropped");
  if ((answer.time && !validTime(answer.time)) || (answer.return_time && !validTime(answer.return_time))) flags.push("time_dropped");
  const listed = [answer.destination, answer.origin, ...(answer.stops ?? [])];
  if (listed.some((p) => p?.list_name && !names.has(p.list_name))) flags.push("place_unlisted");
  if (answer.ride_type && !(context.ride_types ?? []).includes(answer.ride_type)) flags.push("ride_type_unlisted");
  if (answer.car && !(context.cars ?? []).includes(answer.car)) flags.push("car_unlisted");
  if (answer.return_date && !dates.has(answer.return_date)) flags.push("date_dropped");
  const draft: AskDraft = {
    ...rest,
    date: answer.date && dates.has(answer.date) ? answer.date : null,
    date_to: answer.date_to && dates.has(answer.date_to) ? answer.date_to : null,
    time: validTime(answer.time),
    return_time: validTime(answer.return_time),
    return_time_mode: validTime(answer.return_time) && answer.return_time_mode === "leave" ? "leave" : null,
    destination: checkPlace(answer.destination, names),
    origin: checkPlace(answer.origin, names),
    stops: (answer.stops ?? []).filter((s) => (s.text ?? "").trim()).map((s) => ({
      leg: s.leg, text: s.text, list_name: s.list_name && names.has(s.list_name) ? s.list_name : null,
      time: validTime(s.time), time_mode: validTime(s.time) ? (s.time_mode === "depart" ? "depart" : "arrive_by") : null,
    })),
    people: answer.people ?? [],
    remove_people: answer.remove_people ?? [],
    needs: answer.needs ?? [],
    errand: answer.errand === "shopping" ? "shopping" : null,
    flex: checkFlex(answer.flex, flags),
    window: checkWindow(answer.window, flags),
    return_date: answer.return_date && dates.has(answer.return_date) ? answer.return_date : null,
    ride_type: answer.ride_type && rideTypes.has(answer.ride_type) ? answer.ride_type : null,
    child_seats: count(answer.child_seats),
    boosters: count(answer.boosters),
    car: answer.car && cars.has(answer.car) ? answer.car : null,
    repeat_weeks: answer.repeat_weeks && answer.repeat_weeks >= 1 ? Math.min(8, Math.round(answer.repeat_weeks)) : null,
    fallback: checkFallback(answer.fallback, names, flags),
    riders: (answer.riders ?? []).filter((r) => words(r.name) && (r.leg === "out" || r.leg === "return"))
      .map((r) => ({ name: r.name.trim(), leg: r.leg, board_at: words(r.board_at), alight_at: words(r.alight_at) })),
    for_person: words(answer.for_person),
    guests: (answer.guests ?? []).map((g) => g.trim()).filter(Boolean),
    keep_car: answer.keep_car === true ? true : null,
    driver: words(answer.driver),
    ride_description: words(answer.ride_description)?.slice(0, 1000) ?? null,
    ask: answer.ask === "what_flex" ? null : answer.ask ?? null,
    target_ride: null,
    ride_choices: [],
    flags,
  };

  if (answer.intent === "edit_request" || answer.intent === "cancel_request") {
    const known = [...new Set(matching)].filter((ref) => rides.has(ref));
    if (known.length < new Set(matching).size) flags.push("ride_unknown");
    if (known.length > 1) flags.push("ride_ambiguous");
    if (known.length === 1) {
      draft.target_ride = known[0] ?? null;
      if (draft.ask === "which_ride") draft.ask = null;
    } else {
      draft.ride_choices = known.length > 1 ? known : context.my_rides.map((r) => r.ref);
      draft.ask = "which_ride";
    }
    const ride = draft.target_ride ? rides.get(draft.target_ride)! : null;
    if (ride && answer.intent === "edit_request") {
      if (!draft.time && answer.start_shift_minutes) draft.time = fromMinutes(toMinutes(ride.start) + answer.start_shift_minutes);
      if (!draft.return_time && answer.end_shift_minutes && ride.end) draft.return_time = fromMinutes(toMinutes(ride.end) + answer.end_shift_minutes);
      if (draft.ask === "what_time" && (draft.time || draft.return_time)) draft.ask = null;
    }
  }

  if (answer.intent === "find_ride" && !draft.date) draft.date = today;

  // A question about my own rides changes nothing: the app shows the rides it is about (known ones only), never asks.
  if (answer.intent === "ride_info") {
    const known = [...new Set(matching)].filter((ref) => rides.has(ref));
    if (known.length < new Set(matching).size) flags.push("ride_unknown");
    draft.ride_choices = known;
    draft.ask = null;
  }

  // A question about the siddur changes nothing and asks nothing: the app searches the published days with these filters.
  if (answer.intent === "siddur_question") {
    if (draft.date_to && !draft.date) draft.date = today;
    if (draft.date && draft.date_to && draft.date_to < draft.date) { draft.date_to = null; flags.push("date_dropped"); }
    if (draft.date_to === draft.date) draft.date_to = null;
    draft.ask = null;
  } else {
    draft.date_to = null;
  }

  // Flexibility, a window and the rest of the form's fields belong to a request (new or edited); the form's own rules:
  // a window and keeping the car are for a one-day round trip, several days for a round trip, plan B never for a הקפצה,
  // a repeat and filing for someone else for a new request only.
  if (answer.intent !== "new_request" && answer.intent !== "edit_request") {
    Object.assign(draft, { flex: null, window: null, return_date: null, ride_type: null, child_seats: null, boosters: null, car: null,
      repeat_weeks: null, fallback: null, riders: [], for_person: null, guests: [], keep_car: null, ride_description: null });
  }
  if (answer.intent !== "new_request") { draft.repeat_weeks = null; draft.for_person = null; }
  if (answer.intent !== "edit_request") draft.driver = null;
  const roundTrip = !draft.trip_type || draft.trip_type === "round_trip";
  if (draft.return_date && (!roundTrip || !draft.date || draft.return_date <= draft.date)) { draft.return_date = null; flags.push("return_date_dropped"); }
  if (draft.return_date) { draft.keep_car = null; if (draft.window) { draft.window = null; flags.push("window_dropped"); } }
  if (draft.keep_car && !roundTrip) draft.keep_car = null;
  if (draft.fallback && draft.trip_type === "drop_off") { draft.fallback = null; flags.push("fallback_dropped"); }
  // A one-leg rider of a new request is on the request too (the model sometimes names them only in riders).
  if (answer.intent === "new_request") {
    const known = new Set([...(draft.people ?? []), ...(draft.guests ?? [])]);
    draft.people = [...(draft.people ?? []), ...[...new Set((draft.riders ?? []).map((r) => r.name))].filter((n) => !known.has(n))];
  }
  if (draft.trip_type === "one_way" || (draft.trip_type === "drop_off" && !draft.return_time)) draft.riders = (draft.riders ?? []).filter((r) => r.leg === "out");
  if (draft.window && draft.trip_type && draft.trip_type !== "round_trip") { draft.window = null; flags.push("window_dropped"); }
  if (draft.window) {
    if (!draft.window.hours && answer.duration_minutes && answer.duration_minutes > 0) {
      draft.window.hours = Math.min(12, Math.ceil(answer.duration_minutes / 60));
    }
    draft.time = null;
    draft.return_time = null;
    draft.return_time_mode = null;
    draft.time_mode = null;
    draft.flex = null;
  }

  if (answer.intent === "new_request") {
    if (draft.time && !draft.return_time && answer.duration_minutes && answer.duration_minutes > 0 && draft.time_mode !== "arrive_by") {
      draft.return_time = fromMinutes(toMinutes(draft.time) + answer.duration_minutes);
    }
    // the model must not invent a day: an unchecked or missing date is asked for
    if (!draft.date) draft.ask = draft.ask ?? "what_day";
    else if (!draft.destination) draft.ask = draft.ask === "what_day" ? "what_place" : draft.ask ?? "what_place";
    else if (!draft.time && !draft.window) draft.ask = draft.ask ?? "what_time";
    else if (draft.window && draft.ask === "what_time") draft.ask = null;
  }

  return draft;
}
