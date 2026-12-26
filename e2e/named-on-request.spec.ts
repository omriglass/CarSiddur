import { expect, test } from "@playwright/test";

import { paths } from "../src/app/routes";
import { he, tv } from "../src/i18n/he";
import { NEVO_DEPARTMENT_ID, newSignedInPage, SEEDED_USERS, serviceRoleClient } from "./helpers";
import { chooseDestination, dayOfWeek, insertRequest, PLACES, PROFILE_IDS, removeWeek, setClassicForm } from "./request-form";

// REQ items 296-297 (production 2026-12-23): member1 names member2 on a request; no other tie between them. member2 filing
// for the same hours is asked first; when member1 cancels (the day is not published) member2 is told.
const WEEK = "2041-02-24"; // its own week: a published fixture week can never be deleted (immutable versions)

test.use({ viewport: { width: 390, height: 844 }, actionTimeout: 15_000 });

test("someone named on a request is asked before filing the same hours, and told when it is cancelled (REQ items 296-297)", { tag: ["@my-week", "@request-form", "@notifications"] }, async ({ browser }, testInfo) => {
  const service = serviceRoleClient();
  const member1 = SEEDED_USERS.member1.fullName;
  const day = dayOfWeek(WEEK, 2);
  const reset = async () => {
    await service.from("notifications").delete().eq("recipient_id", PROFILE_IDS.member2).eq("week_start", WEEK);
    await removeWeek(service, WEEK);
  };
  await reset();
  const { error: weekError } = await service.from("weeks").insert({
    department_id: NEVO_DEPARTMENT_ID, week_start: WEEK, phase: "open",
    open_at: "2000-01-01T00:00:00Z", close_at: "2090-01-01T00:00:00Z", publish_at: "2090-01-02T00:00:00Z",
  });
  if (weekError) throw weekError;
  await setClassicForm(SEEDED_USERS.member2.email, false);
  const contexts: { close: () => Promise<void> }[] = [];
  try {
    const requestId = await insertRequest(service, day, {
      week: WEEK, requester: PROFILE_IDS.member1, depart: "06:00", return: "23:00", destinationId: PLACES.haifa.id, extra: { adults: 2 },
    });
    const { error } = await service.from("request_companions").insert({ request_id: requestId, profile_id: PROFILE_IDS.member2 });
    if (error) throw error;

    const rider = await newSignedInPage(browser, SEEDED_USERS.member2);
    contexts.push(rider.context);
    const page = rider.page;
    await page.goto(paths.requests.new({ week: WEEK, day }));
    await chooseDestination(page, PLACES.haifa.name);
    await page.getByTestId("stage-next").click();
    await page.getByTestId("stage-two").waitFor({ state: "visible" });
    await page.getByRole("button", { name: he.action.submitRequest, exact: true }).click();
    const dialog = page.getByRole("dialog", { name: he.request.overlapNamedTitle });
    await expect(dialog).toContainText(tv("request.overlapNamedBody", { name: member1 }));
    await expect(dialog.getByTestId("overlap-other")).toContainText(PLACES.haifa.name);
    await expect(dialog.getByRole("button", { name: he.request.overlapCancelOther })).toHaveCount(0);
    await page.screenshot({ path: testInfo.outputPath("named-warning.png") });
    await dialog.getByRole("button", { name: he.request.overlapBack }).click();
    await expect(dialog).toHaveCount(0);
    const { count } = await service.from("requests").select("id", { count: "exact", head: true }).eq("week_start", WEEK).eq("requester_id", PROFILE_IDS.member2);
    expect(count).toBe(0);

    const owner = await newSignedInPage(browser, SEEDED_USERS.member1);
    contexts.push(owner.context);
    await owner.page.goto(paths.my());
    await owner.page.locator(`[data-request-id="${requestId}"]`).getByRole("button", { name: he.requestsList.cancel }).click();
    await owner.page.getByRole("dialog").getByRole("button", { name: he.requestsList.withdraw }).click();
    await expect.poll(async () => (await service.from("requests").select("status").eq("id", requestId).single()).data?.status).toBe("withdrawn");

    await page.goto(paths.inbox());
    await expect(page.getByText(`${member1} ביטל/ה בקשה שהיית נוסע/ת בה`)).toBeVisible();
    await page.screenshot({ path: testInfo.outputPath("cancel-notice.png") });
  } finally {
    for (const context of contexts) await context.close().catch(() => undefined);
    await setClassicForm(SEEDED_USERS.member2.email, true);
    await reset();
  }
});
