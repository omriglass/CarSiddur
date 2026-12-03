// UP1 (owner 2026-12-01): which days of a published week are still unpublished (they take requests while the week's
// request window is open again) and which published days may go back to draft. Pure; the server decides for real
// (`set_week_close_at`, `unpublish_days`).
import { addDays, format, parseISO } from "date-fns";

import { formatDayDate } from "@/lib/dayLabels";

export interface PublishedWeek {
  phase: string;
  published_days?: readonly string[] | null;
}

/** The week's seven day keys (yyyy-MM-dd), Sunday first. */
export function weekDayKeys(weekStart: string): string[] {
  const start = parseISO(weekStart);
  return Array.from({ length: 7 }, (_, index) => format(addDays(start, index), "yyyy-MM-dd"));
}

const isPublishedPhase = (phase: string) => phase === "published" || phase === "live";

/** Days from `today` on that a published/live week has not published yet; empty for any other week. */
export function unpublishedDaysAhead(week: PublishedWeek | null | undefined, weekStart: string, today: string): string[] {
  if (!week || !isPublishedPhase(week.phase)) return [];
  const published = new Set(week.published_days ?? []);
  return weekDayKeys(weekStart).filter((day) => day >= today && !published.has(day));
}

/** Published days from `today` on — the ones "ביטול פרסום ימים" may take back. */
export function publishedDaysAhead(week: PublishedWeek | null | undefined, today: string): string[] {
  if (!week || !isPublishedPhase(week.phase)) return [];
  return [...(week.published_days ?? [])].filter((day) => day >= today).sort();
}

/** "ד׳ 9.12, ה׳ 10.12" — each day an isolate (FSI…PDI) so the comma after a number stays on the reading side (R23B5). */
export function dayListLabel(days: readonly string[]): string {
  return days.map((day) => `\u2068${formatDayDate(`${day}T12:00:00Z`)}\u2069`).join(", ");
}
