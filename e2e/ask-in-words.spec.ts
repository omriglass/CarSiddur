import { expect, test, type Page } from "@playwright/test";

import { he, tv } from "../src/i18n/he";
import { NEVO_DEPARTMENT_ID, SEEDED_USERS, serviceRoleClient, signIn, submitRequestForm } from "./helpers";
import { PLACES, PROFILE_IDS, dayOfWeek, deleteRequests, dismissGuide, memberOpenWeek, type MemberWeek } from "./request-form";

// REQ item 258 (AI1), UX_FLOWS §3.4b: "+" → "לכתוב במילים" → the draft card → the regular form filled in → sent; the
// conversation records each step. The `ask` edge function is replaced in the browser (CI never calls Google); the
// conversation row it would create is made here, so the real `finish_ask_conversation` runs against it.
test.use({ viewport: { width: 390, height: 844 } });

const member = SEEDED_USERS.member2;
const memberId = PROFILE_IDS.member2;

const HOUR_FLEX = { leg: "both", early_minutes: 60, late_minutes: 60, all_day: false };

/** Each turn's request body is kept in `turns`; the typed "שעה" comes back as ±1 hour (what the model would say). */
async function mockAsk(page: Page, options: { available: boolean; conversationId?: string; day?: string; extra?: Record<string, unknown> }, turns: { message?: string; draft?: { ask?: string } }[] = []) {
  await page.route("**/functions/v1/ask", async (route) => {
    const body = route.request().postDataJSON() as { probe?: boolean; message?: string; draft?: { ask?: string } };
    if (body?.probe) return route.fulfill({ json: options.available ? { available: true } : { available: false, code: "ask_not_configured" } });
    turns.push(body);
    return route.fulfill({
      json: {
        conversation_id: options.conversationId, turn_id: null, refs: {}, rides: [], people: {},
        draft: {
          intent: "new_request", date: options.day, time_mode: "arrive_by", time: "10:00", return_time: null, trip_type: null,
          destination: { text: "בנימינה", list_name: PLACES.binyamina.name }, origin: null, stops: [], people: [], remove_people: [],
          extra_adults: null, needs: [], ask: null, target_ride: null, ride_choices: [], flags: [],
          flex: body.message === "שעה" ? HOUR_FLEX : null, window: null,
          ...options.extra,
        },
      },
    });
  });
}

test.describe("ask in words", { tag: ["@ask-in-words", "@request-form"] }, () => {
  let week: MemberWeek;
  const requestIds: string[] = [];

  test.beforeAll(async () => {
    const service = serviceRoleClient();
    week = await memberOpenWeek();
    await service.from("profiles").update({ classic_request_form: false }).eq("email", member.email);
    await service.from("ask_access").delete().eq("profile_id", memberId);
    const { error } = await service.from("ask_access").insert({ profile_id: memberId, granted_by: PROFILE_IDS.admin });
    if (error) throw error;
  });
  test.afterAll(async () => {
    const service = serviceRoleClient();
    await service.from("ask_conversations").delete().eq("profile_id", memberId);
    await service.from("ask_access").delete().eq("profile_id", memberId);
    await service.from("profiles").update({ classic_request_form: true }).eq("email", member.email);
    await deleteRequests(service, requestIds);
    await week.cleanup();
  });

  test("the draft card fills the regular form, and the conversation records what was sent", async ({ page }) => {
    const service = serviceRoleClient();
    const { data: conversation, error } = await service.from("ask_conversations")
      .insert({ profile_id: memberId, department_id: NEVO_DEPARTMENT_ID }).select("id").single();
    if (error) throw error;
    const day = dayOfWeek(week.weekStart, 1);
    const turns: { message?: string; draft?: { ask?: string } }[] = [];
    await mockAsk(page, { available: true, conversationId: conversation.id, day }, turns);

    await signIn(page, member);
    await page.goto("/my");
    await page.getByTestId("new-request-button").click();
    await expect(page.getByTestId("ask-or-form-sheet")).toBeVisible();
    await page.getByTestId("ask-choice-ask").click();

    // First open: the disclaimer, remembered on the server.
    await expect(page.getByTestId("ask-disclaimer")).toBeVisible();
    await page.getByRole("button", { name: he.ask.disclaimerOk }).click();
    await expect.poll(async () => (await service.from("ask_access").select("disclaimer_ack_at").eq("profile_id", memberId).single()).data?.disclaimer_ack_at).not.toBeNull();

    const chat = page.getByTestId("ask-chat-sheet");
    await chat.getByTestId("ask-input").fill("בנימינה ביום שני עד 10");
    await chat.getByTestId("ask-send").click();
    const card = chat.getByTestId("ask-draft-card");
    await expect(card.getByTestId("ask-row-time")).toContainText("להגיע עד 10:00");
    // No "when are you back?" (owner 2026-11-20): an estimated return, marked as such.
    await expect(card.getByTestId("ask-row-back")).toContainText(he.ask.backAssumed.replace("{{time}}", "").trim());
    // The week is still open (the request waits for the Sadran): asked once how flexible, chips or words.
    await expect(chat.getByTestId("ask-question")).toHaveText(he.ask.question.what_flex);
    await expect(chat.getByTestId("ask-input")).toHaveAttribute("placeholder", he.ask.placeholderFlex);
    await expect(chat.getByTestId("ask-flex-chips")).toBeVisible();
    // Answered in words: the model is told the question was about flexibility; asked once only.
    await chat.getByTestId("ask-input").fill("שעה");
    await chat.getByTestId("ask-send").click();
    await expect.poll(() => turns.length).toBe(2);
    expect(turns[1]).toMatchObject({ message: "שעה", draft: { ask: "what_flex" } });
    const latest = chat.getByTestId("ask-draft-card").last();
    await expect(latest.getByTestId("ask-row-flex")).toContainText(tv("requestSentence.flexBrief", { amount: he.requestSentence.flexChip["60"] }));
    await expect(chat.getByTestId("ask-question")).toHaveCount(1); // the first card's, not asked again
    await expect(chat.getByTestId("ask-flex-chips")).toHaveCount(0);

    // "רק הלוך" is the app's own chip: the draft changes here, no new turn.
    await chat.getByRole("button", { name: he.ask.oneWayOnly }).click();
    await expect(latest.getByTestId("ask-row-back")).toHaveCount(0);
    await chat.getByTestId("ask-to-form").click();

    await expect(page.getByTestId("request-overlay")).toBeVisible();
    await dismissGuide(page);
    await expect(page.getByTestId("ask-prefill-line")).toContainText("בנימינה");
    const sentence = page.getByTestId("request-sentence");
    await expect(sentence.getByTestId("chip-destination")).toContainText(PLACES.binyamina.name);
    await expect.poll(async () => (await service.from("ask_conversations").select("outcome").eq("id", conversation.id).single()).data?.outcome).toBe("to_form");

    await submitRequestForm(page);
    await expect.poll(async () => (await service.from("ask_conversations").select("outcome, result_request_id").eq("id", conversation.id).single()).data?.outcome).toBe("done");
    const { data: done } = await service.from("ask_conversations").select("result_request_id, sent").eq("id", conversation.id).single();
    expect(done?.result_request_id).toBeTruthy();
    requestIds.push(done!.result_request_id!);
    expect(JSON.stringify(done?.sent)).not.toContain("notes");
    const { data: request } = await service.from("requests").select("destination_id, trip_type, flex_depart_early, flex_depart_late").eq("id", done!.result_request_id!).single();
    expect(request).toMatchObject({ destination_id: PLACES.binyamina.id, trip_type: "one_way", flex_depart_early: "01:00:00", flex_depart_late: "01:00:00" });
  });

  test("the rest of the form: ride type, unnamed child seat, a guest and 'אסתדר' reach the form and the request", async ({ page }) => {
    const service = serviceRoleClient();
    await service.from("ask_access").update({ disclaimer_ack_at: new Date().toISOString() }).eq("profile_id", memberId);
    const { data: conversation, error } = await service.from("ask_conversations")
      .insert({ profile_id: memberId, department_id: NEVO_DEPARTMENT_ID }).select("id").single();
    if (error) throw error;
    const { data: rideType } = await service.from("ride_types").select("id, name_he").eq("department_id", NEVO_DEPARTMENT_ID).eq("is_active", true).order("sort_order").limit(1).single();
    const day = dayOfWeek(week.weekStart, 2);
    await mockAsk(page, { available: true, conversationId: conversation.id, day, extra: {
      trip_type: "round_trip", return_time: "13:00", ride_type: rideType!.name_he, child_seats: 1, guests: ["Ruth"],
      fallback: { kind: "manage", place: null, arrive_by: null, pickup_at: null, pickup_place: null },
    } });

    await signIn(page, member);
    await page.goto("/my");
    await page.getByTestId("new-request-button").click();
    await page.getByTestId("ask-choice-ask").click();
    const chat = page.getByTestId("ask-chat-sheet");
    await chat.getByTestId("ask-input").fill("בנימינה ביום שלישי עד 10 עם רות ותינוק");
    await chat.getByTestId("ask-send").click();
    const card = chat.getByTestId("ask-draft-card");
    await expect(card.getByTestId("ask-row-rideType")).toContainText(rideType!.name_he);
    await expect(card.getByTestId("ask-row-fallback")).toContainText(he.ask.row.fallback);
    await expect(card.getByTestId("ask-row-who")).toContainText("Ruth");
    await chat.getByTestId("ask-to-form").click();

    await expect(page.getByTestId("request-overlay")).toBeVisible();
    await dismissGuide(page);
    await submitRequestForm(page);
    await expect.poll(async () => (await service.from("ask_conversations").select("outcome").eq("id", conversation.id).single()).data?.outcome).toBe("done");
    const { data: done } = await service.from("ask_conversations").select("result_request_id").eq("id", conversation.id).single();
    requestIds.push(done!.result_request_id!);
    const { data: request } = await service.from("requests").select("ride_type_id, child_seats, guest_passenger_names, fallback").eq("id", done!.result_request_id!).single();
    expect(request).toMatchObject({ ride_type_id: rideType!.id, child_seats: 1, fallback: "manage" });
    expect(JSON.stringify(request?.guest_passenger_names)).toContain("Ruth");
  });

  test("a name that fits two members asks which one; a name that fits one is completed — both reach the request", async ({ page }) => {
    const service = serviceRoleClient();
    await service.from("ask_access").update({ disclaimer_ack_at: new Date().toISOString() }).eq("profile_id", memberId);
    const { data: conversation, error } = await service.from("ask_conversations")
      .insert({ profile_id: memberId, department_id: NEVO_DEPARTMENT_ID }).select("id").single();
    if (error) throw error;
    const { data: profiles } = await service.from("profiles").select("id, full_name").in("id", [PROFILE_IDS.admin, PROFILE_IDS.sadran, PROFILE_IDS.member1]);
    const nameOf = (id: string) => profiles!.find((p) => p.id === id)!.full_name;
    // the seeded admin and Sadran share their last word ("… נבו"); member1's first word is theirs alone
    const shared = nameOf(PROFILE_IDS.admin).split(" ").at(-1)!;
    expect(nameOf(PROFILE_IDS.sadran).split(" ")).toContain(shared);
    const single = nameOf(PROFILE_IDS.member1).split(" ")[0]!;
    // the model knew neither (people: {}) and wrote the names as typed
    await mockAsk(page, { available: true, conversationId: conversation.id, day: dayOfWeek(week.weekStart, 3),
      extra: { trip_type: "round_trip", return_time: "13:00", people: [shared, single] } });

    await signIn(page, member);
    await page.goto("/my");
    await page.getByTestId("new-request-button").click();
    await page.getByTestId("ask-choice-ask").click();
    const chat = page.getByTestId("ask-chat-sheet");
    await chat.getByTestId("ask-input").fill(`בנימינה עם ${shared} ו${single}`);
    await chat.getByTestId("ask-send").click();
    await expect(chat.getByTestId("ask-question")).toHaveText(tv("ask.whichPerson", { name: shared }));
    const chips = chat.getByTestId("ask-person-chips").getByRole("button");
    await expect(chips).toHaveCount(2);
    await chips.filter({ hasText: nameOf(PROFILE_IDS.admin) }).click();
    const who = chat.getByTestId("ask-draft-card").getByTestId("ask-row-who");
    await expect(who).toContainText(nameOf(PROFILE_IDS.admin));
    await expect(who).toContainText(nameOf(PROFILE_IDS.member1));
    await expect(chat.getByTestId("ask-person-chips")).toHaveCount(0);
    await chat.getByTestId("ask-to-form").click();

    await expect(page.getByTestId("request-overlay")).toBeVisible();
    await dismissGuide(page);
    await submitRequestForm(page);
    await expect.poll(async () => (await service.from("ask_conversations").select("outcome").eq("id", conversation.id).single()).data?.outcome).toBe("done");
    const { data: done } = await service.from("ask_conversations").select("result_request_id").eq("id", conversation.id).single();
    requestIds.push(done!.result_request_id!);
    const { data: companions } = await service.from("request_companions").select("profile_id").eq("request_id", done!.result_request_id!);
    expect((companions ?? []).map((c) => c.profile_id).sort()).toEqual([PROFILE_IDS.admin, PROFILE_IDS.member1].sort());
  });

  test("a flexibility chip sets the card's flexibility without a new turn", async ({ page }) => {
    const service = serviceRoleClient();
    const { data: conversation, error } = await service.from("ask_conversations")
      .insert({ profile_id: memberId, department_id: NEVO_DEPARTMENT_ID }).select("id").single();
    if (error) throw error;
    await service.from("ask_access").update({ disclaimer_ack_at: new Date().toISOString() }).eq("profile_id", memberId);
    const turns: { message?: string }[] = [];
    await mockAsk(page, { available: true, conversationId: conversation.id, day: dayOfWeek(week.weekStart, 2) }, turns);
    await signIn(page, member);
    await page.goto("/my");
    await page.getByTestId("ask-chat-button").click();
    const chat = page.getByTestId("ask-chat-sheet");
    await chat.getByTestId("ask-input").fill("to Binyamina on Tuesday by 10");
    await chat.getByTestId("ask-send").click();
    await chat.getByTestId("ask-flex-chips").getByRole("button", { name: he.ask.flexChips.half }).click();
    await expect(chat.getByTestId("ask-row-flex")).toContainText(tv("requestSentence.flexBrief", { amount: he.requestSentence.flexChip["30"] }));
    await expect(chat.getByTestId("ask-question")).toHaveCount(0);
    expect(turns).toHaveLength(1);
  });

  test("without a working key the option is greyed out before anything is typed", async ({ page }) => {
    await mockAsk(page, { available: false });
    await signIn(page, member);
    await page.goto("/my");
    await page.getByTestId("new-request-button").click();
    const ask = page.getByTestId("ask-choice-ask");
    await expect(ask).toBeDisabled();
    await expect(page.getByTestId("ask-choice-ask-sub")).toHaveText(he.ask.unavailable);
    await page.getByTestId("ask-choice-form").click();
    await expect(page.getByTestId("request-overlay")).toBeVisible();
  });
});
