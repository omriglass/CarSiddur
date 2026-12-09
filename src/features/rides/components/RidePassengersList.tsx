import { useState } from "react";
import { ChevronRight } from "lucide-react";
import { toast } from "sonner";

import { ConfirmDialog } from "@/components/ConfirmDialog";
import { Button } from "@/components/ui/button";
import { he, tv } from "@/i18n/he";
import { parseRideRoute, type RoutePoint } from "@/lib/rideRoute";
import { formatTime } from "@/lib/time";

import { canRemoveRidePerson, legMarkedName, type RidePerson } from "../ridePeople";
import { baseRequestId, personDialogSetup, personWhereParts, rideLegs, rideNeedsStretches, statedHours, type StatedHour, type SummaryWords } from "../rideStretches";
import { statedHourLine } from "../statedHourLabel";
import type { ServedEntry } from "../servedOf";
import { useLeaveRideAsGuestMutation, useRemoveRidePassengerMutation, useRideDriverChoicesQuery, useRideOffRouteMarksQuery, useRideStretchesQuery } from "../hooks";
import { useConfirmRemovePerson } from "../useConfirmRemovePerson";
import { RidePersonDialog } from "./RidePersonDialog";
import { RemoveRequesterDialog } from "./RemoveRequesterDialog";
import { SetDriverAction } from "./SetDriverAction";

interface RidePassengersListProps {
  rideId: string | null;
  expectedVersion: number | null;
  people: readonly RidePerson[];
  /** The ride's served requests (`servedOf(ride)`) — a one-way rider reads "נגה (הלוך)" (REQ §13.178). */
  served: readonly ServedEntry[];
  /** Same authorization gate `add_ride_passengers()`/`remove_ride_person()` use — any department
   * member once the ride's week is public, or a Sadran/admin who manages it. Callers already
   * compute this to decide whether to show the "+ נוסע/ת" button (`showAddPassengers`), so it is
   * reused here rather than recomputed. */
  canManagePeople?: boolean;
  rideCancelled?: boolean;
  /** The ride's own `department_id`/`week_start` — scopes cache invalidation after a removal. */
  departmentId?: string | null;
  weekStart?: string | null;
  /** A merged ride on the board: requester and companion rows have no ✕ - removing a requester here withdraws
   * the request, so they leave through "הוצא מהנסיעה" in נסיעות מאוחדות instead (owner 2026-11-09). */
  requestRowsLocked?: boolean;
  /** REQ item 246 h: the ride's route (`BoardRide["route"]`) - each person's part of it in words, tap a name to edit. */
  route?: unknown;
  /** REQ item 246 h (phase 2d): the signed-in member - their own row as a guest on someone else's ride says "לצאת מהנסיעה". */
  viewerId?: string | null;
}

const WHERE_TINT = { on: "text-emerald-800 dark:text-emerald-300", off: "text-rose-800 dark:text-rose-300", plain: "" } as const;

const WORDS: SummaryWords = {
  outOnly: he.addPassengers.part.out,
  returnOnly: he.addPassengers.part.return,
  on: (name, time) => (time ? tv("rideStops.whereOnAt", { name, time }) : tv("rideStops.whereOn", { name })),
  off: (name, time) => (time ? tv("rideStops.whereOffAt", { name, time }) : tv("rideStops.whereOff", { name })),
};

/** People whose part of the ride is edited here (the driver drives it; a requester's part is their request's). */
const EDITABLE = new Set<RidePerson["source"]>(["companion", "child", "guest", "added"]);

/**
 * ONE list of everyone on the ride (owner decision 2026-09-14: "people added directly are
 * indistinguishable at a glance from request-filed ones") — driver first (marked, never
 * removable), then every served request's requester/companions/children/guests and every
 * directly `add_ride_passengers()`-added row, all read from the unified
 * `v_board_rides.people` (`../ridePeople.ts`). REQ item 246 h: the people summary - each name with how they ride
 * when it is not the whole ride ("רק הלוך", "↓ עין שמר (08:15)"), built from the stops view; tapping a name opens
 * how they ride, with "הסרה מהנסיעה" (no separate edit button).
 */
export function RidePassengersList({ rideId, expectedVersion, people, served, canManagePeople = false, rideCancelled = false, departmentId, weekStart, requestRowsLocked = false, route, viewerId }: RidePassengersListProps) {
  const mutation = useRemoveRidePassengerMutation();
  const points = parseRideRoute(route);
  // RP1 (owner 2026-11-21): also a round trip with no stop, so a one-way rider says "רק הלוך" / "רק חזור".
  const needsStretches = rideNeedsStretches(points);
  const stretchesQuery = useRideStretchesQuery(rideId, expectedVersion, needsStretches);
  const stretches = needsStretches ? stretchesQuery.data : undefined;
  const [editing, setEditing] = useState<RidePerson | null>(null);
  const [leaving, setLeaving] = useState<RidePerson | null>(null);
  // A row with no "איזה חלק מהנסיעה?" opens a dialog with the rest (set as driver, take off / leave)
  const [openPerson, setOpenPerson] = useState<RidePerson | null>(null);
  // REQ item 283: taking out someone who rides on their own request asks what happens to it
  const [removingOwn, setRemovingOwn] = useState<RidePerson | null>(null);
  const leave = useLeaveRideAsGuestMutation();
  // Silent drops item 3: a rider whose get-on / off place is no longer on the route is marked, and taking out a guest
  // whose places others get on / off at asks first.
  const offRoute = useRideOffRouteMarksQuery(rideId, expectedVersion, points.length >= 2).data ?? [];
  const { confirmRemove, dialog: removeDialog } = useConfirmRemovePerson();
  const choicesQuery = useRideDriverChoicesQuery(rideId, expectedVersion, canManagePeople && !rideCancelled && people.length > 0);
  const choices = canManagePeople && !rideCancelled ? choicesQuery.data : undefined;
  if (!people.length) return null;
  // the ride's own (main) request: its people do not "leave" a ride that is theirs
  const mainRequest = baseRequestId(points) ?? served.find((entry) => entry.role === "driver")?.request_id ?? null;
  const driverName = people.find((person) => person.source === "driver")?.display_name ?? "";

  const legs = rideLegs(points);
  // owner 2026-12-09: a place with a stated hour shows it ("עד 07:30 · ⚠ …"), not the estimate
  const stated = stretches ? statedHours(points, stretches) : new Map<string, StatedHour>();
  const time = (iso: string, point?: RoutePoint) => {
    const hour = point ? stated.get(`${point.leg}:${point.position}`) : undefined;
    return hour ? statedHourLine(hour) : formatTime(new Date(iso));
  };
  const canEditRows = canManagePeople && !rideCancelled && rideId != null && expectedVersion != null && legs.length > 0;
  const setup = editing ? personDialogSetup(editing, points, stretches) : null;
  const isLocked = (person: RidePerson) => requestRowsLocked && (person.source === "requester" || person.source === "companion");
  const isOwnGuestRow = (person: RidePerson) => !!viewerId && person.source === "requester" && person.person_id === viewerId && !!person.request_id
    && person.request_id !== mainRequest && rideId != null && expectedVersion != null && !rideCancelled;
  const isRemovable = (person: RidePerson) => !isOwnGuestRow(person) && rideId != null && expectedVersion != null
    && canRemoveRidePerson(person, { canManagePeople, rideCancelled }) && !isLocked(person);
  const canSetDriver = (person: RidePerson) => !!choices?.available && !!person.person_id;
  // RM1 (U3): taking myself off reads "לצאת מהנסיעה", never "הסרה מהנסיעה"
  const removeLabelFor = (person: RidePerson) => !!viewerId && person.person_id === viewerId && person.source !== "driver"
    ? he.addPassengers.leave : he.addPassengers.removeFromRide;

  async function removePerson(person: RidePerson) {
    if (rideId == null || expectedVersion == null) return;
    // a merged guest: their request leaves the ride; its places stay on the route (REQ item 284 a), so nobody
    // riding along loses a place and there is nothing to ask about them
    if (person.source === "requester" && person.request_id && person.request_id !== mainRequest) {
      setOpenPerson(null);
      setRemovingOwn(person);
      return;
    }
    if (!(await confirmRemove(rideId, expectedVersion, person.key, person.display_name))) return;
    mutation.mutate(
      { rideId, expectedVersion, key: person.key, departmentId: departmentId ?? "", weekStart: weekStart ?? "" },
      { onSuccess: () => { toast.success(he.addPassengers.removed); setOpenPerson(null); } },
    );
  }
  function leaveAsGuest(person: RidePerson) {
    if (rideId == null) return;
    // REQ item 284 a: the places stay on the route when a guest leaves - no "leaves the route" question
    setOpenPerson(null);
    setLeaving(person);
  }

  return (
    <div className="space-y-1">
      <span className="font-medium">{he.rideDetail.passengers}</span>
      <ul className="space-y-0.5">
        {people.map((person) => {
          const editable = canEditRows && EDITABLE.has(person.source) && !isLocked(person);
          // Owner 2026-12-03 (parity): every row looks and taps the same - no ✕ or button on the row; what can be done
          // with the person (set as driver, take off the ride, leave it myself) is inside the one dialog
          const opens = !editable && rideId != null && expectedVersion != null
            && (canSetDriver(person) || isRemovable(person) || isOwnGuestRow(person));
          const where = stretches ? personWhereParts(person, points, stretches, WORDS, time) : [];
          const name = stretches ? person.display_name.trim() : legMarkedName(person, served);
          const offPlaces = [...new Set(offRoute.filter((mark) => mark.personKey === person.key).map((mark) => mark.place))];
          const label = (
            <span className="min-w-0">
              {name}
              {person.source === "driver" ? ` · ${he.ride.driver}` : ""}
              {offPlaces.length ? (
                <span className="ms-1.5 rounded bg-amber-100 px-1 text-xs font-medium text-amber-950 dark:bg-amber-900/40 dark:text-amber-100" data-testid="ride-person-off-route">
                  {tv("offRoute.mark", { place: offPlaces.join(", ") })}
                </span>
              ) : null}
              {where.length ? (
                <span className="ms-1.5 text-xs text-muted-foreground" data-testid="ride-person-where">
                  {/* Owner 2026-11-17: the same light tint as the stops view - getting on green, getting off reddish. */}
                  {where.map((part, index) => (
                    <span key={index}>
                      {index ? " · " : null}
                      <span className={WHERE_TINT[part.kind]}>{part.text}</span>
                    </span>
                  ))}
                </span>
              ) : null}
            </span>
          );
          return (
            <li key={person.key} className="flex items-center justify-between gap-2" data-person-key={person.key}>
              {editable ? (
                <button type="button" className="flex min-h-9 w-full items-center justify-between gap-2 rounded-md text-start hover:bg-muted"
                  aria-label={tv("addPassengers.editAriaLabel", { name: person.display_name })} onClick={() => setEditing(person)}
                  data-testid="ride-person-edit">
                  {label}
                  <ChevronRight className="size-4 shrink-0 text-muted-foreground rtl:rotate-180" aria-hidden="true" />
                </button>
              ) : opens ? (
                <button type="button" className="flex min-h-9 w-full items-center justify-between gap-2 rounded-md text-start hover:bg-muted"
                  aria-label={tv("addPassengers.openAriaLabel", { name: person.display_name })} onClick={() => setOpenPerson(person)}
                  data-testid="ride-person-open">
                  {label}
                  <ChevronRight className="size-4 shrink-0 text-muted-foreground rtl:rotate-180" aria-hidden="true" />
                </button>
              ) : label}
            </li>
          );
        })}
      </ul>
      {leaving && rideId != null && expectedVersion != null && leaving.request_id ? (
        <ConfirmDialog
          open
          onOpenChange={(open) => { if (!open && !leave.isPending) setLeaving(null); }}
          title={tv("addPassengers.leaveTitle", { driver: driverName })}
          description={tv("addPassengers.leaveBody", { driver: driverName })}
          confirmLabel={he.addPassengers.leaveConfirm}
          cancelLabel={he.addPassengers.back}
          destructive
          loading={leave.isPending}
          onConfirm={() => leave.mutate(
            { rideId, requestId: leaving.request_id as string, expectedVersion, departmentId: departmentId ?? "", weekStart: weekStart ?? "" },
            { onSuccess: () => { toast.success(he.addPassengers.left); setLeaving(null); } },
          )}
        />
      ) : null}
      {openPerson && rideId != null && expectedVersion != null ? (
        <ConfirmDialog
          open
          onOpenChange={(open) => { if (!open) setOpenPerson(null); }}
          title={openPerson.display_name}
          hideConfirm
          cancelLabel={he.addPassengers.back}
          onConfirm={() => setOpenPerson(null)}
        >
          <div className="space-y-4" data-testid="ride-person-actions">
            {choices && canSetDriver(openPerson) ? (
              <SetDriverAction rideId={rideId} expectedVersion={expectedVersion} person={openPerson} people={people} choices={choices}
                viewerId={viewerId} departmentId={departmentId ?? ""} weekStart={weekStart ?? ""} onDone={() => setOpenPerson(null)} />
            ) : null}
            {isOwnGuestRow(openPerson) ? (
              <Button type="button" variant="outline" className="w-full text-destructive" data-testid="ride-guest-leave"
                disabled={leave.isPending} onClick={() => leaveAsGuest(openPerson)}>
                {he.addPassengers.leave}
              </Button>
            ) : isRemovable(openPerson) ? (
              <Button type="button" variant="outline" className="w-full text-destructive" data-testid="ride-person-remove"
                disabled={mutation.isPending} onClick={() => void removePerson(openPerson)}>
                {removeLabelFor(openPerson)}
              </Button>
            ) : null}
          </div>
        </ConfirmDialog>
      ) : null}
      {removingOwn && rideId != null && expectedVersion != null ? (
        <RemoveRequesterDialog rideId={rideId} expectedVersion={expectedVersion} person={removingOwn}
          others={people.filter((other) => other.request_id === removingOwn.request_id && other.key !== removingOwn.key
            && (other.source === "companion" || other.source === "child" || other.source === "guest"))}
          departmentId={departmentId ?? ""} weekStart={weekStart ?? ""} onClose={() => setRemovingOwn(null)} />
      ) : null}
      {removeDialog}
      {editing && setup && rideId != null && expectedVersion != null ? (
        <RidePersonDialog
          key={`${editing.key}:${expectedVersion}`}
          open
          onOpenChange={(open) => { if (!open) setEditing(null); }}
          person={editing}
          rideId={rideId}
          expectedVersion={expectedVersion}
          departmentId={departmentId ?? ""}
          weekStart={weekStart ?? ""}
          points={points}
          legs={setup.legs}
          initial={setup.initial}
          stretches={stretches}
          middle={setup.middle}
          allowedPositions={setup.allowedPositions}
          wholeLegsOnly={setup.wholeLegsOnly}
          canRemove={canRemoveRidePerson(editing, { canManagePeople, rideCancelled })}
          removeLabel={removeLabelFor(editing)}
          driverAction={choices?.available && editing.person_id ? (
            <SetDriverAction rideId={rideId} expectedVersion={expectedVersion} person={editing} people={people} choices={choices}
              viewerId={viewerId} departmentId={departmentId ?? ""} weekStart={weekStart ?? ""} onDone={() => setEditing(null)} />
          ) : undefined}
        />
      ) : null}
    </div>
  );
}
