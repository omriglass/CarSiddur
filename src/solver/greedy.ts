// src/solver/greedy.ts
//
// Ordered greedy assignment (docs/SOLVER.md §3.6). Places units — a single
// round-trip request, or a relay pair (§3.6.1) that must land on one car
// together — in score order, preferred time first, falling back to
// bestPlacementWithinFlex. Car choice is a 6-part deterministic key including a soft vehicle preference.
//
// Simplification (documented in docs/SOLVER.md §9): unpaired one-way relay
// requests and one-way passenger requests never enter this loop (an unpaired
// relay candidate is healed as a standalone chauffeur placement by
// `relay.ts`'s `chauffeurUnpairedRelayLegs` instead, run after this pass; a
// passenger leg has no car of its own) — they go straight to the unmet pool
// for suggestion generation until then.

import { carPreferenceRank } from './carPreference';
import { bestPlacementWithinFlex } from './flexibility';
import { busyWindowsFor, clearOf, type PersonBook } from './personBusy';
import type { RelayPair } from './relay';
import { reason } from './reasons';
import { memberName, placeName } from './names';
import {
  dayBoundsForSlot,
  eligibleDriverMemberId,
  formatSlotTime,
  slotsToMinutes,
  withinRequestDay,
  type NormalizedRequest,
  type SeriesLeg,
  type SeriesUnit,
} from './slots';
import { fits, slack, sum, needsFit, towCountField } from './seatFit';
import { CarTimeline } from './timeline';
import type { Assignment, Car, Request, SolverInput, Window } from './types';

export interface Unit {
  kind: 'single' | 'pair' | 'series';
  id: string;
  score: number;
  submittedAtMs: number;
  single?: NormalizedRequest;
  pair?: { pair: RelayPair; outNr: NormalizedRequest; retNr: NormalizedRequest };
  series?: SeriesUnit;
}

export function buildUnits(
  roundTrips: NormalizedRequest[],
  pairs: RelayPair[],
  byRequestId: Map<string, NormalizedRequest>,
  scores: Map<string, { total: number }>,
  seriesUnits: SeriesUnit[] = [],
): Unit[] {
  const units: Unit[] = [];
  for (const nr of roundTrips) {
    units.push({
      kind: 'single',
      id: nr.id,
      score: scores.get(nr.id)?.total ?? 0,
      submittedAtMs: nr.request.submittedAtMs,
      single: nr,
    });
  }
  for (const pair of pairs) {
    const outNr = byRequestId.get(pair.outRequestId);
    const retNr = byRequestId.get(pair.returnRequestId);
    if (!outNr || !retNr) continue;
    const outScore = scores.get(outNr.id)?.total ?? 0;
    const retScore = scores.get(retNr.id)?.total ?? 0;
    units.push({
      kind: 'pair',
      id: pair.outRequestId < pair.returnRequestId ? pair.outRequestId : pair.returnRequestId,
      score: Math.max(outScore, retScore),
      submittedAtMs: Math.min(outNr.request.submittedAtMs, retNr.request.submittedAtMs),
      pair: { pair, outNr, retNr },
    });
  }
  // Multi-day series (SOLVER §3.x): ranked by the first in-week leg's own score.
  for (const su of seriesUnits) {
    const first = su.legs[0];
    if (!first) continue;
    units.push({
      kind: 'series',
      id: su.seriesId,
      score: scores.get(su.scoreProxy.id)?.total ?? 0,
      submittedAtMs: first.request.submittedAtMs,
      series: su,
    });
  }
  return units;
}

/**
 * Total-order priority comparator shared by every place that ranks `Unit`s:
 * score descending, then earliest submission first, then `id` ascending as
 * the final deterministic tie-break (CLAUDE.md hard rule 5, docs/SOLVER.md
 * §3.14). Used by the greedy pass (`sortUnits`) and by `improve.ts`'s
 * unmet-unit retry order — both must rank identically.
 */
export function compareUnitsByPriority(a: Unit, b: Unit): number {
  if (a.score !== b.score) return b.score - a.score;
  if (a.submittedAtMs !== b.submittedAtMs) return a.submittedAtMs - b.submittedAtMs;
  return a.id < b.id ? -1 : a.id > b.id ? 1 : 0;
}

/**
 * REQUIREMENTS item 136 (e), docs/SOLVER.md §3.16: a multi-day series needs one car for its whole span, so it
 * is placed EARLY. Its sort key is its own score plus this bonus: it is ranked ahead of every unit whose score
 * is lower than `series score + SERIES_EARLY_BONUS` and yields only to clearly higher-priority units.
 * This is the ONLY place the rule lives; `compareUnitsByPriority` stays the plain comparator.
 */
export const SERIES_EARLY_BONUS = 1.0;

function greedySortKey(u: Unit): number {
  return u.kind === 'series' ? u.score + SERIES_EARLY_BONUS : u.score;
}

/** The greedy pass order: `compareUnitsByPriority` over the effective key (series bonus). Ties: non-series first
 *  (a series only outranks scores strictly lower than its own + bonus), then submission time, then id. */
export function compareUnitsForGreedy(a: Unit, b: Unit): number {
  const ka = greedySortKey(a);
  const kb = greedySortKey(b);
  if (ka !== kb) return kb - ka;
  const sa = a.kind === 'series' ? 1 : 0;
  const sb = b.kind === 'series' ? 1 : 0;
  if (sa !== sb) return sa - sb;
  if (a.submittedAtMs !== b.submittedAtMs) return a.submittedAtMs - b.submittedAtMs;
  return a.id < b.id ? -1 : a.id > b.id ? 1 : 0;
}

export function sortUnits(units: Unit[]): Unit[] {
  return [...units].sort(compareUnitsForGreedy);
}

function fragmentationFor(tl: CarTimeline, window: Window): number {
  for (const gap of tl.gaps()) {
    if (gap.window.start <= window.start && window.end <= gap.window.end) {
      return gap.window.end - gap.window.start - (window.end - window.start);
    }
  }
  return 0;
}

function continuityRank(carId: string, requestId: string, request: Request, input: SolverInput): number {
  const prev = input.previousAssignments?.find((a) => a.servedRequestIds.includes(requestId));
  if (prev && prev.carId === carId) return 0;
  if (input.stats.usualCarId[request.memberId] === carId) return 1;
  // REQ item 291: the car the requester is responsible for, only when no preferred car is stated.
  if (!request.preferredCarId && request.responsibleCarIds?.includes(carId)) return 1;
  return 2;
}

interface CarKey {
  shiftCost: number;
  preference: number;
  /** REQ §13.104c: 1 = a child-seat car given to a request without child seats while another unplaced
   *  request that overlaps it needs child seats. Ranked right after `preference`; absent = 0. */
  kidSeats?: number;
  slackVal: number;
  continuity: number;
  fragmentation: number;
  /** F5 (docs/SOLVER.md §3.6.2): mileageKm + km already assigned to this car
   *  earlier in this same solve. Ranked above `fragmentation`. Always 0 when no
   *  car in this solve carries `mileageKm` (see `mileageValue`), so this field
   *  never changes behavior unless the feature is opted into. */
  mileageVal: number;
  carId: string;
}

/** `'pack' | 'spread'` (docs/SOLVER.md §3.6, REQUIREMENTS §13.84; `Policy.carChoice`, absent = `'spread'`). */
export type CarChoiceMode = 'pack' | 'spread';

function compareKey(a: CarKey, b: CarKey, carChoice: CarChoiceMode): number {
  if (a.shiftCost !== b.shiftCost) return a.shiftCost - b.shiftCost;
  if (a.preference !== b.preference) return a.preference - b.preference;
  if ((a.kidSeats ?? 0) !== (b.kidSeats ?? 0)) return (a.kidSeats ?? 0) - (b.kidSeats ?? 0);
  if (a.slackVal !== b.slackVal) return a.slackVal - b.slackVal;
  if (a.continuity !== b.continuity) return a.continuity - b.continuity;
  if (carChoice === 'spread') {
    // Default (owner, 2026-09-14): mileage ranks ABOVE the best-fit packing heuristic —
    // across days, best-fit always prefers the car whose remaining free window is already
    // shorter — i.e. the car that drove yesterday — which is exactly the piling-up
    // mileage balance exists to undo. Preferred car, seat fit, shift cost and the
    // member's usual car still win.
    if (a.mileageVal !== b.mileageVal) return a.mileageVal - b.mileageVal;
    if (a.fragmentation !== b.fragmentation) return a.fragmentation - b.fragmentation;
  } else {
    // 'pack' (owner, 2026-09-14): best-fit packing ranks above mileage — rides pile
    // onto already-used cars, keeping whole cars free ("more available resources").
    // Mileage still decides a genuine tie once packing has too.
    if (a.fragmentation !== b.fragmentation) return a.fragmentation - b.fragmentation;
    if (a.mileageVal !== b.mileageVal) return a.mileageVal - b.mileageVal;
  }
  return a.carId < b.carId ? -1 : a.carId > b.carId ? 1 : 0;
}

/** True when every field ranked above the mileage/fragmentation pair matches — i.e. two
 *  cars are otherwise equally acceptable and mileage (then fragmentation, then id) decides
 *  (F5, docs/SOLVER.md §3.6.2). In `'pack'` mode, fragmentation ranks above mileage, so it
 *  must also tie before mileage can be said to have truly decided the winner. */
function coreKeyEqual(a: CarKey, b: CarKey, carChoice: CarChoiceMode): boolean {
  const base =
    a.shiftCost === b.shiftCost &&
    a.preference === b.preference &&
    (a.kidSeats ?? 0) === (b.kidSeats ?? 0) &&
    a.slackVal === b.slackVal &&
    a.continuity === b.continuity;
  return carChoice === 'pack' ? base && a.fragmentation === b.fragmentation : base;
}

/** Distance of a request's destination (0 for unknown/free-text), F5 §3.6.2. */
function destinationKm(input: SolverInput, destinationId: string): number {
  return input.destinations[destinationId]?.distanceKm ?? 0;
}

/** `car.mileageKm` (0 if absent) plus whatever this same solve has already
 *  assigned to it (F5, docs/SOLVER.md §3.6.2 "in-solve accumulation"). 0 for
 *  every car when nothing carries `mileageKm` and nothing has been assigned
 *  yet, so the mileage tie-break never activates unless the feature opts in. */
function mileageValue(car: Car, assignedKmByCar: Map<string, number>): number {
  return (car.mileageKm ?? 0) + (assignedKmByCar.get(car.id) ?? 0);
}

/** Adds `km` to `carId`'s running in-solve total (F5 §3.6.2), for later single
 *  placements in the same solve to weigh against. */
function addAssignedKm(assignedKmByCar: Map<string, number>, carId: string, km: number): void {
  if (km === 0) return;
  assignedKmByCar.set(carId, (assignedKmByCar.get(carId) ?? 0) + km);
}

/**
 * Tracks, across a sequence of `compareKey`-ranked candidates, whether the
 * final winner was actually decided by `mileageVal` (F5, docs/SOLVER.md
 * §3.6.2): true only when some competing car tied on every earlier
 * consideration (preferred car, seat fit, slack, continuity) and
 * differed on mileage — never when a strictly better/worse non-mileage field
 * decided instead, and never for a plain `car.id` tie-break with equal
 * mileage on both sides.
 */
class MileageDecisionTracker {
  private decided = false;

  constructor(private readonly carChoice: CarChoiceMode) {}

  /** Call once per candidate, with the key that is (or was, before this
   *  candidate) the current best. `bestKey` is undefined for the very first
   *  candidate (nothing to compare against yet). */
  consider(candidateKey: CarKey, bestKey: CarKey | undefined, replaced: boolean): void {
    if (!bestKey) return;
    const coreTied = coreKeyEqual(candidateKey, bestKey, this.carChoice);
    if (coreTied && candidateKey.mileageVal !== bestKey.mileageVal) {
      this.decided = true;
    } else if (replaced && !coreTied) {
      // A strictly better non-mileage-tied candidate won outright — whatever
      // this solve thought mileage had decided earlier no longer holds.
      this.decided = false;
    }
  }

  get value(): boolean {
    return this.decided;
  }
}

export interface PlacedSingle {
  kind: 'single';
  nr: NormalizedRequest;
  carId: string;
  window: Window;
  shift: { departureMin: number; returnMin: number };
  /** F5 (docs/SOLVER.md §3.6.2): the mileage tie-break, not an earlier
   *  consideration, is what chose `carId` over an otherwise-equal car. */
  balancedMileage?: boolean;
  /** REQ item 136 (f) (docs/SOLVER.md §3.6.5): the preference-swap pass moved this ride onto its preferred car. */
  preferredCar?: boolean;
  /** REQ §136 a (docs/SOLVER.md §3.6.4): round trips seated in this ride by the pooling pass (`pooling.ts`). */
  guests?: NormalizedRequest[];
  /** REQ item 136 (b): guests that ride only one leg of this ride (a drop-off / pickup), by request id; absent = 'both'. */
  guestLegs?: Record<string, 'out' | 'return'>;
}
export interface PlacedPair {
  kind: 'pair';
  pair: RelayPair;
  outNr: NormalizedRequest;
  retNr: NormalizedRequest;
  carId: string;
}
export interface PlacedSeries {
  kind: 'series';
  series: SeriesUnit;
  carId: string;
  /** the first/last in-week leg's actual window after any within-flex shift; other legs use their own window */
  firstWindow: Window;
  lastWindow: Window;
}
export type Placed = PlacedSingle | PlacedPair | PlacedSeries;

export interface GreedyResult {
  placed: Placed[];
  unmetUnits: Unit[];
}

function homeSlack(car: Car, nr: NormalizedRequest): number {
  return slack(car, nr.passengers) ?? Number.POSITIVE_INFINITY;
}

/** Slots in [lo, hi] ordered by absolute distance from `preferred` (ascending) — small ranges only
 *  (declared flexibility caps at a day), so plain enumeration beats a smarter search here. */
function candidatesByDistance(bounds: [number, number], preferred: number): number[] {
  const [lo, hi] = bounds;
  if (lo > hi) return [preferred];
  const out: number[] = [];
  for (let s = lo; s <= hi; s++) out.push(s);
  out.sort((a, b) => Math.abs(a - preferred) - Math.abs(b - preferred) || a - b);
  return out;
}

export interface SeriesPlacement {
  firstWindow: Window;
  lastWindow: Window;
  shiftCost: number;
}

/** Stable id shared by both legs of one relay pair (CarTimeline's no-buffer-between-them rule). */
export function relayPairIdOf(outRequestId: string, returnRequestId: string): string {
  return `relay:${outRequestId}:${returnRequestId}`;
}

/** The out-leg's gap at X in minutes when it is shorter than the buffer, else undefined. */
function shortRelayGapMinutes(outWindow: Window, returnWindow: Window, bufferMinutes: number): number | undefined {
  const gapMinutes = slotsToMinutes(returnWindow.start - outWindow.end);
  return gapMinutes < bufferMinutes ? Math.max(0, gapMinutes) : undefined;
}

/**
 * Multi-day series placement on one car (docs/SOLVER.md §3.x). Only the leg
 * that is also the true global first/last leg of the whole series may shift
 * (independently, since every internal day-boundary seam is fixed); every
 * other leg is placed at its exact window. Because nothing else can ever be
 * scheduled between two legs of the same series (the whole in-week envelope
 * is contiguous), checking the single composite window with the car's
 * ordinary buffer rule at its outer edges is equivalent to checking every
 * leg individually.
 */
export function trySeriesOnCar(
  tl: CarTimeline,
  legs: SeriesLeg[],
  seriesCount: number,
  /** R20B5: the first/last legs' riders' other rides (`busyWindowsFor`); a shifted end may not reach into them */
  busy: { first: readonly Window[]; last: readonly Window[] } = { first: [], last: [] },
): SeriesPlacement | null {
  const first = legs[0];
  const last = legs[legs.length - 1];
  if (!first || !last) return null;
  const canFlexDep = first.seriesIndex === 1;
  const canFlexRet = last.seriesIndex === seriesCount;
  const depCandidates = canFlexDep ? candidatesByDistance(first.flexDep, first.window.start) : [first.window.start];
  const retCandidates = canFlexRet ? candidatesByDistance(last.flexRet, last.window.end) : [last.window.end];

  let best: SeriesPlacement | null = null;
  for (const D of depCandidates) {
    for (const R of retCandidates) {
      if (R <= D) continue;
      if (!tl.isFree({ start: D, end: R }, first.originId, undefined, last.destinationId)) continue;
      const firstWindow = { start: D, end: first === last ? R : first.window.end };
      const lastWindow = { start: first === last ? D : last.window.start, end: R };
      if (!clearOf(firstWindow, busy.first) || !clearOf(lastWindow, busy.last)) continue;
      const shiftCost = Math.abs(D - first.window.start) * 15 + Math.abs(R - last.window.end) * 15;
      if (!best || shiftCost < best.shiftCost) {
        best = {
          firstWindow: { start: D, end: first.window.end },
          lastWindow: { start: last.window.start, end: R },
          shiftCost,
        };
      }
    }
  }
  return best;
}

/** Adds every in-week leg of a placed series to `tl` (one contiguous composite, overnight at the destination is legitimate). */
export function addSeriesBlocks(tl: CarTimeline, su: SeriesUnit, placement: SeriesPlacement): void {
  for (const leg of su.legs) {
    tl.add({
      rideId: `ride:${leg.requestId}`,
      window: seriesLegWindow(leg, su.legs, placement),
      startLocationId: leg.originId,
      endLocationId: leg.destinationId,
      overnightAck: true,
      seriesId: su.seriesId,
    });
  }
}

/** The actual window of `leg` after any within-flex shift of the outer boundary legs. */
export function seriesLegWindow(leg: SeriesLeg, legs: SeriesLeg[], placement: SeriesPlacement): Window {
  if (leg === legs[0]) return placement.firstWindow;
  if (leg === legs[legs.length - 1]) return placement.lastWindow;
  return leg.window;
}

function childCapacity(car: Car): boolean {
  return car.seatConfigs.some((q) => q.childSeats + q.boosters > 0);
}

/** Every request a unit holds (series excluded: they never compete for child-seat cars here). */
function unitRequests(u: Unit): NormalizedRequest[] {
  if (u.kind === 'single' && u.single) return [u.single];
  if (u.kind === 'pair' && u.pair) return [u.pair.outNr, u.pair.retNr];
  return [];
}

/** Runs the ordered greedy pass, mutating `timelines` in place for every unit it places. */
export function runGreedy(
  units: Unit[],
  timelines: Map<string, CarTimeline>,
  input: SolverInput,
  /** R20B5 (SOLVER §3.7b): people's other rides; absent = no person check (unit tests of the pass alone) */
  people?: PersonBook,
): GreedyResult {
  const sharedCars = [...input.cars].filter((c) => c.type === 'shared').sort((a, b) => (a.id < b.id ? -1 : 1));
  const placed: Placed[] = [];
  const unmetUnits: Unit[] = [];
  // F5 (docs/SOLVER.md §3.6.2): km assigned to each car so far in this solve,
  // on top of its `mileageKm` baseline — read/written across every unit kind
  // below so a later single request's mileage tie-break sees what an earlier
  // pair/series placement already put on a car this same run.
  const assignedKmByCar = new Map<string, number>();
  // Opt-in contract (docs/SOLVER.md §3.6.2): the in-solve accumulation only runs when some car
  // actually carries `mileageKm`; otherwise `mileageVal` stays 0 for every car and the output
  // is byte-for-byte what it was before F5 (golden fixtures carry no mileage).
  const mileageEnabled = input.cars.some((car) => car.mileageKm !== undefined);
  const trackKm = (carId: string, km: number): void => {
    if (mileageEnabled) addAssignedKm(assignedKmByCar, carId, km);
  };
  // Car-choice mode (owner, 2026-09-14; docs/SOLVER.md §3.6, REQUIREMENTS §13.84):
  // absent policy.carChoice = 'spread' (today's behavior, unchanged).
  const carChoice: CarChoiceMode = input.policy.carChoice ?? 'spread';

  // Retry passes (docs/SOLVER.md §3.6.3): a placement that moves a car (one_way/relay leg, chauffeur)
  // can unlock a request starting at the new place, so unmet units are retried in the same priority
  // order until a pass places nothing new (each pass places >= 1 unit, so <= units.length passes).
  let pending = sortUnits(units);
  const kidRequests = units.flatMap(unitRequests).filter((r) => r.passengers.childSeats + r.passengers.boosters > 0);
  const kidSeatsFor = (nr: NormalizedRequest, car: Car, unplacedKids: NormalizedRequest[]): number => {
    if (nr.passengers.childSeats + nr.passengers.boosters > 0 || !childCapacity(car)) return 0;
    const lo = nr.flexDep[0];
    const hi = nr.legs[0]?.side === 'both' ? nr.flexRet[1] : Math.max(nr.window.end, nr.flexRet[1]);
    return unplacedKids.some((k) => k.id !== nr.id && k.window.start < hi && lo < k.window.end && (!nr.legs[0] || fits(car, k.passengers))) ? 1 : 0;
  };
  while (pending.length > 0) {
  const stillUnmet: Unit[] = [];
  let progress = false;
  for (const unit of pending) {
    if (unit.kind === 'single' && unit.single) {
      const nr = unit.single;
      const leg = nr.legs[0];
      if (!leg) {
        stillUnmet.push(unit);
        continue;
      }
      let best: { car: Car; window: Window; shift: { departureMin: number; returnMin: number }; key: CarKey } | null =
        null;
      // F5 (docs/SOLVER.md §3.6.2): tracks whether mileage (rather than an
      // earlier, more important consideration) actually decided the winner.
      const mileageDecision = new MileageDecisionTracker(carChoice);
      const placedIds = new Set(placed.flatMap((p) => (p.kind === 'single' ? [p.nr.id] : p.kind === 'pair' ? [p.outNr.id, p.retNr.id] : [])));
      const unplacedKids = kidRequests.filter((k) => !placedIds.has(k.id));

      // Phase 1: preferred time on every car.
      for (const car of sharedCars) {
        if (!fits(car, nr.passengers) || !needsFit(car, nr.luggage ? 1 : 0, nr.tow ? 1 : 0)) continue;
        const tl = timelines.get(car.id);
        if (!tl) continue;
        if (withinRequestDay(nr, nr.window) && tl.isFree(nr.window, leg.originId, undefined, leg.destinationId, { baseAtWeekEnd: true })) {
          const key: CarKey = {
            shiftCost: 0,
            preference: carPreferenceRank(car.id, [nr.request.preferredCarId]),
            kidSeats: kidSeatsFor(nr, car, unplacedKids),
            slackVal: homeSlack(car, nr),
            continuity: continuityRank(car.id, nr.id, nr.request, input),
            fragmentation: fragmentationFor(tl, nr.window),
            mileageVal: mileageValue(car, assignedKmByCar),
            carId: car.id,
          };
          const replaced = !best || compareKey(key, best.key, carChoice) < 0;
          mileageDecision.consider(key, best?.key, replaced);
          if (replaced) {
            best = { car, window: nr.window, shift: { departureMin: 0, returnMin: 0 }, key };
          }
        }
      }

      // Phase 2: flexibility search per car. R20B5: never shifted into another ride of the same person.
      if (!best) {
        const busy = busyWindowsFor(people, nr);
        for (const car of sharedCars) {
          if (!fits(car, nr.passengers) || !needsFit(car, nr.luggage ? 1 : 0, nr.tow ? 1 : 0)) continue;
          const tl = timelines.get(car.id);
          if (!tl) continue;
          const placement = bestPlacementWithinFlex(tl, nr, { busy });
          if (!placement) continue;
          // REQUIREMENTS §13.93: a leg that would leave the car somewhere other
          // than where it started (today, only a one_way/relay leg) must still
          // pass the end-check — `bestPlacementWithinFlex` only bounds the
          // candidate inside a free gap, it does not look at what follows it.
          // A no-op re-check for any 'both'/keep leg (originId === destinationId).
          if (!tl.isFree(placement.window, leg.originId, undefined, leg.destinationId, { baseAtWeekEnd: true })) continue;
          const key: CarKey = {
            shiftCost: placement.cost,
            preference: carPreferenceRank(car.id, [nr.request.preferredCarId]),
            kidSeats: kidSeatsFor(nr, car, unplacedKids),
            slackVal: homeSlack(car, nr),
            continuity: continuityRank(car.id, nr.id, nr.request, input),
            fragmentation: fragmentationFor(tl, placement.window),
            mileageVal: mileageValue(car, assignedKmByCar),
            carId: car.id,
          };
          const replaced = !best || compareKey(key, best.key, carChoice) < 0;
          mileageDecision.consider(key, best?.key, replaced);
          if (replaced) {
            best = { car, window: placement.window, shift: placement.shift, key };
          }
        }
      }

      if (!best) {
        stillUnmet.push(unit);
        continue;
      }
      const tl = timelines.get(best.car.id);
      tl?.add({
        rideId: `ride:${nr.id}`,
        window: best.window,
        startLocationId: leg.originId,
        endLocationId: leg.destinationId,
        overnightAck: false,
      });
      // F5 (docs/SOLVER.md §3.6.2): a round trip counts 2x its destination's
      // distance toward this car's running in-solve total.
      trackKm(best.car.id, destinationKm(input, nr.destinationId) * 2);
      progress = true;
      placed.push({
        kind: 'single',
        nr,
        carId: best.car.id,
        window: best.window,
        shift: best.shift,
        balancedMileage: mileageDecision.value,
      });
      continue;
    }

    if (unit.kind === 'pair' && unit.pair) {
      const { pair, outNr, retNr } = unit.pair;
      let best: { car: Car; key: CarKey } | null = null;
      // R20B5: the pair's legs (possibly shifted by pairing) may not overlap another ride of the same person.
      if (!clearOf(pair.outWindow, busyWindowsFor(people, outNr)) || !clearOf(pair.returnWindow, busyWindowsFor(people, retNr))) {
        stillUnmet.push(unit);
        continue;
      }
      for (const car of sharedCars) {
        if (!fits(car, outNr.passengers) || !fits(car, retNr.passengers)) continue;
        if (!needsFit(car, outNr.luggage ? 1 : 0, outNr.tow ? 1 : 0) || !needsFit(car, retNr.luggage ? 1 : 0, retNr.tow ? 1 : 0)) continue;
        const tl = timelines.get(car.id);
        if (!tl) continue;
        if (pair.outWindow.end > pair.returnWindow.start) continue;
        if (!tl.isFree(pair.outWindow, pair.originId, undefined, pair.destinationId)) continue;
        // isFree of the back-leg is evaluated on the timeline *after* the out-leg
        // block is added (SOLVER §3.6) — the car is then at destination, so try
        // it tentatively and roll back if the return leg does not fit.
        const outRideId = `ride:${outNr.id}`;
        // The two legs of one relay pair need no buffer between them (REQUIREMENTS §13.88,
        // owner 2026-09-24) — the car just waits at X — but still may not overlap.
        const relayPairId = relayPairIdOf(outNr.id, retNr.id);
        tl.add({
          rideId: outRideId,
          window: pair.outWindow,
          startLocationId: pair.originId,
          endLocationId: pair.destinationId,
          overnightAck: false,
          relayPairId,
        });
        const returnOk = tl.isFree(pair.returnWindow, pair.destinationId, relayPairId, pair.originId);
        tl.remove(outRideId);
        if (!returnOk) continue;

        const shiftCost = pair.shiftCost;
        const slackVal = Math.max(homeSlack(car, outNr), homeSlack(car, retNr));
        const continuity = Math.min(
          continuityRank(car.id, outNr.id, outNr.request, input),
          continuityRank(car.id, retNr.id, retNr.request, input),
        );
        const fragmentation = fragmentationFor(tl, { start: pair.outWindow.start, end: pair.returnWindow.end });
        const preference = carPreferenceRank(car.id, [outNr.request.preferredCarId, retNr.request.preferredCarId]);
        // F5 (docs/SOLVER.md §3.6.2): the mileage tie-break is scoped to
        // single round-trip placement only (relay-pair car choice is already
        // constrained to the one car both legs happen to fit); `mileageVal`
        // is a constant 0 here so it never affects this comparison.
        const key: CarKey = { shiftCost, preference, slackVal, continuity, fragmentation, mileageVal: 0, carId: car.id };
        if (!best || compareKey(key, best.key, carChoice) < 0) best = { car, key };
      }
      if (!best) {
        stillUnmet.push(unit);
        continue;
      }
      const tl = timelines.get(best.car.id);
      const relayPairId = relayPairIdOf(outNr.id, retNr.id);
      tl?.add({
        rideId: `ride:${outNr.id}`,
        window: pair.outWindow,
        startLocationId: pair.originId,
        endLocationId: pair.destinationId,
        overnightAck: false,
        relayPairId,
      });
      tl?.add({
        rideId: `ride:${retNr.id}`,
        window: pair.returnWindow,
        startLocationId: pair.destinationId,
        endLocationId: pair.originId,
        overnightAck: false,
        relayPairId,
      });
      // F5 (docs/SOLVER.md §3.6.2): a relay pair puts one leg's distance on
      // this car twice over (out + return), the same total a round trip to
      // the same place would — so a later single request's mileage
      // tie-break sees it too.
      trackKm(best.car.id, destinationKm(input, pair.destinationId) * 2);
      progress = true;
      placed.push({ kind: 'pair', pair, outNr, retNr, carId: best.car.id });
      continue;
    }

    if (unit.kind === 'series' && unit.series) {
      const su = unit.series;
      const legs = su.legs;
      let best: { car: Car; placement: ReturnType<typeof trySeriesOnCar>; key: CarKey } | null = null;
      const seriesBusy = { first: legs[0] ? busyWindowsFor(people, legs[0]) : [], last: legs.at(-1) ? busyWindowsFor(people, legs.at(-1)!) : [] };
      for (const car of sharedCars) {
        if (!legs.every((leg) => fits(car, leg.passengers) && needsFit(car, leg.luggage ? 1 : 0, leg.tow ? 1 : 0))) continue;
        const tl = timelines.get(car.id);
        if (!tl) continue;
        const placement = trySeriesOnCar(tl, legs, su.seriesCount, seriesBusy);
        if (!placement) continue;
        const slackVal = legs.reduce((max, leg) => Math.max(max, slack(car, leg.passengers) ?? Number.POSITIVE_INFINITY), 0);
        const continuity = legs.reduce(
          (min, leg) => Math.min(min, continuityRank(car.id, leg.requestId, leg.request, input)),
          2,
        );
        const fragmentation = fragmentationFor(tl, { start: placement.firstWindow.start, end: placement.lastWindow.end });
        const preference = carPreferenceRank(car.id, legs.map((leg) => leg.request.preferredCarId));
        // F5 (docs/SOLVER.md §3.6.2): out of scope for a multi-day series
        // (all-or-nothing placement, §3.16) — constant 0 so it never affects
        // this comparison.
        const key: CarKey = { shiftCost: placement.shiftCost, preference, slackVal, continuity, fragmentation, mileageVal: 0, carId: car.id };
        if (!best || compareKey(key, best.key, carChoice) < 0) best = { car, placement, key };
      }
      if (!best || !best.placement) {
        stillUnmet.push(unit);
        continue;
      }
      const { car, placement } = best;
      const tl = timelines.get(car.id);
      if (tl) addSeriesBlocks(tl, su, placement);
      // F5 (docs/SOLVER.md §3.6.2): a multi-day series' in-week legs are not
      // added to `assignedKmByCar` — a middle day's own "ride" block has the
      // car parked away with no travel that day (`originId === destinationId`
      // there means "stationary at the far point", unlike an ordinary
      // same-day round trip where it means "out and back"), so getting its
      // per-leg multiplier right would need series-specific bookkeeping this
      // feature's v1 scope does not need (series placement is all-or-nothing
      // on one car already, §3.16, so there is nothing here for the mileage
      // tie-break to decide between).
      progress = true;
      placed.push({ kind: 'series', series: su, carId: car.id, firstWindow: placement.firstWindow, lastWindow: placement.lastWindow });
      continue;
    }

    stillUnmet.push(unit);
  }
  pending = stillUnmet;
  if (!progress) {
    unmetUnits.push(...stillUnmet);
    break;
  }
  }

  return { placed, unmetUnits };
}

function shiftReasonCode(shift: { departureMin: number; returnMin: number }): string {
  return shift.departureMin === 0 && shift.returnMin === 0 ? 'PLACED_PREFERRED' : 'PLACED_SHIFTED';
}

/** Renders Assignment objects for a greedy result; does not touch timelines. */
export function toAssignments(placed: Placed[], input: SolverInput, carsById: Map<string, Car>): Assignment[] {
  const out: Assignment[] = [];
  for (const p of placed) {
    if (p.kind === 'single') {
      const { nr, carId, window, shift } = p;
      const car = carsById.get(carId);
      const leg = nr.legs[0];
      // REQUIREMENTS §13.93: a `one_way` single unit keeps its own 'out'/relay
      // leg shape all the way to the Assignment (the car ends at the
      // destination, no obligation to bring it back); every other single unit
      // (round_trip, and drop_off's round-trip-shaped 'keep' fallback) is a
      // `both`/keep ride that starts and ends at the request's own origin
      // (REQUIREMENTS §13.93 generalizes "home" to "origin" here).
      const isOneWay = nr.tripType === 'one_way';
      const legOriginId = leg?.originId ?? input.homeLocationId;
      const legDestinationId = leg?.destinationId ?? input.homeLocationId;
      // REQUIREMENTS §13.88: a non-driver is never given a driver role — this
      // round trip is placed exactly like any other `keep` ride, but driverless
      // (the requester's own leg is `role: 'passenger'`); overrides the ordinary
      // shift/mileage reason since "needs a driver" is the more salient fact.
      const canDrive = nr.request.canDrive ?? true;
      // F5 (docs/SOLVER.md §3.6.2): when the mileage tie-break actually chose
      // `carId` over an otherwise-equal car, that overrides the ordinary
      // PLACED_PREFERRED/PLACED_SHIFTED reason (shift, if any, still applied —
      // the Hebrew just explains the car choice instead).
      const guests = p.guests ?? [];
      const code = guests.length > 0 ? 'PLACED_SHARED' : !canDrive ? 'PLACED_NEEDS_DRIVER' : p.preferredCar ? 'PLACED_PREFERRED_CAR' : p.balancedMileage ? 'CAR_BALANCED_MILEAGE' : shiftReasonCode(shift);
      const text =
        code === 'PLACED_SHARED'
          ? reason('PLACED_SHARED', {
              car: car?.name ?? '',
              host: memberName(input, nr.request.memberId),
              guests: guests.map((g) => memberName(input, g.request.memberId)).filter(Boolean).join(', '),
            })
          : code === 'PLACED_NEEDS_DRIVER'
          ? reason('PLACED_NEEDS_DRIVER', { car: car?.name ?? '' })
          : code === 'PLACED_PREFERRED_CAR'
            ? reason('PLACED_PREFERRED_CAR', { car: car?.name ?? '' })
          : code === 'CAR_BALANCED_MILEAGE'
            ? reason('CAR_BALANCED_MILEAGE', { car: car?.name ?? '' })
            : code === 'PLACED_PREFERRED'
              ? reason('PLACED_PREFERRED', { car: car?.name ?? '' })
              : reason('PLACED_SHIFTED', {
                  car: car?.name ?? '',
                  dep: String(Math.abs(shift.departureMin)),
                  ret: String(Math.abs(shift.returnMin)),
                });
      out.push({
        rideId: `ride:${nr.id}`,
        carId,
        window,
        originId: legOriginId,
        destinationId: isOneWay ? legDestinationId : legOriginId,
        driverRequestId: canDrive ? nr.id : undefined,
        driverMemberId: canDrive ? nr.request.memberId : undefined,
        legs: [
          {
            requestId: nr.id,
            leg: isOneWay ? 'out' : 'both',
            carMode: isOneWay ? 'relay' : 'keep',
            originId: legOriginId,
            destinationId: isOneWay ? legDestinationId : nr.destinationId,
            role: canDrive ? 'driver' : 'passenger',
          },
          ...guests.map((g) => {
            const guestLeg = p.guestLegs?.[g.id];
            const gl = g.legs[0];
            return {
              requestId: g.id,
              leg: guestLeg ?? ('both' as const),
              carMode: 'passenger' as const,
              originId: guestLeg && gl ? gl.originId : g.originId,
              destinationId: guestLeg && gl ? gl.destinationId : g.destinationId,
              role: 'passenger' as const,
            };
          }),
        ],
        servedRequestIds: [nr.id, ...guests.map((g) => g.id)],
        passengers: sum(nr.passengers, ...guests.map((g) => g.passengers)),
        luggageCount: (nr.luggage ? 1 : 0) + guests.filter((g) => g.luggage).length,
        ...towCountField((nr.tow ? 1 : 0) + guests.filter((g) => g.tow).length),
        shift,
        source: 'solver',
        reasonCode: code,
        reason: text,
      });
    } else if (p.kind === 'pair') {
      const { pair, outNr, retNr, carId } = p;
      const car = carsById.get(carId);
      const dayOut = dayBoundsForSlot(input.week.days, pair.outWindow.start);
      const dayRet = dayBoundsForSlot(input.week.days, pair.returnWindow.end);
      // REQUIREMENTS §13.88 (owner 2026-09-16): the driver of each relay leg is
      // the requester when they can drive, else a driving companion (never the
      // requester themself — their own leg then reads `role: 'passenger'`).
      const outDriverMemberId = eligibleDriverMemberId(outNr.request);
      const retDriverMemberId = eligibleDriverMemberId(retNr.request);
      const text = reason('PLACED_RELAY_PAIR', {
        car: car?.name ?? '',
        member: memberName(input, outDriverMemberId ?? outNr.request.memberId),
        dest: placeName(input, pair.destinationId, outNr.request.destinationText),
        dep: formatSlotTime(pair.outWindow.start, dayOut),
        partner: memberName(input, retDriverMemberId ?? retNr.request.memberId),
        ret: formatSlotTime(pair.returnWindow.end, dayRet),
      });
      const oab = pair.outAndBack;
      const outShift = { departureMin: (pair.outWindow.start - outNr.window.start) * 15, returnMin: 0 };
      const retShift = oab
        ? { departureMin: (oab.returnLegStart - retNr.window.start) * 15, returnMin: 0 }
        : { departureMin: 0, returnMin: (pair.returnWindow.end - retNr.window.end) * 15 };
      const outLegLabel: 'out' | 'return' = oab && outNr.legs[0]?.side === 'return' ? 'return' : 'out';
      const retLegLabel: 'out' | 'return' = oab && retNr.legs[0]?.side !== 'return' ? 'out' : 'return';
      const outRideId = `ride:${outNr.id}`;
      const retRideId = `ride:${retNr.id}`;
      out.push({
        rideId: outRideId,
        carId,
        window: pair.outWindow,
        originId: pair.originId,
        destinationId: pair.destinationId,
        driverRequestId: outNr.id,
        driverMemberId: outDriverMemberId,
        legs: [
          {
            requestId: outNr.id,
            leg: outLegLabel,
            carMode: 'relay',
            originId: pair.originId,
            destinationId: pair.destinationId,
            role: outDriverMemberId === outNr.request.memberId ? 'driver' : 'passenger',
          },
        ],
        servedRequestIds: [outNr.id],
        passengers: outNr.passengers,
        luggageCount: outNr.luggage ? 1 : 0,
        ...towCountField(outNr.tow ? 1 : 0),
        shift: outShift,
        pairedRideId: retRideId,
        turnaroundAfterMinutes: shortRelayGapMinutes(pair.outWindow, pair.returnWindow, input.config.bufferMinutes),
        source: 'solver',
        reasonCode: 'PLACED_RELAY_PAIR',
        reason: text,
      });
      out.push({
        rideId: retRideId,
        carId,
        window: pair.returnWindow,
        originId: pair.destinationId,
        destinationId: pair.originId,
        driverRequestId: retNr.id,
        driverMemberId: retDriverMemberId,
        legs: [
          {
            requestId: retNr.id,
            leg: retLegLabel,
            carMode: 'relay',
            originId: oab?.returnLegOriginId ?? pair.destinationId,
            destinationId: pair.originId,
            role: retDriverMemberId === retNr.request.memberId ? 'driver' : 'passenger',
          },
        ],
        servedRequestIds: [retNr.id],
        passengers: retNr.passengers,
        luggageCount: retNr.luggage ? 1 : 0,
        ...towCountField(retNr.tow ? 1 : 0),
        shift: retShift,
        pairedRideId: outRideId,
        source: 'solver',
        reasonCode: 'PLACED_RELAY_PAIR',
        reason: text,
      });
    } else {
      const { series, carId, firstWindow, lastWindow } = p;
      const car = carsById.get(carId);
      const legs = series.legs;
      for (const leg of legs) {
        const window = seriesLegWindow(leg, legs, { firstWindow, lastWindow, shiftCost: 0 });
        const shift =
          leg === legs[0]
            ? { departureMin: (window.start - leg.window.start) * 15, returnMin: 0 }
            : leg === legs[legs.length - 1]
              ? { departureMin: 0, returnMin: (window.end - leg.window.end) * 15 }
              : { departureMin: 0, returnMin: 0 };
        out.push({
          rideId: `ride:${leg.requestId}`,
          carId,
          window,
          originId: leg.originId,
          destinationId: leg.destinationId,
          driverRequestId: leg.requestId,
          driverMemberId: leg.request.memberId,
          legs: [
            {
              requestId: leg.requestId,
              leg: 'both',
              carMode: 'keep',
              originId: leg.originId,
              destinationId: leg.destinationId,
              role: 'driver',
            },
          ],
          servedRequestIds: [leg.requestId],
          passengers: leg.passengers,
          luggageCount: leg.luggage ? 1 : 0,
          ...towCountField(leg.tow ? 1 : 0),
          shift,
          seriesId: series.seriesId,
          source: 'solver',
          reasonCode: 'PLACED_SERIES',
          reason: reason('PLACED_SERIES', { car: car?.name ?? '', index: leg.seriesIndex, count: series.seriesCount }),
        });
      }
    }
  }
  return out;
}
