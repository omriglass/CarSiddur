// `npm run qa:sadran -- <command>` — what the board does, as the QA Sadran, through the app's own
// api functions / RPCs (so behaviour matches the UI). Output is compact English text for an LLM.
import { formatTime, dateKey } from "@/lib/time";
import { toAppError } from "@/lib/rpc";
import { shouldDiscardAfterFailedSend } from "@/features/sadran/proposals/sendFailure";
import { formatMinutes, parseHHMM } from "@/components/timeField15Format";
import { fromZonedTime } from "date-fns-tz";
import { TZ } from "@/lib/time";
import { parseFlexInterval } from "@/features/solverBridge/buildSolverInput";
import { parseRideRoute } from "@/lib/rideRoute";
import { fetchProfilesByIds } from "@/features/sadran/api";
import * as api from "@/features/sadran/api";
import {
  buildApplyPayload, computeFullResolveDiff, gatherSolverContext, hashSolverInput, nowMs, servedOf, solveSkippingRefusedLegs, servedToEditRideLegs, rideViaNames,
  restrictInputToDay,
} from "@/features/sadran/applySolve";
import { publishWithScores } from "@/features/sadran/publish/publishWithScores";
import { buildDraftInput, type ComposerPrefill } from "@/features/sadran/board/draftInput";
import {
  connectsOtherLeg, isUnmetDropValid, minutesIso, originMismatch, passengersOf, privateCarBlocks, seatsFit, strandedNextRide, strandsNextRide,
  unavailable, unmetCandidateWindow, placedStartVersusDrop, unmetPlacement, unmetRequestPassengers, unmetShiftPayload, carLocationAt,
} from "@/features/sadran/board/dropValidity";
import { mergeInvalidReason, mergePayload, mergePayloadLeg, type MergeLeg } from "@/features/sadran/board/mergeProposal";
import { requestStart, requestWithinFlex, tripTypeOf } from "@/features/sadran/board/phantomLanes";
import { isDropOffWithPickup, coveredLegs } from "@/features/sadran/board/unmetLegs";
import { fetchWhatsappTemplates } from "@/features/sadran/api";
import { addRidePassengers } from "@/features/rides/api";
import { addStop, legArg, printStopOptions, stopOptions } from "./lib/stops";
import { activeSeriesLegs, buildSeriesSpan, seriesHead, seriesSpanPrefill } from "@/features/sadran/board/seriesSpan";
import { slotToIso } from "@/features/sadran/board/geometry";
import { supabase } from "@/integrations/supabase/client";
import type { DestinationValue } from "@/components/DestinationCombobox";
import type { Json } from "@/integrations/supabase/types";
import type { Suggestion } from "@/solver";
import { createClient } from "@supabase/supabase-js";

import { setAppSurface } from "@/lib/appSurface";

import { loadBoard, dropCtxOf, draftHiddenRideIds, solverPreview, unmetItemsOf, type Board } from "./lib/board";
import {
  UsageError, appendMail, resolvePlaceToken, flag, flagAll, has, mailFor, need, outDir, parseArgs, printMail, resolveId, resolveScope, run, sadranFromPersonas, short, signIn, DEMO_PASSWORD,
  type Args, type Scope,
} from "./lib/common";

// --- small helpers --------------------------------------------------------------------------

/** R14B9: a drawn proposal placement is "draft" (unsent) or the status of the sent/accepted one. */
const placementStatusLabel = (status: string | undefined): string => (status === "sent" ? "SENT " : status === "accepted" ? "ACCEPTED" : "draft");
const t = (iso: string | null | undefined): string => (iso ? formatTime(new Date(iso)) : "--:--");
const dayOf = (iso: string | null | undefined): string => (iso ? dateKey(new Date(iso)) : "");
const minutesOfDay = (day: string, hhmm: string): number => {
  const m = parseHHMM(hhmm);
  if (m == null) throw new UsageError(`bad time ${hhmm} (want HH:MM)`);
  void day;
  return m;
};
const instantAt = (day: string, hhmm: string): string => {
  const m = minutesOfDay(day, hhmm);
  return fromZonedTime(`${day}T${formatMinutes(m)}:00`, TZ).toISOString();
};
const flexText = (early: string | null | undefined, late: string | null | undefined): string => {
  // R22B17: "any time that day" reads "day", minutes read "30m" ("-day/+daym" before)
  const f = (raw: string | null | undefined) => { const v = parseFlexInterval(raw); return v === "day" ? "day" : `${v}m`; };
  return `-${f(early)}/+${f(late)}`;
};

function seatsOfCar(board: Board, carId: string): string {
  const configs = board.seatConfigsByCarId.get(carId) ?? [];
  if (!configs.length) return "?";
  return configs.map((c) => `${c.adults}a${c.child_seats ? `+${c.child_seats}cs` : ""}${c.boosters ? `+${c.boosters}b` : ""}`).join("|");
}

function resolveCar(board: Board, token: string) {
  const exact = board.cars.filter((c) => c.id === token || c.name === token || c.id.startsWith(token) || (token.length >= 4 && c.id.endsWith(token)));
  const found = exact.length ? exact : board.cars.filter((c) => c.name.toLowerCase().includes(token.toLowerCase()));
  if (found.length !== 1) throw new UsageError(`car '${token}' ${found.length ? "is ambiguous" : "not found"} (cars: ${board.cars.map((c) => `${c.name}=${short(c.id)}`).join(", ")})`);
  return found[0]!;
}
const resolveRequest = (board: Board, prefix: string) => board.boardRequests.find((r) => r.id === resolveId(prefix, board.requests.map((x) => x.id), "request"))!;
const resolveRide = (board: Board, prefix: string) => board.rides.find((r) => r.id === resolveId(prefix, board.rides.flatMap((x) => (x.id ? [x.id] : [])), "ride"))!;

const resolvePlace = (board: Board, token: string): DestinationValue => resolvePlaceToken(board.destinations, token);

function servedText(ride: api.BoardRide): string {
  return servedOf(ride).map((e) => `${e.requester ?? "?"}[${short(e.request_id)} ${e.role === "driver" ? "drv" : "pax"} ${e.leg} ${e.car_mode} ${e.adults}a${e.child_seats ? `+${e.child_seats}cs` : ""}${e.boosters ? `+${e.boosters}b` : ""}${e.destination ? ` to ${e.destination}` : ""}${e.trip_type ? ` ${e.trip_type}` : ""}]`).join(" ; ");
}

function rideFlags(board: Board, ride: api.BoardRide): string[] {
  const id = ride.id ?? "";
  const flags: string[] = [];
  flags.push(`status=${ride.status}`);
  if (ride.is_pinned) flags.push("pinned");
  if (ride.needs_driver) flags.push("NEEDS-DRIVER");
  if (!servedOf(ride).length) flags.push(ride.auto_relocation ? "auto-relocation" : "reservation");
  if (parseRideRoute(ride.route).some((p) => p.kind === "board" || p.kind === "alight")) flags.push("merged");
  if (board.connectedRideIds.has(id)) flags.push("connected");
  if (board.tightRideIds.has(id)) flags.push("tight");
  if (board.conflictRideIds.has(id)) flags.push("CONFLICT");
  const cb = board.chainBreakByRideId.get(id);
  if (cb) flags.push(`CHAIN-BREAK(car is at ${board.destName(cb.carLocationId)})`);
  if (ride.series_id) flags.push(`series ${ride.series_index}/${ride.series_count}`);
  if (ride.is_chauffeur) flags.push("chauffeur");
  const pending = board.proposals.find((p) => p.ride_id === id && ["draft", "sent", "accepted"].includes(p.status));
  if (pending) flags.push(`proposal:${pending.status}/${pending.type}/${short(pending.id)}`);
  if (ride.notes) flags.push(`notes="${ride.notes}"`);
  return flags;
}

function rideLine(board: Board, ride: api.BoardRide): string {
  const via = rideViaNames(ride);
  const viaText = [via.out.length ? `via(out) ${via.out.join(",")}` : "", via.return.length ? `via(ret) ${via.return.join(",")}` : ""].filter(Boolean).join(" ");
  const route = ride.origin_id === ride.destination_id ? `round@${board.destName(ride.origin_id)}` : `${board.destName(ride.origin_id)}->${board.destName(ride.destination_id)}`;
  return `  ride ${short(ride.id)} ${t(ride.starts_at)}-${t(ride.ends_at)} ${route}${viaText ? ` ${viaText}` : ""} driver=${ride.needs_driver ? "-" : ride.driver_name ?? "-"} v${ride.version} | ${servedText(ride) || "(no served request)"} | ${rideFlags(board, ride).join(" ")}`;
}

function describeSuggestion(board: Board, s: Suggestion, index: number): string {
  const w = (win: { start: number; end: number }) => `${t(slotToIso(win.start, board.weekStartMs))}-${t(slotToIso(win.end, board.weekStartMs))}`;
  const base = `    ${index + 1}. ${s.kind}`;
  switch (s.kind) {
    case "shiftWithinFlex": return `${base} car=${board.carName(s.carId)} window=${w(s.window)} (${s.reasonCode})`;
    case "shiftBeyondFlex": return `${base} car=${board.carName(s.carId)} window=${w(s.window)} shift=${s.shift.departureMin}/${s.shift.returnMin}min (${s.reasonCode})`;
    case "merge": return `${base} host=${short(s.hostRideId)} leg=${s.leg} window=${w(s.window)} detour=${s.detourMinutes}min/${s.detourKm}km${s.boardAtLocationId ? ` board@${board.destName(s.boardAtLocationId)}` : ""} (${s.reasonCode})`;
    case "convertToRoundTrip": return `${base} car=${board.carName(s.carId)} window=${w(s.window)}`;
    case "chauffeur": return `${base} leg=${s.leg} car=${board.carName(s.carId)} window=${w(s.window)} volunteers=${s.volunteerCandidateMemberIds.length}`;
    case "changeOrigin": return `${base} origin=${board.destName(s.originId)} car=${board.carName(s.carId)}`;
    case "useAlternative": return `${base} car=${board.carName(s.carId)}${s.returnCarId ? ` return-car=${board.carName(s.returnCarId)}` : ""} depart=${t(slotToIso(s.departSlot, board.weekStartMs))}${s.returnSlot != null ? ` back=${t(slotToIso(s.returnSlot, board.weekStartMs))}` : ""} (${s.reasonCode})`;
    case "planBSwitch": return `${base} other=${short(s.otherRequestId)} fallback=${s.fallback} car=${board.carName(s.carId)} window=${w(s.window)} (${s.reasonCode})`;
    case "externalHint": return `${base} hint=${s.hint}`;
    case "splitLegs": return `${base} out(${s.outbound.carMode}${s.outbound.hostRideId ? ` host ${short(s.outbound.hostRideId)}` : ""}) return(${s.return.carMode}${s.return.hostRideId ? ` host ${short(s.return.hostRideId)}` : ""})`;
    default: return `${base} (${s.reasonCode})`;
  }
}

async function activePolicy(board: Board) {
  const policy = await api.fetchActivePolicy(board.scope.departmentId);
  if (!policy) throw new Error("department has no active policy");
  return policy;
}

// --- session / scope ------------------------------------------------------------------------

let OUT = "";
let SADRAN_EMAIL = "sadran";
async function open(args: Args): Promise<{ scope: Scope; board: Board }> {
  OUT = outDir(args);
  const fromFile = sadranFromPersonas(OUT);
  const email = flag(args, "email") ?? process.env.QA_SADRAN_EMAIL ?? fromFile?.email ?? "sadran@nevo.local";
  const password = flag(args, "password") ?? process.env.QA_SADRAN_PASSWORD ?? fromFile?.password ?? DEMO_PASSWORD;
  await signIn({ email, password });
  SADRAN_EMAIL = email;
  // R14M4: this tool plays the Sadran board, so its calls carry `x-app-surface: board` like the browser board does and
  // the notices of its changes are held until `send-held` (= "שלח את כל ההצעות"). `--surface none` acts like the siddur.
  const surface = flag(args, "surface") ?? "board";
  if (surface !== "board" && surface !== "none") throw new UsageError("--surface board|none");
  setAppSurface(surface === "board" ? "board" : null);
  const scope = await resolveScope(args, fromFile ?? {});
  return { scope, board: await loadBoard(scope) };
}

// --- commands -------------------------------------------------------------------------------

/** R12B6: name each ride that blocks publication (car, time, reasons), so a "conflicts=N" counter is never opaque. */
async function printPublicationConflicts(board: Board, days: string[]): Promise<void> {
  const conflicts = await api.fetchPublicationConflicts(board.scope.departmentId, board.scope.weekStart, days).catch(() => [] as api.PublicationConflict[]);
  for (const c of conflicts) console.log(`  PUBLISH-BLOCKER ride ${short(c.ride_id)} ${c.car_name} ${dayOf(c.starts_at)} ${t(c.starts_at)}-${t(c.ends_at)}: ${c.reasons.join(", ")}${c.other_ride_ids.length ? ` (with ${c.other_ride_ids.map(short).join(", ")})` : ""}`);
}

async function cmdWeek(board: Board): Promise<void> {
  const { scope } = board;
  const byStatus = new Map<string, number>();
  for (const r of board.requests) byStatus.set(r.status, (byStatus.get(r.status) ?? 0) + 1);
  const propByStatus = new Map<string, number>();
  for (const p of board.proposals) propByStatus.set(p.status, (propByStatus.get(p.status) ?? 0) + 1);
  console.log(`WEEK ${scope.weekStart} dept="${scope.departmentName}" (${scope.departmentId}) phase=${board.week?.phase} close_at=${board.week?.close_at ?? "-"}`);
  console.log(`requests: ${board.requests.length} ${[...byStatus].map(([k, v]) => `${k}=${v}`).join(" ")}`);
  console.log(`rides: ${board.rides.length} | proposals: ${board.proposals.length} ${[...propByStatus].map(([k, v]) => `${k}=${v}`).join(" ")} | cars: ${board.cars.length}`);
  let readiness: api.PublicationDay[] = [];
  try { readiness = await api.fetchPublicationReadiness(scope.departmentId, scope.weekStart); } catch (e) { console.log(`(publication readiness unavailable: ${(e as Error).message})`); }
  console.log("DAY        rides unmet drafts | readiness: requests unresolved unsolved incomplete pending draftProp noDriver conflicts ready published");
  for (let i = 0; i < 7; i++) {
    const day = new Date(Date.parse(`${scope.weekStart}T12:00:00Z`) + i * 86_400_000).toISOString().slice(0, 10);
    const rides = board.rides.filter((r) => dayOf(r.starts_at) === day).length;
    const unmet = unmetItemsOf(board, day).length;
    const drafts = board.proposals.filter((p) => p.status === "draft" && board.requests.some((r) => r.id === p.request_id && dayOf(requestStart(r)) === day)).length;
    const rd = readiness.find((d) => d.day === day);
    console.log(`${day} ${String(rides).padStart(5)} ${String(unmet).padStart(5)} ${String(drafts).padStart(6)} | ${rd ? `${rd.requestCount} ${rd.unresolvedRequests} ${rd.unsolvedRequests ?? 0} ${rd.incompleteAssignments} ${rd.pendingProposals} ${rd.draftProposals} ${rd.missingDriverRides} ${rd.conflictRides} ${rd.ready ? "READY" : "not-ready"} ${rd.published ? "published" : "-"}` : "-"}`);
  }
  const blocked = readiness.filter((d) => d.conflictRides > 0).map((d) => d.day);
  if (blocked.length) await printPublicationConflicts(board, blocked);
}

async function cmdDay(board: Board, day: string): Promise<void> {
  const policy = await api.fetchActivePolicy(board.scope.departmentId);
  const output = policy ? await solverPreview(board, policy).catch((e) => { console.log(`(solver preview failed: ${(e as Error).message})`); return null; }) : null;
  console.log(`DAY ${day} week=${board.scope.weekStart} phase=${board.week?.phase} home=${board.destName(board.scope.homeDestinationId)}`);
  const dayRides = board.rides.filter((r) => dayOf(r.starts_at) === day && r.status !== "cancelled");
  const cars = board.cars.filter((c) => c.status === "active" || dayRides.some((r) => r.car_id === c.id));
  const idle: string[] = [];
  for (const car of cars) {
    const rides = dayRides.filter((r) => r.car_id === car.id).sort((a, b) => (a.starts_at ?? "").localeCompare(b.starts_at ?? "") || (a.id ?? "").localeCompare(b.id ?? ""));
    const startsAt = board.carStart[car.id]?.locationId;
    const meta = `seats ${seatsOfCar(board, car.id)}${car.base_location_id && car.base_location_id !== board.scope.homeDestinationId ? ` base=${board.destName(car.base_location_id)}` : ""}${startsAt && startsAt !== board.scope.homeDestinationId ? ` week-start-at=${board.destName(startsAt)}` : ""}${car.type !== "shared" ? ` ${car.type}` : ""}`;
    if (!rides.length) { idle.push(`${car.name}(${short(car.id)}; ${meta})`); continue; }
    console.log(`CAR ${car.name} (${short(car.id)}; ${meta})`);
    for (const ride of rides) console.log(rideLine(board, ride));
    const away = board.weekEndAwayByCarId.get(car.id);
    if (away && day === dayOf(new Date(board.weekStartMs + 6 * 86_400_000 + 3_600_000).toISOString())) console.log(`  WARN car ends the week away at ${board.destName(away.locationId)}`);
  }
  console.log(`IDLE CARS: ${idle.join(", ") || "(none)"}`);
  await printPublicationConflicts(board, [day]);
  const maint = board.maintenance.filter((m) => dayOf(m.starts_at) === day || dayOf(m.ends_at) === day);
  for (const m of maint) console.log(`MAINTENANCE ${board.carName(m.car_id)} ${t(m.starts_at)}-${t(m.ends_at)}`);

  const dayPlacements = board.draftPlacements.filter((p) => dayOf(p.startsAt) === day);
  if (dayPlacements.length) {
    console.log("PROPOSAL PLACEMENTS (proposals drawn as their result: draft = unsent, sent/accepted = awaiting or applying)");
    for (const p of dayPlacements) console.log(`  ${placementStatusLabel(board.proposals.find((q) => q.id === p.proposalId)?.status)} ${short(p.proposalId)} ${p.type} req=${short(p.requestId)} car=${board.carName(p.carId)} ${t(p.startsAt)}-${t(p.endsAt)}${p.replacesRideId ? ` replaces ride ${short(p.replacesRideId)}` : ""}`);
  }
  const unmet = unmetItemsOf(board, day, output);
  console.log(`UNMET (${unmet.length})`);
  for (const item of unmet) {
    const r = item.request;
    const route = routeText(board, r, item.leg);
    const stops = (r.stops ?? []).map((s) => `${s.leg}:${s.place?.name ?? s.place_text}`).join(",");
    const drop = tripTypeOf(r) === "drop_off";
    console.log(`  req ${short(r.id)}${item.leg ? `:${item.leg}` : ""} ${r.requester_full_name ?? "?"} ${tripTypeOf(r)}${r.trip_shape !== "round_trip" ? `(${r.trip_shape})` : ""} ${route}${stops ? ` stops[${stops}]` : ""} dep ${t(r.depart_at)} ${flexText(r.flex_depart_early, r.flex_depart_late)}${r.return_at ? ` ret ${t(r.return_at)} ${flexText(r.flex_return_early, r.flex_return_late)}` : ""} ${r.adults}a${r.child_seats ? `+${r.child_seats}cs` : ""}${r.boosters ? `+${r.boosters}b` : ""}${r.requester_does_not_drive ? " non-driver" : ""}${r.driving_companion_ids.length ? " has-driving-companion" : ""}${r.preferred_car_name ? ` prefers=${r.preferred_car_name}` : ""} status=${r.status}${r.is_late ? " LATE" : ""}${drop ? " (needs a driver)" : ""}${r.series_id ? " series" : ""}${r.notes ? ` notes="${r.notes}"` : ""}${item.pendingProposalId ? ` proposal-pending=${short(item.pendingProposalId)}` : ""}`);
    const planned = output?.assignments.filter((a) => a.source === "solver" && a.servedRequestIds.includes(r.id)) ?? [];
    for (const a of planned) console.log(`    autofill would place: car ${board.carName(a.carId)} ${t(slotToIso(a.window.start, board.weekStartMs))}-${t(slotToIso(a.window.end, board.weekStartMs))} (${a.reasonCode})`);
    if (item.solverInfo) {
      console.log(`    reason: ${item.solverInfo.reasonCode} ${item.solverInfo.reason}`);
      item.solverInfo.suggestions.slice(0, 6).forEach((s, i) => console.log(describeSuggestion(board, s, i)));
    }
  }
  const props = board.proposals.filter((p) => ["draft", "sent", "accepted", "declined"].includes(p.status) && board.requests.some((r) => r.id === p.request_id && dayOf(requestStart(r)) === day));
  console.log(`PROPOSALS (${props.length})`);
  for (const p of props) {
    const req = board.requests.find((r) => r.id === p.request_id);
    console.log(`  prop ${short(p.id)} ${p.type} ${p.status} req=${short(p.request_id)} (${req?.requester_full_name ?? "?"}) ride=${short(p.ride_id)}${p.answered_at ? ` answered=${p.answered_via}` : ""} v${p.version}`);
  }
  // R5U6: each warning names its request (short id, requester, times) so the Sadran can find it.
  if (output && output.warnings.length) for (const w of output.warnings.slice(0, 5)) {
    const req = w.requestId ? board.requests.find((r) => r.id === w.requestId) : undefined;
    const about = req ? ` — req ${short(req.id)} (${req.requester_full_name ?? "?"}, ${t(req.depart_at)}-${t(req.return_at)})` : w.requestId ? ` — req ${short(w.requestId)}` : "";
    console.log(`SOLVER WARNING ${w.code}: ${w.message}${about}`);
  }
}

/** R22B17: a return leg (or a pickup-only request) is driven from the destination back, so it prints that way round. */
function routeText(board: Board, r: Board["boardRequests"][number], leg?: string | null): string {
  const origin = r.origin_id ? board.destName(r.origin_id) : r.origin_text ?? "home";
  const destination = r.destination_resolved_name ?? "?";
  return leg === "return" || r.trip_shape === "one_way_from" ? `${destination}->${origin}` : `${origin}->${destination}`;
}

async function cmdRequests(board: Board, args: Args): Promise<void> {
  const status = flag(args, "status");
  const day = args.pos[0];
  const rows = board.boardRequests.filter((r) => (!status || r.status === status) && (!day || dayOf(requestStart(r)) === day));
  for (const r of rows.sort((a, b) => (a.depart_at ?? "").localeCompare(b.depart_at ?? ""))) {
    console.log(`req ${short(r.id)} ${dayOf(requestStart(r))} ${r.requester_full_name ?? "?"} ${tripTypeOf(r)} ${routeText(board, r)} dep ${t(r.depart_at)} ret ${t(r.return_at)} ${r.adults}a status=${r.status}`);
  }
  console.log(`(${rows.length} requests)`);
}

async function applyOutput(board: Board, mode: "remaining" | "full", args: Args): Promise<void> {
  const policy = await activePolicy(board);
  const context = await gatherSolverContext({ departmentId: board.scope.departmentId, weekStart: board.scope.weekStart, homeDestinationId: board.scope.homeDestinationId,
    policy: { policyId: policy.policyId, policyVersionId: policy.policyVersionId, versionNo: policy.versionNo, rules: policy.rules, settings: policy.settings }, mode });
  const day = flag(args, "day");
  if (day) restrictInputToDay(context.input, day);
  const startedAtMs = nowMs();
  // TODO TT3: like the board, a ride the database would refuse leaves its requests out instead of failing the apply.
  const { output, payload, skipped } = solveSkippingRefusedLegs(context.input, context.requestsById, (solved, solvedInput) => buildApplyPayload({
    output: solved, weekStartMs: context.weekStartMs, policyVersionId: context.policyVersionId, startedAtMs, finishedAtMs: nowMs(),
    inputHash: hashSolverInput(solvedInput), requestsById: context.requestsById, mode, stateFingerprint: context.stateFingerprint }));
  if (skipped.length) console.log(`skipped (the database would refuse the route): ${skipped.map(short).join(", ")}`);
  if (mode === "full") {
    const diff = computeFullResolveDiff(context, output);
    console.log(`full re-solve would replace ${diff.changedOrRemovedRides.length} unpinned rides; ${diff.requestsLosingAssignment} requests would lose their assignment`);
  }
  if (has(args, "dry-run")) {
    console.log(`dry run (nothing applied): solver would serve=${output.stats.served} unmet=${output.stats.unmet} needsDriver=${output.stats.needsDriver} relocations=${output.stats.relocations}`);
    return;
  }
  // R22B17: a whole-week apply can hit a lock or the statement timeout (`server_busy`); the apply is atomic and auto-fill is
  // idempotent, so the tool retries twice, as the QA Sadran did by hand.
  let summary: Awaited<ReturnType<typeof api.applySolverResult>> | undefined;
  for (let attempt = 1; !summary; attempt++) {
    try {
      summary = await api.applySolverResult(board.scope.departmentId, board.scope.weekStart, payload as unknown as Json);
    } catch (error) {
      if (attempt >= 3 || (error as { code?: string }).code !== "server_busy") throw error;
      console.log(`server_busy on apply (attempt ${attempt}), retrying`);
      await new Promise((resolve) => setTimeout(resolve, 2000 * attempt));
    }
  }
  console.log(`applied (${mode}${day ? ` day ${day}` : ""}): inserted=${summary.inserted} deleted=${summary.deleted} unchanged=${summary.unchanged} unassigned=${summary.unassigned_requests.length}${summary.skippedSeries?.length ? ` skippedSeries=${summary.skippedSeries.length} (${summary.skippedSeries.map((s) => s.reason).join(",")})` : ""}`);
  console.log(`solver: served=${output.stats.served} unmet=${output.stats.unmet} needsDriver=${output.stats.needsDriver} relocations=${output.stats.relocations}${output.stats.budgetExhausted ? " BUDGET-EXHAUSTED" : ""}`);
}

async function cmdPlace(board: Board, args: Args): Promise<void> {
  const [reqToken, carToken, time] = [need(args.pos[0], "<requestId>"), need(args.pos[1], "<car>"), need(args.pos[2], "<HH:MM>")];
  const request = resolveRequest(board, reqToken);
  const car = resolveCar(board, carToken);
  // R13B7: a multi-day request is placed whole, as the board's drop does (`place_series_on_car`), never one leg.
  if (request.series_id) {
    await api.placeSeriesOnCar(request.series_id, car.id, has(args, "force"));
    console.log(`placed the whole multi-day request ${short(request.id)} (${request.requester_full_name}) on ${car.name}`);
    return;
  }
  const wantLeg = flag(args, "leg") as "out" | "return" | undefined;
  const anchorDay = dayOf(requestStart(request)) || dayOf(request.depart_at);
  const ctx = dropCtxOf(board, anchorDay);
  let item = ctx.unmetItems.find((i) => i.request.id === request.id && (!wantLeg || i.leg === wantLeg) && (!(isDropOffWithPickup(request)) || wantLeg || i.leg === "out" || !i.leg));
  if (!item && isDropOffWithPickup(request) && wantLeg) {
    // the pickup card is anchored on the return day
    const returnCtx = dropCtxOf(board, dayOf(request.return_at));
    item = returnCtx.unmetItems.find((i) => i.request.id === request.id && i.leg === wantLeg);
  }
  if (!item) throw new UsageError(`request ${short(request.id)} is not an unmet card (status=${request.status}${isDropOffWithPickup(request) ? `; legs covered out=${coveredLegs(board.rides, request.id).out} return=${coveredLegs(board.rides, request.id).return}` : ""})`);
  const day = dayOf(requestStart(item.request));
  const dctx = dropCtxOf(board, day);
  const minutes = minutesOfDay(day, time);
  const req = item.request;
  const window0 = unmetCandidateWindow(dctx, item, minutes);
  if (!window0) throw new UsageError("invalid window (outside the request's day or past 23:59)");
  const connects = connectsOtherLeg(dctx, item, car.id);
  const window = unmetCandidateWindow(dctx, item, minutes, !connects);
  if (!window) throw new UsageError("invalid window");
  // R4B11: the board refuses a private car first (only its owner places requests there), whatever else is wrong.
  if (privateCarBlocks(dctx, car.id, req.requester_id) && !has(args, "force")) throw new UsageError("the board would refuse this drop: private car - only its owner places requests on it (private_car_owner_only)");
  const problems: string[] = [];
  if (unavailable(dctx, car.id, window.startsAt, window.endsAt)) problems.push("car inactive or in maintenance then");
  if (!seatsFit(dctx, car.id, connects ? { adults: req.adults, childSeats: req.child_seats, boosters: req.boosters } : unmetRequestPassengers(req))) problems.push("seats do not fit");
  const originId = req.origin_id ?? board.scope.homeDestinationId;
  const notThere = !connects && !!originId && originMismatch(dctx, car.id, originId, window.startsAt);
  const notThereLine = notThere ? `car is at ${board.destName(carLocationAt(dctx, car.id, window.startsAt))} then, request starts at ${board.destName(originId)}` : "";
  // R20H3 (owner 2026-11-15): for a one-way leg the board asks "לשבץ בכל זאת?" instead of refusing.
  if (notThere && tripTypeOf(req) !== "one_way") problems.push(notThereLine);
  // CH1: on the board a stranded next ride is a question ("לשבץ בכל זאת?"), not a refusal; R20H3: with --pair the
  // opposite unplaced one-way leg that fits is placed with it ("לשבץ את שתיהן").
  const strands = !connects && tripTypeOf(req) === "one_way" && !!req.destination_id && strandsNextRide(dctx, car.id, req.destination_id, window.endsAt);
  if (!isUnmetDropValid(dctx, item, car.id, minutes) && !problems.length) problems.push("overlaps another ride on the car");
  if (problems.length && !has(args, "force")) throw new UsageError(`the board would refuse this drop: ${problems.join("; ")} (use --force to send it to the server anyway)`);
  const placement = unmetPlacement(dctx, req, car.id, window.startsAt);
  if (!placement) throw new UsageError("cannot place: one-way request without a destination place");
  if (!requestWithinFlex(req, window.startsAt, window.endsAt)) {
    throw new UsageError(`window ${t(window.startsAt)}-${t(window.endsAt)} is outside the request's flexibility: send a shift proposal instead: propose ${short(request.id)} shift --car ${JSON.stringify(car.name)} --depart ${t(window.startsAt)}${req.return_at ? ` --return ${t(window.endsAt)}` : ""}${notThere || strands ? " --chain-break" : ""}`);
  }
  if (notThere && tripTypeOf(req) === "one_way") console.log(`note: the board asks "לשבץ בכל זאת?" — ${notThereLine}; someone has to bring the car there. Placing it.`);
  if (strands) {
    const partner = await api.fetchOneWayPartner(req.id, car.id, window.startsAt);
    if (has(args, "pair") && partner) {
      const placed = await api.placeOneWayPair(req.id, partner.request_id, car.id, window.startsAt);
      console.log(`placed both legs on ${car.name}: ${req.requester_full_name} -> ride ${short(placed.out_ride_id)}, then ${partner.requester_name} ${t(partner.depart_at)} -> ride ${short(placed.return_ride_id)} ("לשבץ את שתיהן")`);
      return;
    }
    // R24B6: name the next ride (whose, which day) as the board's question does
    const next = strandedNextRide(dctx, car.id, req.destination_id as string, window.endsAt);
    const nextLine = next?.starts_at ? `: ${next.driver_name ?? "a ride"} ${dayOf(next.starts_at)} ${t(next.starts_at)} from ${next.origin_name ?? "elsewhere"}` : " starts elsewhere";
    console.log(`note: the board asks "לשבץ בכל זאת?" — the car stays at ${req.destination_resolved_name ?? "the destination"} and its next ride${nextLine}${partner ? `; the return leg of ${partner.requester_name} (${short(partner.request_id)}, ${t(partner.depart_at)}) fits too: add --pair for "לשבץ את שתיהן"` : ""}. Placing this leg alone.`);
  }
  const rideId = await api.editRide({
    department_id: board.scope.departmentId, week_start: board.scope.weekStart, car_id: car.id, starts_at: window.startsAt, ends_at: window.endsAt,
    origin_id: placement.originId, destination_id: placement.destinationId, driver_id: placement.driverIsRequester ? req.requester_id : null,
    needs_driver: !placement.driverIsRequester, is_pinned: true, pin_reason: "SADRAN_MANUAL",
    served: [{ request_id: req.id, ...placement.served }],
  });
  // R14B7: the drop snaps to the request's own time when within 15 minutes of it - say so.
  const moved = placedStartVersusDrop(dctx, window, minutes);
  if (moved.moved) console.log(`note: you asked for ${formatMinutes(minutes)}; placed at ${t(window.startsAt)} (the request's own time, or the chauffeur window's start)`);
  console.log(`placed ${req.requester_full_name} on ${car.name} ${t(window.startsAt)}-${t(window.endsAt)} -> ride ${short(rideId)}${placement.driverIsRequester ? "" : " (chauffeur ride, needs a driver)"}${connects ? " (connected to the other leg)" : ""}`);
}

async function cmdMove(board: Board, args: Args): Promise<void> {
  const ride = resolveRide(board, need(args.pos[0], "<rideId>"));
  if (!ride.id || !ride.starts_at || !ride.ends_at || !ride.car_id || !ride.origin_id || !ride.destination_id) throw new UsageError("ride lacks times/car/places");
  const carId = flag(args, "car") ? resolveCar(board, flag(args, "car")!).id : ride.car_id;
  const day = dayOf(ride.starts_at);
  const dctx = dropCtxOf(board, day);
  const startMin = flag(args, "start") ? minutesOfDay(day, flag(args, "start")!) : Math.round((Date.parse(ride.starts_at) - Date.parse(minutesIso(dctx, 0))) / 60_000);
  const oldDuration = Math.round((Date.parse(ride.ends_at) - Date.parse(ride.starts_at)) / 60_000);
  const endMin = flag(args, "end") ? minutesOfDay(day, flag(args, "end")!) : startMin + oldDuration;
  const newEnd = endMin === 1439 ? 1439 : Math.round(endMin / 15) * 15;
  if (startMin < 0 || newEnd > 1439 || newEnd <= startMin) throw new UsageError("invalid window");
  const newStartsAt = minutesIso(dctx, startMin);
  const newEndsAt = minutesIso(dctx, newEnd);
  if (unavailable(dctx, carId, newStartsAt, newEndsAt)) throw new UsageError("car inactive or in maintenance then");
  if (carId !== ride.car_id && !seatsFit(dctx, carId, passengersOf(ride))) throw new UsageError("seats do not fit on that car");
  const served = servedOf(ride);
  const servedRequests = served.map((e) => board.boardRequests.find((r) => r.id === e.request_id)).filter((r): r is NonNullable<typeof r> => !!r);
  const withinFlex = servedRequests.every((r) => requestWithinFlex(r, newStartsAt, newEndsAt));
  const hiddenIds = draftHiddenRideIds(board);
  const others = board.rides.filter((r) => r.id !== ride.id && !(r.id && hiddenIds.has(r.id)) && r.car_id === carId && r.starts_at && r.ends_at && r.status !== "cancelled");
  const collision = others.some((o) => Date.parse(newStartsAt) < Date.parse(o.ends_at!) && Date.parse(o.starts_at!) < Date.parse(newEndsAt));
  const driverEntry = served.find((s) => s.role === "driver") ?? served[0];
  if (!withinFlex && !(collision && ride.status !== "draft")) {
    const hint = driverEntry?.request_id ? `propose ${short(driverEntry.request_id)} shift --ride ${short(ride.id)} --car ${JSON.stringify(board.carName(carId))} --depart ${t(newStartsAt)} --return ${t(newEndsAt)}` : "(no served request to propose to)";
    if (!has(args, "propose") && !has(args, "draft")) throw new UsageError(`beyond the member's flexibility: needs a shift proposal: ${hint} (or re-run move with --propose [--draft])`);
    const prefill: ComposerPrefill = { requestId: driverEntry!.request_id!, rideId: ride.id, type: "shift", payload: { car_id: carId, depart_at: newStartsAt, return_at: newEndsAt, ride_id: ride.id } };
    await createProposalFrom(board, prefill, has(args, "draft"));
    return;
  }
  await api.editRide({
    id: ride.id, department_id: board.scope.departmentId, week_start: board.scope.weekStart, car_id: carId, starts_at: newStartsAt, ends_at: newEndsAt,
    origin_id: ride.origin_id, destination_id: ride.destination_id, driver_id: ride.driver_id, needs_driver: !!ride.needs_driver, notes: ride.notes ?? undefined,
    is_pinned: true, allow_conflict: collision, pin_reason: ride.pin_reason ?? "SADRAN_MANUAL", served: servedToEditRideLegs(served),
  }, ride.version ?? undefined);
  console.log(`moved ride ${short(ride.id)} to ${board.carName(carId)} ${t(newStartsAt)}-${t(newEndsAt)}${collision ? " (OVERLAPS another ride: planning conflict flagged)" : ""}`);
}

async function createProposalFrom(board: Board, prefill: ComposerPrefill, draft: boolean): Promise<string> {
  const templates = await fetchWhatsappTemplates();
  const { data: me } = await supabase.auth.getUser();
  const profile = me.user ? (await fetchProfilesByIds([me.user.id]))[0] : undefined;
  // R5B5: like the board's draft path, a merge's text reads the server's merge_preview (the one source of the times).
  const mergeRequest = board.boardRequests.find((r) => r.id === prefill.requestId);
  const serverMerge = prefill.type === "merge" && prefill.rideId && mergeRequest
    ? await api.fetchMergePreview(prefill.rideId, prefill.requestId, mergePayloadLeg(prefill.payload, mergeRequest)).catch(() => null) : null;
  const built = buildDraftInput(prefill, {
    requests: board.boardRequests, rides: board.rides, templates, destinations: board.destinations, cars: board.cars,
    sadranName: profile?.full_name ?? "", homeDestinationId: board.scope.homeDestinationId, route: board.routeCtx, serverMerge,
  });
  if (!built.ok) throw new UsageError("cannot build this proposal (missing data: a merge needs a driven host ride; a shift needs a time or place change)");
  const pending = board.proposals.find((p) => p.request_id === prefill.requestId && p.status === "sent");
  const id = await api.createProposal(built.input);
  if (draft) { console.log(`draft proposal ${short(id)} (${prefill.type}) created; send it with: send ${short(id)}`); return id; }
  // R14B6: like the composer, a proposal this call created and the server refuses to send is discarded, not left as a draft.
  let sent: api.SendProposalResult;
  try {
    sent = await api.sendProposal(id, [], pending ? { id: pending.id, version: pending.version } : undefined);
  } catch (error) {
    const reason = toAppError(error);
    let left = "";
    if (shouldDiscardAfterFailedSend(error, true)) {
      try { await api.discardProposal(id); left = `; the draft ${short(id)} was discarded`; } catch { left = `; the draft ${short(id)} is still there (discard failed)`; }
    }
    throw new UsageError(`not sent: ${reason.message}${reason.description ? ` (${reason.description})` : ""}${left}`);
  }
  printCarConflicts(sent);
  console.log(`proposal ${short(id)} (${prefill.type}) sent to ${Object.keys(sent.party_tokens).length || 1} party/ies${pending ? ` (replaced ${short(pending.id)})` : ""}`);
  return id;
}

/** R10B6/R10F1: the board asks the Sadran before sending a proposal whose car another pending proposal holds; the CLI prints the warning and sends. */
function printCarConflicts(sent: api.SendProposalResult): void {
  for (const c of sent.car_conflicts ?? []) {
    console.log(`warning: ${c.requester_name}'s ${c.type} proposal ${short(c.proposal_id)} already holds ${c.car_name} ${c.from_at} - ${c.to_at}; sent anyway (if both are accepted the later one is withdrawn as stale)`);
  }
}

async function cmdMerge(board: Board, args: Args): Promise<void> {
  const request = resolveRequest(board, need(args.pos[0], "<requestId>"));
  const host = resolveRide(board, need(args.pos[1], "<rideId>"));
  const leg = (flag(args, "leg") ?? (request.trip_shape === "one_way_from" ? "return" : "out")) as MergeLeg;
  // REQ §13.100 (c): a request may be merged into a ride that still needs a driver (it keeps waiting for a volunteer).
  if (host.needs_driver || !host.driver_id) console.log(`note: host ride ${short(host.id)} still needs a driver; the guest joins it and the ride keeps waiting for a volunteer`);
  const invalid = mergeInvalidReason(host, request, leg, board.routeCtx);
  // The board's quick check does not know chains (CM1): as on the board (`serverMergeLeg`), the server's verdict decides.
  if (invalid) {
    const server = await api.fetchMergePreview(host.id as string, request.id, leg);
    if (!server?.ok) throw new UsageError(`merge not valid: ${server?.code ?? invalid}`);
    console.log(`note: the quick check said ${invalid}; the server accepts it${server.chain ? " (a chained ride)" : ""}`);
  }
  // R22B17: --chain = the board's chain ask (the ride as one trip with the member's other errand, `chain_via`); the server
  // checks it like the board's (merge_preview.chain).
  const payload = { ...mergePayload(host.id as string, leg), ...(has(args, "chain") ? { chain_via: true } : {}) };
  await createProposalFrom(board, { requestId: request.id, rideId: host.id, type: "merge", payload }, has(args, "draft"));
}

async function cmdUnmerge(board: Board, args: Args): Promise<void> {
  const ride = resolveRide(board, need(args.pos[0], "<rideId>"));
  const request = resolveRequest(board, need(args.pos[1], "<requestId>"));
  await api.unmergeRequest(ride.id as string, request.id, ride.version ?? 0);
  console.log(`unmerged ${request.requester_full_name} from ride ${short(ride.id)}; request is unmet again`);
}

async function cmdTripType(board: Board, args: Args): Promise<void> {
  const request = resolveRequest(board, need(args.pos[0], "<requestId>"));
  const type = need(args.pos[1], "<round_trip|one_way|drop_off>") as "round_trip" | "one_way" | "drop_off";
  const res = await api.setRequestTripType(request.id, type, request.version);
  console.log(`trip type -> ${type}: status=${res.status} changed=${res.changed}${res.rideId ? ` ride=${short(res.rideId)}` : ""}${res.restoredReturnAt ? ` restoredReturn=${t(res.restoredReturnAt)}` : ""}${res.defaultedReturnAt ? ` defaultedReturn=${t(res.defaultedReturnAt)}` : ""}`);
}

async function cmdPropose(board: Board, args: Args): Promise<void> {
  const request = resolveRequest(board, need(args.pos[0], "<requestId>"));
  const type = need(args.pos[1], "shift|origin|alternative|deny|external") as "shift" | "origin" | "alternative" | "deny" | "external";
  const draft = has(args, "draft");
  const day = dayOf(requestStart(request)) || board.scope.weekStart;
  const rideId = flag(args, "ride") ? resolveRide(board, flag(args, "ride")!).id ?? null : null;
  const payload: Record<string, unknown> = {};
  if (type === "shift" && request.series_id && !rideId && (flag(args, "depart") || flag(args, "return"))) {
    // R13B6: new times for a multi-day request move its whole span, as the board's series suggestion does: --depart is
    // the time on the series' first day, --return on its last day; the proposal goes on the series head.
    const legs = activeSeriesLegs(await api.fetchSeriesLegs(request.series_id));
    const head = seriesHead(legs);
    const first = legs[0];
    const last = legs[legs.length - 1];
    if (!head || !first || !last) throw new UsageError("the multi-day request has no active days");
    const span = {
      depart_at: flag(args, "depart") ? instantAt(dayOf(first.departAt), flag(args, "depart")!) : first.departAt,
      return_at: flag(args, "return") ? instantAt(dayOf(last.returnAt), flag(args, "return")!) : last.returnAt,
    };
    const carId = flag(args, "car") ? resolveCar(board, flag(args, "car")!).id : null;
    if (!carId) throw new UsageError("a multi-day shift needs --car (the car for the whole span)");
    console.log(`multi-day shift ${t(span.depart_at)} ${dayOf(span.depart_at)} .. ${t(span.return_at)} ${dayOf(span.return_at)} (proposal on the series head ${short(head.id)})`);
    await createProposalFrom(board, seriesSpanPrefill(head.id, carId, span), draft);
    return;
  }
  if (type === "shift") {
    const day0 = flag(args, "day") ?? day;
    const startsAt = flag(args, "depart") ? instantAt(day0, flag(args, "depart")!) : request.depart_at;
    const endsAt = flag(args, "return") ? instantAt(day0, flag(args, "return")!) : request.return_at;
    if (rideId) payload.ride_id = rideId;
    // R5B3 (QA run 6): a drop-off shift given ONE time (or --leg) is a one-leg shift, as the board sends it - it
    // carries the car and that leg only, so the other leg stays where it is.
    const oneLegArg = flag(args, "leg") as "out" | "return" | undefined;
    const oneLeg = tripTypeOf(request) === "drop_off" ? (oneLegArg ?? (flag(args, "return") && !flag(args, "depart") ? "return" : flag(args, "depart") && !flag(args, "return") ? "out" : undefined)) : undefined;
    if (!oneLeg && tripTypeOf(request) === "drop_off" && flag(args, "car") && flag(args, "depart") && flag(args, "return")) {
      // R13B11: both legs of a הקפצה at new times - the server places both (`_shift_place_on_car` without `leg`); the
      // board's one-leg payload (`unmetShiftPayload`) would carry only the departure and keep the old pickup.
      Object.assign(payload, { car_id: resolveCar(board, flag(args, "car")!).id, depart_at: startsAt, return_at: endsAt });
    } else if (oneLeg && flag(args, "car")) {
      payload.car_id = resolveCar(board, flag(args, "car")!).id;
      payload.leg = oneLeg;
      if (oneLeg === "return") payload.return_at = endsAt; else payload.depart_at = startsAt;
    } else if (flag(args, "car") && startsAt) {
      // Same payload the board builds for an unmet drop outside the request's flexibility (places from the placement).
      const car = resolveCar(board, flag(args, "car")!);
      const dctx = dropCtxOf(board, dayOf(requestStart(request)) || day0);
      const item = dctx.unmetItems.find((i) => i.request.id === request.id);
      const minutes = Math.round((Date.parse(startsAt) - Date.parse(minutesIso(dctx, 0))) / 60_000);
      const window = flag(args, "return") || tripTypeOf(request) === "round_trip" ? (endsAt ? { startsAt, endsAt } : null) : item ? unmetCandidateWindow(dctx, item, minutes) : null;
      const placement = window ? unmetPlacement(dctx, request, car.id, window.startsAt) : null;
      if (!window || !placement) throw new UsageError("cannot build the shift window/places for that car (give --depart and, for a round trip, --return)");
      Object.assign(payload, unmetShiftPayload(request, car.id, window, placement));
    } else {
      if (flag(args, "car")) payload.car_id = resolveCar(board, flag(args, "car")!).id;
      if (flag(args, "depart")) payload.depart_at = startsAt;
      if (flag(args, "return")) payload.return_at = endsAt;
    }
    // CH1 / R20H3: the Sadran's "לשבץ בכל זאת" - leave the car where its next ride does not start, or start a one-way
    // leg where the car is not standing (the board sends this flag after the question).
    if (has(args, "chain-break")) payload.allow_chain_break = true;
  } else if (type === "origin") {
    payload.origin_id = (resolvePlace(board, need(flag(args, "origin"), "--origin") as string) as { presetId: string }).presetId;
    payload.car_id = resolveCar(board, need(flag(args, "car"), "--car") as string).id;
  } else if (type === "alternative") {
    // REQ §13.112 (a), R11M2: the same payload the board builds for a `useAlternative` suggestion - the car(s), when the car
    // leaves home (`depart_at`) and, for a pickup from the drop-off place, when the member is back (`return_at`). Without
    // --car/--depart the solver's own suggestion for this request is used (`day <date>` lists it).
    const alt = request.alternative;
    if (!alt) throw new UsageError("this request has no plan B (fallback=alternative with a drop point); only such a request can get an alternative proposal");
    let carId = flag(args, "car") ? resolveCar(board, flag(args, "car")!).id : undefined;
    let departIso = flag(args, "depart") ? instantAt(day, flag(args, "depart")!) : undefined;
    let returnIso = flag(args, "return") ? instantAt(day, flag(args, "return")!) : undefined;
    let returnCarId = flag(args, "return-car") ? resolveCar(board, flag(args, "return-car")!).id : undefined;
    if (!carId || !departIso) {
      const policy = await api.fetchActivePolicy(board.scope.departmentId);
      const output = policy ? await solverPreview(board, policy).catch(() => null) : null;
      const suggestion = unmetItemsOf(board, day, output).find((i) => i.request.id === request.id)?.solverInfo?.suggestions.find((x) => x.kind === "useAlternative");
      if (!suggestion || suggestion.kind !== "useAlternative") throw new UsageError("give --car and --depart (the solver found no plan-B placement for this request to take them from)");
      carId ??= suggestion.carId;
      departIso ??= slotToIso(suggestion.departSlot, board.weekStartMs);
      if (!returnIso && suggestion.returnSlot != null) returnIso = slotToIso(suggestion.returnSlot, board.weekStartMs);
      returnCarId ??= suggestion.returnCarId;
    }
    const arriveMs = Date.parse(alt.arrive_by);
    if (!(Date.parse(departIso) < arriveMs) || dayOf(departIso) !== dayOf(alt.arrive_by)) {
      throw new UsageError(`--depart ${t(departIso)} must be before the member's drop-off arrival ${t(alt.arrive_by)} on the same day`);
    }
    const pickupElsewhere = !!alt.pickup && (!!alt.pickup_place_id || !!alt.pickup_place_text);
    if (alt.pickup && alt.pickup_at && !pickupElsewhere) {
      // a pickup from the drop-off place: the car brings the member back, `return_at` within 4 hours after the pickup
      const pickupMs = Date.parse(alt.pickup_at);
      if (!returnIso) {
        const driveMs = Math.max(15 * 60_000, arriveMs - Date.parse(departIso));
        returnIso = new Date(Math.ceil((pickupMs + driveMs) / 900_000) * 900_000).toISOString();
        console.log(`(--return defaulted to ${t(returnIso)}: the pickup at ${t(alt.pickup_at)} plus the drive)`);
      }
      if (Date.parse(returnIso) < pickupMs || Date.parse(returnIso) > pickupMs + 4 * 3_600_000) {
        throw new UsageError(`--return ${t(returnIso)} must be between the pickup ${t(alt.pickup_at)} and 4 hours after it (the time the member is back home)`);
      }
    } else if (returnIso) {
      throw new UsageError(alt.pickup
        ? `--return is not used: the pickup from another place (${t(alt.pickup_at)}) is its own ride - set its car with --return-car`
        : "--return is not used: this plan B has no pickup");
    }
    payload.car_id = carId;
    if (returnCarId && returnCarId !== carId) payload.return_car_id = returnCarId;
    payload.depart_at = departIso;
    if (returnIso) payload.return_at = returnIso;
  } else if (type === "deny" || type === "external") {
    if (flag(args, "reason")) payload.reason = flag(args, "reason");
    if (type === "external") payload.hint = flag(args, "hint") ?? "cab";
  }
  await createProposalFrom(board, { requestId: request.id, rideId, type, payload }, draft);
}

async function cmdSend(board: Board, args: Args): Promise<void> {
  const proposal = board.proposals.find((p) => p.id === resolveId(need(args.pos[0], "<proposalId>"), board.proposals.map((p) => p.id), "proposal"))!;
  const pending = board.proposals.find((p) => p.request_id === proposal.request_id && p.status === "sent" && p.id !== proposal.id);
  const sent = await api.sendProposal(proposal.id, [], pending ? { id: pending.id, version: pending.version } : undefined);
  printCarConflicts(sent);
  console.log(`proposal ${short(proposal.id)} sent to ${Object.keys(sent.party_tokens).length || 1} party/ies${pending ? ` (replaced ${short(pending.id)})` : ""}`);
}

async function cmdProposals(board: Board): Promise<void> {
  for (const p of board.proposals.sort((a, b) => a.created_at.localeCompare(b.created_at))) {
    const parties = await api.fetchProposalParties(p.id);
    const req = board.requests.find((r) => r.id === p.request_id);
    console.log(`prop ${short(p.id)} ${p.type} ${p.status} req=${short(p.request_id)} (${req?.requester_full_name ?? "?"}) ride=${short(p.ride_id)} v${p.version}${p.answered_at ? ` answered=${p.answered_via}` : ""}${parties.length ? ` parties[${parties.map((x) => `${short(x.profile_id)}:${x.response}`).join(",")}]` : ""}`);
  }
}

async function cmdApply(args: Args, board: Board): Promise<void> {
  const proposal = board.proposals.find((p) => p.id === resolveId(need(args.pos[0], "<proposalId>"), board.proposals.map((p) => p.id), "proposal"))!;
  if (proposal.status === "applied") { console.log(`proposal ${short(proposal.id)} is already applied (an accepted answer applies it automatically)`); return; }
  if (proposal.status !== "accepted") throw new UsageError(`proposal is ${proposal.status}; only an accepted proposal can be applied`);
  const rideId = await api.applyProposal(proposal.id);
  console.log(`proposal ${short(proposal.id)} applied -> ride ${short(rideId)}`);
}

async function cmdReserve(board: Board, args: Args): Promise<void> {
  const car = resolveCar(board, need(args.pos[0], "<car>"));
  const day = need(args.pos[1], "<day>");
  const [from, to] = need(args.pos[2], "<HH:MM-HH:MM>").split("-");
  const note = args.pos.slice(3).join(" ");
  if (!from || !to || !note) throw new UsageError("reserve <car> <day> <HH:MM-HH:MM> <note>");
  const rideId = await api.editRide({ department_id: board.scope.departmentId, week_start: board.scope.weekStart, car_id: car.id, starts_at: instantAt(day, from), ends_at: instantAt(day, to),
    origin_id: board.scope.homeDestinationId, destination_id: board.scope.homeDestinationId, driver_id: null, notes: note, is_pinned: true, pin_reason: "SADRAN_MANUAL", served: [] });
  console.log(`reserved ${car.name} ${day} ${from}-${to} "${note}" -> ride ${short(rideId)}`);
}

/** REQ §13.103 b: "the car was moved from A to B" — decides where the car is from then on (`mark_car_move`). */
async function cmdCarMove(board: Board, args: Args): Promise<void> {
  const car = resolveCar(board, need(args.pos[0], "<car>"));
  const from = resolvePlace(board, need(args.pos[1], "<from>"));
  const to = resolvePlace(board, need(args.pos[2], "<to>"));
  if (!("presetId" in from) || !("presetId" in to)) throw new UsageError("car-move needs list places for <from> and <to>");
  const at = need(args.pos[3], "<HH:MM>");
  const day = flag(args, "day") ?? board.scope.weekStart;
  const minutes = Number(flag(args, "minutes") ?? 60);
  const { data, error } = await supabase.rpc("mark_car_move", { p_car_id: car.id, p_from_place: from.presetId, p_to_place: to.presetId, p_at: instantAt(day, at), p_minutes: minutes });
  if (error) throw new UsageError(`car-move refused: ${error.message}`);
  console.log(`car ${car.name} moved ${from.name} -> ${to.name} ${day} ${at} (${minutes} min) -> ride ${short(data)}`);
}

async function cmdPublish(board: Board, args: Args): Promise<void> {
  const days = flag(args, "days")?.split(",");
  const publishedDays = async () => (await api.fetchPublicationReadiness(board.scope.departmentId, board.scope.weekStart)).filter((d) => d.published).map((d) => d.day);
  const before = new Set(await publishedDays().catch(() => [] as string[]));
  const id = await publishWithScores(board.scope.departmentId, board.scope.weekStart, { days, allowUnanswered: has(args, "allow-unanswered"), allowDriverless: has(args, "allow-driverless") });
  // Report what was actually published (the RPC publishes every ready day when no --days is given), not what was asked for.
  const after = await publishedDays().catch(() => null);
  const newly = after ? after.filter((d) => !before.has(d)) : null;
  console.log(`published ${newly ? (newly.length ? `days ${newly.join(",")}` : "no new days (nothing was ready)") : "(days unknown: readiness unavailable)"}${after ? ` | published now: ${after.join(",") || "-"}` : ""} | siddur version ${id}`);
}

/** Assign (or clear with `none`) the driver of a chauffeur / needs-driver ride, keeping everything else on it. */
async function cmdAssignDriver(board: Board, args: Args): Promise<void> {
  const ride = resolveRide(board, need(args.pos[0], "<rideId>"));
  if (!ride.id || !ride.starts_at || !ride.ends_at || !ride.car_id || !ride.origin_id || !ride.destination_id) throw new UsageError("ride lacks times/car/places");
  const who = need(args.pos[1], "<member name|email-prefix|id|none>");
  const members = await loadMembers(board);
  const driver = who === "none" ? null : pickMember(members, who);
  // R5B7: the board's driver picker path (`set_ride_driver`) - it notifies the driver and the passengers.
  await api.setRideDriver(ride.id, driver?.id ?? null, ride.version ?? 0);
  console.log(`ride ${short(ride.id)} driver: ${driver ? `${driver.name} (${short(driver.id)})` : "(none, needs a driver)"}`);
}

/** `add-passengers <ride> <name>[:adult|child_seat|booster]...` - the siddur "+ נוסעים" action, as the Sadran. */
async function cmdAddPassengers(board: Board, args: Args): Promise<void> {
  const ride = resolveRide(board, need(args.pos[0], "<rideId>"));
  if (!ride.id) throw new UsageError("ride has no id");
  const names = args.pos.slice(1);
  if (!names.length) throw new UsageError("add-passengers <ride> <name>[:adult|child_seat|booster]...");
  const passengers = names.map((token) => {
    const [name, kind] = token.split(":");
    const seat = (kind ?? "adult") as "adult" | "child_seat" | "booster";
    if (!["adult", "child_seat", "booster"].includes(seat)) throw new UsageError(`seat kind must be adult|child_seat|booster (got ${kind})`);
    return { display_name: name!, seat_kind: seat };
  });
  await addRidePassengers(ride.id, ride.version ?? 0, passengers);
  console.log(`added ${passengers.map((p) => `${p.display_name}(${p.seat_kind})`).join(", ")} to ride ${short(ride.id)}`);
}

/** REQ item 289: `stop-options <ride> <out|return> <place>` / `add-stop <ride> <out|return> <place> [--gap N] [--accept-detour] [--people a,b]`. */
async function cmdStop(board: Board, args: Args, add: boolean): Promise<void> {
  const ride = resolveRide(board, need(args.pos[0], "<rideId>"));
  const leg = legArg(args.pos[1]);
  const place = resolvePlace(board, need(args.pos[2], "<place>"));
  if (!add) { printStopOptions(await stopOptions(ride.id as string, leg, place)); return; }
  const gap = flag(args, "gap"); const people = flag(args, "people");
  await addStop(ride.id as string, ride.version ?? 0, leg, place, gap ? Number(gap) : undefined, has(args, "accept-detour"),
    (people ? String(people).split(",") : []).filter(Boolean).map((n) => ({ display_name: n.trim(), seat_kind: "adult" as const })));
}

interface MemberContact { id: string; name: string; phone: string | null; role: string; email: string | null }
async function loadMembers(board: Board): Promise<MemberContact[]> {
  const { data, error } = await supabase.from("department_members").select("profile_id, role").eq("department_id", board.scope.departmentId).is("removed_at", null);
  if (error) throw new Error(error.message);
  const ids = (data ?? []).map((m) => m.profile_id);
  const profiles = await fetchProfilesByIds(ids);
  const { data: emailRows } = await supabase.from("profiles").select("id, email").in("id", ids);
  const emails = new Map((emailRows ?? []).map((r) => [r.id, r.email as string | null]));
  return profiles.map((p) => ({ id: p.id, name: p.full_name, phone: p.phone, email: emails.get(p.id) ?? null, role: (data ?? []).find((m) => m.profile_id === p.id)?.role ?? "member" }));
}
function pickMember(members: readonly MemberContact[], token: string): MemberContact {
  const lower = token.toLowerCase();
  const found = members.filter((m) => m.id === token || m.id.endsWith(token) || m.id.startsWith(token) || m.name.toLowerCase().includes(lower));
  if (found.length !== 1) throw new UsageError(`member '${token}' ${found.length ? `is ambiguous (${found.slice(0, 5).map((m) => m.name).join(", ")})` : "not found"}`);
  return found[0]!;
}

/** `contacts [<name filter>]` - the Sadran's contact list (name, phone, id) for WhatsApp follow-ups. */
async function cmdContacts(board: Board, args: Args): Promise<void> {
  const filter = args.pos[0]?.toLowerCase();
  const members = (await loadMembers(board)).filter((m) => !filter || m.name.toLowerCase().includes(filter) || (m.email ?? "").toLowerCase().includes(filter)).sort((a, b) => a.name.localeCompare(b.name));
  for (const m of members) console.log(`${m.name} | ${m.email ?? "no email"} | ${m.phone ?? "no phone"} | ${m.role} | ${short(m.id)}`);
  console.log(`(${members.length} members)`);
}

/** `fewer-days <request> <first-day> <last-day> [--car C] [--draft]` - the board's "להציע פחות ימים": a shift proposal with `series_span`. */
async function cmdFewerDays(board: Board, args: Args): Promise<void> {
  const request = resolveRequest(board, need(args.pos[0], "<requestId>"));
  const firstDay = need(args.pos[1], "<first-day yyyy-mm-dd>");
  const lastDay = need(args.pos[2], "<last-day yyyy-mm-dd>");
  if (!request.series_id) throw new UsageError("that request is not part of a multi-day series");
  const legs = activeSeriesLegs(await api.fetchSeriesLegs(request.series_id));
  const from = legs.findIndex((l) => dayOf(l.departAt) === firstDay);
  const to = legs.findIndex((l) => dayOf(l.departAt) === lastDay);
  if (from < 0 || to < 0) throw new UsageError(`days must be legs of the series (${legs.map((l) => dayOf(l.departAt)).join(", ")})`);
  if (to < from) throw new UsageError("the last day cannot be before the first day (a single day is allowed, REQ §13.105 d)");
  const span = buildSeriesSpan(legs, from, to);
  if (!span) throw new UsageError("the span must be consecutive, non-empty and strictly shorter than the whole series");
  const hidden = draftHiddenRideIds(board);
  const busy = (carId: string) => board.rides.some((r) => r.car_id === carId && r.status !== "cancelled" && !(r.id && hidden.has(r.id)) && r.starts_at && r.ends_at
    && Date.parse(span.depart_at) < Date.parse(r.ends_at) && Date.parse(r.starts_at) < Date.parse(span.return_at));
  const car = flag(args, "car") ? resolveCar(board, flag(args, "car")!)
    : board.cars.find((c) => c.status === "active" && c.type === "shared" && !busy(c.id) && !board.maintenance.some((m) => m.car_id === c.id && Date.parse(span.depart_at) < Date.parse(m.ends_at) && Date.parse(m.starts_at) < Date.parse(span.return_at)));
  if (!car) throw new UsageError("no car is free for the whole span (give --car)");
  const head = seriesHead(legs);
  const requestId = head && board.requests.some((r) => r.id === head.id) ? head.id : request.id;
  console.log(`fewer days ${firstDay}..${lastDay} on ${car.name}${requestId !== request.id ? ` (proposal on the series head ${short(requestId)})` : ""}`);
  await createProposalFrom(board, seriesSpanPrefill(requestId, car.id, span), has(args, "draft"));
}

/** `withdraw-duplicate <request>` - the board's "withdraw as duplicate" (the member is notified and may answer "not a duplicate"). */
async function cmdWithdrawDuplicate(board: Board, args: Args): Promise<void> {
  const request = resolveRequest(board, need(args.pos[0], "<requestId>"));
  await api.withdrawDuplicateRequest(request.id, request.version);
  console.log(`request ${short(request.id)} (${request.requester_full_name ?? "?"}) withdrawn as a duplicate`);
}

/**
 * `cancel-ride <ride> [reason] [--close <req>[,<req>...]] [--continue <req>[,<req>...]]` - the board's "בטל נסיעה"
 * (REQ §13.162 a, `sadran_cancel_ride`): the `--close` requests are closed ("הנסיעה כבר לא רלוונטית"), the `--continue`
 * ones stay on the kept ride (O29-2 (3) "ממשיך/ה בנסיעה"), every other request goes back to the waiting list.
 */
async function cmdCancelRide(board: Board, args: Args): Promise<void> {
  const ride = resolveRide(board, need(args.pos[0], "<rideId>"));
  const served = [...new Set(servedOf(ride).map((entry) => entry.request_id).filter((id): id is string => !!id))];
  const close = flagAll(args, "close").flatMap((token) => token.split(",")).filter(Boolean).map((token) => resolveId(token, served, "request on this ride"));
  const keepOn = flagAll(args, "continue").flatMap((token) => token.split(",")).filter(Boolean).map((token) => resolveId(token, served, "request on this ride"));
  await api.sadranCancelRide(ride.id as string, args.pos.slice(1).join(" ") || "qa", ride.version ?? 0, close, keepOn);
  console.log(`ride ${short(ride.id)} ${keepOn.length ? `kept for ${keepOn.map(short).join(",")}` : "cancelled"}; closed: ${close.map(short).join(",") || "none"}; back to the waiting list: ${served.filter((id) => !close.includes(id) && !keepOn.includes(id)).map(short).join(",") || "none"}`);
}

/** `close <req> [reason]` - the unmet card's "הנסיעה כבר לא רלוונטית" (REQ §13.162 b, `close_request`). */
async function cmdCloseRequest(board: Board, args: Args): Promise<void> {
  const request = resolveRequest(board, need(args.pos[0], "<requestId>"));
  await api.closeRequest(request.id, request.version, args.pos.slice(1).join(" "));
  console.log(`request ${short(request.id)} (${request.requester_full_name ?? "?"}) closed`);
}

/** `restore <req>` - the change log's "החזר לרשימת ההמתנה" for a closed request (REQ §13.162 d, `restore_closed_request`). */
async function cmdRestoreClosed(board: Board, args: Args): Promise<void> {
  const id = resolveId(need(args.pos[0], "<requestId>"), board.requests.map((r) => r.id), "request");
  const request = board.requests.find((r) => r.id === id)!;
  await api.restoreClosedRequest(request.id, request.version);
  console.log(`request ${short(request.id)} back on the waiting list`);
}

/**
 * Concurrency QA (`--at HH:MM:SS` local time, or epoch ms; also QA_FIRE_AT): after the board is loaded, wait until
 * that instant so two Sadrans' commands, started a few seconds apart, reach the database together on the same state.
 */
async function waitUntilFireTime(args: Args): Promise<void> {
  const raw = flag(args, "at") ?? process.env.QA_FIRE_AT;
  if (!raw) return;
  let target = Number(raw);
  if (!/^\d{10,}$/.test(raw)) {
    const match = /^(\d{1,2}):(\d{2}):(\d{2})$/.exec(raw);
    if (!match) throw new UsageError("--at HH:MM:SS (local) or epoch ms");
    target = fromZonedTime(`${dateKey(new Date())}T${match[1].padStart(2, "0")}:${match[2]}:${match[3]}`, TZ).getTime();
  }
  const wait = target - Date.now();
  if (wait < 0) console.log(`(--at: ${-wait} ms late)`);
  else await new Promise((resolve) => setTimeout(resolve, wait));
  console.log(`fired at ${new Date().toISOString()}`);
}

async function cmdAdvanceLive(board: Board): Promise<void> {
  // The cron job (`app.tick()` -> `advance_week_phases`) is not reachable from a browser session, and calling it
  // with a future "now" would also close/archive other departments' and earlier weeks. On the disposable stack the
  // service role flips just this department/week from published to live (what the tick does once the week starts).
  const service = createClient(process.env.VITE_SUPABASE_URL as string, process.env.QA_SERVICE_KEY as string, { auth: { persistSession: false, autoRefreshToken: false } });
  const { data: before } = await service.from("weeks").select("phase").eq("department_id", board.scope.departmentId).eq("week_start", board.scope.weekStart).single();
  if (before?.phase !== "published") throw new UsageError(`week is ${before?.phase}; only a published week can go live (publish first)`);
  const { error } = await service.from("weeks").update({ phase: "live" }).eq("department_id", board.scope.departmentId).eq("week_start", board.scope.weekStart).eq("phase", "published");
  if (error) throw new Error(`could not advance the week: ${error.message}`);
  console.log(`week ${board.scope.weekStart} phase: published -> live`);
}

function usage(): void {
  console.log(`qa:sadran <command> [--out DIR] [--surface board|none] [--email E --password P] [--dept NAME|ID] [--week YYYY-MM-DD]
  week | day <date> | requests [<date>] [--status S] | proposals
  autofill [--day D] [--dry-run] | resolve-full [--dry-run]
  place <req> <car> <HH:MM> [--leg out|return] [--pair] [--force]
  move <ride> [--car C] [--start HH:MM] [--end HH:MM] [--propose [--draft]]
  merge <req> <ride> [--leg out|return|both] [--chain] [--draft] | unmerge <ride> <req>
  trip-type <req> <round_trip|one_way|drop_off>
  propose <req> shift [--car C --depart HH:MM --return HH:MM --day D --ride R --no-places --chain-break] | origin --origin P --car C | deny [--reason T] | external [--hint cab|rental|public_transport|private|waive] [--reason T] | alternative [--car C --depart HH:MM] [--return HH:MM (pickup from the drop-off place only; default pickup + drive)] [--return-car C (pickup car)]  [--draft]  (no --car/--depart = the solver's useAlternative numbers)
  send <proposal> | withdraw <proposal> | discard <proposal> | apply <proposal>
  unassign <ride> | cancel-ride <ride> [reason] [--close <req>,...] [--continue <req>,...] | close <req> [reason] | restore <req> | reserve <car> <day> <HH:MM-HH:MM> <note> | car-move <car> <from> <to> <HH:MM> [--day D] [--minutes N]
  message <memberEmail> <text> | messages [--new]
  fewer-days <req> <first-day> <last-day> [--car C] [--draft] | withdraw-duplicate <req>
  assign-driver <ride> <member|none> | add-passengers <ride> <name>[:adult|child_seat|booster]... | stop-options <ride> <out|return> <place> | add-stop <ride> <out|return> <place> [--gap N] [--accept-detour] [--people a,b] | contacts [<name>]
  send-held [--days d1,d2]   (the board's "שלח את כל ההצעות" notices part; every command holds its member notices unless --surface none)
  publish [--days d1,d2] [--allow-unanswered] [--allow-driverless] | advance live
  any command: --at HH:MM:SS (local) or epoch ms = load the board, then wait until that instant (two Sadrans racing)`);
}

run(async () => {
  const args = parseArgs(process.argv.slice(process.argv.indexOf("--") + 1 || 2));
  if (args.cmd === "help") { usage(); return; }
  const { board } = await open(args);
  await waitUntilFireTime(args);
  switch (args.cmd) {
    case "week": return cmdWeek(board);
    case "day": return cmdDay(board, need(args.pos[0], "<yyyy-mm-dd>"));
    case "requests": return cmdRequests(board, args);
    case "proposals": return cmdProposals(board);
    case "autofill": return applyOutput(board, "remaining", args);
    case "resolve-full": return applyOutput(board, "full", args);
    case "place": return cmdPlace(board, args);
    case "move": return cmdMove(board, args);
    case "merge": return cmdMerge(board, args);
    case "unmerge": return cmdUnmerge(board, args);
    case "trip-type": return cmdTripType(board, args);
    case "propose": return cmdPropose(board, args);
    case "send": return cmdSend(board, args);
    case "withdraw": { await api.withdrawProposal(resolveId(need(args.pos[0], "<proposalId>"), board.proposals.map((p) => p.id), "proposal")); console.log("withdrawn"); return; }
    case "discard": { await api.discardProposal(resolveId(need(args.pos[0], "<proposalId>"), board.proposals.map((p) => p.id), "proposal")); console.log("discarded"); return; }
    case "apply": return cmdApply(args, board);
    case "unassign": { const r = resolveRide(board, need(args.pos[0], "<rideId>")); await api.unassignRide(r.id as string, r.version ?? 0); console.log(`ride ${short(r.id)} unassigned; its requests are unmet again`); return; }
    case "cancel-ride": return cmdCancelRide(board, args);
    case "close": return cmdCloseRequest(board, args);
    case "restore": return cmdRestoreClosed(board, args);
    case "reserve": return cmdReserve(board, args);
    case "car-move": return cmdCarMove(board, args);
    case "assign-driver": return cmdAssignDriver(board, args);
    case "add-passengers": return cmdAddPassengers(board, args);
    case "stop-options": return cmdStop(board, args, false);
    case "add-stop": return cmdStop(board, args, true);
    case "contacts": return cmdContacts(board, args);
    case "fewer-days": return cmdFewerDays(board, args);
    case "withdraw-duplicate": return cmdWithdrawDuplicate(board, args);
    case "message": {
      const to = need(args.pos[0], "<memberEmail>"); const text = args.pos.slice(1).join(" ");
      if (!text) throw new UsageError("message <memberEmail> <text>");
      appendMail(OUT, { from: SADRAN_EMAIL, to, text, re: flag(args, "re") });
      console.log(`message to ${to} written to the mailbox`); return;
    }
    case "messages": printMail(mailFor(OUT, SADRAN_EMAIL, has(args, "new"), ["sadran"])); return;
    case "send-held": {
      const days = flag(args, "days");
      // R22B17: say what was held before and after - notices that net out (taken off and put back) are dropped, not sent.
      const heldOf = async () => (await api.fetchPublicationReadiness(board.scope.departmentId, board.scope.weekStart))
        .reduce((sum, day) => sum + (day.heldNotices ?? 0), 0);
      const before = await heldOf();
      const sent = await api.flushHeldNotices(board.scope.departmentId, board.scope.weekStart, days ? days.split(",") : null);
      const after = await heldOf();
      console.log(`held board notices: ${before} held, ${sent} sent, ${Math.max(0, before - after - sent)} dropped (no net change), ${after} still held${days ? "" : " (all days)"}`);
      return;
    }
    case "publish": return cmdPublish(board, args);
    case "advance": if (args.pos[0] === "live") return cmdAdvanceLive(board); throw new UsageError("advance live");
    default: usage(); throw new UsageError(`unknown command ${args.cmd}`);
  }
});
