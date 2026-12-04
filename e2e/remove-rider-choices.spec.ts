import { expect, test, type Page } from "@playwright/test";

import { he, tv } from "../src/i18n/he";
import { NEVO_DEPARTMENT_ID, newSignedInPage, SEEDED_USERS, serviceRoleClient } from "./helpers";
import { publishedFixtureWeek } from "./published-week";

/**
 * REQ item 283 (b)/(c) (owner 2026-12-03, PR1): the driver taps a passenger who rides on their own request and picks
 * "הסרה מהנסיעה" - the dialog asks what happens to that request and names who will be told:
 *  - wait_all: the request leaves the ride with its named guest;
 *  - wait_alone: only the requester leaves, the guest stays on the ride as a passenger;
 *  - remove: the request is cancelled, the guest stays.
 * The SQL side is `remove_rider_choices.sql`; this covers the dialog itself.
 */
test.use({ actionTimeout: 15_000 });

const WEEK = "2044-12-18"; // a winter week: +02:00
const DRIVER = "00000000-0000-0000-0000-000000000103";   // member1
const RIDER = "00000000-0000-0000-0000-000000000104";    // member2
const DEST = "00000000-0000-0000-0000-000000000011";
const RIDE_TYPE = "00000000-0000-0000-0000-000000000021";
const CAR = "00000000-0000-0000-0000-000000000040";
const GUEST = "Guest Gil";

type Mode = "wait_all" | "wait_alone" | "remove";

async function cleanup() {
  const service = serviceRoleClient();
  const { data: rides } = await service.from("rides").select("id").eq("department_id", NEVO_DEPARTMENT_ID).eq("week_start", WEEK);
  if (rides?.length) {
    const ids = rides.map((r) => r.id);
    await service.from("ride_requests").delete().in("ride_id", ids);
    await service.from("ride_passengers").delete().in("ride_id", ids);
  }
  await service.from("rides").delete().eq("department_id", NEVO_DEPARTMENT_ID).eq("week_start", WEEK);
  await service.from("notifications").delete().eq("department_id", NEVO_DEPARTMENT_ID).eq("week_start", WEEK);
  await service.from("requests").delete().eq("department_id", NEVO_DEPARTMENT_ID).eq("week_start", WEEK);
}

/** The driver's own ride on `day` (1 = Monday) 08:00-10:00, with RIDER's request (+ a named guest) merged onto it. */
async function rideWithGuestRequest(day: number) {
  const service = serviceRoleClient();
  const { data: department } = await service.from("departments").select("home_destination_id").eq("id", NEVO_DEPARTMENT_ID).single();
  const home = department!.home_destination_id as string;
  const date = new Date(Date.parse(`${WEEK}T00:00:00Z`) + day * 86_400_000).toISOString().slice(0, 10);
  const at = (time: string) => `${date}T${time}:00+02:00`;
  const base = { department_id: NEVO_DEPARTMENT_ID, week_start: WEEK, ride_type_id: RIDE_TYPE, origin_id: home, destination_id: DEST,
    trip_shape: "round_trip" as const, depart_at: at("08:00"), return_at: at("10:00") };
  const { data: own, error: ownError } = await service.from("requests")
    .insert({ ...base, requester_id: DRIVER, filed_by: DRIVER, status: "assigned" }).select("id").single();
  if (ownError) throw ownError;
  const { data: guest, error: guestError } = await service.from("requests")
    .insert({ ...base, requester_id: RIDER, filed_by: RIDER, status: "merged", adults: 2, guest_passenger_names: [GUEST] }).select("id").single();
  if (guestError) throw guestError;
  const { data: ride, error: rideError } = await service.from("rides").insert({
    department_id: NEVO_DEPARTMENT_ID, week_start: WEEK, car_id: CAR, driver_id: DRIVER, created_by: DRIVER,
    starts_at: at("08:00"), ends_at: at("10:00"), blocked_until: at("10:30"), origin_id: home, destination_id: home, status: "confirmed",
  }).select("id").single();
  if (rideError) throw rideError;
  const { error: linkError } = await service.from("ride_requests").insert([
    { ride_id: ride!.id, request_id: own!.id, role: "driver", leg: "both", car_mode: "keep" },
    { ride_id: ride!.id, request_id: guest!.id, role: "passenger", leg: "both", car_mode: "passenger" },
  ]);
  if (linkError) throw linkError;
  return { rideId: ride!.id as string, requestId: guest!.id as string };
}

async function removeRider(page: Page, rideId: string, mode: Mode) {
  await page.setViewportSize({ width: 430, height: 1400 });
  await page.goto(`/siddur/${NEVO_DEPARTMENT_ID}/${WEEK}?ride=${rideId}`);
  await expect(page.getByTestId("ride-summary")).toBeVisible();
  const rider = SEEDED_USERS.member2.fullName;
  await page.getByTestId("ride-person-open").filter({ hasText: rider }).first().click();
  await page.getByTestId("ride-person-remove").click();
  const dialog = page.getByRole("dialog").filter({ has: page.getByTestId("remove-own-choices") });
  await expect(dialog).toBeVisible();
  // the three choices, each with its line (REQ item 283 b)
  await expect(dialog).toContainText(tv("addPassengers.removeOwn.ownRequestWith", { name: rider, others: GUEST }));
  await expect(dialog).toContainText(tv("addPassengers.removeOwn.waitAll", { name: rider }));
  await expect(dialog).toContainText(tv("addPassengers.removeOwn.waitAlone", { name: rider }));
  await expect(dialog).toContainText(tv("addPassengers.removeOwn.remove", { name: rider }));
  await dialog.getByTestId(`remove-own-${mode}`).click();
  // (c) never silent: the dialog names who is told - the rider, never the driver who acts
  const told = dialog.getByTestId("remove-own-told");
  await expect(told).toContainText(rider);
  await expect(told).not.toContainText(SEEDED_USERS.member1.fullName);
  await dialog.getByRole("button", { name: he.addPassengers.removeAskConfirm, exact: true }).click();
  await expect(dialog).toHaveCount(0);
  await expect(page.getByText(tv("addPassengers.removeOwn.done", { name: rider }))).toBeVisible();
}

test.describe("taking someone off a ride who rides on their own request", { tag: ["@ride-passengers"] }, () => {
  test.beforeAll(async () => {
    await cleanup();
    const admin = await publishedFixtureWeek(WEEK);
    await admin.auth.signOut();
  });
  test.afterAll(cleanup);

  test("the driver's three choices: with their people, alone, or only out", async ({ browser }) => {
    const service = serviceRoleClient();
    const onRide = async (rideId: string, requestId: string) =>
      ((await service.from("ride_requests").select("request_id").eq("ride_id", rideId).eq("request_id", requestId)).data ?? []).length > 0;
    const guestPassengers = async (rideId: string) =>
      ((await service.from("ride_passengers").select("display_name").eq("ride_id", rideId)).data ?? []).map((row) => row.display_name);
    const status = async (requestId: string) => (await service.from("requests").select("status").eq("id", requestId).single()).data?.status;

    const rides = { wait_all: await rideWithGuestRequest(1), wait_alone: await rideWithGuestRequest(2), remove: await rideWithGuestRequest(3) };
    const driver = await newSignedInPage(browser, SEEDED_USERS.member1);
    try {
      await test.step("with their people: the request leaves whole and is looking for a car", async () => {
        const { rideId, requestId } = rides.wait_all;
        await removeRider(driver.page, rideId, "wait_all");
        await expect.poll(() => onRide(rideId, requestId)).toBe(false);
        expect(await status(requestId)).not.toMatch(/^(cancelled|withdrawn)$/);
        expect(await guestPassengers(rideId)).not.toContain(GUEST);
      });

      await test.step("alone: the request leaves, the guest stays on the ride", async () => {
        const { rideId, requestId } = rides.wait_alone;
        await removeRider(driver.page, rideId, "wait_alone");
        await expect.poll(() => onRide(rideId, requestId)).toBe(false);
        expect(await status(requestId)).not.toMatch(/^(cancelled|withdrawn)$/);
        expect(await guestPassengers(rideId)).toContain(GUEST);
      });

      await test.step("only out: the request is cancelled, the guest stays", async () => {
        const { rideId, requestId } = rides.remove;
        await removeRider(driver.page, rideId, "remove");
        // "מבוטלת" for the member; stored as a withdrawal, as every closed request (remove_rider_choices.sql TEST 3)
        await expect.poll(() => status(requestId)).toBe("withdrawn");
        expect(await onRide(rideId, requestId)).toBe(false);
        expect(await guestPassengers(rideId)).toContain(GUEST);
      });
    } finally {
      await driver.context.close();
    }
  });
});
