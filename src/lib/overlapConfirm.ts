// DB3 (owner 2026-11-28): placing a ride on a car during its maintenance asks "לשבץ בכל זאת?" instead of refusing.
import { tv } from "@/i18n/he";
import { formatDayDate } from "@/lib/dayLabels";
import { dateKey, formatTime } from "@/lib/time";

import type { AppError } from "./rpc";

/** The server's refusals that are only about maintenance (a multi-day one says so in its DETAIL). */
export function isMaintenanceRefusal(error: AppError): boolean {
  if (error.code === "ride_maintenance") return true;
  if (error.code !== "series_car_unavailable" || !error.detail?.startsWith("{")) return false;
  try {
    return (JSON.parse(error.detail) as { kind?: string }).kind === "maintenance";
  } catch {
    return false;
  }
}

interface MaintenanceDetail {
  kind?: string;
  starts_at?: string;
  ends_at?: string;
  note?: string | null;
}

/**
 * R23U1 (owner 2026-11-29): the question names the period and its note - "הרכב רשום לטיפול 09:00–13:00 (טיפול
 * 30,000). לשבץ בכל זאת?". Null when the refusal carries no period (the generic question stands).
 */
export function maintenanceQuestionText(error: AppError): string | null {
  if (!error.detail?.startsWith("{")) return null;
  let d: MaintenanceDetail;
  try {
    d = JSON.parse(error.detail) as MaintenanceDetail;
  } catch {
    return null;
  }
  if (d.kind !== "maintenance" || !d.starts_at || !d.ends_at) return null;
  const from = formatTime(new Date(d.starts_at));
  const to = formatTime(new Date(d.ends_at));
  // a period over several days names its days; one left-to-right piece so RTL text keeps the order
  const hours = dateKey(new Date(d.starts_at)) === dateKey(new Date(d.ends_at))
    ? `\u2066${from}–${to}\u2069`
    : `\u2066${formatDayDate(d.starts_at)} ${from} – ${formatDayDate(d.ends_at)} ${to}\u2069`;
  const note = d.note?.trim();
  return tv(note ? "overlapConfirm.bodyNoted" : "overlapConfirm.bodyTimed", { hours, note: note ?? "" });
}

export type MaintenanceOverlapAsker = (body: string | null) => Promise<boolean>;
let hostAsker: MaintenanceOverlapAsker | null = null;

/** `OverlapConfirmHost` registers the dialog here (and clears it on unmount). */
export function registerMaintenanceOverlapAsker(asker: MaintenanceOverlapAsker | null): void {
  hostAsker = asker;
}

/** `false` when no host is mounted: never go ahead without an explicit yes. */
export function askMaintenanceOverlap(error: AppError): Promise<boolean> {
  return hostAsker ? hostAsker(maintenanceQuestionText(error)) : Promise.resolve(false);
}
