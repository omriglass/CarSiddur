import { expect, test, type BrowserContext, type Page } from "@playwright/test";

import { paths } from "../src/app/routes";
import { he } from "../src/i18n/he";
import { ensureEditMode, NEVO_DEPARTMENT_ID, newSignedInPage, SEEDED_USERS, serviceRoleClient } from "./helpers";
import {
  dayOfWeek, dragRequestToCar, ensureUnpublishedWeek, insertRequest, PLACES, PROFILE_IDS, removeWeek, reserveCar, sharedCarIdByName, winterAt,
} from "./request-form";

// SB5 / SB7 (owner 2026-11-25/28, REQ item 269): a "שמירת זמן" in the way of a board drop is a question, not a refusal.
//  - SB5: a request from the unplaced list dropped onto a reservation asks "לדרוס אותה?" - remove or shorten it - and
//    places the request (production-shaped regression: the call once failed for a new ride, PGRST202).
//  - SB7: a reservation with people dragged onto someone's ride offers to add them as passengers and remove it.
const WEEK = "2044-12-04"; // a winter week (the helpers assume UTC+2)
const DAY = dayOfWeek(WEEK, 1);
const CAR = "יונדאי 1";

async function openBoard(page: Page) {
  await page.setViewportSize({ width: 1600, height: 1100 });
  await page.goto(paths.sadran.board(NEVO_DEPARTMENT_ID, WEEK, { day: DAY }));
}

test.describe("a reservation in the way of a board drop", { tag: ["@board"] }, () => {
  const service = serviceRoleClient();
  const contexts: BrowserContext[] = [];
  let carId = "";

  test.beforeEach(async () => {
    await ensureUnpublishedWeek(service, WEEK, "solving");
    carId = await sharedCarIdByName(service, CAR);
  });

  test.afterEach(async () => {
    for (const context of contexts.splice(0)) await context.close().catch(() => undefined);
    await service.from("ride_passengers").delete().match({ department_id: NEVO_DEPARTMENT_ID, week_start: WEEK });
    await removeWeek(service, WEEK);
  });

  for (const choice of ["remove", "trim"] as const) {
    test(`SB5: an unplaced request dropped onto a reservation asks, then places it (${choice})`, async ({ browser }) => {
      const reservationId = await reserveCar(service, WEEK, carId, DAY, "08:00", "13:00");
      const requestId = await insertRequest(service, DAY, {
        week: WEEK, requester: PROFILE_IDS.member1, depart: "08:00", return: "10:00", destinationId: PLACES.haifa.id, flex: "01:00:00",
      });
      const sadran = await newSignedInPage(browser, SEEDED_USERS.sadran);
      contexts.push(sadran.context);
      const page = sadran.page;
      await openBoard(page);
      await expect(page.locator(`[data-request-id="${requestId}"]:visible`).first()).toBeVisible();

      await dragRequestToCar(page, requestId, carId, 8 * 60);

      const dialog = page.getByRole("dialog").filter({ hasText: he.dropAsk.override.title });
      await expect(dialog).toBeVisible();
      await dialog.getByRole("button", { name: choice === "trim" ? he.dropAsk.override.trim : he.dropAsk.override.remove, exact: true }).click();
      await expect(dialog).toHaveCount(0);

      await expect.poll(async () => {
        const { data } = await service.from("ride_requests").select("ride_id").eq("request_id", requestId);
        return data?.length ?? 0;
      }, { timeout: 15_000 }).toBe(1);
      const { data: link } = await service.from("ride_requests").select("ride:rides(car_id)").eq("request_id", requestId).single();
      expect((link!.ride as unknown as { car_id: string }).car_id).toBe(carId);
      const { data: reservation } = await service.from("rides").select("status, starts_at, ends_at").eq("id", reservationId).single();
      if (choice === "remove") {
        expect(reservation!.status).toBe("cancelled");
      } else {
        // the longer part after the placed ride and its 30-minute turnaround stays, up to 13:00
        const { data: placed } = await service.from("rides").select("ends_at").eq("id", (await service.from("ride_requests").select("ride_id").eq("request_id", requestId).single()).data!.ride_id).single();
        expect(reservation!.status).not.toBe("cancelled");
        expect(Date.parse(reservation!.starts_at as string)).toBe(Date.parse(placed!.ends_at as string) + 30 * 60_000);
        expect(Date.parse(reservation!.ends_at as string)).toBe(Date.parse(winterAt(DAY, "13:00")));
      }
      await expect(page.getByText(he.errors.unknown)).toHaveCount(0);
    });
  }

  test("SB7: a reservation with a person dragged onto a ride adds them as a passenger and removes the reservation", async ({ browser }) => {
    // the host: member2 drives their own ride on CAR 08:00-12:00
    const hostRequest = await insertRequest(service, DAY, {
      week: WEEK, requester: PROFILE_IDS.member2, depart: "08:00", return: "12:00", destinationId: PLACES.haifa.id, status: "assigned",
    });
    const { data: host, error: hostError } = await service.from("rides").insert({
      department_id: NEVO_DEPARTMENT_ID, week_start: WEEK, car_id: carId, created_by: PROFILE_IDS.sadran, driver_id: PROFILE_IDS.member2,
      starts_at: winterAt(DAY, "08:00"), ends_at: winterAt(DAY, "12:00"), origin_id: PLACES.home.id, destination_id: PLACES.home.id, status: "draft",
    }).select("id").single();
    if (hostError) throw hostError;
    const { error: linkError } = await service.from("ride_requests").insert({
      ride_id: host.id, request_id: hostRequest, role: "driver", leg: "both", car_mode: "keep",
    });
    if (linkError) throw linkError;
    // a reservation later that day names member1 (on the same car, so both blocks are in view)
    const reservationId = await reserveCar(service, WEEK, carId, DAY, "13:00", "15:00");
    const { error: personError } = await service.from("ride_passengers").insert({
      ride_id: reservationId, department_id: NEVO_DEPARTMENT_ID, week_start: WEEK, person_id: PROFILE_IDS.member1,
      display_name: SEEDED_USERS.member1.fullName, seat_kind: "adult", added_by: PROFILE_IDS.sadran,
    });
    if (personError) throw personError;

    const sadran = await newSignedInPage(browser, SEEDED_USERS.sadran);
    contexts.push(sadran.context);
    const page = sadran.page;
    await openBoard(page);
    const source = page.locator(`button[data-ride-id="${reservationId}"]`).first();
    const target = page.locator(`button[data-ride-id="${host.id}"]`).first();
    await expect(source).toBeVisible();
    await expect(target).toBeVisible();
    // as chain-merge.spec.ts's dragOnto: grab the block's middle, drop onto the top part of the ride (edit mode first)
    await ensureEditMode(page);
    await source.scrollIntoViewIfNeeded();
    const from = (await source.boundingBox())!;
    const to = (await target.boundingBox())!;
    await page.mouse.move(from.x + from.width / 2, from.y + from.height / 2);
    await page.mouse.down();
    await page.mouse.move(to.x + to.width / 2, to.y + from.height / 2, { steps: 12 });
    await page.mouse.up();

    const dialog = page.getByRole("dialog").filter({ hasText: SEEDED_USERS.member1.fullName });
    await expect(dialog).toBeVisible();
    await dialog.getByRole("button", { name: he.dropAsk.join.yes, exact: true }).click();
    await expect(dialog).toHaveCount(0);

    await expect.poll(async () => {
      const { data } = await service.from("ride_passengers").select("person_id").eq("ride_id", host.id);
      return (data ?? []).map((row) => row.person_id);
    }, { timeout: 15_000 }).toContain(PROFILE_IDS.member1);
    const { data: reservation } = await service.from("rides").select("status").eq("id", reservationId).single();
    expect(reservation!.status).toBe("cancelled");
    const { data: hostAfter } = await service.from("rides").select("starts_at, ends_at").eq("id", host.id).single();
    expect(Date.parse(hostAfter!.starts_at as string)).toBe(Date.parse(winterAt(DAY, "08:00")));
    expect(Date.parse(hostAfter!.ends_at as string)).toBe(Date.parse(winterAt(DAY, "12:00")));
  });
});
