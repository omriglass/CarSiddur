import { describe, expect, it } from "vitest";

import type { BoardRide } from "@/features/siddur/api";

import { alongsideMyRides } from "./alongside";

const ride = (id: string, from: string, until: string, extra: Partial<BoardRide> = {}) =>
  ({ id, car_id: "car", status: "confirmed", starts_at: from, ends_at: until, served: [], ...extra }) as BoardRide;

describe("alongsideMyRides", () => {
  const mine = ride("mine", "2026-12-03T07:00:00Z", "2026-12-05T18:00:00Z");

  it("lists a maintenance period and a reservation on my car during my ride", () => {
    const reservation = ride("hold", "2026-12-04T12:00:00Z", "2026-12-04T13:00:00Z");
    const result = alongsideMyRides([mine], [mine, reservation], [
      { id: "service", car_id: "car", starts_at: "2026-12-04T07:00:00Z", ends_at: "2026-12-04T09:00:00Z" },
    ]);
    expect(result.get("mine")?.map((item) => item.kind)).toEqual(["maintenance", "reservation"]);
  });

  it("ignores other cars, other times and cancelled rides", () => {
    const result = alongsideMyRides([mine], [
      ride("otherCar", "2026-12-04T07:00:00Z", "2026-12-04T09:00:00Z", { car_id: "x" }),
      ride("after", "2026-12-05T18:00:00Z", "2026-12-05T19:00:00Z"),
      ride("gone", "2026-12-04T07:00:00Z", "2026-12-04T09:00:00Z", { status: "cancelled" }),
    ], []);
    expect(result.size).toBe(0);
  });
});
