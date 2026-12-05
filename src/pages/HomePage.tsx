import { carOwnerIds } from "@/lib/carOwners";
import { AskChatButton } from "@/features/ask/components/AskChatButton";
import { cancelRidePreview, editRidePreview, removeMePreview } from "@/features/rides/freedCarRequests";
import { useFreedCarGate, useFreedCarLine } from "@/features/rides/useFreedCar";
import { FreedCarConfirmDialog, KeepOutButton } from "@/features/rides/FreedCarConfirmDialog";
import { seatsShortText, useSeatShortfalls } from "@/features/rides/useSeatShortfalls";
import { useRideSummaries } from "@/features/rides/useRideSummaries";
import { useActiveDepartment } from "@/features/auth/useActiveDepartment";
import { useWeekChangeWatch } from "@/features/liveSync/useWeekChangeWatch";
import { ChevronDown, Inbox, MessageCircleQuestion } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import { ConfirmDialog } from "@/components/ConfirmDialog";
import { EmptyState } from "@/components/EmptyState";
import { ErrorState } from "@/components/ErrorState";
import { PageHeader } from "@/components/PageHeader";
import { RideCard } from "@/components/RideCard";
import { CardListSkeleton } from "@/components/skeletons/CardListSkeleton";
import { formatWeekRangeLabel } from "@/components/dateFieldDates";
import { useProfile } from "@/features/auth/useProfile";
import { useIsSadranAnywhere } from "@/features/auth/useIsSadran";
import { DeviceSetupPrompts } from "@/features/member/components/DeviceSetupPrompts";
import { useMyChecklistPromptsQuery } from "@/features/cars/checklist/hooks";
import { useCarsByIdsQuery, useMyResponsibleCarsQuery } from "@/features/cars/hooks";
import { relevantCarIds } from "@/features/cars/lib/relevantCars";
import { useNowQuarter } from "@/features/requests/myWeek/useNowQuarter";
import { isMergedRide, isRideRelated, relatedRequestIdToEdit, rideMovableByMember } from "@/features/rides/relatedRide";
import { useCars, useMaintenanceBlocks, useMyTemporaryCars, useRideTypes } from "@/features/fleet/hooks";
import { AddRideFab } from "@/features/requests/components/AddRideFab";
import { RequestDeadlineNote } from "@/features/requests/components/RequestDeadlineNote";
import { CarNowButton } from "@/features/requests/components/CarNowButton";
import { isFiledForOther } from "@/features/requests/filedForOther";
import { NewRequestButton } from "@/features/requests/components/NewRequestButton";
import { RequestRow } from "@/features/requests/components/RequestRow";
import { ClosedRequestsList } from "@/features/requests/components/ClosedRequestsList";
import { closedByWeek, weekGroupKey } from "@/features/requests/closedByWeek";
import { ShortenSeriesDialog } from "@/features/requests/components/ShortenSeriesDialog";
import { SplitSeriesDialog, type SplitTarget } from "@/features/requests/components/SplitSeriesDialog";
import { TemplateSuggestions } from "@/features/requests/components/TemplateSuggestions";
import {
  useCancelRideMutation,
  useCancelRidePartMutation,
  usePlaceOnOwnCarMutation,
  useRestoreDuplicateMutation,
  useMyFreedSlotOffers,
  useMyClosedRequests,
  useMyRequests,
  useSetFreedSlotOptOutMutation,
  useWithdrawAllRequestsMutation,
  useWithdrawFreedSlotClaimMutation,
  useWithdrawRequestMutation,
  useSkippedStopsQuery,
} from "@/features/requests/hooks";
import { isSeriesDay, useCancelSeriesDay } from "@/features/requests/useCancelSeriesDay";
import type { ClosedRequestRow, MyRequestRow } from "@/features/requests/api";
import { canEditRequest, isOnUnpublishedDay, isPublishedDayWindow } from "@/features/requests/window";
import {
  confirmDialogDescription,
  confirmDialogLabel,
  confirmDialogTitle,
  seriesDayChoices,
  requestStart,
  toDisplayRows,
  ridePartOthers,
  displayStatus,
  type DisplayRow,
  type ConfirmAction,
} from "@/features/requests/myRequestsRows";
import { alongsideLine, alongsideMyRides } from "@/features/requests/alongside";
import { buildTripWeeks, ridesByRequestRow } from "@/features/requests/myTrips";
import { isTodayOrLater } from "@/features/requests/upcoming";
import { useCollapsedWeeks } from "@/features/requests/useCollapsedWeeks";
import { useBoardRides, useWeeks, useMyUpcomingRides, useRidesOnCarsQuery, useMyChildrenQuery, useMyChildrenRidesQuery, useMyCoGuardiansQuery } from "@/features/siddur/hooks";
import { useCarNeighboursQuery, useRideChanges, useRemoveRidePassengerMutation } from "@/features/rides/hooks";
import { useMakeRoom } from "@/features/rides/useMakeRoom";
import { isRideDayEditable } from "@/features/rides/rideDayEditable";
import { useRideSheetCarActions } from "@/features/rides/useRideSheetCarActions";
import { myRidePersonKey } from "@/features/rides/ridePeople";
import { isRideOfMine, selectRelatedRides } from "@/features/rides/myRides";
import { VolunteerDriverChange } from "@/features/rides/components/VolunteerDriverChange";
import { VolunteerDriverPanel } from "@/features/rides/components/VolunteerDriverPanel";
import { isDrivenOnRide, volunteerDriverOf } from "@/features/rides/driverWanted";
import { MyCarTasksCard } from "@/features/carTasks/components/MyCarTasksCard";
import { HomeCarCard } from "@/features/cars/components/HomeCarCard";
import { RideDetailSheet } from "@/features/siddur/components/RideDetailSheet";
import { MemberRideEditor } from "@/features/siddur/components/MemberRideEditor";
import type { BoardRide } from "@/features/siddur/api";
import type { RideMove } from "@/features/rides/api";
import { myRideCard } from "@/features/siddur/myRideCard";
import { rowHandover, rowHandoverRideIds } from "@/features/requests/rowHandover";
import { conflictingRides } from "@/features/siddur/rideEditing";
import { useDepartmentSettings, useEditRideMutation } from "@/features/sadran/hooks";
import { servedOf } from "@/features/rides/servedOf";
import { OpenProposalButton } from "@/features/proposals/components/OpenProposalButton";
import { useOpenProposal } from "@/features/proposals/useOpenProposal";
import { MyWeekItemSheet } from "@/features/requests/myWeek/MyWeekItemSheet";
import { MyWeekView } from "@/features/requests/myWeek/MyWeekView";
import type { MyWeekTarget } from "@/features/requests/myWeek/myWeekItems";
import type { TemplateSuggestion } from "@/features/requests/api";
import { TemplateSuggestionActions } from "@/features/requests/components/TemplateSuggestions";
import { TripSummary } from "@/components/TripSummary";
import { useRideEditorsQuery } from "@/features/member/hooks";
import { useMyDisplayPrefs } from "@/features/requests/myWeek/myDisplayPrefs";
import { useTightRideIds } from "@/features/requests/myWeek/useTightRideIds";
import { MyWeekDisplayMenu } from "@/features/requests/myWeek/MyWeekDisplayMenu";
import { LongRangeMenu } from "@/features/planning/components/LongRangeMenu";
import { he, t, tv } from "@/i18n/he";
import { withFreedCarChoice } from "@/lib/appSurface";
import { describeStatusReason } from "@/lib/statusReason";
import { effectiveWeekSettings } from "@/lib/weekSettings";
import { formatDayDate } from "@/lib/dayLabels";
import { dateKey, formatTime, weekStartFor } from "@/lib/time";
import { cn } from "@/lib/utils";
import { paths } from "@/app/routes";
import { useOpenCarIssuesQuery } from "@/features/cars/hooks";
import { countByCar } from "@/features/cars/lib/openIssues";
import { useCarsWithGuidesQuery, useMissingGuidesQuery } from "@/features/cars/guides/hooks";

import { isAwaitingAnswer } from "@/features/requests/pendingProposal";
import { hasRideTodayOrTomorrow, resolveHomeWeek } from "./homeWeek";

const UNSERVED_STATUSES = new Set<MyRequestRow["status"]>(["waitlisted", "denied", "external", "proposed"]);

function reasonLine(row: MyRequestRow): string | null {
  // R7B1: only the Sadran's own typed reason, never the WhatsApp text.
  return (row.pendingProposal?.reasonHe || null) ?? describeStatusReason(row.statusReason);
}

/** The request/ride's own calendar day — same field priority as `requestStart` (an assigned
 * ride's actual start, falling back to the requested depart/return time). */
function rowDay(row: MyRequestRow): string | null {
  return row.ride?.startsAt ?? row.departAt ?? row.returnAt;
}

/**
 * `/my` — Home, "השבוע שלי" (UX_FLOWS.md §3.3) — the one member request/ride list (REQ §13
 * item 91, owner 2026-09-16, E3). Above the fold, spanning all weeks: next action (a proposal
 * awaiting my answer), my upcoming rides and my unserved requests with reason. Below: the week
 * chosen by `profiles.home_week_preference` and that week's requests, with the row actions
 * (edit / withdraw / cancel ride / make-repeating, each behind a confirmation, and edit / freed-
 * slot claim actions) that used to live on the separate `/requests` list. Only what lies ahead
 * shows here — a request/ride whose day has already passed is history, reachable only from the
 * "היסטוריה" link at the bottom (`/my/history`).
 */
export function HomePage() {
  const profileQuery = useProfile();
  const active = useActiveDepartment();
  // REQ §13.93: `departments.home_destination_id` per department, for `RequestRow`'s "מ<origin>
  // ל<destination>" display (`active.departments` already lists every active department).
  const homeDestinationIds = Object.fromEntries(active.departments.map((d) => [d.id, d.home_destination_id]));
  const requestsQuery = useMyRequests();
  // REQ §13.204 (d): closed requests of this week and later, listed under their week
  const closedQuery = useMyClosedRequests(dateKey(weekStartFor(new Date())));
  // A manager reads draft rides that never move the public counter: no return-to-tab gating for them (lib/counterGate.ts).
  const sadranAnywhere = useIsSadranAnywhere();
  const upcomingRidesQuery = useMyUpcomingRides();
  // CR1 (REQ item 257): the open issues of the cars of my upcoming rides.
  const openCarIssuesQuery = useOpenCarIssuesQuery([...new Set((upcomingRidesQuery.data ?? []).flatMap((ride) => (ride.car_id ? [ride.car_id] : [])))]);
  // REQ item 248: more people than seats after a member's edit - a warning on the card until someone fixes it
  const seatShortfalls = useSeatShortfalls(upcomingRidesQuery.data ?? [], active.departmentId);
  // RP1 (owner 2026-11-21): a complex ride's card says it as a flow; a simple one names everyone in its title.
  const rideSummaries = useRideSummaries(upcomingRidesQuery.data ?? [], (ride) => homeDestinationIds[ride.department_id ?? ""]);
  const rideTypesQuery = useRideTypes();
  const myCarsQuery = useMyResponsibleCarsQuery();
  // REQ item 150 (d): cars I became responsible for and have not yet completed a checklist for.
  const checklistPromptCarIds = new Set((useMyChecklistPromptsQuery().data ?? []).map((prompt) => prompt.car_id));
  // REQ item 259: which of my cars (rides, responsible) have "איך עושים…" guides; the required ones still missing.
  const { data: carsWithGuides } = useCarsWithGuidesQuery([...new Set([
    ...(upcomingRidesQuery.data ?? []).flatMap((ride) => (ride.car_id ? [ride.car_id] : [])),
    ...(myCarsQuery.data ?? []).map((car) => car.id),
  ])]);
  const missingGuidesQuery = useMissingGuidesQuery(active.departmentId);
  const freedOffersQuery = useMyFreedSlotOffers();

  const defaultDepartmentId =
    active.departmentId;
  const weeksQuery = useWeeks(defaultDepartmentId);
  // REQ item 149: "my rides" shows changes others make to its weeks (published days, sent proposals) without a reload.
  const watchedWeeks = (weeksQuery.data ?? []).filter((week) => week.phase !== "archived" && week.phase !== "upcoming").map((week) => week.week_start);
  useWeekChangeWatch(defaultDepartmentId, watchedWeeks, "public", { realtime: active.canSubmit, gate: !sadranAnywhere.isLoading && !sadranAnywhere.isSadran });
  const carsQuery = useCars(defaultDepartmentId);
  const maintenanceQuery = useMaintenanceBlocks(defaultDepartmentId);
  const ridesOnMyCarsQuery = useRidesOnCarsQuery([...new Set((upcomingRidesQuery.data ?? []).flatMap((ride) => (ride.car_id ? [ride.car_id] : [])))].sort());
  const settingsQuery = useDepartmentSettings(defaultDepartmentId);
  // Owner 2026-10-16: list/table choice and the "children's rides" option are remembered on this device.
  const displayPrefs = useMyDisplayPrefs();
  // REQ §13.202: the eye menu offers "rides of who let me edit" only to someone who was named an editor.
  const rideEditorsQuery = useRideEditorsQuery();
  const isRideEditor = (rideEditorsQuery.data?.grantedToMe ?? []).some((link) => link.named);
  const editorRowShown = (row: { editorVia?: { named: boolean; coParent: boolean } | null }) =>
    (displayPrefs.showEditorRides && !!row.editorVia?.named) || (displayPrefs.showCoParentRides && !!row.editorVia?.coParent);
  const [searchParams, setSearchParams] = useSearchParams();
  // `?view=week|list` wins for this visit; otherwise the last choice made on this device (list by default).
  const weekView = (searchParams.get("view") ?? displayPrefs.view) === "week";
  // REQ §13.177 (d): my children's rides and their other parent's rides are two separate options.
  const myChildrenQuery = useMyChildrenQuery(displayPrefs.showKidsRides);
  const myChildIds = new Set(displayPrefs.showKidsRides ? (myChildrenQuery.data ?? []).map((child) => child.id) : []);
  const coGuardiansQuery = useMyCoGuardiansQuery(displayPrefs.showCoParentRides);
  const guardianIds = new Set(displayPrefs.showCoParentRides ? coGuardiansQuery.data ?? [] : []);
  const showFamilyRides = displayPrefs.showKidsRides || displayPrefs.showCoParentRides;
  // The rides query waits for the co-guardian lookup so it runs once with both id lists.
  const kidsRidesQuery = useMyChildrenRidesQuery([...myChildIds].sort(), showFamilyRides && !weekView && !coGuardiansQuery.isFetching, [...guardianIds].sort());
  const { tight: tightRideIds, mirrorNeighbours } = useTightRideIds(defaultDepartmentId, upcomingRidesQuery.data ?? [], weeksQuery.data ?? [], settingsQuery.data, homeDestinationIds[defaultDepartmentId ?? ""], carsQuery.data ?? []);

  // Show the immediate-car entry point for the current week even before its
  // Siddur has been published. In that case the same request is filed for the
  // coordinator rather than auto-approved; hiding the entry point entirely
  // made an available car look unavailable.
  const now = new Date();
  const [selectedMyRide, setSelectedMyRide] = useState<BoardRide | null>(null);
  const collapsedWeeks = useCollapsedWeeks();
  const [confirmAction, setConfirmAction] = useState<ConfirmAction | null>(null);
  const freedGate = useFreedCarGate();
  // FC1 (REQ item 231): the very call the confirmation sends, tried and rolled back - who waiting gets the freed car
  // R22B1: a trip whose ride carries another trip of mine — the default answer cancels only this trip
  const partOthers = ridePartOthers(confirmAction, requestsQuery.data ?? []);
  // A ride of someone who named me an editor, or one I filed in someone else's name (DP1-8): cancelled as theirs, and they are told.
  const cancelsAsEditor = (row: MyRequestRow) => !!row.editorOf || isFiledForOther(row, profileQuery.data?.id);
  const confirmFreedLine = useFreedCarLine(
    partOthers.length ? null : confirmAction?.kind === "withdraw"
      ? { action: confirmAction.row.editorOf ? "ride_editor_withdraw_request" : "withdraw_request",
          args: { p_request_id: confirmAction.row.id, p_expected_version: confirmAction.row.version } }
      : confirmAction?.kind === "cancel" && confirmAction.row.ride
        ? { action: cancelsAsEditor(confirmAction.row) ? "ride_editor_cancel_ride" : "cancel_ride",
            args: { p_ride_id: confirmAction.row.ride.id, p_reason: "CANCELLED_BY_MEMBER", p_expected_version: confirmAction.row.ride.version } }
        : null);

  const [shortenRow, setShortenRow] = useState<DisplayRow | null>(null);
  // SP1 (REQ item 228): "פיצול" on a multi-day request — its first leg, length and the clicked row's version.
  const [splitTarget, setSplitTarget] = useState<SplitTarget | null>(null);
  function openSplit(row: DisplayRow) {
    const legs = row.seriesLegs ?? [];
    const first = legs[0];
    const anchor = first?.departAt ?? first?.returnAt;
    if (!first || !anchor || legs.length < 2) return;
    setSplitTarget({ requestId: first.id, firstDay: dateKey(anchor), count: legs.length, version: first.version ?? null });
  }
  // "My rides" week view (owner 2026-10-11): a tapped request / suggestion block opens its own sheet; a ride block
  // reuses `selectedMyRide`, a proposal block navigates like `OpenProposalButton`.
  const [selectedRequestId, setSelectedRequestId] = useState<string | null>(null);
  const [selectedSuggestion, setSelectedSuggestion] = useState<TemplateSuggestion | null>(null);
  const openProposal = useOpenProposal();
  const cancelRideMutation = useCancelRideMutation();
  const cancelRidePartMutation = useCancelRidePartMutation();
  const cancelSeriesDay = useCancelSeriesDay();
  const removeMeMutation = useRemoveRidePassengerMutation();
  const editMutation = useEditRideMutation();
  // REQ §13.203: the car is taken at the new hours — ask the drivers in the way to make room, only after talking.
  const makeRoom = useMakeRoom({ onDone: () => setSelectedMyRide(null) });
  const placeOnOwnCarMutation = usePlaceOnOwnCarMutation();
  const restoreDuplicateMutation = useRestoreDuplicateMutation();
  const ownCarsQuery = useMyTemporaryCars(profileQuery.data?.id);
  const ownCars = (ownCarsQuery.data ?? []).filter((car) => car.status === "active" && !car.retired_at).map((car) => ({ id: car.id, name: car.name }));
  // Owner 2026-11-03 (REQ §13.182): cars I am responsible for plus my own private cars, each offering "add a ride on this car".
  const homeCars = [
    ...(myCarsQuery.data ?? []),
    ...(ownCarsQuery.data ?? []).filter((car) => car.status !== "retired" && !car.retired_at && !(myCarsQuery.data ?? []).some((mine) => mine.id === car.id)),
  ];
  // MC1 (REQ item 218): the cars of the rides I am on now (driver or passenger), unless listed above already.
  useNowQuarter();
  const relevantCarIdList = relevantCarIds(upcomingRidesQuery.data ?? [], now, new Set(homeCars.map((car) => car.id)));
  const relevantCars = useCarsByIdsQuery(relevantCarIdList).data ?? [];
  // During a week that is already running the ride is for this week, from today; otherwise the form's own default week.
  const currentWeekStart = dateKey(weekStartFor(now));
  const addRideWeek = (weeksQuery.data ?? []).some((week) => week.week_start === currentWeekStart && week.phase !== "archived" && week.phase !== "upcoming")
    ? { week: currentWeekStart, day: dateKey(now) }
    : {};
  const withdrawMutation = useWithdrawRequestMutation();
  const withdrawAllMutation = useWithdrawAllRequestsMutation();
  const withdrawClaimMutation = useWithdrawFreedSlotClaimMutation();
  const optOutMutation = useSetFreedSlotOptOutMutation();
  const selectedRideWeekStart = selectedMyRide?.week_start ?? undefined;
  const selectedRideWeekQuery = useBoardRides(defaultDepartmentId, selectedRideWeekStart);
  const selectedRideChangesQuery = useRideChanges(defaultDepartmentId, selectedRideWeekStart, { scoped: true, enabled: !!selectedMyRide });
  const sheetCarActions = useRideSheetCarActions({
    departmentId: selectedMyRide?.department_id ?? undefined,
    profileId: profileQuery.data?.id,
    myRequestIds: new Set((requestsQuery.data ?? []).map((request) => request.id)),
    week: (weeksQuery.data ?? []).find((week) => week.week_start === selectedMyRide?.week_start) ?? null,
    isMember: active.canSubmit,
    now,
  });

  // `?focus=<request_id>` (notification deep link, `notification_default_url`'s `/my?focus=<id>`
  // case, formerly `/requests?focus=`): scroll the matching card into view and ring-highlight it.
  const focusedId = searchParams.get("focus");
  const [cancelHandledFor, setCancelHandledFor] = useState<string | null>(null);
  const [openHandledFor, setOpenHandledFor] = useState<string | null>(null);
  const highlightedRef = useRef<HTMLDivElement | null>(null);
  useEffect(() => {
    if (focusedId) highlightedRef.current?.scrollIntoView({ behavior: "smooth", block: "center" });
  }, [focusedId]);

  // REQ §13.108 f: one fetch for the "be back on time" neighbours of every upcoming ride shown below
  // (the member's request rows and the upcoming-ride cards).
  const viewerId = profileQuery.data?.id;
  const handoverRideIds = [
    ...rowHandoverRideIds(toDisplayRows((requestsQuery.data ?? []).filter((row) => {
      const day = rowDay(row);
      return !day || isTodayOrLater(day, now);
    }))),
    ...(upcomingRidesQuery.data ?? []).flatMap((ride) => (ride.id ? [ride.id] : [])),
  ];
  const serverNeighbours = useCarNeighboursQuery(handoverRideIds).data;
  // REQ item 267: a stop of my own that a ride I am merged into does not pass (placed requests only).
  const skippedStopsByRequest = useSkippedStopsQuery((requestsQuery.data ?? [])
    .filter((row) => row.ride && row.ride.status !== "cancelled" && (!rowDay(row) || isTodayOrLater(rowDay(row)!, now)))
    .map((row) => row.id)).data;
  // Owner 2026-10-16: on a day the view hides (unpublished, managed by the viewer) the client mirror fills in.
  const neighboursByRide = serverNeighbours ? new Map(serverNeighbours) : undefined;
  if (neighboursByRide) {
    for (const id of new Set(handoverRideIds)) {
      if (neighboursByRide.has(id)) continue;
      const mirrored = mirrorNeighbours(id);
      if (mirrored) neighboursByRide.set(id, mirrored);
    }
  }

  const isLoading = active.isLoading || profileQuery.isLoading || requestsQuery.isLoading || upcomingRidesQuery.isLoading || weeksQuery.isLoading;

  if (isLoading) {
    return (
      <div className="mx-auto max-w-2xl space-y-4 p-4">
        <PageHeader title={t("screen.home.title")} />
        <CardListSkeleton count={2} />
        <CardListSkeleton count={2} />
      </div>
    );
  }

  // Only what lies ahead (REQ §13 item 91): a request/ride whose day has already passed never
  // shows on `/my`, in any of the sections below — it belongs to `/my/history` instead.
  const requests = (requestsQuery.data ?? [])
    .filter((row) => {
      const day = rowDay(row);
      return !day || isTodayOrLater(day, now);
    })
    // REQ §13.177 (c): what I filed for someone else shows only with its display option on.
    .filter((row) => displayPrefs.showFiledForOthers || !isFiledForOther(row, viewerId))
    // REQ §13.202: the requests of the people who named me their editor, only with that option on; a co-parent's
    // (item i) with the co-parent option.
    // (j): a request my child is on, whoever filed it, with "הצגת נסיעות הילדים".
    .filter((row) => (!row.editorOf && !row.childOf) || (!!row.editorOf && editorRowShown(row)) || (!!row.childOf && displayPrefs.showKidsRides))
    .sort((a, b) => requestStart(a) - requestStart(b) || a.id.localeCompare(b.id));

  const upcomingRides = upcomingRidesQuery.data ?? [];

  function setView(next: "week" | "list") {
    displayPrefs.setView(next);
    // The picked view is remembered; a `?view=` of this visit must not override it any more.
    const params = new URLSearchParams(searchParams);
    params.delete("view");
    setSearchParams(params, { replace: true });
  }
  function openWeekTarget(target: MyWeekTarget) {
    if (target.type === "ride") setSelectedMyRide(target.ride);
    else if (target.type === "request") setSelectedRequestId(target.row.id);
    else if (target.type === "suggestion") setSelectedSuggestion(target.suggestion);
    else if (target.type !== "maintenance" && target.row.pendingProposal) void openProposal.open(target.row.pendingProposal.id);
  }

  const nextAction = requests.find((r) => r.status === "proposed" && r.pendingProposal && isAwaitingAnswer(r.pendingProposal));
  // R13M4: a multi-day request is one card here too (folded first), not one card per day.
  const unserved = toDisplayRows(requests).filter(
    // R10B5: a request served by its plan B is placed — never listed as unserved / waitlisted.
    (r) => !r.servedByAlternative && UNSERVED_STATUSES.has(displayStatus(r)) && r.id !== nextAction?.id,
  );

  // R7B8-1: "all placed" only when nothing is still waiting for the siddur; with neither unserved
  // requests nor that line, the section (and its heading) is not shown at all.
  const allPlaced = !requests.some((r) => r.status === "submitted" || r.status === "draft")
    && requests.some((r) => r.status === "assigned" || r.status === "merged");
  const weeks = (weeksQuery.data ?? []).map((w) => ({ weekStart: w.week_start, phase: w.phase }));
  const homeWeek = resolveHomeWeek(
    profileQuery.data?.home_week_preference ?? "auto",
    weeks,
    hasRideTodayOrTomorrow(
      upcomingRides.flatMap((ride) => ride.starts_at ? [ride.starts_at] : []),
      now,
    ),
  );
  // REQ §13.91: the ONE "my rides" list — every upcoming request, grouped by week (today
  // onward, already filtered above). `homeWeek` still decides which week the empty-state copy
  // and the new-request entry point talk about.
  // QB13: a request shown in the "unserved" section is not listed a second time below.
  const unservedIds = new Set(unserved.flatMap((r) => [r.id, ...(r.seriesLegs ?? []).map((leg) => leg.id)]));
  // Owner 2026-10-13: one item per trip — a request carries the rides serving it; a ride none of my requests
  // reaches (I drive someone else's request, a reservation names me) is its own item in its week.
  // Owner 2026-10-16: read-only rides of my children (display option), muted and named, listed with mine.
  // An owner's request (REQ §13.202) is not mine: their ride stays a family ride, joined to their row when it shows.
  const myRequestIds = new Set((requestsQuery.data ?? []).filter((request) => !request.editorOf && !request.childOf).map((request) => request.id));
  const relatedByRide = showFamilyRides && !weekView
    ? selectRelatedRides(kidsRidesQuery.data ?? [], { profileId: viewerId, childIds: myChildIds, guardianIds }, myRequestIds)
    : new Map<string, { kind: "child" | "guardian"; name: string }[]>();
  const relatedRides = (kidsRidesQuery.data ?? []).filter((ride) => !!ride.id && relatedByRide.has(ride.id) && !upcomingRides.some((mine) => mine.id === ride.id));
  const listedRides = [...upcomingRides, ...relatedRides];
  const rideRequestIds = (ride: BoardRide) => servedOf(ride).flatMap((entry) => (entry.request_id ? [entry.request_id] : []));
  const closedWeeks = closedByWeek(closedQuery.data ?? []);
  const tripWeeks = buildTripWeeks(toDisplayRows(requests.filter((r) => !unservedIds.has(r.id))), unserved, listedRides, rideRequestIds);
  const unservedRides = ridesByRequestRow(unserved, upcomingRides, rideRequestIds);
  const openIssuesByCar = countByCar(openCarIssuesQuery.data ?? []);
  const missingGuidesByCar = new Map<string, string[]>();
  for (const row of missingGuidesQuery.data ?? []) missingGuidesByCar.set(row.car_id, [...(missingGuidesByCar.get(row.car_id) ?? []), row.title]);
  // DB3/NS1: a טיפול, a time reservation or another ride on my car during my ride is said on its card.
  const alongsideByRide = alongsideMyRides(upcomingRides, ridesOnMyCarsQuery.data ?? [], maintenanceQuery.data ?? []);
  const rideCardOf = (ride: (typeof upcomingRides)[number]) => {
    const related = ride.id ? relatedByRide.get(ride.id) : undefined;
    const card = myRideCard(ride, requests, rideTypesQuery.data ?? [], {
      viewerId,
      neighbours: ride.id ? neighboursByRide?.get(ride.id) : undefined,
      tight: !!ride.id && tightRideIds.has(ride.id),
      relatedLabel: related?.length ? tv("myWeek.kidRideOf", { name: related.map((entry) => entry.name).join(", ") }) : undefined,
    }, ride.department_id ? homeDestinationIds[ride.department_id] : undefined, ride.id ? rideSummaries.get(ride.id) : undefined);
    // REQ item 248: more people than seats after a member's edit
    const seatsShort = ride.id ? seatsShortText(seatShortfalls.get(ride.id)) : undefined;
    // CR1 (REQ item 257): the car's open issues, on every ride of mine.
    const openIssues = ride.car_id && !related ? openIssuesByCar.get(ride.car_id) : undefined;
    if (!card) return card;
    const alongside = ride.id ? alongsideByRide.get(ride.id)?.map(alongsideLine) : undefined;
    // REQ item 259: the car's "איך עושים…" guides, one tap away.
    const hasGuides = !!ride.car_id && !related && !!carsWithGuides?.has(ride.car_id);
    return { ...card, ...(alongside ? { alongside } : {}), ...(seatsShort ? { seatsShort } : {}), ...(openIssues ? { openIssues } : {}), ...(hasGuides ? { hasGuides } : {}) };
  };
  const rideCardsOf = (rides: readonly (typeof upcomingRides)[number][] | undefined) =>
    (rides ?? []).flatMap((ride) => { const data = rideCardOf(ride); return data ? [data] : []; });
  const openRide = (rideId: string) => setSelectedMyRide(listedRides.find((ride) => ride.id === rideId) ?? null);
  // The display row (series folded) a tapped week-view request block stands for — the same row the list renders.
  const selectedWeekRow = selectedRequestId
    ? toDisplayRows(requests).find((row) => row.id === selectedRequestId || row.seriesLegs?.some((leg) => leg.id === selectedRequestId)) ?? null
    : null;
  // REQ item 258 (d): "cancel one of my rides" from the chat opens that request's own confirmation here
  // (`/my?focus=<id>&cancel=1`) — the same rules as the row's red "ביטול". Once per focused request (render-time
  // "remembered value" idiom: no effect, no hook after the loading return).
  // REQ item 258 (d): "פתיחה" on a chat answer about my ride (`/my?focus=<id>&open=1&week=<its week>`) opens what a tap
  // on it opens — its ride's details, or the request itself before it has a ride. Once per focused request.
  if (searchParams.get("open") === "1" && focusedId && requestsQuery.isSuccess && upcomingRidesQuery.isSuccess && openHandledFor !== focusedId) {
    setOpenHandledFor(focusedId);
    const ride = listedRides.find((r) => r.status !== "cancelled" && rideRequestIds(r).includes(focusedId));
    if (ride) setSelectedMyRide(ride);
    else setSelectedRequestId(focusedId);
  }
  if (searchParams.get("cancel") === "1" && focusedId && requestsQuery.isSuccess && cancelHandledFor !== focusedId) {
    setCancelHandledFor(focusedId);
    const row = toDisplayRows(requests).find((r) => r.id === focusedId || r.seriesLegs?.some((leg) => leg.id === focusedId));
    if (row && !row.companionOf && !isOnUnpublishedDay(row)) {
      setConfirmAction(row.ride && row.ride.status !== "cancelled" ? { kind: "cancel", row } : { kind: "withdraw", row });
    }
  }
  const phaseOf = (weekStart: string) => weeks.find((w) => w.weekStart === weekStart)?.phase;
  const openOffers = (freedOffersQuery.data ?? []).filter(
    // REQ §13.168: an offer with several options waits for the Sadran (pending_approval); the member may step out.
    (o) => (o.offerStatus === "open" || o.offerStatus === "pending_approval") && (o.claimStatus === "offered" || o.claimStatus === "claimed"),
  );
  // Fetch the selected ride's complete week before editing. The Home card is
  // intentionally small, but the same conflict and pending-change safeguards
  // as the Siddur must still apply.
  const editableRide = selectedMyRide?.id
    ? selectedRideWeekQuery.data?.find((ride) => ride.id === selectedMyRide.id) ?? null
    : null;
  const editableWeek = (weeksQuery.data ?? []).find((week) => week.week_start === editableRide?.week_start) ?? null;
  // REQ §13.127 (b): related = driver, a served request I made or filed, a named passenger, or the private car's owner.
  const editableRideCar = editableRide ? (carsQuery.data ?? []).find((car) => car.id === editableRide.car_id) : undefined;
  const editableRideRelated = !!editableRide && isRideRelated({
    ride: editableRide,
    profileId: profileQuery.data?.id,
    myRequestIds: new Set((requestsQuery.data ?? []).map((request) => request.id)),
    carOwnerIds: carOwnerIds(editableRideCar),
  });
  const ownsEditableRide = !!editableRide &&
    // Same rule as `useMemberRideMoves` (REQ §13.179 a: anyone riding along does not stop it).
    rideMovableByMember(editableRide) &&
    active.canSubmit && editableRideRelated &&
    isRideDayEditable(editableRide.starts_at, now) &&
    (editableWeek?.phase === "published" || editableWeek?.phase === "live") &&
    !(selectedRideChangesQuery.data ?? []).some((change) => change.ride_id === editableRide.id);

  // Owner 2026-10-11 (parity with the siddur's `editHrefForRide`): my own editable request served by the opened ride.
  const selectedRideOwnRequest = selectedMyRide?.id
    ? (requestsQuery.data ?? []).find((request) => request.ride?.id === selectedMyRide.id && canEditRequest(request))
    : undefined;
  // Not one of my own requests but related to the ride: its driver's request (the edit page asks the server, REQ §13.127 b).
  const selectedRideCar = selectedMyRide ? (carsQuery.data ?? []).find((car) => car.id === selectedMyRide.car_id) : undefined;
  const selectedRideRelatedRequestId = selectedMyRide && !selectedRideOwnRequest
    && isRideRelated({
      ride: selectedMyRide,
      profileId: profileQuery.data?.id,
      myRequestIds: new Set((requestsQuery.data ?? []).map((request) => request.id)),
      carOwnerIds: carOwnerIds(selectedRideCar),
    })
    ? relatedRequestIdToEdit(selectedMyRide) : undefined;
  // REQ §13.179 (a): on a merged ride everyone on it edits the shared ride — its main trip.
  const selectedRideMergedRequestId = selectedMyRide && isMergedRide(selectedMyRide) && (selectedRideOwnRequest || selectedRideRelatedRequestId)
    ? relatedRequestIdToEdit(selectedMyRide) : undefined;
  const selectedRideEditHref = selectedRideMergedRequestId ? paths.requests.edit(selectedRideMergedRequestId)
    : selectedRideOwnRequest ? paths.requests.edit(selectedRideOwnRequest.id)
    : selectedRideRelatedRequestId ? paths.requests.edit(selectedRideRelatedRequestId) : undefined;
  // Same gate as the siddur's public-notes editor: my own (or an admin's) future ride on a published/live week.
  const selectedRidePhase = selectedMyRide?.week_start ? phaseOf(selectedMyRide.week_start) : undefined;
  const canEditSelectedRideNotes = !!selectedMyRide && selectedMyRide.status !== "cancelled"
    && isRideDayEditable(selectedMyRide.starts_at, now)
    && (selectedRidePhase === "published" || selectedRidePhase === "live")
    && (selectedMyRide.driver_id === profileQuery.data?.id || !!selectedRideEditHref || !!profileQuery.data?.is_admin);

  async function saveMyRideMove(move: RideMove) {
    if (!editableRide || !ownsEditableRide || !editableRide.department_id || !editableRide.week_start || !editableRide.origin_id || !editableRide.destination_id) return;
    if (conflictingRides(move, selectedRideWeekQuery.data ?? [], effectiveWeekSettings(settingsQuery.data, editableWeek).turnaroundMinutes).length) {
      void makeRoom.startMove({ departmentId: editableRide.department_id, weekStart: editableRide.week_start }, move, null);
      return;
    }
    const departmentId = editableRide.department_id;
    const weekStart = editableRide.week_start;
    const input = {
      id: move.rideId,
      department_id: departmentId,
      week_start: weekStart,
      car_id: move.carId,
      starts_at: move.startsAt,
      ends_at: move.endsAt,
      origin_id: editableRide.origin_id,
      destination_id: editableRide.destination_id,
      driver_id: editableRide.driver_id,
    };
    // FC1 (REQ item 231): a move that frees the car for someone waiting asks first ("הרכב יתפנה לאחרים")
    await freedGate.run(editRidePreview(input, move.expectedVersion), (keepOut) => void (async () => {
      try {
        // REQ item 237: "לשמור בלי להעביר את הרכב" — the save's calls carry the keep header
        await withFreedCarChoice(keepOut, () => editMutation.mutateAsync({ input, expectedVersion: move.expectedVersion, departmentId, weekStart }));
        setSelectedMyRide(null);
        toast.success(he.rideEditing.saved);
      } catch { /* The mutation presents the database validation error. */ }
    })());
  }

  /** `keepOut`: "לבטל בלי להעביר את הרכב" (REQ item 237) — the calls carry the keep header. */
  async function runConfirmAction(keepOut = false, whole = false) {
    if (!confirmAction) return;
    await withFreedCarChoice(keepOut, () => runConfirmActionCalls(whole));
  }

  async function runConfirmActionCalls(whole = false) {
    if (!confirmAction) return;
    try {
      if (confirmAction.kind === "cancel" && confirmAction.row.ride && partOthers.length && !whole) {
        await cancelRidePartMutation.mutateAsync({ rideId: confirmAction.row.ride.id, requestId: confirmAction.row.id, expectedVersion: confirmAction.row.ride.version });
        toast.success(tv("request.cancelPartDone", { place: confirmAction.row.destination, other: partOthers[0]!.destination }));
        setConfirmAction(null);
        return;
      }
      if (confirmAction.kind === "withdrawAll") {
        await withdrawAllMutation.mutateAsync(confirmAction);
      } else if (confirmAction.kind === "withdraw") {
        await withdrawMutation.mutateAsync({ requestId: confirmAction.row.id, expectedVersion: confirmAction.row.version, asEditor: !!confirmAction.row.editorOf });
      } else if (confirmAction.kind === "withdrawFreedClaim") {
        await withdrawClaimMutation.mutateAsync({ offerId: confirmAction.offerId, requestId: confirmAction.requestId });
      } else if (confirmAction.row.ride) {
        await cancelRideMutation.mutateAsync({
          rideId: confirmAction.row.ride.id,
          reason: "CANCELLED_BY_MEMBER",
          expectedVersion: confirmAction.row.ride.version,
          asEditor: cancelsAsEditor(confirmAction.row),
        });
      }
      setConfirmAction(null);
    } catch { /* Mutation shows a localized error; keep confirmation open for retry. */ }
  }

  const myRideEditor = editableRide && ownsEditableRide && !selectedRideEditHref ? (
    <MemberRideEditor
      key={`${editableRide.id}:${editableRide.version}:editor`}
      ride={editableRide}
      cars={carsQuery.data ?? []}
      viewerId={profileQuery.data?.id}
      saving={editMutation.isPending || makeRoom.pending || freedGate.checking}
      onSave={(move) => void saveMyRideMove(move)}
    />
  ) : null;

  return (
    <div className={cn("mx-auto space-y-6 p-4 pb-[calc(7rem+env(safe-area-inset-bottom))]", weekView ? "max-w-5xl lg:max-w-none" : "max-w-2xl")}>
      <PageHeader
        title={t("screen.home.title")}
        subtitle={
          profileQuery.data?.full_name
            ? tv("home.greeting", { name: profileQuery.data.full_name })
            : undefined
        }
        actions={weekView ? undefined : (
          <div className="flex items-center gap-2">
            <AskChatButton />
            {active.canSubmit && active.departmentId ? <LongRangeMenu departmentId={active.departmentId} /> : null}
            <MyWeekDisplayMenu
              view="list"
              onViewChange={setView}
              showKidsRides={displayPrefs.showKidsRides}
              onShowKidsRidesChange={displayPrefs.setShowKidsRides}
              showCoParentRides={displayPrefs.showCoParentRides}
              onShowCoParentRidesChange={displayPrefs.setShowCoParentRides}
              showFiledForOthers={displayPrefs.showFiledForOthers}
              onShowFiledForOthersChange={displayPrefs.setShowFiledForOthers}
              showEditorRides={displayPrefs.showEditorRides}
              onShowEditorRidesChange={isRideEditor ? displayPrefs.setShowEditorRides : undefined}
            />
          </div>
        )}
      />

      {!active.canSubmit && <p className="text-sm text-muted-foreground">{he.departmentContext.noMembership} <Link to={paths.siddur({ dept: active.departmentId })}>{he.nav.siddur}</Link></p>}

      {homeCars.length > 0 ? (
        <section className="space-y-2">
          <h2 className="text-sm font-semibold text-muted-foreground">{he.carPage.homeMyCarsTitle}</h2>
          <div className="space-y-2">
            {homeCars.map((car) => (
              <HomeCarCard
                key={car.id}
                car={car}
                checklistPrompt={checklistPromptCarIds.has(car.id)}
                hasGuides={!!carsWithGuides?.has(car.id)}
                missingGuides={missingGuidesByCar.get(car.id)}
                addRideTo={active.canSubmit ? paths.requests.new({ ...addRideWeek, car: car.id }) : undefined}
              />
            ))}
          </div>
        </section>
      ) : null}

      {relevantCars.length > 0 ? (
        <section className="space-y-2" data-testid="home-relevant-cars">
          <h2 className="text-sm font-semibold text-muted-foreground">{he.carPage.homeRelevantCarsTitle}</h2>
          <div className="space-y-2">
            {relevantCars.map((car) => <HomeCarCard key={car.id} car={car} hasGuides={!!carsWithGuides?.has(car.id)} />)}
          </div>
        </section>
      ) : null}

      {/* REQ item 150 b: tasks the car's managers asked of the next user — only inside the ride's window. */}
      <MyCarTasksCard />

      {/* Owner 2026-10-13: the week view needs no "רוצה רכב עכשיו!" — tapping "now" in the grid does the same. */}
      {active.canSubmit && defaultDepartmentId && !weekView ? <CarNowButton departmentId={defaultDepartmentId} /> : null}

      {nextAction?.pendingProposal ? (
        <OpenProposalButton
          proposalId={nextAction.pendingProposal.id}
          asChild
          variant="ghost"
          className="h-auto w-full justify-start rounded-md border-s-4 border-maintenance bg-maintenance/10 p-3 text-start text-sm font-normal text-inherit hover:bg-maintenance/10"
        >
          <div>
            <p className="font-medium text-maintenance">{t("home.nextAction")}</p>
            {reasonLine(nextAction) ? <p className="line-clamp-3 whitespace-normal break-words text-foreground/80">{reasonLine(nextAction)}</p> : null}
          </div>
        </OpenProposalButton>
      ) : null}

      {weekView ? (
        <MyWeekView
          departmentId={defaultDepartmentId}
          homeDestinationId={homeDestinationIds[defaultDepartmentId ?? ""]}
          profileId={viewerId}
          requests={requests}
          weeks={weeksQuery.data ?? []}
          homeWeekStart={homeWeek?.weekStart}
          canSubmit={active.canSubmit}
          onTarget={openWeekTarget}
          onViewChange={setView}
          showKidsRides={displayPrefs.showKidsRides}
          onShowKidsRidesChange={displayPrefs.setShowKidsRides}
          showCoParentRides={displayPrefs.showCoParentRides}
          onShowCoParentRidesChange={displayPrefs.setShowCoParentRides}
          showFiledForOthers={displayPrefs.showFiledForOthers}
          onShowFiledForOthersChange={displayPrefs.setShowFiledForOthers}
          showEditorRides={displayPrefs.showEditorRides}
          onShowEditorRidesChange={isRideEditor ? displayPrefs.setShowEditorRides : undefined}
          childIds={myChildIds}
          guardianIds={guardianIds}
        />
      ) : null}

      {!weekView ? <TemplateSuggestions /> : null}

      {/* R3U1: setup banners sit below the next action so they never push it off the first screen. */}
      <DeviceSetupPrompts />

      {!weekView && (unserved.length > 0 || allPlaced) ? <section className="space-y-3">
        <h2 className="text-sm font-semibold text-muted-foreground">{t("home.unservedRequests")}</h2>
        {unserved.length === 0 ? (
          <EmptyState icon={MessageCircleQuestion} message={t("home.emptyUnserved")} />
        ) : (
          <div className="space-y-2">
            {unserved.map((row) => (
              <RequestRow
                key={row.id}
                row={row}
                viewerId={viewerId}
                viewerDrives={!profileQuery.data?.does_not_drive}
                highlighted={row.id === focusedId}
                rowRef={row.id === focusedId ? highlightedRef : undefined}
                homeDestinationId={homeDestinationIds[row.departmentId]}
                rides={rideCardsOf(unservedRides.get(row.id))}
                onOpenRide={openRide}
                onWithdraw={(target) => setConfirmAction({ kind: "withdraw", row: target })}
                onCancelRide={(target) => setConfirmAction({ kind: "cancel", row: target })}
                onShorten={setShortenRow}
                onSplit={openSplit}
                onOptOutChange={(target, optOut) => optOutMutation.mutate({ requestId: target.id, optOut })}
                onPlaceOnOwnCar={(target, carId) =>
                  placeOnOwnCarMutation.mutate({ requestId: target.id, carId }, { onSuccess: () => toast.success(he.request.placedOnOwnCar) })
                }
                onRestoreDuplicate={(target) =>
                  restoreDuplicateMutation.mutate(target.id, { onSuccess: () => toast.success(he.request.notDuplicateRestored) })
                }
                ownCars={ownCars}
                actionPending={placeOnOwnCarMutation.isPending || restoreDuplicateMutation.isPending}
              />
            ))}
          </div>
        )}
      </section> : null}

      {openOffers.length > 0 ? (
        <section className="space-y-2">
          <h2 className="text-sm font-semibold text-muted-foreground">{he.freedSlot.title}</h2>
          {openOffers.map((offer) => (
            <div key={offer.offerId} className="space-y-2 rounded-md border border-maintenance/40 bg-maintenance/10 p-3 text-sm">
              <p>
                {/* R17U4: the day and my own trip's hours, not the car's whole free gap. */}
                {tv("requestsList.freedSlotOffer", {
                  car: offer.carName,
                  day: formatDayDate(offer.tripDepartAt ?? offer.startsAt),
                  // the range reads left to right inside the Hebrew sentence (isolate marks around both times)
                  depart: `\u2066${formatTime(new Date(offer.tripDepartAt ?? offer.startsAt))}`,
                  return: `${formatTime(new Date(offer.tripReturnAt ?? offer.endsAt))}\u2069`,
                })}
              </p>
              <p className="text-xs text-muted-foreground">{he.freedSlot.sadranDeciding}</p>
              <Button
                size="sm"
                variant="outline"
                data-testid="freed-step-out"
                onClick={() => setConfirmAction({ kind: "withdrawFreedClaim", offerId: offer.offerId, requestId: offer.requestId })}
              >
                {he.freedSlot.stepOut}
              </Button>
            </div>
          ))}
        </section>
      ) : null}

      {!weekView ? <section className="space-y-3 border-t pt-4">
        <h2 className="text-sm font-semibold text-muted-foreground">{t("home.myRides")}</h2>
        {upcomingRidesQuery.isError ? <ErrorState onRetry={() => void upcomingRidesQuery.refetch()} /> : null}
        {tripWeeks.length === 0 ? (
          <EmptyState
            icon={Inbox}
            message={
              !homeWeek || homeWeek.phase === "published" || homeWeek.phase === "live"
                ? t("home.emptyRequestsPublished")
                : tv("home.emptyRequestsOpen", {
                    weekLabel: formatWeekRangeLabel(homeWeek.weekStart),
                  })
            }
            action={<>
              <RequestDeadlineNote week={weeksQuery.data?.find((w) => w.week_start === homeWeek?.weekStart)} />
              {active.canSubmit && <NewRequestButton variant="inline" />}
            </>}
          />
        ) : (
          tripWeeks.map((group) => {
            const phase = phaseOf(group.weekStart);
            const weekKey = `${group.weekStart}:${group.departmentId}`;
            const collapsed = collapsedWeeks.isCollapsed(weekKey);
            return (
              <div key={weekKey} className="space-y-2" data-week-start={group.weekStart}>
                {/* Owner 2026-10-13: a week folds to its heading (remembered on this device). */}
                <button
                  type="button"
                  className="flex min-h-11 w-full items-center justify-between gap-2 rounded-md text-start"
                  aria-expanded={!collapsed}
                  onClick={() => collapsedWeeks.toggle(weekKey)}
                  data-testid="my-week-toggle"
                >
                  <span className="flex items-center gap-1 font-medium">
                    <ChevronDown className={cn("size-4 shrink-0 transition-transform", collapsed && "rotate-90")} aria-hidden="true" />
                    <span dir="ltr">{formatWeekRangeLabel(group.weekStart)}</span>
                    {collapsed ? <span className="text-sm font-normal text-muted-foreground">{tv("home.collapsedCount", { count: String(group.items.length) })}</span> : null}
                  </span>
                  {phase ? <span className="text-sm text-muted-foreground">{he.phase[phase]}</span> : null}
                </button>
                <RequestDeadlineNote week={group.departmentId === defaultDepartmentId ? weeksQuery.data?.find((w) => w.week_start === group.weekStart) : null} className="-mt-1" />
                {collapsed ? null : <>
                {group.rows.some((row) => canEditRequest(row) && !isPublishedDayWindow(row.window)) ? (
                  <Button
                    size="sm"
                    variant="outline"
                    onClick={() => setConfirmAction({ kind: "withdrawAll", departmentId: group.departmentId, weekStart: group.weekStart })}
                  >
                    {he.requestsList.withdrawAll}
                  </Button>
                ) : null}
                {group.items.map((item) => {
                  if (item.kind === "ride") {
                    const data = rideCardOf(item.ride);
                    return data ? <RideCard key={data.id} ride={data} onClick={() => setSelectedMyRide(item.ride)} /> : null;
                  }
                  const row = item.row;
                  return (
                    <RequestRow
                      key={row.id}
                      row={row}
                      viewerId={viewerId}
                      viewerDrives={!profileQuery.data?.does_not_drive}
                      highlighted={row.id === focusedId}
                      rowRef={row.id === focusedId ? highlightedRef : undefined}
                      homeDestinationId={homeDestinationIds[group.departmentId]}
                      handover={rowHandover(row, neighboursByRide, viewerId)}
                      skippedStops={skippedStopsByRequest?.get(row.id)}
                      rides={rideCardsOf(item.rides)}
                      onOpenRide={openRide}
                      onWithdraw={(target) => setConfirmAction({ kind: "withdraw", row: target })}
                      onCancelRide={(target) => setConfirmAction({ kind: "cancel", row: target })}
                      onShorten={setShortenRow}
                      onSplit={openSplit}
                      onOptOutChange={(target, optOut) => optOutMutation.mutate({ requestId: target.id, optOut })}
                      onPlaceOnOwnCar={(target, carId) =>
                        placeOnOwnCarMutation.mutate({ requestId: target.id, carId }, { onSuccess: () => toast.success(he.request.placedOnOwnCar) })
                      }
                      onRestoreDuplicate={(target) =>
                        restoreDuplicateMutation.mutate(target.id, { onSuccess: () => toast.success(he.request.notDuplicateRestored) })
                      }
                      ownCars={ownCars}
                      actionPending={placeOnOwnCarMutation.isPending || restoreDuplicateMutation.isPending}
                    />
                  );
                })}
                <ClosedInWeek rows={closedWeeks.get(weekKey)} />
                </>}
              </div>
            );
          })
        )}
        {/* REQ §13.204 (d): a week whose requests all closed still shows them */}
        {[...closedWeeks].filter(([key]) => !tripWeeks.some((group) => weekGroupKey(group.weekStart, group.departmentId) === key)).map(([key, rows]) => (
          <div key={key} className="space-y-2" data-week-start={key.split(":")[0]}>
            <p className="flex min-h-11 items-center font-medium"><span dir="ltr">{formatWeekRangeLabel(key.split(":")[0] ?? "")}</span></p>
            <ClosedInWeek rows={rows} />
          </div>
        ))}
      </section> : null}

      <div className="border-t pt-4 text-center">
        <Link to={paths.myHistory()} className="text-sm font-medium text-primary underline">
          {he.myHistory.link}
        </Link>
      </div>

      {active.canSubmit ? (
        <AddRideFab />
      ) : null}

      <RideDetailSheet
        {...sheetCarActions.sheetProps(selectedMyRide, () => setSelectedMyRide(null))}
        {...(editableRide && ownsEditableRide ? { moveToCarOptions: [] } : {})}
        ride={selectedMyRide}
        weekRides={selectedRideWeekQuery.data}
        car={selectedMyRide ? (carsQuery.data ?? []).find((car) => car.id === selectedMyRide.car_id) ?? null : null}
        locationBadge={null}
        homeDestinationId={selectedMyRide?.department_id ? homeDestinationIds[selectedMyRide.department_id] : null}
        onOpenChange={(open) => !open && setSelectedMyRide(null)}
        // "+ נוסעים" (REQ §13.85): `fetchMyUpcomingRides` only returns non-cancelled,
        // still-upcoming rides — in practice always in a published/live week (rides exist
        // once solved/published, before that only draft/manual-reservation pins do); the
        // RPC itself is the real gate (`week_archived`/`not_authorized` surface as toasts).
        showAddPassengers={!!selectedMyRide && selectedMyRide.status !== "cancelled" && isRideOfMine(selectedMyRide, viewerId, myRequestIds)}
        onRemoveOwnRide={selectedMyRide?.id && selectedMyRide.driver_id === profileQuery.data?.id && !volunteerDriverOf(selectedMyRide) && selectedMyRide.version != null ? (keepOut: boolean) => void withFreedCarChoice(keepOut, () => cancelRideMutation.mutateAsync({ rideId: selectedMyRide.id!, expectedVersion: selectedMyRide.version!, reason: "CANCELLED_BY_MEMBER" })).then(() => setSelectedMyRide(null), () => undefined) : undefined}
        removingOwnRide={cancelRideMutation.isPending || cancelSeriesDay.busy}
        onCancelSeriesDay={selectedMyRide && selectedMyRide.driver_id === profileQuery.data?.id && !volunteerDriverOf(selectedMyRide) && isSeriesDay(selectedMyRide)
          ? () => cancelSeriesDay.start(selectedMyRide, () => setSelectedMyRide(null)) : undefined}
        onRemoveMe={(() => {
          const myKey = selectedMyRide ? myRidePersonKey(selectedMyRide, profileQuery.data?.id) : null;
          if (!selectedMyRide?.id || !myKey || selectedMyRide.version == null || !selectedMyRide.department_id || !selectedMyRide.week_start) return undefined;
          const { id, version, department_id, week_start } = selectedMyRide;
          return (keepOut: boolean) => void withFreedCarChoice(keepOut, () => removeMeMutation.mutateAsync({ rideId: id, expectedVersion: version, key: myKey, departmentId: department_id, weekStart: week_start }))
            .then(() => setSelectedMyRide(null), () => undefined);
        })()}
        removingMe={removeMeMutation.isPending}
        freedPreview={{
          cancel: cancelRidePreview(selectedMyRide, false),
          removeMe: removeMePreview(selectedMyRide, selectedMyRide ? myRidePersonKey(selectedMyRide, profileQuery.data?.id) : null),
        }}
        // Owner 2026-10-11: the same "edit" button as on the siddur — opens my own request on this ride (day, stops, …).
        editRequestLinks={selectedRideEditHref ? [{ href: selectedRideEditHref, label: he.rideDetail.edit }] : []}
        canEditPublicNotes={canEditSelectedRideNotes}
        editor={selectedMyRide?.needs_driver && selectedMyRide.status !== "cancelled" ? (
          // R13M5: a passenger whose driver cancelled can take the wheel from "my rides" too (not someone being driven
          // on it, nor someone who does not drive — they get the WhatsApp ask only, R17B2).
          <VolunteerDriverPanel ride={selectedMyRide} onDone={() => setSelectedMyRide(null)}
            canDrive={!profileQuery.data?.does_not_drive && !isDrivenOnRide(selectedMyRide, profileQuery.data?.id)} />
        ) : selectedMyRide && volunteerDriverOf(selectedMyRide) ? (
          // REQ §13.174: the volunteer steps down, or someone else takes the wheel from them.
          <>
            <VolunteerDriverChange ride={selectedMyRide} viewerId={profileQuery.data?.id} now={now.getTime()} onDone={() => setSelectedMyRide(null)}
              canDrive={!profileQuery.data?.does_not_drive && !isDrivenOnRide(selectedMyRide, profileQuery.data?.id)} />
            {myRideEditor}
          </>
        ) : myRideEditor ?? undefined}
      />
      {/* "My rides" week view: a tapped request opens the same row (and actions) the list shows; a tapped suggestion the same three actions. */}
      <MyWeekItemSheet
        open={!!selectedWeekRow}
        title={he.myWeek.requestSheetTitle}
        onOpenChange={(open) => { if (!open) setSelectedRequestId(null); }}
      >
        {selectedWeekRow ? (
          <RequestRow
            row={selectedWeekRow}
            viewerId={viewerId}
            viewerDrives={!profileQuery.data?.does_not_drive}
            homeDestinationId={homeDestinationIds[selectedWeekRow.departmentId]}
            handover={rowHandover(selectedWeekRow, neighboursByRide, viewerId)}
            skippedStops={skippedStopsByRequest?.get(selectedWeekRow.id)}
            onWithdraw={(target) => { setSelectedRequestId(null); setConfirmAction({ kind: "withdraw", row: target }); }}
            onCancelRide={(target) => { setSelectedRequestId(null); setConfirmAction({ kind: "cancel", row: target }); }}
            onShorten={(target) => { setSelectedRequestId(null); setShortenRow(target); }}
            onSplit={(target) => { setSelectedRequestId(null); openSplit(target); }}
            onOptOutChange={(target, optOut) => optOutMutation.mutate({ requestId: target.id, optOut })}
            onPlaceOnOwnCar={(target, carId) =>
              placeOnOwnCarMutation.mutate({ requestId: target.id, carId }, { onSuccess: () => toast.success(he.request.placedOnOwnCar) })
            }
            onRestoreDuplicate={(target) =>
              restoreDuplicateMutation.mutate(target.id, { onSuccess: () => toast.success(he.request.notDuplicateRestored) })
            }
            ownCars={ownCars}
            actionPending={placeOnOwnCarMutation.isPending || restoreDuplicateMutation.isPending}
          />
        ) : null}
      </MyWeekItemSheet>
      <MyWeekItemSheet
        open={!!selectedSuggestion}
        title={he.myWeek.suggestionSheetTitle}
        onOpenChange={(open) => { if (!open) setSelectedSuggestion(null); }}
      >
        {selectedSuggestion ? (
          <>
            <p className="text-sm text-muted-foreground">{he.myWeek.suggestionNote}</p>
            <TripSummary
              destination={selectedSuggestion.destinationName ?? selectedSuggestion.destinationText ?? ""}
              purpose={selectedSuggestion.rideTypeName ?? ""}
              departAt={selectedSuggestion.departAt}
              returnAt={selectedSuggestion.returnAt}
            />
            <TemplateSuggestionActions row={selectedSuggestion} onDone={() => setSelectedSuggestion(null)} />
          </>
        ) : null}
      </MyWeekItemSheet>
      <ShortenSeriesDialog row={shortenRow} onOpenChange={(open) => { if (!open) setShortenRow(null); }} />
      {splitTarget ? <SplitSeriesDialog target={splitTarget} onOpenChange={(open) => { if (!open) setSplitTarget(null); }} /> : null}
      {makeRoom.element}
      <FreedCarConfirmDialog dialog={freedGate.dialog} loading={editMutation.isPending} />
      {cancelSeriesDay.dialog}
      <ConfirmDialog
        open={!!confirmAction}
        onOpenChange={(open) => !open && setConfirmAction(null)}
        title={partOthers.length && confirmAction?.kind === "cancel"
          ? tv("request.cancelPartTitle", { place: confirmAction.row.destination }) : confirmDialogTitle(confirmAction)}
        description={partOthers.length && confirmAction?.kind === "cancel"
          ? tv("request.cancelPartBody", { other: partOthers[0]!.destination }) : confirmDialogDescription(confirmAction)}
        confirmLabel={partOthers.length && confirmAction?.kind === "cancel"
          ? tv("request.cancelPartOnly", { place: confirmAction.row.destination }) : confirmDialogLabel(confirmAction)}
        destructive
        loading={withdrawMutation.isPending || cancelRideMutation.isPending || cancelRidePartMutation.isPending || withdrawAllMutation.isPending || withdrawClaimMutation.isPending}
        onConfirm={() => void runConfirmAction()}
      >
        {partOthers.length ? (
          <Button className="mb-2 w-full" variant="outline" data-testid="cancel-part-whole"
            disabled={cancelRideMutation.isPending || cancelRidePartMutation.isPending}
            onClick={() => void runConfirmAction(false, true)}>
            {he.request.cancelPartWhole}
          </Button>
        ) : null}
        {seriesDayChoices(confirmAction).map((leg) => (
          <Button key={leg.rideId} className="mb-2 w-full" variant="outline" data-testid="cancel-only-day" disabled={cancelSeriesDay.busy}
            onClick={() => { setConfirmAction(null); cancelSeriesDay.start({ id: leg.rideId, version: leg.version, starts_at: leg.startsAt } as BoardRide, () => undefined); }}>
            {tv("request.cancelOnlyDay", { day: formatDayDate(leg.startsAt) })}
          </Button>
        ))}
        {confirmFreedLine ? <p className="text-sm" data-testid="freed-car-line">{confirmFreedLine}</p> : null}
        {confirmFreedLine ? (
          <KeepOutButton label={he.freedCar.keepOutCancel} disabled={withdrawMutation.isPending || cancelRideMutation.isPending}
            onClick={() => void runConfirmAction(true)} />
        ) : null}
      </ConfirmDialog>
    </div>
  );
}

/** REQ §13.204 (d): a week's closed requests, folded under its rides. */
function ClosedInWeek({ rows }: { rows: readonly ClosedRequestRow[] | undefined }) {
  if (!rows?.length) return null;
  return (
    <details className="text-sm" data-testid="my-week-closed">
      <summary className="min-h-11 cursor-pointer content-center text-muted-foreground">{tv("requestHistory.closedInWeek", { count: String(rows.length) })}</summary>
      <ClosedRequestsList rows={rows} />
    </details>
  );
}
