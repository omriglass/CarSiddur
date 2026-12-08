import { expect, test } from "@playwright/test";

import { he } from "../src/i18n/he";
import { NEVO_DEPARTMENT_ID, newSignedInPage, SEEDED_USERS, serviceRoleClient } from "./helpers";

/**
 * `/admin/ask` (REQ item 258 f): the admin reads the chat's turns of the last month, problems first, opens a
 * conversation, and adds a turn to the evaluation set field by field (prefilled from what the model understood).
 */
test.describe("admin review of the chat's turns", { tag: ["@admin", "@ask-in-words"] }, () => {
  test("a 👎 turn is listed, its conversation opens, and it joins the evaluation set with a corrected field", async ({ browser }) => {
    const service = serviceRoleClient();
    const stamp = Date.now();
    const first = `לחיפה מחר ${stamp}`;
    const second = `בעשר ${stamp}`;
    const { data: member } = await service.from("profiles").select("id").eq("email", SEEDED_USERS.member1.email).single();
    if (!member) throw new Error("member1 not seeded");
    const { data: conv, error: convError } = await service.from("ask_conversations")
      .insert({ profile_id: member.id, department_id: NEVO_DEPARTMENT_ID, outcome: "closed", context: { now: "x" } }).select("id").single();
    if (convError || !conv) throw convError ?? new Error("no conversation");
    const draft = { intent: "new_request", date: "2026-12-09", time: "11:00", time_mode: "depart",
      destination: { text: "חיפה", list_name: "חיפה" }, target_ride: null, ride_choices: [], flags: [] };
    const { data: turns, error: turnsError } = await service.from("ask_turns").insert([
      { conversation_id: conv.id, profile_id: member.id, department_id: NEVO_DEPARTMENT_ID, position: 1, user_text: first,
        draft: { ...draft, time: null }, prompt_version: "e2e", model: "e2e-model", thumbs_down: false },
      { conversation_id: conv.id, profile_id: member.id, department_id: NEVO_DEPARTMENT_ID, position: 2, user_text: second,
        draft, prompt_version: "e2e", model: "e2e-model", thumbs_down: true },
    ]).select("id, position");
    if (turnsError || !turns) {
      await service.from("ask_conversations").delete().eq("id", conv.id);
      throw turnsError ?? new Error("no turns");
    }
    const secondId = turns.find((t) => t.position === 2)!.id;

    const admin = await newSignedInPage(browser, SEEDED_USERS.admin);
    try {
      const page = admin.page;
      await page.goto("/admin/ask");
      await expect(page.getByRole("heading", { name: he.adminAsk.title })).toBeVisible();
      await page.getByRole("button", { name: he.adminAsk.filter.thumbs, exact: true }).click();
      const row = page.getByTestId("ask-review-turn").filter({ hasText: second });
      await expect(row).toHaveCount(1);
      await expect(row).toContainText(he.adminAsk.filter.abandoned);
      await expect(row).toContainText("11:00");
      await expect(page.getByTestId("ask-review-turn").filter({ hasText: first })).toHaveCount(0);

      await row.getByRole("button", { name: he.adminAsk.openConversation }).click();
      await expect(row.getByTestId("ask-review-conversation")).toContainText(first);

      await row.getByRole("button", { name: he.adminAsk.addToSet }).click();
      const dialog = page.getByRole("dialog");
      await expect(dialog.getByLabel("intent")).toHaveValue("new_request");
      await expect(dialog.getByLabel("destination")).toHaveValue("חיפה");
      await dialog.getByLabel("time", { exact: true }).fill("10:00");
      await dialog.getByRole("button", { name: he.adminAsk.addToSet }).click();
      await expect(page.getByText(he.adminAsk.added)).toBeVisible();
      await expect(row).toContainText(he.adminAsk.inSet);

      const { data: saved } = await service.from("ask_turns").select("eval_expect").eq("id", secondId).single();
      expect(saved?.eval_expect).toEqual({ intent: "new_request", date: "2026-12-09", time: "10:00", time_mode: "depart", destination: "חיפה" });
    } finally {
      await admin.context.close().catch(() => undefined);
      await service.from("ask_conversations").delete().eq("id", conv.id);
    }
  });
});
