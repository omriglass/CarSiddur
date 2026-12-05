// REQ item 258 (AI1, owner 2026-12-05): the answer to a question about the siddur ("מי נוסע למצר השבוע?") — a heading
// ("3 נסיעות למצר השבוע:"), the matching rides of the published days (day, hours, place, who, car; "פתיחה" opens the
// ride on the siddur), and a line naming the asked days that are not published yet. Read from the siddur's own data.
import { Button } from "@/components/ui/button";
import { useCars, useDestinations } from "@/features/fleet/hooks";
import { peopleOf } from "@/features/rides/ridePeople";
import { servedOf } from "@/features/rides/servedOf";
import { useBoardRides, useWeeks } from "@/features/siddur/hooks";
import { he, tv } from "@/i18n/he";
import { formatDayDate, weekdayLabel } from "@/lib/dayLabels";
import { dateKey, formatTime } from "@/lib/time";

import { weekStartOfDay } from "../draftToForm";
import { dayRuns, matchSiddurRides, rangeDays, siddurRange, type SiddurRange } from "../siddurQuestion";
import type { AskDraft } from "../types";

const noon = (day: string) => `${day}T12:00:00+02:00`;
const letter = (day: string) => `${weekdayLabel(noon(day), "short")}${he.days.geresh}`;

function whenWords(range: SiddurRange): string {
  switch (range.kind) {
    case "day": return tv("ask.siddurDay", { day: formatDayDate(noon(range.from)) });
    case "this_week": return he.ask.siddurThisWeek;
    case "next_week": return he.ask.siddurNextWeek;
    case "all": return he.ask.siddurAll;
    default: return tv("ask.siddurRange", { from: formatDayDate(noon(range.from)), to: formatDayDate(noon(range.to)) });
  }
}

/** "ה׳–ש׳" within one week; with dates when the days span two weeks. */
function daysWords(days: readonly string[]): string {
  const oneWeek = new Set(days.map(weekStartOfDay)).size <= 1;
  const label = oneWeek ? letter : (day: string) => formatDayDate(noon(day));
  return dayRuns(days).map(([a, b]) => (a === b ? label(a) : `${label(a)}–${label(b)}`)).join(", ");
}

export function AskSiddurView({ draft, departmentId, active, footer, onOpenRide }: {
  draft: AskDraft;
  departmentId: string;
  active: boolean;
  footer: React.ReactNode;
  onOpenRide: (rideId: string, weekStart: string, day: string) => void;
}) {
  const today = dateKey(new Date());
  const range = siddurRange(draft.date, draft.date_to, today);
  const days = rangeDays(range);
  const weekStarts = [...new Set(days.map(weekStartOfDay))];
  const first = useBoardRides(departmentId, weekStarts[0]);
  const second = useBoardRides(departmentId, weekStarts[1]);
  const weeks = useWeeks(departmentId);
  const destinations = useDestinations(departmentId);
  const cars = useCars(departmentId);

  if (first.isLoading || (weekStarts[1] && second.isLoading) || weeks.isLoading || destinations.isLoading) {
    return <p className="w-fit animate-pulse rounded-2xl bg-muted px-3 py-2 text-sm text-muted-foreground">…</p>;
  }

  // A member sees a day once it is published (the week public, and the day among its published days when it has a list).
  const published = (day: string) => {
    const week = weeks.data?.find((w) => w.week_start === weekStartOfDay(day));
    if (!week || !["published", "live", "archived"].includes(week.phase)) return false;
    return week.published_days?.length ? week.published_days.includes(day) : true;
  };
  const visible = new Set(days.filter(published));
  const unpublished = days.filter((day) => !visible.has(day));
  const place = draft.destination?.list_name ? (destinations.data ?? []).find((d) => d.name === draft.destination?.list_name) ?? null : null;
  const placeName = place?.name ?? draft.destination?.text ?? null;
  const rides = matchSiddurRides({
    rides: [...(first.data ?? []), ...(second.data ?? [])], visibleDays: visible,
    place: place ? { id: place.id, name: place.name } : null, placeText: place ? null : draft.destination?.text ?? null, people: draft.people ?? [],
  });

  const what = [
    ...(draft.people ?? []).map((name) => tv("ask.siddurOf", { name })),
    ...(placeName ? [tv("ask.siddurTo", { place: placeName })] : []),
    whenWords(range),
  ].join(" ");
  const count = rides.length === 1 ? he.ask.siddurOne : tv("ask.siddurMany", { count: String(rides.length) });
  const unpublishedLine = unpublished.length
    ? tv(unpublished.length === 1 ? "ask.siddurUnpublishedOne" : "ask.siddurUnpublishedMany", { days: daysWords(unpublished) })
    : null;

  return (
    <div className="space-y-2" data-testid="ask-siddur">
      {rides.length ? (
        <div className="rounded-lg border bg-card p-3">
          <p className="mb-2 font-semibold" data-testid="ask-siddur-heading">{`${count} ${what}:`}</p>
          <ul className="space-y-2 text-sm">
            {rides.map((ride) => {
              const day = dateKey(new Date(ride.starts_at as string));
              const names = peopleOf(ride).map((p) => p.display_name);
              const hours = `${formatTime(new Date(ride.starts_at as string))}${ride.ends_at ? `–${formatTime(new Date(ride.ends_at))}` : ""}`;
              return (
                <li key={ride.id} className="flex items-center gap-2" data-testid="ask-siddur-ride">
                  <div className="min-w-0 flex-1">
                    <p>{formatDayDate(ride.starts_at as string)} · <span dir="ltr">{hours}</span> · {[...new Set(servedOf(ride).map((s) => s.destination).filter(Boolean))].join(", ") || ride.destination_name}</p>
                    <p className="text-xs text-muted-foreground">{[names.join(", "), cars.data?.find((c) => c.id === ride.car_id)?.name].filter(Boolean).join(" · ")}</p>
                  </div>
                  {active && ride.id ? (
                    <Button type="button" size="sm" variant="outline" onClick={() => onOpenRide(ride.id as string, weekStartOfDay(day), day)}>
                      {he.ask.infoOpen}
                    </Button>
                  ) : null}
                </li>
              );
            })}
          </ul>
        </div>
      ) : (
        <div className="rounded-lg border p-3 text-sm" data-testid="ask-siddur-none">{tv("ask.siddurNone", { what })}</div>
      )}
      {unpublishedLine ? <p className="text-sm text-muted-foreground" data-testid="ask-siddur-unpublished">{unpublishedLine}</p> : null}
      {footer}
    </div>
  );
}
