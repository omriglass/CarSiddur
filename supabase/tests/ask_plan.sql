-- AI2 / AI3 (REQ items 287, 288): a plan in words runs as one board transaction. Checked: the guard (a Sadran the
-- admin opted in only), the dry run leaves nothing, a stale week and a refused step change nothing, an applied plan
-- is one `board_plans` row with one txid and its undo puts the week back exactly (incl. a removed companion and an
-- agreed proposal), and a person the Sadran has not talked to gets a draft. Each simulated board request gets its
-- own `app.audit_txid` (the suite is one transaction).
begin;

create function pg_temp.board_state(dept uuid, w date) returns jsonb language sql stable as $f$
  select jsonb_build_object(
    'rides', (select jsonb_agg(to_jsonb(r) - 'updated_at' - 'version' order by r.id) from public.rides r
               where r.department_id = dept and r.week_start = w),
    'links', (select jsonb_agg(to_jsonb(rr) - 'updated_at' order by rr.ride_id, rr.request_id, rr.leg)
                from public.ride_requests rr join public.rides r on r.id = rr.ride_id
               where r.department_id = dept and r.week_start = w),
    'requests', (select jsonb_agg(to_jsonb(q) - 'updated_at' - 'version' order by q.id) from public.requests q
                  where q.department_id = dept and q.week_start = w),
    'companions', (select jsonb_agg(to_jsonb(c) order by c.request_id, c.profile_id) from public.request_companions c
                    join public.requests q on q.id = c.request_id where q.department_id = dept and q.week_start = w),
    'proposals', (select jsonb_agg(jsonb_build_object('id', p.id, 'status', p.status) order by p.id) from public.proposals p
                   where p.department_id = dept and p.week_start = w and p.status::text not in ('withdrawn', 'discarded')));
$f$;

do $$
declare
  dept uuid := '00000000-0000-0000-0000-000000000001';
  manager uuid := '00000000-0000-0000-0000-000000000102';
  member uuid := '00000000-0000-0000-0000-000000000103';
  member2 uuid := '00000000-0000-0000-0000-000000000104';
  home uuid := '00000000-0000-0000-0000-000000000010';
  carA uuid := '00000000-0000-0000-0000-000000000040';
  carB uuid := '00000000-0000-0000-0000-000000000042';
  w date := public.current_week_start() + 217;
  d1 date; t1 timestamptz; t2 timestamptz;
  q1 uuid; q2 uuid; r1 uuid; r2 uuid;
  before jsonb; res jsonb; steps jsonb; plan uuid; msg text;
  board text := '{"x-app-surface":"board"}';
begin
  d1 := w + 1;
  t1 := (d1 + time '08:00') at time zone 'Asia/Jerusalem';
  t2 := (d1 + time '14:00') at time zone 'Asia/Jerusalem';
  insert into public.weeks(department_id, week_start, phase, open_at, close_at, publish_at)
    values (dept, w, 'open', now() - interval '2 days', now() + interval '1 day', now() + interval '2 days');
  insert into public.requests(department_id, week_start, requester_id, filed_by, destination_id, ride_type_id, depart_at, return_at, status)
    values (dept, w, member, member, '00000000-0000-0000-0000-000000000011', '00000000-0000-0000-0000-000000000021', t1, t1 + interval '2 hours', 'submitted')
    returning id into q1;
  insert into public.requests(department_id, week_start, requester_id, filed_by, destination_id, ride_type_id, depart_at, return_at, status)
    values (dept, w, member2, member2, '00000000-0000-0000-0000-000000000011', '00000000-0000-0000-0000-000000000021', t2, t2 + interval '2 hours', 'submitted')
    returning id into q2;
  insert into public.request_companions(request_id, profile_id) values (q1, member2);
  insert into public.rides(department_id, week_start, car_id, starts_at, ends_at, origin_id, destination_id, driver_id, status, created_by)
    values (dept, w, carA, t1, t1 + interval '2 hours', home, home, member, 'draft', manager) returning id into r1;
  insert into public.ride_requests(ride_id, request_id, role, leg, car_mode) values (r1, q1, 'driver', 'both', 'keep');
  insert into public.rides(department_id, week_start, car_id, starts_at, ends_at, origin_id, destination_id, driver_id, status, created_by)
    values (dept, w, carB, t2, t2 + interval '2 hours', home, home, member2, 'draft', manager) returning id into r2;
  insert into public.ride_requests(ride_id, request_id, role, leg, car_mode) values (r2, q2, 'driver', 'both', 'keep');
  perform set_config('app.system_status_transition', 'on', true);
  update public.requests set status = 'assigned' where id in (q1, q2);
  perform set_config('app.system_status_transition', 'off', true);
  -- the setup's own notices (the companion, the week opening) share this transaction's clock with the plan below, and
  -- the undo refuses a change that told someone at the same moment — they are not the plan's
  delete from public.notifications where created_at = now();
  perform set_config('request.headers', board, true);
  steps := jsonb_build_array(
    jsonb_build_object('op', 'swap_cars', 'day', d1, 'car_a', carA, 'car_b', carB),
    jsonb_build_object('op', 'remove_person', 'ride', r1, 'person', member2));

  -- (1) the guard: the week's Sadran without the admin's switch, and a member with it
  perform set_config('request.jwt.claims', jsonb_build_object('sub', manager, 'role', 'authenticated')::text, true);
  delete from public.ask_access where profile_id in (manager, member);
  begin
    perform public.ask_plan_context(dept, w);
    raise exception 'a Sadran without the switch read the plan context';
  exception when others then
    get stacked diagnostics msg = message_text;
    assert msg = 'ask_not_enabled', format('(1) expected ask_not_enabled, got %s', msg);
  end;
  insert into public.ask_access(profile_id, granted_by) values (manager, manager), (member, manager);
  perform set_config('request.jwt.claims', jsonb_build_object('sub', member, 'role', 'authenticated')::text, true);
  begin
    perform public.ask_plan_run(dept, w, steps, false);
    raise exception 'a member ran a plan';
  exception when others then
    get stacked diagnostics msg = message_text;
    assert msg = 'not_authorized', format('(1) expected not_authorized, got %s', msg);
  end;
  perform set_config('request.jwt.claims', jsonb_build_object('sub', manager, 'role', 'authenticated')::text, true);
  assert (public.ask_plan_context(dept, w) -> 'waiting') is not null, '(1) context has no waiting list';

  -- (2) the dry run reports the change and leaves nothing behind
  before := pg_temp.board_state(dept, w);
  perform set_config('app.audit_txid', '9100000001', true);
  res := public.ask_plan_run(dept, w, steps, false);
  assert res ->> 'status' = 'checked', format('(2) dry run: %s', res);
  assert jsonb_array_length(res -> 'changes') = 2, format('(2) expected two changed rides: %s', res -> 'changes');
  assert pg_temp.board_state(dept, w) = before, '(2) the dry run changed the week';
  assert not exists (select 1 from public.board_plans where department_id = dept and week_start = w), '(2) the dry run left a plan';
  assert not exists (select 1 from public.audit_log where txid = 9100000001), '(2) the dry run left audit rows';

  -- (3) a week that changed since the check: stale, nothing done
  res := public.ask_plan_run(dept, w, steps, true, 'not-the-fingerprint');
  assert res ->> 'status' = 'stale', format('(3) expected stale: %s', res);
  assert pg_temp.board_state(dept, w) = before, '(3) a stale apply changed the week';

  -- (4) one refused step: the whole plan is refused, the good step rolled back
  perform set_config('app.audit_txid', '9100000002', true);
  res := public.ask_plan_run(dept, w, jsonb_build_array(steps -> 0, jsonb_build_object('op', 'move_ride', 'ride', gen_random_uuid(), 'start', '09:00')),
    true, public._ask_plan_fingerprint(dept, w));
  assert res ->> 'status' = 'refused', format('(4) expected refused: %s', res);
  assert (res -> 'steps' -> 0 ->> 'ok')::boolean and res -> 'steps' -> 1 ->> 'error' = 'ride_not_found', format('(4) step report: %s', res -> 'steps');
  assert pg_temp.board_state(dept, w) = before, '(4) a refused plan changed the week';

  -- (5) apply: one plan, one transaction; its undo puts the week back (the companion too); redo and undo again
  perform set_config('app.held_audit_floor', (select max(id) from public.audit_log)::text, true);
  perform set_config('app.audit_txid', '9100000003', true);
  res := public.ask_plan_run(dept, w, steps, true, public._ask_plan_fingerprint(dept, w), null, '{}', 'swap the cars', 'plan', null, '{}');
  assert res ->> 'status' = 'applied', format('(5) expected applied: %s', res);
  plan := (res ->> 'plan_id')::uuid;
  assert (select txid from public.board_plans where id = plan) = 9100000003, '(5) the plan does not name its transaction';
  assert (select car_id from public.rides where id = r1) = carB and (select car_id from public.rides where id = r2) = carA, '(5) cars not swapped';
  assert not exists (select 1 from public.request_companions where request_id = q1 and profile_id = member2), '(5) companion not removed';
  perform set_config('app.audit_txid', '9100000004', true);
  perform public.ask_plan_undo(plan);
  assert pg_temp.board_state(dept, w) = before, format('(5) undo did not restore the week: %s', pg_temp.board_state(dept, w));
  assert not exists (select 1 from public.notifications where recipient_id = member2 and event = 'companion_added' and created_at = now()),
    '(5) the undo told the restored companion they were added';
  assert (select undone_at is not null and undo_txid = 9100000004 from public.board_plans where id = plan), '(5) plan not marked undone';
  begin
    perform public.ask_plan_undo(plan);
    raise exception 'a plan was undone twice';
  exception when others then
    get stacked diagnostics msg = message_text;
    assert msg = 'plan_already_undone', format('(5) expected plan_already_undone, got %s', msg);
  end;
  perform set_config('app.audit_txid', '9100000005', true);
  perform public.ask_plan_undo(plan, true);
  assert (select car_id from public.rides where id = r1) = carB, '(5) redo did not swap again';
  assert (select undone_at is null and txid = 9100000005 from public.board_plans where id = plan), '(5) redo not recorded';
  perform set_config('app.audit_txid', '9100000006', true);
  perform public.ask_plan_undo(plan);
  assert pg_temp.board_state(dept, w) = before, '(5) undoing the redo did not restore the week';

  -- (6) other hours: nobody talked to → a draft proposal; agreed → applied, and the undo takes the proposal back
  steps := jsonb_build_array(jsonb_build_object('op', 'move_ride', 'ride', r1, 'start', '09:00', 'end', '11:00'));
  perform set_config('app.audit_txid', '9100000007', true);
  res := public.ask_plan_run(dept, w, steps, true, public._ask_plan_fingerprint(dept, w), array[]::uuid[]);
  assert res ->> 'status' = 'applied' and res -> 'steps' -> 0 ->> 'status' = 'draft', format('(6) expected a draft: %s', res);
  assert (res -> 'steps' -> 0 -> 'people') ? member::text, format('(6) the member is not asked: %s', res -> 'steps');
  assert exists (select 1 from public.proposals where department_id = dept and week_start = w and status = 'draft'), '(6) no draft proposal';
  assert (select starts_at from public.rides where id = r1) = t1, '(6) a draft moved the ride';
  perform set_config('app.audit_txid', '9100000008', true);
  perform public.ask_plan_undo((res ->> 'plan_id')::uuid);
  assert pg_temp.board_state(dept, w) = before, '(6) undo of the draft plan did not restore the week';
  perform set_config('app.audit_txid', '9100000009', true);
  res := public.ask_plan_run(dept, w, steps, true, public._ask_plan_fingerprint(dept, w), array[member]);
  assert res ->> 'status' = 'applied' and res -> 'steps' -> 0 ->> 'status' = 'done', format('(6) expected agreed and done: %s', res);
  assert (select starts_at from public.rides r join public.ride_requests rr on rr.ride_id = r.id
           where rr.request_id = q1 and r.status <> 'cancelled' limit 1) = t1 + interval '1 hour', '(6) the agreed move did not happen';
  perform set_config('app.audit_txid', '9100000010', true);
  perform public.ask_plan_undo((res ->> 'plan_id')::uuid);
  assert pg_temp.board_state(dept, w) = before, format('(6) undo of the agreed plan did not restore the week: %s', pg_temp.board_state(dept, w));
  -- redo of an agreed plan (owner 2026-12-08: it was refused) — restoring the members' "accepted" must not apply the
  -- proposal again, and the restored proposal's ride must not withdraw it
  perform set_config('app.audit_txid', '9100000011', true);
  perform public.ask_plan_undo((res ->> 'plan_id')::uuid, true);
  assert (select starts_at from public.rides r join public.ride_requests rr on rr.ride_id = r.id
           where rr.request_id = q1 and r.status <> 'cancelled' limit 1) = t1 + interval '1 hour', '(6) redo did not move the ride again';
  assert (select count(*) from public.proposals where department_id = dept and week_start = w and status = 'applied') = 1, '(6) redo applied the proposal twice';
  perform set_config('app.audit_txid', '9100000012', true);
  perform public.ask_plan_undo((res ->> 'plan_id')::uuid);
  assert pg_temp.board_state(dept, w) = before, '(6) undo after redo did not restore the week';

  -- (7) AI3 (REQ item 288 f): the served requests before → after (the policy score per alternative)
  steps := jsonb_build_array(jsonb_build_object('op', 'set_driver', 'ride', r2, 'person', member2));
  res := public.ask_plan_run(dept, w, jsonb_build_array(jsonb_build_object('op', 'swap_cars', 'day', d1, 'car_a', carA, 'car_b', carB)), false);
  assert res -> 'served_gained' = '[]'::jsonb and res -> 'served_lost' = '[]'::jsonb, format('(7) a swap serves the same requests: %s', res);
  update public.rides set driver_id = null, needs_driver = true where id = r2;
  res := public.ask_plan_run(dept, w, steps, false);
  assert res -> 'served_gained' = jsonb_build_array(q2), format('(7) a driver found serves q2: %s', res);
  update public.rides set driver_id = member2, needs_driver = false where id = r2;

  -- (8) the agent's run log: the author writes and reads it, records what was shown and picked; nobody else may
  declare
    run uuid; other_plan uuid;
  begin
    run := public.ask_fix_log(dept, w, 'gemini', 'gal cannot ride with omri', '{"alternatives":[]}'::jsonb, 'm', 'v', '[]'::jsonb, '{}', null, 1200);
    assert (select source = 'gemini' and created_by = manager and latency_ms = 1200 from public.ask_fix_runs where id = run), '(8) run not logged';
    begin
      perform public.ask_fix_log(dept, w, 'other', 'x', null);
      raise exception 'an unknown source was logged';
    exception when others then
      get stacked diagnostics msg = message_text;
      assert msg = 'invalid_source', format('(8) expected invalid_source, got %s', msg);
    end;
    insert into public.board_plans (department_id, week_start, created_by, source, steps, txid)
      values (dept, w, manager, 'fix', '[]', 1) returning id into other_plan;
    perform public.ask_fix_outcome(run, 2);
    perform public.ask_fix_outcome(run, null, 2, other_plan);
    assert (select shown = 2 and picked = 2 and picked_plan_id = other_plan from public.ask_fix_runs where id = run), '(8) outcome not recorded';
    -- a plan made by hand ('plan') is not an agent's pick
    update public.board_plans set source = 'plan' where id = other_plan;
    begin
      perform public.ask_fix_outcome(run, null, 1, other_plan);
      raise exception 'a hand-made plan was recorded as the pick';
    exception when others then
      get stacked diagnostics msg = message_text;
      assert msg = 'not_found', format('(8) expected not_found, got %s', msg);
    end;
    -- another Sadran of the department may not touch this run, nor read it
    perform set_config('request.jwt.claims', jsonb_build_object('sub', member, 'role', 'authenticated')::text, true);
    begin
      perform public.ask_fix_outcome(run, 1);
      raise exception 'someone else recorded an outcome';
    exception when others then
      get stacked diagnostics msg = message_text;
      assert msg = 'not_found', format('(8) expected not_found, got %s', msg);
    end;
    set local role authenticated;
    assert not exists (select 1 from public.ask_fix_runs where id = run), '(8) a member read the Sadran''s run';
    reset role;
    perform set_config('request.jwt.claims', jsonb_build_object('sub', manager, 'role', 'authenticated')::text, true);
    -- kept a month
    update public.ask_fix_runs set created_at = now() - interval '32 days' where id = run;
    perform public.ask_fix_log(dept, w, 'paste', 'again', null);
    assert not exists (select 1 from public.ask_fix_runs where id = run), '(8) a run older than a month was kept';
  end;

  -- (9) only a start, later than the old end (the AI3 eval, 2026-12-10): the ride keeps its length — no range error
  res := public.ask_plan_run(dept, w, jsonb_build_array(jsonb_build_object('op', 'move_ride', 'ride', r1, 'start', '15:00')), false);
  assert (res -> 'steps' -> 0 ->> 'ok')::boolean, format('(9) a later start alone was refused: %s', res -> 'steps');
  assert exists (select 1 from jsonb_array_elements(res -> 'changes') c
                  where (c -> 'after' ->> 'ends_at')::timestamptz - (c -> 'after' ->> 'starts_at')::timestamptz = interval '2 hours'
                    and ((c -> 'after' ->> 'starts_at')::timestamptz at time zone 'Asia/Jerusalem')::time = time '15:00'),
    format('(9) the ride did not move to 15:00-17:00: %s', res -> 'changes');
  select s, e into t1, t2 from public._ask_plan_hours(d1, '{"end":"07:00"}'::jsonb, (d1 + time '08:00') at time zone 'Asia/Jerusalem', (d1 + time '10:00') at time zone 'Asia/Jerusalem');
  assert (t1 at time zone 'Asia/Jerusalem')::time = time '05:00' and (t2 at time zone 'Asia/Jerusalem')::time = time '07:00', '(9) an earlier end alone did not keep the length';
  select s, e into t1, t2 from public._ask_plan_hours(d1, '{"start":"09:00"}'::jsonb, (d1 + time '08:00') at time zone 'Asia/Jerusalem', (d1 + time '10:00') at time zone 'Asia/Jerusalem');
  assert (t2 at time zone 'Asia/Jerusalem')::time = time '10:00', '(9) a start that still fits moved the end';

  raise notice 'ask_plan.sql: all assertions passed';
end $$;

rollback;
