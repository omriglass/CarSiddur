import { describe, expect, it } from "vitest";

import type { BoardRide } from "@/features/siddur/api";

import { inGap, myAwayGaps } from "./awayGaps";

const ride = (id: string, from: string, to: string, origin: string, destination: string, car = "car1") => ({
  id, status: "confirmed", car_id: car, starts_at: `2026-10-13T${from}:00Z`, ends_at: `2026-10-13T${to}:00Z`,
  origin_id: origin, destination_id: destination, destination_name: destination,
}) as unknown as BoardRide;

describe("myAwayGaps", () => {
  const out = ride("a", "05:00", "06:00", "home", "x");
  const back = ride("b", "13:00", "14:00", "x", "home");

  it("is the time between my way there and my way back with the same car", () => {
    const [gap] = myAwayGaps([back, out], "home", []);
    expect(gap).toMatchObject({ rideId: "a", carId: "car1", from: out.ends_at, until: back.starts_at, place: "x" });
    expect(inGap(gap!, "car1", "2026-10-13T08:00:00Z", "2026-10-13T09:00:00Z")).toBe(true);
    expect(inGap(gap!, "car2", "2026-10-13T08:00:00Z", "2026-10-13T09:00:00Z")).toBe(false);
    expect(inGap(gap!, "car1", "2026-10-13T14:00:00Z", "2026-10-13T15:00:00Z")).toBe(false);
  });

  it("is nothing when the car stays at its base, or the way back is on another car or from another place", () => {
    expect(myAwayGaps([ride("a", "05:00", "06:00", "home", "home"), ride("b", "13:00", "14:00", "home", "home")], "home", [])).toEqual([]);
    expect(myAwayGaps([out, ride("b", "13:00", "14:00", "x", "home", "car2")], "home", [])).toEqual([]);
    expect(myAwayGaps([out, ride("b", "13:00", "14:00", "y", "home")], "home", [])).toEqual([]);
  });
});
