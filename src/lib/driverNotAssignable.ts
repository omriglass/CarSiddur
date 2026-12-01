// R24B12 (owner 2026-12-01): a driver change the server refuses says why, and what to do instead. The reason comes in
// the refusal's DETAIL ({"reason", "name"}) from set_ride_driver; an unknown or missing reason keeps the generic text.
import { he, tv } from "@/i18n/he";

type Reason = keyof typeof he.errors.rideDriverWhy;

/** `{ message, todo }` for the toast (title, description line), or null when the detail names no known reason. */
export function driverNotAssignableText(detail: string | null | undefined): { message: string; todo: string } | null {
  if (!detail?.startsWith("{")) return null;
  let d: { reason?: string; name?: string | null };
  try {
    d = JSON.parse(detail) as typeof d;
  } catch {
    return null;
  }
  if (!d.reason || !(d.reason in he.errors.rideDriverWhy)) return null;
  const key = d.reason as Reason;
  const vars = { name: d.name ?? "" };
  return {
    message: `${he.errors.rideDriverNotAssignable} — ${tv(`errors.rideDriverWhy.${key}.reason`, vars)}`,
    todo: tv(`errors.rideDriverWhy.${key}.todo`, vars),
  };
}
