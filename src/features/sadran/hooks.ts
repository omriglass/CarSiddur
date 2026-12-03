import { useMutation, useQueries, useQuery, useQueryClient } from "@tanstack/react-query";

import { cancelSeriesDay } from "@/features/requests/api";
import { fetchCars } from "@/features/fleet/api";
import { toast } from "sonner";
import { AppError, toAppError, showErrorToast } from "@/lib/rpc";

import * as api from "./api";
import { sadranKeys } from "./keys";
import { publishWithScores } from "./publish/publishWithScores";

import type { Json } from "@/integrations/supabase/types";
import type { NotificationChannel, RideLeg, TripType } from "@/lib/enums";
import { invalidateWeekData } from "@/features/rides/invalidateWeek";
import type { RefusalToast } from "./board/dropRefusal";

// ---------------------------------------------------------------------------
// Week / phase
// ---------------------------------------------------------------------------

export function useWeekRow(departmentId: string | undefined, weekStart: string | undefined) {
  return useQuery({
    queryKey: sadranKeys.weekRow(departmentId ?? "", weekStart ?? ""),
    queryFn: () => api.fetchWeekRow(departmentId as string, weekStart as string),
    enabled: !!departmentId && !!weekStart,
    staleTime: 15_000,
  });
}

// ---------------------------------------------------------------------------
// Requests / board reads
// ---------------------------------------------------------------------------

/**
 * `api.fetchWeekRequests` plus requester/destination/ride-type names (bug #1:
 * the board's `UnmetList` and the dashboard's counters need to show *which*
 * request is unmet straight from the DB, not only from a solver run).
 */
export function useWeekRequestsWithNames(departmentId: string | undefined, weekStart: string | undefined) {
  return useQuery({
    queryKey: sadranKeys.weekRequestsWithNames(departmentId ?? "", weekStart ?? ""),
    queryFn: () => api.fetchWeekRequestsWithNames(departmentId as string, weekStart as string),
    enabled: !!departmentId && !!weekStart,
    staleTime: 10_000,
  });
}

/** Reuses `@/features/fleet/api`'s `fetchCars` (already department-scoped, excludes retired). */
export function useCarsForDepartment(departmentId: string | undefined) {
  return useQuery({
    queryKey: sadranKeys.cars(departmentId ?? ""),
    queryFn: () => fetchCars(departmentId as string),
    enabled: !!departmentId,
  });
}

export function useDepartmentSettings(departmentId: string | undefined) {
  return useQuery({
    queryKey: sadranKeys.departmentSettings(departmentId ?? ""),
    queryFn: () => api.fetchDepartmentSettings(departmentId as string),
    enabled: !!departmentId,
  });
}

/** `place_travel_for_week` rows (REQ §13.93) - the composer's merged-ride window preview (REQ §13.94). */
export function usePlaceTravelForWeek(departmentId: string | undefined, weekStart: string, enabled = true) {
  return useQuery({
    queryKey: sadranKeys.placeTravel(departmentId ?? "", weekStart),
    queryFn: () => api.fetchPlaceTravelForWeek(departmentId as string, weekStart),
    enabled: enabled && !!departmentId,
    staleTime: 60_000,
  });
}

/** R5B5: server `merge_preview` for one ride/request/leg; `undefined` while loading or when not asked for. */
export function useMergePreview(rideId: string | null | undefined, requestId: string | null | undefined, leg: RideLeg, enabled = true) {
  return useQuery({
    queryKey: sadranKeys.mergePreview(rideId ?? "", requestId ?? "", leg),
    queryFn: () => api.fetchMergePreview(rideId as string, requestId as string, leg),
    enabled: enabled && !!rideId && !!requestId,
    staleTime: 0,
    // A failed preview falls back to the TS twin (REQ item 108 M1) - do not keep the Sadran waiting on retries.
    retry: 1,
  });
}

export interface MergePreviewSpec { rideId: string | null | undefined; requestId: string | null | undefined; leg: RideLeg }

/**
 * REQ item 108 (M1): `merge_preview` for several ride/request/leg combinations at once (the popup's
 * legs, the pending-merge blocks). Same query keys as `useMergePreview`, so they share the cache and
 * `invalidateWeekData` refreshes them. Results are in `specs` order.
 */
export function useMergePreviews(specs: readonly MergePreviewSpec[], enabled = true, staleTime = 0) {
  return useQueries({
    queries: specs.map((spec) => ({
      queryKey: sadranKeys.mergePreview(spec.rideId ?? "", spec.requestId ?? "", spec.leg),
      queryFn: () => api.fetchMergePreview(spec.rideId as string, spec.requestId as string, spec.leg),
      enabled: enabled && !!spec.rideId && !!spec.requestId,
      staleTime,
      retry: 1,
    })),
  });
}

export function useMaintenanceBlocks(departmentId: string | undefined) {
  return useQuery({
    queryKey: sadranKeys.maintenanceBlocks(departmentId ?? ""),
    queryFn: () => api.fetchMaintenanceBlocksForDepartment(departmentId as string),
    enabled: !!departmentId,
    staleTime: 30_000,
  });
}

/**
 * The active policy is one entry of the department's policy list: derived from the same query
 * as `usePolicyOptions` (one request, not two selects over `policies`). The list's key is nested
 * under `sadranKeys.activePolicy`, so invalidating the active policy refreshes both.
 */
export function useActivePolicy(departmentId: string | undefined) {
  return useQuery({
    queryKey: sadranKeys.policyOptions(departmentId ?? ""),
    queryFn: () => api.fetchPolicyOptions(departmentId as string),
    enabled: !!departmentId,
    select: activePolicyOf,
  });
}

export function activePolicyOf(options: api.PolicyOption[]): api.ActivePolicy | null {
  const active = options.find((option) => option.isActive);
  if (!active) return null;
  return { policyId: active.policyId, name: active.name, policyVersionId: active.policyVersionId, versionNo: active.versionNo, rules: active.rules, settings: active.settings };
}

export function usePolicyOptions(departmentId: string | undefined) {
  return useQuery({
    queryKey: sadranKeys.policyOptions(departmentId ?? ""),
    queryFn: () => api.fetchPolicyOptions(departmentId as string),
    enabled: !!departmentId,
  });
}

// ---------------------------------------------------------------------------
// Solver runs
// ---------------------------------------------------------------------------

export function useLatestSolverRun(departmentId: string | undefined, weekStart: string | undefined) {
  return useQuery({
    queryKey: sadranKeys.solverRuns(departmentId ?? "", weekStart ?? ""),
    queryFn: () => api.fetchLatestSolverRun(departmentId as string, weekStart as string),
    enabled: !!departmentId && !!weekStart,
    staleTime: 5_000,
  });
}

/**
 * Board-affecting mutations only ever touch this one (departmentId, weekStart) plus the
 * caller's own request/upcoming-rides caches (other members refresh their own client on their
 * own navigation/polling, not through this session's cache).
 */
function invalidateBoard(
  queryClient: ReturnType<typeof useQueryClient>,
  departmentId: string,
  weekStart: string,
  rideIds?: readonly (string | null | undefined)[],
) {
  invalidateWeekData(queryClient, departmentId, weekStart, rideIds);
}

export function useRecordSolverPreviewMutation() {
  return useMutation({
    mutationFn: ({ departmentId, weekStart, payload }: { departmentId: string; weekStart: string; payload: Json }) =>
      api.recordSolverPreview(departmentId, weekStart, payload),
    onError: showErrorToast,
  });
}

export function useApplySolverResultMutation() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ departmentId, weekStart, payload }: { departmentId: string; weekStart: string; payload: Json }) =>
      api.applySolverResult(departmentId, weekStart, payload),
    onSuccess: (_data, { departmentId, weekStart }) => invalidateBoard(queryClient, departmentId, weekStart),
    onError: showErrorToast,
  });
}

// ---------------------------------------------------------------------------
// Single-ride edits
// ---------------------------------------------------------------------------

/** `mark_car_move()` - the reservation dialog's "העברת רכב" option (REQ §13.103 b). */
export function useMarkCarMoveMutation() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (input: api.MarkCarMoveInput & { departmentId: string; weekStart: string }) => api.markCarMove(input),
    onSuccess: (_data, { departmentId, weekStart }) => invalidateBoard(queryClient, departmentId, weekStart),
    onError: showErrorToast,
  });
}

/** OB1: place a multi-day request by hand - all its days on one car. */
export function usePlaceSeriesOnCarMutation() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ seriesId, carId, allowSmallTrunk }: { seriesId: string; carId: string; allowSmallTrunk?: boolean; departmentId: string; weekStart: string }) =>
      api.placeSeriesOnCar(seriesId, carId, allowSmallTrunk),
    onSuccess: (_data, { departmentId, weekStart }) => invalidateBoard(queryClient, departmentId, weekStart),
    onError: showErrorToast,
  });
}

export function useEditRideMutation() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({
      input,
      expectedVersion,
    }: {
      input: api.EditRideInput;
      expectedVersion?: number;
      departmentId: string;
      weekStart: string;
      /**
       * REQ §13.185 (g): the caller's own wording of a refusal (names what is in the way), with an optional toast action
       * (DB2: "פתח טיוטה"); null/absent = the per-code message.
       */
      explainRefusal?: (error: AppError) => RefusalToast | null;
    }) => api.editRide(input, expectedVersion),
    // `edit_ride` returns the ride's id (a new one for a new reservation).
    onSuccess: (rideId, { departmentId, weekStart, input }) => invalidateBoard(queryClient, departmentId, weekStart, [rideId, input.id]),
    onError: (error, { explainRefusal }) => {
      const refusal = explainRefusal?.(toAppError(error));
      if (refusal) toast.error(refusal.line, refusal.action ? { action: refusal.action, duration: 8000 } : undefined);
      else showErrorToast(error);
    },
  });
}

/**
 * `set_ride_passengers()` — reservation dialog people picker (F3) and, later, the "+
 * נוסעים" button on any ride (docs/TODO.md). Callers handle `onError` themselves when they
 * need to distinguish "the ride itself failed to save" from "the ride saved but the
 * passenger list didn't" (e.g. the board reservation dialog); `showErrorToast` still runs
 * first so the specific reason (`ride_seats_exceeded`, `stale_version`, …) is always shown.
 */
export function useSetRidePassengersMutation() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({
      rideId,
      expectedVersion,
      passengers,
    }: {
      rideId: string;
      expectedVersion: number;
      passengers: api.RidePassengerInput[];
      departmentId: string;
      weekStart: string;
    }) => api.setRidePassengers(rideId, expectedVersion, passengers),
    onSuccess: (_data, { departmentId, weekStart, rideId }) => invalidateBoard(queryClient, departmentId, weekStart, [rideId]),
    onError: showErrorToast,
  });
}

/** REQ §13.162 (a): the board's "בטל נסיעה" with a choice per request (`closeRequestIds` are closed,
 *  `continueRequestIds` stay on the kept ride, the rest wait). */
export function useCancelRideMutation() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({
      rideId,
      reason,
      expectedVersion,
      closeRequestIds,
      continueRequestIds,
    }: {
      rideId: string;
      reason: string;
      expectedVersion: number;
      closeRequestIds: readonly string[];
      continueRequestIds?: readonly string[];
      departmentId: string;
      weekStart: string;
    }) => api.sadranCancelRide(rideId, reason, expectedVersion, closeRequestIds, continueRequestIds),
    onSuccess: (_data, { departmentId, weekStart, rideId }) => invalidateBoard(queryClient, departmentId, weekStart, [rideId]),
    onError: showErrorToast,
  });
}

/** R20H3: the board's "לשבץ את שתיהן" (`place_one_way_pair`). */
export function usePlaceOneWayPairMutation() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (input: { outId: string; returnId: string; carId: string; outDepartAt: string; departmentId: string; weekStart: string }) =>
      api.placeOneWayPair(input.outId, input.returnId, input.carId, input.outDepartAt),
    onSuccess: (_data, { departmentId, weekStart }) => invalidateBoard(queryClient, departmentId, weekStart, []),
    onError: showErrorToast,
  });
}

/** R20H1: the board's "לבטל רק את ד׳ 16.9" on one day of a multi-day ride (`cancel_series_day`, as the Sadran). */
export function useCancelSeriesDayBoardMutation(departmentId: string, weekStart: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (input: { rideId: string; expectedVersion: number; reason: string; close: boolean; asSadran: true }) => cancelSeriesDay(input),
    onSuccess: (_data, { rideId }) => invalidateBoard(queryClient, departmentId, weekStart, [rideId]),
    onError: showErrorToast,
  });
}

export function useReservationIntoRideMutation() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ reservationId, reservationVersion, rideId, rideVersion }: {
      reservationId: string; reservationVersion: number; rideId: string; rideVersion: number; departmentId: string; weekStart: string;
    }) => api.reservationIntoRide(reservationId, reservationVersion, rideId, rideVersion),
    onSuccess: (_result, { departmentId, weekStart, reservationId, rideId }) => invalidateBoard(queryClient, departmentId, weekStart, [rideId, reservationId]),
    onError: showErrorToast,
  });
}

export function useEditRideOverReservationMutation() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ input, expectedVersion, reservation }: {
      input: api.EditRideInput; expectedVersion?: number; reservation: { id: string; version: number; trimmed: api.EditRideInput | null };
      departmentId: string; weekStart: string;
    }) => api.editRideOverReservation(input, expectedVersion, reservation),
    onSuccess: (rideId, { departmentId, weekStart, input, reservation }) => invalidateBoard(queryClient, departmentId, weekStart, [rideId, input.id, reservation.id]),
    onError: showErrorToast,
  });
}

export function useUnassignRideMutation() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ rideId, expectedVersion }: {
      rideId: string; expectedVersion: number; departmentId: string; weekStart: string;
    }) => api.unassignRide(rideId, expectedVersion),
    onSuccess: (_data, { departmentId, weekStart, rideId }) => invalidateBoard(queryClient, departmentId, weekStart, [rideId]),
    onError: showErrorToast,
  });
}

/** REQ §13.194: the board's undo of removing a reservation (`restore_removed_reservation`). */
export function useRestoreRemovedReservationMutation() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ rideId }: { rideId: string; departmentId: string; weekStart: string }) => api.restoreRemovedReservation(rideId),
    onSuccess: (_data, { departmentId, weekStart, rideId }) => invalidateBoard(queryClient, departmentId, weekStart, [rideId]),
    onError: showErrorToast,
  });
}

/** REQ §13.105 c: "חבר לנסיעה אחת" - a הקפצה's drop-off and pickup rides become one ride (`join_drop_off_legs`). */
export function useJoinDropOffLegsMutation() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ requestId, rideId, expectedVersion }: {
      requestId: string; rideId: string; expectedVersion: number; departmentId: string; weekStart: string;
    }) => api.joinDropOffLegs(requestId, rideId, expectedVersion),
    onSuccess: (_data, { departmentId, weekStart }) => invalidateBoard(queryClient, departmentId, weekStart),
    onError: showErrorToast,
  });
}

/** REQ §13.94 (G10): "הוצא מהנסיעה" for an applied merge (`unmerge_request`). */
export function useUnmergeRequestMutation() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ rideId, requestId, expectedVersion }: {
      rideId: string; requestId: string; expectedVersion: number; departmentId: string; weekStart: string;
    }) => api.unmergeRequest(rideId, requestId, expectedVersion),
    onSuccess: (_data, { departmentId, weekStart, rideId }) => invalidateBoard(queryClient, departmentId, weekStart, [rideId]),
    onError: showErrorToast,
  });
}

/** Owner 2026-11-09: "פיצול X בלבד" - a companion of a request on a merged ride gets a request of their own (`split_ride_companion`). */
export function useSplitRideCompanionMutation() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ rideId, expectedVersion, requestId, profileId }: {
      rideId: string; expectedVersion: number; requestId: string; profileId: string; departmentId: string; weekStart: string;
    }) => api.splitRideCompanion(rideId, expectedVersion, requestId, profileId),
    onSuccess: (_data, { departmentId, weekStart, rideId }) => invalidateBoard(queryClient, departmentId, weekStart, [rideId]),
    onError: showErrorToast,
  });
}

/** OW1 (REQ §13.210): `set_request_trip_type` asks before leaving the car where its next ride does not start. */
export function isCarStaysAwayAsk(error: unknown): boolean {
  return error instanceof AppError && error.code === "car_next_ride_elsewhere";
}

/** REQ §13.95 (H3): "סוג נסיעה" - applied directly by the Sadran, no draft/proposal. */
export function useSetRequestTripTypeMutation() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ requestId, tripType, expectedVersion, keepCar, allowCarAway }: {
      requestId: string; tripType: TripType; expectedVersion: number; departmentId: string; weekStart: string;
      /** REQ §13.126 g: "round trip, the car stays at the destination" (with `tripType: "drop_off"`). */
      keepCar?: boolean;
      /** OW1 (REQ §13.210): the Sadran said yes to leaving the car where its next ride does not start. */
      allowCarAway?: boolean;
    }) => api.setRequestTripType(requestId, tripType, expectedVersion, keepCar ?? false, allowCarAway ?? false),
    onSuccess: (_data, { departmentId, weekStart }) => invalidateWeekData(queryClient, departmentId, weekStart),
    // OW1: the first refusal of a change to one way is a question the control asks (TripTypeChange), not an error toast.
    onError: (error, { tripType, allowCarAway }) => {
      if (isCarStaysAwayAsk(error) && tripType === "one_way" && !allowCarAway) return;
      showErrorToast(error);
    },
  });
}

export function useSwitchRequestPlanMutation() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ requestId, to, expectedVersion }: { requestId: string; to: "alternative" | "main"; expectedVersion: number; departmentId: string; weekStart: string }) =>
      api.switchRequestPlan(requestId, to, expectedVersion),
    onSuccess: (_data, { departmentId, weekStart }) => invalidateWeekData(queryClient, departmentId, weekStart),
    onError: showErrorToast,
  });
}

export function useSeriesLegsQuery(seriesId: string | null | undefined, enabled = true) {
  return useQuery({
    queryKey: sadranKeys.seriesLegs(seriesId ?? ""),
    queryFn: () => api.fetchSeriesLegs(seriesId as string),
    enabled: !!seriesId && enabled,
    staleTime: 10_000,
  });
}

export function useSetRideDriverMutation() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ rideId, driverId, expectedVersion }: {
      rideId: string; driverId: string | null; expectedVersion: number; departmentId: string; weekStart: string;
    }) => api.setRideDriver(rideId, driverId, expectedVersion),
    onSuccess: (_data, { departmentId, weekStart, rideId }) => invalidateWeekData(queryClient, departmentId, weekStart, [rideId]),
    // R24B7 a: "X ינהג/ת בעצמו/ה?" is a question the picker asks, not an error toast
    onError: (error) => { if (!(error instanceof AppError && error.code === "own_dropoff_driver_choice")) showErrorToast(error); },
  });
}

/** R20U7: busy people for the volunteer-driver picker, from the server (only while the list is shown). */
export function useRideBusyPeopleQuery(rideId: string, version: number, departmentId: string, weekStart: string, enabled: boolean) {
  return useQuery({
    queryKey: sadranKeys.rideBusyPeople(departmentId, weekStart, rideId, version),
    queryFn: () => api.fetchRideBusyPeople(rideId),
    enabled,
    staleTime: 15_000,
  });
}

export function useWithdrawDuplicateRequestMutation() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ requestId, expectedVersion }: {
      requestId: string; expectedVersion: number; departmentId: string; weekStart: string;
    }) => api.withdrawDuplicateRequest(requestId, expectedVersion),
    onSuccess: (_data, { departmentId, weekStart }) => invalidateWeekData(queryClient, departmentId, weekStart),
    onError: showErrorToast,
  });
}

/** REQ §13.162 (b): close a waiting request from the unmet card. */
export function useCloseRequestMutation() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ requestId, expectedVersion, reason }: {
      requestId: string; expectedVersion: number; reason: string; departmentId: string; weekStart: string;
    }) => api.closeRequest(requestId, expectedVersion, reason),
    onSuccess: (_data, { departmentId, weekStart }) => invalidateWeekData(queryClient, departmentId, weekStart),
    onError: showErrorToast,
  });
}

/** REQ §13.162 (d): the change log's "החזר לרשימת ההמתנה". */
export function useRestoreClosedRequestMutation() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ requestId, expectedVersion }: {
      requestId: string; expectedVersion: number; departmentId: string; weekStart: string;
    }) => api.restoreClosedRequest(requestId, expectedVersion),
    onSuccess: (_data, { departmentId, weekStart }) => invalidateWeekData(queryClient, departmentId, weekStart),
    onError: showErrorToast,
  });
}

// ---------------------------------------------------------------------------
// Proposals
// ---------------------------------------------------------------------------

export function useProposalsForWeek(departmentId: string | undefined, weekStart: string | undefined) {
  return useQuery({
    queryKey: sadranKeys.proposals(departmentId ?? "", weekStart ?? ""),
    queryFn: () => api.fetchProposalsForWeek(departmentId as string, weekStart as string),
    enabled: !!departmentId && !!weekStart,
    staleTime: 10_000,
  });
}

export function useProposalParties(proposalId: string | undefined) {
  return useQuery({
    queryKey: sadranKeys.proposalParties(proposalId ?? ""),
    queryFn: () => api.fetchProposalParties(proposalId as string),
    enabled: !!proposalId,
    staleTime: 10_000,
  });
}

export function useProfilesByIds(profileIds: readonly string[]) {
  const key = [...profileIds].sort().join(",");
  return useQuery({
    queryKey: sadranKeys.profilesByIds(key),
    queryFn: () => api.fetchProfilesByIds([...profileIds]),
    enabled: profileIds.length > 0,
    staleTime: 60_000,
  });
}

export function useWhatsappTemplates() {
  return useQuery({
    queryKey: sadranKeys.whatsappTemplates(),
    queryFn: api.fetchWhatsappTemplates,
    staleTime: 5 * 60_000,
  });
}

/**
 * `departmentId`/`weekStart` on the input are unused by `createProposal` itself — they only
 * scope the cache invalidation to the one board the draft belongs to.
 */
export function useCreateProposalMutation() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (input: api.CreateProposalInput & { departmentId: string; weekStart: string }) => api.createProposal(input),
    onSuccess: (_data, { departmentId, weekStart }) =>
      queryClient.invalidateQueries({ queryKey: sadranKeys.week(departmentId, weekStart) }),
    onError: showErrorToast,
  });
}

export function useSendProposalMutation() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({
      proposalId,
      sentVia,
      replacement,
    }: {
      proposalId: string;
      sentVia?: NotificationChannel[];
      replacement?: { id: string; version: number };
      departmentId: string;
      weekStart: string;
    }) => api.sendProposal(proposalId, sentVia, replacement),
    // Also refresh after failures: another coordinator may have sent/answered the
    // proposal, or the server may have committed before the connection dropped.
    onSettled: (_data, _error, { departmentId, weekStart }) => Promise.all([
      invalidateWeekData(queryClient, departmentId, weekStart),
    ]),
    onError: showErrorToast,
  });
}

/** R10B6/R10F1: the cars another pending proposal already holds, asked for before a send (never refuses). */
export function useProposalCarConflictsMutation() {
  return useMutation({
    mutationFn: (proposalId: string) => api.proposalCarConflicts(proposalId),
    onError: showErrorToast,
  });
}

/** Discard (`draft`) or withdraw (`sent`/`accepted`) a proposal from the board (REQ §13.94). */
export function useDiscardProposalMutation() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ proposalId }: { proposalId: string; departmentId: string; weekStart: string }) => api.discardProposal(proposalId),
    onSettled: (_data, _error, { departmentId, weekStart }) => invalidateBoard(queryClient, departmentId, weekStart),
    onError: showErrorToast,
  });
}

/** REQ §13.123: mark an offline-handled draft as agreed on WhatsApp. */
export function useAgreeProposalOfflineMutation() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ proposalId }: { proposalId: string; departmentId: string; weekStart: string }) => api.agreeProposalOffline(proposalId),
    onSettled: (_data, _error, { departmentId, weekStart }) => invalidateBoard(queryClient, departmentId, weekStart),
    onError: showErrorToast,
  });
}

/** R20B7: "mark all as agreed" on the publish screen. */
export function useAgreeProposalsOfflineMutation() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ departmentId, weekStart, days }: { departmentId: string; weekStart: string; days: string[] }) =>
      api.agreeProposalsOffline(departmentId, weekStart, days),
    onSettled: (_data, _error, { departmentId, weekStart }) => invalidateBoard(queryClient, departmentId, weekStart),
    onError: showErrorToast,
  });
}

/** REQ §13.138 (c): the week's held board notices. */
export function useHeldNoticesQuery(departmentId: string | undefined, weekStart: string | undefined) {
  return useQuery({
    queryKey: sadranKeys.heldNotices(departmentId ?? "", weekStart ?? ""),
    queryFn: () => api.fetchHeldNotices(departmentId as string, weekStart as string),
    enabled: !!departmentId && !!weekStart,
  });
}

/** R20M1 (REQ item 233): others' published-day events and the caller's marker; only for a week with published days. */
export function useBoardLiveEventsQuery(departmentId: string | undefined, weekStart: string | undefined, enabled: boolean) {
  return useQuery({
    queryKey: sadranKeys.liveEvents(departmentId ?? "", weekStart ?? ""),
    queryFn: () => api.fetchBoardLiveEvents(departmentId as string, weekStart as string),
    enabled: enabled && !!departmentId && !!weekStart,
  });
}

/** R20M1: the Sadran opened the strip. */
export function useMarkBoardSeenMutation() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ departmentId, weekStart }: { departmentId: string; weekStart: string }) => api.markBoardSeen(departmentId, weekStart),
    onSuccess: (seen, { departmentId, weekStart }) => {
      queryClient.setQueryData<api.BoardLiveEvents>(sadranKeys.liveEvents(departmentId, weekStart), (old) => old ? { ...old, seenAuditId: Math.max(old.seenAuditId, seen) } : old);
    },
  });
}

/** REQ §13.138 (d): "שלח את כל ההצעות" for the ticked days — the drafts, then the held board notices. */
export function useSendAllMutation() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ departmentId, weekStart, days, skips }: { departmentId: string; weekStart: string; days: string[] | null; skips: api.SendAllSkips }) =>
      api.sendAllBoardChanges(departmentId, weekStart, days, skips),
    onSettled: (_data, _error, { departmentId, weekStart }) => invalidateBoard(queryClient, departmentId, weekStart),
    onError: showErrorToast,
  });
}

export function useWithdrawProposalMutation() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ proposalId }: { proposalId: string; departmentId: string; weekStart: string }) => api.withdrawProposal(proposalId),
    onSettled: (_data, _error, { departmentId, weekStart }) => invalidateBoard(queryClient, departmentId, weekStart),
    onError: showErrorToast,
  });
}

export function useRecordAnswerOnBehalfMutation() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({
      proposalId,
      profileId,
      accept,
      note,
    }: {
      proposalId: string;
      profileId: string;
      accept: boolean;
      note?: string;
      departmentId: string;
      weekStart: string;
    }) => api.recordAnswerOnBehalf(proposalId, profileId, accept, note),
    onSuccess: (_data, { proposalId, departmentId, weekStart }) => {
      invalidateBoard(queryClient, departmentId, weekStart);
      queryClient.invalidateQueries({ queryKey: sadranKeys.proposals(departmentId, weekStart) });
      queryClient.invalidateQueries({ queryKey: sadranKeys.proposalParties(proposalId) });
    },
    onError: showErrorToast,
  });
}

export function useApplyProposalMutation() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ proposalId }: { proposalId: string; departmentId: string; weekStart: string }) =>
      api.applyProposal(proposalId),
    onSuccess: (_data, { departmentId, weekStart }) => invalidateBoard(queryClient, departmentId, weekStart),
    onError: showErrorToast,
  });
}

// ---------------------------------------------------------------------------
// Contested freed slots
// ---------------------------------------------------------------------------

export function useFreedOffersForWeek(departmentId: string | undefined, weekStart: string | undefined) {
  return useQuery({
    queryKey: sadranKeys.freedOffers(departmentId ?? "", weekStart ?? ""),
    queryFn: () => api.fetchFreedOffersForWeek(departmentId as string, weekStart as string),
    enabled: !!departmentId && !!weekStart,
    staleTime: 15_000,
  });
}

export function useFreedOfferCandidates(offerId: string | undefined) {
  return useQuery({
    queryKey: sadranKeys.freedCandidates(offerId ?? ""),
    queryFn: () => api.fetchFreedOfferCandidates(offerId as string),
    enabled: !!offerId,
    staleTime: 10_000,
  });
}

export function useAwardFreedOptionMutation() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ offerId, requestIds }: { offerId: string; requestIds: string[]; departmentId: string; weekStart: string }) =>
      api.awardFreedOption(offerId, requestIds),
    onSuccess: (_data, { departmentId, weekStart }) => {
      invalidateBoard(queryClient, departmentId, weekStart);
      void queryClient.invalidateQueries({ queryKey: sadranKeys.freedOffers(departmentId, weekStart) });
      // R17B5: every offer's candidates — someone who just got a car is "כבר קיבל/ה רכב אחר" on the other offers.
      void queryClient.invalidateQueries({ queryKey: [...sadranKeys.all, "freedCandidates"] });
    },
    onError: showErrorToast,
  });
}

export function useDiscussFreedCandidatesMutation() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ offerId, requestIds }: { offerId: string; requestIds: string[]; departmentId: string; weekStart: string }) =>
      api.discussFreedCandidates(offerId, requestIds),
    onSuccess: (_data, { departmentId, weekStart }) => {
      invalidateBoard(queryClient, departmentId, weekStart);
      void queryClient.invalidateQueries({ queryKey: sadranKeys.freedOffers(departmentId, weekStart) });
      // R17B5: every offer's candidates — someone who just got a car is "כבר קיבל/ה רכב אחר" on the other offers.
      void queryClient.invalidateQueries({ queryKey: [...sadranKeys.all, "freedCandidates"] });
    },
    onError: showErrorToast,
  });
}

/** QA run 17 R17B5: rank a waiting freed car again — the edge function re-reads who is waiting now. */
export function useRefreshFreedOfferMutation() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ offerId }: { offerId: string; departmentId: string; weekStart: string }) => api.refreshFreedOffer(offerId),
    onSuccess: (_data, { departmentId, weekStart }) => {
      // the edge function ranks asynchronously; refresh now and once more when it has had time to answer
      const refresh = () => {
        void queryClient.invalidateQueries({ queryKey: sadranKeys.freedOffers(departmentId, weekStart) });
        void queryClient.invalidateQueries({ queryKey: [...sadranKeys.all, "freedCandidates"] });
      };
      refresh();
      window.setTimeout(refresh, 4000);
    },
    onError: showErrorToast,
  });
}

export function useCloseOfferMutation() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ offerId }: { offerId: string; departmentId: string; weekStart: string }) => api.closeOffer(offerId),
    onSuccess: (_data, { departmentId, weekStart }) => invalidateBoard(queryClient, departmentId, weekStart),
    onError: showErrorToast,
  });
}

// ---------------------------------------------------------------------------
// Publish
// ---------------------------------------------------------------------------

export function useSiddurVersions(departmentId: string | undefined, weekStart: string | undefined) {
  return useQuery({
    queryKey: sadranKeys.siddurVersions(departmentId ?? "", weekStart ?? ""),
    queryFn: () => api.fetchSiddurVersions(departmentId as string, weekStart as string),
    enabled: !!departmentId && !!weekStart,
    staleTime: 15_000,
  });
}

export function useAllWeekRides(departmentId: string | undefined, weekStart: string | undefined) {
  return useQuery({
    queryKey: sadranKeys.boardRides(departmentId ?? "", weekStart ?? ""),
    queryFn: () => api.fetchAllWeekRides(departmentId as string, weekStart as string),
    enabled: !!departmentId && !!weekStart,
    staleTime: 10_000,
  });
}

export function usePublishSiddurMutation() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ departmentId, weekStart, days, allowUnanswered, allowDriverless }: { departmentId: string; weekStart: string; days?: string[]; allowUnanswered?: boolean; allowDriverless?: boolean }) =>
      publishWithScores(departmentId, weekStart, { days, allowUnanswered, allowDriverless }),
    onSuccess: (_data, { departmentId, weekStart }) => {
      invalidateBoard(queryClient, departmentId, weekStart);
      queryClient.invalidateQueries({ queryKey: sadranKeys.siddurVersions(departmentId, weekStart) });
    },
    onError: showErrorToast,
  });
}

export function usePublicationReadiness(departmentId: string, weekStart: string) {
  return useQuery({
    queryKey: sadranKeys.publicationReadiness(departmentId, weekStart),
    queryFn: () => api.fetchPublicationReadiness(departmentId, weekStart),
    enabled: !!departmentId && !!weekStart,
    staleTime: 5_000,
    // No timer (REQ item 149): the publish screen watches the week's Sadran counter and refreshes readiness on any change.
  });
}

/** R12B6: the rides that block publication of `days`, each with its reasons (`publication_conflicts`). */
export function usePublicationConflicts(departmentId: string, weekStart: string, days: string[], enabled: boolean) {
  return useQuery({
    queryKey: sadranKeys.publicationConflicts(departmentId, weekStart, days),
    queryFn: () => api.fetchPublicationConflicts(departmentId, weekStart, days),
    enabled: enabled && !!departmentId && !!weekStart && days.length > 0,
    staleTime: 5_000,
  });
}

export function useReopenWeekMutation() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ departmentId, weekStart, phase, expectedFingerprint }: { departmentId: string; weekStart: string; phase: "open" | "solving"; expectedFingerprint: string }) =>
      api.reopenWeek(departmentId, weekStart, phase, expectedFingerprint),
    onSuccess: (_data, { departmentId, weekStart }) => invalidateBoard(queryClient, departmentId, weekStart),
    onError: showErrorToast,
  });
}

/** UP1: "ביטול פרסום ימים" (`CancelPublicationAction`). */
export function useUnpublishDaysMutation() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ departmentId, weekStart, days, expectedFingerprint }: { departmentId: string; weekStart: string; days: string[]; expectedFingerprint: string }) =>
      api.unpublishDays(departmentId, weekStart, days, expectedFingerprint),
    onSuccess: (_data, { departmentId, weekStart }) => invalidateBoard(queryClient, departmentId, weekStart),
    onError: showErrorToast,
  });
}

/** F2: change this week's request-closing time (`SetWeekCloseAction`, board kebab menu). */
export function useSetWeekCloseAtMutation() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ departmentId, weekStart, closeAt }: { departmentId: string; weekStart: string; closeAt: string }) =>
      api.setWeekCloseAt(departmentId, weekStart, closeAt),
    onSuccess: (_data, { departmentId, weekStart }) => invalidateBoard(queryClient, departmentId, weekStart),
    onError: showErrorToast,
  });
}

/** Close the request window now without publishing (`CloseWeekRequestsAction`, next to the publish button). */
export function useCloseWeekRequestsMutation() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ departmentId, weekStart }: { departmentId: string; weekStart: string }) =>
      api.closeWeekRequests(departmentId, weekStart),
    onSuccess: (_data, { departmentId, weekStart }) => invalidateBoard(queryClient, departmentId, weekStart),
    onError: showErrorToast,
  });
}

// ---------------------------------------------------------------------------
// Change log
// ---------------------------------------------------------------------------

export function useAuditLog(departmentId: string | undefined, weekStart: string | undefined) {
  return useQuery({
    queryKey: sadranKeys.auditLog(departmentId ?? "", weekStart ?? ""),
    queryFn: () => api.fetchAuditLog(departmentId as string, weekStart as string),
    enabled: !!departmentId && !!weekStart,
    staleTime: 15_000,
  });
}
