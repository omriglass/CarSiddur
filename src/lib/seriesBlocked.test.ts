import { describe, expect, it } from "vitest";

import { he } from "@/i18n/he";
import { toAppError } from "@/lib/rpc";

import { seriesBlockedText } from "./seriesBlocked";

const at = { starts_at: "2026-12-03T06:15:00Z", ends_at: "2026-12-03T13:00:00Z" };
const text = (extra: object) => seriesBlockedText(JSON.stringify({ ...at, ...extra }));

describe("seriesBlockedText (DB3)", () => {
  it("names the blocking ride, its day, owner and hours", () => {
    const result = text({ kind: "ride", name: "דנה" });
    expect(result).toContain("דנה");
    expect(result).toContain("3.12");
    expect(result).toContain("08:15–15:00");
    // R23B5: the range is one left-to-right piece, so a right-to-left toast keeps it in order
    expect(result).toContain("\u206608:15–15:00\u2069");
  });

  it("words a reservation with nobody named, a maintenance block and a car left elsewhere", () => {
    expect(text({ kind: "ride", name: null })).toContain("שמירת זמן");
    expect(text({ kind: "maintenance" })).toContain("טיפול");
    expect(text({ kind: "away", name: "דנה", place: "רעננה" })).toContain("ברעננה");
  });

  it("keeps the generic text when nothing can be named", () => {
    expect(seriesBlockedText("car_busy")).toBeNull();
    const refusal = { code: "MDR03", message: "series_car_unavailable" };
    expect(toAppError({ ...refusal, details: "series_incomplete" }).message).toBe(he.errors.seriesCarUnavailable);
    expect(toAppError({ ...refusal, details: JSON.stringify({ ...at, kind: "ride", name: "דנה" }) }).message).toContain("דנה");
  });
});
