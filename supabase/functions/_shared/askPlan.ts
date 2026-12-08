/**
 * AI2 (REQ item 287): changes in words on the Sadran's board — the week the model sees, the fixed list of steps it may
 * answer with, the prompt, and our checks on its answer. Pure (web-standard Intl only): shared by the `ask` edge
 * function, Vitest and `scripts/ai-eval/plan/` (Node type stripping).
 *
 * Ids never reach the model: rides are r1…, cars c1…, people p1…, requests q1… (`refs` maps them back). The model
 * names refs only; a step with an unknown ref is dropped with a flag. Swaps and merges come first (owner 2026-12-08):
 * the prompt says so and `normalizePlan` turns two moves that exchange two cars' only rides of a day into one swap.
 */
import { jerusalemWallClock } from "./askContext.ts";

export const PLAN_PROMPT_VERSION = "ai2-2026-12-08.4";

// ---------------------------------------------------------------- the raw week (scripts/ai-eval/plan/context.sql)

export interface PlanRawWeek {
  home: string | null;
  days: { date: string; published: boolean }[];
  cars: {
    id: string; name: string; private: boolean; features: string[] | null; base: string | null; seats: number | null;
    /** `ask_plan_context` only: the car's garage / maintenance times this week. */
    unavailable?: { starts_at: string; ends_at: string }[] | null;
  }[];
  members: { id: string; name: string; drives: boolean }[];
  rides: {
    id: string; car_id: string | null; starts_at: string; ends_at: string; status: string; driver_id: string | null;
    needs_driver: boolean; is_chauffeur: boolean; auto_relocation: boolean; origin: string | null; destination: string | null;
    series_index: number | null; series_count: number | null; route: string[] | null;
    people: { person_id: string | null; name: string; source: string; leg: string; request_id: string | null }[] | null;
    requests: { request_id: string; requester_id: string; role: string; trip_type: string; status: string }[] | null;
  }[] | null;
  waiting: {
    id: string; requester_id: string; status: string; depart_at: string | null; return_at: string | null; trip_type: string;
    origin: string | null; destination: string | null;
    /** `ask_plan_context` (AI3) only: the request's size, needs and flexibility. */
    adults?: number; luggage?: boolean; tow?: boolean; companions?: string[] | null; placed_legs?: string[] | null;
    flex_minutes?: { leave_earlier: number; leave_later: number; back_earlier: number; back_later: number };
  }[] | null;
  /** `ask_plan_context` only (AI3): the department's last weeks — a hint, never shown. */
  history?: {
    weeks: number;
    people: { id: string; requests: number; cancelled: number; cancelled_last_day: number; changes_accepted: number; changes_declined: number }[];
    places: { place: string; requests: number; cancelled: number }[];
  } | null;
  /** `ask_plan_context` only. */
  settings?: { turnaround_minutes: number | null; detour_limit_minutes: number | null } | null;
}

// ---------------------------------------------------------------- what the model sees

export interface PlanContextRide {
  ref: string; day: string; start: string; end: string; car: string | null; driver: string | null; needs_driver: boolean;
  places: string[]; requests: { ref: string; requester: string; role: "own" | "guest"; trip_type: string }[];
  people: { person: string | null; name: string; leg: string }[];
  kind?: "car_move" | "time_hold"; published: boolean; series?: string;
}
export interface PlanContext {
  now: string;
  week: { day: string; date: string; weekday: string; published: boolean }[];
  home: string | null;
  cars: {
    ref: string; name: string; seats: number | null; big_trunk: boolean; private: boolean; parked_at: string | null;
    /** not usable (garage / maintenance): day + hours */
    unavailable?: { day: string; start: string; end: string }[];
  }[];
  people: { ref: string; name: string; drives: boolean }[];
  rides: PlanContextRide[];
  waiting: {
    ref: string; requester: string; day: string; start: string | null; end: string | null; from: string | null; to: string | null; trip_type: string;
    adults?: number; luggage?: boolean; tow?: boolean; with?: string[];
    /** a הקפצה waiting for one leg only: the leg that still has no car */
    missing?: "out" | "return";
    /** minutes the member may leave / be back earlier or later (1440 = any time that day) */
    flex?: { leave_earlier: number; leave_later: number; back_earlier: number; back_later: number };
  }[];
  rules?: { turnaround_minutes: number | null; detour_limit_minutes: number | null };
}
export interface PlanRefs { rides: Record<string, string>; cars: Record<string, string>; people: Record<string, string>; requests: Record<string, string> }

const WEEKDAYS = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];

/** Collapse consecutive duplicates ("תל אביב", "תל אביב" → one). */
function dedupeRun(names: readonly string[]): string[] {
  return names.filter((name, i) => name !== names[i - 1]);
}

export function buildPlanContext(raw: PlanRawWeek, now: Date): { context: PlanContext; refs: PlanRefs } {
  const refs: PlanRefs = { rides: {}, cars: {}, people: {}, requests: {} };
  const carRef = new Map<string, string>();
  const personRef = new Map<string, string>();
  const requestRef = new Map<string, string>();
  const publishedDay = new Map(raw.days.map((d) => [d.date, d.published]));
  const weekdayIndex = new Map(raw.days.map((d, i) => [d.date, i]));
  const dayKey = (date: string) => `d${weekdayIndex.get(date) ?? "?"}`;
  const cars = raw.cars.map((car, i) => {
    const ref = `c${i + 1}`;
    carRef.set(car.id, ref);
    refs.cars[ref] = car.id;
    const unavailable = (car.unavailable ?? []).map((b) => {
      const start = jerusalemWallClock(new Date(b.starts_at));
      const end = jerusalemWallClock(new Date(b.ends_at));
      return { day: dayKey(start.date), start: start.time, end: end.date === start.date ? end.time : "23:59" };
    });
    return {
      ref, name: car.name, seats: car.seats, big_trunk: (car.features ?? []).includes("large_trunk"), private: car.private, parked_at: car.base,
      ...(unavailable.length ? { unavailable } : {}),
    };
  });
  const people = raw.members.map((m, i) => {
    const ref = `p${i + 1}`;
    personRef.set(m.id, ref);
    refs.people[ref] = m.id;
    return { ref, name: m.name, drives: m.drives };
  });
  const reqRef = (id: string) => {
    let ref = requestRef.get(id);
    if (!ref) {
      ref = `q${requestRef.size + 1}`;
      requestRef.set(id, ref);
      refs.requests[ref] = id;
    }
    return ref;
  };
  const rides: PlanContextRide[] = (raw.rides ?? []).map((ride, i) => {
    const ref = `r${i + 1}`;
    refs.rides[ref] = ride.id;
    const start = jerusalemWallClock(new Date(ride.starts_at));
    const end = jerusalemWallClock(new Date(ride.ends_at));
    const requests = (ride.requests ?? []).map((q) => ({
      ref: reqRef(q.request_id), requester: personRef.get(q.requester_id) ?? "?", role: q.status === "merged" ? "guest" as const : "own" as const, trip_type: q.trip_type,
    }));
    const seen = new Set<string>();
    const ridePeople = (ride.people ?? []).flatMap((p) => {
      const key = `${p.person_id ?? p.name}`;
      if (seen.has(key)) return [];
      seen.add(key);
      return [{ person: p.person_id ? personRef.get(p.person_id) ?? null : null, name: p.name, leg: p.leg }];
    });
    const out: PlanContextRide = {
      ref, day: dayKey(start.date), start: start.time, end: end.date === start.date ? end.time : `${dayKey(end.date)} ${end.time}`,
      car: ride.car_id ? carRef.get(ride.car_id) ?? null : null,
      driver: ride.driver_id ? personRef.get(ride.driver_id) ?? null : null, needs_driver: ride.needs_driver,
      places: dedupeRun(ride.route?.length ? ride.route : [ride.origin ?? "", ride.destination ?? ""].filter(Boolean)),
      requests, people: ridePeople, published: publishedDay.get(start.date) ?? false,
    };
    if (ride.auto_relocation) out.kind = "car_move";
    else if (!requests.length) out.kind = "time_hold";
    if (ride.series_count) out.series = `${ride.series_index}/${ride.series_count}`;
    return out;
  });
  const waiting = (raw.waiting ?? []).map((q) => {
    const start = q.depart_at ? jerusalemWallClock(new Date(q.depart_at)) : null;
    const end = q.return_at ? jerusalemWallClock(new Date(q.return_at)) : null;
    const companions = (q.companions ?? []).map((id) => personRef.get(id)).filter((ref): ref is string => !!ref);
    return {
      ref: reqRef(q.id), requester: personRef.get(q.requester_id) ?? "?", day: dayKey((start ?? end)?.date ?? ""),
      start: start?.time ?? null, end: end?.time ?? null, from: q.origin, to: q.destination, trip_type: q.trip_type,
      ...(q.adults !== undefined ? { adults: q.adults } : {}),
      ...(q.luggage ? { luggage: true } : {}),
      ...(q.tow ? { tow: true } : {}),
      ...(companions.length ? { with: companions } : {}),
      ...(q.flex_minutes ? { flex: q.flex_minutes } : {}),
      ...(q.placed_legs?.length === 1 ? { missing: q.placed_legs[0] === "out" ? "return" as const : "out" as const } : {}),
    };
  });
  const wall = jerusalemWallClock(now);
  return {
    context: {
      now: `${wall.date}T${wall.time}`,
      week: raw.days.map((d, i) => ({ day: `d${i}`, date: d.date, weekday: WEEKDAYS[i] ?? "", published: d.published })),
      home: raw.home, cars, people, rides, waiting,
      ...(raw.settings ? { rules: { turnaround_minutes: raw.settings.turnaround_minutes, detour_limit_minutes: raw.settings.detour_limit_minutes } } : {}),
    },
    refs,
  };
}

// ---------------------------------------------------------------- the steps

export type PlanLegs = "both" | "out" | "return";
export type PlanStep =
  | { op: "swap_cars"; day: string; car_a: string; car_b: string; from?: string | null; until?: string | null }
  | { op: "merge"; request: string; into: string; legs: PlanLegs }
  | { op: "unmerge"; request: string; ride: string }
  | { op: "move_ride"; ride: string; car?: string | null; start?: string | null; end?: string | null }
  | { op: "edit_request"; request: string; start?: string | null; end?: string | null; trip_type?: "round_trip" | "one_way" | "drop_off" | null }
  | { op: "add_people"; ride: string; people: string[]; legs?: PlanLegs | null }
  | { op: "remove_person"; ride: string; person: string }
  | { op: "set_driver"; ride: string; person: string }
  | { op: "place_waiting"; request: string; car: string; start?: string | null; end?: string | null }
  | { op: "car_move"; car: string; day: string; at: string; to: string };
export type PlanOp = PlanStep["op"];
export const PLAN_OPS: readonly PlanOp[] = ["swap_cars", "merge", "unmerge", "move_ride", "edit_request", "add_people", "remove_person", "set_driver", "place_waiting", "car_move"];

export interface PlanAnswer {
  intent: "plan" | "unclear";
  steps: PlanStep[];
  /** One line the app may show when the intent is unclear or a step was impossible to express (never shown as a fact). */
  note?: string | null;
}

// ---------------------------------------------------------------- the prompt

const RULES = `You plan changes to one week of a car-sharing schedule (the weekly "siddur") of a kibbutz, for its coordinator (the Sadran).
The coordinator writes in Hebrew what to change. Answer ONLY with one JSON object, exactly this shape:
{"intent":"plan","steps":[{"op":"swap_cars","day":"d1","car_a":"c2","car_b":"c5"},{"op":"add_people","ride":"r7","people":["p3"]}],"note":null}
Each step is an object whose "op" field is one of the step names below, with that step's fields next to it.
When you cannot make a plan: {"intent":"unclear","steps":[],"note":"<a short question in Hebrew>"}.

The week is in CONTEXT: days d0 (Sunday)…d6, cars c1…, people p1…, rides r1…, requests q1… (a ride carries the requests
it serves: role "own" = the ride is theirs, "guest" = merged into someone else's ride), and waiting requests (no car yet).
Name things ONLY by these refs. Never invent a ref. Times are "HH:MM" on the 15-minute grid, Israel time.

Steps (use only these):
- swap_cars {day, car_a, car_b, from?, until?}: every ride of car_a that day moves to car_b and every ride of car_b to car_a.
  "from" / "until" = only the rides starting at/after "from" and before "until" (use them when only some of the day's rides change car).
- merge {request, into, legs}: the request rides in ride "into" as a passenger. legs: both | out | return. Only the legs
  merged leave its own ride (a ride left with nothing to serve goes away; a one-leg merge keeps the other leg's ride).
- unmerge {request, ride}: a guest request leaves the merged ride and gets its own place again.
- move_ride {ride, car?, start?, end?}: move a ride to another car and/or other hours (omit what does not change).
- edit_request {request, start?, end?, trip_type?}: change what the member asked (hours / trip type round_trip|one_way|drop_off).
- add_people {ride, people[], legs?}: add department members to a ride.
- remove_person {ride, person}: take a person (not the driver) off a ride.
- set_driver {ride, person}: who drives the ride.
- place_waiting {request, car, start?, end?}: put a waiting request on a car.
- car_move {car, day, at, to}: drive a car to another place (to = a place name) at that hour.

Prefer the clearest step (the coordinator decided this):
- Exchanging the cars of rides on one day = ONE swap_cars, never two move_ride steps.
- Putting someone into another ride = merge (when they have a request) — never remove + add + move.
- Keep the plan minimal: only what was asked, nothing "nice to have"; never move rides that were not mentioned.
- A ride is identified by its people, car, day, hours and places ("Dana's ride on Monday", "the 8:00 ride in the Corolla").
  If the text fits more than one ride, or names something not in the week, answer intent "unclear" with a short Hebrew
  note asking which one — never guess.
- Days: the Hebrew weekday names (Sunday … Saturday, also their letters) are the "weekday" of CONTEXT.week — d0 is Sunday;
  "today" / "tomorrow" are counted from "now".
- Steps run in order; a later step may refer to the result of an earlier one (the same refs stay valid).`;

/** The plan's JSON schema (Gemini `responseSchema` style: no unions — every step is one object with optional fields). */
export const PLAN_RESPONSE_SCHEMA = {
  type: "object",
  properties: {
    intent: { type: "string", enum: ["plan", "unclear"] },
    steps: {
      type: "array",
      items: {
        type: "object",
        properties: {
          op: { type: "string", enum: [...PLAN_OPS] },
          day: { type: "string", nullable: true }, car_a: { type: "string", nullable: true }, car_b: { type: "string", nullable: true },
          from: { type: "string", nullable: true }, until: { type: "string", nullable: true }, request: { type: "string", nullable: true }, into: { type: "string", nullable: true },
          legs: { type: "string", enum: ["both", "out", "return"], nullable: true }, ride: { type: "string", nullable: true },
          car: { type: "string", nullable: true }, start: { type: "string", nullable: true }, end: { type: "string", nullable: true },
          trip_type: { type: "string", enum: ["round_trip", "one_way", "drop_off"], nullable: true },
          people: { type: "array", items: { type: "string" }, nullable: true }, person: { type: "string", nullable: true },
          at: { type: "string", nullable: true }, to: { type: "string", nullable: true },
        },
        required: ["op"],
      },
    },
    note: { type: "string", nullable: true },
  },
  required: ["intent", "steps"],
} as const;

/** The whole prompt as text (an outside model, an agent, or the JSON copy/paste test path). */
export function planPromptText(context: PlanContext, messages: readonly string[]): string {
  return `${RULES}\n\nCONTEXT:\n${JSON.stringify(context)}\n\nCOORDINATOR:\n${messages.map((m) => `- ${m}`).join("\n")}\n\nJSON:`;
}

/** A Gemini `generateContent` body. */
export function buildPlanGenerateRequest(context: PlanContext, messages: readonly string[]) {
  return {
    systemInstruction: { parts: [{ text: RULES }] },
    contents: [{ role: "user", parts: [{ text: `CONTEXT:\n${JSON.stringify(context)}\n\nCOORDINATOR:\n${messages.map((m) => `- ${m}`).join("\n")}` }] }],
    generationConfig: { responseMimeType: "application/json", responseSchema: PLAN_RESPONSE_SCHEMA, temperature: 0 },
  };
}

// ---------------------------------------------------------------- our checks

const TIME = /^([01]\d|2[0-3]):(00|15|30|45)$/;
const LEGS = new Set(["both", "out", "return"]);
const TRIP_TYPES = new Set(["round_trip", "one_way", "drop_off"]);

/** Parse a model / pasted answer (a JSON string, or JSON wrapped in prose or a code fence). */
export function parsePlanAnswer(text: string): unknown {
  const fenced = text.match(/```(?:json)?\s*([\s\S]*?)```/);
  const body = fenced?.[1] ?? text;
  const start = body.indexOf("{");
  const end = body.lastIndexOf("}");
  if (start < 0 || end <= start) throw new Error("no_json");
  const json = body.slice(start, end + 1);
  // Answers pasted from a chat app arrive with markdown escapes (`\[`, `\_`), invisible characters or typographic
  // quotes; each repair is tried only when the plain text does not parse.
  const repairs: ((t: string) => string)[] = [
    (t) => t,
    (t) => t.replace(/\\([^"\\/bfnrtu])/g, "$1"),
    (t) => t.replace(/[\u200b-\u200f\u202a-\u202e\u2066-\u2069\ufeff]/g, "").replace(/\u00a0/g, " "),
    (t) => t.replace(/[\u201c\u201d\u201e\u05f4]/g, '"'),
  ];
  let current = json;
  let lastError: unknown = null;
  for (const repair of repairs) {
    current = repair(current);
    try { return JSON.parse(current); } catch (error) { lastError = error; }
  }
  throw lastError;
}

/**
 * The answer as the app will use it: only known ops and refs, times on the grid, swaps instead of exchanged moves.
 * `flags`: what was dropped or rewritten (`unknown_op`, `unknown_ref:<op>`, `bad_time:<op>`, `swap_rewrite`, `not_a_plan`).
 */
export function normalizePlan(answer: unknown, context: PlanContext): { plan: PlanAnswer; flags: string[] } {
  const flags: string[] = [];
  const a = (answer && typeof answer === "object" ? answer : {}) as { intent?: unknown; steps?: unknown; note?: unknown };
  const note = typeof a.note === "string" && a.note.trim() ? a.note.trim() : null;
  if (a.intent !== "plan") return { plan: { intent: "unclear", steps: [], note }, flags: a.intent === "unclear" ? [] : ["not_a_plan"] };
  const rides = new Set(context.rides.map((r) => r.ref));
  const cars = new Set(context.cars.map((c) => c.ref));
  const people = new Set(context.people.map((p) => p.ref));
  const requests = new Set([...context.rides.flatMap((r) => r.requests.map((q) => q.ref)), ...context.waiting.map((q) => q.ref)]);
  const days = new Set(context.week.map((d) => d.day));
  const optTime = (v: unknown) => (v == null || v === "" ? null : typeof v === "string" && TIME.test(v) ? v : undefined);
  const steps: PlanStep[] = [];
  for (const raw of Array.isArray(a.steps) ? a.steps : []) {
    const s = (raw && typeof raw === "object" ? raw : {}) as Record<string, unknown>;
    const op = s.op as PlanOp;
    const str = (k: string) => (typeof s[k] === "string" ? (s[k] as string) : null);
    const bad = (why: string) => flags.push(`${why}:${op}`);
    switch (op) {
      case "swap_cars": {
        const from = optTime(s.from);
        const until = optTime(s.until);
        if (!days.has(str("day") ?? "") || !cars.has(str("car_a") ?? "") || !cars.has(str("car_b") ?? "") || s.car_a === s.car_b) { bad("unknown_ref"); continue; }
        if (from === undefined || until === undefined) { bad("bad_time"); continue; }
        steps.push({ op, day: str("day")!, car_a: str("car_a")!, car_b: str("car_b")!, ...(from ? { from } : {}), ...(until ? { until } : {}) });
        break;
      }
      case "merge": {
        if (!requests.has(str("request") ?? "") || !rides.has(str("into") ?? "")) { bad("unknown_ref"); continue; }
        steps.push({ op, request: str("request")!, into: str("into")!, legs: LEGS.has(str("legs") ?? "") ? (str("legs") as PlanLegs) : "both" });
        break;
      }
      case "unmerge":
        if (!requests.has(str("request") ?? "") || !rides.has(str("ride") ?? "")) { bad("unknown_ref"); continue; }
        steps.push({ op, request: str("request")!, ride: str("ride")! });
        break;
      case "move_ride": {
        const car = str("car");
        const start = optTime(s.start);
        const end = optTime(s.end);
        if (!rides.has(str("ride") ?? "") || (car !== null && !cars.has(car))) { bad("unknown_ref"); continue; }
        if (start === undefined || end === undefined) { bad("bad_time"); continue; }
        if (!car && !start && !end) { bad("empty"); continue; }
        steps.push({ op, ride: str("ride")!, ...(car ? { car } : {}), ...(start ? { start } : {}), ...(end ? { end } : {}) });
        break;
      }
      case "edit_request": {
        const start = optTime(s.start);
        const end = optTime(s.end);
        const tripType = str("trip_type");
        if (!requests.has(str("request") ?? "")) { bad("unknown_ref"); continue; }
        if (start === undefined || end === undefined) { bad("bad_time"); continue; }
        if (tripType && !TRIP_TYPES.has(tripType)) { bad("bad_value"); continue; }
        if (!start && !end && !tripType) { bad("empty"); continue; }
        steps.push({ op, request: str("request")!, ...(start ? { start } : {}), ...(end ? { end } : {}), ...(tripType ? { trip_type: tripType as "round_trip" } : {}) });
        break;
      }
      case "add_people": {
        const list = Array.isArray(s.people) ? (s.people as unknown[]).filter((p): p is string => typeof p === "string") : [];
        if (!rides.has(str("ride") ?? "") || !list.length || list.some((p) => !people.has(p))) { bad("unknown_ref"); continue; }
        const legs = str("legs");
        steps.push({ op, ride: str("ride")!, people: [...new Set(list)], ...(legs && LEGS.has(legs) && legs !== "both" ? { legs: legs as PlanLegs } : {}) });
        break;
      }
      case "remove_person":
      case "set_driver":
        if (!rides.has(str("ride") ?? "") || !people.has(str("person") ?? "")) { bad("unknown_ref"); continue; }
        steps.push({ op, ride: str("ride")!, person: str("person")! });
        break;
      case "place_waiting": {
        const start = optTime(s.start);
        const end = optTime(s.end);
        if (!requests.has(str("request") ?? "") || !cars.has(str("car") ?? "")) { bad("unknown_ref"); continue; }
        if (start === undefined || end === undefined) { bad("bad_time"); continue; }
        steps.push({ op, request: str("request")!, car: str("car")!, ...(start ? { start } : {}), ...(end ? { end } : {}) });
        break;
      }
      case "car_move": {
        const at = optTime(s.at);
        if (!cars.has(str("car") ?? "") || !days.has(str("day") ?? "") || !str("to")) { bad("unknown_ref"); continue; }
        if (!at) { bad("bad_time"); continue; }
        steps.push({ op, car: str("car")!, day: str("day")!, at, to: str("to")! });
        break;
      }
      default:
        flags.push("unknown_op");
    }
  }
  const rewritten = rewriteExchangeAsSwap(steps, context);
  if (rewritten !== steps) flags.push("swap_rewrite");
  if (!rewritten.length) return { plan: { intent: "unclear", steps: [], note }, flags: [...flags, "no_steps"] };
  return { plan: { intent: "plan", steps: rewritten, note }, flags };
}

/**
 * The plan as the server runs it (`ask_plan_run`): refs → ids, days d0…d6 → dates. Everything else stays (times are
 * the wall clock of the ride's / request's day; the server converts them). Unknown refs never reach here — `normalizePlan`
 * dropped them.
 */
export function resolvePlanSteps(steps: readonly PlanStep[], refs: PlanRefs, context: PlanContext): Record<string, unknown>[] {
  const date = (day: string) => context.week.find((d) => d.day === day)?.date ?? day;
  return steps.map((s) => {
    switch (s.op) {
      case "swap_cars": return { ...s, day: date(s.day), car_a: refs.cars[s.car_a], car_b: refs.cars[s.car_b] };
      case "merge": return { ...s, request: refs.requests[s.request], into: refs.rides[s.into] };
      case "unmerge": return { ...s, request: refs.requests[s.request], ride: refs.rides[s.ride] };
      case "move_ride": return { ...s, ride: refs.rides[s.ride], ...(s.car ? { car: refs.cars[s.car] } : {}) };
      case "edit_request": return { ...s, request: refs.requests[s.request] };
      case "add_people": return { ...s, ride: refs.rides[s.ride], people: s.people.map((p) => refs.people[p]) };
      case "remove_person":
      case "set_driver": return { ...s, ride: refs.rides[s.ride], person: refs.people[s.person] };
      case "place_waiting": return { ...s, request: refs.requests[s.request], car: refs.cars[s.car] };
      case "car_move": return { ...s, car: refs.cars[s.car], day: date(s.day) };
    }
  });
}

/**
 * Two car-only `move_ride` steps that exchange car A and car B on one day, where those are the two cars' only rides that
 * day, are one `swap_cars` (owner 2026-12-08: the clearer intent). Anything else is left as it is.
 */
export function rewriteExchangeAsSwap(steps: PlanStep[], context: PlanContext): PlanStep[] {
  const byRef = new Map(context.rides.map((r) => [r.ref, r]));
  const out = [...steps];
  for (let i = 0; i < out.length; i++) {
    const a = out[i];
    if (a?.op !== "move_ride" || !a.car || a.start || a.end) continue;
    const ra = byRef.get(a.ride);
    if (!ra?.car) continue;
    for (let j = i + 1; j < out.length; j++) {
      const b = out[j];
      if (b?.op !== "move_ride" || !b.car || b.start || b.end) continue;
      const rb = byRef.get(b.ride);
      if (!rb?.car || rb.day !== ra.day || a.car !== rb.car || b.car !== ra.car) continue;
      const onCar = (car: string) => context.rides.filter((r) => r.day === ra.day && r.car === car && r.kind !== "time_hold").length;
      if (onCar(ra.car) !== 1 || onCar(rb.car) !== 1) continue;
      out.splice(j, 1);
      out[i] = { op: "swap_cars", day: ra.day, car_a: ra.car, car_b: rb.car };
      return out;
    }
  }
  return steps;
}
