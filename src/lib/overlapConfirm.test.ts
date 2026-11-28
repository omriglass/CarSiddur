import { describe, expect, it } from "vitest";

import { askMaintenanceOverlap, isMaintenanceRefusal } from "./overlapConfirm";
import { AppError } from "./rpc";

describe("isMaintenanceRefusal", () => {
  it("knows the single-day and multi-day maintenance refusals, nothing else", () => {
    expect(isMaintenanceRefusal(new AppError("ride_maintenance", "x"))).toBe(true);
    expect(isMaintenanceRefusal(new AppError("series_car_unavailable", "x", undefined, '{"kind":"maintenance"}'))).toBe(true);
    expect(isMaintenanceRefusal(new AppError("series_car_unavailable", "x", undefined, '{"kind":"ride"}'))).toBe(false);
    expect(isMaintenanceRefusal(new AppError("ride_overlap", "x"))).toBe(false);
  });

  it("never goes ahead without the dialog", async () => {
    await expect(askMaintenanceOverlap()).resolves.toBe(false);
  });
});
