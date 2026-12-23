// "My rides" week view (owner 2026-10-11, UX_FLOWS.md "/my week view"): turns what the member owns into
// `WeekGrid` blocks, one column per day. Pure — no React, no queries; `MyWeekView` feeds it and keeps the
// `target` of each block so a tap does what the same item does on the list view.
import type { WeekGridItemKind, WeekGridRide } from "@/components/WeekGrid";
import type { BoardRide } from "@/features/siddur/api";
import { isRideOfMine, type RelatedRideLabel } from "@/features/rides/myRides";
import { representativeRideTypeCode, rideViaNames, servedOf } from "@/features/rides/servedOf";
import { viewerSeriesDay } from "@/features/rides/viewerSeriesDay";
import { tv } from "@/i18n/he";
import { addedPeopleNames } from "@/features/rides/ridePeople";
import { richLinesText, rideDescriptionLines, type RichLine } from "@/lib/ridePublicDetails";
import { rideBlockLabel } from "@/lib/rideLabel";
import { viaLabel } from "@/lib/routeLabel";
import { dateKey } from "@/lib/time";

import type { MyRequestRow, TemplateSuggestion } from "../api";
import { enteredTimeLabels } from "../enteredTimes";
import { waitingFallbackLine } from "../fallbackLine";
import { isOthersRequest } from "../filedForOther";
import { windowSummary } from "../timeWindow";
import { whoText } from "../whoLabel";
import { displayStatus, originDestinationLabel } from "../myRequestsRows";
import { isAwaitingAnswer } from "../pendingProposal";
import { assignLanes } from "./assignLanes";
import { daySegments } from "./dayColumns";

/** What a tap on a block acts on — the list view's own item, never a copy. */
export type MyWeekTarget =
  | { type: "ride"; ride: BoardRide }
  | { type: "request"; row: MyRequestRow }
  | { type: "proposal"; row: MyRequestRow }
  | { type: "suggestion"; suggestion: TemplateSuggestion }
  | { type: "maintenance" };

export interface MyWeekBlock {
  block: WeekGridRide;
  target: MyWeekTarget;
}

/** Statuses the week view never draws: the owner's "cancelled, withdrawn and denied are hidden". */
const HIDDEN_REQUEST_STATUSES = new Set<MyRequestRow["status"]>(["cancelled", "withdrawn", "denied"]);

/**
 * Which block a request is, or `null` when it is not drawn as a request: hidden statuses, and a placed request
 * (assigned / merged) — that one is drawn as its ride. `external` (solved outside, still offered freed cars — owner
 * 2026-10-05: like waitlisted) shows as waiting. A partly placed request reads `waitlisted` through `displayStatus`.
 */
export function requestBlockKind(row: MyRequestRow, now: number = Date.now()): WeekGridItemKind | null {
  if (HIDDEN_REQUEST_STATUSES.has(row.status)) return null;
  const status = displayStatus(row);
  if (status === "assigned" || status === "merged") return null;
  if (status === "proposed") return row.pendingProposal && isAwaitingAnswer(row.pendingProposal, now) ? "proposal" : "request";
  if (status === "waitlisted" || status === "external") return "waiting";
  if (status === "submitted" || status === "draft") return "request";
  return null;
}

/**
 * A ride is mine when I am anywhere on it — driver, passenger/companion of a request, named or added person (owner
 * 2026-10-16) — or one of my requests is served by it. One rule with the list (`features/rides/myRides.ts`).
 */
export function isMyBoardRide(ride: BoardRide, profileId: string | undefined, myRequestIds: ReadonlySet<string>): boolean {
  return isRideOfMine(ride, profileId, myRequestIds);
}

/** The ride's route text, same recipe as the siddur grid (`rideBlockLabel`, multi-stop "· דרך …"). */
export function rideRouteLabel(ride: BoardRide, homeDestinationId: string | null | undefined): string {
  const served = servedOf(ride);
  const viaNames = rideViaNames(ride);
  const labelled = !(!served.length && ride.notes) && !!(homeDestinationId && ride.origin_id && ride.destination_id);
  const base = (!served.length && ride.notes) || (homeDestinationId && ride.origin_id && ride.destination_id
    ? rideBlockLabel({
      via: viaNames,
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
      })
    : (ride.destination_name ?? ""));
  const via = labelled ? "" : viaLabel(viaNames);
  return via ? `${base} · ${via}` : base;
}

/** "<car> · <route>" — the columns are days, so the car is part of the label. */
export function rideWithCarLabel(carName: string, route: string): string {
  return carName ? tv("myWeek.rideLabel", { car: carName, route }) : route;
}

export function rideBlocks(
  rides: readonly BoardRide[],
  dayKeys: readonly string[],
  labelOf: (ride: BoardRide) => string,
  /** My own requests by id: a ride serving one shows its "להגיע עד …" lines too (owner 2026-10-12). */
  myRequestsById?: ReadonlyMap<string, MyRequestRow>,
  extras: {
    /** Rides drawn as the siddur's "tight schedule" marker (`tightScheduleRideIds`). */
    tightIds?: ReadonlySet<string>;
    /** Read-only rides of my children / their other guardians (not mine): muted, named, never `isMine`. */
    related?: ReadonlyMap<string, readonly RelatedRideLabel[]>;
    /** REQ §13.177 (c): rides I only filed for someone else (ride id → their names): muted, "הוגשה עבור X", never `isMine`. */
    filedFor?: ReadonlyMap<string, string>;
    /** Owner 2026-10-16: the "!" be-back-on-time lines per ride id (already worded). */
    handoverLines?: ReadonlyMap<string, readonly string[]>;
    /** REQ item 248: rides with more people than seats (already worded). */
    seatsShort?: ReadonlyMap<string, string>;
    /** NS1: other people's rides on my car while it waits for my way back — an ordinary card, not mine. */
    others?: ReadonlySet<string>;
    /** R22U10: the signed-in member - their trip on a ride decides its "יום 1/2" marker. */
    viewerId?: string;
  } = {},
): MyWeekBlock[] {
  const out: MyWeekBlock[] = [];
  for (const ride of rides) {
    // A draft ride (unpublished day) reaches here only when it is mine as driver / named person (`isRideOfMine`).
    if (!ride.id || !ride.starts_at || !ride.ends_at || ride.status === "cancelled") continue;
    // "הוגשה עבור X" (I filed it) says more than "נסיעה של X" (family) when both hold.
    const filedForNames = extras.filedFor?.get(ride.id);
    const relatedNames = filedForNames !== undefined ? undefined : extras.related?.get(ride.id)?.map((entry) => entry.name).join(", ");
    const notMine = !!relatedNames || filedForNames !== undefined;
    const other = !!extras.others?.has(ride.id);
    const segments = daySegments(ride.starts_at, ride.ends_at, dayKeys);
    const label = filedForNames !== undefined
      ? `${tv("request.filedFor", { name: filedForNames })} · ${labelOf(ride)}`
      : relatedNames ? `${tv("myWeek.kidRideOf", { name: relatedNames })} · ${labelOf(ride)}` : labelOf(ride);
    // Owner 2026-10-11: the ride's public notes ("notes for everyone") and passengers, exactly as the siddur block shows
    // them — they explain what the app's fields cannot. A reservation's notes are already its label.
    const served = servedOf(ride);
    const myDetails = myRequestsById
      ? served.flatMap((entry) => {
          const row = entry.request_id ? myRequestsById.get(entry.request_id) : undefined;
          return row ? requestDetailLines(row) : [];
        })
      : [];
    const descriptionLines = [...[...new Set(myDetails)].map((text): RichLine => [{ text }]),
      ...(rideDescriptionLines(served.length ? ride.notes : null, served, { includeCompanions: true, addedNames: addedPeopleNames(ride, served), driverName: ride.needs_driver ? null : ride.driver_name }) ?? [])];
    const description = richLinesText(descriptionLines) || undefined;
    segments.forEach((segment, index) => {
      out.push({
        target: { type: "ride", ride },
        block: {
          id: index === 0 ? `ride:${ride.id}` : `ride:${ride.id}~${index}`,
          carId: segment.dayKey,
          startMinutes: segment.startMinutes,
          endMinutes: segment.endMinutes,
          label,
          description,
          descriptionLines: descriptionLines.length ? descriptionLines : undefined,
          isMine: !notMine && !other,
          muted: notMine,
          tightSchedule: !notMine && !other && !!extras.tightIds?.has(ride.id!),
          needsDriver: !!ride.needs_driver,
          handoverLines: !notMine ? extras.handoverLines?.get(ride.id!) : undefined,
          seatsShortWarning: extras.seatsShort?.get(ride.id!),
          rideTypeCode: representativeRideTypeCode(servedOf(ride)),
          ...viewerSeriesDay(ride, (id) => myRequestsById?.get(id), extras.viewerId),
        },
      });
    });
  }
  return out;
}

/**
 * The request's own time details, exactly as its `/my` card shows them (owner 2026-10-12: "להגיע עד 15:30" must be
 * visible at a glance on the week view too): how each end was entered (`enteredTimes.ts`) and a time window's summary.
 */
export function requestDetailLines(row: MyRequestRow): string[] {
  const entered = enteredTimeLabels({
    departAnchor: row.departAnchor,
    arriveBy: row.arriveBy,
    returnAnchor: row.returnAnchor,
    leaveDestAt: row.leaveDestAt,
    destinationName: row.destination,
    isPickup: row.tripType === "drop_off",
  });
  const window = windowSummary({ durationLocked: row.durationLocked, departAt: row.departAt, returnAt: row.returnAt, flexReturnLate: row.flexReturnLate });
  return [entered.out, entered.return, window].filter((line): line is string => !!line);
}

/** Where an unplaced request (or suggestion) sits: out time to return time, or a one-hour block at its only time. */
function requestSpan(row: { departAt: string | null; returnAt: string | null }): { start: string; end: string | null } | null {
  if (row.departAt) return { start: row.departAt, end: row.returnAt };
  if (row.returnAt) return { start: row.returnAt, end: null };
  return null;
}

export function requestBlocks(
  rows: readonly MyRequestRow[],
  dayKeys: readonly string[],
  homeDestinationId: string | null | undefined,
  now: number = Date.now(),
  /** Requests served by a ride drawn in this view (`servedOf`): one item per trip — their own block is skipped (owner 2026-10-16). */
  servedRequestIds: ReadonlySet<string> = new Set(),
  /** REQ §13.177 (c): the requester's name when I only filed the request for them ("הוגשה עבור X" before the label). */
  filedForNameOf: (row: MyRequestRow) => string | undefined = () => undefined,
  /** REQ §13.202: the owner's name for a request of someone who named me their editor ("נסיעה של X" before the label). */
  ownerNameOf: (row: MyRequestRow) => string | undefined = (row) => (isOthersRequest(row) ? row.editorOf ?? undefined : undefined),
): MyWeekBlock[] {
  const out: MyWeekBlock[] = [];
  // Owner 2026-10-13: a request on a day already gone is no useful information — only today onward (rides stay).
  const today = dateKey(now);
  for (const row of rows) {
    if (servedRequestIds.has(row.id)) continue; // series legs are separate rows here, each matched by its own id
    const kind = requestBlockKind(row, now);
    const span = requestSpan(row);
    if (!kind || !span) continue;
    const filedForName = filedForNameOf(row);
    // REQ §13.202 (j): a request only my child ties me to is "נסיעה של <child>", drawn muted (read-only).
    const childOnly = !!row.childOf && !row.editorOf;
    const ownerName = childOnly ? row.childOf! : ownerNameOf(row);
    const label = filedForName !== undefined
      ? `${tv("request.filedFor", { name: filedForName })} · ${originDestinationLabel(row, homeDestinationId)}`
      : ownerName !== undefined
        ? `${tv("myWeek.kidRideOf", { name: ownerName })} · ${originDestinationLabel(row, homeDestinationId)}`
        : originDestinationLabel(row, homeDestinationId);
    const description = [...requestDetailLines(row), kind === "proposal" ? null : waitingFallbackLine(row)].filter(Boolean).join("\n") || undefined;
    // Owner 2026-11-09: a request shows who rides, like a ride block (companions, children, guests, unnamed).
    const others = whoText([...(row.companionNames ?? []), ...(row.childNames ?? []), ...(row.guestNames ?? [])], row.extraAdults ?? 0, row.unnamedChildren ?? 0);
    daySegments(span.start, span.end, dayKeys).forEach((segment, index) => {
      if (segment.dayKey < today) return;
      out.push({
        target: kind === "proposal" ? { type: "proposal", row } : { type: "request", row },
        block: {
          id: index === 0 ? `${kind}:${row.id}` : `${kind}:${row.id}~${index}`,
          carId: segment.dayKey,
          startMinutes: segment.startMinutes,
          endMinutes: segment.endMinutes,
          label,
          description,
          passengerSummary: others ? tv("ridePublicDetails.companions", { names: others }) : undefined,
          othersRequest: (!childOnly && ownerName !== undefined) || undefined,
          muted: childOnly || undefined,
          kind,
          seriesIndex: row.seriesIndex,
          seriesCount: row.seriesCount,
        },
      });
    });
  }
  return out;
}

export function suggestionBlocks(
  suggestions: readonly TemplateSuggestion[],
  dayKeys: readonly string[],
  homeDestinationId: string | null | undefined,
): MyWeekBlock[] {
  const out: MyWeekBlock[] = [];
  for (const suggestion of suggestions) {
    const span = requestSpan(suggestion);
    if (!span) continue;
    const label = originDestinationLabel({ ...suggestion, destination: suggestion.destinationName ?? suggestion.destinationText ?? "" }, homeDestinationId);
    daySegments(span.start, span.end, dayKeys).forEach((segment, index) => {
      out.push({
        target: { type: "suggestion", suggestion },
        block: {
          id: `suggestion:${suggestion.templateId}:${suggestion.weekStart}${index === 0 ? "" : `~${index}`}`,
          carId: segment.dayKey,
          startMinutes: segment.startMinutes,
          endMinutes: segment.endMinutes,
          label,
          kind: "suggestion",
        },
      });
    });
  }
  return out;
}

/** Adds `lane`/`laneCount` to every block so items overlapping in one day sit side by side. */
/** A טיפול during one of my rides: a card of its own beside the ride (a tap does nothing). */
export function maintenanceCards(
  periods: readonly { id: string; starts_at: string; ends_at: string }[],
  dayKeys: readonly string[],
  label: string,
): MyWeekBlock[] {
  return periods.flatMap((period) => daySegments(period.starts_at, period.ends_at, dayKeys).map((segment, index) => ({
    target: { type: "maintenance" as const },
    block: { id: `upkeep:${period.id}~${index}`, carId: segment.dayKey, startMinutes: segment.startMinutes, endMinutes: segment.endMinutes, label, muted: true },
  })));
}

export function withLanes(blocks: readonly MyWeekBlock[]): MyWeekBlock[] {
  const lanes = assignLanes(blocks.map(({ block }) => ({ id: block.id, carId: block.carId, startMinutes: block.startMinutes, endMinutes: block.endMinutes })));
  return blocks.map((entry) => {
    const lane = lanes.get(entry.block.id);
    return lane ? { ...entry, block: { ...entry.block, lane: lane.lane, laneCount: lane.laneCount } } : entry;
  });
}

/**
 * The visible start of the grid: the department's `board_start_time`, or earlier (whole hour) when an item begins
 * before it — an early ride must never be clipped off the top.
 */
export function visibleStartMinutes(blocks: readonly MyWeekBlock[], boardStartMinutes: number): number {
  const earliest = blocks.reduce((min, { block }) => Math.min(min, block.startMinutes), Number.POSITIVE_INFINITY);
  return Math.min(boardStartMinutes, Number.isFinite(earliest) ? Math.floor(earliest / 60) * 60 : boardStartMinutes);
}
