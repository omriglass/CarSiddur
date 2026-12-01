import { askPersonBusy } from "@/lib/personBusy";
import { isCarOwner } from "@/lib/carOwners";
import { externalHintForCard, externalHintFromSuggestion } from "@/features/sadran/proposals/externalHint";
// Extracted from `BoardScreen.tsx` (docs/TODO.md "Code review 2026-09-24" R9):
// drag/drop + selection state, the ride-reservation dialog's own state, and
// every handler that mutates rides/proposals from the board. Pure move —
// behaviour unchanged. `board` is `useBoardData`'s return value; this hook
// reads the pieces it needs from it instead of re-deriving them.
import { useRef, useState } from "react";
import { useNavigate, useLocation } from "react-router-dom";
import { toast } from "sonner";
import { useQuery } from "@tanstack/react-query";

import { paths } from "@/app/routes";
import { formatMinutes, parseHHMM } from "@/components/timeField15Format";
import { he, tv } from "@/i18n/he";
import { needsLargeTrunk, needsTowHitch } from "@/lib/luggageWaiver";
import { askSmallTrunk } from "@/lib/smallTrunk";
import { dateKey, formatTime } from "@/lib/time";
import { rememberRoundTripAskDeclined, roundTripAsk, roundTripAskDeclined, servedWithBothWays, type RoundTripAsk } from "../roundTripAsk";
import type { AppError } from "@/lib/rpc";
import { refusalReasonText } from "@/lib/rpc";
import { useSession } from "@/features/auth/useSession";
import { useProfile } from "@/features/auth/useProfile";
import { useDepartmentMembers } from "@/features/auth/useDepartmentMembers";
import { fetchChildren } from "@/features/requests/api";

import { combineMergeLegs, defaultMergeLeg, mergeLegForCard, mergeLegOptions, mergePayload, mergePayloadFromLegs, mergePayloadLeg, mergePayloadLegs, mergeRefusalText, type MergeLeg } from "../mergeProposal";
import { mergeGhostTarget } from "../mergeGhostClick";
import { isDropOffWithPickup, legView, unmetItemId, unmetItemKey } from "../unmetLegs";
import type { GuestDropTarget } from "@/components/GuestChips";
import { requestStart, requestWithinFlex, tripTypeOf } from "../phantomLanes";
import { buildDraftInput, shiftCarriesHours, type ComposerPrefill } from "../draftInput";
import {
  carLocationAt,
  chauffeurCarElsewhere,
  connectsOtherLeg,
  isDropTargetValid,
  legStartPlaceId,
  minutesIso,
  originMismatch,
  carPlaceBefore,
  passengersOf,
  privateCarBlocks,
  privateCarBlocksRide,
  seatsFit,
  luggageCountOf,
  luggageWarns,
  towCountOf,
  towWarns,
  mergeRefusalReason,
  carInactive,
  unmetCandidateWindow,
  placedStartVersusDrop,
  unmetPlacement,
  unmetRequestPassengers,
  rideShiftPayload,
  unmetShiftPayload,
  strandedNextRide,
} from "../dropValidity";
import type { UnmetListItem } from "../components/UnmetList";
import { describeObstacle, findObstacle, type CarBlock, type RefusalToast } from "../dropRefusal";
import { isoToDayMinutes, slotToIso, wouldOverlap } from "../geometry";
import { parseRideRoute } from "@/lib/rideRoute";
import { guestRoutePoints } from "@/features/rides/offRoute";
import { useAskRidersLosingPlaces } from "@/features/rides/useAskRidersLosingPlaces";
import { trimmedReservation } from "../reservationOverride";
import { guestDropQuestion, movedPastStopHour, rideDropAsksMerge, splitOutcome, type DropAnswer, type DropAsk, type DropAskSpec } from "../dropQuestions";
import { planBSwitchPrefill } from "../planBSwitch";
import { seriesSpanSuggestionPrefill } from "../seriesSpan";
import { buildDisplacementSteps, checklistRideIds, isDisplacementSuggestion, type ChecklistStep, type DisplacementSuggestion } from "../displacementChecklist";
import { peopleNames, peopleOf } from "@/features/rides/ridePeople";
import { isReservation } from "@/features/rides/servedOf";
import { formatDayDate } from "@/lib/dayLabels";
import { buildRidePassengerInputs, splitReservationDriverAndPassengers } from "../reservationPeople";
import {
  useCreateProposalMutation,
  useAgreeProposalOfflineMutation,
  useDiscardProposalMutation,
  useWhatsappTemplates,
  useWithdrawProposalMutation,
  useEditRideMutation,
  usePlaceSeriesOnCarMutation,
  useMarkCarMoveMutation,
  useSetRidePassengersMutation,
  useJoinDropOffLegsMutation,
  useUnassignRideMutation,
  useEditRideOverReservationMutation,
  useReservationIntoRideMutation,
  useRestoreRemovedReservationMutation,
  useUnmergeRequestMutation,
  useCancelRideMutation,
  usePlaceOneWayPairMutation,
  useProposalCarConflictsMutation,
  useSendProposalMutation,
} from "../../hooks";
import { rememberSentTokens } from "@/features/sadran/proposals/sentTokens";
import { shouldDiscardAfterFailedSend } from "@/features/sadran/proposals/sendFailure";
import { useClaimRideDriverMutation, useCancelRideChangeMutation } from "@/features/rides/hooks";
import { fetchMergePreview, fetchOneWayPartner, fetchRideVersion } from "../../api";
import { chainNeighbours, chainPairKey, chainTripOf, type ChainTrip } from "@/features/rides/chainSuggest";
import { chainRouteText } from "@/features/rides/mergeChain";
import { useUndoStack } from "../useUndoStack";
import { useBoardUndoRecorder } from "../boardUndo";
import { servedOf, servedToEditRideLegs } from "../../solverRun";

import type { BoardRide, EditRideInput, OneWayPartner, ProposalRow, RidePassengerInput, WeekRequestRow } from "../../api";
import type { Suggestion } from "@/solver";
import type { useBoardData } from "./useBoardData";

export type BoardData = ReturnType<typeof useBoardData>;

/**
 * Interactive board state (selection, drag hover, the reservation/merge
 * dialogs) plus every handler that writes to rides/proposals/passengers.
 * Reads its data (rides, requests, cars, …) off `board` (`useBoardData`).
 */
export function useBoardDnd(departmentId: string, weekStart: string, board: BoardData) {
  const navigate = useNavigate();
  const location = useLocation();

  const [selectedRideId, setSelectedRideId] = useState<string | null>(null);
  const [selectedGroupId, setSelectedGroupId] = useState<string | null>(null);
  const [selectedUnmetId, setSelectedUnmetId] = useState<string | null>(null);
  // Swap cars on a day by dragging car names (REQ §13.92, owner batch 2026-09-24 S1) — the
  // Sadran is allowed on any non-archived day (planning, no notifications).
  const [carSwapPair, setCarSwapPair] = useState<{ carA: string; carB: string } | null>(null);
  const [mergePrefill, setMergePrefillState] = useState<ComposerPrefill | null>(null);
  // REQ §13.161 (c): a guest moved to another ride is taken out of the old one only after the merge popup is
  // confirmed (agree / draft / compose); closing the popup any other way drops the intent and changes nothing.
  const [pendingSplit, setPendingSplit] = useState<{ rideId: string; requestId: string; name: string } | null>(null);
  const splitIntent = useRef<{ rideId: string; requestId: string; name: string } | null>(null);
  /** The open "לאחד / לפצל / להעביר / להוציא?" question (REQ §13.161 c). */
  const [dropAsk, setDropAsk] = useState<DropAsk | null>(null);
  const { confirmRidersLosingPlaces, dialog: losingPlacesDialog } = useAskRidersLosingPlaces();
  function setMergePrefill(value: ComposerPrefill | null) {
    if (!value) setPendingSplit(null);
    setMergePrefillState(value);
  }
  function askDrop(spec: DropAskSpec): Promise<DropAnswer> {
    return new Promise<DropAnswer>((resolve) => setDropAsk({ ...spec, resolve }));
  }
  function answerDropAsk(answer: DropAnswer) {
    dropAsk?.resolve(answer);
    setDropAsk(null);
  }
  // CM1 phase 4 (REQ item 260 d): pairs the Sadran answered "לא עכשיו" for are not offered again on this board visit.
  const declinedChains = useRef(new Set<string>());
  /**
   * After a ride was placed or moved: the same person's ride next to it (any car) may chain with it into one ride - asked
   * only when the server's merge check says it chains; "לאחד" opens the usual merge popup (REQ §13.138 "דיברת עם X?").
   */
  async function suggestChain(trip: ChainTrip) {
    for (const other of chainNeighbours(trip, rides, dropCtx.turnaroundMinutes ?? 30, declinedChains.current).slice(0, 2)) {
      if (!other.rideId || !trip.rideId) continue;
      // R22U1: the trip alone on its ride moves onto the other ride (which may carry other people)
      const [moving, onto] = trip.alone ? [trip, other] : [other, trip];
      let preview;
      try { preview = await fetchMergePreview(onto.rideId!, moving.requestId, "both"); } catch { return; }
      if (!preview?.chain || !(preview.ok || preview.waivable)) continue;
      const answer = await askDrop({ kind: "chain", route: chainRouteText(preview.chain) });
      if (answer === "yes") openMerge(moving.requestId, onto.rideId!, "both", null);
      else declinedChains.current.add(chainPairKey(trip.requestId, other.requestId));
      return;
    }
  }
  // REQ §13.138 (a): every board popup that leads to the composer first asks "דיברת עם X על השינוי?" —
  // agreed (apply now), draft (store unsent, stay on the board) or send now (open the composer).
  const [composeChoice, setComposeChoice] = useState<ComposerPrefill | null>(null);
  // Tapped draft block / sent merge ghost -> its action sheet (send, edit, discard / withdraw).
  const [selectedProposalId, setSelectedProposalId] = useState<string | null>(null);
  // memberIds: department members picked for the reservation, in pick order — the first
  // becomes the ride's driver (owner A5, 2026-09-14); the rest (plus childIds) become
  // `ride_passengers` rows via set_ride_passengers() once the ride itself is saved.
  const [reservation, setReservation] = useState<{ carId: string; start: string; end: string; notes: string; memberIds: string[]; childIds: string[]; kind: "reservation" | "move"; toPlaceId: string } | null>(null);
  // Multi-day request ("series") car-change confirmation (REQ §13.77, UX_FLOWS.md §4.2):
  // dragging a series leg onto a different car moves every day of the span — confirm first,
  // since a car free on this day only is not necessarily free for the whole series (MDR03).
  const [seriesMoveConfirm, setSeriesMoveConfirm] = useState<{ carName: string; index: number; count: number; run: () => Promise<void> } | null>(null);
  // Drag-an-unmet-card-onto-a-car-column (UX_FLOWS §20 item 3): live hover
  // state reported by `UnmetList`'s own pointer tracking (it owns the
  // gesture since the drag starts on its cards, outside the grid) — the
  // grid only needs to know which car to highlight and whether the drop
  // would be valid right now.
  // R3B5: a drop whose live preview was red (invalid target) is applied only after an explicit confirmation.
  const [invalidDropConfirm, setInvalidDropConfirm] = useState<{ run: () => Promise<void> } | null>(null);
  // REQ §13.129 (a): the owner of a private car (here: the Sadran) is asked before someone else's request/ride lands on it.
  const [ownCarAsk, setOwnCarAsk] = useState<{ name: string; carName: string; driverless: boolean; resolve: (ok: boolean) => void } | null>(null);
  // CH1 (REQ §13.93): "לשבץ בכל זאת?" before a one-way leg leaves the car where its next ride does not start.
  const [chainBreakAsk, setChainBreakAsk] = useState<{ car: string; place: string; nextStart: string; nextPlace: string; nextDay?: string; nextName?: string; partner: OneWayPartner | null; carAt?: string; resolve: (answer: false | "one" | "both") => void } | null>(null);
  const [guestHover, setGuestHover] = useState<{ guest: { requestId: string; name: string }; target: GuestDropTarget | null } | null>(null);
  // Item 136 (e): the open displacement checklist - a snapshot of the card and its suggestion (the card itself may
  // vanish from the unmet list while the Sadran works through the steps).
  const [displacement, setDisplacement] = useState<{ item: UnmetListItem; suggestion: DisplacementSuggestion } | null>(null);
  const [unmetDragHover, setUnmetDragHover] = useState<{ item: UnmetListItem; carId: string; minutes: number; hostRideId?: string } | null>(null);

  const createProposalMutation = useCreateProposalMutation();
  const sendProposalMutation = useSendProposalMutation();
  const proposalConflictsMutation = useProposalCarConflictsMutation();
  const discardProposalMutation = useDiscardProposalMutation();
  const withdrawProposalMutation = useWithdrawProposalMutation();
  const agreeOfflineMutation = useAgreeProposalOfflineMutation();
  const templatesQuery = useWhatsappTemplates();
  const profileQuery = useProfile();
  const editRideMutationRaw = useEditRideMutation();
  // RT1 (REQ item 251): every board edit of a ride is looked at once the board has the new data - a ride that now looks
  // like a round trip with only the way out placed asks the Sadran (`roundTripAsk`).
  // `at` = the rides' refresh time when the edit was saved: the question waits for newer data (the ride as saved).
  const [roundTripCheck, setRoundTripCheck] = useState<{ rideId: string; at: number } | null>(null);
  const editRideMutation = {
    ...editRideMutationRaw,
    mutateAsync: async (vars: Parameters<typeof editRideMutationRaw.mutateAsync>[0]) => {
      const at = board.ridesQuery.dataUpdatedAt;
      const id = await editRideMutationRaw.mutateAsync(vars);
      const rideId = vars.input.id ?? id;
      if (rideId) setRoundTripCheck({ rideId, at });
      return id;
    },
  };
  const placeSeriesMutation = usePlaceSeriesOnCarMutation();
  const markCarMoveMutation = useMarkCarMoveMutation();
  const setRidePassengersMutation = useSetRidePassengersMutation();
  const claimDriverMutation = useClaimRideDriverMutation();
  const cancelRideChangeMutation = useCancelRideChangeMutation();
  const cancelRideMutation = useCancelRideMutation();
  const unassignRideMutation = useUnassignRideMutation();
  const placeOneWayPairMutation = usePlaceOneWayPairMutation();
  const restoreReservationMutation = useRestoreRemovedReservationMutation();
  const joinLegsMutation = useJoinDropOffLegsMutation();
  const unmergeRequestMutation = useUnmergeRequestMutation();
  const undoStack = useUndoStack<void>();
  // TODO UN1: every other board action records its own server-side undo (`boardUndo.tsx`).
  const recordUndo = useBoardUndoRecorder(departmentId, weekStart, undoStack);
  const overReservationMutation = useEditRideOverReservationMutation();
  const reservationIntoRideMutation = useReservationIntoRideMutation();
  const U = he.sadranBoard.undoLabel;
  // REQ §13.111 (a): "צריך תא מטען גדול ... לשבץ בכל זאת?" - asked before a hand placement that would put a
  // large-luggage request on a car without a large trunk (the server stays the decider: `needs_large_trunk`;
  // a refusal it still raises is answered by the same dialog in `lib/smallTrunk.ts` `withSmallTrunkRetry`).
  /** Resolves `true` when no waiver is needed (or the Sadran accepted it), `false` when declined. `waived` = the flag to send. */
  // REQ §13.200: the same question for a towing request (a car without the hitch, or one whose hitch the ride already
  // uses): `luggage` / `tow` say which need each person has; `towHolder` = the member whose towing request is already on the ride.
  async function confirmSmallTrunk(
    carId: string,
    people: readonly { requestId: string | null; name: string | null | undefined; luggage?: boolean; tow?: boolean }[],
    existing?: { tow: number; towHolder: string | null },
  ): Promise<{ ok: boolean; waived: boolean }> {
    const luggagePeople = people.filter((person) => person.luggage !== false);
    const towPeople = people.filter((person) => person.tow === true);
    const lackLuggage = luggagePeople.length > 0 && luggageWarns(dropCtx, carId, luggagePeople.length);
    const lackTow = towPeople.length > 0 && towWarns(dropCtx, carId, towPeople.length, existing?.tow ?? 0);
    if (people.length === 0 || (!lackLuggage && !lackTow)) return { ok: true, waived: false };
    const car = carsData.find((c) => c.id === carId);
    const hitchTaken = lackTow && !!car?.features.includes("tow_hitch");
    const accepted = await askSmallTrunk({
      requestIds: people.flatMap((person) => (person.requestId ? [person.requestId] : [])),
      names: people.map((person) => person.name ?? ""),
      carId,
      carName: car?.name ?? null,
      needs: [...(lackLuggage ? ["large_trunk" as const] : []), ...(lackTow ? ["tow_hitch" as const] : [])],
      towTakenBy: hitchTaken ? (existing?.towHolder ?? null) : null,
    });
    return { ok: accepted, waived: accepted };
  }
  /** Resolves `true` when no confirmation applies (not my private car, or it is my own request/ride) or the owner confirmed. */
  function confirmOwnCarMove(carId: string, personId: string | null | undefined, name: string | null | undefined, driverless = false): Promise<boolean> {
    const car = carsData.find((c) => c.id === carId);
    if (!car || car.type !== "temporary" || !isCarOwner(car, profileId) || personId === profileId) return Promise.resolve(true);
    return new Promise<boolean>((resolve) => setOwnCarAsk({ name: name ?? "", carName: car.name, driverless, resolve }));
  }
  function answerOwnCarAsk(ok: boolean) {
    ownCarAsk?.resolve(ok);
    setOwnCarAsk(null);
  }
  function answerChainBreakAsk(answer: false | "one" | "both") {
    chainBreakAsk?.resolve(answer);
    setChainBreakAsk(null);
  }
  const undoVersions = useRef(new Map<string, number>());
  const draftInFlight = useRef(false);

  // Reservation dialog's optional people picker (F3, docs/TODO.md, owner A5 2026-09-14):
  // department members (first picked = driver) + the department's children, same source
  // queries `RequestForm`'s own companions/children pickers use.
  const { session } = useSession();
  const profileId = session?.user.id;
  // The Sadran may drive a ride or be named on a reservation like any other member.
  const reservationMembersQuery = useDepartmentMembers(departmentId, { includeSelf: true });
  const reservationReferenceYear = Number((board.days[0] ?? weekStart).slice(0, 4));
  const reservationChildrenQuery = useQuery({
    queryKey: ["children", departmentId, profileId, reservationReferenceYear],
    queryFn: () => fetchChildren(departmentId, profileId as string, reservationReferenceYear),
    enabled: !!departmentId && !!profileId,
  });

  const { selectedDay, dropCtx, rides } = board;
  const requestsData = board.requestsQuery.data ?? [];

  // RT1: asked once the edited ride is on the board as saved (rides refreshed after the edit).
  const roundTripRide = roundTripCheck && board.ridesQuery.dataUpdatedAt > roundTripCheck.at
    ? rides.find((r) => r.id === roundTripCheck.rideId) : undefined;
  const roundTripFound: RoundTripAsk | null = roundTripRide ? roundTripAsk(roundTripRide, rides, requestsData) : null;
  const roundTripPrompt = roundTripFound && !roundTripAskDeclined(roundTripFound) ? roundTripFound : null;

  /** RT1: "כן" stores the request on the ride for both ways (`edit_ride`, leg `both`); "לא" is remembered. */
  async function answerRoundTripPrompt(yes: boolean) {
    const ask = roundTripPrompt;
    setRoundTripCheck(null);
    if (!ask) return;
    if (!yes) { rememberRoundTripAskDeclined(ask); return; }
    const ride = rides.find((r) => r.id === ask.rideId);
    if (!ride?.id || !ride.car_id || !ride.starts_at || !ride.ends_at || !ride.origin_id || !ride.destination_id) return;
    const input: EditRideInput = {
      id: ride.id, department_id: departmentId, week_start: weekStart, car_id: ride.car_id,
      starts_at: ride.starts_at, ends_at: ride.ends_at, origin_id: ride.origin_id, destination_id: ride.destination_id,
      driver_id: ride.driver_id, needs_driver: !!ride.needs_driver, notes: ride.notes ?? undefined,
      is_pinned: !!ride.is_pinned, pin_reason: ride.pin_reason,
      served: servedWithBothWays(servedToEditRideLegs(servedOf(ride)), ask.requestId),
    };
    try {
      await recordUndo(U.joinLegs, () => editRideMutationRaw.mutateAsync({ input, expectedVersion: ride.version ?? undefined, departmentId, weekStart }));
      if (ask.kind === "drop_off") toast.success(he.sadranBoard.legsJoinedToast);
    } catch { /* toast shown by the mutation */ }
  }
  const carsData = board.carsQuery.data ?? [];
  const department = board.department;

  /** Opens the composer (the old `goToComposer`); `proposalId` set = view/send that existing proposal. */
  function openComposer(prefill: ComposerPrefill) {
    navigate(paths.sadran.composer(departmentId, weekStart), { state: { ...prefill, returnTo: location.pathname + location.search } });
  }

  /**
   * Every board path that leads to a suggestion goes through here: an existing proposal opens
   * directly, a new one first asks "דיברת עם X על השינוי?" (REQ §13.138 a).
   */
  function goToComposer(prefill: ComposerPrefill) {
    if (prefill.proposalId) { openComposer(prefill); return; }
    setComposeChoice(prefill);
  }

  /**
   * "צריך לדבר — אני עוד עובד/ת על הטיוטה": `create_proposal` with the payload and text the composer would have built;
   * stays on the board. Resolves the new proposal's id (`null` when it could not be saved). `quiet`: no success toast.
   */
  async function saveDraft(prefill: ComposerPrefill, quiet = false): Promise<string | null> {
    // DD1: the buttons are disabled only once the mutation is pending, and a preview is awaited before it —
    // a second tap in that gap must not file a second draft.
    if (draftInFlight.current) return null;
    draftInFlight.current = true;
    try { return await saveDraftNow(prefill, quiet); } finally { draftInFlight.current = false; }
  }

  /** `undoable: false` - a draft sent at once (R23U5): a sent proposal is withdrawn, never undone. */
  async function saveDraftNow(prefill: ComposerPrefill, quiet: boolean, undoable = true): Promise<string | null> {
    // R5B5: the draft's stored text reads the server's merge preview, like the popup and the composer.
    const serverMerge = prefill.type === "merge" && prefill.rideId
      ? await fetchMergePreview(prefill.rideId, prefill.requestId, mergePayloadLeg(prefill.payload, requestsData.find((r) => r.id === prefill.requestId) ?? { trip_shape: "round_trip" })).catch(() => null)
      : null;
    const built = buildDraftInput(prefill, {
      requests: requestsData,
      rides,
      templates: templatesQuery.data ?? [],
      destinations: board.destinationsQuery.data ?? [],
      cars: carsData,
      sadranName: profileQuery.data?.full_name ?? "",
      homeDestinationId: department?.home_destination_id,
      route: board.routeCtx,
      serverMerge,
    });
    if (!built.ok) { toast.error(he.boardDrafts.cannotDraft); return null; }
    try {
      const create = () => createProposalMutation.mutateAsync({ ...built.input, departmentId, weekStart });
      const id = undoable ? await recordUndo(U.draft, create) : await create();
      setComposeChoice(null);
      setMergePrefill(null);
      if (!quiet) toast.success(he.boardDrafts.saved);
      return id;
    } catch {
      // the mutation already showed the error toast; keep the popup open
      return null;
    }
  }

  /** "כן, כבר סיכמנו" (REQ §13.138 a, b): the draft is saved and applied at once, with no proposal. */
  async function agreeChoice(prefill: ComposerPrefill) {
    if (draftInFlight.current) return;
    draftInFlight.current = true;
    try {
      const id = await saveDraftNow(prefill, true);
      if (!id) return;
      await agreeProposalById(id);
    } finally { draftInFlight.current = false; }
  }

  function composeFromChoice() {
    const choice = composeChoice;
    if (!choice) return;
    if (shiftCarriesHours(choice)) { void sendShiftNow(choice); return; }
    setComposeChoice(null);
    openComposer(choice);
  }

  /**
   * R23U5 (owner 2026-11-29): "צריך לדבר — שלח עכשיו" on a shift sends from the board in one step - the draft the
   * composer would build, sent at once. A sent proposal of the same request to replace, or a car another pending
   * proposal holds, still opens the composer, which asks about them.
   */
  async function sendShiftNow(prefill: ComposerPrefill) {
    const proposalsNow: ProposalRow[] = board.proposalsQuery.data ?? [];
    if (proposalsNow.some((p) => p.request_id === prefill.requestId && p.status === "sent")) {
      setComposeChoice(null);
      openComposer(prefill);
      return;
    }
    if (draftInFlight.current) return;
    draftInFlight.current = true;
    let id: string | null = null;
    try {
      id = await saveDraftNow(prefill, true, false);
      if (!id) return;
      const conflicts = await proposalConflictsMutation.mutateAsync(id);
      if (conflicts.length) {
        // the composer asks about them and files its own draft on "הצע": nothing is left behind if the Sadran backs out
        await discardProposalMutation.mutateAsync({ proposalId: id, departmentId, weekStart }).catch(() => undefined);
        id = null;
        openComposer(prefill);
        return;
      }
      const result = await sendProposalMutation.mutateAsync({ proposalId: id, departmentId, weekStart });
      if (profileQuery.data?.id) rememberSentTokens(profileQuery.data.id, id, result.party_tokens);
      const sentId = id;
      toast.success(he.sadranProposal.sentMark, {
        duration: 12000,
        description: he.sadranBoard.sentIsFinal,
        action: { label: he.sadranProposal.openSentProposal, onClick: () => openComposer({ ...prefill, proposalId: sentId }) },
      });
    } catch (error) {
      // the mutations showed their toasts; a draft the server refused to send is not left on the board
      if (id && shouldDiscardAfterFailedSend(error, true)) {
        await discardProposalMutation.mutateAsync({ proposalId: id, departmentId, weekStart }).catch(() => undefined);
        // another sent proposal of this request appeared meanwhile: the composer's replace flow handles it
        if ((error as AppError | null)?.code === "proposal_already_sent") openComposer(prefill);
      }
    } finally { draftInFlight.current = false; }
  }

  const proposals: ProposalRow[] = board.proposalsQuery.data ?? [];
  const selectedProposal = proposals.find((p) => p.id === selectedProposalId) ?? null;

  /** REQ §13.94 (G10): the popup's "הלוך בלבד" / "הלוך וחזור" choice rewrites the merge payload's leg. */
  function setMergeLeg(leg: MergeLeg) {
    setMergePrefillState((prev) => {
      if (!prev?.rideId) return prev;
      // R3B11: a split merge (legs on two rides) keeps the other ride's leg; only the dropped-on ride's leg changes.
      const legs = mergePayloadLegs(prev.payload);
      const target = prev.legRideId ?? prev.rideId;
      if (new Set(legs.map((entry) => entry.ride_id)).size > 1) {
        return { ...prev, payload: mergePayloadFromLegs(legs.map((entry) => (entry.ride_id === target ? { ...entry, leg } : entry))) };
      }
      return { ...prev, payload: mergePayload(prev.rideId, leg) };
    });
  }

  /**
   * Opens the merge popup for `requestId` joining `hostRideId` on `leg`. REQ §13.102 (d, R2M2/R2B13):
   * when the request already has an open merge draft, the new leg extends it (out on ride A + return
   * on ride B, one proposal) instead of replacing it silently.
   */
  function openMerge(requestId: string, hostRideId: string, leg: MergeLeg, anchorLeg: "out" | "return" | null) {
    // The server extends an open draft or a sent, unanswered merge (REQ §13.102 d) - mirror it.
    const prev = proposals.find((p) => p.type === "merge" && (p.status === "draft" || p.status === "sent") && p.request_id === requestId);
    let payload = mergePayload(hostRideId, leg);
    let draftNote: "extends" | "replaces" | null = null;
    if (prev) {
      const prevLegs = mergePayloadLegs(prev.payload);
      const existing = prevLegs.length ? prevLegs : prev.ride_id ? [{ ride_id: prev.ride_id, leg: "both" as MergeLeg }] : [];
      const combined = combineMergeLegs(existing, { ride_id: hostRideId, leg });
      payload = mergePayloadFromLegs(combined.legs);
      draftNote = combined.replaced ? "replaces" : "extends";
    }
    setPendingSplit(splitIntent.current);
    setMergePrefillState({ requestId, rideId: payload.ride_id as string, type: "merge", payload, anchorLeg, draftNote, legRideId: hostRideId });
  }

  /**
   * REQ item 108 (R7B4): the TS twin refused a drop - the server decides (`merge_preview`, per leg). Returns the leg (and the
   * card anchor) to open the popup on: the preferred leg when the server accepts it, else the first leg it accepts
   * (a round trip whose "both" is too long may still ride "חזור" alone); `null` + a toast with the server's own reason when
   * no leg is allowed. A failed preview call falls back to the preferred leg (the popup then shows the twin's verdict).
   */
  async function serverMergeLeg(hostId: string, req: WeekRequestRow, preferred: MergeLeg, anchor: "out" | "return" | null): Promise<{ leg: MergeLeg; anchor: "out" | "return" | null } | null> {
    const preset = mergeLegOptions(req).preset;
    const order: MergeLeg[] = preset ? [preset] : [...new Set<MergeLeg>([preferred, "both", "out", "return"])];
    let firstRefusal: string | null = null;
    for (const leg of order) {
      let server;
      try { server = await fetchMergePreview(hostId, req.id, leg); } catch { return { leg: preferred, anchor }; }
      if (!server) return { leg: preferred, anchor };
      if (server.ok || server.waivable) return { leg, anchor: leg === "return" ? "return" : leg === "out" && anchor === "return" ? null : anchor };
      firstRefusal ??= mergeRefusalText(server.code, server.turnaroundSide, server.needs);
    }
    toast.error(firstRefusal ?? he.mergedRide.invalid.unknown);
    return null;
  }

  /**
   * REQ §13.94 (G10): take an added person out of a merged ride. A draft merge is discarded, a
   * sent/accepted one withdrawn, an applied one un-merged (`unmerge_request`: the request returns
   * to the unmet list and the person is notified).
   */
  async function removeAddedPerson(rideId: string, requestId: string, name: string): Promise<boolean> {
    const ride = rides.find((r) => r.id === rideId);
    const pending = proposals.find((p) => p.type === "merge" && p.request_id === requestId && p.ride_id === rideId && ["draft", "sent", "accepted"].includes(p.status));
    try {
      if (pending?.status === "draft") await recordUndo(U.discardDraft, () => discardProposalMutation.mutateAsync({ proposalId: pending.id, departmentId, weekStart }));
      else if (pending) await recordUndo(U.withdrawProposal, () => withdrawProposalMutation.mutateAsync({ proposalId: pending.id, departmentId, weekStart }));
      else if (ride?.version != null) await recordUndo(U.unmerge, () => unmergeRequestMutation.mutateAsync({ rideId, requestId, expectedVersion: ride.version!, departmentId, weekStart }));
      else return false;
      setSelectedRideId(null);
      toast.success(tv("mergedRide.removed", { name, host: rideTitleName(ride) }));
      return true;
    } catch { /* toast shown by the mutation */ return false; }
  }

  /** Names for the questions: a ride's driver (else its first requester), and its car. */
  function rideTitleName(ride: BoardRide | undefined): string {
    if (!ride) return "";
    return ride.driver_name ?? servedOf(ride).find((entry) => entry.role === "driver")?.requester ?? servedOf(ride)[0]?.requester ?? "";
  }
  const carNameOf = (carId: string | null | undefined) => carsData.find((c) => c.id === carId)?.name ?? "";

  /**
   * REQ §13.161 (c): "לפצל את הנסיעה?" - asked before any way of taking a guest out of a merged ride (chip drag, the
   * sheet's "הוצא"); only a confirmed answer runs `removeAddedPerson`.
   */
  async function askAndRemoveAddedPerson(rideId: string, requestId: string, name: string): Promise<boolean> {
    const ride = rides.find((r) => r.id === rideId);
    const baseEntry = ride ? (servedOf(ride).find((entry) => entry.role === "driver") ?? servedOf(ride)[0]) : undefined;
    const baseRequest = baseEntry ? requestsData.find((r) => r.id === baseEntry.request_id) : undefined;
    const outcome = ride?.starts_at && ride.ends_at ? splitOutcome({ starts_at: ride.starts_at, ends_at: ride.ends_at }, baseRequest) : null;
    const answer = await askDrop({ kind: "split", guest: name, host: rideTitleName(ride), outcome });
    if (answer !== "yes") return false;
    // Silent drops item 3: someone else gets on / off at the guest's places - asked before they leave the route
    if (!(await confirmRidersLosingPlaces(rideId, guestRoutePoints(parseRideRoute(ride?.route), requestId)))) return false;
    return removeAddedPerson(rideId, requestId, name);
  }

  /** Runs `next` once the merge popup is confirmed: first the pending split (a guest moved from another ride), if any. */
  async function afterSplit(next: () => void | Promise<void>) {
    if (pendingSplit) {
      const removed = await removeAddedPerson(pendingSplit.rideId, pendingSplit.requestId, pendingSplit.name);
      if (!removed) return;
      setPendingSplit(null);
    }
    await next();
  }

  /**
   * REQ §13.94 (G10) / §13.161 (c): a guest chip was dragged off a merged block. Dropped on another ride: one question
   * ("להעביר את X לנסיעה של Y?"), then the merge popup, and the split runs only when that popup is confirmed.
   * Dropped anywhere else: "לפצל את הנסיעה?" first; on the unmet list that is all, on a car the ordinary unmet
   * placement path follows.
   */
  async function handleGuestDrop(guest: { requestId: string; rideId: string; name: string }, target: GuestDropTarget) {
    setGuestHover(null);
    const request = board.boardRequests.find((r) => r.id === guest.requestId);
    const servedLeg = rides.flatMap((ride) => servedOf(ride)).find((entry) => entry.request_id === guest.requestId)?.leg;
    const placeItem = (): UnmetListItem | null => {
      if (!request) return null;
      const view = isDropOffWithPickup(request) && (servedLeg === "out" || servedLeg === "return") ? legView(request, servedLeg) : request;
      return { request: view, leg: undefined, destinationName: request.destination_resolved_name ?? "—" };
    };
    const targetHostId = target.kind === "car" ? target.hostRideId : undefined;
    const targetHost = targetHostId ? rides.find((r) => r.id === targetHostId && r.status !== "cancelled") : undefined;
    const fromRide = rides.find((r) => r.id === guest.rideId);
    if (target.kind === "car" && targetHost && guestDropQuestion({ guestRideId: guest.rideId, hostRideId: targetHostId, hostIsLiveRide: true }) === "transfer") {
      const answer = await askDrop({ kind: "transfer", guest: guest.name, host: rideTitleName(targetHost), from: rideTitleName(fromRide), car: carNameOf(targetHost.car_id) });
      if (answer !== "yes") return;
      if (!(await confirmRidersLosingPlaces(guest.rideId, guestRoutePoints(parseRideRoute(fromRide?.route), guest.requestId)))) return;
      const item = placeItem();
      if (!item) return;
      splitIntent.current = { rideId: guest.rideId, requestId: guest.requestId, name: guest.name };
      try { await handlePlaceUnmetRequest(item, target.carId, target.minutes, target.hostRideId); } finally { splitIntent.current = null; }
      return;
    }
    const removed = await askAndRemoveAddedPerson(guest.rideId, guest.requestId, guest.name);
    if (!removed || target.kind === "unmet") return;
    const item = placeItem();
    if (!item) return;
    await handlePlaceUnmetRequest(item, target.carId, target.minutes, target.hostRideId);
  }

  /** "שלח" on a draft: the composer on that draft, whose send is the existing `send_proposal`. */
  function sendDraft(proposal: ProposalRow) {
    setSelectedProposalId(null);
    openComposer({ requestId: proposal.request_id as string, rideId: proposal.ride_id, type: proposal.type, payload: (proposal.payload ?? {}) as Record<string, unknown>, proposalId: proposal.id });
  }

  /** "ערוך": the composer editable again, prefilled from the draft; saving supersedes the old draft. */
  function editDraft(proposal: ProposalRow) {
    setSelectedProposalId(null);
    openComposer({ requestId: proposal.request_id as string, rideId: proposal.ride_id, type: proposal.type, payload: (proposal.payload ?? {}) as Record<string, unknown> });
  }

  async function discardDraft(proposal: ProposalRow) {
    try {
      await recordUndo(U.discardDraft, () => discardProposalMutation.mutateAsync({ proposalId: proposal.id, departmentId, weekStart }));
      setSelectedProposalId(null);
      toast.success(he.boardDrafts.discarded);
    } catch { /* toast shown by the mutation */ }
  }

  /** REQ §13.138 (b) "סיכמנו": applies the draft with no proposal; a stale draft is withdrawn with its reason. */
  async function agreeProposalById(proposalId: string) {
    try {
      const at = board.ridesQuery.dataUpdatedAt;
      const result = await recordUndo(U.agreed, () => agreeOfflineMutation.mutateAsync({ proposalId, departmentId, weekStart }));
      setSelectedProposalId(null);
      // RT1: an applied merge / shift may leave its ride looking like a round trip with the way back unplaced.
      const appliedRideId = proposals.find((p) => p.id === proposalId)?.ride_id;
      if (result.status === "applied" && appliedRideId) setRoundTripCheck({ rideId: appliedRideId, at });
      if (result.status === "applied") toast.success(he.boardDrafts.agreedApplied);
      else if (result.status === "waiting") toast.info(tv("boardDrafts.agreedWaiting", { names: waitingNames(result.waitingFor) }));
      else toast.warning(tv("boardDrafts.agreedStale", { reason: refusalReasonText(result.reason) }));
    } catch { /* toast shown by the mutation */ }
  }

  /** REQ §13.138 (f): the requesters of the proposals a waiting one waits for. */
  function waitingNames(proposalIds: readonly string[]): string {
    const ids = new Set(proposalIds);
    const names = proposals.filter((p) => ids.has(p.id))
      .map((p) => requestsData.find((r) => r.id === p.request_id)?.requester_full_name ?? "")
      .filter((name) => name !== "");
    return [...new Set(names)].join(", ");
  }

  function agreeOffline(proposal: ProposalRow) {
    return agreeProposalById(proposal.id);
  }

  async function withdrawSent(proposal: ProposalRow) {
    try {
      await recordUndo(U.withdrawProposal, () => withdrawProposalMutation.mutateAsync({ proposalId: proposal.id, departmentId, weekStart }));
      setSelectedProposalId(null);
      toast.success(he.boardDrafts.withdrawn);
    } catch { /* toast shown by the mutation */ }
  }

  /**
   * REQ §13.126 g: the other leg of a kept-car trip, when it is not on a ride yet — as the unmet card it would be, with its
   * start in minutes of the shown day. `null` for anything else.
   */
  function keepCarTwinLeg(item: UnmetListItem): { item: UnmetListItem; minutes: number } | null {
    if (!item.leg) return null;
    const full = requestsData.find((r) => r.id === item.request.id);
    if (!full?.keep_car_at_destination) return null;
    const other = item.leg === "out" ? "return" : "out";
    const covered = rides.some((ride) => ride.status !== "cancelled" && servedOf(ride).some((entry) =>
      entry.request_id === full.id && (entry.leg === other || entry.leg === "both")));
    if (covered) return null;
    const view = legView(full, other);
    const start = requestStart(view);
    if (!start || dateKey(start) !== selectedDay) return null;
    return {
      item: { ...item, request: view, leg: other },
      minutes: isoToDayMinutes(start, selectedDay),
    };
  }

  /** Assign a request leg or prepare a proposal when sharing/relay coordination is required. */
  async function handlePlaceUnmetRequest(item: UnmetListItem, carId: string, minutes: number, droppedOnRideId?: string, chainedLeg = false) {
    setUnmetDragHover(null);
    const req = item.request;
    if (carId.startsWith("phantom:")) return;
    if (!requestStart(req) || dateKey(requestStart(req)!) !== selectedDay) {
      toast.error(he.sadranBoard.wrongDay); return;
    }
    if (privateCarBlocks(dropCtx, carId, req.requester_id)) { toast.error(he.sadranBoard.privateCarNotTarget); return; }
    if (!(await confirmOwnCarMove(carId, req.requester_id, req.requester_full_name))) return;
    // PS1 (owner 2026-11-22): the person already rides at these hours as a "+ נוסעים" passenger - the shared question first
    const ridingAsAdded = item.ridingAsAdded;
    if (ridingAsAdded && !chainedLeg && droppedOnRideId !== ridingAsAdded.rideId) {
      const goAhead = await askPersonBusy({ personId: req.requester_id, name: req.requester_full_name ?? "", rides: [
        { rideId: ridingAsAdded.rideId, driverName: ridingAsAdded.driverName, isDriver: false, startsAt: ridingAsAdded.startsAt, endsAt: ridingAsAdded.endsAt },
      ] });
      if (!goAhead) return;
    }
    // R2B7: a drop on a draft block is refused; a drop on a pending-merge block means its ride.
    if (droppedOnRideId?.startsWith("draft:")) { toast.error(he.sadranBoard.dropOnDraftBlock); return; }
    // DB3: dropping onto a held (faded) ride is an ordinary drop on the car; the refusal names the proposal.
    if (droppedOnRideId?.startsWith("held:")) droppedOnRideId = undefined;
    if (droppedOnRideId?.startsWith("merge:")) {
      droppedOnRideId = proposals.find((p) => p.id === droppedOnRideId!.slice(6))?.ride_id ?? undefined;
    }
    // REQ §13.111 (a): a large-luggage request on a car without a large trunk - ask first, send the waiver with the placement.
    const waiver = { allowSmallTrunk: false };
    const askSmallTrunk = async (): Promise<boolean> => {
      if (!needsLargeTrunk(req) && !needsTowHitch(req)) return true;
      const target = droppedOnRideId ? dropCtx.rides.find((r) => r.id === droppedOnRideId) : undefined;
      const holder = target ? servedOf(target).find((entry) => entry.tow_hitch && !entry.luggage_waived) : undefined;
      const asked = await confirmSmallTrunk(
        carId,
        [{ requestId: req.id, name: req.requester_full_name, luggage: needsLargeTrunk(req), tow: needsTowHitch(req) }],
        { tow: target ? towCountOf(target) : 0, towHolder: holder?.requester ?? null },
      );
      waiver.allowSmallTrunk = asked.waived;
      return asked.ok;
    };
    // OB1: a multi-day request is placed whole - every day on this car; the server refuses when the
    // car is not free on all of them (`series_car_unavailable`).
    if (req.series_id && !droppedOnRideId) {
      if (!(await askSmallTrunk())) return;
      try {
        await recordUndo(U.seriesPlaced, () => placeSeriesMutation.mutateAsync({ seriesId: req.series_id!, carId, allowSmallTrunk: waiver.allowSmallTrunk, departmentId, weekStart }));
        toast.success(he.sadranBoard.seriesPlaced);
      } catch { /* The mutation shows the error. */ }
      return;
    }
    let window = unmetCandidateWindow(dropCtx, item, minutes, false, carId);
    if (!window || !department?.home_destination_id) {
      toast.error(he.sadranBoard.invalidWindow);
      return;
    }
    // R2B7: a drop ON a ride (any trip type) is a merge attempt: the merge flow when valid, else the reason.
    const dropHost = droppedOnRideId ? rides.find((ride) => ride.id === droppedOnRideId && ride.status !== "cancelled" && ride.car_id === carId && !servedOf(ride).some((entry) => entry.request_id === req.id)) : undefined;
    if (dropHost?.id && dropHost.starts_at && dropHost.ends_at && !isReservation(dropHost)) {
      // R3B20: a round-trip guest (no preset leg, not a single-leg card) joins both legs when both fit.
      let mergeLeg = mergeLegForCard(req, item.leg ?? null);
      if (!item.leg && !mergeLegOptions(req).preset && mergeRefusalReason(dropCtx, dropHost, req, "both") === null) mergeLeg = "both";
      const refusal = mergeRefusalReason(dropCtx, dropHost, req, mergeLeg);
      if (refusal === "private_car") { toast.error(he.mergedRide.invalid[refusal]); return; }
      let openLeg = mergeLeg;
      let openAnchor: "out" | "return" | null = item.leg ?? null;
      if (refusal) {
        // R7B4: the twin is only advisory - the server's per-leg verdict decides whether (and on which leg) the popup opens.
        const chosen = await serverMergeLeg(dropHost.id, req, mergeLeg, openAnchor);
        if (!chosen) return;
        openLeg = chosen.leg; openAnchor = chosen.anchor;
      }
      // REQ §13.94 (G10): the popup shows the merged ride; the payload is legs only (the host keeps its start).
      openMerge(req.id, dropHost.id, openLeg, openAnchor);
      return;
    }
    const connects = connectsOtherLeg(dropCtx, item, carId);
    window = unmetCandidateWindow(dropCtx, item, minutes, !connects, carId);
    if (!window) { toast.error(he.sadranBoard.invalidWindow); return; }
    if (carInactive(dropCtx, carId)) { toast.error(he.sadranBoard.maintenanceUnavailable); return; }
    // R2B7: never create a ride that overlaps another ride on the car (reservations and blocks included).
    // R16B1: the drop checks' view - a drafted ride stands at its draft's time, its old time is free.
    const inTheWay = dropCtx.rides.filter((ride) => ride.car_id === carId && ride.status !== "cancelled" && ride.starts_at && ride.ends_at
      && wouldOverlap(window!, [{ startsAt: ride.starts_at, endsAt: ride.ends_at }], 0));
    // SB5: only one "שמירת זמן" in the way is asked about below; anything else is refused.
    const held = inTheWay.length === 1 ? rides.find((ride) => ride.id === inTheWay[0]!.id && isReservation(ride)) : undefined;
    if (inTheWay.length && !held) {
      // R7B10: a plain placement (nothing to merge into) - never worded as a merged ride.
      toast.error(he.sadranBoard.placementOverlap); return;
    }
    if (!seatsFit(dropCtx, carId, connects ? { adults: req.adults, childSeats: req.child_seats, boosters: req.boosters } : unmetRequestPassengers(req))) {
      toast.error(he.sadranBoard.dragInvalidSeatsToast);
      return;
    }
    // QB23: the car must be at the request's origin when the window starts - refuse instead of
    // offering a shift/placement onto a car parked elsewhere (a connected pair's own other leg is exempt).
    const dropOrigin = legStartPlaceId(req, dropCtx.homeDestinationId);
    let allowChainBreak = false;
    if (!connects && dropOrigin && originMismatch(dropCtx, carId, dropOrigin, window.startsAt)) {
      if (tripTypeOf(req) !== "one_way") { toast.error(he.sadranBoard.carNotAtOriginToast); return; }
      // R20H3 (owner 2026-11-15): a one-way leg from where the car is not standing is the Sadran's call too - asked, not refused.
      const carAtId = carLocationAt(dropCtx, carId, window.startsAt);
      const carAt = (board.destinationsQuery.data ?? []).find((d) => d.id === carAtId)?.name ?? he.sadranBoard.chainBreakElsewhere;
      const answer = await new Promise<false | "one" | "both">((resolve) => setChainBreakAsk({
        car: carsData.find((c) => c.id === carId)?.name ?? "", place: req.origin_resolved_name ?? "", nextStart: "", nextPlace: "", partner: null, carAt, resolve }));
      if (!answer) return;
      allowChainBreak = true;
    }
    if (!connects && chauffeurCarElsewhere(dropCtx, req, carId, window.startsAt)) {
      toast.error(he.sadranBoard.carNotAtOriginToast); return;
    }
    // Placement by the member-facing trip type and the request's own places (REQ §13.93).
    const placement = unmetPlacement(dropCtx, req, carId, window.startsAt);
    if (!placement) { toast.error(he.sadranBoard.invalidWindow); return; }
    // CH1 (REQ §13.93): leaving the car where its next ride does not start is the Sadran's call — asked, not refused.
    const stranded = !connects && tripTypeOf(req) === "one_way" && req.destination_id
      ? strandedNextRide(dropCtx, carId, req.destination_id, window.endsAt) : null;
    if (stranded?.starts_at) {
      const withinFlex = requestWithinFlex(req, window.startsAt, window.endsAt);
      // R20H3 (owner 2026-11-14): an unplaced return leg from there that fits the car too is offered with it.
      const partner = withinFlex ? await fetchOneWayPartner(req.id, carId, window.startsAt).catch(() => null) : null;
      const ask = { car: carsData.find((c) => c.id === carId)?.name ?? "", place: req.destination_resolved_name ?? "",
        nextStart: formatTime(new Date(stranded.starts_at)), nextPlace: stranded.origin_name ?? "",
        nextDay: formatDayDate(stranded.starts_at), nextName: rideTitleName(stranded), partner };
      const answer = await new Promise<false | "one" | "both">((resolve) => setChainBreakAsk({ ...ask, resolve }));
      if (!answer) return;
      if (answer === "both" && partner) {
        const outDepartAt = window.startsAt;
        try {
          let placed = await placeOneWayPairMutation.mutateAsync({ outId: req.id, returnId: partner.request_id, carId, outDepartAt, departmentId, weekStart });
          undoStack.push({
            label: req.requester_full_name ?? placed.out_ride_id,
            run: async () => {
              for (const rideId of [placed.return_ride_id, placed.out_ride_id]) {
                await unassignRideMutation.mutateAsync({ rideId, expectedVersion: await fetchRideVersion(rideId), departmentId, weekStart });
              }
            },
            redo: async () => { placed = await placeOneWayPairMutation.mutateAsync({ outId: req.id, returnId: partner.request_id, carId, outDepartAt, departmentId, weekStart }); },
          });
          toast.success(tv("sadranBoard.dragPlacedToast", { car: ask.car, start: formatMinutes(minutes) }));
        } catch { /* The mutation shows the error. */ }
        return;
      }
      allowChainBreak = true;
    }
    if (!(await askSmallTrunk())) return;
    if (!requestWithinFlex(req, window.startsAt, window.endsAt)) {
      // R24U4 (owner 2026-12-01): off the request's hours onto a "שמירת זמן" asks the same "override?" question as an
      // exact-time drop; the answer is applied (one board undo) and the request's hours are then shifted to fit as usual.
      if (held) {
        const reservation = await askAboutReservation(held, { starts_at: window.startsAt, ends_at: window.endsAt });
        if (!reservation) return;
        try {
          await recordUndo(reservation.trimmed ? he.dropAsk.override.trim : he.dropAsk.override.remove, async () => {
            if (reservation.trimmed) await editRideMutation.mutateAsync({ input: reservation.trimmed, expectedVersion: reservation.version, departmentId, weekStart });
            else await unassignRideMutation.mutateAsync({ rideId: reservation.id, expectedVersion: reservation.version, departmentId, weekStart });
          });
        } catch { return; /* The mutation shows the error. */ }
      }
      goToComposer({ requestId: req.id, rideId: null, type: "shift", payload: { ...unmetShiftPayload(req, carId, window, placement, item.leg), ...(waiver.allowSmallTrunk ? { allow_small_trunk: true } : {}), ...(allowChainBreak ? { allow_chain_break: true } : {}) } });
      return;
    }
    try {
      const placeInput: EditRideInput = {
        department_id: departmentId,
        week_start: weekStart,
        car_id: carId,
        starts_at: window.startsAt,
        ends_at: window.endsAt,
        origin_id: placement.originId,
        destination_id: placement.destinationId,
        driver_id: placement.driverIsRequester ? req.requester_id : null,
        needs_driver: !placement.driverIsRequester,
        // RC1B1: no `allow_conflict` - the board refused an overlap above, so a collision the server finds (its own
        // widening of a chauffeur leg, or another Sadran's write a moment ago) is refused, never saved as a conflict.
        is_pinned: true,
        pin_reason: "SADRAN_MANUAL",
        served: [{ request_id: req.id, ...placement.served }],
        ...(waiver.allowSmallTrunk ? { allow_small_trunk: true } : {}),
      };
      if (held) {
        const reservation = await askAboutReservation(held, placeInput);
        if (!reservation) return;
        // one transaction, so the board's own undo restores both
        await recordUndo(req.requester_full_name ?? "", () => overReservationMutation.mutateAsync({ input: placeInput, reservation, departmentId, weekStart }));
        toast.success(tv("sadranBoard.dragPlacedToast", { car: carNameOf(carId), start: formatTime(new Date(placeInput.starts_at)) })); // R23B4
        return;
      }
      let placedRideId = await editRideMutation.mutateAsync({ input: placeInput, departmentId, weekStart, explainRefusal: explainRefusalFor(carId, window) });
      // R2B7: undo works after a drop from the unmet list - it takes the placed ride back out (the request returns to the list).
      const undoEntry = {
        label: req.requester_full_name ?? placedRideId,
        run: async () => {
          const expectedVersion = await fetchRideVersion(placedRideId);
          await unassignRideMutation.mutateAsync({ rideId: placedRideId, expectedVersion, departmentId, weekStart });
        },
        redo: async () => { placedRideId = await editRideMutation.mutateAsync({ input: placeInput, departmentId, weekStart }); },
      };
      undoStack.push(undoEntry);
      const carName = carsData.find((c) => c.id === carId)?.name ?? "";
      const placedAt = placedStartVersusDrop(dropCtx, window, minutes);
      // R14B7: say so when the ride starts at another time than the drop (snapped to the requested time).
      toast.success(placement.driverIsRequester
        ? placedAt.moved
          ? tv("sadranBoard.dragPlacedMovedToast", { car: carName, start: formatMinutes(placedAt.startMinutes), asked: formatMinutes(minutes) })
          : tv("sadranBoard.dragPlacedToast", { car: carName, start: formatMinutes(minutes) })
        : connects ? he.connectedPair.saved : he.boardCoordination.standaloneSaved,
      // REQ §13.161 (c): joining a הקפצה's second leg onto the first leg's car keeps its toast and adds an undo - the same
      // reverse as the board's undo button (takes the placed ride out; the request returns to the list).
      connects ? { action: { label: he.common.cancel, onClick: () => { void undoStack.undoEntry(undoEntry).then((result) => { if (result) toast.success(tv("sadranBoard.undoToast", { label: result.label })); }).catch(() => undefined); } } } : undefined);
      // REQ §13.126 g (owner 2026-10-11): a kept-car trip's two legs go together — placing one leg also tries the other leg
      // on the same car at its own time (the server then connects them; a misfit is reported like any drop).
      const twin = !chainedLeg ? keepCarTwinLeg(item) : null;
      if (twin) await handlePlaceUnmetRequest(twin.item, carId, twin.minutes, undefined, true);
      else if (!chainedLeg && !item.leg && req.trip_type === "round_trip") {
        void suggestChain({ rideId: placedRideId, requestId: req.id, startsAt: window.startsAt, endsAt: window.endsAt, originId: req.origin_id ?? null,
          people: [`p:${req.requester_id}`, ...(req.companions ?? []).map((c) => `p:${c.profile_id}`)], alone: true });
      }
    } catch {
      // The mutation reports validation errors; keep the request on its phantom lane.
    }
  }

  /**
   * REQ §13.185 (g): the wording for a refused drop of `window` on `carId` - finds the ride or draft in the way among the
   * board's loaded data (`ignoreRideId`: the ride being moved). Null = keep the per-code message.
   */
  function explainRefusalFor(carId: string, window: { startsAt: string; endsAt: string }, ignoreRideId?: string) {
    return (error: AppError): RefusalToast | null => {
      const blocks: CarBlock[] = [
        // DB3: first, so a ride a sent proposal still holds is named as such.
        ...board.heldRides.flatMap(({ proposalId, ride }): CarBlock[] => ride.car_id === carId && ride.id !== ignoreRideId
          ? [{ startsAt: ride.starts_at!, endsAt: ride.ends_at!, isDraft: false, heldBy: proposalId, name: servedOf(ride)[0]?.requester ?? ride.driver_name ?? "" }]
          : []),
        ...dropCtx.rides.flatMap((ride): CarBlock[] => ride.car_id === carId && ride.id !== ignoreRideId && ride.status !== "cancelled" && ride.starts_at && ride.ends_at
          ? [{ startsAt: ride.starts_at, endsAt: ride.ends_at, isDraft: !!ride.id && board.draftByRideId.has(ride.id), openId: ride.id ?? undefined, name: servedOf(ride)[0]?.requester ?? ride.driver_name ?? "" }]
          : []),
        // a draft that places a request on its own (no ride yet) holds the car too (the server's draft hold)
        ...board.draftPlacements.flatMap((placement): CarBlock[] => placement.carId === carId && placement.type !== "merge" && !placement.replacesRideId
          ? [{ startsAt: placement.startsAt, endsAt: placement.endsAt, isDraft: true, openId: `draft:${placement.proposalId}`, name: requestsData.find((r) => r.id === placement.requestId)?.requester_full_name ?? "" }]
          : []),
      ];
      const obstacle = findObstacle(window, blocks, dropCtx.turnaroundMinutes ?? 0);
      const line = describeObstacle(error, obstacle);
      if (!line) return null;
      // DB2: a draft in the way can be opened straight from the refusal.
      const openId = obstacle?.isDraft ? obstacle.openId : undefined;
      if (obstacle?.heldBy) return { line, action: { label: he.sadranBoard.refusal.openProposal, onClick: () => setSelectedProposalId(obstacle.heldBy!) } };
      return { line, action: openId ? { label: he.sadranBoard.refusal.openDraft, onClick: () => handleRideClick(openId) } : undefined };
    };
  }

  /** Return every served request to the unmet board atomically. */
  /** REQ §13.105 c: "חבר לנסיעה אחת" - the drop-off ride and the pickup ride of one request become one ride. */
  async function handleJoinLegs(rideId: string, requestId: string) {
    const ride = rides.find((r) => r.id === rideId);
    if (!ride?.version) return;
    try {
      await recordUndo(U.joinLegs, () => joinLegsMutation.mutateAsync({ requestId, rideId, expectedVersion: ride.version!, departmentId, weekStart }));
      toast.success(he.sadranBoard.legsJoinedToast);
    } catch {
      // toast already shown by the mutation
    }
  }

  /** SB5: "לדרוס אותה?" - what to do with the reservation in the way of `window`; `null` = the Sadran does nothing. */
  async function askAboutReservation(held: (typeof rides)[number], window: { starts_at: string; ends_at: string }) {
    if (!held.id || held.version == null || !held.starts_at || !held.ends_at || !held.car_id || !held.origin_id || !held.destination_id) return null;
    const left = trimmedReservation({ startsAt: held.starts_at, endsAt: held.ends_at }, { startsAt: window.starts_at, endsAt: window.ends_at }, dropCtx.turnaroundMinutes ?? 30);
    const answer = await askDrop({ kind: "reservation", car: carsData.find((c) => c.id === held.car_id)?.name ?? "",
      start: held.starts_at, end: held.ends_at, names: peopleNames(peopleOf(held)), canTrim: !!left, note: held.notes });
    if (answer === "no") return null;
    const trimmed: EditRideInput | null = answer === "yes" && left ? {
      id: held.id, department_id: departmentId, week_start: weekStart, car_id: held.car_id, starts_at: left.startsAt, ends_at: left.endsAt,
      origin_id: held.origin_id, destination_id: held.destination_id, driver_id: held.driver_id, needs_driver: !!held.needs_driver,
      notes: held.notes ?? undefined, is_pinned: !!held.is_pinned, pin_reason: held.pin_reason, served: [],
    } : null;
    return { id: held.id, version: held.version, trimmed };
  }

  /**
   * SB5: a published ride moved onto hours where only one "שמירת זמן" stands on the car: ask what to do with it and do
   * both at once. `null` = not this case (the caller saves as usual); `"nothing"` = the Sadran left everything as it was.
   */
  async function moveOverReservation(nextInput: EditRideInput, expectedVersion: number | undefined, label: string,
    carLocationOk: () => Promise<boolean> = async () => true): Promise<"done" | "nothing" | null> {
    const moving = rides.find((r) => r.id === nextInput.id);
    // R23B1: a draft ride (unpublished day) is asked about too, not only a published one.
    if (!moving || expectedVersion == null) return null;
    const inTheWay = rides.filter((r) => r.id !== moving.id && r.car_id === nextInput.car_id && r.starts_at && r.ends_at
      && Date.parse(r.starts_at) < Date.parse(nextInput.ends_at) && Date.parse(nextInput.starts_at) < Date.parse(r.ends_at));
    const held = inTheWay[0];
    if (inTheWay.length !== 1 || !held || !isReservation(held) || !held.id || held.version == null || !held.starts_at || !held.ends_at
      || !held.car_id || !held.origin_id || !held.destination_id) return null;
    const reservation = await askAboutReservation(held, nextInput);
    if (!reservation) return "nothing";
    // R23B2: the move itself still asks "לשבץ בכל זאת?" when it puts the ride where the car is not standing.
    if (!(await carLocationOk())) return "nothing";
    try {
      await recordUndo(label, () => overReservationMutation.mutateAsync({
        input: nextInput, expectedVersion, reservation, departmentId, weekStart }));
      // R23B4: says where it went, not "within flexibility - updated on publish"
      toast.success(tv("sadranBoard.dragPlacedToast", { car: carNameOf(nextInput.car_id), start: formatTime(new Date(nextInput.starts_at)) }));
    } catch {
      return "nothing"; // toast already shown by the mutation
    }
    return "done";
  }

  async function handleUnassignRide(rideId: string) {
    const ride = rides.find((r) => r.id === rideId);
    if (!ride?.version) return;
    const reservation = isReservation(ride);
    try {
      const unassign = () => unassignRideMutation.mutateAsync({ rideId, expectedVersion: ride.version!, departmentId, weekStart });
      // a reservation keeps its own undo below (REQ §13.194); any other ride's requests come back by the board undo
      if (reservation) await unassign(); else await recordUndo(U.unassign, unassign);
      if (!reservation) { toast.success(he.sadranBoard.unassignedToast); return; }
      // REQ §13.194: a reservation serves no request - removing it deletes it, so say so and offer the undo at once.
      let version = 0;
      const undoEntry = {
        label: he.sadranBoard.reservationRemovedLabel,
        run: async () => { version = await restoreReservationMutation.mutateAsync({ rideId, departmentId, weekStart }); },
        redo: async () => { await unassignRideMutation.mutateAsync({ rideId, expectedVersion: version, departmentId, weekStart }); },
      };
      undoStack.push(undoEntry);
      toast.success(he.sadranBoard.reservationRemovedToast, {
        action: { label: he.common.cancel, onClick: () => { void undoStack.undoEntry(undoEntry).then((result) => { if (result) toast.success(tv("sadranBoard.undoToast", { label: result.label })); }).catch(() => undefined); } },
      });
    } catch {
      // toast already shown by the mutation
    }
  }

  function handleRideClick(id: string) {
    if (id.startsWith("change:")) {
      const change = (board.rideChangesQuery.data ?? []).find((change) => `change:${change.id}` === id);
      if (change) setSelectedRideId(change.is_planning ? id : change.ride_id);
      return;
    }
    if (id.startsWith("request:")) { setSelectedUnmetId(id.slice(8)); return; }
    // A draft block, or a sent/accepted merge ghost: its action sheet (REQ §13.94).
    // R8U2: a merge waiting for the guest's answer opens the host ride sheet (see mergeGhostClick.ts).
    if (id.startsWith("merge:")) {
      const target = mergeGhostTarget(proposals, id);
      if (target.kind === "ride") setSelectedRideId(target.rideId); else setSelectedProposalId(target.proposalId);
      return;
    }
    if (id.startsWith("draft:")) { setSelectedProposalId(id.slice(6)); return; }
    // DB3: the faded ride a sent proposal still holds opens that proposal.
    if (id.startsWith("held:")) { setSelectedProposalId(id.split(":")[1]!); return; }
    // O28-5 (REQ §13.161 b): a drafted ride opens like any ride; its sheet carries the draft banner.
    if (board.draftByRideId.has(id)) { setSelectedRideId(id); return; }
    // A ride with a sent/accepted shift proposal waiting for an answer: its proposal sheet (withdraw) (REQ §13.94).
    const awaiting = proposals.find((p) => p.type === "shift" && p.ride_id === id && (p.status === "sent" || p.status === "accepted"));
    if (awaiting) { setSelectedProposalId(awaiting.id); return; }
    setSelectedRideId(id);
  }

  /**
   * A ride's request(s) dropped onto `hostId`: the same path as dropping its unmet card - the server's `merge_preview`
   * decides which leg is allowed (its refusal is shown as a toast), then the merge popup opens.
   */
  async function attemptRideMerge(ride: BoardRide, hostId: string) {
    const driverEntry = servedOf(ride).find((s) => s.role === "driver") ?? servedOf(ride)[0];
    if (!driverEntry?.request_id) return;
    const host = rides.find((candidate) => candidate.id === hostId);
    if (!host?.starts_at || !host.ends_at) return;
    if (!host.driver_id || host.needs_driver) { toast.error(he.boardCoordination.mergeNeedsDriver); return; }
    const guestRequest = requestsData.find((r) => r.id === driverEntry.request_id);
    const invalidMerge = guestRequest ? mergeRefusalReason(dropCtx, host, guestRequest, driverEntry.leg ?? "both", [ride.id as string]) : null;
    if (invalidMerge === "private_car") { toast.error(he.mergedRide.invalid[invalidMerge]); return; }
    let openLeg: MergeLeg = driverEntry.leg ?? "both";
    let openAnchor: "out" | "return" | null = driverEntry.leg === "return" ? "return" : driverEntry.leg === "out" ? "out" : null;
    if (invalidMerge && guestRequest) {
      const chosen = await serverMergeLeg(hostId, guestRequest, openLeg, openAnchor);
      if (!chosen) return;
      openLeg = chosen.leg; openAnchor = chosen.anchor;
    }
    openMerge(driverEntry.request_id, hostId, openLeg, openAnchor);
  }

  /** Dropping a ride on the unmet list / a phantom lane removes its assignment: REQ §13.161 (c) asks first. */
  async function handleDropUnassign(rideId: string) {
    const ride = rides.find((r) => r.id === rideId);
    const name = ride ? (servedOf(ride).find((entry) => entry.role === "driver")?.requester ?? servedOf(ride)[0]?.requester ?? ride.driver_name ?? "") : "";
    const answer = await askDrop({ kind: "unplace", name, reservation: !!ride && isReservation(ride) });
    if (answer === "yes") await handleUnassignRide(rideId);
  }

  async function handleRideDrop(rideId: string, carId: string, startMinutes: number, droppedOnRideId?: string, resizedEndMinutes?: number, skipMergeAsk = false) {
    const originalRideId = rideId;
    const planningChange = (board.rideChangesQuery.data ?? []).find((change) => change.is_planning && `change:${change.id}` === rideId);
    if (planningChange) {
      if (carId.startsWith("phantom:") || !planningChange.ride_id) { await cancelRideChangeMutation.mutateAsync(planningChange.id); return; }
      rideId = planningChange.ride_id;
      resizedEndMinutes ??= startMinutes + (Date.parse(planningChange.ends_at) - Date.parse(planningChange.starts_at)) / 60_000;
    }
    if (rideId.startsWith("request:")) {
      const item = board.unmetItems.find((item) => unmetItemId(item) === rideId);
      if (item) await handlePlaceUnmetRequest(item, carId, startMinutes, droppedOnRideId);
      return;
    }
    if (carId.startsWith("phantom:")) { await handleDropUnassign(rideId); return; }
    const ride = rides.find((r) => r.id === rideId);
    if (!ride?.id || !ride.starts_at || !ride.ends_at || !ride.car_id || !ride.origin_id || !ride.destination_id) return;

    if (privateCarBlocksRide(dropCtx, ride, carId) || (droppedOnRideId && droppedOnRideId !== rideId && ride.needs_driver
      && privateCarBlocks(dropCtx, carId, servedOf(ride).map((e) => requestsData.find((r) => r.id === e.request_id)).find((r) => r)?.requester_id))) {
      toast.error(he.sadranBoard.privateCarNotTarget); return;
    }
    if (carId !== ride.car_id && !(await confirmOwnCarMove(carId, ride.driver_id, ride.driver_name ?? servedOf(ride).find((entry) => entry.requester)?.requester, !ride.driver_id))) return;
    // SB7: a "שמירת זמן" with people dropped on a ride offers them seats on it instead of the reservation.
    const joinHost = droppedOnRideId && droppedOnRideId !== rideId ? rides.find((candidate) => candidate.id === droppedOnRideId) : undefined;
    if (!skipMergeAsk && !planningChange && isReservation(ride) && joinHost?.id && joinHost.version != null && joinHost.car_id === carId
      && joinHost.driver_id && joinHost.status !== "cancelled" && !isReservation(joinHost) && peopleOf(ride).length > 0) {
      const answer = await askDrop({ kind: "join", host: rideTitleName(joinHost), car: carNameOf(carId), names: peopleNames(peopleOf(ride)) });
      if (answer === "alt") await handleRideDrop(originalRideId, carId, startMinutes, droppedOnRideId, resizedEndMinutes, true);
      if (answer !== "yes" || ride.version == null) return;
      try {
        await recordUndo(U.passengers, () => reservationIntoRideMutation.mutateAsync({
          reservationId: ride.id as string, reservationVersion: ride.version as number,
          rideId: joinHost.id as string, rideVersion: joinHost.version as number, departmentId, weekStart }));
        toast.success(he.addPassengers.added); // R23B4
      } catch {
        // toast already shown by the mutation
      }
      return;
    }
    // R3B2: a needs-driver ride dropped on another ride is always a merge attempt (the host may itself
    // need a driver: refused below), never a plain move.
    if (ride.needs_driver && droppedOnRideId && droppedOnRideId !== rideId && rides.some((other) => other.id === droppedOnRideId && other.car_id === carId)) {
      await attemptRideMerge(ride, droppedOnRideId);
      return;
    }
    // REQ §13.161 (c): a ride WITH a driver dropped on another ride asks first - merge (the same path as dropping its
    // request), just move here (an overlap, as before) or cancel. A drop on empty space stays a plain move.
    const askedHost = droppedOnRideId ? rides.find((candidate) => candidate.id === droppedOnRideId) : undefined;
    if (!skipMergeAsk && rideDropAsksMerge({
      ride, host: askedHost, droppedOnRideId, carId,
      draggedServesRequest: !!(servedOf(ride).find((s) => s.role === "driver") ?? servedOf(ride)[0])?.request_id,
      hostIsReservation: !!askedHost && isReservation(askedHost),
      isPlanningChange: !!planningChange,
    }) && askedHost) {
      const answer = await askDrop({ kind: "merge", guest: rideTitleName(ride), host: rideTitleName(askedHost), car: carNameOf(askedHost.car_id) });
      if (answer === "yes") await attemptRideMerge(ride, askedHost.id as string);
      else if (answer === "alt") await handleRideDrop(originalRideId, carId, startMinutes, droppedOnRideId, resizedEndMinutes, true);
      return;
    }

    // O28-5: a drafted ride is drawn (and dragged) at its draft's time; the drag edits the draft, not the ride.
    const drafted = board.draftByRideId.get(rideId);
    const draftProposal = drafted ? proposals.find((p) => p.id === drafted.proposalId) : undefined;
    const oldStartMinutes = isoToDayMinutes(drafted?.startsAt ?? ride.starts_at, selectedDay);
    const oldEndMinutes = isoToDayMinutes(drafted?.endsAt ?? ride.ends_at, selectedDay);
    const durationMinutes = oldEndMinutes - oldStartMinutes;
    const rawEndMinutes = resizedEndMinutes ?? startMinutes + durationMinutes;
    const newEndMinutes = rawEndMinutes === 1439 ? 1439 : Math.round(rawEndMinutes / 15) * 15;
    if (startMinutes < 0 || newEndMinutes > 1439 || newEndMinutes <= startMinutes) { toast.error(he.sadranBoard.invalidWindow); return; }

    const driverEntry = servedOf(ride).find((s) => s.role === "driver") ?? servedOf(ride)[0];
    const driverRequest = driverEntry ? requestsData.find((r) => r.id === driverEntry.request_id) : undefined;
    const newStartsAt = minutesIso(dropCtx, startMinutes);
    const newEndsAt = minutesIso(dropCtx, newEndMinutes);
    if (carInactive(dropCtx, carId)) { toast.error(he.sadranBoard.maintenanceUnavailable); return; }
    const servedRequests = servedOf(ride).map((entry) => requestsData.find((req) => req.id === entry.request_id)).filter((req): req is WeekRequestRow => !!req);
    const withinDepartFlex = servedRequests.every((req) => requestWithinFlex(req, newStartsAt, newEndsAt, servedOf(ride).find((entry) => entry.request_id === req.id)?.leg, ride.driver_id !== req.requester_id));
    // Owner 2026-10-11: my own ride (every request on it is mine) moves like a member's own drag — applied, never a
    // proposal to myself.
    const onlyMine = !!profileId && servedRequests.length > 0 && servedRequests.every((req) => req.requester_id === profileId);

    // Conflicts checked and reported in Hebrew *before* touching the DB
    // (owner bug report #2): overlap/buffer, maintenance and seat fit are checked here against the
    // *real* dropped time as an instant, advisory pre-check - the server re-checks on write
    // (`rides_before_write`, `assert_ride_seats_fit`) and its error is shown if it disagrees.
    // Location (the car chain) is NOT enforced: `assert_car_chain` inside `edit_ride` heals what it
    // can and `flag_car_chain_breaks` only flags the rest (a board warning, never a refusal).
    if (carId !== ride.car_id && !seatsFit(dropCtx, carId, passengersOf(ride))) {
      toast.error(he.sadranBoard.seatMismatchToast);
      return;
    }
    // REQ §13.111 (a): moving a ride with large luggage onto a car without a large trunk asks first.
    let allowSmallTrunk = false;
    if (carId !== ride.car_id && (luggageCountOf(ride) > 0 || towCountOf(ride) > 0)) {
      const asked = await confirmSmallTrunk(carId, servedOf(ride).filter((entry) => (entry.luggage || entry.tow_hitch) && !entry.luggage_waived).map((entry) => ({ requestId: entry.request_id, name: entry.requester, luggage: !!entry.luggage, tow: !!entry.tow_hitch })));
      if (!asked.ok) return;
      allowSmallTrunk = asked.waived;
    }
    // (the drop checks' view: a drafted ride stands at its draft's time, its old time is free - REQ §13.161 b)
    const otherRidesOnTargetCar = dropCtx.rides
      .filter((r) => r.id !== ride.id && r.car_id === carId && r.starts_at && r.ends_at)
      .map((r) => ({ startsAt: r.starts_at as string, endsAt: r.ends_at as string }));
    const hasCollision = wouldOverlap({ startsAt: newStartsAt, endsAt: newEndsAt }, otherRidesOnTargetCar, 0);
    // Owner 2026-11-19 (ריטה): a move that needs the member's consent goes to the server as a shift, which refuses to
    // leave the car where its next ride does not start - ask "לשבץ בכל זאת?" first, as a drop from the unmet list does
    // (CH1). Asked only when the move makes the break: a break the ride already had stays a board warning.
    const strandedAfterMove = strandedNextRide(dropCtx, carId, ride.destination_id, newEndsAt, ride.id);
    const strandedBefore = strandedNextRide(dropCtx, ride.car_id, ride.destination_id, ride.ends_at, ride.id);
    const newChainBreak = !!strandedAfterMove?.starts_at && strandedAfterMove.id !== strandedBefore?.id;
    // R23B2: the car stands elsewhere when the moved ride starts (and did not before the move).
    const placeAtNewStart = carPlaceBefore(dropCtx, carId, newStartsAt, ride.id);
    const placeAtOldStart = carPlaceBefore(dropCtx, ride.car_id, ride.starts_at, ride.id);
    const newOriginBreak = !!placeAtNewStart && placeAtNewStart !== ride.origin_id && placeAtOldStart === ride.origin_id;
    async function askCarLocation(): Promise<boolean> {
      if (newOriginBreak) {
        const carAt = (board.destinationsQuery.data ?? []).find((d) => d.id === placeAtNewStart)?.name ?? he.sadranBoard.chainBreakElsewhere;
        const answer = await new Promise<false | "one" | "both">((resolve) => setChainBreakAsk({
          car: carsData.find((c) => c.id === carId)?.name ?? "", place: ride!.origin_name ?? "", nextStart: "", nextPlace: "", partner: null, carAt, resolve }));
        if (!answer) return false;
      }
      return askChainBreak();
    }
    async function askChainBreak(): Promise<boolean> {
      if (!newChainBreak || !strandedAfterMove?.starts_at) return true;
      const answer = await new Promise<false | "one" | "both">((resolve) => setChainBreakAsk({
        car: carsData.find((c) => c.id === carId)?.name ?? "", place: ride!.destination_name ?? "",
        nextStart: formatTime(new Date(strandedAfterMove.starts_at as string)), nextPlace: strandedAfterMove.origin_name ?? "",
        nextDay: formatDayDate(strandedAfterMove.starts_at as string), nextName: rideTitleName(strandedAfterMove), partner: null, resolve }));
      return !!answer;
    }

    // Silent drops item 5 (owner 2026-11-24): a move that takes the trip's own stop past its stated hour asks first
    // (REQ item 246: a warning, never a refusal).
    const stopBreak = movedPastStopHour(driverRequest, driverEntry?.leg,
      { startsAt: drafted?.startsAt ?? ride.starts_at, endsAt: drafted?.endsAt ?? ride.ends_at }, { startsAt: newStartsAt, endsAt: newEndsAt });
    if (stopBreak && (await askDrop({ kind: "stopHour", stop: stopBreak })) !== "yes") return;

    if (drafted && draftProposal) {
      // Back inside the request's flexibility on its own car: the draft goes, the ride is moved there as usual.
      if (withinDepartFlex && carId === ride.car_id && !hasCollision) {
        try {
          if (draftProposal.status === "draft") await discardProposalMutation.mutateAsync({ proposalId: draftProposal.id, departmentId, weekStart });
          else await withdrawProposalMutation.mutateAsync({ proposalId: draftProposal.id, departmentId, weekStart });
        } catch { return; }
        toast.success(he.boardDrafts.movedBackDiscarded);
        if (newStartsAt === ride.starts_at && newEndsAt === ride.ends_at) return;
      } else if (driverRequest) {
        // Still beyond it: the same draft, updated (a new Sadran draft supersedes the old one - `create_proposal`).
        if (!(await askChainBreak())) return;
        const id = await saveDraft({
          requestId: driverRequest.id, rideId: ride.id, type: "shift",
          payload: { ...rideShiftPayload(ride, driverRequest, driverEntry?.leg, carId, newStartsAt, newEndsAt), ...(allowSmallTrunk ? { allow_small_trunk: true } : {}), ...(newChainBreak ? { allow_chain_break: true } : {}) },
        }, true);
        if (id) toast.success(he.boardDrafts.draftUpdated);
        return;
      } else return;
    }

    if (withinDepartFlex || onlyMine || (hasCollision && ride.status !== "draft")) {
      const prevInput: EditRideInput = {
        id: ride.id,
        department_id: departmentId,
        week_start: weekStart,
        car_id: ride.car_id,
        starts_at: ride.starts_at,
        ends_at: ride.ends_at,
        origin_id: ride.origin_id,
        destination_id: ride.destination_id,
        driver_id: ride.driver_id,
        needs_driver: !!ride.needs_driver,
        notes: ride.notes ?? undefined,
        is_pinned: !!ride.is_pinned,
        pin_reason: ride.pin_reason,
        served: servedToEditRideLegs(servedOf(ride)),
      };
      // Manual edits auto-pin (UX_FLOWS §4.2 "Pin 🔒 ... All manual edits
      // auto-pin"; REQUIREMENTS §7.1) — otherwise the very next re-solve
      // (or "auto-solve remaining") treats this Sadran-moved ride as an
      // ordinary solver-made draft and may delete it (owner bug report #5).
      const nextInput: EditRideInput = {
        ...prevInput,
        car_id: carId,
        starts_at: newStartsAt,
        ends_at: newEndsAt,
        is_pinned: true,
        // RC1B1: a planning conflict only where the board saw the collision; any other collision is refused.
        allow_conflict: hasCollision,
        pin_reason: prevInput.pin_reason ?? "SADRAN_MANUAL",
        ...(allowSmallTrunk ? { allow_small_trunk: true } : {}),
      };
      // Captured outside `applyMove` (a closure): TS's property-narrowing from the early
      // `!ride?.id` guard above does not carry into a nested function body.
      const undoLabel = ride.destination_name ?? ride.id;
      if (hasCollision && await moveOverReservation(nextInput, planningChange?.expected_version ?? ride.version ?? undefined, undoLabel, askCarLocation)) return;
      // R23M1 (owner 2026-11-29): a plain move that leaves the car away from where this ride starts, or where its next
      // ride starts, asks "לשבץ בכל זאת?" too (the server only flags it).
      if (!(await askCarLocation())) return;
      const applyMove = async () => {
        try {
          await editRideMutation.mutateAsync({ input: nextInput, expectedVersion: planningChange?.expected_version ?? ride.version ?? undefined, departmentId, weekStart, explainRefusal: explainRefusalFor(carId, { startsAt: newStartsAt, endsAt: newEndsAt }, rideId) });
          if (hasCollision && ride.status !== "draft") { toast.success(he.boardCoordination.planningSaved); return; }
          undoVersions.current.set(rideId, (ride.version ?? 0) + 1);
          toast.success(he.sadranBoard.dragAppliedToast);
          const movedTrip = chainTripOf(ride);
          if (movedTrip) void suggestChain({ ...movedTrip, startsAt: newStartsAt, endsAt: newEndsAt });
          undoStack.push({
            label: undoLabel,
            run: async () => {
              const expectedVersion = undoVersions.current.get(rideId) ?? (ride.version ?? 0) + 1;
              await editRideMutation.mutateAsync({ input: prevInput, expectedVersion, departmentId, weekStart });
              undoVersions.current.set(rideId, expectedVersion + 1);
            },
            // Redo: re-apply the same drag/resize/save edit that was just
            // reverted, symmetric to `run()` above (both read/write the same
            // `undoVersions` map so a redo followed by another undo keeps
            // using the right `expected_version`).
            redo: async () => {
              const expectedVersion = undoVersions.current.get(rideId) ?? (ride.version ?? 0) + 1;
              await editRideMutation.mutateAsync({ input: nextInput, expectedVersion, departmentId, weekStart });
              undoVersions.current.set(rideId, expectedVersion + 1);
            },
          });
        } catch {
          // toast already shown by the mutation (e.g. MDR03 "series_car_unavailable")
        }
      };
      // Multi-day request ("series", REQ §13.77): a car change drags every leg of the span
      // along (`edit_ride` calls `move_series` server-side) — confirm before dragging days
      // the Sadran cannot currently see. A time-only drag (same car) needs no extra
      // confirmation; the server's own MDR02 error explains a disallowed middle-leg time move.
      if (ride.series_id && carId !== ride.car_id) {
        const carName = carsData.find((c) => c.id === carId)?.name ?? "";
        setSeriesMoveConfirm({ carName, index: ride.series_index ?? 1, count: ride.series_count ?? 1, run: applyMove });
        return;
      }
      // R3B5: the live preview was red -> never apply silently.
      if (!isDropTargetValid(dropCtx, rideId, carId, startMinutes, newEndMinutes, droppedOnRideId)) {
        setInvalidDropConfirm({ run: applyMove });
        return;
      }
      await applyMove();
    } else if (driverRequest) {
      if (!(await askChainBreak())) return;
      toast(he.sadranBoard.dragBeyondFlexToast);
      goToComposer({
        requestId: driverRequest.id,
        rideId: ride.id,
        type: "shift",
        payload: { ...rideShiftPayload(ride, driverRequest, driverEntry?.leg, carId, newStartsAt, newEndsAt), ...(allowSmallTrunk ? { allow_small_trunk: true } : {}), ...(newChainBreak ? { allow_chain_break: true } : {}) },
      });
    }
  }

  function handleRideResize(rideId: string, edge: "start" | "end", minutes: number) {
    const ride = rides.find((r) => r.id === rideId);
    if (!ride?.car_id) return;
    // O28-5: a drafted ride resizes from its draft's time and car
    const drafted = board.draftByRideId.get(rideId);
    const oldStartMinutes = isoToDayMinutes(drafted?.startsAt ?? (ride.starts_at as string), selectedDay);
    const oldEndMinutes = isoToDayMinutes(drafted?.endsAt ?? (ride.ends_at as string), selectedDay);
    const newStart = edge === "start" ? minutes : oldStartMinutes;
    const newEnd = edge === "end" ? minutes : oldEndMinutes;
    if (newEnd <= newStart) return;
    void handleRideDrop(rideId, drafted?.carId ?? ride.car_id, newStart, undefined, newEnd);
  }

  function handleUnmetDecision(item: UnmetListItem, type: "deny" | "shift" | "external") {
    if (type === "shift") {
      // R5B3 / R6U1: the card's leg (a pickup card shifts the pickup only) and the car its suggestion named, if any —
      // the composer offers the free cars with it preselected.
      const suggested = item.solverInfo?.suggestions.find((s) => s.kind === "shiftBeyondFlex" || s.kind === "chainOneWay");
      const carId = suggested && "carId" in suggested ? suggested.carId : undefined;
      goToComposer({ requestId: item.request.id, rideId: null, type, payload: { ...(item.leg ? { leg: item.leg } : {}), ...(carId ? { car_id: carId } : {}) } });
      return;
    }
    goToComposer({ requestId: item.request.id, rideId: null, type, payload: type === "external" ? { hint: externalHintForCard(item.solverInfo?.suggestions) } : {} });
  }

  async function saveReservation() {
    if (!reservation || !department?.home_destination_id) return;
    const start = parseHHMM(reservation.start);
    const end = parseHHMM(reservation.end);
    if (reservation.kind === "move") {
      // REQ §13.103 b: from = where the car is at that time (never typed), to = the picked place.
      const atIso = start == null ? null : minutesIso(dropCtx, start);
      const fromPlaceId = atIso ? carLocationAt(dropCtx, reservation.carId, atIso) : null;
      if (start == null || end == null || end <= start || !atIso || !fromPlaceId || !reservation.toPlaceId) { toast.error(he.sadranBoard.invalidWindow); return; }
      try {
        await recordUndo(U.carMove, () => markCarMoveMutation.mutateAsync({ carId: reservation.carId, fromPlaceId, toPlaceId: reservation.toPlaceId!, at: atIso, minutes: end - start, peopleIds: reservation.memberIds, departmentId, weekStart }));
        setReservation(null); toast.success(he.sadranBoard.carMoveSaved);
      } catch { /* the mutation shows the error */ }
      return;
    }
    if (start == null || end == null || end <= start || !reservation.notes.trim()) { toast.error(he.sadranBoard.invalidWindow); return; }
    // First picked member = driver (owner A5, 2026-09-14); everyone else picked, plus any
    // picked children, become named `ride_passengers` once the ride itself exists.
    const { driverId, passengerMemberIds } = splitReservationDriverAndPassengers(reservation.memberIds);
    try {
      const home = department.home_destination_id;
      await recordUndo(U.reservation, async () => {
        const rideId = await editRideMutation.mutateAsync({ input: { department_id: departmentId, week_start: weekStart, car_id: reservation.carId,
          starts_at: minutesIso(dropCtx, start), ends_at: minutesIso(dropCtx, end), origin_id: home, destination_id: home,
          driver_id: driverId, served: [], notes: reservation.notes.trim(), is_pinned: true, pin_reason: "SADRAN_MANUAL" }, departmentId, weekStart });
        if (passengerMemberIds.length || reservation.childIds.length) {
          const passengers: RidePassengerInput[] = buildRidePassengerInputs(
            passengerMemberIds, reservation.childIds,
            reservationMembersQuery.data ?? [], reservationChildrenQuery.data ?? [],
          );
          try {
            // A brand-new ride's version always starts at 1 (`rides.version` default —
            // edit_ride()'s insert branch never touches it).
            await setRidePassengersMutation.mutateAsync({ rideId, expectedVersion: 1, passengers, departmentId, weekStart });
          } catch {
            toast.error(he.sadranBoard.reservationPeopleSaveFailed);
          }
        }
      });
      setReservation(null); toast.success(he.sadranBoard.reservationSaved);
    } catch { /* Mutation reports errors. */ }
  }

  function handleUnmetAction(item: UnmetListItem, suggestion: Suggestion | null) {
    if (!suggestion) {
      goToComposer({ requestId: item.request.id, rideId: null, type: "shift", payload: {} });
      return;
    }
    switch (suggestion.kind) {
      case "shiftWithinFlex":
        // Item 136 (e): a displacement (unplace / move other rides, then place) is a checklist the Sadran works by hand.
        if (isDisplacementSuggestion(suggestion)) setDisplacement({ item, suggestion });
        return;
      case "shiftBeyondFlex": {
        // REQ §13.136 (e): a series head's whole-span suggestion is a `series_span` shift, never single-day times.
        const spanPrefill = dropCtx.weekStartMs != null ? seriesSpanSuggestionPrefill(item.request.id, suggestion, dropCtx.weekStartMs) : null;
        if (spanPrefill) { goToComposer(spanPrefill); return; }
        // REQ §13.105 / QA run 6 R5B3: the card's own car (and, on one card of a split הקפצה, its leg) goes with the
        // shift, so accepting it places exactly that leg on that car (`_shift_place_on_car`) instead of leaving it unmet.
        goToComposer({
          requestId: item.request.id, rideId: null, type: "shift",
          payload: dropCtx.weekStartMs != null
            ? unmetShiftPayload(item.request, suggestion.carId, {
              startsAt: slotToIso(suggestion.window.start, dropCtx.weekStartMs), endsAt: slotToIso(suggestion.window.end, dropCtx.weekStartMs),
            }, undefined, item.leg)
            : { car_id: suggestion.carId, ...(item.leg ? { leg: item.leg } : {}) },
        });
        return;
      }
      case "convertToRoundTrip":
        goToComposer({ requestId: item.request.id, rideId: null, type: "shift", payload: {} });
        return;
      case "merge":
        // REQ §13.94: the suggestion path builds the same full payload as the drag path.
        goToComposer({ requestId: item.request.id, rideId: suggestion.hostRideId, type: "merge", payload: mergePayload(suggestion.hostRideId, defaultMergeLeg(item.request)) });
        return;
      case "splitLegs":
        goToComposer({ requestId: item.request.id, rideId: null, type: "merge", payload: {} });
        return;
      case "externalHint":
        goToComposer({ requestId: item.request.id, rideId: null, type: "external", payload: { hint: externalHintFromSuggestion(suggestion.hint) } });
        return;
      case "deny":
        goToComposer({ requestId: item.request.id, rideId: null, type: "deny", payload: {} });
        return;
      case "chainOneWay":
        // REQ §13.105 a: two members' complementary one-way legs - the Sadran sends a shift onto the car
        // left at X (SOLVER §3.15); never placed automatically.
        goToComposer({
          requestId: item.request.id, rideId: null, type: "shift",
          payload: { car_id: suggestion.carId, ...(dropCtx.weekStartMs != null ? { depart_at: slotToIso(suggestion.window.start, dropCtx.weekStartMs) } : {}) },
        });
        return;
      case "useAlternative":
        // REQ §13.112 (a): the member's plan B as a proposal of type `alternative` (SOLVER §3.15) - the Sadran sends or
        // drafts it; never automatic. The cars and the member's own two times; the plan's places come from the row.
        if (dropCtx.weekStartMs == null) return;
        goToComposer({
          requestId: item.request.id, rideId: null, type: "alternative",
          payload: {
            car_id: suggestion.carId,
            ...(suggestion.returnCarId ? { return_car_id: suggestion.returnCarId } : {}),
            depart_at: slotToIso(suggestion.departSlot, dropCtx.weekStartMs),
            ...(suggestion.returnSlot != null ? { return_at: slotToIso(suggestion.returnSlot, dropCtx.weekStartMs) } : {}),
          },
        });
        return;
      case "planBSwitch": {
        // REQ item 136 (g): the proposal goes to the OTHER member (their plan B / "אסתדר"), freeing the car for this request.
        if (dropCtx.weekStartMs == null) return;
        const switchPrefill = planBSwitchPrefill(suggestion, dropCtx.weekStartMs);
        if (switchPrefill) goToComposer(switchPrefill);
        return;
      }
      case "changeOrigin":
        // REQUIREMENTS §13.93 (ORIGINS_PLAN §3 "O4b"): the solver's "car free at a different
        // place" suggestion becomes an `origin` proposal — same send-from-the-board path as
        // every other suggestion kind (SOLVER §3.15).
        goToComposer({ requestId: item.request.id, rideId: null, type: "origin", payload: { origin_id: suggestion.originId, car_id: suggestion.carId } });
        return;
      default:
        return;
    }
  }

  const displacementSteps = displacement ? buildDisplacementSteps(displacement.suggestion, rides, displacement.item.request.id) : [];
  const displacementRideIds = checklistRideIds(displacementSteps);
  /** Minutes since the selected day's midnight of a solver slot (`null` while the week start is unknown). */
  function slotMinutesOnSelectedDay(slot: number): number | null {
    return dropCtx.weekStartMs == null ? null : isoToDayMinutes(slotToIso(slot, dropCtx.weekStartMs), selectedDay);
  }
  /** Same path as dragging the ride onto the target car at the suggested time. */
  async function displacementMove(step: Extract<ChecklistStep, { kind: "move" }>) {
    const rideId = step.rideIds[0];
    const minutes = slotMinutesOnSelectedDay(step.window.start);
    if (rideId && minutes != null) await handleRideDrop(rideId, step.toCarId, minutes);
  }
  /** Same path as dropping the request (or, for a multi-day trip, the whole series) on the car. */
  async function displacementPlace(step: Extract<ChecklistStep, { kind: "place" }>) {
    const minutes = slotMinutesOnSelectedDay(step.window.start);
    if (displacement && minutes != null) await handlePlaceUnmetRequest(displacement.item, step.carId, minutes);
  }

  async function handleUndo() {
    try {
      const result = await undoStack.undo();
      if (result) toast.success(tv("sadranBoard.undoToast", { label: result.label }));
      else toast(he.sadranBoard.undoNothing);
    } catch { /* Version conflicts are reported by the mutation. */ }
  }

  async function handleRedo() {
    try {
      const result = await undoStack.redo();
      if (result) toast.success(tv("sadranBoard.redoToast", { label: result.label }));
      else toast(he.sadranBoard.redoNothing);
    } catch { /* Version conflicts are reported by the mutation. */ }
  }

  // REQ §13.103 b: the car-move dialog shows where the car is at the chosen start time.
  const reservationStart = reservation ? parseHHMM(reservation.start) : null;
  const reservationFromId = reservation && reservationStart != null ? carLocationAt(dropCtx, reservation.carId, minutesIso(dropCtx, reservationStart)) : null;
  const reservationFromName = reservationFromId ? (board.destinationsQuery.data ?? []).find((d) => d.id === reservationFromId)?.name ?? null : null;

  const selectedPlanningChange = (board.rideChangesQuery.data ?? []).find((change) => change.is_planning && `change:${change.id}` === selectedRideId);
  const selectedRide = rides.find((r) => r.id === (selectedPlanningChange?.ride_id ?? selectedRideId)) ?? null;
  const selectedRideDriverName = selectedRide?.driver_name ?? null;
  const selectedUnmet = board.unmetItems.find((item) => unmetItemKey(item) === selectedUnmetId);
  const selectedWaitlistGroup = (board.waitlistGroupsQuery.data ?? []).find((group) => group.id === selectedGroupId) ?? null;

  return {
    moveOverReservation,
    selectedRideId,
    setSelectedRideId,
    selectedGroupId,
    setSelectedGroupId,
    selectedUnmetId,
    setSelectedUnmetId,
    carSwapPair,
    setCarSwapPair,
    mergePrefill,
    setMergePrefill,
    setMergeLeg,
    removeAddedPerson,
    handleGuestDrop,
    guestHover,
    setGuestHover,
    composeChoice,
    setComposeChoice,
    selectedProposal,
    setSelectedProposalId,
    reservation,
    setReservation,
    seriesMoveConfirm,
    setSeriesMoveConfirm,
    invalidDropConfirm,
    setInvalidDropConfirm,
    ownCarAsk,
    answerOwnCarAsk,
    chainBreakAsk,
    answerChainBreakAsk,
    roundTripPrompt,
    answerRoundTripPrompt,
    unmetDragHover,
    setUnmetDragHover,
    editRideMutation,
    markCarMoveMutation,
    reservationFromName,
    reservationFromId,
    setRidePassengersMutation,
    claimDriverMutation,
    cancelRideChangeMutation,
    cancelRideMutation,
    unassignRideMutation,
    handleJoinLegs,
    unmergeRequestMutation,
    undoStack,
    reservationMembersQuery,
    reservationChildrenQuery,
    goToComposer,
    openComposer,
    saveDraft,
    composeFromChoice,
    sendDraft,
    editDraft,
    discardDraft,
    agreeOffline,
    agreeChoice,
    waitingNames,
    withdrawSent,
    draftPending: createProposalMutation.isPending || agreeOfflineMutation.isPending || sendProposalMutation.isPending || proposalConflictsMutation.isPending,
    proposalActionPending: agreeOfflineMutation.isPending || discardProposalMutation.isPending || withdrawProposalMutation.isPending || unmergeRequestMutation.isPending,
    handlePlaceUnmetRequest,
    handleUnassignRide,
    handleDropUnassign,
    askAndRemoveAddedPerson,
    afterSplit,
    dropAsk,
    answerDropAsk,
    handleRideClick,
    handleRideDrop,
    handleRideResize,
    losingPlacesDialog,
    handleUnmetDecision,
    saveReservation,
    handleUnmetAction,
    displacement,
    setDisplacement,
    displacementSteps,
    displacementRideIds,
    displacementMove,
    displacementPlace,
    handleUndo,
    recordUndo,
    handleRedo,
    selectedPlanningChange,
    selectedRide,
    selectedRideDriverName,
    selectedUnmet,
    selectedWaitlistGroup,
  };
}
