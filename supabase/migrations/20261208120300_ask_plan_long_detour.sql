-- AI2 (REQ item 287 c): a plan asks the board's own "do it anyway?" questions instead of refusing. A merge over the
-- department's detour limit is the Sadran's call (REQ §13.175 a): `p_accept` 'long_detour' = "לאחד בכל זאת", carried
-- as the proposal's `allow_long_detour` (create_proposal honours it on create, send and apply, Sadran drafts only).
create or replace function public._ask_plan_step(p_department_id uuid, p_week_start date, p_step jsonb, p_accept text[])
  returns jsonb language plpgsql security definer set search_path = public, pg_temp as $$
declare
  v_op text := p_step ->> 'op';
  v_me uuid := (select auth.uid());
  v_ride public.rides%rowtype; v_req public.requests%rowtype;
  v_day date; v_s timestamptz; v_e timestamptz; v_res jsonb; v_key text; v_prop uuid; v_people uuid[] := '{}';
  v_from uuid; v_to uuid; v_min int; v_legs text; v_payload jsonb; v_owner uuid; v_pid uuid;
  v_small boolean := 'small_trunk' = any(coalesce(p_accept, '{}'));
  v_short boolean := 'short_turnaround' = any(coalesce(p_accept, '{}'));
  v_long boolean := 'long_detour' = any(coalesce(p_accept, '{}'));
begin
  if v_op = 'swap_cars' then
    v_day := (p_step ->> 'day')::date;
    v_res := public.preview_day_car_swap(p_department_id, p_week_start, v_day, (p_step ->> 'car_a')::uuid, (p_step ->> 'car_b')::uuid,
      nullif(p_step ->> 'from', '')::time, nullif(p_step ->> 'until', '')::time);
    -- the card names what blocks it (an overlap, seats, a series day …), not only that it is blocked
    if exists (select 1 from jsonb_array_elements(coalesce(v_res -> 'blockers', '[]'::jsonb)) b
               where not (v_small and coalesce((b ->> 'waivable')::boolean, false))
                 and not (v_short and coalesce((b ->> 'short_turnaround')::boolean, false))) then
      raise exception 'day_car_swap_blocked' using errcode = 'P0001', detail = (v_res -> 'blockers')::text;
    end if;
    perform public.swap_day_cars(p_department_id, p_week_start, v_day, (p_step ->> 'car_a')::uuid, (p_step ->> 'car_b')::uuid,
      v_res ->> 'fingerprint', 'whole', v_small, nullif(p_step ->> 'from', '')::time, false, v_short, nullif(p_step ->> 'until', '')::time);
    return jsonb_build_object('people', '[]'::jsonb);

  elsif v_op = 'merge' then
    v_legs := coalesce(nullif(p_step ->> 'legs', ''), 'both');
    v_payload := jsonb_build_object('ride_id', p_step ->> 'into', 'legs', jsonb_build_array(jsonb_build_object(
      'ride_id', p_step ->> 'into', 'role', 'passenger', 'leg', v_legs, 'car_mode', 'passenger')))
      || case when v_small then '{"allow_small_trunk": true}'::jsonb else '{}'::jsonb end
      || case when v_long then '{"allow_long_detour": true}'::jsonb else '{}'::jsonb end;
    v_prop := public.create_proposal((p_step ->> 'request')::uuid, (p_step ->> 'into')::uuid, 'merge', v_payload, '', '{}', 'sadran');
    select coalesce(array_agg(pp.profile_id), '{}') into v_people from public.proposal_parties pp where pp.proposal_id = v_prop and pp.profile_id <> v_me;
    return jsonb_build_object('people', to_jsonb(v_people), 'proposal', v_prop);

  elsif v_op = 'unmerge' then
    select * into v_ride from public.rides where id = (p_step ->> 'ride')::uuid;
    perform public.unmerge_request(v_ride.id, (p_step ->> 'request')::uuid, v_ride.version);
    return jsonb_build_object('people', '[]'::jsonb);

  elsif v_op = 'move_ride' then
    select * into v_ride from public.rides where id = (p_step ->> 'ride')::uuid and department_id = p_department_id and week_start = p_week_start;
    if not found or v_ride.status = 'cancelled' then raise exception 'ride_not_found' using errcode = 'P0001'; end if;
    v_day := (v_ride.starts_at at time zone 'Asia/Jerusalem')::date;
    v_s := coalesce(public._ask_plan_at(v_day, p_step ->> 'start'), v_ride.starts_at);
    v_e := coalesce(public._ask_plan_at(v_day, p_step ->> 'end'), v_ride.ends_at);
    if v_s = v_ride.starts_at and v_e = v_ride.ends_at then
      -- another car, same hours: the board's drag (nobody has to agree; the people on it are told)
      perform public.edit_ride(jsonb_build_object('id', v_ride.id, 'department_id', p_department_id, 'week_start', p_week_start,
        'car_id', coalesce(nullif(p_step ->> 'car', '')::uuid, v_ride.car_id), 'starts_at', v_ride.starts_at, 'ends_at', v_ride.ends_at,
        'origin_id', v_ride.origin_id, 'destination_id', v_ride.destination_id, 'driver_id', v_ride.driver_id)
        || case when v_small then '{"allow_small_trunk": true}'::jsonb else '{}'::jsonb end, v_ride.version);
      return jsonb_build_object('people', '[]'::jsonb);
    end if;
    -- other hours: a shift of the ride's own request, as dragging beyond its flexibility (the member has to agree)
    select q.* into v_req from public.ride_requests rr join public.requests q on q.id = rr.request_id
      where rr.ride_id = v_ride.id and q.status <> 'merged' order by (rr.role = 'driver') desc, q.id limit 1;
    if v_req.id is null then
      perform public.edit_ride(jsonb_build_object('id', v_ride.id, 'department_id', p_department_id, 'week_start', p_week_start,
        'car_id', coalesce(nullif(p_step ->> 'car', '')::uuid, v_ride.car_id), 'starts_at', v_s, 'ends_at', v_e,
        'origin_id', v_ride.origin_id, 'destination_id', v_ride.destination_id, 'driver_id', v_ride.driver_id), v_ride.version);
      return jsonb_build_object('people', '[]'::jsonb);
    end if;
    v_payload := jsonb_build_object('car_id', coalesce(nullif(p_step ->> 'car', '')::uuid, v_ride.car_id), 'depart_at', v_s, 'return_at', v_e,
      'origin_id', v_ride.origin_id, 'destination_id', v_ride.destination_id, 'ride_id', v_ride.id)
      || case when v_small then '{"allow_small_trunk": true}'::jsonb else '{}'::jsonb end;
    v_prop := public.create_proposal(v_req.id, v_ride.id, 'shift', v_payload, '', '{}', 'sadran');
    select coalesce(array_agg(pp.profile_id), '{}') into v_people from public.proposal_parties pp where pp.proposal_id = v_prop and pp.profile_id <> v_me;
    return jsonb_build_object('people', to_jsonb(v_people), 'proposal', v_prop);

  elsif v_op = 'edit_request' then
    select * into v_req from public.requests where id = (p_step ->> 'request')::uuid and department_id = p_department_id and week_start = p_week_start;
    if not found then raise exception 'request_not_found' using errcode = 'P0001'; end if;
    if nullif(p_step ->> 'trip_type', '') is not null and (p_step ->> 'trip_type') <> v_req.trip_type::text then
      v_res := public.set_request_trip_type(v_req.id, (p_step ->> 'trip_type')::public.trip_type, v_req.version);
      if coalesce((v_res ->> 'ok')::boolean, true) is false then
        raise exception '%', coalesce(v_res ->> 'blocked', v_res ->> 'error', 'trip_type_refused') using errcode = 'P0001';
      end if;
      select * into v_req from public.requests where id = v_req.id;
    end if;
    if nullif(p_step ->> 'start', '') is null and nullif(p_step ->> 'end', '') is null then
      return jsonb_build_object('people', '[]'::jsonb);
    end if;
    v_day := (coalesce(v_req.depart_at, v_req.return_at) at time zone 'Asia/Jerusalem')::date;
    v_payload := jsonb_strip_nulls(jsonb_build_object(
      'depart_at', coalesce(public._ask_plan_at(v_day, p_step ->> 'start'), v_req.depart_at),
      'return_at', coalesce(public._ask_plan_at(v_day, p_step ->> 'end'), v_req.return_at),
      'car_id', (select r.car_id from public.ride_requests rr join public.rides r on r.id = rr.ride_id
                 where rr.request_id = v_req.id and r.status <> 'cancelled' order by r.starts_at limit 1)));
    v_prop := public.create_proposal(v_req.id, null, 'shift', v_payload, '', '{}', 'sadran');
    select coalesce(array_agg(pp.profile_id), '{}') into v_people from public.proposal_parties pp where pp.proposal_id = v_prop and pp.profile_id <> v_me;
    return jsonb_build_object('people', to_jsonb(v_people), 'proposal', v_prop);

  elsif v_op = 'add_people' then
    select * into v_ride from public.rides where id = (p_step ->> 'ride')::uuid;
    perform public.add_ride_passengers(v_ride.id, v_ride.version, (
      select jsonb_agg(jsonb_strip_nulls(jsonb_build_object('person_id', p.id, 'display_name', coalesce(p.display_name, p.full_name),
        'seat_kind', 'adult', 'leg', nullif(p_step ->> 'legs', ''))))
      from jsonb_array_elements_text(p_step -> 'people') x join public.profiles p on p.id = x::uuid), true);
    return jsonb_build_object('people', '[]'::jsonb);

  elsif v_op = 'remove_person' then
    select * into v_ride from public.rides where id = (p_step ->> 'ride')::uuid;
    select x ->> 'key' into v_key from public.v_board_rides r, jsonb_array_elements(r.people) x
      where r.id = v_ride.id and x ->> 'person_id' = p_step ->> 'person' and x ->> 'source' <> 'driver' limit 1;
    if v_key is null then raise exception 'person_not_on_ride' using errcode = 'P0001'; end if;
    perform public.remove_ride_person(v_ride.id, v_ride.version, v_key);
    return jsonb_build_object('people', '[]'::jsonb);

  elsif v_op = 'set_driver' then
    select * into v_ride from public.rides where id = (p_step ->> 'ride')::uuid;
    v_res := public.set_ride_driver(v_ride.id, (p_step ->> 'person')::uuid, v_ride.version, true);
    if coalesce((v_res ->> 'ok')::boolean, true) is false then
      raise exception '%', coalesce(v_res ->> 'blocked', v_res ->> 'error', 'set_driver_refused') using errcode = 'P0001';
    end if;
    return jsonb_build_object('people', '[]'::jsonb);

  elsif v_op = 'place_waiting' then
    select * into v_req from public.requests where id = (p_step ->> 'request')::uuid and department_id = p_department_id and week_start = p_week_start;
    if not found then raise exception 'request_not_found' using errcode = 'P0001'; end if;
    v_day := (coalesce(v_req.depart_at, v_req.return_at) at time zone 'Asia/Jerusalem')::date;
    v_s := coalesce(public._ask_plan_at(v_day, p_step ->> 'start'), v_req.depart_at);
    v_e := coalesce(public._ask_plan_at(v_day, p_step ->> 'end'), v_req.return_at);
    v_payload := jsonb_strip_nulls(jsonb_build_object('car_id', p_step ->> 'car',
      'depart_at', case when v_req.trip_shape = 'one_way_from' then null else v_s end,
      'return_at', case when v_req.trip_type = 'one_way' and v_req.trip_shape <> 'one_way_from' then null else v_e end))
      || case when v_small then '{"allow_small_trunk": true}'::jsonb else '{}'::jsonb end;
    v_prop := public.create_proposal(v_req.id, null, 'shift', v_payload, '', '{}', 'sadran');
    -- the member's own hours: nothing to agree on (as a drop inside their flexibility); other hours: they agree
    if v_s is not distinct from v_req.depart_at and v_e is not distinct from v_req.return_at then
      return jsonb_build_object('people', '[]'::jsonb, 'proposal', v_prop);
    end if;
    select coalesce(array_agg(pp.profile_id), '{}') into v_people from public.proposal_parties pp where pp.proposal_id = v_prop and pp.profile_id <> v_me;
    return jsonb_build_object('people', to_jsonb(v_people), 'proposal', v_prop);

  elsif v_op = 'car_move' then
    v_day := (p_step ->> 'day')::date;
    v_s := public._ask_plan_at(v_day, p_step ->> 'at');
    select id into v_to from public.destinations where department_id = p_department_id and (name = p_step ->> 'to' or (p_step ->> 'to') = any(aliases)) limit 1;
    if v_to is null then raise exception 'unknown_place' using errcode = 'P0001'; end if;
    v_from := coalesce(public.car_location_at((p_step ->> 'car')::uuid, v_s), (select home_destination_id from public.departments where id = p_department_id));
    v_min := greatest(15, ceil(coalesce((select t.travel_minutes from public.place_travel(v_from, v_to) t limit 1), 30) / 15.0)::int * 15);
    perform public.mark_car_move((p_step ->> 'car')::uuid, v_from, v_to, v_s, v_min, '{}');
    return jsonb_build_object('people', '[]'::jsonb);
  end if;
  raise exception 'unknown_step' using errcode = 'P0001';
end $$;
