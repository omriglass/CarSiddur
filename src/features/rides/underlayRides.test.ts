import { describe, expect, it } from "vitest";

import { underlayRideIds } from "./servedOf";

// DB3-R: an empty שמירת זמן kept under a ride is drawn behind it, never a conflict.
const ride = (id: string, from: string, to: string, extra: Record<string, unknown> = {}) => ({
  id, car_id: "car-1", starts_at: `2026-12-07T${from}:00Z`, ends_at: `2026-12-07T${to}:00Z`, status: "confirmed",
  served: [] as unknown[], auto_relocation: false, driver_id: null, people: [] as unknown[], ...extra,
}) as never;

describe("underlayRideIds", () => {
  it("marks an empty reservation that shares time with a ride on its car", () => {
    const rides = [ride("hold", "07:00", "11:00"), ride("real", "08:00", "09:00", { driver_id: "p1", served: [{ request_id: "q" }] })];
    expect([...underlayRideIds(rides)]).toEqual(["hold"]);
  });

  it("not a named reservation, another car, a touching ride or a cancelled one", () => {
    const rides = [
      ride("named", "07:00", "11:00", { people: [{ key: "x" }] }),
      ride("other-car", "07:00", "11:00", { car_id: "car-2" }),
      ride("touching", "11:00", "12:00"),
      ride("real", "08:00", "11:00", { driver_id: "p1", served: [{ request_id: "q" }] }),
      ride("cancelled", "08:00", "09:00", { driver_id: "p2", served: [{ request_id: "q2" }], car_id: "car-2", status: "cancelled" }),
    ];
    expect(underlayRideIds(rides).size).toBe(0);
  });
});
