import { describe, expect, it } from "vitest";
import { AUTO_SCROLL_MAX_STEP_PX, edgeScrollStep } from "./dragAutoScroll";

describe("edgeScrollStep", () => {
  it("does nothing in the middle", () => expect(edgeScrollStep(500, 0, 1000)).toBe(0));
  it("scrolls towards the start near the start edge", () => expect(edgeScrollStep(5, 0, 1000)).toBeLessThan(0));
  it("scrolls towards the end near the end edge and caps the speed", () => {
    expect(edgeScrollStep(995, 0, 1000)).toBeGreaterThan(0);
    expect(edgeScrollStep(5000, 0, 1000)).toBe(AUTO_SCROLL_MAX_STEP_PX);
  });
  it("ignores tiny scrollers", () => expect(edgeScrollStep(5, 0, 50)).toBe(0));
});

describe("edgeScrollRamp (R24U6)", () => {
  it("starts slow and reaches full speed after the ramp", async () => {
    const { AUTO_SCROLL_RAMP_MS, AUTO_SCROLL_START_SHARE, edgeScrollRamp } = await import("./dragAutoScroll");
    expect(edgeScrollRamp(0)).toBe(AUTO_SCROLL_START_SHARE);
    expect(edgeScrollRamp(AUTO_SCROLL_RAMP_MS / 2)).toBeLessThan(0.5);
    expect(edgeScrollRamp(AUTO_SCROLL_RAMP_MS)).toBe(1);
    expect(edgeScrollRamp(10 * AUTO_SCROLL_RAMP_MS)).toBe(1);
  });
});
