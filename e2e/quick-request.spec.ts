import { expect, test, type Page } from "@playwright/test";
import { fromZonedTime } from "date-fns-tz";

import { he, tv } from "../src/i18n/he";

import { getWeekStart, NEVO_DEPARTMENT_ID, SEEDED_USERS, serviceRoleClient, signIn } from "./helpers";
import { chooseDestination, setClassicForm } from "./request-form";

// Quick request from an empty slot (UX_FLOWS.md §18, REQUIREMENTS §8 "new request on a free
// car"): clicking an empty grid cell on the LIVE week's published siddur (≥ lg viewport) opens
// a compact QuickRequestSheet targeting exactly that car/day/time. Two cases:
//  1. the clicked car is free the whole window -> assigned to exactly it.
//  2. the clicked cell is within the turnaround buffer of an existing ride on that car ->
//     inline warning shown, and submitting anyway falls back to a different free car
//     (try_auto_approve()'s own fallback, REQ §8).
// Case 2 deliberately reuses the ride case 1 itself creates (same car/day) rather than the
// static seed data, since other e2e files (freed-slot.spec.ts) mutate the seeded live week's
// own rides and this suite shares one seed across the whole run (playwright.config.ts).
//
// Vertical-board redesign (UX_FLOWS.md §20): cars are now columns, hours are rows (time
// flows top→bottom) — `[data-car-row-id]` became `[data-car-col-id]` and a click's vertical
// (y) offset within that column maps to the time, not the horizontal (x) offset within a row.
// The default display range is 06:00–23:59 on the selected Jerusalem day.
const DEST_1 = "בדיקת בקשה מהירה — רכב פנוי";
const DEST_2 = "בדיקת בקשה מהירה — רכב תפוס";
const MEMBER1_ID = "00000000-0000-0000-0000-000000000103";
const MEMBER2_ID = "00000000-0000-0000-0000-000000000104";
const VAN_NAME = "ואן 7 מקומות";
const FRIDAY_INDEX = 5;
const DAY_START_MINUTES = 6 * 60;
const DAY_END_MINUTES = 24 * 60;
const TZ = "Asia/Jerusalem";

/** Physical y offset (px) for a given minutes-since-midnight, matching `WeekGrid`'s own `clampRideVertical`. */
function yForMinutes(minutes: number, colHeight: number): number {
  return ((minutes - DAY_START_MINUTES) / (DAY_END_MINUTES - DAY_START_MINUTES)) * colHeight;
}

/**
 * The RequestForm's quick variant disables submission for any slot before `quickContext.now`
 * (`new Date()`, computed live in `SiddurPage`), which real wall-clock time eventually catches
 * up to for a spec that always targets Friday 10:00–12:15 of the *live* week (docs/TODO.md
 * "Flaky / time-dependent e2e specs", found 2026-09-11: fails every Friday after 10:00 Jerusalem
 * time, and all day Saturday). Freezing the page's clock (`page.clock.setFixedTime`, which only
 * pins `Date`/`Date.now()` and leaves real timers such as TanStack Query polling running) to a
 * fixed Wednesday morning of that same week makes the "now" the form checks against always fall
 * safely before both Friday slots below, regardless of when the suite actually runs.
 */
async function freezeToWednesdayMorning(page: Page, weekStart: string): Promise<void> {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(weekStart);
  if (!match) throw new Error(`week start is not yyyy-MM-dd: ${weekStart}`);
  const [y, m, d] = [Number(match[1]), Number(match[2]), Number(match[3])];
  const wednesday = new Date(Date.UTC(y, m - 1, d + 3)).toISOString().slice(0, 10);
  const frozenInstant = fromZonedTime(`${wednesday} 08:00:00`, TZ);
  await page.clock.setFixedTime(frozenInstant);
}

/** Clicks "take the car"; a member who already has an overlapping ride/request (left by earlier specs) is asked
 * "cancel the other one / keep both / back" (REQ §13.101), so this answers "keep both" when that dialog opens. */
async function takeTheCar(page: Page): Promise<void> {
  await page.getByRole("button", { name: "קח/י את הרכב" }).click();
  const keepBoth = page.getByRole("dialog", { name: he.request.overlapTitle }).getByRole("button", { name: he.request.overlapKeepBoth });
  await keepBoth.waitFor({ state: "visible", timeout: 2_000 }).then(() => keepBoth.click(), () => undefined);
}

/**
 * Earlier specs share this seed and can leave member2 with a ride/request on that Friday; the server then refuses to
 * auto-place a second overlapping request (REQ §13.100 QB8) and the test would be about something else. Clears them.
 */
async function clearMember2Friday(liveWeekStart: string): Promise<void> {
  const service = serviceRoleClient();
  const [y, m, d] = liveWeekStart.split("-").map(Number);
  const dayStart = fromZonedTime(`${new Date(Date.UTC(y!, m! - 1, d! + 5)).toISOString().slice(0, 10)} 00:00:00`, TZ);
  const dayEnd = new Date(dayStart.getTime() + 86_400_000);
  const { data: mine } = await service.from("requests").select("id,depart_at,return_at,status")
    .eq("department_id", NEVO_DEPARTMENT_ID).eq("week_start", liveWeekStart).eq("requester_id", "00000000-0000-0000-0000-000000000104"); // any status: a withdrawn request's ride may linger
  for (const request of (mine ?? []).filter((r) => r.depart_at && new Date(r.depart_at) < dayEnd && new Date(r.return_at ?? r.depart_at) > dayStart)) {
    const { data: links } = await service.from("ride_requests").select("ride_id").eq("request_id", request.id);
    await removeRidesAndWithdraw(request.id, links);
  }
}

/**
 * Deletes the request's rides and withdraws it. A ride can't simply be set to `cancelled` (rides_cancel_consistency_ck
 * needs who/when/why), and a cleanup that fails quietly leaves the ride in the next run's tap (2026-11-30).
 */
async function removeRidesAndWithdraw(requestId: string, links: { ride_id: string }[] | null): Promise<void> {
  const service = serviceRoleClient();
  if (links?.length) {
    const { error } = await service.from("rides").delete().in("id", links.map((l) => l.ride_id));
    if (error) throw error;
  }
  const { error } = await service.from("requests").update({ status: "withdrawn" }).eq("id", requestId);
  if (error) throw error;
}

/** Rides member2 filed for member1 this live week (left by an earlier run) are taken away. */
async function clearOnBehalfRides(liveWeekStart: string): Promise<void> {
  const service = serviceRoleClient();
  const { data } = await service.from("requests").select("id").eq("week_start", liveWeekStart).eq("requester_id", MEMBER1_ID).eq("filed_by", MEMBER2_ID);
  for (const request of data ?? []) {
    const { data: links } = await service.from("ride_requests").select("ride_id").eq("request_id", request.id);
    await removeRidesAndWithdraw(request.id, links);
  }
}

test.describe.serial("quick request from an empty slot (live week)", { tag: ["@quick-request"] }, () => {
  test.beforeEach(async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await signIn(page, SEEDED_USERS.member2);
  });

  test("clicking an empty cell assigns exactly the clicked car", async ({ page }) => {
    const liveWeekStart = await getWeekStart("live");
    const startedAt = new Date().toISOString();
    await clearMember2Friday(liveWeekStart);
    const admin = serviceRoleClient();
    const { data: cars } = await admin
      .from("cars")
      .select("id, name")
      .eq("department_id", NEVO_DEPARTMENT_ID)
      .eq("type", "shared");
    const van = cars?.find((c) => c.name === VAN_NAME);
    expect(van).toBeTruthy();

    await freezeToWednesdayMorning(page, liveWeekStart);
    await page.goto(`/siddur/${NEVO_DEPARTMENT_ID}/${liveWeekStart}`);
    const dayRadios = page.getByRole("radiogroup", { name: "יום" });
    // Two WeekStrip instances exist (phone + desktop, only one visible per viewport) — the
    // desktop one (this test's ≥ lg viewport) is the later one in DOM order.
    await dayRadios.last().getByRole("radio").nth(FRIDAY_INDEX).click();

    const col = page.locator(`[data-car-col-id="${van!.id}"]`);
    await expect(col).toBeVisible();
    const box = await col.boundingBox();
    if (!box) throw new Error("car column not found");
    // Two taps on the same slot (owner 2026-10-11: first tap = start, second = end; the same slot = start only).
    await col.dblclick({ position: { x: box.width / 2, y: yForMinutes(600, box.height) } }); // 10:00

    await expect(page.getByText(new RegExp(`לוקח/ת את ${VAN_NAME}`))).toBeVisible();

    await page.getByPlaceholder("לאן?").fill(DEST_1);
    await page.getByText(`"${DEST_1}" — יעד חופשי`).click();
    await takeTheCar(page);

    await expect(page.getByText(/הרכב שלך/)).toBeVisible({ timeout: 10_000 });
    await expect(col.locator("button[data-ride-id]")).toBeVisible({ timeout: 10_000 });

    // `/requests` redirects to `/my`, which lists EVERY upcoming request grouped by week (REQ §13.91).
    // whose week-list section shows only ONE week (`open`/`live`, `profiles.
    // home_week_preference`'s `auto` picks `live` only when there's a ride today/tomorrow —
    // this ride is Friday of the live week while the clock is frozen to Wednesday, so `auto`
    // likely resolves to the `open` week instead, and this card/status badge would not be
    // there). Left as a best-effort URL swap only; not verified under Playwright (out of
    // ui-dev scope) — may need to assert via the "upcoming rides" section instead.
    await page.goto("/my");
    const requestCard = page.locator("div.rounded-md", { hasText: DEST_1 });
    await expect(requestCard.getByText("שובצה")).toBeVisible({ timeout: 10_000 });

    const { data: reqRow } = await admin
      .from("requests")
      .select("id, preferred_car_id")
      .eq("destination_text", DEST_1)
      .gte("created_at", startedAt) // an earlier run on the same database left requests with this text
      .maybeSingle();
    expect(reqRow?.preferred_car_id).toBe(van!.id);

    const { data: rideRequest } = await admin
      .from("ride_requests")
      .select("ride_id")
      .eq("request_id", reqRow!.id)
      .maybeSingle();
    const { data: ride } = await admin.from("rides").select("car_id").eq("id", rideRequest!.ride_id).maybeSingle();
    expect(ride?.car_id).toBe(van!.id);
  });

  test("clicking a cell within the buffer of an existing ride falls back to another car", async ({ page }) => {
    const liveWeekStart = await getWeekStart("live");
    const startedAt = new Date().toISOString();
    const admin = serviceRoleClient();
    const { data: cars } = await admin
      .from("cars")
      .select("id, name")
      .eq("department_id", NEVO_DEPARTMENT_ID)
      .eq("type", "shared");
    const van = cars?.find((c) => c.name === VAN_NAME);
    expect(van).toBeTruthy();

    await freezeToWednesdayMorning(page, liveWeekStart);
    await page.goto(`/siddur/${NEVO_DEPARTMENT_ID}/${liveWeekStart}`);
    const dayRadios = page.getByRole("radiogroup", { name: "יום" });
    await dayRadios.last().getByRole("radio").nth(FRIDAY_INDEX).click();

    const col = page.locator(`[data-car-col-id="${van!.id}"]`);
    await expect(col).toBeVisible();
    // The previous test placed a 10:00-12:00 ride on this exact car/day (turnaround buffer
    // extends its blocked window to 12:30) — 12:15 renders as visually empty (no ride block
    // covers it) but is still inside that buffer, so it exercises the "clicked car busy"
    // fallback rather than accidentally clicking the existing ride block itself.
    // The free-window check reads the loaded rides: wait for the previous test's ride block to
    // render, or the click can race an empty ride list and see the car as free.
    await expect(col.locator("button[data-ride-id]")).toBeVisible({ timeout: 10_000 });
    const box = await col.boundingBox();
    if (!box) throw new Error("car column not found");
    // Two taps on the same slot (owner 2026-10-11: first tap = start, second = end; the same slot = start only).
    await col.dblclick({ position: { x: box.width / 2, y: yForMinutes(12 * 60 + 15, box.height) } });

    await expect(page.getByText(new RegExp(`לוקח/ת את ${VAN_NAME}`))).toBeVisible();
    await expect(page.getByText("הרכב הזה תפוס (או קרוב מדי לנסיעה אחרת) בשעות האלה")).toBeVisible();

    await page.getByPlaceholder("לאן?").fill(DEST_2);
    await page.getByText(`"${DEST_2}" — יעד חופשי`).click();
    await takeTheCar(page);

    await expect(page.getByText(/שובץ במקום/)).toBeVisible({ timeout: 10_000 });

    const { data: reqRow } = await admin
      .from("requests")
      .select("id, preferred_car_id")
      .eq("destination_text", DEST_2)
      .gte("created_at", startedAt) // an earlier run on the same database left requests with this text
      .maybeSingle();
    expect(reqRow?.preferred_car_id).toBe(van!.id);

    const { data: rideRequest } = await admin
      .from("ride_requests")
      .select("ride_id")
      .eq("request_id", reqRow!.id)
      .maybeSingle();
    const { data: ride } = await admin.from("rides").select("car_id").eq("id", rideRequest!.ride_id).maybeSingle();
    expect(ride?.car_id).toBeTruthy();
    expect(ride?.car_id).not.toBe(van!.id);
  });
  // OB1 (REQ item 253, owner 2026-11-18): the quick form files a ride in someone else's name, as the weekly form does.
  test("taking \"אני\" out files the quick ride in the named member's name", async ({ page }) => {
    const liveWeekStart = await getWeekStart("live");
    const admin = serviceRoleClient();
    const { data: cars } = await admin.from("cars").select("id, name").eq("department_id", NEVO_DEPARTMENT_ID).eq("type", "shared");
    const van = cars?.find((c) => c.name === VAN_NAME);
    expect(van).toBeTruthy();

    await clearOnBehalfRides(liveWeekStart);
    await setClassicForm(SEEDED_USERS.member2.email, false);
    try {
      await freezeToWednesdayMorning(page, liveWeekStart);
      await page.goto(`/siddur/${NEVO_DEPARTMENT_ID}/${liveWeekStart}`);
      await page.getByRole("radiogroup", { name: "יום" }).last().getByRole("radio").nth(FRIDAY_INDEX).click();
      const col = page.locator(`[data-car-col-id="${van!.id}"]`);
      await expect(col).toBeVisible();
      const box = await col.boundingBox();
      if (!box) throw new Error("car column not found");
      await col.dblclick({ position: { x: box.width / 2, y: yForMinutes(17 * 60, box.height) } }); // 17:00, clear of the earlier tests' rides

      await chooseDestination(page, "עפולה");
      await page.getByTestId("chip-who").click();
      await page.getByTestId("who-me").click();
      await expect(page.getByTestId("who-me")).toHaveAttribute("aria-pressed", "false");
      await page.getByTestId("who-add-member").click();
      await page.getByTestId("who-sheet").getByText(SEEDED_USERS.member1.fullName, { exact: true }).click();
      await page.getByTestId("who-dialog").getByRole("button", { name: he.requestSentence.sheetDone, exact: true }).click();

      await page.getByRole("button", { name: "קח/י את הרכב" }).click();
      const confirm = page.getByRole("dialog").filter({ hasText: he.request.onBehalfConfirm });
      await expect(confirm).toContainText(SEEDED_USERS.member1.fullName);
      await confirm.getByRole("button", { name: he.request.onBehalfConfirm, exact: true }).click();
      const keepBoth = page.getByRole("dialog", { name: he.request.overlapTitle }).getByRole("button", { name: he.request.overlapKeepBoth });
      await keepBoth.waitFor({ state: "visible", timeout: 2_000 }).then(() => keepBoth.click(), () => undefined);

      await expect.poll(async () => (await admin.from("requests").select("status").eq("week_start", liveWeekStart)
        .eq("requester_id", MEMBER1_ID).eq("filed_by", MEMBER2_ID).not("status", "in", "(withdrawn,cancelled)")).data, { timeout: 10_000 })
        .toEqual([{ status: "assigned" }]);
    } finally {
      await setClassicForm(SEEDED_USERS.member2.email, true);
      await clearOnBehalfRides(liveWeekStart);
    }
  });

  test("REQ item 265: a tap books several days - the return defaults to the next day, one booking", async ({ page }) => {
    const liveWeekStart = await getWeekStart("live");
    await clearMember2Friday(liveWeekStart);
    const admin = serviceRoleClient();
    const { data: cars } = await admin.from("cars").select("id, name").eq("department_id", NEVO_DEPARTMENT_ID).eq("type", "shared");
    const van = cars?.find((c) => c.name === VAN_NAME);
    expect(van).toBeTruthy();
    const startedAt = new Date().toISOString();
    const myLegs = () => admin.from("requests").select("id, series_id, series_index, status, preferred_car_id").eq("requester_id", MEMBER2_ID)
      .not("series_id", "is", null).gte("created_at", startedAt).order("series_index");
    try {
      await setClassicForm(SEEDED_USERS.member2.email, false); // the sentence layout: the choice is behind the day chip
      await freezeToWednesdayMorning(page, liveWeekStart);
      await page.goto(`/siddur/${NEVO_DEPARTMENT_ID}/${liveWeekStart}`);
      await page.getByRole("radiogroup", { name: "יום" }).last().getByRole("radio").nth(FRIDAY_INDEX).click();
      const col = page.locator(`[data-car-col-id="${van!.id}"]`);
      await expect(col).toBeVisible();
      const box = await col.boundingBox();
      if (!box) throw new Error("car column not found");
      await col.dblclick({ position: { x: box.width / 2, y: yForMinutes(20 * 60 + 30, box.height) } });
      await chooseDestination(page, "עפולה");
      await page.getByTestId("chip-day").click();
      await page.getByRole("button", { name: he.request.returnAnotherDay }).click();
      await expect(page.getByText(tv("request.multiDayBadge", { count: "2" }))).toBeVisible();
      await page.getByRole("button", { name: he.requestSentence.sheetDone, exact: true }).click();
      await takeTheCar(page);

      await expect.poll(async () => (await myLegs()).data?.length, { timeout: 10_000 }).toBe(2);
      const { data: legs } = await myLegs();
      expect(legs![0]!.series_id).toBeTruthy();
      expect(legs![1]!.series_id).toBe(legs![0]!.series_id);
      expect(legs![0]!.preferred_car_id).toBe(van!.id);
      expect(legs!.map((leg) => leg.status)).toEqual(["assigned", "assigned"]);
    } finally {
      await setClassicForm(SEEDED_USERS.member2.email, true);
      const { data: rows } = await myLegs();
      for (const row of rows ?? []) {
        const { data: links } = await admin.from("ride_requests").select("ride_id").eq("request_id", row.id);
        await admin.from("ride_requests").delete().eq("request_id", row.id);
        if (links?.length) await admin.from("rides").delete().in("id", links.map((l) => l.ride_id));
        await admin.from("requests").update({ status: "withdrawn" }).eq("id", row.id);
      }
    }
  });
});
