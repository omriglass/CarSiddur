import { expect, test, type Page } from "@playwright/test";

import { he, tv } from "../src/i18n/he";
import { paths } from "../src/app/routes";
import { NEVO_DEPARTMENT_ID, newSignedInPage, SEEDED_USERS, serviceRoleClient } from "./helpers";
import { publishedFixtureWeek } from "./published-week";
import { saveEditedRequest } from "./request-form";

/**
 * REQ item 246 h (LT1 phase 2b–2e), the owner's mock boards 4–5: member1 drives home -> זכרון יעקב (school, arrive by
 * 08:15) -> בנימינה and back the same way. גל gets off at school and back on there; טל rides the whole way.
 * - the stops view: ↓/↑ at school, free seats per stretch, the stated hour with a lock; the people summary in words;
 * - the Sadran taps טל's name and makes it "רק הלוך";
 * - admin joins with "+ נוסע/ת", getting on at school;
 * - member2 (a one-way guest on the way back) leaves with "לצאת מהנסיעה".
 */
test.use({ actionTimeout: 15_000 });

const MEMBER1 = "00000000-0000-0000-0000-000000000103";
const MEMBER2 = "00000000-0000-0000-0000-000000000104";
const ADMIN = "00000000-0000-0000-0000-000000000101";
const BINYAMINA = "00000000-0000-0000-0000-000000000012";
const ZICHRON = "00000000-0000-0000-0000-000000000013";
const RIDE_TYPE = "00000000-0000-0000-0000-000000000021";
const VAN = "00000000-0000-0000-0000-000000000041";

async function fixture(week: string) {
  await cleanup(week);   // an earlier run that stopped half way
  const service = serviceRoleClient();
  const { data: department } = await service.from("departments").select("home_destination_id").eq("id", NEVO_DEPARTMENT_ID).single();
  const home = department!.home_destination_id as string;
  const admin = await publishedFixtureWeek(week);
  await admin.auth.signOut();
  const at = (time: string) => `${week}T${time}:00+03:00`;   // May: summer time
  const base = { department_id: NEVO_DEPARTMENT_ID, week_start: week, ride_type_id: RIDE_TYPE };
  const { data: own, error } = await service.from("requests").insert(
    { ...base, requester_id: MEMBER1, filed_by: MEMBER1, origin_id: home, destination_id: BINYAMINA, trip_shape: "round_trip",
      depart_at: at("07:45"), return_at: at("17:00"), status: "assigned", adults: 3, guest_passenger_names: ["גל", "טל"],
      depart_anchor: "arrive", arrive_by: at("09:30") },
  ).select("id").single();
  if (error) throw error;
  const { error: stopsError } = await service.from("request_stops").insert([
    { request_id: own!.id, department_id: NEVO_DEPARTMENT_ID, leg: "out", position: 1, place_id: ZICHRON, fixed_anchor: "arrive", fixed_at: at("08:15"), flex_minutes: 0 },
    { request_id: own!.id, department_id: NEVO_DEPARTMENT_ID, leg: "return", position: 1, place_id: ZICHRON, fixed_anchor: null, fixed_at: null, flex_minutes: 0 },
  ]);
  if (stopsError) throw stopsError;
  const { error: ridersError } = await service.from("request_rider_stops").insert([
    { request_id: own!.id, department_id: NEVO_DEPARTMENT_ID, rider_key: "guest:1", leg: "out", rides: true, alight_place_id: ZICHRON },
    { request_id: own!.id, department_id: NEVO_DEPARTMENT_ID, rider_key: "guest:1", leg: "return", rides: true, board_place_id: ZICHRON },
  ]);
  if (ridersError) throw ridersError;
  const { data: ride, error: rideError } = await service.from("rides").insert(
    { department_id: NEVO_DEPARTMENT_ID, week_start: week, car_id: VAN, driver_id: MEMBER1, created_by: MEMBER1, needs_driver: false, flag_reason: null,
      starts_at: at("07:45"), ends_at: at("17:00"), blocked_until: at("17:30"), origin_id: home, destination_id: home, status: "confirmed" },
  ).select("id").single();
  if (rideError) throw rideError;
  const { error: linkError } = await service.from("ride_requests").insert({ ride_id: ride!.id, request_id: own!.id, role: "driver", leg: "both", car_mode: "keep" });
  if (linkError) throw linkError;
  return { service, at, base, home, ride: ride!, request: own! };
}

async function cleanup(week: string) {
  const service = serviceRoleClient();
  const { data: weekRides } = await service.from("rides").select("id").eq("department_id", NEVO_DEPARTMENT_ID).eq("week_start", week);
  if (weekRides?.length) {
    const ids = weekRides.map((r) => r.id);
    await service.from("ride_requests").delete().in("ride_id", ids);
    await service.from("ride_passengers").delete().in("ride_id", ids);
  }
  await service.from("rides").delete().eq("department_id", NEVO_DEPARTMENT_ID).eq("week_start", week);
  await service.from("notifications").delete().eq("department_id", NEVO_DEPARTMENT_ID).eq("week_start", week);
  const { data: requests } = await service.from("requests").select("id").eq("department_id", NEVO_DEPARTMENT_ID).eq("week_start", week);
  if (requests?.length) {
    const ids = requests.map((r) => r.id);
    await service.from("request_rider_stops").delete().in("request_id", ids);
    await service.from("request_stops").delete().in("request_id", ids);
  }
  await service.from("requests").delete().eq("department_id", NEVO_DEPARTMENT_ID).eq("week_start", week);
}

async function openRide(page: Page, week: string, rideId: string) {
  await page.setViewportSize({ width: 430, height: 1600 });
  await page.goto(`/siddur/${NEVO_DEPARTMENT_ID}/${week}?ride=${rideId}`);
  await expect(page.getByTestId("ride-summary")).toBeVisible();
}

/** Owner 2026-11-16: the sheet's tabs - the summary (people) and the details (the stops view). */
const tab = (page: Page, id: "summary" | "details") => page.getByTestId(`ride-detail-tab-${id}`).click();

test("the stops view and the people summary; the Sadran makes a passenger 'only there'", { tag: ["@ride-passengers"] }, async ({ browser }) => {
  test.slow();
  const WEEK = "2041-05-05";
  const { service, ride, request } = await fixture(WEEK);
  const sadran = await newSignedInPage(browser, SEEDED_USERS.sadran);
  try {
    const page = sadran.page;
    await openRide(page, WEEK, ride.id);
    // the summary says who rides from where to where (RP1)
    await expect(page.getByTestId("ride-summary")).toContainText(tv("rideSummary.drop", { names: "גל", place: "זכרון יעקב" }));
    await tab(page, "details");
    const school = page.getByTestId("ride-stop-out-1");
    await expect(school).toContainText(tv("rideStops.off", { names: "גל" }));
    await expect(school.getByTestId("ride-stop-fixed")).toContainText("08:15");
    await expect(page.getByTestId("ride-stop-out-0").getByTestId("ride-stop-free")).toBeVisible();
    await expect(page.getByTestId("ride-stop-return-1")).toContainText(tv("rideStops.on", { names: "גל" }));
    await tab(page, "summary");
    await expect(page.locator('[data-person-key$=":1"]').getByTestId("ride-person-where")).toContainText("↓ זכרון יעקב (");

    // טל: tap the name -> "רק הלוך" -> save
    await page.getByRole("button", { name: tv("addPassengers.editAriaLabel", { name: "טל" }) }).click();
    const dialog = page.getByTestId("ride-person-dialog");
    await dialog.getByTestId("ride-part-out").click();
    await expect(page.getByTestId("ride-part-room")).toHaveText(he.addPassengers.room);
    await page.getByRole("button", { name: he.addPassengers.save }).click();
    await expect.poll(async () => (await service.from("request_rider_stops").select("rides").eq("request_id", request.id)
      .eq("rider_key", "guest:2").eq("leg", "return").maybeSingle()).data?.rides).toBe(false);
    await expect(page.locator('[data-person-key$=":2"]').getByTestId("ride-person-where")).toHaveText(he.addPassengers.part.out);
  } finally {
    await sadran.context.close().catch(() => undefined);
    await cleanup(WEEK);
  }
});

test("'+ נוסע/ת' getting on in the middle; a one-way guest leaves with one tap", { tag: ["@ride-passengers"] }, async ({ browser }) => {
  test.slow();
  const WEEK = "2041-05-12";
  const { service, ride, base, at, home } = await fixture(WEEK);
  const { data: guest, error } = await service.from("requests").insert(
    { ...base, requester_id: MEMBER2, filed_by: MEMBER2, origin_id: BINYAMINA, destination_id: home, trip_shape: "one_way_to", trip_type: "one_way",
      one_way_car_mode: "passenger", depart_at: at("16:00"), status: "merged" },
  ).select("id").single();
  if (error) throw error;
  await service.from("ride_requests").insert({ ride_id: ride.id, request_id: guest!.id, role: "passenger", leg: "return", car_mode: "passenger" });
  const admin = await newSignedInPage(browser, SEEDED_USERS.admin);
  const member2 = await newSignedInPage(browser, SEEDED_USERS.member2);
  try {
    // admin: "+ נוסע/ת" -> אני -> getting on at school on the way there only
    let page = admin.page;
    await openRide(page, WEEK, ride.id);
    await page.getByRole("button", { name: he.addPassengers.button }).click();
    await page.locator("#add-passengers-self").click();
    await page.getByTestId("ride-part-middle").click();
    await page.getByTestId("ride-part-skip-return").click();
    await page.getByTestId("ride-part-board-out-1").click();
    await page.getByRole("button", { name: he.addPassengers.submit }).click();
    await expect.poll(async () => (await service.from("ride_passengers").select("board_place_id, leg").eq("ride_id", ride.id).eq("person_id", ADMIN)
      .maybeSingle()).data).toEqual({ board_place_id: ZICHRON, leg: "out" });
    await tab(page, "details");
    await expect(page.getByTestId("ride-stop-out-1")).toContainText(tv("rideStops.on", { names: SEEDED_USERS.admin.fullName }));

    // member2 leaves their own place on the way back
    page = member2.page;
    await openRide(page, WEEK, ride.id);
    // owner 2026-12-03 (parity): my own row opens its dialog; "לצאת מהנסיעה" is inside
    await page.getByTestId("ride-person-open").filter({ hasText: SEEDED_USERS.member2.fullName }).first().click();
    await page.getByTestId("ride-guest-leave").click();
    const confirm = page.getByRole("dialog").filter({ hasText: tv("addPassengers.leaveTitle", { driver: SEEDED_USERS.member1.fullName }) });
    await confirm.getByRole("button", { name: he.addPassengers.leaveConfirm }).click();
    await expect.poll(async () => (await service.from("ride_requests").select("request_id").eq("ride_id", ride.id).eq("request_id", guest!.id)).data?.length).toBe(0);
    await expect.poll(async () => (await service.from("requests").select("status").eq("id", guest!.id).single()).data?.status)
      .not.toBe("merged");
    await expect.poll(async () => (await service.from("notifications").select("id").eq("recipient_id", MEMBER1)
      .eq("week_start", WEEK).in("data->>variant", ["passenger_left", "passenger_left_many"])).data?.length).toBe(1);
  } finally {
    await admin.context.close().catch(() => undefined);
    await member2.context.close().catch(() => undefined);
    await cleanup(WEEK);
  }
});

// Silent drops item 3 (REQ item 267 f, owner 2026-11-24): a guest whose drop-off puts a place on the route leaves; the
// rider getting off there is asked about first, told once, and marked "⚠ <place> לא במסלול".
// REQ item 284 a (RM1, owner 2026-12-04): the places of someone leaving stay on the route, so nobody riding along
// loses a place - no "ייצא מהמסלול" question, no off-route notice or mark.
test("a guest leaving keeps its places on the route: no question, the rider keeps their place", { tag: ["@ride-passengers"] }, async ({ browser }) => {
  test.slow();
  const WEEK = "2041-05-26";
  const PARDES_HANA = "00000000-0000-0000-0000-000000000017";
  const { service, ride, base, at, home } = await fixture(WEEK);
  const { data: place } = await service.from("destinations").select("name").eq("id", PARDES_HANA).single();
  const placeName = place!.name as string;
  const { data: guest, error } = await service.from("requests").insert(
    { ...base, requester_id: MEMBER2, filed_by: MEMBER2, origin_id: home, destination_id: PARDES_HANA, trip_shape: "one_way_to", trip_type: "one_way",
      one_way_car_mode: "passenger", depart_at: at("07:45"), status: "merged" },
  ).select("id").single();
  if (error) throw error;
  // the guest's drop-off puts פרדס חנה on the way there; the admin rides along and gets off there too
  await service.from("ride_requests").insert({ ride_id: ride.id, request_id: guest!.id, role: "passenger", leg: "out", car_mode: "passenger" });
  const { error: riderError } = await service.from("ride_passengers").insert({
    ride_id: ride.id, department_id: NEVO_DEPARTMENT_ID, week_start: WEEK, person_id: ADMIN, display_name: SEEDED_USERS.admin.fullName,
    seat_kind: "adult", added_by: MEMBER1, leg: "out", alight_place_id: PARDES_HANA,
  });
  if (riderError) throw riderError;
  const member2 = await newSignedInPage(browser, SEEDED_USERS.member2);
  const admin = await newSignedInPage(browser, SEEDED_USERS.admin);
  try {
    let page = member2.page;
    await openRide(page, WEEK, ride.id);
    // owner 2026-12-03 (parity): my own row opens its dialog; "לצאת מהנסיעה" is inside
    await page.getByTestId("ride-person-open").filter({ hasText: SEEDED_USERS.member2.fullName }).first().click();
    await page.getByTestId("ride-guest-leave").click();
    await expect(page.getByRole("dialog").filter({ hasText: tv("offRoute.askTitle", { place: placeName }) })).toHaveCount(0);
    const confirm = page.getByRole("dialog").filter({ hasText: tv("addPassengers.leaveTitle", { driver: SEEDED_USERS.member1.fullName }) });
    await confirm.getByRole("button", { name: he.addPassengers.leaveConfirm }).click();
    await expect.poll(async () => (await service.from("ride_requests").select("request_id").eq("ride_id", ride.id).eq("request_id", guest!.id)).data?.length).toBe(0);
    const { data: routeRow } = await service.from("v_board_rides").select("route").eq("id", ride.id).single();
    expect(JSON.stringify(routeRow?.route)).toContain(PARDES_HANA);
    const { data: offRouteNotices } = await service.from("notifications").select("id").eq("recipient_id", ADMIN)
      .eq("data->>variant", "rider_place_off_route").eq("data->>ride_id", ride.id);
    expect(offRouteNotices ?? []).toHaveLength(0);

    // the rider's row is not marked
    page = admin.page;
    await openRide(page, WEEK, ride.id);
    await expect(page.getByRole("listitem").filter({ hasText: SEEDED_USERS.admin.fullName }).first()).toContainText(placeName);
    await expect(page.getByTestId("ride-person-off-route")).toHaveCount(0);
  } finally {
    await member2.context.close().catch(() => undefined);
    await admin.context.close().catch(() => undefined);
    await cleanup(WEEK);
  }
});

// REQ item 248 (owner 2026-11-17): removing a stop someone gets on / off at asks first (never drops them silently);
// more people than seats saves and the ride warns.
test("a removed stop with a rider on it asks first; more people than seats warns", { tag: ["@ride-passengers", "@request-form"] }, async ({ browser }) => {
  test.slow();
  const WEEK = "2041-05-19";
  const { service, request } = await fixture(WEEK);
  const member1 = await newSignedInPage(browser, SEEDED_USERS.member1);
  try {
    const page = member1.page;
    await page.setViewportSize({ width: 430, height: 1600 });
    await page.goto(paths.requests.edit(request.id));
    // the stops editor - from either form layout (a member's profile may keep the classic one)
    await page.getByTestId("chip-out-stop").or(page.getByTestId("add-stop")).first().click();
    // the stop on the way there and on the way back
    await page.getByTestId("stop-remove").first().click();
    await page.getByTestId("stop-remove").first().click();
    await expect(page.getByTestId("stop-remove")).toHaveCount(0);
    await page.keyboard.press("Escape");
    await saveEditedRequest(page);

    const question = page.getByRole("dialog").filter({ hasText: he.request.ridersOffRouteTitle });
    await expect(question.getByTestId("riders-off-route")).toContainText(tv("request.ridersOffRouteOff", { name: "גל", place: "זכרון יעקב" }));
    await expect(question.getByTestId("riders-off-route")).toContainText(tv("request.ridersOffRouteOn", { name: "גל", place: "זכרון יעקב" }));
    // nothing saved before the answer
    expect((await service.from("request_stops").select("leg").eq("request_id", request.id)).data).toHaveLength(2);
    await question.getByRole("button", { name: he.request.ridersOffRouteSave, exact: true }).click();
    await expect.poll(async () => (await service.from("request_stops").select("leg").eq("request_id", request.id)).data?.length).toBe(0);
    await expect.poll(async () => (await service.from("request_rider_stops").select("rider_key").eq("request_id", request.id)).data?.length).toBe(0);

    // more people on the ride than the van seats (added on the ride): the sheet and the card say so
    // the edit placed the request again: its ride now
    const { data: link } = await service.from("ride_requests").select("ride_id").eq("request_id", request.id).single();
    const rideId = link!.ride_id as string;
    const { data: placed } = await service.from("rides").select("car_id").eq("id", rideId).single();
    const { data: configs } = await service.from("car_seat_configs").select("adults").eq("car_id", placed!.car_id as string);
    const seats = Math.max(...(configs ?? []).map((c) => c.adults as number));
    const extra = seats - 3 + 1;   // the request is 3 people
    const { error } = await service.from("ride_passengers").insert(Array.from({ length: extra }, (_, i) => ({
      ride_id: rideId, department_id: NEVO_DEPARTMENT_ID, week_start: WEEK, display_name: `אורח ${i + 1}`, seat_kind: "adult", added_by: MEMBER1, leg: "both",
    })));
    if (error) throw error;
    await openRide(page, WEEK, rideId);
    await expect(page.getByTestId("ride-detail-seats-short")).toHaveText(he.rideStops.seatsShortOne);
  } finally {
    await member1.context.close().catch(() => undefined);
    await cleanup(WEEK);
  }
});

// DP1-2 (production 30.11, REQ item 277): the Sadran rides on their own request AND is named as member2's companion.
// Four people on a five-seat car whose requests sum to five seats: the sheet names the Sadran once, and "+ נוסע/ת"
// still has room for a fifth person (it used to say "אין מקום" and refuse).
test("one person on two requests counts once: the fifth person still fits", { tag: ["@ride-passengers"] }, async ({ browser }) => {
  test.slow();
  const WEEK = "2041-06-02";
  const HYUNDAI = "00000000-0000-0000-0000-000000000040";   // five seats
  const SADRAN = "00000000-0000-0000-0000-000000000102";
  await cleanup(WEEK);
  const service = serviceRoleClient();
  const { data: department } = await service.from("departments").select("home_destination_id").eq("id", NEVO_DEPARTMENT_ID).single();
  const home = department!.home_destination_id as string;
  const admin0 = await publishedFixtureWeek(WEEK);
  await admin0.auth.signOut();
  const at = (time: string) => `${WEEK}T${time}:00+03:00`;
  const base = { department_id: NEVO_DEPARTMENT_ID, week_start: WEEK, ride_type_id: RIDE_TYPE, origin_id: home, destination_id: BINYAMINA,
    trip_shape: "round_trip", depart_at: at("07:45"), return_at: at("17:00") };
  const insert = async (row: Record<string, unknown>) => {
    const { data, error } = await service.from("requests").insert({ ...base, ...row }).select("id").single();
    if (error) throw error;
    return data!.id as string;
  };
  // member1 drives with גל; member2 brings the Sadran; the Sadran also rides on their own request: 2 + 2 + 1 = 5 seats, 4 people
  const own = await insert({ requester_id: MEMBER1, filed_by: MEMBER1, status: "assigned", adults: 2, guest_passenger_names: ["גל"] });
  const withCompanion = await insert({ requester_id: MEMBER2, filed_by: MEMBER2, status: "merged", adults: 2 });
  const sadranOwn = await insert({ requester_id: SADRAN, filed_by: SADRAN, status: "merged", adults: 1 });
  const { error: companionError } = await service.from("request_companions").insert({ request_id: withCompanion, profile_id: SADRAN });
  if (companionError) throw companionError;
  // a stop in the middle (זכרון יעקב), so "+ נוסע/ת" checks the seats along the way
  const { error: stopsError } = await service.from("request_stops").insert([
    { request_id: own, department_id: NEVO_DEPARTMENT_ID, leg: "out", position: 1, place_id: ZICHRON, flex_minutes: 0 },
    { request_id: own, department_id: NEVO_DEPARTMENT_ID, leg: "return", position: 1, place_id: ZICHRON, flex_minutes: 0 },
  ]);
  if (stopsError) throw stopsError;
  const { data: ride, error: rideError } = await service.from("rides").insert(
    { department_id: NEVO_DEPARTMENT_ID, week_start: WEEK, car_id: HYUNDAI, driver_id: MEMBER1, created_by: MEMBER1, needs_driver: false, flag_reason: null,
      starts_at: at("07:45"), ends_at: at("17:00"), blocked_until: at("17:30"), origin_id: home, destination_id: home, status: "confirmed" },
  ).select("id").single();
  if (rideError) throw rideError;
  const { error: linkError } = await service.from("ride_requests").insert([
    { ride_id: ride!.id, request_id: own, role: "driver", leg: "both", car_mode: "keep" },
    { ride_id: ride!.id, request_id: withCompanion, role: "passenger", leg: "both", car_mode: "passenger" },
    { ride_id: ride!.id, request_id: sadranOwn, role: "passenger", leg: "both", car_mode: "passenger" },
  ]);
  if (linkError) throw linkError;
  const admin = await newSignedInPage(browser, SEEDED_USERS.admin);
  try {
    const page = admin.page;
    await openRide(page, WEEK, ride!.id);
    // the Sadran shows once, on their own request
    await expect(page.locator(`[data-person-key="req:${sadranOwn}"]`)).toHaveCount(1);
    await expect(page.locator(`[data-person-key="comp:${withCompanion}:${SADRAN}"]`)).toHaveCount(0);

    await page.getByRole("button", { name: he.addPassengers.button }).click();
    await page.locator("#add-passengers-self").click();
    await expect(page.getByTestId("ride-part-room")).toHaveText(he.addPassengers.room);
    await page.getByRole("button", { name: he.addPassengers.submit }).click();
    await expect.poll(async () => (await service.from("ride_passengers").select("person_id").eq("ride_id", ride!.id).eq("person_id", ADMIN)).data?.length)
      .toBe(1);
  } finally {
    await admin.context.close().catch(() => undefined);
    await cleanup(WEEK);
  }
});
