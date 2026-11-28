/**
 * SB5 (owner 2026-11-28): a move onto a "שמירת זמן" asks what to do with the reservation. These are the pure parts:
 * which part of the reservation could stay beside the moved ride.
 */
const QUARTER_MS = 15 * 60_000;

export interface Window {
  startsAt: string;
  endsAt: string;
}

/**
 * The longer part of the reservation left before or after the moved ride, keeping the turnaround between them and
 * staying on the 15-minute grid; `null` when less than 15 minutes would be left.
 */
export function trimmedReservation(reservation: Window, ride: Window, bufferMinutes: number): Window | null {
  const buffer = bufferMinutes * 60_000;
  const start = Date.parse(reservation.startsAt);
  const end = Date.parse(reservation.endsAt);
  const beforeEnd = Math.floor((Date.parse(ride.startsAt) - buffer) / QUARTER_MS) * QUARTER_MS;
  const afterStart = Math.ceil((Date.parse(ride.endsAt) + buffer) / QUARTER_MS) * QUARTER_MS;
  const before = Math.min(beforeEnd, end) - start;
  const after = end - Math.max(afterStart, start);
  if (Math.max(before, after) < QUARTER_MS) return null;
  return after >= before
    ? { startsAt: new Date(Math.max(afterStart, start)).toISOString(), endsAt: reservation.endsAt }
    : { startsAt: reservation.startsAt, endsAt: new Date(Math.min(beforeEnd, end)).toISOString() };
}
