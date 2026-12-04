import { describe, expect, it } from "vitest";

import { reservationDropDetail } from "./reservationOverride";

describe("reservationDropDetail", () => {
  const res = { id: "r1", startsAt: "2026-12-07T07:00:00.000Z", endsAt: "2026-12-07T12:00:00.000Z", canKeep: true, names: [] as string[] };
  it("keeps both sides of a ride in the middle, with the turnaround", () => {
    const d = reservationDropDetail(res, { startsAt: "2026-12-07T09:00:00.000Z", endsAt: "2026-12-07T10:00:00.000Z" }, 30);
    expect(d.before).toEqual(["2026-12-07T07:00:00.000Z", "2026-12-07T08:30:00.000Z"]);
    expect(d.after).toEqual(["2026-12-07T10:30:00.000Z", "2026-12-07T12:00:00.000Z"]);
    expect(d.can_keep).toBe(true);
  });
  it("offers no side shorter than 15 minutes", () => {
    const d = reservationDropDetail(res, { startsAt: "2026-12-07T07:30:00.000Z", endsAt: "2026-12-07T11:30:00.000Z" }, 30);
    expect(d.before).toBeNull();
    expect(d.after).toBeNull();
  });
  it("carries the people for the named question", () => {
    expect(reservationDropDetail({ ...res, canKeep: false, names: ["Dana"] }, { startsAt: res.startsAt, endsAt: res.endsAt }, 30).names).toEqual(["Dana"]);
  });
});
