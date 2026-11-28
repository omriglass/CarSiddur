import { describe, expect, it } from "vitest";

import { trimmedReservation } from "./reservationOverride";

const at = (time: string) => `2026-11-30T${time}:00.000Z`;
const span = (from: string, to: string) => ({ startsAt: at(from), endsAt: at(to) });

describe("trimmedReservation", () => {
  it("keeps the part after the ride, past the turnaround", () => {
    expect(trimmedReservation(span("08:00", "14:00"), span("08:00", "10:00"), 30)).toEqual(span("10:30", "14:00"));
  });
  it("keeps the part before the ride", () => {
    expect(trimmedReservation(span("08:00", "14:00"), span("12:00", "15:00"), 30)).toEqual(span("08:00", "11:30"));
  });
  it("keeps the longer part when the ride is in the middle", () => {
    expect(trimmedReservation(span("08:00", "18:00"), span("09:00", "10:00"), 30)).toEqual(span("10:30", "18:00"));
  });
  it("is null when nothing is left", () => {
    expect(trimmedReservation(span("08:00", "10:00"), span("08:00", "10:00"), 30)).toBeNull();
  });
});
