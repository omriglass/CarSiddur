// Owner 2026-12-09 (production: a stop "be there by 07:30" shown as ~08:30): wherever the ride shows a place's time,
// a stated hour is shown instead of the estimate - "עד 07:30" / "ב־07:30" - and, when the ride's estimate misses it,
// why: "⚠ איחור ~60 דק׳", or "⚠ זמן נסיעה לא ידוע" when the drive there is only a guess (a typed place).
import { tv, t } from "@/i18n/he";
import { formatTime } from "@/lib/time";

import type { StatedHour } from "./rideStretches";

export function statedHourText(hour: StatedHour): string {
  const time = formatTime(new Date(hour.at));
  return tv(hour.anchor === "arrive" ? "rideStops.arriveBy" : "rideStops.leaveAt", { time });
}

/** The warning beside a missed stated hour; null when it is kept. */
export function statedHourWarning(hour: StatedHour): string | null {
  if (hour.lateBy == null) return null;
  return hour.unknownTravel ? t("rideStops.travelUnknown") : tv("rideStops.lateBy", { n: String(hour.lateBy) });
}

/** One line: the stated hour and its warning ("עד 07:30 · ⚠ זמן נסיעה לא ידוע"). */
export function statedHourLine(hour: StatedHour): string {
  const warning = statedHourWarning(hour);
  return warning ? `${statedHourText(hour)} · ${warning}` : statedHourText(hour);
}
