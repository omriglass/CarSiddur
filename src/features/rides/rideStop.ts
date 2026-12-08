// REQ item 289 (owner 2026-12-08): the "+ עצירה" sheet's pure parts - the place as the server takes it, the people
// getting off (on) at the new stop, and the lines under the picked gap. The gaps themselves come from the server
// (`ride_stop_options`): every gap tried for real, so the sheet only shows them. Pure.
import type { DestinationValue } from "@/components/DestinationCombobox";
import { he, tv } from "@/i18n/he";
import { formatTime } from "@/lib/time";

import type { RidePassengerInput, RideStopOption, RideStopPlace } from "./api";

export function stopPlaceOf(value: DestinationValue | null): RideStopPlace | null {
  if (!value) return null;
  if ("presetId" in value) return { placeId: value.presetId, placeText: null };
  const text = value.freeText.trim();
  return text ? { placeId: null, placeText: text } : null;
}

/** People added with the stop: on the way there they get off at it, on the way back they get on at it. */
export function stopPassengers(passengers: readonly RidePassengerInput[], leg: "out" | "return", place: RideStopPlace): RidePassengerInput[] {
  const at = place.placeId ? { id: place.placeId } : { text: place.placeText ?? "" };
  return passengers.map((p) => {
    const base: RidePassengerInput = { person_id: p.person_id, child_id: p.child_id, display_name: p.display_name, seat_kind: p.seat_kind, leg };
    if (leg === "out") return { ...base, ...(at.id ? { alight_place_id: at.id } : { alight_place_text: at.text }) };
    return { ...base, ...(at.id ? { board_place_id: at.id } : { board_place_text: at.text }) };
  });
}

export function gapLabel(option: RideStopOption): string {
  return tv("rideStop.gap", { from: option.from_name ?? "", to: option.to_name ?? "" });
}

/** The lines under the picked gap: the stop's time, the ride's moved start / end, and who is told. */
export function stopSummaryLines(option: RideStopOption, alsoTold: readonly string[] = []): string[] {
  const lines: string[] = [];
  const time = (iso: string | null | undefined) => (iso ? formatTime(new Date(iso)) : "");
  const parts = [option.eta ? tv("rideStop.stopAt", { time: time(option.eta) }) : null];
  if (option.new_starts_at && option.starts_at && Date.parse(option.new_starts_at) !== Date.parse(option.starts_at)) {
    parts.push(tv("rideStop.departChange", { new: time(option.new_starts_at), old: time(option.starts_at) }));
  }
  if (option.new_ends_at && option.ends_at && Date.parse(option.new_ends_at) !== Date.parse(option.ends_at)) {
    parts.push(tv("rideStop.returnChange", { new: time(option.new_ends_at), old: time(option.ends_at) }));
  }
  const first = parts.filter((p): p is string => !!p).join(" · ");
  if (first) lines.push(first);
  // people added with the stop: everyone already on the ride hears who joined
  const told = [...new Set([...(option.notify ?? []), ...alsoTold])];
  lines.push(told.length ? tv("rideStop.told", { names: told.join(", ") }) : he.rideStop.nobody);
  return lines;
}

/** Why a gap cannot be used (its verdict). The hours never refuse a stop (owner 2026-12-08), so only an unexpected
 * server answer greys a gap. */
export function gapRefusal(option: RideStopOption): string | null {
  return option.ok ? null : he.errors.invalidRideStop;
}
