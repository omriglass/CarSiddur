import { zodResolver } from "@hookform/resolvers/zod";
import { useContext, useEffect, useMemo, useRef, useState } from "react";
import { Controller, useForm, useWatch } from "react-hook-form";
import { useNavigate } from "react-router-dom";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import type { FieldErrors } from "react-hook-form";

import { ArrowLeftRight } from "lucide-react";
import { toast } from "sonner";

import { CharCount } from "@/components/CharCount";
import { Button } from "@/components/ui/button";
import { ConfirmDialog } from "@/components/ConfirmDialog";
import { FreedCarConfirmDialog } from "@/features/rides/FreedCarConfirmDialog";
import { useFreedCarGate } from "@/features/rides/useFreedCar";
import { SheetPortalContext } from "@/components/SheetPortalContext";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { FormItem } from "@/components/ui/form";
import { datesOfWeek } from "@/components/dateFieldDates";
import { useScrollToFirstError } from "@/components/useScrollToFirstError";
import { useActiveDepartment } from "@/features/auth/useActiveDepartment";
import { useDepartmentMembers } from "@/features/auth/useDepartmentMembers";
import { useMyDepartments } from "@/features/auth/useMyDepartments";
import { useProfile } from "@/features/auth/useProfile";
import { useSession } from "@/features/auth/useSession";
import { usePrivateCarUsers } from "@/features/cars/hooks";
import { mayUseCar } from "@/lib/carOwners";
import { useCars, useCarSeatConfigs, useMyTemporaryCars, useDestinations, useRideTypes, useSuggestDestinationMutation } from "@/features/fleet/hooks";
import { useDepartmentSettings, useWeekRow } from "@/features/sadran/hooks";
import { isSlotFree, type CarFreeWindow } from "@/features/siddur/freeWindows";
import { fetchBoardRideById } from "@/features/siddur/api";
import { useJoinRideWithRequestMutation } from "@/features/rides/hooks";
import { siddurKeys } from "@/features/siddur/queryKeys";
import { paths } from "@/app/routes";
import { useSaveReservationMutation } from "@/features/planning/hooks";
import { he, t, tv } from "@/i18n/he";
import { asRequestFormSave, withFreedCarChoice } from "@/lib/appSurface";
import { errorToReport, reportClientError } from "@/features/diagnostics/reportClientError";
import { showErrorToast } from "@/lib/rpc";
import { dateKey, formatTime, weekdayIndex } from "@/lib/time";
import { DEFAULT_HOP_MINUTES } from "@/lib/rideRoute";
import { cn } from "@/lib/utils";
import { effectiveWeekSettings } from "@/lib/weekSettings";
// Import the seat-fit helper from its own module, not the `@/solver` barrel: the barrel pulls
// the entire solver into the eager member bundle (owner, 2026-09-14 bundle-size cleanup).
import { fits } from "@/solver/seatFit";
import type { Car as SolverCar } from "@/solver/types";

import type { DestinationValue } from "@/components/DestinationCombobox";

import { invalidateSubmittedRequest } from "../submitInvalidation";
import { fetchChildRequestOverlaps, fetchChildren, fetchRequestVersion, probeSubmitRequest } from "../api";
import type { ChildOverlapRow, HostGuestDecision, HostGuestQuestion, JoinableRideRow, RiderOffRoute, RequestEditRow, SubmitRequestResult, SubmitSeriesRequestResult, TemplateSuggestion } from "../api";
import { dayLabel } from "../dayLabel";
import { CAR_NOW_DEFAULT_HOURS } from "../carNow";
import { findOverlappingRequest } from "../duplicate";
import { overlapCancelAction } from "../overlap";
import { splitWho } from "../onBehalf";
import { QUICK_REQUEST_DURATION_HOURS, endTimeForDuration } from "../duration";
import { joinableRideDriverLabel } from "../joinableRides";
import { guestPassengerNames, quickVehicleWindow, resolveQuickOrigin } from "../quickRequest";
import {
  useJoinableRidesMutation,
  useMyRequests,
  useRequestCompanionsQuery,
  useSaveRequestTemplateMutation,
  useSetRequestCompanionsMutation,
  useSetRequestChildrenMutation,
  useRequestChildrenQuery,
  useRecentCompanionsQuery,
  useRequestFormLayout,
  useRouteMinutesQuery,
  useStopTemplateMutation,
  useSubmitRequestMutation,
  useSubmitSeriesRequestMutation,
  useCancelRideMutation,
  useWithdrawRequestMutation,
} from "../hooks";
import { editRowToFormValues } from "../editRowValues";
import { toInstantMs, toSubmitRequestPayload } from "../mapper";
import { editSignature, isUnchangedEdit } from "../unchanged";
import { requestFormSchema, type RequestFormValues } from "../schema";
import { rushWindowsForDay, travelMarginOf, withMargin } from "../rushHours";
import { ceilToQuarter, clampedTime, floorToQuarter, resolveCarTimes, switchOutAnchor, switchReturnAnchor } from "../timeAnchors";
import { hasFixedStopHours } from "../stopHours";
import { useStopSchedule } from "./requestForm/useStopSchedule";
import { timeToMinutes } from "../duration";
import { windowCarTimes, windowModeActive } from "../timeWindow";
import { recentDestinations } from "../recentDestinations";
import { destinationValueToPoint, hasDestination, outboundRoutePoints, returnRoutePoints } from "../routePoints";
import { isSeriesSubmission, seriesSpanDays } from "../series";
import { extraAdultsFromStored, payloadSeatCounts, unnamedChildSeatsFromStored } from "../seatCounts";
import { overlapNames } from "../overlapNames";
import { childOverlapMessage } from "../childOverlap";
import { HostGuestsDialog } from "./HostGuestsDialog";
import { SeriesCarTakenDialog, type SeriesCarTakenQuestion } from "./SeriesCarTakenDialog";
import { affectedNames, attachToBlocker, carTakenChoice, editRefusal, ridersOffRouteConfirmation, seriesCarTaken, carStaysAwayConfirmation, hostGuestsConfirmation, releaseConfirmation, shouldOfferJoinableRides, toastSeriesSubmitOutcome, toastSubmitOutcome , type CarTakenChoice } from "../submitOutcome";
import { shouldSuggestChildcare } from "../childcareType";
import { suggestionToFormValues } from "../templatePrefill";
import { finishAskConversation } from "@/features/ask/api";
import { formDiff, sentSnapshot } from "@/features/ask/draftToForm";
import type { AskPrefill } from "@/features/ask/prefill";
import { canSwapPlaces, swapRequestPlaces } from "../dropOffMode";
import { canUseDrivingTripTypes, tripTypeToLegacyFields } from "../tripType";
import { JoinableRidesDialog } from "./JoinableRidesDialog";
import { useMakeRoom } from "@/features/rides/useMakeRoom";
import { CarPreferenceFields } from "./requestForm/CarPreferenceFields";
import { DayAndTripShapeFields } from "./requestForm/DayAndTripShapeFields";
import { DestinationRideTypeFields } from "./requestForm/DestinationRideTypeFields";
import { FieldError } from "./requestForm/FieldError";
import { PlanBFields } from "./requestForm/PlanBFields";
import { OriginField } from "./requestForm/OriginField";
import { StopsField } from "./requestForm/StopsField";
import { stopsError } from "./requestForm/stopsError";
import { FlexibilityFields, TimeFields } from "./requestForm/TimesFlexibilityFields";
import { PassengersFields } from "./requestForm/PassengersFields";
import { RequestRidersField } from "./requestForm/RequestRidersField";
import { RepeatWeeklyField } from "./requestForm/RepeatWeeklyField";
import { readNoAutoDialogs } from "@/features/member/useNoAutoDialogs";
import { SentenceFields } from "./requestForm/sentence/SentenceFields";
import { roundTripTooShort } from "../tooShort";
import { useJoinWaitlistDiscussionMutation, useWaitlistGroupHoldsQuery, useWaitlistGroupsQuery } from "@/features/waitlist/hooks";
import { fitsJoinWindow, groupJoinWindow } from "@/features/waitlist/summary";
import { GroupSummary } from "@/features/waitlist/components/GroupSummary";
import { STAGE_ONE_FIELDS, isStageOneField } from "./requestForm/sentence/sentenceModel";

/** The answers a save may carry on its next attempt (each set after the member answered a question). */
interface SubmitOptions {
  confirmRelease?: boolean;
  confirmLose?: boolean;
  ignoreChildOverlap?: boolean;
  /** R22B12: "save anyway" to a round trip shorter than its drive there and back. */
  ignoreTooShort?: boolean;
  allowCarAway?: boolean;
  carAwayDeclined?: boolean;
  /** PR3: the answers to "the car is taken at the new hours" — another car, or hours cut to sit next to the ride in the way. */
  allowOtherCar?: boolean;
  attach?: { departAt?: string; returnAt?: string };
  /** R20 Q2 redo: the answer per guest of the shared ride this request hosts. */
  hostGuests?: Record<string, HostGuestDecision>;
  /** MD1: the answers to "the car is taken on a later day" (SeriesCarTakenDialog). */
  returnEarlier?: boolean;
  replaceRideId?: string;
  keepLaterEnd?: boolean;
  /** R21U3: a guest stays on the ride and comes back with it (the return they typed stays a wish). */
  rideReturn?: boolean;
  /** REQ item 248: yes to "people get on / off at the stop you removed" (they ride from the start / to the end). */
  ridersOffRouteOk?: boolean;
}

export interface QuickRequestCarOption {
  id: string;
  name: string;
  type: "shared" | "temporary";
  /** REQ §13.93: the quick-request origin fallback when the car is not currently away. */
  baseLocationId?: string | null;
}

export interface QuickRequestAwayWindow {
  carId: string;
  awayFrom: string;
  awayUntil: string | null;
  /** REQ §13.93: where the car is while away — the quick-request origin. */
  locationId?: string;
  locationName?: string;
}

export interface QuickRequestContext {
  /** Every shared car in the department, for the "another car is free" offer and the optional picker. */
  cars: readonly QuickRequestCarOption[];
  /** Pre-computed per-car free windows for `day`'s displayed range (`features/siddur/freeWindows.ts`). */
  freeWindows: readonly CarFreeWindow[];
  /** Raw away-from-home windows, for the more specific "away" warning (a subset of what's already excluded from `freeWindows`). */
  awayWindows?: readonly QuickRequestAwayWindow[];
  /** Phone "לוקח/ת רכב עכשיו" flow: lets the member change which car they're asking for. */
  showCarPicker?: boolean;
  now: Date;
}

interface RequestFormProps {
  mode: "new" | "edit";
  /**
   * "weekly" (default) is the full new/edit request form (UX_FLOWS.md §3.4). "quick" is the
   * empty-grid-slot quick request on an Open/Solving/Published/live siddur day (§18) — the
   * same fields, form and submit path, just pre-filled to a slot's day/time/car and with the
   * free-window-aware car picker/hint (`quickContext`) turned on. "carNow" is the simplified
   * always-about-today "רוצה רכב עכשיו!" flow (`CarNowButton`, Home §3.3): day/depart are
   * preset and hidden (today, now rounded up to the next 15 minutes), there is no day picker,
   * trip-shape, flexibility or return-time field, and a `durationHours` select (1–12h,
   * `../carNow.ts`) drives the return time instead. Every field lives in exactly one
   * component, so a field added to one variant automatically appears in the others.
   */
  variant?: "weekly" | "quick" | "carNow";
  departmentId: string;
  weekStart: string;
  /** Edit mode only. */
  initial?: RequestEditRow;
  /**
   * Day/time (and, for the quick variant, car) prefill: on an Open/Solving-week siddur
   * (UX_FLOWS.md §18) only the day and start time carry over from an empty grid cell click
   * (no car — the Sadran hasn't solved yet); the quick variant additionally pins a car and,
   * when `returnTime` is omitted, defaults it to `departTime` + `QUICK_REQUEST_DURATION_HOURS`.
   */
  slotPrefill?: { day: string; departTime: string; returnTime?: string; carId?: string };
  /** Owner 2026-11-03: "add a ride on this car" (the car card on /my) - that car chosen, the usual default times. */
  carPrefill?: string;
  /** `/requests/new?day=YYYY-MM-DD` (R11B4): only the day is preselected (when it is one of the week's dates). */
  dayPrefill?: string;
  /** Published-day request: join the freed-slot notification queue. */
  waitlist?: boolean;
  /** REQ §13.157: `/requests/new?group=<id>` — filed to join that open discussion: hours limited to its free gap, joins on submit. */
  joinGroupId?: string;
  /**
   * Repeating-request-suggestion prefill (`/requests/new?template=<id>`, UX_FLOWS §3.3/§3.4,
   * REQ §76) — weekly variant only, mutually exclusive with `slotPrefill` in
   * practice. Pre-checks the "repeat weekly" switch; submitting links the new request straight
   * to this template (`SubmitRequestPayload.template_id`) so the suggestion disappears.
   */
  templateSuggestion?: TemplateSuggestion;
  /** Quick-variant-only context — free-window aware car targeting (UX_FLOWS.md §18). */
  quickContext?: QuickRequestContext;
  /**
   * Called after a successful submit instead of the default `navigate(paths.my())`; `day` is the request's day
   * (`yyyy-MM-dd`), so the page underneath can open on it.
   */
  onDone?: (result: SubmitRequestResult | null, day: string) => void;
  /**
   * REQ §13.154 (a): the form fills a reservation instead of a request — same fields, saved by `save_reservation` (with
   * `id`: editing that reservation). Plan B, "repeat weekly" and "on someone else's behalf" are not offered.
   */
  reservation?: { id?: string };
  /**
   * REQ item 258 (d): filled from "לכתוב במילים" — `apply` puts the chat's draft on the new form's empty values / on the
   * edited request's loaded values (once); the conversation is told what was finally sent.
   */
  askPrefill?: AskPrefill;
}

function buildDefaultDay(weekStart: string, lastDepartAt: string | null | undefined): string {
  if (!lastDepartAt) return weekStart; // datesOfWeek(weekStart)[0] === weekStart (the Sunday itself)
  const dates = datesOfWeek(weekStart);
  const weekday = weekdayIndex(lastDepartAt); // 0=Sun..6=Sat, matches datesOfWeek order
  return dates[weekday] ?? weekStart;
}

function emptyValues(
  departmentId: string,
  weekStart: string,
  day: string,
  rideTypeId: string,
  departTime = "08:00",
  returnTime = "12:00",
  preferredCarId = "",
  durationHours?: number,
  // REQ §13.93: a placeholder until `RequestForm`'s own render-body sync resolves the real
  // default (the member's `default_origin_id` for this department, else home) once the
  // department/destinations catalog has loaded — see the "catalog may arrive after useForm
  // captures its initial defaults" comment below.
  origin: DestinationValue = { freeText: "" },
): RequestFormValues {
  const dates = datesOfWeek(weekStart);
  return {
    departmentId,
    weekStart,
    day,
    dayIndex: Math.max(dates.indexOf(day), 0),
    // Defaults to a same-day request; the weekly/new-mode return-day picker below can move
    // it later (REQ §13.77).
    returnDay: day,
    destination: { freeText: "" },
    origin,
    outStops: [],
    returnStops: [],
    rideTypeId,
    preferredCarId,
    tripShape: "round_trip",
    tripType: "round_trip",
    dropOffPickup: false,
    departTime,
    returnTime,
    departAnchor: "leave",
    arriveByTime: undefined,
    returnAnchor: "arrive",
    leaveDestTime: undefined,
    returnNextDay: false,
    oneWayCarMode: undefined,
    needsCarAtDestination: true,
    adults: 1,
    childSeats: 0,
    boosters: 0,
    extraAdults: 0,
    companions: [],
    children: [],
    legacyChildSeats: 0,
    luggage: false,
    towHitch: false,
    flexDepartEarly: 0,
    flexDepartLate: 0,
    flexReturnEarly: 0,
    flexReturnLate: 0,
    notes: "",
    rideDescription: "",
    guestNames: "",
    durationHours,
    repeatWeekly: false,
  };
}

/**
 * New/edit request form (UX_FLOWS.md §3.4/§18, component inventory `RequestForm`). One form
 * body for both the full weekly request and the live-week "quick" request (`variant` prop) —
 * sticky footer, smart defaults, non-blocking seat-fit and duplicate warnings, submits via
 * `submit_request` (CLAUDE.md decision 8).
 */
export function RequestForm({
  mode,
  variant = "weekly",
  departmentId,
  weekStart,
  initial,
  slotPrefill,
  carPrefill,
  dayPrefill,
  waitlist = false,
  joinGroupId,
  templateSuggestion,
  askPrefill,
  quickContext,
  onDone,
  reservation,
}: RequestFormProps) {
  const isReservation = !!reservation;
  const navigate = useNavigate();
  const queryClient = useQueryClient();

  const destinationsQuery = useDestinations(departmentId);
  const rideTypesQuery = useRideTypes(departmentId);
  const carsQuery = useCars(departmentId);
  const seatConfigsQuery = useCarSeatConfigs(departmentId);
  const myRequestsQuery = useMyRequests();
  const { session } = useSession();
  // Editing someone else's ride, I am one of its possible companions: I can take myself off, so I can put myself back.
  const editingOthersRequest = mode === "edit" && !!initial && !!session?.user.id && initial.requesterId !== session.user.id;
  const membersQuery = useDepartmentMembers(departmentId, { includeSelf: editingOthersRequest });
  const profileQuery = useProfile();
  const myPrivateCarsQuery = useMyTemporaryCars(profileQuery.data?.id);
  // PE1 (REQ item 263): private cars whose level lets me use them (co-parent, named ride editor, Sadran, everyone)
  const privateCarUsers = usePrivateCarUsers(departmentId, weekStart);
  // REQ §13.93: origin defaults (the member's own `default_origin_id` for this department, the
  // department home) and the non-driver trip-type gate (REQ §13.88).
  const activeDepartmentsQuery = useActiveDepartment();
  const myDepartmentsQuery = useMyDepartments();
  const companionsQuery = useRequestCompanionsQuery(initial?.id);
  const requestChildrenQuery = useRequestChildrenQuery(initial?.id);
  const recentCompanionsQuery = useRecentCompanionsQuery();
  const settingsQuery = useDepartmentSettings(departmentId);
  const weekRowQuery = useWeekRow(departmentId, weekStart);

  // One refresh after the follow-up calls (`refreshAfterSubmit`), not one per call.
  const submitMutation = useSubmitRequestMutation({ deferInvalidation: true });
  const freedGate = useFreedCarGate();
  const freedAskedRef = useRef(false);
  /** REQ item 237: the member answered "לשמור בלי להעביר את הרכב" in this save. */
  const freedKeepRef = useRef(false);
  const submitSeriesMutation = useSubmitSeriesRequestMutation({ deferInvalidation: true });
  const joinableRidesMutation = useJoinableRidesMutation();
  const setCompanionsMutation = useSetRequestCompanionsMutation({ deferInvalidation: true, quietErrors: true });
  const setChildrenMutation = useSetRequestChildrenMutation({ deferInvalidation: true, quietErrors: true });
  const suggestDestinationMutation = useSuggestDestinationMutation(departmentId);
  const saveTemplateMutation = useSaveRequestTemplateMutation({ deferInvalidation: true });
  const saveReservationMutation = useSaveReservationMutation();
  const stopTemplateMutation = useStopTemplateMutation();
  // Joinable-rides dialog "הצטרפות לנסיעה" (REQ §13.85; DP1-1b): merges the just-saved request into the chosen ride
  // (`join_ride_with_request`) — see `performSubmit`/`joinNow` below.
  const joinRideMutation = useJoinRideWithRequestMutation();
  // REQ §13.203: "make room" after a waitlisted round trip; `afterMakeRoomRef` resumes the normal outcome on close.
  const afterMakeRoomRef = useRef<() => void>(() => {});
  const makeRoom = useMakeRoom({ onClose: () => { const next = afterMakeRoomRef.current; afterMakeRoomRef.current = () => {}; next(); } });
  const withdrawMutation = useWithdrawRequestMutation();
  const cancelRideMutation = useCancelRideMutation();

  // REQ §13.127 (d): the list also holds requests I filed for others; my own history is only mine.
  const ownRequests = (myRequestsQuery.data ?? []).filter((r) => r.requesterId === session?.user.id);
  const lastRequest = [...ownRequests]
    .filter((r) => r.departAt)
    .sort((a, b) => new Date(b.departAt as string).getTime() - new Date(a.departAt as string).getTime())[0];
  const defaultRideTypeId = rideTypesQuery.data?.find((type) => type.code === "other")?.id ?? rideTypesQuery.data?.[0]?.id ?? "";

  const defaultValues = useMemo(() => {
    if (mode === "edit") return emptyValues(departmentId, weekStart, weekStart, defaultRideTypeId);
    if (templateSuggestion) return suggestionToFormValues(templateSuggestion, weekStart);
    if (askPrefill) {
      const applied = askPrefill.apply(emptyValues(departmentId, weekStart, weekStart, defaultRideTypeId)).values;
      return { ...applied, dayIndex: Math.max(datesOfWeek(weekStart).indexOf(applied.day), 0) };
    }
    if (slotPrefill) {
      const returnTime =
        slotPrefill.returnTime ??
        (variant === "quick"
          ? endTimeForDuration(slotPrefill.departTime, QUICK_REQUEST_DURATION_HOURS).time
          : variant === "carNow"
            ? endTimeForDuration(slotPrefill.departTime, CAR_NOW_DEFAULT_HOURS).time
            : undefined);
      return emptyValues(
        departmentId,
        weekStart,
        slotPrefill.day,
        defaultRideTypeId,
        slotPrefill.departTime,
        returnTime,
        slotPrefill.carId ?? "",
        variant === "carNow" ? CAR_NOW_DEFAULT_HOURS : undefined,
      );
    }
    return emptyValues(
      departmentId,
      weekStart,
      dayPrefill && datesOfWeek(weekStart).includes(dayPrefill) ? dayPrefill : buildDefaultDay(weekStart, lastRequest?.departAt),
      defaultRideTypeId,
      undefined,
      undefined,
      carPrefill ?? "",
    );
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [departmentId, weekStart, mode, defaultRideTypeId, variant, dayPrefill, templateSuggestion?.templateId, askPrefill?.conversationId, slotPrefill?.day, slotPrefill?.departTime, slotPrefill?.returnTime, slotPrefill?.carId, carPrefill]);

  const form = useForm<RequestFormValues>({
    resolver: zodResolver(requestFormSchema),
    defaultValues,
    mode: "onBlur",
  });
  const formRef = useRef<HTMLFormElement>(null);
  /** Owner 2026-10-11: the member answered "keep both" to the overlap warning — the server then places it like any request. */
  const overlapConfirmedRef = useRef(false);
  /** R21B7: the answers given so far in this save - every later call of the save carries them all. */
  const saveOptionsRef = useRef<SubmitOptions>({});
  /** R21B7: the values of the last save, to tell "back, then save the same thing again" from a new save. */
  const saveSignatureRef = useRef<string | null>(null);
  const onScrollToInvalid = useScrollToFirstError(form, formRef);
  // REQ §13.110 / UX_FLOWS §3.4a: one form state, two field arrangements (`profiles.classic_request_form`).
  const layout = useRequestFormLayout();
  const isSentence = layout === "sentence";
  // The classic layout has a "no preference" car row, so the sentence-only "a specific car is required" flag
  // (seeded from a stored preferred car) must not block clearing it.
  const watchedPreferredCar = useWatch({ control: form.control, name: "preferredCarId" });
  useEffect(() => {
    if (!isSentence && form.getValues("preferSpecificCar")) form.setValue("preferSpecificCar", false);
  }, [isSentence, form, watchedPreferredCar]);
  // REQ item 224 "רכב מועדף": a new request starts with the member's own preferred car, unless the form was opened on
  // a car (a slot, "add a ride on this car", a repeating request). Membership loads after `useForm` captured its
  // defaults, so it is applied once here, never over the member's own choice.
  const myPreferredCarId = myDepartmentsQuery.data?.find((d) => d.department_id === departmentId)?.preferred_car_id ?? null;
  const preferredCarAppliedRef = useRef(false);
  useEffect(() => {
    if (preferredCarAppliedRef.current || mode === "edit" || !myPreferredCarId) return;
    if (carPrefill || slotPrefill?.carId || templateSuggestion) { preferredCarAppliedRef.current = true; return; }
    preferredCarAppliedRef.current = true;
    if (!form.getValues("preferredCarId") && !form.getFieldState("preferredCarId").isDirty) form.setValue("preferredCarId", myPreferredCarId);
  }, [myPreferredCarId, mode, carPrefill, slotPrefill?.carId, templateSuggestion, form]);
  // A failed submit also opens the sheet/row of the first bad field in the sentence layout.
  const [invalidSignal, setInvalidSignal] = useState<{ field: string; n: number } | null>(null);
  // Weekly sentence requests have two stages: 1 = the sentence, 2 = the modifiers (UX_FLOWS §3.4a).
  const twoStage = isSentence && variant === "weekly";
  const [stage, setStage] = useState<1 | 2>(1);
  function signalInvalid(field: string) {
    setInvalidSignal((previous) => ({ field, n: (previous?.n ?? 0) + 1 }));
  }
  function onInvalid(errors: FieldErrors<RequestFormValues>) {
    onScrollToInvalid(errors);
    if (!isSentence) return;
    // A stage-1 error sends the member back to the sentence and opens that chip's sheet; a stage-2
    // error stays where it is (the scroll above already focused it).
    const stageOne = Object.keys(errors).find(isStageOneField);
    if (stageOne) {
      setStage(1);
      signalInvalid(stageOne);
    } else {
      const first = Object.keys(errors)[0];
      if (first) signalInvalid(first);
    }
  }
  async function goToStageTwo() {
    const ok = await form.trigger([...STAGE_ONE_FIELDS]);
    if (ok) {
      setStage(2);
      return;
    }
    const first = STAGE_ONE_FIELDS.find((field) => field in form.formState.errors);
    if (first) signalInvalid(first);
  }

  // The catalog may arrive after useForm captures its initial defaults.
  if (mode !== "edit" && defaultRideTypeId && !form.getValues("rideTypeId")) {
    form.setValue("rideTypeId", defaultRideTypeId);
  }

  // Resets the form once the edit-mode data (`initial` + companions) arrives. Done
  // synchronously during render — the same "remembered previous value" idiom
  // `TimeField15` uses — rather than in a `useEffect`, per this codebase's
  // `react-hooks/set-state-in-effect` lint rule (calling `setState` inside an effect
  // body is flagged; adjusting state for freshly-arrived props during render is not).
  const [resetKey, setResetKey] = useState<string | null>(null);
  const [baselineSignature, setBaselineSignature] = useState<string | null>(null);
  // Named children of the department (own children first). Declared before the edit reset below,
  // which needs them to tell an adult-seat child from a child-seat one (R9B1 prefill).
  const childReferenceYear = Number((form.getValues("day") || weekStart).slice(0, 4));
  const childrenQuery = useQuery({ queryKey: ["children", departmentId, session?.user.id, childReferenceYear], queryFn: () => fetchChildren(departmentId, session!.user.id, childReferenceYear), enabled: !!session?.user.id });
  // Set only by `PortalSheetContent`/`PortalDialogContent` (`QuickRequestSheet`'s host) — reused
  // here to tell the submit bar it is inside a sheet: sticky within the sheet's scroll container,
  // no app tab bar to clear (SheetPortalContext.ts).
  const insideModalSheet = useContext(SheetPortalContext) !== null;
  // REQ item 258: what the chat put on the form (for the "what was finally sent" diff) and whether it was reported.
  const askUnderstoodRef = useRef<Partial<RequestFormValues> | null>(askPrefill && mode !== "edit" ? askPrefill.apply(emptyValues(departmentId, weekStart, weekStart, "")).understood : null);
  const askReportedRef = useRef(false);
  const linkedChildrenKnown =
    requestChildrenQuery.isSuccess && (requestChildrenQuery.data.length === 0 || childrenQuery.isSuccess || childrenQuery.isError);
  if (mode === "edit" && initial && companionsQuery.isSuccess && linkedChildrenKnown) {
    const nextResetKey = `${initial.id}:${initial.version}`;
    if (nextResetKey !== resetKey) {
      const linkedAdultChildren = (childrenQuery.data ?? []).filter(
        (child) => requestChildrenQuery.data?.includes(child.id) && child.isAdultPassenger,
      ).length;
      const extraAdults = extraAdultsFromStored({
        storedAdults: initial.adults,
        companionsCount: companionsQuery.data.length,
        guestsCount: (initial.guestPassengerNames ?? []).length,
        adultChildrenCount: linkedAdultChildren,
      });
      const linkedSeatChildren = (childrenQuery.data ?? []).filter(
        (child) => requestChildrenQuery.data?.includes(child.id) && !child.isAdultPassenger,
      ).length;
      // Children whose age is unknown (the catalog failed to load) are taken as seat children, like `set_request_children` does.
      const unknownSeatChildren = childrenQuery.data ? 0 : requestChildrenQuery.data.length;
      const unnamedChildSeats = unnamedChildSeatsFromStored({ storedChildSeats: initial.childSeats, seatChildrenCount: linkedSeatChildren + unknownSeatChildren });
      const mapped = editRowToFormValues(initial, weekStart, companionsQuery.data, requestChildrenQuery.data, extraAdults, unnamedChildSeats);
      // REQ item 258 (d): the chat's change goes on the first load only; the baseline stays the stored request.
      if (askPrefill && resetKey === null) {
        const applied = askPrefill.apply(mapped, { selfId: session?.user.id ?? null, requesterId: initial.requesterId ?? null });
        askUnderstoodRef.current = applied.understood;
        form.reset(applied.values);
      } else {
        form.reset(mapped);
      }
      // R11B1: the loaded request in the same normalized form the save compares against (parsed like a submit would be).
      const parsed = requestFormSchema.safeParse(mapped);
      setBaselineSignature(editSignature(parsed.success ? parsed.data : mapped, { anchorSync: isSentence && variant === "weekly" }));
      setResetKey(nextResetKey);
    }
  }
  const hasResetForEdit = mode !== "edit" || resetKey !== null;

  const values = useWatch({ control: form.control });
  const tripShape = values.tripShape ?? "round_trip";
  const oneWay = tripShape !== "round_trip";
  const tripTypeValue = values.tripType ?? "round_trip";
  // G2: only a drop-off with no pickup leg looks for a driver; a הלוך בלבד is "I take the car".
  const seeksDriver = oneWay && tripTypeValue === "drop_off";
  // REQ §13.93 "Multi-stop rides": return-stops only make sense on a leg that actually returns
  // (הלוך-חזור, or הקפצה with the pickup switch on) — same gate `mapper.ts`/`submit_request`
  // use ("tripShape !== 'one_way_to'" <=> the RPC's own `return_at is not null` check).
  const needsReturn = tripShape !== "one_way_to";
  // carNow has no return-time picker — `returnTime` tracks the fixed (preset, hidden)
  // `departTime` plus the visible `durationHours` select instead. Its own `Controller` below
  // stays mounted (rendering `null`) specifically so this write reaches `useWatch`'s `values`
  // snapshot, used by the free-car/duplicate checks further down: an unmounted `Controller`
  // would leave `values` reading a permanently stale value instead of the live write.
  if (variant === "carNow" && values.departTime) {
    const computedReturn = endTimeForDuration(values.departTime, values.durationHours ?? CAR_NOW_DEFAULT_HOURS).time;
    if (form.getValues("returnTime") !== computedReturn) {
      form.setValue("returnTime", computedReturn, { shouldValidate: true });
    }
  }
  const day = values.day ?? weekStart;

  // REQ §13.93: the department home and the member's own default origin for this department —
  // `carNow` is pinned to home; `quick` defaults to wherever the slot's car actually is
  // (`resolveQuickOrigin`); everything else defaults to the member's `default_origin_id`, else
  // home. `null` while the department/destinations catalogs have not loaded yet.
  const homeDestinationId = activeDepartmentsQuery.departments.find((d) => d.id === departmentId)?.home_destination_id ?? null;
  const homeName = destinationsQuery.data?.find((d) => d.id === homeDestinationId)?.name ?? "";
  const myDefaultOriginId = myDepartmentsQuery.data?.find((d) => d.department_id === departmentId)?.default_origin_id ?? homeDestinationId;
  const resolvedOrigin: DestinationValue | null = (() => {
    if (variant === "carNow") {
      return homeDestinationId ? { presetId: homeDestinationId, name: homeName } : null;
    }
    if (variant === "quick" && quickContext) {
      if (!homeDestinationId) return null;
      const carId = values.preferredCarId || "";
      const atMs = toInstantMs(day, values.departTime || "08:00");
      const car = quickContext.cars.find((c) => c.id === carId);
      return resolveQuickOrigin({
        carId,
        atMs,
        awayWindows: quickContext.awayWindows ?? [],
        baseLocationId: car?.baseLocationId,
        baseLocationName: car?.baseLocationId ? destinationsQuery.data?.find((d) => d.id === car.baseLocationId)?.name : undefined,
        homeId: homeDestinationId,
        homeName,
      });
    }
    if (!myDefaultOriginId) return null;
    return { presetId: myDefaultOriginId, name: destinationsQuery.data?.find((d) => d.id === myDefaultOriginId)?.name ?? "" };
  })();
  // Applies the resolved default once per distinct value (so the member's own tap-to-edit choice
  // is never fought), and only for a request that has no origin of its own yet (edit/join/template
  // prefills already carry the real stored origin). In an effect, not during render: a
  // render-time `form.setValue` reached the form state but not the already-mounted origin
  // `Controller`, which kept showing an empty "מ אל" (found by e2e 2026-10-04). The applied key
  // lives in a ref, so no state is set inside the effect.
  const appliedOriginKeyRef = useRef<string | null>(null);
  const askHasOrigin = !!askUnderstoodRef.current?.origin;
  const shouldApplyOrigin = mode !== "edit" && !templateSuggestion && !askHasOrigin && !!resolvedOrigin;
  const resolvedOriginKey = resolvedOrigin ? JSON.stringify(resolvedOrigin) : null;
  useEffect(() => {
    if (!shouldApplyOrigin || !resolvedOriginKey || resolvedOriginKey === appliedOriginKeyRef.current) return;
    form.setValue("origin", JSON.parse(resolvedOriginKey) as DestinationValue, { shouldDirty: false });
    appliedOriginKeyRef.current = resolvedOriginKey;
  }, [form, shouldApplyOrigin, resolvedOriginKey]);

  // REQ §13.88/§13.93: a non-driver with no driving companion selected may only file a drop-off.
  const companionDoesNotDriveById = new Map((membersQuery.data ?? []).map((m) => [m.id, m.doesNotDrive]));
  // REQ §13.127 (b): editing a request that is someone else's (I filed it, ride on it, own its car, ...).
  const editingForOther = editingOthersRequest;
  // REQ §13.169 (b): in an edit the requester chip toggles and "מי נוהג/ת?" picks the driver; the request moves to them.
  const editRequesterId = mode === "edit" && initial && variant === "weekly" && !isReservation ? initial.requesterId : null;
  const companionMembers = editRequesterId ? (membersQuery.data ?? []).filter((m) => m.id !== editRequesterId) : membersQuery.data ?? [];
  function editRidersOf(formValues: Pick<RequestFormValues, "includeMe" | "companions">): string[] {
    return editRequesterId ? [...(formValues.includeMe !== false ? [editRequesterId] : []), ...formValues.companions] : [];
  }
  function riderDrives(id: string): boolean {
    return id === session?.user.id ? !(profileQuery.data?.does_not_drive ?? false) : !(companionDoesNotDriveById.get(id) ?? false);
  }
  function editDriverOf(formValues: Pick<RequestFormValues, "includeMe" | "companions" | "driverId">): string | null {
    const riders = editRidersOf(formValues);
    const drivers = riders.filter(riderDrives);
    if (formValues.driverId && drivers.includes(formValues.driverId)) return formValues.driverId;
    if (editRequesterId && formValues.includeMe !== false) return editRequesterId;
    return drivers[0] ?? riders[0] ?? null;
  }

  /** The department member the ride is filed for (null = me / unchanged) and the companions left once the requester is out of the list. */
  function whoOf(formValues: Pick<RequestFormValues, "includeMe" | "companions" | "driverId">) {
    if (editRequesterId) {
      const driver = editDriverOf(formValues) ?? editRequesterId;
      return { requesterId: driver === editRequesterId ? null : driver, companions: editRidersOf(formValues).filter((id) => id !== driver) };
    }
    // OB1 (owner 2026-11-18, REQ item 253): every new-ride form (weekly, quick, car-now) may file for someone else.
    return mode === "new" && !isReservation ? splitWho(formValues, membersQuery.data ?? []) : { requesterId: null, companions: [...formValues.companions] };
  }
  const onBehalfWho = whoOf({ includeMe: values.includeMe, companions: values.companions ?? [], driverId: values.driverId });
  const editDriverOptions = editRidersOf({ includeMe: values.includeMe, companions: values.companions ?? [] })
    .filter(riderDrives)
    .map((id) => ({
      id,
      name: id === editRequesterId ? (editingForOther ? initial?.requesterName ?? "" : he.requestSentence.me)
        : (membersQuery.data ?? []).find((m) => m.id === id)?.name ?? "",
    }));
  const onBehalfName = onBehalfWho.requesterId ? (membersQuery.data ?? []).find((m) => m.id === onBehalfWho.requesterId)?.name ?? "" : "";
  // REQ §13.127: whose overlapping requests the duplicate warning looks at.
  const viewerId = session?.user.id;
  const overlapRequesterId = editingForOther ? initial?.requesterId : onBehalfWho.requesterId ?? session?.user.id;
  // REQ §13.127 (a): with "אני" out the filer is not on the ride — a driving named member has to be the requester.
  // Editing someone else's request: the requester's own driving decides, not mine.
  const requesterDoesNotDrive = (editingForOther && initial
    ? companionDoesNotDriveById.get(initial.requesterId) ?? false
    : profileQuery.data?.does_not_drive ?? false) || values.includeMe === false;
  // With "אני" out and nobody named yet the requester is not known: nothing is forced (else the trip turned into a
  // הקפצה for good before the member picked a driver).
  const requesterUnknown = values.includeMe === false && (values.companions ?? []).length === 0;
  const canDrive = requesterUnknown || canUseDrivingTripTypes(requesterDoesNotDrive, values.companions ?? [], companionDoesNotDriveById);
  const tripType = values.tripType ?? "round_trip";
  const dropOffPickup = values.dropOffPickup ?? false;
  // In an effect, not during render: a render-time setValue is not seen by useWatch in the same render, so taking
  // "אני" out (REQ §13.127) re-rendered forever (a profile that does not drive already starts as a הקפצה).
  useEffect(() => {
    if (canDrive || tripType === "drop_off") return;
    const forced = tripTypeToLegacyFields("drop_off", dropOffPickup);
    form.setValue("tripType", "drop_off", { shouldDirty: true });
    form.setValue("tripShape", forced.tripShape, { shouldDirty: true, shouldValidate: true });
    form.setValue("needsCarAtDestination", forced.needsCarAtDestination, { shouldDirty: true });
    form.setValue("oneWayCarMode", forced.oneWayCarMode, { shouldDirty: true });
  }, [canDrive, tripType, dropOffPickup, form]);
  // Multi-day ("series") request (REQ §13.77, UX_FLOWS.md §3.4): the return-day picker is for a round trip — a new
  // one, or editing a multi-day request over its whole span (owner 2026-10-22, REQ §13.142). REQ item 265: also on the
  // quick sheet (a tap on the siddur, e.g. Friday to Saturday morning); "car now" stays a single day.
  const seriesEdit = mode === "edit" && !!initial?.seriesId;
  // MD1 (REQ item 232): editing a one-day round trip may also turn it into a multi-day ride.
  const showReturnDayPicker = (variant === "weekly" || variant === "quick") && (mode === "new" || (mode === "edit" && !isReservation)) && tripShape === "round_trip";
  const returnDayValue = values.returnDay ?? day;
  // The return-day picker is collapsed behind a small "return another day" link because
  // multi-day requests are rare; a later return day keeps it expanded (UX_FLOWS.md §3.4). A series edit opens with it.
  // REQ §13.154: a multi-day reservation (or its suggestion) opens with its last day picked.
  const [returnAnotherDay, setReturnAnotherDay] = useState(seriesEdit || !!templateSuggestion?.plannedUntil);
  const isMultiDay = showReturnDayPicker && returnAnotherDay && returnDayValue !== day;
  const multiDaySpan = isMultiDay ? seriesSpanDays(day, returnDayValue) : null;

  // REQ §13.110 (b): route minutes of each leg (`route_minutes_preview`) turn an "arrive by" /
  // "leave there at" time into the car's own times. Only the weekly sentence layout anchors.
  const anchorSyncActive = isSentence && variant === "weekly";
  const routeValues = {
    origin: (values.origin ?? { freeText: "" }) as DestinationValue,
    destination: (values.destination ?? { freeText: "" }) as DestinationValue,
    outStops: (values.outStops ?? []) as DestinationValue[],
    returnStops: (values.returnStops ?? []) as DestinationValue[],
  };
  // R13B16: the classic layout also needs both drives of a same-day round trip between list places (an empty
  // origin = home), to warn when the request is shorter than the drive there and back. The sentence layout
  // already says "אין זמן ביעד" for it (REQ §13.119 e).
  const isListPlace = (value: DestinationValue, emptyOk: boolean) =>
    "presetId" in value ? !!value.presetId : emptyOk && value.freeText.trim() === "";
  // R22B12 (owner 2026-11-22): both layouts also ask on save when the hours are shorter than the drive (known drives only)
  const tooShortAskWanted = tripType === "round_trip" && !isMultiDay
    && isListPlace(routeValues.origin, true) && isListPlace(routeValues.destination, false);
  const durationCheckWanted = !isSentence && tooShortAskWanted;
  const routesWanted = (anchorSyncActive || tooShortAskWanted) && hasDestination(routeValues.destination);
  const outRouteQuery = useRouteMinutesQuery(departmentId, outboundRoutePoints(routeValues), routesWanted);
  const returnRouteQuery = useRouteMinutesQuery(departmentId, returnRoutePoints(routeValues), routesWanted && needsReturn);
  // Plan B (REQ §13.112): origin -> drop place, for the drop time sheet's "leave at" anchor.
  const altPlaceValue = values.altPlace as DestinationValue | undefined;
  const planBRouteQuery = useRouteMinutesQuery(
    departmentId,
    [routeValues.origin, altPlaceValue ?? { freeText: "" }].map(destinationValueToPoint),
    anchorSyncActive && values.fallback === "alternative" && hasDestination(altPlaceValue),
  );
  // REQ §13.113: the request day's rush-hour windows stretch the "arrive by" / "leave there at" conversions.
  const rushSettings = settingsQuery.data;
  const rushWindows = useMemo(() => rushWindowsForDay(rushSettings, day), [rushSettings, day]);
  // Unknown travel = 60 minutes (REQ §13.109), also when the preview call failed. REQ item 249 (c): every drive
  // estimate is longer by the department's travel margin (then rush hours stretch it).
  const travelMargin = travelMarginOf(rushSettings);
  const marginOf = (minutes: number | null) => (minutes == null ? null : withMargin(minutes, travelMargin));
  const outMinutes = marginOf(outRouteQuery.data ?? (outRouteQuery.isError ? DEFAULT_HOP_MINUTES : null));
  const returnMinutes = marginOf(returnRouteQuery.data ?? (returnRouteQuery.isError ? DEFAULT_HOP_MINUTES : null));
  const planBMinutes = marginOf(planBRouteQuery.data ?? (planBRouteQuery.isError ? DEFAULT_HOP_MINUTES : null));
  // Only a known drive warns (a failed preview's 60-minute guess does not).
  const tooShortAsk = tooShortAskWanted
    ? roundTripTooShort({ tripType, departTime: values.departTime, returnTime: values.returnTime, outMinutes: outRouteQuery.data ?? null, returnMinutes: returnRouteQuery.data ?? null })
    : null;
  const tooShortDrive = durationCheckWanted ? tooShortAsk : null;

  // Keeps `departTime`/`returnTime` (what is submitted) equal to the car times implied by the
  // typed anchors; a multi-day request has no anchors (its legs share one payload).
  const watchedDepartAnchor = values.departAnchor;
  const watchedArriveBy = values.arriveByTime;
  const watchedReturnAnchor = values.returnAnchor;
  const watchedLeaveDest = values.leaveDestTime;
  useEffect(() => {
    if (!anchorSyncActive) return;
    const current = form.getValues();
    if (isMultiDay) {
      if (current.departAnchor !== "leave") {
        const patch = switchOutAnchor(current, "leave");
        form.setValue("departAnchor", patch.departAnchor);
        form.setValue("arriveByTime", patch.arriveByTime);
        form.setValue("departTime", patch.departTime);
      }
      if (current.returnAnchor !== "arrive") {
        const patch = switchReturnAnchor(current, "arrive");
        form.setValue("returnAnchor", patch.returnAnchor);
        form.setValue("leaveDestTime", patch.leaveDestTime);
        form.setValue("returnTime", patch.returnTime);
      }
      return;
    }
    const times = resolveCarTimes(current, { outMinutes, returnMinutes }, rushWindows);
    if (times.departTime !== current.departTime) form.setValue("departTime", times.departTime, { shouldDirty: true });
    if (times.returnTime !== current.returnTime) form.setValue("returnTime", times.returnTime, { shouldDirty: true });
  }, [anchorSyncActive, isMultiDay, outMinutes, returnMinutes, rushWindows, watchedDepartAnchor, watchedArriveBy, watchedReturnAnchor, watchedLeaveDest, form]);
  // REQ item 246: the route through the one timing rule. A stop's fixed hour may move a worked-out end of the
  // car's window (the departure under "arrive by", the return under "leave there at"), never a typed one.
  // PF1: the hop preview is fetched only when a stop has a fixed hour (the stops sheet asks while it is open).
  const anyStopFixed = Object.values(values.stopHours ?? {}).some((h) => !!h?.anchor);
  const stopTiming = useStopSchedule(form, needsReturn, !isMultiDay && anyStopFixed);
  const stopSchedule = stopTiming.schedule;
  const stopRoute = stopTiming.values;
  useEffect(() => {
    if (!anchorSyncActive || isMultiDay) return;
    const current = form.getValues();
    // The anchors alone (same as the sync above), then widened for the stops' fixed hours; removing such an
    // hour therefore brings the anchor-derived time back.
    const base = resolveCarTimes(current, { outMinutes, returnMinutes }, rushWindows);
    let departTime = base.departTime;
    let returnTime = base.returnTime;
    if (stopSchedule && stopRoute && hasFixedStopHours(stopRoute)) {
      const first = stopSchedule.points[0];
      const last = stopSchedule.points[stopSchedule.points.length - 1];
      if (first && current.departAnchor === "arrive" && departTime && floorToQuarter(first.leave) < timeToMinutes(departTime)) {
        departTime = clampedTime(floorToQuarter(first.leave));
      }
      if (last && needsReturn && current.returnAnchor === "leave" && returnTime && ceilToQuarter(last.arrive) > timeToMinutes(returnTime)) {
        returnTime = clampedTime(ceilToQuarter(last.arrive));
      }
    }
    if (departTime !== current.departTime) form.setValue("departTime", departTime, { shouldDirty: true });
    if (returnTime !== current.returnTime) form.setValue("returnTime", returnTime, { shouldDirty: true });
  }, [anchorSyncActive, stopSchedule, stopRoute, isMultiDay, needsReturn, outMinutes, returnMinutes, rushWindows, form]);
  const guests = guestPassengerNames(values.guestNames ?? "");
  // The requester is always one adult; every selected member, named child aged eight or
  // older and guest name is another. Named children below eight use a child seat instead.
  const selectedChildren = (childrenQuery.data ?? []).filter((child) => values.children?.includes(child.id));
  const namedAdultCount = (values.includeMe === false ? 0 : 1) + (values.extraAdults ?? 0) + (values.companions?.length ?? 0) + selectedChildren.filter((child) => child.isAdultPassenger).length + guests.length;
  const selectedChildSeatCount = selectedChildren.filter((child) => !child.isAdultPassenger).length;
  // REQ §13.112 (d): unnamed child seats are on top of the named children (boosters are counted separately below).
  const namedChildCount = selectedChildSeatCount + (values.legacyChildSeats ?? 0);
  // R11U5: the origin place is never offered as destination, stop or plan-B place.
  const originPresetId = values.origin && "presetId" in values.origin ? values.origin.presetId : undefined;
  const destinationsWithoutOrigin = (destinationsQuery.data ?? []).filter((d) => d.id !== originPresetId);
  const sharedPreferredCars = (carsQuery.data ?? []).filter((car) => car.type === "shared" && car.status === "active");
  // REQ §13.128: my own active private cars are choosable for a round trip (also when "אני" is out and
  // the borrower drives it), never in ask-to-join. The server places the request straight on that car.
  // REQ §13.206: a one-way trip too (the car is left at the destination); never a drop-off.
  const myPrivateCars = (myPrivateCarsQuery.data ?? []).filter((car) => car.status === "active");
  // PE1: other private cars I may use - by their own name (they are not "mine")
  const usablePrivateCars = (carsQuery.data ?? []).filter((car) => car.type === "temporary" && car.status === "active"
    && !myPrivateCars.some((own) => own.id === car.id) && mayUseCar(car, profileQuery.data?.id, privateCarUsers));
  const offerPrivateCars = (tripType === "round_trip" || tripType === "one_way") && !quickContext;
  const preferredCars = offerPrivateCars
    ? [
        ...sharedPreferredCars,
        ...myPrivateCars.map((car) => ({ id: car.id, name: tv("request.myPrivateCar", { name: car.name }), isPrivate: true })),
        ...usablePrivateCars.map((car) => ({ id: car.id, name: car.name, isPrivate: true })),
      ]
    : sharedPreferredCars;
  const preferredCarId = values.preferredCarId ?? "";
  useEffect(() => {
    // The private car only applies to a round trip or a one-way trip: clear it on a drop-off.
    if (!offerPrivateCars && preferredCarId && [...myPrivateCars, ...usablePrivateCars].some((car) => car.id === preferredCarId)) {
      form.setValue("preferredCarId", "", { shouldDirty: true });
      form.setValue("preferSpecificCar", false, { shouldDirty: true });
    }
  }, [offerPrivateCars, preferredCarId, myPrivateCars, usablePrivateCars, form]);

  const seatFitWarning = useMemo(() => {
    if (!carsQuery.data || !seatConfigsQuery.data) return false;
    const passengers = {
      adults: namedAdultCount,
      childSeats: namedChildCount,
      boosters: values.boosters ?? 0,
    };
    const cars: SolverCar[] = carsQuery.data
      .filter((c) => c.status === "active")
      .map((c) => ({
        id: c.id,
        name: c.name,
        type: c.type,
        seatConfigs: (seatConfigsQuery.data ?? [])
          .filter((sc) => sc.car_id === c.id)
          .map((sc) => ({ adults: sc.adults, childSeats: sc.child_seats, boosters: sc.boosters })),
        features: c.features,
        luggageCapacity: c.features.includes("large_trunk") ? 1 : 0,
        maintenance: [],
      }));
    return cars.length > 0 && !cars.some((c) => fits(c, passengers));
  }, [carsQuery.data, seatConfigsQuery.data, namedAdultCount, namedChildCount, values.boosters]);

  const editedCarId = mode === "edit" && initial ? (myRequestsQuery.data ?? []).find((r) => r.id === initial.id)?.ride?.carId ?? null : null;
  const duplicate = useMemo(() => {
    if (!values.departTime && !values.returnTime) return null;
    // REQ §13.112 (c): a window request overlaps whatever its earliest block overlaps (the member's own other requests).
    const windowTimes = windowModeActive({ timeMode: values.timeMode, tripType: values.tripType, tripShape, day, returnDay: values.returnDay }) ? windowCarTimes({ windowHours: values.windowHours, windowStart: values.windowStart, windowEnd: values.windowEnd }) : null;
    // A malformed day/time gives no overlap hint instead of an `Invalid Date` crash (Safari, 2026-10-13).
    const isoAt = (time: string, on: string = day) => {
      const ms = toInstantMs(on, time);
      return Number.isNaN(ms) ? null : new Date(ms).toISOString();
    };
    const departAt = windowTimes
      ? isoAt(windowTimes.departTime)
      : tripShape !== "one_way_from" && values.departTime ? isoAt(values.departTime) : null;
    const returnAt = windowTimes
      ? isoAt(windowTimes.returnTime)
      : tripShape !== "one_way_to" && values.returnTime
        // MD1 (owner 2026-11-14): a multi-day ride overlaps whatever falls anywhere up to its return day.
        ? isoAt(values.returnTime, isMultiDay ? returnDayValue : day)
        : null;
    // REQ §13.127: overlaps are the requester's own (a ride I filed for someone else is not mine).
    // R13B4: editing a multi-day request never overlaps its own days (they are replaced on save).
    const candidates = (myRequestsQuery.data ?? []).filter(
      (r) => r.departmentId === departmentId && !["withdrawn", "cancelled", "denied", "external"].includes(r.status)
        && !(initial?.seriesId && r.seriesId === initial.seriesId)
        // MD1: a multi-day edit asks about the edited ride's own car in the replace question (`SeriesCarTakenDialog`), never twice.
        && !(isMultiDay && editedCarId && r.ride?.carId === editedCarId),
    );
    // REQ item 297: my own request first; else one that names me as a rider, whoever filed it (only for a ride of my own).
    return findOverlappingRequest({ departAt, returnAt }, candidates.filter((r) => r.requesterId === overlapRequesterId), initial?.id)
      ?? (overlapRequesterId && overlapRequesterId === viewerId
        ? findOverlappingRequest({ departAt, returnAt }, candidates.filter((r) => r.requesterId !== viewerId && (r.companionIds ?? []).includes(viewerId)), initial?.id)
        : null);
  }, [day, tripShape, values.departTime, values.returnTime, values.timeMode, values.tripType, values.returnDay, values.windowHours, values.windowStart, values.windowEnd, myRequestsQuery.data, departmentId, initial, overlapRequesterId, viewerId, isMultiDay, returnDayValue, editedCarId]);

  // Quick-variant-only: free-window pre-validation (server RPC remains the sole authority).
  const departTimeSafe = values.departTime || "08:00";
  const returnTimeSafe = values.returnTime || "12:00";
  const primaryTime = tripShape === "one_way_from" ? (values.returnTime ?? "") : (values.departTime ?? "");
  const selectedMs = toInstantMs(day, tripShape === "one_way_from" ? returnTimeSafe : departTimeSafe);
  const roundTripEndMs = toInstantMs(isMultiDay ? returnDayValue : day, returnTimeSafe);
  const destinationId = values.destination && "presetId" in values.destination ? values.destination.presetId : undefined;
  const travelMinutes = destinationsQuery.data?.find((d) => d.id === destinationId)?.travel_minutes ?? DEFAULT_HOP_MINUTES;
  const dwellMinutes = effectiveWeekSettings(settingsQuery.data, weekRowQuery.data).chauffeurDwellMinutes;
  const { startMs, endMs } = quickContext
    ? quickVehicleWindow(tripShape, selectedMs, roundTripEndMs, travelMinutes, dwellMinutes)
    : { startMs: 0, endMs: 0 };
  const quickCarId = values.preferredCarId || "";
  const quickCar = quickContext?.cars.find((c) => c.id === quickCarId) ?? null;
  // REQ item 265: the free windows cover the tapped day only, so for a multi-day ride the server decides and says.
  const carIsFree = !quickContext || isMultiDay || isSlotFree(quickContext.freeWindows, quickCarId, startMs, endMs);
  const isAway =
    !!quickContext &&
    !carIsFree &&
    (quickContext.awayWindows ?? []).some(
      (w) =>
        w.carId === quickCarId &&
        startMs < (w.awayUntil ? Date.parse(w.awayUntil) : Infinity) &&
        Date.parse(w.awayFrom) < endMs,
    );
  const otherFreeCar =
    quickContext && !carIsFree ? quickContext.cars.find((c) => c.id !== quickCarId && isSlotFree(quickContext.freeWindows, c.id, startMs, endMs)) : undefined;
  // Owner 2026-12-04: earlier hours of today are fine (the server refuses only an earlier day, ED1).
  const isPast = !!quickContext && day < dateKey(quickContext.now);
  const outsideDay = !!quickContext && (startMs < toInstantMs(day, "00:00") || endMs > toInstantMs(isMultiDay ? returnDayValue : day, "23:59"));
  const invalidTime = !!quickContext && (endMs <= startMs || outsideDay);

  // R9U7/R9F1: a child on a new request suggests the childcare ride type while the member has not picked one.
  const rideTypeTouched = !!form.formState.dirtyFields.rideTypeId;
  function onChildAdded() {
    const childcareId = shouldSuggestChildcare({
      rideTypes: rideTypesQuery.data ?? [],
      currentRideTypeId: form.getValues("rideTypeId"),
      touched: rideTypeTouched,
      isNew: mode === "new",
    });
    if (childcareId) form.setValue("rideTypeId", childcareId, { shouldValidate: true });
  }

  const [submitError, setSubmitError] = useState<string | null>(null);
  // >7-day multi-day span (REQ §13.77, UX_FLOWS.md §3.4): holds the just-validated form
  // values while the "לשמור רכב ליותר משבוע?" confirmation is open; `performSubmit` runs
  // either straight from `onSubmit` (span ≤ 7 days) or from the dialog's own confirm.
  const [pendingSeriesSubmit, setPendingSeriesSubmit] = useState<RequestFormValues | null>(null);
  // REQ §13.101 g (QM7): the form values held while "overlaps one of your own rides" is asked.
  const [pendingOverlapSubmit, setPendingOverlapSubmit] = useState<RequestFormValues | null>(null);
  // REQ §13.127 (a): the values held while "the ride will be created in <name>'s name" is confirmed (everyone, Sadranim included).
  const [pendingOnBehalf, setPendingOnBehalf] = useState<RequestFormValues | null>(null);
  // REQ §13.101 f (QM5): the edit the server wants confirmed (release to the waiting list).
  // R2M4: named children already on another member's overlapping request — warn, allow anyway.
  const [pendingChildOverlap, setPendingChildOverlap] = useState<{ values: RequestFormValues; rows: ChildOverlapRow[] } | null>(null);
  const [pendingTooShort, setPendingTooShort] = useState<{ values: RequestFormValues; minutes: number } | null>(null);
  // R2B20 / REQ §102 f: an open-week edit the probe says would lose the member's current car.
  const [pendingLose, setPendingLose] = useState<{ values: RequestFormValues; names: string[] } | null>(null);
  const [pendingRelease, setPendingRelease] = useState<{ values: RequestFormValues; names: string[] } | null>(null);
  const [pendingOffRoute, setPendingOffRoute] = useState<{ values: RequestFormValues; riders: RiderOffRoute[] } | null>(null);
  // OW1 (REQ §13.210): a change to one way would leave the booked car at the destination — ask, then resubmit.
  const [pendingCarAway, setPendingCarAway] = useState<{ values: RequestFormValues; carName: string; nextRide: boolean } | null>(null);
  const [pendingCarChoice, setPendingCarChoice] = useState<(CarTakenChoice & { values: RequestFormValues; departAt: string; returnAt: string | null }) | null>(null);
  // R20 Q2 redo: the shared ride's guests the edit no longer fits, asked one at a time, then sent once with every answer.
  const [pendingHostGuests, setPendingHostGuests] = useState<{ values: RequestFormValues; options: SubmitOptions; guests: HostGuestQuestion[] } | null>(null);
  // REQ §13.158: the edit was refused (no car at the new hours) — nothing changed, the member stays on the form.
  const [pendingCarTaken, setPendingCarTaken] = useState<{ values: RequestFormValues; options: SubmitOptions; question: SeriesCarTakenQuestion } | null>(null);
  const [editRefused, setEditRefused] = useState<{ reason: "discussion" | "no_car" | "riders"; groupId: string | null; rideReturnAt?: string | null;
    values?: RequestFormValues; options?: SubmitOptions } | null>(null);
  // F4 (docs/TODO.md, owner A8-A10): a `waitlisted` outcome with nearby joinable rides holds off
  // the normal onDone/navigate — `afterJoinableDialog` runs it once the member picks "ask to
  // join" or "stay on the waiting list". State (not a ref): it's only ever set from an event
  // handler and read from another, never during render.
  const [joinableRides, setJoinableRides] = useState<JoinableRideRow[] | null>(null);
  // REQ §13.157: an open discussion this request could join (`group_offer`), asked after submitting.
  const [groupOffer, setGroupOffer] = useState<{ requestId: string; groupId: string; proceed: () => void } | null>(null);
  const waitlistGroupsQuery = useWaitlistGroupsQuery(departmentId, joinGroupId || groupOffer || editRefused?.groupId ? weekStart : undefined);
  const groupHoldsQuery = useWaitlistGroupHoldsQuery(departmentId, weekStart, !!joinGroupId);
  const joinDiscussionMutation = useJoinWaitlistDiscussionMutation(departmentId, weekStart);
  const joinGroup = joinGroupId ? (waitlistGroupsQuery.data ?? []).find((group) => group.id === joinGroupId) ?? null : null;
  const joinWindow = joinGroupId ? groupJoinWindow(joinGroupId, groupHoldsQuery.data ?? []) : null;
  const offeredGroup = groupOffer ? (waitlistGroupsQuery.data ?? []).find((group) => group.id === groupOffer.groupId) ?? null : null;
  const refusingGroup = editRefused?.groupId ? (waitlistGroupsQuery.data ?? []).find((group) => group.id === editRefused.groupId) ?? null : null;
  const [afterJoinableDialog, setAfterJoinableDialog] = useState<() => void>(() => () => {});
  // The just-filed (now waitlisted) request's own people, captured at submit time so
  // "הצטרפות לנסיעה" can add them straight onto the chosen ride (item 4, REQ §13.85) without
  // re-deriving them from form state a second time later.
  const [joinRequestContext, setJoinRequestContext] = useState<{ requestId: string } | null>(null);

  /** REQ item 258 (f): tell the conversation what was finally sent (once) and how it differs from what was understood. */
  function reportAskDone(sent: RequestFormValues, requestId: string | null | undefined) {
    if (!askPrefill || askReportedRef.current) return;
    askReportedRef.current = true;
    const understood = askUnderstoodRef.current ?? askPrefill.apply(sent).understood;
    void finishAskConversation(askPrefill.conversationId, "done", {
      requestId: requestId ?? undefined, sent: sentSnapshot(sent), diff: formDiff(understood, sent),
    }).catch(() => { /* the record is best effort; the request itself was saved */ });
  }

  /** Same gate as `isMultiDay` above, so the hint and the filed request never disagree (B1). */
  function isSeriesSubmit(formValues: RequestFormValues): boolean {
    return isSeriesSubmission({ pickerShown: showReturnDayPicker, pickerOpen: returnAnotherDay, day: formValues.day, returnDay: formValues.returnDay });
  }

  /**
   * R25B1 c (owner 2026-12-03, production 3.12): the ride is already saved when its people are set - a failure there
   * never reads as "the request failed" (that made a member file it twice more). The save goes on; one warning says
   * the people were not added and where to add them; the failure is logged for us.
   */
  async function savePeopleAfterSave(calls: readonly Promise<unknown>[]): Promise<void> {
    const failed = (await Promise.allSettled(calls)).filter((outcome): outcome is PromiseRejectedResult => outcome.status === "rejected");
    if (failed.length === 0) return;
    reportClientError(errorToReport(failed[0]?.reason, "request_form:people_after_save"));
    toast.warning(t("request.peopleNotSaved"));
  }

  /** R11B1: an edit that changes nothing is a no-op — no server call, no dialog. */
  function finishUnchanged() {
    toast(t("request.noChanges"));
    if (onDone) onDone(null, form.getValues("day"));
    else navigate(paths.my());
  }

  function onSubmit(formValues: RequestFormValues) {
    // REQ §13.127 (a): always confirm a ride filed for someone else — Sadranim too.
    if (whoOf(formValues).requesterId) {
      setPendingOnBehalf(formValues);
      return Promise.resolve();
    }
    return submitChecked(formValues);
  }

  async function submitChecked(formValues: RequestFormValues) {
    // R21B7: "back" on a late question and saving the same values again keeps the plain yes answers already given
    // (overlap, lose the car, release, a child's other ride); questions with a choice are asked again.
    const signature = JSON.stringify([initial?.id ?? null, formValues]);
    const sameValues = saveSignatureRef.current === signature;
    saveSignatureRef.current = signature;
    const previous = saveOptionsRef.current;
    saveOptionsRef.current = sameValues
      ? { confirmLose: previous.confirmLose, confirmRelease: previous.confirmRelease, ignoreChildOverlap: previous.ignoreChildOverlap, ignoreTooShort: previous.ignoreTooShort, ridersOffRouteOk: previous.ridersOffRouteOk }
      : {};
    if (!sameValues) overlapConfirmedRef.current = false;
    freedAskedRef.current = false;
    freedKeepRef.current = false;
    if (joinGroup && joinWindow) {
      const times = buildPayload(formValues, {});
      if (!fitsJoinWindow(times.depart_at, times.return_at, joinGroup, joinWindow)) {
        toast.error(tv("waitlist.formOutsideHours", { from: formatTime(new Date(joinWindow.from)), until: formatTime(new Date(joinWindow.until)) }));
        return;
      }
    }
    if (mode === "edit" && isUnchangedEdit(formValues, baselineSignature, { anchorSync: anchorSyncActive })) {
      finishUnchanged();
      return;
    }
    if (duplicate && !waitlist && !overlapConfirmedRef.current) {
      // The server may know better than the client check (`unchanged: true` on its probe): then there is nothing to ask.
      if (mode === "edit" && !isSeriesSubmit(formValues) && !seriesEdit) {
        try {
          const probe = await probeSubmitRequest(buildPayload(formValues, {}));
          if (probe?.unchanged && !peopleDiffer(formValues)) {
            finishUnchanged();
            return;
          }
        } catch { /* advisory only */ }
      }
      setPendingOverlapSubmit(formValues);
      return;
    }
    continueSubmit(formValues);
  }

  function continueSubmit(formValues: RequestFormValues) {
    const returnDay = formValues.returnDay;
    const multiDay = isSeriesSubmit(formValues);
    if (multiDay && seriesSpanDays(formValues.day, returnDay!) > 7) {
      setPendingSeriesSubmit(formValues);
      return;
    }
    void performSubmit(formValues);
  }

  /** The `submit_request` payload of validated form values (also used by the unchanged probe). */
  function buildPayload(formValues: RequestFormValues, options: SubmitOptions) {
    const isSeriesRequest = isSeriesSubmit(formValues);
    const guestNamesList = guestPassengerNames(formValues.guestNames);
    // REQ §13.93: only a הקפצה without a pickup books the quick missing-driver ride; a
    // הלוך בלבד leaves the car at the destination and goes through normal placement.
    const isOneWayDropOff = formValues.tripType === "drop_off" && formValues.tripShape !== "round_trip";
    // Seat counts exclude the *selected* children on purpose — `set_request_children()` (called
    // right after) adds them, re-classified by birth year, and subtracts the children the
    // request had before; see `payloadSeatCounts` for the contract and the double-count bug.
    const previousChildIds = new Set(mode === "edit" ? (requestChildrenQuery.data ?? []) : []);
    const seatCounts = payloadSeatCounts({
      companionsCount: whoOf(formValues).companions.length,
      guestsCount: guestNamesList.length,
      legacyChildSeats: formValues.legacyChildSeats,
      extraAdults: formValues.extraAdults,
      previousChildren: (childrenQuery.data ?? []).filter((child) => previousChildIds.has(child.id)),
    });
    return {
      ...toSubmitRequestPayload(
        { ...formValues, adults: seatCounts.adults, childSeats: seatCounts.childSeats },
        {
          requestId: initial?.id,
          expectedVersion: initial?.version,
          requesterId: whoOf(formValues).requesterId ?? undefined,
          guestPassengerNames: guestNamesList,
          reserveMissingDriver: variant === "quick" && isOneWayDropOff ? true : undefined,
          layout,
          isSeries: isSeriesRequest,
          planB: variant === "weekly" && !isReservation,
          // R11B2: a flexibility the member did not touch keeps its exact stored value (a window's slack is not a form value).
          storedFlex: mode === "edit" && initial
            ? { departEarly: initial.flexDepartEarly, departLate: initial.flexDepartLate, returnEarly: initial.flexReturnEarly, returnLate: initial.flexReturnLate }
            : undefined,
        },
      ),
      ...(waitlist ? { waitlist: true } : {}),
      ...(options.confirmRelease ? { confirm_release: true } : {}),
      ...(options.allowCarAway ? { allow_car_away: true } : {}),
      ...(options.allowOtherCar ? { allow_other_car: true } : {}),
      ...(options.rideReturn ? { guest_ride_return: true } : {}),
      ...(options.ridersOffRouteOk ? { riders_off_route_ok: true } : {}),
      // PR3 "attach": the hours cut to the ride in the way, with the short gap the member just chose
      ...(options.attach ? { ...(options.attach.departAt ? { depart_at: options.attach.departAt } : {}), ...(options.attach.returnAt ? { return_at: options.attach.returnAt } : {}), allow_short_turnaround: true } : {}),
      ...(options.hostGuests ? { host_guests: options.hostGuests } : {}),
      ...(options.returnEarlier ? { return_earlier: true } : {}),
      ...(options.replaceRideId ? { replace_ride_id: options.replaceRideId, ...(options.keepLaterEnd ? { keep_later_end: true } : {}) } : {}),
      // REQ §13.211: a new request asks before waiting for the Sadran when a car is free but would stay at the destination.
      ...(mode === "new" && !isSeriesRequest && !options.carAwayDeclined ? { car_away_ask: true } : {}),
      // Owner 2026-10-11: "keep both" was answered — not left for the Sadran as a duplicate.
      ...(overlapConfirmedRef.current ? { overlap_confirmed: true } : {}),
      // REQ §13.111 (a): a quick / car-now request is placed right away - the server asks before using a car with no large trunk.
      ...(variant === "quick" || variant === "carNow" ? { ask_small_trunk: true } : {}),
      // Only a *new* request can link to an existing template on creation (`submit_request`'s
      // insert branch is the only place it reads `template_id`); an edit's own template link,
      // if any, is managed separately below via save/stop, never touched by this payload.
      ...(mode === "new" && templateSuggestion ? { template_id: templateSuggestion.templateId } : {}),
      // DP1-5: an edit that takes a companion off lowers `adults` in this save, so the companion must leave in the same
      // save (the server checks names ≤ seats at commit). Only those staying are sent here; newly named ones are added by
      // `set_request_companions` right after, which tells them.
      ...(mode === "edit" && companionsQuery.data
        ? { companion_ids: companionsQuery.data.filter((id) => whoOf(formValues).companions.includes(id)) }
        : {}),
    };
  }

  /** Edit mode compares with what the request already has; a new request only needs the call when somebody is named. */
  function companionsChanged(ids: readonly string[]): boolean {
    if (mode !== "edit") return ids.length > 0;
    const before = companionsQuery.data;
    return !before || before.length !== ids.length || !ids.every((id) => before.includes(id));
  }
  /**
   * The server's `unchanged` sees only the request row; companions and named children are saved by their own RPCs
   * afterwards, and a named child is not in the payload's seat counts — so adding one (or swapping a companion) is a
   * change the server cannot see (owner 2026-11-09: a child could not be added to a ride).
   */
  function peopleDiffer(values: RequestFormValues): boolean {
    if (mode !== "edit") return false;
    const before = requestChildrenQuery.data;
    const kids = values.children;
    const childrenDiffer = !before || before.length !== kids.length || !kids.every((id) => before.includes(id));
    return childrenDiffer || companionsChanged(whoOf(values).companions);
  }
  /** `set_request_children` also re-adds the children's seats, which the payload's counts leave out — so any named child needs it. */
  function childrenChanged(ids: readonly string[]): boolean {
    if (ids.length > 0) return true;
    return mode === "edit" && (requestChildrenQuery.data?.length ?? 1) > 0;
  }

  /**
   * The one cache refresh after a submit and its follow-up calls. Leaving the form (navigate) only marks the
   * queries stale — the next screen's mount refetches them — so the still-mounted form does not reload its own
   * catalogs; an overlay that stays on its page (`onDone`) refetches the active ones.
   */
  function refreshAfterSubmit(
    payload: { department_id: string; week_start: string },
    requestId: string | null,
    options: { peopleChanged?: boolean; templateChanged?: boolean; broad?: boolean } = {},
  ) {
    const refetchType = onDone ? "active" : "none";
    invalidateSubmittedRequest(queryClient, session?.user.id, { departmentId: payload.department_id, weekStart: payload.week_start, requestId }, { ...options, refetchType });
  }

  // REQ §13.169 (c): every call of one save is marked as the request form's, so the riders get one notice of it.
  function performSubmit(formValues: RequestFormValues, answer: SubmitOptions = {}) {
    // R21B7: an answer joins the ones already given in this save (a later question never drops an earlier answer).
    const options = { ...saveOptionsRef.current, ...answer };
    saveOptionsRef.current = options;
    // REQ item 237: once "לשמור בלי להעביר את הרכב" is chosen, the rest of the save's calls carry the keep header.
    return asRequestFormSave(() => withFreedCarChoice(() => freedKeepRef.current, () => performSubmitCalls(formValues, options)));
  }

  async function performSubmitCalls(formValues: RequestFormValues, options: SubmitOptions = {}) {
    if (quickContext && (isPast || invalidTime)) return;
    setSubmitError(null);
    // Editing a multi-day request always replaces the whole series, even when it shrinks to one day (REQ §13.142).
    const isSeriesRequest = isSeriesSubmit(formValues) || seriesEdit;
    const payload = { ...buildPayload(formValues, options), ...(seriesEdit && initial?.seriesId ? { series_id: initial.seriesId } : {}) };

    // The request this template link/unlink applies to, resolved once so both the "on" and
    // "off" branches below agree: an edit keeps its own row's template, a prefilled new
    // request inherits the suggestion's.
    const existingTemplateId = mode === "edit" ? (initial?.templateId ?? undefined) : templateSuggestion?.templateId;
    let submittedWeek = false;

    // REQ §13.154 (a): a reservation is saved as a dated saved request — no probes, overlaps or follow-up calls; the
    // named people go with it (a reservation has no request to set them on).
    if (isReservation) {
      const reservationPayload: Record<string, unknown> = { ...payload };
      delete reservationPayload.template_id;
      try {
        await saveReservationMutation.mutateAsync({
          payload: reservationPayload,
          companionIds: whoOf(formValues).companions,
          childIds: formValues.children,
          reservationId: reservation?.id,
        });
        toast.success(he.planning.saved);
        if (onDone) onDone(null, form.getValues("day"));
        else navigate(paths.plan(departmentId));
      } catch {
        setSubmitError(t("request.submitError"));
      }
      return;
    }

    // R22B12 (owner 2026-11-22): a round trip shorter than its drive there and back asks before it is saved
    if (!options.ignoreTooShort && tooShortAsk != null) {
      setPendingTooShort({ values: formValues, minutes: tooShortAsk });
      return;
    }

    try {
      // R2M4: warn (never block) when a named child is on someone else's overlapping request.
      const childNames = (childrenQuery.data ?? []).filter((c) => formValues.children.includes(c.id)).map((c) => c.name);
      const anchor = payload.depart_at ?? payload.return_at;
      if (!options.ignoreChildOverlap && childNames.length > 0 && anchor) {
        try {
          const rows = await fetchChildRequestOverlaps({
            departmentId,
            childNames,
            departAt: payload.depart_at ?? anchor,
            returnAt: payload.return_at ?? anchor,
            excludeRequestId: initial?.id,
          });
          if (rows.length > 0) {
            setPendingChildOverlap({ values: formValues, rows });
            return;
          }
        } catch { /* advisory only */ }
      }
      // R2B20: an edit of an assigned request in an open week may drop its car — probe first.
      if (!isSeriesRequest && !options.confirmLose && !options.confirmRelease && !waitlist && mode === "edit" && initial?.status === "assigned") {
        try {
          const probe = await probeSubmitRequest(payload);
          if (probe?.unchanged && !peopleDiffer(formValues)) {
            finishUnchanged();
            return;
          }
          if (probe?.would_lose_booking) {
            setPendingLose({ values: formValues, names: affectedNames(probe) });
            return;
          }
        } catch { /* advisory only */ }
      }
      if (isSeriesRequest) {
        // Multi-day request (REQ §13.77): `submit_series_request` returns one `request_id`
        // per calendar day of the span — passengers/children apply to every leg so they show
        // on each day's ride, not just the first.
        // MD1 + FC1: a booked one-day ride made multi-day may free hours for someone waiting — ask first.
        if (mode === "edit" && !seriesEdit && initial?.id && !freedAskedRef.current && (initial.status === "assigned" || initial.status === "merged")) {
          const go = await freedGate.ask({ action: "submit_series_request", args: { payload: { ...payload, short_turnaround_ask: true, overlap_confirmed: true } } });
          if (!go) return;
          freedAskedRef.current = true;
          freedKeepRef.current = go === "keep";
        }
        const raw = await submitSeriesMutation.mutateAsync(payload);
        const seriesResult = raw as unknown as SubmitSeriesRequestResult | null;
        // MD1: the car is taken on a later day — ask (return earlier / replace my own ride / cancel the change).
        const carTaken = seriesCarTaken(raw as unknown as SubmitRequestResult | null);
        if (carTaken) {
          setPendingCarTaken({
            values: formValues,
            options,
            question: { ...carTaken, requestedReturn: payload.return_at ?? carTaken.latestReturn ?? carTaken.blocker.ends_at, editorIsRequester: !editingOthersRequest },
          });
          return;
        }
        // REQ §13.158: an edit never costs the car — a refused one changed nothing.
        const seriesRefusal = editRefusal(raw as unknown as SubmitRequestResult | null);
        if (seriesRefusal) {
          setEditRefused(seriesRefusal);
          return;
        }
        const seriesRelease = releaseConfirmation(raw as unknown as SubmitRequestResult | null);
        if (seriesRelease) {
          setPendingRelease({ values: formValues, ...seriesRelease });
          return;
        }
        // All legs and both calls in parallel; a brand-new series with nobody named has nothing to set.
        submittedWeek = true;
        reportAskDone(formValues, seriesResult?.request_ids?.[0]);
        // R25B1 (production 3.12): filed for someone else, the requester is out of the companion list (whoOf), as on one day
        const seriesCompanions = whoOf(formValues).companions;
        const seriesPeople = seriesEdit || seriesCompanions.length > 0 || formValues.children.length > 0;
        if (seriesPeople) {
          await savePeopleAfterSave((seriesResult?.request_ids ?? []).flatMap((requestId) => [
            setCompanionsMutation.mutateAsync({ requestId, profileIds: seriesCompanions }),
            setChildrenMutation.mutateAsync({ requestId, childIds: formValues.children }),
          ]));
        }
        refreshAfterSubmit(payload, null, { broad: true });
        if ("freeText" in formValues.destination && formValues.destination.freeText.trim()) {
          suggestDestinationMutation.mutate({ name: formValues.destination.freeText.trim() });
        }
        const tappedCar = quickContext
          ? { preferredCarId: formValues.preferredCarId, carName: (id: string | null | undefined) => quickContext.cars.find((c) => c.id === id)?.name ?? "" }
          : undefined;
        if (!toastSeriesSubmitOutcome(seriesResult, tappedCar)) toast.success(t(seriesEdit ? "request.submitSaved" : "request.submitSent"));
        if (onDone) onDone(null, form.getValues("day"));
        else navigate(paths.my());
        return;
      }

      // FC1 (REQ item 231): a published edit that frees the car for someone waiting asks first ("הרכב יתפנה לאחרים");
      // asked once per save, not again on the release / overlap questions that may follow. R21B7: the preview answers
      // the overlap question with yes (the save asks it right after), else it would show nothing and never ask.
      if (mode === "edit" && initial?.id && !freedAskedRef.current && (initial.status === "assigned" || initial.status === "merged")) {
        const go = await freedGate.ask({ action: "submit_request", args: { payload: { ...payload, short_turnaround_ask: true, overlap_confirmed: true } } });
        if (!go) return;
        freedAskedRef.current = true;
        freedKeepRef.current = go === "keep";
      }
      const raw = await submitMutation.mutateAsync(payload);
      const result = raw as unknown as SubmitRequestResult | null;
      const requestId = result?.request_id ?? initial?.id;
      // R21B7: the overlap question was answered yes inside that call - not asked again later in this save
      if (result?.overlap_confirmed) overlapConfirmedRef.current = true;

      // R11B1: the server found nothing to change — no release/overlap questions, no outcome toast.
      if (result?.unchanged && !peopleDiffer(formValues)) {
        finishUnchanged();
        return;
      }

      // REQ §13.158: no car takes the new hours — the edit is refused and the booking kept.
      const refusal = editRefusal(result);
      if (refusal) {
        setEditRefused({ ...refusal, values: formValues, options });
        return;
      }
      // REQ item 248 (owner 2026-11-17): people get on / off at a stop the edit removed - never dropped silently.
      const offRoute = ridersOffRouteConfirmation(result);
      if (offRoute) {
        setPendingOffRoute({ values: formValues, riders: offRoute });
        return;
      }
      // R20 Q2 redo (owner 2026-11-14): the new hours no longer fit a guest of the shared ride - ask about each guest.
      const hostGuests = hostGuestsConfirmation(result);
      if (hostGuests) {
        setPendingHostGuests({ values: formValues, options, guests: hostGuests });
        return;
      }
      // REQ §13.101 f: a car takes the new hours but the member's passengers lose their driver — ask, then resubmit
      // with `confirm_release`.
      // PR3 (owner 2026-11-15): the booked car is taken at the new hours - three ways on, never a silent car change.
      const carTaken = carTakenChoice(result);
      if (carTaken && payload.depart_at) {
        setPendingCarChoice({ values: formValues, departAt: payload.depart_at, returnAt: payload.return_at ?? null, ...carTaken });
        return;
      }
      const carAway = carStaysAwayConfirmation(result);
      if (carAway) {
        setPendingCarAway({ values: formValues, ...carAway });
        return;
      }
      const release = releaseConfirmation(result);
      if (release) {
        setPendingRelease({ values: formValues, ...release });
        return;
      }

      submittedWeek = true;
      reportAskDone(formValues, requestId);
      let peopleChanged = false;
      let templateChanged = false;
      if (requestId) {
        // Companions and children in parallel, and only when something is named or changed (a request with
        // nobody named would make two no-op round trips); the template reads both, so it comes after.
        const companionIds = whoOf(formValues).companions;
        const people: Promise<unknown>[] = [];
        if (companionsChanged(companionIds)) people.push(setCompanionsMutation.mutateAsync({ requestId, profileIds: companionIds }));
        if (childrenChanged(formValues.children)) people.push(setChildrenMutation.mutateAsync({ requestId, childIds: formValues.children }));
        peopleChanged = people.length > 0;
        await savePeopleAfterSave(people);

        // "Repeat weekly" (UX_FLOWS §3.3/§3.4, REQ §76): capture/refresh the template when the
        // switch is on, or stop a template this request was already linked to when it's off.
        // Errors here are non-fatal to the request itself — each mutation's own `onError`
        // already surfaced a toast — so the request submission outcome below is unaffected.
        try {
          // REQ §13.127 (a): a request filed for someone else — or edited by someone else — is never a repeating one.
          if (whoOf(formValues).requesterId || editingForOther) {
            // templates belong to the requester
          } else if (formValues.repeatWeekly) {
            templateChanged = true;
            await saveTemplateMutation.mutateAsync({ requestId, everyWeeks: formValues.repeatEveryWeeks ?? 1 });
            if (mode === "new") toast.success(t("request.repeatSaved"));
          } else if (existingTemplateId) {
            templateChanged = true;
            await stopTemplateMutation.mutateAsync(existingTemplateId);
          }
        } catch { /* already toasted by the mutation itself */ }
      }
      refreshAfterSubmit(payload, requestId ?? null, { peopleChanged, templateChanged });
      if ("freeText" in formValues.destination && formValues.destination.freeText.trim()) {
        suggestDestinationMutation.mutate({ name: formValues.destination.freeText.trim() });
      }

      if ((variant === "quick" || variant === "carNow") && quickContext) {
        queryClient.invalidateQueries({ queryKey: siddurKeys.boardRides(departmentId, weekStart) });
        queryClient.invalidateQueries({ queryKey: siddurKeys.carLocations(departmentId, weekStart) });
        // REQ item 265: a multi-day ride may reach into the next week.
        if (isSeriesRequest) queryClient.invalidateQueries({ queryKey: siddurKeys.all });
      }

      // One outcome toast for both variants (weekly and quick) — see `toastSubmitOutcome` for
      // why an ordinary weekly submission against an open/solving week stays silent. The quick
      // variant resolves car names against its own `quickContext.cars` (the exact free-window-
      // aware set the picker showed), not the plain `carsQuery` every variant also loads.
      const carLookup = quickContext?.cars ?? carsQuery.data ?? [];
      const outcomeToasted = toastSubmitOutcome(result, {
        carName: (id) => carLookup.find((c) => c.id === id)?.name ?? myPrivateCars.find((c) => c.id === id)?.name ?? "",
        preferredCarId: formValues.preferredCarId,
        previousCarId: editedCarId,
        tripType: formValues.tripType,
        departTime: formValues.departTime,
        returnTime: formValues.returnTime,
        onViewRequests: () => navigate(paths.my()),
        overlapNames: overlapNames(result?.overlaps, myRequestsQuery.data ?? []),
      });
      // R9M3: an open/solving-week submit has no server outcome to report — confirm it ourselves
      // (the quick/car-now sheets always get an outcome toast from a live-week result).
      if (!outcomeToasted && variant === "weekly") toast.success(t(mode === "edit" ? "request.submitSaved" : "request.submitSent"));

      const proceed = () => {
        if (onDone) onDone(result, form.getValues("day"));
        else navigate(paths.my());
      };

      // REQ §13.157: no car, but an open discussion on these hours — filed from its "הצטרפות לדיון" it joins at once,
      // otherwise the member chooses: join / stay on the waiting list / cancel.
      if (result?.group_offer && requestId) {
        if (result.group_offer === joinGroupId) {
          try {
            await joinDiscussionMutation.mutateAsync(requestId);
            toast.success(he.waitlist.joined);
          } catch (error) {
            showErrorToast(error);
          }
          proceed();
          return;
        }
        setGroupOffer({ requestId, groupId: result.group_offer, proceed });
        return;
      }

      // F4 (docs/TODO.md, owner A8-A10): a waitlisted outcome only ever happens against a
      // published/live week (try_auto_approve()/enter_waiting_list() already ran, same gate
      // `toastSubmitOutcome`'s `waitlisted` branch uses) — offer nearby joinable rides before
      // leaving the member to just wait. Best-effort: a failed lookup never blocks the normal
      // outcome.
      if (shouldOfferJoinableRides(result) && requestId) {
        try {
          const rides = await joinableRidesMutation.mutateAsync(requestId);
          if (rides.length > 0) {
            setAfterJoinableDialog(() => proceed);
            // DP1-1: the request itself joins (its requester and everyone named on it), never the person editing it
            setJoinRequestContext({ requestId });
            setJoinableRides(rides);
            return;
          }
        } catch { /* non-fatal — fall through to the normal outcome */ }
      }

      // REQ §13.203: no free car for my round trip — offer (only after talking to them) to ask the drivers in the way to
      // make room; the normal outcome continues when the dialog closes.
      if (shouldOfferJoinableRides(result) && requestId && formValues.tripType === "round_trip" && departmentId && weekStart) {
        afterMakeRoomRef.current = proceed;
        if (await makeRoom.startRequest({ departmentId, weekStart }, requestId)) return;
        afterMakeRoomRef.current = () => {};
      }

      proceed();
    } catch {
      // The request itself may already be filed (a follow-up call failed): show what is there.
      if (submittedWeek) refreshAfterSubmit(payload, null, { broad: true });
      setSubmitError(variant === "quick" || variant === "carNow" ? t("quickRequest.submitError") : t("request.submitError"));
    }
  }

  /** REQ §13.157: the answer to "יש דיון פתוח על השעות האלה" — join it, or cancel the just-filed request. */
  async function answerGroupOffer(answer: "join" | "cancel") {
    const offer = groupOffer;
    if (!offer) return;
    try {
      if (answer === "join") {
        await joinDiscussionMutation.mutateAsync(offer.requestId);
        toast.success(he.waitlist.joined);
      } else {
        const version = await fetchRequestVersion(offer.requestId);
        if (version != null) await withdrawMutation.mutateAsync({ requestId: offer.requestId, expectedVersion: version });
        toast.success(he.waitlist.offerCancelled);
      }
    } catch (error) {
      if (answer === "join") showErrorToast(error);
      return;
    }
    setGroupOffer(null);
    offer.proceed();
  }

  /** REQ §13.101 g (QM7): cancel the member's own overlapping request/ride, then submit. */
  async function cancelOverlapAndSubmit() {
    const values = pendingOverlapSubmit;
    if (!values || !duplicate) return;
    const action = overlapCancelAction(duplicate);
    try {
      if (action.kind === "cancelRide") {
        await cancelRideMutation.mutateAsync({ rideId: action.rideId, reason: "CANCELLED_BY_MEMBER", expectedVersion: action.expectedVersion });
      } else {
        await withdrawMutation.mutateAsync({ requestId: action.requestId, expectedVersion: action.expectedVersion });
      }
    } catch {
      return; // the mutation already toasted; keep the dialog open
    }
    setPendingOverlapSubmit(null);
    continueSubmit(values);
  }

  /**
   * "הצטרפות לנסיעה" (REQ §13.83; DP1-1b, owner 2026-11-26): merges the just-saved request itself into the chosen ride
   * (`join_ride_with_request`, under the merge's own checks) — its requester, companions, children and guests ride as that
   * request, which keeps its notes and history; it is never withdrawn, and the person editing it is never added. The ride's
   * current `version` is re-read right before the call (`fetchJoinableRides` carries none). A refusal toasts and keeps the
   * dialog open with the request untouched.
   */
  async function joinNow(rideId: string) {
    const context = joinRequestContext;
    if (!context) return;
    try {
      const ride = await fetchBoardRideById(rideId);
      if (!ride?.id || ride.version == null) throw new Error("ride_not_found");
      await joinRideMutation.mutateAsync({ requestId: context.requestId, rideId: ride.id, expectedVersion: ride.version });

      const joined = joinableRides?.find((r) => r.rideId === rideId);
      toast.success(tv("joinableRides.joined", { driver: joined ? joinableRideDriverLabel(joined) : "" }));
      setJoinableRides(null);
      setJoinRequestContext(null);
      afterJoinableDialog();
    } catch {
      /* the mutation already toasted its error — keep the dialog open; the request is untouched */
    }
  }

  // REQ item 258 (j): "שליחה" on the chat card — once everything the checks read has loaded, the filled form is
  // submitted exactly as the member's own tap would; it stays covered until it needs them (a missing field, one of
  // its own questions) or the send is over.
  const autoSubmit = !!askPrefill?.autoSubmit;
  const [autoSent, setAutoSent] = useState(false);
  const autoSentRef = useRef(false);
  const autoReady = autoSubmit && hasResetForEdit && !!values.rideTypeId && [
    destinationsQuery, rideTypesQuery, myRequestsQuery, settingsQuery, weekRowQuery, carsQuery, seatConfigsQuery, profileQuery,
  ].every((query) => !query.isLoading);
  useEffect(() => {
    if (!autoReady || autoSentRef.current) return;
    autoSentRef.current = true;
    void form.handleSubmit(onSubmit, onInvalid)().finally(() => setAutoSent(true));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [autoReady]);
  const autoCovered = autoSubmit && (!autoSent || submitMutation.isPending || submitSeriesMutation.isPending);

  const isLoading = destinationsQuery.isLoading || rideTypesQuery.isLoading || profileQuery.isLoading || !hasResetForEdit;

  if (isLoading) {
    return (
      <div className="space-y-3 p-4">
        <div className="h-11 animate-pulse rounded-md bg-muted" />
        <div className="h-11 animate-pulse rounded-md bg-muted" />
        <div className="h-11 animate-pulse rounded-md bg-muted" />
      </div>
    );
  }

  // R9U4: in the sentence layout the seat/overlap warnings live in the page under the sentence,
  // never in the sticky footer (where they covered stage-2 content).
  // R11U4: "edit it instead of opening a new request" is a new-request hint — never on the edit screen (the save asks instead).
  // REQ item 297: the overlapping request is someone else's and names me — there is nothing of mine to cancel.
  const namedOn = duplicate && viewerId && duplicate.requesterId !== viewerId && (duplicate.companionIds ?? []).includes(viewerId) ? duplicate : null;
  const duplicateTrip = duplicate ? overlapNames([{ request_id: duplicate.id, ride_id: null }], [duplicate])[0] ?? duplicate.destination : "";
  const duplicateHint = duplicate && mode !== "edit";
  const duplicateLine = namedOn?.companionOf
    ? `${tv("request.overlapNamedBody", { name: namedOn.companionOf })} ${duplicateTrip}`
    : t("request.duplicateWarning");
  const overlapSeries = !!duplicate && !!duplicate.seriesId && (duplicate.seriesCount ?? 0) > 1;
  // Classic layout only (in the footer, with the seat-fit line).
  const tooShortLine = tooShortDrive != null
    ? <p className="text-sm text-amber-700" data-testid="too-short-warning">⚠ {tv("request.tooShortWarning", { minutes: String(tooShortDrive) })}</p>
    : null;
  const notices =
    seatFitWarning || duplicateHint ? (
      <div className="space-y-1" data-testid="form-notices">
        {seatFitWarning ? <p className="text-sm text-amber-700">⚠ {t("request.seatFitWarning")}</p> : null}
        {duplicateHint ? <p className="text-sm text-amber-700"><bdi>{duplicateLine}</bdi></p> : null}
      </div>
    ) : null;


  return (
    <>
    {autoCovered && askPrefill ? (
      <div className="mx-auto max-w-2xl space-y-3 p-4" aria-busy="true" data-testid="ask-auto-sending">
        <p className="rounded-md bg-muted px-3 py-2 text-sm">{tv("ask.fromChat", { summary: askPrefill.summary })}</p>
        <div className="h-11 animate-pulse rounded-md bg-muted" />
        <div className="h-11 animate-pulse rounded-md bg-muted" />
      </div>
    ) : null}
    <form
      ref={formRef}
      onSubmit={(event) => {
        // Stage 1 has no submit: Enter / implicit submission moves on to stage 2 instead.
        if (twoStage && stage === 1) {
          event.preventDefault();
          void goToStageTwo();
          return;
        }
        return form.handleSubmit(onSubmit, onInvalid)(event);
      }}
      className={cn("mx-auto flex max-w-2xl flex-col p-4", isSentence ? "gap-3 pt-1" : "gap-5", insideModalSheet ? "" : "pb-28", autoCovered && "hidden")}
    >
      {askPrefill ? (
        <p className="rounded-md bg-muted px-3 py-2 text-sm" data-testid="ask-prefill-line">{tv("ask.fromChat", { summary: askPrefill.summary })}</p>
      ) : null}
      {quickContext ? (
        <p className="text-base font-semibold">
          {seeksDriver
            ? tv("quickRequest.oneWayHeader", { day: dayLabel(day), start: primaryTime })
            : quickCar
              ? tv("quickRequest.header", { car: quickCar.name, day: dayLabel(day), start: primaryTime })
              : tv("quickRequest.headerNoCar", { day: dayLabel(day), start: primaryTime })}
        </p>
      ) : null}

      {mode === "edit" && initial?.changedSinceSolve ? (
        <div className="rounded-md border-s-4 border-amber-500 bg-amber-50 p-3 text-sm text-amber-900">
          {t("request.changedSinceSolveBanner")}
        </div>
      ) : null}
      {waitlist ? <div className="rounded-md border-s-4 border-amber-500 bg-amber-50 p-3 text-sm text-amber-900">{t("request.waitlistBanner")}</div> : null}
      {joinGroup ? (
        <div className="space-y-1 rounded-md border-s-4 border-amber-500 bg-amber-50 p-3 text-sm text-amber-900" data-testid="join-group-banner">
          <p>{he.waitlist.formBanner} <GroupSummary members={joinGroup.members} /></p>
          {joinWindow ? <p>{tv("waitlist.formHours", { from: formatTime(new Date(joinWindow.from)), until: formatTime(new Date(joinWindow.until)) })}</p> : null}
        </div>
      ) : null}

      {isSentence ? (
        <SentenceFields
          form={form}
          basePlaceId={myDefaultOriginId}
          variant={variant}
          weekStart={weekStart}
          departmentId={departmentId}
          day={day}
          errors={form.formState.errors}
          destinations={destinationsQuery.data ?? []}
          rideTypes={rideTypesQuery.data ?? []}
          preferredCars={preferredCars}
          initialPreferredCarName={initial?.preferredCarName}
          members={companionMembers}
          allowOnBehalf={(mode === "new" && !isReservation) || !!editRequesterId}
          driverOptions={editDriverOptions}
          driverId={editRequesterId ? editDriverOf({ includeMe: values.includeMe, companions: values.companions ?? [], driverId: values.driverId }) : null}
          reservation={isReservation}
          requesterName={editingForOther ? initial?.requesterName : null}
          childOptions={childrenQuery.data ?? []}
          tripShape={tripShape}
          tripType={tripType}
          dropOffPickup={dropOffPickup}
          canDrive={canDrive}
          seeksDriver={seeksDriver}
          isQuickContext={!!quickContext}
          showReturnDayPicker={showReturnDayPicker}
          returnAnotherDay={returnAnotherDay}
          setReturnAnotherDay={setReturnAnotherDay}
          isMultiDay={isMultiDay}
          multiDaySpan={multiDaySpan}
          routeMinutes={{ out: outMinutes, return: returnMinutes, planB: planBMinutes }}
          rush={rushWindows}
          mode={mode}
          notices={notices}
          onChildAdded={onChildAdded}
          recentDestinations={recentDestinations(ownRequests)}
          recentCompanionIds={recentCompanionsQuery.data ?? []}
          stage={twoStage ? stage : 1}
          onStageChange={setStage}
          invalidSignal={invalidSignal}
          guide={mode === "new" && !templateSuggestion && !readNoAutoDialogs() ? { dayKnown: !!slotPrefill || !!dayPrefill, outKnown: !!slotPrefill?.departTime, returnKnown: !!slotPrefill?.returnTime } : undefined}
          opensOnDropOff={profileQuery.isLoading ? undefined : !isReservation && !!profileQuery.data?.does_not_drive}
          quickContext={quickContext ? { cars: quickContext.cars, showCarPicker: quickContext.showCarPicker } : undefined}
          quickWindow={{ startMs, endMs, carIsFree, isAway, otherFreeCar, oneWay }}
        />
      ) : null}
      {/* REQ item 246 h: who of the request rides which part of its route (tap a name). */}
      {isSentence && variant !== "carNow" && !isMultiDay ? (
        <RequestRidersField form={form} hasReturn={needsReturn} members={companionMembers} childOptions={childrenQuery.data ?? []}
          places={(destinationsQuery.data ?? []).map((d) => ({ id: d.id, name: d.name, aliases: d.aliases, zone: d.zone, travelMinutes: d.travel_minutes }))} />
      ) : null}

      {isSentence ? null : (
        <>
        <div className="flex items-center gap-2">
          <OriginField
            control={form.control}
            destinations={destinationsQuery.data ?? []}
            editable={variant !== "carNow"}
          />
          {/* REQ §13.181 (b): one tap swaps where from and where to */}
          {variant !== "carNow" && canSwapPlaces({ origin: values.origin as DestinationValue, destination: values.destination as DestinationValue }) ? (
            <button type="button" className="rounded-full p-1 text-primary" aria-label={he.request.swapPlaces} title={he.request.swapPlaces}
              data-testid="swap-places" onClick={() => swapRequestPlaces(form)}>
              <ArrowLeftRight className="size-4" aria-hidden="true" />
            </button>
          ) : null}
        </div>

        {/* REQ §13.93 "Multi-stop rides": compact chips between the origin line and the
            destination field, behind one "עצירות" button — not shown for carNow (fixed home
            round trip, no room/need for stops). */}
        {variant !== "carNow" ? (
          <StopsField
            form={form}
            hasReturn={needsReturn}
            error={stopsError(form.formState.errors)}
            places={(destinationsQuery.data ?? []).map((d) => ({ id: d.id, name: d.name, aliases: d.aliases, zone: d.zone, travelMinutes: d.travel_minutes }))}
          />
        ) : null}

        <DestinationRideTypeFields
          control={form.control}
          destinations={destinationsWithoutOrigin}
          rideTypes={rideTypesQuery.data ?? []}
          tripShape={tripShape}
          variant={variant}
          destinationHasError={!!form.formState.errors.destination}
          rideTypeError={form.formState.errors.rideTypeId?.message}
        />

        <CarPreferenceFields
          control={form.control}
          variant={variant}
          preferredCars={preferredCars}
          initialPreferredCarName={initial?.preferredCarName}
          quickContext={quickContext ? { cars: quickContext.cars, showCarPicker: quickContext.showCarPicker } : undefined}
        />

        <DayAndTripShapeFields
          control={form.control}
          form={form}
          basePlaceId={myDefaultOriginId}
          weekStart={weekStart}
          variant={variant}
          showReturnDayPicker={showReturnDayPicker}
          returnAnotherDay={returnAnotherDay}
          setReturnAnotherDay={setReturnAnotherDay}
          day={day}
          isMultiDay={isMultiDay}
          multiDaySpan={multiDaySpan}
          isQuickContext={!!quickContext}
          seeksDriver={seeksDriver}
          tripType={tripType}
          dropOffPickup={dropOffPickup}
          canDrive={canDrive}
          departmentId={departmentId}
          destinations={destinationsQuery.data ?? []}
        />

        <TimeFields
          form={form}
          variant={variant}
          tripShape={tripShape}
          isQuickContext={!!quickContext}
          oneWay={oneWay}
          startMs={startMs}
          endMs={endMs}
          carIsFree={carIsFree}
          isAway={isAway}
          otherFreeCar={otherFreeCar}
          departTimeError={form.formState.errors.departTime?.message}
          returnTimeError={form.formState.errors.returnTime?.message}
        />

        {/* REQ §13.112 (e): the classic layout's own plan-B section (the sentence layout has the "אם אין רכב" line). */}
        {variant === "weekly" && !isReservation ? <PlanBFields form={form} errors={form.formState.errors} destinations={destinationsWithoutOrigin} /> : null}

        <PassengersFields
          control={form.control}
          members={companionMembers}
          children={childrenQuery.data ?? []}
          onChildAdded={onChildAdded}
          namedAdultCount={namedAdultCount}
          namedChildCount={namedChildCount}
          guestNamesError={form.formState.errors.guestNames?.message}
        />
        {variant !== "carNow" && !isMultiDay ? (
          <RequestRidersField form={form} hasReturn={needsReturn} members={companionMembers} childOptions={childrenQuery.data ?? []}
            places={(destinationsQuery.data ?? []).map((d) => ({ id: d.id, name: d.name, aliases: d.aliases, zone: d.zone, travelMinutes: d.travel_minutes }))} />
        ) : null}

        {/* Luggage, flexibility and the note to the Sadran are weekly-solver inputs; a same-day
            quick/car-now request is placed immediately with nobody reading them (owner, 2026-09-14). */}
        {variant === "weekly" ? (
          <Controller
            control={form.control}
            name="luggage"
            render={({ field }) => (
              <div className="space-y-1" data-field="luggage">
                <label className="flex items-center gap-2 text-sm">
                  <input
                    type="checkbox"
                    checked={field.value}
                    onChange={(e) => field.onChange(e.target.checked)}
                    className="size-4"
                  />
                  {t("request.luggageLabel")}
                </label>
                <p className="text-xs text-muted-foreground">{t("request.luggageHint")}</p>
              </div>
            )}
          />
        ) : null}
        {variant === "weekly" ? (
          <Controller
            control={form.control}
            name="towHitch"
            render={({ field }) => (
              <div className="space-y-1" data-field="towHitch">
                <label className="flex items-center gap-2 text-sm">
                  <input
                    type="checkbox"
                    checked={field.value}
                    onChange={(e) => field.onChange(e.target.checked)}
                    className="size-4"
                    data-testid="tow-hitch-checkbox"
                  />
                  {t("request.towLabel")}
                </label>
                <p className="text-xs text-muted-foreground">{t("request.towHint")}</p>
              </div>
            )}
          />
        ) : null}

        <FlexibilityFields
          form={form}
          variant={variant}
          tripShape={tripShape}
          isMultiDay={isMultiDay}
          flexDepartEarly={values.flexDepartEarly ?? 0}
          flexDepartLate={values.flexDepartLate ?? 0}
          flexReturnEarly={values.flexReturnEarly ?? 0}
          flexReturnLate={values.flexReturnLate ?? 0}
        />

        {variant !== "carNow" ? (
          <FormItem data-field="rideDescription">
            <Label htmlFor="request-description">{t("quickRequest.rideDescription")}</Label>
            <Controller control={form.control} name="rideDescription" render={({ field }) => <><Textarea {...field} id="request-description" rows={2} maxLength={1000} aria-describedby="request-description-help" /><CharCount value={field.value} max={1000} /></>} />
            <p id="request-description-help" className="text-xs text-muted-foreground">{t("quickRequest.rideDescriptionHelp")}</p>
            <FieldError message={form.formState.errors.rideDescription?.message} />
          </FormItem>
        ) : null}

        {variant === "weekly" ? (
          <FormItem data-field="notes">
            <Label htmlFor="request-notes">{t("field.notes")}</Label>
            <Controller control={form.control} name="notes" render={({ field }) => <Textarea {...field} id="request-notes" rows={2} />} />
          </FormItem>
        ) : null}

        {variant === "weekly" && !isReservation && !isMultiDay && !onBehalfWho.requesterId && values.includeMe !== false && !editingForOther ? <RepeatWeeklyField control={form.control} /> : null}
        </>
      )}

      <div
        className={cn(
          "z-30 border-t bg-background p-3",
          // Inside the quick-request sheet the bar is `sticky` at the bottom of the sheet's own
          // scroll container (`max-h-[85dvh] overflow-y-auto`), not `fixed`: the sheet content is
          // transformed by its slide-in animation (and `-translate-x-1/2` on md), which makes it
          // the containing block for `fixed` descendants — Safari then kept the bar wherever it
          // first rendered and scrolled it away with the form (owner, 2026-09-14). The negative
          // margins cancel the form's own `p-4` so the bar spans the sheet's content width.
          insideModalSheet ? "sticky bottom-0 -mx-4 -mb-4" : "fixed inset-x-0 bottom-16 md:bottom-0",
        )}
      >
        <div className="mx-auto max-w-2xl space-y-2">
          {isSentence ? null : (
            <>
              {tooShortLine}
              {seatFitWarning ? <p className="text-sm text-amber-700">⚠ {t("request.seatFitWarning")}</p> : null}
              {duplicateHint ? <p className="text-sm text-amber-700"><bdi>{duplicateLine}</bdi></p> : null}
            </>
          )}
          {quickContext && invalidTime ? <p role="alert" className="text-sm text-destructive">{outsideDay ? he.sadranProposal.sameDayOnly : he.rideEditing.invalidTime}</p> : null}
          {form.formState.submitCount > 0 && Object.keys(form.formState.errors).length > 0 ? (
            <p role="alert" className="text-sm text-destructive">
              {t("request.validationSummary")}
              {form.formState.errors.rideTypeId ? ` · ${t("request.rideTypeRequired")}` : ""}
              {form.formState.errors.destination ? ` · ${t("request.destinationRequired")}` : ""}
            </p>
          ) : null}
          {submitError ? <p className="text-sm text-destructive">{submitError}</p> : null}
          {twoStage && stage === 1 ? (
            <Button key="next" type="button" className="w-full" size="lg" onClick={() => void goToStageTwo()} data-testid="stage-next">
              {he.requestSentence.next}
            </Button>
          ) : (
          <Button
            key="submit"
            type="submit"
            className="w-full"
            size="lg"
            disabled={submitMutation.isPending || submitSeriesMutation.isPending || saveReservationMutation.isPending || freedGate.checking || (!!quickContext && (isPast || invalidTime))}
            title={quickContext && isPast ? t("quickRequest.pastSlotTooltip") : undefined}
          >
            {isReservation
              ? he.planning.saveButton
              : mode === "edit"
              ? t("action.saveRequest")
              : waitlist
                ? t("action.submitWaitlist")
                : quickContext
                  ? seeksDriver ? t("quickRequest.submitOneWay") : oneWay ? t("quickRequest.submitOneWayTakeCar") : t("quickRequest.submit")
                  : t("action.submitRequest")}
          </Button>
          )}
          {quickContext && isPast ? <p className="text-xs text-destructive">{t("quickRequest.pastSlotTooltip")}</p> : null}
        </div>
      </div>
    </form>
    <FreedCarConfirmDialog dialog={freedGate.dialog} loading={submitMutation.isPending} />
    <SeriesCarTakenDialog
      question={pendingCarTaken?.question ?? null}
      onCancel={() => setPendingCarTaken(null)}
      onAnswer={(answer) => {
        const pending = pendingCarTaken;
        setPendingCarTaken(null);
        if (!pending) return;
        // a new answer may free other hours: the freed-car question is asked again for it
        freedAskedRef.current = false;
        void performSubmit(pending.values, answer.kind === "returnEarlier"
          ? { ...pending.options, returnEarlier: true }
          : { ...pending.options, replaceRideId: answer.rideId, keepLaterEnd: answer.keepLaterEnd });
      }}
    />
    <ConfirmDialog
      open={!!pendingOnBehalf}
      onOpenChange={(open) => { if (!open) setPendingOnBehalf(null); }}
      title={tv(mode === "edit" ? "request.moveRequesterTitle" : "request.onBehalfTitle", { name: onBehalfName })}
      description={tv(mode === "edit" ? "request.moveRequesterBody" : "request.onBehalfBody", { name: onBehalfName })}
      confirmLabel={t(mode === "edit" ? "request.moveRequesterConfirm" : "request.onBehalfConfirm")}
      cancelLabel={t("request.overlapBack")}
      loading={submitMutation.isPending}
      onConfirm={() => {
        const pending = pendingOnBehalf;
        setPendingOnBehalf(null);
        if (pending) void submitChecked(pending);
      }}
    />
    <ConfirmDialog
      open={!!pendingLose}
      onOpenChange={(open) => { if (!open) setPendingLose(null); }}
      title={t("request.loseBookingTitle")}
      description={t("request.loseBookingBody")}
      loading={submitMutation.isPending}
      onConfirm={() => {
        const values = pendingLose?.values;
        setPendingLose(null);
        if (values) void performSubmit(values, { confirmLose: true, ignoreChildOverlap: true });
      }}
    >
      {pendingLose && pendingLose.names.length > 0 ? (
        <p className="text-sm">{tv("request.releaseAffected", { names: pendingLose.names.join(", ") })}</p>
      ) : null}
    </ConfirmDialog>
    <ConfirmDialog
      open={!!pendingTooShort}
      onOpenChange={(open) => { if (!open) setPendingTooShort(null); }}
      title={tv("request.tooShortAskTitle", { drive: pendingTooShort ? `${Math.floor(pendingTooShort.minutes / 60)}:${String(pendingTooShort.minutes % 60).padStart(2, "0")}` : "" })}
      description={t("request.tooShortAskBody")}
      confirmLabel={t("request.tooShortAskConfirm")}
      cancelLabel={t("request.overlapBack")}
      onConfirm={() => {
        const pending = pendingTooShort;
        setPendingTooShort(null);
        if (pending) void performSubmit(pending.values, { ignoreTooShort: true });
      }}
    />
    <ConfirmDialog
      open={!!pendingChildOverlap}
      onOpenChange={(open) => { if (!open) setPendingChildOverlap(null); }}
      title={t("request.childOverlapTitle")}
      confirmLabel={t("request.childOverlapConfirm")}
      cancelLabel={t("request.overlapBack")}
      onConfirm={() => {
        const pending = pendingChildOverlap;
        setPendingChildOverlap(null);
        if (pending) void performSubmit(pending.values, { ignoreChildOverlap: true });
      }}
    >
      <ul className="space-y-1 text-sm">
        {(pendingChildOverlap?.rows ?? []).map((row) => (
          <li key={`${row.requestId}:${row.childName}`}>{childOverlapMessage(row)}</li>
        ))}
      </ul>
    </ConfirmDialog>
    {(() => {
      const pending = pendingCarChoice;
      const blocker = pending?.blocker;
      const attach = pending && blocker ? attachToBlocker(pending.departAt, pending.returnAt, blocker) : null;
      const name = blocker?.name ?? "";
      const answer = (options: SubmitOptions) => { setPendingCarChoice(null); if (pending) void performSubmit(pending.values, options); };
      return (
        <ConfirmDialog
          open={!!pending}
          onOpenChange={(open) => { if (!open) setPendingCarChoice(null); }}
          title={t("request.carTakenTitle")}
          description={blocker ? tv(blocker.mine ? "request.carTakenBodyMine" : "request.carTakenBody", { car: blocker.car_name, name,
            range: `${formatTime(new Date(blocker.starts_at))}–${formatTime(new Date(blocker.ends_at))}` }) : undefined}
          cancelLabel={t("request.editRefusedBack")}
          hideConfirm
          loading={submitMutation.isPending}
          onConfirm={() => undefined}
        >
          <div className="flex flex-col gap-2" data-testid="car-taken-choice">
            {pending && blocker && !blocker.mine && pending.myRide && pending.returnAt ? (
              <Button type="button" variant="outline" className="min-h-11 whitespace-normal" data-testid="car-taken-make-room"
                onClick={() => {
                  const move = { rideId: pending.myRide!.id, carId: blocker.car_id, startsAt: pending.departAt, endsAt: pending.returnAt as string, expectedVersion: pending.myRide!.version };
                  setPendingCarChoice(null);
                  void makeRoom.startMove({ departmentId, weekStart }, move, null);
                }}>
                {tv("request.carTakenMakeRoom", { name })}
              </Button>
            ) : null}
            {pending?.otherCar ? (
              <Button type="button" variant="outline" className="min-h-11 whitespace-normal" data-testid="car-taken-other-car" onClick={() => answer({ allowOtherCar: true })}>
                {tv("request.carTakenOtherCar", { car: pending.otherCar.name })}
              </Button>
            ) : null}
            {attach && blocker ? (
              <Button type="button" variant="outline" className="min-h-11 whitespace-normal" data-testid="car-taken-attach" onClick={() => answer({ attach })}>
                {attach.departAt
                  ? tv(blocker.mine ? "request.carTakenAttachAfterMine" : "request.carTakenAttachAfter", { time: formatTime(new Date(attach.departAt)), name })
                  : tv(blocker.mine ? "request.carTakenAttachBeforeMine" : "request.carTakenAttachBefore", { time: formatTime(new Date(attach.returnAt as string)), name })}
              </Button>
            ) : null}
          </div>
        </ConfirmDialog>
      );
    })()}
    <ConfirmDialog
      open={!!pendingCarAway}
      onOpenChange={(open) => { if (!open) setPendingCarAway(null); }}
      title={t("request.carStaysAwayTitle")}
      description={pendingCarAway
        ? `${tv(pendingCarAway.nextRide ? "request.carStaysAwayNextRide" : "request.carStaysAwayWeekEnd", { car: pendingCarAway.carName })} ${t(mode === "new" ? "request.carStaysAwayAskNew" : "request.carStaysAwayAskEdit")}`
        : undefined}
      confirmLabel={t(mode === "new" ? "request.carStaysAwayConfirmNew" : "request.carStaysAwayConfirm")}
      loading={submitMutation.isPending}
      extraAction={mode === "new" ? (
        <Button type="button" variant="outline" className="min-h-11" disabled={submitMutation.isPending} data-testid="car-away-wait"
          onClick={() => {
            const pending = pendingCarAway;
            setPendingCarAway(null);
            if (pending) void performSubmit(pending.values, { carAwayDeclined: true });
          }}>
          {t("request.carStaysAwayWait")}
        </Button>
      ) : undefined}
      onConfirm={() => {
        const pending = pendingCarAway;
        setPendingCarAway(null);
        if (pending) void performSubmit(pending.values, { allowCarAway: true });
      }}
    />
    <HostGuestsDialog
      guests={pendingHostGuests?.guests ?? null}
      initialDecisions={pendingHostGuests?.options.hostGuests}
      loading={submitMutation.isPending}
      onBack={() => setPendingHostGuests(null)}
      onAnswered={(decisions) => {
        const pending = pendingHostGuests;
        setPendingHostGuests(null);
        if (pending) void performSubmit(pending.values, { ...pending.options, ignoreChildOverlap: true, hostGuests: decisions });
      }}
    />
    <ConfirmDialog
      open={!!pendingOffRoute}
      onOpenChange={(open) => { if (!open) setPendingOffRoute(null); }}
      title={t("request.ridersOffRouteTitle")}
      description={t("request.ridersOffRouteBody")}
      confirmLabel={t("request.ridersOffRouteSave")}
      cancelLabel={t("request.ridersOffRouteBack")}
      loading={submitMutation.isPending}
      onConfirm={() => {
        const pending = pendingOffRoute;
        setPendingOffRoute(null);
        if (pending) void performSubmit(pending.values, { ridersOffRouteOk: true });
      }}
    >
      {pendingOffRoute?.riders.length ? (
        <ul className="space-y-1 text-sm" data-testid="riders-off-route">
          {pendingOffRoute.riders.map((rider, i) => (
            <li key={i}>{tv(rider.side === "on" ? "request.ridersOffRouteOn" : "request.ridersOffRouteOff", { name: rider.name ?? "", place: rider.place ?? "" })}</li>
          ))}
        </ul>
      ) : null}
    </ConfirmDialog>
    <ConfirmDialog
      open={!!pendingRelease}
      onOpenChange={(open) => { if (!open) setPendingRelease(null); }}
      title={t("request.releaseKeepPassengersTitle")}
      description={t("request.releaseKeepPassengersBody")}
      loading={submitMutation.isPending}
      onConfirm={() => {
        const pending = pendingRelease;
        setPendingRelease(null);
        if (pending) void performSubmit(pending.values, { confirmRelease: true });
      }}
    >
      {pendingRelease && pendingRelease.names.length > 0 ? (
        <p className="text-sm">{tv("request.releaseAffected", { names: pendingRelease.names.join(", ") })}</p>
      ) : null}
    </ConfirmDialog>
    <ConfirmDialog
      open={!!editRefused}
      onOpenChange={(open) => { if (!open) setEditRefused(null); }}
      title={t(editRefused?.reason === "discussion" ? "request.editRefusedDiscussionTitle"
        : editRefused?.reason === "riders" ? "request.editRefusedRidersTitle" : "request.editRefusedTitle")}
      description={t(editRefused?.reason === "discussion" ? "request.editRefusedDiscussionBody"
        : editRefused?.reason === "riders" ? "request.editRefusedRidersBody" : "request.editRefusedBody")}
      cancelLabel={t("request.editRefusedBack")}
      hideConfirm
      onConfirm={() => setEditRefused(null)}
    >
      {refusingGroup ? <p className="text-sm font-medium" data-testid="edit-refused-group"><GroupSummary members={refusingGroup.members} /></p> : null}
      {editRefused?.rideReturnAt && editRefused.values ? (
        <Button type="button" variant="outline" className="min-h-11 w-full whitespace-normal" data-testid="edit-refused-ride-return"
          onClick={() => {
            const again = editRefused;
            setEditRefused(null);
            if (again.values) void performSubmit(again.values, { ...(again.options ?? {}), rideReturn: true });
          }}>
          {tv("request.editRefusedRideReturn", { time: formatTime(new Date(editRefused.rideReturnAt)) })}
        </Button>
      ) : null}
    </ConfirmDialog>
    <ConfirmDialog
      open={!!pendingOverlapSubmit}
      onOpenChange={(open) => { if (!open) setPendingOverlapSubmit(null); }}
      title={namedOn ? t("request.overlapNamedTitle") : t("request.overlapTitle")}
      description={namedOn ? (namedOn.companionOf ? tv("request.overlapNamedBody", { name: namedOn.companionOf }) : undefined) : overlapSeries ? tv("request.overlapSeriesBody", { count: String(duplicate?.seriesCount ?? 0) }) : t("request.overlapBody")}
      confirmLabel={t("request.overlapCancelOther")}
      cancelLabel={t("request.overlapBack")}
      // R11U4: cancelling one leg of a multi-day request would cancel the whole series, so that option is not offered from here.
      hideConfirm={overlapSeries || !!onBehalfWho.requesterId || !!namedOn}
      destructive
      loading={withdrawMutation.isPending || cancelRideMutation.isPending}
      onConfirm={() => void cancelOverlapAndSubmit()}
    >
      {duplicate ? (
        <p className="text-sm font-medium" data-testid="overlap-other">
          <bdi>{namedOn ? duplicateTrip : tv("request.overlapOther", { name: duplicateTrip })}</bdi>
        </p>
      ) : null}
      {namedOn ? <p className="text-sm">{t("request.overlapNamedAsk")}</p> : null}
      <Button
        type="button"
        variant="outline"
        className="w-full"
        onClick={() => {
          const values = pendingOverlapSubmit;
          setPendingOverlapSubmit(null);
          overlapConfirmedRef.current = true;
          if (values) continueSubmit(values);
        }}
      >
        {t("request.overlapKeepBoth")}
      </Button>
    </ConfirmDialog>
    <ConfirmDialog
      open={!!pendingSeriesSubmit}
      onOpenChange={(open) => { if (!open) setPendingSeriesSubmit(null); }}
      title={t("request.multiDayLongTitle")}
      description={
        pendingSeriesSubmit
          ? tv("request.multiDayLongBody", {
              days: String(seriesSpanDays(pendingSeriesSubmit.day, pendingSeriesSubmit.returnDay ?? pendingSeriesSubmit.day)),
            })
          : undefined
      }
      loading={submitSeriesMutation.isPending}
      onConfirm={() => {
        const values = pendingSeriesSubmit;
        setPendingSeriesSubmit(null);
        if (values) void performSubmit(values);
      }}
    />
    <ConfirmDialog
      open={!!groupOffer}
      onOpenChange={(open) => { if (!open && groupOffer) { const next = groupOffer.proceed; setGroupOffer(null); next(); } }}
      title={he.waitlist.offerTitle}
      description={he.waitlist.offerBody}
      confirmLabel={he.waitlist.join}
      cancelLabel={he.waitlist.offerStay}
      loading={joinDiscussionMutation.isPending || withdrawMutation.isPending}
      onConfirm={() => void answerGroupOffer("join")}
      extraAction={
        <Button type="button" variant="ghost" className="w-full sm:w-auto" data-testid="group-offer-cancel"
          disabled={joinDiscussionMutation.isPending || withdrawMutation.isPending} onClick={() => void answerGroupOffer("cancel")}>
          {he.waitlist.offerCancel}
        </Button>
      }
    >
      {offeredGroup ? <p className="text-sm font-medium"><GroupSummary members={offeredGroup.members} /></p> : null}
      <p className="text-sm text-muted-foreground">{he.waitlist.offerChance}</p>
    </ConfirmDialog>
    {makeRoom.element}
    <JoinableRidesDialog
      open={!!joinableRides}
      onOpenChange={(open) => { if (!open) { setJoinableRides(null); setJoinRequestContext(null); afterJoinableDialog(); } }}
      rides={joinableRides ?? []}
      radiusKm={settingsQuery.data?.join_radius_km ?? 10}
      onAskToJoin={(rideId) => void joinNow(rideId)}
      onStay={() => {
        setJoinableRides(null);
        setJoinRequestContext(null);
        afterJoinableDialog();
      }}
    />
    </>
  );
}
