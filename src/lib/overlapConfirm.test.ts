import { describe, expect, it } from "vitest";

import { askMaintenanceOverlap, isMaintenanceRefusal, maintenanceQuestionText } from "./overlapConfirm";
import { AppError } from "./rpc";

describe("isMaintenanceRefusal", () => {
  it("knows the single-day and multi-day maintenance refusals, nothing else", () => {
    expect(isMaintenanceRefusal(new AppError("ride_maintenance", "x"))).toBe(true);
    expect(isMaintenanceRefusal(new AppError("series_car_unavailable", "x", undefined, '{"kind":"maintenance"}'))).toBe(true);
    expect(isMaintenanceRefusal(new AppError("series_car_unavailable", "x", undefined, '{"kind":"ride"}'))).toBe(false);
    expect(isMaintenanceRefusal(new AppError("ride_overlap", "x"))).toBe(false);
  });

  it("never goes ahead without the dialog", async () => {
    await expect(askMaintenanceOverlap(new AppError("ride_maintenance", "x"))).resolves.toBe(false);
  });
});

describe("maintenanceQuestionText (R23U1)", () => {
  const detail = (d: object) => new AppError("ride_maintenance", "x", undefined, JSON.stringify({ kind: "maintenance", ...d }));
  it("names the hours and the note", () => {
    expect(maintenanceQuestionText(detail({ starts_at: "2026-11-30T07:00:00Z", ends_at: "2026-11-30T11:00:00Z", note: "טיפול 30,000" })))
      .toBe("הרכב רשום לטיפול \u206609:00–13:00\u2069 (טיפול 30,000). לשבץ בכל זאת?");
  });
  it("without a note, only the hours; over several days, the days too", () => {
    expect(maintenanceQuestionText(detail({ starts_at: "2026-11-30T07:00:00Z", ends_at: "2026-11-30T11:00:00Z", note: " " })))
      .toBe("הרכב רשום לטיפול \u206609:00–13:00\u2069. לשבץ בכל זאת?");
    expect(maintenanceQuestionText(detail({ starts_at: "2026-11-30T07:00:00Z", ends_at: "2026-12-01T11:00:00Z" })))
      .toContain("ב׳ 30.11 09:00 – ג׳ 1.12 13:00");
  });
  it("no period: the generic question stands", () => {
    expect(maintenanceQuestionText(new AppError("ride_maintenance", "x"))).toBeNull();
    expect(maintenanceQuestionText(new AppError("ride_maintenance", "x", undefined, "ride_conflicts_with_maintenance"))).toBeNull();
  });
});
