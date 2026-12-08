-- REQ item 289 (owner 2026-12-08): a new stop along the way of a ride, from "+ עצירה" or from "+ נוסעים" ->
-- "באמצע…" -> "+ מקום חדש". The stop becomes a stop of the ride's main trip (request_stops of its base request), so
-- every reader of stops (route, ETAs, stretches, seats, board, solver) takes it as it is.
--   ride_stop_options: every gap of the chosen direction, each tried for real and rolled back (the server decides,
--     the sheet shows): the stop's real place in the route, the extra minutes, its time, the new window, the
--     verdict (car busy, maintenance, day, no time to stay) and who would be told.
--   add_ride_stop: the same probe for real, then optional passengers getting off / on there (add_ride_passengers),
--     then one notice to each person whose own times changed, plus the driver ("עצירה חדשה: X").
-- Timing (owner): on the way there the person adding chooses - leave earlier (p_timing 'earlier', the default:
-- the start moves back by the added driving) or arrive later ('later': the start stays; a one-way ride ends later);
-- on the way back the ride gets home later. Quarter-hour grid, as merges. A long detour is a warning the person
-- confirms (p_accept 'long_detour'), never a refusal.

insert into public.text_fragments (key, body) values
  ('ride_edit.stop_added', 'עצירה חדשה: {{place}}')
on conflict (key) do update set body = excluded.body, updated_at = now();

-- The ride's main trip: the same request the route builder starts from (no chain).
create or replace function public._ride_stop_base(p_ride_id uuid) returns uuid
language sql stable security definer set search_path = public, pg_temp as $$
  select rr.request_id from public.ride_requests rr where rr.ride_id = p_ride_id
  order by (rr.role = 'driver') desc, rr.created_at, rr.request_id limit 1;
$$;
revoke all on function public._ride_stop_base(uuid) from public;

-- The route with names and the shown ~hours (ride_route_json without its visibility check or kept marks).
create or replace function public._ride_route_shown(p_ride_id uuid) returns jsonb
language sql stable security definer set search_path = public, pg_temp as $$
  select public._route_eta_shown_if_middle(
      coalesce((select jsonb_agg(jsonb_build_object('leg', r.leg, 'position', r."position", 'place_id', r.place_id,
          'place_text', r.place_text, 'name', coalesce(d.name, r.place_text), 'request_id', r.request_id, 'kind', r.kind, 'eta', r.eta)
          order by r.leg::text, r."position")
        from public._ride_route(p_ride_id) r left join public.destinations d on d.id = r.place_id), '[]'::jsonb),
      x.department_id, x.starts_at, x.ends_at)
  from public.rides x where x.id = p_ride_id;
$$;
revoke all on function public._ride_route_shown(uuid) from public;

-- Who may add a stop: whoever may add passengers to the ride (add_ride_passengers' checks), on a ride with a trip.
create or replace function public._ride_stop_guard(p_ride_id uuid) returns public.rides
language plpgsql stable security definer set search_path = public, pg_temp as $$
declare v_ride public.rides%rowtype; v_actor uuid := (select auth.uid());
begin
  select * into v_ride from public.rides where id = p_ride_id;
  if v_ride.id is null or v_ride.status = 'cancelled' then raise exception 'ride_not_found' using errcode = 'P0001'; end if;
  if not public.member_of(v_ride.department_id) then raise exception 'not_authorized' using errcode = 'P0001'; end if;
  if not public.ride_related(p_ride_id, v_actor) then
    perform public.assert_private_car_owner_only(v_ride.car_id, v_actor, null);
  end if;
  if not (public.is_week_public(v_ride.department_id, v_ride.week_start) or public.can_manage_week(v_ride.department_id, v_ride.week_start)) then
    raise exception 'ride_week_not_public' using errcode = 'P0001';
  end if;
  if exists (select 1 from public.weeks where department_id = v_ride.department_id and week_start = v_ride.week_start and phase = 'archived') then
    raise exception 'week_archived' using errcode = 'P0001';
  end if;
  if exists (select 1 from public.ride_requests rr where rr.ride_id = p_ride_id and rr.chain is not null) then
    raise exception 'ride_stop_chain' using errcode = 'P0001';
  end if;
  if public._ride_stop_base(p_ride_id) is null then raise exception 'ride_stop_no_trip' using errcode = 'P0001'; end if;
  return v_ride;
end $$;
revoke all on function public._ride_stop_guard(uuid) from public;

-- The checks every gap shares (raised before any gap is tried).
create or replace function public._ride_stop_precheck(p_ride_id uuid, p_leg public.ride_leg, p_place_id uuid, p_place_text text)
returns void language plpgsql stable security definer set search_path = public, pg_temp as $$
declare v_route jsonb; v_base uuid := public._ride_stop_base(p_ride_id); v_ride public.rides%rowtype;
begin
  if p_leg not in ('out', 'return') then raise exception 'invalid_ride_stop' using errcode = 'P0001'; end if;
  if (p_place_id is null) = (nullif(trim(coalesce(p_place_text, '')), '') is null) then
    raise exception 'invalid_ride_stop' using errcode = 'P0001';
  end if;
  select * into v_ride from public.rides where id = p_ride_id;
  if not public._rider_place_ok(v_ride.department_id, p_place_id, nullif(trim(p_place_text), '')) then
    raise exception 'invalid_ride_stop' using errcode = 'P0001';
  end if;
  select coalesce(jsonb_agg(e), '[]'::jsonb) into v_route
    from jsonb_array_elements(public._ride_route_shown(p_ride_id)) e where e ->> 'leg' = p_leg::text;
  if jsonb_array_length(v_route) < 2 then raise exception 'ride_stop_leg_missing' using errcode = 'P0001'; end if;
  if exists (select 1 from jsonb_array_elements(v_route) e
             where (p_place_id is not null and nullif(e ->> 'place_id', '')::uuid = p_place_id)
                or (p_place_id is null and lower(e ->> 'place_text') = lower(trim(p_place_text)))) then
    raise exception 'ride_stop_on_route' using errcode = 'P0001';
  end if;
  if (select count(*) from public.request_stops s where s.request_id = v_base and s.leg = p_leg) >= 10 then
    raise exception 'ride_stop_limit' using errcode = 'P0001';
  end if;
end $$;
revoke all on function public._ride_stop_precheck(uuid, public.ride_leg, uuid, text) from public;

-- One gap, for real: the stop after the main trip's place p_after (0 = its start) on p_leg, the ride's window moved,
-- and the verdict. Writes; ride_stop_options rolls it back, add_ride_stop keeps it (only when ok).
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
begin
  select * into v_ride from public.rides where id = p_ride_id;
  select * into v_req from public.requests where id = v_base;
  select coalesce(ds.stop_minutes, 5), coalesce(ds.detour_limit_minutes, 20) into v_stop_min, v_lim
    from public.department_settings ds where ds.department_id = v_ride.department_id;
  v_stop_min := coalesce(v_stop_min, 5); v_lim := coalesce(v_lim, 20);
  v_timing := case when p_leg = 'out' and p_timing = 'later' then 'later' when p_leg = 'out' then 'earlier' else 'later' end;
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

  v_covers_ret := exists (select 1 from public.ride_requests rr where rr.ride_id = p_ride_id and rr.covers_return);
  v_start := v_ride.starts_at; v_end := v_ride.ends_at;
  if v_added > 0 then
    if p_leg = 'out' and v_timing = 'earlier' then
      v_start := to_timestamp(floor(extract(epoch from (v_ride.starts_at - make_interval(mins => v_added))) / 900) * 900);
    elsif p_leg = 'return' or not v_covers_ret then
      v_end := to_timestamp(ceil(extract(epoch from (v_ride.ends_at + make_interval(mins => v_added))) / 900) * 900);
    end if;
  end if;
  v_day := (v_ride.starts_at at time zone 'Asia/Jerusalem')::date;
  if (v_start at time zone 'Asia/Jerusalem')::date <> v_day
     or ((v_end - interval '1 minute') at time zone 'Asia/Jerusalem')::date <> v_day then
    v_err := 'ride_request_day_mismatch';
  end if;
  -- arriving later on a round trip: the car still has to be there before the way back leaves
  if v_err is null and p_leg = 'out' and v_timing = 'later' and v_covers_ret
     and (v_after -> (v_n - 1) ->> 'eta')::timestamptz
         > (select min((e ->> 'eta')::timestamptz) from jsonb_array_elements(public._ride_route_shown(p_ride_id)) e where e ->> 'leg' = 'return') then
    v_err := 'ride_stop_no_time';
  end if;
  if v_err is null and not (v_start >= v_ride.starts_at and v_end <= v_ride.ends_at)
     and exists (select 1 from public.car_maintenance_blocks b where b.car_id = v_ride.car_id
       and tstzrange(b.starts_at, b.ends_at, '[)') && tstzrange(v_start, v_end + (v_ride.blocked_until - v_ride.ends_at), '[)')) then
    v_err := 'ride_conflicts_with_maintenance';
  end if;
  if v_err is null then
    v_side := public._merge_window_conflict_side(p_ride_id, v_start, v_end);
    if v_side is not null then v_err := 'ride_stop_car_busy'; end if;
  end if;

  if v_err is null then
    update public.rides set starts_at = v_start, ends_at = v_end,
      is_pinned = true, pin_reason = coalesce(pin_reason, 'MEMBER_EDIT')
    where id = p_ride_id;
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

-- Browser: the gaps of one direction for a new place, each with its real result (nothing is kept).
create or replace function public.ride_stop_options(p_ride_id uuid, p_leg public.ride_leg,
  p_place_id uuid default null, p_place_text text default null, p_timing text default 'earlier')
returns jsonb language plpgsql security definer set search_path = public, pg_temp as $$
declare
  v_ride public.rides%rowtype; v_base uuid; v_count int; k int; v_res jsonb; v_opts jsonb := '[]'::jsonb;
  v_seen int[] := '{}'; v_best int; v_best_min int;
begin
  v_ride := public._ride_stop_guard(p_ride_id);   -- member_of, the ride's week public or managed
  if not public.member_of(v_ride.department_id) then raise exception 'not_authorized' using errcode = 'P0001'; end if;
  perform public._ride_stop_precheck(p_ride_id, p_leg, p_place_id, p_place_text);
  v_base := public._ride_stop_base(p_ride_id);
  select count(*) into v_count from public.request_stops s where s.request_id = v_base and s.leg = p_leg;
  for k in 0 .. v_count loop
    v_res := null;
    begin
      v_res := public._ride_stop_probe(p_ride_id, p_leg, k, p_place_id, p_place_text, p_timing, (select auth.uid()));
      raise exception '__ride_stop_probe' using errcode = 'P0001';
    exception when others then
      if sqlerrm <> '__ride_stop_probe' then v_res := jsonb_build_object('ok', false, 'error', sqlerrm, 'after', k); end if;
    end;
    -- two gaps of the trip can land in the same place of the route (a merged guest's places in between)
    continue when v_res ? 'index' and (v_res ->> 'index')::int = any (v_seen);
    if v_res ? 'index' then v_seen := v_seen || (v_res ->> 'index')::int; end if;
    v_opts := v_opts || jsonb_build_array(v_res - 'spans_before' - 'notify_ids' - 'changed_ids');
  end loop;
  select min(e.i - 1) into v_best from jsonb_array_elements(v_opts) with ordinality e(v, i)
   where (e.v ->> 'ok')::boolean
     and (e.v ->> 'added_minutes')::int = (select min((x ->> 'added_minutes')::int) from jsonb_array_elements(v_opts) x where (x ->> 'ok')::boolean);
  return jsonb_build_object('ok', true, 'leg', p_leg, 'version', v_ride.version, 'options', v_opts, 'shortest', v_best);
end $$;
revoke all on function public.ride_stop_options(uuid, public.ride_leg, uuid, text, text) from public;
grant execute on function public.ride_stop_options(uuid, public.ride_leg, uuid, text, text) to authenticated;

-- Browser: add the stop (and, optionally, the passengers getting off / on there).
create or replace function public.add_ride_stop(p_ride_id uuid, p_expected_version integer, p_leg public.ride_leg, p_after integer,
  p_place_id uuid default null, p_place_text text default null, p_timing text default 'earlier',
  p_accept text[] default '{}', p_passengers jsonb default null, p_allow_busy boolean default false)
returns jsonb language plpgsql security definer set search_path = public, pg_temp as $$
declare
  v_ride public.rides%rowtype; v_actor uuid := (select auth.uid()); v_res jsonb; v_version int;
  v_actor_name text; v_place text; v_base uuid;
begin
  v_ride := public._ride_stop_guard(p_ride_id);
  if not public.member_of(v_ride.department_id) then raise exception 'not_authorized' using errcode = 'P0001'; end if;
  perform 1 from public.rides where id = p_ride_id for update;
  select * into v_ride from public.rides where id = p_ride_id;
  if p_expected_version is null or v_ride.version <> p_expected_version then perform public.raise_stale_version(); end if;
  perform public._ride_stop_precheck(p_ride_id, p_leg, p_place_id, p_place_text);
  v_base := public._ride_stop_base(p_ride_id);

  perform set_config('app.audit_reason', 'add_ride_stop', true);
  v_res := public._ride_stop_probe(p_ride_id, p_leg, p_after, p_place_id, p_place_text, p_timing, v_actor);
  if not (v_res ->> 'ok')::boolean then
    raise exception '%', v_res ->> 'error' using errcode = 'P0001',
      detail = jsonb_build_object('side', v_res ->> 'side')::text;
  end if;
  if (v_res ->> 'detour_problem')::boolean and not ('long_detour' = any (coalesce(p_accept, '{}'))) then
    raise exception 'ride_stop_detour' using errcode = 'P0001',
      detail = jsonb_build_object('added_minutes', v_res -> 'added_minutes', 'limit', v_res -> 'detour_limit_minutes')::text;
  end if;
  perform public.assert_ride_request_day(p_ride_id);
  perform public.assert_car_chain(v_ride.car_id, v_ride.week_start);

  if p_passengers is not null and jsonb_typeof(p_passengers) = 'array' and jsonb_array_length(p_passengers) > 0 then
    select version into v_version from public.rides where id = p_ride_id;
    perform public.add_ride_passengers(p_ride_id, v_version, p_passengers, p_allow_busy);
  end if;

  -- one notice per person whose own hours moved (merged with an unread one), and the driver told of the stop
  perform public._ride_moved_by_member(p_ride_id, v_res -> 'spans_before', true);
  if v_ride.driver_id is not null and v_ride.driver_id is distinct from v_actor
     and not (v_res -> 'changed_ids') @> to_jsonb(array[v_ride.driver_id]) then
    select full_name into v_actor_name from public.profiles where id = v_actor;
    select coalesce(d.name, nullif(trim(p_place_text), '')) into v_place
      from (select 1) z left join public.destinations d on d.id = p_place_id;
    perform public.enqueue_notification(v_ride.driver_id, 'ride_edited', v_ride.department_id, v_ride.week_start,
      jsonb_build_object('byName', coalesce(v_actor_name, ''), 'route', coalesce(public.request_route_label(v_base), ''),
        'day', public.day_date_label(v_ride.starts_at),
        'changes', public._frag('ride_edit.stop_added', jsonb_build_object('place', coalesce(v_place, '')))),
      jsonb_build_object('ride_id', p_ride_id),
      format('ride_stop:%s:%s', p_ride_id, clock_timestamp()));
  end if;

  select version into v_version from public.rides where id = p_ride_id;
  return (v_res - 'spans_before' - 'notify_ids' - 'changed_ids') || jsonb_build_object('version', v_version);
end $$;
revoke all on function public.add_ride_stop(uuid, integer, public.ride_leg, integer, uuid, text, text, text[], jsonb, boolean) from public;
grant execute on function public.add_ride_stop(uuid, integer, public.ride_leg, integer, uuid, text, text, text[], jsonb, boolean) to authenticated;
