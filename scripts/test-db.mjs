import { readFileSync, readdirSync } from "node:fs";
import { execFileSync } from "node:child_process";

const config = readFileSync(new URL("../supabase/config.toml", import.meta.url), "utf8");
const projectId = /^project_id\s*=\s*"([^"]+)"/m.exec(config)?.[1];
if (!projectId) throw new Error("Missing Supabase project_id");
const container = process.env.SUPABASE_DB_CONTAINER ?? `supabase_db_${projectId}`;

// PF1 oracle (docs/PF1_PLAN_2026-11.md §3 A2): at the end of every suite, inside its transaction and before its
// rollback, `board_rows()` is compared with `v_board_rides` for several viewers on whatever data the suite built.
const oracle = readFileSync(new URL("../supabase/tests/_board_rows_oracle.sql", import.meta.url), "utf8");
function withOracle(file) {
  const sql = readFileSync(new URL(`../supabase/tests/${file}`, import.meta.url), "utf8");
  const at = sql.lastIndexOf("\nrollback;");
  if (at < 0) throw new Error(`${file}: no final "rollback;" to run the board_rows oracle before`);
  return `${sql.slice(0, at)}\n${oracle}${sql.slice(at)}`;
}
const SUITES = ["rls_smoke.sql", "admin_member_fixes.sql", "solve_semantics.sql", "todo_board_semantics.sql", "one_way_lifecycle.sql", "proposal_replacement.sql", "live_quick_one_way.sql", "selected_day_publication.sql", "coordinator_planning.sql", "proposal_day_boundary.sql", "status_notifications.sql", "week_opening.sql", "weekly_sadran_permissions.sql", "admin_department_membership.sql", "member_identity.sql", "department_catalogs.sql", "notifications_semantics.sql", "car_care_semantics.sql", "waitlist_groups.sql", "waitlist_group_hold.sql", "request_templates.sql", "multi_day_series.sql", "upcoming_weeks.sql", "department_stats.sql", "hardening_semantics.sql", "car_mileage.sql", "ride_passengers.sql", "joinable_rides.sql", "car_chain_healing.sql", "withdraw_settles.sql", "day_car_swap.sql", "department_isolation.sql", "origins_schema.sql", "origins_chain.sql", "multi_stop.sql", "board_drafts.sql", "merged_rides.sql", "trip_type_change.sql", "reservations_neutral.sql", "publication_car_location.sql", "freed_slot_external.sql", "qa_run1_cancel_waitlist.sql", "placement_features.sql", "proposals_copy_and_series_span.sql", "qa_run2_placement.sql", "qa_run3_placement.sql", "qa_run2_proposals.sql", "qa_run3_proposals.sql", "qa_run4_proposals.sql", "qa_run5_cancel.sql", "qa_run5_publish.sql", "qa_run5_placement.sql", "qa_run5_proposals.sql", "week_settings_source.sql", "car_handover_notes.sql", "qa_run6_car_location.sql", "request_anchors.sql", "luggage_waiver.sql", "tow_hitch.sql", "request_window.sql", "plan_b.sql", "plan_b_switch.sql", "qa_run11_noop_save.sql", "department_rush_hours.sql", "p3_notices.sql", "scheduled_maintenance.sql", "p4_live_changes.sql", "qa_run12_package_a.sql", "proposals_offline.sql", "held_notices.sql", "proposal_dependencies.sql", "changelog.sql", "keep_car_at_destination.sql", "plan_switch.sql", "on_behalf_requests.sql", "policy_week_alignment.sql", "week_end_home.sql", "place_linking.sql", "ignored_place_texts.sql", "planning.sql", "unpublished_day_requests.sql", "ride_day_end.sql", "series_edit.sql", "waitlist_cause.sql", "qa_run13_proposals.sql", "qa_run13_rides.sql", "publish_one_notice.sql", "offer_replaces_notice.sql", "proposal_links_ended.sql", "leave_notices_merge.sql", "qa_run14_proposals.sql", "my_upcoming_rides.sql", "week_board_rides.sql", "week_change_seq.sql", "car_administration.sql", "car_tasks.sql", "car_checklists.sql", "close_request.sql", "draft_holds.sql", "member_edit_companions.sql", "merge_open_merges_seats.sql", "solver_stale_input.sql", "ride_change_settles.sql", "freed_car_options.sql", "ride_edited_notices.sql", "qa_run17_fixes.sql", "production_fixes_2026_11_01.sql", "volunteer_driver_change.sql", "merge_long_detour.sql", "member_merge_ride.sql", "merged_ride_parts.sql", "siddur_waitlist.sql", "place_waiting_request.sql", "short_turnaround.sql", "driver_reminder.sql", "member_new_drop_off.sql", "board_undo.sql", "ride_shorten.sql", "ride_editors.sql", "split_ride_companion.sql", "one_way_change_asks.sql", "week_parts.sql", "preference_stats.sql", "car_owners.sql", "split_series.sql", "leave_merged_ride.sql", "qa20_fixes.sql", "freed_car_cause.sql", "extend_to_series.sql", "board_live_events.sql", "guest_edit_stays.sql", "freed_car_kept_out.sql", "qa20_low_bugs.sql", "series_day_cancel.sql", "one_way_pair_drop.sql", "short_turnaround_before.sql", "freed_car_tight.sql", "qa21_fixes.sql", "fixes_2026_11_16.sql", "car_swap_from_hour.sql", "car_swap_repeat_notice.sql", "stop_hours.sql", "rider_stretches.sql", "ride_people_parts.sql", "merge_fixed_hours.sql", "leave_ride_as_guest.sql", "qa_run1_proposals.sql", "qa_run4_placement.sql", "request_history.sql", "ride_members_move.sql", "place_keeps_chain_break.sql", "edit_until_day_end.sql", "sadran_digest.sql", "car_issue_manage.sql", "ask_semantics.sql", "travel_times.sql", "riders_off_route.sql", "car_guides.sql", "seats_person_once.sql", "chain_merge.sql", "chain_merge_via.sql", "companion_own_part.sql", "chain_self_proposal.sql", "private_car_use_scope.sql", "car_replacement_history.sql", "ride_rows.sql", "send_all_one_notice.sql", "own_request_leads.sql", "reservation_overlap.sql", "car_replaced_days.sql", "series_turnaround.sql", "proposal_reservation_answers.sql", "add_passengers_busy.sql", "ask_plan.sql", "cancel_ride_part.sql", "host_edit_resize.sql", "merge_consent_affected.sql", "merge_series_day_leg.sql", "merge_skipped_stops.sql", "open_unpublished_days.sql", "removal_keeps_stops.sql", "remove_rider_choices.sql", "ride_stop_add.sql", "ride_stop_remove.sql", "qa27_stop_edit_notices.sql", "car_location_midnight.sql", "rider_places_off_route.sql", "set_driver_from_people.sql", "silent_drops_6_7.sql", "weekly_travel_refresh.sql", "named_riders_told.sql"];
// every suite in supabase/tests runs: one left off this list fails the run (16 had been, 2026-12-09)
const unlisted = readdirSync(new URL("../supabase/tests/", import.meta.url))
  .filter((f) => f.endsWith(".sql") && !f.startsWith("_") && !SUITES.includes(f));
if (unlisted.length) throw new Error(`SQL suites missing from scripts/test-db.mjs: ${unlisted.join(", ")}`);
for (const file of SUITES) {
  console.log(`Database checks: ${file}`);
  execFileSync("docker", ["exec", "-i", container, "psql", "-U", "postgres", "-d", "postgres", "-v", "ON_ERROR_STOP=1"], {
    input: withOracle(file),
    stdio: ["pipe", "inherit", "inherit"],
  });
}

// One-way relay-pair-vs-chauffeur parity golden cases (docs/TODO.md "Code review
// 2026-09-24" R11): exercises pair_one_way_legs()/assert_car_chain against a real
// database, checked against the same fixture the TS solver's own parity test uses
// (src/solver/__tests__/oneWayPairingParity.test.ts). Not one of the transactional
// SQL suites above (it builds and runs its own script, and reports SKIP for cases
// with a recorded knownDivergence instead of failing the whole run).
console.log("Database checks: pairing parity (one-way relay vs chauffeur)");
execFileSync(process.execPath, [new URL("./test-pairing-parity.mjs", import.meta.url).pathname], {
  env: { ...process.env, SUPABASE_DB_CONTAINER: container },
  stdio: "inherit",
});

// REQ item 246 (LT1): the stop-hours timing rule, SQL half of the shared cases in
// supabase/tests/fixtures/stop_schedule_cases.json (TS half: src/lib/stopSchedule.test.ts).
console.log("Database checks: stop-hours parity (request_schedule timing rule)");
execFileSync(process.execPath, [new URL("./test-stop-schedule-parity.mjs", import.meta.url).pathname], {
  env: { ...process.env, SUPABASE_DB_CONTAINER: container },
  stdio: "inherit",
});

// REQ item 246 h (LT1 phase 2a): seats per stretch, SQL half of the shared cases in
// supabase/tests/fixtures/stretch_load_cases.json (TS half: src/solver/__tests__/stretchLoads.test.ts).
console.log("Database checks: stretch-load parity (seats per stretch)");
execFileSync(process.execPath, [new URL("./test-stretch-load-parity.mjs", import.meta.url).pathname], {
  env: { ...process.env, SUPABASE_DB_CONTAINER: container },
  stdio: "inherit",
});

// Extended test, opt-in (docs/QA_SIMULATION.md §5): generate the seeded QA week, solve it with the
// real solver, apply it and check the invariants. Needs QA_API_URL pointing at the stack whose DB
// container is selected above (never the owner's local stack: scripts/qa/qa-common.mjs refuses :54321
// unless CI=true and QA_ALLOW_DEFAULT_STACK=1, which only CI's database job sets).
if (process.env.QA_REGRESSION === "1") {
  if (!process.env.QA_API_URL) throw new Error("QA_REGRESSION=1 needs QA_API_URL (the API of the stack behind SUPABASE_DB_CONTAINER)");
  console.log("Extended checks: QA week regression (seeded week -> real solver -> apply_solver_result -> invariants)");
  execFileSync(process.execPath, [new URL("./qa/regression.mjs", import.meta.url).pathname], {
    env: { ...process.env, SUPABASE_DB_CONTAINER: container },
    stdio: "inherit",
  });
}

// API-level suite, opt-in locally, always on in CI's database job (docs/TODO.md U1/U1a): real RPCs as signed-in
// seeded users through PostgREST (catches failures the owner-run SQL suites cannot: RLS, grants, unqualified writes
// such as R5B1's DELETE). Covers: cancel_ride (passenger/chauffeur/driver/stranger); submit_request -> edit with
// expected_version -> withdraw_request; Sadran create_proposal (merge, shift) -> send_proposal -> members
// answer_proposal in-app -> applied; publish_siddur then a plain member reads the rides (RLS); member
// add_ride_passengers/remove_ride_person and swap_day_cars; Sadran mark_car_move and set_ride_driver; freed slot
// (cancel_ride -> resolve_freed_offer -> claim_freed_slot -> approve_claim, and the lone-candidate auto assign);
// submit_series_request -> shorten_series; plus per-role negatives (a member cannot publish, propose, send, approve,
// move a car or assign a driver). Needs QA_API_URL, the API of the stack behind SUPABASE_DB_CONTAINER.
if (process.env.QA_API === "1") {
  if (!process.env.QA_API_URL) throw new Error("QA_API=1 needs QA_API_URL (the API of the stack behind SUPABASE_DB_CONTAINER)");
  console.log("API checks: scripts/test-api.mjs (main flows as signed-in members and Sadran: requests, proposals, publish, rides, freed slot, series)");
  execFileSync(process.execPath, [new URL("./test-api.mjs", import.meta.url).pathname], { stdio: "inherit", env: { ...process.env, SUPABASE_DB_CONTAINER: container } });
}
