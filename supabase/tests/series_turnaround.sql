-- REQ §13.77: consecutive legs of one multi-day series need no turnaround buffer between them; every other ride on
-- the car still does. Bug fixed 2026-12-04 (20261204170000): a series leg skipped the buffer against an ordinary
-- ride (`r.series_id = new.series_id` was null for a ride outside any series). Transactional.
begin;
create or replace function pg_temp.expect_err(p_sql text, p_expect text) returns void language plpgsql as $f$
begin
  execute p_sql;
  execute 'set constraints all immediate';
  raise exception 'EXPECTED_FAILURE_MISSING: % (wanted %)', p_sql, p_expect;
exception when others then
  if sqlerrm like 'EXPECTED_FAILURE_MISSING%' then raise; end if;
  if sqlerrm = p_expect or sqlstate = p_expect then return; end if;
  raise exception 'wanted %, got % (%): %', p_expect, sqlerrm, sqlstate, p_sql;
end $f$;
do $$
declare
  dept uuid := '00000000-0000-0000-0000-000000000001';
  sadran uuid := '00000000-0000-0000-0000-000000000102';
  m1 uuid := '00000000-0000-0000-0000-000000000103';
  m2 uuid := '00000000-0000-0000-0000-000000000104';
  home uuid := '00000000-0000-0000-0000-000000000010';
  car uuid := '00000000-0000-0000-0000-000000000040';
  w date := public.current_week_start() + 1309;
  day date := w + 1;
  s1 uuid := gen_random_uuid();
  at10 timestamptz;
begin
  insert into public.weeks(department_id, week_start, phase, open_at, close_at, publish_at)
  values (dept, w, 'open', now() - interval '1 day', now() + interval '1 day', now() + interval '2 days');
  at10 := (day + time '10:00') at time zone 'Asia/Jerusalem';

  -- an ordinary ride 08:00–10:00
  insert into public.rides(department_id, week_start, car_id, starts_at, ends_at, origin_id, destination_id, driver_id, status, created_by)
  values (dept, w, car, at10 - interval '2 hours', at10, home, home, m1, 'draft', sadran);

  -- (1) a series leg starting right at 10:00 needs the turnaround after it, like any ride
  perform pg_temp.expect_err(format($q$insert into public.rides(department_id, week_start, car_id, starts_at, ends_at, origin_id,
      destination_id, driver_id, status, created_by, series_id) values (%L, %L, %L, %L, %L, %L, %L, %L, 'draft', %L, %L)$q$,
    dept, w, car, at10, at10 + interval '2 hours', home, home, m2, sadran, s1), 'ride_turnaround_conflict');

  -- (2) two legs of one series, back to back, need none
  insert into public.rides(department_id, week_start, car_id, starts_at, ends_at, origin_id, destination_id, driver_id, status, created_by, series_id)
  values (dept, w, car, at10 + interval '3 hours', at10 + interval '5 hours', home, home, m2, 'draft', sadran, s1);
  insert into public.rides(department_id, week_start, car_id, starts_at, ends_at, origin_id, destination_id, driver_id, status, created_by, series_id)
  values (dept, w, car, at10 + interval '5 hours', at10 + interval '7 hours', home, home, m2, 'draft', sadran, s1);
  set constraints all immediate; set constraints all deferred;

  -- (3) a leg of another series right after still needs it
  perform pg_temp.expect_err(format($q$insert into public.rides(department_id, week_start, car_id, starts_at, ends_at, origin_id,
      destination_id, driver_id, status, created_by, series_id) values (%L, %L, %L, %L, %L, %L, %L, %L, 'draft', %L, %L)$q$,
    dept, w, car, at10 + interval '7 hours', at10 + interval '8 hours', home, home, m1, sadran, gen_random_uuid()), 'ride_turnaround_conflict');

  raise notice 'series_turnaround.sql: all assertions passed';
end $$;
rollback;
