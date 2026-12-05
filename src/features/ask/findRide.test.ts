import { describe, expect, it } from "vitest";

import type { BoardRide } from "@/features/siddur/api";

import { ridePlaceNames } from "./findRide";

const ride = (served: { request_id: string; destination: string | null }[], destination = "Home") =>
  ({ id: "r1", destination_name: destination, served, people: [] }) as unknown as BoardRide;

describe("ridePlaceNames", () => {
  it("names where the people go, not where a round trip's car ends (home)", () => {
    expect(ridePlaceNames(ride([{ request_id: "q1", destination: "Haifa" }]))).toBe("Haifa");
  });
  it("lists each place once, and falls back to the ride's own place", () => {
    expect(ridePlaceNames(ride([{ request_id: "q1", destination: "Haifa" }, { request_id: "q2", destination: "Haifa" }, { request_id: "q3", destination: "Afula" }])))
      .toBe("Haifa, Afula");
    expect(ridePlaceNames(ride([], "Zichron"))).toBe("Zichron");
  });
});
