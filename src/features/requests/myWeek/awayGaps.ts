// NS1 (owner 2026-11-28): between my way there and my way back with the same car, on the same day, the car waits at the
// destination — the week view hatches that gap like the siddur does, and shows inside it whatever else uses the car.
// Pure.
import type { BoardRide } from "@/features/siddur/api";
import { dateKey } from "@/lib/time";

export interface AwayGap {
  /** The ride that leaves the car there (the band's id). */
  rideId: string;
  carId: string;
  from: string;
  until: string;
  place: string;
}

export function myAwayGaps(
  mine: readonly BoardRide[],
  homeDestinationId: string | null | undefined,
  cars: readonly { id: string; base_location_id?: string | null }[],
): AwayGap[] {
  const sorted = mine
    .filter((ride) => ride.id && ride.car_id && ride.starts_at && ride.ends_at && ride.status !== "cancelled")
    .sort((a, b) => Date.parse(a.starts_at!) - Date.parse(b.starts_at!) || a.id!.localeCompare(b.id!));
  return sorted.flatMap((out, index) => {
    const back = sorted.slice(index + 1).find((ride) => ride.car_id === out.car_id);
    const base = cars.find((car) => car.id === out.car_id)?.base_location_id ?? homeDestinationId;
    if (!back || !out.destination_id || out.destination_id === base || back.origin_id !== out.destination_id) return [];
    if (dateKey(out.ends_at!) !== dateKey(back.starts_at!) || Date.parse(back.starts_at!) <= Date.parse(out.ends_at!)) return [];
    return [{ rideId: out.id!, carId: out.car_id!, from: out.ends_at!, until: back.starts_at!, place: out.destination_name ?? "" }];
  });
}

/** Does `[startsAt, endsAt)` share any time with the gap? */
export function inGap(gap: AwayGap, carId: string | null, startsAt: string | null, endsAt: string | null): boolean {
  return carId === gap.carId && !!startsAt && !!endsAt && Date.parse(startsAt) < Date.parse(gap.until) && Date.parse(endsAt) > Date.parse(gap.from);
}
