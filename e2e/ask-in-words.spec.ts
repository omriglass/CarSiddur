import { readFileSync } from "node:fs";

import { expect, test, type Page } from "@playwright/test";

import { he, tv } from "../src/i18n/he";
import { formatTime } from "../src/lib/time";
import { NEVO_DEPARTMENT_ID, SEEDED_USERS, serviceRoleClient, signIn, submitRequestForm } from "./helpers";
import { PLACES, PROFILE_IDS, dayOfWeek, deleteRequests, dismissGuide, memberOpenWeek, type MemberWeek } from "./request-form";

// REQ item 258 (AI1), UX_FLOWS §3.4b: "+" → "לכתוב במילים" → the draft card → the regular form filled in → sent; the
// conversation records each step. The `ask` edge function is replaced in the browser (CI never calls Google); the
// conversation row it would create is made here, so the real `finish_ask_conversation` runs against it.
test.use({ viewport: { width: 390, height: 844 } });

const member = SEEDED_USERS.member2;
const memberId = PROFILE_IDS.member2;

/** The eval's "every detail" sentence and its expected answer (one source for both sides). */
const ULTIMATE_CASE = (JSON.parse(readFileSync(new URL("../scripts/ai-eval/cases.json", import.meta.url), "utf8")) as { cases: { id: string; text: string }[] })
  .cases.find((c) => c.id === "ultimate-every-detail")!;

const HOUR_FLEX = { leg: "both", early_minutes: 60, late_minutes: 60, all_day: false };

/** Each turn's request body is kept in `turns`; the typed "שעה" comes back as ±1 hour (what the model would say). */
async function mockAsk(page: Page, options: { available: boolean; conversationId?: string; day?: string; extra?: Record<string, unknown>; people?: Record<string, unknown> }, turns: { message?: string; draft?: { ask?: string } }[] = []) {
  await page.route("**/functions/v1/ask", async (route) => {
    const body = route.request().postDataJSON() as { probe?: boolean; message?: string; draft?: { ask?: string } };
    if (body?.probe) return route.fulfill({ json: options.available ? { available: true } : { available: false, code: "ask_not_configured" } });
    turns.push(body);
    return route.fulfill({
      json: {
        conversation_id: options.conversationId, turn_id: null, refs: {}, rides: [], people: options.people ?? {},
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
  const templateIds: string[] = [];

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
    if (templateIds.length) await service.from("request_templates").delete().in("id", templateIds);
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

  test("'leaving at 13' and the details for everyone reach the form's leave-there hour and the ride's description", async ({ page }) => {
    const service = serviceRoleClient();
    await service.from("ask_access").update({ disclaimer_ack_at: new Date().toISOString() }).eq("profile_id", memberId);
    const { data: conversation, error } = await service.from("ask_conversations")
      .insert({ profile_id: memberId, department_id: NEVO_DEPARTMENT_ID }).select("id").single();
    if (error) throw error;
    const day = dayOfWeek(week.weekStart, 2);
    await mockAsk(page, { available: true, conversationId: conversation.id, day, extra: {
      trip_type: "round_trip", return_time: "13:00", return_time_mode: "leave", ride_description: "Meet at the gate",
    } });

    await signIn(page, member);
    await page.goto("/my");
    await page.getByTestId("new-request-button").click();
    await page.getByTestId("ask-choice-ask").click();
    const chat = page.getByTestId("ask-chat-sheet");
    await chat.getByTestId("ask-input").fill("בנימינה ביום שלישי עד 10, יוצאים משם ב־13, תכתוב לכולם שנפגשים בשער");
    await chat.getByTestId("ask-send").click();
    const card = chat.getByTestId("ask-draft-card");
    await expect(card.getByTestId("ask-row-back")).toContainText(tv("requestSentence.recapLeaveThere", { time: "13:00" }));
    await expect(card.getByTestId("ask-row-description")).toContainText("Meet at the gate");
    await chat.getByTestId("ask-to-form").click();

    await expect(page.getByTestId("request-overlay")).toBeVisible();
    await dismissGuide(page);
    await submitRequestForm(page);
    await expect.poll(async () => (await service.from("ask_conversations").select("outcome").eq("id", conversation.id).single()).data?.outcome).toBe("done");
    const { data: done } = await service.from("ask_conversations").select("result_request_id").eq("id", conversation.id).single();
    requestIds.push(done!.result_request_id!);
    const { data: request } = await service.from("requests").select("return_anchor, leave_dest_at, return_at, ride_description").eq("id", done!.result_request_id!).single();
    expect(request).toMatchObject({ return_anchor: "leave", ride_description: "Meet at the gate" });
    expect(formatTime(new Date(request!.leave_dest_at!))).toBe("13:00");
    // the car is back after the drive home, worked out by the form
    expect(new Date(request!.return_at!).getTime()).toBeGreaterThan(new Date(request!.leave_dest_at!).getTime());
  });

  // The point of the chat (owner 2026-12-05): one sentence fills a very complex form. The sentence is the eval case
  // `ultimate-every-detail` (scripts/ai-eval/cases.json — the model's side); the model's answer is faked here as that
  // case's expected result, and every detail must reach the stored request (the app's side). What cannot share a ride
  // with these has its own test: a time window (replaces the hours), several days (no stop hours), keeping the car
  // (a הקפצה), filing for someone else (no "me").
  test("one complex sentence: every detail of a ride reaches the request", async ({ page }) => {
    const service = serviceRoleClient();
    await service.from("ask_access").update({ disclaimer_ack_at: new Date().toISOString() }).eq("profile_id", memberId);
    const { data: conversation, error } = await service.from("ask_conversations")
      .insert({ profile_id: memberId, department_id: NEVO_DEPARTMENT_ID }).select("id").single();
    if (error) throw error;
    const sentence = ULTIMATE_CASE.text;
    const { data: car } = await service.from("cars").select("id, name").eq("department_id", NEVO_DEPARTMENT_ID).eq("name", "יונדאי 1").single();
    const { data: rideType } = await service.from("ride_types").select("id, name_he").eq("department_id", NEVO_DEPARTMENT_ID).eq("name_he", "עבודה").single();
    const day = dayOfWeek(week.weekStart, 0);
    // the eval's "דנה כהן" is a seeded member here (the function would hand the app her id the same way)
    const dana = "דנה כהן";
    const place = (p: { name: string }) => ({ text: p.name, list_name: p.name });
    await mockAsk(page, { available: true, conversationId: conversation.id, day,
      people: { [dana]: { id: PROFILE_IDS.member1, kind: "member" } },
      extra: {
        trip_type: "round_trip", origin: place(PLACES.pardesHanna), destination: place(PLACES.haifa), time: "10:00", time_mode: "arrive_by",
        return_time: "14:00", return_time_mode: "leave", ride_type: rideType!.name_he,
        stops: [
          { leg: "out", ...place(PLACES.zichron), time: "09:00", time_mode: "arrive_by" },
          { leg: "return", ...place(PLACES.binyamina), time: null, time_mode: null },
        ],
        people: [dana], guests: ["רות"], extra_adults: 1, child_seats: 1, boosters: 1,
        riders: [
          { name: dana, leg: "out", board_at: null, alight_at: PLACES.zichron.name },
          { name: "רות", leg: "return", board_at: null, alight_at: PLACES.binyamina.name },
        ],
        needs: ["large_trunk", "tow_hitch"], flex: { leg: "both", early_minutes: 30, late_minutes: 30, all_day: false },
        car: car!.name, repeat_weeks: 1,
        fallback: { kind: "alternative", place: place(PLACES.binyamina), arrive_by: "09:30", pickup_at: "13:00", pickup_place: null },
        ride_description: "נפגשים בשער",
      } });

    await signIn(page, member);
    await page.goto("/my");
    await page.getByTestId("new-request-button").click();
    await page.getByTestId("ask-choice-ask").click();
    const chat = page.getByTestId("ask-chat-sheet");
    await chat.getByTestId("ask-input").fill(sentence);
    await chat.getByTestId("ask-send").click();
    const card = chat.getByTestId("ask-draft-card");
    await expect(card.getByTestId("ask-row-stops")).toContainText(PLACES.zichron.name);
    await expect(card.getByTestId("ask-row-stops")).toContainText(PLACES.binyamina.name);
    await expect(card.getByTestId("ask-row-who")).toContainText(dana);
    await expect(card.getByTestId("ask-row-who")).toContainText("רות");
    await expect(card.getByTestId("ask-row-back")).toContainText(tv("requestSentence.recapLeaveThere", { time: "14:00" }));
    for (const row of ["where", "time", "needs", "flex", "rideType", "car", "repeat", "fallback", "description"]) {
      await expect(card.getByTestId(`ask-row-${row}`)).toBeVisible();
    }
    await chat.getByTestId("ask-to-form").click();

    await expect(page.getByTestId("request-overlay")).toBeVisible();
    await dismissGuide(page);
    await submitRequestForm(page);
    await expect.poll(async () => (await service.from("ask_conversations").select("outcome").eq("id", conversation.id).single()).data?.outcome).toBe("done");
    const { data: done } = await service.from("ask_conversations").select("result_request_id").eq("id", conversation.id).single();
    const requestId = done!.result_request_id!;
    requestIds.push(requestId);

    const { data: request } = await service.from("requests").select("origin_id, destination_id, trip_type, depart_anchor, arrive_by, return_anchor, leave_dest_at, depart_at, return_at, adults, child_seats, boosters, has_luggage, needs_tow_hitch, flex_depart_early, flex_return_late, ride_type_id, preferred_car_id, template_id, fallback, guest_passenger_names, ride_description").eq("id", requestId).single();
    expect(request).toMatchObject({ origin_id: PLACES.pardesHanna.id, destination_id: PLACES.haifa.id, trip_type: "round_trip",
      depart_anchor: "arrive", return_anchor: "leave", child_seats: 1, boosters: 1, has_luggage: true, needs_tow_hitch: true,
      flex_depart_early: "00:30:00", flex_return_late: "00:30:00", ride_type_id: rideType!.id, preferred_car_id: car!.id,
      fallback: "alternative", ride_description: "נפגשים בשער" });
    // me + Dana + Ruth + one unnamed adult
    expect(request!.adults).toBe(4);
    expect(request!.template_id).not.toBeNull();
    templateIds.push(request!.template_id!);
    expect(formatTime(new Date(request!.arrive_by!))).toBe("10:00");
    expect(formatTime(new Date(request!.leave_dest_at!))).toBe("14:00");
    // the car leaves before the hour to be there and is back after the drive home
    expect(new Date(request!.depart_at!).getTime()).toBeLessThan(new Date(request!.arrive_by!).getTime());
    expect(new Date(request!.return_at!).getTime()).toBeGreaterThan(new Date(request!.leave_dest_at!).getTime());
    expect(JSON.stringify(request!.guest_passenger_names)).toContain("רות");

    const { data: companions } = await service.from("request_companions").select("profile_id").eq("request_id", requestId);
    expect(companions?.map((c) => c.profile_id)).toEqual([PROFILE_IDS.member1]);
    const { data: stops } = await service.from("request_stops").select("leg, place_id, fixed_anchor, fixed_at").eq("request_id", requestId).order("leg").order("position");
    expect(stops?.map((st) => ({ ...st, fixed_at: st.fixed_at ? formatTime(new Date(st.fixed_at)) : null }))).toEqual([
      { leg: "out", place_id: PLACES.zichron.id, fixed_anchor: "arrive", fixed_at: "09:00" },
      { leg: "return", place_id: PLACES.binyamina.id, fixed_anchor: null, fixed_at: null },
    ]);
    const { data: riders } = await service.from("request_rider_stops").select("rider_key, leg, rides, alight_place_id").eq("request_id", requestId);
    expect(riders).toEqual(expect.arrayContaining([
      { rider_key: `companion:${PROFILE_IDS.member1}`, leg: "out", rides: true, alight_place_id: PLACES.zichron.id },
      { rider_key: `companion:${PROFILE_IDS.member1}`, leg: "return", rides: false, alight_place_id: null },
      { rider_key: "guest:1", leg: "return", rides: true, alight_place_id: PLACES.binyamina.id },
      { rider_key: "guest:1", leg: "out", rides: false, alight_place_id: null },
    ]));
    expect(riders).toHaveLength(4);
    const { data: planB } = await service.from("request_alternatives").select("drop_place_id, arrive_by, pickup, pickup_at").eq("request_id", requestId).single();
    expect(planB).toMatchObject({ drop_place_id: PLACES.binyamina.id, pickup: true });
    expect(formatTime(new Date(planB!.arrive_by))).toBe("09:30");
    expect(formatTime(new Date(planB!.pickup_at!))).toBe("13:00");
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

  // REQ item 258 (j): the department sends straight from the card — through the regular form, shown only when needed.
  test.describe("sending straight from the card", () => {
    test.beforeAll(async () => {
      await serviceRoleClient().from("department_settings").update({ ask_direct_send: true }).eq("department_id", NEVO_DEPARTMENT_ID);
    });
    test.afterAll(async () => {
      await serviceRoleClient().from("department_settings").update({ ask_direct_send: false }).eq("department_id", NEVO_DEPARTMENT_ID);
    });

    async function openChat(page: Page, conversationId: string, day: string, extra: Record<string, unknown> = {}) {
      const service = serviceRoleClient();
      await service.from("ask_access").update({ disclaimer_ack_at: new Date().toISOString() }).eq("profile_id", memberId);
      await mockAsk(page, { available: true, conversationId, day, extra: { trip_type: "round_trip", return_time: "13:00", flex: HOUR_FLEX, ...extra } });
      await signIn(page, member);
      await page.goto("/my");
      await page.getByTestId("new-request-button").click();
      await page.getByTestId("ask-choice-ask").click();
      const chat = page.getByTestId("ask-chat-sheet");
      await chat.getByTestId("ask-input").fill("בנימינה עד 10, חוזרת ב-13");
      await chat.getByTestId("ask-send").click();
      await expect(chat.getByTestId("ask-draft-card")).toBeVisible();
      return chat;
    }
    async function newConversation() {
      const { data, error } = await serviceRoleClient().from("ask_conversations")
        .insert({ profile_id: memberId, department_id: NEVO_DEPARTMENT_ID }).select("id").single();
      if (error) throw error;
      return data.id;
    }

    test("'שליחה' files the request without showing the form", async ({ page }) => {
      const service = serviceRoleClient();
      const conversationId = await newConversation();
      const chat = await openChat(page, conversationId, dayOfWeek(week.weekStart, 4));
      await expect(chat.getByTestId("ask-to-form")).toHaveText(he.ask.openInForm);
      await chat.getByTestId("ask-send-direct").click();

      await expect.poll(async () => (await service.from("ask_conversations").select("outcome").eq("id", conversationId).single()).data?.outcome).toBe("done");
      await expect(page.getByTestId("request-sentence")).toHaveCount(0);
      const { data: done } = await service.from("ask_conversations").select("result_request_id").eq("id", conversationId).single();
      requestIds.push(done!.result_request_id!);
      const { data: request } = await service.from("requests").select("destination_id, trip_type").eq("id", done!.result_request_id!).single();
      expect(request).toMatchObject({ destination_id: PLACES.binyamina.id, trip_type: "round_trip" });
      await expect(page.getByTestId("request-overlay")).toHaveCount(0);
    });

    test("a missing field opens the form on it and files nothing", async ({ page }) => {
      const service = serviceRoleClient();
      const conversationId = await newConversation();
      const chat = await openChat(page, conversationId, dayOfWeek(week.weekStart, 5), { destination: null });
      await chat.getByTestId("ask-send-direct").click();

      await expect(page.getByTestId("request-overlay")).toBeVisible();
      await expect(page.getByTestId("request-sentence")).toBeVisible();
      await expect(page.getByTestId("ask-auto-sending")).toHaveCount(0);
      const { data } = await service.from("ask_conversations").select("outcome, result_request_id").eq("id", conversationId).single();
      expect(data).toMatchObject({ outcome: "to_form", result_request_id: null });
    });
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
