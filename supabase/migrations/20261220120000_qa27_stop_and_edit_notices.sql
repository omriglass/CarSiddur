-- QA run 27 (2026-12-20, owner chose B1-B5 and B7; docs/TODO.md "QA run 27 findings"):
--  B1  an edit by someone else (the Sadran, another member) that releases a booked request and places it again no longer
--      tells the people still on it "your request was cancelled with it": the release's `ride_cancelled` notices are
--      taken back (inbox and held) for everyone on the request's new ride; the riders hear the change as `ride_edited`
--      when the save is not the request form's own; the requester edited by a Sadran gets the one "updated your
--      request" notice (with the new car when it changed) instead of three.
--  B2  a stop added/removed on a day that is not published yet tells nobody but the Sadranim (`ride_edited` with a
--      ride is an outcome notice for that rule).
--  B3  each person's times before and after a stop are both counted with rush hour (they were free-flow before
--      whenever the route had no place in the middle).
--  B5  a person whose own get-off / get-on place changed is told the new place and the old one, never a time at one
--      place compared with a time at another; an unread notice merged into a new one drops stops no longer true.
--  B7  people joining at a stop are announced only to the riders of that leg.

insert into public.text_fragments (key, body) values
  ('ride_edit.alight_moved', 'ירידה ב{{place}} ~{{time}} (במקום ב{{oldPlace}} ~{{old}})'),
  ('ride_edit.board_moved', 'עלייה ב{{place}} ~{{time}} (במקום ב{{oldPlace}} ~{{old}})')
on conflict (key) do update set body = excluded.body, updated_at = now();

update public.notification_templates
   set body = '{{byName}} עדכן/ה את הבקשה שלך ליום {{day}}: {{route}} {{timeRange}}.{{carLine}}',
       default_body = '{{byName}} עדכן/ה את הבקשה שלך ליום {{day}}: {{route}} {{timeRange}}.{{carLine}}'
 where event = 'request_changed' and variant = 'by_sadran'
   and body = '{{byName}} עדכן/ה את הבקשה שלך ליום {{day}}: {{route}} {{timeRange}}.';


CREATE OR REPLACE FUNCTION "public"."_notice_is_unpublished_outcome"("_event" "public"."notification_event", "_data" "jsonb", "_recipient" "uuid", "_department_id" "uuid", "_week_start" "date", "_caller_days" "text") RETURNS boolean
    LANGUAGE "plpgsql" STABLE SECURITY DEFINER
    SET "search_path" TO 'public', 'pg_temp'
    AS $$
declare
  v_variant text := nullif(_data ->> 'variant', '');
  v_ride_id uuid := nullif(_data ->> 'ride_id', '')::uuid;
  v_request_id uuid := nullif(_data ->> 'request_id', '')::uuid;
  v_at timestamptz;
begin
  if _event not in ('outcome_changed', 'ride_edited') or _department_id is null or _week_start is null then return false; end if;
  -- QA run 27 B2: a ride's own change notice (a stop added or removed) about a day members cannot see yet is held back
  -- like any outcome; `ride_edited` about a request (the request form's notice) is about the request and still goes out.
  if _event = 'ride_edited' then
    if v_ride_id is null then return false; end if;
  elsif v_variant is null then
    -- the publish-time diff carries its own `days`; any other null-variant outcome is a ride-level notice
    if _caller_days is not null or v_ride_id is null then return false; end if;
  elsif v_variant not in (
    'merged', 'merged_no_driver', 'merged_split', 'joined_ride', 'placed_by_sadran', 'driver_assigned',
    'driver_assigned_passenger', 'driver_cancelled', 'driver_cancelled_plain', 'driver_changed_passenger',
    'driver_replaced_you', 'driver_unassigned', 'car_changed', 'time_changed', 'edit_applied', 'edit_waitlisted',
    'alternative_applied', 'own_car_placed', 'passenger_added_you', 'passenger_joined', 'passenger_left', 'passenger_left_many',
    'passenger_removed_request', 'passenger_removed_you', 'companion_split', 'passengers_added', 'passengers_removed',
    'reservation_added', 'ride_cancelled', 'unassigned_by_sadran', 'child_removed', 'join_ride_cancelled', 'join_asked',
    'rider_place_off_route', 'host_route_off', 'companion_removed'
  ) then
    return false;
  end if;
  if _recipient is not null and exists (select 1 from public.sadranim_of(_department_id, _week_start) s where s = _recipient) then
    return false;
  end if;
  -- R14B5: a member who accepted an offer in the app is told what it did, published day or not: the answer was
  -- theirs, so the result is not planning news to hide. (The accepted party row is set before the proposal is applied.)
  if v_request_id is not null and _recipient is not null and exists (
       select 1 from public.proposals p join public.proposal_parties pp on pp.proposal_id = p.id
       where p.request_id = v_request_id and p.status = 'applied' and p.applied_at = now()
         and pp.profile_id = _recipient and pp.response = 'accepted' and pp.responded_via in ('token', 'session')) then
    return false;
  end if;
  if v_ride_id is not null then select r.starts_at into v_at from public.rides r where r.id = v_ride_id; end if;
  if v_at is null and v_request_id is not null then
    select coalesce(q.depart_at, q.return_at) into v_at from public.requests q where q.id = v_request_id;
  end if;
  if v_at is null then return false; end if;
  return not public.is_day_public(_department_id, _week_start, (v_at at time zone 'Asia/Jerusalem')::date);
end $$;




CREATE OR REPLACE FUNCTION "public"."_route_eta_retimed"("p_route" "jsonb", "p_win" "jsonb", "p_margin" integer, "p_stop" integer, "p_direct" boolean) RETURNS "jsonb"
    LANGUAGE "plpgsql" IMMUTABLE
    SET "search_path" TO 'public', 'pg_temp'
    AS $_$
declare
  v_out jsonb[] := '{}'; v_ret jsonb[] := '{}'; e jsonb;
  n int; k int; v_t bigint; v_prev bigint; v_cur bigint; v_hop bigint; v_stay bigint; v_dep bigint; v_arr bigint;
  v_res jsonb := '[]'::jsonb;
  ws numeric[]; we numeric[]; wp numeric[]; v_f numeric := 1;
begin
  if p_route is null or jsonb_array_length(p_route) = 0 then return p_route; end if;
  if coalesce(p_margin, 0) = 0 and (p_win is null or jsonb_array_length(p_win) = 0) then return p_route; end if;
  -- only a route with places in the middle (the stops view, routeHasIntermediates): a plain A -> B ride shows no
  -- hour between its car times, and a time hold / car move (no request behind it) is not a drive
  -- QA run 27 B3: `p_direct` retimes a plain A -> B ride too (only to compare a person's times before and after a stop)
  if not coalesce(p_direct, false)
     and not jsonb_path_exists(p_route, '$[*] ? (@.kind == "stop" || @.kind == "board" || @.kind == "alight")') then return p_route; end if;
  select a.ws, a.we, a.wp into ws, we, wp from public._drive_win_arrays(p_win) a;
  v_f := (100 + coalesce(p_margin, 0)) / 100.0;
  for e in select value from jsonb_array_elements(p_route) order by value ->> 'leg', (value ->> 'position')::int loop
    if e ->> 'eta' is null then return p_route; end if;
    if e ->> 'leg' = 'out' then v_out := v_out || e; else v_ret := v_ret || e; end if;
  end loop;

  -- out: forwards; between two places the plain gap is the stop at the earlier one (not the first) + the drive
  n := coalesce(array_length(v_out, 1), 0);
  if n > 0 then
    v_t := floor(extract(epoch from (v_out[1] ->> 'eta')::timestamptz) / 60)::bigint;
    v_prev := v_t;
    v_res := v_res || v_out[1];
    for k in 2 .. n loop
      v_cur := floor(extract(epoch from (v_out[k] ->> 'eta')::timestamptz) / 60)::bigint;
      v_stay := case when k > 2 then p_stop else 0 end;
      v_hop := greatest(v_cur - v_prev - v_stay, 0);
      v_dep := v_t + v_stay;
      v_t := v_dep + public._drive_mins_from_arr(v_dep, v_hop, ws, we, wp, v_f);
      v_res := v_res || jsonb_set(v_out[k], '{eta}', to_jsonb(to_timestamp(v_t * 60)));
      v_prev := v_cur;
    end loop;
  end if;

  -- back: backwards from the end; the plain gap is the drive + the stop at the later place (not the last)
  n := coalesce(array_length(v_ret, 1), 0);
  if n > 0 then
    v_t := floor(extract(epoch from (v_ret[n] ->> 'eta')::timestamptz) / 60)::bigint;
    v_prev := v_t;
    for k in reverse n - 1 .. 1 loop
      v_cur := floor(extract(epoch from (v_ret[k] ->> 'eta')::timestamptz) / 60)::bigint;
      v_stay := case when k + 1 < n then p_stop else 0 end;
      v_hop := greatest(v_prev - v_cur - v_stay, 0);
      v_arr := v_t - v_stay;
      v_t := v_arr - public._drive_mins_until_arr(v_arr, v_hop, ws, we, wp, v_f);
      v_ret[k] := jsonb_set(v_ret[k], '{eta}', to_jsonb(to_timestamp(v_t * 60)));
      v_prev := v_cur;
    end loop;
    for k in 1 .. n loop v_res := v_res || v_ret[k]; end loop;
  end if;
  return v_res;
end;
$_$;

revoke all on function public._route_eta_retimed(jsonb, jsonb, integer, integer, boolean) from public, anon, authenticated;

create or replace function public._route_eta_retimed(p_route jsonb, p_win jsonb, p_margin integer, p_stop integer)
returns jsonb
language sql immutable
set search_path = public, pg_temp
as $$
  select public._route_eta_retimed(p_route, p_win, p_margin, p_stop, false);
$$;

-- QA run 27 B3: the ride's route with every place's time counted with rush hour and the margin, middle place or not
-- (the shown route skips that for a direct ride; comparing the two made a stop look 20 minutes longer in the morning).
create or replace function public._ride_route_rush(p_ride_id uuid)
returns jsonb
language sql stable security definer
set search_path = public, pg_temp
as $$
  select public._route_eta_retimed(
      coalesce((select jsonb_agg(jsonb_build_object('leg', r.leg, 'position', r."position", 'place_id', r.place_id,
          'place_text', r.place_text, 'name', coalesce(d.name, r.place_text), 'request_id', r.request_id, 'kind', r.kind, 'eta', r.eta)
          order by r.leg::text, r."position")
        from public._ride_route(p_ride_id) r left join public.destinations d on d.id = r.place_id), '[]'::jsonb),
      public._drive_windows(x.department_id, (x.starts_at at time zone 'Asia/Jerusalem')::date, (x.ends_at at time zone 'Asia/Jerusalem')::date),
      coalesce(ds.travel_margin_percent, 0), coalesce(ds.stop_minutes, 5), true)
  from public.rides x left join public.department_settings ds on ds.department_id = x.department_id where x.id = p_ride_id;
$$;
revoke all on function public._ride_route_rush(uuid) from public, anon, authenticated;


CREATE OR REPLACE FUNCTION "public"."_ride_person_times"("p_ride_id" "uuid") RETURNS "jsonb"
    LANGUAGE "plpgsql" STABLE SECURITY DEFINER
    SET "search_path" TO 'public', 'pg_temp'
    AS $$
declare
  v_ride public.rides%rowtype; v_shown jsonb; v_pts jsonb; v_leg public.ride_leg; v_n int; v_r jsonb;
  v_b int; v_a int; v_pids uuid[]; v_pid uuid; v_cur jsonb; v_out jsonb := '{}'::jsonb; v_key text; v_req uuid;
begin
  select * into v_ride from public.rides where id = p_ride_id;
  if v_ride.id is null or v_ride.status = 'cancelled' then return '{}'::jsonb; end if;
  v_shown := public._ride_route_rush(p_ride_id);   -- QA run 27 B3: before and after on the same clock
  foreach v_leg in array array['out', 'return']::public.ride_leg[] loop
    select coalesce(jsonb_agg(e order by (e ->> 'position')::int), '[]'::jsonb) into v_pts
      from jsonb_array_elements(v_shown) e where e ->> 'leg' = v_leg::text;
    v_n := jsonb_array_length(v_pts);
    continue when v_n < 2;
    -- the driver drives the whole leg
    if v_ride.driver_id is not null then
      v_out := jsonb_set(v_out, array[v_ride.driver_id::text], coalesce(v_out -> v_ride.driver_id::text, '{}'::jsonb)
        || jsonb_build_object(v_leg::text, jsonb_build_object('b', 0, 'a', v_n - 1)));
    end if;
    for v_r in select x from jsonb_array_elements(public._ride_leg_riders(p_ride_id, v_leg, true) -> 'riders') x loop
      continue when coalesce((v_r ->> 'absent')::boolean, false);
      v_key := v_r ->> 'key';
      v_b := coalesce((v_r ->> 'board')::int, 0); v_a := coalesce((v_r ->> 'alight')::int, v_n - 1);
      v_pids := '{}';
      if v_key like 'req:%' then
        v_req := substr(v_key, 5)::uuid;
        -- the requester and the companions riding with the request (no row of their own on this leg)
        select array_agg(x.pid) into v_pids from (
          select q.requester_id as pid from public.requests q where q.id = v_req
          union
          select rc.profile_id from public.request_companions rc where rc.request_id = v_req
             and not exists (select 1 from public.request_rider_stops s where s.request_id = v_req and s.leg = v_leg
                              and s.rider_key = 'companion:' || rc.profile_id)) x;
      elsif v_key like 'comp:%' then
        v_pids := array[split_part(v_key, ':', 3)::uuid];
      elsif v_key like 'added:%' then
        select array_agg(rp.person_id) into v_pids from public.ride_passengers rp
         where rp.id = substr(v_key, 7)::uuid and rp.person_id is not null;
      end if;
      foreach v_pid in array coalesce(v_pids, '{}') loop
        v_cur := v_out -> v_pid::text -> v_leg::text;
        if v_cur is not null then
          v_b := least(v_b, (v_cur ->> 'b')::int); v_a := greatest(v_a, (v_cur ->> 'a')::int);
        end if;
        v_out := jsonb_set(v_out, array[v_pid::text], coalesce(v_out -> v_pid::text, '{}'::jsonb)
          || jsonb_build_object(v_leg::text, jsonb_build_object('b', v_b, 'a', v_a)));
      end loop;
    end loop;
    -- names and times of each person's own places on this leg
    for v_key in select k from jsonb_object_keys(v_out) k loop
      v_cur := v_out -> v_key -> v_leg::text;
      continue when v_cur is null or v_cur ? 'bt';
      v_b := (v_cur ->> 'b')::int; v_a := (v_cur ->> 'a')::int;
      v_out := jsonb_set(v_out, array[v_key, v_leg::text], v_cur || jsonb_build_object(
        'bn', v_pts -> v_b ->> 'name', 'bt', v_pts -> v_b ->> 'eta', 'an', v_pts -> v_a ->> 'name', 'at', v_pts -> v_a ->> 'eta'));
    end loop;
  end loop;
  return v_out;
end $$;




CREATE OR REPLACE FUNCTION "public"."_ride_person_time_lines"("p_before" "jsonb", "p_after" "jsonb") RETURNS "text"[]
    LANGUAGE "plpgsql" STABLE SECURITY DEFINER
    SET "search_path" TO 'public', 'pg_temp'
    AS $$
declare v_leg text; v_b jsonb; v_a jsonb; v_lines text[] := '{}';
begin
  foreach v_leg in array array['out', 'return'] loop
    v_b := p_before -> v_leg; v_a := p_after -> v_leg;
    continue when v_b is null or v_a is null;
    -- QA run 27 B5: a get-on place that changed is told as the new place and the old one, never one place's time
    -- against another's
    if (v_b ->> 'bn') is distinct from (v_a ->> 'bn') then
      v_lines := v_lines || public._frag('ride_edit.board_moved', jsonb_build_object('place', coalesce(v_a ->> 'bn', ''),
        'time', public._hhmm((v_a ->> 'bt')::timestamptz), 'oldPlace', coalesce(v_b ->> 'bn', ''), 'old', public._hhmm((v_b ->> 'bt')::timestamptz)));
    elsif date_trunc('minute', (v_b ->> 'bt')::timestamptz) is distinct from date_trunc('minute', (v_a ->> 'bt')::timestamptz) then
      v_lines := v_lines || public._frag('ride_edit.pickup_time', jsonb_build_object('place', coalesce(v_a ->> 'bn', ''),
        'new', public._hhmm((v_a ->> 'bt')::timestamptz), 'old', public._hhmm((v_b ->> 'bt')::timestamptz)));
    end if;
    if (v_b ->> 'an') is distinct from (v_a ->> 'an') then
      v_lines := v_lines || public._frag('ride_edit.alight_moved', jsonb_build_object('place', coalesce(v_a ->> 'an', ''),
        'time', public._hhmm((v_a ->> 'at')::timestamptz), 'oldPlace', coalesce(v_b ->> 'an', ''), 'old', public._hhmm((v_b ->> 'at')::timestamptz)));
    elsif date_trunc('minute', (v_b ->> 'at')::timestamptz) is distinct from date_trunc('minute', (v_a ->> 'at')::timestamptz) then
      v_lines := v_lines || public._frag('ride_edit.arrive_time', jsonb_build_object('place', coalesce(v_a ->> 'an', ''),
        'new', public._hhmm((v_a ->> 'at')::timestamptz), 'old', public._hhmm((v_b ->> 'at')::timestamptz)));
    end if;
  end loop;
  return v_lines;
end $$;




CREATE OR REPLACE FUNCTION "public"."_ride_stop_notify"("p_ride_id" "uuid", "p_pid" "uuid", "p_actor_name" "text", "p_before" "jsonb", "p_after" "jsonb", "p_added" "text", "p_removed" "text", "p_joined" "text"[], "p_left_out" "text"[], "p_left_return" "text"[]) RETURNS "void"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public', 'pg_temp'
    AS $$
declare
  v_ride public.rides%rowtype; v_old record; v_old_ids uuid[]; v_times jsonb := p_before;
  v_places text[] := '{}'; v_removed text[] := '{}'; v_joined text[] := '{}'; v_lout text[] := '{}'; v_lret text[] := '{}';
  v_editors text[] := '{}'; v_lines text[]; v_x text; v_i int; v_on_route text[];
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

  if p_removed is not null then
    -- a stop added and removed again since the last read: nothing to tell about it
    v_i := array_position(v_places, p_removed);
    if v_i is not null then v_places := v_places[:v_i - 1] || v_places[v_i + 1:];
    else v_x := p_removed; end if;
  end if;
  -- QA run 27 B5: what the unread notice said is kept only while still true (a stop it added is still on the route, one
  -- it removed is not back); this call's own stop is added as it is
  if v_old_ids is not null then
    v_on_route := array(select e ->> 'name' from jsonb_array_elements(public._ride_route_shown(p_ride_id)) e
                         where e ->> 'kind' = 'stop' and e ->> 'name' is not null);
    v_places := array(select x from unnest(v_places) with ordinality u(x, o) where x = any (v_on_route) order by o);
    v_removed := array(select x from unnest(v_removed) with ordinality u(x, o) where not (x = any (v_on_route)) order by o);
  end if;
  if p_added is not null then v_places := v_places || p_added; end if;
  if v_x is not null then v_removed := v_removed || v_x; end if;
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




CREATE OR REPLACE FUNCTION "public"."add_ride_stop"("p_ride_id" "uuid", "p_expected_version" integer, "p_leg" "public"."ride_leg", "p_after" integer, "p_place_id" "uuid" DEFAULT NULL::"uuid", "p_place_text" "text" DEFAULT NULL::"text", "p_timing" "text" DEFAULT 'earlier'::"text", "p_accept" "text"[] DEFAULT '{}'::"text"[], "p_passengers" "jsonb" DEFAULT NULL::"jsonb", "p_allow_busy" boolean DEFAULT false) RETURNS "jsonb"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public', 'pg_temp'
    AS $$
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
     -- QA run 27 B7: people joining are news to the riders of that leg only
     where (cardinality(v_joined) > 0 and v_before -> k ? p_leg::text)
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




CREATE OR REPLACE FUNCTION "public"."_notify_ride_edited"("p_request" "uuid", "p_before" "jsonb", "p_skip" "uuid"[]) RETURNS "void"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public', 'pg_temp'
    AS $$
declare
  v_actor uuid := (select auth.uid());
  q public.requests%rowtype;
  v_after jsonb;
  v_to uuid;
  v_old record;
  v_old_ids uuid[];
  v_base jsonb;
  v_editors jsonb;
  v_lines text[];
  v_notif uuid;
  v_actor_name text;
begin
  select * into q from public.requests where id = p_request;
  if q.id is null or v_actor is null or p_before is null then return; end if;
  v_after := public._ride_edit_snapshot(p_request);
  -- a call of the same save that changed nothing a rider sees (e.g. the repeat-weekly template) re-sends nothing
  if v_after = p_before then return; end if;
  select full_name into v_actor_name from public.profiles where id = v_actor;
  for v_to in
    select distinct x::uuid from jsonb_array_elements_text(coalesce(p_before -> 'recipients', '[]') || coalesce(v_after -> 'recipients', '[]')) x
    where x::uuid <> v_actor and not (x::uuid = any (coalesce(p_skip, '{}')))   -- QA run 27 B1: told otherwise
  loop
    -- the form saves companions and children in parallel: one merge at a time per rider and request
    perform pg_advisory_xact_lock(hashtextextended(format('ride_edited:%s:%s', p_request, v_to), 0));
    v_base := p_before; v_editors := '[]'::jsonb; v_old_ids := null;
    for v_old in
      select n.id, n.data from public.notifications n
      where n.recipient_id = v_to and n.event = 'ride_edited' and n.read_at is null and n.data ->> 'request_id' = p_request::text
      order by n.created_at, n.id
    loop
      if v_old_ids is null and v_old.data ? 'before' then v_base := v_old.data -> 'before'; end if;
      v_old_ids := array_append(v_old_ids, v_old.id);
      v_editors := v_editors || coalesce(v_old.data -> 'editors', '[]'::jsonb);
    end loop;
    v_editors := v_editors || to_jsonb(array[coalesce(v_actor_name, '')]);
    select coalesce(jsonb_agg(nm order by o), '[]'::jsonb) into v_editors
    from (select nm, min(o) as o from jsonb_array_elements_text(v_editors) with ordinality u(nm, o) group by nm) x;
    if v_old_ids is not null then
      delete from public.notifications where id = any(v_old_ids);   -- their outbox rows go with them (cascade)
    end if;
    v_lines := public._ride_edit_lines(v_base, v_after);
    continue when coalesce(cardinality(v_lines), 0) = 0;   -- edited back to what the rider last saw
    v_notif := public.enqueue_notification(v_to, 'ride_edited', q.department_id, q.week_start,
      jsonb_build_object(
        'byName', public._and_list(array(select jsonb_array_elements_text(v_editors))),
        'route', coalesce(v_after ->> 'route', ''),
        'day', public.day_date_label(coalesce(q.depart_at, q.return_at)),
        'changes', array_to_string(v_lines, ' · ')),
      jsonb_build_object('request_id', p_request, 'before', v_base, 'editors', v_editors)
        -- a rider taken off the request no longer sees it: their link is the week's siddur
        || case when v_after -> 'recipients' ? v_to::text then '{}'::jsonb
                else jsonb_build_object('url', format('/siddur/%s/%s', q.department_id, q.week_start)) end,
      format('ride_edited:%s:%s:%s', p_request, v_to, clock_timestamp()));
    if v_notif is not null then
      if coalesce((select p.push_on_ride_edits from public.profiles p where p.id = v_to), true) then
        update public.push_outbox set payload = payload || jsonb_build_object('tag', format('replace:ride_edited:%s', p_request))
        where notification_id = v_notif;
      else
        delete from public.push_outbox where notification_id = v_notif;   -- (e) inbox only
      end if;
    end if;
  end loop;
end $$;




revoke all on function public._notify_ride_edited(uuid, jsonb, uuid[]) from public, anon, authenticated;

create or replace function public._notify_ride_edited(p_request uuid, p_before jsonb)
returns void
language plpgsql security definer
set search_path = public, pg_temp
as $$
begin
  perform public._notify_ride_edited(p_request, p_before, '{}'::uuid[]);
end $$;


CREATE OR REPLACE FUNCTION "public"."_notify_request_edited_by_manager"("p_request" "uuid", "p_actor" "uuid", "p_car_line" "text") RETURNS boolean
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public', 'pg_temp'
    AS $$
declare
  q public.requests%rowtype;
  v_name text;
  v_to uuid;
  v_sent boolean := false;
begin
  select * into q from public.requests where id = p_request;
  if not found or p_actor is null
     or p_actor is not distinct from q.requester_id
     or p_actor is not distinct from q.filed_by
     or not public.can_manage_week(q.department_id, q.week_start) then
    return false;
  end if;
  select full_name into v_name from public.profiles where id = p_actor;
  for v_to in
    select distinct x from unnest(array[q.requester_id, q.filed_by]) x where x is not null and x <> p_actor
  loop
    perform public.enqueue_notification(v_to, 'request_changed', q.department_id, q.week_start,
      jsonb_build_object('byName', coalesce(v_name, ''), 'carLine', coalesce(p_car_line, '')),
      jsonb_build_object('request_id', q.id, 'variant', 'by_sadran'),
      format('request_changed_by_sadran:%s:%s:%s', q.id, v_to, now()));
    v_sent := true;
  end loop;
  return v_sent;
end;
$$;




revoke all on function public._notify_request_edited_by_manager(uuid, uuid, text) from public, anon, authenticated;

create or replace function public._notify_request_edited_by_manager(p_request uuid, p_actor uuid)
returns void
language plpgsql security definer
set search_path = public, pg_temp
as $$
begin
  perform public._notify_request_edited_by_manager(p_request, p_actor, '');
end $$;


CREATE OR REPLACE FUNCTION "public"."submit_request"("payload" "jsonb") RETURNS "jsonb"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public', 'pg_temp'
    AS $$
declare
  v_actor uuid := (select auth.uid());
  v_request_id uuid := nullif(payload ->> 'request_id', '')::uuid;
  v_requester_id uuid := coalesce(nullif(payload ->> 'requester_id', '')::uuid, v_actor);
  v_department_id uuid := (payload ->> 'department_id')::uuid;
  v_week_start date := (payload ->> 'week_start')::date;
  v_trip_shape public.trip_shape := coalesce((payload ->> 'trip_shape')::public.trip_shape, 'round_trip');
  v_depart_at timestamptz := nullif(payload ->> 'depart_at', '')::timestamptz;
  v_return_at timestamptz := nullif(payload ->> 'return_at', '')::timestamptz;
  v_one_way_mode public.leg_car_mode := nullif(payload ->> 'one_way_car_mode', '')::public.leg_car_mode;
  v_needs_car boolean := coalesce((payload ->> 'needs_car_at_destination')::boolean, true);
  v_preferred_car_id uuid := nullif(payload ->> 'preferred_car_id', '')::uuid;
  v_origin_id uuid := nullif(payload ->> 'origin_id', '')::uuid;
  v_origin_text text := nullif(payload ->> 'origin_text', '');
  v_trip_type_in text := nullif(payload ->> 'trip_type', '');
  v_trip_type public.trip_type;
  v_week record;
  v_existing record;
  v_can_manage boolean;
  v_is_late boolean;
  v_status public.request_status;
  v_warnings jsonb := '[]'::jsonb;
  v_join_ride_id uuid := nullif(payload ->> 'join_ride_id', '')::uuid;
  v_join_car_type public.car_type;
  v_ask_small boolean; v_allow_small boolean; v_small_car uuid; v_waived_here boolean := false; v_join_car uuid;
  v_join_owner uuid;
  v_auto_result jsonb;
  v_companion_ids uuid[];
  v_series_id uuid := nullif(payload ->> 'series_id', '')::uuid;
  v_series_index smallint := nullif(payload ->> 'series_index', '')::smallint;
  v_series_count smallint := nullif(payload ->> 'series_count', '')::smallint;
  v_eligible_driver uuid;
  v_kept timestamptz; v_prev_return timestamptz; v_prev_kept timestamptz;
  v_own_overlap boolean := false;
  -- Owner 2026-10-11: the requester answered "keep both" to the form's overlap warning (`overlap_confirmed`).
  v_overlap_confirmed boolean := coalesce((payload ->> 'overlap_confirmed')::boolean, false);
  v_overlap_unasked boolean := false;
  -- REQ §13.126 g: "הרכב זמין לשימוש ביעד" — a member-driven round trip whose car waits at the destination.
  v_keep_car boolean := coalesce((payload ->> 'keep_car_at_destination')::boolean, false);
  v_keep_car_id uuid;
  v_published_edit boolean := false; v_old_edit_car uuid; v_edit_ride uuid; v_edit_prev_sys text;
  v_rider_snap jsonb; v_by_sadran_deferred boolean := false; v_by_sadran_sent boolean := false; v_keep uuid[];
  v_needs_driver boolean;
  v_confirm boolean := coalesce((payload ->> 'confirm_release')::boolean, false);
  v_booking jsonb;
  v_probe jsonb;
  v_carry_from uuid;   -- REQ §13.205: the driver's ride whose added passengers go along to the new one
  v_carry_to uuid;
  v_carry_failed boolean := false;
  v_probe_away jsonb; v_away_car uuid;
  v_overlaps jsonb := '[]'::jsonb;
  v_probe_only boolean := coalesce((payload ->> 'probe_only')::boolean, false);
  v_late_variant text;
  v_depart_anchor public.time_anchor := 'leave'; v_arrive_by timestamptz;
  v_return_anchor public.time_anchor := 'arrive'; v_leave_dest_at timestamptz;
  v_anchors_explicit boolean := false;
  v_locked boolean := false;
  v_fallback public.request_fallback := 'none';
  v_is_edit boolean := nullif(payload ->> 'request_id', '') is not null;
  v_prev_fallback public.request_fallback := 'none'; v_prev_depart timestamptz; v_companion uuid;
  v_unchanged boolean := false; v_neutral boolean := false;
  -- REQ §13.127: filed for someone else; a member doing so follows the member's own flow (the requester's).
  v_on_behalf boolean;
  v_member_flow boolean;
  -- REQ §13.135 (c): a private car chosen in the form (the car's owner is the filer, the requester or who filed it).
  v_own_car uuid; v_own_turnaround int; v_own_by text; v_own_end timestamptz;
  v_hold_group uuid;
  -- REQ §13.169 (b): an edit may move the request to another rider (who drives); (c) a save from the request form.
  v_requester_changed boolean := false;
  v_form_notice boolean := public._ride_edit_notice_applies();
  v_host_guests jsonb := '[]'::jsonb;
  v_guest_return_at timestamptz;
  v_guest_stays boolean := false;   -- R20B8: a guest's new hours still fit the ride they ride in
  v_off_route jsonb;   -- REQ item 248: people whose place is no longer on the route
  v_host_resize jsonb;   -- R22B7: the published ride this request drives, resized in place to the new hours
  v_host_keeps boolean;   -- R20 Q2 redo: the probe of a host's edit, whether the host stays on the car   -- R20 Q2: the guests riding on the draft ride this request hosts
begin
  -- REQ §13.190: the browser asks before a short turnaround (`short_turnaround_ask`: try_auto_approve names the car's
  -- next ride instead of waitlisting) and retries with `allow_short_turnaround` once the member said yes.
  if coalesce((payload ->> 'allow_short_turnaround')::boolean, false) then
    perform set_config('app.short_turnaround', 'allow', true);
  elsif coalesce((payload ->> 'short_turnaround_ask')::boolean, false) then
    perform set_config('app.short_turnaround', 'offer', true);
  end if;
  -- PR3 (owner 2026-11-15): `short_turnaround_before_ask` — the browser can also ask about the ride before
  -- ("סיכמת עם X שנוסע/ת לפניך?"); `car_change_ask` — an edit whose booked car is taken at the new hours asks
  -- (needs_confirmation 'car_taken_choice') instead of moving to another car, until `allow_other_car` says so.
  perform set_config('app.short_turnaround_before',
    case when coalesce((payload ->> 'short_turnaround_before_ask')::boolean, false) then 'offer' else '' end, true);
  perform set_config('app.edit_other_car',
    case when coalesce((payload ->> 'car_change_ask')::boolean, false)
              and not coalesce((payload ->> 'allow_other_car')::boolean, false) then 'ask' else '' end, true);
  -- REQ §13.127: an edit without `requester_id` keeps the stored requester (the editor may be anyone related).
  if v_request_id is not null and nullif(payload ->> 'requester_id', '') is null then
    select requester_id into v_requester_id from public.requests where id = v_request_id;
    v_requester_id := coalesce(v_requester_id, v_actor);
  end if;
  -- REQ §13.127: any approved member of the department may file for another member of it (checked below);
  -- before, only a Sadran could.
  v_can_manage := public.can_manage_week(v_department_id, v_week_start);
  v_on_behalf := v_actor is not null and v_requester_id <> v_actor;
  -- null (not false) for a session without a user, exactly like the `v_requester_id = v_actor` it replaces.
  v_member_flow := v_requester_id = v_actor or (v_on_behalf and not v_can_manage);
  -- REQ §13.135 (c): a private car is a preference only for its owner's requests (the owner files it, is the requester,
  -- or filed the request being edited); anyone else's private car (e.g. a grid tap on its column) is dropped, not refused.
  if v_preferred_car_id is not null and exists (
       select 1 from public.cars c where c.id = v_preferred_car_id and c.type = 'temporary'
         and not public.may_use_private_car(c.id, v_actor, v_week_start) and not public.may_use_private_car(c.id, v_requester_id, v_week_start)
         and (v_request_id is null or not public.may_use_private_car(c.id, (select q.filed_by from public.requests q where q.id = v_request_id), v_week_start))) then
    v_preferred_car_id := null;
  end if;

  select * into v_week from public.weeks where department_id = v_department_id and week_start = v_week_start;
  if v_week is null then
    raise exception 'week_not_open' using errcode = 'P0001';
  end if;
  -- REQ §13.77: a week that only exists as `upcoming` (materialized early for a series leg)
  -- is not open for an ordinary new request; series legs (series_id set) are exactly what
  -- put it there and are accepted.
  if v_week.phase = 'upcoming' and v_series_id is null then
    raise exception 'week_not_open' using errcode = 'P0001';
  end if;

  if not public.is_approved() or not public.member_of(v_department_id) and not v_can_manage then raise exception 'not_authorized'; end if;
  if v_week.phase = 'archived' then raise exception 'week_archived'; end if;
  -- UP1 (owner 2026-12-01): a published week opened for requests again (a closing time ahead, set_week_close_at) takes
  -- member requests on the days not published yet as an open week does - they stay `submitted` for the Sadran, and a
  -- request there is edited by the open-week rules. Published days keep their own rules (a request touching one, before
  -- or after the edit, goes the published way).
  if v_week.phase in ('published', 'live') and not v_can_manage and cardinality(v_week.published_days) > 0
     and now() >= v_week.open_at and now() < v_week.close_at
     and coalesce(v_depart_at, v_return_at) is not null
     and not exists (select 1 from unnest(array[v_depart_at, v_return_at]) t(at)
                     where t.at is not null and (t.at at time zone 'Asia/Jerusalem')::date = any(v_week.published_days))
     and (v_request_id is null or not exists (
       select 1 from public.requests q, unnest(array[q.depart_at, q.return_at]) t(at)
       where q.id = v_request_id and t.at is not null and (t.at at time zone 'Asia/Jerusalem')::date = any(v_week.published_days))) then
    v_week.phase := 'open';
  end if;
  -- REQ §13.100 (QB16): an immediate ("car now") request needs a live week. Refuse clearly instead of
  -- leaving it `submitted` in a week nobody is placing right now.
  if v_series_id is null and v_week.phase not in ('published', 'live') and not v_can_manage
     and v_depart_at is not null and v_depart_at <= now() + interval '1 hour'
     and v_depart_at >= now() - interval '1 hour' then
    raise exception 'car_now_week_not_live' using errcode = 'P0001';
  end if;
  -- REQ §13.155 (owner 2026-10-26): in a partly published week a day the Sadran has not published yet takes no
  -- member requests or edits (it was auto-approved onto a draft ride before); the week's Sadran still may.
  if v_week.phase in ('published', 'live') and not v_can_manage and cardinality(v_week.published_days) > 0
     and coalesce(v_depart_at, v_return_at) is not null
     and not ((coalesce(v_depart_at, v_return_at) at time zone 'Asia/Jerusalem')::date = any(v_week.published_days)) then
    raise exception 'day_not_published' using errcode = 'P0001';
  end if;
  if not exists (select 1 from public.department_members where department_id=v_department_id and profile_id=v_requester_id and removed_at is null) then raise exception 'not_authorized'; end if;

  if v_trip_shape <> 'round_trip' then
    v_needs_car := true;
    -- REQ §13.88: the member no longer chooses a car mode; when omitted, default to
    -- the requester's driving ability — a non-driver's leg is `passenger`, everyone
    -- else's is `relay`. An explicit value (Sadran/board, older clients) is kept as-is.
    if v_one_way_mode is null then
      select case when p.does_not_drive then 'passenger'::public.leg_car_mode else 'relay'::public.leg_car_mode end
        into v_one_way_mode
      from public.profiles p where p.id = v_requester_id;
    end if;
  end if;

  -- R6B7 (REQ §13.109): asking to join a ride the requester is already on is refused.
  if v_join_ride_id is not null and exists (
    select 1 from public.rides r where r.id = v_join_ride_id
      and (r.driver_id = v_requester_id
           or exists (select 1 from public.ride_passengers rp where rp.ride_id = r.id and rp.person_id = v_requester_id)
           or exists (select 1 from public.ride_requests rr join public.requests q on q.id = rr.request_id
                      where rr.ride_id = r.id and q.requester_id = v_requester_id and q.id is distinct from v_request_id)
           or exists (select 1 from public.ride_requests rr join public.request_companions rc on rc.request_id = rr.request_id
                      where rr.ride_id = r.id and rc.profile_id = v_requester_id))
  ) then
    raise exception 'join_own_ride' using errcode = 'P0001';
  end if;

  -- REQ §13.93: origin defaults to the requester's default_origin_id for this department,
  -- else the department home; an explicit origin_id/origin_text always wins.
  if v_origin_id is null and v_origin_text is null and v_join_ride_id is not null then
    select r.origin_id into v_origin_id from public.rides r where r.id = v_join_ride_id and r.department_id = v_department_id;
  end if;
  if v_origin_id is null and v_origin_text is null then
    select dm.default_origin_id into v_origin_id from public.department_members dm
      where dm.department_id = v_department_id and dm.profile_id = v_requester_id and dm.removed_at is null;
    if v_origin_id is null then
      select home_destination_id into v_origin_id from public.departments where id = v_department_id;
    end if;
  end if;

  -- R7B12 (REQ §13.109 e): the same place as origin and destination is refused.
  if (v_origin_id is not null and v_origin_id = nullif(payload ->> 'destination_id', '')::uuid)
     or (v_origin_text is not null and lower(btrim(v_origin_text)) = lower(btrim(coalesce(nullif(payload ->> 'destination_text', ''), '')))) then
    raise exception 'origin_equals_destination' using errcode = 'P0001';
  end if;

  -- REQ §13.93: trip_type is the source of truth when sent; otherwise derive it from the
  -- legacy fields above (same mapping as the 20261004100200 backfill).
  if v_trip_type_in is not null then
    v_trip_type := v_trip_type_in::public.trip_type;
    case v_trip_type
      when 'round_trip' then
        v_trip_shape := 'round_trip'; v_needs_car := true; v_one_way_mode := null;
      when 'one_way' then
        v_trip_shape := 'one_way_to'; v_needs_car := true; v_one_way_mode := 'relay';
      when 'drop_off' then
        if v_return_at is not null then
          v_trip_shape := 'round_trip'; v_needs_car := false; v_one_way_mode := null;
        else
          v_trip_shape := 'one_way_to'; v_needs_car := false;
          if v_one_way_mode is null then
            select case when p.does_not_drive then 'passenger'::public.leg_car_mode else 'relay'::public.leg_car_mode end
              into v_one_way_mode
            from public.profiles p where p.id = v_requester_id;
          end if;
        end if;
    end case;
  else
    v_trip_type := case when v_trip_shape = 'round_trip' and v_needs_car then 'round_trip'::public.trip_type else 'drop_off'::public.trip_type end;
  end if;
  -- REQ §13.126 g: only a two-way trip the requester drives (stored as a הקפצה with a pickup) keeps the car at the destination.
  if v_keep_car and (v_trip_type <> 'drop_off' or v_trip_shape <> 'round_trip'
     or exists (select 1 from public.profiles p where p.id = v_requester_id and p.does_not_drive)) then
    raise exception 'invalid_keep_car_at_destination' using errcode = 'P0001';
  end if;

  if v_request_id is not null then
    select * into v_existing from public.requests where id = v_request_id for update;
    if v_existing is null then
      raise exception 'request_not_found' using errcode = 'P0001';
    end if;
    -- REQ §13.127: everyone related to the request may edit it, not only the requester.
    if v_existing.requester_id <> v_actor and not public.request_related(v_request_id, v_actor)
       and not public.can_manage_week(v_existing.department_id, v_existing.week_start) then
      raise exception 'not_authorized' using errcode = 'P0001';
    end if;
    if v_existing.department_id is distinct from v_department_id or v_existing.week_start is distinct from v_week_start then raise exception 'not_authorized'; end if;
    -- REQ §13.169 (b): the who chip moves the request to the rider who drives (a member of the department, checked above).
    v_requester_changed := v_existing.requester_id is distinct from v_requester_id;
    -- REQ §13.169 (c): what the riders saw before this save.
    perform public._ride_edit_capture(v_request_id);
    -- REQ §13.77 v1: a multi-day series is cancelled and resubmitted, never edited leg by leg.
    if v_existing.series_id is not null or v_series_id is not null then
      raise exception 'series_edit_not_supported' using errcode = 'MDR02';
    end if;
    -- REQ §13.101 (f): on a published/live day the requester may edit their own request; the new
    -- version is placed (or released to the waiting list after a confirmation). A closed, unpublished
    -- day keeps request_window_closed (the member contacts the Sadran).
    -- REQ §13.127: so may anyone related to it (who filed it, a companion, someone on its ride, the private car's owner).
    -- R21U9 (owner triage 2026-11-16): the week's Sadran saving the form edits the same way, with the same questions,
    -- instead of `request_not_editable` on a request whose ride is confirmed
    v_published_edit := v_week.phase in ('published', 'live')
      and (v_requester_id = v_actor or (v_actor is not null and public.request_related(v_request_id, v_actor)) or v_can_manage);
    if v_published_edit then
      -- ED1 (REQ item 252): editable until the end of the request's day, whatever the hours.
      if (coalesce(v_existing.return_at, v_existing.depart_at) at time zone 'Asia/Jerusalem')::date < (now() at time zone 'Asia/Jerusalem')::date then raise exception 'request_not_editable'; end if;
    elsif not v_can_manage and (v_week.phase not in ('open','solving') or now() > v_week.close_at or now() < v_week.open_at) then raise exception 'request_window_closed'; end if;
    if v_existing.served_by_alternative then raise exception 'request_served_by_alternative' using errcode = 'P0001'; end if;
    if v_existing.status in ('cancelled','withdrawn') or (not v_published_edit and exists(select 1 from public.ride_requests rr join public.rides r on r.id=rr.ride_id where rr.request_id=v_request_id and r.status not in ('draft','cancelled'))) then raise exception 'request_not_editable'; end if;
    -- REQ §13.101 (h), R11B1: a save whose effective content equals the stored request changes nothing.
    v_unchanged := public._request_save_unchanged(v_request_id, payload, v_trip_type, v_trip_shape, v_needs_car, v_one_way_mode,
      v_origin_id, v_origin_text, v_depart_at, v_return_at);
    -- placement-neutral edit on a published/live day: only notes / description / ride type / preferred car / plan B changed
    v_neutral := v_published_edit and not v_unchanged and public._request_save_unchanged(v_request_id, payload, v_trip_type, v_trip_shape, v_needs_car,
      v_one_way_mode, v_origin_id, v_origin_text, v_depart_at, v_return_at, true);
    -- REQ §13.126 g: turning "the car is available at the destination" on or off changes how the trip is placed.
    if v_existing.keep_car_at_destination is distinct from v_keep_car or v_requester_changed then
      v_unchanged := false;
      v_neutral := false;
    end if;
    -- R20B8 (REQ item 235): a guest in someone else's ride who only moves their own hours, still inside that ride's
    -- hours, stays in it as it is (owner 2026-11-14); anything else goes the ordinary way below.
    v_guest_stays := v_published_edit and not v_unchanged and not v_neutral and not v_requester_changed
      and public._guest_edit_stays(v_request_id, payload, v_trip_type, v_trip_shape, v_needs_car, v_one_way_mode,
        v_origin_id, v_origin_text, v_depart_at, v_return_at);
    -- R22B7 (owner 2026-11-22): a driver whose ride carries someone else's trip moves an hour that carries nobody
    -- else: the ride is resized in place (as the siddur's edit-mode drag would), never released and placed again.
    -- R24S1 (owner 2026-12-01): also with only people added to the ride, and also an hour others ride on (they are told).
    if v_published_edit and not v_unchanged and not v_neutral and not v_guest_stays and not v_requester_changed then
      v_host_resize := public._host_edit_resize(v_request_id, payload, v_trip_type, v_trip_shape, v_needs_car, v_one_way_mode,
        v_origin_id, v_origin_text, v_depart_at, v_return_at);
    end if;
    -- REQ §13.102 (f), R2B20: the form asks before saving whether an edit would lose the current booking.
    -- R20 Q2 redo: a request hosting guests on an unpublished day's ride is put back on its car when it can be, so the
    -- probe tries the edit (every guest answered "release", so it never asks) and rolls it back.
    if v_probe_only and not v_published_edit and not v_unchanged and not v_neutral and exists (
         select 1 from public.rides rd
         join public.ride_requests h on h.ride_id = rd.id and h.request_id = v_request_id
         where rd.status = 'draft'
           and exists (select 1 from public.ride_requests g where g.ride_id = rd.id and g.request_id <> v_request_id)
           and (h.role = 'driver' or rd.driver_id is not distinct from v_existing.requester_id
                or (select b.request_id from public.ride_requests b where b.ride_id = rd.id
                    order by (b.role = 'driver') desc, b.created_at, b.request_id limit 1) = v_request_id)) then
      begin
        -- R21B4: the trial answers "yes" to the overlap question too (asked by the real save) - left unanswered it
        -- stopped the trial, and the form warned "you will lose the car" about an edit that keeps one.
        perform public.submit_request((payload - 'probe_only') || jsonb_build_object('overlap_confirmed', true, 'riders_off_route_ok', true, 'host_guests', (
          select jsonb_object_agg(g.request_id::text, 'release')
          from public.ride_requests h join public.ride_requests g on g.ride_id = h.ride_id and g.request_id <> v_request_id
          where h.request_id = v_request_id)));
        v_host_keeps := exists (select 1 from public.ride_requests rr join public.rides r on r.id = rr.ride_id
                                where rr.request_id = v_request_id and r.status <> 'cancelled');
        raise exception 'host_edit_probe_rollback';
      exception when others then
        if sqlerrm <> 'host_edit_probe_rollback' then v_host_keeps := false; end if;
      end;
    end if;
    if v_probe_only then
      return jsonb_build_object('probe_only', true, 'request_id', v_request_id, 'unchanged', v_unchanged, 'placement_neutral', v_neutral,
        -- REQ §13.158: a published/live-day edit never loses its booking (it is placed or refused).
        'would_lose_booking', not coalesce(v_host_keeps, false) and not v_published_edit and not v_unchanged and not v_neutral and (v_existing.status in ('assigned', 'merged', 'proposed') or exists (
          select 1 from public.ride_requests rr join public.rides r on r.id = rr.ride_id
          where rr.request_id = v_request_id and r.status <> 'cancelled')),
        'drives_others', coalesce((public.request_booking_info(v_request_id) ->> 'drives_others')::boolean, false),
        'affected_names', coalesce(public.request_booking_info(v_request_id) -> 'affected_names', '[]'::jsonb));
    end if;
    if not (payload ? 'expected_version') then perform public.raise_stale_version(); end if;
    if v_existing.version is distinct from (payload ->> 'expected_version')::int then
      perform public.raise_stale_version();
    end if;
    if v_unchanged then
      return jsonb_build_object('ok', true, 'unchanged', true, 'request_id', v_request_id, 'status', v_existing.status,
        'is_late', v_existing.is_late, 'warnings', '[]'::jsonb, 'overlaps', '[]'::jsonb);
    end if;
    if v_neutral then
      -- stored in place (the plan B is validated and saved by the same helper a normal edit uses)
      perform set_config('app.audit_reason', 'submit_request', true);
      update public.requests set
        notes = case when payload ? 'notes' then nullif(payload ->> 'notes', '') else notes end,
        ride_type_id = coalesce((payload ->> 'ride_type_id')::uuid, ride_type_id),
        ride_description = case when payload ? 'ride_description' then payload ->> 'ride_description' else ride_description end,
        preferred_car_id = case when payload ? 'preferred_car_id' then v_preferred_car_id else preferred_car_id end,
        fallback = public._request_fallback_from_payload(payload, fallback)
      where id = v_request_id;
      if payload ? 'fallback' or payload ? 'alternative' or v_existing.fallback <> 'none' then
        perform public._save_request_alternative(v_request_id, payload, v_existing.depart_at);
      end if;
      -- SN1 (REQ item 255): a note-only change is settled by itself — no Sadran notice (the board still marks it).
      if not v_form_notice then perform public._notify_request_edited_by_manager(v_request_id, v_actor); end if;
      return jsonb_build_object('ok', true, 'placement_neutral', true, 'unchanged', false, 'request_id', v_request_id,
        'status', v_existing.status, 'is_late', v_existing.is_late, 'warnings', '[]'::jsonb, 'overlaps', '[]'::jsonb);
    end if;
    if v_published_edit and not v_guest_stays and v_host_resize is null then
      v_booking := public.request_booking_info(v_request_id);
      if (v_booking ->> 'has_booking')::boolean and coalesce(current_setting('app.edit_probe_inner', true), 'off') <> 'on' then
        -- Probe: run the whole edit (release + new placement) in a subtransaction. A clean move onto a
        -- free car is kept (with others on the ride only once the member confirmed); anything else is rolled back.
        -- REQ §13.205 (owner 2026-11-09, production: a driver shortened his ride and the member who had joined it with
        -- "add passengers" was dropped): when the member drives their own ride and nobody else's request is on it — only people
        -- added to it — those people go along to wherever the new hours are placed; no question asked.
        select r.id into v_carry_from
        from public.ride_requests rr join public.rides r on r.id = rr.ride_id
        where rr.request_id = v_request_id and r.status not in ('cancelled', 'draft') and r.driver_id = v_existing.requester_id
          and exists (select 1 from public.ride_passengers rp where rp.ride_id = r.id)
          and not exists (select 1 from public.ride_requests x where x.ride_id = r.id and x.request_id <> v_request_id)
          and (select count(*) from public.ride_requests y join public.rides ry on ry.id = y.ride_id
               where y.request_id = v_request_id and ry.status not in ('cancelled', 'draft')) = 1;
        begin
          perform set_config('app.edit_probe_inner', 'on', true);
          v_probe := public.submit_request(payload || jsonb_build_object('confirm_release', true));
          perform set_config('app.edit_probe_inner', 'off', true);
          -- REQ §13.176: the new hours would be placed but overlap the member's own ride or request: ask first
          if coalesce(v_probe ->> 'status', '') = 'assigned' and coalesce((v_probe ->> 'overlap_unasked')::boolean, false) then
            perform public._ask_request_overlap(v_requester_id, v_depart_at, v_return_at, v_request_id);
          end if;
          if v_carry_from is not null and coalesce(v_probe ->> 'status', '') = 'assigned' then
            select r.id into v_carry_to
            from public.ride_requests rr join public.rides r on r.id = rr.ride_id
            where rr.request_id = v_request_id and r.status not in ('cancelled', 'draft') and r.id <> v_carry_from
            order by r.starts_at limit 1;
            -- the new ride must seat the request and everyone added (the request's own seats are on its row)
            if v_carry_to is null or not public.car_fits((select car_id from public.rides where id = v_carry_to),
                 (select coalesce(q.adults, 1) from public.requests q where q.id = v_request_id)::int
                   + (select count(*) from public.ride_passengers rp where rp.ride_id = v_carry_from and rp.seat_kind = 'adult')::int,
                 (select coalesce(q.child_seats, 0) from public.requests q where q.id = v_request_id)::int
                   + (select count(*) from public.ride_passengers rp where rp.ride_id = v_carry_from and rp.seat_kind = 'child_seat')::int,
                 (select coalesce(q.boosters, 0) from public.requests q where q.id = v_request_id)::int
                   + (select count(*) from public.ride_passengers rp where rp.ride_id = v_carry_from and rp.seat_kind = 'booster')::int) then
              v_carry_failed := true;
              raise exception 'release_probe_rollback' using errcode = 'PXRP1';
            end if;
            update public.ride_passengers set ride_id = v_carry_to where ride_id = v_carry_from;
            -- they were told the old ride was cancelled a moment ago; they are not losing it (the edit notice tells them
            -- the new hours), so that notice is taken back before it is delivered (its outbox rows go with it)
            delete from public.notifications n
            where n.event = 'outcome_changed' and n.data ->> 'variant' = 'ride_cancelled' and n.data ->> 'ride_id' = v_carry_from::text
              and n.recipient_id in (select rp.person_id from public.ride_passengers rp where rp.ride_id = v_carry_to);
            -- QA run 27 B1: and when the save came from the board, the same notice waiting to be sent
            delete from public.held_notices h
            where h.event = 'outcome_changed' and h.data ->> 'variant' = 'ride_cancelled' and h.data ->> 'ride_id' = v_carry_from::text
              and h.updated_at = now()
              and h.recipient_id in (select rp.person_id from public.ride_passengers rp where rp.ride_id = v_carry_to);
            perform set_config('app.edit_probe_inner', 'off', true);
            return v_probe;
          end if;
          if coalesce(v_probe ->> 'status', '') = 'assigned' and (v_confirm or not (v_booking ->> 'drives_others')::boolean) then
            return v_probe;
          end if;
          raise exception 'release_probe_rollback' using errcode = 'PXRP1';
        exception when sqlstate 'PXRP1' then
          null;
        end;
        if coalesce(v_probe ->> 'status', '') = 'assigned' and not v_carry_failed then
          -- the new hours fit a car, but the member drives others who would be left without a driver: ask
          return jsonb_build_object('needs_confirmation', 'release_to_waitlist', 'unchanged', false,
            'drives_others', true, 'would_place', true,
            'affected_names', coalesce(v_booking -> 'affected_names', '[]'::jsonb));
        end if;
        -- OW1 (REQ §13.210): a change to one way that is refused only because the booked car would stay at the
        -- destination (its next ride starts elsewhere, or the week ends with it away from its base) asks instead:
        -- nothing changes now; the form resubmits with `allow_car_away`.
        if v_trip_type = 'one_way' and not coalesce((payload ->> 'allow_car_away')::boolean, false) then
          select r.car_id into v_away_car from public.ride_requests rr join public.rides r on r.id = rr.ride_id
          where rr.request_id = v_request_id and r.status <> 'cancelled' order by r.starts_at limit 1;
          begin
            perform set_config('app.edit_probe_inner', 'on', true);
            v_probe_away := public.submit_request(payload || jsonb_build_object('confirm_release', true, 'allow_car_away', true));
            raise exception 'release_probe_rollback' using errcode = 'PXRP1';
          exception when sqlstate 'PXRP1' then
            null;
          end;
          perform set_config('app.edit_probe_inner', 'off', true);
          perform set_config('app.car_stays_away', '', true);
          if coalesce(v_probe_away ->> 'status', '') = 'assigned'
             and (v_confirm or not coalesce((v_booking ->> 'drives_others')::boolean, false)) then
            return jsonb_build_object('ok', false, 'needs_confirmation', 'car_stays_away', 'unchanged', false,
              'request_id', v_request_id, 'status', v_existing.status,
              'car_name', (select c.name from public.cars c where c.id = v_away_car),
              -- which of the two reasons: a later ride of the car (true), or none and the car ends away from its base
              'next_ride', public.car_next_ride_origin(v_away_car, v_depart_at + interval '1 minute') is not null,
              'warnings', '[]'::jsonb, 'overlaps', '[]'::jsonb);
          end if;
        end if;
        -- PR3 (owner 2026-11-15): the booked car is taken at the new hours by another ride — ask, change nothing.
        if v_probe ? 'car_blocker' then
          return jsonb_build_object('ok', false, 'needs_confirmation', 'car_taken_choice', 'unchanged', false,
            'request_id', v_request_id, 'status', v_existing.status,
            'car_blocker', v_probe -> 'car_blocker', 'other_car', v_probe -> 'other_car',
            'my_ride', (select jsonb_build_object('id', r.id, 'version', r.version, 'car_id', r.car_id)
                          from public.ride_requests rr join public.rides r on r.id = rr.ride_id
                         where rr.request_id = v_request_id and r.status not in ('cancelled', 'draft')
                         order by r.starts_at limit 1),
            'warnings', '[]'::jsonb, 'overlaps', '[]'::jsonb);
        end if;
        -- REQ §13.158: an edit never costs the member the car. No car takes the new hours, so nothing changes;
        -- `discussion` when an open waiting-list discussion holds the car in those hours (try_auto_approve's offer).
        v_hold_group := coalesce(nullif(v_probe ->> 'group_offer', '')::uuid, (
          select public.waitlist_group_holding(c.id, v_depart_at,
            coalesce(v_return_at, v_depart_at) + make_interval(mins => coalesce(public.required_turnaround_minutes(v_department_id, v_week_start), 30)), v_request_id)
          from public.cars c
          where c.department_id = v_department_id and c.status = 'active' and c.type = 'shared'
            and public.waitlist_group_holding(c.id, v_depart_at,
              coalesce(v_return_at, v_depart_at) + make_interval(mins => coalesce(public.required_turnaround_minutes(v_department_id, v_week_start), 30)), v_request_id) is not null
          order by c.id limit 1));
        -- QA run 17 R17B13: `riders` when the member drives others on the ride — the car stays with them, so the new
        -- hours need the Sadran (or the riders' own edits), not "no car".
        -- R21U3 (owner 2026-11-16): a guest whose moved return alone falls outside the ride they ride in may stay and
        -- come back with it — the refusal names the ride's return so the form can offer it (`guest_ride_return`)
        if not coalesce((payload ->> 'guest_ride_return')::boolean, false)
           and public._guest_edit_stays(v_request_id, payload || jsonb_build_object('guest_ride_return', true), v_trip_type, v_trip_shape,
                 v_needs_car, v_one_way_mode, v_origin_id, v_origin_text, v_depart_at, v_return_at) then
          v_guest_return_at := (select max(r.ends_at) from public.ride_requests rr join public.rides r on r.id = rr.ride_id
                                where rr.request_id = v_request_id and rr.covers_return and r.status <> 'cancelled');
        end if;
        return jsonb_build_object('ok', false, 'edit_refused', case when v_hold_group is not null then 'discussion'
            when coalesce((v_booking ->> 'drives_others')::boolean, false) then 'riders' else 'no_car' end,
          'guest_ride_return_at', v_guest_return_at,
          'group_offer', v_hold_group, 'short_turnaround', v_probe -> 'short_turnaround', 'short_turnaround_before', v_probe -> 'short_turnaround_before',
          'request_id', v_request_id, 'unchanged', false, 'status', v_existing.status,
          'warnings', '[]'::jsonb, 'overlaps', '[]'::jsonb);
      end if;
    end if;
  end if;

  if v_probe_only then
    return jsonb_build_object('probe_only', true, 'would_lose_booking', false, 'unchanged', false);
  end if;

  -- A one-way shape stores no return_at: remember the last real one (payload, else the stored one) in
  -- kept_return_at; a shape that needs a return and got none gets the kept one back.
  if v_request_id is not null then
    v_prev_return := v_existing.return_at; v_prev_kept := v_existing.kept_return_at;
    v_prev_fallback := v_existing.fallback; v_prev_depart := v_existing.depart_at;
  end if;
  -- REQ §13.112 (a)/(b): the fallback this submit stores (validated token; the plan B row is written below).
  v_fallback := public._request_fallback_from_payload(payload, v_prev_fallback);
  if v_trip_shape = 'one_way_to' then
    v_kept := coalesce(v_return_at, v_prev_return, v_prev_kept);
    v_return_at := null;
  else
    v_return_at := coalesce(v_return_at, v_prev_kept);
  end if;

  -- REQ §13.110 (b): the way each end was entered. Stored values (update) or defaults (insert) unless the
  -- payload carries the keys; an explicit key set is validated as a whole.
  if v_request_id is not null then
    v_depart_anchor := v_existing.depart_anchor; v_arrive_by := v_existing.arrive_by;
    v_return_anchor := v_existing.return_anchor; v_leave_dest_at := v_existing.leave_dest_at;
  end if;
  if payload ? 'depart_anchor' or payload ? 'arrive_by' then
    if nullif(payload ->> 'depart_anchor', '') is not null and (payload ->> 'depart_anchor') not in ('leave', 'arrive') then
      raise exception 'invalid_anchor' using errcode = 'P0001';
    end if;
    v_depart_anchor := coalesce(nullif(payload ->> 'depart_anchor', '')::public.time_anchor, v_depart_anchor);
    v_arrive_by := nullif(payload ->> 'arrive_by', '')::timestamptz;
    v_anchors_explicit := true;
  end if;
  if payload ? 'return_anchor' or payload ? 'leave_dest_at' then
    if nullif(payload ->> 'return_anchor', '') is not null and (payload ->> 'return_anchor') not in ('leave', 'arrive') then
      raise exception 'invalid_anchor' using errcode = 'P0001';
    end if;
    v_return_anchor := coalesce(nullif(payload ->> 'return_anchor', '')::public.time_anchor, v_return_anchor);
    v_leave_dest_at := nullif(payload ->> 'leave_dest_at', '')::timestamptz;
    v_anchors_explicit := true;
  end if;
  if v_anchors_explicit then
    -- An end entered by its other hour needs that hour. REQ item 249 (a): a way may also carry BOTH of its hours -
    -- "להגיע עד" beside a stated "לצאת ב־" (after it), "לצאת משם ב־" beside a stated "בבית עד" (before it).
    if v_depart_anchor = 'arrive' and v_arrive_by is null then
      raise exception 'anchor_time_mismatch' using errcode = 'P0001';
    end if;
    if v_depart_anchor = 'leave' and v_arrive_by is not null and v_depart_at is not null and v_arrive_by <= v_depart_at then
      raise exception 'invalid_anchor_time' using errcode = 'P0001';
    end if;
    -- A one-way request keeps its (inactive) leave-there time (REQ §13.97), so only a request with a
    -- return needs the return end to be consistent.
    if v_return_at is not null and v_return_anchor = 'leave' and v_leave_dest_at is null then
      raise exception 'anchor_time_mismatch' using errcode = 'P0001';
    end if;
    if v_return_at is not null and v_return_anchor = 'arrive' and v_leave_dest_at is not null and v_leave_dest_at >= v_return_at then
      raise exception 'invalid_anchor_time' using errcode = 'P0001';
    end if;
    if v_arrive_by is not null and (
         not public.is_quarter_hour(v_arrive_by) or v_depart_at is null
         or (v_arrive_by at time zone 'Asia/Jerusalem')::date
              not between (v_depart_at at time zone 'Asia/Jerusalem')::date and (v_depart_at at time zone 'Asia/Jerusalem')::date + 1) then
      raise exception 'invalid_anchor_time' using errcode = 'P0001';
    end if;
    if v_leave_dest_at is not null and (
         not public.is_quarter_hour(v_leave_dest_at)
         or (coalesce(v_return_at, v_kept, v_depart_at) is not null and (v_leave_dest_at at time zone 'Asia/Jerusalem')::date
              not between (coalesce(v_return_at, v_kept, v_depart_at) at time zone 'Asia/Jerusalem')::date - 1
                      and (coalesce(v_return_at, v_kept, v_depart_at) at time zone 'Asia/Jerusalem')::date)) then
      raise exception 'invalid_anchor_time' using errcode = 'P0001';
    end if;
  end if;

  -- REQ §13.112 (c): "N hours somewhere in a window". An explicit `duration_locked` is validated as a whole; without the
  -- key the stored lock survives only an edit that keeps the block's length (a classic-form edit of the times drops it).
  if payload ? 'duration_locked' then
    v_locked := coalesce((payload ->> 'duration_locked')::boolean, false);
    if v_locked then
      perform public.assert_duration_lock(v_trip_type, v_series_id, v_depart_at, v_return_at,
        coalesce(nullif(payload ->> 'flex_depart_early', '')::interval, '0'), coalesce(nullif(payload ->> 'flex_depart_late', '')::interval, '0'),
        coalesce(nullif(payload ->> 'flex_return_early', '')::interval, '0'), coalesce(nullif(payload ->> 'flex_return_late', '')::interval, '0'),
        v_depart_anchor, v_return_anchor);
    end if;
  elsif v_request_id is not null then
    v_locked := v_existing.duration_locked and v_return_at - v_depart_at = v_existing.return_at - v_existing.depart_at;
  end if;

  if coalesce((payload->>'reserve_missing_driver')::boolean,false) and (
    v_request_id is not null or (v_requester_id is distinct from v_actor and not coalesce(v_member_flow, false)) or v_week.phase<>'live' or v_trip_shape='round_trip' or v_trip_type<>'drop_off' or v_join_ride_id is not null
  ) then raise exception 'invalid_quick_reservation';end if;
  -- R20 Q2 (owner 2026-11-14): the guests on a draft ride this request hosts (the same "host" test as
  -- release_request_draft_rides, which cancels such a ride) - put back after the edit when they still fit.
  if v_request_id is not null then
    select coalesce(jsonb_agg(jsonb_build_object('ride_id', rd.id, 'car_id', rd.car_id, 'request_id', g.request_id,
             'role', g.role, 'leg', g.leg, 'car_mode', g.car_mode, 'status', gq.status, 'status_reason', gq.status_reason,
             -- R20 Q2 redo: the editor's answer for this guest ("keep" despite the far hours / "release" to waiting)
             'decision', payload -> 'host_guests' ->> g.request_id::text)
             order by g.created_at, g.request_id), '[]'::jsonb) into v_host_guests
    from public.rides rd
    join public.ride_requests h on h.ride_id = rd.id and h.request_id = v_request_id
    join public.ride_requests g on g.ride_id = rd.id and g.request_id <> v_request_id
    join public.requests gq on gq.id = g.request_id
    where rd.status = 'draft'
      and (h.role = 'driver' or rd.driver_id is not distinct from v_existing.requester_id
           or (select b.request_id from public.ride_requests b where b.ride_id = rd.id
               order by (b.role = 'driver') desc, b.created_at, b.request_id limit 1) = v_request_id);
  end if;
  if v_request_id is not null then perform public.release_request_draft_rides(v_request_id); end if;
  perform set_config('app.edit_released_rides', '', true);
  if v_request_id is not null and v_published_edit and coalesce((v_booking ->> 'has_booking')::boolean, false) then
    -- confirmed (or probed) release of the old booking; the request starts over as `submitted`.
    -- R3B14: remember the booked car so the re-placement keeps it when it still fits.
    select r.car_id into v_old_edit_car from public.ride_requests rr join public.rides r on r.id = rr.ride_id
    where rr.request_id = v_request_id and r.status <> 'cancelled' order by r.starts_at limit 1;
    perform set_config('app.edit_prefer_car', coalesce(v_old_edit_car::text, ''), true);
    -- OW1 (REQ §13.210): the member said yes to leaving the booked car at the destination.
    perform set_config('app.car_stays_away', case when v_trip_type = 'one_way' and coalesce((payload ->> 'allow_car_away')::boolean, false)
      then coalesce(v_old_edit_car::text, '') else '' end, true);
    -- REQ §13.158: the old booking keeps counting against waiting-list holds (car_held_by_waitlist_group).
    perform set_config('app.edit_kept_rides', coalesce((select jsonb_agg(jsonb_build_object('car', r.car_id, 'from', r.starts_at, 'until', r.blocked_until))
      from public.ride_requests rr join public.rides r on r.id = rr.ride_id
      where rr.request_id = v_request_id and r.status <> 'cancelled' and r.car_id is not null), '[]'::jsonb)::text, true);
    -- R21B6: the hours the old ride gives up are offered once the new hours are placed (only what they leave free)
    perform set_config('app.edit_defer_offers', 'on', true);
    -- DP1-8 (owner 2026-11-30): the rides this save takes the request off - a companion removed in the same save is
    -- told about them below (they are no longer linked to the request by then).
    perform set_config('app.edit_released_rides', coalesce((select string_agg(rr.ride_id::text, ',')
      from public.ride_requests rr join public.rides r on r.id = rr.ride_id
      where rr.request_id = v_request_id and r.status <> 'cancelled'), ''), true);
    -- QA run 27 B1: what the riders saw, for a save that is not the request form's own (that one captured it above)
    if not v_form_notice then v_rider_snap := public._ride_edit_snapshot(v_request_id); end if;
    perform public.release_request_booking(v_request_id);
    perform set_config('app.edit_defer_offers', 'off', true);
    perform set_config('app.system_status_transition', 'on', true);
    update public.requests set status = 'submitted', status_reason = null where id = v_request_id;
    perform set_config('app.system_status_transition', 'off', true);
  end if;

  v_is_late := now() > v_week.close_at;
  -- R13M3: the Sadran editing someone else's request after the closing time does not make it late — it keeps its
  -- own lateness (no "late request" notice either; R13B15 already keeps the acting Sadran out of the Sadran notices).
  if v_request_id is not null and v_can_manage then   -- an edit (v_existing is only loaded for one)
    if v_existing.requester_id is distinct from v_actor then
      v_is_late := coalesce(v_existing.is_late, false);
    end if;
  end if;
  -- R2U4: a late request tells the Sadranim once (below), with its outcome, instead of late + waitlisted + contested.
  perform set_config('app.late_request_notice', case when v_is_late and v_series_id is null and not coalesce((payload->>'reserve_missing_driver')::boolean,false) then 'on' else 'off' end, true);

  perform set_config('app.audit_reason', 'submit_request', true);

  perform set_config('app.reset_request_baseline',case when v_member_flow then 'on' else 'off' end,true);
  if v_request_id is null then
    v_status := 'submitted';
    insert into public.requests (
      department_id, week_start, requester_id, filed_by, destination_id, destination_text, ride_type_id,
      origin_id, origin_text, trip_type,
      trip_shape, depart_at, return_at, one_way_car_mode, needs_car_at_destination,
      adults, child_seats, boosters, has_luggage, needs_tow_hitch,
      flex_depart_early, flex_depart_late, flex_return_early, flex_return_late,
      notes, is_late, submitted_at, status, freed_slot_opt_out, join_ride_id, template_id, preferred_car_id,
      series_id, series_index, series_count, kept_return_at,
      depart_anchor, arrive_by, return_anchor, leave_dest_at, duration_locked, fallback, keep_car_at_destination
    ) values (
      v_department_id, v_week_start, v_requester_id, v_actor,
      nullif(payload ->> 'destination_id', '')::uuid, nullif(payload ->> 'destination_text', ''),
      (payload ->> 'ride_type_id')::uuid,
      v_origin_id, v_origin_text, v_trip_type,
      v_trip_shape, v_depart_at, v_return_at, v_one_way_mode, v_needs_car,
      coalesce((payload ->> 'adults')::smallint, 1), coalesce((payload ->> 'child_seats')::smallint, 0),
      coalesce((payload ->> 'boosters')::smallint, 0), coalesce((payload ->> 'has_luggage')::boolean, false),
      coalesce((payload ->> 'needs_tow_hitch')::boolean, false),
      coalesce(nullif(payload ->> 'flex_depart_early', '')::interval, '0'),
      coalesce(nullif(payload ->> 'flex_depart_late', '')::interval, '0'),
      coalesce(nullif(payload ->> 'flex_return_early', '')::interval, '0'),
      coalesce(nullif(payload ->> 'flex_return_late', '')::interval, '0'),
      nullif(payload ->> 'notes', ''), v_is_late, now(), v_status,
      coalesce((payload ->> 'freed_slot_opt_out')::boolean, false),
      v_join_ride_id, nullif(payload ->> 'template_id', '')::uuid, v_preferred_car_id,
      v_series_id, v_series_index, v_series_count, v_kept,
      v_depart_anchor, v_arrive_by, v_return_anchor, v_leave_dest_at, v_locked, v_fallback, v_keep_car
    ) returning id into v_request_id;
  else
    -- The shift trigger moves a stored entered time with depart_at/return_at unless this statement sets it.
    perform set_config('app.request_anchors_explicit', case when v_anchors_explicit then 'on' else 'off' end, true);
    perform set_config('app.duration_lock_explicit', 'on', true);
    update public.requests set
      requester_id = v_requester_id,
      destination_id = nullif(payload ->> 'destination_id', '')::uuid,
      destination_text = nullif(payload ->> 'destination_text', ''),
      ride_type_id = (payload ->> 'ride_type_id')::uuid,
      origin_id = v_origin_id, origin_text = v_origin_text, trip_type = v_trip_type,
      trip_shape = v_trip_shape, depart_at = v_depart_at, return_at = v_return_at, kept_return_at = v_kept,
      one_way_car_mode = v_one_way_mode, needs_car_at_destination = v_needs_car,
      adults = coalesce((payload ->> 'adults')::smallint, adults),
      child_seats = coalesce((payload ->> 'child_seats')::smallint, child_seats),
      boosters = coalesce((payload ->> 'boosters')::smallint, boosters),
      has_luggage = coalesce((payload ->> 'has_luggage')::boolean, has_luggage),
      needs_tow_hitch = coalesce((payload ->> 'needs_tow_hitch')::boolean, needs_tow_hitch),
      flex_depart_early = coalesce(nullif(payload ->> 'flex_depart_early', '')::interval, flex_depart_early),
      flex_depart_late = coalesce(nullif(payload ->> 'flex_depart_late', '')::interval, flex_depart_late),
      flex_return_early = coalesce(nullif(payload ->> 'flex_return_early', '')::interval, flex_return_early),
      flex_return_late = coalesce(nullif(payload ->> 'flex_return_late', '')::interval, flex_return_late),
      notes = case when payload ? 'notes' then nullif(payload ->> 'notes','') else notes end,
      is_late = v_is_late,
      freed_slot_opt_out = coalesce((payload ->> 'freed_slot_opt_out')::boolean, freed_slot_opt_out),
      join_ride_id = coalesce(v_join_ride_id, join_ride_id),
      preferred_car_id = case when payload ? 'preferred_car_id' then v_preferred_car_id else preferred_car_id end,
      depart_anchor = v_depart_anchor, arrive_by = v_arrive_by,
      return_anchor = v_return_anchor, leave_dest_at = v_leave_dest_at, duration_locked = v_locked,
      fallback = v_fallback,
      keep_car_at_destination = v_keep_car,
      changed_since_solve = (v_week.phase not in ('open','solving'))
    where id = v_request_id
    returning status into v_status;
    perform set_config('app.request_anchors_explicit', 'off', true);
    perform set_config('app.duration_lock_explicit', 'off', true);
    -- REQ §13.169 (b): the new requester is no longer a companion of their own request (the form sends the rest).
    if v_requester_changed then
      delete from public.request_companions where request_id = v_request_id and profile_id = v_requester_id;
    end if;

    if v_week.phase in ('solving','published','live') then
      perform public.enqueue_notification(s.profile_id, 'request_changed', v_department_id, v_week_start,
        jsonb_build_object('requestId', v_request_id::text), jsonb_build_object('request_id', v_request_id),
        format('request_changed:%s:%s', v_request_id, now()))
      from public.sadranim_of(v_department_id, v_week_start) as s(profile_id);
    end if;
    if not v_form_notice then
      -- QA run 27 B1: a published edit is told once, at the end, with the car it ended on
      if v_published_edit then v_by_sadran_deferred := true;
      else perform public._notify_request_edited_by_manager(v_request_id, v_actor); end if;
    end if;
  end if;

  perform set_config('app.reset_request_baseline','off',true);
  if payload ? 'ride_description' or payload ? 'guest_passenger_names' then
    if payload ? 'ride_description' and jsonb_typeof(payload->'ride_description') not in ('string','null') then raise exception 'invalid_ride_description';end if;
    if payload ? 'guest_passenger_names' and jsonb_typeof(payload->'guest_passenger_names') not in ('array','null') then raise exception 'invalid_passenger_names';end if;
    if payload ? 'guest_passenger_names' and jsonb_typeof(payload->'guest_passenger_names')='array' and exists(
      select 1 from jsonb_array_elements(payload->'guest_passenger_names') value where jsonb_typeof(value)<>'string') then raise exception 'invalid_passenger_names';end if;
    update public.requests set ride_description=case when payload ? 'ride_description' then payload->>'ride_description' else ride_description end,
      guest_passenger_names=case when payload ? 'guest_passenger_names' then array(select jsonb_array_elements_text(case when payload->'guest_passenger_names'='null'::jsonb then '[]'::jsonb else payload->'guest_passenger_names' end)) else guest_passenger_names end
      where id=v_request_id;
  end if;
  if payload ? 'companion_ids' then
    if jsonb_typeof(payload->'companion_ids') not in ('array','null') then raise exception 'invalid_companions';end if;
    select array_agg(value::uuid) into v_companion_ids from jsonb_array_elements_text(case when payload->'companion_ids'='null'::jsonb then '[]'::jsonb else payload->'companion_ids' end);
    if cardinality(v_companion_ids)>20 or cardinality(v_companion_ids)<>(select count(distinct id) from unnest(v_companion_ids) id)
      or exists(select 1 from unnest(v_companion_ids) candidate(profile_id) where candidate.profile_id=v_requester_id or not exists(
        select 1 from public.profiles p join public.department_members dm on dm.profile_id=p.id where p.id=candidate.profile_id
        and p.approval_status='approved' and dm.department_id=v_department_id and dm.removed_at is null)) then raise exception 'invalid_companions';end if;
    -- DP1-3 (owner 2026-11-26): a newly named companion who already has a request or a ride at these hours is asked
    -- about first, with the shared "busy" question (`person_busy`; the form sends again with `overlap_confirmed`).
    -- Going ahead is fine: one person on two requests of a ride counts once (DP1-2).
    -- (not in a probe: the form's real save asks right after)
    if not v_overlap_confirmed and v_series_id is null and v_depart_at is not null
       and not coalesce((payload ->> 'probe_only')::boolean, false) then
      declare v_new_comp uuid;
      begin
        for v_new_comp in select c.id from unnest(v_companion_ids) c(id)
                           where not exists (select 1 from public.request_companions rc
                                              where rc.request_id = v_request_id and rc.profile_id = c.id)
                           order by c.id loop
          perform public._assert_person_free(v_new_comp, public.request_span(v_depart_at, v_return_at), null, v_request_id, false);
          if coalesce(current_setting('app.person_busy', true), '') <> 'allow' and exists (
               select 1 from public.requests oq
                where oq.id <> v_request_id and oq.department_id = v_department_id and oq.series_id is null
                  and oq.status not in ('withdrawn', 'cancelled', 'denied', 'external')
                  and (oq.requester_id = v_new_comp
                       or exists (select 1 from public.request_companions c where c.request_id = oq.id and c.profile_id = v_new_comp))
                  and public.request_span(oq.depart_at, oq.return_at) && public.request_span(v_depart_at, v_return_at)) then
            raise exception 'person_busy' using errcode = 'P0001',
              detail = jsonb_build_object('person_id', v_new_comp,
                'name', (select full_name from public.profiles where id = v_new_comp), 'rides', '[]'::jsonb)::text;
          end if;
        end loop;
      end;
    end if;
    -- DP1-5 (owner 2026-11-26): a companion taken off in the form hears it, and so does the driver, with the same notices
    -- as "הוצא" on the ride sheet (remove_ride_person) - unless they still ride the same way through another entry.
    declare
      v_gone uuid; v_on record; v_by text; v_route text; v_dest text; v_gone_name text;
    begin
      for v_gone in select rc.profile_id from public.request_companions rc
                    where rc.request_id = v_request_id and not (rc.profile_id = any(coalesce(v_companion_ids, '{}'::uuid[]))) loop
        select full_name into v_gone_name from public.profiles where id = v_gone;
        for v_on in select r.id, r.department_id, r.week_start, r.driver_id, r.origin_id, r.destination_id, rr.leg
                    from public.ride_requests rr join public.rides r on r.id = rr.ride_id
                    where rr.request_id = v_request_id and r.status <> 'cancelled'
                    union all
                    -- DP1-8: a ride this save released (see app.edit_released_rides above)
                    select r.id, r.department_id, r.week_start, r.driver_id, r.origin_id, r.destination_id, 'both'::public.ride_leg
                    from public.rides r
                    where r.id::text = any(string_to_array(nullif(current_setting('app.edit_released_rides', true), ''), ','))
                      and not exists (select 1 from public.ride_requests x where x.ride_id = r.id and x.request_id = v_request_id) loop
          continue when v_gone is not distinct from v_on.driver_id or exists (
            select 1 from public.ride_requests o join public.requests oq on oq.id = o.request_id
            where o.ride_id = v_on.id and o.request_id <> v_request_id and (v_on.leg = 'both' and o.leg = 'both' or v_on.leg <> 'both' and o.leg in ('both', v_on.leg))
              and (oq.requester_id = v_gone or exists (select 1 from public.request_companions c where c.request_id = oq.id and c.profile_id = v_gone))
            union all
            select 1 from public.ride_passengers rp where rp.ride_id = v_on.id and rp.person_id = v_gone
              and (v_on.leg = 'both' and rp.leg = 'both' or v_on.leg <> 'both' and rp.leg in ('both', v_on.leg)));
          select full_name into v_by from public.profiles where id = v_actor;
          select name into v_dest from public.destinations where id = v_on.destination_id;
          v_route := public.route_label(v_on.department_id, v_on.origin_id, null, v_on.destination_id, null);
          if v_gone is distinct from v_actor then
            perform public.enqueue_notification(v_gone, 'outcome_changed', v_on.department_id, v_on.week_start,
              jsonb_build_object('byName', coalesce(v_by, ''), 'destination', coalesce(v_dest, ''), 'route', coalesce(v_route, '')),
              jsonb_build_object('variant', 'passenger_removed_you', 'ride_id', v_on.id),
              format('passenger_removed_you:%s:%s:%s', v_on.id, v_gone, clock_timestamp()));
          end if;
          if v_on.driver_id is not null and v_on.driver_id is distinct from v_actor then
            perform public.enqueue_notification(v_on.driver_id, 'outcome_changed', v_on.department_id, v_on.week_start,
              jsonb_build_object('byName', coalesce(v_by, ''), 'names', coalesce(v_gone_name, '')),
              jsonb_build_object('variant', 'passengers_removed', 'ride_id', v_on.id),
              format('passengers_removed:%s:%s:%s', v_on.id, v_gone, clock_timestamp()));
          end if;
        end loop;
      end loop;
    end;
    delete from public.request_companions where request_id=v_request_id;
    insert into public.request_companions(request_id,profile_id) select v_request_id,id from unnest(v_companion_ids) id;
  end if;
  if payload ? 'guest_passenger_names' or payload ? 'companion_ids' then perform public.assert_named_passenger_counts(v_request_id);end if;

  -- REQ §13.93 "Multi-stop rides": payload `stops` replaces the request's whole set, in route
  -- order per leg; absent key = leave existing stops untouched (same convention as `notes`).
  if payload ? 'stops' then
    perform public.replace_request_stops(v_request_id, v_department_id, v_return_at is not null, payload -> 'stops');
  end if;

  -- REQ item 246 h: `riders` = who of this request gets on / off where per direction, the complete list (absent = untouched;
  -- rows equal to the whole ride are not stored).
  if payload ? 'riders' then
    perform public.replace_request_riders(v_request_id, v_department_id, payload -> 'riders');
  end if;

  -- REQ item 248 (owner 2026-11-17): someone on the ride gets on or off at a place the edit took off the route (a removed
  -- stop): never dropped silently. Nothing is saved until the editor said yes (`riders_off_route_ok`); then they ride from
  -- the start / to the end of that way and the change notice says so.
  if v_request_id is not null then
    v_off_route := public._riders_off_route(v_request_id);
    if jsonb_array_length(v_off_route) > 0 then
      if not coalesce((payload ->> 'riders_off_route_ok')::boolean, false) then
        raise exception 'riders_off_route' using errcode = 'P0001', detail = jsonb_build_object('riders', v_off_route)::text;
      end if;
      perform public._clear_riders_off_route(v_request_id, v_off_route);
    end if;
  end if;

  -- REQ §13.112 (a)/(b): plan B / "אסתדר" (validated against the row just written; keys absent = keep, moved with the day).
  if payload ? 'fallback' or payload ? 'alternative' or (v_is_edit and v_fallback <> 'none') then
    perform public._save_request_alternative(v_request_id, payload, v_prev_depart);
  end if;

  -- REQ §13.93: a requester who does not drive, and has no driving companion on board,
  -- may only file a הקפצה (drop_off) -- checked after companions are written above.
  if v_trip_type <> 'drop_off' then
    v_eligible_driver := public.eligible_leg_driver(v_request_id);
    if v_eligible_driver is null then
      raise exception 'non_driver_needs_drop_off' using errcode = 'P0001';
    end if;
  end if;

  -- Duplicate detection (warn, never block, REQ §5.3).
  if exists (
    select 1 from public.requests q
    where q.requester_id = v_requester_id and q.id <> v_request_id and q.status not in ('withdrawn','cancelled','denied','external')
      and q.department_id = v_department_id
      -- REQ §13.77: the legs of one multi-day series overlap each other by construction.
      and (v_series_id is null or q.series_id is distinct from v_series_id)
      and public.request_span(q.depart_at, q.return_at) && public.request_span(v_depart_at, v_return_at)
  ) then
    v_warnings := v_warnings || '"DUPLICATE_OVERLAP"'::jsonb;
    v_own_overlap := v_series_id is null;
  end if;
  -- REQ §13.100 (QB8): an overlapping ride the member already has (driver, or named on a reservation),
  -- not only an overlapping request.
  -- REQ §13.176: only the member's own part of that ride counts (a pickup on the way back leaves the morning free).
  if v_series_id is null and not v_own_overlap and (
    exists (select 1 from public._person_busy_rides(v_requester_id, public.request_span(v_depart_at, v_return_at), null, v_request_id, false) b
            join public.rides r on r.id = b.ride_id where r.department_id = v_department_id)
    or (v_join_ride_id is not null and exists (
      select 1 from public._person_busy_rides(v_requester_id, (select tstzrange(j.starts_at, j.ends_at, '[)') from public.rides j where j.id = v_join_ride_id),
                                              v_join_ride_id, v_request_id, false) b
      join public.rides r on r.id = b.ride_id where r.department_id = v_department_id))
  ) then
    v_warnings := v_warnings || '"DUPLICATE_OVERLAP"'::jsonb;
    v_own_overlap := true;
  end if;

  -- REQ §13.101 (g): name the member's own overlapping requests/rides so the form can offer to cancel one.
  if v_series_id is null then
    select coalesce(jsonb_agg(x.o), '[]'::jsonb) into v_overlaps from (
      select jsonb_build_object('request_id', y.request_id, 'ride_id', y.ride_id) as o from (
        select q.id as request_id,
               (select rr.ride_id from public.ride_requests rr join public.rides r on r.id = rr.ride_id
                 where rr.request_id = q.id and r.status not in ('cancelled', 'draft') order by r.starts_at limit 1) as ride_id
        from public.requests q
        where q.requester_id = v_requester_id and q.id <> v_request_id and q.department_id = v_department_id
          and q.status not in ('withdrawn','cancelled','denied','external')
          and public.request_span(q.depart_at, q.return_at) && public.request_span(v_depart_at, v_return_at)
        union
        select (select rr.request_id from public.ride_requests rr join public.requests rq on rq.id = rr.request_id
                 where rr.ride_id = r.id and rq.requester_id = v_requester_id order by rr.request_id limit 1), r.id
        from public.rides r
        where r.department_id = v_department_id
          and (r.id in (select b.ride_id from public._person_busy_rides(v_requester_id, public.request_span(v_depart_at, v_return_at), null, v_request_id, false) b)
           or (v_join_ride_id is not null and r.id in (select b.ride_id from public._person_busy_rides(v_requester_id,
                 (select tstzrange(j.starts_at, j.ends_at, '[)') from public.rides j where j.id = v_join_ride_id), v_join_ride_id, v_request_id, false) b)))
      ) y
    ) x;
  end if;

  -- Seat-fit warning (warn, never block).
  if not exists (
    select 1 from public.cars c join public.car_seat_configs csc on csc.car_id = c.id
    where c.department_id = v_department_id and c.status = 'active'
      and csc.adults >= coalesce((payload ->> 'adults')::smallint, 1)
      and csc.child_seats >= coalesce((payload ->> 'child_seats')::smallint, 0)
      and csc.boosters >= coalesce((payload ->> 'boosters')::smallint, 0)
  ) then
    v_warnings := v_warnings || '"NO_CAR_FITS_SEATS"'::jsonb;
  end if;
  -- REQ §13.101 (a): large luggage needs a car with a large trunk.
  if coalesce((payload ->> 'has_luggage')::boolean, false) and not exists (
    select 1 from public.cars c where c.department_id = v_department_id and c.status = 'active' and 'large_trunk' = any(c.features)
  ) then
    v_warnings := v_warnings || '"NO_CAR_FITS_LUGGAGE"'::jsonb;
  end if;
  -- REQ §13.200: a towing request needs a car with the hitch.
  if coalesce((payload ->> 'needs_tow_hitch')::boolean, false) and not exists (
    select 1 from public.cars c where c.department_id = v_department_id and c.status = 'active' and 'tow_hitch' = any(c.features)
  ) then
    v_warnings := v_warnings || '"NO_CAR_FITS_TOW_HITCH"'::jsonb;
  end if;

  -- REQ §13.111 (a): a member's own placement choices may waive their large-trunk requirement: a quick / car-now
  -- request (payload `ask_small_trunk`) and ask-to-join (`join_ride_id`) refuse with needs_large_trunk when a car
  -- without a large trunk would be the only way to place them, unless the payload carries `allow_small_trunk`.
  -- Plain submits (no flag) and the automatic placement stay strict.
  v_allow_small := coalesce((payload ->> 'allow_small_trunk')::boolean, false);
  v_ask_small := v_allow_small or coalesce((payload ->> 'ask_small_trunk')::boolean, false) or v_join_ride_id is not null;
  if v_join_ride_id is not null and (public.request_needs_large_trunk(v_request_id) or public.request_needs_tow_hitch(v_request_id)) then
    select r.car_id into v_join_car from public.rides r where r.id = v_join_ride_id;
    if v_join_car is not null and not public.car_meets_needs(v_join_car,
         case when public.request_needs_large_trunk(v_request_id) then 1 else 0 end,
         case when public.request_needs_tow_hitch(v_request_id) then 1 else 0 end) then
      if not v_allow_small then
        raise exception 'needs_large_trunk' using errcode = 'P0001', detail = public._small_trunk_detail(array[v_request_id], v_join_car);
      end if;
      update public.requests set luggage_waived_at = now(), luggage_waived_by = v_actor where id = v_request_id;
    end if;
  end if;

  -- "Ask to join" a temporary car: create + send the merge proposal straight to the owner (REQ §13.43).
  if v_join_ride_id is not null then
    select c.type, c.owner_id into v_join_car_type, v_join_owner
    from public.rides r join public.cars c on c.id = r.car_id where r.id = v_join_ride_id;
    if v_join_car_type = 'temporary' then
      perform public.create_proposal(v_request_id, v_join_ride_id, 'merge',
        jsonb_build_object('ride_id', v_join_ride_id, 'legs', jsonb_build_array(
          jsonb_build_object('leg', 'both', 'ride_id', v_join_ride_id, 'car_mode', 'passenger'))),
        'ASK_TO_JOIN_TEMP_CAR', array[v_join_owner], 'ask_to_join');
    end if;
  end if;

  -- REQ §13.135 (c): a private car chosen in the form takes the round trip at once, in any week phase (never another
  -- car instead); a busy car refuses the submit so the member can pick other times.
  -- REQ §13.206: a one-way trip too - the ride ends after the route time and leaves the car at the destination, so
  -- both ends must be list places (place_request_on_car then also checks the car stands at the origin).
  if v_preferred_car_id is not null and v_trip_type in ('round_trip', 'one_way') and v_series_id is null and v_join_ride_id is null
     and coalesce((payload->>'reserve_missing_driver')::boolean, false) = false
     and exists (select 1 from public.cars c join public.requests q on q.id = v_request_id
                 where c.id = v_preferred_car_id and c.type = 'temporary' and c.status = 'active'
                   and (public.may_use_private_car(c.id, v_actor, v_week_start) or public.may_use_private_car(c.id, q.requester_id, v_week_start) or public.may_use_private_car(c.id, q.filed_by, v_week_start))) then
    v_own_car := v_preferred_car_id;
    if (v_depart_at at time zone 'Asia/Jerusalem')::date < (now() at time zone 'Asia/Jerusalem')::date then raise exception 'ride_in_past' using errcode = 'P0001'; end if;   -- ED1
    v_own_turnaround := coalesce(public.required_turnaround_minutes(v_department_id, v_week_start), 30);
    v_own_end := v_return_at;
    if v_trip_type = 'one_way' then
      if v_depart_at is null or exists (select 1 from public.requests q where q.id = v_request_id
                                         and (q.origin_id is null or q.destination_id is null)) then
        raise exception 'own_car_one_way_place' using errcode = 'P0001';
      end if;
      v_own_end := greatest(public._round_up_ride_end(v_depart_at,
        v_depart_at + make_interval(mins => greatest(coalesce(public.request_leg_route_minutes(v_request_id, 'out'), 30), 0))),
        v_depart_at + interval '15 minutes');
    end if;
    if exists (select 1 from public.rides r where r.car_id = v_own_car and r.status <> 'cancelled'
               and not exists (select 1 from public.ride_requests rr where rr.ride_id = r.id and rr.request_id = v_request_id)
               and tstzrange(r.starts_at, r.blocked_until, '[)') && tstzrange(v_depart_at, v_own_end + make_interval(mins => v_own_turnaround), '[)'))
       or exists (select 1 from public.car_maintenance_blocks b where b.car_id = v_own_car
               and tstzrange(b.starts_at, b.ends_at, '[)') && tstzrange(v_depart_at, v_own_end, '[)')) then
      raise exception 'own_car_not_free' using errcode = 'P0001';
    end if;
  end if;

  -- Placement on submit (REQ §13.93/§13.94): only round_trip and an explicit one_way ("I take the
  -- car") go through try_auto_approve() once a week is published/live. Every drop_off, with or
  -- without a pickup, is two separate trips for the Sadran/solver: waitlisted in a live week.
  -- REQ §13.176 (owner 2026-11-01): an overlap with the member's own ride or request is a question - for whoever files
  -- it, the member or someone on their behalf - never a quiet trip to the waiting list for the Sadran. Confirmed
  -- (`overlap_confirmed`), the request is placed like any other. Inside an edit's trial placement nobody is asked yet:
  -- the trial notes it (`overlap_unasked`) and the edit asks only when the new hours would really be placed.
  if v_own_overlap and not v_overlap_confirmed
     and v_week.phase in ('published', 'live') and v_trip_type in ('round_trip', 'one_way') then
    if coalesce(current_setting('app.edit_probe_inner', true), 'off') = 'on' then
      v_overlap_unasked := true;
    else
      perform public._ask_request_overlap(v_requester_id, v_depart_at, v_return_at, v_request_id);
    end if;
  end if;
  if v_guest_stays then
    -- R20B8: nothing to place; the ride is unchanged (the Sadran got request_changed with the update above)
    -- R21B2: and nobody rides differently, so the request form's "ride edited" notice of this save is dropped
    perform set_config('app.ride_edit_before',
      (coalesce(nullif(current_setting('app.ride_edit_before', true), ''), '{}')::jsonb - v_request_id::text)::text, true);
    v_auto_result := jsonb_build_object('status', v_existing.status, 'reason', 'GUEST_STAYS',
      'ride_id', (select rr.ride_id from public.ride_requests rr join public.rides r on r.id = rr.ride_id
                  where rr.request_id = v_request_id and r.status <> 'cancelled' order by r.starts_at limit 1));
  elsif v_host_resize is not null then
    -- R22B7: the same ride on the same car at the new hours; its riders keep their parts (the form's `ride_edited`
    -- notice tells them the ride's new hours)
    update public.rides set starts_at = (v_host_resize ->> 'starts_at')::timestamptz, ends_at = (v_host_resize ->> 'ends_at')::timestamptz
    where id = (v_host_resize ->> 'ride_id')::uuid;
    -- R24S1: the trips riding on a moved hour hear the new hours
    perform public._notify_host_resize_guests((v_host_resize ->> 'ride_id')::uuid, v_host_resize -> 'guests',
      (v_host_resize ->> 'old_starts_at')::timestamptz, (v_host_resize ->> 'old_ends_at')::timestamptz);
    v_auto_result := jsonb_build_object('status', 'assigned', 'reason', 'HOST_RESIZED',
      'ride_id', (v_host_resize ->> 'ride_id')::uuid, 'car_id', (v_host_resize ->> 'car_id')::uuid);
    -- the hours the ride gives up are offered (R21B6: an earlier start, or an earlier end when the car comes back)
    if (v_host_resize ->> 'starts_at')::timestamptz > (v_host_resize ->> 'old_starts_at')::timestamptz then
      perform public._offer_freed_time((v_host_resize ->> 'ride_id')::uuid, (v_host_resize ->> 'car_id')::uuid,
        (v_host_resize ->> 'old_starts_at')::timestamptz, (v_host_resize ->> 'starts_at')::timestamptz,
        (v_host_resize ->> 'origin_id')::uuid, 'shorten', false, (v_host_resize ->> 'ride_id')::uuid);
    end if;
    if (v_host_resize ->> 'ends_at')::timestamptz < (v_host_resize ->> 'old_ends_at')::timestamptz
       and (v_host_resize ->> 'brings_back')::boolean then
      perform public._offer_freed_time((v_host_resize ->> 'ride_id')::uuid, (v_host_resize ->> 'car_id')::uuid,
        (v_host_resize ->> 'ends_at')::timestamptz, (v_host_resize ->> 'old_ends_at')::timestamptz,
        (v_host_resize ->> 'origin_id')::uuid, 'shorten', false, (v_host_resize ->> 'ride_id')::uuid);
    end if;
  elsif coalesce((payload->>'reserve_missing_driver')::boolean,false) then
    v_auto_result:=public.reserve_live_one_way_slot(v_request_id);
    perform public.enqueue_notification(s.profile_id,'waitlisted_request',v_department_id,v_week_start,
      jsonb_build_object('requestId',v_request_id::text),jsonb_build_object('request_id',v_request_id,'ride_id',v_auto_result->>'ride_id'),
      format('waitlisted_request:%s',v_request_id)) from public.sadranim_of(v_department_id,v_week_start) as s(profile_id)
    where coalesce(current_setting('app.late_request_notice', true), 'off') <> 'on';
  elsif v_own_car is not null then
    -- REQ §13.135 (c): on the chosen private car (pending proposals of the request are settled like place_on_own_car).
    perform set_config('app.audit_reason', 'own_car_from_form', true);
    update public.proposals p set status = 'withdrawn'
    where p.status in ('draft', 'sent')
      and (p.request_id = v_request_id or exists (select 1 from public.proposal_parties pp where pp.proposal_id = p.id and pp.request_id = v_request_id));
    v_edit_prev_sys := coalesce(nullif(current_setting('app.system_status_transition', true), ''), 'off');
    perform set_config('app.system_status_transition', 'on', true);
    v_edit_ride := public.place_request_on_car(v_request_id, v_own_car, false, v_actor, null, null, null, 'OWN_CAR');
    perform set_config('app.system_status_transition', v_edit_prev_sys, true);
    v_auto_result := jsonb_build_object('status', 'assigned', 'reason', 'OWN_CAR', 'ride_id', v_edit_ride, 'car_id', v_own_car);
    select full_name into v_own_by from public.profiles where id = v_actor;
    perform public.enqueue_notification(s.profile_id, 'outcome_changed', v_department_id, v_week_start,
      jsonb_build_object('byName', coalesce(v_own_by, ''), 'route', coalesce(public.request_route_label(v_request_id), ''),
        'day', public.day_date_label(v_depart_at), 'car', (select name from public.cars where id = v_own_car)),
      jsonb_build_object('variant', 'own_car_placed', 'request_id', v_request_id, 'ride_id', v_edit_ride,
        'url', format('/sadran/%s/%s/board', v_department_id, v_week_start)),
      format('own_car_placed:%s:%s:%s', v_request_id, s.profile_id, clock_timestamp()))
    from public.sadranim_of(v_department_id, v_week_start) as s(profile_id)
    where s.profile_id is distinct from v_actor and v_week.phase in ('published', 'live');
  elsif v_series_id is not null then
    -- REQ §13.77: placement is all-or-nothing across every leg — try_auto_approve_series()
    -- is called once by submit_series_request() after the last leg exists.
    v_auto_result := null;
  elsif v_join_ride_id is not null and v_week.phase in ('published', 'live') then
    -- R3B10: the member asked for THIS ride; no other car is ever picked for them.
    if v_week.phase = 'live' then
      perform set_config('app.system_status_transition', 'on', true);
      update public.requests set status = 'waitlisted', status_reason = 'ASK_TO_JOIN' where id = v_request_id;
      perform set_config('app.system_status_transition', 'off', true);
    end if;
    if v_join_car_type is distinct from 'temporary' then
      perform public.enqueue_notification(s.profile_id, 'waitlisted_request', v_department_id, v_week_start,
        jsonb_build_object('requestId', v_request_id::text, 'rideLabel', public._ask_to_join_ride_label(v_join_ride_id)),
        jsonb_build_object('request_id', v_request_id, 'variant', 'ask_to_join'),
        format('waitlisted_request:%s', v_request_id))
      from public.sadranim_of(v_department_id, v_week_start) as s(profile_id)
      where coalesce(current_setting('app.late_request_notice', true), 'off') <> 'on';
    end if;
    v_auto_result := jsonb_build_object('status', case when v_week.phase = 'live' then 'waitlisted' else 'submitted' end,
      'reason', 'ASK_TO_JOIN');
  elsif v_week.phase in ('published','live')
    and v_trip_type in ('round_trip', 'one_way') then
    -- REQ §13.111 (a): the strict placement (it already prefers a large-trunk car) is tried first; only when it finds
    -- no car and a car without a large trunk would take the request is the member asked ("לשבץ בכל זאת?").
    if v_ask_small and (public.request_needs_large_trunk(v_request_id) or public.request_needs_tow_hitch(v_request_id)) then
      v_small_car := public._small_trunk_probe(v_request_id);
      if v_small_car is not null then
        if not v_allow_small then
          raise exception 'needs_large_trunk' using errcode = 'P0001', detail = public._small_trunk_detail(array[v_request_id], v_small_car);
        end if;
        update public.requests set luggage_waived_at = now(), luggage_waived_by = v_actor where id = v_request_id;
        v_waived_here := true;
      end if;
    end if;
    -- REQ §13.127 (c): an edited round trip that was booked on a private car goes back on that car when it still
    -- fits (try_auto_approve only knows shared cars); place_request_on_car checks the owner's consent.
    -- REQ §13.206: so does a one-way trip.
    if v_published_edit and v_old_edit_car is not null
       and exists (select 1 from public.cars c where c.id = v_old_edit_car and c.type = 'temporary') then
      v_edit_prev_sys := coalesce(nullif(current_setting('app.system_status_transition', true), ''), 'off');
      perform set_config('app.system_status_transition', 'on', true);
      begin
        v_edit_ride := public.place_request_on_car(v_request_id, v_old_edit_car, false, v_actor, null, null, null, 'OWN_CAR');
      exception when others then
        v_edit_ride := null;
      end;
      perform set_config('app.system_status_transition', v_edit_prev_sys, true);
      if v_edit_ride is not null then
        v_auto_result := jsonb_build_object('status', 'assigned', 'reason', 'OWN_CAR', 'ride_id', v_edit_ride, 'car_id', v_old_edit_car);
      end if;
    end if;
    if v_auto_result is null then
      -- REQ §13.211: a NEW one-way request that no car takes only because the trip would leave the car at the
      -- destination asks the member (`car_stays_away`, nothing is filed; the form opts in with `car_away_ask`) and is
      -- placed once they said yes (`allow_car_away`). A "no" files it the usual way, to wait for the Sadran.
      if v_trip_type = 'one_way' and (payload ->> 'request_id') is null and coalesce((payload ->> 'allow_car_away')::boolean, false) then
        perform set_config('app.car_stays_away', 'any', true);
      end if;
      v_auto_result := public.try_auto_approve(v_request_id);
      perform set_config('app.car_stays_away', '', true);
      if v_trip_type = 'one_way' and (payload ->> 'request_id') is null and coalesce(v_auto_result ->> 'status', '') <> 'assigned'
         and coalesce((payload ->> 'car_away_ask')::boolean, false) and not coalesce((payload ->> 'allow_car_away')::boolean, false) then
        begin
          perform set_config('app.car_stays_away', 'any', true);
          perform set_config('app.system_status_transition', 'on', true);
          update public.requests set status = 'submitted', status_reason = null where id = v_request_id;
          v_probe_away := public.try_auto_approve(v_request_id);
          raise exception 'release_probe_rollback' using errcode = 'PXRP1';
        exception when sqlstate 'PXRP1' then
          null;
        end;
        perform set_config('app.car_stays_away', '', true);
        if coalesce(v_probe_away ->> 'status', '') = 'assigned' then
          v_away_car := (v_probe_away ->> 'car_id')::uuid;
          raise exception 'car_stays_away' using errcode = 'P0001', detail = jsonb_build_object(
            'car_name', (select c.name from public.cars c where c.id = v_away_car),
            'next_ride', public.car_next_ride_origin(v_away_car, v_depart_at) is not null)::text;
        end if;
      end if;
    end if;
    if v_waived_here and coalesce(v_auto_result ->> 'status', '') <> 'assigned' then
      update public.requests set luggage_waived_at = null, luggage_waived_by = null where id = v_request_id;
    end if;
  elsif v_week.phase in ('published', 'live') and v_trip_type = 'drop_off' and v_keep_car and v_series_id is null then
    -- REQ §13.126 g: both legs on ONE car, connected (assert_car_chain → connect_drop_off_legs keeps the car waiting at the
    -- destination for a keep-car request); the old booking's car first, then the preferred one. None takes both legs on
    -- one car -> the waiting list (block below).
    v_edit_ride := null;
    v_edit_prev_sys := coalesce(nullif(current_setting('app.system_status_transition', true), ''), 'off');
    perform set_config('app.system_status_transition', 'on', true);
    for v_keep_car_id in
      select c.id from public.cars c
      where c.department_id = v_department_id and c.status = 'active' and c.type = 'shared'
      order by (c.id = v_old_edit_car) desc nulls last, (c.id = v_preferred_car_id) desc nulls last, c.id
    loop
      begin
        v_edit_ride := public.place_request_on_car(v_request_id, v_keep_car_id, false, v_actor, null, null, null, 'AUTO_APPROVED_FREE_CAR');
        if coalesce(array_length(public.request_covered_legs(v_request_id), 1), 0) < 2
           or exists (select 1 from public.ride_requests rr join public.rides r on r.id = rr.ride_id
                      where rr.request_id = v_request_id and r.status <> 'cancelled' and r.car_id <> v_keep_car_id) then
          raise exception 'keep_car_both_legs' using errcode = 'PXKC1';
        end if;
        exit;
      exception when others then
        v_edit_ride := null;
      end;
    end loop;
    perform set_config('app.system_status_transition', v_edit_prev_sys, true);
    if v_edit_ride is not null then
      v_auto_result := jsonb_build_object('status', 'assigned', 'reason', 'AUTO_APPROVED_FREE_CAR', 'ride_id', v_edit_ride, 'car_id', v_keep_car_id);
    else
      perform set_config('app.system_status_transition', 'on', true);
      update public.requests set status = 'waitlisted', status_reason = 'WAITLISTED_NO_CAR' where id = v_request_id;
      perform set_config('app.system_status_transition', v_edit_prev_sys, true);
      v_auto_result := jsonb_build_object('status', 'waitlisted', 'reason', 'WAITLISTED_NO_CAR');
    end if;
  elsif v_published_edit and v_trip_type = 'drop_off' then
    -- Owner 2026-10-11: a member's edit into (or of) a הקפצה on a published/live day is placed when a car
    -- is free — the old booking's car first, then any free shared car — like the Sadran's trip-type switch
    -- (R8B12, REQ §13.117). Only when no car takes it does it go to the waiting list (block below).
    v_edit_ride := null;
    -- place_request_on_car moves the member's own request to `assigned` — a system step (requests_status_guard).
    v_edit_prev_sys := coalesce(nullif(current_setting('app.system_status_transition', true), ''), 'off');
    perform set_config('app.system_status_transition', 'on', true);
    if v_old_edit_car is not null then
      begin
        v_edit_ride := public.place_request_on_car(v_request_id, v_old_edit_car, false, v_actor, null, null, null, 'AUTO_APPROVED_FREE_CAR');
      exception when others then
        v_edit_ride := null;
      end;
    end if;
    if v_edit_ride is null then
      v_edit_ride := public.place_request_on_any_free_car(v_request_id, v_actor, null, null, 'AUTO_APPROVED_FREE_CAR');
    end if;
    perform set_config('app.system_status_transition', v_edit_prev_sys, true);
    if v_edit_ride is not null then
      v_auto_result := jsonb_build_object('status', 'assigned', 'reason', 'AUTO_APPROVED_FREE_CAR', 'ride_id', v_edit_ride,
        'car_id', (select car_id from public.rides where id = v_edit_ride));
    end if;
  elsif v_week.phase in ('published', 'live') and v_trip_type = 'drop_off' and v_request_id is not null
    and public.is_day_public(v_department_id, v_week_start, (coalesce(v_depart_at, v_return_at) at time zone 'Asia/Jerusalem')::date)
    and public.place_request_on_any_free_car_as_system(v_request_id, v_actor) is not null then
    -- REQ §13.192 (HK1, owner 2026-11-07): a NEW הקפצה on a published day is placed like an edit into one (owner
    -- 2026-10-11): on a free shared car, else the waiting list (the branch below). A ride nobody drives yet is
    -- `needs_driver` (the request waits as UNMET_NEEDS_DRIVER) and the driver-wanted flow (REQ §13.170) finds one.
    select r.id, r.car_id, coalesce(bool_or(r.needs_driver) over (), false) into v_edit_ride, v_keep_car_id, v_needs_driver
    from public.ride_requests rr join public.rides r on r.id = rr.ride_id
    where rr.request_id = v_request_id and r.status <> 'cancelled' order by r.starts_at, r.id limit 1;
    if v_needs_driver then
      v_auto_result := jsonb_build_object('status', 'waitlisted', 'reason', 'UNMET_NEEDS_DRIVER', 'needs_driver', true,
        'ride_id', v_edit_ride, 'car_id', v_keep_car_id);
      perform public.enqueue_notification(s.profile_id, 'waitlisted_request', v_department_id, v_week_start,
        jsonb_build_object('requestId', v_request_id::text), jsonb_build_object('request_id', v_request_id, 'ride_id', v_edit_ride),
        format('waitlisted_request:%s', v_request_id))
      from public.sadranim_of(v_department_id, v_week_start) as s(profile_id)
      where coalesce(current_setting('app.late_request_notice', true), 'off') <> 'on'
        and s.profile_id is distinct from v_actor;
    else
      v_auto_result := jsonb_build_object('status', 'assigned', 'reason', 'AUTO_APPROVED_FREE_CAR', 'needs_driver', false,
        'ride_id', v_edit_ride, 'car_id', v_keep_car_id);
    end if;
  elsif v_week.phase = 'live' then
    perform set_config('app.system_status_transition', 'on', true);
    update public.requests set status = 'waitlisted', status_reason = 'WAITLISTED_ONE_WAY' where id = v_request_id;
    perform set_config('app.system_status_transition', 'off', true);
    perform public.enqueue_notification(s.profile_id, 'waitlisted_request', v_department_id, v_week_start,
      jsonb_build_object('requestId', v_request_id::text), jsonb_build_object('request_id', v_request_id),
      format('waitlisted_request:%s', v_request_id))
    from public.sadranim_of(v_department_id, v_week_start) as s(profile_id)
    where coalesce(current_setting('app.late_request_notice', true), 'off') <> 'on';
    v_auto_result := jsonb_build_object('status', 'waitlisted', 'reason', 'WAITLISTED_ONE_WAY');
  end if;

  -- REQ §13.101 (f): an edited request on a published/live day that found no car goes to the waiting list.
  if v_published_edit and not v_guest_stays and v_request_id is not null and coalesce(v_auto_result ->> 'status', '') <> 'assigned' then
    select status into v_status from public.requests where id = v_request_id;
    if v_status is distinct from 'waitlisted' then
      perform set_config('app.system_status_transition', 'on', true);
      update public.requests set status = 'waitlisted', status_reason = 'WAITLISTED_EDITED' where id = v_request_id;
      perform set_config('app.system_status_transition', 'off', true);
      -- R2Q1: an edited request joins an open overlapping group exactly like a late one.
      if public.join_waitlist_group(v_request_id) is not null then
        v_auto_result := coalesce(v_auto_result, '{}'::jsonb) || jsonb_build_object('reason', 'WAITLISTED_CONTESTED');
      end if;
      perform public.enqueue_notification(s.profile_id, 'waitlisted_request', v_department_id, v_week_start,
        jsonb_build_object('requestId', v_request_id::text), jsonb_build_object('request_id', v_request_id),
        format('waitlisted_request:%s', v_request_id))
      from public.sadranim_of(v_department_id, v_week_start) as s(profile_id)
    where coalesce(current_setting('app.late_request_notice', true), 'off') <> 'on'
      and s.profile_id is distinct from (select auth.uid());
      v_auto_result := coalesce(v_auto_result, '{}'::jsonb)
        || jsonb_build_object('status', 'waitlisted', 'reason', coalesce(v_auto_result ->> 'reason', 'WAITLISTED_EDITED'));
    end if;
    -- R6B13: the editor is told the edit was saved and the request now waits (nothing was said before).
    -- REQ §13.169 (c): a requester who did not make the form's edit gets the riders' `ride_edited` notice instead.
    if not v_form_notice or v_requester_id = v_actor then
    perform public.enqueue_notification(v_requester_id, 'outcome_changed', v_department_id, v_week_start,
      -- R20B14: a request that had no car before the edit does not say "the previous car was released".
      '{}'::jsonb, jsonb_build_object('variant', case when v_old_edit_car is null then 'edit_still_waitlisted' else 'edit_waitlisted' end,
        'request_id', v_request_id),
      format('edit_waitlisted:%s:%s', v_request_id, clock_timestamp()));
    end if;
  end if;

  if v_is_late and not v_guest_stays and coalesce(v_auto_result->>'status','') <> 'assigned' and v_series_id is null then
    -- R20B12: a multi-day request's one late notice is sent by submit_series_request, after its placement attempt.
    v_late_variant := case coalesce(v_auto_result->>'reason', '')
      when 'WAITLISTED_CONTESTED' then 'late_contested'
      when 'DUPLICATE_OVERLAP' then 'late_duplicate'
      when 'WAITLISTED_NO_CAR' then 'late_waitlisted'
      else case when coalesce(v_auto_result->>'status', '') = 'waitlisted' then 'late_waitlisted' else null end end;
    -- R5U5: a late ask-to-join is an ask-to-join (naming the ride asked), not a plain late request.
    if v_join_ride_id is not null then v_late_variant := 'ask_to_join'; end if;
    perform public.enqueue_notification(s.profile_id, 'late_request', v_department_id, v_week_start,
      jsonb_build_object('requestId', v_request_id::text)
        || case when v_join_ride_id is not null then jsonb_build_object('rideLabel', public._ask_to_join_ride_label(v_join_ride_id)) else '{}'::jsonb end,
      jsonb_build_object('request_id', v_request_id) || case when v_late_variant is null then '{}'::jsonb else jsonb_build_object('variant', v_late_variant) end,
      format('late_request:%s', v_request_id))
    from public.sadranim_of(v_department_id, v_week_start) as s(profile_id)
    -- R13B15: the Sadran who made the change is not told about it.
    where s.profile_id is distinct from (select auth.uid());
  end if;
  perform set_config('app.late_request_notice', 'off', true);

  -- R21B6: the released ride's hours that the new placement left free are offered now (as an edit, or a shortening)
  if v_published_edit and v_request_id is not null then perform public._offer_freed_after_edit(v_request_id); end if;
  -- R2B20: a post-publish edit that was placed straight away is confirmed to the member.
  perform set_config('app.edit_prefer_car', '', true);
  perform set_config('app.car_stays_away', '', true);
  perform set_config('app.edit_kept_rides', '', true);
  -- QA run 27 B1: the release told everyone on the old ride it was cancelled with their request; whoever is on the
  -- request's new ride did not lose it, so that notice is taken back before it is delivered (inbox and board-held) and
  -- the riders hear what changed instead (the request form's own save tells them already)
  if v_published_edit and coalesce(v_auto_result->>'status', '') in ('assigned', 'merged')
     and nullif(current_setting('app.edit_released_rides', true), '') is not null then
    select coalesce(array_agg(distinct s.x), '{}') into v_keep from (
      select v_requester_id as x
      union select rc.profile_id from public.request_companions rc where rc.request_id = v_request_id
      union select r.driver_id from public.ride_requests rr join public.rides r on r.id = rr.ride_id
        where rr.request_id = v_request_id and r.status <> 'cancelled'
      union select rp.person_id from public.ride_requests rr join public.rides r on r.id = rr.ride_id
        join public.ride_passengers rp on rp.ride_id = r.id
        where rr.request_id = v_request_id and r.status <> 'cancelled') s
     where s.x is not null;
    delete from public.notifications n
     where n.created_at = now() and n.event = 'outcome_changed' and n.data ->> 'variant' = 'ride_cancelled'
       and n.data ->> 'ride_id' = any (string_to_array(current_setting('app.edit_released_rides', true), ','))
       and n.recipient_id = any (v_keep);
    delete from public.held_notices h
     where h.updated_at = now() and h.event = 'outcome_changed' and h.data ->> 'variant' = 'ride_cancelled'
       and h.data ->> 'ride_id' = any (string_to_array(current_setting('app.edit_released_rides', true), ','))
       and h.recipient_id = any (v_keep);
    if v_rider_snap is not null then
      perform public._notify_ride_edited(v_request_id, v_rider_snap, array(
        select v_requester_id union select v_existing.filed_by
        union select rc.profile_id from public.request_companions rc where rc.request_id = v_request_id));
    end if;
  end if;
  if v_by_sadran_deferred then
    v_by_sadran_sent := public._notify_request_edited_by_manager(v_request_id, v_actor,
      case when coalesce(v_auto_result->>'status', '') = 'assigned' and v_old_edit_car is not null
             and (v_auto_result->>'car_id') is not null and (v_auto_result->>'car_id')::uuid <> v_old_edit_car
        then ' ' || public._frag('change.car', jsonb_build_object(
          'newCar', coalesce((select name from public.cars where id = (v_auto_result->>'car_id')::uuid), ''),
          'oldCar', coalesce((select name from public.cars where id = v_old_edit_car), ''))) || '.'
        else '' end);
  end if;
  if v_published_edit and coalesce(v_auto_result->>'status', '') = 'assigned' then
    -- R3B14: when the car changed, the confirmation says old -> new including the car.
    -- REQ §13.169 (c): only to a requester who made the form's edit themselves; the other riders get `ride_edited`.
    if (v_form_notice and v_requester_id is distinct from v_actor) or v_by_sadran_sent then
      null;   -- QA run 27 B1: the Sadran's "updated your request" already says it
    elsif v_old_edit_car is not null and (v_auto_result->>'car_id') is not null and (v_auto_result->>'car_id')::uuid <> v_old_edit_car then
      perform public.enqueue_notification(v_requester_id, 'outcome_changed', v_department_id, v_week_start,
        jsonb_build_object('changeLine', public._frag('change.car', jsonb_build_object(
          'newCar', coalesce((select name from public.cars where id = (v_auto_result->>'car_id')::uuid), ''),
          'oldCar', coalesce((select name from public.cars where id = v_old_edit_car), '')))),
        jsonb_build_object('variant', 'car_changed', 'request_id', v_request_id, 'ride_id', v_auto_result->>'ride_id'),
        format('edit_applied:%s:%s', v_request_id, clock_timestamp()));
    else
      perform public.enqueue_notification(v_requester_id, 'outcome_changed', v_department_id, v_week_start,
        '{}'::jsonb, jsonb_build_object('variant', 'edit_applied', 'request_id', v_request_id, 'ride_id', v_auto_result->>'ride_id'),
        format('edit_applied:%s:%s', v_request_id, clock_timestamp()));
    end if;
    -- R16B12: the member companions ride at the new hours too - each is told (never the person who edited).
    -- REQ §13.169 (c): a save from the request form tells them with `ride_edited` instead.
    if not v_form_notice and (v_existing.depart_at, v_existing.return_at) is distinct from (v_depart_at, v_return_at) then
      for v_companion in select c.profile_id from public.request_companions c
                         where c.request_id = v_request_id and c.profile_id is distinct from v_actor loop
        perform public.enqueue_notification(v_companion, 'outcome_changed', v_department_id, v_week_start,
          jsonb_build_object('byName', coalesce((select full_name from public.profiles where id = v_requester_id), ''),
            'route', coalesce(public.request_route_label(v_request_id), ''),
            'day', public.day_date_label(coalesce(v_existing.depart_at, v_existing.return_at)),
            'timeChange', public._time_change_line(v_existing.depart_at, v_existing.return_at, v_depart_at, v_return_at),
            'carLine', ''),
          jsonb_build_object('variant', 'time_changed', 'request_id', v_request_id, 'ride_id', v_auto_result->>'ride_id'),
          format('companion_time_changed:%s:%s:%s', v_request_id, v_companion, clock_timestamp()));
      end loop;
    end if;
  end if;

  -- R20 Q2: the host's guests stay on the ride when the new hours still fit them; for any other guest the editor is
  -- asked first (`host_edit_guests`, nothing changed) and answers per guest in `host_guests`.
  if jsonb_array_length(v_host_guests) > 0 then
    perform public._keep_guests_after_host_edit(v_request_id, v_host_guests, v_existing.status_reason);
  end if;

  -- R14B8: /my reads submitted until the day is published (REQ §13.109 a), so a member's form must not announce
  -- "you got car X" for it: the result keeps its fields (tests, the Sadran) and says `outcome_hidden`; the form then
  -- shows the plain "request sent" confirmation.
  if not coalesce(v_can_manage, false) and v_auto_result ? 'status'
     and v_auto_result->>'status' in ('assigned', 'merged', 'waitlisted', 'denied', 'external')
     and not public.is_day_public(v_department_id, v_week_start,
       (coalesce(v_depart_at, v_return_at) at time zone 'Asia/Jerusalem')::date) then
    v_auto_result := v_auto_result || jsonb_build_object('outcome_hidden', true);
  end if;

  return jsonb_build_object('request_id', v_request_id, 'is_late', v_is_late, 'warnings', v_warnings, 'overlaps', v_overlaps)
    || case when v_overlap_unasked then jsonb_build_object('overlap_unasked', true) else '{}'::jsonb end
    || coalesce(v_auto_result, '{}'::jsonb);
end;
$$;



