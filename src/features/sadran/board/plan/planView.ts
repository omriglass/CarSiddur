// REQ items 287 (AI2) and 288 (AI3): what the plan card shows — each step in words, each changed ride before ← after,
// who hears about it, refused steps with the reason. Pure (no React); names come from the context the prompt was built on.
import { formatDayDate } from "@/lib/dayLabels";
import { formatTime } from "@/lib/time";
import { he, tv } from "@/i18n/he";
import { toAppError } from "@/lib/rpc";

import type { PlanContext, PlanRawWeek, PlanStep } from "../../../../../supabase/functions/_shared/askPlan";
import type { AskPlanRideView, AskPlanRunResult } from "../../api";

export interface PlanNames {
  car: (ref: string | null | undefined) => string;
  carById: (id: string | null | undefined) => string;
  person: (ref: string) => string;
  personById: (id: string) => string;
  rideOwner: (ref: string) => string;
  request: (ref: string) => string;
  day: (dayRef: string) => string;
}

export function planNames(context: PlanContext, raw: PlanRawWeek): PlanNames {
  const cars = new Map(context.cars.map((c) => [c.ref, c.name]));
  const people = new Map(context.people.map((p) => [p.ref, p.name]));
  const carsById = new Map(raw.cars.map((c) => [c.id, c.name]));
  const peopleById = new Map(raw.members.map((m) => [m.id, m.name]));
  const requestOwner = new Map<string, string>();
  for (const r of context.rides) for (const q of r.requests) requestOwner.set(q.ref, q.requester);
  for (const q of context.waiting) requestOwner.set(q.ref, q.requester);
  const person = (ref: string) => people.get(ref) ?? ref;
  return {
    car: (ref) => (ref ? cars.get(ref) ?? ref : "—"),
    carById: (id) => (id ? carsById.get(id) ?? "—" : "—"),
    person,
    personById: (id) => peopleById.get(id) ?? "—",
    rideOwner: (ref) => {
      const ride = context.rides.find((r) => r.ref === ref);
      const own = ride?.requests.find((q) => q.role === "own")?.requester ?? ride?.driver ?? ride?.people[0]?.person;
      return own ? person(own) : ride?.people[0]?.name ?? ref;
    },
    request: (ref) => person(requestOwner.get(ref) ?? ref),
    day: (dayRef) => {
      const date = context.week.find((d) => d.day === dayRef)?.date;
      return date ? formatDayDate(`${date}T12:00:00Z`) : dayRef;
    },
  };
}

/** One step in words (UX_FLOWS §4.6a). */
export function stepLine(step: PlanStep, context: PlanContext, names: PlanNames): string {
  const ride = (ref: string) => context.rides.find((r) => r.ref === ref);
  switch (step.op) {
    case "swap_cars": {
      const vars = { day: names.day(step.day), a: names.car(step.car_a), b: names.car(step.car_b), from: step.from ?? "", until: step.until ?? "" };
      return tv(step.from ? "boardPlan.step.swapCarsFrom" : step.until ? "boardPlan.step.swapCarsUntil" : "boardPlan.step.swapCars", vars);
    }
    case "merge":
      return tv("boardPlan.step.merge", { name: names.request(step.request), host: names.rideOwner(step.into), legs: he.boardPlan.legs[step.legs] });
    case "unmerge":
      return tv("boardPlan.step.unmerge", { name: names.request(step.request), host: names.rideOwner(step.ride) });
    case "move_ride": {
      const r = ride(step.ride);
      const old = `${r?.start ?? ""}–${r?.end ?? ""}`;
      const next = `${step.start ?? r?.start ?? ""}–${step.end ?? r?.end ?? ""}`;
      if (!step.start && !step.end) return tv("boardPlan.step.moveCar", { name: names.rideOwner(step.ride), car: names.car(step.car) });
      return tv(step.car ? "boardPlan.step.moveHoursCar" : "boardPlan.step.moveHours", { name: names.rideOwner(step.ride), car: names.car(step.car), old, new: next });
    }
    case "edit_request": {
      const what = [step.start || step.end ? `${step.start ?? "…"}–${step.end ?? "…"}` : null, step.trip_type ? he.boardPlan.tripType[step.trip_type] : null]
        .filter(Boolean).join(", ");
      return tv("boardPlan.step.editRequest", { name: names.request(step.request), what });
    }
    case "add_people":
      return tv("boardPlan.step.addPeople", { names: step.people.map(names.person).join(", "), host: names.rideOwner(step.ride) });
    case "remove_person":
      return tv("boardPlan.step.removePerson", { name: names.person(step.person), host: names.rideOwner(step.ride) });
    case "set_driver":
      return tv("boardPlan.step.setDriver", { name: names.person(step.person), host: names.rideOwner(step.ride) });
    case "place_waiting":
      return step.start || step.end
        ? tv("boardPlan.step.placeWaitingHours", { name: names.request(step.request), car: names.car(step.car), hours: `${step.start ?? "…"}–${step.end ?? "…"}` })
        : tv("boardPlan.step.placeWaiting", { name: names.request(step.request), car: names.car(step.car) });
    case "car_move":
      return tv("boardPlan.step.carMove", { car: names.car(step.car), to: step.to, day: names.day(step.day), at: step.at });
  }
}

/** A ride as one line: "סקודה · ב׳ 14.12 09:00–13:00 · דנה, יואב". */
export function rideViewLine(view: AskPlanRideView, names: PlanNames): string {
  const hours = `${formatTime(new Date(view.starts_at))}–${formatTime(new Date(view.ends_at))}`;
  const people = view.people.length ? ` · ${view.people.join(", ")}` : "";
  return `${names.carById(view.car_id)} · ${formatDayDate(view.starts_at)} ${hours}${people}`;
}

/** A refusal code from the server, in the words the same refusal shows by hand. */
export function refusalText(code: string | undefined): string {
  return toAppError({ message: code ?? "", code: "P0001" }).message;
}

/** The people who must answer "דיברת עם X?" (each once, for all their steps). */
export function consentPeople(result: AskPlanRunResult | null | undefined): string[] {
  return [...new Set((result?.steps ?? []).flatMap((s) => s.people ?? []))];
}

/** The model's own text (a title, an idea, a note) with the week's refs ("r6", "c4", "p2", "q3", "d1") turned into the
 * names the Sadran knows — refs mean nothing on screen. */
export function refsToNames(text: string, names: PlanNames): string {
  return text.replace(/\b([rcpqd])(\d+)\b/g, (whole, kind: string, n: string) => {
    const ref = kind + n;
    const name = kind === "r" ? names.rideOwner(ref) : kind === "c" ? names.car(ref) : kind === "p" ? names.person(ref)
      : kind === "q" ? names.request(ref) : names.day(ref);
    return name && name !== "—" ? name : whole;
  });
}

/** A refusal the board itself would turn into a "do it anyway?" question: the waiver `ask_plan_run` takes in `p_accept`
 * and the board's own button label (REQ §13.175 a long detour, §13.111 a no large trunk). */
export function waiverFor(error: string | undefined): { key: "long_detour" | "small_trunk"; label: string } | null {
  if (error === "merge_detour_too_long") return { key: "long_detour", label: he.mergedRide.longDetourConfirm };
  if (error === "needs_large_trunk" || error === "merge_luggage_needs_large_trunk") return { key: "small_trunk", label: he.sadranBoard.chainBreakConfirm };
  return null;
}
