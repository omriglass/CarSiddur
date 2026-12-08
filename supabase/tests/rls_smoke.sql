-- RLS smoke tests (DATA_MODEL.md §4). Run against the local stack with:
--   psql "$(npx supabase status -o env | grep DB_URL | cut -d= -f2- | tr -d '"')" -v ON_ERROR_STOP=1 -f supabase/tests/rls_smoke.sql
--
-- Impersonates a signed-in user the way PostgREST does: `set local role authenticated;
-- select set_config('request.jwt.claims', '{"sub":"<uuid>","role":"authenticated"}', true);`
-- Everything runs inside one transaction that is rolled back at the end, so this is safe
-- to run repeatedly against a seeded local database without leaving fixture rows behind.
--
-- Assumes `supabase/seed.sql` has been applied (`npm run db:reset`): department "נבו"
-- (00000000-0000-0000-0000-000000000001), member1 (...103, request ...211 in the open
-- week), member2 (...104, request ...212 in the open week, not visible to member1).

begin;

-- ---------------------------------------------------------------------------
-- Fixture: a second department ("דרום") with a published/live week, so the
-- cross-department read check (#4) has something real to read.
-- ---------------------------------------------------------------------------
insert into public.departments (id, name, slug)
values ('20000000-0000-0000-0000-000000000001', 'South test', 'darom-smoke')
on conflict (id) do nothing;
insert into public.destinations (id, department_id, name, zone, is_approved)
values ('20000000-0000-0000-0000-000000000010', '20000000-0000-0000-0000-000000000001', 'South city test', 'south', true)
on conflict (id) do nothing;
update public.departments set home_destination_id='20000000-0000-0000-0000-000000000010'
where id='20000000-0000-0000-0000-000000000001';

do $$
declare
  v_week date := public.current_week_start();
  v_version uuid;
begin
  insert into public.weeks (department_id, week_start, phase, open_at, close_at, publish_at)
  values ('20000000-0000-0000-0000-000000000001', v_week,
          'open', now() - interval '10 days', now() - interval '8 days', now() - interval '7 days')
  on conflict (department_id, week_start) do nothing;

  if not exists (
    select 1 from public.siddur_versions
    where department_id = '20000000-0000-0000-0000-000000000001' and week_start = v_week
  ) then
    insert into public.siddur_versions (department_id, week_start, version_no, snapshot, published_by)
    values ('20000000-0000-0000-0000-000000000001', v_week, 1, '{}'::jsonb, '00000000-0000-0000-0000-000000000101')
    returning id into v_version;

    perform set_config('app.in_publish', 'on', true);
    update public.weeks set published_days=array(select week_start+i from generate_series(0,6) i), phase = 'live', published_version_id = v_version
    where department_id = '20000000-0000-0000-0000-000000000001' and week_start = v_week;
    perform set_config('app.in_publish', 'off', true);
  end if;
end $$;

insert into public.cars(id,department_id,name,license_plate,type)
values('20000000-0000-0000-0000-000000000040','20000000-0000-0000-0000-000000000001','Public fixture car','9999912','shared');
insert into public.rides(id,department_id,week_start,car_id,starts_at,ends_at,origin_id,destination_id,driver_id,notes,status,created_by)
values('20000000-0000-0000-0000-000000000301','20000000-0000-0000-0000-000000000001',public.current_week_start(),
  '20000000-0000-0000-0000-000000000040',(public.current_week_start()+time '10:00') at time zone 'Asia/Jerusalem',
  (public.current_week_start()+time '11:00') at time zone 'Asia/Jerusalem','20000000-0000-0000-0000-000000000010',
  '20000000-0000-0000-0000-000000000010',null,'Published reservation','confirmed','00000000-0000-0000-0000-000000000101');

-- ---------------------------------------------------------------------------
-- 1) A member sees own requests but not another member's draft (unpublished) data.
-- ---------------------------------------------------------------------------
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-000000000103","role":"authenticated"}', true);

do $$
declare v_own int; v_other int;
begin
  select count(*) into v_own from public.requests where id = '00000000-0000-0000-0000-000000000211';
  assert v_own = 1, 'TEST 1 FAILED: member1 should see their own open-week request';

  select count(*) into v_other from public.requests where id = '00000000-0000-0000-0000-000000000212';
  assert v_other = 0, 'TEST 1 FAILED: member1 must not see member2''s draft (unpublished) open-week request';

  raise notice 'TEST 1 PASSED: own vs. another member''s draft request visibility';
end $$;

-- ---------------------------------------------------------------------------
-- 2) A member cannot insert into requests directly (no INSERT policy at all —
--    submit_request() is the only write path, DATA_MODEL §4.3).
-- ---------------------------------------------------------------------------
do $$
declare v_week date := public.current_week_start() + 7;
begin
  insert into public.requests (department_id, week_start, requester_id, filed_by, destination_id, ride_type_id,
    trip_shape, depart_at, return_at, submitted_at, status)
  values ('00000000-0000-0000-0000-000000000001', v_week,
    '00000000-0000-0000-0000-000000000103', '00000000-0000-0000-0000-000000000103',
    '00000000-0000-0000-0000-000000000011', '00000000-0000-0000-0000-000000000021', 'round_trip',
    (v_week + interval '2 days 8 hours'), (v_week + interval '2 days 16 hours'), now(), 'submitted');

  raise exception 'TEST 2 FAILED: direct INSERT into requests should have been rejected by RLS';
exception
  when insufficient_privilege then
    raise notice 'TEST 2 PASSED: direct INSERT into requests correctly rejected (insufficient_privilege)';
end $$;

-- ---------------------------------------------------------------------------
-- 3) A Sadran of the week can edit rides of their own department (the only write
--    path — rides has no direct UPDATE policy, DATA_MODEL §4.3 "RPC only" —
--    so this exercises edit_ride()'s own authorization check) but not another
--    department's, even though both cars/rides otherwise look alike.
-- ---------------------------------------------------------------------------
select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-000000000102","role":"authenticated"}', true);

do $$
declare v_live_week date := public.current_week_start();
begin
  perform public.edit_ride(jsonb_build_object(
    'id', '00000000-0000-0000-0000-000000000301',
    'department_id', '00000000-0000-0000-0000-000000000001', 'week_start', v_live_week,
    'car_id', '00000000-0000-0000-0000-000000000040',
    'starts_at', (v_live_week + interval '2 days 8 hours')::text,
    'ends_at', (v_live_week + interval '2 days 16 hours')::text,
    'origin_id', '00000000-0000-0000-0000-000000000010', 'destination_id', '00000000-0000-0000-0000-000000000010',
    'driver_id', '00000000-0000-0000-0000-000000000103', 'is_pinned', true, 'pin_reason', 'SMOKE_TEST',
    'served', jsonb_build_array(jsonb_build_object(
      'request_id', '00000000-0000-0000-0000-000000000201', 'role', 'driver', 'leg', 'both', 'car_mode', 'keep'))
  ), (select version from public.rides where id='00000000-0000-0000-0000-000000000301'));
  raise notice 'TEST 3a PASSED: Sadran of נבו can edit a ride of their own department via edit_ride()';
end $$;

do $$
begin
  perform public.edit_ride(jsonb_build_object(
    'department_id', '20000000-0000-0000-0000-000000000001', 'week_start', public.current_week_start(),
    'car_id', '00000000-0000-0000-0000-000000000040',
    -- noon today (Asia/Jerusalem), not now(): a ride built from now() crosses midnight when the
    -- suite runs late in the evening and trips ride_must_end_same_day.
    'starts_at', (((now() at time zone 'Asia/Jerusalem')::date + time '12:00') at time zone 'Asia/Jerusalem')::text,
    'ends_at', (((now() at time zone 'Asia/Jerusalem')::date + time '13:00') at time zone 'Asia/Jerusalem')::text,
    'origin_id', '20000000-0000-0000-0000-000000000010', 'destination_id', '20000000-0000-0000-0000-000000000010',
    'driver_id', '00000000-0000-0000-0000-000000000102', 'is_pinned', true, 'pin_reason', 'SMOKE_TEST',
    'served', '[]'::jsonb
  ));
  raise exception 'TEST 3b FAILED: Sadran of נבו should not be able to create/edit a ride in another department''s week';
exception
  when others then
    if sqlerrm like 'not_authorized%' then
      raise notice 'TEST 3b PASSED: edit_ride() correctly refused another department''s week (not_authorized)';
    else
      raise;
    end if;
end $$;

-- ---------------------------------------------------------------------------
-- 4) Public current-day rides remain cross-department-readable for lift-finding;
--    full planning/scoring snapshots are private to coordinators.
-- ---------------------------------------------------------------------------
select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-000000000103","role":"authenticated"}', true);

do $$
declare v_count int;
begin
  select count(*) into v_count from public.siddur_versions where department_id = '20000000-0000-0000-0000-000000000001';
  assert v_count = 0, 'TEST 4 FAILED: full private snapshot leaked across departments';
  assert exists(select 1 from public.v_board_rides where id='20000000-0000-0000-0000-000000000301'), 'TEST 4 FAILED: public current ride unavailable across departments';
  raise notice 'TEST 4 PASSED: public rides readable, full snapshots private';
end $$;

-- ---------------------------------------------------------------------------
-- 5) anon sees nothing (no grants at all, DATA_MODEL §4.1).
-- ---------------------------------------------------------------------------
reset role;
set local role anon;
select set_config('request.jwt.claims', '{"role":"anon"}', true);

do $$
declare v_count int;
begin
  select count(*) into v_count from public.requests;
  raise exception 'TEST 5 FAILED: anon should not be able to query requests at all (expected permission denied)';
exception
  when insufficient_privilege then
    raise notice 'TEST 5 PASSED: anon has no grants on requests (insufficient_privilege)';
end $$;

do $$
declare v_count int;
begin
  select count(*) into v_count from public.departments;
  raise exception 'TEST 5 FAILED: anon should not be able to query departments at all (expected permission denied)';
exception
  when insufficient_privilege then
    raise notice 'TEST 5 PASSED: anon has no grants on departments (insufficient_privilege)';
end $$;

reset role;

-- ---------------------------------------------------------------------------
-- 6) v_my_requests exposes requester_id (DATA_MODEL.md §6.1 item 13) so callers can filter
--    to "my own" explicitly; RLS of the underlying `requests` table (security_invoker = true)
--    still independently scopes what comes back even when filtering by someone else's id —
--    member1 must not see member2's draft/open-week request (id ...212, per TEST 1) through
--    the view either. (member2's *other*, published-week requests are legitimately visible to
--    any approved member per REQ §13.52 lift-finding — that clause of requests_select is
--    unaffected by this fix, so this check targets the same unpublished row as TEST 1.)
-- ---------------------------------------------------------------------------
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-000000000103","role":"authenticated"}', true);

do $$
declare v_own int; v_other int;
begin
  select count(*) into v_own from public.v_my_requests
  where requester_id = '00000000-0000-0000-0000-000000000103' and request_id = '00000000-0000-0000-0000-000000000211';
  assert v_own = 1, 'TEST 6 FAILED: member1 should see their own request through v_my_requests, filtered by requester_id';

  select count(*) into v_other from public.v_my_requests
  where requester_id = '00000000-0000-0000-0000-000000000104' and request_id = '00000000-0000-0000-0000-000000000212';
  assert v_other = 0, 'TEST 6 FAILED: member1 must not see member2''s draft (unpublished) request through v_my_requests, even filtered by member2''s requester_id';

  raise notice 'TEST 6 PASSED: v_my_requests exposes requester_id and RLS still scopes it per member';
end $$;

reset role;

-- ---------------------------------------------------------------------------
-- 7) app_secrets holds cron_secret now (DATA_MODEL.md §6.1 item 12); an approved member gets
--    no rows / permission denied, unlike the old app_settings.cron_secret row, which
--    is_approved()'s SELECT policy exposed to any signed-in member.
-- ---------------------------------------------------------------------------
insert into public.app_secrets (key, value) values ('cron_secret', '{"value":"smoke-test-secret"}'::jsonb)
on conflict (key) do update set value = excluded.value;

set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-000000000103","role":"authenticated"}', true);

do $$
declare v_count int := -1;
begin
  begin
    select count(*) into v_count from public.app_secrets where key = 'cron_secret';
  exception
    when insufficient_privilege then
      v_count := 0;
  end;
  assert v_count = 0, 'TEST 7 FAILED: an approved member must not be able to read app_secrets.cron_secret';
  raise notice 'TEST 7 PASSED: app_secrets.cron_secret unreadable by an approved member (0 rows / permission denied)';
end $$;

reset role;

-- ---------------------------------------------------------------------------
-- 8) merge_destination(): admin merges a duplicate destination into a canonical one; every
--    reference is repointed off the source (DATA_MODEL.md §6.1 item 14).
-- ---------------------------------------------------------------------------
insert into public.destinations (id, department_id, name, zone)
values
  ('30000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-000000000001', 'מיזוג-מקור (בדיקה)', 'unknown'),
  ('30000000-0000-0000-0000-000000000002', '00000000-0000-0000-0000-000000000001', 'מיזוג-יעד (בדיקה)', 'unknown')
on conflict (id) do nothing;

insert into public.requests (id, department_id, week_start, requester_id, filed_by, destination_id, ride_type_id,
  trip_shape, depart_at, return_at, submitted_at, status)
values ('30000000-0000-0000-0000-000000000211', '00000000-0000-0000-0000-000000000001', public.current_week_start(),
  '00000000-0000-0000-0000-000000000103', '00000000-0000-0000-0000-000000000103',
  '30000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-000000000024', 'round_trip',
  (public.current_week_start() + interval '3 days 8 hours'), (public.current_week_start() + interval '3 days 16 hours'),
  now(), 'submitted')
on conflict (id) do nothing;

set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-000000000101","role":"authenticated"}', true);

do $$
declare v_remaining int;
begin
  perform public.merge_destination('30000000-0000-0000-0000-000000000001', '30000000-0000-0000-0000-000000000002');

  select count(*) into v_remaining from public.requests where destination_id = '30000000-0000-0000-0000-000000000001';
  assert v_remaining = 0, 'TEST 8 FAILED: no request should still reference the merged-away source destination';

  raise notice 'TEST 8 PASSED: merge_destination() repointed all requests off the source destination';
end $$;

reset role;

-- ---------------------------------------------------------------------------
-- 9) publish_siddur() succeeds for the seeded Sadran on the seeded open week and creates
--    a siddur_versions row (Stage 3 hardening fix #1, DATA_MODEL.md §6.1 item 16) — this
--    used to fail unconditionally (its own final UPDATE was rejected by
--    siddur_versions_forbid_mutation), rolling back the whole publish for every
--    department/week. Reproduced independently of any client code before the fix.
-- ---------------------------------------------------------------------------
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-000000000102","role":"authenticated"}', true);

do $$
declare
  v_open_week date := public.current_week_start() + 7;
  v_version_id uuid;
  v_notified int;
  v_phase public.week_phase;
  v_profiles jsonb; v_policies jsonb;
begin
  with requests as (
    select q.id,q.requester_id,exists(select 1 from public.ride_requests rr join public.rides r on r.id=rr.ride_id where rr.request_id=q.id and r.status<>'cancelled') as served
    from public.requests q where department_id='00000000-0000-0000-0000-000000000001' and week_start=v_open_week and status not in ('draft','withdrawn','cancelled')
  ), profiles as (
    select jsonb_build_object('profile_id',requester_id,'request_count',count(*),'served_count',count(*) filter(where served),'priority_total',count(*),'served_priority_total',count(*) filter(where served),
      'requests',jsonb_agg(jsonb_build_object('request_id',id,'score',1,'served',served))) as profile from requests group by requester_id
  ) select coalesce(jsonb_agg(profile),'[]') into v_profiles from profiles;
  select jsonb_agg(jsonb_build_object('policy_id',id,'policy_version_id',current_version_id,'policy_name',name,'profiles',v_profiles,
    'request_count',(select sum((x->>'request_count')::int) from jsonb_array_elements(v_profiles) x),
    'served_count',(select sum((x->>'served_count')::int) from jsonb_array_elements(v_profiles) x),
    'priority_total',(select sum((x->>'priority_total')::numeric) from jsonb_array_elements(v_profiles) x),
    'served_priority_total',(select sum((x->>'served_priority_total')::numeric) from jsonb_array_elements(v_profiles) x))) into v_policies
  from public.policies where (department_id='00000000-0000-0000-0000-000000000001' or department_id is null) and current_version_id is not null;
  v_version_id := public.publish_siddur('00000000-0000-0000-0000-000000000001', v_open_week,v_profiles,
    public.publish_scores_fingerprint('00000000-0000-0000-0000-000000000001',v_open_week),v_policies,null,true);
  assert v_version_id is not null, 'TEST 9 FAILED: publish_siddur() should return a version id';

  select notified_count into v_notified from public.siddur_versions where id = v_version_id;
  assert v_notified >= 1, 'TEST 9 FAILED: notified_count should count at least the seeded open-week requests';

  select phase into v_phase from public.weeks
  where department_id = '00000000-0000-0000-0000-000000000001' and week_start = v_open_week;
  assert v_phase in ('published', 'live'), 'TEST 9 FAILED: week phase should flip to published/live after publish';

  raise notice 'TEST 9 PASSED: publish_siddur() succeeds for the seeded Sadran and creates a siddur_versions row';
end $$;

reset role;

-- ---------------------------------------------------------------------------
-- 10) submit_request()'s optional `preferred_car_id` (live week, "quick request from an
--     empty slot", DATA_MODEL.md §6.1 item 24): the preferred car is free for the whole
--     window -> try_auto_approve() assigns exactly it (not just "some" free car), and the
--     preference is recorded on the request row for the Sadran to see. Friday of the
--     seeded live week (day index 5) carries no seeded ride on any car.
-- ---------------------------------------------------------------------------
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-000000000103","role":"authenticated"}', true);

do $$
declare
  v_live_week date := public.current_week_start();
  v_result jsonb;
  v_request_id uuid;
begin
  v_result := public.submit_request(jsonb_build_object(
    'department_id', '00000000-0000-0000-0000-000000000001',
    'week_start', v_live_week,
    'destination_id', '00000000-0000-0000-0000-000000000011',
    'ride_type_id', '00000000-0000-0000-0000-000000000021',
    'trip_shape', 'round_trip',
    'depart_at', (v_live_week + interval '5 days 8 hours')::text,
    'return_at', (v_live_week + interval '5 days 12 hours')::text,
    'adults', 1,
    'preferred_car_id', '00000000-0000-0000-0000-000000000041'
  ));
  v_request_id := (v_result ->> 'request_id')::uuid;

  assert v_result ->> 'status' = 'assigned',
    format('TEST 10 FAILED: expected status=assigned, got %s', v_result ->> 'status');
  assert v_result ->> 'car_id' = '00000000-0000-0000-0000-000000000041',
    format('TEST 10 FAILED: expected the preferred (free) car ...041 to be assigned, got car_id=%s', v_result ->> 'car_id');

  perform 1 from public.requests where id = v_request_id and preferred_car_id = '00000000-0000-0000-0000-000000000041';
  assert found, 'TEST 10 FAILED: requests.preferred_car_id should be recorded for the Sadran to see';

  raise notice 'TEST 10 PASSED: preferred car free -> submit_request()/try_auto_approve() assign exactly it';
end $$;

reset role;

-- ---------------------------------------------------------------------------
-- 11) Preferred car busy for (part of) the window -> falls back to another free car exactly
--     like a plain request with no preference (REQUIREMENTS §8), instead of waitlisting.
--     Car ...040 is busy the whole of day index 2 08:00-16:00 (seed ride ...301).
-- ---------------------------------------------------------------------------
set local role authenticated;
-- REQ §13.100 (QB8): member ...101 holds no booking on day 2; the seeded member ...104 does (waitlisted demo
-- request ...204), and an overlapping own request is never auto-approved.
select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-000000000101","role":"authenticated"}', true);

do $$
declare
  v_live_week date := public.current_week_start();
  v_result jsonb;
  v_request_id uuid;
begin
  v_result := public.submit_request(jsonb_build_object(
    'department_id', '00000000-0000-0000-0000-000000000001',
    'week_start', v_live_week,
    'destination_id', '00000000-0000-0000-0000-000000000011',
    'ride_type_id', '00000000-0000-0000-0000-000000000021',
    'trip_shape', 'round_trip',
    'depart_at', (v_live_week + interval '2 days 8 hours')::text,
    'return_at', (v_live_week + interval '2 days 16 hours')::text,
    'adults', 1,
    'preferred_car_id', '00000000-0000-0000-0000-000000000040'
  ));
  v_request_id := (v_result ->> 'request_id')::uuid;

  assert v_result ->> 'status' = 'assigned',
    format('TEST 11 FAILED: expected status=assigned via fallback car, got %s', v_result ->> 'status');
  assert v_result ->> 'car_id' is not null and v_result ->> 'car_id' <> '00000000-0000-0000-0000-000000000040',
    format('TEST 11 FAILED: preferred car ...040 is busy (seed ride ...301) and must not be the one assigned, got car_id=%s', v_result ->> 'car_id');

  perform 1 from public.requests where id = v_request_id and preferred_car_id = '00000000-0000-0000-0000-000000000040';
  assert found, 'TEST 11 FAILED: requests.preferred_car_id should still record the (busy) car the member originally asked for';

  raise notice 'TEST 11 PASSED: preferred car busy -> submit_request()/try_auto_approve() fall back to another free car';
end $$;

reset role;

-- ---------------------------------------------------------------------------
-- 12) No policy is written `for all` (DATA_MODEL.md §0/§4.1: "policies per
--     command, never `for all`") — a `for all` policy shows up in pg_policies
--     with cmd = 'ALL'.
-- ---------------------------------------------------------------------------
do $$
declare v_offenders text;
begin
  select string_agg(schemaname || '.' || tablename || ':' || policyname, ', ')
    into v_offenders
    from pg_policies
    where schemaname = 'public' and cmd = 'ALL';

  assert v_offenders is null,
    format('TEST 12 FAILED: found for-all policies (never allowed): %s', v_offenders);

  raise notice 'TEST 12 PASSED: no policy in pg_policies is written for all';
end $$;

-- ---------------------------------------------------------------------------
-- 13) weekday_labels (20260910096200): global reference data, not
--     department-scoped, so the read check is "any approved user, regardless
--     of department" rather than a same-department/other-department split —
--     member1 (department "נבו") and a member of a *different* department
--     (dept ...20000000...0001, no profile is otherwise seeded there, so
--     reuse member2 to stand in for "some other approved user") both read
--     all 7 rows; anon gets none; no role can write (no insert/update/delete
--     policy exists at all for this table).
-- ---------------------------------------------------------------------------
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-000000000103","role":"authenticated"}', true);

do $$
declare v_count int;
begin
  select count(*) into v_count from public.weekday_labels;
  assert v_count = 7, format('TEST 13 FAILED: member1 should read all 7 weekday_labels rows, got %s', v_count);

  begin
    insert into public.weekday_labels (dow, short_he, long_he) values (0, 'x', 'x');
    raise exception 'TEST 13 FAILED: authenticated insert into weekday_labels should be refused (no insert policy)';
  exception
    when insufficient_privilege then null;
  end;

  -- No UPDATE/DELETE policy exists either, but with RLS forced and no
  -- permissive policy for the command, Postgres' USING clause defaults to
  -- false and silently matches zero rows rather than raising — unlike INSERT
  -- above, which errors because there is no WITH CHECK to satisfy.
  update public.weekday_labels set short_he = 'x' where dow = 0;
  if found then
    raise exception 'TEST 13 FAILED: authenticated update of weekday_labels should affect no rows (no update policy)';
  end if;

  delete from public.weekday_labels where dow = 0;
  if found then
    raise exception 'TEST 13 FAILED: authenticated delete of weekday_labels should affect no rows (no delete policy)';
  end if;

  raise notice 'TEST 13 PASSED: member1 reads all 7 weekday_labels rows; insert refused, update/delete affect zero rows (no write policy)';
end $$;

select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-000000000104","role":"authenticated"}', true);

do $$
declare v_count int;
begin
  select count(*) into v_count from public.weekday_labels;
  assert v_count = 7, format('TEST 13 FAILED: member2 (a different approved user) should also read all 7 weekday_labels rows, got %s', v_count);
  raise notice 'TEST 13 PASSED: a second approved user reads weekday_labels too (global reference data, not department-gated)';
end $$;

reset role;

set local role anon;

do $$
declare v_count int;
begin
  select count(*) into v_count from public.weekday_labels;
  raise exception 'TEST 13 FAILED: anon should not be able to query weekday_labels at all (expected permission denied)';
exception
  when insufficient_privilege then
    raise notice 'TEST 13 PASSED: anon has no grants on weekday_labels (insufficient_privilege)';
end $$;

reset role;

-- ---------------------------------------------------------------------------
-- 14) Function grants (docs/HARDENING_2026-09.md §1.1, 20260910099000): anon can execute
--     no application function; internal / cron functions are not executable by
--     authenticated; new functions get no default grants.
-- ---------------------------------------------------------------------------
do $$
declare v_count int; v_bad text;
begin
  select count(*) into v_count
  from pg_proc p
  where p.pronamespace = 'public'::regnamespace
    and not exists (select 1 from pg_depend d where d.objid = p.oid and d.deptype = 'e')
    and has_function_privilege('anon', p.oid, 'execute');
  assert v_count = 0, format('TEST 14 FAILED: anon can execute %s application functions', v_count);

  select string_agg(p.proname, ', ') into v_bad
  from pg_proc p
  where p.pronamespace = 'public'::regnamespace
    and p.proname in ('advance_week_phases', 'send_due_reminders', 'expire_proposals', 'expire_freed_offers',
      'drain_push_outbox', 'dispatch_push_outbox_row', 'housekeeping', 'enqueue_notification',
      'try_auto_approve', 'resolve_freed_offer', 'maybe_apply_accepted_proposal', 'release_request_draft_rides',
      'place_series', 'assert_car_chain', 'cancel_ride_without_passengers', 'edit_ride_before_series',
      'pair_one_way_legs', 'try_widen_one_way_leg', 'eligible_leg_driver', 'settle_waitlist_group',
      'ride_is_reservation', 'match_department_place', 'link_typed_places_on_approval', 'normalize_place_text',
      'ask_begin_turn', 'ask_record_turn')
    and has_function_privilege('authenticated', p.oid, 'execute');
  assert v_bad is null, format('TEST 14 FAILED: internal functions executable by authenticated: %s', v_bad);

  assert not exists (
    select 1 from pg_default_acl a
    where a.defaclnamespace = 'public'::regnamespace and a.defaclobjtype = 'f'
      and a.defaclrole = 'postgres'::regrole
      and (aclcontains(a.defaclacl, makeaclitem('anon'::regrole, 'postgres'::regrole, 'EXECUTE', false))
        or aclcontains(a.defaclacl, makeaclitem('authenticated'::regrole, 'postgres'::regrole, 'EXECUTE', false)))
  ), 'TEST 14 FAILED: default privileges still grant EXECUTE on new functions to anon/authenticated';
  raise notice 'TEST 14 PASSED: function grants are explicit (anon none, internal functions closed, no default EXECUTE)';
end $$;

-- ---------------------------------------------------------------------------
-- 15) A member cannot run a cron step even when a grant slips back in: the guard reads
--     PostgREST's request.path (20260910099100).
-- ---------------------------------------------------------------------------
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-000000000103","role":"authenticated"}', true);
select set_config('request.path', '/rpc/housekeeping', true);
reset role;
do $$
begin
  perform public.housekeeping('2099-01-01 05:00+02');
  raise exception 'TEST 15 FAILED: a direct /rpc/housekeeping call by a member must be refused';
exception
  when raise_exception then
    if sqlerrm <> 'not_authorized' then raise; end if;
    raise notice 'TEST 15 PASSED: direct RPC call to housekeeping() refused (not_authorized)';
end $$;
select set_config('request.path', '', true);

-- ---------------------------------------------------------------------------
-- 16) No direct deletes: rides / requests / weeks have no DELETE or direct write policy
--     (20260910099300); companions and car codes are RPC / department-scoped.
-- ---------------------------------------------------------------------------
do $$
begin
  assert not exists (select 1 from pg_policies where tablename in ('rides', 'requests') and cmd = 'DELETE'),
    'TEST 16 FAILED: rides/requests still have a DELETE policy';
  assert not exists (select 1 from pg_policies where tablename = 'weeks' and cmd <> 'SELECT'),
    'TEST 16 FAILED: weeks still has a direct write policy';
  assert not exists (select 1 from pg_policies where tablename = 'request_companions' and cmd in ('INSERT', 'DELETE', 'UPDATE')),
    'TEST 16 FAILED: request_companions still has direct write policies';
  assert not exists (select 1 from pg_policies where tablename = 'notification_templates' and cmd <> 'SELECT'
                     and (coalesce(qual, '') || coalesce(with_check, '')) not like '%is_admin()%'),
    'TEST 16 FAILED: notification_templates write policies are not admin-only';
  raise notice 'TEST 16 PASSED: rides/requests/weeks/companions are RPC-only, templates admin-only';
end $$;

-- ---------------------------------------------------------------------------
-- 17) profiles.phone is not selectable by members (20260910100000); phone_of() still
--     returns the caller's own number.
-- ---------------------------------------------------------------------------
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-000000000103","role":"authenticated"}', true);
do $$
declare v_phone text;
begin
  begin
    select phone into v_phone from public.profiles where id = '00000000-0000-0000-0000-000000000103';
    raise exception 'TEST 17 FAILED: a member could select profiles.phone directly';
  exception
    when insufficient_privilege then null;
  end;
  perform public.phone_of('00000000-0000-0000-0000-000000000103');
  raise notice 'TEST 17 PASSED: profiles.phone hidden behind phone_of()';
end $$;
reset role;

-- ---------------------------------------------------------------------------
-- 18) Columns readable across departments (DATA_MODEL.md §4.4, docs/TODO.md R14):
--     a table whose SELECT policy grants read access to every approved member
--     regardless of department (qual mentions `is_approved()` but none of
--     member_of/is_sadran/can_manage/auth.uid/department_id) must have every
--     one of its columns pinned here with a classification, so a new column
--     does not silently become readable across departments without a
--     deliberate decision. `profiles` is one such table, but the actual
--     exposure there is narrowed by an explicit column grant (`20260910100000`)
--     rather than by the row policy, so it is pinned by granted column, not by
--     full column list (owner decision A2: email/is_admin/approval_status/
--     muted_events are all intentionally "public" here). `ride_requests` looks
--     department-agnostic (`exists (select 1 from rides r where r.id =
--     ride_requests.ride_id)`) but is scoped transitively through `rides`'
--     own RLS, so it does not match the detection query and is not pinned.
-- ---------------------------------------------------------------------------
do $$
declare
  v_offenders text;
begin
  create temporary table pinned_columns (
    table_name text not null,
    column_name text not null,
    classification text not null check (classification in ('public')),
    primary key (table_name, column_name)
  ) on commit drop;

  insert into pinned_columns (table_name, column_name, classification) values
    ('app_settings', 'key', 'public'),
    ('app_settings', 'value', 'public'),
    ('app_settings', 'description', 'public'),
    ('app_settings', 'updated_at', 'public'),
    ('app_settings', 'updated_by', 'public'),
    ('car_seat_configs', 'id', 'public'),
    ('car_seat_configs', 'car_id', 'public'),
    ('car_seat_configs', 'adults', 'public'),
    ('car_seat_configs', 'child_seats', 'public'),
    ('car_seat_configs', 'boosters', 'public'),
    ('cars', 'id', 'public'),
    ('cars', 'department_id', 'public'),
    ('cars', 'name', 'public'),
    ('cars', 'license_plate', 'public'),
    ('cars', 'type', 'public'),
    ('cars', 'status', 'public'),
    ('cars', 'owner_id', 'public'),
    ('cars', 'features', 'public'),
    ('cars', 'notes', 'public'),
    ('cars', 'built_in_child_seats', 'public'),
    ('cars', 'built_in_boosters', 'public'),
    ('cars', 'retired_at', 'public'),
    ('cars', 'created_at', 'public'),
    ('cars', 'updated_at', 'public'),
    ('cars', 'responsible_id', 'public'),
    ('cars', 'base_location_id', 'public'),
    ('cars', 'fuel_type', 'public'),
    ('cars', 'corporation', 'public'),
    ('cars', 'tire_pressure_front_psi', 'public'),
    ('cars', 'tire_pressure_rear_psi', 'public'),
    ('cars', 'model', 'public'),
    ('cars', 'use_scope', 'public'),
    ('departments', 'id', 'public'),
    ('departments', 'name', 'public'),
    ('departments', 'slug', 'public'),
    ('departments', 'is_active', 'public'),
    ('departments', 'home_destination_id', 'public'),
    ('departments', 'created_at', 'public'),
    ('departments', 'updated_at', 'public'),
    ('notification_templates', 'id', 'public'),
    ('notification_templates', 'event', 'public'),
    ('notification_templates', 'channel', 'public'),
    ('notification_templates', 'variant', 'public'),
    ('notification_templates', 'title', 'public'),
    ('notification_templates', 'body', 'public'),
    ('notification_templates', 'updated_at', 'public'),
    ('notification_templates', 'updated_by', 'public'),
    ('notification_templates', 'default_title', 'public'),
    ('notification_templates', 'default_body', 'public'),
    ('ride_types', 'id', 'public'),
    ('ride_types', 'code', 'public'),
    ('ride_types', 'name_he', 'public'),
    ('ride_types', 'sort_order', 'public'),
    ('ride_types', 'is_active', 'public'),
    ('ride_types', 'department_id', 'public'),
    ('ride_types', 'color', 'public'),
    ('weekday_labels', 'dow', 'public'),
    ('weekday_labels', 'short_he', 'public'),
    ('weekday_labels', 'long_he', 'public'),
    ('weekday_labels', 'created_at', 'public'),
    ('weekday_labels', 'updated_at', 'public'),
    ('notification_event_meta', 'event', 'public'),
    ('notification_event_meta', 'category', 'public'),
    ('notification_event_meta', 'member_mutable', 'public'),
    ('notification_event_meta', 'sadran_role', 'public'),
    ('notification_event_meta', 'week_scoped', 'public'),
    ('notification_event_meta', 'created_at', 'public'),
    ('notification_event_meta', 'updated_at', 'public'),
    ('profiles', 'approval_status', 'public'),
    ('profiles', 'approved_at', 'public'),
    ('profiles', 'approved_by', 'public'),
    ('profiles', 'avatar_url', 'public'),
    ('profiles', 'classic_request_form', 'public'),
    ('profiles', 'created_at', 'public'),
    ('profiles', 'default_boosters', 'public'),
    ('profiles', 'default_child_seats', 'public'),
    ('profiles', 'default_department_id', 'public'),
    ('profiles', 'display_name', 'public'),
    ('profiles', 'does_not_drive', 'public'),
    ('profiles', 'email', 'public'),
    ('profiles', 'full_name', 'public'),
    ('profiles', 'google_name', 'public'),
    ('profiles', 'home_week_preference', 'public'),
    ('profiles', 'id', 'public'),
    ('profiles', 'is_admin', 'public'),
    ('profiles', 'muted_events', 'public'),
    ('profiles', 'my_rides_week_view', 'public'),
    ('profiles', 'push_on_ride_edits', 'public'),
    ('profiles', 'sadran_waitlist_notices', 'public'),
    ('profiles', 'driver_reminder', 'public'),
    ('profiles', 'updated_at', 'public'),
    ('text_fragments', 'key', 'public'),
    ('text_fragments', 'body', 'public'),
    ('text_fragments', 'created_at', 'public'),
    ('text_fragments', 'updated_at', 'public');

  -- (a) a table becomes cross-department readable but has no pin list at all.
  select string_agg(t.tablename, ', ') into v_offenders
  from (
    select tablename
    from pg_policies
    where schemaname = 'public' and cmd = 'SELECT'
    group by tablename
    having string_agg(coalesce(qual, ''), ' | ') ilike '%is_approved()%'
       and string_agg(coalesce(qual, ''), ' | ') not ilike '%member_of(%'
       and string_agg(coalesce(qual, ''), ' | ') not ilike '%is_sadran%'
       and string_agg(coalesce(qual, ''), ' | ') not ilike '%can_manage%'
       and string_agg(coalesce(qual, ''), ' | ') not ilike '%auth.uid%'
       and string_agg(coalesce(qual, ''), ' | ') not ilike '%department_id%'
  ) t
  where not exists (select 1 from pinned_columns pc where pc.table_name = t.tablename);

  assert v_offenders is null, format(
    'TEST 18 FAILED: table(s) %s now have a SELECT policy readable by every approved '
    'member across departments but no pin list in rls_smoke.sql TEST 18 -- add a '
    '(table, column, ''public'') row per column, or move the sensitive ones to a '
    'department-scoped table (precedent: car_access_codes, 20260910099900).', v_offenders);

  -- (b) a column exists (or, for profiles, is granted SELECT to authenticated) that is
  --     not pinned.
  select string_agg(x.table_name || '.' || x.column_name, ', ') into v_offenders
  from (
    select c.table_name, c.column_name
    from information_schema.columns c
    where c.table_schema = 'public'
      and c.table_name in ('app_settings', 'car_seat_configs', 'cars', 'departments',
        'notification_templates', 'ride_types', 'weekday_labels', 'text_fragments')
    union
    select 'profiles', cp.column_name
    from information_schema.column_privileges cp
    where cp.table_schema = 'public' and cp.table_name = 'profiles'
      and cp.grantee = 'authenticated' and cp.privilege_type = 'SELECT'
  ) x
  where not exists (
    select 1 from pinned_columns pc
    where pc.table_name = x.table_name and pc.column_name = x.column_name
  );

  assert v_offenders is null, format(
    'TEST 18 FAILED: column(s) %s are readable across departments (SELECT policy or, '
    'for profiles, an explicit column grant) but not pinned/classified in rls_smoke.sql '
    'TEST 18 -- classify as ''public'' across departments, or move it to a '
    'department-scoped table (precedent: car_access_codes, 20260910099900).', v_offenders);

  -- (c) a pinned column no longer exists (dropped column, or, for profiles, a column
  --     grant that was revoked).
  select string_agg(z.tc, ', ') into v_offenders
  from (
    select pc.table_name || '.' || pc.column_name as tc
    from pinned_columns pc
    where pc.table_name <> 'profiles'
      and not exists (
        select 1 from information_schema.columns c
        where c.table_schema = 'public' and c.table_name = pc.table_name
          and c.column_name = pc.column_name)
    union all
    select pc.table_name || '.' || pc.column_name
    from pinned_columns pc
    where pc.table_name = 'profiles'
      and not exists (
        select 1 from information_schema.column_privileges cp
        where cp.table_schema = 'public' and cp.table_name = 'profiles'
          and cp.column_name = pc.column_name and cp.grantee = 'authenticated'
          and cp.privilege_type = 'SELECT')
  ) z;

  assert v_offenders is null, format(
    'TEST 18 FAILED: pinned column(s) %s no longer exist (or, for profiles, are no '
    'longer granted SELECT) -- remove the stale row(s) from rls_smoke.sql TEST 18''s pin list.',
    v_offenders);

  raise notice 'TEST 18 PASSED: every column readable across departments is pinned and classified (DATA_MODEL.md §4.4)';
end $$;

-- TEST 19 (REQ §13.153): the note to the Sadran is private. `authenticated` may read every column of `requests` except
-- `notes` (a new column must be granted explicitly — this fails until it is, or until it is classified as private here),
-- and `request_notes()` returns a note only to someone who may edit the request.
do $$
declare v_missing text; v_note_count int;
  dept uuid := '00000000-0000-0000-0000-000000000001';
  r uuid;
begin
  assert not has_column_privilege('authenticated', 'public.requests', 'notes', 'SELECT'),
    'TEST 19 FAILED: authenticated can SELECT requests.notes';
  select string_agg(c.column_name, ', ') into v_missing
  from information_schema.columns c
  where c.table_schema = 'public' and c.table_name = 'requests' and c.column_name <> 'notes'
    and not has_column_privilege('authenticated', 'public.requests', c.column_name, 'SELECT');
  assert v_missing is null, format('TEST 19 FAILED: requests column(s) %s not granted SELECT to authenticated -- grant them '
    '(and add them to src/lib/requestColumns.ts), or classify them as private here', v_missing);

  select id into r from public.requests where department_id = dept and requester_id = '00000000-0000-0000-0000-000000000103' limit 1;
  update public.requests set notes = 'private note to the sadran' where id = r;
  perform set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-000000000104","role":"authenticated"}', true);
  select count(*) into v_note_count from public.request_notes(array[r]);
  assert v_note_count = 0, 'TEST 19 FAILED: another member got the note through request_notes';
  perform set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-000000000103","role":"authenticated"}', true);
  assert (select notes from public.request_notes(array[r])) = 'private note to the sadran', 'TEST 19 FAILED: the requester must get their own note';
  perform set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-000000000102","role":"authenticated"}', true);
  assert (select count(*) from public.request_notes(array[r])) = 1, 'TEST 19 FAILED: the Sadran must get the note';
  raise notice 'TEST 19 PASSED: requests.notes closed to members; request_notes only to those who may edit';
end $$;

-- the column grant itself: a member selecting notes directly is refused
select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-000000000104","role":"authenticated"}', true);
set local role authenticated;
do $$ begin
  begin
    perform notes from public.requests limit 1;
    raise exception 'TEST 19 FAILED: a member selected requests.notes directly';
  exception when insufficient_privilege then null;
  end;
  perform id, ride_description from public.requests limit 1;
  raise notice 'TEST 19 PASSED: direct SELECT of requests.notes refused, other columns readable';
end $$;
reset role;

-- TEST 20 (PF1 / DC1): the policies' once-per-query sets equal the per-row helpers, for every profile.
do $$
declare m record; bad int; checked int := 0;
begin
  for m in select id from public.profiles loop
    perform set_config('request.jwt.claims', jsonb_build_object('sub', m.id, 'role', 'authenticated')::text, true);
    select count(*) into bad from public.departments d
     where public.member_of(d.id) is distinct from (d.id in (select public.my_department_ids()))
        or public.is_sadran_any(d.id) is distinct from (d.id in (select public.my_sadran_department_ids()))
        or public.can_manage_operations(d.id) is distinct from ((select public.is_admin()) or d.id in (select public.my_sadran_department_ids()));
    assert bad = 0, format('TEST 20 FAILED: department sets differ from the helpers for %s', m.id);
    select count(*) into bad from (select department_id, week_start from public.weeks
                                   union select department_id, week_start from public.sadran_assignments) w
     where public.is_sadran(w.department_id, w.week_start) is distinct from
             (w.department_id in (select public.my_sadran_department_ids())
              or (w.department_id, w.week_start) in (select s.department_id, s.week_start from public.my_sadran_weeks() s))
        or public.can_manage_week(w.department_id, w.week_start) is distinct from
             ((select public.is_admin()) or w.department_id in (select public.my_sadran_department_ids())
              or (w.department_id, w.week_start) in (select s.department_id, s.week_start from public.my_sadran_weeks() s));
    assert bad = 0, format('TEST 20 FAILED: week sets differ from the helpers for %s', m.id);
    select count(*) into bad from public.requests q
     where public.is_guardian_on_request(q.id) is distinct from (q.id in (select public.my_guarded_request_ids()))
        or public.is_request_companion(q.id) is distinct from (q.id in (select public.my_companion_request_ids()));
    assert bad = 0, format('TEST 20 FAILED: request sets differ from the helpers for %s', m.id);
    select count(*) into bad from public.proposals pr
     where public.is_proposal_party(pr.id) is distinct from (pr.id in (select public.my_proposal_ids()));
    assert bad = 0, format('TEST 20 FAILED: proposal set differs from the helper for %s', m.id);
    checked := checked + 1;
  end loop;
  -- A policy must not call these helpers per row again (a new policy uses the set forms above).
  select count(*) into bad from pg_policies
   where schemaname = 'public'
     and coalesce(qual, '') || ' ' || coalesce(with_check, '') ~
         '(member_of|is_sadran_any|can_manage_operations|is_sadran|can_manage_week)\((\w+\.)?department_id[,)]|(is_guardian_on_request|is_request_companion|is_proposal_party)\(|(?<!SELECT )(public\.)?(is_admin|is_approved)\(\)';
  assert bad = 0, format('TEST 20 FAILED: %s policies call a caller-only helper per row (use the set form, 20261112170000)', bad);
  raise notice 'TEST 20 PASSED: once-per-query sets equal the helpers for % profiles; no per-row caller-only helper in a policy', checked;
end $$;

-- ---------------------------------------------------------------------------
-- TEST 21 (PF1 / DC4): every browser-callable SECURITY DEFINER function shows its permission check — it calls a
-- known guard, or it is on the reviewed list below with the reason. No trigger function is browser-callable.
-- A new RPC that only delegates (a wrapper) is added to the list with the function that checks.
-- ---------------------------------------------------------------------------
do $$
declare
  guard constant text := '(auth\.uid\(\)|is_admin\(|is_approved\(|member_of\(|is_sadran\(|is_sadran_any\(|can_manage_week\(|can_manage_operations\(|can_manage_|request_related\(|ride_related\(|not_authorized)';
  reviewed constant text[] := array[
    'answer_proposal: the secret token is the permission (ARCHITECTURE §8)',
    'ask_plan_context: delegates to _ask_plan_guard (can_manage_week + the admin''s ask_access switch)',
    'ask_plan_undo: delegates to _ask_plan_guard and undo_board_change',
    'car_base_location: a place id of a car; cars are readable across departments (TEST 18)',
    'day_date_label: pure formatting',
    'enter_waiting_list: delegates to submit_request',
    'is_day_public: policy helper, a week''s phase only',
    'is_week_public: policy helper, a week''s phase only',
    'member_merge_preview: delegates to _member_merge_check',
    'profile_phones: delegates to phone_of',
    'report_car_issue_unsafe_to_maintenance: delegates to report_car_issue_unsafe_maintenance',
    'request_notes: delegates to can_edit_request',
    'request_ride_change: always refuses (REQ §13.203)',
    'request_served_by_public_ride: policy helper, a boolean about a published ride',
    'request_waitlist_causes: delegates to waitlist_cause (related people / the week''s Sadran)',
    'ride_route_json: delegates to _ride_route_visible',
    'ride_stretches: delegates to _ride_route_visible',
    'ride_off_route_marks: delegates to _ride_route_visible',
    'ride_shorten_options_for_request: delegates to _ride_shorten_request',
    'sadranim_of: policy helper, who coordinates a week',
    'leave_merged_ride_fit: delegates to leave_merged_ride',
    'leave_ride_fit_preview: delegates to leave_merged_ride (rolled back)',
    'remove_ride_person_told: delegates to remove_ride_person (rolled back)',
    'remove_ride_requester_told: delegates to remove_ride_requester (rolled back)'
    -- submit_series_request left this list in 20261114230000 (R20B12): it calls auth.uid() itself now.
  ];
  names text[] := (select array_agg(split_part(r, ':', 1)) from unnest(reviewed) r);
  bad text;
begin
  select string_agg(distinct p.proname, ', ') into bad
  from pg_proc p
  where p.pronamespace = 'public'::regnamespace and p.prokind = 'f' and p.prosecdef
    and p.prorettype <> 'trigger'::regtype
    and has_function_privilege('authenticated', p.oid, 'execute')
    and p.prosrc !~* guard and p.proname <> all(names);
  assert bad is null, format('TEST 21 FAILED: browser-callable definer functions with no visible permission check: %s', bad);

  select string_agg(n, ', ') into bad from unnest(names) n
  where not exists (select 1 from pg_proc p where p.pronamespace = 'public'::regnamespace and p.proname = n
                      and p.prosecdef and has_function_privilege('authenticated', p.oid, 'execute') and p.prosrc !~* guard);
  assert bad is null, format('TEST 21 FAILED: reviewed list is stale (gone, closed, or now guarded): %s', bad);

  select string_agg(p.proname, ', ') into bad from pg_proc p
  where p.pronamespace = 'public'::regnamespace and p.prorettype = 'trigger'::regtype
    and has_function_privilege('authenticated', p.oid, 'execute');
  assert bad is null, format('TEST 21 FAILED: trigger functions executable by authenticated: %s', bad);
  raise notice 'TEST 21 PASSED: every browser-callable definer function shows its permission check (% reviewed)', cardinality(names);
end $$;

-- ---------------------------------------------------------------------------
-- TEST 22 (PF1 / DC2a): my_department_access() gives the browser the same answers as the helpers it replaces,
-- for every profile, department and week (weeks that exist and weeks someone is assigned to).
-- ---------------------------------------------------------------------------
do $$
declare m record; d record; a jsonb; bad int; checked int := 0;
begin
  for m in select id from public.profiles loop
    perform set_config('request.jwt.claims', jsonb_build_object('sub', m.id, 'role', 'authenticated')::text, true);
    for d in select id from public.departments loop
      a := public.my_department_access(d.id);
      assert (a ->> 'operations')::boolean = public.can_manage_operations(d.id),
        format('TEST 22 FAILED: operations differs for %s in %s', m.id, d.id);
      assert (a ->> 'any_open_week')::boolean = public.can_manage_any_open_week(d.id),
        format('TEST 22 FAILED: any_open_week differs for %s in %s', m.id, d.id);
      select count(*) into bad from (
        select week_start from public.weeks where department_id = d.id
        union select week_start from public.sadran_assignments where department_id = d.id and week_start is not null
        union select date '2099-01-04') w
      where ((a ->> 'operations')::boolean or a -> 'weeks' ? w.week_start::text)
            is distinct from public.can_manage_week(d.id, w.week_start);
      assert bad = 0, format('TEST 22 FAILED: week access differs for %s in %s', m.id, d.id);
      checked := checked + 1;
    end loop;
  end loop;
  perform set_config('request.jwt.claims', '', true);
  raise notice 'TEST 22 PASSED: my_department_access equals the helpers for % profile x department pairs', checked;
end $$;

rollback;
