# Test map — change → tests → QA impact

**Purpose.** For any change, know two things fast: (1) which automated suites already prove it,
and (2) a precise, minimal manual checklist to hand QA — "we touched multi-day requests, test
that…" — instead of "please re-test everything." Separation below is by **impact area**, not by
`src/features/*` folder, because coupling in this app runs through a few shared pieces
(`RequestForm`, `WeekGrid`, `v_board_rides`, the solver, the notification pipeline) that cut
across feature folders.

**How to use this.** Run `npm run impact` (see `scripts/impact.mjs`) after making a change; it
diffs against `origin/main` (or a ref/`--staged`/`--files` you give it), matches changed paths
against the **paths** globs below, and prints: the affected areas, the exact Vitest/SQL/Playwright
commands to run locally, and the QA checklist below concatenated and ready to paste into a PR
description or hand to a human tester. Automated suites are **still a full hard gate before every
deploy** (`npm run check:full`) — this map is for QA *effort* and fast local iteration, not a
replacement for the gate.

`test-map.json` at the repo root is this document's machine-readable twin — same area ids, same
paths/suite lists, consumed by `scripts/impact.mjs`. `scripts/impact.test.mjs` asserts the two
never drift apart (same set of area ids) and unit-tests the glob matcher.

Hebrew strings quoted below are copied verbatim from `src/i18n/he.member.ts` / `he.sadran.ts` /
`he.admin.ts` — never invented. Seeded users (`e2e/helpers.ts` `SEEDED_USERS`): `admin`, `sadran`,
`member1`, `member2`, all in the one seeded department `נבו`.

## Shared fan-out (touch one of these, several areas light up)

- `src/components/WeekGrid.tsx` (+ `weekGridCars.ts`) — the day/week grid component shared by the
  member siddur and the Sadran board → **siddur** and **board** both light up.
- `src/features/requests/components/RequestForm.tsx` — the one request form for both the weekly
  and quick/car-now variants (`variant: 'weekly'|'quick'`) → **request-form**, **quick-request**
  and **waitlist** (the waiting-list join dialog reuses request submission) all light up.
- `src/solver/**` — pure placement/scoring engine, read by the board's "run solver"/"auto-fill",
  the freed-slot edge function, and publication's readiness/score preview → **solver**, **board**
  and **publication** all light up.
- `supabase/migrations/**` — most migrations are attributed to an area by filename keyword (best
  effort, see each area's `paths`); `scripts/impact.mjs` additionally greps the *content* of any
  changed `.sql` migration for three especially cross-cutting symbols and adds bonus areas
  regardless of filename: `v_board_rides` → board/siddur/ride-passengers/publication,
  `enqueue_notification` → notifications, `publish_siddur` → publication/board/siddur/waitlist.
  A migration matching neither a filename keyword nor a content rule shows up as **unmapped** —
  that is a prompt to add a glob or content rule here, not a bug to silently ignore.
- `src/i18n/he.member.ts` / `he.sadran.ts` / `he.admin.ts` — mapped best-effort to every area whose
  screens draw from that namespace (member-facing areas for `he.member.ts`, Sadran-facing for
  `he.sadran.ts`, admin screens for `he.admin.ts`); see each area's `paths`.

## Areas

### request-form — Request form & multi-day (series) requests

**Paths**: `src/features/requests/components/RequestForm.tsx` + `requestForm/**` (its field groups), `src/pages/NewRequestPage.tsx`,
`TemplateSuggestions.tsx`(+test), `RequestRow.tsx`(+test), `myRequestsRows.ts`(+test), `upcoming.ts`(+test), `series.ts`(+test),
`src/pages/HomePage.tsx`, `MyHistoryPage.tsx`, `RequestsRedirect.tsx` (the one "my rides" screen, REQ §13.91),
`templatePrefill.ts`(+test), `duplicate.ts`(+test), `mapper.ts`(+test), `duration.ts`(+test),
`dayLabel.ts`(+test), `destinationLabel.ts`(+test), `seatCounts.ts`(+test), `schema.ts`(+test), `submitOutcome.ts`(+test), `api.ts`, `hooks.ts`,
the sentence layout (REQ §13.110: `requestForm/sentence/**`, `timeAnchors.ts`, `enteredTimes.ts`, `routePoints.ts`, `recentDestinations.ts`, `tooShort.ts` (R13B16, classic too-short warning; form check in `RequestForm.planB.test.tsx`), each with a co-located test; `RequestForm.sentence.test.tsx`; `RequestForm.onBehalfSeries.test.tsx` (R25B1: a multi-day ride filed for someone else, people saved after the ride); the time window, REQ §13.112 c: `timeWindow.ts`(+test), `WindowSummaryLine.tsx`; the migrations `*duration_lock*`/`*window_locked*`; the solver lock is covered under the solver area, `src/solver/__tests__/durationLock.test.ts`),
`queryKeys.ts` (all under `src/features/requests/`); `src/components/RideTypeChips.tsx`(+test); `src/components/TimeField15.tsx`(+test, `timeField15Format.ts`); `src/i18n/he.member.ts`; migrations matching
`*request_template*`, `*anchors*`, `*route_minutes_preview*`, `*classic_request_form*`, `*series*`, `*requests.sql`, `*request_edit*`, `*bulk_request_withdrawal*`,
`*child*`, `*origin*` (origins/trip_type, REQ §13.93, steps O2/O3), `*stop*` (multi-stop rides, REQ §13.93, step O6); `e2e/multi-day.spec.ts`, `repeating-requests.spec.ts`, `member.spec.ts`,
`auto-approve.spec.ts`, `upcoming-week.spec.ts`, `multi-stop.spec.ts`, `request-sentence.spec.ts`, `request-rush-hours.spec.ts` (REQ §13.113), `request-sentence-overlay.spec.ts`, `request-window.spec.ts`, `request-edit.spec.ts`, `anyone-edits-rides.spec.ts` (REQ §13.169), `own-car-one-way.spec.ts` (REQ §13.206), `plan-b-form.spec.ts`, `plan-b-cycle.spec.ts` (shared plumbing: `e2e/request-form.ts`);
`src/features/requests/stops.ts`(+test via `requestForm/StopsField.test.tsx`), `src/lib/routeStops.ts`, `src/lib/routeLabel.ts`(+test), `src/lib/seriesBlocked.ts`(+test).

**Automated**:
- Vitest: `npx vitest run src/features/requests`
- SQL: `edit_until_day_end.sql` (REQ item 252, ED1: a request that left earlier today is still edited by its requester, the Sadran still sets the driver of today's ended ride; yesterday stays closed; Vitest `window.test.ts`), `one_way_change_asks.sql` (REQ item 210: a change to one way asks instead of refusing), `place_keeps_chain_break.sql` (REQ item 250: moving a leg keeps a next-ride break it already had; a new break is still refused), `one_way_pair_drop.sql` (REQ item 241, R20H3: the opposite unplaced leg found and tried without a trace, both legs placed on one car, refusals; a leg from where the car is not standing placed with the Sadran's waiver), `request_templates.sql`, `multi_day_series.sql`, `split_series.sql` (REQ item 228: split in two / per day, same car and times, one-day part ordinary, refusals, history, one notice; e2e `split-series.spec.ts`), `series_day_cancel.sql` (REQ item 240, R20H1: one day of a multi-day ride cancelled — the rest kept in two series on the car, one notice, the Sadran closes a day, refusals; e2e `multi-day.spec.ts`), `series_edit.sql` (REQ §13.142: editing a multi-day request replaces it — open week, one-day shrink, unrelated member refused, stale version, an edit opened on a later day checks that day's version (REQ item 230 g), published week keeps its car, lost booking asks / probe / confirmed), `extend_to_series.sql` (REQ item 232, MD1: a one-day ride edited into a multi-day one — same car, another member's ride / own ride / maintenance blocks with the latest return, return earlier, replace with the new or the later end, the freed tail offered, the preview, an unpublished week, a blocker on the departure day refused as no car (R21B3); e2e `multi-day-edit.spec.ts`), `guest_edit_stays.sql` (REQ item 235, R20B8: a guest moving only their own hours inside the ride they ride in stays in it, the ride unchanged, only the Sadran told; an unchanged hour is not checked; a changed hour outside the ride or another change goes the ordinary way), `merge_series_day_leg.sql` (QA run 22 R22B10: a merge onto a multi-day ride's day for a leg that day does not drive is refused `series_day_leg`), `merge_consent_affected.sql` (QA run 22 R22B9: a Sadran merge with `affected_parties` needs only the driver and those requesters; without the key every requester on the ride), `add_passengers_busy.sql` (QA run 22 R22B8: "+ נוסעים" asks `person_busy` for a member already riding then, `p_allow_busy` adds them, a free member is added without a question), `host_edit_resize.sql` (QA run 22 R22B7: a driver whose ride carries a way-out-only rider moves their return later and earlier — the same ride, car and rider at the new hours; a moved departure that carries the rider, or a car taken at the new hours, goes the ordinary way with the ride unchanged), `qa21_fixes.sql` (QA run 21, saved the way the form saves — header `x-request-form`: a guest who stays tells only the Sadran; a guest who leaves: the old driver hears "left", not "ride edited"; a form shorten offers the two freed ends, one "outside the app" message; a one-leg guest of a host's edit is kept or asked about; the lose-the-car probe with an overlap; Vitest `RequestForm.answers.test.tsx`: the answers of one save travel together), `origins_schema.sql`, `origins_chain.sql`, `place_linking.sql` (REQ §13.137: a typed destination/origin/stop or template place that equals exactly one approved place of the department, by name or alias, is stored as that place on save; approving a suggested place links open unplaced requests, stops and templates — since REQ item 290 also a placed request's stops and round-trip destination — never archived-week requests or a placed one-way's destination; ambiguous or unapproved text stays text), `week_end_home.sql` (REQ §13.136 c: an automatic one-way that strands a shared car away from base is refused, allowed with a later ride from there or back to the base; manual placement and applied proposals still pass), `multi_stop.sql`, `stop_hours.sql` (REQ item 246, LT1: a stop's fixed hour / flexibility / stay saved, the no-change check, places-only callers keep the hours, hours that cannot all be kept saved and reported (a warning, no refusal), flexibility used, return ETAs; the shared timing cases `fixtures/stop_schedule_cases.json` run in SQL by `scripts/test-stop-schedule-parity.mjs` and in Vitest by `src/lib/stopSchedule.test.ts`), `rider_stretches.sql` (REQ item 246 h, LT1 phase 2a: `submit_request` `riders` stored canonically, no-change check, `invalid_riders`; seats per stretch only when the per-leg sum does not fit — a guest boarding where the base's people got off fits, stale rider rows and places off the route never free a seat, a proposed guest rides the whole leg, `ride_passengers` board places; the shared seat cases `fixtures/stretch_load_cases.json` run in SQL by `scripts/test-stretch-load-parity.mjs` and in Vitest by `src/solver/__tests__/stretchLoads.test.ts`), `leave_ride_as_guest.sql` (REQ item 246 h, LT1 phase 2d: a guest leaves, the request their own again and tried on a free car, the driver and riders told once, refusals; the Sadran's unmerge on the shared core), `merge_fixed_hours.sql` (REQ item 246 g/h, LT1 phase 2c: a stop's stated hour moved by a merge is reported, never refused ("לו״ז צפוף"), within flexibility not reported; the ride's own hours move as before; a proposed guest's seat from where they board; Vitest `src/features/rides/mergeQuestions.test.ts`), `cancel_ride_part.sql` (QA run 22 R22B1/R22B2, REQ item 260 f: cancelling the chained trip or the chain's base keeps the other trip on the ride with its own hours and as the driver trip, the companion told, refused for a lone trip or an unrelated member; `cancel_ride` tells a cancelled request's companion; Vitest `myRequestsRows.test.ts` `ridePartOthers`, `ridePeople.test.ts` a person listed once; e2e `chain-merge.spec.ts` "cancels the school run … keeps the day trip"), `riders_off_route.sql` (REQ item 248: removing a stop someone gets on / off at asks first, then clears their places and tells them), `ride_people_parts.sql` (REQ item 246 h, LT1 phase 2b: `ride_stretches` spans / not riding / free seats per stretch, `set_ride_person_part` for a request's guest and a person added on the ride (way back's own places, refusals), `add_ride_passengers` places — a seat freed midway taken, one more refused with nothing written; Vitest `src/features/rides/rideStretches.test.ts` (stops view, people summary words, dialog choices, payloads, room) and `src/features/requests/riders.test.ts` (the form's rider rows)), `department_rush_hours.sql` (REQ §13.113: `department_settings.rush_*` defaults, member read / no write, admin edit, CHECK refusals), `travel_times.sql` (REQ item 249, TT1: stop ETAs with rush hours then the margin, both hours of a way kept with the stop between spread (a worked-out home hour spreads nothing), the ride's route ~hours shown (`ride_route_json` = `ride_routes_json`) stretched while `_ride_route` stays plain, unchanged without margin / rush and on Friday; the shared cases add rush / margin / `stated`; Vitest `rushHours.test.ts` `driveMinutes*`, `timeAnchors.test.ts` / `mapper.test.ts` / `enteredTimes.test.ts` both hours, `destination-route.test.ts` traffic-aware quiet-hour departure), `request_anchors.sql` (REQ §13.110: time anchors, shift trigger, `route_minutes_preview`, `classic_request_form`), `plan_b.sql` (REQ §13.112 a/b: `destinations.is_drop_point`, `submit_request` `fallback`/`alternative` keys + validation, `request_alternatives` RLS, the `alternative` proposal create → publish gate (`publication_alternatives_pending`, not bypassable) → send → accept → applied with the main trip kept in `original_main` and restorable, decline, a stale plan B, fairness weight 0.1, publication score weights; API twin in `scripts/test-api.mjs` section `planb`; solver `src/solver/__tests__/alternative.test.ts`), `plan_b_switch.sql` (REQ §13.136 g: a placed request gets an `alternative` / `external` proposal; accepting releases its booking, plan B keeps `original_main`, the freed car takes another request; unplaced regression), `qa_run11_noop_save.sql` (REQ §13.101 l, R11B1: a save with no changes is `unchanged` and writes nothing — open week, waitlisted/submitted/assigned on a published week; probes report it; a real change still saves; `qa_run5_publish.sql` also covers R11B3, a waitlisted-only member's `published` notice; `scripts/test-api.mjs` section `request`/`planb`: no-op resave, `alternative_car_required`), `request_window.sql` (REQ §13.112 c/d: `duration_locked`, relaxed late-flex CHECKs, `requests_duration_lock_guard`, `submit_request` keys, templates, `merge_window_locked`, unnamed children counts) (run via `npm run db:test`, all-or-nothing)
- Playwright: `npx playwright test --grep "@request-form"` (`multi-day.spec.ts`,
  `repeating-requests.spec.ts`, `member.spec.ts`, `auto-approve.spec.ts`, `upcoming-week.spec.ts`,
  `multi-stop.spec.ts`, `request-sentence.spec.ts`; `e2e/global-setup.ts` opts the seeded accounts into the classic form, the sentence specs flip one member to the sentence layout for their run and restore it)
  - REQ §13.110–§13.112 specs (written 2026-10-08): `request-sentence-overlay.spec.ts` (card over the siddur at phone + desktop width, who chip with companion + unnamed adult/child seat/booster stored as seat counts, arrive-by with derived departure, `/my` "להגיע עד", `?day=`), `request-window.spec.ts` ("יש לי חלון זמן?" 3 h between 07:00 and 12:00: stored `duration_locked`, `/my` summary, edit reopens in window mode), `request-edit.spec.ts` (no-change save toast + unchanged version; published day: a note-only edit keeps ride/status, a time change still asks), `plan-b-form.spec.ts` (sentence plan B with another pickup place, "אסתדר", switch to הקפצה uses/restores plan B or asks the dialog; classic "+ תוכנית ב׳" saves, reopens, no error before a submit attempt), `plan-b-cycle.spec.ts` (also `@board @proposals @publication`: unmet card "תוכנית ב׳ אפשרית" → proposal → publish blocked → `/p/<token>` accept → "שובצת בתוכנית ב׳" → removal also removes the pickup request; serial)

**QA script**:
0. (Sentence layout, REQ §13.110) Sign in as a member whose profile has "טופס הבקשה הקלאסי" off, open a new request: the form is one sentence of tappable chips. Pick a destination, open the outbound time chip, choose "להגיע עד" 09:30: the sheet shows "יציאה משוערת …"; submit; `/my` shows "להגיע עד 09:30". Turn the profile switch on: the old field-by-field form returns.
0b. (Time window + unnamed children, REQ §13.112 c/d) In the sentence form tap "יש לי חלון זמן?": the two time chips become "ל־4 שעות בין 08:00 ל־14:00"; set the hours to 3 and the window to 07:00–12:00, submit; `/my` shows "3 שעות בין 07:00 ל־12:00" and the stored row is the 07:00–10:00 block with 2 h later slack and `duration_locked`. Edit it: it reopens in window mode; "שעות מסוימות" switches back without losing the fixed times. In the who sheet add one מושב בטיחות and one בוסטר: the chip reads "אני ו־2 ילדים"; edit keeps them.
1. Sign in as `member1`. Go to "הבקשות שלי" → new request. Fill destination/time, tap "חזרה ביום
   אחר?" (REQ §13.77), pick a day 2 days later, submit. Expected: one request card with a 3-day
   series badge, three linked legs shown on the siddur once placed.
2. Withdraw the series request from "הבקשות שלי". Expected: all three legs cancel together
   (cascading withdraw), no orphaned leg remains on the board.
3. As `member1`, submit a request with the repeat-weekly switch left on. Next week (still `open`),
   check the request form / Home for a dismissable suggestion prefilled from the template; snooze
   it once, confirm it returns the following week; then stop repeating and confirm it disappears
   for good.
4. Submit a plain single-day round-trip request (no "חזרה ביום אחר?"); confirm a late submission
   (after the department's close time) is still accepted but flagged (REQ §13.6).
5. Add an out-stop via "+ עצירה" on a new request; confirm the chip, that "/my" shows the stop
   name in the route label, and the Sadran board's unmet card shows "· 1 עצירות" (REQ §13.93
   "Multi-stop rides").

**REQ**: §13.28, §13.45, §13.76, §13.77, §13.93.

### quick-request — Quick / car-now request

**Paths**: `src/features/requests/quickRequest.ts`(+test), `carNow.ts`(+test),
`components/QuickRequestSheet.tsx`(+test), `components/CarNowButton.tsx`(+test),
`components/RequestForm.tsx` (shared, see fan-out); `src/i18n/he.member.ts`; migrations matching
`*quick_request*`; `e2e/quick-request.spec.ts`, `quick-one-way.spec.ts`, `car-now.spec.ts` ("רוצה רכב עכשיו!" in the sentence layout).

**Automated**:
- Vitest: `npx vitest run src/features/requests/quickRequest.test.ts src/features/requests/carNow.test.ts src/features/requests/components/QuickRequestSheet.test.tsx src/features/requests/components/CarNowButton.test.tsx`
- SQL: `live_quick_one_way.sql`
- Playwright: `npx playwright test --grep "@quick-request"`

**QA script**:
1. During the live week, as `member1`, on the siddur tap "רוצה רכב עכשיו!" (only enabled while a
   shared car is free right now). Expected: a simplified sheet — destination, ride type, duration
   in whole hours (1–12, default 2), companions/children/guests, luggage, notes; no flexibility
   field, no return-time field, no one-way option; a car picker only appears when more than one
   shared car is free right now.
2. Submit it. Expected: same auto-approve behavior as any round-trip request on a free car —
   immediately assigned, no Sadran step.
3. Click an empty cell directly on the board (Sadran view) to quick-create a request in that slot;
   confirm it also goes through the same simplified path.

**REQ**: §13.74.

### waitlist — Waiting list & joinable rides

**Paths**: `src/features/waitlist/**`, `src/features/requests/joinableRides.ts`(+test),
`components/JoinableRidesDialog.tsx`, `components/RequestForm.tsx`; `src/i18n/he.member.ts`,
`he.sadran.ts`; migrations matching `*waitlist*`, `*freed_slot*`, `*joinable_rides*`,
`*join_radius*`; `e2e/waitlist-groups.spec.ts`, `freed-slot.spec.ts`; `join_ride_with_request` (`joinable_rides.sql` DP1-1b block) and `e2e/join-for-other.spec.ts` (DP1-1: joining from the offer merges the request itself into the ride — never withdrawn, never the editor).
Siddur waiting list (REQ §13.182/§13.183): migrations `*siddur_waitlist*`, `*place_waiting_request*`, SQL `siddur_waitlist.sql`, `place_waiting_request.sql` (+ `department_isolation.sql`), unit `src/features/waitlist/siddurLanes.test.ts`, shared lane packer `src/components/weekGridLanes.ts`, e2e `siddur-waitlist.spec.ts` (list card + sheet, the button scrolls to the waiting list and hides nothing, the table's "רשימת המתנה" column, the owner's private car row, /my car card "הוספת נסיעה ברכב הזה", dragging a waiting ride onto a car — refused then placed, a private car's owner "שיבוץ ברכב שלי").
Freed car cause and prompt (REQ item 231, FC1): migrations `*freed_car*` / `*freed_slot*`, solver `src/solver/freedSlotRun.ts` (`__tests__/freedSlotRun.test.ts`), `src/features/rides/freedCar*` / `useFreedCar.ts` (`freedCarPreview.test.ts`), the `on-ride-cancelled` edge function, SQL `freed_car_cause.sql` (preview rolls back, a shortened/moved published ride offers at commit with its cause, the notice to everyone on the request). The third answer "… בלי להעביר את הרכב — אסתדר מחוץ לאפליקציה" (REQ item 237): `withFreedCarChoice` in `src/lib/appSurface.ts` (`appSurface.test.ts`), `useFreedCar.test.tsx`, SQL `freed_car_kept_out.sql`, e2e `freed-slot.spec.ts` (second test).
Freed car vs plan B (REQ §13.168): migrations `*freed_car*`, `*freed_candidates*`, `*waitlist_groups_plan_b*`, `src/features/sadran/claims/**` (`freedOptions.test.ts`), solver `freedSlotOptions` (`src/solver/__tests__/live.test.ts`), SQL `freed_car_options.sql`, `qa_run17_fixes.sql` (R17B1 own drop-off claim refused, R17U2 riders told who drives, R17B6 leftover ride fits its legs); e2e `freed-car-options.spec.ts` (the real cancel → edge function → options page round trip: a waiting candidate steps out from `/my`, the options with them are blocked, the Sadran gives the car to the plan-B member; skipped without a wired cron secret); QA scenario `scripts/qa/freed-car-scenario.sql` (needs the on-ride-cancelled edge function wired on the stack).

**Automated**:
- Vitest: `npx vitest run src/features/waitlist src/features/requests/joinableRides.test.ts`
- SQL: `waitlist_groups.sql`, `waitlist_group_hold.sql` (R15B10: an open group holds its window against a newcomer), `joinable_rides.sql`, `withdraw_settles.sql`, `waitlist_cause.sql` (R13B17: the member's waiting reason names the blocker — large trunk, child seats, seats, not at the origin)
- Playwright: `npx playwright test --grep "@waitlist"`

**QA script**:
1. Against a published day with no free shared car, as `member2`, submit a request. Expected
   toast/outcome: "רשימת המתנה ליום {day}" (waitlisted), and immediately after, a dialog titled
   "נכנסת לרשימת ההמתנה — אבל יש אפשרות נוספת" listing nearby existing rides (REQ §13.83) ordered
   by distance then departure time, each within `join_radius_km` and ±120 min of the request.
2. On that dialog, tap "הצטרפות לנסיעה" on an offered ride. Expected: joins that ride directly (via
   `add_ride_passengers`) and withdraws the now-redundant waitlisted request; the driver's ride now
   shows the joiner in its people list.
   2b. (DP1-1) As the **Sadran**, edit a member's waiting request on that day (any change) → the same dialog →
   join: the **member** (and their named companions) is on the ride, the Sadran is not; the riders are told the
   member joined.
3. Instead tap "להישאר ברשימת ההמתנה". Expected: ordinary waitlisted outcome, unchanged.
4. As `member1`, cancel an assigned ride on the live week; confirm an overlapping waitlisted
   request from `member2` is auto-assigned to the freed slot (freed-slot matching).
5. Create two overlapping round-trip requests on a single-car published day that cannot both be
   served; confirm they form one **"בדיון: …"** contested waiting-list block, both members are
   notified, and either the Sadran or a participant can resolve it (`resolve_waitlist_group`) into
   one combined ride (first ticked = driver) or the Sadran can drop it (`cancel_waitlist_group`).
6. Waitlist a request with "ציוד רב" on a published day while the large-trunk car is busy and a small car is free. Expected on `/my`: "הרכבים עם תא מטען גדול תפוסים בשעות אלה…", not "כל הרכבים תפוסים" (R13B17).

**REQ**: §13.7, §13.33, §13.66, §13.75, §13.83, §13.143.

### new-request-window — New-request button & week window (incl. Sadran closing time)

**Paths**: `src/features/requests/window.ts`(+test), `resolveWeekStart.ts`(+test),
`newRequestButton.ts`(+test), `components/NewRequestButton.tsx`, `components/AddRideFab.tsx`;
`src/i18n/he.member.ts`; migrations matching `*upcoming*`, `*week_opening*`, `*window_changed*`,
`*week_close_at*`; `e2e/upcoming-week.spec.ts`.

**Automated**:
- Vitest: `npx vitest run src/features/requests/window.test.ts src/features/requests/resolveWeekStart.test.ts src/features/requests/newRequestButton.test.ts`
- SQL: `week_opening.sql`, `upcoming_weeks.sql`
- Playwright: `npx playwright test --grep "@new-request-window"` (coverage gap — see below)

**QA script**:
1. As `member1`, with no week currently `open`, view Home / tap the floating "+". Expected: it
   targets the earliest upcoming `solving`/`published` week ("next" week rule), never opens a
   quick sheet.
2. As `sadran`, from the board's kebab menu, open "שינוי מועד סגירת הבקשות" and change the week's
   close time. Expected: a `window_changed` notification reaches members without a request for
   that week; the new close time is respected by late-request flagging.
3. Confirm the "בקשה חדשה" entry point shows the right one of its three/four states depending on
   the target week's phase (REQ §13.81) — e.g. against a published week it reads "רשימת המתנה
   לשבוע הבא" and links to the request form for that week.

**Coverage gap** (per `docs/E2E_AUDIT_2026-09-14.md`): no spec clicks the actual `NewRequestButton`
to assert its label/state per phase, and no spec opens "שינוי מועד סגירת הבקשות" — every existing
spec navigates to `/requests/new` directly by URL. Treat steps 1–2 as **manual-only** until that
gap is closed.

**REQ**: §13.74, §13.81.

### siddur — Siddur (member week view)

**Paths**: `src/features/siddur/**`, `src/components/WeekGrid.tsx`(+tests), `weekGridCars.ts`(+test),
`WeekStrip.test.tsx`, `src/pages/SiddurPage.tsx`; `src/i18n/he.member.ts`; migrations matching
`*public_request*`, `*public_notes*`, `*car_swap*`, or whose content defines `v_board_rides`;
`src/components/CarSwapDialog.tsx`(+test), `WeekGrid.carSwap.test.tsx`, `src/features/carSwap/**`;
`e2e/siddur-mobile.spec.ts`, `merged-ride-parts.spec.ts` (REQ §13.176: a way-back passenger volunteers for a morning ride with no question, the whole ride asks "להמשיך בכל זאת?"; a guest leaves someone's ride with "אני לא צריך/ה את הנסיעה הזו"; entering the waiting list while driving a ride then asks and goes ahead (owner 2026-11-10, Agata) — suite `merged_ride_parts.sql`, unit `src/lib/personBusy.test.ts`, `src/lib/rpc.refusalAsker.test.ts`, `src/features/requests/submitRequest.personBusy.test.ts`, paths `lib/personBusy.ts`, `lib/rpc.ts`, `PersonBusyHost.tsx`), `siddur-zoom.spec.ts` (zoomed table scrolled sideways: the hours column and the header's corner stay at the edge; paths `ScaledGrid.tsx`, `weekGridScale.ts`), `siddur-desktop.spec.ts` (REQ §13.111 b: week switcher + car names without sideways overflow at 1280 px), `siddur-awaiting-answer.spec.ts` (REQ item 275, R23U2: a sent, unanswered shift keeps the ride's hours and marks it "ממתין לתשובה" — suite `draft_holds.sql` (g), `week_parts.sql`; migration `*awaiting_an_answer*`; swap chain breaks `day_car_swap.sql`, `CarSwapDialog.test.tsx`, migration `*car_swap_names_chain_breaks*`), `ride-editing.spec.ts`, `edit-mode.spec.ts` (REQ §13.165: off, a drag moves nothing and the second try hints; a long press drags; the pencil drags at once — unit `WeekGrid.holdToDrag.test.tsx`, `features/rides/editMode.test.ts`; paths `src/components/holdGesture.ts`, `src/features/rides/editMode.ts`, `EditModeButton.tsx`), `member.spec.ts`, `car-swap.spec.ts`, `car-handover.spec.ts` ("be back on time" note);
`src/features/rides/servedOf.ts`, `src/features/rides/components/RideRouteStops.tsx`,
`src/lib/routeStops.ts` (multi-stop rides ride-detail route display, REQ §13.93, step O6).
`src/features/rides/driverWanted*`, `components/DriverWantedButton.tsx`, `components/VolunteerDriverPanel.tsx`, `src/pages/RideOfferPage.tsx`, `e2e/driver-wanted.spec.ts` (REQ §13.170: "who can drive?" on WhatsApp for a ride with no driver, `/ride/:id` "אני אקח"); `components/VolunteerDriverChange.tsx`, migration `*volunteer_driver_step_down_take_over*`, `supabase/tests/volunteer_driver_change.sql` (REQ §13.174: a volunteer driver steps down, another member takes over); `components/SetDriverAction.tsx`, `driverChoice.ts`, migration `*set_driver_from_people*`, `supabase/tests/set_driver_from_people.sql`, `e2e/set-driver-from-people.spec.ts` (REQ item 282: anyone on a ride sets its driver from the אנשים tab; siddur member + board Sadran). `components/RemoveRequesterDialog.tsx`, migration `*remove_rider_choices*`, `supabase/tests/remove_rider_choices.sql` (REQ item 283: every name opens one dialog; removing a guest requester asks back-to-waiting / alone / only out). Migrations `*ride_kept_stops*`, `*removal_notices*`, `supabase/tests/removal_keeps_stops.sql`, `components/RideRoute.tsx` + `RideRoute.test.tsx` (REQ item 284: taking someone off keeps their places on the route, "אולי כבר לא צריך" for the driver, each notice names the person's own trip). `e2e/member-merge-ride.spec.ts`, `features/rides/memberMerge*`, `useMemberMerge.tsx`, `mergeQuestions.ts`, `components/MergeWaitDialog.tsx`, migration `*member_merge_into_own_ride*`, `supabase/tests/member_merge_ride.sql` (REQ §13.175 d: a member takes someone along from the siddur). Migration `*ride_members_move_merged*`, `supabase/tests/ride_members_move.sql`, `e2e/ride-members-edit.spec.ts`, `lib/rideMoveAgreement.ts`, `components/RideMoveAgreementHost.tsx`, `features/rides/relatedRide.ts` (REQ §13.179: anyone on a ride moves it, "דיברת עם X?" first, a pickup joins the way back). The ride sheet's summary mode for an editable ride (REQ §13.171) is `RideDetailSheet.tsx` (`ride-editing.spec.ts` resizes on the grid now, `anyone-edits-rides.spec.ts` opens the form from it).
`src/features/rides/carHandover*`, `components/CarHandoverNotice.tsx`, `components/RideCarHandover.tsx`, `src/features/requests/rowHandover*`,
migrations `*ride_car_neighbours*`, `supabase/tests/car_handover_notes.sql` ("be back on time" note, REQ §13.108 f).
Migrations `*ride_move_settles_ride_change*`, `supabase/tests/ride_change_settles.sql` (REQ §13.166, O31-1: moving the requester's or a party's ride settles a pending member ride-change request — accepted when the ride reaches the asked car and hours, else cancelled `ride_moved` and re-accepted by a later matching move; the party's notice is removed).
Migrations `*ride_shorten*`, `*ride_change_shorten*`, `supabase/tests/ride_shorten.sql` (REQ §13.203: asking another member to make room only after talking — return earlier / leave later / give up, for a moved ride and a new waiting-list round trip; accept applies in one step, decline and a request leaving the waiting list change nothing; a ride with a companion cannot be asked; `e2e/make-room-request.spec.ts`: the form's waitlisted round trip asks the driver in the way to leave later, accepted from the inbox, placed; paths `features/rides/useMakeRoom.tsx`, `makeRoom.ts`; the push link `/inbox?change=` — unit `RideChangeAnswers.test.tsx`).
Migrations `*draft_release_keeps_host_ride*`, `*cancelled_ride_closes_planning_shadows*`, `*archive_ended_unpublished_weeks*`, `supabase/tests/production_fixes_2026_11_01.sql` (REQ §13.173, production 2026-11-01: withdrawing a guest keeps the host's draft ride; a cancelled ride closes its planning shadows; an ended unpublished week is archived).

**Automated**:
- Vitest: `npx vitest run src/features/siddur src/features/rides/driverWanted.test.ts src/features/rides/carHandover.test.ts src/features/requests/rowHandover.test.ts src/components/WeekGrid.test.ts src/components/WeekGrid.gestures.test.tsx src/components/weekGridCars.test.ts`
- SQL: `selected_day_publication.sql`, `day_car_swap.sql`, `car_swap_from_hour.sql` (REQ §13.180: swap from an hour on), `car_swap_repeat_notice.sql` (REQ item 244: every swap tells the riders, one unread notice per ride), `fixes_2026_11_16.sql` (REQ item 245: triage fixes — guest leaving reads as leaving, freed-car hours/cause/link, Sadran form save, guest return waiver, handover hours), `car_handover_notes.sql`, `my_upcoming_rides.sql` (the "my rides" read: same visibility as the old people filter), `week_board_rides.sql` (the week read of siddur/board: identical rows and content to `v_board_rides` for every role and every week in the database), `week_parts.sql` (PF1 DC2b: the one-call week read names every readable `requests` column, is invoker, every part answers, a part fails alone; equality with the former separate calls is the API-level `weekparts` section of `scripts/test-api.mjs` / `scripts/qa/week-parts-oracle.mjs`), `ride_rows.sql` (SW1: stored ride rows — archived weeks keep their history on renames / place and setting changes, a direct change to an archived ride still updates it, a read inside the writing transaction builds fresh, a cancelled ride loses its row; stored = fresh build everywhere else is the oracle)
- Playwright: `npx playwright test --grep "@siddur"`

**QA script**:
1. As `member1`, open the published/live week's siddur. Use the title switcher to change weeks,
   toggle the eye menu's table view, and confirm the archive lists a past week read-only.
2. Confirm a **private/temporary car's row is shown only on days it actually has a ride** (REQ
   §13.80) — pick a day with no ride on a private car and confirm its row is simply absent; a
   shared car's row stays even with no ride that day.
3. Confirm sliding labels (day/time) render correctly at phone width (412×915) and desktop.
4. As `member2` viewing another department's published siddur (read-only, lift-finding, REQ
   §13.52), confirm car names show but no lockbox code (§13.79), and no draft/unpublished data.
5. Resize an owned ride on an already-published day; confirm a shadow-collision prompts explicit
   driver consent rather than silently overwriting another ride.
6. Drag one car's header onto another's for a published, non-past day; confirm the confirmation
   dialog lists what moves, the swap succeeds, and everyone but you gets notified (REQ §13.92).
7. Give a ride on a published day a follow-up ride on the same car (another member, a Sadran
   reservation or a car move) starting within the week's turnaround (never under 30 minutes) after
   it ends: the driver/requester sees an amber "!" line on `/my`, the Home card and the ride sheet
   ("X takes the car at HH:MM — return on time"); the next ride's driver sees "the car arrives from
   X's ride at HH:MM". Nothing shows for an unpublished next day, a cancelled ride, the member's
   own next ride or the next day of the same multi-day request (REQ §13.108 f). No e2e spec yet —
   covered by `car_handover_notes.sql`, the API suite and unit tests.

**Coverage gap**: no spec directly asserts the private-car-hidden-on-idle-days behavior on either
grid (item 2) — `hideIdleTemporaryCars()` is unit-tested in `weekGridCars.test.ts` but not via e2e.

**Unpublished days (REQ §13.155)**: `e2e/unpublished-day.spec.ts`, SQL `unpublished_day_requests.sql` — in a partly published
week an unpublished day is stamped "טרם פורסם" (phone list, desktop table, `/my` week column) and refuses a member's request
(`day_not_published`).

**REQ**: §13.42, §13.56, §13.80, §13.92, §13.108, §13.155.

### my-week — My rides week view (`/my?view=week`), profile default, experimental Google calendar

**Paths**: `src/features/requests/myWeek/**` (`assignLanes`, `dayColumns`, `myWeekItems`, `MyWeekView`,
`MyWeekSwitcher`, `MyWeekItemSheet`), `src/features/calendar/**` (experimental Google calendar), `src/features/member/useExperimentalFeatures.ts`, `public/_headers`,
`src/pages/HomePage.tsx`, `src/pages/MyArchivePage.tsx`, `src/pages/ProfilePage.tsx`, `components/TemplateSuggestions.tsx`
(`TemplateSuggestionActions`), `src/features/proposals/useOpenProposal.ts`; `src/i18n/he.member.ts`;
migration `*my_rides_week_view*`; `supabase/tests/request_anchors.sql` (TEST 8).

**Automated**:
- Vitest: `npx vitest run src/features/requests/myWeek src/features/calendar`
- SQL: `request_anchors.sql` (own-row `profiles.my_rides_week_view`, anon cannot read), `rls_smoke.sql` (TEST 18 column classification)
- Playwright: `npx playwright test --grep "@my-week"` — `named-on-request.spec.ts` (REQ items 296–297: asked before filing the same hours, told when it is cancelled), `my-rides-options.spec.ts` (REQ §13.177 c/d: filed-for-others and co-parent options, not painted as mine on /my and the siddur), `act-on-others.spec.ts` (REQ item 278 b/c, DP1-8: a ride filed in someone else's name tells them; the filer cancels it from "my rides" once placed and the person is told — the full actor × action grid is the API suite's "others" section, `scripts/qa/lib/actOnOthers.mjs`), `ride-editors.spec.ts` (REQ §13.202: Profile "מי יכול/ה לערוך את הנסיעות שלי" names an editor — one inbox message, no push; the editor sees the owner's request only with "הצגת נסיעות של אנשים שנתנו לי הרשאת עריכה" and removes it, the owner is told; on the siddur the owner's ride sheet offers "עריכת הבקשה של X" and "בטל נסיעה" — suite `supabase/tests/ride_editors.sql`, unit `RideEditorsCard.test.tsx`, paths `features/member/components/RideEditorsCard.tsx`, migrations `*ride_editor*`, `*co_parents_edit_rides*`, `*guardian_reads_child_requests*` — a co-parent edits without being named; a guardian reads requests their child is on), `unpublished-day.spec.ts`

**QA script**:
1. As `member1`, open `/my`, tap "שבוע". Expected: seven day columns headed like "א׳ 11.10", sideways
   scroll and the +/- zoom work; a published ride I am on shows "<car> · <route>".
2. Tap a ride block (same sheet as the siddur), a request block (its row with edit / withdraw), a
   dotted "הצעה" block (use / snooze / stop) and an orange "מחכה לתשובה שלך" block (opens the proposal).
3. Two overlapping items on one day sit side by side.
4. In an open week tap twice on empty space: the new-request form opens with that day, start and end.
   On `/my/archive` (week switcher -> ארכיון) nothing happens and only rides show.
5. Profile -> "תצוגת שבוע ב״הנסיעות שלי״" on: `/my` opens as the week view; "רשימה" on `/my` only
   changes this visit.
6. (Local dev build, or a build with `VITE_GOOGLE_CLIENT_ID`.) Profile -> "אפשר תכונות ניסיוניות" off: no
   calendar button next to the eye. On: calendar button -> "יומן לדוגמה" (dev) or connect Google (unverified-app
   notice) -> events show faintly behind the week: hours + location by default, all-day events as "כל היום ·"
   bands at the top, overlapping events side by side, rides and requests equally see-through at the default. Tick
   participants / notes, switch "צבעי היומן" on (each calendar's own color, still faint) in light and dark mode;
   "עזר ראייה" towards "שקוף יותר": rides and requests fade equally and the events behind show; towards "אטום
   יותר": rides and requests become equally solid; "רגיל" returns to the middle; the choice stays after a reload.
   Reload: "הצגת היומן שלי" (Google) brings the same calendars back. "ניתוק היומן": the events disappear. Nothing
   on `/my/archive`.
7. A request with "להגיע עד" shows that line on its week block. Drag a waiting / filed request to another day
   and resize its end: the card list shows the new times and "להגיע עד" moved by the same amount; a multi-day or
   time-window request does not drag; a day before today refuses the drop.

**Coverage gap**: no Playwright spec yet for the week view (hand-off to `e2e-tester`); test ids:
`my-display-menu-trigger`, `my-view-list`, `my-view-week`, `my-week-view`, `my-week-grid`, `my-week-switcher`,
`my-week-option-this|next|past`, `my-week-hint`, `profile-experimental`, `calendar-dialog`,
`calendar-connect`, `calendar-disconnect`, `calendar-reconnect`, `my-calendar-button`, `calendar-sample`,
`calendar-field-hours|location|participants|notes`, `calendar-use-colors`, `calendar-visibility-aid`; blocks carry `data-ride-id` and `data-kind`.

**REQ**: §5.5, §13.91 (the lead adds the week-view item, owner request 2026-10-11 — add it here).

### board — Board (Sadran): drag/drop, reservations, policy chip/score

**Paths**: `src/features/sadran/board/**`, `applySolve.ts`(+test), `unmetStatuses.ts`(+test),
`requestDelta.ts` (+ test), `log/**` (change log, REQ §13.161), `export/**`, `api.ts`, `hooks.ts`, `keys.ts`; `src/components/WeekGrid.tsx`,
`weekGridCars.ts`; `src/lib/time.ts`(+test — the board's hot date helpers, O28-8); `src/solver/**` (shared fan-out); `src/i18n/he.sadran.ts`; migrations matching
`*board*`, `*coordinator*`, `*ride_edit*`, `*day_readiness*`, `*car_chain*`, `*car_swap*`, `*undo*`, or
content-matching `v_board_rides`/`publish_siddur`; `src/components/CarSwapDialog.tsx`(+test),
`WeekGrid.carSwap.test.tsx`, `src/features/carSwap/**`; `e2e/board.spec.ts`, `board-mobile.spec.ts`,
`board-coordination.spec.ts`, `board-drafts.spec.ts` (REQ §13.94 drafts; REQ §13.138 "כן, כבר סיכמנו" + "שלח את כל ההצעות"), `merged-ride.spec.ts` (REQ §13.94 merged ride = one block, unmerge), `merge-verdict.spec.ts` (REQ §13.108 e: merge popup takes the server's `merge_preview` verdict), `merge-long-detour.spec.ts` + `supabase/tests/merge_long_detour.sql` + migration `*merge_long_detour_and_wait*` (REQ §13.175: a long detour is the Sadran's call, a merge may stretch the host ride to the guest's time), `merge-non-driver.spec.ts` (REQ item 267: a non-driver's driverless הקפצה merged by hand past a long detour; a trip with its own stop asks "עצירות שלא ייכללו"; Vitest `skippedGuestStops`, solver `multiStop.test.ts`), `supabase/tests/merge_skipped_stops.sql` + migration `*merge_skipped_stops*` (REQ item 267 c–e: the guest's "הנסיעה לא עוצרת ב…" line, `request_skipped_stops`, the stated stop hours in `week_parts`; Vitest `clampFlexToStops`, `movedPastStopHour`), `supabase/tests/rider_places_off_route.sql` + migration `*rider_places_off_route*` (REQ item 267 f: a rider's get-on / off place leaving the route - the ask, the one notice, the mark; Vitest `offRoute.test.ts`), `supabase/tests/silent_drops_6_7.sql` + migration `*silent_drops_6_7*` (REQ item 267 g/h: the publish notice's waiting-way and no-driver lines; a guest off a changed host route waits again and is told), `pilot-p2-trip-type-placement.spec.ts` (REQ §13.117: an unmet request changed to a drop-off is placed on a free car), `export.spec.ts`, `weekly-permissions.spec.ts`, `ride-editing.spec.ts`, `large-trunk-waiver.spec.ts` (REQ §13.111 a: confirm/decline the small-car waiver on a hand drop), `round-trip-ask.spec.ts` (REQ item 251, RT1: a stretched ride that looks like a round trip asks about the way back — yes puts the guest on both ways, no is remembered; Vitest `src/features/sadran/board/roundTripAsk.test.ts`), `one-way-pair-drop.spec.ts` (REQ item 241, R20H3: "לשבץ את שתיהן" places both one-way legs; a leg from where the car is not standing asks "לשבץ בכל זאת?" and is placed), `plan-b-cycle.spec.ts`,
`car-swap.spec.ts`, `multi-stop.spec.ts`, `live-changes.spec.ts` (REQ §13.118: a pending merge keeps the host ride editable, a volunteer driver is replaced in one step); `src/features/rides/servedOf.ts`,
`src/features/rides/components/RideRouteStops.tsx`, `src/lib/routeStops.ts` (multi-stop rides
display, REQ §13.93, step O6); `src/features/rides/components/RideRoute.tsx`, `src/lib/rideRoute.ts`(+test) (ride route twin and display, REQ §13.94); `src/lib/weekSettings.ts`(+test) (week turnaround/dwell override, REQ §13.108 a).

**Automated**:
- Vitest: `npx vitest run src/features/sadran/board src/features/sadran/applySolve.test.ts src/features/sadran/unmetStatuses.test.ts src/features/sadran/requestDelta.test.ts src/features/sadran/log src/features/sadran/export src/lib/rideRoute.test.ts src/lib/weekSettings.test.ts`
- SQL: `board_live_events.sql` (REQ item 233, R20M1: the strip lists others' published-day events after the marker, one per kind, newest first — joined, cancelled, driver handed/left, proposal expired, freed car placed; the viewer's own action and an unpublished day are left out; `mark_board_seen`; the `week_parts` part; a member refused; e2e `board-live-events.spec.ts`)
- SQL: `reservation_overlap.sql` (REQ item 285, DB3-R: a ride over an empty / named שמירת זמן asks `ride_over_reservation`; keep (drawn behind), shorten, split around a ride in its middle, remove, join — each told as approved; a new empty reservation over rides asks `reservation_over_rides`; a multi-day ride asks too; a טיפול over booked rides asks `maintenance_over_rides` until confirmed; the turnaround beside a reservation stays), `proposal_reservation_answers.sql` (the board's drop outside a request's hours: the answer saved on the shift proposal is applied with it — join through the link in the Sadran's name, keep, shorten; declined leaves the reservation; no answer refuses sending). Vitest: `src/lib/reservationQuestion.test.ts`, `src/features/sadran/board/reservationOverride.test.ts`, `src/lib/rpc.reservationQuestion.test.ts`, `src/components/ReservationQuestionHost.test.tsx`, `src/features/rides/underlayRides.test.ts`
- SQL: `ask_plan.sql` (REQ items 287/288: plan guard — a Sadran without the admin's switch, a member; the dry run leaves nothing; stale and refused plans change nothing; apply = one `board_plans` row and txid, undo/redo/undo restore the week incl. a removed companion without a "you were added" notice; a person not talked to → draft, agreed → applied and undone). Vitest `src/lib/askFix.test.ts` (alternatives: near-copies dropped, at most 3, the private history hint, step refs), `src/lib/askFixAgent.test.ts` (the `ask-fix` edge function with a fake Gemini: `check_plan` → dry run with ids, refusals back to the model, the forced answer and "answer now", the fallback model, the run log), `policyScore.test.ts` (score before → after per alternative); `ask_plan.sql` (7) served before → after, (8) the run log: author only, a hand-made plan is not a pick, kept a month, (9) a step with one hour keeps the ride's length. Model quality: `scripts/ai-eval/fix/run.mjs` (8 cases, by effect through the dry run; spends Gemini quota — owner's OK). Showcase: `scripts/qa/ai3-crowded-data.json` with `qa:showcase --data`.
- SQL: `board_undo.sql`, `supabase/tests/reservations_neutral.sql` (REQ §13.195, TODO UN1: `undo_board_change` restores an unassign — same ride, link, status — and nets out its held notice; redo; refused when changed since, another person's change, outside the board's tables, already notified; a car swap and a cancel-with-close undone; a 12-action chain — driver, passengers, time, swap, unassign, cancel, each twice in a different order — undone last-first, the week exactly as before each action and nothing sent)
- SQL: `on_behalf_requests.sql` (REQ §13.127–§13.129: an owner moves any ride onto the private car; a driver hands the ride to a driving companion; a member files for another member; the private car chosen in the form takes the ride; a ride that started today is still moved/noted; the filer, companions and people on the ride edit, an unrelated member is refused; withdraw = requester/filer; the owner puts a request they filed on their private car, the borrower drives and adds passengers, a published-day edit keeps the private car; REQ §13.206: a one-way trip on my private car from the form and from /my, busy / free-text refused), `plan_switch.sql` (REQ §13.126 h: the Sadran's plan A ⇄ plan B switch — published day: notice, placement, plan A refused without a car; unpublished: silent), `keep_car_at_destination.sql` (REQ §13.126 g: a keep-car two-way הקפצה lands on one car, connected, and a trip from the destination takes the waiting car; refused on other trips / for non-drivers), `qa_run12_package_a.sql` (REQ §13.120: freed-offer failsafe, merge leg/window refusal + person-overlap warning, named publication conflicts, driverless publish gate; e2e `publish-driverless-conflicts.spec.ts`), `p4_live_changes.sql` (REQ §13.118: a member cancelling a chauffeur ride frees its car; replace a volunteer driver), `todo_board_semantics.sql`, `coordinator_planning.sql`, `solve_semantics.sql`, `car_chain_healing.sql`, `car_location_midnight.sql` (production 2026-12-21: a ride starting at Sunday 00:00 does not decide where its car starts the week — `car_location_at` / `car_location_excluding` / `car_start_locations` count rides started strictly before the instant), `day_car_swap.sql`, `origins_chain.sql`, `qa_run1_proposals.sql`, `qa_run1_cancel_waitlist.sql` (QA run 1 fixes: proposals/merges/chain, cancellation/waiting list/status), `placement_features.sql` (REQ §13.101: luggage needs a large trunk, set_ride_driver, duplicate withdraw/restore, own-car placement, published-day edit, freed car to the contested group), `week_settings_source.sql` (REQ §13.108 a/b: week turnaround override, 60-minute unknown travel), `luggage_waiver.sql` (REQ §13.111 a: every manual placement path refuses with `needs_large_trunk` without `allow_small_trunk` and waives with it; merge_preview waivable verdict; waived request moves/merges/swaps later; automatic paths stay strict; editing luggage clears the waiver), `tow_hitch.sql` (REQ §13.200: a towing request is auto-placed only on a car with the hitch, a manual drop asks with `needs=['tow_hitch']` and waives with the flag, one hitch per ride (`tow_taken_by`), both needs in one refusal, merge/swap waivable verdicts, editing `needs_tow_hitch` clears the waiver, `NO_CAR_FITS_TOW_HITCH`; e2e `large-trunk-waiver.spec.ts` tow case; solver `towHitch.test.ts`), `driver_reminder.sql` (REQ §13.191: "leave in 30 minutes" to the driver of someone else's ride, pickup/drop-off copy, once, the profile switch), `member_new_drop_off.sql` (REQ §13.192: a member's new הקפצה on a published day is placed on a free car, driverless legs wait for a driver, the Sadran is told; no car → waiting list), `short_turnaround.sql` (REQ §13.190: a member's move or request ends less than the turnaround before the car's next ride after "תיאמתם עם X…?"; X is told; a real overlap stays refused; a multi-day request's last day, TG2), `series_turnaround.sql` (REQ §13.77: no turnaround between legs of one series; a series leg still needs it next to an ordinary ride or another series' leg); Vitest `src/lib/smallTrunk.test.ts`, `src/lib/luggageWaiver.test.ts`
- Playwright: `npx playwright test --grep "@board"`

**QA script**:
1. As `sadran`, open the board for the `open`/`solving` week. Drag an unmet round-trip request
   onto a car column; confirm a ride is created there and the unmet count drops.
2. Run "auto-solve remaining" (kebab menu); confirm rides are placed and the policy chip shows
   "{policy name} · גרסה {n}" with a live score percentage.
3. Move a ride to another car via the sheet's car selector; confirm it persists after reload.
4. Confirm a private/temporary car's board row is likewise hidden on days it has no ride (REQ
   §13.80, same rule as the siddur).
5. As a weekly-assigned member (not permanent Sadran), confirm board access is limited to their
   assigned week only; a permanent Sadran retains access to all weeks.
6. Download the week as an Excel workbook from the kebab menu; confirm the three sheets (בקשות /
   סידור / ניקוד בפרסום).
7. Remove the return leg of a relay pair (or the out leg from under a standing return leg);
   confirm the edit succeeds and the remaining leg becomes a standalone chauffeur ride (needs a
   driver) with no relocation ride created — or, if no car is free at either end, the request
   goes back to the unmet list (REQ §13.93, 2026-10-04 — supersedes the relocation-ride
   behaviour of §13.89). Claim the chauffeur ride as a volunteer; confirm a later matching leg
   re-pairs both into ordinary relay legs.
8. As the Sadran, drag one car's header onto another's on an unpublished day; confirm the swap
   applies with no notifications, and that a multi-day series leg offers "whole ride" vs "only
   this day" (REQ §13.92).
9. Open a ride sheet for a ride whose request declared stops; confirm the route-per-leg section
   with estimated times, and that an unmet/placed card shows "· N עצירות" only when N > 0 (REQ
   §13.93 "Multi-stop rides").
10. Drag an unmet request with "ציוד רב" onto a car without a large trunk; confirm "צריך תא מטען גדול ...
    לשבץ בכל זאת?", that "ביטול" places nothing and "לשבץ בכל זאת" places it, and that its card then
    reads "ציוד רב — ויתור על תא מטען גדול" (REQ §13.111 a). Repeat with moving a ride that carries
    such a request, a merge onto a small car (popup note, then the confirmation on send/draft) and a
    car swap that would put it on a small car.
11. (REQ §13.118) Click a block marked "· מאוחד" whose proposal was sent: the host ride's own sheet opens with the banner "ממתינה תשובה על צירוף של …"; change the driver or times there; "פתיחת ההצעה" opens the proposal. On a ride with a volunteer driver, pick another member under "החלפת הנהג/ת המתנדב/ת": the driver changes in one step. Drag one day of a placed multi-day request to another car: confirm moves every day; a car busy on any day refuses and nothing moves.

**REQ**: §13.42, §13.80, §13.84, §13.89, §13.92, §13.93, §13.111, §13.118.

### proposals — Proposals & /p/:token

**Paths**: `src/features/proposals/**`, `src/features/sadran/proposals/**`,
`supabase/functions/answer-proposal/**`; `src/i18n/he.sadran.ts`, `he.member.ts`; migrations
matching `*proposal*`; `e2e/proposal.spec.ts`, `proposal-retry.spec.ts`, `board-coordination.spec.ts`, `board-drafts.spec.ts`, `merged-ride.spec.ts`,
`one-way-consent.spec.ts`, `sadran.spec.ts`, `plan-b-cycle.spec.ts` (REQ §13.112 a/f: the `alternative` proposal, its token page and application).

**Automated**:
- Vitest: `npx vitest run src/features/proposals src/features/sadran/proposals src/pages/ProposalTokenPage.test.tsx`
- SQL: `proposal_day_boundary.sql`, `proposal_replacement.sql`, `withdraw_settles.sql`, `proposals_offline.sql` (REQ §13.138 a/b/d: "כן, כבר סיכמנו" on any day, `send_draft_proposals`), `send_all_one_notice.sql` (R24M1: one combined `proposal_received` per person per "send all", a line and answer link per proposal), `own_request_leads.sql` (R24B5: a person's own request on a ride takes them off another request there as a companion, its requester told), `held_notices.sql` (REQ §13.138 c/e/g/h: board notices held, flushed once with the final result, publish block, reminder; SA2: `preview_send_all` renders without sending, `send_all_board_changes` skips an unticked item), `proposal_dependencies.sql` (REQ §13.138 f: waiting proposals, withdrawal when the blocker is declined, swaps applied together), `qa_run14_proposals.sql` (R14B5: an accepted shift on an unpublished day is told, a re-offer reads from the booked time, declining it keeps the booking; R14B8: `outcome_hidden` on an unpublished day), `qa_run13_proposals.sql` (R13B11: a הקפצה shift with both times places both legs; R13B14: a ride placed on an unpublished day is a draft; R13B18: a merge of a leg the request does not have is refused), `proposal_links_ended.sql` (REQ §13.160, O28-1/3/4: withdrawing keeps the link's token and answering it is refused, housekeeping scrambles ended tokens once after 30 days and its daily block runs once a day (REQ §13.163); a withdrawn/expired offer leaves every inbox with its pending push, the replacement stays quiet while the earlier offer was never opened; archiving a week withdraws its drafts)
- Playwright: `npx playwright test --grep "@proposals"`

**QA script**:
1. As `sadran`, from the board, drag a request beyond its declared flexibility to create a shift
   proposal; open "פרטי ההצעה ווואטסאפ" and confirm the WhatsApp deep link text/phone are correct.
2. Open the sent proposal's `/p/<token>` link in a fresh browser context with **no session**;
   confirm it answers without sign-in and the response is binary (accept/decline only — no
   counter-proposal, no free-text note, REQ §13.46).
3. Decline via the "found another solution" (`external`) path and opt out of freed-slot offers for
   that week; confirm the Sadran sees `proposal_answered` (only the sender, not every Sadran on
   duty — REQ §13.67).
4. Attempt to create a Sadran-composed merge proposal on an already-**published** day; confirm it
   is refused (`proposal_day_public`) — only `ask_to_join` proposals are exempt.
5. Resend/replace a sent proposal; confirm the old link cannot be answered and says "נשלחה הצעה חדשה במקומה — בדקו את ההודעה האחרונה".
6. (REQ §13.160) Withdraw a sent proposal from the board: the member's old `/p/<token>` link says "ההצעה בוטלה על ידי הסידור" (not "הקישור אינו תקין") and the offer is gone from their inbox; let one expire: "ההצעה פקעה …".

**REQ**: §13.24, §13.29, §13.46, §13.67, §13.160.

### ride-passengers — Ride passengers (one list per ride)

**Paths**: `src/lib/ridePassengerSummary.ts`(+test), `ridePublicDetails.ts`(+test),
`src/features/rides/ridePeople.ts`(+test), `addPassengers.ts`(+test), `api.ts`, `hooks.ts`, `keys.ts`,
`components/AddPassengersDialog.tsx`, `RidePassengersList.tsx`, `RidePublicNotesEditor.tsx` (moved from siddur, R8);
`src/features/siddur/components/RideDetailSheet.tsx`;
`src/features/sadran/board/reservationPeople.ts`(+test), `components/RidePassengersEditor.tsx`,
`RideSheet.tsx`; `src/features/requests/components/JoinableRidesDialog.tsx`; `src/i18n/he.member.ts`,
`he.sadran.ts`; migrations matching `*ride_passenger*`, `*ride_people*`, `*unified_ride_people*`;
`e2e/board.spec.ts` (free-text reservations); REQ item 246 h (passengers along the route): `src/features/rides/rideStretches.ts`(+test), `components/RidePartsPicker.tsx`, `RidePersonDialog.tsx`, `RideStopsView.tsx`, `RidePassengersList.test.tsx`, `src/features/requests/riders.ts`(+test), `components/requestForm/RequestRidersField.tsx`, migrations `*ride_people_parts*`; SD1 (REQ item 256): `src/features/rides/rideTimes.ts`(+test), `components/RideDetailsView.tsx`, `e2e/ride-details-view.spec.ts`.

**Automated**:
- Vitest: `npx vitest run src/features/rides/rideTimes.test.ts src/features/rides/rideStretches.test.ts src/features/rides/rideSummary.test.ts src/features/rides/components/RidePassengersList.test.tsx src/features/requests/riders.test.ts src/lib/ridePassengerSummary.test.ts src/lib/ridePublicDetails.test.ts src/lib/rideCoordinatorNotes.test.ts src/features/siddur/ridePeople.test.ts src/features/siddur/addPassengers.test.ts src/features/sadran/board/reservationPeople.test.ts`
- SQL: `ride_passengers.sql`, `ride_stop_add.sql` (REQ item 289: a new stop along the way — gaps, timing, detour question, notices), `ride_stop_remove.sql` (REQ item 289 i: removing a stop — preview riders, keep / take off, hours kept, one merged notice, added-then-removed not mentioned; Vitest `RemoveStopDialog.test.tsx`), `qa27_stop_edit_notices.sql` (QA run 27, REQ item 293: a Sadran's edit that places a booked request again tells nobody still on it "cancelled" — inbox or board-held — and the requester once; a stop on an unpublished day tells no member; before/after times on the rush-hour clock; a moved get-off place told as new and old place; joiners on the way back not told to a way-there rider; Vitest `StopHoursEditor.test.tsx`: the stop's hour on the 5-minute grid), `ride_people_parts.sql` (REQ item 246 h: stops view data, editing who rides which part, places on `add_ride_passengers`, seats per stretch), `seats_person_once.sql` (CM1, REQ item 260 a: the same requester / a companion who is another request's requester / the same child counts once in the probe and the write, someone else is refused; Vitest `dropValidity.test.ts` `mergedSeatNeed`), `chain_merge.sql` (CM1, REQ item 260 b: the same person's two trips in sequence chain - either one dropped on the other, `before` / `after`, the stored route, the base first, seats skip the dropped leg, unmerge restores the base's hours, the base leaving clears the chain, no chain without a shared person or with overlapping trips; Vitest `mergeProposal.test.ts` `chainRouteText`, `memberMerge.test.ts` own-ride target, `mergeAffected.test.ts` (QA run 22 R22B9/U3: the merge question names only trips whose times move; the popup route names only the joiner's own pickup / drop-off); e2e `chain-merge.spec.ts`: the Sadran's board drop and a member's edit-mode drag both make the chained ride, and with someone on the day trip only both pick "לאסוף מ…" → `before_via`), `chain_merge_via.sql` (CM1 phase 3, REQ item 260 c: the one-trip question's two answers with routes and times, `app.chain_via` → `before_via`, the stored route visits home twice, the companion gets on at the second visit in the seats and `ride_stretches`, the `after_via` mirror, over the detour limit only reported (`detour_problem`, never refused), no question without such people; Vitest `ChainOneTripChoice.test.tsx` (a long answer stays selectable with the warning)); CM1 phase 4 (REQ item 260 d): Vitest `src/features/rides/chainSuggest.test.ts` (neighbour detection), e2e `chain-merge.spec.ts` "offered to chain them" (the Sadran's placement next to the day trip, a member's move in edit mode), `riders_off_route.sql` (REQ item 248: a removed stop with people on it asks (`riders_off_route`, names / places), nothing saved; the yes clears their places (request riders and people added on the ride); the change notice line; `ride_stretches` `short`; Vitest `src/features/rides/seatShortfall.test.ts`), `leave_merged_ride.sql` (REQ item 229; the "לקצר" shrink, REQ item 238 f: `qa20_low_bugs.sql` TEST 5, Vitest `src/features/rides/useLeaveNoDriver.test.tsx`, e2e `merged-ride-parts.spec.ts` R20B15, reached through "אני לא נוהג/ת בנסיעה הזו", REQ item 239 a), `qa20_fixes.sql` (REQ item 230)
- Playwright: `e2e/ride-details-view.spec.ts` (REQ item 256: the board's ride details per person / per route, a definite conflict, the view remembered).
- Playwright: `npx playwright test --grep "@ride-passengers"` — `e2e/passengers-along-route.spec.ts` (REQ item 246 h: the stops view and people summary, the Sadran makes a passenger "רק הלוך", "+ נוסע/ת" getting on midway, a one-way guest leaves); `e2e/add-passenger-request.spec.ts` (REQ item 261, PS1: "+ נוסע/ת" asks about the member's own request — no = a plain seat that closing the request keeps, yes = the request joins the ride); `e2e/remove-rider-choices.spec.ts` (REQ item 283 b/c, PR1: the driver takes off a rider on their own request — the three choices, the told line, with their people / alone / only out)

**QA script**:
1. As `sadran`, create a manual reservation ("שמירת זמן") and name a department member plus a
   child on it; confirm the first named person becomes the driver, and that person sees the ride
   in their own "my rides" and gets notified (`outcome_changed`/`reservation_added`).
2. Open a ride's people list (either on the board's `RideSheet` or the siddur's
   `RideDetailSheet`); confirm requester, companions, named children, guest names and any directly
   added (`ride_passengers`) people all appear in **one** list, ordered driver-first then by name,
   with no visual distinction between "filed via request" and "added directly" (REQ §13.85).
3. Cancel the ride fully; confirm every listed person (not just the driver) gets a cancellation
   notice with day/time/destination/car and who cancelled (REQ §13.68).

**Coverage gap**: no spec opens the "+ נוסעים" dialog on either sheet, and no spec names people on
a manual reservation — `board.spec.ts`'s "free-text reservations" test only covers the
no-named-people path (per `docs/E2E_AUDIT_2026-09-14.md`).

**REQ**: §13.82, §13.85.

### publication — Publication & scores

**Paths**: `src/features/sadran/publish/**`, `lastUsedPolicy.ts`(+test); `src/solver/**` (shared
fan-out); `src/i18n/he.sadran.ts`; migrations matching `*publish*`, `*siddur_version*`,
`*publication*`, or content-matching `v_board_rides`/`publish_siddur`; `e2e/sadran.spec.ts`,
`waitlist-groups.spec.ts`, `export.spec.ts`, `plan-b-cycle.spec.ts` (publishing waits for a pending plan-B proposal), `publish-autofill-series.spec.ts` (REQ §13.115: per-day autofill places a whole series; the picker pre-ticks only solved days).

**Automated**:
- Vitest: `npx vitest run src/features/sadran/publish src/features/sadran/lastUsedPolicy.test.ts`
- SQL: `selected_day_publication.sql`, `board_drafts.sql` (draft proposals block publishing, discard/withdraw RPCs, re-solve keeps draft merge hosts), `merged_rides.sql` (ride route, merge apply window, `unmerge_request`, shift places/stops, manual handover), `split_ride_companion.sql` (owner 2026-11-09: a merged ride's passenger split off into a waiting request of their own; refusals, seat, stops, notices, host passenger), `merge_open_merges_seats.sql` (R16B8: open merges onto one ride share its seats — a second merge that fits only alone is refused until the first is discarded), `proposals_copy_and_series_span.sql` (REQ §13.101: per-reader proposal/outcome copy, joined-ride notices, `series_span` fewer days, large-luggage merge refusal), `qa_run2_proposals.sql` (REQ §13.102: pending proposal answerable across publication, impossible one withdrawn + Sadran told, merge reason codes, split merge on two rides, no empty/non-change copy, external-accepted notice, placed -> external withdrawn, publish notice per changed ride old -> new), `qa_run3_proposals.sql` (REQ §13.103: a driver assigned to the host never makes an accepted merge stale, members who accepted are told when it falls through, return-only merge copy/preview stop time, split merge through a sent proposal extended by the other leg, old -> new in shift/merge texts), `qa_run4_proposals.sql` (REQ §13.104: one time source for a merge — `merge_preview` joiner times = the joiner's text = the host's window, the joiner keeps own stops and learns where the ride continues, old -> new + added minutes in every proposal title, no-driver copy, expired proposal answers `proposal_expired`), `qa_run5_proposals.sql` (REQ §13.105: a one-leg shift places only that leg, a member's notice never links a Sadran page, an accepted external resolves every unplaced leg of a series, a car at the same times is not "if we move", `join_drop_off_legs` by hand, fewer days down to a single day), `p3_notices.sql` (REQ §13.116, pilot fix round P3: no outcome notice before a day is published — the `enqueue_notification` gate; an ask-to-join on a private car is sent to its owner; the driver of a shared ride is told on an ask-to-join; fellow passengers told when one leaves; `proposal_viewer_merge` per reader; non-driver merge copy), `e2e/proposal-merge-view.spec.ts` (the `/p` page per reader of a merge with the server's `merge` block stubbed; external buttons), `qa_run5_publish.sql` (REQ §13.105 e: readiness counts external/denied as answered and accepted external proposals as not pending, the `published` notice lists one line per ride with pickups and without external legs under a title naming the member's days, notice dates/times carry the weekday, `ask_to_join` notice variants)
- Playwright: `npx playwright test --grep "@publication"`

**QA script**:
1. As `sadran`, open `/publish` for a `solving` week with unanswered proposals/missing drivers.
   Expected: **actual conflicts** on the selected days block publishing; unanswered
   requests/proposals and missing drivers require explicit confirmation instead ("Only ready days"
   excludes them). Click the collision count and confirm it cycles through affected rides.
2. Publish specific days only (`p_days`); confirm siddur/board/proposals treat only those days as
   public — a proposal can still be created for an unpublished day of the same week.
3. Confirm publishing settles leftovers: every still-unresolved round-trip request that a free
   shared car can take is auto-approved, and whatever's left clusters into contested waiting-list
   groups (REQ §13.75) rather than sitting first-come-first-served.
4. Confirm the diff/version screen shows "גרסה {n}" history and a "סיכום השינויים מהגרסה הקודמת".

**REQ**: §13.47, §13.66, §13.75.

### solver — Solver (placement, mileage/carChoice, suggestions)

**Paths**: `src/solver/**`, `src/features/solverBridge/**`, `supabase/functions/on-ride-cancelled/**`;
migrations matching `*polic*`, `*fairness*`, `*mileage*`, `*apply_solver_result*`, `*pair_one_way_legs*`,
`*route_minutes*`, `*route_helpers*` (route minutes/km for multi-stop legs, REQ §13.93, step O6);
`supabase/tests/fixtures/one_way_pairing_cases.json` + `scripts/test-pairing-parity.mjs` +
`src/solver/__tests__/oneWayPairingParity.test.ts` (one-way pairing golden cases, run against both the
solver and SQL `pair_one_way_legs`; the SQL side is the last step of `db:test`); `supabase/tests/multi_stop.sql`;
`e2e/auto-approve.spec.ts`, `freed-slot.spec.ts`, `board.spec.ts`; `scripts/qa/**` (the QA simulation: week generator,
real-solver regression, QA CLIs, `race.mjs` for two Sadrans at once — docs/QA_SIMULATION.md); `scripts/replay/**` (re-running a production week on a
local replay stack and comparing it with the production solve — scripts/replay/README.md); `scripts/debug/**` (`npm run debug`: a local debug copy of production on its own stack, ports 6073/6073x — scripts/debug/README.md; unit `scripts/debug/lib.test.mjs`).

**Automated**:
- Vitest: `npx vitest run src/solver src/features/solverBridge`
- SQL: `solve_semantics.sql`, `solver_stale_input.sql` (hardening 2026-10-29: `apply_solver_result` refuses a payload whose `state_fingerprint` — read by `gatherSolverContext` before the input — no longer matches, `stale_input`; `solver_state_fingerprint` for the week's managers only), `car_mileage.sql`, `multi_stop.sql`, `ride_day_end.sql` (REQ §13.140: a ride end after 23:59 is cut to 23:59 on insert/update; Vitest `ridesPastDayEnd` in `src/features/sadran/applySolve.test.ts`)
- Playwright: `npx playwright test --grep "@solver"` (indirect coverage only — the solver itself is
  pure and has no UI of its own; these specs exercise it end to end)
- **Extended (opt-in, disposable stack only):** `npm run qa:regression -- --seed 7` (or `QA_REGRESSION=1 QA_API_URL=<disposable api> npm run db:test`) generates the seeded QA week, solves it with the real solver, applies it as the QA Sadran and checks the invariants (docs/QA_SIMULATION.md §5). CI's database job runs it as a non-blocking "Extended" step.
- **API-level (docs/TODO.md U1/U1a; disposable stack only, and always on in CI's database job via `QA_API=1`):** `node scripts/test-api.mjs` (or `QA_API=1 QA_API_URL=<disposable api> npm run db:test`) drives real RPCs as signed-in seeded users through PostgREST: cancel as passenger / chauffeur requester / driver (R5B1); member `submit_request` -> edit with `expected_version` -> `withdraw_request`; Sadran `create_proposal` (merge, shift) -> `send_proposal` -> members `answer_proposal` in-app -> applied; `publish_siddur` then a plain member reads the rides (RLS); member `add_ride_passengers`/`remove_ride_person` and `swap_day_cars`; Sadran `mark_car_move`, `set_ride_driver`; freed slot (`cancel_ride` -> `resolve_freed_offer` -> `claim_freed_slot` -> `approve_claim`, lone-candidate auto assign); `submit_series_request` -> `shorten_series`; per-role negatives (a member cannot publish, propose, send, approve, move a car, assign a driver); last, `weekparts` (PF1 DC2b): on every week the cases filled, each part of `week_parts()` equals the separate API call it replaced, for the Sadran and two members (`scripts/qa/week-parts-oracle.mjs`; standalone it walks every member of a local stack). Fixtures use random far-future weeks; a published week keeps its immutable `siddur_versions` row. Every server-side QA bug gets a case here. `supabase/tests/qa_run5_cancel.sql` (REQ §13.104: R5B1 cancel as non-driver, R5B7 volunteer-driver notices, R5B10 accepted-then-withdrawn proposal on a driverless ride notifies member + Sadran).
- **After any change under `src/solver/**`**: `npm run functions:bundle` (CI diff-checks
  `supabase/functions/_shared/solver.js` against the source).

**QA script**:
1. As `sadran`, run the solver on an `open` week with several competing requests; confirm the
   admin-editable priority policy weights change the resulting order (policy score visible on the
   board and in the priority-policy admin screen — "מדיניות דירוג הבקשות").
2. Confirm mileage/carChoice balancing (REQ §13.84): when two shared cars are otherwise tied for a
   request, the solver prefers the one with lower rolling 4-week + this-solve mileage; confirm this
   never overrides preferred car/seat fit/availability/usual car, and never forces a manual move —
   it only shows as a visible reason on the assignment.
3. Confirm a relay pair, a merge, and a split-legs suggestion each produce the correct proposal
   type (shift / merge / external / deny) per SOLVER §3.15.
4. Confirm the solver never displaces an already-placed ride automatically (only as a
   before-publish suggestion) and that `matchFreedSlot` / `try_auto_approve` never displace either.

**REQ**: §13.5, §13.14, §13.16–§13.24, §13.58, §13.63–§13.65, §13.84.

### notifications — Notifications & push

**Paths**: `src/features/inbox/**`, `src/pages/InboxPage.tsx`, `src/lib/notificationEvents.ts`(+test) (event metadata mirror of SQL `notification_event_meta`), `src/lib/push.ts`, `src/sw.ts`, `src/i18n/he.ts` and `supabase/seed.sql` (notification copy / template rows),
`supabase/functions/push-dispatch/**`; `src/i18n/he.member.ts`; migrations matching
`*notification*`, `*notify_*`, or content-matching `enqueue_notification`; `e2e/device-setup.spec.ts`.

**Automated**:
- Vitest: `npx vitest run src/features/inbox`
- SQL: `notifications_semantics.sql`, `named_riders_told.sql` (REQ item 296), `sadran_digest.sql` (REQ item 255, SN1: a member's changes queued, one "שינויים בבקשות" per Sadran per tick, a settled change and the requester's own notice not counted, waiting requests only with the profile switch), `qa20_low_bugs.sql` (REQ item 238: one late notice for a multi-day request, no "previous car released" without a car, `deny_accepted`, an origin proposal only when it would apply; REQ item 239 b, TEST 6: a one-leg merge names the uncovered leg; 239 d, TEST 7: `ride_busy_people`), `status_notifications.sql`, `changelog.sql` (REQ §13.139: "מה חדש" once per entry, never pushed), `chain_self_proposal.sql` (a chain proposal to the person whose two trips they are, `merge_chain_self`), `companion_own_part.sql` (a companion off at a stop / riding one way reads their own hours, `person_ride_span`), `publish_one_notice.sql` (R13U9, REQ §13.148: one notice per member per publish — lapsed offers as lines, no per-proposal expiry notice to the publishing Sadran, new days and republished changes together), `offer_replaces_notice.sql` (REQ §13.148 b: a new offer on the same request replaces the earlier offer notices and is quiet while none was opened; a held "placed" update on a ride cancelled before sending is dropped), `leave_notices_merge.sql` (R14B10: several leavers of one ride give a rider one notice naming all, inbox only while the earlier one is unopened; an opened one stays); `member_edit_companions.sql` (R16B12: a member's placed edit tells the named companions, old -> new); `ride_edited_notices.sql` (REQ §13.169: the department switch opens editing to every member; a request-form save tells each rider but the editor one `ride_edited` with the change lines, folded while unread, gone when undone, push per `push_on_ride_edits` with a `replace:` tag; the who chip moves the request to the driver; other screens keep their older notices) and e2e `anyone-edits-rides.spec.ts`; `draft_holds.sql` (REQ §13.161 b: an open shift draft frees its ride's old time and holds its own; a decline whose old time was taken releases the ride, never a double booking; R16B4: a one-leg draft of a הקפצה holds that leg's ride only and applies that leg only); `close_request.sql` (REQ §13.162: board ride cancel keeps or closes each request with one notice per member, unmet-card close, closed requests out of freed-car offers and contested groups, series close/restore, restore deletes the inbox notice + pending push or the held board notice and tells the member only when the closing notice was seen (O29-2 (2)), "ממשיך/ה בנסיעה" keeps a merged ride for the continuing requests (O29-2 (3)), member refused; cross-department in `department_isolation.sql`); `publish_one_notice.sql` also covers R14B3/R14B4 (publishes in separate calls merge while unread, an opened notice stays, one line per ride); e2e `changelog.spec.ts` (inbox message + `/changelog` from the profile's version line); Vitest `src/features/changelog`, `scripts/changelog-check.test.mjs`, `qa_run13_rides.sql` (R13B12: the driver cancels — the ride takes the guests' times, a guest who drives takes over; R13B19: a guest leaving pins the ride with a reason; R13M5: a passenger cancelling their own seat, `join_other_ride` moves a held ride's guest and their named guest to another ride)
- Playwright: `npx playwright test --grep "@notifications"` (real push delivery is manual-only per
  `.claude/agents/e2e-tester.md` — specs assert the inbox row / template text, not a real push)

**QA script**:
1. As `member1`, trigger any of the 24 canonical events (e.g. submit late → "flagged" notice, or
   have `sadran` send a proposal) and confirm an inbox row appears with the seeded template's
   title/body and the correct deep link (`notification_default_url()`).
2. Mute a category in profile settings; confirm that event no longer creates an inbox row for that
   member (Sadran-role events stay unmutable while assigned).
3. Confirm a full ride cancellation notifies **every** served member individually, not just whoever
   cancelled (REQ §13.68), and `proposal_answered` reaches only the sender (`proposals.created_by`,
   REQ §13.67).
4. On a supported device, dismiss the home-screen install prompt and confirm it does not reappear
   on refresh (device-setup flow feeding push permission).

**REQ**: §13.30, §13.41, §13.61, §13.67, §13.68.

### planning — Planning ahead (month view, draft requests, helper)

**Paths**: `src/features/planning/**`, `src/pages/PlanningPage.tsx`, `src/pages/ReservationFormPage.tsx`, `src/features/calendar/monthBlocks.ts`,
`useCalendarMonthEvents.ts`, `src/i18n/he.planning.ts`, `src/solver/rules/plannedAhead.ts`; migrations matching `*reservation*`,
`*planned_ahead*`, `*template_schedule*`.

**Automated**:
- Vitest: `npx vitest run src/features/planning src/features/calendar/monthBlocks.test.ts src/solver/rules/__tests__/plannedAhead.test.ts src/features/requests/components/TemplateSuggestions.test.tsx`
- SQL: `planning.sql`, `request_templates.sql`, `department_isolation.sql`
- Playwright: `npx playwright test --grep @planning` (`e2e/planning.spec.ts`)

**QA script**:
1. From the telescope menu beside the eye open "תכנון קדימה"; tap a day ~6 weeks ahead and file a "טיוטת בקשה"; the day shows a count.
2. As another member open that day: the draft request shows with its details, without edit/cancel.
3. In "מתי הכי פנוי?" pick days: at least one day always gets a star; switch to "טיוטות + שימוש רגיל".
4. When the draft's week opens it shows on /my as a suggestion: "לא צריך" cancels it, "הגש/י" files it.
5. Zoom the month (− / +, pinch); with the experimental calendar on, tapping a day lists its events in full.

**REQ**: §13.154.

### stats — Statistics

**Paths**: `src/features/stats/**`, `src/features/policyView/**`, `src/pages/PolicyPage.tsx` (the member policy view, REQ §13.133); `src/i18n/he.admin.ts`, `he.sadran.ts`; migrations matching
`*stats*`. No dedicated Playwright spec exists yet (see coverage gap).

**Automated**:
- Vitest: `npx vitest run src/features/stats src/features/policyView`
- SQL: `department_stats.sql`, `policy_week_alignment.sql`
- Playwright: none yet — **manual-only** until a spec is added.

**QA script**:
1. As `admin` or `sadran`, open "סטטיסטיקה" and pick a date range (capped at 400 days, inclusive
   Jerusalem-calendar). Confirm the five metrics render: utilization ("שיעור ניצולת"), sharing
   tiles, same-day-cancellation tile, hour-of-day bar list, weekday bar list.
2. Confirm the ride-type pie and weekly-unmet chart match what the seeded/fake-week data would
   produce (cross-check against `department_stats.sql`'s fixtures if in doubt).
3. Confirm policy score by week appears once a week has been published with scores.

**Coverage gap**: `docs/E2E_AUDIT_2026-09-14.md` item 6 — no spec visits the stats screen at all.

**REQ**: §13.78.

### admin — Admin catalogs (cars, destinations, ride types, policies, settings, members, departments)

**Paths**: `src/features/admin/**`, `src/features/fleet/**`, `src/features/diagnostics/**` (client errors, `/admin/errors`; preference counts, `/admin/preferences`, REQ item 225), `src/pages/admin/**`,
`supabase/functions/destination-route/**`; `src/i18n/he.admin.ts`; migrations matching `*admin*`,
`*catalog*`, `*member_identity*`, `*department_membership*`, `*origin*`, `*place_distances*`, `*place_texts*`, `*travel_refresh*`
(cars' base location / members' default origin / `place_distances`, REQ §13.93, steps O2/O3; the weekly place/travel refresh, REQ item 290);
`e2e/admin.spec.ts`, `admin-department.spec.ts`, `admin-errors.spec.ts`, `department-context.spec.ts`, `destinations-drop-points.spec.ts` (REQ §13.112: the "נקודת הקפצה" switch and column, admin and Sadran).

**Automated**:
- Vitest: `npx vitest run src/features/admin src/features/fleet src/features/diagnostics`
- SQL: `admin_member_fixes.sql`, `admin_department_membership.sql`, `department_catalogs.sql`,
  `member_identity.sql`, `origins_schema.sql`, `weekly_travel_refresh.sql` (REQ item 290: after the window closes a typed place is linked — a placed request's stops and round-trip destination too, never a placed one-way's destination; `week_travel_todo` lists the week's consecutive list-place pairs with no stored drive and the places with no coordinates; `store_week_travel` stores coordinates / home presets / pairs once; `refresh_week_travel` runs once per close, again after a reopen, and calls `destination-route`; Vitest `destination-route.test.ts` the `refresh_week` mode), `place_linking.sql`, `preference_stats.sql` (REQ item 225: one row per device, admin-only read), `ignored_place_texts.sql` (REQ §13.152: ignored typed texts — Sadran/admin only, normalized key, one per text; creating an approved place links waiting requests, never archived-week ones)
- Playwright: `npx playwright test --grep "@admin"`

**QA script**:
1. As `admin`, from "ניהול מחלקות, חברים, רכבים, יעדים ומדיניות העדיפויות", create a car with a
   seat config, a destination, and a policy version; confirm each shows up in its list/history tab.
2. Edit a member's details and assign them as a weekly (non-permanent) Sadran; confirm the
   distinction from a permanently-promoted Sadran (REQ §13.9's driver-is-requester default,
   permissions scoped correctly).
3. As `admin`, join/leave a department through the member editor; confirm display name vs Google
   name behavior.
4. As `member1`, switch the department context selector to a department they don't belong to;
   confirm it's read-only (catalogs/Maps route estimates require the owning department).
5. As `admin`, open `/admin/errors` ("שגיאות באפליקציה"): the list shows recent browser errors
   (time, user, version, page, expandable stack); a member cannot open the route.
6. As `admin`, open `/admin/preferences` ("העדפות החברים"): profile settings counted out of all members, device settings
   counted over devices that reported in the last 30 days (open the app as a member first so their device reports).

**REQ**: §13.2, §13.8, §13.25.

### car-care — Car care

**Paths**: `src/features/carCare/**`, `src/features/cars/**`; `src/i18n/he.member.ts` (`carCare.*`,
`carPage.*`), `he.admin.ts`; migrations matching `*car_care*`, `*car_issue*`, `*car_responsible*`,
`*car_admin*`, `*can_manage_car*`, `*car_odometer*` (REQ item 150 a/c), `*car_task*` (b); `src/features/carTasks/**`, `src/i18n/he.carTasks.ts`; `src/features/carsOverview/**`, `src/i18n/he.carsOverview.ts`, `src/pages/CarsOverviewPage.tsx` (all-cars dashboard `/cars`, REQ item 150 e); `src/features/admin/members/**`;
`e2e/car-care.spec.ts`, `e2e/car-page-details.spec.ts` (car page by relevance, in-place edits, handling an open issue, REQ item 257; with `src/lib/plate.ts`, `*car_corporation*` / `*update_car_issue*` migrations, `supabase/tests/car_issue_manage.sql`), `e2e/car-admin.spec.ts`, `e2e/car-tasks.spec.ts`, `e2e/cars-overview.spec.ts`, `e2e/car-checklist.spec.ts` (handover checklist, `*car_checklist*` migrations, `src/i18n/he.carChecklist.ts`, `src/pages/CarChecklistEditorPage.tsx`); `e2e/car-guides.spec.ts` ("איך עושים…" guides, REQ item 259: `*car_guides*` migrations, `supabase/tests/car_guides.sql`, `src/i18n/he.carGuides.ts`, `src/pages/CarGuideTopicsPage.tsx`); private car owners (REQ item 227): `*car_owner*` migrations, `src/lib/carOwners.ts`, `supabase/tests/car_owners.sql`, `e2e/car-owners.spec.ts`; who else may use a private car (REQ item 263): `*private_car_use_scope*` migration, `supabase/tests/private_car_use_scope.sql`, the same spec.

**Automated**:
- Vitest: `npx vitest run src/features/carCare src/features/cars src/features/carTasks src/features/carsOverview src/lib/plate.test.ts`
- SQL: `car_care_semantics.sql`, `car_administration.sql`, `car_tasks.sql`, `car_checklists.sql`, `car_guides.sql`, `car_owners.sql`, `private_car_use_scope.sql`, `car_replacement_history.sql`, `car_replaced_days.sql`, `car_issue_manage.sql`, `department_isolation.sql`
- Playwright: `npx playwright test --grep "@car-care|@car-admin|@car-tasks|@car-checklist|@car-guides|@car-owners|@car-page"`

**QA script**:
1. As `member1`, from a car's page report a problem ("דיווח על תקלה"), choosing a category (אור
   אזהרה / תקלה מכנית / תקלת תאורה / נזק לרכב) and description; confirm "תודה, הדיווח נשלח
   לאחראי/ת הרכב" and that the car's responsible person (or, absent one, every admin) sees it.
2. Log a tire fill ("מילאתי אוויר בצמיגים") across all five positions (front-left/right,
   rear-left/right, spare) with a 3-state legend (תקין / הוספתי 2–5 PSI / הוספתי מעל 5 PSI);
   confirm all five are required.
3. Log a wash ("שטפתי את הרכב"); confirm the celebration toast and a history row.
4. As the car's responsible person or `admin`, open "היסטוריה" on the car page, filter by
   date/kind, and export to Excel ("ייצוא לאקסל"); confirm the exported sheet matches the filtered
   history.
5. As `admin`, `/admin/members` → a member's editor: switch "מנהל/ת רכבים" on for a department. As that
   member, `/my` still lists only the cars they are personally responsible for; on a shared car's page
   (not theirs) "תיקון הקילומטראז׳" is offered, and on a private car's page the page stays read-only.
6. Open a car's report dialog → "קריאת קילומטראז׳": the last reading shows; save a higher number; a
   lower one is refused ("הקילומטראז׳ נמוך מהקריאה האחרונה…"). The history tab lists readings and
   corrections; the Excel export has a "קילומטראז׳" sheet.
7. Guides (REQ item 259): as a car admin add a required topic on `/cars/guides/<dept>`; the car page
   and `/cars` say "חסר מדריך: …". As the car's responsible person write it on the car page ("כתיבה",
   "+ שלב", ↑↓, "העתקה מרכב אחר" with the same "יצרן ודגם" first). As a member open it from the car menu and
   from the "איך עושים…" chip on `/my`: tap, swipe and buttons move one step; "הצגה כרשימה"; "סיום".

**REQ**: §13.69, §13.70, §13.71, §13.72, §13.73, item 150 (a), (c), item 257, item 259.

### maintenance — Scheduled car maintenance

**Paths**: `src/features/fleet/**` (`maintenance.ts`, `MaintenancePeriodDialog`, `CarMaintenancePanel`,
`useMaintenanceGridEditing`), `admin/cars` `MaintenanceScreen`/`IssuesScreen`, `WeekGrid` bands;
migrations matching `*maintenance*`; `supabase/tests/scheduled_maintenance.sql`; `e2e/maintenance.spec.ts`.

**Automated**:
- Vitest: `npx vitest run src/features/fleet src/components/WeekGrid.maintenance.test.tsx`
- SQL: `scheduled_maintenance.sql`, `department_isolation.sql`; API: `QA_API=1 npm run db:test` (section "maintenance")
- Playwright: `npx playwright test --grep "@maintenance"`

**QA script**:
1. As the car's responsible member open the car page: "טיפול הבא" line; "תקופת טיפול" → a period over several days.
2. On the siddur (wide screen / table view) and on the board the period is a hatched band in the car's
   column, with no icon. Responsible member, Sadran and admin drag it, resize by the top/bottom handle
   or click it; another member sees it read-only.
3. Extend a period over a booked ride: the ride is flagged, the driver and the Sadran are notified;
   shorten it back: the flag clears.
4. `/admin/issues`: "העבר לטיפול" on an issue asks for the end only (start = now); `/admin/cars` shows
   "טיפול הבא".
5. In a live week request a ride at a time a car is inside a period: never placed on it.

**REQ**: §6.3, §13.114.

### auth — Auth / onboarding / roles

**Paths**: `src/features/auth/**`; the shell and landing (`src/app/router.tsx`, `AppShell.tsx`,
`landing.ts`(+test), `LandingRedirect.tsx`, `routes.ts`(+test), `src/features/member/routes.tsx`, `lazyPages.ts`, `src/pages/LoginPage.tsx` — REQ §13.87/§13.91; the public `/privacy` and `/terms` pages, `src/pages/LegalPage.tsx`, `src/i18n/he.legal.ts`/`he.legalDocs.ts` — REQ §13.130); migrations matching `*identity*`,
`*weekly_sadran_permissions*`; `e2e/auth.spec.ts`, `device-setup.spec.ts`,
`weekly-permissions.spec.ts`, `smoke.spec.ts`.

**Automated**:
- Vitest: `npx vitest run src/features/auth src/app`
- SQL: `weekly_sadran_permissions.sql`
- Playwright: `npx playwright test --grep "@auth"`

**QA script**:
1. Sign in via "התחברות עם Google" (or the local dev email/password form) as a seeded member;
   confirm the landing is the published siddur on a first visit (and the last opened of siddur /
   my rides afterwards — same for a Sadran/admin, REQ §13.87) with the four bottom tabs (הסידור / הבקשות שלי / הודעות / פרופיל), plus a
   fifth Sadran tab while assigned.
2. Attempt sign-in with an email not on the `member_invites` allow-list; confirm the "ממתין לאישור"
   page appears, promising no email — check back or ask the Sadran (REQ §13.13/§60).
3. Confirm a weekly-assigned Sadran only manages their assigned week/board, while a permanent
   Sadran retains access to all weeks and operational settings.
4. Signed out, the sign-in page shows "סידור רכב", the generic description (no community name) and the
   links "מדיניות פרטיות" / "תנאי שימוש"; both open without signing in, "English" switches to `?lang=en`,
   the email is a mailto link, "חזרה לאפליקציה" returns to sign-in. Signed in, the profile footer links
   to both and "חזרה לאפליקציה" returns to the app.

**REQ**: §13.13, §13.25.

### edge-functions — Edge functions

**Paths**: `supabase/functions/**` (`push-dispatch`, `answer-proposal`, `on-ride-cancelled`,
`destination-route`, `_shared` bundled solver).

**Automated**:
- Vitest: none directly (edge functions run on Deno) — `npm run functions:bundle` bundles
  `src/solver` and runs `supabase/tests/bundle_solver.test.mjs` (a plain-Node/Deno smoke test, not
  Vitest).
- SQL: exercised indirectly through the suites that call these functions
  (`notifications_semantics.sql` for push-dispatch shape, `solve_semantics.sql` /
  `one_way_lifecycle.sql` for on-ride-cancelled).
- Playwright: no dedicated tag — see the area whose flow calls the function (**notifications** for
  `push-dispatch`, **proposals** for `answer-proposal`, **solver**/**waitlist** for
  `on-ride-cancelled`, **admin** for `destination-route`).

**QA script**:
1. After any edge function change, run `npm run functions:serve` locally and smoke-test its one
   flow (e.g. cancel an assigned ride and confirm `on-ride-cancelled` fires the freed-slot match).
2. Confirm `/p/<token>` answering (`answer-proposal`) still needs no sign-in.
3. Confirm `npm run functions:bundle` was run and the bundle diff is committed if `src/solver`
   changed.

**REQ**: §13.35, §13.36, §13.37.

### live-sync — Live updates: change counters, version check, Realtime

**Paths**: `src/features/liveSync/**` (`watcher.ts` state machine, `invalidation.ts` lean key set, `useWeekChangeWatch.ts`, `api.ts`, `realtime.ts`), `src/lib/tabId.ts` / `src/lib/ownRefresh.ts` + `src/integrations/supabase/client.ts` (O28-8: a page skips the second reload its own broadcast would cause), `src/lib/queryPolicy.ts` (retry rule, `NOT_MOVED_BY_WEEK_CHANGES` — REQ §13.163), migrations matching `*week_change*` / `*wcs*`, `supabase/tests/week_change_seq.sql`, `e2e/live-sync.spec.ts`, the screens that mount the watch (`SiddurPage.tsx`, `HomePage.tsx`, `BoardScreen.tsx`, `PublishScreen.tsx`), `supabase/config.toml` (`[realtime]`).

**Automated**:
- Vitest: `src/features/liveSync` — timings with fake timers (60 s live / 15 s without, 30 s hidden disconnect, immediate check on visible/online, 500 ms broadcast debounce, 0–3 s member jitter, backoff + one refusal report, 3 s grace for the page's own broadcast) and the exact lean key set per scope; `src/lib/tabId.test.ts`, `src/lib/ownRefresh.test.ts`.
- SQL: `week_change_seq.sql` — one bump per transaction (90 statements; one statement over 90 rows; a real `publish_siddur`), unpublished day / draft ride → `seq` only, published day / flush / phase change → `public_seq`, catalogs → department counter, rolled-back subtransaction → nothing, RLS and grants on the counters, and (D2) the Realtime messages and `realtime.messages` authorization.
- Playwright: `@live-sync` (`e2e/live-sync.spec.ts`).

**QA script**:
1. Two devices: the Sadran changes a ride on a published day; the member's open siddur and "my rides" show it within a few seconds, without reload.
2. Two Sadran tabs on one board: a change in one appears in the other.
3. A change on an unpublished day does not refresh members' screens; publishing that day does.
4. Block the websocket (devtools → network → block `/realtime/`): changes still appear within ~15 s.
5. Leave a tab in the background for more than 30 s, change something elsewhere, bring the tab back: it catches up at once.
6. One change on the board (add a passenger, move a ride): the network tab shows the week reloaded once, not twice; a second Sadran tab still updates.

**REQ**: item 149.

### themes — Themes (Profile → מראה) and the neutral grid scope

**Paths**: `src/themes/**` (`color.ts`, `derive.ts` readability floor, `apply.ts` storage/apply, `registry.ts`, `presets/*`), `src/hooks/useTheme.ts`, `src/components/ThemeBackdrop.tsx`, the Profile picker (`src/features/member/components/ThemePicker*`, `CustomThemeEditor*`), `src/index.css` (neutral tokens, `.theme-grid-neutral`, `html[data-theme=…]` rules), `src/main.tsx`, `e2e/themes.spec.ts`.

**Automated**:
- Vitest: `src/themes/themes.test.ts` — neutral tokens mirror `index.css`; every preset (light + dark) and ten deliberately bad custom picks pass the readability check after derivation (text 4.5:1 / high visibility 7:1, fills 4.5:1, marks 3:1, borders); light-only presets resolve to neutral dark; the picker's component tests.
- Playwright: `@themes` (`e2e/themes.spec.ts`) — screenshots of siddur, board, /my and the request form under every theme in light and dark.

**QA script**:
1. Profile → מראה: pick each preset in light and dark; text, buttons, badges and the request form stay readable.
2. השומר הצעיר / כיף / רגוע in dark mode look exactly like the neutral dark, without decoration.
3. The siddur and the board grids look identical under every theme.
4. Custom: yellow primary on white → "הותאם לקריאוּת", the app stays readable; reset returns to neutral colours.
5. Decoration only in the background; it stops moving under "כבה אנימציות".

**REQ**: item 196.

### rls-security — RLS / security

**Paths**: `src/integrations/supabase/types.ts`, `src/lib/rpc.ts`, `src/lib/enums.ts`(+test), `scripts/test-db.mjs`; migrations matching `*rls*`, `*helpers*`, `*secure*`, `*grant*`, `*protect*`, `*guard*`,
`*access_code*`, `*permission*`, `*revoke*`, `*department_scope*`, `*status_department_guard*`; `supabase/schema-current.sql` (generated); `eslint.config.js`.

**Automated**:
- Vitest: none directly (enforced by ESLint rules — `no-restricted-syntax`/`-imports`/`-globals` in
  `eslint.config.js`, covered by `npm run lint`).
- SQL: `rls_smoke.sql` (every table has forced RLS, no `using (true)` on writes, no `for all`
  policies, TEST 14 checks function grants, TEST 18 pins every column of the tables readable
  across departments), `hardening_semantics.sql`, `qa_run2_placement.sql` (REQ §13.102 placement: free-gap offers, partial-leg freed-slot placement, chain flags, probe_only, one late notice — none to the Sadran who filed it, R13B15 —, child overlaps), `qa_run6_car_location.sql` (QA run 6 group F: trip-type change only where the car is, driverless car move decides location, a chauffeur-leg move keeps its shape, fewer days to the last day sends real times), `qa_run5_placement.sql` (REQ §13.105 placement: chauffeur ride at the car's own place, pickup from X on a car standing at X as one relay ride, short contested wait connects), `qa_run4_placement.sql` (REQ §13.104 placement: manual הקפצה connect, relay-pair demand guard, short drop-off + pickup in one ride, chauffeur pickup drive, driverless rides flagged, one-leg cancel, placed count), `qa_run3_placement.sql` (REQ §13.103: car move, series shortening, passenger-left notice, busy volunteer, placed-late notice, ask-to-join, connected הקפצה vs demand, no unservable groups, machine-code refusals), `department_isolation.sql` (every browser-facing
  SECURITY DEFINER RPC called as department A with department B's ids must refuse; fails on an
  unclassified new RPC; `requests` status guard incl. a signed-in second party declining a proposal)
- Playwright: no dedicated tag — RLS gaps normally surface as a 403/permission-denied inside
  whichever area's own spec exercises the affected table/RPC.

**QA script**:
1. After any RLS/grant change, run `npm run db:test` and specifically watch `rls_smoke.sql`,
   `hardening_semantics.sql` and `department_isolation.sql` output. A new RPC must be classified in
   `department_isolation.sql`; a new column on a cross-department-readable table in TEST 18.
2. As a member of a different department, confirm you cannot read another department's draft data,
   only its published siddur (read-only, REQ §13.52), and confirm lockbox codes stay
   department-scoped (REQ §13.79).
3. Confirm phone numbers reach the client only through `phone_of()`/`profile_phones()` rules (own /
   admin / Sadran / shares a ride) — never a plain `select` on `profiles.phone` (except
   `joinable_rides_for_request()`'s deliberate `driver_phone` exposure, REQ §13.83).
4. Confirm an admin cannot delete rides/requests from the client — only cancel/withdraw.

**REQ**: §13.4, §13.79.

### request-history — Request history: the Sadran traces a request, members see closed requests and what happened

**Paths**: `src/features/requests/requestTimeline.ts`, `closedByWeek.ts`, `components/RequestHistoryDialog.tsx`,
`components/ClosedRequestsList.tsx`, `src/pages/MyHistoryPage.tsx`, `src/features/sadran/log/**`; migration
`*request_history*`; `supabase/tests/request_history.sql`; `e2e/request-history.spec.ts` (REQ §13.204 b–d).

**Automated**:
- Vitest: `npx vitest run src/features/requests/requestTimeline.test.ts src/features/requests/closedByWeek.test.ts src/features/sadran/log`
- SQL: `request_history.sql` (filed / placed / moved / car changed / taken off / closed with reason; the note never comes back; another member refused), `department_isolation.sql` (cross-department refused)
- Playwright: `npx playwright test --grep "@request-history"` — `request-history.spec.ts`

**QA script**:
1. As the Sadran open the change log and type a member's name. Expected: every request of theirs this week —
   placed as asked, withdrawn, closed — the flexibility switch hides while searching.
2. Open "איך הגענו לכאן" on a row: lines with day, time and who — filed, waiting list with its reason, placed on a
   car with hours, moved / car changed, notices sent.
3. Board: an unplaced card's ⋮ → "היסטוריית הבקשה", and a ride's sheet → סיכום → "היסטוריית הבקשה" under a request
   open the same story.
4. As a member withdraw a request. Expected: on `/my` its week ends with a folded "בקשות שנסגרו (1)"; the row is
   struck through with "הוסרה על ידך"; "מה קרה?" shows filing and withdrawal with your name.
5. `/my` → היסטוריה: "בקשות שנסגרו" by week on top, past rides below, each with "מה קרה?".
6. A request the Sadran closed with a reason: the member's "מה קרה?" shows the reason; the note to the Sadran
   never appears.

### ask-in-words — Ask in words (AI1): opt-in, the chat, the ask edge function, the conversation record

**Paths**: `supabase/functions/_shared/askPrompt.ts`, `askNormalize.ts`, `supabase/functions/ask/**`,
`scripts/ai-eval/**`, `src/features/ask/**`; migrations `*_ask_*`; `supabase/tests/ask_semantics.sql`; `e2e/ask-in-words.spec.ts`, `e2e/ask-siddur-question.spec.ts`, `e2e/admin-ask-review.spec.ts`, `src/pages/admin/AskReviewPage.tsx` (REQ item 258).

**Automated**:
- SQL: `ask_semantics.sql` (only an admin opts in; hide switch and disclaimer need access; 👎 and closing only on
  one's own conversation; a closing request must be the member's own, in the conversation's department; evaluation
  cases admin-only; housekeeping deletes after one month; RLS own rows / admin all, no direct writes),
  `department_isolation.sql`, `rls_smoke.sql`
- Vitest: `npx vitest run src/lib/ask.test.ts` (the handler with a fake Gemini: refs instead of ids, follow-ups from the
  stored or sent draft, refusals, limits before the model, failed calls recorded with a code; context calendar in
  Israel time; normalize follow-ups and flags)
- SQL (also): `ask_semantics.sql` (9) the turn RPCs (access, owner, department, 12 / 60 limits, service role only), (10)
  `ask_context` (access, own department, own rides only, no notes)
- Vitest (app): `npx vitest run src/features/ask` (draft → form values: places by list name else text, names through the
  function's refs and never guessed, 15-minute grid, an edit changes only what the draft changes, the sent/diff record
  without the note; the card's rows, "? חסר", the last turn's changes, "מתי חוזרים?", the ride chips)
- Playwright: `npx playwright test --grep @ask-in-words` (the function mocked in the browser: "+" → disclaimer →
  card → "רק הלוך" → the form filled in → sent; the conversation goes `to_form` then `done` with the request; no
  working key → the option greyed out; "one complex sentence": every detail one ride can hold — stops with hours,
  people getting on / off one leg, leave-there hour, seats, needs, flexibility, ride type, car, repeat, plan B, the
  details for everyone — reaches the stored request; `admin-ask-review.spec.ts`: the admin's `/admin/ask` — a 👎 turn
  listed under its filter, its conversation opened, added to the evaluation set with a corrected field; "sending
  straight from the card" (`ask_direct_send` on): "שליחה" files the request without showing the form, a missing
  field opens the form and files nothing)
- Vitest (review): `npx vitest run src/features/ask/askReview.test.ts` (which turn carries 👎 / flagged / corrected /
  abandoned, problems first, the draft in the evaluation format, field values as words or JSON)
- Prompt quality (not CI, calls Google): `node scripts/ai-eval/run.mjs --model <id>`; production cases
  `node scripts/ai-eval/pull-prod.mjs` (read-only) then `run.mjs --model <id> --prod`

**QA script**:
1. As admin open a member in `/admin/members` and turn on "גישה ל״לכתוב במילים״". Expected: as that member "+"
   offers "מילוי טופס" / "לכתוב במילים".
2. As that member turn off "לכתוב במילים בכפתור +" in the profile. Expected: "+" opens the form directly again.
3. A member the admin did not opt in sees only the form; the `ask` edge function refuses them.
4. As the opted-in member: "+" → "לכתוב במילים" → the disclaimer once → write "בנימינה מחר עד 10". Expected: the card
   ("? חסר" for what is missing, "מתי חוזרים?"); "אישור ← לטופס" opens the regular form filled in with
   "💬 מולא מהשיחה" on top; sending works as usual.
5. "להאריך את הנסיעה שלי ביום X בשעה" with two rides that day. Expected: "לאיזו נסיעה?" chips; after picking, "שינוי
   בנסיעה" old → new; "אישור ← לטופס העריכה" opens that request's edit form with the change applied.
6. "לבטל את הנסיעה שלי מחר". Expected: /my opens with that request's own cancel confirmation.
7. With no `GEMINI_API_KEY` (or a wrong one) on the function. Expected: "לכתוב במילים" greyed out, "לא זמין כרגע".
8. As admin open `/admin/ask` (admin home card "שיחות ״לכתוב במילים״"). Expected: last month's turns, problems first;
   the filters narrow the list; "פתיחת השיחה" shows every message of it; "הוספה לסט הבדיקה" opens the fields prefilled
   from what was understood — fix one, save, the row shows "בסט הבדיקה". A member opening `/admin/ask` is sent back.

## Known coverage gaps (do not silently "fix" — flag to QA as manual-only)

Carried over from `docs/E2E_AUDIT_2026-09-14.md`, still true as of this writing:

- **new-request-window**: no spec clicks the actual `NewRequestButton` to assert its per-phase
  label/state; no spec opens "שינוי מועד סגירת הבקשות".
- **stats**: no spec visits the stats screen at all.
- **ride-passengers**: no spec names people on a manual reservation or opens the "+ נוסעים" dialog.
- **siddur** / **board**: no spec directly asserts the private-car-hidden-on-idle-days rule (unit
  tested in `weekGridCars.test.ts`, not e2e).

When one of these gaps is closed with a new spec, update this file's QA script (mark the step as
automated) and add the new spec + tag to `test-map.json` in the same change.
