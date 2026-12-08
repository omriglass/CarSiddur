// REQ item 289: the "+ עצירה" sheet for the QA tools - list a direction's gaps for a new place (`ride_stop_options`,
// nothing kept) and add the stop (`add_ride_stop`), optionally with people getting off (on) there.
import { addRideStop, fetchRideStopOptions, type RidePassengerInput, type RideStopOptions } from "@/features/rides/api";
import { stopPlaceOf } from "@/features/rides/rideStop";
import { formatTime } from "@/lib/time";

import type { PlaceValue } from "./common";

const hhmm = (iso: string | null | undefined) => (iso ? formatTime(new Date(iso)) : "-");

export function legArg(token: string | undefined): "out" | "return" {
  if (token !== "out" && token !== "return") throw new Error("direction must be out|return");
  return token;
}

export function printStopOptions(o: RideStopOptions): void {
  if (!o.options.length) { console.log("no gaps"); return; }
  o.options.forEach((g, i) => {
    const mark = o.shortest === i ? " [shortest]" : "";
    console.log(`gap ${i}: between ${g.from_name ?? "?"} and ${g.to_name ?? "?"} +${g.added_minutes ?? "?"} min${g.detour_problem ? ` (LONG DETOUR, limit ${g.detour_limit_minutes})` : ""}${mark}`
      + ` | ${g.ok ? "ok" : `REFUSED ${g.error}`} | stop ~${hhmm(g.eta)} | ride ${hhmm(g.starts_at)}-${hhmm(g.ends_at)} -> ${hhmm(g.new_starts_at)}-${hhmm(g.new_ends_at)}`
      + ` | told: ${(g.notify ?? []).join(", ") || "(nobody)"}`);
  });
}

export async function stopOptions(rideId: string, leg: "out" | "return", place: PlaceValue): Promise<RideStopOptions> {
  const p = stopPlaceOf(place);
  if (!p) throw new Error("place required");
  return fetchRideStopOptions(rideId, leg, p, "earlier");
}

/** Adds the stop at gap `gap` (default: the shortest). Without `acceptDetour` a long detour stops here (the sheet's question). */
export async function addStop(rideId: string, version: number, leg: "out" | "return", place: PlaceValue, gap: number | undefined,
  acceptDetour: boolean, passengers: RidePassengerInput[]): Promise<void> {
  const p = stopPlaceOf(place);
  if (!p) throw new Error("place required");
  const o = await fetchRideStopOptions(rideId, leg, p, "earlier");
  const i = gap ?? o.shortest ?? 0;
  const g = o.options[i];
  if (!g) throw new Error(`no gap ${i}`);
  printStopOptions(o);
  if (!g.ok) { console.log(`NOT added: gap ${i} is refused (${g.error})`); return; }
  if (g.detour_problem && !acceptDetour) {
    console.log(`NOT added: the sheet asks "העיקוף ארוך … להוסיף בכל זאת?" (+${g.added_minutes} min, limit ${g.detour_limit_minutes}) - rerun with --accept-detour to answer yes`);
    return;
  }
  await addRideStop({ rideId, expectedVersion: version, leg, after: g.after, place: p, timing: "earlier", acceptLongDetour: acceptDetour,
    passengers: passengers.length ? passengers.map((x) => ({ ...x, leg, ...(leg === "out"
      ? (p.placeId ? { alight_place_id: p.placeId } : { alight_place_text: p.placeText ?? "" })
      : (p.placeId ? { board_place_id: p.placeId } : { board_place_text: p.placeText ?? "" })) })) : undefined });
  console.log(`stop added on ride ${rideId.slice(-8)} (${leg}, gap ${i})${passengers.length ? ` with ${passengers.map((x) => x.display_name).join(", ")}` : ""}`);
}
