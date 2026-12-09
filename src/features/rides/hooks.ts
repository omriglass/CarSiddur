import { useAskDriverReminder } from "@/features/member/driverReminder";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";

import { useSession } from "@/features/auth/useSession";
import { inboxKeys } from "@/features/inbox/queryKeys";
import { requestsKeys } from "@/features/requests/queryKeys";
import { sadranKeys } from "@/features/sadran/keys";
import { siddurKeys } from "@/features/siddur/queryKeys";
import { AppError, showErrorToast } from "@/lib/rpc";

import { mergeRefusalOf } from "./addPassengerMatches";

import {
  addRidePassengers,
  addRideStop,
  fetchRideStopRemovePreview,
  removeRideStop,
  fetchRideStopOptions,
  type RideStopPlace,
  type RideStopTiming,
  cancelRideChange,
  claimRideDriver,
  joinOtherRide,
  joinRideWithRequest,
  fetchCarNeighbours,
  fetchRideChanges,
  handOverOwnRide,
  leaveMergedRide,
  leaveMergedRideFit,
  releaseRideDriver,
  removeRidePerson,
  removeRideRequester,
  fetchRideStretches,
  fetchRideOffRouteMarks,
  fetchRideDriverChoices,
  setRideDriverFromPeople,
  leaveRideAsGuest,
  setRidePersonPart,
  requestMakeRoom,
  respondRideChange,
  takeOverRideDriver,
  updateRidePublicNotes,
  type MakeRoomCut,
  type MakeRoomTarget,
  type RidePassengerInput,
  type RemoveRequesterMode,
} from "./api";
import { mapCarNeighbours, type CarNeighbours } from "./carHandover";
import { ridesKeys } from "./keys";
import { invalidateWeekData } from "./invalidateWeek";

/**
 * `departmentId`/`weekStart` on the input are unused by `updateRidePublicNotes` itself — both
 * callers (siddur `RideDetailSheet`, board `RideSheet`) already have the ride's own
 * `department_id`/`week_start`, so passing them through only scopes the invalidation.
 */
export function useUpdateRidePublicNotesMutation() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: (vars: { rideId: string; expectedVersion: number; notes: string | null; departmentId: string; weekStart: string }) =>
      updateRidePublicNotes(vars.rideId, vars.expectedVersion, vars.notes),
    onSuccess: (_data, { departmentId, weekStart, rideId }) => {
      void invalidateWeekData(client, departmentId, weekStart, [rideId]);
    },
    onError: showErrorToast,
  });
}

/**
 * The "+ נוסעים" button — appends named passengers to a published ride (siddur
 * `RideDetailSheet`, board `RideSheet`, and `RequestForm`'s "join now" flow). `departmentId`/
 * `weekStart` are optional: the two ride-sheet callers pass the ride's own values and get a
 * scoped invalidation; `RequestForm`'s join-now flow doesn't carry them at that call site, so it
 * falls back to the pre-R7 broad invalidation rather than risk missing something.
 */
export function useAddRidePassengersMutation() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: (vars: { rideId: string; expectedVersion: number; passengers: RidePassengerInput[]; departmentId?: string; weekStart?: string }) =>
      addRidePassengers(vars.rideId, vars.expectedVersion, vars.passengers),
    onSuccess: (_data, { departmentId, weekStart, rideId }) => {
      if (departmentId && weekStart) {
        void invalidateWeekData(client, departmentId, weekStart, [rideId]);
      } else {
        for (const key of [siddurKeys.all, sadranKeys.all, requestsKeys.all]) void client.invalidateQueries({ queryKey: key });
      }
    },
    // PS1: a refused "add the request here" is asked about by the dialog (`mergeRefusalOf`), not toasted
    onError: (error) => { if (!mergeRefusalOf(error)) showErrorToast(error); },
  });
}

/** REQ item 246 h: the stops view of one ride, only when it has places in the middle (a plain ride reads nothing). */
export function useRideStretchesQuery(rideId: string | null | undefined, version: number | null | undefined, enabled: boolean) {
  return useQuery({
    queryKey: ridesKeys.stretches(rideId ?? "", version),
    queryFn: () => fetchRideStretches(rideId as string),
    enabled: enabled && !!rideId,
  });
}

/** WH1: who can be set as the driver from the אנשים tab (read when the people list shows). */
export function useRideDriverChoicesQuery(rideId: string | null | undefined, version: number | null | undefined, enabled: boolean) {
  return useQuery({
    queryKey: ridesKeys.driverChoices(rideId ?? "", version),
    queryFn: () => fetchRideDriverChoices(rideId as string),
    enabled: enabled && !!rideId,
  });
}

/** Silent drops item 3: the riders of a ride whose get-on / off place is off its route (the orange mark). */
export function useRideOffRouteMarksQuery(rideId: string | null | undefined, version: number | null | undefined, enabled: boolean) {
  return useQuery({
    queryKey: ridesKeys.offRoute(rideId ?? "", version),
    queryFn: () => fetchRideOffRouteMarks(rideId as string),
    enabled: enabled && !!rideId,
  });
}

/** REQ item 246 h: edit how someone on the ride rides it (tap their name). */
export function useSetRidePersonPartMutation() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: ({ rideId, expectedVersion, personKey, parts }: {
      rideId: string; expectedVersion: number; personKey: string; parts: Record<string, unknown>; departmentId: string; weekStart: string;
    }) => setRidePersonPart(rideId, expectedVersion, personKey, parts),
    onSuccess: (_data, { departmentId, weekStart, rideId }) => {
      void invalidateWeekData(client, departmentId, weekStart, [rideId]);
    },
    onError: showErrorToast,
  });
}

/** REQ item 246 h (phase 2d): "לצאת מהנסיעה" on a guest's own row. */
export function useLeaveRideAsGuestMutation() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: ({ rideId, requestId, expectedVersion }: { rideId: string; requestId: string; expectedVersion: number; departmentId: string; weekStart: string }) =>
      leaveRideAsGuest(rideId, requestId, expectedVersion),
    onSuccess: (_data, { departmentId, weekStart, rideId }) => {
      void invalidateWeekData(client, departmentId, weekStart, [rideId]);
    },
    onError: showErrorToast,
  });
}

export function useRemoveRidePassengerMutation() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: ({ rideId, expectedVersion, key }: {
      rideId: string; expectedVersion: number; key: string; departmentId: string; weekStart: string;
    }) => removeRidePerson(rideId, expectedVersion, key),
    onSuccess: (_data, { departmentId, weekStart, rideId }) => {
      void invalidateWeekData(client, departmentId, weekStart, [rideId]);
    },
    onError: showErrorToast,
  });
}

/** REQ item 229: the driver leaves a merged ride. */
export function useLeaveMergedRideMutation() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: ({ rideId, expectedVersion, newDriver }: { rideId: string; expectedVersion: number; newDriver: string | null; departmentId: string; weekStart: string }) =>
      leaveMergedRide(rideId, expectedVersion, newDriver),
    onSuccess: (_data, { departmentId, weekStart, rideId }) => {
      void invalidateWeekData(client, departmentId, weekStart, [rideId]);
    },
    onError: showErrorToast,
  });
}

/** R20B15: leave with no driver and shrink the ride to its remaining riders' hours. */
export function useLeaveMergedRideFitMutation() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: ({ rideId, expectedVersion, newDriver = null }: { rideId: string; expectedVersion: number; departmentId: string; weekStart: string; newDriver?: string | null }) =>
      leaveMergedRideFit(rideId, expectedVersion, newDriver),
    onSuccess: (_data, { departmentId, weekStart, rideId }) => {
      void invalidateWeekData(client, departmentId, weekStart, [rideId]);
    },
    onError: showErrorToast,
  });
}

/** REQ §13.129 (b): "remove me — <name> drives". */
/** WH1: "הגדרה כנהג/ת" from the אנשים tab; own_dropoff_driver_choice is left to the caller (it asks). */
export function useSetRideDriverFromPeopleMutation() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: ({ rideId, personKey, expectedVersion, roundTrip }: {
      rideId: string; personKey: string; expectedVersion: number; roundTrip?: boolean; departmentId: string; weekStart: string;
    }) => setRideDriverFromPeople(rideId, personKey, expectedVersion, roundTrip),
    onSuccess: (_data, { departmentId, weekStart, rideId }) => {
      void invalidateWeekData(client, departmentId, weekStart, [rideId]);
    },
    onError: (error) => { if (!(error instanceof AppError && error.code === "own_dropoff_driver_choice")) showErrorToast(error); },
  });
}

/** REQ item 283: take out someone riding on their own request - back to waiting (with or without their people) or cancelled. */
export function useRemoveRideRequesterMutation() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: ({ rideId, requestId, expectedVersion, mode }: {
      rideId: string; requestId: string; expectedVersion: number; mode: RemoveRequesterMode; departmentId: string; weekStart: string;
    }) => removeRideRequester(rideId, requestId, expectedVersion, mode),
    onSuccess: (_data, { departmentId, weekStart, rideId }) => {
      void invalidateWeekData(client, departmentId, weekStart, [rideId]);
    },
    onError: showErrorToast,
  });
}

export function useHandOverOwnRideMutation() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: ({ rideId, expectedVersion, newDriver }: { rideId: string; expectedVersion: number; newDriver: string; departmentId: string; weekStart: string }) =>
      handOverOwnRide(rideId, expectedVersion, newDriver),
    onSuccess: (_data, { departmentId, weekStart, rideId }) => {
      void invalidateWeekData(client, departmentId, weekStart, [rideId]);
    },
    onError: showErrorToast,
  });
}

export function useClaimRideDriverMutation() {
  const client = useQueryClient();
  const askDriverReminder = useAskDriverReminder();
  return useMutation({
    mutationFn: ({ rideId, expectedVersion }: { rideId: string; expectedVersion: number }) => claimRideDriver(rideId, expectedVersion),
    onSuccess: () => {
      for (const key of [siddurKeys.all, sadranKeys.all, requestsKeys.all, inboxKeys.all])
        void client.invalidateQueries({ queryKey: key });
      void askDriverReminder();
    },
    onError: showErrorToast,
  });
}

/** REQ §13.174: "אני לא יכול/ה לנהוג" (`release_ride_driver`) and "אני אנהג" over a volunteer (`take_over_ride_driver`). */
export function useVolunteerDriverChangeMutation() {
  const client = useQueryClient();
  const askDriverReminder = useAskDriverReminder();
  return useMutation({
    mutationFn: ({ rideId, expectedVersion, action }: { rideId: string; expectedVersion: number; action: "release" | "takeOver" }) =>
      action === "release" ? releaseRideDriver(rideId, expectedVersion) : takeOverRideDriver(rideId, expectedVersion),
    onSuccess: (_data, { action }) => {
      for (const key of [siddurKeys.all, sadranKeys.all, requestsKeys.all, inboxKeys.all])
        void client.invalidateQueries({ queryKey: key });
      if (action === "takeOver") void askDriverReminder();
    },
    onError: showErrorToast,
  });
}

export function useJoinRideWithRequestMutation() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: ({ requestId, rideId, expectedVersion }: { requestId: string; rideId: string; expectedVersion: number }) =>
      joinRideWithRequest(requestId, rideId, expectedVersion),
    onSuccess: () => {
      for (const key of [siddurKeys.all, sadranKeys.all, requestsKeys.all, inboxKeys.all])
        void client.invalidateQueries({ queryKey: key });
    },
    onError: showErrorToast,
  });
}

export function useJoinOtherRideMutation() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: ({ requestId, rideId, expectedVersion }: { requestId: string; rideId: string; expectedVersion: number }) =>
      joinOtherRide(requestId, rideId, expectedVersion),
    onSuccess: () => {
      for (const key of [siddurKeys.all, sadranKeys.all, requestsKeys.all, inboxKeys.all])
        void client.invalidateQueries({ queryKey: key });
    },
    onError: showErrorToast,
  });
}

/**
 * Pending ride-change polling interval, for the unscoped Inbox list only. Week-scoped screens (siddur, board,
 * /my, publish) have no timer: their week change watch refreshes ride changes (REQ item 149), and every
 * ride/request mutation refreshes them too.
 */
export const RIDE_CHANGES_POLL_MS = 60_000;

interface RideChangesOptions {
  /** A week-scoped screen: wait for both ids instead of first fetching every department/week (the cold double fetch). */
  scoped?: boolean;
  /** Poll/fetch only while the result is shown or acted on (e.g. a ride sheet is open). */
  enabled?: boolean;
  /** Unscoped screens (Inbox): only changes of this week (Sunday key) or later; older ones can no longer be answered. */
  fromWeek?: string;
}

export function useRideChanges(departmentId?: string, weekStart?: string, options: RideChangesOptions = {}) {
  const { session } = useSession();
  const ready = !options.scoped || (!!departmentId && !!weekStart);
  return useQuery({
    queryKey: ridesKeys.rideChanges(session?.user.id, departmentId, weekStart, options.fromWeek),
    queryFn: () => fetchRideChanges(departmentId, weekStart, options.fromWeek),
    enabled: !!session && ready && (options.enabled ?? true),
    refetchInterval: options.scoped ? false : RIDE_CHANGES_POLL_MS,
  });
}

/** REQ §13.203: "דיברתי עם X" — asks the drivers in the way to make room. `departmentId`/`weekStart` scope the invalidation only. */
export function useRequestMakeRoomMutation() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: ({ target, cuts }: { target: MakeRoomTarget; cuts: { rideId: string; cut: MakeRoomCut }[]; departmentId: string; weekStart: string }) =>
      requestMakeRoom(target, cuts),
    onSuccess: (_data, { departmentId, weekStart }) => {
      void invalidateWeekData(client, departmentId, weekStart);
    },
    onError: showErrorToast,
  });
}

export function useRespondRideChangeMutation() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: ({ changeId, accept }: { changeId: string; accept: boolean }) => respondRideChange(changeId, accept),
    onSuccess: () => {
      for (const key of [siddurKeys.all, sadranKeys.all, requestsKeys.all, inboxKeys.all])
        void client.invalidateQueries({ queryKey: key });
    },
    onError: showErrorToast,
  });
}

export function useCancelRideChangeMutation() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: cancelRideChange,
    onSuccess: () => {
      for (const key of [siddurKeys.all, sadranKeys.all, inboxKeys.all]) void client.invalidateQueries({ queryKey: key });
    },
    onError: showErrorToast,
  });
}

/** Neighbours (ride before/after on the same car) for the given rides, keyed by ride id. Nothing is fetched for no ids. */
export function useCarNeighboursQuery(rideIds: readonly string[]) {
  const ids = [...new Set(rideIds)];
  return useQuery({
    queryKey: ridesKeys.carNeighbours(ids),
    queryFn: () => fetchCarNeighbours(ids),
    enabled: ids.length > 0,
    select: (rows): Map<string, CarNeighbours> => {
      const byRide = new Map<string, CarNeighbours>();
      for (const row of rows) if (row.ride_id) byRide.set(row.ride_id, mapCarNeighbours(row));
      return byRide;
    },
  });
}

/** REQ item 289: the gaps of one direction for a new stop, as the server tried them (nothing is kept). */
export function useRideStopOptionsQuery(rideId: string, version: number, leg: "out" | "return" | null, place: RideStopPlace | null, timing: RideStopTiming) {
  const placeKey = place ? place.placeId ?? `t:${place.placeText ?? ""}` : "";
  return useQuery({
    queryKey: ridesKeys.stopOptions(rideId, version, leg ?? "", placeKey, timing),
    queryFn: () => fetchRideStopOptions(rideId, leg as "out" | "return", place as RideStopPlace, timing),
    enabled: !!leg && !!place && (!!place.placeId || !!place.placeText?.trim()),
    retry: false,
  });
}

export function useAddRideStopMutation() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: (vars: Parameters<typeof addRideStop>[0] & { departmentId: string; weekStart: string }) => addRideStop(vars),
    onSuccess: (_data, { departmentId, weekStart, rideId }) => { void invalidateWeekData(client, departmentId, weekStart, [rideId]); },
    onError: (error) => { showErrorToast(error); },
  });
}

/** REQ item 289 (owner 2026-12-09): who gets on / off at a stop being removed (nothing is kept). */
export function useRideStopRemovePreviewQuery(rideId: string, version: number, leg: "out" | "return", place: RideStopPlace, enabled: boolean) {
  return useQuery({
    queryKey: ridesKeys.stopRemovePreview(rideId, version, leg, place.placeId ?? `t:${place.placeText ?? ""}`),
    queryFn: () => fetchRideStopRemovePreview(rideId, leg, place),
    enabled,
    retry: false,
  });
}

export function useRemoveRideStopMutation() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: (vars: Parameters<typeof removeRideStop>[0] & { departmentId: string; weekStart: string }) => removeRideStop(vars),
    onSuccess: (_data, { departmentId, weekStart, rideId }) => { void invalidateWeekData(client, departmentId, weekStart, [rideId]); },
    onError: (error) => { showErrorToast(error); },
  });
}
