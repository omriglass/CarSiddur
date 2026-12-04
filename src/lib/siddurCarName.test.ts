import { describe, expect, it } from "vitest";

import { tv } from "@/i18n/he";

import { carOnDay, carReplacedKey, siddurCarName, siddurCarParts } from "./siddurCarName";

describe("siddurCarName", () => {
  it("adds the active code", () => {
    expect(siddurCarName({ name: "A", access_code: "0123" })).toBe(tv("siddurCar.withCode", { name: "A", code: "⁦0123⁩" }));
    // REQ item 264: a replacement with no code shows its name alone, never the regular car's code.
    expect(siddurCarName({ name: "A", access_code: "0123", is_replaced: true, replacement_code: null }))
      .toBe(tv("siddurCar.replacementName", { name: "A" }));
    expect(siddurCarName({ name: "A", access_code: "0123", is_replaced: true, replacement_code: "4567" }))
      .toBe(tv("siddurCar.withCode", { name: tv("siddurCar.replacementName", { name: "A" }), code: "⁦4567⁩" }));
  });

  it("splits the label so a narrow header can keep the code on its own line", () => {
    expect(siddurCarParts({ name: "A", access_code: "0123", is_replaced: true, replacement_code: "4567" }))
      .toEqual({ name: "A", replaced: true, code: "4567", plate: null });
    expect(siddurCarParts({ name: "A", access_code: "0123", is_replaced: true, replacement_code: null }).code).toBeNull();
  });

  it("shows the name alone for a car with no code", () => {
    expect(siddurCarName({ name: "A", access_code: null })).toBe("A");
  });

  // RC2 (owner 2026-11-26 / 2026-12-04): "(חלופי)" per day; the code only on today and later days while it is on.
  describe("carOnDay", () => {
    const car = { id: "c", name: "A", access_code: "0123", is_replaced: true, replacement_code: "4567", replacement_plate: "1234567" };
    const days = new Map([[carReplacedKey("c", "2026-12-03"), "7654321"], [carReplacedKey("c", "2026-12-05"), "1234567"]]);
    it("a past replaced day: the tag and that day's plate, no code", () => {
      expect(siddurCarParts(carOnDay(car, days, "2026-12-03", "2026-12-04"))).toEqual({ name: "A", replaced: true, code: null, plate: "7654321" });
    });
    it("today or later while on: the replacement's code", () => {
      expect(siddurCarParts(carOnDay(car, days, "2026-12-05", "2026-12-04"))).toEqual({ name: "A", replaced: true, code: "4567", plate: "1234567" });
    });
    it("a day it was not replaced: the car's own code", () => {
      expect(siddurCarParts(carOnDay(car, days, "2026-12-01", "2026-12-04"))).toEqual({ name: "A", replaced: false, code: "0123", plate: null });
    });
    it("a past replaced day of a car back to normal: the tag, no code", () => {
      expect(siddurCarParts(carOnDay({ ...car, is_replaced: false, replacement_code: null }, days, "2026-12-03", "2026-12-04")).code).toBeNull();
    });
    it("without the day data the live switch decides", () => {
      expect(carOnDay(car, undefined, "2026-12-01", "2026-12-04")).toBe(car);
    });
  });
});
