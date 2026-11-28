import { describe, expect, it } from "vitest";

import { carSwapAskedForCar, carSwapConfirmDisabled, carSwapFromOptions, carSwapUntilOptions, carSwapSeriesRangeLabel, groupCarSwapRidesByCar } from "./dialogView";

import type { CarSwapPreview, CarSwapRide, CarSwapSeries } from "./schema";

function ride(overrides: Partial<CarSwapRide> = {}): CarSwapRide {
  return {
    ride_id: "ride-1",
    car_id: "car-a",
    starts_at: "2026-09-24T06:00:00Z",
    ends_at: "2026-09-24T07:00:00Z",
    driver_name: "יואב",
    label: "חיפה",
    series_id: null,
    series_index: null,
    series_count: null,
    ...overrides,
  };
}

describe("groupCarSwapRidesByCar", () => {
  it("splits the flat rides array into the two cars' own groups, in carA/carB order", () => {
    const rides = [ride({ ride_id: "r1", car_id: "car-a" }), ride({ ride_id: "r2", car_id: "car-b" }), ride({ ride_id: "r3", car_id: "car-a" })];
    const groups = groupCarSwapRidesByCar(rides, { id: "car-a", name: "Car A" }, { id: "car-b", name: "Car B" });
    expect(groups).toHaveLength(2);
    const [groupA, groupB] = groups;
    expect(groupA).toMatchObject({ carId: "car-a", carName: "Car A" });
    expect(groupA!.rides.map((r) => r.ride_id)).toEqual(["r1", "r3"]);
    expect(groupB!.rides.map((r) => r.ride_id)).toEqual(["r2"]);
  });

  it("returns an empty rides array for a car with nothing to move (A2: one-way swap)", () => {
    const rides = [ride({ ride_id: "r1", car_id: "car-a" })];
    const groups = groupCarSwapRidesByCar(rides, { id: "car-a", name: "Car A" }, { id: "car-b", name: "Car B" });
    expect(groups[1]!.rides).toEqual([]);
  });
});

describe("carSwapSeriesRangeLabel", () => {
  function series(overrides: Partial<CarSwapSeries> = {}): CarSwapSeries {
    return { series_id: "s1", car_id: "car-a", days: ["2026-09-14", "2026-09-17"], first_day: "2026-09-14", last_day: "2026-09-17", ...overrides };
  }

  it("renders one series' first/last day with their weekday letters", () => {
    expect(carSwapSeriesRangeLabel([series()])).toBe("ב׳ 14.9 – ה׳ 17.9");
  });

  it("joins several series' ranges", () => {
    expect(carSwapSeriesRangeLabel([series(), series({ series_id: "s2", first_day: "2026-09-15", last_day: "2026-09-16" })])).toBe(
      "ב׳ 14.9 – ה׳ 17.9; ג׳ 15.9 – ד׳ 16.9",
    );
  });

  it("returns an empty string for no series", () => {
    expect(carSwapSeriesRangeLabel([])).toBe("");
  });
});

describe("carSwapConfirmDisabled", () => {
  function preview(overrides: Partial<CarSwapPreview> = {}): CarSwapPreview {
    return { fingerprint: "f1", rides: [], series: [], blockers: [], notices: [], can_swap: true, notify: true, ...overrides };
  }

  it("is disabled while there is no preview yet", () => {
    expect(carSwapConfirmDisabled(undefined)).toBe(true);
  });

  it("is disabled when the preview itself says the swap can't go through", () => {
    expect(carSwapConfirmDisabled(preview({ can_swap: false }))).toBe(true);
  });

  it("is enabled once a preview allows the swap", () => {
    expect(carSwapConfirmDisabled(preview({ can_swap: true }))).toBe(false);
  });
});

describe("carSwapFromOptions (REQ §13.180)", () => {
  it("offers each later ride's start hour once, sorted; the first start is the whole day", () => {
    // X, Y 08:00; Z 13:00; W 14:30 (Asia/Jerusalem, UTC+3 in September)
    const rides = [
      ride({ ride_id: "w", starts_at: "2026-09-24T11:30:00Z" }), ride({ ride_id: "x", starts_at: "2026-09-24T05:00:00Z" }),
      ride({ ride_id: "y", car_id: "car-b", starts_at: "2026-09-24T05:00:00Z" }), ride({ ride_id: "z", starts_at: "2026-09-24T10:00:00Z" }),
    ];
    expect(carSwapFromOptions(rides)).toEqual(["13:00", "14:30"]);
    expect(carSwapFromOptions([])).toEqual([]);
  });
});

describe("carSwapAskedForCar (REQ item 213)", () => {
  it("lists each person once, in ride order; rides from an older server have none", () => {
    const rides = [ride({ ride_id: "x", asked_for_car: ["דנה"] }), ride({ ride_id: "y" }), ride({ ride_id: "z", asked_for_car: ["דנה", "יואב"] })];
    expect(carSwapAskedForCar(rides)).toEqual(["דנה", "יואב"]);
    expect(carSwapAskedForCar([ride({ ride_id: "y" })])).toEqual([]);
  });
});

describe("carSwapUntilOptions (SB6)", () => {
  const ride = (from: string, to: string) => ({ starts_at: `2026-11-30T${from}:00+02:00`, ends_at: `2026-11-30T${to}:00+02:00` }) as CarSwapRide;
  it("offers the day's end hours after the start, without the last", () => {
    const rides = [ride("08:00", "12:00"), ride("13:00", "14:00"), ride("14:30", "16:00")];
    expect(carSwapUntilOptions(rides, null)).toEqual(["12:00", "14:00"]);
    expect(carSwapUntilOptions(rides, "13:00")).toEqual(["14:00"]);
  });
});
