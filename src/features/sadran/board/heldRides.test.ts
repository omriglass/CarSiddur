import { describe, expect, it } from "vitest";

import { heldRides } from "./heldRides";

import type { BoardRide, ProposalRow } from "../api";

const ride = (id: string, requestId: string) => ({ id, car_id: "a", status: "confirmed", starts_at: "2026-12-03T06:00:00Z",
  ends_at: "2026-12-03T14:00:00Z", served: [{ request_id: requestId, role: "driver", leg: "both" }] }) as unknown as BoardRide;
const merge = (status: ProposalRow["status"]) => ({ id: "p", type: "merge", status, request_id: "q", ride_id: "host" }) as ProposalRow;

describe("heldRides", () => {
  it("holds the guest's own ride while a merge is sent", () => {
    expect(heldRides([merge("sent")], [ride("host", "h"), ride("own", "q")], []).map((h) => h.ride.id)).toEqual(["own"]);
  });
  it("holds nothing for a draft or an answered-and-applied proposal", () => {
    for (const status of ["draft", "applied", "withdrawn"] as ProposalRow["status"][]) {
      expect(heldRides([merge(status)], [ride("own", "q")], [])).toEqual([]);
    }
  });
});
