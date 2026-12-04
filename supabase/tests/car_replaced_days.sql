-- RC2 (owner 2026-11-26 / 2026-12-04): "(חלופי)" per day. A day counts when the replacement was on at any point that
-- day (Asia/Jerusalem), both ends included; while it is on, every later day too; days before the history never.
-- Security invoker: a member of another department sees nothing.
begin;
do $$
declare
  car uuid := '00000000-0000-0000-0000-000000000040';
  member uuid := '00000000-0000-0000-0000-000000000103';
  dept uuid;
  days text;
begin
  select department_id into dept from public.cars where id = car;
  insert into public.car_access_codes (car_id, department_id, is_replaced) values (car, dept, false)
    on conflict (car_id) do update set is_replaced = false, replacement_plate = null, replacement_code = null;
  delete from public.car_replacement_events where car_id = car;

  -- a past replacement: on Sunday 23:30, off Wednesday 00:10 (Jerusalem) -> Sunday..Wednesday, plate of the start row
  insert into public.car_replacement_events (department_id, car_id, kind, plate, created_at) values
    (dept, car, 'started', '1111111', '2027-01-03 23:30+02'),
    (dept, car, 'ended', null, '2027-01-06 00:10+02');
  select string_agg(day::text || ':' || coalesce(plate, '-'), ',' order by day) into days
    from public.car_replaced_days(array[car], '2027-01-02', '2027-01-08');
  assert days = '2027-01-03:1111111,2027-01-04:1111111,2027-01-05:1111111,2027-01-06:1111111',
    format('inclusive on both ends, got %s', days);

  -- a later replacement still on -> every day from its start, through the end of the range
  insert into public.car_replacement_events (department_id, car_id, kind, plate, created_at) values
    (dept, car, 'started', '2222222', '2027-01-07 09:00+02');
  select string_agg(day::text || ':' || coalesce(plate, '-'), ',' order by day) into days
    from public.car_replaced_days(array[car], '2027-01-06', '2027-01-10');
  assert days = '2027-01-06:1111111,2027-01-07:2222222,2027-01-08:2222222,2027-01-09:2222222,2027-01-10:2222222',
    format('open replacement covers later days, got %s', days);

  -- two replacements on one day: the later one's plate
  insert into public.car_replacement_events (department_id, car_id, kind, plate, created_at) values
    (dept, car, 'ended', null, '2027-01-08 10:00+02'),
    (dept, car, 'started', '3333333', '2027-01-08 15:00+02');
  assert (select plate from public.car_replaced_days(array[car], '2027-01-08', '2027-01-08')) = '3333333', 'latest start wins the day';

  -- switched on with no start row (safety net): today on, with the live plate
  delete from public.car_replacement_events where car_id = car;
  alter table public.car_access_codes disable trigger user;
  update public.car_access_codes set is_replaced = true, replacement_plate = '4444444' where car_id = car;
  alter table public.car_access_codes enable trigger user;
  assert (select count(*) from public.car_replaced_days(array[car], (now() at time zone 'Asia/Jerusalem')::date - 3, (now() at time zone 'Asia/Jerusalem')::date + 2)) = 3,
    'no history: today and later only';

  -- department isolation through RLS (security invoker): a member of the department sees it, an outsider nothing
  perform set_config('request.jwt.claims', json_build_object('sub', member, 'role', 'authenticated')::text, true);
  set local role authenticated;
  assert (select count(*) from public.car_replaced_days(array[car], (now() at time zone 'Asia/Jerusalem')::date, (now() at time zone 'Asia/Jerusalem')::date)) = 1,
    'department member sees the day';
  perform set_config('request.jwt.claims', json_build_object('sub', gen_random_uuid(), 'role', 'authenticated')::text, true);
  assert (select count(*) from public.car_replaced_days(array[car], (now() at time zone 'Asia/Jerusalem')::date, (now() at time zone 'Asia/Jerusalem')::date)) = 0,
    'an outsider sees nothing';
  reset role;
  raise notice 'car_replaced_days.sql: all assertions passed';
end $$;
rollback;
