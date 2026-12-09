-- REQ item 289 (owner 2026-12-09): removing a stop from the ride sheet ("פרטים" → tap the stop → "הסרת העצירה").
-- The same people as "+ עצירה" may remove one; whoever gets on / off there is asked about, one row each — keep them
-- for that way (they ride from its start / to its end) or take them off that way. The hours never move. Notices: the
-- same rule as adding (the driver, the people at the stop, anyone whose own times change; never the person removing
-- it), one "נסיעה שונתה" per person, merged with an unread stop notice for the ride (added then removed cancels out).

insert into public.text_fragments (key, body) values
  ('ride_edit.stop_removed', 'העצירה ב{{place}} הוסרה'),
  ('ride_edit.left_out', 'לא בהלוך: {{names}}'),
  ('ride_edit.left_return', 'לא בחזור: {{names}}')
on conflict (key) do update set body = excluded.body;

-- one person's stop notice for a ride, merged with their unread one (places added / removed, who joined / left, the
-- times before the first change)
create or replace function public._ride_stop_notify(p_ride_id uuid, p_pid uuid, p_actor_name text, p_before jsonb, p_after jsonb,
  p_added text, p_removed text, p_joined text[], p_left_out text[], p_left_return text[])
returns void language plpgsql security definer set search_path = public, pg_temp as $$
declare
  v_ride public.rides%rowtype; v_old record; v_old_ids uuid[]; v_times jsonb := p_before;
  v_places text[] := '{}'; v_removed text[] := '{}'; v_joined text[] := '{}'; v_lout text[] := '{}'; v_lret text[] := '{}';
  v_editors text[] := '{}'; v_lines text[]; v_x text; v_i int;
begin
  select * into v_ride from public.rides where id = p_ride_id;
  perform pg_advisory_xact_lock(hashtextextended(format('ride_stop:%s:%s', p_ride_id, p_pid), 0));
  for v_old in
    select n.id, n.data from public.notifications n
     where n.recipient_id = p_pid and n.event = 'ride_edited' and n.read_at is null
       and n.data ->> 'ride_id' = p_ride_id::text and n.data ? 'stop_notice'
     order by n.created_at, n.id
  loop
    if v_old_ids is null then v_times := v_old.data -> 'times_before'; end if;
    v_old_ids := array_append(v_old_ids, v_old.id);
    v_places := v_places || array(select jsonb_array_elements_text(coalesce(v_old.data -> 'places', '[]')));
    v_removed := v_removed || array(select jsonb_array_elements_text(coalesce(v_old.data -> 'removed', '[]')));
    v_joined := v_joined || array(select jsonb_array_elements_text(coalesce(v_old.data -> 'joined', '[]')));
    v_lout := v_lout || array(select jsonb_array_elements_text(coalesce(v_old.data -> 'left_out', '[]')));
    v_lret := v_lret || array(select jsonb_array_elements_text(coalesce(v_old.data -> 'left_return', '[]')));
    v_editors := v_editors || array(select jsonb_array_elements_text(coalesce(v_old.data -> 'editors', '[]')));
  end loop;
  if v_old_ids is not null then delete from public.notifications where id = any (v_old_ids); end if;

  if p_added is not null then v_places := v_places || p_added; end if;
  if p_removed is not null then
    -- a stop added and removed again since the last read: nothing to tell about it
    v_i := array_position(v_places, p_removed);
    if v_i is not null then v_places := v_places[:v_i - 1] || v_places[v_i + 1:];
    else v_removed := v_removed || p_removed; end if;
  end if;
  v_joined := v_joined || coalesce(p_joined, '{}');
  v_lout := v_lout || coalesce(p_left_out, '{}');
  v_lret := v_lret || coalesce(p_left_return, '{}');
  if not (coalesce(p_actor_name, '') = any (v_editors)) then v_editors := v_editors || coalesce(p_actor_name, ''); end if;

  v_lines := '{}';
  if cardinality(v_places) > 0 then
    v_lines := v_lines || public._frag('ride_edit.stop_added', jsonb_build_object('place', public._and_list(v_places)));
  end if;
  if cardinality(v_removed) > 0 then
    v_lines := v_lines || public._frag('ride_edit.stop_removed', jsonb_build_object('place', public._and_list(v_removed)));
  end if;
  if cardinality(v_joined) > 0 then
    v_lines := v_lines || public._frag('ride_edit.joined', jsonb_build_object('names', array_to_string(v_joined, ', ')));
  end if;
  if cardinality(v_lout) > 0 then
    v_lines := v_lines || public._frag('ride_edit.left_out', jsonb_build_object('names', array_to_string(v_lout, ', ')));
  end if;
  if cardinality(v_lret) > 0 then
    v_lines := v_lines || public._frag('ride_edit.left_return', jsonb_build_object('names', array_to_string(v_lret, ', ')));
  end if;
  if v_times is not null and p_after is not null then
    v_lines := v_lines || public._ride_person_time_lines(v_times, p_after);
  end if;
  if cardinality(v_lines) = 0 then return; end if;

  perform public.enqueue_notification(p_pid, 'ride_edited', v_ride.department_id, v_ride.week_start,
    jsonb_build_object('byName', public._and_list(v_editors),
      'route', coalesce(public.request_route_label(public._ride_stop_base(p_ride_id)), ''),
      'day', public.day_date_label(v_ride.starts_at), 'changes', array_to_string(v_lines, ' · ')),
    jsonb_build_object('ride_id', p_ride_id, 'stop_notice', true, 'places', to_jsonb(v_places), 'removed', to_jsonb(v_removed),
      'joined', to_jsonb(v_joined), 'left_out', to_jsonb(v_lout), 'left_return', to_jsonb(v_lret),
      'times_before', v_times, 'editors', to_jsonb(v_editors)),
    format('ride_stop:%s:%s:%s', p_ride_id, p_pid, clock_timestamp()));
end $$;
revoke all on function public._ride_stop_notify(uuid, uuid, text, jsonb, jsonb, text, text, text[], text[], text[]) from public;

-- add_ride_stop: the notices through the shared helper (unchanged otherwise)
create or replace function public.add_ride_stop(p_ride_id uuid, p_expected_version integer, p_leg public.ride_leg, p_after integer,
  p_place_id uuid default null, p_place_text text default null, p_timing text default 'earlier', p_accept text[] default '{}',
  p_passengers jsonb default null, p_allow_busy boolean default false)
returns jsonb language plpgsql security definer set search_path = public, pg_temp as $$
declare
  v_ride public.rides%rowtype; v_actor uuid := (select auth.uid()); v_res jsonb; v_version int;
  v_actor_name text; v_place text; v_base uuid; v_prev text;
  v_before jsonb; v_after jsonb; v_rp_before uuid[]; v_joined text[]; v_added uuid[];
  v_recipients uuid[]; v_pid uuid; v_lines text[]; v_times jsonb; v_places jsonb; v_joined_all jsonb; v_editors jsonb;
  v_old record; v_old_ids uuid[]; v_route text; v_day text; v_notif uuid; v_where text; v_mine jsonb;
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
  v_before := coalesce(v_res -> 'times_before', '{}'::jsonb);

  select coalesce(array_agg(rp.id), '{}') into v_rp_before from public.ride_passengers rp where rp.ride_id = p_ride_id;
  if p_passengers is not null and jsonb_typeof(p_passengers) = 'array' and jsonb_array_length(p_passengers) > 0 then
    select version into v_version from public.rides where id = p_ride_id;
    v_prev := current_setting('app.ride_stop_notices', true);
    perform set_config('app.ride_stop_notices', 'on', true);
    perform public.add_ride_passengers(p_ride_id, v_version, p_passengers, p_allow_busy);
    perform set_config('app.ride_stop_notices', coalesce(v_prev, ''), true);
  end if;
  select coalesce(array_agg(coalesce(p.full_name, c.full_name, rp.display_name) order by rp.created_at, rp.id) filter (where coalesce(p.full_name, c.full_name, rp.display_name) is not null), '{}'),
         coalesce(array_agg(rp.person_id) filter (where rp.person_id is not null), '{}')
    into v_joined, v_added
    from public.ride_passengers rp left join public.profiles p on p.id = rp.person_id left join public.children c on c.id = rp.child_id
   where rp.ride_id = p_ride_id and not (rp.id = any (v_rp_before));
  v_after := public._ride_person_times(p_ride_id);

  select full_name into v_actor_name from public.profiles where id = v_actor;
  select coalesce(d.name, nullif(trim(p_place_text), '')) into v_place from (select 1) z left join public.destinations d on d.id = p_place_id;
  v_route := public.request_route_label(v_base);
  v_day := public.day_date_label(v_ride.starts_at);

  -- who hears about it: the driver, and the people already on the ride who are concerned
  select coalesce(array_agg(x order by x), '{}') into v_recipients from (
    select v_ride.driver_id as x where v_ride.driver_id is not null
    union
    select k::uuid from jsonb_object_keys(v_before) k
     where cardinality(v_joined) > 0
        or v_after -> k is null
        or cardinality(public._ride_person_time_lines(v_before -> k, v_after -> k)) > 0) y
   where x is distinct from v_actor and not (x = any (v_added));

  foreach v_pid in array v_recipients loop
    perform public._ride_stop_notify(p_ride_id, v_pid, v_actor_name, v_before -> v_pid::text, v_after -> v_pid::text,
      v_place, null, v_joined, '{}', '{}');
  end loop;

  -- U5: each member added at the stop hears where they get off (the way there) or on (the way back)
  foreach v_pid in array v_added loop
    continue when v_pid is not distinct from v_actor;
    v_mine := v_after -> v_pid::text -> p_leg::text;
    v_where := case
      when v_mine is null then ''
      when p_leg = 'out' then public._frag('ride_edit.alight_at', jsonb_build_object('place', coalesce(v_mine ->> 'an', ''),
        'time', public._hhmm((v_mine ->> 'at')::timestamptz)))
      else public._frag('ride_edit.board_at', jsonb_build_object('place', coalesce(v_mine ->> 'bn', ''),
        'time', public._hhmm((v_mine ->> 'bt')::timestamptz))) end;
    perform public.enqueue_notification(v_pid, 'outcome_changed', v_ride.department_id, v_ride.week_start,
      jsonb_build_object('byName', coalesce(v_actor_name, ''), 'route', coalesce(public.ride_notice_route(p_ride_id), v_route, ''),
        'destination', coalesce(public.ride_notice_destination(p_ride_id), ''), 'day', v_day, 'where', v_where),
      jsonb_build_object('variant', case when v_where = '' then 'passenger_added_you' else 'passenger_added_you_at' end, 'ride_id', p_ride_id),
      format('passenger_added_you:%s:%s', p_ride_id, v_pid));
  end loop;

  select version into v_version from public.rides where id = p_ride_id;
  return (v_res - 'times_before' - 'notify_ids' - 'changed_ids') || jsonb_build_object('version', v_version);
end $$;
revoke all on function public.add_ride_stop(uuid, integer, public.ride_leg, integer, uuid, text, text, text[], jsonb, boolean) from public;
grant execute on function public.add_ride_stop(uuid, integer, public.ride_leg, integer, uuid, text, text, text[], jsonb, boolean) to authenticated;

-- does the removal (caller checks the guard / version): the stop, then each rider who got on / off there - kept for
-- that way (from its start / to its end) unless their id is in p_remove (then off that way). Returns the riders, who
-- left which way, the times before / after and who hears about it.
create or replace function public._ride_stop_remove_do(p_ride_id uuid, p_leg public.ride_leg, p_place_id uuid, p_place_text text,
  p_remove text[], p_actor uuid)
returns jsonb language plpgsql security definer set search_path = public, pg_temp as $$
declare
  v_ride public.rides%rowtype; v_base uuid := public._ride_stop_base(p_ride_id); v_stop public.request_stops%rowtype;
  v_text text := nullif(trim(coalesce(p_place_text, '')), ''); v_name text; v_row record;
  v_before jsonb; v_after jsonb; v_off jsonb; v_riders jsonb := '[]'::jsonb; v_keep jsonb := '[]'::jsonb; v_e jsonb; v_id text;
  v_shown jsonb; v_first text; v_last text; v_lout text[] := '{}'; v_lret text[] := '{}';
  v_rp public.ride_passengers%rowtype; v_other boolean; v_pids uuid[] := '{}'; v_pid uuid; v_notify uuid[] := '{}'; v_names text[];
begin
  select * into v_ride from public.rides where id = p_ride_id;
  select * into v_stop from public.request_stops s
   where s.request_id = v_base and s.leg = p_leg
     and ((p_place_id is not null and s.place_id = p_place_id) or (p_place_id is null and v_text is not null and lower(s.place_text) = lower(v_text)))
   order by s."position" limit 1;
  if v_stop.id is null then raise exception 'invalid_ride_stop' using errcode = 'P0001'; end if;
  select coalesce(d.name, v_stop.place_text) into v_name from (select 1) z left join public.destinations d on d.id = v_stop.place_id;

  v_before := public._ride_person_times(p_ride_id);
  if p_actor is not null then v_before := v_before - p_actor::text; end if;

  delete from public.request_stops where id = v_stop.id;
  for v_row in select x.id from public.request_stops x where x.request_id = v_base and x.leg = p_leg and x."position" > v_stop."position"
           order by x."position" loop
    update public.request_stops set "position" = "position" - 1 where id = v_row.id;
  end loop;

  -- who got on / off there (the rows of this place only), and where they ride from / to if kept
  select coalesce(jsonb_agg(e order by (v_e ->> 'position')::int), '[]'::jsonb) into v_shown
    from jsonb_array_elements(public._ride_route_shown(p_ride_id)) e where e ->> 'leg' = p_leg::text;
  v_first := v_shown -> 0 ->> 'name'; v_last := v_shown -> (jsonb_array_length(v_shown) - 1) ->> 'name';
  v_off := public._riders_off_route(v_base);
  for v_e in select x from jsonb_array_elements(v_off) x where x ->> 'leg' = p_leg::text and lower(x ->> 'place') = lower(v_name) loop
    v_id := concat_ws(':', v_e ->> 'src', v_e ->> 'key', v_e ->> 'leg', v_e ->> 'side');
    v_riders := v_riders || jsonb_build_array(v_e || jsonb_build_object('id', v_id,
      'keep_place', case when v_e ->> 'side' = 'on' then v_first else v_last end));
    if v_id = any (coalesce(p_remove, '{}')) then
      if p_leg = 'out' then v_lout := v_lout || (v_e ->> 'name'); else v_lret := v_lret || (v_e ->> 'name'); end if;
      if v_e ->> 'src' = 'rider' then
        update public.request_rider_stops set rides = false, board_place_id = null, board_place_text = null,
               alight_place_id = null, alight_place_text = null
         where request_id = v_base and rider_key = v_e ->> 'key' and leg = p_leg;
        if split_part(v_e ->> 'key', ':', 1) = 'companion' then v_pids := v_pids || split_part(v_e ->> 'key', ':', 2)::uuid; end if;
      else
        select * into v_rp from public.ride_passengers where id = (v_e ->> 'key')::uuid;
        continue when v_rp.id is null;
        if v_rp.person_id is not null then v_pids := v_pids || v_rp.person_id; end if;
        v_other := v_rp.leg = 'both' and exists (select 1 from public.ride_requests rr where rr.ride_id = p_ride_id
                     and ((p_leg = 'out' and rr.covers_return) or (p_leg = 'return' and rr.covers_out)));
        if not v_other then
          delete from public.ride_passengers where id = v_rp.id;
        elsif p_leg = 'out' then
          update public.ride_passengers set leg = 'return',
                 board_place_id = return_board_place_id, board_place_text = return_board_place_text,
                 alight_place_id = return_alight_place_id, alight_place_text = return_alight_place_text,
                 return_board_place_id = null, return_board_place_text = null, return_alight_place_id = null, return_alight_place_text = null
           where id = v_rp.id;
        else
          update public.ride_passengers set leg = 'out',
                 return_board_place_id = null, return_board_place_text = null, return_alight_place_id = null, return_alight_place_text = null
           where id = v_rp.id;
        end if;
      end if;
    else
      v_keep := v_keep || jsonb_build_array(v_e);
      if v_e ->> 'src' = 'rider' and split_part(v_e ->> 'key', ':', 1) = 'companion' then v_pids := v_pids || split_part(v_e ->> 'key', ':', 2)::uuid; end if;
      if v_e ->> 'src' = 'added' then
        select person_id into v_pid from public.ride_passengers where id = (v_e ->> 'key')::uuid;
        if v_pid is not null then v_pids := v_pids || v_pid; end if;
      end if;
    end if;
  end loop;
  if jsonb_array_length(v_keep) > 0 then perform public._clear_riders_off_route(v_base, v_keep); end if;

  -- the hours stay; the row is touched so its version moves with the route
  update public.rides set is_pinned = true, pin_reason = coalesce(pin_reason, 'MEMBER_EDIT') where id = p_ride_id;
  v_after := public._ride_person_times(p_ride_id);

  -- who hears: the driver, the people at the stop, anyone whose own times changed (never the person removing it)
  select coalesce(array_agg(distinct x order by x), '{}') into v_notify from (
    select v_ride.driver_id as x where v_ride.driver_id is not null
    union select unnest(v_pids)
    union select k::uuid from jsonb_object_keys(v_before) k
     where v_after -> k is null or cardinality(public._ride_person_time_lines(v_before -> k, v_after -> k)) > 0) y
   where x is distinct from p_actor;
  select array_agg(coalesce(p.display_name, p.full_name) order by coalesce(p.display_name, p.full_name)) into v_names
    from public.profiles p where p.id = any (v_notify);

  return jsonb_build_object('place', v_name, 'riders', v_riders, 'left_out', to_jsonb(v_lout), 'left_return', to_jsonb(v_lret),
    'times_before', v_before, 'times_after', v_after, 'notify_ids', to_jsonb(v_notify), 'notify', to_jsonb(coalesce(v_names, '{}')));
end $$;
revoke all on function public._ride_stop_remove_do(uuid, public.ride_leg, uuid, text, text[], uuid) from public;

-- what removing a stop would do, nothing saved: who gets on / off there (with where they would ride from / to if
-- kept) and who would be told when everyone is kept
create or replace function public.ride_stop_remove_preview(p_ride_id uuid, p_leg public.ride_leg, p_place_id uuid default null,
  p_place_text text default null)
returns jsonb language plpgsql security definer set search_path = public, pg_temp as $$
declare v_ride public.rides%rowtype; v_res jsonb;
begin
  v_ride := public._ride_stop_guard(p_ride_id);
  if not public.member_of(v_ride.department_id) then raise exception 'not_authorized' using errcode = 'P0001'; end if;
  begin
    v_res := public._ride_stop_remove_do(p_ride_id, p_leg, p_place_id, p_place_text, '{}', (select auth.uid()));
    raise exception '__ride_stop_remove_probe' using errcode = 'P0001';
  exception when others then
    if sqlerrm <> '__ride_stop_remove_probe' then raise; end if;
  end;
  return jsonb_build_object('ok', true, 'version', v_ride.version, 'place', v_res -> 'place',
    'riders', (select coalesce(jsonb_agg(jsonb_build_object('id', r ->> 'id', 'name', r ->> 'name', 'side', r ->> 'side',
                 'leg', r ->> 'leg', 'keep_place', r ->> 'keep_place')), '[]'::jsonb) from jsonb_array_elements(v_res -> 'riders') r),
    'notify', v_res -> 'notify');
end $$;
revoke all on function public.ride_stop_remove_preview(uuid, public.ride_leg, uuid, text) from public;
grant execute on function public.ride_stop_remove_preview(uuid, public.ride_leg, uuid, text) to authenticated;

create or replace function public.remove_ride_stop(p_ride_id uuid, p_expected_version integer, p_leg public.ride_leg,
  p_place_id uuid default null, p_place_text text default null, p_remove text[] default '{}')
returns jsonb language plpgsql security definer set search_path = public, pg_temp as $$
declare
  v_ride public.rides%rowtype; v_actor uuid := (select auth.uid()); v_res jsonb; v_pid uuid; v_actor_name text; v_version int;
begin
  v_ride := public._ride_stop_guard(p_ride_id);
  if not public.member_of(v_ride.department_id) then raise exception 'not_authorized' using errcode = 'P0001'; end if;
  perform 1 from public.rides where id = p_ride_id for update;
  select * into v_ride from public.rides where id = p_ride_id;
  if p_expected_version is null or v_ride.version <> p_expected_version then perform public.raise_stale_version(); end if;
  perform set_config('app.audit_reason', 'remove_ride_stop', true);
  v_res := public._ride_stop_remove_do(p_ride_id, p_leg, p_place_id, p_place_text, p_remove, v_actor);
  select full_name into v_actor_name from public.profiles where id = v_actor;
  for v_pid in select (x #>> '{}')::uuid from jsonb_array_elements(v_res -> 'notify_ids') x loop
    perform public._ride_stop_notify(p_ride_id, v_pid, v_actor_name, v_res -> 'times_before' -> v_pid::text,
      v_res -> 'times_after' -> v_pid::text, null, v_res ->> 'place', '{}',
      array(select jsonb_array_elements_text(v_res -> 'left_out')), array(select jsonb_array_elements_text(v_res -> 'left_return')));
  end loop;
  select version into v_version from public.rides where id = p_ride_id;
  return jsonb_build_object('ok', true, 'version', v_version, 'place', v_res -> 'place', 'notify', v_res -> 'notify');
end $$;
revoke all on function public.remove_ride_stop(uuid, integer, public.ride_leg, uuid, text, text[]) from public;
grant execute on function public.remove_ride_stop(uuid, integer, public.ride_leg, uuid, text, text[]) to authenticated;
