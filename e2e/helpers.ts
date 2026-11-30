import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { expect, type Browser, type BrowserContext, type Locator, type Page } from "@playwright/test";
import { t } from "../src/i18n/he";

// Stage 3 hardening (docs/UX_FLOWS.md §16 item 5): shared e2e utilities so
// each spec doesn't reinvent sign-in / service-role plumbing. Local-only
// Supabase stack (ARCHITECTURE.md §14) — the service-role key here is the
// fixed demo key `npx supabase status` always prints for a project using the
// default local `config.toml` JWT secret (same fallback `e2e/auth.spec.ts`
// already relies on), never a real secret and never used against a hosted
// project. Prefer the env var when set (`npx supabase status -o env` at
// runtime); nothing here is committed.
const __dirname = path.dirname(fileURLToPath(import.meta.url));

export const SUPABASE_URL = process.env.VITE_SUPABASE_URL ?? "http://127.0.0.1:54321";
export const SUPABASE_ANON_KEY =
  process.env.VITE_SUPABASE_ANON_KEY ??
  "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZS1kZW1vIiwicm9sZSI6ImFub24iLCJleHAiOjE5ODM4MTI5OTZ9.CRXP1A7WOeoJeXxjNni43kdQwgnWNReilDMblYTn_I0";
export const SUPABASE_SERVICE_ROLE_KEY =
  process.env.SUPABASE_SERVICE_ROLE_KEY ??
  "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZS1kZW1vIiwicm9sZSI6InNlcnZpY2Vfcm9sZSIsImV4cCI6MTk4MzgxMjk5Nn0.EGIM96RAZx35lJzdJsyH-qQwv8Hdp7fsn3W0YpN81IU";

/** The four demo accounts `supabase/seed.sql` creates (email/password auth, local only). */
export const SEEDED_USERS = {
  admin: { email: "admin@nevo.local", password: "nevo-demo-1234", fullName: "אדמין נבו" },
  sadran: { email: "sadran@nevo.local", password: "nevo-demo-1234", fullName: "סדרן נבו" },
  member1: { email: "member1@nevo.local", password: "nevo-demo-1234", fullName: "חבר ראשון" },
  member2: { email: "member2@nevo.local", password: "nevo-demo-1234", fullName: "חברה שנייה" },
} as const;

export const NEVO_DEPARTMENT_ID = "00000000-0000-0000-0000-000000000001";

/**
 * `/` and a fresh sign-in open the *last opened main page*, siddur by default (REQ §13.87).
 * Specs were written against Home, so pin the remembered page to `/my` before signing in;
 * `auth.spec.ts` covers the default and the "last opened" behaviour explicitly.
 */
/**
 * Submits the request form. REQ §13.101 g: a request overlapping one of the member's own rides or
 * requests opens "cancel the other one / keep both / back" — seeded members already have requests,
 * so this answers "keep both" whenever that dialog appears (it opens synchronously on submit).
 */
export async function submitRequestForm(page: Page): Promise<void> {
  // Sentence layout (UX_FLOWS §3.4a): a weekly request has two stages; "המשך" opens the second.
  const next = page.getByTestId("stage-next");
  if (await next.isVisible()) {
    await next.click();
    await page.getByTestId("stage-two").waitFor({ state: "visible" });
  }
  await page.getByRole("button", { name: t("action.submitRequest"), exact: true }).click();
  const keepBoth = page.getByRole("dialog", { name: t("request.overlapTitle") }).getByRole("button", { name: t("request.overlapKeepBoth") });
  await keepBoth.waitFor({ state: "visible", timeout: 2_000 }).then(() => keepBoth.click(), () => undefined);
}

export async function primeLanding(page: Page, main: "/my" | "/siddur" = "/my"): Promise<void> {
  await page.addInitScript((value) => {
    try { window.localStorage.setItem("landing.lastMain", value); } catch { /* ignore */ }
  }, main);
}

/** Same sign-in steps every spec's own inline `signIn()` already used (dev email/password form). */
export async function signIn(page: Page, user: { email: string; password: string }): Promise<void> {
  await primeLanding(page);
  await page.goto("/login");
  await page.getByLabel("אימייל").fill(user.email);
  await page.getByLabel("סיסמה").fill(user.password);
  await page.getByRole("button", { name: "התחברות", exact: true }).click();
  await expect(page).toHaveURL(/\/my$/);
}

/**
 * A fresh, independent browser context signed in as `user` — the robust way for a spec to
 * switch identity mid-test (a real multi-user flow, e.g. Sadran sends, a member answers).
 * `LoginPage.tsx` redirects straight to `/my` (or wherever `location.state.from` says)
 * whenever a session already exists, so reusing one `page` across two `signIn()` calls for
 * different users is unreliable — signing out first still leaves a `location.state.from`
 * from the just-abandoned route around to redirect back to post-login (Stage 3 hardening bug
 * found while writing e2e/proposal.spec.ts / e2e/freed-slot.spec.ts). Separate contexts also
 * more accurately model reality: two different people are two different sessions/devices.
 * Caller is responsible for `context.close()` (e.g. in a `finally` block).
 */
export async function newSignedInPage(
  browser: Browser,
  user: { email: string; password: string },
): Promise<{ context: BrowserContext; page: Page }> {
  const context = await browser.newContext();
  const page = await context.newPage();
  await signIn(page, user);
  return { context, page };
}

/**
 * DP1-8: act as someone else on a member's request or ride — a browser page signed in as `actor`, opened on `path`
 * (e.g. `paths.requests.edit(id)`, `paths.my()`), plus a supabase client signed in as the same person for API steps.
 * Close the context when done.
 */
export async function actAs(
  browser: Browser,
  actor: { email: string; password: string },
  path: string,
): Promise<{ context: BrowserContext; page: Page; client: SupabaseClient }> {
  const { context, page } = await newSignedInPage(browser, actor);
  await page.goto(path);
  return { context, page, client: await signedInClient(actor) };
}

/** A supabase client signed in as a seeded user (RLS and grants as that person). */
export async function signedInClient(user: { email: string; password: string }): Promise<SupabaseClient> {
  const client = createClient(SUPABASE_URL, SUPABASE_ANON_KEY, { auth: { autoRefreshToken: false, persistSession: false } });
  const { error } = await client.auth.signInWithPassword({ email: user.email, password: user.password });
  if (error) throw error;
  return client;
}

/** A fresh, unauthenticated service-role client — bypasses RLS entirely, test-setup/assertions only. */
export function serviceRoleClient(): SupabaseClient {
  return createClient(SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY, {
    auth: { autoRefreshToken: false, persistSession: false },
  });
}

/** The department's current week_start for a given phase (there is exactly one of each in the seed). */
export async function getWeekStart(phase: "open" | "solving" | "published" | "live" | "archived"): Promise<string> {
  const client = serviceRoleClient();
  const { data, error } = await client
    .from("weeks")
    .select("week_start")
    .eq("department_id", NEVO_DEPARTMENT_ID)
    .eq("phase", phase)
    .order("week_start", { ascending: true })
    .limit(1)
    .maybeSingle();
  if (error) throw error;
  if (!data) throw new Error(`no ${phase} week found for department ${NEVO_DEPARTMENT_ID}`);
  return data.week_start as string;
}

function readLocalCronSecret(): string | null {
  try {
    const envPath = path.resolve(__dirname, "../supabase/functions/.env");
    const content = fs.readFileSync(envPath, "utf8");
    const match = content.match(/^CRON_SECRET=(.*)$/m);
    return match?.[1]?.trim() || null;
  } catch {
    return null;
  }
}

/**
 * Wires `app_settings`/`app_secrets` so `cancel_ride()`'s pg_net call reaches the local edge
 * runtime, exactly like `supabase/functions/README.md`'s manual local-verification steps —
 * scripted here so `e2e/freed-slot.spec.ts` doesn't need a manual step first. Reads the local
 * `CRON_SECRET` straight out of the gitignored `supabase/functions/.env` (never committed,
 * never printed) so the value matches whatever the already-running edge runtime expects.
 * A no-op (skips the secret upsert) if that file doesn't exist — the freed-slot spec then
 * degrades to asserting only the parts that don't depend on the edge function round trip.
 */
export async function wireEdgeFunctionSettings(): Promise<{ cronSecretWired: boolean }> {
  const client = serviceRoleClient();
  const kongBase = process.env.E2E_EDGE_FUNCTIONS_URL
    ?? `http://host.docker.internal:${new URL(SUPABASE_URL).port || "54321"}/functions/v1`;
  const { error: settingsError } = await client.from("app_settings").upsert(
    [
      { key: "on_ride_cancelled_url", value: { value: `${kongBase}/on-ride-cancelled` } },
      { key: "push_dispatch_url", value: { value: `${kongBase}/push-dispatch` } },
    ],
    { onConflict: "key" },
  );
  if (settingsError) throw settingsError;

  const secret = readLocalCronSecret();
  if (!secret) return { cronSecretWired: false };

  const { error: secretError } = await client
    .from("app_secrets")
    .upsert([{ key: "cron_secret", value: { value: secret } }], { onConflict: "key" });
  if (secretError) throw secretError;
  return { cronSecretWired: true };
}

/** Polls `check` until it returns true or `timeoutMs` elapses (async DB/pg_net side effects). */
export async function waitForCondition(
  check: () => Promise<boolean>,
  options: { timeoutMs?: number; intervalMs?: number; message?: string } = {},
): Promise<void> {
  const timeoutMs = options.timeoutMs ?? 15_000;
  const intervalMs = options.intervalMs ?? 500;
  const deadline = Date.now() + timeoutMs;
  for (;;) {
    if (await check()) return;
    if (Date.now() >= deadline) {
      throw new Error(options.message ?? `waitForCondition timed out after ${timeoutMs}ms`);
    }
    await new Promise((resolve) => setTimeout(resolve, intervalMs));
  }
}

/**
 * REQ §13.109 (b): "השלם אוטומטית" opens a scope picker + confirmation. Specs written for the
 * whole-week behaviour pick "כל השבוע" explicitly and confirm.
 */
export async function confirmAutoFillWholeWeek(page: Page): Promise<void> {
  await page.getByTestId("autofill-day-week").click();
  await page.getByRole("alertdialog").or(page.getByRole("dialog")).getByRole("button", { name: t("sadranBoard.autoFill.confirmAction"), exact: true }).click();
}

/**
 * Scrolls the board/siddur grid so `minutes` (since midnight) of the car `column` is centred on screen, before a
 * drag/click computes pointer coordinates from the column's box (a point outside the viewport never registers).
 * The grid's vertical scroller is the page, not the grid box — `#main-content` on a computer (2026-10-06), the
 * document on a phone (2026-10-10, `pageScroller()` in WeekGrid) — so this scrolls the nearest ancestor that
 * really scrolls vertically, else the window. `gridStart`/`gridEnd` are the grid's shown range (06:00–24:00).
 */
export async function scrollGridColumnTo(column: Locator, minutes: number, gridStart = 360, gridEnd = 1440): Promise<void> {
  await column.evaluate(
    (el, { minutes, gridStart, gridEnd }) => {
      let scroller: HTMLElement | null = el.parentElement;
      while (scroller && !(/(auto|scroll)/.test(getComputedStyle(scroller).overflowY) && scroller.scrollHeight > scroller.clientHeight)) {
        scroller = scroller.parentElement;
      }
      const rect = el.getBoundingClientRect();
      const pointY = rect.top + ((minutes - gridStart) / (gridEnd - gridStart)) * rect.height;
      if (scroller) {
        const box = scroller.getBoundingClientRect();
        scroller.scrollTop += pointY - (box.top + box.height / 2);
      } else {
        window.scrollBy(0, pointY - window.innerHeight / 2);
      }
    },
    { minutes, gridStart, gridEnd },
  );
}

/**
 * Opens a ride's details (owner 2026-10-22): the first click on a ride block shows its summary popup, the popup's
 * "פרטי הנסיעה" button opens the ride sheet / editor.
 */
/** Turns on edit mode (the pencil, REQ §13.165) so a mouse drag of a grid ride, its ends or a car header starts at once. */
export async function ensureEditMode(page: Page): Promise<void> {
  const pencil = page.getByTestId("edit-mode-button").locator("visible=true");
  if ((await pencil.getAttribute("data-on")) === null) await pencil.click();
  await expect(pencil).toHaveAttribute("data-on", "true");
}

/**
 * REQ §13.191: after "אני אקח" / "אני אנהג" a member who never answered is asked once "להזכיר לך 30 דקות לפני
 * היציאה?" — answers "לא צריך" when it shows (a seeded member may have been asked earlier in the run).
 */
export async function answerDriverReminderIfAsked(page: Page): Promise<void> {
  const ask = page.getByRole("dialog", { name: t("driverReminder.askTitle") });
  try {
    await ask.waitFor({ state: "visible", timeout: 3_000 });
  } catch {
    return;
  }
  await ask.getByRole("button", { name: t("driverReminder.askNo") }).click();
  await expect(ask).toBeHidden();
}

export async function openRideDetails(page: Page, ride: Locator): Promise<void> {
  await ride.click();
  await page.getByTestId("ride-peek-open").click();
}

/** The Sadran board's ride sheet is in tabs (REQ §13.201): opens one of summary | merged (merged rides only) | people | route | actions. */
export async function openRideSheetTab(page: Page, tab: "summary" | "merged" | "people" | "route" | "actions"): Promise<void> {
  const trigger = page.getByTestId(`ride-sheet-tab-${tab}`);
  await trigger.click();
  await expect(trigger).toHaveAttribute("data-state", "active");
}

/** REQ item 264: opens the car page's collapsible "דיווחים" (it may already have opened itself for a car-check prompt). */
export async function openCarReports(page: Page): Promise<void> {
  const toggle = page.getByTestId("car-reports-toggle");
  await expect(async () => {
    if ((await toggle.getAttribute("aria-expanded")) !== "true") await toggle.click();
    await expect(toggle).toHaveAttribute("aria-expanded", "true", { timeout: 500 });
  }).toPass();
}

/** CR1 (REQ item 257): the car page's history shows the latest three entries; "הכול (n)" shows the rest. */
export async function showWholeCarHistory(page: Page): Promise<void> {
  const history = page.getByTestId("car-history");
  await history.scrollIntoViewIfNeeded();
  const all = page.getByTestId("car-history-all");
  if (await all.isVisible().catch(() => false)) await all.click();
}
