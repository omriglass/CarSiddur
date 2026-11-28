// DB3 (owner 2026-11-27/28): a sent proposal is drawn as if it were already done, but the ride it would move still holds
// its car until the answer. Those rides, to be drawn faded in their own car. Pure.
import { servedOf } from "../applySolve";

import type { BoardRide, ProposalRow } from "../api";
import type { DraftPlacement } from "./draftOverlay";

export interface HeldRide {
  proposalId: string;
  ride: BoardRide;
}

const UNANSWERED = new Set<ProposalRow["status"]>(["sent", "accepted"]);

export function heldRides(
  proposals: readonly ProposalRow[],
  rides: readonly BoardRide[],
  placements: readonly DraftPlacement[],
): HeldRide[] {
  const out = new Map<string, HeldRide>();
  for (const proposal of proposals) {
    if (!UNANSWERED.has(proposal.status) || !proposal.request_id) continue;
    // A merge: the guest's own ride (serving only them) is hidden behind the merged block.
    if (proposal.type === "merge") {
      for (const ride of rides) {
        const served = servedOf(ride);
        if (!ride.id || ride.id === proposal.ride_id || !served.length || !served.every((entry) => entry.request_id === proposal.request_id)) continue;
        out.set(ride.id, { proposalId: proposal.id, ride });
      }
      continue;
    }
    // A change that moves a placed ride (the ride itself is drawn at the proposed car and time).
    const placement = placements.find((p) => p.proposalId === proposal.id);
    const ride = placement?.replacesRideId ? rides.find((r) => r.id === placement.replacesRideId) : undefined;
    if (!placement || !ride?.id) continue;
    if (ride.car_id === placement.carId && Date.parse(ride.starts_at ?? "") === Date.parse(placement.startsAt)
      && Date.parse(ride.ends_at ?? "") === Date.parse(placement.endsAt)) continue;
    out.set(ride.id, { proposalId: proposal.id, ride });
  }
  return [...out.values()].filter(({ ride }) => ride.status !== "cancelled" && !!ride.car_id && !!ride.starts_at && !!ride.ends_at);
}
