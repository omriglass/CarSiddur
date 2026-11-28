// DB3 / NS1 (owner 2026-11-28): whatever else is on my car during my ride — a טיפול, a time reservation or another
// ride — is shown to me, so I do not forget it. Pure.
import type { BoardRide } from "@/features/siddur/api";
import { isReservation } from "@/features/rides/servedOf";
import { tv } from "@/i18n/he";
import { formatDayDate } from "@/lib/dayLabels";
import { dateKey, formatTime } from "@/lib/time";

export interface AlongsideItem {
  id: string;
  kind: "maintenance" | "reservation" | "ride";
  from: string;
  until: string;
  /** Another ride: whose. */
  who?: string;
}

export interface MaintenanceSpan {
  id: string;
  car_id: string;
  starts_at: string;
  ends_at: string;
}

const overlaps = (aFrom: string, aUntil: string, bFrom: string, bUntil: string) =>
  Date.parse(aFrom) < Date.parse(bUntil) && Date.parse(aUntil) > Date.parse(bFrom);

/** My ride id → what else is on its car during it (earliest first); rides with nothing alongside are absent. */
export function alongsideMyRides(
  mine: readonly BoardRide[],
  onCars: readonly BoardRide[],
  maintenance: readonly MaintenanceSpan[],
): Map<string, AlongsideItem[]> {
  const myIds = new Set(mine.map((ride) => ride.id));
  const out = new Map<string, AlongsideItem[]>();
  for (const ride of mine) {
    const { id, car_id: carId, starts_at: from, ends_at: until } = ride;
    if (!id || !carId || !from || !until || ride.status === "cancelled") continue;
    const items: AlongsideItem[] = maintenance
      .filter((block) => block.car_id === carId && overlaps(from, until, block.starts_at, block.ends_at))
      .map((block) => ({ id: block.id, kind: "maintenance" as const, from: block.starts_at, until: block.ends_at }));
    for (const other of onCars) {
      if (!other.id || myIds.has(other.id) || other.car_id !== carId || !other.starts_at || !other.ends_at) continue;
      if (other.status === "cancelled" || other.planning_conflict || other.auto_relocation) continue;
      if (!overlaps(from, until, other.starts_at, other.ends_at)) continue;
      const reservation = isReservation(other);
      items.push({ id: other.id, kind: reservation ? "reservation" : "ride", from: other.starts_at, until: other.ends_at,
        who: reservation ? undefined : other.driver_name ?? "" });
    }
    if (items.length) out.set(id, items.sort((a, b) => Date.parse(a.from) - Date.parse(b.from) || a.id.localeCompare(b.id)));
  }
  return out;
}

/** "ו׳ 4.12 9:00–11:00", or both ends with their days when it runs past the day. */
function whenText(from: string, until: string): string {
  return dateKey(from) === dateKey(until)
    ? `${formatDayDate(from)} ${formatTime(new Date(from))}–${formatTime(new Date(until))}`
    : `${formatDayDate(from)} ${formatTime(new Date(from))} – ${formatDayDate(until)} ${formatTime(new Date(until))}`;
}

export function alongsideLine(item: AlongsideItem): string {
  const when = whenText(item.from, item.until);
  if (item.kind === "maintenance") return tv("myWeek.alongsideMaintenance", { when });
  if (item.kind === "reservation") return tv("myWeek.alongsideReservation", { when });
  return tv("myWeek.alongsideRide", { name: item.who ?? "", when });
}
