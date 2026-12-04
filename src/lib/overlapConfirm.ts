// DB3 (owner 2026-11-28): placing a ride on a car during its maintenance asks "לשבץ בכל זאת?" instead of refusing.
import { he, tv } from "@/i18n/he";
import { hoursText } from "@/lib/reservationQuestion";
import { formatDayDate } from "@/lib/dayLabels";
import { dateKey, formatTime } from "@/lib/time";

import type { AppError } from "./rpc";

/** The server's refusals that are only about maintenance (a multi-day one says so in its DETAIL). */
export function isMaintenanceRefusal(error: AppError): boolean {
  if (error.code === "ride_maintenance") return true;
  // DB3-R part 3: a טיפול over booked rides asks first too
  if (error.code === "maintenance_over_rides") return maintenanceOverRidesText(error) !== null;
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

/**
 * DB3-R part 3 (owner-approved 2026-12-04): "ברכב יש נסיעות בזמן הזה: דנה 09:00–12:00. להוסיף טיפול בכל זאת? הם יקבלו
 * הודעה." Null when the refusal is not that one.
 */
export function maintenanceOverRidesText(error: AppError): string | null {
  if (error.code !== "maintenance_over_rides" || !error.detail?.startsWith("{")) return null;
  let d: { rides?: { name?: string; starts_at: string; ends_at: string }[] };
  try {
    d = JSON.parse(error.detail) as typeof d;
  } catch {
    return null;
  }
  if (!Array.isArray(d.rides) || d.rides.length === 0) return null;
  const rides = d.rides.map((r) => `${r.name ? `${r.name} ` : ""}${hoursText(r.starts_at, r.ends_at)}`);
  const list = rides.length <= 1 ? rides[0]! : tv("reservationQuestion.andList", { init: rides.slice(0, -1).join(", "), last: rides[rides.length - 1]! });
  return tv("overlapConfirm.ridesBody", { rides: list });
}

/** The dialog's own title and button when it is not the default "the car is in maintenance" question. */
export interface MaintenanceQuestionLabels {
  title: string;
  confirm: string;
}

export type MaintenanceOverlapAsker = (body: string | null, labels?: MaintenanceQuestionLabels) => Promise<boolean>;
let hostAsker: MaintenanceOverlapAsker | null = null;

/** `OverlapConfirmHost` registers the dialog here (and clears it on unmount). */
export function registerMaintenanceOverlapAsker(asker: MaintenanceOverlapAsker | null): void {
  hostAsker = asker;
}

/** `false` when no host is mounted: never go ahead without an explicit yes. */
export function askMaintenanceOverlap(error: AppError): Promise<boolean> {
  if (!hostAsker) return Promise.resolve(false);
  const overRides = maintenanceOverRidesText(error);
  if (overRides) return hostAsker(overRides, { title: he.overlapConfirm.ridesTitle, confirm: he.overlapConfirm.ridesConfirm });
  return hostAsker(maintenanceQuestionText(error));
}
