import { carModeLabel } from "../carModeLine";
import { seatsShortText, seatsShortWhere, useSeatShortfalls } from "@/features/rides/useSeatShortfalls";
import { useSession } from "@/features/auth/useSession";
import { Car as CarIcon } from "lucide-react";
import { useState, type ReactNode } from "react";
import { Link } from "react-router-dom";

import { Button } from "@/components/ui/button";
import { Sheet, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { cn } from "@/lib/utils";
import { ConfirmDialog } from "@/components/ConfirmDialog";
import { PortalSheetContent } from "@/components/PortalSheetContent";
import { CarNameWithReport } from "@/features/carCare/components/CarNameWithReport";
import { MyCarTasksCard } from "@/features/carTasks/components/MyCarTasksCard";
import { formatDayDate } from "@/lib/dayLabels";
import { rideBlockLabel } from "@/lib/rideLabel";
import { siddurCarName, siddurCarParts } from "@/lib/siddurCarName";
import { ridePassengerParts } from "@/lib/ridePassengerSummary";
import { ridePublicDetailLines, type RichLine } from "@/lib/ridePublicDetails";
import { RichLines } from "@/components/RichLines";
import { he, t, tv } from "@/i18n/he";
import { formatTime } from "@/lib/time";
import type { Car } from "@/features/fleet/api";
import { RequestTimeline } from "@/features/requests/components/RequestHistoryDialog";
import { useMyRequests, useSkippedStopsQuery } from "@/features/requests/hooks";
import { relayPartnerOf, servedOf, type ServedEntry } from "@/features/rides/servedOf";

import type { BoardRide } from "../api";
import { AddStopDialog } from "@/features/rides/components/AddStopDialog";
import { AddPassengersDialog } from "@/features/rides/components/AddPassengersDialog";
import { RidePassengersList } from "@/features/rides/components/RidePassengersList";
import { RidePersonBlocks } from "@/features/rides/components/RidePersonBlocks";
import { buildPersonBlocks, needsPersonBlocks } from "@/features/rides/ridePersonBlocks";
import { EditableRideNotes } from "@/features/rides/components/RidePublicNotesEditor";
import { RideCarHandover } from "@/features/rides/components/RideCarHandover";
import { RideRouteStops } from "@/features/rides/components/RideRouteStops";
import { RideStopsView } from "@/features/rides/components/RideStopsView";
import { RideSummaryLine } from "@/features/rides/components/RideSummaryLine";
import { parseRideRoute } from "@/lib/rideRoute";
import { peopleOf, riderShortNames } from "@/features/rides/ridePeople";
import type { HandOverCandidate } from "@/features/rides/handOver";
import type { OwnCar } from "@/features/rides/useOwnCarMove";
import type { FreedCarPreviewRequest } from "@/features/rides/api";
import { KeepOutButton } from "@/features/rides/FreedCarConfirmDialog";
import { useFreedCarLine } from "@/features/rides/useFreedCar";
import { ownCarMoveBody } from "@/features/rides/ownCarMove";

/**
 * "<driver> ו<passengers> ל/מ<real destination>" (UX_FLOWS.md §20 — the
 * same "shows the department's own name instead of the real destination"
 * bug the Sadran board fixed for round trips, `rideBlockLabel`/
 * DATA_MODEL.md consistency decision #14) — falls back to the ride's own
 * origin/destination names (pre-fix behavior) when `homeDestinationId` isn't
 * known yet (still loading).
 */
function headerLabel(ride: BoardRide, served: readonly ServedEntry[], homeDestinationId: string | null, weekRides?: readonly BoardRide[]): string {
  if (!homeDestinationId || !ride.origin_id || !ride.destination_id) {
    return ride.origin_id !== ride.destination_id
      ? `${ride.origin_name} → ${ride.destination_name}`
      : (ride.destination_name ?? "");
  }
  return rideBlockLabel({
    originId: ride.origin_id,
    destinationId: ride.destination_id,
    originName: ride.origin_name ?? "",
    destinationName: ride.destination_name ?? "",
    homeDestinationId,
    served,
    driverName: ride.driver_name,
    isChauffeur: !!ride.is_chauffeur,
    needsDriver: !!ride.needs_driver,
    autoRelocation: !!ride.auto_relocation,
    carMove: ride.pin_reason === "CAR_MOVE",
    startsAt: ride.starts_at ?? undefined,
    relayPartner: relayPartnerOf(ride, weekRides),
    riders: riderShortNames(ride),
  });
}

interface RideDetailSheetProps {
  /** The week's rides, so a relay label never names a passenger on a needs-driver partner ride (R2B19). */
  weekRides?: readonly BoardRide[];
  ride: BoardRide | null;
  car: Car | null;
  locationBadge: string | null;
  /** The department's home location — for composing the real destination on a round trip (bug fix, see `headerLabel` above). */
  homeDestinationId?: string | null;
  onOpenChange: (open: boolean) => void;
  editor?: ReactNode;
  /** The Sadran-only notes, "<name>:" picked out (`rideCoordinatorNoteLines`). */
  coordinatorNotes?: readonly RichLine[];
  canEditPublicNotes?: boolean;
  /** Available only when the signed-in member has a request served by this ride. */
  /** `keepOut`: "לבטל בלי להעביר את הרכב" (REQ item 237). */
  onRemoveOwnRide?: (keepOut: boolean) => void;
  removingOwnRide?: boolean;
  /** R20H1: one day of a multi-day ride — the cancel dialog also offers "לבטל רק את ד׳ 16.9" (`useCancelSeriesDay`). */
  onCancelSeriesDay?: () => void;
  /** REQ §13.128: a non-driver passenger removes only themselves (`remove_ride_person`), never the whole ride. */
  onRemoveMe?: (keepOut: boolean) => void;
  removingMe?: boolean;
  /**
   * FC1 (REQ item 231): the exact calls "cancel ride" / "remove me" will send — while their confirmation is open, it
   * says who waiting would get the freed car.
   */
  freedPreview?: { cancel?: FreedCarPreviewRequest | null; removeMe?: FreedCarPreviewRequest | null };
  /** The edit entries: the member's own / related request, or every request on the ride (REQ §13.169 a). */
  editRequestLinks?: readonly { href: string; label: string }[];
  /**
   * The "+ נוסעים" button and the unified people list's remove (×) affordance (REQ §13.85):
   * true once the ride's week is public (or the caller manages it) and the ride itself isn't
   * cancelled — the caller already tracks week phase for `canEditWeek`, so it computes this
   * instead of this sheet guessing at week state. Also gates `RidePassengersList`'s removal —
   * same authorization `add_ride_passengers()`/`remove_ride_person()` share.
   */
  showAddPassengers?: boolean;
  /** REQ §13.129 (a): my private cars this ride can be moved onto (empty/absent = no button). */
  moveToCarOptions?: readonly OwnCar[];
  onMoveToCar?: (carId: string) => void;
  movingToCar?: boolean;
  /** REQ §13.129 (b): drivers who can take over; when present the cancel dialog offers "remove me" first. */
  handOverOptions?: readonly HandOverCandidate[];
  /** REQ item 229: on a merge, the driver may leave with nobody driving (the ride waits for a driver). */
  onLeaveNoDriver?: () => void;
  /** R20B15: the "לקצר את הנסיעה?" question `onLeaveNoDriver` may open (`useLeaveNoDriver`). */
  leaveNoDriverDialog?: ReactNode;
  onHandOver?: (newDriverId: string) => void;
  handingOver?: boolean;
}

/**
 * Ride detail sheet (UX_FLOWS.md §3.5 "Ride detail"): one unified people list (driver first,
 * then everyone else, each removable per `remove_ride_person()`'s own rules), car,
 * origin→destination. Owner decision 2026-09-14: on a published week "+ נוסעים" is the way to
 * join a ride — there is no separate "ask to join" button here any more (superseded, REQ
 * §13.85; the `/requests/new?ride=` prefill path itself is untouched, still reachable from the
 * joinable-rides dialog after a waiting-list outcome).
 */
export function RideDetailSheet({ ride, car, locationBadge, homeDestinationId = null, onOpenChange, editor, coordinatorNotes, canEditPublicNotes, onRemoveOwnRide, removingOwnRide = false, onCancelSeriesDay, onRemoveMe, removingMe = false, freedPreview, editRequestLinks = [], showAddPassengers = false, weekRides, moveToCarOptions = [], onMoveToCar, movingToCar = false, handOverOptions = [], onHandOver, onLeaveNoDriver, leaveNoDriverDialog, handingOver = false }: RideDetailSheetProps) {
  const [confirmCancel, setConfirmCancel] = useState(false);
  // REQ item 248: more people than seats (a member's edit saves and warns) - which part of the ride is short
  const seatShort = useSeatShortfalls(ride ? [ride] : [], ride?.department_id).get(ride?.id ?? "");
  // The viewer's own request on this ride (theirs, filed by them, or one they may edit) — its history is theirs to read.
  const myRequestIds = new Set((useMyRequests().data ?? []).map((request) => request.id));
  const historyRequestId = ride ? servedOf(ride).map((entry) => entry.request_id).find((id) => !!id && myRequestIds.has(id)) ?? null : null;
  // REQ item 267: my own stops this ride (merged into) does not pass - the server answers for my requests only.
  const myRequestsOnRide = ride ? servedOf(ride).flatMap((entry) => (entry.request_id && myRequestIds.has(entry.request_id) ? [entry.request_id] : [])) : [];
  const skippedStopsByRequest = useSkippedStopsQuery(myRequestsOnRide).data;
  const mySkippedStops = [...new Set(myRequestsOnRide.flatMap((id) => skippedStopsByRequest?.get(id) ?? []))];
  const canLeaveDriving = (handOverOptions.length > 0 && !!onHandOver) || !!onLeaveNoDriver;
  const seriesDay = !!onCancelSeriesDay && !!ride?.series_id && (ride.series_count ?? 0) > 1;
  /** The driver's ways out of the ride: hand it to someone on it who drives, or leave it waiting for a driver. */
  const leaveChoices = (close: () => void) => (
    <div className="space-y-2">
      {onHandOver ? handOverOptions.map((option) => (
        <Button key={option.id} type="button" className="w-full" variant="outline" disabled={handingOver} data-testid="hand-over-option"
          onClick={() => { close(); onHandOver(option.id); }}>
          {tv("rideDetail.handOverOption", { name: option.name })}
        </Button>
      )) : null}
      {onLeaveNoDriver ? (
        <Button type="button" className="w-full" variant="outline" disabled={handingOver} data-testid="leave-no-driver"
          onClick={() => { close(); onLeaveNoDriver(); }}>
          {he.rideDetail.leaveNoDriver}
        </Button>
      ) : null}
    </div>
  );
  const viewerId = useSession().session?.user.id;
  const [confirmRemoveMe, setConfirmRemoveMe] = useState(false);
  const cancelFreedLine = useFreedCarLine(confirmCancel ? freedPreview?.cancel ?? null : null);
  const removeMeFreedLine = useFreedCarLine(confirmRemoveMe ? freedPreview?.removeMe ?? null : null);
  const [moveCarId, setMoveCarId] = useState<string | null>(null);
  // `servedOf()` already maps `v_board_rides.served[].child_names` onto each entry's
  // `childNames` (`applySolve.ts`) — no more hand-rolled mapping needed here.
  const served: ServedEntry[] = ride ? servedOf(ride) : [];
  // REQ §13.179 (a): whose trips this shared ride carries, the driver's first.
  const mergedNames = [...new Set([...served].sort((a, b) => Number(b.role === "driver") - Number(a.role === "driver"))
    .flatMap((entry) => entry.request_id && entry.requester ? [entry.requester] : []))];
  // Directly `add_ride_passengers()`-added names (`people`, `source: 'added'`) — not tied to
  // any served request, so `ridePublicDetails` takes them as a trailing line of their own.
  const addedNames: string[] = ride ? peopleOf(ride).filter((person) => person.source === "added").map((person) => person.display_name) : [];

  // People counted on the requests but not named anywhere (the passenger list shows only named people).
  const unnamed = ride ? ridePassengerParts(served, ride.needs_driver ? null : ride.driver_name, { addedNames }) : { adults: 0, children: 0 };
  const unnamedLine = [
    unnamed.adults ? tv(unnamed.adults === 1 ? "ridePublicDetails.unnamedAdult" : "ridePublicDetails.unnamedAdults", { count: String(unnamed.adults) }) : "",
    unnamed.children ? tv(unnamed.children === 1 ? "ridePublicDetails.unnamedChild" : "ridePublicDetails.unnamedChildren", { count: String(unnamed.children) }) : "",
  ].filter(Boolean).join(", ");
  const moveCar = moveToCarOptions.find((option) => option.id === moveCarId);
  const rideOwnerName = ride ? (ride.driver_name ?? served.find((entry) => entry.requester)?.requester ?? "") : "";
  // R17U3: removing the requester withdraws their request — it reads as cancelling the ride, not "remove me".
  const removingMyRequest = !!ride && !!viewerId && peopleOf(ride).some((person) => person.person_id === viewerId && person.source === "requester");
  // REQ §13.176: on a ride someone else drives, "remove me" is leaving their ride - it goes on without me.
  const leavingSomeonesRide = !!ride?.driver_id && !!viewerId && ride.driver_id !== viewerId
    && servedOf(ride).some((entry) => entry.role === "driver");

  return (
    <Sheet open={!!ride} onOpenChange={onOpenChange}>
      <PortalSheetContent side="bottom" className="max-h-[85dvh] overflow-y-auto">
        {ride ? (
          <>
            {/* Owner 2026-11-17: no visible "פרטי הנסיעה" - the tabs say it; kept for screen readers. */}
            <SheetHeader className="sr-only">
              <SheetTitle>{t("rideDetail.title")}</SheetTitle>
            </SheetHeader>
            <div className="space-y-4 pb-4 text-sm">

              {/* Owner 2026-11-16: three tabs - the summary (who goes where in words, notes, car, the people), the details (each
                  place, who gets on and off, what each request asked) and my request's history. */}
              <Tabs key={ride.id ?? ""} defaultValue="summary">
                {/* Owner 2026-11-17: the tabs share the close (×) row - it sits at their end. */}
                <TabsList className={cn("-mt-5 me-5 grid h-auto w-[calc(100%-1.25rem)]", historyRequestId ? "grid-cols-3" : "grid-cols-2")} aria-label={he.rideSummary.tabsLabel}>
                  {(["summary", "details", ...(historyRequestId ? ["history" as const] : [])] as const).map((id) => (
                    <TabsTrigger key={id} value={id} className="min-h-11" data-testid={`ride-detail-tab-${id}`}>{he.rideSummary.tabs[id]}</TabsTrigger>
                  ))}
                </TabsList>
                <TabsContent value="summary" className="space-y-4">
                  {/* Owner 2026-11-17: the hours under the tabs, on the summary only. */}
                  <div className="flex items-center justify-between gap-2" data-testid="ride-detail-hours">
                    <span className="font-medium">
                      <span dir="ltr" className="tabular-nums">
                        {formatTime(new Date(ride.starts_at ?? ""))}
                        {ride.ends_at ? `–${formatTime(new Date(ride.ends_at))}` : " →"}
                      </span>
                      {/* RS2 (owner 2026-11-27): the day and date beside the hours. */}
                      {ride.starts_at ? ` · ${tv("rideDetail.onDay", { date: formatDayDate(ride.starts_at) })}` : null}
                    </span>
                    {ride.awaiting_answer ? (
                      <span className="rounded-full bg-amber-100 px-2 py-0.5 text-xs text-amber-950 dark:bg-amber-900/40 dark:text-amber-100" data-testid="ride-detail-awaiting-answer">
                        {he.rideDetail.awaitingAnswer}
                      </span>
                    ) : null}
                    {locationBadge ? (
                      <span className="rounded-full bg-muted px-2 py-0.5 text-xs text-muted-foreground">
                        {tv("rideDetail.locationBadge", { location: locationBadge })}
                      </span>
                    ) : null}
                  </div>

                  {seatShort ? (
                    <p className="rounded bg-amber-100 px-2 py-1 text-sm font-medium text-amber-950 dark:bg-amber-900/40 dark:text-amber-100" data-testid="ride-detail-seats-short">
                      {[seatsShortText(seatShort), seatsShortWhere(seatShort)].filter(Boolean).join(" · ")}
                    </p>
                  ) : null}
                  {mySkippedStops.length ? (
                    <p className="rounded bg-amber-100 px-2 py-1 text-sm font-medium text-amber-950 dark:bg-amber-900/40 dark:text-amber-100" data-testid="ride-detail-skipped-stops">
                      <bdi>{tv("request.skippedStops", { places: mySkippedStops.join(", ") })}</bdi>
                    </p>
                  ) : null}
                  <RideCarHandover ride={ride} />
                  {/* REQ item 150 b: this ride's car tasks for me, inside its window only (member surfaces; the board has its own sheet). */}
                  {ride.id ? <MyCarTasksCard rideId={ride.id} /> : null}
                  <RideSummaryLine rideId={ride.id} version={ride.version} route={ride.route} people={peopleOf(ride)} lead={headerLabel(ride, served, homeDestinationId, weekRides)} homeId={homeDestinationId} />

                  {ride.series_count && ride.series_count > 1 ? (
                    <p className="text-sm text-muted-foreground">
                      {tv("rideDetail.seriesLine", { index: String(ride.series_index ?? 1), count: String(ride.series_count) })}
                    </p>
                  ) : null}

                  {carModeLabel(ride, viewerId) ? <p className="text-muted-foreground">{carModeLabel(ride, viewerId)}</p> : null}
                  {/* Owner 2026-11-16: the notes for everyone open their editor when tapped (also on a ride edited with "עריכה"). */}
                  {canEditPublicNotes && ride.id && ride.version != null ? (
                    <EditableRideNotes key={`${ride.id}:${ride.version}:notes`} rideId={ride.id} expectedVersion={ride.version} notes={ride.notes} departmentId={ride.department_id ?? ""} weekStart={ride.week_start ?? ""} />
                  ) : ride.notes ? <p className="whitespace-pre-wrap break-words">{ride.notes}</p> : null}
                  {/* Owner 2026-10-12: who rides is listed once, in the passenger list below — here only the requests' descriptions. */}
                  {/* Owner 2026-11-16: the summary carries the notes - the ride's and what each request said about it. */}
                  {ridePublicDetailLines(served, { includeCompanions: false }).length ? <p className="whitespace-pre-wrap break-words"><RichLines lines={ridePublicDetailLines(served, { includeCompanions: false })} /></p> : null}
                  {coordinatorNotes?.length ? <div className="whitespace-pre-wrap break-words text-muted-foreground"><span className="font-medium">{he.field.notes}: </span><RichLines lines={coordinatorNotes} /></div> : null}
                  {editor}

                  {/* Owner 2026-10-12: the driver is marked in the passenger list; only a missing driver / a chauffeur is said here. */}
                  {/* R17U3: the volunteer panel (passed as `editor`) already says it. */}
                  {ride.needs_driver && !editor ? <p className="font-semibold text-destructive">{he.rideCoordination.missingDriver}</p> : null}
                  {ride.is_chauffeur && !ride.needs_driver && ride.driver_name ? <p>{he.rideDetail.chauffeur}: {ride.driver_name}</p> : null}

                  {car ? (
                    <p className="flex items-center gap-1">
                      <CarIcon className="size-4 shrink-0 text-muted-foreground" aria-label={he.rideDetail.car} />
                      <CarNameWithReport carId={car.id} carName={siddurCarName(car)} carParts={siddurCarParts(car)} showPlate />
                      {car.type === "temporary" ? ` · ${he.car.type.temporary}` : ""}
                    </p>
                  ) : null}


                  <RidePassengersList
                    rideId={ride.id}
                    expectedVersion={ride.version}
                    people={peopleOf(ride)}
                    served={served}
                    canManagePeople={showAddPassengers}
                    rideCancelled={ride.status === "cancelled"}
                    departmentId={ride.department_id}
                    weekStart={ride.week_start}
                    route={ride.route}
                    viewerId={viewerId}
                  />

                  {unnamedLine ? <p className="text-muted-foreground">{unnamedLine}</p> : null}


                  {onMoveToCar && moveToCarOptions.length ? (
                    <>
                      {moveToCarOptions.map((option) => (
                        <Button key={option.id} className="w-full" size="lg" variant="outline" disabled={movingToCar} onClick={() => setMoveCarId(option.id)} data-testid="move-to-my-car">
                          {moveToCarOptions.length === 1 ? he.rideDetail.moveToMyCar : tv("rideDetail.moveToCar", { car: option.name })}
                        </Button>
                      ))}
                      <ConfirmDialog
                        open={!!moveCar}
                        onOpenChange={(open) => { if (!open) setMoveCarId(null); }}
                        title={tv("rideEditing.ownCarMoveTitle", { name: rideOwnerName })}
                        description={ownCarMoveBody(ride.driver_id, rideOwnerName, moveCar?.name ?? "")}
                        confirmLabel={he.rideEditing.ownCarMoveConfirm}
                        loading={movingToCar}
                        onConfirm={() => { if (moveCar) { setMoveCarId(null); onMoveToCar(moveCar.id); } }}
                      />
                    </>
                  ) : null}

                  {/* Owner 2026-11-17: "+ נוסע/ת" right above "עריכה". */}
                  {/* Owner 2026-11-17: everyone adds people, also on a ride they edit with "עריכה" (their own). */}
                  {showAddPassengers && ride.id && ride.version != null ? (
                    <AddPassengersDialog
                      key={`${ride.id}:${ride.version}:add-passengers`}
                      rideId={ride.id}
                      expectedVersion={ride.version}
                      departmentId={ride.department_id ?? ""}
                      weekStart={ride.week_start ?? ""}
                      people={peopleOf(ride)}
                      route={ride.route}
                    />
                  ) : null}
                  {/* REQ item 289: "+ עצירה" - a new stop along the way, beside "+ נוסע/ת". */}
                  {showAddPassengers && ride.id && ride.version != null ? (
                    <AddStopDialog
                      key={`${ride.id}:${ride.version}:add-stop`}
                      rideId={ride.id}
                      expectedVersion={ride.version}
                      departmentId={ride.department_id ?? ""}
                      weekStart={ride.week_start ?? ""}
                      route={ride.route}
                    />
                  ) : null}

                  {editRequestLinks.map((link) => (
                    <Button key={link.href} asChild className="w-full" size="lg">
                      <Link to={link.href} data-testid="ride-edit-request">{link.label}</Link>
                    </Button>
                  ))}

                  {/* RM1 (U3, owner 2026-12-04): a "+ נוסעים" rider leaves from their own name in the אנשים list
                      ("לצאת מהנסיעה"), the same as everyone else - no second "הסר אותי" button when that list offers it */}
                  {onRemoveMe ? (showAddPassengers && !leavingSomeonesRide && !removingMyRequest ? null : (
                    <>
                      <Button className="w-full" size="lg" variant="destructive" disabled={removingMe} onClick={() => setConfirmRemoveMe(true)} data-testid="remove-me">
                        {leavingSomeonesRide ? he.rideDetail.leaveRide : removingMyRequest ? t("action.cancelRide") : he.rideDetail.removeMe}
                      </Button>
                      <ConfirmDialog
                        open={confirmRemoveMe}
                        onOpenChange={setConfirmRemoveMe}
                        title={leavingSomeonesRide ? he.rideDetail.leaveRideConfirmTitle : removingMyRequest ? he.request.cancelConfirmTitle : he.rideDetail.removeMeConfirmTitle}
                        description={leavingSomeonesRide
                          ? tv(removingMyRequest ? "rideDetail.leaveRideConfirmBody" : "rideDetail.leaveRideConfirmBodyAdded", { driver: ride.driver_name ?? "" })
                          : undefined}
                        confirmLabel={leavingSomeonesRide ? he.rideDetail.leaveRideConfirm : removingMyRequest ? t("action.cancelRide") : he.rideDetail.removeMe}
                        destructive
                        loading={removingMe}
                        onConfirm={() => { setConfirmRemoveMe(false); onRemoveMe(false); }}
                      >
                        {removeMeFreedLine ? <p className="text-sm" data-testid="freed-car-line">{removeMeFreedLine}</p> : null}
                        {removeMeFreedLine ? (
                          <KeepOutButton label={removingMyRequest && !leavingSomeonesRide ? he.freedCar.keepOutCancel : he.freedCar.keepOutLeave} disabled={removingMe}
                            onClick={() => { setConfirmRemoveMe(false); onRemoveMe(true); }} />
                        ) : null}
                      </ConfirmDialog>
                    </>
                  )) : onRemoveOwnRide ? (
                    <>
                      {/* Owner 2026-11-15: with others on the ride the one entry is "אני לא נוסע/ת" — then cancel for everyone, or
                          remove only me; a bare "בטל נסיעה" read as either. */}
                      <Button className="w-full" size="lg" variant="destructive" disabled={removingOwnRide || handingOver} onClick={() => setConfirmCancel(true)}
                        data-testid={canLeaveDriving ? "not-driving-this" : undefined}>
                        {canLeaveDriving ? he.rideDetail.notDrivingThis : t("action.cancelRide")}
                      </Button>
                      {/* R12M1: cancelling a ride is never one tap. */}
                      <ConfirmDialog
                        open={confirmCancel}
                        onOpenChange={setConfirmCancel}
                        title={seriesDay ? he.request.seriesCancelTitle : canLeaveDriving ? he.rideDetail.notDrivingThis : he.request.cancelConfirmTitle}
                        description={canLeaveDriving ? he.rideDetail.removeDriverHelp : undefined}
                        confirmLabel={seriesDay ? he.request.cancelAllDays : canLeaveDriving ? he.rideDetail.cancelForAll : t("action.cancelRide")}
                        destructive
                        loading={removingOwnRide || handingOver}
                        onConfirm={() => { setConfirmCancel(false); onRemoveOwnRide(false); }}
                      >
                        {/* R20H1 (owner 2026-11-14): one day of a multi-day ride, or every day. */}
                        {seriesDay && ride.starts_at ? (
                          <Button className="mb-2 w-full" variant="outline" disabled={removingOwnRide || handingOver} data-testid="cancel-only-day"
                            onClick={() => { setConfirmCancel(false); onCancelSeriesDay?.(); }}>
                            {tv("request.cancelOnlyDay", { day: formatDayDate(ride.starts_at) })}
                          </Button>
                        ) : null}
                        {cancelFreedLine ? <p className="mb-2 text-sm" data-testid="freed-car-line">{cancelFreedLine}</p> : null}
                        {cancelFreedLine ? (
                          <div className="mb-2">
                            <KeepOutButton label={he.freedCar.keepOutCancel} disabled={removingOwnRide || handingOver}
                              onClick={() => { setConfirmCancel(false); onRemoveOwnRide(true); }} />
                          </div>
                        ) : null}
                        {/* REQ §13.129 (b): the driver may instead hand the ride to someone on it who drives. */}
                        {canLeaveDriving ? leaveChoices(() => setConfirmCancel(false)) : null}
                      </ConfirmDialog>
                    </>
                  ) : null}
                </TabsContent>
                <TabsContent value="details" className="space-y-4">
                  {parseRideRoute(ride.route).length >= 2 ? <RideStopsView rideId={ride.id} version={ride.version} route={ride.route} people={peopleOf(ride)} served={served}
                    removeStops={showAddPassengers && ride.version != null ? { expectedVersion: ride.version, departmentId: ride.department_id ?? "", weekStart: ride.week_start ?? "" } : null} /> : <RideRouteStops served={served} />}
                  {mergedNames.length > 1 ? <p className="text-muted-foreground" data-testid="ride-merged-of">{tv("rideDetail.mergedOf", { names: mergedNames.join(", ") })}</p> : null}
                  {/* What each request asked, one card per request (its words are also on the summary, with the notes). */}
                  {needsPersonBlocks(ride, served) ? <RidePersonBlocks blocks={buildPersonBlocks({ ride, served, homeDestinationId })} /> : null}
                </TabsContent>
                {historyRequestId ? (
                  <TabsContent value="history" data-testid="ride-detail-history">
                    <RequestTimeline requestId={historyRequestId} />
                  </TabsContent>
                ) : null}
              </Tabs>
            </div>
          </>
        ) : null}
        {leaveNoDriverDialog}
      </PortalSheetContent>
    </Sheet>
  );
}
