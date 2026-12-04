import { expect, test, type BrowserContext, type Page } from "@playwright/test";

import { paths } from "../src/app/routes";
import { he, tv } from "../src/i18n/he";
import { ensureEditMode, NEVO_DEPARTMENT_ID, newSignedInPage, scrollGridColumnTo, SEEDED_USERS, serviceRoleClient } from "./helpers";
import {
  dayOfWeek, dragRequestToCar, ensureUnpublishedWeek, insertRequest, PLACES, PROFILE_IDS, removeWeek, reserveCar, sharedCarIdByName, winterAt,
} from "./request-form";

// SB5 / SB7 (owner 2026-11-25/28, REQ item 269) and DB3-R (REQ item 285, owner 2026-12-04): a "שמירת זמן" in the way of a
// board drop is a question, not a refusal.
//  - DB3-R: a request dropped at its own hours, or a ride moved, onto a reservation asks the app's one question
//    ("הרכב שמור בזמן הזה", `ReservationQuestionHost`) - remove or shorten it - and places the request or moves the ride.
//  - R24U4: a drop outside the request's flexibility asks the same question; the answer is saved on the shift proposal and
//    applied when the shift is placed (owner 2026-12-04).
//  - SB7: a reservation with people dragged onto someone's ride offers to add them as passengers and remove it.
const WEEK = "2044-12-04"; // a winter week (the helpers assume UTC+2)
const DAY = dayOfWeek(WEEK, 1);
const CAR = "יונדאי 1";
const OTHER_CAR = "יונדאי 2";

/** A draft ride on `carId` that serves `requester`'s request (so it is not itself a reservation). */
async function placedRide(service: ReturnType<typeof serviceRoleClient>, requester: string, carId: string, start: string, end: string): Promise<string> {
  const requestId = await insertRequest(service, DAY, {
    week: WEEK, requester, depart: start, return: end, destinationId: PLACES.haifa.id, status: "assigned", flex: "01:00:00",
  });
  const { data, error } = await service.from("rides").insert({
    department_id: NEVO_DEPARTMENT_ID, week_start: WEEK, car_id: carId, created_by: PROFILE_IDS.sadran, driver_id: requester,
    starts_at: winterAt(DAY, start), ends_at: winterAt(DAY, end), origin_id: PLACES.home.id, destination_id: PLACES.home.id, status: "draft",
  }).select("id").single();
  if (error) throw error;
  const { error: linkError } = await service.from("ride_requests").insert({ ride_id: data.id, request_id: requestId, role: "driver", leg: "both", car_mode: "keep" });
  if (linkError) throw linkError;
  return data.id as string;
}

/** Drags a placed ride by its middle so that it starts at `minutes` on `carId`'s column. */
async function dragRideToCar(page: Page, rideId: string, carId: string, minutes: number) {
  await ensureEditMode(page);
  const block = page.locator(`button[data-ride-id="${rideId}"]`).first();
  await block.scrollIntoViewIfNeeded();
  const source = (await block.boundingBox())!;
  const column = page.locator(`[data-car-col-id="${carId}"]`);
  await scrollGridColumnTo(column, minutes);
  const target = (await column.boundingBox())!;
  const freshSource = (await block.boundingBox()) ?? source;
  await page.mouse.move(freshSource.x + freshSource.width / 2, freshSource.y + freshSource.height / 2);
  await page.mouse.down();
  await page.mouse.move(target.x + target.width / 2, target.y + (minutes - 360) / 1080 * target.height + freshSource.height / 2, { steps: 14 });
  await page.mouse.up();
}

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

      const dialog = page.getByRole("dialog").filter({ hasText: he.reservationQuestion.title });
      await expect(dialog).toBeVisible();
      await expect(dialog).toContainText("(E2E reservation)");
      await (choice === "trim"
        ? dialog.getByRole("button", { name: /^לקצר את שמירת הזמן/ })
        : dialog.getByRole("button", { name: he.reservationQuestion.remove, exact: true })).click();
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
      // R23B4: the toast says where it went, not "within flexibility - updated on publish"
      await expect(page.getByText(tv("sadranBoard.dragPlacedToast", { car: CAR, start: "08:00" }))).toBeVisible();
    });
  }

  test("R24U4 / DB3-R: a request dropped onto a reservation off its own hours asks the same question; the answer applies when the shift is placed", async ({ browser }) => {
    const reservationId = await reserveCar(service, WEEK, carId, DAY, "10:00", "13:00");
    const requestId = await insertRequest(service, DAY, {
      week: WEEK, requester: PROFILE_IDS.member1, depart: "08:00", return: "09:00", destinationId: PLACES.haifa.id, flex: "00:00:00",
    });
    const sadran = await newSignedInPage(browser, SEEDED_USERS.sadran);
    contexts.push(sadran.context);
    const page = sadran.page;
    await openBoard(page);
    await expect(page.locator(`[data-request-id="${requestId}"]:visible`).first()).toBeVisible();

    await dragRequestToCar(page, requestId, carId, 10 * 60 + 30);

    const dialog = page.getByRole("dialog").filter({ hasText: he.reservationQuestion.title });
    await expect(dialog).toBeVisible();
    await dialog.getByRole("button", { name: he.reservationQuestion.remove, exact: true }).click();
    // the request's hours move to fit: the usual "did you talk with them?" step of a shift; nothing changed yet
    const chooser = page.getByTestId("draft-choice-dialog");
    await expect(chooser).toBeVisible();
    expect((await service.from("rides").select("status").eq("id", reservationId).single()).data?.status).not.toBe("cancelled");
    await page.getByTestId("draft-choice-agreed").click();
    // "כבר סיכמנו" places the shift, and the answer removes the reservation with it
    await expect.poll(async () => (await service.from("rides").select("status").eq("id", reservationId).single()).data?.status, { timeout: 15_000 }).toBe("cancelled");
    await expect.poll(async () => (await service.from("ride_requests").select("ride_id").eq("request_id", requestId)).data?.length ?? 0, { timeout: 15_000 }).toBeGreaterThan(0);
    await expect(page.getByText(he.sadranBoard.placementOverlap)).toHaveCount(0);
    await expect(page.getByText(he.errors.unknown)).toHaveCount(0);
  });

  test("R23B1 / DB3-R: a draft ride moved onto a reservation on an unpublished day asks too", async ({ browser }) => {
    const otherCarId = await sharedCarIdByName(service, OTHER_CAR);
    const rideId = await placedRide(service, PROFILE_IDS.member1, otherCarId, "08:00", "09:00");
    const reservationId = await reserveCar(service, WEEK, carId, DAY, "08:00", "10:00");
    const sadran = await newSignedInPage(browser, SEEDED_USERS.sadran);
    contexts.push(sadran.context);
    const page = sadran.page;
    await openBoard(page);
    await expect(page.locator(`button[data-ride-id="${rideId}"]`).first()).toBeVisible();

    await dragRideToCar(page, rideId, carId, 8 * 60);

    const dialog = page.getByRole("dialog").filter({ hasText: he.reservationQuestion.title });
    await expect(dialog).toBeVisible();
    // R23U1: the reservation's note is part of the question
    await expect(dialog).toContainText("(E2E reservation)");
    await dialog.getByRole("button", { name: he.reservationQuestion.remove, exact: true }).click();
    await expect.poll(async () => (await service.from("rides").select("status").eq("id", reservationId).single()).data?.status, { timeout: 15_000 }).toBe("cancelled");
    expect((await service.from("rides").select("car_id").eq("id", rideId).single()).data?.car_id).toBe(carId);
    // a plain move: the board's usual move feedback, no error
    await expect(page.getByText(he.errors.unknown)).toHaveCount(0);
  });

  test("R23B2 / DB3-R: moving onto a reservation where the car is not standing asks both questions; \"חזרה\" changes nothing", async ({ browser }) => {
    const otherCarId = await sharedCarIdByName(service, OTHER_CAR);
    // an earlier car move ("העברת רכב") leaves CAR in Haifa
    const { error: moveError } = await service.from("rides").insert({
      department_id: NEVO_DEPARTMENT_ID, week_start: WEEK, car_id: carId, created_by: PROFILE_IDS.sadran, driver_id: PROFILE_IDS.member2,
      starts_at: winterAt(DAY, "07:00"), ends_at: winterAt(DAY, "07:30"), origin_id: PLACES.home.id, destination_id: PLACES.haifa.id,
      status: "draft", auto_relocation: true, is_pinned: true, pin_reason: "CAR_MOVE",
    });
    if (moveError) throw moveError;
    const rideId = await placedRide(service, PROFILE_IDS.member1, otherCarId, "10:00", "11:00");
    const reservationId = await reserveCar(service, WEEK, carId, DAY, "10:00", "12:00");
    const sadran = await newSignedInPage(browser, SEEDED_USERS.sadran);
    contexts.push(sadran.context);
    const page = sadran.page;
    await openBoard(page);
    await expect(page.locator(`button[data-ride-id="${rideId}"]`).first()).toBeVisible();

    await dragRideToCar(page, rideId, carId, 10 * 60);

    // the board asks about where the car stands first; the server then asks about the reservation
    const chain = page.getByRole("dialog").filter({ hasText: he.sadranBoard.chainBreakTitle });
    await expect(chain).toBeVisible();
    await chain.getByRole("button", { name: he.sadranBoard.chainBreakConfirm, exact: true }).click();
    const question = page.getByRole("dialog").filter({ hasText: he.reservationQuestion.title });
    await expect(question).toBeVisible();
    await question.getByRole("button", { name: he.reservationQuestion.back, exact: true }).click();
    await expect(question).toHaveCount(0);
    // nothing changed: the reservation stands and the ride stays on its car
    expect((await service.from("rides").select("status").eq("id", reservationId).single()).data?.status).not.toBe("cancelled");
    expect((await service.from("rides").select("car_id").eq("id", rideId).single()).data?.car_id).toBe(otherCarId);
  });

  test("R23M1: a plain move to a car that is not standing where the ride starts asks \"לשבץ בכל זאת?\"; yes moves it", async ({ browser }) => {
    const otherCarId = await sharedCarIdByName(service, OTHER_CAR);
    const { error: moveError } = await service.from("rides").insert({
      department_id: NEVO_DEPARTMENT_ID, week_start: WEEK, car_id: carId, created_by: PROFILE_IDS.sadran, driver_id: PROFILE_IDS.member2,
      starts_at: winterAt(DAY, "07:00"), ends_at: winterAt(DAY, "07:30"), origin_id: PLACES.home.id, destination_id: PLACES.haifa.id,
      status: "draft", auto_relocation: true, is_pinned: true, pin_reason: "CAR_MOVE",
    });
    if (moveError) throw moveError;
    const rideId = await placedRide(service, PROFILE_IDS.member1, otherCarId, "10:00", "11:00");
    const sadran = await newSignedInPage(browser, SEEDED_USERS.sadran);
    contexts.push(sadran.context);
    const page = sadran.page;
    await openBoard(page);
    await expect(page.locator(`button[data-ride-id="${rideId}"]`).first()).toBeVisible();

    await dragRideToCar(page, rideId, carId, 10 * 60);
    const chain = page.getByRole("dialog").filter({ hasText: he.sadranBoard.chainBreakTitle });
    await expect(chain).toBeVisible();
    await chain.getByRole("button", { name: he.common.cancel, exact: true }).click();
    await expect(chain).toHaveCount(0);
    expect((await service.from("rides").select("car_id").eq("id", rideId).single()).data?.car_id).toBe(otherCarId);

    await dragRideToCar(page, rideId, carId, 10 * 60);
    await expect(chain).toBeVisible();
    await chain.getByRole("button", { name: he.sadranBoard.chainBreakConfirm, exact: true }).click();
    await expect.poll(async () => (await service.from("rides").select("car_id").eq("id", rideId).single()).data?.car_id, { timeout: 15_000 }).toBe(carId);
  });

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
    // R23B4: the toast says the people were added
    await expect(page.getByText(he.addPassengers.added)).toBeVisible();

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
