import { useActiveDepartment } from "@/features/auth/useActiveDepartment";
import { useProfile } from "@/features/auth/useProfile";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";

import { carBaseIsHome, roundUpToQuarterHour } from "@/features/siddur/freeWindows";
import { useDepartments } from "@/features/siddur/hooks";
import { siddurKeys } from "@/features/siddur/queryKeys";
import { useDayFreeWindows, type DayFreeWindowsAway, type DayFreeWindowsCar } from "@/features/siddur/useDayFreeWindows";
import { sadranKeys } from "@/features/sadran/keys";
import { useSession } from "@/features/auth/useSession";
import { DEFAULT_HOP_MINUTES } from "@/lib/rideRoute";
import { showErrorToast } from "@/lib/rpc";
import { pollFreedSlotThanks } from "./freedSlotThanks";
import { dateKey, weekStartFor } from "@/lib/time";

import type { CarFreeWindow } from "@/features/siddur/freeWindows";

import {
  canEditRequest,
  cancelRide,
  cancelRidePart,
  cancelSeriesDay,
  placeOnOwnCar,
  restoreDuplicateRequest,
  fetchJoinableRides,
  fetchMyFreedSlotOffers,
  fetchMyRequests,
  fetchRequestById,
  fetchRequestRowById,
  fetchRecentCompanionRows,
  fetchRequestCompanionIds,
  fetchRequestChildIds,
  fetchRouteMinutesPreview,
  fetchTemplateSuggestions,
  saveRequestTemplate,
  setFreedSlotOptOut,
  setRequestCompanions,
  setRequestChildren,
  snoozeRequestTemplate,
  stopRequestTemplate,
  submitRequest,
  submitSeriesRequest,
  withdrawFreedSlotClaim,
  withdrawRequest,
  shortenSeries,
  splitSeries,
  withdrawAllRequests,
  type HostGuestDecision,
  type JoinableRideRow,
  type RoutePreviewPoint,
  type SubmitRequestPayload,
  type SubmitRequestResult,
  fetchMyClosedRequests,
  fetchRequestHistory,
  fetchSkippedStops,
} from "./api";
import { movedRequestPayload, type RequestMove } from "./myWeek/requestMove";
import { requestsKeys } from "./queryKeys";
import { invalidateSubmittedRequest } from "./submitInvalidation";
import { recentCompanionIds } from "./recentCompanions";

export function useMyRequests() {
  const { departmentId } = useActiveDepartment();
  const { session } = useSession();
  const profileId = session?.user.id;

  return useQuery({
    queryKey: [...requestsKeys.mine(profileId), departmentId],
    queryFn: () => fetchMyRequests(profileId as string, departmentId),
    enabled: !!profileId && !!departmentId,
    staleTime: 30_000,
  });
}

/**
 * `deferInvalidation`: the request form refreshes once, itself, after its follow-up calls (companions,
 * children, template) — see `RequestForm.performSubmit` — instead of once per call.
 */
export function useSubmitRequestMutation(options: { deferInvalidation?: boolean } = {}) {
  const { session } = useSession();
  const profileId = session?.user.id;
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: (payload: SubmitRequestPayload) => submitRequest(payload),
    onSuccess: (_result, payload) => {
      if (options.deferInvalidation) return;
      invalidateSubmittedRequest(queryClient, profileId, { departmentId: payload.department_id, weekStart: payload.week_start, requestId: payload.request_id });
    },
    onError: showErrorToast,
  });
}

/**
 * Owner 2026-10-12: drag / resize one of my requests on the "my rides" week view — loads the stored request and sends
 * the same edit the form would with only the times changed (`myWeek/requestMove.ts`). Resolves with the RPC result
 * (the caller toasts the outcome).
 */
export function useMoveRequestMutation() {
  const submit = useSubmitRequestMutation();
  return useMutation({
    mutationFn: async ({ requestId, move, hostGuests }: { requestId: string; move: RequestMove; hostGuests?: Record<string, HostGuestDecision> }) => {
      const row = await fetchRequestRowById(requestId);
      if (!row) throw new Error("request_not_found");
      // R20 Q2 redo: the answers about the shared ride's guests, when the first attempt asked
      const raw = await submit.mutateAsync({ ...movedRequestPayload(row, row.weekStart, move), ...(hostGuests ? { host_guests: hostGuests } : {}) });
      return raw as unknown as SubmitRequestResult | null;
    },
    // No `onError` here: the inner submit already toasts its own failure (and invalidates on success).
  });
}

/**
 * `submit_series_request` (REQ §13.77) — a multi-day request's own legs can land in more than
 * one week/department view at once (the first day's week, any later week the span reaches),
 * so this invalidates broadly (`requests`/`siddur`/`sadran` root keys) rather than the single
 * `(department_id, week_start)` pair `useSubmitRequestMutation` targets.
 */
export function useSubmitSeriesRequestMutation(options: { deferInvalidation?: boolean } = {}) {
  const { session } = useSession();
  const profileId = session?.user.id;
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: (payload: SubmitRequestPayload) => submitSeriesRequest(payload),
    onSuccess: () => {
      if (options.deferInvalidation) return;
      queryClient.invalidateQueries({ queryKey: requestsKeys.all });
      queryClient.invalidateQueries({ queryKey: siddurKeys.all });
      queryClient.invalidateQueries({ queryKey: sadranKeys.all });
      queryClient.invalidateQueries({ queryKey: siddurKeys.myUpcomingRides(profileId, undefined).slice(0, 2) });
    },
    onError: showErrorToast,
  });
}

/**
 * `joinable_rides_for_request` (F4): fetched imperatively right after a `waitlisted` submit
 * outcome, not as a cached query — `RequestForm.performSubmit` awaits `mutateAsync` once per
 * submission, so there is no query key to invalidate. The department's `join_radius_km` for the
 * dialog's body text comes from the form's own `useDepartmentSettings` (`features/sadran/hooks`),
 * already loaded there — no second settings fetch.
 */
export function useJoinableRidesMutation() {
  return useMutation({
    mutationFn: (requestId: string): Promise<JoinableRideRow[]> => fetchJoinableRides(requestId),
  });
}

export function useWithdrawRequestMutation() {
  const { session } = useSession();
  const profileId = session?.user.id;
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: ({ requestId, expectedVersion, asEditor }: { requestId: string; expectedVersion: number; asEditor?: boolean }) =>
      withdrawRequest(requestId, expectedVersion, asEditor),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: requestsKeys.mine(profileId) });
      queryClient.invalidateQueries({ queryKey: siddurKeys.all });
      queryClient.invalidateQueries({ queryKey: sadranKeys.all });
    },
    onError: showErrorToast,
  });
}

/** REQ §13.103 c: "קיצור הבקשה". */
export function useShortenSeriesMutation() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ requestId, departAt, returnAt }: { requestId: string; departAt: string; returnAt: string }) =>
      shortenSeries(requestId, departAt, returnAt),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: requestsKeys.all });
      queryClient.invalidateQueries({ queryKey: siddurKeys.all });
      queryClient.invalidateQueries({ queryKey: sadranKeys.all });
    },
    onError: showErrorToast,
  });
}

/** SP1 (REQ item 228): split a multi-day ride into parts. */
export function useSplitSeriesMutation() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ requestId, cutAfter, expectedVersion = null }: { requestId: string; cutAfter: number[]; expectedVersion?: number | null }) =>
      splitSeries(requestId, cutAfter, expectedVersion),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: requestsKeys.all });
      queryClient.invalidateQueries({ queryKey: siddurKeys.all });
      queryClient.invalidateQueries({ queryKey: sadranKeys.all });
    },
    onError: showErrorToast,
  });
}

/** REQ §13.101 h (QM8): "לשים על הרכב הפרטי שלי". */
export function usePlaceOnOwnCarMutation() {
  const { session } = useSession();
  const profileId = session?.user.id;
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: ({ requestId, carId }: { requestId: string; carId: string }) => placeOnOwnCar(requestId, carId),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: requestsKeys.mine(profileId) });
      queryClient.invalidateQueries({ queryKey: siddurKeys.all });
      queryClient.invalidateQueries({ queryKey: sadranKeys.all });
    },
    onError: showErrorToast,
  });
}

/** REQ §13.101 e (QM4): "זו לא כפילות". */
export function useRestoreDuplicateMutation() {
  const { session } = useSession();
  const profileId = session?.user.id;
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: (requestId: string) => restoreDuplicateRequest(requestId),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: requestsKeys.mine(profileId) });
      queryClient.invalidateQueries({ queryKey: siddurKeys.all });
      queryClient.invalidateQueries({ queryKey: sadranKeys.all });
    },
    onError: showErrorToast,
  });
}

/** R22B1: one trip of a ride that carries another trip of mine (`cancel_ride_part`). */
export function useCancelRidePartMutation() {
  const { session } = useSession();
  const profileId = session?.user.id;
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ rideId, requestId, expectedVersion }: { rideId: string; requestId: string; expectedVersion?: number }) =>
      cancelRidePart(rideId, requestId, expectedVersion),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: requestsKeys.mine(profileId) });
      queryClient.invalidateQueries({ queryKey: siddurKeys.all });
      queryClient.invalidateQueries({ queryKey: sadranKeys.all });
    },
    onError: showErrorToast,
  });
}

export function useCancelRideMutation() {
  const { session } = useSession();
  const profileId = session?.user.id;
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: ({
      rideId,
      reason,
      expectedVersion,
      asEditor,
    }: {
      rideId: string;
      reason: string;
      expectedVersion?: number;
      asEditor?: boolean;
    }) => cancelRide(rideId, reason, expectedVersion, asEditor),
    onSuccess: (_data, { rideId }) => {
      pollFreedSlotThanks(rideId);
      queryClient.invalidateQueries({ queryKey: requestsKeys.mine(profileId) });
      queryClient.invalidateQueries({ queryKey: siddurKeys.all });
      queryClient.invalidateQueries({ queryKey: sadranKeys.all });
    },
    onError: showErrorToast,
  });
}

/** R20H1: one day of a multi-day ride (see `cancelSeriesDay`). */
export function useCancelSeriesDayMutation() {
  const { session } = useSession();
  const profileId = session?.user.id;
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: cancelSeriesDay,
    onSuccess: (_data, { rideId }) => {
      pollFreedSlotThanks(rideId);
      queryClient.invalidateQueries({ queryKey: requestsKeys.mine(profileId) });
      queryClient.invalidateQueries({ queryKey: siddurKeys.all });
      queryClient.invalidateQueries({ queryKey: sadranKeys.all });
    },
    onError: showErrorToast,
  });
}

/** A single request for the edit form (`/requests/:id/edit`). */
/** REQ item 267: the stops a merged ride skips, per request (nothing fetched for no ids). */
export function useSkippedStopsQuery(requestIds: readonly string[]) {
  const ids = [...new Set(requestIds)];
  return useQuery({
    queryKey: requestsKeys.skippedStops(ids),
    queryFn: () => fetchSkippedStops(ids),
    enabled: ids.length > 0,
  });
}

export function useRequestQuery(requestId: string | undefined) {
  const { session } = useSession();
  const profileId = session?.user.id;
  return useQuery({
    queryKey: [...requestsKeys.byId(requestId), profileId],
    queryFn: () => fetchRequestById(requestId as string),
    enabled: !!requestId && !!profileId,
  });
}

/** REQ §13.127 (b): the server's `can_edit_request()` — the edit page opens the form only on `true`. */
export function useCanEditRequestQuery(requestId: string | undefined) {
  return useQuery({
    queryKey: [...requestsKeys.byId(requestId), "can-edit"],
    queryFn: () => canEditRequest(requestId as string),
    enabled: !!requestId,
  });
}

export function useRequestCompanionsQuery(requestId: string | undefined) {
  return useQuery({
    queryKey: requestsKeys.companions(requestId),
    queryFn: () => fetchRequestCompanionIds(requestId as string),
    enabled: !!requestId,
  });
}

export function useRecentCompanionsQuery() {
  const { session } = useSession();
  const profileId = session?.user.id;
  return useQuery({
    queryKey: requestsKeys.recentCompanions(profileId),
    queryFn: async () => recentCompanionIds(await fetchRecentCompanionRows(profileId as string), profileId),
    enabled: !!profileId,
    staleTime: 5 * 60_000,
  });
}

export function useRequestChildrenQuery(requestId: string | undefined) {
  return useQuery({
    queryKey: [...requestsKeys.companions(requestId), "children"],
    queryFn: () => fetchRequestChildIds(requestId as string),
    enabled: !!requestId,
  });
}

/** `quietErrors`: the caller shows its own message (R25B1 c - the request form, after the ride itself was saved). */
export function useSetRequestCompanionsMutation(options: { deferInvalidation?: boolean; quietErrors?: boolean } = {}) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ requestId, profileIds }: { requestId: string; profileIds: string[] }) =>
      setRequestCompanions(requestId, profileIds),
    onSuccess: () => {
      if (options.deferInvalidation) return;
      for (const key of [siddurKeys.all, sadranKeys.all, requestsKeys.all]) void queryClient.invalidateQueries({ queryKey: key });
    },
    onError: options.quietErrors ? undefined : showErrorToast,
  });
}

export function useSetRequestChildrenMutation(options: { deferInvalidation?: boolean; quietErrors?: boolean } = {}) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ requestId, childIds }: { requestId: string; childIds: string[] }) => setRequestChildren(requestId, childIds),
    onSuccess: () => { if (options.deferInvalidation) return; void queryClient.invalidateQueries({ queryKey: requestsKeys.all }); },
    onError: options.quietErrors ? undefined : showErrorToast,
  });
}

/** Freed-slot offers addressed to me (My requests list — "אני עדיין רוצה"). */
export function useMyFreedSlotOffers() {
  const { session } = useSession();
  const profileId = session?.user.id;

  return useQuery({
    queryKey: requestsKeys.freedOffers(profileId),
    queryFn: () => fetchMyFreedSlotOffers(profileId as string),
    enabled: !!profileId,
    staleTime: 15_000,
  });
}

/** Owner (or Sadran) toggles "don't offer me freed slots" on an existing request. */
export function useSetFreedSlotOptOutMutation() {
  const { session } = useSession();
  const profileId = session?.user.id;
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: ({ requestId, optOut }: { requestId: string; optOut: boolean }) =>
      setFreedSlotOptOut(requestId, optOut),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: requestsKeys.mine(profileId) });
    },
    onError: showErrorToast,
  });
}

export function useWithdrawFreedSlotClaimMutation() {
  const { session } = useSession();
  const profileId = session?.user.id;
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: ({ offerId, requestId }: { offerId: string; requestId: string }) =>
      withdrawFreedSlotClaim(offerId, requestId),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: requestsKeys.freedOffers(profileId) });
    },
    onError: showErrorToast,
  });
}

export interface FreeCarsNowResult {
  isLoading: boolean;
  /** Today's `week_start` (Asia/Jerusalem) — the car-now flow is always about today's week. */
  weekStart: string;
  /** Today, `yyyy-MM-dd` (Asia/Jerusalem). */
  day: string;
  now: Date;
  /** Every shared car in the department (`QuickRequestSheet`'s `cars` prop, for its picker). */
  cars: DayFreeWindowsCar[];
  /** The subset of `cars` free to take right now (rounded up to the next 15 minutes). */
  freeCars: DayFreeWindowsCar[];
  freeWindows: CarFreeWindow[];
  awayWindows: DayFreeWindowsAway[];
}

/**
 * `CarNowButton` (Home §3.3, UX_FLOWS.md §18): is a shared car free *right now*, in this
 * department, today? Built on the same free-window pipeline the quick-request-from-slot flow
 * uses (`features/siddur/useDayFreeWindows.ts`) rather than a new query, scoped to today's
 * `week_start` (`weekStartFor`, CLAUDE.md hard rule 6) instead of a day/week the caller picks —
 * the car-now flow is never about a selected day.
 */
export function useFreeCarsNowQuery(departmentId: string | undefined): FreeCarsNowResult {
  const now = new Date();
  const day = dateKey(now);
  const weekStart = dateKey(weekStartFor(now));
  // From midnight, not the grid's 06:00: at 00:47 a car free all day is free now (owner 2026-10-10).
  const dayFreeWindows = useDayFreeWindows(departmentId, weekStart, day, now, "00:00");
  // REQUIREMENTS §13.93: "I need a car now" only ever offers a car based at the department
  // home — a car whose own base is elsewhere is never "free at home", even with no away window
  // of its own (it simply starts there, `carBaseIsHome`).
  const departmentsQuery = useDepartments();
  const homeDestinationId = (departmentsQuery.data ?? []).find((d) => d.id === departmentId)?.home_destination_id ?? null;
  const nowRounded = roundUpToQuarterHour(now.getTime());
  const freeCars = dayFreeWindows.cars.filter((car) =>
    carBaseIsHome(car.baseLocationId, homeDestinationId)
    && dayFreeWindows.freeWindows.some((w) => w.carId === car.id && w.start === nowRounded),
  );

  return {
    isLoading: dayFreeWindows.isLoading || departmentsQuery.isLoading,
    weekStart,
    day,
    now,
    cars: dayFreeWindows.cars,
    freeCars,
    freeWindows: dayFreeWindows.freeWindows,
    awayWindows: dayFreeWindows.awayWindows,
  };
}

/** Repeating-request suggestions for an `open` week (Home + `/requests/new`, REQ §76). */
export function useTemplateSuggestionsQuery() {
  const { session } = useSession();
  const profileId = session?.user.id;

  return useQuery({
    queryKey: requestsKeys.templateSuggestions(profileId),
    queryFn: fetchTemplateSuggestions,
    enabled: !!profileId,
    staleTime: 30_000,
  });
}

export function useSaveRequestTemplateMutation(options: { deferInvalidation?: boolean } = {}) {
  const { session } = useSession();
  const profileId = session?.user.id;
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: ({ requestId, everyWeeks }: { requestId: string; everyWeeks?: number }) => saveRequestTemplate(requestId, everyWeeks),
    onSuccess: () => {
      if (options.deferInvalidation) return;
      queryClient.invalidateQueries({ queryKey: requestsKeys.templateSuggestions(profileId) });
      queryClient.invalidateQueries({ queryKey: requestsKeys.mine(profileId) });
    },
    onError: showErrorToast,
  });
}

export function useSnoozeTemplateMutation() {
  const { session } = useSession();
  const profileId = session?.user.id;
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: ({ templateId, weekStart }: { templateId: string; weekStart: string }) =>
      snoozeRequestTemplate(templateId, weekStart),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: requestsKeys.templateSuggestions(profileId) });
    },
    onError: showErrorToast,
  });
}

export function useStopTemplateMutation() {
  const { session } = useSession();
  const profileId = session?.user.id;
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: (templateId: string) => stopRequestTemplate(templateId),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: requestsKeys.templateSuggestions(profileId) });
      queryClient.invalidateQueries({ queryKey: requestsKeys.mine(profileId) });
    },
    onError: showErrorToast,
  });
}

export function useWithdrawAllRequestsMutation() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ departmentId, weekStart }: { departmentId: string; weekStart: string }) =>
      withdrawAllRequests(departmentId, weekStart),
    onSuccess: (_result, { departmentId, weekStart }) => {
      void queryClient.invalidateQueries({ queryKey: requestsKeys.all });
      void queryClient.invalidateQueries({ queryKey: siddurKeys.myUpcomingRides(undefined, undefined).slice(0, 2) });
      void queryClient.invalidateQueries({ queryKey: sadranKeys.week(departmentId, weekStart) });
      void queryClient.invalidateQueries({ queryKey: siddurKeys.boardRides(departmentId, weekStart) });
      void queryClient.invalidateQueries({ queryKey: siddurKeys.carLocations(departmentId, weekStart) });
    },
    onError: showErrorToast,
  });
}

/**
 * REQ §13.110 (b): route minutes of an unsaved request leg for the sentence form's derived
 * "יציאה משוערת" line. Enabled only once the destination is set; `placeholderData` keeps the
 * last known value while a changed route reloads (submit uses it).
 */
export function useRouteMinutesQuery(departmentId: string | undefined, points: readonly RoutePreviewPoint[], enabled: boolean) {
  return useQuery({
    queryKey: requestsKeys.routeMinutes(departmentId, points),
    queryFn: () => fetchRouteMinutesPreview(departmentId as string, points),
    enabled: enabled && !!departmentId,
    staleTime: 5 * 60_000,
    placeholderData: (previous) => previous,
  });
}

/**
 * REQ §13.112 (e): the same preview as `useRouteMinutesQuery`, fetched on demand (the classic form has no anchors, so
 * switching its trip to a plan-B הקפצה asks for the two drives once). An unreachable preview is 60 minutes (REQ §13.109).
 */
export function useRouteMinutesFetcher(departmentId: string | undefined) {
  const queryClient = useQueryClient();
  return (points: readonly RoutePreviewPoint[]): Promise<number> => {
    if (!departmentId) return Promise.resolve(DEFAULT_HOP_MINUTES);
    return queryClient
      .fetchQuery({ queryKey: requestsKeys.routeMinutes(departmentId, points), queryFn: () => fetchRouteMinutesPreview(departmentId, points), staleTime: 5 * 60_000 })
      .catch(() => DEFAULT_HOP_MINUTES);
  };
}

export type RequestFormLayout = "sentence" | "classic";

/**
 * REQ §13.110: which `RequestForm` layout the signed-in member sees (`profiles.classic_request_form`).
 * The sentence layout is the default, also while the profile is still loading.
 */
export function useRequestFormLayout(): RequestFormLayout {
  const profileQuery = useProfile();
  return profileQuery.data?.classic_request_form ? "classic" : "sentence";
}

/** REQ §13.204: one request's story — fetched when it is opened (`enabled`), never for every row. */
export function useRequestHistory(requestId: string | undefined, enabled = true) {
  return useQuery({
    queryKey: requestsKeys.history(requestId),
    queryFn: () => fetchRequestHistory(requestId as string),
    enabled: !!requestId && enabled,
    staleTime: 15_000,
  });
}

/** REQ §13.204 (d): my withdrawn / cancelled / closed requests in the active department (`fromWeek` and later, or all). */
export function useMyClosedRequests(fromWeek?: string) {
  const { departmentId } = useActiveDepartment();
  const profileId = useSession().session?.user.id;
  return useQuery({
    queryKey: requestsKeys.closed(profileId, departmentId, fromWeek),
    queryFn: () => fetchMyClosedRequests(profileId as string, departmentId ?? null, fromWeek),
    enabled: !!profileId && !!departmentId,
    staleTime: 30_000,
  });
}
