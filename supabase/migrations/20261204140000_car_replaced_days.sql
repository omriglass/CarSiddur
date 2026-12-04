-- RC2 (owner 2026-11-26 / 2026-12-04): "(חלופי)" is decided per day, not per moment. A day shows a car as replaced when
-- the replacement was on at any point that day (Asia/Jerusalem), inclusive on both ends; while it is on, every later
-- day too (its end is unknown). Read from the replacement history (`car_replacement_events`, kept since 2026-11-23);
-- days before that history are never replaced. The plate is the one recorded on the replacement's start row; the
-- replacement code is never kept for the past (owner 2026-12-04: "code for a past חלופי is irrelevant") — the app
-- shows the live code on today and later days only.
-- Security invoker: the two tables' own RLS (department members, Sadranim, admins) decides what a caller sees.
create or replace function public.car_replaced_days(p_car_ids uuid[], p_from date, p_to date)
returns table (car_id uuid, day date, plate text)
language sql
stable
security invoker
set search_path = public, pg_temp
as $$
  with spans as (
    select s.car_id, s.plate,
           (s.created_at at time zone 'Asia/Jerusalem')::date as from_day,
           (select (e.created_at at time zone 'Asia/Jerusalem')::date
              from public.car_replacement_events e
             where e.car_id = s.car_id and e.kind = 'ended'
               and (e.created_at, e.id) > (s.created_at, s.id)
             order by e.created_at, e.id limit 1) as to_day,
           s.created_at as started_at
      from public.car_replacement_events s
     where s.kind = 'started' and s.car_id = any(p_car_ids)
    union all
    -- a replacement switched on with no start row (never in production; a safety net): from today on
    select a.car_id, a.replacement_plate, (now() at time zone 'Asia/Jerusalem')::date, null, now()
      from public.car_access_codes a
     where a.is_replaced and a.car_id = any(p_car_ids)
       and not exists (select 1 from public.car_replacement_events e
                        where e.car_id = a.car_id and e.kind = 'started'
                          and not exists (select 1 from public.car_replacement_events x
                                           where x.car_id = e.car_id and x.kind = 'ended'
                                             and (x.created_at, x.id) > (e.created_at, e.id)))
  )
  select distinct on (sp.car_id, d.day) sp.car_id, d.day::date, sp.plate
    from spans sp
    join generate_series(greatest(p_from, p_to - 400), p_to, interval '1 day') d(day)
      on d.day::date >= sp.from_day and (sp.to_day is null or d.day::date <= sp.to_day)
   order by sp.car_id, d.day, sp.started_at desc;
$$;

comment on function public.car_replaced_days(uuid[], date, date) is
  'RC2: the days in [from, to] (at most 400) each car shows as replaced: on at any point that day, inclusive; while on, every later day. Plate from the start row. Security invoker.';

revoke all on function public.car_replaced_days(uuid[], date, date) from public;
grant execute on function public.car_replaced_days(uuid[], date, date) to authenticated;
