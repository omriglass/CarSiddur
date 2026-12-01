import { describe, expect, it } from "vitest";

import { he } from "@/i18n/he";
import { driverNotAssignableText } from "./driverNotAssignable";
import { toAppError } from "./rpc";

describe("driverNotAssignableText (R24B12)", () => {
  it("gives the reason with the name, and what to do", () => {
    const text = driverNotAssignableText(JSON.stringify({ reason: "own_request", name: "Dana" }));
    expect(text?.message.startsWith(`${he.errors.rideDriverNotAssignable} — `)).toBe(true);
    expect(text?.message).toContain("Dana");
    expect(text?.todo).toContain("Dana");
  });
  it("keeps the generic text for no detail or an unknown reason", () => {
    expect(driverNotAssignableText(null)).toBeNull();
    expect(driverNotAssignableText("{\"reason\":\"other\"}")).toBeNull();
    expect(driverNotAssignableText("not json")).toBeNull();
  });
  it("reaches the toast through toAppError", () => {
    const error = toAppError({ code: "P0001", message: "ride_driver_not_assignable", details: JSON.stringify({ reason: "reservation", name: null }) });
    expect(error.message).toContain(he.errors.rideDriverWhy.reservation.reason);
    expect(error.description).toBe(he.errors.rideDriverWhy.reservation.todo);
  });
});
