import { expect, test } from "@playwright/test";

import { paths } from "../src/app/routes";
import { he } from "../src/i18n/he";
import { actAs, NEVO_DEPARTMENT_ID, SEEDED_USERS, serviceRoleClient } from "./helpers";
import { publishedFixtureWeek } from "./published-week";
import { dayOfWeek, PLACES, PROFILE_IDS, removeWeek, RIDE_TYPE_WORK, sharedCarIdByName, winterAt } from "./request-form";

// DP1-8 (REQ item 278, owner 2026-11-30): acting on someone else's ride tells them. member2 files a ride in member1's
// name (member1 is told who filed it), then cancels it from "my rides" once it is placed — as member1's own, and
// member1 is told who cancelled it. The API suite's "others" grid covers the rest of the actor x action matrix.
const WEEK = "2041-06-09";

test.use({ viewport: { width: 390, height: 844 }, actionTimeout: 15_000 });

test("a ride filed for someone tells them, and the filer may cancel it once placed (REQ item 278 b, c)", { tag: ["@my-week", "@notifications", "@request-form"] }, async ({ browser }) => {
  const service = serviceRoleClient();
  const cleanNotices = async () => {
    await service.from("notifications").delete().eq("recipient_id", PROFILE_IDS.member1).eq("event", "companion_added").contains("data", { variant: "filed_for" });
    await service.from("notifications").delete().eq("recipient_id", PROFILE_IDS.member1).eq("event", "ride_edited").contains("data", { variant: "editor_cancelled" });
  };
  await cleanNotices();
  await removeWeek(service, WEEK, { keepWeek: true });
  const admin = await publishedFixtureWeek(WEEK);
  await admin.auth.signOut();
  const day = dayOfWeek(WEEK, 2);
  const filer = await actAs(browser, SEEDED_USERS.member2, paths.my());
  try {
    let requestId = "";
    await test.step("member2 files a ride in member1's name; member1 is told who filed it", async () => {
      const { data, error } = await filer.client.rpc("submit_request", { payload: {
        department_id: NEVO_DEPARTMENT_ID, week_start: WEEK, requester_id: PROFILE_IDS.member1, destination_id: PLACES.haifa.id, origin_id: PLACES.home.id, ride_type_id: RIDE_TYPE_WORK,
        trip_type: "round_trip", trip_shape: "round_trip", depart_at: winterAt(day, "09:00"), return_at: winterAt(day, "13:00"),
        adults: 1, child_seats: 0, boosters: 0, has_luggage: false, stops: [],
      } });
      if (error) throw error;
      requestId = (data as { request_id: string }).request_id;
      const { data: told } = await service.from("notifications").select("title_he").eq("recipient_id", PROFILE_IDS.member1)
        .eq("event", "companion_added").contains("data", { variant: "filed_for", request_id: requestId });
      expect(told?.map((n) => n.title_he)).toEqual([expect.stringContaining(SEEDED_USERS.member2.fullName)]);
    });

    await test.step("the ride is placed (by the published week's auto-approve, else by hand)", async () => {
      const { data: links } = await service.from("ride_requests").select("ride_id").eq("request_id", requestId);
      if (links?.length) return;
      const { data: ride, error } = await service.from("rides").insert({
        department_id: NEVO_DEPARTMENT_ID, week_start: WEEK, car_id: await sharedCarIdByName(service, "יונדאי 1"),
        driver_id: PROFILE_IDS.member1, created_by: PROFILE_IDS.member1, starts_at: winterAt(day, "09:00"), ends_at: winterAt(day, "13:00"),
        blocked_until: winterAt(day, "13:30"), origin_id: PLACES.home.id, destination_id: PLACES.home.id, status: "confirmed",
      }).select("id").single();
      if (error) throw error;
      await service.from("ride_requests").insert({ ride_id: ride!.id, request_id: requestId, role: "driver", leg: "both", car_mode: "keep" });
      await service.from("requests").update({ status: "assigned" }).eq("id", requestId);
    });

    await test.step("member2 cancels it from 'my rides'; member1 is told who cancelled it", async () => {
      const page = filer.page;
      await page.reload();
      await expect(page.getByTestId("my-display-menu-trigger")).toBeVisible({ timeout: 15_000 });
      await page.getByTestId("my-display-menu-trigger").click();
      await page.getByTestId("my-show-filed-for-others").click();
      await expect(page.getByTestId("my-show-filed-for-others")).toHaveAttribute("aria-checked", "true");
      await page.keyboard.press("Escape");
      const row = page.locator(`[data-request-id="${requestId}"]`).first();
      await row.getByRole("button", { name: he.requestsList.cancel }).click();
      await page.getByRole("dialog").getByRole("button", { name: he.requestsList.cancelRide }).click();
      await expect.poll(async () => (await service.from("requests").select("status").eq("id", requestId).single()).data?.status).toBe("cancelled");
      const { data: told } = await service.from("notifications").select("title_he").eq("recipient_id", PROFILE_IDS.member1)
        .eq("event", "ride_edited").contains("data", { variant: "editor_cancelled", request_id: requestId });
      expect(told?.map((n) => n.title_he)).toEqual([expect.stringContaining(SEEDED_USERS.member2.fullName)]);
    });
  } finally {
    await filer.context.close().catch(() => undefined);
    await filer.client.auth.signOut().catch(() => undefined);
    await cleanNotices();
    await removeWeek(service, WEEK, { keepWeek: true });
  }
});
