/**
 * AI3 (REQ item 288): "how do we fix this?" for the Sadran — the model gets the week as the board shows it plus the
 * problem in the Sadran's words, and answers with 2–3 alternative fixes, each a plan of AI2's fixed steps with a short
 * idea in Hebrew (the model's own words, shown as its suggestion). Our code checks every alternative exactly as a plan
 * (`normalizePlan`), and the server's dry run (`ask_plan_run`) decides what is possible. Pure: shared by the board
 * (the JSON copy/paste path), Vitest and the eval scripts.
 */
import { normalizePlan, PLAN_RESPONSE_SCHEMA, type PlanAnswer, type PlanContext, type PlanRawWeek, type PlanRefs, type PlanStep } from "./askPlan.ts";

export const FIX_PROMPT_VERSION = "ai3-2026-12-08.3";

export const FIX_RULES = `You help the coordinator (the Sadran) of a kibbutz car-sharing schedule (the weekly "siddur") fix a problem in one week.
The coordinator describes the problem in Hebrew. Think it through carefully (who is waiting, which cars are free when and where
they stand, who can drive, people's flexibility), then answer ONLY with one JSON object, exactly this shape:
{"alternatives":[{"title":"<2-6 Hebrew words>","idea":"<1-3 short Hebrew sentences: what this fix does and its cost>","steps":[{"op":"place_waiting","request":"q4","car":"c2","start":"09:30"}]}],"note":null}
Give up to 3 alternatives, best first, and only alternatives that are REALLY different ideas (another car, a merge instead
of a new ride, another person driving, …). Two plans that differ only in an hour ("at 8:15" / "at 8:30"), or in the order
of the same steps, are ONE alternative — give it once. One good alternative is fine; fewer is better than near-copies.
Every alternative has at least one step; an idea you cannot write as steps is not an alternative. When nothing can fix it, or the problem is unclear: {"alternatives":[],"note":"<a short Hebrew explanation or question>"}.

The week is in CONTEXT: days d0 (Sunday)…d6, cars c1… (seats, big_trunk, private), people p1… (drives = may drive a car),
rides r1… (day, start/end "HH:MM", car, driver, places in order, requests it serves: role "own" = the ride is theirs, "guest" =
merged into it, people on it, published = the members already see that day), and waiting requests q… (no car yet: the day,
hours, from/to, trip_type, adults, luggage = needs a big trunk, with = companions, flex = minutes they may leave / be back
earlier or later, 1440 = any time that day; missing = the one leg of a drop_off still without a car). A car's "unavailable" = hours it is in the garage. rules: turnaround_minutes = the minimum gap between two rides on one car;
detour_limit_minutes = the most a merge may add to a ride's driving. Name things ONLY by these refs. Never invent a ref.
Times are "HH:MM" on the 15-minute grid, Israel time.

Steps (use only these; a step runs as the coordinator doing it by hand, so the app's own checks still apply):
- swap_cars {day, car_a, car_b, from?, until?}: every ride of car_a that day moves to car_b and every ride of car_b to car_a
  ("from" / "until" = only the rides starting at/after "from" and before "until").
- merge {request, into, legs}: the request rides in ride "into" as a passenger (legs: both | out | return). Only the legs merged
  leave its own ride; a ride left with nothing to serve goes away. The ride's driver keeps driving; the route grows by the detour.
- unmerge {request, ride}: a guest request leaves the merged ride.
- move_ride {ride, car?, start?, end?}: move a ride to another car and/or other hours (other hours need the member's consent).
- edit_request {request, start?, end?, trip_type?}: change what the member asked (hours; trip_type round_trip|one_way|drop_off).
- add_people {ride, people[], legs?}: add department members to a ride (they need no request).
- remove_person {ride, person}: take a person (not the driver) off a ride.
- set_driver {ride, person}: who drives the ride.
- place_waiting {request, car, start?, end?}: put a waiting request on a car (start/end only when other hours than asked);
  a request with "missing" has one leg on a car already - place_waiting places the missing leg.
- car_move {car, day, at, to}: drive a car to another place (to = a place name) at that hour.

What makes a good fix (the coordinator decided this):
- Serve the people who wait, without taking a car from anyone who has one, and touch as few people as possible.
- Hours inside a request's flex need nobody's consent; outside it the member must agree — say so in the idea.
- A car is used only where it stands; one car cannot hold two rides at once, and needs turnaround_minutes between rides.
- A car must have enough seats for everyone on the ride; luggage needs a big_trunk car; a ride needs a driver (drives = true).
- Prefer a merge into a ride going the same way at about the same time over a new ride; prefer one swap_cars over two moves.
- Avoid changing published days when an unpublished day could do; never cancel a ride.
- Each alternative is complete on its own (the coordinator picks one), with the fewest steps that fix the problem.

HISTORY (when given) is the department's last weeks: per person how many rides they asked for, how many they cancelled
(and how many within a day of leaving), how many change requests they accepted or declined; per place how many rides and
how many were cancelled. Use it ONLY to choose which changes hurt less: prefer touching rides of people who accept changes
or whose plans often change, and avoid touching rides that are almost never cancelled (fixed appointments, work). It is
private: NEVER mention it, quote it or hint at it in "title" or "idea" — explain an alternative only by what it changes.`;

export interface FixHistory {
  weeks: number;
  people: Record<string, { requests: number; cancelled: number; cancelled_last_day: number; changes_accepted: number; changes_declined: number }>;
  places: Record<string, { requests: number; cancelled: number }>;
}

/** The history hint in refs (people p…, places by name), only for people and places of this week. Never shown to anyone. */
export function fixHistory(raw: PlanRawWeek, refs: PlanRefs, context: PlanContext): FixHistory | null {
  if (!raw.history) return null;
  const refOf = new Map(Object.entries(refs.people).map(([ref, id]) => [id, ref]));
  const places = new Set([...context.rides.flatMap((r) => r.places), ...context.waiting.flatMap((q) => [q.from, q.to])].filter((p): p is string => !!p));
  const people: FixHistory["people"] = {};
  for (const p of raw.history.people) {
    const ref = refOf.get(p.id);
    if (ref) people[ref] = { requests: p.requests, cancelled: p.cancelled, cancelled_last_day: p.cancelled_last_day, changes_accepted: p.changes_accepted, changes_declined: p.changes_declined };
  }
  const byPlace: FixHistory["places"] = {};
  for (const p of raw.history.places) if (places.has(p.place)) byPlace[p.place] = { requests: p.requests, cancelled: p.cancelled };
  if (!Object.keys(people).length && !Object.keys(byPlace).length) return null;
  return { weeks: raw.history.weeks, people, places: byPlace };
}

/** The week, the private hint and the problem (the Gemini path sends the rules as its system instruction). */
export function fixUserText(context: PlanContext, problem: string, history?: FixHistory | null): string {
  const hint = history ? `\n\nHISTORY (private, never mention):\n${JSON.stringify(history)}` : "";
  return `CONTEXT:\n${JSON.stringify(context)}${hint}\n\nPROBLEM (the coordinator):\n${problem}\n\nJSON:`;
}

/** The whole AI3 prompt as text (the JSON copy/paste path: paste it to a reasoning model, paste its JSON back). */
export function fixPromptText(context: PlanContext, problem: string, history?: FixHistory | null): string {
  return `${FIX_RULES}\n\n${fixUserText(context, problem, history)}`;
}

/** What an alternative does, without its hours: two alternatives with the same shape differ only in times. */
export function fixShape(steps: readonly PlanStep[]): string {
  const TIME_KEYS = new Set(["start", "end", "from", "until", "at"]);
  return steps.map((step) => JSON.stringify(Object.entries(step).filter(([k]) => !TIME_KEYS.has(k)).sort(([a], [b]) => a.localeCompare(b))))
    .sort().join("|");
}

/** The answer's JSON schema (Gemini `responseSchema` style), each alternative's steps as in AI2. */
export const FIX_RESPONSE_SCHEMA = {
  type: "object",
  properties: {
    alternatives: {
      type: "array",
      items: {
        type: "object",
        properties: { title: { type: "string" }, idea: { type: "string" }, steps: PLAN_RESPONSE_SCHEMA.properties.steps },
        required: ["title", "idea", "steps"],
      },
    },
    note: { type: "string", nullable: true },
  },
  required: ["alternatives"],
} as const;

export interface FixAlternative { title: string; idea: string; plan: PlanAnswer; flags: string[] }

/** Our checks on each alternative (exactly AI2's); at most 3; one with no usable step, or the same steps as an earlier one at
 * other hours (`fixShape`), is dropped. */
export function normalizeFix(answer: unknown, context: PlanContext): { alternatives: FixAlternative[]; note: string | null; nearCopies: number } {
  const a = (answer && typeof answer === "object" ? answer : {}) as { alternatives?: unknown; note?: unknown };
  const note = typeof a.note === "string" && a.note.trim() ? a.note.trim() : null;
  const alternatives: FixAlternative[] = [];
  let nearCopies = 0;
  const remarks: string[] = [];
  for (const raw of Array.isArray(a.alternatives) ? a.alternatives.slice(0, 3) : []) {
    const alt = (raw && typeof raw === "object" ? raw : {}) as { title?: unknown; idea?: unknown; steps?: unknown };
    const { plan, flags } = normalizePlan({ intent: "plan", steps: alt.steps, note: null }, context);
    // an idea with no (usable) steps cannot be checked or applied: it is only the model's remark
    if (plan.intent !== "plan" || plan.steps.length === 0) {
      const idea = [alt.title, alt.idea].filter((x): x is string => typeof x === "string" && !!x.trim()).map((x) => x.trim()).join(": ");
      if (idea) remarks.push(idea.slice(0, 600));
      continue;
    }
    // owner 2026-12-08: distinct options only — the same steps at other hours is not another option
    if (alternatives.some((other) => fixShape(other.plan.steps) === fixShape(plan.steps))) { nearCopies++; continue; }
    alternatives.push({
      title: typeof alt.title === "string" ? alt.title.trim().slice(0, 80) : "",
      idea: typeof alt.idea === "string" ? alt.idea.trim().slice(0, 600) : "",
      plan, flags,
    });
  }
  return { alternatives, note: note ?? (alternatives.length === 0 && remarks.length ? remarks.join(" · ") : null), nearCopies };
}
