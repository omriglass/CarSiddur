// `npm run qa:member -- --as <email> <command>` — what a member does in the app, through the app's
// own api functions / RPCs, signed in as that member on the disposable stack.
import { fromZonedTime } from "date-fns-tz";

import { fetchDepartmentMembers } from "@/features/auth/api";
import { fetchDestinations, fetchRideTypes } from "@/features/fleet/api";
import { fetchNotifications, fetchProposalLink, markAllNotificationsRead } from "@/features/inbox/api";
import { answerProposal } from "@/features/proposals/api";
import { carNowWindow } from "@/features/requests/carNow";
import { destinationValuesToStopPayload } from "@/features/requests/stops";
import * as requests from "@/features/requests/api";
import { addRidePassengers } from "@/features/rides/api";
import { fetchBoardRides, fetchMyUpcomingRides } from "@/features/siddur/api";
import { servedOf, rideViaNames } from "@/features/sadran/applySolve";
import { fetchWaitlistGroups, resolveWaitlistGroup } from "@/features/waitlist/api";
import { orderedSelection } from "@/features/waitlist/orderedSelection";
import { supabase } from "@/integrations/supabase/client";
import { parseRideRoute } from "@/lib/rideRoute";
import { TZ, dateKey, formatTime, weekStartFor } from "@/lib/time";
import { parseHHMM, formatMinutes } from "@/components/timeField15Format";

import {
  UsageError, appendMail, flag, flagAll, has, mailFor, memberPassword, need, outDir, parseArgs, printMail, resolveId, resolvePlaceToken, resolveScope, run, scopeHint, short, signIn,
  type Args, type Scope,
} from "./lib/common";
import { addStop, legArg, printStopOptions, stopOptions } from "./lib/stops";

const t = (iso: string | null | undefined): string => (iso ? formatTime(new Date(iso)) : "--:--");
const instantAt = (day: string, hhmm: string): string => {
  const m = parseHHMM(hhmm);
  if (m == null) throw new UsageError(`bad time ${hhmm} (want HH:MM)`);
  return fromZonedTime(`${day}T${formatMinutes(m)}:00`, TZ).toISOString();
};
const oneLine = (text: string): string => text.replace(/\{\{\s*link\s*\}\}/g, "(link: use `answer <proposalId> accept|decline`)").replace(/\s+/g, " ").trim();
const FLEX: Record<string, string> = { "0": "0", "15": "15 min", "30": "30 min", "60": "1 hour", "120": "2 hours", any: "1 day", day: "1 day" };
const flex = (value: string | undefined): string | undefined => (value === undefined ? undefined : FLEX[value] ?? (() => { throw new UsageError(`flex must be one of ${Object.keys(FLEX).join(",")}`); })());
const weekOf = (day: string): string => dateKey(weekStartFor(new Date(instantAt(day, "12:00"))));

type TripKind = "round_trip" | "one_way" | "drop_off";
function shapeFor(type: TripKind, args: Args): "round_trip" | "one_way_to" | "one_way_from" {
  if (type === "round_trip") return "round_trip";
  if (has(args, "from")) return "one_way_from";
  if (type === "drop_off" && has(args, "pickup")) return "round_trip";
  return "one_way_to";
}

let OUT = "";
let EMAIL = "";
let ME = "";
let SCOPE: Scope | null = null;

async function open(args: Args): Promise<void> {
  OUT = outDir(args);
  EMAIL = need(flag(args, "as"), "--as <memberEmail>");
  const user = await signIn({ email: EMAIL, password: flag(args, "password") ?? memberPassword(OUT, EMAIL) });
  ME = user.id;
  const hint = scopeHint(OUT);
  const day = args.cmd === "request" || args.cmd === "siddur" ? args.pos[0] ?? flag(args, "day") : flag(args, "day");
  SCOPE = await resolveScope(args, { departmentId: hint.departmentId, weekStart: day && /^\d{4}-\d\d-\d\d$/.test(day) ? weekOf(day) : hint.weekStart }).catch(() => null);
}

function reqLine(r: requests.MyRequestRow): string {
  const route = `${r.originName ?? r.originText ?? "home"}->${r.destination}${r.stops.length ? ` via ${r.stops.map((s) => s.name).join(",")}` : ""}`;
  const ride = r.ride ? ` ride=${short(r.ride.id)} ${t(r.ride.startsAt)}-${t(r.ride.endsAt)}` : "";
  const prop = r.pendingProposal ? ` PROPOSAL=${short(r.pendingProposal.id)}/${r.pendingProposal.type} "${oneLine(r.pendingProposal.reasonHe)}"` : "";
  return `req ${short(r.id)} ${dateKey(r.departAt ?? r.returnAt ?? r.weekStart)} ${r.tripType} ${route} dep ${t(r.departAt)}${r.returnAt ? ` ret ${t(r.returnAt)}` : ""} status=${r.status}${r.statusReason ? `(${r.statusReason})` : ""}${r.isLate ? " LATE" : ""}${r.changedSinceSolve ? " changed" : ""}${ride}${prop}`;
}

async function cmdInbox(args: Args): Promise<void> {
  const rows = await fetchNotifications(ME);
  const shown = has(args, "all") ? rows : rows.slice(0, Number(flag(args, "limit") ?? 15));
  for (const n of shown) console.log(`[${n.created_at.slice(0, 16)}] ${n.read_at ? " " : "*"} ${n.event} ${short(n.id)} ${oneLine(n.title_he)} | ${oneLine(n.body_he)} | ${(n.data as { url?: string } | null)?.url ?? ""}`);
  console.log(`(${rows.length} notifications, ${rows.filter((n) => !n.read_at).length} unread)`);
  printMail(mailFor(OUT, EMAIL, true));
  if (has(args, "mark-read")) await markAllNotificationsRead(ME);
}

async function proposalType(id: string): Promise<string> {
  const { data } = await supabase.from("proposals").select("type").eq("id", id).maybeSingle();
  return data?.type ?? "?";
}

async function cmdProposals(): Promise<void> {
  const mine = await requests.fetchMyRequests(ME, SCOPE?.departmentId);
  const pending = mine.filter((r) => r.pendingProposal);
  const inbox = await fetchNotifications(ME);
  // R13U8: show what the member was actually told about it (the inbox title and body), not only the request line.
  const toldAbout = (proposalId: string) => {
    const n = inbox.find((x) => x.event === "proposal_received" && (x.data as { proposal_id?: string } | null)?.proposal_id === proposalId);
    return n ? ` | ${oneLine(n.title_he)} | ${oneLine(n.body_he)}` : "";
  };
  for (const r of pending) console.log(`proposal ${short(r.pendingProposal!.id)} ${r.pendingProposal!.type} on ${reqLine(r)}${toldAbout(r.pendingProposal!.id)}`);
  // R5B9: answered by me, still waiting for the other parties - never listed as pending.
  const waiting = mine.filter((r) => !r.pendingProposal && r.acceptedAwaitingOthers);
  for (const r of waiting) console.log(`accepted, waiting for the others: ${reqLine(r)}`);
  // Merge proposals also address other parties (host/driver); their copy lives in the inbox.
  const notes = inbox.filter((n) => n.event === "proposal_received" && !n.read_at);
  for (const n of notes) {
    const id = (n.data as { proposal_id?: string } | null)?.proposal_id;
    if (id && !pending.some((r) => r.pendingProposal!.id === id)) console.log(`proposal ${short(id)}/${await proposalType(id)} (inbox, unread) ${oneLine(n.title_he)} | ${oneLine(n.body_he)}`);
  }
  if (!pending.length && !notes.length && !waiting.length) console.log("(no pending proposals)");
}

async function tokenFor(idOrToken: string): Promise<{ token: string; proposalId?: string }> {
  if (!/^[0-9a-f-]{8,36}$/i.test(idOrToken) || idOrToken.length < 8) return { token: idOrToken };
  const notes = (await fetchNotifications(ME)).filter((n) => n.event === "proposal_received");
  const ids = notes.flatMap((n) => { const id = (n.data as { proposal_id?: string } | null)?.proposal_id; return id ? [id] : []; });
  const proposalId = resolveId(idOrToken, [...new Set(ids)], "proposal (in your inbox)");
  const url = await fetchProposalLink(proposalId);
  const token = url?.split("/p/")[1]?.split(/[?#]/)[0];
  if (!token) throw new UsageError(`no /p/<token> link found for proposal ${short(proposalId)}`);
  return { token, proposalId };
}

async function cmdAnswer(args: Args): Promise<void> {
  const given = need(args.pos[0], "<proposalId|token>");
  const { token, proposalId } = await tokenFor(given);
  const type = proposalId ? await proposalType(proposalId) : "?";
  const answer = need(args.pos[1], "accept|decline");
  if (answer !== "accept" && answer !== "decline") throw new UsageError("answer must be accept or decline");
  await answerProposal({ token, accept: answer === "accept", note: flag(args, "note"), via: "session" });
  console.log(`answered ${answer} (${type} proposal)`);
}

/** R22U10: a ride I drive for others reads as their places (before: the car's home->home), like the app's label. */
function ridersRoute(r: Awaited<ReturnType<typeof fetchMyUpcomingRides>>[number]): string {
  const trips = [...new Set(servedOf(r).filter((e) => e.destination).map((e) => `${e.origin_name ?? e.origin_text ?? r.origin_name ?? "home"}->${e.destination}`))];
  return trips.length ? `route ${trips.join(" ; ")} (car ${r.origin_name}->${r.destination_name})` : `${r.origin_name}->${r.destination_name}`;
}

/** R22B17: the other people's trips on the ride - the driver is already printed as `driver=` (before: twice). */
function ridersOf(r: Awaited<ReturnType<typeof fetchMyUpcomingRides>>[number]): string {
  const others = [...new Set(servedOf(r).map((e) => e.requester).filter((name) => name && name !== r.driver_name))];
  return others.length ? ` | riders ${others.join(", ")}` : "";
}

async function cmdMyRides(): Promise<void> {
  const rides = await fetchMyUpcomingRides(ME, SCOPE?.departmentId);
  const mine = await requests.fetchMyRequests(ME, SCOPE?.departmentId);
  console.log(`MY RIDES (${rides.length})`);
  for (const r of rides) {
    // My own route (my request's places), not the car's home->home; the car's legs are shown after "car".
    const own = mine.find((q) => q.ride?.id === r.id);
    const myRoute = own ? `${own.originName ?? own.originText ?? "home"}->${own.destination}${own.stops.length ? ` via ${own.stops.map((x) => x.name).join(",")}` : ""}` : null;
    console.log(`  ride ${short(r.id)} ${dateKey(r.starts_at as string)} ${t(r.starts_at)}-${t(r.ends_at)} ${myRoute ? `my route ${myRoute} (car ${r.origin_name}->${r.destination_name})` : ridersRoute(r)} car=${r.car_name ?? "?"} driver=${r.needs_driver ? "(none yet)" : r.driver_name ?? "-"}${r.driver_id === ME ? " (I drive)" : ""} status=${r.status}${ridersOf(r)}`);
  }
  console.log(`MY REQUESTS (${mine.length})`);
  for (const r of mine) console.log(`  ${reqLine(r)}`);
}

/** The ride's route as the people on it travel: `v_board_rides.route` points, else the served requests' places (never the car's home->home). */
function routeText(r: Awaited<ReturnType<typeof fetchBoardRides>>[number]): string {
  const points = parseRideRoute(r.route);
  const chain = (leg: "out" | "return") => points.filter((p) => p.leg === leg).sort((a, b) => a.position - b.position).map((p) => p.name).filter(Boolean);
  const out = chain("out");
  const back = chain("return");
  if (out.length >= 2) return `route ${out.join(" > ")}${back.length >= 2 && back.join(">") !== [...out].reverse().join(">") ? ` | return ${back.join(" > ")}` : ""}`;
  const served = servedOf(r).filter((e) => e.destination);
  if (served.length) return `route ${[...new Set(served.map((e) => `${e.origin_name ?? e.origin_text ?? r.origin_name ?? "home"}>${e.destination}`))].join(" ; ")}`;
  const via = rideViaNames(r);
  return `${r.origin_name}->${r.destination_name}${via.out.length ? ` via ${via.out.join(",")}` : ""}`;
}

async function cmdSiddur(args: Args): Promise<void> {
  const day = need(args.pos[0], "<yyyy-mm-dd>");
  if (!SCOPE) throw new UsageError("department not found");
  const week = weekOf(day);
  const rides = (await fetchBoardRides(SCOPE.departmentId, week)).filter((r) => r.starts_at && dateKey(r.starts_at) === day && r.status !== "cancelled");
  const { data: carRows } = await supabase.from("cars").select("id, name");
  const carNames = new Map((carRows ?? []).map((c) => [c.id, c.name]));
  console.log(`SIDDUR ${day} (week ${week}) as ${EMAIL}: ${rides.length} rides visible`);
  for (const r of rides) {
    const mineFlag = r.driver_id === ME ? " [I DRIVE]" : "";
    console.log(`  ride ${short(r.id)} ${t(r.starts_at)}-${t(r.ends_at)} ${routeText(r)} car=${carNames.get(r.car_id ?? "") ?? short(r.car_id)} driver=${r.needs_driver ? "(none yet)" : r.driver_name ?? "-"} status=${r.status}${mineFlag} | ${servedOf(r).map((e) => `${e.requester}(${e.leg})`).join(", ")}${r.notes ? ` | ${r.notes}` : ""}`);
  }
}

function placeOf(destinations: { id: string; name: string }[], token: string | undefined) {
  return token === undefined ? undefined : resolvePlaceToken(destinations, token);
}

/**
 * R24M2 (owner 2026-12-01): a request of mine, else any request of the department - the anyone-edits switch, or one I
 * filed for someone (REQ §13.127/§13.169). The server decides whether I may act on it; this only finds it.
 */
async function resolveAnyRequest(token: string): Promise<{ id: string; mine: boolean }> {
  const mine = (await requests.fetchMyRequests(ME)).map((r) => r.id);
  if (mine.some((id) => id === token || id.startsWith(token) || id.endsWith(token))) return { id: resolveId(token, mine, "request"), mine: true };
  if (!SCOPE) throw new UsageError("department not found");
  const { data, error } = await supabase.from("requests").select("id").eq("department_id", SCOPE.departmentId);
  if (error) throw error;
  return { id: resolveId(token, (data ?? []).map((r) => r.id), "request"), mine: false };
}

async function cmdEdit(args: Args): Promise<void> {
  const { id } = await resolveAnyRequest(need(args.pos[0], "<requestId>"));
  const row = await requests.fetchRequestById(id, ME);
  if (!row) throw new UsageError("request not found");
  const destinations = await fetchDestinations(row.departmentId);
  const day = flag(args, "day") ?? dateKey(row.departAt ?? row.returnAt ?? row.weekStart);
  const dest = placeOf(destinations, flag(args, "dest"));
  const origin = placeOf(destinations, flag(args, "origin"));
  const tripType = (flag(args, "trip-type") as TripKind | undefined) ?? row.tripType;
  const shape = flag(args, "trip-type") ? shapeFor(tripType, args) : row.tripShape;
  const departAt = flag(args, "depart") ? instantAt(day, flag(args, "depart")!) : row.departAt ?? undefined;
  const returnRaw = flag(args, "return") ? instantAt(flag(args, "return-day") ?? day, flag(args, "return")!) : row.returnAt ?? row.keptReturnAt ?? undefined;
  const outStops = has(args, "clear-stops") ? [] : flagAll(args, "stop").length ? flagAll(args, "stop").map((s) => resolvePlaceToken(destinations, s)) : row.outStops;
  const returnStops = has(args, "clear-stops") ? [] : flagAll(args, "return-stop").length ? flagAll(args, "return-stop").map((s) => resolvePlaceToken(destinations, s)) : row.returnStops;
  const f = flex(flag(args, "flex"));
  const payload: requests.SubmitRequestPayload = {
    department_id: row.departmentId, week_start: row.weekStart,
    destination_id: dest ? ("presetId" in dest ? dest.presetId : undefined) : row.destinationId ?? undefined,
    destination_text: dest ? ("freeText" in dest ? dest.freeText : undefined) : row.destinationText ?? undefined,
    origin_id: origin ? ("presetId" in origin ? origin.presetId : undefined) : row.originId ?? undefined,
    origin_text: origin ? ("freeText" in origin ? origin.freeText : undefined) : row.originText ?? undefined,
    trip_type: tripType, ride_type_id: row.rideTypeId, preferred_car_id: flag(args, "car") ? flag(args, "car") : row.preferredCarId ?? null,
    trip_shape: shape,
    depart_at: shape === "one_way_from" ? undefined : departAt,
    return_at: shape === "one_way_to" ? undefined : returnRaw,
    adults: Number(flag(args, "adults") ?? row.adults), child_seats: Number(flag(args, "child-seats") ?? row.childSeats), boosters: Number(flag(args, "boosters") ?? row.boosters),
    has_luggage: row.hasLuggage,
    flex_depart_early: flex(flag(args, "flex-depart-early")) ?? f ?? row.flexDepartEarly, flex_depart_late: flex(flag(args, "flex-depart-late")) ?? f ?? row.flexDepartLate,
    flex_return_early: flex(flag(args, "flex-return-early")) ?? f ?? row.flexReturnEarly, flex_return_late: flex(flag(args, "flex-return-late")) ?? f ?? row.flexReturnLate,
    notes: flag(args, "notes") ?? row.notes ?? undefined, ride_description: row.rideDescription,
    guest_passenger_names: row.guestPassengerNames.length ? row.guestPassengerNames : undefined,
    request_id: row.id, expected_version: row.version,
    stops: [...destinationValuesToStopPayload(outStops, "out"), ...destinationValuesToStopPayload(returnStops, "return")],
    // REQ §13.176: the form's "keep both" answer to "you already have a ride at these hours"
    ...(has(args, "keep-both") ? { overlap_confirmed: true } : {}),
  };
  if (payload.preferred_car_id && flag(args, "car")) throw new UsageError("--car takes a car id here (members do not see the board); omit it to keep the preference");
  let result: requests.SubmitRequestResult;
  try {
    result = await requests.submitRequest(payload) as unknown as requests.SubmitRequestResult;
  } catch (e) {
    // R22B17: the overlap question is a question, not a failure — say how to answer it like the form
    if ((e as { code?: string }).code === "person_busy" || String((e as Error).message).includes("person_busy")) {
      console.log(`NOT edited ${short(id)}: the server asks first (person_busy: another ride or request of yours overlaps the new hours) — nothing changed; rerun with --keep-both to keep both`);
      return;
    }
    throw e;
  }
  // REQ §13.158: an edit never costs the car — no car at the new hours refuses it, nothing changed.
  if (result.edit_refused) {
    console.log(`NOT edited ${short(id)}: refused (${result.edit_refused}${result.group_offer ? ` group=${short(result.group_offer)}` : ""}) — no car takes the new hours; the booking is kept`);
    return;
  }
  // R13B19: a car takes the new hours but the member drives others — the form asks, so does the CLI.
  // REQ item 210: a change that leaves the booked car at the destination asks first; yes keeps the same car.
  if (result.needs_confirmation === "car_stays_away") {
    if (!has(args, "allow-car-away")) {
      console.log(`NOT edited ${short(id)}: the server asks first (car_stays_away, car=${result.car_name ?? "-"}, next_ride=${!!result.next_ride}) — nothing changed; rerun with --allow-car-away to leave the car at the destination`);
      return;
    }
    result = await requests.submitRequest({ ...payload, allow_car_away: true }) as unknown as requests.SubmitRequestResult;
  }
  if (result.needs_confirmation) {
    if (!has(args, "confirm-release")) {
      // R22B17: say only what the server said (car_taken_choice carries no drives_others)
      const others = "drives_others" in result ? `, drives_others=${!!result.drives_others}` : "";
      const hint = result.needs_confirmation === "release_to_waitlist" ? "rerun with --confirm-release to leave the passengers without a driver"
        : "rerun with --confirm-release to answer yes";
      console.log(`NOT edited ${short(id)}: the server asks first (${result.needs_confirmation}${others}) — nothing changed; ${hint}`);
      return;
    }
    result = await requests.submitRequest({ ...payload, confirm_release: true }) as unknown as requests.SubmitRequestResult;
  }
  if (result.unchanged) { console.log(`unchanged ${short(id)}: the edit changes nothing`); return; }
  console.log(`edited ${short(id)}: late=${result.is_late} warnings=${(result.warnings ?? []).join(",") || "-"}${result.status ? ` status=${result.status}` : ""}${result.ride_id ? ` ride=${short(result.ride_id)}` : ""}${result.reason ? ` reason=${result.reason}` : ""}`);
}

/** R12M2: `--fallback alternative|manage [--alt-place P --alt-arrive HH:MM [--alt-pickup-place P --alt-pickup HH:MM]]` -> `fallback`/`alternative` of `submit_request`. */
function planBPayload(args: Args, day: string, destinations: { id: string; name: string }[]): Pick<requests.SubmitRequestPayload, "fallback" | "alternative"> {
  const fallback = flag(args, "fallback");
  if (!fallback || fallback === "none") return {};
  if (fallback === "manage") return { fallback: "manage" };
  if (fallback !== "alternative") throw new UsageError("--fallback alternative|manage");
  const place = resolvePlaceToken(destinations, need(flag(args, "alt-place"), "--alt-place <place|free:text> (plan B drop place)"));
  const arrive = need(flag(args, "alt-arrive"), "--alt-arrive HH:MM (plan B arrival)");
  const pickupAt = flag(args, "alt-pickup");
  const pickupPlace = placeOf(destinations, flag(args, "alt-pickup-place"));
  return {
    fallback: "alternative",
    alternative: {
      ...("presetId" in place ? { drop_place_id: place.presetId } : { drop_place_text: place.freeText }),
      arrive_by: instantAt(day, arrive),
      pickup: !!pickupAt,
      pickup_at: pickupAt ? instantAt(day, pickupAt) : null,
      ...(pickupAt && pickupPlace ? ("presetId" in pickupPlace ? { pickup_place_id: pickupPlace.presetId } : { pickup_place_text: pickupPlace.freeText }) : {}),
    },
  };
}

async function cmdRequest(args: Args, forceToday = false): Promise<void> {
  if (!SCOPE) throw new UsageError("department not found");
  const destinations = await fetchDestinations(SCOPE.departmentId);
  const rideTypes = await fetchRideTypes(SCOPE.departmentId);
  const hours = Number(flag(args, "hours") ?? 2);
  const nowWindow = forceToday ? carNowWindow(new Date(), hours) : null;
  const day = nowWindow?.day ?? need(args.pos[0] ?? flag(args, "day"), "<yyyy-mm-dd> (the departure day)");
  const type = (flag(args, "trip") ?? flag(args, "trip-type") ?? "round_trip") as TripKind;
  if (!["round_trip", "one_way", "drop_off"].includes(type)) throw new UsageError("--trip round_trip|one_way|drop_off");
  const shape = shapeFor(type, args);
  const depart = nowWindow?.departTime ?? flag(args, "depart");
  const pickupAt = flag(args, "pickup-at");
  let ret = nowWindow?.returnTime ?? flag(args, "return");
  if (shape !== "one_way_from") need(depart, "--depart HH:MM");
  const dest = resolvePlaceToken(destinations, need(flag(args, "dest"), "--dest <place|free:text>"));
  const origin = placeOf(destinations, flag(args, "origin"));
  // R22B13: `--pickup-at HH:MM` = "איסוף משם ב־" (the car is at the place then), like the form's default; the
  // car's home-by time follows from the drive back, rounded up to the quarter hour
  if (pickupAt) {
    if (type !== "drop_off" || !has(args, "pickup")) throw new UsageError("--pickup-at goes with --trip drop_off --pickup");
    const point = (v: typeof dest | undefined) => (!v ? { place_id: SCOPE!.homeDestinationId, place_text: null } : "presetId" in v ? { place_id: v.presetId, place_text: null } : { place_id: null, place_text: v.freeText });
    const minutes = await requests.fetchRouteMinutesPreview(SCOPE.departmentId, [point(dest), point(origin)]);
    const at = parseHHMM(pickupAt);
    if (at == null) throw new UsageError(`bad time ${pickupAt} (want HH:MM)`);
    ret = formatMinutes(Math.min(Math.ceil((at + minutes) / 15) * 15, 23 * 60 + 45));
  }
  if (shape !== "one_way_to") need(ret, "--return HH:MM (or --pickup-at HH:MM)");
  const rideTypeToken = flag(args, "ride-type");
  const rideType = rideTypeToken ? rideTypes.find((r) => r.code === rideTypeToken || r.name_he === rideTypeToken || r.id === rideTypeToken) : rideTypes.find((r) => r.code === "other") ?? rideTypes[0];
  if (!rideType) throw new UsageError(`ride type not found (have: ${rideTypes.map((r) => r.code).join(", ")})`);
  const returnDay = flag(args, "return-day");
  const f = flex(flag(args, "flex"));
  const planB = planBPayload(args, day, destinations);
  const payload: requests.SubmitRequestPayload = {
    ...planB,
    department_id: SCOPE.departmentId, week_start: weekOf(day),
    destination_id: "presetId" in dest ? dest.presetId : undefined, destination_text: "freeText" in dest ? dest.freeText : undefined,
    origin_id: origin && "presetId" in origin ? origin.presetId : undefined, origin_text: origin && "freeText" in origin ? origin.freeText : undefined,
    trip_type: type, ride_type_id: rideType.id, trip_shape: shape,
    depart_at: shape === "one_way_from" ? undefined : instantAt(day, depart!), return_at: shape === "one_way_to" ? undefined : instantAt(returnDay ?? day, ret!),
    adults: Number(flag(args, "adults") ?? 1), child_seats: Number(flag(args, "child-seats") ?? 0), boosters: Number(flag(args, "boosters") ?? 0),
    has_luggage: has(args, "luggage"),
    ...(pickupAt ? { return_anchor: "leave" as const, leave_dest_at: instantAt(day, pickupAt) } : {}),
    flex_depart_early: flex(flag(args, "flex-depart-early")) ?? f ?? "0", flex_depart_late: flex(flag(args, "flex-depart-late")) ?? f ?? "0",
    flex_return_early: flex(flag(args, "flex-return-early")) ?? f ?? "0", flex_return_late: flex(flag(args, "flex-return-late")) ?? f ?? "0",
    notes: flag(args, "notes"), preferred_car_id: flag(args, "car") ?? null, waitlist: has(args, "waitlist") || undefined,
    stops: [...destinationValuesToStopPayload(flagAll(args, "stop").map((s) => resolvePlaceToken(destinations, s)), "out"),
      ...destinationValuesToStopPayload(flagAll(args, "return-stop").map((s) => resolvePlaceToken(destinations, s)), "return")],
  };
  // QA run 2026-11-22: file for another member (REQ §13.127, `requester_id`), name companions and children like the form
  const lookupMember = async (token: string): Promise<string> => {
    const rows = await fetchDepartmentMembers(SCOPE!.departmentId, null);
    const hit = rows.filter((r) => r.id.endsWith(token) || r.name.includes(token));
    if (hit.length !== 1) throw new UsageError(`member "${token}": ${hit.length} matches`);
    return hit[0]!.id;
  };
  const forToken = flag(args, "for");
  if (forToken) payload.requester_id = await lookupMember(forToken);
  const companionIds = await Promise.all(flagAll(args, "companion").map(lookupMember));
  const childTokens = flagAll(args, "child");
  let childIds: string[] = [];
  if (childTokens.length) {
    const { data: kids } = await supabase.from("children").select("id, full_name").eq("department_id", SCOPE.departmentId);
    childIds = childTokens.map((token) => {
      const hit = (kids ?? []).filter((k) => k.full_name.includes(token));
      if (hit.length !== 1) throw new UsageError(`child "${token}": ${hit.length} matches`);
      return hit[0]!.id;
    });
  }
  type Filed = requests.SubmitRequestResult & { series_id?: string; request_ids?: string[] };
  const isSeries = !!(returnDay && returnDay > day);
  // REQ item 211: like the form, a new request asks when a free car would be left at the destination.
  // R24M2: the form's "keep both" answer to "you already ride at these hours" (person_busy)
  if (has(args, "keep-both")) payload.overlap_confirmed = true;
  let result: Filed;
  try {
    result = (isSeries ? await requests.submitSeriesRequest(payload) : await requests.submitRequest({ ...payload, car_away_ask: true })) as unknown as Filed;
  } catch (e) {
    if ((e as { code?: string }).code === "person_busy" || String((e as Error).message).includes("person_busy")) {
      console.log("NOT filed: the server asks first (person_busy: you, or the person you file for, already ride at these hours) — nothing filed; rerun with --keep-both to file anyway");
      return;
    }
    throw e;
  }
  if (result.needs_confirmation === "car_stays_away") {
    if (has(args, "allow-car-away")) result = await requests.submitRequest({ ...payload, allow_car_away: true }) as unknown as Filed;
    else if (has(args, "wait")) result = await requests.submitRequest(payload) as unknown as Filed;
    else {
      console.log(`NOT filed: the server asks first (car_stays_away, car=${result.car_name ?? "-"}) — nothing filed; rerun with --allow-car-away (take the car, it stays at the destination) or --wait (file and wait for the Sadran)`);
      return;
    }
  }
  const filedIds = result.request_ids ?? (result.request_id ? [result.request_id] : []);
  for (const id of filedIds) {
    if (companionIds.length) await requests.setRequestCompanions(id, companionIds);
    if (childIds.length) await requests.setRequestChildren(id, childIds);
  }
  console.log(`filed: ${result.request_ids ? `series ${short(result.series_id)} requests ${result.request_ids.map(short).join(",")}` : `request ${short(result.request_id)}`} late=${result.is_late ?? "-"} status=${result.status ?? "submitted"}${result.ride_id ? ` ride=${short(result.ride_id)}` : ""}${result.car_id ? ` car=${short(result.car_id)}` : ""}${result.reason ? ` reason=${result.reason}` : ""}${result.warnings?.length ? ` warnings=${result.warnings.join(",")}` : ""}`);
}

/** `join <ride> --day D` - adds me to that ride ("+ נוסעים", `add_ride_passengers`; the old ask-to-join request is gone). */
async function cmdJoin(args: Args): Promise<void> {
  if (!SCOPE) throw new UsageError("department not found");
  const day = need(flag(args, "day"), "--day <yyyy-mm-dd> (the ride's day)");
  const rides = (await fetchBoardRides(SCOPE.departmentId, weekOf(day))).filter((r) => r.status !== "cancelled");
  const ride = rides.find((r) => r.id === resolveId(need(args.pos[0], "<rideId>"), rides.flatMap((x) => (x.id ? [x.id] : [])), "ride"))!;
  const { data: me } = await supabase.from("profiles").select("full_name").eq("id", ME).single();
  const people = [{ person_id: ME, display_name: me?.full_name ?? "", seat_kind: "adult" as const }];
  try {
    if (has(args, "keep-both")) {
      // the "yes, anyway" answer to the overlap question (R22B8)
      const { error } = await supabase.rpc("add_ride_passengers", { p_ride_id: ride.id as string, p_expected_version: ride.version ?? 0, p_passengers: people, p_allow_busy: true });
      if (error) throw error;
    } else {
      await addRidePassengers(ride.id as string, ride.version ?? 0, people);
    }
  } catch (e) {
    if (String((e as Error).message).includes("person_busy") || (e as { code?: string }).code === "person_busy") {
      console.log(`NOT joined ${short(ride.id)}: the server asks first (person_busy: you already ride at these hours) — nothing changed; rerun with --keep-both to join anyway`);
      return;
    }
    throw e;
  }
  console.log(`joined ride ${short(ride.id)}`);
}

/** REQ item 289: `stop-options <ride> <out|return> <place> --day D` / `add-stop … [--gap N] [--accept-detour] [--with-me]` - the ride sheet's "+ עצירה" (with-me: "+ נוסע/ת" -> "+ מקום חדש" for myself). */
async function cmdStop(args: Args, add: boolean): Promise<void> {
  if (!SCOPE) throw new UsageError("department not found");
  const day = need(flag(args, "day"), "--day <yyyy-mm-dd> (the ride's day)");
  const rides = (await fetchBoardRides(SCOPE.departmentId, weekOf(day))).filter((r) => r.status !== "cancelled");
  const ride = rides.find((r) => r.id === resolveId(need(args.pos[0], "<rideId>"), rides.flatMap((x) => (x.id ? [x.id] : [])), "ride"))!;
  const leg = legArg(args.pos[1]);
  const { data: places } = await supabase.from("destinations").select("id, name").eq("department_id", SCOPE.departmentId);
  const place = resolvePlaceToken(places ?? [], need(args.pos[2], "<place>"));
  if (!add) { printStopOptions(await stopOptions(ride.id as string, leg, place)); return; }
  const { data: me } = await supabase.from("profiles").select("full_name").eq("id", ME).single();
  const gap = flag(args, "gap");
  await addStop(ride.id as string, ride.version ?? 0, leg, place, gap ? Number(gap) : undefined, has(args, "accept-detour"),
    has(args, "with-me") ? [{ person_id: ME, display_name: me?.full_name ?? "", seat_kind: "adult" as const }] : []);
}

/** `groups [--day D]` - the open contested waiting-list groups of the week ("בדיון"). */
async function cmdGroups(): Promise<void> {
  if (!SCOPE) throw new UsageError("department not found");
  const groups = await fetchWaitlistGroups(SCOPE.departmentId, SCOPE.weekStart);
  for (const g of groups) console.log(`group ${short(g.id)} ${dateKey(g.starts_at)} ${t(g.starts_at)}-${t(g.ends_at)} v${g.version}: ${g.members.map((m) => `${m.name}[req ${short(m.request_id)} ${m.adults}a ${m.destination}${m.profile_id === ME ? " (me)" : ""}]`).join(", ")}`);
  console.log(`(${groups.length} open groups in week ${SCOPE.weekStart})`);
}

/** `resolve-group <group> <member,...> [--driver X]` - a participant settles a contested group by ticking who rides (first = driver). */
async function cmdResolveGroup(args: Args): Promise<void> {
  if (!SCOPE) throw new UsageError("department not found");
  const groups = await fetchWaitlistGroups(SCOPE.departmentId, SCOPE.weekStart);
  const group = groups.find((g) => g.id === resolveId(need(args.pos[0], "<groupId>"), groups.map((g) => g.id), "group (open, this week; use --day for another week)"))!;
  const pick = (token: string): string => {
    const lower = token.toLowerCase();
    const found = group.members.filter((m) => m.request_id.endsWith(token) || m.profile_id.endsWith(token) || m.name.toLowerCase().includes(lower));
    if (found.length !== 1) throw new UsageError(`member '${token}' ${found.length ? "is ambiguous" : "is not in the group"} (members: ${group.members.map((m) => m.name).join(", ")})`);
    return found[0]!.request_id;
  };
  const ticked = need(args.pos[1], "<member,member,...> (first = driver)").split(",").map((x) => x.trim()).filter(Boolean).map(pick);
  const ids = orderedSelection(ticked, flag(args, "driver") ? pick(flag(args, "driver")!) : null);
  const res = await resolveWaitlistGroup(group.id, ids, group.version);
  console.log(`group ${short(group.id)} resolved: ride ${short(res.ride_id)} car ${short(res.car_id)} driver request ${short(res.driver_request_id)} chosen=${res.chosen.map(short).join(",")} not_chosen=${res.not_chosen.map(short).join(",") || "-"}`);
}

/** REQ §13.103 c: shorten my multi-day request to a consecutive sub-span (`shorten_series`). */
async function cmdShorten(args: Args): Promise<void> {
  const rows = await requests.fetchMyRequests(ME);
  const row = rows.find((r) => r.id === resolveId(need(args.pos[0], "<requestId>"), rows.map((r) => r.id), "request"))!;
  const firstDay = need(args.pos[1], "<first-day>");
  const lastDay = need(args.pos[3], "<last-day>");
  await requests.shortenSeries(row.id, instantAt(firstDay, need(args.pos[2], "<HH:MM>")), instantAt(lastDay, need(args.pos[4], "<HH:MM>")));
  console.log(`shortened ${short(row.id)} to ${firstDay} ${args.pos[2]} .. ${lastDay} ${args.pos[4]}`);
}

/** The request row (version, ride) of mine or, R24M2, of someone else's I may act on. */
async function anyRequestRow(token: string): Promise<{ id: string; version: number; ride: { id: string } | null }> {
  const { id, mine } = await resolveAnyRequest(token);
  if (mine) {
    const row = (await requests.fetchMyRequests(ME)).find((r) => r.id === id)!;
    return { id: row.id, version: row.version, ride: row.ride ? { id: row.ride.id } : null };
  }
  const { data: q, error } = await supabase.from("requests").select("id, version").eq("id", id).single();
  if (error) throw error;
  const { data: links } = await supabase.from("ride_requests").select("ride_id, ride:rides(status)").eq("request_id", id);
  const live = (links ?? []).find((l) => (l.ride as unknown as { status: string } | null)?.status !== "cancelled");
  return { id: q.id, version: q.version, ride: live ? { id: live.ride_id } : null };
}

async function cmdWithdraw(args: Args): Promise<void> {
  const row = await anyRequestRow(need(args.pos[0], "<requestId>"));
  await requests.withdrawRequest(row.id, row.version);
  console.log(`withdrawn ${short(row.id)}`);
}

async function cmdCancel(args: Args): Promise<void> {
  const row = await anyRequestRow(need(args.pos[0], "<requestId>"));
  if (!row.ride) {
    // No ride to cancel: the request itself is what ends, i.e. `withdraw`.
    await requests.withdrawRequest(row.id, row.version);
    console.log(`request ${short(row.id)} has no ride; withdrawn it instead (same as \`withdraw\`)`);
    return;
  }
  const { data } = await supabase.from("rides").select("version").eq("id", row.ride.id).single();
  await requests.cancelRide(row.ride.id, args.pos.slice(1).join(" ") || "qa member cancel", data?.version ?? undefined);
  console.log(`cancelled ride ${short(row.ride.id)} of request ${short(row.id)}`);
}

function usage(): void {
  console.log(`qa:member --as <email> <command> [--out DIR] [--password P] [--dept NAME|ID]
  inbox [--all] [--mark-read] | proposals | answer <proposalId|token> accept|decline [--note T]
  messages [--new] | reply <text> [--re X] | my-rides | siddur <day>
  stop-options <ride> <out|return> <place|free:text> --day D | add-stop <ride> <out|return> <place> --day D [--gap N] [--accept-detour] [--with-me]   (REQ 289 "+ עצירה")
  request <day> --depart HH:MM [--return HH:MM] --dest <place|free:text> [--trip round_trip|one_way|drop_off] [--from] [--pickup [--pickup-at HH:MM]] [--origin P] [--stop P]... [--return-stop P]...
          [--adults N --child-seats N --boosters N --luggage] [--flex 0|15|30|60|120|any | --flex-depart-early/-late/--flex-return-early/-late] [--return-day D] [--car ID] [--ride-type CODE] [--notes T] [--waitlist] [--for <member>] [--companion <member>]... [--child <name>]...
          [--fallback alternative|manage --alt-place P --alt-arrive HH:MM [--alt-pickup-place P --alt-pickup HH:MM]]   (plan B / "I will manage")
  edit <req> (mine, or anyone's when the department lets anyone edit / I filed it) [--day D --depart HH:MM --return HH:MM --dest P --origin P --trip-type T [--from|--pickup] --adults N --flex X --notes T --stop P... --clear-stops] [--confirm-release] [--keep-both]
  groups | resolve-group <group> <member,...> [--driver X] (first listed drives)
  join <ride> --day D [--keep-both] | withdraw <req> | cancel <req> [reason] | shorten <req> <first-day> <HH:MM> <last-day> <HH:MM> | car-now --dest P [--hours N] [--adults N]`);
}

run(async () => {
  const args = parseArgs(process.argv.slice(process.argv.indexOf("--") + 1 || 2));
  if (args.cmd === "help") { usage(); return; }
  await open(args);
  switch (args.cmd) {
    case "inbox": return cmdInbox(args);
    case "proposals": return cmdProposals();
    case "answer": return cmdAnswer(args);
    case "messages": printMail(mailFor(OUT, EMAIL, has(args, "new"))); return;
    case "reply": {
      const text = args.pos.join(" ");
      if (!text) throw new UsageError("reply <text>");
      appendMail(OUT, { from: EMAIL, to: flag(args, "to") ?? "sadran", text, re: flag(args, "re") });
      console.log("reply written to the mailbox"); return;
    }
    case "my-rides": return cmdMyRides();
    case "siddur": return cmdSiddur(args);
    case "edit": return cmdEdit(args);
    case "join": return cmdJoin(args);
    case "stop-options": return cmdStop(args, false);
    case "add-stop": return cmdStop(args, true);
    case "groups": return cmdGroups();
    case "resolve-group": return cmdResolveGroup(args);
    case "withdraw": return cmdWithdraw(args);
    case "cancel": return cmdCancel(args);
    case "shorten": return cmdShorten(args);
    case "request": return cmdRequest(args);
    case "car-now": return cmdRequest(args, true);
    default: usage(); throw new UsageError(`unknown command ${args.cmd}`);
  }
});
