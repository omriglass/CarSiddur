// A member moving / resizing their own ride on a grid — one implementation for the siddur table and the "my rides"
// week view (owner 2026-10-11: dragging must behave the same in both). REQ: members move their own future rides to a
// free slot on the same local day; a collision offers another free car or - only after talking to them - asks the drivers
// in the way to make room (REQ §13.203, `useMakeRoom`) - except a ride that only ends less than the turnaround before the
// car's next one, which asks the mover (REQ §13.190).
import { carUserIds, mayUseCar } from "@/lib/carOwners";
import { useQueryClient } from "@tanstack/react-query";
import { fromZonedTime } from "date-fns-tz";
import { useRef, useState } from "react";
import { toast } from "sonner";

import { usePrivateCarUsers } from "@/features/cars/hooks";
import { useCarSeatConfigs, useCars, useMaintenanceBlocks } from "@/features/fleet/hooks";
import { useDepartmentSettings, useEditRideMutation } from "@/features/sadran/hooks";
import type { EditRideInput } from "@/features/sadran/api";
import type { Week } from "@/features/siddur/api";
import { useBoardRides } from "@/features/siddur/hooks";
import { siddurKeys } from "@/features/siddur/queryKeys";
import { conflictingRides, moveOnRideDay, shortTurnaroundNeighbours } from "@/features/siddur/rideEditing";
import { he, tv } from "@/i18n/he";
import { withFreedCarChoice } from "@/lib/appSurface";
import { askShortTurnaround } from "@/lib/shortTurnaround";
import { dateKey, formatTime, TZ } from "@/lib/time";
import { effectiveWeekSettings } from "@/lib/weekSettings";

import type { RideMove } from "./api";
import { editRidePreview } from "./freedCarRequests";
import { useRideChanges } from "./hooks";
import { useFreedCarGate } from "./useFreedCar";
import { canMoveOntoMyCar, ownCarMoveBody, rideDayPublished } from "./ownCarMove";
import { isRideRelated, rideMovableByMember } from "./relatedRide";
import { isRideDayEditable } from "./rideDayEditable";
import { servedOf } from "./servedOf";
import type { BoardRide } from "./api";
import { chainNeighbours, chainPairKey, chainTripOf } from "./chainSuggest";
import { memberMergeTarget } from "./memberMerge";
import { useMakeRoom } from "./useMakeRoom";
import { useMemberMerge } from "./useMemberMerge";
import { useOwnCarMove } from "./useOwnCarMove";

export interface MemberRideMovesOptions {
  departmentId: string | undefined;
  weekStart: string | undefined;
  /** The shown week's row (phase, published days). */
  week: Pick<Week, "phase" | "published_days" | "settings_overrides"> | null | undefined;
  profileId: string | undefined;
  /** REQ §13.127 (b): ids of the requests the member requested or filed (`useMyRequests`) — a ride serving one is theirs to move. */
  myRequestIds?: ReadonlySet<string>;
  /** The viewer is a member of this department (only members edit their rides). */
  isMember: boolean;
  now: Date;
  /** After a move was saved or a collision request was sent (e.g. close the open ride sheet). */
  onDone?: () => void;
}

export function useMemberRideMoves({ departmentId, weekStart, week, profileId, myRequestIds, isMember, now, onDone }: MemberRideMovesOptions) {
  const queryClient = useQueryClient();
  const boardRidesQuery = useBoardRides(departmentId, weekStart);
  const changesQuery = useRideChanges(departmentId, weekStart, { scoped: true });
  const carsQuery = useCars(departmentId);
  // PE1 (REQ item 263): besides the owners, whoever the private car's level lets use it moves its rides
  const privateCarUsers = usePrivateCarUsers(weekStart ? departmentId : undefined, weekStart) // SW1: not first without the week;
  const maintenanceQuery = useMaintenanceBlocks(departmentId);
  const seatsQuery = useCarSeatConfigs(departmentId);
  const settingsQuery = useDepartmentSettings(departmentId);
  const editMutation = useEditRideMutation();
  const makeRoom = useMakeRoom({ onDone });
  const freedGate = useFreedCarGate();
  // REQ §13.129 (a): a drag of someone else's ride onto my private car waits for the owner's confirmation.
  const [ownCarMove, setOwnCarMove] = useState<RideMove | null>(null);
  const { myCars } = useOwnCarMove(profileId);
  // REQ §13.175 (d): my ride dropped onto someone's pickup / drop-off takes them along.
  const memberMerge = useMemberMerge({ departmentId, weekStart, onDone });

  const rides = boardRidesQuery.data ?? [];
  const pendingChanges = changesQuery.data ?? [];
  // REQ §13.108 D1: the shown week's override of the turnaround buffer wins over the department's.
  const turnaroundMinutes = effectiveWeekSettings(settingsQuery.data, week ?? null).turnaroundMinutes;
  const weekEditable = isMember && (week?.phase === "live" || week?.phase === "published");

  /**
   * A ride of today or a later day that is mine (REQ §13.127 b: I drive it, it serves a request I made or filed, I am a named passenger, or
   * it is on my private car) whose requests let a member move it (`rideMovableByMember`: keeping the car, my own one-way,
   * anyone riding along — REQ §13.179 a) — on a published day, with no change request pending.
   * The server's `edit_ride` member branch is the same rule.
   */
  function ownsEditableRide(rideId: string): boolean {
    const ride = rides.find((r) => r.id === rideId);
    if (!ride?.starts_at || !weekEditable) return false;
    if (!(week?.published_days?.includes(dateKey(ride.starts_at)) ?? true)) return false;
    if (!rideMovableByMember(ride)) return false;
    const car = carsQuery.data?.find((c) => c.id === ride.car_id);
    const related = isRideRelated({ ride, profileId, myRequestIds: myRequestIds ?? new Set(), carOwnerIds: carUserIds(car, privateCarUsers) })
      // REQ §13.205 (b): with the department's "anyone edits rides" switch on, any member moves any shared-car ride it serves
      || (!!settingsQuery.data?.anyone_edits_rides && car?.type !== "temporary" && servedOf(ride).some((entry) => !!entry.request_id));
    return related && isRideDayEditable(ride.starts_at, now)
      && !pendingChanges.some((c) => c.ride_id === rideId);
  }

  /**
   * REQ §13.129 (a): a ride that is not mine to move, but I own an active private car it can go onto (published day, today or later,
   * no relay leg, no change request pending) — draggable, onto my own private cars only.
   */
  function movableOntoMyCar(rideId: string): boolean {
    const ride = rides.find((r) => r.id === rideId);
    if (!ride || !weekEditable || ownsEditableRide(rideId) || pendingChanges.some((c) => c.ride_id === rideId)) return false;
    return canMoveOntoMyCar({ ride, myCarIds: myCars.map((car) => car.id), dayPublished: rideDayPublished(week, ride.starts_at), now });
  }
  const canDragRide = (rideId: string) => ownsEditableRide(rideId) || movableOntoMyCar(rideId);

  async function saveMove(move: RideMove) {
    const ride = rides.find((r) => r.id === move.rideId);
    if (!ride || !departmentId || !weekStart || !ride.origin_id || !ride.destination_id) return;
    const foreign = !ownsEditableRide(move.rideId);
    if (foreign) {
      if (!movableOntoMyCar(move.rideId) || !myCars.some((car) => car.id === move.carId)) return;
      setOwnCarMove(move);
      return;
    }
    await persistMove(move);
  }

  async function persistMove(move: RideMove) {
    const ride = rides.find((r) => r.id === move.rideId);
    if (!ride || !departmentId || !weekStart || !ride.origin_id || !ride.destination_id) return;
    let allowShortTurnaround = false;
    if (ownsEditableRide(move.rideId)) {
      const conflicts = conflictingRides(move, rides, turnaroundMinutes);
      const target = memberMergeTarget(conflicts, profileId);
      // CM1 phase 2: onto another ride of mine - one chained ride when the server says so, else the ordinary move
      if (target && (!target.own || (await memberMerge.start(ride, target)))) {
        if (!target.own) void memberMerge.start(ride, target);
        return;
      }
      // REQ §13.190 (two-sided, PR3): only a turnaround is in the way — go ahead after "סיכמת עם X שנוסע/ת לפניך?" /
      // "תיאמתם עם X…?" (no question about a ride that is mine)
      const sides = shortTurnaroundNeighbours(move, rides, turnaroundMinutes);
      if (sides) {
        const nameOf = (r: (typeof rides)[number]) => r.driver_name ?? servedOf(r).find((entry) => entry.requester)?.requester ?? null;
        if (sides.before && sides.before.driver_id !== profileId
          && !(await askShortTurnaround({ side: "before", at: formatTime(new Date(sides.before.ends_at as string)), name: nameOf(sides.before) }))) return;
        if (sides.next && sides.next.driver_id !== profileId
          && !(await askShortTurnaround({ at: formatTime(new Date(sides.next.starts_at as string)), name: nameOf(sides.next) }))) return;
        allowShortTurnaround = true;
      } else if (conflicts.length) {
        void makeRoom.startMove({ departmentId, weekStart }, move, freeCarFor(move), keepCarFor(move));
        return;
      }
    }
    const input = { id: move.rideId, department_id: departmentId, week_start: weekStart, car_id: move.carId,
      starts_at: move.startsAt, ends_at: move.endsAt, origin_id: ride.origin_id, destination_id: ride.destination_id,
      driver_id: ride.driver_id, ...(allowShortTurnaround ? { allow_short_turnaround: true } : {}) };
    // FC1 (REQ item 231): a move that frees the car for someone waiting asks first ("הרכב יתפנה לאחרים")
    await freedGate.run(editRidePreview(input, move.expectedVersion), (keepOut) => void saveEdit(input, move.expectedVersion, keepOut));
  }

  async function saveEdit(input: EditRideInput, expectedVersion: number, keepOut = false) {
    if (!departmentId || !weekStart) return;
    try {
      // REQ item 237: "לשמור בלי להעביר את הרכב" — the save's calls carry the keep header
      await withFreedCarChoice(keepOut, () => editMutation.mutateAsync({ input, expectedVersion, departmentId, weekStart }));
      await queryClient.invalidateQueries({ queryKey: siddurKeys.boardRides(departmentId, weekStart) });
      await queryClient.invalidateQueries({ queryKey: siddurKeys.carLocations(departmentId, weekStart) });
      onDone?.();
      toast.success(he.rideEditing.saved);
      if (input.id) void suggestChain(input.id);
    } catch { /* Mutation displays the database validation error. */ }
  }

  // CM1 phase 4 (REQ item 260 d): after my move, another ride of mine next to it may chain with it - offered through the
  // usual chain dialog (with "לא עכשיו"), only when the server says it chains; a declined pair is not offered again here.
  const declinedChains = useRef(new Set<string>());
  async function suggestChain(rideId: string) {
    if (!departmentId || !weekStart || !profileId) return;
    const fresh = queryClient.getQueryData<BoardRide[]>(siddurKeys.boardRides(departmentId, weekStart)) ?? [];
    const moved = fresh.find((r) => r.id === rideId);
    const trip = moved ? chainTripOf(moved) : null;
    if (!moved || !trip) return;
    for (const other of chainNeighbours(trip, fresh, turnaroundMinutes, declinedChains.current).slice(0, 2)) {
      const ride = fresh.find((r) => r.id === other.rideId);
      if (!ride || !ownsEditableRide(ride.id as string) || !other.people.includes(`p:${profileId}`)) continue;
      // R22U1: the trip alone on its ride joins the other one (which may carry other people)
      const opened = other.alone
        ? await memberMerge.start(moved, { ride, requestId: other.requestId, name: "", own: true }, { suggested: true })
        : await memberMerge.start(ride, { ride: moved, requestId: trip.requestId, name: "", own: true }, { suggested: true });
      if (opened) { declinedChains.current.add(chainPairKey(trip.requestId, other.requestId)); return; }
    }
  }

  /** A drag / resize result: same day as the ride, the given car; `endMinutes` absent = keep the ride's length. */
  function moveRide(rideId: string, carId: string, startMinutes: number, endMinutes?: number) {
    const ride = rides.find((r) => r.id === rideId);
    if (!ride?.starts_at || !ride.ends_at || !canDragRide(rideId)) return;
    const duration = (Date.parse(ride.ends_at) - Date.parse(ride.starts_at)) / 60_000;
    const move = moveOnRideDay(ride, carId, startMinutes, endMinutes ?? startMinutes + duration);
    if (move) void saveMove(move);
  }

  function isValidTarget(rideId: string, carId: string, startMinutes: number, endMinutes: number): boolean {
    const ride = rides.find((r) => r.id === rideId);
    const car = carsQuery.data?.find((c) => c.id === carId);
    // A ride that is not mine goes only onto one of my own private cars.
    if (ride && !ownsEditableRide(rideId) && !(movableOntoMyCar(rideId) && myCars.some((own) => own.id === carId))) return false;
    if (!ride || !car || car.status !== "active" || (car.type === "temporary" && !mayUseCar(car, profileId, privateCarUsers) && carId !== ride.car_id)) return false;
    // A one-way leaves this very car at its destination: it never moves to another car.
    if (carId !== ride.car_id && servedOf(ride).some((entry) => entry.car_mode === "relay")) return false;
    const move = moveOnRideDay(ride, carId, startMinutes, endMinutes);
    if (!move || !isRideDayEditable(move.startsAt, now)) return false;
    const buffer = turnaroundMinutes;
    const conflicts = conflictingRides(move, rides, buffer);
    // REQ §13.175 (d): onto someone's pickup / drop-off = take them along (my ride itself does not move there)
    if (conflicts.length && ownsEditableRide(rideId) && memberMergeTarget(conflicts, profileId)) return true;
    if (conflicts.length && !(ownsEditableRide(rideId) && shortTurnaroundNeighbours(move, rides, buffer))) return false;
    const served = servedOf(ride);
    const need = served.reduce((sum, entry) => ({ adults: sum.adults + entry.adults, child: sum.child + entry.child_seats, boosters: sum.boosters + entry.boosters }), { adults: served.length && !served.some((entry) => entry.role === "driver") ? 1 : 0, child: 0, boosters: 0 });
    return (seatsQuery.data ?? []).some((config) => config.car_id === carId && config.adults >= Math.max(1, need.adults) && config.child_seats >= need.child && config.boosters >= need.boosters);
  }

  /** Never offered as a free car; moving there by hand asks instead (DB3). */
  function inMaintenance(carId: string, move: RideMove): boolean {
    return (maintenanceQuery.data ?? []).some((block) => block.car_id === carId && Date.parse(move.startsAt) < Date.parse(block.ends_at)
      && Date.parse(move.endsAt) + turnaroundMinutes * 60_000 > Date.parse(block.starts_at));
  }

  function moveMinutes(move: RideMove) {
    const dayStart = Date.parse(fromZonedTime(`${dateKey(move.startsAt)}T00:00:00`, TZ).toISOString());
    return { startMinutes: Math.round((Date.parse(move.startsAt) - dayStart) / 60_000), endMinutes: Math.round((Date.parse(move.endsAt) - dayStart) / 60_000) };
  }

  /** REQ §13.203 (a): another shared car free for the same hours (the first by name), offered before asking anyone.
   *  R24B3: never the car the ride is already on — that is `keepCarFor`. */
  function freeCarFor(move: RideMove): { name: string; use: () => void } | null {
    const { startMinutes, endMinutes } = moveMinutes(move);
    const current = rides.find((r) => r.id === move.rideId)?.car_id;
    const car = (carsQuery.data ?? []).filter((c) => c.type === "shared" && c.id !== move.carId && c.id !== current)
      .sort((a, b) => a.name.localeCompare(b.name, "he"))
      .find((c) => !inMaintenance(c.id, move) && isValidTarget(move.rideId, c.id, startMinutes, endMinutes));
    return car ? { name: car.name, use: () => void persistMove({ ...move, carId: car.id }) } : null;
  }

  /** R24B3: the new hours on the car the ride is already on, when it is free then (a drop onto another car at other hours). */
  function keepCarFor(move: RideMove): { name: string; use: () => void } | null {
    const ride = rides.find((r) => r.id === move.rideId);
    if (!ride?.car_id || ride.car_id === move.carId) return null;
    const sameHours = ride.starts_at && ride.ends_at && Date.parse(ride.starts_at) === Date.parse(move.startsAt) && Date.parse(ride.ends_at) === Date.parse(move.endsAt);
    const car = (carsQuery.data ?? []).find((c) => c.id === ride.car_id);
    const { startMinutes, endMinutes } = moveMinutes(move);
    if (sameHours || !car || inMaintenance(car.id, move) || !isValidTarget(move.rideId, car.id, startMinutes, endMinutes)) return null;
    return { name: car.name, use: () => void persistMove({ ...move, carId: car.id }) };
  }

  const ownCarMoveRide = ownCarMove ? rides.find((r) => r.id === ownCarMove.rideId) : undefined;
  const ownCarName = myCars.find((car) => car.id === ownCarMove?.carId)?.name ?? "";
  const ownCarOwnerName = ownCarMoveRide ? (ownCarMoveRide.driver_name ?? servedOf(ownCarMoveRide).find((entry) => entry.requester)?.requester ?? "") : "";
  /** Props for the owner's verification `ConfirmDialog` before a foreign ride lands on their private car. */
  const ownCarDialog = {
    open: !!ownCarMove,
    onOpenChange: (open: boolean) => { if (!open) setOwnCarMove(null); },
    title: tv("rideEditing.ownCarMoveTitle", { name: ownCarOwnerName }),
    description: ownCarMoveBody(ownCarMoveRide?.driver_id, ownCarOwnerName, ownCarName),
    confirmLabel: he.rideEditing.ownCarMoveConfirm,
    loading: editMutation.isPending,
    onConfirm: () => {
      const move = ownCarMove;
      setOwnCarMove(null);
      if (move) void persistMove(move);
    },
  };

  return {
    /** FC1: "הרכב יתפנה לאחרים" before a move that gives the car to someone waiting (`FreedCarConfirmDialog`). */
    freedCarDialog: freedGate.dialog,
    ownsEditableRide,
    canDragRide,
    ownCarDialog,
    saveMove,
    moveRide,
    isValidTarget,
    /** REQ §13.203: the "car is taken" dialog (free car / make room) — render once. */
    makeRoomElement: makeRoom.element,
    /** REQ §13.175 (d): the "take them along" dialogs — render once next to the make-room dialog. */
    memberMergeElement: memberMerge.element,
    pendingChanges,
    turnaroundMinutes,
    saving: editMutation.isPending || makeRoom.pending,
  };
}
