import { expect, test } from "@playwright/test";

import { he, tv } from "../src/i18n/he";
import { paths } from "../src/app/routes";
import { formatTime } from "../src/lib/time";
import { SEEDED_USERS, serviceRoleClient, signIn, submitRequestForm } from "./helpers";
import { dayOfWeek, dismissGuide, memberOpenWeek } from "./request-form";

// REQ §13.110 / UX_FLOWS §3.4a: the sentence layout of the request form. The seeded accounts use the
// classic form (e2e/global-setup.ts), so this spec flips one member to the sentence layout for its run
// and restores it afterwards (workers: 1, so no other spec sees the flip).
test.use({ viewport: { width: 390, height: 844 } });

async function setClassic(email: string, classic: boolean) {
  const { error } = await serviceRoleClient().from("profiles").update({ classic_request_form: classic }).eq("email", email);
  if (error) throw error;
}

test.describe("request sentence layout", { tag: ["@request-form"] }, () => {
  test.beforeEach(async () => { await setClassic(SEEDED_USERS.member2.email, false); });
  test.afterEach(async () => { await setClassic(SEEDED_USERS.member2.email, true); });

  test("files an arrive-by request and /my shows how it was entered", async ({ page }) => {
    await signIn(page, SEEDED_USERS.member2);
    await page.goto("/requests/new");
    await dismissGuide(page);
    await expect(page.getByTestId("request-overlay")).toBeVisible();

    const sentence = page.getByTestId("request-sentence");
    await expect(sentence).toBeVisible();

    // Destination chip -> sheet: free text is always offered by the combobox.
    await sentence.getByTestId("chip-destination").click();
    await page.getByPlaceholder(he.requestSentence.placeSearch).fill("עפולה");
    await page.getByText(tv("requestSentence.placeFreeText", { text: "עפולה" })).click();
    await expect(sentence.getByTestId("chip-destination")).toContainText("עפולה");

    // Outbound time: "להגיע עד 09:30" with a derived departure line.
    await sentence.getByTestId("chip-out").click();
    const sheet = page.getByRole("dialog");
    await sheet.getByRole("radio", { name: he.requestSentence.anchor.outArrive }).click();
    const timeInput = sheet.getByLabel(he.field.depart);
    await timeInput.fill("09:30");
    await timeInput.blur();
    await expect(sheet.getByTestId("time-estimate-out")).toBeVisible();
    await sheet.getByRole("button", { name: he.requestSentence.sheetDone }).click();
    await expect(sentence.getByTestId("chip-out")).toContainText(he.requestSentence.anchor.outArrive);

    await submitRequestForm(page);
    await expect(page).toHaveURL(/\/my$/);
    await expect(page.getByTestId("request-entered-times").filter({ hasText: tv("requestSentence.enteredArriveBy", { time: "09:30" }) }).first()).toBeVisible();
  });

  test("both hours of each way are kept as given (REQ item 249 a)", async ({ page }) => {
    await signIn(page, SEEDED_USERS.member2);
    await page.goto("/requests/new");
    await dismissGuide(page);
    const sentence = page.getByTestId("request-sentence");
    await expect(sentence).toBeVisible();
    await sentence.getByTestId("chip-destination").click();
    await page.getByPlaceholder(he.requestSentence.placeSearch).fill("טבריה");
    await page.getByText(tv("requestSentence.placeFreeText", { text: "טבריה" })).click();

    // The way there: "לצאת ב־ 08:00" + "וגם" "להגיע עד 09:30".
    await sentence.getByTestId("chip-out").click();
    let sheet = page.getByRole("dialog");
    const depart = sheet.getByLabel(he.field.depart);
    await depart.fill("08:00");
    await depart.blur();
    await sheet.getByTestId("second-hour-add-out").click();
    const secondOut = sheet.getByTestId("second-hour-out");
    await expect(secondOut).toBeVisible();
    const arrive = secondOut.getByLabel(he.requestSentence.anchor.outArrive);
    await arrive.fill("09:30");
    await arrive.blur();
    await expect(sheet.getByTestId("second-hour-drive-out")).toContainText("90");
    await sheet.getByRole("button", { name: he.requestSentence.sheetDone }).click();
    await expect(sentence.getByTestId("chip-out")).toContainText("09:30");

    // The way back: "להיות בבית עד 17:00" + "וגם" "לצאת משם ב־ 15:00".
    await sentence.getByTestId("chip-return").click();
    sheet = page.getByRole("dialog");
    const home = sheet.getByLabel(he.field.return);
    await home.fill("17:00");
    await home.blur();
    await sheet.getByTestId("second-hour-add-return").click();
    const secondBack = sheet.getByTestId("second-hour-return");
    const leave = secondBack.getByLabel(he.requestSentence.anchor.returnLeave);
    await leave.fill("15:00");
    await leave.blur();
    await expect(sheet.getByTestId("second-hour-drive-return")).toContainText("120");
    await sheet.getByRole("button", { name: he.requestSentence.sheetDone }).click();
    await expect(sentence.getByTestId("chip-return")).toContainText("15:00");

    await submitRequestForm(page);
    await expect(page).toHaveURL(/\/my$/);
    const service = serviceRoleClient();
    const me = await service.from("profiles").select("id").eq("email", SEEDED_USERS.member2.email).single();
    if (me.error) throw me.error;
    const { data, error } = await service.from("requests")
      .select("depart_at, arrive_by, depart_anchor, return_at, leave_dest_at, return_anchor")
      .eq("requester_id", me.data.id).eq("destination_text", "טבריה").order("created_at", { ascending: false }).limit(1).single();
    if (error) throw error;
    const hhmm = (iso: string | null) => (iso ? formatTime(new Date(iso)) : null);
    expect({ depart: hhmm(data.depart_at), arrive: hhmm(data.arrive_by), da: data.depart_anchor, home: hhmm(data.return_at), leave: hhmm(data.leave_dest_at), ra: data.return_anchor })
      .toEqual({ depart: "08:00", arrive: "09:30", da: "leave", home: "17:00", leave: "15:00", ra: "arrive" });
    await expect(page.getByTestId("request-entered-times").filter({ hasText: tv("requestSentence.enteredArriveBy", { time: "09:30" }) }).first()).toBeVisible();
  });

  test("a round trip shorter than its drive there and back asks before it is saved (R22B12)", async ({ page }) => {
    await signIn(page, SEEDED_USERS.member2);
    await page.goto("/requests/new");
    await dismissGuide(page);
    const sentence = page.getByTestId("request-sentence");
    await expect(sentence).toBeVisible();
    await sentence.getByTestId("chip-destination").click();
    await page.getByPlaceholder(he.requestSentence.placeSearch).fill("ירושלים");
    await page.getByRole("option").filter({ hasText: "ירושלים" }).first().click();
    // 08:00 out, home by 09:00 - Jerusalem is 100 minutes each way
    await sentence.getByTestId("chip-out").click();
    let sheet = page.getByRole("dialog");
    const depart = sheet.getByLabel(he.field.depart);
    await depart.fill("08:00");
    await depart.blur();
    await sheet.getByRole("button", { name: he.requestSentence.sheetDone }).click();
    await sentence.getByTestId("chip-return").click();
    sheet = page.getByRole("dialog");
    const home = sheet.getByLabel(he.field.return);
    await home.fill("09:00");
    await home.blur();
    await sheet.getByRole("button", { name: he.requestSentence.sheetDone }).click();

    const next = page.getByTestId("stage-next");
    if (await next.isVisible()) await next.click();
    const submit = page.getByRole("button", { name: tv("action.submitRequest", {}), exact: true });
    // another test's request may overlap that day: "keep both" first
    const keepBoth = page.getByRole("dialog", { name: he.request.overlapTitle }).getByRole("button", { name: he.request.overlapKeepBoth });
    const keepBothIfAsked = () => keepBoth.waitFor({ state: "visible", timeout: 2_000 }).then(() => keepBoth.click(), () => undefined);
    await submit.click();
    await keepBothIfAsked();
    const ask = page.getByRole("alertdialog").or(page.getByRole("dialog")).filter({ hasText: he.request.tooShortAskBody });
    await expect(ask).toBeVisible();
    await expect(ask).toContainText(tv("request.tooShortAskTitle", { drive: "3:20" }));
    // "back" saves nothing; "save anyway" saves
    await ask.getByRole("button", { name: he.request.overlapBack }).click();
    await expect(page).not.toHaveURL(/\/my$/);
    await submit.click();
    await keepBothIfAsked();
    await page.getByRole("button", { name: he.request.tooShortAskConfirm }).click();
    await keepBothIfAsked();
    await expect(page).toHaveURL(/\/my$/);
  });

  test("the hours at the route's ends are edited from the stops sheet too (REQ item 249 a)", async ({ page }) => {
    await signIn(page, SEEDED_USERS.member2);
    await page.goto("/requests/new");
    await dismissGuide(page);
    const sentence = page.getByTestId("request-sentence");
    await sentence.getByTestId("chip-destination").click();
    await page.getByPlaceholder(he.requestSentence.placeSearch).fill("חיפה");
    await page.getByRole("option").filter({ hasText: "חיפה" }).first().click();

    // a stop on the way there, so the sheet prices the route and shows the ends' hours
    await page.getByTestId("add-stop").click();
    const stops = page.getByTestId("stops-sheet");
    await stops.getByTestId("add-stop-here").click();
    await stops.getByPlaceholder(he.request.stopPlaceholder).fill("בנימינה");
    await stops.getByRole("option").filter({ hasText: "בנימינה" }).first().click();
    await stops.getByTestId("stop-option-add").first().click();
    await expect(stops.getByTestId("stop-block")).toContainText("בנימינה");

    // SB3 (b): each box sets its own hour only - arrive-by on the destination, then the departure on the home box
    await stops.getByTestId("end-hour-dest").click();
    const editor = stops.getByTestId("stops-end-hours-out");
    const arrive = editor.getByLabel(he.requestSentence.anchor.outArrive);
    await arrive.fill("10:00");
    await arrive.blur();
    await stops.getByRole("button", { name: he.request.stopBackToList }).click();
    await stops.getByTestId("end-hour-start").click();
    const depart = editor.getByLabel(he.requestSentence.anchor.outLeave);
    await depart.fill("08:00");
    await depart.blur();
    await stops.getByRole("button", { name: he.request.stopBackToList }).click();
    await expect(stops.getByTestId("end-hour-dest")).toContainText("10:00");
    await expect(stops.getByTestId("end-hour-start")).toContainText("08:00");

    // the way back from "leave there at"
    await stops.getByTestId("end-hour-back").click();
    await expect(stops.getByTestId("stops-end-hours-return")).toBeVisible();
    await stops.getByRole("button", { name: he.request.stopBackToList }).click();
    await page.keyboard.press("Escape");
    await expect(sentence.getByTestId("chip-out")).toContainText("10:00");
  });

  test("a הקפצה is 'רק הקפצה' / 'רק איסוף' / 'הקפצה ואיסוף'; a pickup swaps the places and files from there home (REQ §13.181)", async ({ page }) => {
    const service = serviceRoleClient();
    const { data: me } = await service.from("profiles").select("id").eq("email", SEEDED_USERS.member2.email).single();
    const startedAt = new Date().toISOString();
    try {
      await signIn(page, SEEDED_USERS.member2);
      await page.goto("/requests/new");
      await dismissGuide(page);
      const sentence = page.getByTestId("request-sentence");
      await sentence.getByTestId("chip-destination").click();
      await page.getByPlaceholder(he.requestSentence.placeSearch).fill("בנימינה עצמאי");
      await page.getByText(tv("requestSentence.placeFreeText", { text: "בנימינה עצמאי" })).click();
      const home = (await sentence.getByTestId("chip-origin").textContent())?.trim() ?? "";

      // the ⇄ swaps the two places, and back
      await sentence.getByTestId("swap-places").click();
      await expect(sentence.getByTestId("chip-origin")).toContainText("בנימינה עצמאי");
      await sentence.getByTestId("swap-places").click();
      await expect(sentence.getByTestId("chip-destination")).toContainText("בנימינה עצמאי");

      // switching a round trip to הקפצה asks in one dialog: "רק איסוף" from a place, at a time
      await sentence.getByTestId("chip-trip").click();
      await page.getByRole("radio", { name: he.request.tripTypeDropOff, exact: true }).click();
      const ask = page.getByTestId("drop-off-switch-dialog");
      await ask.getByTestId("drop-off-switch-mode-pickup").click();
      await ask.getByTestId("drop-off-switch-place").click();
      await page.getByTestId("drop-off-switch-picker").getByRole("textbox").fill("בנימינה עצמאי");
      await page.getByTestId("drop-off-switch-picker").getByText("בנימינה עצמאי").first().click();
      await page.getByRole("button", { name: he.planB.switch.confirm }).click();
      await page.getByRole("button", { name: he.requestSentence.sheetDone }).click();
      await expect(sentence.getByTestId("chip-trip")).toHaveText(he.requestSentence.tripPickupOnly);
      await expect(sentence.getByTestId("chip-origin")).toContainText("בנימינה עצמאי");
      await expect(sentence.getByTestId("chip-destination")).toContainText(home);

      // the trip sheet shows the three kinds; "רק הקפצה" turns the places around, "רק איסוף" back
      await expect(page.getByRole("dialog", { name: he.requestSentence.sheet.trip })).toHaveCount(0);
      await sentence.getByTestId("chip-trip").click();
      await expect(page.getByTestId("drop-off-mode-pickup")).toHaveAttribute("data-state", "on");
      await page.getByTestId("drop-off-mode-drop").click();
      await expect(sentence.getByTestId("chip-destination")).toContainText("בנימינה עצמאי");
      await page.getByTestId("drop-off-mode-pickup").click();
      await page.getByRole("button", { name: he.requestSentence.sheetDone }).click();
      await expect(sentence.getByTestId("chip-trip")).toHaveText(he.requestSentence.tripPickupOnly);
      await expect(sentence.getByTestId("chip-origin")).toContainText("בנימינה עצמאי");
      await expect(sentence.getByTestId("chip-destination")).toContainText(home);
      await expect(sentence.getByTestId("chip-out")).toContainText(he.requestSentence.anchor.pickupAt);

      await submitRequestForm(page);
      await expect(page).toHaveURL(/\/my$/);
      await expect.poll(async () => (await service.from("requests").select("trip_type, origin_text, return_at")
        .eq("requester_id", me!.id).gte("created_at", startedAt)).data)
        .toEqual([{ trip_type: "drop_off", origin_text: "בנימינה עצמאי", return_at: null }]);
    } finally {
      await service.from("requests").delete().eq("requester_id", me!.id).gte("created_at", startedAt).eq("origin_text", "בנימינה עצמאי");
    }
  });

  test("the who chip starts the sentence; stage 2 holds the modifiers and the recap goes back", async ({ page }) => {
    await signIn(page, SEEDED_USERS.member2);
    await page.goto("/requests/new");
    await dismissGuide(page);
    const sentence = page.getByTestId("request-sentence");
    await expect(sentence.getByTestId("chip-who")).toHaveText(he.requestSentence.me);

    // Stage 1 has no submit; "המשך" without a destination reopens the destination sheet.
    await expect(page.getByRole("button", { name: he.action.submitRequest })).toHaveCount(0);
    await page.getByTestId("stage-next").click();
    await expect(page.getByPlaceholder(he.requestSentence.placeSearch)).toBeVisible();
    await page.getByPlaceholder(he.requestSentence.placeSearch).fill("עפולה");
    await page.getByText(tv("requestSentence.placeFreeText", { text: "עפולה" })).click();

    // Who sheet: a guest joins, the verb turns plural.
    await sentence.getByTestId("chip-who").click();
    await page.getByTestId("who-add-guest").click();
    await page.getByLabel(he.requestSentence.whoGuestPlaceholder).fill("נועה");
    await page.getByRole("button", { name: he.requestSentence.whoGuestAdd }).click();
    await page.getByRole("button", { name: he.requestSentence.sheetDone }).click();
    await expect(sentence.getByTestId("chip-who")).toContainText("נועה");
    await expect(sentence).toContainText(he.requestSentence.needsPlural);

    await page.getByTestId("stage-next").click();
    await expect(page.getByTestId("stage-two")).toBeVisible();
    await page.getByTestId("car-choice-luggage").click();
    await page.getByTestId("stage-recap").click();
    await expect(sentence).toBeVisible();
    await submitRequestForm(page);
    await expect(page).toHaveURL(/\/my$/);
  });

  test("the profile switch brings the classic form back", async ({ page }) => {
    await signIn(page, SEEDED_USERS.member2);
    await page.goto("/requests/new");
    await dismissGuide(page);
    await expect(page.getByTestId("request-sentence")).toBeVisible();

    await page.goto(paths.profile("prefs"));
    await page.getByLabel(he.profileExtra.classicRequestFormLabel).click();
    await expect(page.getByLabel(he.profileExtra.classicRequestFormLabel)).toBeChecked();

    await page.goto("/requests/new");
    await expect(page.getByTestId("request-sentence")).toHaveCount(0);
    await expect(page.getByRole("combobox").filter({ hasText: he.field.destination })).toBeVisible();
  });

  // ND1 (REQ item 254, owner 2026-11-18): a member who does not drive starts a new request on the הקפצה dialog, with the
  // form's hours ("עד" = start, pickup = end); ✕ leaves the regular form.
  test("a non-driver's new request opens on the הקפצה dialog; ✕ returns to the form", async ({ page }) => {
    const service = serviceRoleClient();
    const week = await memberOpenWeek();
    await service.from("profiles").update({ does_not_drive: true }).eq("email", SEEDED_USERS.member2.email);
    try {
      await signIn(page, SEEDED_USERS.member2);
      const day = dayOfWeek(week.weekStart, 2);
      await page.goto(`${paths.requests.new()}?week=${week.weekStart}&day=${day}`);
      const ask = page.getByTestId("drop-off-switch-dialog");
      await expect(ask).toBeVisible();
      await expect(page.getByRole("dialog").getByRole("heading", { name: he.request.tripTypeDropOff, exact: true })).toBeVisible();
      await expect(ask.getByTestId("drop-off-switch-mode-both")).toHaveAttribute("data-state", "on");
      await expect(ask.getByLabel(he.planB.switch.untilTime)).toHaveValue("08:00");
      await ask.getByTestId("drop-off-switch-place").click();
      await page.getByTestId("drop-off-switch-picker").getByRole("textbox").fill("עפולה");
      await page.getByTestId("drop-off-switch-picker").getByText("עפולה").first().click();
      await page.getByRole("button", { name: he.requestSentence.sheetDone, exact: true }).click();
      const sentence = page.getByTestId("request-sentence");
      await expect(ask).toHaveCount(0);
      await expect(sentence.getByTestId("chip-destination")).toContainText("עפולה");
      await expect(sentence.getByTestId("chip-trip")).toHaveText(he.requestSentence.tripDropOffPickup);

      // ✕ closes it and leaves the regular form
      await page.goto(`${paths.requests.new()}?week=${week.weekStart}&day=${day}`);
      await expect(ask).toBeVisible();
      await page.keyboard.press("Escape");
      await expect(ask).toHaveCount(0);
      await expect(page.getByTestId("request-sentence")).toBeVisible();
    } finally {
      await service.from("profiles").update({ does_not_drive: false }).eq("email", SEEDED_USERS.member2.email);
      await week.cleanup();
    }
  });
});
