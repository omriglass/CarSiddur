// DP1-8: the API suite's "act on others" grid (called from scripts/test-api.mjs). Every case acts on a ride or request
// of somebody else, on a published day, and checks the outcome the way a member would notice it:
//   - allowed or refused as the permission rules say (`expect: "any"` where the rule is not pinned yet);
//   - a refusal changes nobody (snapshot before = after);
//   - after a success: the request's requester is still the requester, nobody rides twice on one leg, and everyone
//     whose view changed (other than the actor) was told — SILENT fails (owner 2026-11-30: fail CI).
// Fixture per case (its own day): member1 drives their own round trip with a named companion (member3) and member2
// rides along on their own request. member4 is an outsider (or an "anyone edits rides" member when the case says so).
import { formatSideEffects, personTwice, sideEffects, snapshot } from "./sideEffects.mjs";

/**
 * @param ctx { svc, clients: {sadran,m1,m2,m3,m4}, ids: {sadranId,m1Id,m2Id,m3Id,m4Id}, DEPT, DEST, TYPE, CAR_A, CAR_B,
 *              mkPublishedWeek(n), at(n, day, hour, minute?), weekStart(n), check(name, ok, detail), must(r, what), container }
 */
export async function runActOnOthers(ctx) {
  const { svc, clients, ids, DEPT, DEST, TYPE, CAR_A, CAR_B, at, check, must, container } = ctx;
  const weeks = [81, 82, 83];
  for (const n of weeks) await ctx.mkPublishedWeek(n);
  let slot = 0;
  const nextSlot = () => { const n = weeks[Math.floor(slot / 7)]; const day = slot % 7; slot++; return { n, day }; };

  async function fixture() {
    const { n, day } = nextSlot();
    const wk = ctx.weekStart(n);
    const base = { department_id: DEPT, week_start: wk, destination_id: DEST, ride_type_id: TYPE, trip_shape: "round_trip", trip_type: "round_trip", depart_at: at(n, day, 6), return_at: at(n, day, 10) };
    const ride = must(await svc.from("rides").insert({
      department_id: DEPT, week_start: wk, car_id: CAR_A, starts_at: at(n, day, 6), ends_at: at(n, day, 10), origin_id: ctx.HOME, destination_id: ctx.HOME,
      driver_id: ids.m1Id, status: "confirmed", is_pinned: true, pin_reason: "SADRAN_MANUAL", created_by: ids.sadranId,
    }).select("id").single(), "fixture ride").id;
    const own = must(await svc.from("requests").insert({ ...base, requester_id: ids.m1Id, filed_by: ids.m1Id, adults: 2, status: "assigned" }).select("id").single(), "fixture request").id;
    must(await svc.from("request_companions").insert({ request_id: own, profile_id: ids.m3Id }), "fixture companion");
    const guest = must(await svc.from("requests").insert({ ...base, requester_id: ids.m2Id, filed_by: ids.m2Id, adults: 1, status: "merged" }).select("id").single(), "fixture guest").id;
    must(await svc.from("ride_requests").insert([
      { ride_id: ride, request_id: own, role: "driver", leg: "both", car_mode: "keep" },
      { ride_id: ride, request_id: guest, role: "passenger", leg: "both", car_mode: "passenger" },
    ]), "fixture links");
    return { n, day, wk, ride, own, guest };
  }

  const reqRow = async (id) => must(await svc.from("requests").select("id,department_id,week_start,destination_id,ride_type_id,trip_shape,trip_type,origin_id,depart_at,return_at,adults,child_seats,boosters,has_luggage,requester_id,status,version").eq("id", id).single(), "request row");
  const rideRow = async (id) => must(await svc.from("rides").select("id,department_id,week_start,car_id,starts_at,ends_at,origin_id,destination_id,version,status").eq("id", id).single(), "ride row");
  const companionsOf = async (id) => must(await svc.from("request_companions").select("profile_id").eq("request_id", id), "companions").map((c) => c.profile_id);
  /** The form's save: the whole request, changed fields on top, the companions who stay. */
  const editPayload = async (id, change = {}) => {
    const q = await reqRow(id);
    return { payload: {
      request_id: id, expected_version: q.version, department_id: q.department_id, week_start: q.week_start, destination_id: q.destination_id,
      ride_type_id: q.ride_type_id, trip_shape: q.trip_shape, trip_type: q.trip_type, origin_id: q.origin_id, depart_at: q.depart_at, return_at: q.return_at,
      adults: q.adults, child_seats: q.child_seats, boosters: q.boosters, has_luggage: q.has_luggage, stops: [], companion_ids: await companionsOf(id), ...change,
    } };
  };
  /**
   * The form's save as the app does it: when the server asks "the ride goes back to the waiting list?" (the driver
   * drives others), the person says yes and saves again with `confirm_release`.
   */
  const formSave = async (client, id, change) => {
    const first = await client.rpc("submit_request", await editPayload(id, change));
    if (first.data?.needs_confirmation !== "release_to_waitlist") return first;
    console.log(`     (asked "${first.data.needs_confirmation}" first; answered yes)`);
    const again = await editPayload(id, change);
    return client.rpc("submit_request", { payload: { ...again.payload, confirm_release: true } });
  };
  const later = (iso, minutes) => new Date(Date.parse(iso) + minutes * 60e3).toISOString();
  const ridePayload = async (id, change = {}) => {
    const r = await rideRow(id);
    return { p_ride: { id: r.id, department_id: r.department_id, week_start: r.week_start, starts_at: r.starts_at, ends_at: r.ends_at, origin_id: r.origin_id, destination_id: r.destination_id, car_id: r.car_id, ...change }, p_expected_version: r.version };
  };

  const ACTORS = { sadran: "Sadran", m2: "co-rider (member2)", m3: "named companion (member3)", m4: "outsider (member4)" };

  /**
   * One grid row. `act(f)` returns the supabase response; `expect` = "allowed" | "refused" | "any".
   * A response with `data.ok === false` or `needs_confirmation` (the server asked first / refused softly) counts as refused.
   */
  async function grid({ actor, name, expect, code, act, setup, after }) {
    const f = await fixture();
    if (setup) await setup(f);
    const title = `others: ${ACTORS[actor] ?? actor} ${name}`;
    const before = snapshot({ container, dept: DEPT, week: f.wk });
    let res;
    try { res = await act(f); } finally { if (after) await after(f); }
    const refused = !!res.error || res.data?.ok === false || !!res.data?.needs_confirmation;
    const outcome = refused ? `refused (${res.error?.message ?? JSON.stringify(res.data)})` : `allowed${res.data && typeof res.data === "object" ? ` ${JSON.stringify(res.data).slice(0, 160)}` : ""}`;
    if (expect !== "any") check(`${title}: ${expect}`, (expect === "refused") === refused && (!code || (res.error?.message ?? "").includes(code)), outcome);
    else console.log(`     ${title}: ${outcome}`);
    const effects = sideEffects({ container, dept: DEPT, week: f.wk, actorId: ids[`${actor}Id`] ?? null, before });
    const shown = formatSideEffects(effects);
    if (shown) console.log(shown.replace(/^/gm, "     "));
    if (refused) {
      check(`  ${title}: a refusal changes nobody`, effects.length === 0, `${effects.length} view(s) changed`);
      return;
    }
    const silent = effects.filter((e) => e.told === "SILENT" && !e.minor);
    check(`  ${title}: nobody changed without a notice`, silent.length === 0, silent.map((e) => `${e.name} ${e.key.slice(0, 4)} ${e.kind}`).join("; "));
    const q = await reqRow(f.own);
    check(`  ${title}: member1's request is still member1's`, q.requester_id === ids.m1Id, q.requester_id);
    const twice = personTwice({ container, dept: DEPT, week: f.wk });
    check(`  ${title}: nobody on a ride twice`, twice.length === 0, twice.join("; "));
  }

  const c = clients;
  // ---- the request form on someone else's request ---------------------------------------------------------------
  await grid({ actor: "sadran", name: "moves member1's request an hour later (form save)", expect: "allowed",
    act: async (f) => formSave(c.sadran, f.own, { depart_at: at(f.n, f.day, 7), return_at: at(f.n, f.day, 11) }) });
  await grid({ actor: "m3", name: "moves member1's request an hour later (form save)", expect: "allowed",
    act: async (f) => formSave(c.m3, f.own, { depart_at: at(f.n, f.day, 7), return_at: at(f.n, f.day, 11) }) });
  await grid({ actor: "m4", name: "moves member1's request (form save)", expect: "refused",
    act: async (f) => formSave(c.m4, f.own, { depart_at: at(f.n, f.day, 7), return_at: at(f.n, f.day, 11) }) });
  await grid({ actor: "sadran", name: "takes the companion off member1's request (form save)", expect: "allowed",
    act: async (f) => formSave(c.sadran, f.own, { adults: 1, companion_ids: [] }) });
  // asks "release to the waiting list?" when member1 drives others; the Sadran's same save just applies (owner OK 2026-11-30)
  await grid({ actor: "m3", name: "takes themself off member1's request (form save: asks first, then yes)", expect: "allowed",
    act: async (f) => formSave(c.m3, f.own, { adults: 1, companion_ids: [] }) });
  // withdraw_request is for a request with no ride (a placed one is cancelled through its ride, below)
  const waiting = async (f) => {
    f.wait = must(await svc.from("requests").insert({
      department_id: DEPT, week_start: f.wk, destination_id: DEST, ride_type_id: TYPE, trip_shape: "round_trip", trip_type: "round_trip",
      depart_at: at(f.n, f.day, 12), return_at: at(f.n, f.day, 14), requester_id: ids.m1Id, filed_by: ids.m1Id, adults: 2, status: "waitlisted",
    }).select("id").single(), "waiting request").id;
    must(await svc.from("request_companions").insert({ request_id: f.wait, profile_id: ids.m3Id }), "waiting companion");
  };
  await grid({ actor: "sadran", name: "withdraws member1's waiting request", expect: "allowed", setup: waiting,
    act: async (f) => c.sadran.rpc("withdraw_request", { p_request_id: f.wait, p_expected_version: (await reqRow(f.wait)).version }) });
  await grid({ actor: "m3", name: "withdraws member1's waiting request", expect: "refused", setup: waiting,
    act: async (f) => c.m3.rpc("withdraw_request", { p_request_id: f.wait, p_expected_version: (await reqRow(f.wait)).version }) });
  await grid({ actor: "m4", name: "withdraws member1's waiting request", expect: "refused", setup: waiting,
    act: async (f) => c.m4.rpc("withdraw_request", { p_request_id: f.wait, p_expected_version: (await reqRow(f.wait)).version }) });

  // ---- filing for someone else, then editing and withdrawing what was filed ----------------------------------------
  {
    let filed = null;
    await grid({ actor: "m2", name: "files a ride for member4 (requester_id)", expect: "allowed",
      act: async (f) => {
        const res = await c.m2.rpc("submit_request", { payload: {
          department_id: DEPT, week_start: f.wk, destination_id: DEST, ride_type_id: TYPE, trip_shape: "round_trip", trip_type: "round_trip",
          depart_at: at(f.n, f.day, 12), return_at: at(f.n, f.day, 14), adults: 1, child_seats: 0, boosters: 0, has_luggage: false, stops: [], requester_id: ids.m4Id,
        } });
        filed = res.data?.request_id ?? null;
        return res;
      } });
    if (filed) {
      const q = await reqRow(filed);
      check("  others: a ride filed for member4 is member4's", q.requester_id === ids.m4Id, q.requester_id);
      const wk = q.week_start;
      const before = snapshot({ container, dept: DEPT, week: wk });
      const edit = await c.m2.rpc("submit_request", await editPayload(filed, { return_at: later(q.return_at, 60) }));
      check("others: the filer edits the ride they filed for member4", !edit.error && edit.data?.ok !== false, edit.error?.message ?? JSON.stringify(edit.data));
      let fx = sideEffects({ container, dept: DEPT, week: wk, actorId: ids.m2Id, before });
      if (formatSideEffects(fx)) console.log(formatSideEffects(fx).replace(/^/gm, "     "));
      check("  others: filer's edit: nobody changed without a notice", fx.every((e) => e.told !== "SILENT"), fx.filter((e) => e.told === "SILENT").map((e) => e.name).join("; "));
      const before2 = snapshot({ container, dept: DEPT, week: wk });
      // the filer's "ביטול" on a placed request cancels its ride as the person's own (HomePage cancelsAsEditor ->
      // ride_editor_cancel_ride, DP1-8 owner 2026-11-30); unplaced = withdraw_request
      const booked = must(await svc.from("ride_requests").select("ride_id").eq("request_id", filed), "filed ride");
      const wd = booked.length
        ? await c.m2.rpc("ride_editor_cancel_ride", { p_ride_id: booked[0].ride_id, p_reason: "CANCELLED_BY_MEMBER", p_expected_version: (await rideRow(booked[0].ride_id)).version })
        : await c.m2.rpc("withdraw_request", { p_request_id: filed, p_expected_version: (await reqRow(filed)).version });
      check(`others: the filer cancels the ride they filed for member4 (${booked.length ? "ride_editor_cancel_ride" : "withdraw_request"})`, !wd.error, wd.error?.message);
      fx = sideEffects({ container, dept: DEPT, week: wk, actorId: ids.m2Id, before: before2 });
      if (formatSideEffects(fx)) console.log(formatSideEffects(fx).replace(/^/gm, "     "));
      check("  others: filer's withdrawal: nobody changed without a notice", fx.every((e) => e.told !== "SILENT"), fx.filter((e) => e.told === "SILENT").map((e) => e.name).join("; "));
    }
  }

  // ---- the ride itself: people, hours, car, cancel ------------------------------------------------------------------
  await grid({ actor: "m2", name: "takes member3 (member1's companion) off the ride", expect: "any",
    act: async (f) => c.m2.rpc("remove_ride_person", { p_ride_id: f.ride, p_expected_version: (await rideRow(f.ride)).version, p_key: `comp:${f.own}:${ids.m3Id}` }) });
  await grid({ actor: "sadran", name: "takes member3 (member1's companion) off the ride", expect: "allowed",
    act: async (f) => c.sadran.rpc("remove_ride_person", { p_ride_id: f.ride, p_expected_version: (await rideRow(f.ride)).version, p_key: `comp:${f.own}:${ids.m3Id}` }) });
  await grid({ actor: "m2", name: "adds member4 to member1's ride (+ נוסעים)", expect: "allowed",
    act: async (f) => c.m2.rpc("add_ride_passengers", { p_ride_id: f.ride, p_expected_version: (await rideRow(f.ride)).version, p_passengers: [{ person_id: ids.m4Id, display_name: "API Outsider", seat_kind: "adult" }] }) });
  await grid({ actor: "m4", name: "moves member1's ride an hour later (anyone-edits off)", expect: "refused",
    act: async (f) => c.m4.rpc("edit_ride", await ridePayload(f.ride, { starts_at: at(f.n, f.day, 7), ends_at: at(f.n, f.day, 11) })) });
  {
    const prev = must(await svc.from("department_settings").select("anyone_edits_rides").eq("department_id", DEPT).single(), "setting").anyone_edits_rides;
    await grid({ actor: "m4", name: "moves member1's ride an hour later (anyone-edits on: asks the people on it first)", expect: "refused", code: "ride_move_needs_agreement",
      setup: async () => must(await svc.from("department_settings").update({ anyone_edits_rides: true }).eq("department_id", DEPT), "anyone edits on"),
      after: async () => must(await svc.from("department_settings").update({ anyone_edits_rides: prev }).eq("department_id", DEPT), "anyone edits back"),
      act: async (f) => c.m4.rpc("edit_ride", await ridePayload(f.ride, { starts_at: at(f.n, f.day, 7), ends_at: at(f.n, f.day, 11) })) });
  }
  await grid({ actor: "sadran", name: "moves member1's ride to another car", expect: "allowed",
    act: async (f) => c.sadran.rpc("edit_ride", await ridePayload(f.ride, { car_id: CAR_B })) });
  await grid({ actor: "m2", name: "cancels their part of member1's ride", expect: "allowed",
    act: async (f) => c.m2.rpc("cancel_ride", { p_ride_id: f.ride, p_reason: "api others", p_expected_version: (await rideRow(f.ride)).version }) });
  await grid({ actor: "sadran", name: "cancels member1's ride from the board (sadran_cancel_ride)", expect: "allowed",
    act: async (f) => c.sadran.rpc("sadran_cancel_ride", { p_ride_id: f.ride, p_reason: "api others", p_expected_version: (await rideRow(f.ride)).version }) });
  await grid({ actor: "sadran", name: "cancels member1's ride from the ride sheet (cancel_ride)", expect: "allowed",
    act: async (f) => c.sadran.rpc("cancel_ride", { p_ride_id: f.ride, p_reason: "api others", p_expected_version: (await rideRow(f.ride)).version }) });
  await grid({ actor: "m4", name: "cancels member1's ride", expect: "refused",
    act: async (f) => c.m4.rpc("cancel_ride", { p_ride_id: f.ride, p_reason: "api others", p_expected_version: (await rideRow(f.ride)).version }) });

  return weeks.map((n) => ctx.weekStart(n));
}
