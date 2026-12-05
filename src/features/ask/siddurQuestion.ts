// REQ item 258 (AI1, owner 2026-12-04/05): a question about the siddur as a whole ("מי נוסע למצר השבוע?", "אילו נסיעות
// יש לדנה מחר?") is answered by the app from the rides the member already sees — the published days only — never by the
// model's prose. The model returns filters (a day or a range, a place, a person); this matches them. Pure.
import type { BoardRide } from "@/features/siddur/api";
import { peopleOf } from "@/features/rides/ridePeople";
import { holdsTimeOnly, servedOf } from "@/features/rides/servedOf";
import { dateKey } from "@/lib/time";
import { parseRideRoute } from "@/lib/rideRoute";

export interface SiddurRange {
  from: string;
  to: string;
  /** How the member said it: one day, this week (today to Saturday), next week (Sunday to Saturday), any other range,
   *  or nothing (today to the end of next week). */
  kind: "day" | "this_week" | "next_week" | "range" | "all";
}

const addDays = (day: string, n: number) => dateKey(new Date(Date.parse(`${day}T12:00:00Z`) + n * 86_400_000));
const weekday = (day: string) => new Date(`${day}T12:00:00Z`).getUTCDay(); // 0 = Sunday; a date key has no time zone

/** The days asked about: the draft's date / date_to, or today to the end of next week when none was said. */
export function siddurRange(date: string | null | undefined, dateTo: string | null | undefined, today: string): SiddurRange {
  const saturday = (day: string) => addDays(day, 6 - weekday(day));
  if (!date) return { from: today, to: saturday(addDays(saturday(today), 1)), kind: "all" };
  if (!dateTo || dateTo === date) return { from: date, to: date, kind: "day" };
  if (date === today && dateTo === saturday(today)) return { from: date, to: dateTo, kind: "this_week" };
  if (weekday(date) === 0 && dateTo === addDays(date, 6) && date > today && date <= addDays(today, 7)) {
    return { from: date, to: dateTo, kind: "next_week" };
  }
  return { from: date, to: dateTo, kind: "range" };
}

/** Every day of the range, oldest first. */
export function rangeDays(range: Pick<SiddurRange, "from" | "to">): string[] {
  const days: string[] = [];
  for (let day = range.from; day <= range.to && days.length < 31; day = addDays(day, 1)) days.push(day);
  return days;
}

const words = (text: string) => text.trim().toLowerCase().split(/\s+/).filter(Boolean);

/** Does a typed name mean this person? Every word of what was typed is a word of their name ("דנה" → "דנה כהן"). */
export function nameMatches(asked: string, name: string): boolean {
  const have = new Set(words(name));
  const want = words(asked);
  return want.length > 0 && want.every((w) => have.has(w));
}

export function matchSiddurRides(input: {
  rides: readonly BoardRide[];
  /** Days the member may see (published). */
  visibleDays: ReadonlySet<string>;
  /** A list place (id and name), or null. */
  place: { id: string; name: string } | null;
  /** The member's words for a place not on the list, or null. */
  placeText: string | null;
  /** Names asked about (empty: anyone). */
  people: readonly string[];
}): BoardRide[] {
  const text = input.placeText?.trim().toLowerCase() ?? "";
  return input.rides
    // a ride set up by hand with people on it (no request) is a ride like any other; only an empty time hold is left out
    .filter((ride) => ride.status !== "cancelled" && !ride.auto_relocation && !holdsTimeOnly(ride) && !!ride.starts_at)
    .filter((ride) => input.visibleDays.has(dateKey(new Date(ride.starts_at as string))))
    .filter((ride) => {
      if (!input.place && !text) return true;
      // where the people go (a ride's own destination is where the car ends — home on a round trip)
      const route = parseRideRoute(ride.route);
      const served = servedOf(ride);
      const names = [...served.map((s) => s.destination ?? ""), ...route.map((p) => p.name), ...(served.length ? [] : [ride.destination_name ?? ""])];
      if (input.place) return route.some((p) => p.placeId === input.place?.id) || names.includes(input.place.name);
      return names.some((name) => name.toLowerCase().includes(text));
    })
    .filter((ride) => {
      if (!input.people.length) return true;
      const names = peopleOf(ride).map((p) => p.display_name);
      if (ride.driver_name) names.push(ride.driver_name);
      return input.people.every((asked) => names.some((name) => nameMatches(asked, name)));
    })
    .sort((a, b) => Date.parse(a.starts_at as string) - Date.parse(b.starts_at as string) || String(a.id).localeCompare(String(b.id)));
}

/** A member sees a day once it is published: its week in a public phase, and the day among the week's published days
 *  when it has a list. */
export function dayPublished(
  weeks: readonly { week_start: string; phase: string; published_days?: string[] | null }[] | undefined,
  weekStart: string,
  day: string,
): boolean {
  const week = weeks?.find((w) => w.week_start === weekStart);
  if (!week || !["published", "live", "archived"].includes(week.phase)) return false;
  return week.published_days?.length ? week.published_days.includes(day) : true;
}

/** "ה׳–ש׳" style runs: consecutive days joined, the rest listed — the caller words each day. */
export function dayRuns(days: readonly string[]): [string, string][] {
  const runs: [string, string][] = [];
  for (const day of [...days].sort()) {
    const last = runs[runs.length - 1];
    if (last && addDays(last[1], 1) === day) last[1] = day;
    else runs.push([day, day]);
  }
  return runs;
}
