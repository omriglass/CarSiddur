/**
 * A drop onto a "שמירת זמן" asks what to do with the reservation (REQ item 285). The pure part: what the question
 * offers, built from the board's data.
 */
const QUARTER_MS = 15 * 60_000;

export interface Window {
  startsAt: string;
  endsAt: string;
}

/**
 * DB3-R follow-up (owner 2026-12-04): the question for a drop outside a request's hours onto a "שמירת זמן" — the same
 * detail the server sends with `ride_over_reservation` (`_reservation_question`), built from the board's data. What
 * could stay mirrors the server's "shorten": before the ride with the turnaround, after the ride's own turnaround.
 */
export function reservationDropDetail(
  reservation: Window & { id: string; notes?: string | null; canKeep: boolean; names: readonly string[] },
  ride: Window,
  bufferMinutes: number,
): { reservation_id: string; starts_at: string; ends_at: string; notes: string | null; can_keep: boolean; names: string[];
     before: [string, string] | null; after: [string, string] | null } {
  const buffer = bufferMinutes * 60_000;
  const start = Date.parse(reservation.startsAt);
  const end = Date.parse(reservation.endsAt);
  const beforeEnd = Date.parse(ride.startsAt) - buffer;
  const afterStart = Date.parse(ride.endsAt) + buffer;
  return {
    reservation_id: reservation.id,
    starts_at: reservation.startsAt,
    ends_at: reservation.endsAt,
    notes: reservation.notes ?? null,
    can_keep: reservation.canKeep,
    names: [...reservation.names],
    before: beforeEnd - start >= QUARTER_MS ? [reservation.startsAt, new Date(beforeEnd).toISOString()] : null,
    after: end - afterStart >= QUARTER_MS ? [new Date(afterStart).toISOString(), reservation.endsAt] : null,
  };
}
