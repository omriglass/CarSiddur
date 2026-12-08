-- REQ item 289 (owner 2026-12-08, later the same evening): "Don't suggest adjusting the hours. Just don't adjust
-- them." A new stop never moves the ride's start or end: the times along the way shift inside the same hours, and a
-- stop that does not fit is refused (ride_stop_no_time). p_timing stays in the signatures, unused.

create or replace function public._ride_stop_probe(p_ride_id uuid, p_leg public.ride_leg, p_after int,
  p_place_id uuid, p_place_text text, p_timing text, p_actor uuid)
returns jsonb language plpgsql security definer set search_path = public, pg_temp as $$
declare
  v_ride public.rides%rowtype; v_base uuid := public._ride_stop_base(p_ride_id); v_req public.requests%rowtype;
  v_text text := nullif(trim(coalesce(p_place_text, '')), '');
  v_before jsonb; v_after jsonb; v_shown jsonb; v_n int; v_idx int; i int; v_row record;
  v_stop_min int; v_lim int; v_tot_b int := 0; v_tot_a int := 0; v_added int;
  v_start timestamptz; v_end timestamptz; v_day date; v_err text; v_side text; v_eta timestamptz;
  v_spans jsonb := '{}'::jsonb; v_changed uuid[] := '{}'; v_notify uuid[] := '{}'; v_names text[];
  v_person record; v_span tstzrange; v_covers_ret boolean; v_count int; v_timing text;
  v_out_end timestamptz; v_ret_start timestamptz;
begin
  select * into v_ride from public.rides where id = p_ride_id;
  select * into v_req from public.requests where id = v_base;
  select coalesce(ds.stop_minutes, 5), coalesce(ds.detour_limit_minutes, 20) into v_stop_min, v_lim
    from public.department_settings ds where ds.department_id = v_ride.department_id;
  v_stop_min := coalesce(v_stop_min, 5); v_lim := coalesce(v_lim, 20);
  v_timing := 'kept';   -- p_timing is no longer used (owner 2026-12-08: the hours are never adjusted)
  select count(*) into v_count from public.request_stops s where s.request_id = v_base and s.leg = p_leg;
  if p_after is null or p_after < 0 or p_after > v_count then raise exception 'invalid_ride_stop' using errcode = 'P0001'; end if;

  -- everyone's own hours before (the person adding excluded: they know)
  for v_person in select x.pid from public._ride_person_ids(p_ride_id) x where x.pid is distinct from p_actor order by x.pid loop
    v_span := public.person_ride_span(p_ride_id, v_person.pid);
    if v_span is not null then
      v_spans := v_spans || jsonb_build_object(v_person.pid::text, jsonb_build_array(lower(v_span), upper(v_span)));
    end if;
  end loop;

  select coalesce(jsonb_agg(e order by (e ->> 'position')::int), '[]'::jsonb) into v_before
    from jsonb_array_elements(public._ride_route_shown(p_ride_id)) e where e ->> 'leg' = p_leg::text;

  -- the stop, after the trip's place p_after (one row at a time: request_stops_unique is not deferrable)
  for v_row in select x.id from public.request_stops x where x.request_id = v_base and x.leg = p_leg and x."position" > p_after
           order by x."position" desc loop
    update public.request_stops set "position" = "position" + 1 where id = v_row.id;
  end loop;
  insert into public.request_stops (request_id, department_id, leg, "position", place_id, place_text)
  values (v_base, v_req.department_id, p_leg, p_after + 1, p_place_id, case when p_place_id is null then v_text end);

  select coalesce(jsonb_agg(e order by (e ->> 'position')::int), '[]'::jsonb) into v_after
    from jsonb_array_elements(public._ride_route_shown(p_ride_id)) e where e ->> 'leg' = p_leg::text;
  v_n := jsonb_array_length(v_after);
  select min(e.i - 1) into v_idx from jsonb_array_elements(v_after) with ordinality e(v, i)
   where nullif(e.v ->> 'request_id', '')::uuid = v_base and e.v ->> 'kind' = 'stop'
     and ((p_place_id is not null and nullif(e.v ->> 'place_id', '')::uuid = p_place_id)
          or (p_place_id is null and lower(e.v ->> 'place_text') = lower(v_text)));
  if v_idx is null or v_idx < 1 or v_idx >= v_n - 1 then raise exception 'invalid_ride_stop' using errcode = 'P0001'; end if;

  -- the leg's driving, before and after (the route's own hop and stop minutes)
  for i in 1 .. jsonb_array_length(v_before) - 1 loop
    v_tot_b := v_tot_b + public._route_hop_minutes(nullif(v_before -> (i - 1) ->> 'place_id', '')::uuid, nullif(v_before -> i ->> 'place_id', '')::uuid);
  end loop;
  v_tot_b := v_tot_b + v_stop_min * greatest(jsonb_array_length(v_before) - 2, 0);
  for i in 1 .. v_n - 1 loop
    v_tot_a := v_tot_a + public._route_hop_minutes(nullif(v_after -> (i - 1) ->> 'place_id', '')::uuid, nullif(v_after -> i ->> 'place_id', '')::uuid);
  end loop;
  v_tot_a := v_tot_a + v_stop_min * greatest(v_n - 2, 0);
  v_added := greatest(v_tot_a - v_tot_b, 0);

  -- owner 2026-12-08: a stop never moves the ride's hours - the times along the way shift inside them, and a stop
  -- that does not fit is refused (the car has to reach the destination before the way back leaves; a one-way ride's
  -- way has to fit between its start and its end)
  v_covers_ret := exists (select 1 from public.ride_requests rr where rr.ride_id = p_ride_id and rr.covers_return);
  v_start := v_ride.starts_at; v_end := v_ride.ends_at;
  select (select max((e ->> 'eta')::timestamptz) from jsonb_array_elements(public._ride_route_shown(p_ride_id)) e where e ->> 'leg' = 'out'),
         (select min((e ->> 'eta')::timestamptz) from jsonb_array_elements(public._ride_route_shown(p_ride_id)) e where e ->> 'leg' = 'return')
    into v_out_end, v_ret_start;
  if v_out_end is not null and v_ret_start is not null then
    if v_out_end > v_ret_start then v_err := 'ride_stop_no_time'; end if;
  elsif v_out_end is not null then
    if v_out_end > v_ride.ends_at then v_err := 'ride_stop_no_time'; end if;
  elsif v_ret_start is not null and v_ret_start < v_ride.starts_at then
    v_err := 'ride_stop_no_time';
  end if;

  if v_err is null then
    -- the hours stay; the row is touched so its version moves with the route
    update public.rides set is_pinned = true, pin_reason = coalesce(pin_reason, 'MEMBER_EDIT') where id = p_ride_id;
    for v_person in select k from jsonb_object_keys(v_spans) k loop
      v_span := public.person_ride_span(p_ride_id, v_person.k::uuid);
      if v_span is null or lower(v_span) is distinct from (v_spans -> v_person.k ->> 0)::timestamptz
         or upper(v_span) is distinct from (v_spans -> v_person.k ->> 1)::timestamptz then
        v_changed := v_changed || v_person.k::uuid;
      end if;
    end loop;
  end if;
  v_notify := v_changed;
  if v_ride.driver_id is not null and v_ride.driver_id is distinct from p_actor and not (v_ride.driver_id = any (v_notify)) then
    v_notify := v_notify || v_ride.driver_id;
  end if;
  select array_agg(coalesce(p.display_name, p.full_name) order by coalesce(p.display_name, p.full_name)) into v_names
    from public.profiles p where p.id = any (v_notify);

  select coalesce(jsonb_agg(e order by (e ->> 'position')::int), '[]'::jsonb) into v_shown
    from jsonb_array_elements(public._ride_route_shown(p_ride_id)) e where e ->> 'leg' = p_leg::text;
  v_eta := (v_shown -> v_idx ->> 'eta')::timestamptz;

  return jsonb_build_object('ok', v_err is null, 'error', v_err, 'side', v_side, 'after', p_after, 'index', v_idx,
    'from_name', v_after -> (v_idx - 1) ->> 'name', 'to_name', v_after -> (v_idx + 1) ->> 'name',
    'to_is_end', v_idx + 1 = v_n - 1,
    'added_minutes', v_added, 'detour_problem', v_added > v_lim, 'detour_limit_minutes', v_lim,
    'eta', v_eta, 'starts_at', v_ride.starts_at, 'ends_at', v_ride.ends_at, 'new_starts_at', v_start, 'new_ends_at', v_end,
    'timing', v_timing, 'notify', to_jsonb(coalesce(v_names, '{}')), 'notify_ids', to_jsonb(v_notify),
    'changed_ids', to_jsonb(v_changed), 'spans_before', v_spans);
end $$;
revoke all on function public._ride_stop_probe(uuid, public.ride_leg, int, uuid, text, text, uuid) from public;
