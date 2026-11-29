-- R23M1 (owner 2026-11-29): the day car swap asks "לשבץ בכל זאת?" when it leaves a car where its next ride does not
-- start. The preview lists each break the swap makes (one that was there before is not listed); the browser asks.

create or replace function public._day_car_swap_chain_breaks(p_moved uuid[], p_car_a uuid, p_car_b uuid, p_day date)
returns jsonb
language sql stable security definer
set search_path = public, pg_temp
as $$
  with win as (
    select ((p_day - 14)::timestamp at time zone 'Asia/Jerusalem') as from_at, ((p_day + 15)::timestamp at time zone 'Asia/Jerusalem') as to_at
  ),
  base as (
    select r.id, r.car_id, r.starts_at, r.origin_id, r.destination_id,
      case when r.id = any(p_moved) then (case when r.car_id = p_car_a then p_car_b else p_car_a end) else r.car_id end as car_after
    from public.rides r, win
    where r.car_id in (p_car_a, p_car_b) and r.status <> 'cancelled' and not r.draft_hold and not r.planning_conflict
      and not public.ride_is_reservation(r.id)
      and r.starts_at >= win.from_at and r.starts_at < win.to_at
  ),
  -- the first ride of a car in the window starts from wherever the car stood then (prev_id null = "the car's start")
  start_place as (
    select c.id as car_id, public.car_location_at(c.id, win.from_at) as place from public.cars c, win where c.id in (p_car_a, p_car_b)
  ),
  before as (
    select lag(b.id) over w as prev_id, b.id, coalesce(lag(b.destination_id) over w, sp.place) as prev_dest, b.origin_id
    from base b join start_place sp on sp.car_id = b.car_id window w as (partition by b.car_id order by b.starts_at, b.id)
  ),
  after as (
    select lag(b.id) over w as prev_id, b.id, b.car_after, b.starts_at, coalesce(lag(b.destination_id) over w, sp.place) as prev_dest, b.origin_id
    from base b join start_place sp on sp.car_id = b.car_after window w as (partition by b.car_after order by b.starts_at, b.id)
  )
  select coalesce(jsonb_agg(jsonb_build_object(
      'car_id', a.car_after, 'ride_id', a.id, 'starts_at', a.starts_at,
      'place', (select d.name from public.destinations d where d.id = a.prev_dest),
      'next_place', (select d.name from public.destinations d where d.id = a.origin_id))
    order by a.starts_at, a.id), '[]'::jsonb)
  from after a
  where a.prev_dest is not null and a.origin_id is not null and a.prev_dest <> a.origin_id
    and (a.prev_id = any(p_moved) or a.id = any(p_moved))
    -- a break that was already there (same two rides, or the same first ride of the car) is not the swap's
    and not exists (select 1 from before b where b.prev_id is not distinct from a.prev_id and b.id = a.id
      and b.prev_dest is not distinct from a.prev_dest and b.prev_dest <> b.origin_id);
$$;
revoke all on function public._day_car_swap_chain_breaks(uuid[], uuid, uuid, date) from public, anon, authenticated;

CREATE OR REPLACE FUNCTION "public"."preview_day_car_swap"("p_department_id" "uuid", "p_week_start" "date", "p_day" "date", "p_car_a" "uuid", "p_car_b" "uuid", "p_from" time without time zone DEFAULT NULL::time without time zone, "p_until" time without time zone DEFAULT NULL::time without time zone) RETURNS "jsonb"
    LANGUAGE "plpgsql" STABLE SECURITY DEFINER
    SET "search_path" TO 'public', 'pg_temp'
    AS $$
declare
  v_actor uuid := (select auth.uid());
  v_day_ids uuid[];
  v_series_ids uuid[];
  v_whole_ids uuid[];
  v_closed uuid[] := '{}';
  v_blockers jsonb;
  v_notices jsonb := '[]'::jsonb;
  v_can_swap boolean;
  v_notify boolean := false;
  -- REQ §13.180: with a cutoff only the rides starting at or after it move; a ride the other car has too few seats for
  -- stays where it is (the dialog asks first) and a ride that would overlap one staying on the other car refuses.
  v_all_ids uuid[] := '{}'; v_skip uuid[] := '{}';
  v_fp_ids uuid[] := '{}';
begin
  v_blockers := public._day_car_swap_authorize(p_department_id, p_week_start, p_day, p_car_a, p_car_b, v_actor);

  if jsonb_array_length(v_blockers) = 0 then
    v_all_ids := public._day_car_swap_day_ride_ids(p_department_id, p_week_start, p_day, p_car_a, p_car_b);
    v_day_ids := public._day_car_swap_ride_ids_from(v_all_ids, p_from, p_until);
    -- REQ §13.186: the fingerprint covers the closed set of the cutoff's rides (same computation in swap_day_cars).
    v_fp_ids := v_all_ids || public._day_car_swap_close_set(p_department_id, p_day, v_day_ids, p_car_a, p_car_b);
    if p_from is not null or p_until is not null then
      v_skip := public._day_car_swap_seat_skips(v_day_ids, p_car_a, p_car_b);
      v_day_ids := array(select x from unnest(v_day_ids) x where x <> all (v_skip) order by x);
    end if;
    v_series_ids := public._day_car_swap_series_ids(v_day_ids);
    v_whole_ids := public._day_car_swap_expand_whole(v_day_ids);
    v_closed := public._day_car_swap_close_set(p_department_id, p_day, v_day_ids, p_car_a, p_car_b);
    v_blockers := v_blockers
      || public._day_car_swap_private_car_blockers(p_car_a, p_car_b, v_actor)
      || public._day_car_swap_physical_blockers(v_whole_ids, p_car_a, p_car_b)
      -- a problem only with a pulled-in ride refuses only the "whole" mode (like series_other_day_busy)
      || coalesce((select jsonb_agg(b || '{"whole_only": true}'::jsonb)
           from jsonb_array_elements(public._day_car_swap_physical_blockers(
             array(select x from unnest(v_closed) x where x <> all (v_whole_ids)), p_car_a, p_car_b)) b), '[]'::jsonb)
      || public._day_car_swap_closure_blockers(v_closed)
      || public._day_car_swap_series_day_blockers(v_closed, p_day, p_car_a, p_car_b)
      || public._day_car_swap_overlap_blockers(v_closed, p_car_a, p_car_b);
    if coalesce(array_length(v_day_ids, 1), 0) > 0 then
      v_notices := public._day_car_swap_notices(v_day_ids, p_car_a, p_car_b, p_day);
    end if;
    v_notify := public.is_day_public(p_department_id, p_week_start, p_day);
  else
    v_day_ids := '{}'; v_series_ids := '{}'; v_whole_ids := '{}';
  end if;

  -- REQ §13.111 (a): a luggage-only blocker is waivable, so the swap can still go ahead (with allow_small_trunk).
  -- REQ §13.92 (2026-10-16): a whole_only blocker refuses only the 'whole' series mode; 'day' mode stays available.
  v_can_swap := not exists (select 1 from jsonb_array_elements(v_blockers) b
    where not coalesce((b ->> 'waivable')::boolean, false) and not coalesce((b ->> 'whole_only')::boolean, false)
      and not coalesce((b ->> 'short_turnaround')::boolean, false));

  return jsonb_build_object(
    'fingerprint', public._day_car_swap_fingerprint(v_fp_ids),
    'rides', public._day_car_swap_rides_json(v_day_ids),
    -- REQ §13.180: rides after the cutoff that stay on their car (too few seats on the other one) - skipped only after "yes"
    'staying', public._day_car_swap_rides_json(v_skip),
    'series', public._day_car_swap_series_json(v_series_ids),
    -- REQ §13.186: rides the "whole" mode also moves (other days' rides of either car pulled in by the chain)
    -- R19B10: every ride moved on another day — chain rides and the other days' legs of the day's series
    'chain', public._day_car_swap_rides_json(array(select x from unnest(v_closed) x where x <> all (v_day_ids))),
    'chain_days', coalesce(array_length(public._day_car_swap_ride_days(v_closed), 1), 0),
    'chain_rides', coalesce(array_length(v_closed, 1), 0),
    'blockers', v_blockers,
    'notices', v_notices,
    'can_swap', v_can_swap,
    'whole_blocked', exists (select 1 from jsonb_array_elements(v_blockers) b where coalesce((b ->> 'whole_only')::boolean, false)),
    'needs_small_trunk', exists (select 1 from jsonb_array_elements(v_blockers) b where coalesce((b ->> 'waivable')::boolean, false)),
    -- REQ §13.186 (owner 2026-11-08): rides coming closer than the turnaround — asked, not refused
    'needs_short_turnaround', exists (select 1 from jsonb_array_elements(v_blockers) b where coalesce((b ->> 'short_turnaround')::boolean, false)),
    'notify', v_notify,
    -- R23M1: rides the swap leaves where the car is not standing - asked before swapping, never refused
    'chain_breaks', case when coalesce(array_length(v_day_ids, 1), 0) > 0
      then public._day_car_swap_chain_breaks(v_day_ids, p_car_a, p_car_b, p_day) else '[]'::jsonb end
  );
end $$;



