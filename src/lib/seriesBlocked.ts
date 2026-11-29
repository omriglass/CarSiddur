// DB3 (owner 2026-11-27/28): a multi-day "car is not free" refusal names what blocks it - the first blocking ride,
// time reservation, maintenance block, or the ride that leaves the car away from where the request starts.
import { tv } from "@/i18n/he";
import { formatDayDate } from "@/lib/dayLabels";
import { formatTime } from "@/lib/time";

interface SeriesBlockedDetail {
  kind: "ride" | "held" | "maintenance" | "away";
  starts_at: string;
  ends_at: string;
  name?: string | null;
  place?: string | null;
}

/** The refusal's text from the server's DETAIL; null when the detail names nothing (the generic text stands). */
export function seriesBlockedText(detail: string | null | undefined): string | null {
  if (!detail?.startsWith("{")) return null;
  let d: SeriesBlockedDetail;
  try {
    d = JSON.parse(detail) as SeriesBlockedDetail;
  } catch {
    return null;
  }
  if (!d.starts_at || !d.ends_at) return null;
  const vars = {
    day: formatDayDate(d.starts_at),
    from: formatTime(new Date(d.starts_at)),
    to: formatTime(new Date(d.ends_at)),
    // R23B5: one left-to-right piece, or a right-to-left toast shows "11:30–16:30" as 16:30–11:30
    hours: `\u2066${formatTime(new Date(d.starts_at))}–${formatTime(new Date(d.ends_at))}\u2069`,
    name: d.name ?? "",
    place: d.place ?? "",
  };
  if (d.kind === "held") return tv("errors.seriesBlockedHeld", vars);
  if (d.kind === "maintenance") return tv("errors.seriesBlockedMaintenance", vars);
  if (d.kind === "ride") return tv(d.name ? "errors.seriesBlockedRide" : "errors.seriesBlockedReservation", vars);
  if (d.kind === "away" && d.name && d.place) return tv("errors.seriesBlockedAway", vars);
  return null;
}
