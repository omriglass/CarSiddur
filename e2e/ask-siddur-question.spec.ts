import { expect, test } from "@playwright/test";

import { he, tv } from "../src/i18n/he";
import { NEVO_DEPARTMENT_ID, SEEDED_USERS, serviceRoleClient, signIn } from "./helpers";
import { publishedFixtureWeek } from "./published-week";
import { PLACES, PROFILE_IDS } from "./request-form";

// REQ item 258 (AI1, owner 2026-12-05): a question about the siddur ("מי נוסע לחיפה …?") is answered by the app from the
// published days' rides — the heading, the matching rides with "פתיחה", and a line naming the asked days not published
// yet. The `ask` function is replaced in the browser (CI never calls Google) and returns the model's filters.
test.use({ viewport: { width: 390, height: 844 }, actionTimeout: 15_000 });

const WEEK = "2045-01-08"; // a winter week (+02:00)
const member = SEEDED_USERS.member2;
const memberId = PROFILE_IDS.member2;
const DRIVER = PROFILE_IDS.member1;
const RIDE_TYPE = "00000000-0000-0000-0000-000000000021";
const CARS = ["00000000-0000-0000-0000-000000000040", "00000000-0000-0000-0000-000000000041"];
const day = (n: number) => new Date(Date.parse(`${WEEK}T00:00:00Z`) + n * 86_400_000).toISOString().slice(0, 10);
const MON = day(1);
const TUE = day(2);
const WED = day(3);

async function cleanup() {
  const service = serviceRoleClient();
  const { data: rides } = await service.from("rides").select("id").eq("department_id", NEVO_DEPARTMENT_ID).eq("week_start", WEEK);
  if (rides?.length) await service.from("ride_requests").delete().in("ride_id", rides.map((r) => r.id));
  await service.from("rides").delete().eq("department_id", NEVO_DEPARTMENT_ID).eq("week_start", WEEK);
  await service.from("notifications").delete().eq("department_id", NEVO_DEPARTMENT_ID).eq("week_start", WEEK);
  await service.from("requests").delete().eq("department_id", NEVO_DEPARTMENT_ID).eq("week_start", WEEK);
  await service.from("ask_conversations").delete().eq("profile_id", memberId);
  await service.from("ask_access").delete().eq("profile_id", memberId);
}

/** The driver's confirmed ride on `date` 08:00–10:00 to `destination`, serving their own request. */
async function rideTo(date: string, destination: string, car: string, driver: string = DRIVER) {
  return (await rideWithRequest(date, destination, car, driver)).rideId;
}

async function rideWithRequest(date: string, destination: string, car: string, driver: string) {
  const DRIVER = driver;
  const service = serviceRoleClient();
  const at = (time: string) => `${date}T${time}:00+02:00`;
  const { data: request, error } = await service.from("requests").insert({
    department_id: NEVO_DEPARTMENT_ID, week_start: WEEK, ride_type_id: RIDE_TYPE, origin_id: PLACES.home.id, destination_id: destination,
    trip_shape: "round_trip", depart_at: at("08:00"), return_at: at("10:00"), requester_id: DRIVER, filed_by: DRIVER, status: "assigned",
  }).select("id").single();
  if (error) throw error;
  const { data: ride, error: rideError } = await service.from("rides").insert({
    department_id: NEVO_DEPARTMENT_ID, week_start: WEEK, car_id: car, driver_id: DRIVER, created_by: DRIVER, starts_at: at("08:00"),
    ends_at: at("10:00"), blocked_until: at("10:30"), origin_id: PLACES.home.id, destination_id: PLACES.home.id, status: "confirmed",
  }).select("id").single();
  if (rideError) throw rideError;
  const { error: linkError } = await service.from("ride_requests").insert({ ride_id: ride.id, request_id: request.id, role: "driver", leg: "both", car_mode: "keep" });
  if (linkError) throw linkError;
  return { rideId: ride.id as string, requestId: request.id as string };
}

test.describe("ask in words: a question about the siddur", { tag: ["@ask-in-words"] }, () => {
  test.beforeAll(async () => {
    await cleanup();
    const service = serviceRoleClient();
    const admin = await publishedFixtureWeek(WEEK);
    await admin.auth.signOut();
    // Monday and Tuesday are published; Wednesday is not yet.
    const { error } = await service.from("weeks").update({ published_days: [MON, TUE] }).eq("department_id", NEVO_DEPARTMENT_ID).eq("week_start", WEEK);
    if (error) throw error;
    const { error: accessError } = await service.from("ask_access").insert({ profile_id: memberId, granted_by: PROFILE_IDS.admin, disclaimer_ack_at: new Date().toISOString() });
    if (accessError) throw accessError;
  });
  test.afterAll(cleanup);

  test("the published rides to the place, a line for the day not published yet; 'פתיחה' opens the ride", async ({ page }) => {
    const haifaMonday = await rideTo(MON, PLACES.haifa.id, CARS[0]!);
    await rideTo(TUE, PLACES.afula.id, CARS[0]!);   // another place
    await rideTo(WED, PLACES.haifa.id, CARS[1]!);   // an unpublished day
    const service = serviceRoleClient();
    const { data: conversation, error } = await service.from("ask_conversations")
      .insert({ profile_id: memberId, department_id: NEVO_DEPARTMENT_ID }).select("id").single();
    if (error) throw error;
    await page.route("**/functions/v1/ask", async (route) => {
      const body = route.request().postDataJSON() as { probe?: boolean };
      if (body?.probe) return route.fulfill({ json: { available: true } });
      return route.fulfill({
        json: {
          conversation_id: conversation.id, turn_id: null, refs: {}, rides: [], people: {},
          draft: {
            intent: "siddur_question", date: MON, date_to: WED, time_mode: null, time: null, return_time: null, trip_type: null,
            destination: { text: PLACES.haifa.name, list_name: PLACES.haifa.name }, origin: null, stops: [], people: [], remove_people: [],
            extra_adults: null, needs: [], ask: null, target_ride: null, ride_choices: [], flags: [],
          },
        },
      });
    });

    await signIn(page, member);
    await page.goto("/my");
    await page.getByTestId("new-request-button").click();
    await page.getByTestId("ask-choice-ask").click();
    const chat = page.getByTestId("ask-chat-sheet");
    await chat.getByTestId("ask-input").fill("who goes to Haifa Monday to Wednesday?");
    await chat.getByTestId("ask-send").click();

    const answer = chat.getByTestId("ask-siddur");
    await expect(answer.getByTestId("ask-siddur-heading")).toContainText(`${he.ask.siddurOne} ${tv("ask.siddurTo", { place: PLACES.haifa.name })}`);
    await expect(answer.getByTestId("ask-siddur-ride")).toHaveCount(1);
    await expect(answer.getByTestId("ask-siddur-ride")).toContainText(SEEDED_USERS.member1.fullName);
    await expect(answer.getByTestId("ask-siddur-unpublished")).toContainText(tv("ask.siddurUnpublishedOne", { days: "ד׳" }));

    await answer.getByRole("button", { name: he.ask.infoOpen }).click();
    await expect(page).toHaveURL(new RegExp(`ride=${haifaMonday}`));
    // The ride opens in place; the chat shrinks to a pill with the last message, the conversation kept (owner 2026-12-05).
    await expect(page.getByTestId("ride-detail-hours")).toBeVisible();
    await expect(chat).toBeHidden();
    await page.keyboard.press("Escape");
    await expect(page.getByTestId("ride-detail-hours")).toBeHidden();
    const pill = page.getByTestId("ask-chat-pill");
    await expect(pill).toContainText("who goes to Haifa Monday to Wednesday?");
    await page.getByTestId("ask-chat-restore").click();
    await expect(chat.getByTestId("ask-siddur-heading")).toBeVisible();
    await expect(pill).toBeHidden();

    // The same ride opened again opens its sheet again (closing it dropped `?ride=`); the pill's ✕ ends the conversation.
    await chat.getByRole("button", { name: he.ask.infoOpen }).click();
    await expect(chat).toBeHidden();
    await expect(page.getByTestId("ride-detail-hours")).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(page).not.toHaveURL(/ride=/);
    await pill.getByTestId("ask-chat-pill-close").click();
    await expect(pill).toBeHidden();
    await expect.poll(async () => (await service.from("ask_conversations").select("outcome").eq("id", conversation.id).single()).data?.outcome)
      .toBe("closed");
  });

  test("a question about my own ride: 'פתיחה' opens /my on that ride's week with its details open", async ({ page }) => {
    const { rideId, requestId } = await rideWithRequest(TUE, PLACES.haifa.id, CARS[1]!, memberId);
    const service = serviceRoleClient();
    const { data: conversation, error } = await service.from("ask_conversations")
      .insert({ profile_id: memberId, department_id: NEVO_DEPARTMENT_ID }).select("id").single();
    if (error) throw error;
    await page.route("**/functions/v1/ask", async (route) => {
      const body = route.request().postDataJSON() as { probe?: boolean };
      if (body?.probe) return route.fulfill({ json: { available: true } });
      return route.fulfill({
        json: {
          conversation_id: conversation.id, turn_id: null, refs: { RIDE_1: requestId }, people: {},
          rides: [{ ref: "RIDE_1", date: TUE, weekday: "Tuesday", start: "08:00", end: "10:00", trip_type: "round_trip",
            origin: PLACES.home.name, destination: PLACES.haifa.name, stops: [], people: [] }],
          draft: {
            intent: "ride_info", date: TUE, time_mode: null, time: null, return_time: null, trip_type: null, destination: null, origin: null,
            stops: [], people: [], remove_people: [], extra_adults: null, needs: [], ask: null, target_ride: null, ride_choices: ["RIDE_1"], flags: [],
          },
        },
      });
    });

    await signIn(page, member);
    await page.goto("/my");
    await page.getByTestId("new-request-button").click();
    await page.getByTestId("ask-choice-ask").click();
    const chat = page.getByTestId("ask-chat-sheet");
    await chat.getByTestId("ask-input").fill("when is my ride on Tuesday?");
    await chat.getByTestId("ask-send").click();
    await chat.getByTestId("ask-info-ride").getByRole("button", { name: he.ask.infoOpen }).click();

    await expect(page).toHaveURL(new RegExp(`focus=${requestId}.*week=${WEEK}|week=${WEEK}.*focus=${requestId}`));
    await expect(chat).toBeHidden();
    const sheet = page.getByRole("dialog").filter({ has: page.getByTestId("ride-detail-hours") });
    await expect(sheet).toBeVisible();
    await expect(sheet.getByTestId("ride-detail-hours")).toContainText("08:00");
    expect(rideId).toBeTruthy();
  });
});
