-- Department isolation (docs/TODO.md R12, owner A1): two departments; every browser-facing
-- SECURITY DEFINER RPC that accepts an id is called by a Sadran/member of department A
-- against department B's rows and must raise or change nothing. Includes the R1 regression
-- (`apply_solver_result` scoped by `(department_id, week_start)`, `20260924110000`) and a
-- direct UPDATE-by-trigger test of `requests_status_guard()` (`20260924110100`).
--
-- Completeness check (style of `rls_smoke.sql` TEST 14): every `public` function that is
-- SECURITY DEFINER and `EXECUTE`-granted to `authenticated` must appear in exactly one of
-- `iso_covered` (isolation-tested below) or `iso_exempt` (a one-word reason) — a new RPC with
-- no id argument still needs an explicit exemption, so it is never silently forgotten.
--
-- Rolled back at the end; no committed side effects.
begin;

create function pg_temp.expect_refused(_label text, _sql text) returns void
language plpgsql as $$
begin
  execute _sql;
  raise exception '% : FAILED cross-department call unexpectedly succeeded', _label;
exception
  when others then
    if sqlerrm like '%FAILED cross-department call unexpectedly succeeded%' then
      raise;
    end if;
    -- else: the RPC's own refusal (any SQLSTATE — not_authorized, ride_not_found,
    -- car_unavailable, ...) is exactly what "raises" means here.
end;
$$;

do $$
declare
  dept_a uuid := '00000000-0000-0000-0000-000000000001';
  admin_id uuid := '00000000-0000-0000-0000-000000000101';
  sadran_a uuid := '00000000-0000-0000-0000-000000000102';        -- attacker: Sadran of A only
  dept_b uuid;
  member_b uuid := '00000000-0000-0000-0000-000000000104';        -- B's own manager+requester
  member_b2 uuid := '00000000-0000-0000-0000-000000000103';       -- B's own second member
  home_b uuid; ride_type_b uuid; other_dest_b uuid; policy_b uuid;
  week_a date := public.current_week_start() + 343;
  week_b date := public.current_week_start() + 350;
  day_b date;
  car_b uuid;
  req_b uuid; req_b3 uuid; req_b_wl1 uuid; req_b_wl2 uuid; req_b4 uuid;
  ride_b uuid; ride_b_version int; ride_b_removed uuid;
  child_b uuid;
  proposal_b uuid;
  group_b uuid;
  change_b uuid;
  v_result jsonb;
  v_status public.request_status; v_reason text; v_version int;
  block_b uuid; issue_b uuid; task_b uuid; plan_b uuid;
begin
  -----------------------------------------------------------------------
  -- Fixtures: department B, entirely separate from department A (sadran_a is deliberately
  -- never added to it).
  -----------------------------------------------------------------------
  perform set_config('request.jwt.claims', jsonb_build_object('sub', admin_id, 'role', 'authenticated')::text, true);
  select id into dept_b from public.create_department('R12 isolation test', 'r12-isolation-test', dept_a);
  select home_destination_id into home_b from public.departments where id = dept_b;
  select id into ride_type_b from public.ride_types where department_id = dept_b and code = 'work';
  select id into other_dest_b from public.destinations where department_id = dept_b and id <> home_b limit 1;
  select id into policy_b from public.policies where department_id = dept_b limit 1;

  insert into public.department_members (department_id, profile_id, role, added_by)
  values (dept_b, member_b, 'sadran', admin_id), (dept_b, member_b2, 'member', admin_id);
  insert into public.sadran_assignments (department_id, profile_id, week_start)
  values (dept_b, member_b, null) on conflict do nothing;

  insert into public.weeks (department_id, week_start, phase, open_at, close_at, publish_at)
  values (dept_b, week_b, 'solving', now() - interval '2 days', now() - interval '1 day', now() + interval '1 day');
  insert into public.weeks (department_id, week_start, phase, open_at, close_at, publish_at)
  values (dept_a, week_a, 'solving', now() - interval '2 days', now() - interval '1 day', now() + interval '1 day');
  day_b := week_b + 1;

  insert into public.cars (department_id, name, license_plate, type, status)
  values (dept_b, 'R12 isolation car', 'ISO-B-01', 'shared', 'active') returning id into car_b;
  insert into public.car_seat_configs (car_id, adults, child_seats, boosters) values (car_b, 4, 0, 0);

  insert into public.children (department_id, full_name) values (dept_b, 'ISO child B') returning id into child_b;

  perform set_config('request.jwt.claims', jsonb_build_object('sub', member_b, 'role', 'authenticated')::text, true);

  insert into public.requests (id, department_id, week_start, requester_id, filed_by, destination_id, ride_type_id,
    trip_shape, depart_at, return_at, adults, submitted_at, status)
  values (gen_random_uuid(), dept_b, week_b, member_b, member_b, home_b, ride_type_b, 'round_trip',
    (day_b + time '08:00') at time zone 'Asia/Jerusalem', (day_b + time '10:00') at time zone 'Asia/Jerusalem',
    1, now(), 'submitted') returning id into req_b;
  insert into public.rides (id, department_id, week_start, car_id, starts_at, ends_at, origin_id, destination_id,
    driver_id, status, created_by)
  values (gen_random_uuid(), dept_b, week_b, car_b, (day_b + time '08:00') at time zone 'Asia/Jerusalem',
    (day_b + time '10:00') at time zone 'Asia/Jerusalem', home_b, home_b, member_b, 'confirmed', member_b)
  returning id into ride_b;
  insert into public.ride_requests (ride_id, request_id, role, leg, car_mode) values (ride_b, req_b, 'driver', 'both', 'keep');
  -- REQ §13.194: a reservation removed from department B's board (restore_removed_reservation).
  insert into public.rides (id, department_id, week_start, car_id, starts_at, ends_at, origin_id, destination_id,
    driver_id, status, created_by, cancelled_at, cancelled_by, cancel_reason)
  values (gen_random_uuid(), dept_b, week_b, car_b, (day_b + time '14:00') at time zone 'Asia/Jerusalem',
    (day_b + time '15:00') at time zone 'Asia/Jerusalem', home_b, home_b, member_b, 'cancelled', member_b, now(), member_b, 'RESERVATION_REMOVED')
  returning id into ride_b_removed;
  perform set_config('app.system_status_transition', 'on', true);
  update public.requests set status = 'assigned', status_reason = 'ISO_FIXTURE' where id = req_b;
  perform set_config('app.system_status_transition', 'off', true);

  insert into public.requests (id, department_id, week_start, requester_id, filed_by, destination_id, ride_type_id,
    trip_shape, depart_at, return_at, adults, submitted_at, status)
  values (gen_random_uuid(), dept_b, week_b, member_b, member_b, home_b, ride_type_b, 'round_trip',
    (day_b + time '14:00') at time zone 'Asia/Jerusalem', (day_b + time '16:00') at time zone 'Asia/Jerusalem',
    1, now(), 'submitted') returning id into req_b3;

  insert into public.requests (id, department_id, week_start, requester_id, filed_by, destination_id, ride_type_id,
    trip_shape, depart_at, return_at, adults, submitted_at, status)
  values (gen_random_uuid(), dept_b, week_b, member_b, member_b, home_b, ride_type_b, 'round_trip',
    (day_b + time '09:00') at time zone 'Asia/Jerusalem', (day_b + time '11:00') at time zone 'Asia/Jerusalem',
    1, now(), 'waitlisted') returning id into req_b_wl1;
  insert into public.requests (id, department_id, week_start, requester_id, filed_by, destination_id, ride_type_id,
    trip_shape, depart_at, return_at, adults, submitted_at, status)
  values (gen_random_uuid(), dept_b, week_b, member_b2, member_b2, home_b, ride_type_b, 'round_trip',
    (day_b + time '09:15') at time zone 'Asia/Jerusalem', (day_b + time '11:15') at time zone 'Asia/Jerusalem',
    1, now(), 'waitlisted') returning id into req_b_wl2;

  insert into public.waitlist_groups (id, department_id, week_start, day, starts_at, ends_at, status)
  values (gen_random_uuid(), dept_b, week_b, day_b, (day_b + time '09:00') at time zone 'Asia/Jerusalem',
    (day_b + time '11:15') at time zone 'Asia/Jerusalem', 'open') returning id into group_b;
  insert into public.waitlist_group_members (group_id, request_id, profile_id, department_id, week_start, depart_at, return_at)
  select group_b, id, requester_id, department_id, week_start, depart_at, return_at
  from public.requests where id in (req_b_wl1, req_b_wl2);

  insert into public.ride_change_requests (department_id, week_start, requester_id, ride_id, car_id, starts_at, ends_at, expected_version)
  select dept_b, week_b, member_b, ride_b, car_b, starts_at, ends_at, version from public.rides where id = ride_b
  returning id into change_b;

  select public.create_proposal(req_b3, null, 'deny', jsonb_build_object('reason', 'iso-fixture'), 'ISO test',
    '{}'::uuid[], 'sadran') into proposal_b;

  select version into ride_b_version from public.rides where id = ride_b;

  -----------------------------------------------------------------------
  -- Attacker session: sadran_a, a legitimate Sadran of department A only.
  -----------------------------------------------------------------------
  perform set_config('request.jwt.claims', jsonb_build_object('sub', sadran_a, 'role', 'authenticated')::text, true);
  assert public.is_sadran_any(dept_a), 'fixture setup: sadran_a must be a real Sadran somewhere (department A)';
  assert not public.member_of(dept_b), 'fixture setup: sadran_a must not be a member of department B';

  -- PF1 / DC4: a request's stops are not readable by id from another department (20261112180000).
  insert into public.request_stops (request_id, department_id, leg, "position", place_id)
  values (req_b, dept_b, 'out', 1, other_dest_b);
  assert (select count(*) = 0 from public.request_stops_with_eta(req_b)),
    'request_stops_with_eta: FAILED cross-department read returned department B''s stops';
  perform set_config('request.jwt.claims', jsonb_build_object('sub', member_b, 'role', 'authenticated')::text, true);
  assert (select count(*) = 1 from public.request_stops_with_eta(req_b)),
    'positive control FAILED: department B''s own member must read the request''s stops';
  perform set_config('request.jwt.claims', jsonb_build_object('sub', sadran_a, 'role', 'authenticated')::text, true);
  delete from public.request_stops where request_id = req_b;

  -- requests -----------------------------------------------------------
  perform pg_temp.expect_refused('requests.submit_request',
    format('select public.submit_request(%L::jsonb)', jsonb_build_object(
      'department_id', dept_b, 'week_start', week_b, 'requester_id', member_b,
      'destination_id', home_b, 'ride_type_id', ride_type_b,
      'depart_at', (day_b + time '12:00') at time zone 'Asia/Jerusalem',
      'return_at', (day_b + time '13:00') at time zone 'Asia/Jerusalem')::text));
  perform pg_temp.expect_refused('requests.withdraw_request',
    format('select public.withdraw_request(%L, (select version from public.requests where id = %L))', req_b, req_b));
  perform pg_temp.expect_refused('requests.set_manual_boost', format('select public.set_manual_boost(%L, 5, %L)', req_b, 'x'));
  perform pg_temp.expect_refused('requests.set_freed_slot_opt_out', format('select public.set_freed_slot_opt_out(%L, true)', req_b));
  perform pg_temp.expect_refused('requests.answer_short_turnaround', format('select public.answer_short_turnaround(%L, true)', req_b));
  perform pg_temp.expect_refused('requests.set_request_children', format('select public.set_request_children(%L, array[%L]::uuid[])', req_b3, child_b));
  perform pg_temp.expect_refused('children.my_co_guardians', format('select * from public.my_co_guardians(%L)', dept_b));
  perform pg_temp.expect_refused('requests.set_request_companions', format('select public.set_request_companions(%L, array[%L]::uuid[])', req_b3, member_b2));
  perform pg_temp.expect_refused('requests.withdraw_all_requests', format('select public.withdraw_all_requests(%L, %L)', dept_b, week_b));
  perform pg_temp.expect_refused('requests.submit_series_request',
    format('select public.submit_series_request(%L::jsonb)', jsonb_build_object(
      'department_id', dept_b, 'trip_shape', 'round_trip',
      'depart_at', (day_b + time '12:00') at time zone 'Asia/Jerusalem',
      'return_at', (day_b + 3 + time '13:00') at time zone 'Asia/Jerusalem')::text));
  perform pg_temp.expect_refused('requests.enter_waiting_list',
    format('select public.enter_waiting_list(%L::jsonb)', jsonb_build_object(
      'department_id', dept_b, 'week_start', week_b, 'requester_id', member_b,
      'destination_id', home_b, 'ride_type_id', ride_type_b, 'waitlist', true,
      'depart_at', (day_b + time '12:30') at time zone 'Asia/Jerusalem',
      'return_at', (day_b + time '13:30') at time zone 'Asia/Jerusalem')::text));

  -- rides ----------------------------------------------------------------
  perform pg_temp.expect_refused('rides.edit_ride',
    format('select public.edit_ride(%L::jsonb, %L)', jsonb_build_object(
      'id', ride_b, 'department_id', dept_b, 'week_start', week_b, 'car_id', car_b,
      'starts_at', (day_b + time '08:00') at time zone 'Asia/Jerusalem',
      'ends_at', (day_b + time '10:30') at time zone 'Asia/Jerusalem')::text, ride_b_version));
  perform pg_temp.expect_refused('rides.request_ride_change',
    format('select public.request_ride_change(%L, %L, %L, %L, %L)', ride_b, car_b,
      (day_b + time '08:00') at time zone 'Asia/Jerusalem', (day_b + time '10:00') at time zone 'Asia/Jerusalem', ride_b_version));
  -- REQ §13.203: the "make room" path
  perform pg_temp.expect_refused('rides.request_ride_shorten',
    format('select public.request_ride_shorten(%L, null, %L, %L, %L, %L, %L::jsonb, true)', ride_b, car_b,
      (day_b + time '08:00') at time zone 'Asia/Jerusalem', (day_b + time '10:00') at time zone 'Asia/Jerusalem', ride_b_version, '[]'));
  perform pg_temp.expect_refused('rides.ride_shorten_options',
    format('select public.ride_shorten_options(%L, %L, %L, %L)', ride_b, car_b,
      (day_b + time '08:00') at time zone 'Asia/Jerusalem', (day_b + time '10:00') at time zone 'Asia/Jerusalem'));
  perform pg_temp.expect_refused('requests.ride_shorten_options_for_request',
    format('select public.ride_shorten_options_for_request(%L)', req_b));
  -- REQ §13.202: ride editors - naming editors in another department, and the editor RPCs on its rows
  perform pg_temp.expect_refused('ride_editors.set_ride_editors', format('select public.set_ride_editors(%L, %L::uuid[])', dept_b, '{}'));
  perform pg_temp.expect_refused('requests.ride_editor_withdraw_request',
    format('select public.ride_editor_withdraw_request(%L, %s)', req_b, (select version from public.requests where id = req_b)));
  perform pg_temp.expect_refused('rides.ride_editor_cancel_ride', format('select public.ride_editor_cancel_ride(%L, %L, %L)', ride_b, 'x', ride_b_version));
  perform pg_temp.expect_refused('rides.respond_ride_change', format('select public.respond_ride_change(%L, true)', change_b));
  perform pg_temp.expect_refused('rides.cancel_ride_change', format('select public.cancel_ride_change(%L)', change_b));
  perform pg_temp.expect_refused('rides.update_ride_public_notes', format('select public.update_ride_public_notes(%L, %L, %L)', ride_b, ride_b_version, 'attack'));
  -- PS1: the "+ נוסעים" question (who has a matching request) - same gate as add_ride_passengers
  perform pg_temp.expect_refused('rides.ride_add_matching_requests',
    format('select public.ride_add_matching_requests(%L, array[%L]::uuid[])', ride_b, member_b));
  -- REQ item 289: a new stop along the way - same gate as add_ride_passengers
  perform pg_temp.expect_refused('rides.ride_stop_options',
    format('select public.ride_stop_options(%L, %L, %L)', ride_b, 'out', '00000000-0000-0000-0000-000000000012'));
  perform pg_temp.expect_refused('rides.add_ride_stop',
    format('select public.add_ride_stop(%L, %L, %L, 0, %L)', ride_b, ride_b_version, 'out', '00000000-0000-0000-0000-000000000012'));
  perform pg_temp.expect_refused('rides.ride_stop_remove_preview',
    format('select public.ride_stop_remove_preview(%L, %L, %L)', ride_b, 'out', '00000000-0000-0000-0000-000000000012'));
  perform pg_temp.expect_refused('rides.remove_ride_stop',
    format('select public.remove_ride_stop(%L, %L, %L, %L)', ride_b, ride_b_version, 'out', '00000000-0000-0000-0000-000000000012'));
  perform pg_temp.expect_refused('rides.add_ride_passengers',
    format('select public.add_ride_passengers(%L, %L, %L::jsonb)', ride_b, ride_b_version,
      jsonb_build_array(jsonb_build_object('display_name', 'Intruder', 'seat_kind', 'adult'))::text));
  perform pg_temp.expect_refused('rides.set_ride_passengers',
    format('select public.set_ride_passengers(%L, %L, %L::jsonb)', ride_b, ride_b_version, '[]'::text));
  perform pg_temp.expect_refused('rides.remove_ride_person', format('select public.remove_ride_person(%L, %L, %L)', ride_b, ride_b_version, 'req:' || req_b));
  -- R24U3: the dry run answers nothing across departments (it returns null where the removal is refused)
  assert public.remove_ride_person_told(ride_b, ride_b_version, 'req:' || req_b) is null, 'rides.remove_ride_person_told : FAILED cross-department call answered';
  perform pg_temp.expect_refused('rides.remove_ride_requester', format('select public.remove_ride_requester(%L, %L, %L, %L)', ride_b, req_b, ride_b_version, 'wait_all'));
  assert public.remove_ride_requester_told(ride_b, req_b, ride_b_version, 'wait_all') is null, 'rides.remove_ride_requester_told : FAILED cross-department call answered';
  perform pg_temp.expect_refused('rides.set_ride_person_part', format('select public.set_ride_person_part(%L, %L, %L, %L)', ride_b, ride_b_version, 'req:' || req_b, '{}'));
  perform pg_temp.expect_refused('rides.leave_ride_as_guest', format('select public.leave_ride_as_guest(%L, %L, %L)', ride_b, req_b, ride_b_version));
  perform pg_temp.expect_refused('rides.cancel_ride_part', format('select public.cancel_ride_part(%L, %L, %L)', ride_b, req_b, ride_b_version));
  perform pg_temp.expect_refused('rides.unmerge_request', format('select public.unmerge_request(%L, %L, %L)', ride_b, req_b, ride_b_version));
  perform pg_temp.expect_refused('rides.split_ride_companion', format('select public.split_ride_companion(%L, %L, %L, %L)', ride_b, ride_b_version, req_b, gen_random_uuid()));
  perform pg_temp.expect_refused('rides.merge_preview', format('select public.merge_preview(%L, %L)', ride_b, req_b));
  -- the batch form refuses per item (the item's `error`), never a preview
  assert (public.merge_previews(jsonb_build_array(jsonb_build_object('ride_id', ride_b, 'request_id', req_b))) -> 0 -> 'error' ->> 'message') = 'not_authorized',
    'rides.merge_previews : FAILED cross-department call unexpectedly succeeded';
  perform pg_temp.expect_refused('requests.set_request_trip_type', format('select public.set_request_trip_type(%L, ''drop_off'', 1)', req_b));
  perform pg_temp.expect_refused('requests.switch_request_plan', format('select public.switch_request_plan(%L, ''alternative'', 1)', req_b));
  perform pg_temp.expect_refused('rides.ride_route', format('select * from public.ride_route(%L)', ride_b));
  perform pg_temp.expect_refused('rides.unassign_ride', format('select public.unassign_ride(%L, %L)', ride_b, ride_b_version));
  perform pg_temp.expect_refused('rides.edit_ride_over_reservation', format('select public.edit_ride_over_reservation(%L::jsonb, 1, %L, %L)', '{}', ride_b, ride_b_version));
  perform pg_temp.expect_refused('rides.reservation_into_ride', format('select public.reservation_into_ride(%L, 1, %L, %L)', ride_b, ride_b, ride_b_version));
  perform pg_temp.expect_refused('rides.restore_removed_reservation', format('select public.restore_removed_reservation(%L)', ride_b_removed));
  -- TODO UN1: the board's undo of department B's week
  perform pg_temp.expect_refused('board.board_changes_since', format('select public.board_changes_since(%L, %L)', dept_b, week_b));
  perform pg_temp.expect_refused('board.board_live_events', format('select public.board_live_events(%L, %L)', dept_b, week_b));
  perform pg_temp.expect_refused('board.mark_board_seen', format('select public.mark_board_seen(%L, %L)', dept_b, week_b));
  perform pg_temp.expect_refused('board.undo_board_change', format('select public.undo_board_change(%L, %L, array[1]::bigint[])', dept_b, week_b));
  perform pg_temp.expect_refused('rides.cancel_ride', format('select public.cancel_ride(%L, %L, %L)', ride_b, 'attack', ride_b_version));
  -- AI2 (REQ item 287): changes in words on department B's board
  perform pg_temp.expect_refused('board.ask_plan_context', format('select public.ask_plan_context(%L, %L)', dept_b, week_b));
  perform pg_temp.expect_refused('board.ask_plan_run', format('select public.ask_plan_run(%L, %L, %L::jsonb, false)', dept_b, week_b, '[{"op":"unmerge"}]'));
  insert into public.board_plans (department_id, week_start, created_by, steps, txid)
    values (dept_b, week_b, member_b, '[]', 1) returning id into plan_b;
  perform pg_temp.expect_refused('board.ask_plan_undo', format('select public.ask_plan_undo(%L)', plan_b));
  -- AI3 (REQ item 288 f): the agent's run log on department B's week
  perform pg_temp.expect_refused('board.ask_fix_log', format('select public.ask_fix_log(%L, %L, %L, %L, null)', dept_b, week_b, 'paste', 'x'));
  perform pg_temp.expect_refused('board.ask_fix_outcome', format('select public.ask_fix_outcome(%L, 1)', gen_random_uuid()));
  -- REQ §13.101: placement / request features
  perform pg_temp.expect_refused('rides.set_ride_driver', format('select public.set_ride_driver(%L, %L, %L)', ride_b, member_b, ride_b_version));
  -- WH1: setting the driver from the people list, and the choices behind it (empty for a ride the caller may not change)
  perform pg_temp.expect_refused('rides.set_ride_driver_from_people', format('select public.set_ride_driver_from_people(%L, %L, %L)', ride_b, 'req:' || req_b, ride_b_version));
  assert not (public.ride_driver_choices(ride_b)->>'available')::boolean, 'department_isolation.sql FAILED: ride_driver_choices offered another department''s ride';
  perform pg_temp.expect_refused('requests.withdraw_duplicate_request', format('select public.withdraw_duplicate_request(%L, 1)', req_b));
  perform pg_temp.expect_refused('requests.restore_duplicate_request', format('select public.restore_duplicate_request(%L)', req_b));
  -- REQ §13.162: closing a request (unmet card / ride cancel) and returning it are the request's own week's Sadran only
  perform pg_temp.expect_refused('requests.close_request', format('select public.close_request(%L, %L, %L)', req_b,
    (select version from public.requests where id = req_b), 'attack'));
  perform pg_temp.expect_refused('rides.sadran_cancel_ride', format('select public.sadran_cancel_ride(%L, %L, %L, %L::uuid[])', ride_b, 'attack',
    ride_b_version, array[req_b]));
  perform pg_temp.expect_refused('requests.restore_closed_request', format('select public.restore_closed_request(%L, %L)', req_b,
    (select version from public.requests where id = req_b)));
  assert (select status_reason is distinct from 'CLOSED_BY_SADRAN' from public.requests where id = req_b),
    'REQ 13.162: a department-A Sadran must not close a department-B request';
  -- REQ §13.103: car move + series shortening
  perform pg_temp.expect_refused('rides.mark_car_move', format('select public.mark_car_move(%L, %L, %L, %L::timestamptz, 30)', car_b, gen_random_uuid(), gen_random_uuid(), date_trunc('hour', now()) + interval '10 days'));
  perform pg_temp.expect_refused('rides.leave_merged_ride', format('select public.leave_merged_ride(%L, %s, null)', ride_b, ride_b_version));
  -- R20B15: both delegate to leave_merged_ride. The fit refuses like it; the preview answers nothing (null) instead.
  perform pg_temp.expect_refused('rides.leave_merged_ride_fit', format('select public.leave_merged_ride_fit(%L, %s)', ride_b, ride_b_version));
  assert public.leave_ride_fit_preview(ride_b, ride_b_version) is null, 'leave_ride_fit_preview must show nothing for another department';
  -- R20U7: who is busy during department B's ride
  perform pg_temp.expect_refused('rides.ride_busy_people', format('select public.ride_busy_people(%L)', ride_b));
  perform pg_temp.expect_refused('requests.one_way_partner', format('select public.one_way_partner(%L, %L)', req_b, car_b));
  perform pg_temp.expect_refused('requests.place_one_way_pair', format('select public.place_one_way_pair(%L, %L, %L)', req_b, req_b3, car_b));
  perform pg_temp.expect_refused('rides.cancel_series_day', format('select public.cancel_series_day(%L, %s, null, false, true)', ride_b, ride_b_version));
  perform pg_temp.expect_refused('requests.split_series', format('select public.split_series(%L, array[1], null)', req_b));
  perform pg_temp.expect_refused('requests.shorten_series', format('select public.shorten_series(%L, now() + interval ''10 days'', now() + interval ''12 days'')', req_b));
  perform pg_temp.expect_refused('rides.join_drop_off_legs', format('select public.join_drop_off_legs(%L, %L, %L)', req_b, ride_b, ride_b_version));
  -- OB1: place a multi-day request by hand (department B's car)
  perform pg_temp.expect_refused('requests.place_series_on_car', format('select public.place_series_on_car(%L, %L)', req_b, car_b));
  perform pg_temp.expect_refused('requests.place_on_own_car', format('select public.place_on_own_car(%L, %L)', req_b, car_b));
  -- R19B13: only the private car's own owner, and only to a member of the car's department
  perform pg_temp.expect_refused('cars.set_own_private_car', format('select public.set_own_private_car(%L, null)', car_b));
  -- PC1 (REQ item 227): owners of department B's car are added/removed only by its owners, its Sadran or an admin
  perform pg_temp.expect_refused('cars.add_car_owner', format('select public.add_car_owner(%L, %L)', car_b, gen_random_uuid()));
  perform pg_temp.expect_refused('cars.remove_car_owner', format('select public.remove_car_owner(%L, %L)', car_b, gen_random_uuid()));
  -- PE1 (REQ item 263): who else may use department B's private car is set by its owners only
  perform pg_temp.expect_refused('cars.set_car_use_scope', format('select public.set_car_use_scope(%L, %L)', car_b, 'everyone'));

  -- cars / destinations ----------------------------------------------------
  perform pg_temp.expect_refused('cars.log_car_care', format('select public.log_car_care(%L, %L, null, null)', car_b, 'wash'));
  perform pg_temp.expect_refused('cars.report_car_issue', format('select public.report_car_issue(%L, %L, %L, null)', car_b, 'mechanical', 'attack'));
  perform pg_temp.expect_refused('cars.log_car_kilometrage', format('select public.log_car_kilometrage(%L, 1000)', car_b));
  perform pg_temp.expect_refused('cars.set_car_kilometrage', format('select public.set_car_kilometrage(%L, 1000, null)', car_b));
  assert not exists(select 1 from public.car_odometer_readings where car_id = car_b), 'cross-department kilometrage call wrote a reading';
  -- REQ 150 (d): handover checklist of department B.
  insert into public.car_checklist_items (department_id, label, kind) values (dept_b, 'iso item', 'yes_no');
  perform pg_temp.expect_refused('cars.submit_car_checklist', format('select public.submit_car_checklist(%L, ''[]''::jsonb)', car_b));
  perform pg_temp.expect_refused('cars.upsert_car_checklist_item', format('select public.upsert_car_checklist_item(%L, null, ''x'', ''yes_no'', true, null, true)', dept_b));
  perform pg_temp.expect_refused('cars.move_car_checklist_item', format('select public.move_car_checklist_item(%L, 1)', (select id from public.car_checklist_items where department_id = dept_b limit 1)));
  perform pg_temp.expect_refused('cars.delete_car_checklist_item', format('select public.delete_car_checklist_item(%L)', (select id from public.car_checklist_items where department_id = dept_b limit 1)));
  -- REQ 259: guides of department B.
  insert into public.car_guide_topics (department_id, title) values (dept_b, 'iso topic');
  insert into public.car_guides (department_id, car_id, title, steps) values (dept_b, car_b, 'iso guide', '[{"text":"a"}]');
  perform pg_temp.expect_refused('cars.upsert_car_guide_topic', format('select public.upsert_car_guide_topic(%L, null, ''x'', true, true)', dept_b));
  perform pg_temp.expect_refused('cars.move_car_guide_topic', format('select public.move_car_guide_topic(%L, 1)', (select id from public.car_guide_topics where department_id = dept_b limit 1)));
  perform pg_temp.expect_refused('cars.delete_car_guide_topic', format('select public.delete_car_guide_topic(%L)', (select id from public.car_guide_topics where department_id = dept_b limit 1)));
  perform pg_temp.expect_refused('cars.save_car_guide', format('select public.save_car_guide(%L, null, null, ''x'', ''["a"]''::jsonb)', car_b));
  perform pg_temp.expect_refused('cars.delete_car_guide', format('select public.delete_car_guide(%L)', (select id from public.car_guides where car_id = car_b limit 1)));
  -- REQ 150 (b): tasks for the next user of department B's car.
  perform pg_temp.expect_refused('cars.request_car_tasks', format('select public.request_car_tasks(%L, array[''wash'']::public.car_task_kind[])', car_b));
  insert into public.car_tasks (department_id, car_id, kind, requested_by) values (dept_b, car_b, 'wash', member_b) returning id into task_b;
  perform pg_temp.expect_refused('cars.withdraw_car_task', format('select public.withdraw_car_task(%L)', task_b));
  perform pg_temp.expect_refused('cars.complete_car_task', format('select public.complete_car_task(%L)', task_b));
  assert (select status = 'open' from public.car_tasks where id = task_b), 'cross-department task call changed the task';
  -- REQ §13.114: scheduled maintenance of department B's car, called as department A's Sadran.
  insert into public.car_maintenance_blocks(car_id, department_id, starts_at, ends_at, reason, created_by)
  values (car_b, dept_b, date_trunc('hour', now()) + interval '2 days', date_trunc('hour', now()) + interval '3 days', 'iso', admin_id) returning id into block_b;
  insert into public.car_issues(car_id, department_id, reported_by, description, is_unsafe, category)
  values (car_b, dept_b, member_b, 'iso', true, 'mechanical') returning id into issue_b;
  perform pg_temp.expect_refused('cars.create_car_maintenance', format('select public.create_car_maintenance(%L, now() + interval ''5 days'', now() + interval ''6 days'')', car_b));
  perform pg_temp.expect_refused('cars.update_car_maintenance', format('select public.update_car_maintenance(%L, null, now() + interval ''9 days'')', block_b));
  perform pg_temp.expect_refused('cars.delete_car_maintenance', format('select public.delete_car_maintenance(%L)', block_b));
  perform pg_temp.expect_refused('cars.report_car_issue_unsafe_maintenance', format('select public.report_car_issue_unsafe_maintenance(%L, now() + interval ''3 hours'')', issue_b));
  perform pg_temp.expect_refused('cars.update_car_issue', format('select public.update_car_issue(%L, %L)', issue_b, 'resolve'));
  assert (select status = 'open' from public.car_issues where id = issue_b), 'cross-department update_car_issue resolved the issue';
  assert exists(select 1 from public.car_maintenance_blocks where id = block_b and ends_at = date_trunc('hour', now()) + interval '3 days'), 'cross-department maintenance call changed a block';
  perform pg_temp.expect_refused('cars.car_mileage_totals', format('select * from public.car_mileage_totals(%L, %L, 4)', dept_b, week_b));
  perform pg_temp.expect_refused('destinations.merge_destination', format('select public.merge_destination(%L, %L)', other_dest_b, home_b));
  perform pg_temp.expect_refused('destinations.suggest_destination', format('select public.suggest_destination(%L, %L, %L)', dept_b, 'Intruder Place', 'unknown'));

  -- origins (REQ §13.93, ORIGINS_PLAN §2) -----------------------------------
  perform pg_temp.expect_refused('origins.place_travel_for_week', format('select * from public.place_travel_for_week(%L, %L)', dept_b, week_b));
  perform pg_temp.expect_refused('origins.car_start_locations', format('select * from public.car_start_locations(%L, %L)', dept_b, week_b));
  perform pg_temp.expect_refused('origins.set_my_default_origin', format('select public.set_my_default_origin(%L, %L)', dept_b, other_dest_b));
  perform pg_temp.expect_refused('cars.set_my_preferred_car', format('select public.set_my_preferred_car(%L, %L)', dept_b, car_b));
  perform pg_temp.expect_refused('requests.route_minutes_preview', format('select public.route_minutes_preview(%L, %L::jsonb)', dept_b, '[]'));
  perform pg_temp.expect_refused('requests.route_hops_preview', format('select public.route_hops_preview(%L, %L::jsonb)', dept_b, '[]'));
  perform pg_temp.expect_refused('requests.route_hops_preview_place', format('select public.route_hops_preview(%L, jsonb_build_array(jsonb_build_object(''place_id'', %L), jsonb_build_object(''place_id'', %L)))', dept_a, home_b, other_dest_b));
  -- REQ §13.153: request_notes filters (never raises) — another department's note never comes back
  update public.requests set notes = 'B private note' where id = req_b;
  assert not exists (select 1 from public.request_notes(array[req_b])), 'requests.request_notes: FAILED cross-department note returned';
  -- REQ item 267: another department's skipped stops never come back (filters, never raises)
  assert not exists (select 1 from public.request_skipped_stops(array[req_b])), 'requests.request_skipped_stops: FAILED cross-department row returned';
  -- silent drops item 3: another department's riders are never named (filters, never raises)
  assert not exists (select 1 from public.riders_losing_places(ride_b, '[]'::jsonb)), 'rides.riders_losing_places: FAILED cross-department row returned';
  assert not exists (select 1 from public.ride_off_route_marks(ride_b)), 'rides.ride_off_route_marks: FAILED cross-department row returned';
  -- REQ §13.204: another department's request history is refused
  perform pg_temp.expect_refused('requests.request_history', format('select public.request_history(%L)', req_b));
  perform pg_temp.expect_refused('requests.route_minutes_preview_place', format('select public.route_minutes_preview(%L, jsonb_build_array(jsonb_build_object(''place_id'', %L), jsonb_build_object(''place_id'', %L)))', dept_a, home_b, other_dest_b));

  -- members / admin (is_admin()-gated, sadran_a is not admin) ---------------
  perform pg_temp.expect_refused('members.admin_approve_member', format('select public.admin_approve_member(%L, %L)', member_b, dept_b));
  perform pg_temp.expect_refused('members.admin_update_member', format('select public.admin_update_member(%L, %L::jsonb)', member_b, '{"display_name":"attack"}'));
  perform pg_temp.expect_refused('members.admin_set_sadran_assignments', format('select public.admin_set_sadran_assignments(%L, array[%L]::uuid[], null)', dept_b, member_b));

  -- proposals ---------------------------------------------------------------
  perform pg_temp.expect_refused('proposals.create_proposal',
    format('select public.create_proposal(%L, null, %L, %L::jsonb, %L, %L::uuid[], %L)', req_b3, 'deny',
      jsonb_build_object('reason', 'attack')::text, 'attack', '{}', 'sadran'));
  perform pg_temp.expect_refused('proposals.send_proposal', format('select public.send_proposal(%L)', proposal_b));
  perform pg_temp.expect_refused('proposals.proposal_car_conflicts', format('select public.proposal_car_conflicts(%L)', proposal_b));
  perform pg_temp.expect_refused('proposals.agree_proposal_offline', format('select public.agree_proposal_offline(%L)', proposal_b));
  perform pg_temp.expect_refused('proposals.send_draft_proposals', format('select public.send_draft_proposals(%L, %L, null)', dept_b, week_b));
  perform pg_temp.expect_refused('proposals.flush_held_notices', format('select public.flush_held_notices(%L, %L, null)', dept_b, week_b));
  perform pg_temp.expect_refused('proposals.preview_send_all', format('select public.preview_send_all(%L, %L, null)', dept_b, week_b));
  perform pg_temp.expect_refused('proposals.send_all_board_changes', format('select public.send_all_board_changes(%L, %L, null, null, null)', dept_b, week_b));
  perform pg_temp.expect_refused('proposals.discard_proposal', format('select public.discard_proposal(%L)', proposal_b));
  perform pg_temp.expect_refused('proposals.withdraw_proposal', format('select public.withdraw_proposal(%L)', proposal_b));
  perform pg_temp.expect_refused('proposals.apply_proposal', format('select public.apply_proposal(%L)', proposal_b));
  perform pg_temp.expect_refused('proposals.proposal_party_texts', format('select * from public.proposal_party_texts(%L)', proposal_b));
  perform pg_temp.expect_refused('proposals.record_answer_on_behalf', format('select public.record_answer_on_behalf(%L, %L, true, null)', proposal_b, member_b));

  -- weeks / policy / stats ----------------------------------------------------
  perform pg_temp.expect_refused('weeks.open_week', format('select public.open_week(%L, %L)', dept_b, week_b + 7));
  perform pg_temp.expect_refused('weeks.reopen_week', format('select public.reopen_week(%L, %L, %L, %L)', dept_b, week_b, 'open', 'bogus'));
  perform pg_temp.expect_refused('weeks.set_week_phase', format('select public.set_week_phase(%L, %L, %L)', dept_b, week_b, 'solving'));
  perform pg_temp.expect_refused('weeks.set_week_close_at', format('select public.set_week_close_at(%L, %L, %L)', dept_b, week_b, now()));
  perform pg_temp.expect_refused('weeks.unpublish_days', format('select public.unpublish_days(%L, %L, %L, %L)', dept_b, week_b, array[week_b + 1], 'bogus'));
  perform pg_temp.expect_refused('weeks.close_week_requests', format('select public.close_week_requests(%L, %L)', dept_b, week_b));
  perform pg_temp.expect_refused('weeks.ensure_department_weeks', format('select public.ensure_department_weeks(%L)', dept_b));
  perform pg_temp.expect_refused('weeks.publication_conflicts', format('select public.publication_conflicts(%L, %L)', dept_b, week_b));
  perform pg_temp.expect_refused('weeks.publication_readiness', format('select public.publication_readiness(%L, %L)', dept_b, week_b));
  perform pg_temp.expect_refused('proposals.agree_proposals_offline', format('select public.agree_proposals_offline(%L, %L, array[%L::date])', dept_b, week_b, week_b));
  perform pg_temp.expect_refused('weeks.publish_scores_fingerprint', format('select public.publish_scores_fingerprint(%L, %L)', dept_b, week_b));
  perform pg_temp.expect_refused('weeks.solver_state_fingerprint', format('select public.solver_state_fingerprint(%L, %L)', dept_b, week_b));
  perform pg_temp.expect_refused('weeks.record_solver_preview',
    format('select public.record_solver_preview(%L, %L, %L::jsonb)', dept_b, week_b,
      jsonb_build_object('rides', '[]'::jsonb, 'solver_version', 'test')::text));
  perform pg_temp.expect_refused('weeks.publish_siddur', format('select public.publish_siddur(%L, %L, %L::jsonb, null, %L::jsonb, null, true)', dept_b, week_b, '[]', '[]'));
  perform pg_temp.expect_refused('weeks.form_waitlist_groups', format('select public.form_waitlist_groups(%L, %L, %L)', dept_b, week_b, day_b));
  perform pg_temp.expect_refused('weeks.sadran_contact_of', format('select * from public.sadran_contact_of(%L, %L)', dept_b, week_b));
  perform pg_temp.expect_refused('weeks.fairness_stats', format('select * from public.fairness_stats(%L, %L, 3)', dept_b, week_b));
  perform pg_temp.expect_refused('weeks.department_stats', format('select public.department_stats(%L, %L, %L)', dept_b, week_b, week_b + 6));
  perform pg_temp.expect_refused('weeks.joinable_rides_for_request', format('select * from public.joinable_rides_for_request(%L)', req_b));
  -- REQ §13.154: the month view, typical usage and saving a reservation are department-scoped.
  perform pg_temp.expect_refused('planning.planning_month', format('select public.planning_month(%L, %L, %L)', dept_b, week_b, week_b + 6));
  perform pg_temp.expect_refused('planning.typical_usage', format('select public.typical_usage(%L)', dept_b));
  perform pg_temp.expect_refused('planning.save_reservation',
    format('select public.save_reservation(%L::jsonb)', jsonb_build_object('department_id', dept_b, 'trip_shape', 'round_trip',
      'depart_at', now() + interval '20 days', 'return_at', now() + interval '20 days 2 hours')::text));
  perform pg_temp.expect_refused('children.child_request_overlaps', format('select * from public.child_request_overlaps(%L, array[%L], now(), now() + interval ''1 hour'')', dept_b, 'x'));
  perform pg_temp.expect_refused('policies.create_policy_version', format('select public.create_policy_version(%L, %L::jsonb, null, %L::jsonb)', policy_b, '[]', '{}'));
  perform pg_temp.expect_refused('policies.set_policy_active', format('select public.set_policy_active(%L, false)', policy_b));
  perform pg_temp.expect_refused('policies.policy_week_alignment', format('select public.policy_week_alignment(%L)', policy_b));

  -- waitlist groups -------------------------------------------------------
  perform pg_temp.expect_refused('waitlist.resolve_waitlist_group',
    format('select public.resolve_waitlist_group(%L, array[%L]::uuid[], (select version from public.waitlist_groups where id = %L))', group_b, req_b_wl1, group_b));
  perform pg_temp.expect_refused('waitlist.cancel_waitlist_group',
    format('select public.cancel_waitlist_group(%L, (select version from public.waitlist_groups where id = %L))', group_b, group_b));
  -- REQ §13.157: joining a discussion and reading its held cars are department-scoped.
  perform pg_temp.expect_refused('waitlist.join_waitlist_discussion', format('select public.join_waitlist_discussion(%L)', req_b_wl1));
  perform pg_temp.expect_refused('waitlist.waitlist_group_holds', format('select * from public.waitlist_group_holds(%L, %L)', dept_b, week_b));
  -- REQ §13.182: the siddur's waiting list is for the department's own members.
  perform pg_temp.expect_refused('waitlist.siddur_waitlist', format('select * from public.siddur_waitlist(%L, %L)', dept_b, week_b));
  -- R23U2: which rides wait for an answer is for the department's own members.
  perform pg_temp.expect_refused('siddur.rides_awaiting_answer', format('select * from public.rides_awaiting_answer(%L, %L)', dept_b, week_b));
  perform pg_temp.expect_refused('waitlist.place_waiting_request', format('select public.place_waiting_request(%L, %L, now() + interval ''1 day'', now() + interval ''1 day 2 hours'', 1)', req_b_wl1, car_b));

  -----------------------------------------------------------------------
  -- R1 regression (`20260924110000_apply_solver_result_department_scope.sql`): sadran_a
  -- manages department A (not B). Calling apply_solver_result with A's OWN department/week
  -- (which passes the top-level can_manage_week check) but a request_statuses entry naming
  -- a department-B request must leave that B request completely untouched.
  -----------------------------------------------------------------------
  select status, status_reason, version into v_status, v_reason, v_version from public.requests where id = req_b;
  v_result := public.apply_solver_result(dept_a, week_a, jsonb_build_object(
    'mode', 'full', 'rides', '[]'::jsonb,
    'request_statuses', jsonb_build_array(jsonb_build_object('request_id', req_b, 'status', 'denied', 'status_reason', 'ATTACK')),
    'input_hash', 'r12-iso-test', 'solver_version', 'test', 'started_at', now(), 'finished_at', now(), 'duration_ms', 0,
    'policy_version_id', (select p.current_version_id from public.policies p where p.department_id = dept_a and p.is_active order by p.created_at limit 1)
  ));
  assert (v_result ->> 'run_id') is not null, 'R1 regression: apply_solver_result on A''s own week must still succeed';
  assert (select status = v_status and status_reason is not distinct from v_reason and version = v_version
          from public.requests where id = req_b),
    'R1 regression FAILED: apply_solver_result(A, A''s week) rewrote department B''s request via an unscoped request_statuses entry';

  -- Direct call with B's own ids is refused outright (the ordinary can_manage_week gate).
  perform pg_temp.expect_refused('requests.apply_solver_result',
    format('select public.apply_solver_result(%L, %L, %L::jsonb)', dept_b, week_b,
      jsonb_build_object('mode', 'full', 'rides', '[]'::jsonb, 'request_statuses', '[]'::jsonb,
        'solver_version', 'test', 'started_at', now(), 'finished_at', now(), 'duration_ms', 0)::text));

  -----------------------------------------------------------------------
  -- Direct UPDATE-by-trigger test of requests_status_guard() (20260924110100): the table
  -- itself refuses a cross-department write with no RPC involved at all.
  -----------------------------------------------------------------------
  begin
    update public.requests set status = 'denied' where id = req_b;
    raise exception 'trigger test FAILED: sadran_a directly updated department B''s request status';
  exception when others then
    if sqlerrm like 'trigger test FAILED%' then raise; end if;
  end;
  begin
    update public.requests set status_reason = 'ATTACK' where id = req_b;
    raise exception 'trigger test FAILED: sadran_a directly updated department B''s request status_reason';
  exception when others then
    if sqlerrm like 'trigger test FAILED%' then raise; end if;
  end;

  -- Same-department control: an ordinary member of B (not the requester, not a manager)
  -- must ALSO be refused — the guard's pre-existing requester/manager distinction is intact.
  perform set_config('request.jwt.claims', jsonb_build_object('sub', member_b2, 'role', 'authenticated')::text, true);
  begin
    update public.requests set status = 'denied' where id = req_b;
    raise exception 'trigger control FAILED: a non-managing member of B updated another member''s request';
  exception when others then
    if sqlerrm like 'trigger control FAILED%' then raise; end if;
  end;

  -- Positive control: department B's own manager CAN still move a department-B request
  -- directly (can_manage_week branch) — the new gate is additive, not a new restriction on
  -- legitimate same-department managers.
  insert into public.requests (id, department_id, week_start, requester_id, filed_by, destination_id, ride_type_id,
    trip_shape, depart_at, return_at, adults, submitted_at, status)
  values (gen_random_uuid(), dept_b, week_b, member_b2, member_b2, home_b, ride_type_b, 'round_trip',
    (day_b + time '18:00') at time zone 'Asia/Jerusalem', (day_b + time '19:00') at time zone 'Asia/Jerusalem',
    1, now(), 'submitted') returning id into req_b4;
  perform set_config('request.jwt.claims', jsonb_build_object('sub', member_b, 'role', 'authenticated')::text, true);
  update public.requests set status = 'denied', status_reason = 'MANAGER_OK' where id = req_b4;
  assert (select status = 'denied' from public.requests where id = req_b4),
    'positive control FAILED: department B''s own Sadran must still be able to deny a department-B request directly';

  raise notice 'department_isolation.sql: all RPC/trigger isolation assertions passed';
end $$;

-----------------------------------------------------------------------
-- Completeness check (style of rls_smoke.sql TEST 14): every SECURITY DEFINER function
-- granted to `authenticated` is either isolation-tested above (iso_covered) or has an
-- explicit, honest one-word exemption reason (iso_exempt). A function in neither array
-- fails the suite — the forcing function docs/TODO.md R12 asks for.
-----------------------------------------------------------------------
do $$
declare
  iso_covered text[] := array[
    'submit_request','withdraw_request','set_manual_boost','set_freed_slot_opt_out','set_request_children','answer_short_turnaround',
    'set_request_companions','withdraw_all_requests','submit_series_request','enter_waiting_list','apply_solver_result',
    'edit_ride','edit_ride_over_reservation','reservation_into_ride','cancel_ride','unassign_ride','restore_removed_reservation','board_changes_since','board_live_events','mark_board_seen','undo_board_change','ask_plan_context','ask_plan_run','ask_plan_undo','ask_fix_log','ask_fix_outcome','unmerge_request','split_ride_companion','merge_preview','merge_previews','set_request_trip_type','switch_request_plan','ride_route','request_ride_change','request_ride_shorten','ride_shorten_options','ride_shorten_options_for_request','set_ride_editors','ride_editor_withdraw_request','ride_editor_cancel_ride','respond_ride_change','cancel_ride_change',
    'update_ride_public_notes','add_ride_passengers','ride_stop_options','add_ride_stop','ride_stop_remove_preview','remove_ride_stop','ride_add_matching_requests','set_ride_passengers','remove_ride_person','remove_ride_person_told','remove_ride_requester','remove_ride_requester_told','set_ride_person_part','leave_ride_as_guest','cancel_ride_part',
    'log_car_care','report_car_issue','log_car_kilometrage','set_car_kilometrage','submit_car_checklist','upsert_car_checklist_item','move_car_checklist_item','delete_car_checklist_item','upsert_car_guide_topic','move_car_guide_topic','delete_car_guide_topic','save_car_guide','delete_car_guide','request_car_tasks','withdraw_car_task','complete_car_task','merge_destination','suggest_destination','car_mileage_totals',
    'admin_approve_member','admin_update_member','admin_set_sadran_assignments',
    'create_proposal','send_proposal','send_draft_proposals','flush_held_notices','preview_send_all','send_all_board_changes','agree_proposal_offline','agree_proposals_offline','proposal_car_conflicts','discard_proposal','withdraw_proposal','apply_proposal','record_answer_on_behalf','proposal_party_texts',
    'open_week','reopen_week','set_week_phase','set_week_close_at','close_week_requests','unpublish_days','ensure_department_weeks',
    'publication_readiness','publication_conflicts','publish_siddur','record_solver_preview','form_waitlist_groups',
    'publish_scores_fingerprint','solver_state_fingerprint','sadran_contact_of','fairness_stats','department_stats','joinable_rides_for_request',
    'planning_month','typical_usage','save_reservation',
    'create_policy_version','set_policy_active','policy_week_alignment','resolve_waitlist_group','cancel_waitlist_group','join_waitlist_discussion','waitlist_group_holds','siddur_waitlist','rides_awaiting_answer','place_waiting_request',
    'place_travel_for_week','car_start_locations','set_my_default_origin','set_my_preferred_car','route_minutes_preview','route_hops_preview','request_notes','request_skipped_stops','riders_losing_places','ride_off_route_marks','request_history',
    'my_co_guardians','set_ride_driver','set_ride_driver_from_people','ride_driver_choices','withdraw_duplicate_request','restore_duplicate_request','close_request','restore_closed_request','sadran_cancel_ride','place_on_own_car','set_own_private_car','add_car_owner','remove_car_owner','set_car_use_scope','child_request_overlaps',
    'mark_car_move','shorten_series','split_series','leave_merged_ride','leave_merged_ride_fit','leave_ride_fit_preview','ride_busy_people','cancel_series_day','one_way_partner','place_one_way_pair','join_drop_off_legs','place_series_on_car',
    'create_car_maintenance','update_car_maintenance','delete_car_maintenance','report_car_issue_unsafe_maintenance','update_car_issue'
  ];
  -- 'name:one-word-reason'. Duplicated names (day_date_label has two overloads) are fine —
  -- the completeness check below groups by proname.
  iso_exempt text[] := array[
    'my_car_tasks:caller_scoped', 'my_ride_editor_links:caller_scoped', 'my_ride_owners:caller_scoped',
    -- FC1: runs one of the covered RPCs above as the caller (their own checks refuse another department) and rolls it back.
    'freed_car_preview:delegates-rolled-back',
    -- PF1 / DC1: the policies' once-per-query sets — only the caller's own departments, weeks, requests and proposals.
    'my_department_ids:caller_scoped', 'my_sadran_department_ids:caller_scoped', 'my_sadran_weeks:caller_scoped',
    'my_department_access:caller_scoped', 'my_owned_car_ids:caller_scoped', 'private_car_users:member_of-empty', 'my_guarded_request_ids:caller_scoped', 'my_companion_request_ids:caller_scoped', 'my_proposal_ids:caller_scoped',
    'is_guardian_on_request:read-helper',
    'can_manage_any_open_week:read-helper', 'can_manage_operations:read-helper', 'can_manage_car:read-helper', 'can_define_car_checklist:read-helper', 'is_car_admin:read-helper', 'admin_set_car_admin:admin-only', 'preference_stats:admin-only', 'report_client_preferences:caller_scoped', 'car_base_location:read-helper',
    'can_manage_week:read-helper', 'day_date_label:read-helper', 'is_admin:read-helper',
    'is_approved:read-helper', 'is_ride_editor_of:read-helper', 'is_car_responsible:read-helper', 'is_day_public:read-helper',
    'is_proposal_party:read-helper', 'is_request_companion:read-helper', 'is_sadran:read-helper',
    'is_sadran_any:read-helper', 'is_week_public:read-helper', 'member_of:read-helper',
    'phone_of:read-helper', 'profile_phones:read-helper', 'request_served_by_public_ride:read-helper',
    'sadranim_of:read-helper',
    -- REQ §13.93 "Multi-stop rides": per-id derived-data reader referenced directly inside
    -- `v_my_requests`/`v_board_rides` (security_invoker views), same category as
    -- request_served_by_public_ride/is_request_companion above.
    'request_stops_with_eta:read-helper',
    'ride_request_ride_leg:read-helper',
    -- REQ §13.94: per-ride route JSON read inside `v_board_rides` (security_invoker view; rows already
    -- filtered by rides_select, the function re-checks visibility and returns [] otherwise).
    'ride_route_json:read-helper',
    -- REQ item 246 h: a ride sheet's stops view (who rides which stretch, free seats); null unless _ride_route_visible.
    'ride_stretches:read-helper',
    -- O28-8: `ride_route_json` for a list of rides, read inside `week_board_rides_rows`; the same per-ride visibility
    -- (`_ride_route_visible`'s rule, evaluated once per week / day) — an invisible ride's route is [].
    'ride_routes_json:read-helper',
    -- O28-8: the week's ride rows read as the owner, only when the caller manages that week and is a member of its
    -- department (else nothing; week_board_rides.sql holds it to v_board_rides and checks it returns nothing to others).
    'week_board_rides_managed:self-only',
    -- PF1: board-ride rows for a list of ride ids, read as the owner; returns a ride only to an approved member of its
    -- department / an admin, under rides_select's own rule. _board_rows_oracle.sql (run after every suite) compares it
    -- with v_board_rides per viewer and requires nothing at all for a person outside the department.
    'board_rows:self-only',
    -- REQ §13.127: "may I open this request in the edit form" for the caller only (request_related / can_manage_week of the
    -- request's own week); returns a boolean, writes nothing.
    'can_edit_request:self-only',
    -- R13B17: a waitlisted request's current cause, only for the request's related people / the week's Sadran (null otherwise;
    -- waitlist_cause.sql (2)); reads, writes nothing.
    'waitlist_cause:self-only', 'request_waitlist_causes:self-only',
    -- R13M5: moves the caller's own request (requester only) onto a ride of the request's department.
    'join_other_ride:self-only',
    -- DP1-1b: refuses unless request_related / can_manage_week of the request's own week, and the ride is in its week.
    'join_ride_with_request:inspected',
    -- DP1-7: who closed each request and when, only for ids the caller may read (request_history's rule); others are left out.
    'closed_request_closers:read-helper',
    -- REQ §13.129 (b): refused unless the caller drives the ride (so it is the caller's own department's ride).
    'hand_over_own_ride:inspected',
    'claim_freed_slot:self-only', 'register_push_subscription:self-only', 'send_test_notification:self-only', 'deliver_changelog:self-only',
    'resume_request_template:self-only', 'save_request_template:self-only',
    'snooze_request_template:self-only', 'stop_request_template:self-only',
    -- REQ §13.154: cancels only the caller's own reservation (requester_id = auth.uid()).
    'cancel_reservation:self-only',
    'withdraw_freed_slot_claim:self-only',
    'answer_proposal:token-auth',
    'create_department:admin-global', 'grant_admin:admin-global', 'initialize_department_catalogs:admin-global',
    'move_series:inspected', 'swap_day_cars:inspected', 'preview_day_car_swap:inspected',
    'report_car_issue_unsafe_to_maintenance:inspected', 'approve_claim:inspected',
    'close_offer:inspected', 'claim_ride_driver:inspected', 'release_ride_driver:inspected', 'take_over_ride_driver:inspected', 'member_merge_preview:inspected', 'member_merge_ride:inspected', 'my_ride_parts:inspected',
    -- REQ §13.168: both refuse unless can_manage_week() of the offer's own department/week (as approve_claim).
    'award_freed_option:inspected', 'discuss_freed_candidates:inspected',
    -- QA run 17 R17B5: refuses unless can_manage_week() of the offer's own department/week.
    'refresh_freed_offer:inspected',
    -- REQ item 258 (AI1): opt-in and evaluation cases are admin-only; the rest touch only the caller's own
    -- ask_access row / turns / conversation. finish_ask_conversation also refuses a request outside the
    -- conversation's own department or one the caller is not related to (ask_semantics.sql (5)).
    'admin_set_ask_access:admin-global', 'set_ask_eval_case:admin-global',
    'set_my_ask_hidden:self-only', 'ack_ask_disclaimer:self-only', 'mark_ask_turn:self-only',
    'finish_ask_conversation:inspected',
    -- ask_context runs as the caller (security invoker, their own RLS) and refuses a department they are not a member of
    -- (ask_semantics.sql (10)).
    'ask_context:caller_scoped'
  ];
  v_exempt_names text[];
  v_uncovered text;
  v_double_classified text;
begin
  select array_agg(split_part(x, ':', 1)) into v_exempt_names from unnest(iso_exempt) x;

  select string_agg(distinct p.proname, ', ') into v_uncovered
  from pg_proc p
  where p.pronamespace = 'public'::regnamespace
    and p.prosecdef
    and has_function_privilege('authenticated', p.oid, 'execute')
    and p.proname <> all (iso_covered)
    and p.proname <> all (v_exempt_names);
  assert v_uncovered is null,
    format('department_isolation.sql FAILED: functions granted to authenticated but neither isolation-tested nor exempted: %s', v_uncovered);

  select string_agg(distinct c, ', ') into v_double_classified
  from unnest(iso_covered) c where c = any (v_exempt_names);
  assert v_double_classified is null,
    format('department_isolation.sql FAILED: functions both covered and exempted: %s', v_double_classified);

  raise notice 'department_isolation.sql: completeness check passed (% covered, % exempt)', cardinality(iso_covered), cardinality(v_exempt_names);
end $$;

-- Positive control for the requests guard (20260924110300): a signed-in second party of a
-- proposal is neither the request's requester nor a manager, yet declining must still roll
-- the request back to its previous status (proposals_status_guard is a system transition).
do $$
declare
  dept uuid := '00000000-0000-0000-0000-000000000001';
  manager uuid := '00000000-0000-0000-0000-000000000102';
  member uuid := '00000000-0000-0000-0000-000000000103';
  other_member uuid := '00000000-0000-0000-0000-000000000104';
  w date := public.current_week_start() + 91;
  req uuid; pid uuid; toks jsonb;
begin
  insert into public.weeks(department_id, week_start, phase, open_at, close_at, publish_at)
    values (dept, w, 'open', now() - interval '1 day', now() + interval '1 day', now() + interval '2 days');
  insert into public.requests(department_id, week_start, requester_id, filed_by, destination_id, ride_type_id, depart_at, return_at, status)
    values (dept, w, member, member, '00000000-0000-0000-0000-000000000011', '00000000-0000-0000-0000-000000000021',
      ((w + 1) + time '08:00') at time zone 'Asia/Jerusalem', ((w + 1) + time '10:00') at time zone 'Asia/Jerusalem', 'submitted')
    returning id into req;
  perform set_config('request.jwt.claims', jsonb_build_object('sub', manager, 'role', 'authenticated')::text, true);
  pid := public.create_proposal(req, null, 'deny', '{"reason":"fixture"}', 'Two-party fixture', array[other_member]);
  toks := public.send_proposal(pid);
  perform set_config('request.jwt.claims', jsonb_build_object('sub', other_member, 'role', 'authenticated')::text, true);
  perform public.answer_proposal(toks -> 'party_tokens' ->> other_member::text, false);
  assert (select status = 'declined' from public.proposals where id = pid), 'second-party decline did not decline the proposal';
  assert (select status = 'submitted' from public.requests where id = req), 'second-party decline did not restore the request';
  perform set_config('request.jwt.claims', '', true);
  raise notice 'department_isolation.sql: second-party decline passes the requests guard';
end $$;

rollback;
