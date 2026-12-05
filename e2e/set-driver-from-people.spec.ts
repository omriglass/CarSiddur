import { expect, type Page, test } from "@playwright/test";

import { paths } from "../src/app/routes";
import { he, tv } from "../src/i18n/he";
import { NEVO_DEPARTMENT_ID, openRideSheetTab, SEEDED_USERS, serviceRoleClient, signIn } from "./helpers";
import { publishedFixtureWeek } from "./published-week";
import { dayOfWeek, FIXTURE_WEEKS, insertRequest, PLACES, PROFILE_IDS, removeWeek, sharedCarIdByName, winterAt } from "./request-form";

// WH1 / REQ item 282: anyone on a ride sets its driver from the אנשים tab. A rider on the way out only is greyed with
// the reason; a rider on both legs takes the wheel, the old driver stays as a passenger and is told; the confirmation's
// "נודיע ל…" never names the person confirming (siddur: a member; board: the Sadran).
test.use({ viewport: { width: 390, height: 844 } });

const setDriver = he.addPassengers.setDriver;
const toldPrefix = setDriver.told.split("{{")[0]!;

/** member2's published round trip (member2 drives) with two "+ נוסעים" riders; returns the ride and the riders' keys. */
async function rideWithRiders(week: string, riders: { id: string; name: string; leg: "both" | "out" }[]) {
  const service = serviceRoleClient();
  const day = dayOfWeek(week, 2);
  const admin = await publishedFixtureWeek(week);
  await admin.auth.signOut();
  const carId = await sharedCarIdByName(service, "יונדאי 1");
  const requestId = await insertRequest(service, day, {
    week, requester: PROFILE_IDS.member2, depart: "10:00", return: "12:00", destinationId: PLACES.haifa.id, status: "assigned",
  });
  const { data: ride, error } = await service.from("rides").insert({
    department_id: NEVO_DEPARTMENT_ID, week_start: week, car_id: carId, driver_id: PROFILE_IDS.member2, created_by: PROFILE_IDS.member2,
    starts_at: winterAt(day, "10:00"), ends_at: winterAt(day, "12:00"), blocked_until: winterAt(day, "12:30"),
    origin_id: PLACES.home.id, destination_id: PLACES.home.id, status: "confirmed",
  }).select("id").single();
  if (error) throw error;
  await service.from("ride_requests").insert({ ride_id: ride.id, request_id: requestId, role: "driver", leg: "both", car_mode: "keep" });
  const keys: Record<string, string> = {};
  for (const rider of riders) {
    const { data, error: riderError } = await service.from("ride_passengers").insert({
      ride_id: ride.id, department_id: NEVO_DEPARTMENT_ID, week_start: week, person_id: rider.id, display_name: rider.name,
      seat_kind: "adult", added_by: PROFILE_IDS.member2, leg: rider.leg,
    }).select("id").single();
    if (riderError) throw riderError;
    keys[rider.id] = `added:${data.id}`;
  }
  return { rideId: ride.id as string, day, keys };
}

/** Opens a person's row in the אנשים list (the row opens their actions or their edit dialog). */
async function openPerson(page: Page, key: string) {
  await page.locator(`[data-person-key="${key}"]`).getByRole("button").first().click();
}

test.describe("set the driver from the people tab", { tag: ["@siddur", "@board"] }, () => {
  test("a member on the ride takes the wheel; a one-way rider is greyed with the reason; the old driver is told", async ({ page }) => {
    const service = serviceRoleClient();
    const week = FIXTURE_WEEKS.setDriverMember;
    try {
      const { rideId, day, keys } = await rideWithRiders(week, [
        { id: PROFILE_IDS.member1, name: SEEDED_USERS.member1.fullName, leg: "both" },
        { id: PROFILE_IDS.sadran, name: SEEDED_USERS.sadran.fullName, leg: "out" },
      ]);
      const since = new Date().toISOString();

      await signIn(page, SEEDED_USERS.member1);
      await page.goto(paths.siddur({ dept: NEVO_DEPARTMENT_ID, week, rideId, day }));
      // ?ride= opens the ride's sheet; its people are on the first tab
      await expect(page.getByTestId("ride-detail-tab-summary")).toHaveAttribute("data-state", "active");

      await test.step("a rider on the way out only cannot drive, and is told why", async () => {
        await openPerson(page, keys[PROFILE_IDS.sadran]!);
        await expect(page.getByTestId("ride-person-set-driver")).toBeDisabled();
        await expect(page.getByTestId("ride-person-set-driver-why")).toHaveText(setDriver.why.one_leg_out);
        await page.getByRole("button", { name: he.addPassengers.back, exact: true }).click();
      });

      await test.step("a rider on both legs sets themselves as the driver", async () => {
        await openPerson(page, keys[PROFILE_IDS.member1]!);
        await page.getByTestId("ride-person-set-driver").click();
        const confirm = page.getByRole("alertdialog").or(page.getByRole("dialog")).filter({ hasText: setDriver.confirm });
        await expect(confirm).toContainText(tv("addPassengers.setDriver.confirmTitle", { name: SEEDED_USERS.member1.fullName }));
        const told = confirm.getByText(toldPrefix, { exact: false });
        await expect(told).toBeVisible();
        await expect(told).not.toContainText(SEEDED_USERS.member1.fullName);
        await expect(told).toContainText(SEEDED_USERS.sadran.fullName);
        await confirm.getByRole("button", { name: setDriver.confirm, exact: true }).click();
      });

      await expect.poll(async () => (await service.from("rides").select("driver_id").eq("id", rideId).single()).data?.driver_id)
        .toBe(PROFILE_IDS.member1);
      // the old driver keeps their seat and is told; the one-way rider is told too
      await expect.poll(async () => (await service.from("ride_requests").select("role").eq("ride_id", rideId)).data?.map((r) => r.role))
        .toEqual(["passenger"]);
      for (const recipient of [PROFILE_IDS.member2, PROFILE_IDS.sadran]) {
        await expect.poll(async () => (await service.from("notifications").select("id").eq("recipient_id", recipient)
          .eq("event", "outcome_changed").gte("created_at", since)).data?.length ?? 0).toBe(1);
      }
      expect((await service.from("notifications").select("id").eq("recipient_id", PROFILE_IDS.member1)
        .eq("event", "outcome_changed").gte("created_at", since)).data).toEqual([]);
    } finally {
      await removeWeek(service, week);
    }
  });

  test("on the board the Sadran sets a rider as driver; the confirmation does not name the Sadran", async ({ page }) => {
    const service = serviceRoleClient();
    const week = FIXTURE_WEEKS.setDriverBoard;
    try {
      const { rideId, day, keys } = await rideWithRiders(week, [
        { id: PROFILE_IDS.member1, name: SEEDED_USERS.member1.fullName, leg: "both" },
        { id: PROFILE_IDS.sadran, name: SEEDED_USERS.sadran.fullName, leg: "both" },
      ]);

      await signIn(page, SEEDED_USERS.sadran);
      await page.goto(paths.sadran.board(NEVO_DEPARTMENT_ID, week, { day }));
      // a phone's board lists the day's rides as cards: a tap opens the sheet (the grid opens a peek first)
      const ride = page.locator(`[data-ride-id="${rideId}"]:visible`).getByRole("button").first();
      const peek = page.getByTestId("ride-peek-open");
      const tab = page.getByTestId("ride-sheet-tab-people");
      await expect(async () => {
        if (!(await tab.isVisible())) {
          if (await peek.isVisible()) await peek.click();
          else await ride.click();
        }
        await expect(tab).toBeVisible({ timeout: 1_500 });
      }).toPass({ timeout: 20_000 });
      await openRideSheetTab(page, "people");

      await openPerson(page, keys[PROFILE_IDS.member1]!);
      await page.getByTestId("ride-person-set-driver").click();
      const confirm = page.getByRole("alertdialog").or(page.getByRole("dialog")).filter({ hasText: setDriver.confirm });
      const told = confirm.getByText(toldPrefix, { exact: false });
      await expect(told).toBeVisible();
      await expect(told).not.toContainText(SEEDED_USERS.sadran.fullName);
      await confirm.getByRole("button", { name: setDriver.confirm, exact: true }).click();

      await expect.poll(async () => (await service.from("rides").select("driver_id").eq("id", rideId).single()).data?.driver_id)
        .toBe(PROFILE_IDS.member1);
    } finally {
      await removeWeek(service, week);
    }
  });
});
