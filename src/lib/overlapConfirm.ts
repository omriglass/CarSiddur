// DB3 (owner 2026-11-28): placing a ride on a car during its maintenance asks "לשבץ בכל זאת?" instead of refusing.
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

export type MaintenanceOverlapAsker = () => Promise<boolean>;
let hostAsker: MaintenanceOverlapAsker | null = null;

/** `OverlapConfirmHost` registers the dialog here (and clears it on unmount). */
export function registerMaintenanceOverlapAsker(asker: MaintenanceOverlapAsker | null): void {
  hostAsker = asker;
}

/** `false` when no host is mounted: never go ahead without an explicit yes. */
export function askMaintenanceOverlap(): Promise<boolean> {
  return hostAsker ? hostAsker() : Promise.resolve(false);
}
