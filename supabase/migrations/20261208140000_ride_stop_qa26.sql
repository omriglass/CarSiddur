-- QA run 26 (owner 2026-12-08), REQ item 289:
--  B1  add_ride_passengers told a missing driver (a ride still looking for one) that someone joined: 23502.
--  S1/B2/B3  who is told about a new stop: each person's own get-on and get-off times on each leg, before and after
--      (not the whole span of the ride, which never moves): a whole-way rider whose arrival slips is told, a guest who
--      gets off before the stop is not, and the times are the real ones ("הגעה ל… ~13:40 במקום 13:30").
--  B5  one notice per person for a stop: the stop, who joined with it and their own time changes, merged with an
--      unread one from an earlier stop on the same ride (add_ride_passengers stays quiet inside add_ride_stop).
--  U5  someone added at the new stop is told where: "ירידה ב… ~13:20" / "עלייה ב… ~16:15".

insert into public.text_fragments (key, body) values
  ('ride_edit.arrive_time', 'הגעה ל{{place}} ~{{new}} במקום {{old}}'),
  ('ride_edit.pickup_time', 'איסוף מ{{place}} ~{{new}} במקום {{old}}'),
  ('ride_edit.alight_at', 'ירידה ב{{place}} ~{{time}}'),
  ('ride_edit.board_at', 'עלייה ב{{place}} ~{{time}}')
on conflict (key) do update set body = excluded.body, updated_at = now();

insert into public.notification_templates (event, channel, variant, title, body)
select 'outcome_changed'::public.notification_event, c::public.notification_channel, 'passenger_added_you_at',
  'נוספת לנסיעה', '{{byName}} הוסיף/ה אותך לנסיעה {{route}} ביום {{day}} · {{where}}'
from unnest(array['push', 'inbox']) c
on conflict do nothing;

-- Each person on the ride (a profile): per leg they ride, where and when they get on and off (the shown times).
-- {"<profile id>": {"out": {"b": idx, "a": idx, "bn": name, "an": name, "bt": eta, "at": eta}, "return": {...}}}
create or replace function public._ride_person_times(p_ride_id uuid) returns jsonb
language plpgsql stable security definer set search_path = public, pg_temp as $$
declare
  v_ride public.rides%rowtype; v_shown jsonb; v_pts jsonb; v_leg public.ride_leg; v_n int; v_r jsonb;
  v_b int; v_a int; v_pids uuid[]; v_pid uuid; v_cur jsonb; v_out jsonb := '{}'::jsonb; v_key text; v_req uuid;
begin
  select * into v_ride from public.rides where id = p_ride_id;
  if v_ride.id is null or v_ride.status = 'cancelled' then return '{}'::jsonb; end if;
  v_shown := public._ride_route_shown(p_ride_id);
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
revoke all on function public._ride_person_times(uuid) from public;

-- One person's own time changes between two _ride_person_times entries: "איסוף מ… ~X במקום Y", "הגעה ל… ~X במקום Y".
create or replace function public._ride_person_time_lines(p_before jsonb, p_after jsonb) returns text[]
language plpgsql stable security definer set search_path = public, pg_temp as $$
declare v_leg text; v_b jsonb; v_a jsonb; v_lines text[] := '{}';
begin
  foreach v_leg in array array['out', 'return'] loop
    v_b := p_before -> v_leg; v_a := p_after -> v_leg;
    continue when v_b is null or v_a is null;
    if date_trunc('minute', (v_b ->> 'bt')::timestamptz) is distinct from date_trunc('minute', (v_a ->> 'bt')::timestamptz) then
      v_lines := v_lines || public._frag('ride_edit.pickup_time', jsonb_build_object('place', coalesce(v_a ->> 'bn', ''),
        'new', public._hhmm((v_a ->> 'bt')::timestamptz), 'old', public._hhmm((v_b ->> 'bt')::timestamptz)));
    end if;
    if date_trunc('minute', (v_b ->> 'at')::timestamptz) is distinct from date_trunc('minute', (v_a ->> 'at')::timestamptz) then
      v_lines := v_lines || public._frag('ride_edit.arrive_time', jsonb_build_object('place', coalesce(v_a ->> 'an', ''),
        'new', public._hhmm((v_a ->> 'at')::timestamptz), 'old', public._hhmm((v_b ->> 'at')::timestamptz)));
    end if;
  end loop;
  return v_lines;
end $$;
revoke all on function public._ride_person_time_lines(jsonb, jsonb) from public;

-- The probe: who is told is now decided by each person's own get-on / get-off times (S1/B2/B3); the snapshot it
-- returns (times_before) is what add_ride_stop compares against after passengers are added.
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
  v_person record; v_span tstzrange; v_now jsonb; v_covers_ret boolean; v_count int; v_timing text;
begin
  select * into v_ride from public.rides where id = p_ride_id;
  select * into v_req from public.requests where id = v_base;
  select coalesce(ds.stop_minutes, 5), coalesce(ds.detour_limit_minutes, 20) into v_stop_min, v_lim
    from public.department_settings ds where ds.department_id = v_ride.department_id;
  v_stop_min := coalesce(v_stop_min, 5); v_lim := coalesce(v_lim, 20);
  v_timing := 'kept';   -- p_timing is no longer used (owner 2026-12-08: the hours are never adjusted)
  select count(*) into v_count from public.request_stops s where s.request_id = v_base and s.leg = p_leg;
  if p_after is null or p_after < 0 or p_after > v_count then raise exception 'invalid_ride_stop' using errcode = 'P0001'; end if;

  -- everyone's own get-on / get-off times before (the person adding excluded: they know)
  v_spans := public._ride_person_times(p_ride_id);
  if p_actor is not null then v_spans := v_spans - p_actor::text; end if;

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

  -- owner 2026-12-08: a stop never moves the ride's hours, and one that does not fit them is still added (the times
  -- along the way are shown as they come out)
  v_start := v_ride.starts_at; v_end := v_ride.ends_at;

  if v_err is null then
    -- the hours stay; the row is touched so its version moves with the route
    update public.rides set is_pinned = true, pin_reason = coalesce(pin_reason, 'MEMBER_EDIT') where id = p_ride_id;
    v_now := public._ride_person_times(p_ride_id);
    for v_person in select k from jsonb_object_keys(v_spans) k order by k loop
      if v_now -> v_person.k is null
         or cardinality(public._ride_person_time_lines(v_spans -> v_person.k, v_now -> v_person.k)) > 0 then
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
    'changed_ids', to_jsonb(v_changed), 'times_before', v_spans);
end $$;
revoke all on function public._ride_stop_probe(uuid, public.ride_leg, int, uuid, text, text, uuid) from public;

-- B1 + B5: add_ride_passengers never tells a missing driver, and stays quiet inside add_ride_stop (app.ride_stop_notices),
-- which sends one notice per person itself.
CREATE OR REPLACE FUNCTION "public"."add_ride_passengers"("p_ride_id" "uuid", "p_expected_version" integer, "p_passengers" "jsonb", "p_allow_busy" boolean DEFAULT false) RETURNS "void"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public', 'pg_temp'
    AS $$
declare
  v_ride public.rides%rowtype;
  v_actor uuid := (select auth.uid());
  v_actor_name text;
  v_destination_name text;
  v_route text;
  v_item jsonb;
  v_person_id uuid;
  v_child_id uuid;
  v_display_name text;
  v_seat_kind text;
  v_part text;
  v_existing_person_ids uuid[];
  v_existing_child_ids uuid[];
  v_served_person_ids uuid[];
  v_served_child_ids uuid[];
  v_seen_person_ids uuid[] := '{}';
  v_seen_child_ids uuid[] := '{}';
  v_accepted jsonb[] := '{}';
  v_added_names text[] := '{}';
  v_added_person_ids uuid[] := '{}';
  v_names_joined text;
  v_existing_a int; v_existing_c int; v_existing_b int;
  v_passengers_a int; v_passengers_c int; v_passengers_b int;
  v_new_a int := 0; v_new_c int := 0; v_new_b int := 0;
  v_chauffeur_bonus int;
  v_new_version int;
  v_match public.requests%rowtype;
  v_leg public.ride_leg;
  v_matched_route text;
  v_prev_flag text;
  v_seen_keys text[] := '{}';
  v_check_along boolean;
  v_merge_id uuid;
  v_check jsonb;
  v_checks jsonb := '{}'::jsonb;
  v_any_merge boolean := false;
  v_start timestamptz;
  v_end timestamptz;
begin
  select * into v_ride from public.rides where id = p_ride_id for update;
  if not found or v_ride.status = 'cancelled' then raise exception 'ride_not_found' using errcode = 'P0001'; end if;

  if not public.member_of(v_ride.department_id) then
    raise exception 'not_authorized' using errcode = 'P0001';
  end if;
  -- REQ §13.99: only a private car's owner adds people to it. REQ §13.127: and whoever the owner lent it to
  -- (anyone related to the ride, e.g. its driver).
  if not public.ride_related(p_ride_id, v_actor) then
    perform public.assert_private_car_owner_only(v_ride.car_id, v_actor, null);
  end if;
  if not (public.is_week_public(v_ride.department_id, v_ride.week_start) or public.can_manage_week(v_ride.department_id, v_ride.week_start)) then
    raise exception 'ride_week_not_public' using errcode = 'P0001';
  end if;

  if p_expected_version is null or v_ride.version <> p_expected_version then
    perform public.raise_stale_version();
  end if;

  if exists (select 1 from public.weeks where department_id = v_ride.department_id and week_start = v_ride.week_start and phase = 'archived') then
    raise exception 'week_archived' using errcode = 'P0001';
  end if;
  -- R22B8 (REQ §13.176): "yes, add them anyway" to the question below (a caller's own answer is kept)
  if p_allow_busy then perform public._person_busy_mode(true); end if;

  select array_agg(person_id) filter (where person_id is not null), array_agg(child_id) filter (where child_id is not null)
    into v_existing_person_ids, v_existing_child_ids
  from public.ride_passengers where ride_id = p_ride_id;

  select array_agg(distinct x) into v_served_person_ids
  from (
    select q.requester_id as x
    from public.ride_requests rr join public.requests q on q.id = rr.request_id
    where rr.ride_id = p_ride_id and q.requester_id is not null
    union
    select rc.profile_id as x
    from public.request_companions rc join public.ride_requests rr on rr.request_id = rc.request_id
    where rr.ride_id = p_ride_id
  ) served;

  select array_agg(distinct rc.child_id) into v_served_child_ids
  from public.request_children rc join public.ride_requests rr on rr.request_id = rc.request_id
  where rr.ride_id = p_ride_id;

  select coalesce(sum(case when seat_kind = 'adult' then 1 else 0 end), 0),
         coalesce(sum(case when seat_kind = 'child_seat' then 1 else 0 end), 0),
         coalesce(sum(case when seat_kind = 'booster' then 1 else 0 end), 0)
    into v_passengers_a, v_passengers_c, v_passengers_b
  from public.ride_passengers where ride_id = p_ride_id;

  select coalesce(sum(q.adults), 0), coalesce(sum(q.child_seats), 0), coalesce(sum(q.boosters), 0)
    into v_existing_a, v_existing_c, v_existing_b
  from public.ride_requests rr join public.requests q on q.id = rr.request_id
  where rr.ride_id = p_ride_id;

  v_chauffeur_bonus := case when v_ride.driver_id is not null
    and not exists (select 1 from public.ride_requests rr where rr.ride_id = p_ride_id and rr.role = 'driver')
    then 1 else 0 end;

  -- Validate every row and decide what to actually insert before writing anything —
  -- an invalid row anywhere in the payload rejects the whole call, but a merely-duplicate
  -- one is quietly dropped from the accepted set instead.
  for v_item in select * from jsonb_array_elements(coalesce(p_passengers, '[]'::jsonb))
  loop
    v_person_id := nullif(v_item ->> 'person_id', '')::uuid;
    v_child_id := nullif(v_item ->> 'child_id', '')::uuid;
    v_display_name := nullif(trim(coalesce(v_item ->> 'display_name', '')), '');
    v_seat_kind := v_item ->> 'seat_kind';
    -- REQ §13.176: which way the person rides (there / back / both, default both); their part of the ride follows it.
    v_part := coalesce(nullif(v_item ->> 'leg', ''), 'both');
    if v_part not in ('out', 'return', 'both') then
      raise exception 'invalid_ride_passenger' using errcode = 'P0001';
    end if;

    if v_person_id is not null and v_child_id is not null then
      raise exception 'invalid_ride_passenger' using errcode = 'P0001';
    end if;
    if v_display_name is null then
      raise exception 'invalid_ride_passenger' using errcode = 'P0001';
    end if;
    if v_seat_kind not in ('adult', 'child_seat', 'booster') then
      raise exception 'invalid_ride_passenger' using errcode = 'P0001';
    end if;
    -- REQ item 246 h: where they get on / off (places on the ride's route; none = all of the way)
    if not public._rider_place_ok(v_ride.department_id, nullif(v_item ->> 'board_place_id', '')::uuid, nullif(trim(v_item ->> 'board_place_text'), ''))
       or not public._rider_place_ok(v_ride.department_id, nullif(v_item ->> 'alight_place_id', '')::uuid, nullif(trim(v_item ->> 'alight_place_text'), '')) then
      raise exception 'invalid_ride_passenger' using errcode = 'P0001';
    end if;
    -- the way back's own places: only for a row riding both ways
    if not public._rider_place_ok(v_ride.department_id, nullif(v_item ->> 'return_board_place_id', '')::uuid, nullif(trim(v_item ->> 'return_board_place_text'), ''))
       or not public._rider_place_ok(v_ride.department_id, nullif(v_item ->> 'return_alight_place_id', '')::uuid, nullif(trim(v_item ->> 'return_alight_place_text'), ''))
       or (v_part <> 'both' and coalesce(v_item ->> 'return_board_place_id', v_item ->> 'return_board_place_text',
                                         v_item ->> 'return_alight_place_id', v_item ->> 'return_alight_place_text') is not null) then
      raise exception 'invalid_ride_passenger' using errcode = 'P0001';
    end if;

    if v_person_id is not null then
      if not exists (
        select 1 from public.profiles p join public.department_members dm on dm.profile_id = p.id
        where p.id = v_person_id and p.approval_status = 'approved'
          and dm.department_id = v_ride.department_id and dm.removed_at is null
      ) then
        raise exception 'invalid_ride_passenger' using errcode = 'P0001';
      end if;
      if v_person_id = any(coalesce(v_existing_person_ids, '{}'::uuid[]))
        or v_person_id = any(v_seen_person_ids)
        or v_person_id = any(coalesce(v_served_person_ids, '{}'::uuid[]))
      then
        continue;
      end if;
      v_seen_person_ids := v_seen_person_ids || v_person_id;
    elsif v_child_id is not null then
      if not exists (select 1 from public.children c where c.id = v_child_id and c.department_id = v_ride.department_id) then
        raise exception 'invalid_ride_passenger' using errcode = 'P0001';
      end if;
      if v_child_id = any(coalesce(v_existing_child_ids, '{}'::uuid[]))
        or v_child_id = any(v_seen_child_ids)
        or v_child_id = any(coalesce(v_served_child_ids, '{}'::uuid[]))
      then
        continue;
      end if;
      v_seen_child_ids := v_seen_child_ids || v_child_id;
    end if;

    -- PS1 (owner 2026-11-22): "+ נוסעים" adds the person, nothing more. Their own open request at these hours joins
    -- the ride only when the person adding was asked and said yes (`merge_request_id`, ride_add_matching_requests) -
    -- then as a merge, under the merge's own checks (route, detour, seats); refused = `merge_refused`, nothing written.
    v_match := null; v_leg := null;
    v_merge_id := nullif(v_item ->> 'merge_request_id', '')::uuid;
    if v_person_id is not null then
      select q.* into v_match from public.requests q where q.id = public._ride_matching_request(p_ride_id, v_person_id);
    end if;
    -- DP1-1b: joining from the request form's offer names its own request (join_ride_with_request): that one joins,
    -- even when it is not the one the hours-and-place match would pick (the offer is by distance, not by place)
    if v_merge_id is not null and v_person_id is not null
       and v_merge_id::text = coalesce(nullif(current_setting('app.join_from_request', true), ''), '-') then
      select q.* into v_match from public.requests q
      where q.id = v_merge_id and q.requester_id = v_person_id and q.status in ('submitted', 'waitlisted', 'proposed');
    end if;
    if v_merge_id is not null then
      if v_match.id is distinct from v_merge_id then
        raise exception 'invalid_ride_passenger' using errcode = 'P0001';
      end if;
      -- DP1-1b: joining from the offer takes the ride's hours (offered within ±2 h): a round trip rides both ways
      v_leg := case when v_merge_id::text = coalesce(nullif(current_setting('app.join_from_request', true), ''), '-')
                     and v_match.trip_shape = 'round_trip' and v_match.return_at is not null then 'both'::public.ride_leg
                    else public._ride_matching_leg(p_ride_id, v_merge_id) end;
      v_check := public._merge_check(p_ride_id, v_merge_id, v_leg);
      if not coalesce((v_check ->> 'ok')::boolean, false) then
        raise exception 'merge_refused' using errcode = 'P0001',
          detail = jsonb_build_object('person_id', v_person_id, 'name', v_display_name,
            'code', coalesce(v_check ->> 'code', public._merge_error_code(v_check ->> 'error')), 'needs', v_check -> 'needs')::text;
      end if;
      v_checks := v_checks || jsonb_build_object(v_merge_id::text, v_check);
    end if;

    -- R22B8 (owner 2026-11-22, REQ §13.176): a member already riding at these hours is asked about first, as a request
    -- or taking the wheel is ("כבר יש נסיעה אחרת בשעות האלה"; `person_busy`, `p_allow_busy` goes ahead). Not the ride
    -- this member's own request is leaving (join_other_ride), nor the open request that this seat serves.
    if v_person_id is not null then
      perform public._assert_person_free(v_person_id, tstzrange(v_ride.starts_at, v_ride.ends_at, '[)'), p_ride_id,
        coalesce(v_match.id, nullif(current_setting('app.join_from_request', true), '')::uuid));
    end if;

    if v_merge_id is not null then
      v_new_a := v_new_a + v_match.adults; v_new_c := v_new_c + v_match.child_seats; v_new_b := v_new_b + v_match.boosters;
    else
      case v_seat_kind
        when 'adult' then v_new_a := v_new_a + 1;
        when 'child_seat' then v_new_c := v_new_c + 1;
        when 'booster' then v_new_b := v_new_b + 1;
      end case;
    end if;

    v_accepted := v_accepted || jsonb_build_object(
      'person_id', v_person_id, 'child_id', v_child_id, 'display_name', v_display_name, 'seat_kind', v_seat_kind,
      'request_id', v_merge_id, 'leg', v_leg, 'part', v_part,
      'board_place_id', nullif(v_item ->> 'board_place_id', ''), 'board_place_text', nullif(trim(v_item ->> 'board_place_text'), ''),
      'alight_place_id', nullif(v_item ->> 'alight_place_id', ''), 'alight_place_text', nullif(trim(v_item ->> 'alight_place_text'), ''),
      'return_board_place_id', nullif(v_item ->> 'return_board_place_id', ''), 'return_board_place_text', nullif(trim(v_item ->> 'return_board_place_text'), ''),
      'return_alight_place_id', nullif(v_item ->> 'return_alight_place_id', ''), 'return_alight_place_text', nullif(trim(v_item ->> 'return_alight_place_text'), ''));
  end loop;

  -- REQ item 246 h: everyone on the ride as one number first (unchanged); only when that does not fit, the seats
  -- per direction and per stretch decide, after the rows are written (_ride_people_fit; refused = nothing written)
  v_check_along := not public.car_fits(v_ride.car_id,
       v_existing_a + v_chauffeur_bonus + v_passengers_a + v_new_a,
       v_existing_c + v_passengers_c + v_new_c,
       v_existing_b + v_passengers_b + v_new_b);

  perform set_config('app.audit_reason', 'add_ride_passengers', true);

  for v_item in select * from unnest(v_accepted)
  loop
    if nullif(v_item ->> 'request_id', '') is not null then
      v_check := v_checks -> (v_item ->> 'request_id');
      insert into public.ride_requests (ride_id, request_id, role, leg, car_mode, detour_minutes)
      values (p_ride_id, (v_item ->> 'request_id')::uuid, 'passenger', (v_item ->> 'leg')::public.ride_leg, 'passenger',
        greatest(coalesce((v_check ->> 'added_out_minutes')::int, 0), coalesce((v_check ->> 'added_return_minutes')::int, 0)));
      v_any_merge := true;
      -- the route extension, as any merge (REQ §13.95): earlier by the added out-leg driving, later by the return's
      v_start := least(coalesce(v_start, v_ride.starts_at), (v_check ->> 'new_starts_at')::timestamptz);
      v_end := greatest(coalesce(v_end, v_ride.ends_at), (v_check ->> 'new_ends_at')::timestamptz);
      -- REQ §13.90: its pending proposals end with it
      update public.proposals set status = 'withdrawn'
      where request_id = (v_item ->> 'request_id')::uuid and status in ('draft', 'sent');
      v_prev_flag := current_setting('app.system_status_transition', true);
      perform set_config('app.system_status_transition', 'on', true);
      -- PS1 fix (owner 2026-11-22, local test): on a day not published yet the ride is still a draft, which
      -- `request_legs_covered` does not count - the request stayed "waiting" although it rides. A merge counts every
      -- live ride, draft included, as the board's own merges do (`apply_proposal`).
      update public.requests q set status = 'merged', status_reason = null
      where q.id = (v_item ->> 'request_id')::uuid and q.status in ('submitted', 'waitlisted', 'proposed')
        and (select case when q.trip_shape = 'round_trip' then coalesce(bool_or(rr.covers_out), false) and coalesce(bool_or(rr.covers_return), false)
                         else count(*) > 0 end
             from public.ride_requests rr join public.rides r on r.id = rr.ride_id
             where rr.request_id = q.id and r.status <> 'cancelled');
      perform set_config('app.system_status_transition', coalesce(v_prev_flag, 'off'), true);
      perform public.waitlist_group_leave((v_item ->> 'request_id')::uuid);
      v_matched_route := public.request_route_label((v_item ->> 'request_id')::uuid);
    else
      insert into public.ride_passengers (ride_id, department_id, week_start, person_id, child_id, display_name, seat_kind, added_by, leg,
                                          board_place_id, board_place_text, alight_place_id, alight_place_text,
                                          return_board_place_id, return_board_place_text, return_alight_place_id, return_alight_place_text)
      values (p_ride_id, v_ride.department_id, v_ride.week_start,
        nullif(v_item ->> 'person_id', '')::uuid, nullif(v_item ->> 'child_id', '')::uuid,
        v_item ->> 'display_name', v_item ->> 'seat_kind', v_actor, (v_item ->> 'part')::public.ride_leg,
        (v_item ->> 'board_place_id')::uuid, v_item ->> 'board_place_text', (v_item ->> 'alight_place_id')::uuid, v_item ->> 'alight_place_text',
        (v_item ->> 'return_board_place_id')::uuid, v_item ->> 'return_board_place_text',
        (v_item ->> 'return_alight_place_id')::uuid, v_item ->> 'return_alight_place_text');
    end if;
    v_added_names := v_added_names || (v_item ->> 'display_name');
    if nullif(v_item ->> 'person_id', '') is not null then
      v_added_person_ids := v_added_person_ids || (v_item ->> 'person_id')::uuid;
    end if;
  end loop;

  if v_check_along and not public._ride_people_fit(p_ride_id) then
    raise exception 'ride_seats_exceeded' using errcode = 'P0001';
  end if;

  if v_any_merge then
    update public.rides set starts_at = least(starts_at, v_start), ends_at = greatest(ends_at, v_end),
      is_pinned = true, pin_reason = coalesce(pin_reason, 'MEMBER_EDIT')
    where id = p_ride_id;
    perform public.assert_ride_request_day(p_ride_id);
    perform public.assert_ride_seats_fit(p_ride_id);
    perform public.assert_car_chain(v_ride.car_id, v_ride.week_start);
  end if;

  update public.rides set updated_at = now() where id = p_ride_id
  returning version into v_new_version;

  -- QA26 B1: a ride still looking for a driver has nobody to tell here; inside add_ride_stop the stop's own notice says it
  if array_length(v_added_names, 1) > 0 and v_ride.driver_id is not null and v_ride.driver_id is distinct from v_actor
     and coalesce(current_setting('app.ride_stop_notices', true), '') <> 'on' then
    select full_name into v_actor_name from public.profiles where id = v_actor;
    v_destination_name := public.ride_notice_destination(p_ride_id);
    v_route := public.ride_notice_route(p_ride_id);
    v_names_joined := array_to_string(v_added_names, ', ');
    perform public.enqueue_notification(v_ride.driver_id, 'outcome_changed', v_ride.department_id, v_ride.week_start,
      jsonb_build_object('byName', coalesce(v_actor_name, ''), 'names', v_names_joined, 'destination', coalesce(v_destination_name, ''),
        'route', coalesce(v_matched_route, v_route, '')),
      jsonb_build_object('variant',
        case when v_added_person_ids = array[v_actor] and cardinality(v_added_names) = 1 then 'passenger_joined' else 'passengers_added' end,
        'ride_id', p_ride_id),
      format('passengers_added:%s:%s:%s', p_ride_id, v_new_version, v_ride.driver_id));
  end if;

  -- R19B7: everyone else already on the ride (requesters, companions, named passengers) hears it once too.
  if array_length(v_added_names, 1) > 0 and coalesce(current_setting('app.ride_stop_notices', true), '') <> 'on' then
    if v_actor_name is null then
      select full_name into v_actor_name from public.profiles where id = v_actor;
    end if;
    v_destination_name := public.ride_notice_destination(p_ride_id);
    v_route := public.ride_notice_route(p_ride_id);
    v_names_joined := array_to_string(v_added_names, ', ');
    for v_person_id in
      select p.pid from public._ride_person_ids(p_ride_id) p
      where p.pid is distinct from v_actor and p.pid is distinct from v_ride.driver_id
        and not (p.pid = any(coalesce(v_added_person_ids, '{}'::uuid[])))
      order by p.pid
    loop
      perform public.enqueue_notification(v_person_id, 'outcome_changed', v_ride.department_id, v_ride.week_start,
        jsonb_build_object('byName', coalesce(v_actor_name, ''), 'names', v_names_joined, 'destination', coalesce(v_destination_name, ''),
          'route', coalesce(v_matched_route, v_route, '')),
        jsonb_build_object('variant',
          case when v_added_person_ids = array[v_actor] and cardinality(v_added_names) = 1 then 'passenger_joined' else 'passengers_added' end,
          'ride_id', p_ride_id),
        format('passengers_added:%s:%s:%s', p_ride_id, v_new_version, v_person_id));
    end loop;
  end if;

  -- Owner decision 2026-09-14, rule 3: each added *member* (person_id) is told individually
  -- too, not only the driver — a free-text guest or a named child has no account to notify.
  if array_length(v_added_person_ids, 1) > 0 and coalesce(current_setting('app.ride_stop_notices', true), '') <> 'on' then
    if v_actor_name is null then
      select full_name into v_actor_name from public.profiles where id = v_actor;
    end if;
    v_destination_name := public.ride_notice_destination(p_ride_id);
    v_route := public.ride_notice_route(p_ride_id);
    for v_person_id in select unnest(v_added_person_ids) loop
      if v_person_id is distinct from v_actor then
        perform public.enqueue_notification(v_person_id, 'outcome_changed', v_ride.department_id, v_ride.week_start,
          jsonb_build_object('byName', coalesce(v_actor_name, ''), 'destination', coalesce(v_destination_name, ''), 'route', coalesce(v_route, '')),
          jsonb_build_object('variant', 'passenger_added_you', 'ride_id', p_ride_id),
          format('passenger_added_you:%s:%s:%s', p_ride_id, v_new_version, v_person_id));
      end if;
    end loop;
  end if;
end;
$$;

-- Browser: the gaps of one direction for a new place, each with its real result (nothing is kept).
create or replace function public.ride_stop_options(p_ride_id uuid, p_leg public.ride_leg,
  p_place_id uuid default null, p_place_text text default null, p_timing text default 'earlier')
returns jsonb language plpgsql security definer set search_path = public, pg_temp as $$
declare
  v_ride public.rides%rowtype; v_base uuid; v_count int; k int; v_res jsonb; v_opts jsonb := '[]'::jsonb;
  v_seen int[] := '{}'; v_best int; v_best_min int; v_everyone jsonb;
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
    v_opts := v_opts || jsonb_build_array(v_res - 'times_before' - 'notify_ids' - 'changed_ids');
  end loop;
  select min(e.i - 1) into v_best from jsonb_array_elements(v_opts) with ordinality e(v, i)
   where (e.v ->> 'ok')::boolean
     and (e.v ->> 'added_minutes')::int = (select min((x ->> 'added_minutes')::int) from jsonb_array_elements(v_opts) x where (x ->> 'ok')::boolean);
  -- people added with the stop: everyone already on the ride hears who joined (R19B7), the sheet lists them too
  select coalesce(jsonb_agg(coalesce(p.display_name, p.full_name) order by coalesce(p.display_name, p.full_name)), '[]'::jsonb) into v_everyone
    from public.profiles p where p.id in (select x.pid from public._ride_person_ids(p_ride_id) x) and p.id is distinct from (select auth.uid());
  return jsonb_build_object('ok', true, 'leg', p_leg, 'version', v_ride.version, 'options', v_opts, 'shortest', v_best,
    'everyone', v_everyone);
end $$;
revoke all on function public.ride_stop_options(uuid, public.ride_leg, uuid, text, text) from public;
grant execute on function public.ride_stop_options(uuid, public.ride_leg, uuid, text, text) to authenticated;


-- Browser: add the stop (and, optionally, the passengers getting off / on there). One notice per person (B5): the
-- driver always, everyone else on the ride when someone joined or their own times changed; an unread notice of an
-- earlier stop on the same ride is merged into it (its places, who joined, and the times it started from).
create or replace function public.add_ride_stop(p_ride_id uuid, p_expected_version integer, p_leg public.ride_leg, p_after integer,
  p_place_id uuid default null, p_place_text text default null, p_timing text default 'earlier',
  p_accept text[] default '{}', p_passengers jsonb default null, p_allow_busy boolean default false)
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
    perform pg_advisory_xact_lock(hashtextextended(format('ride_stop:%s:%s', p_ride_id, v_pid), 0));
    v_times := v_before -> v_pid::text; v_places := '[]'::jsonb; v_joined_all := '[]'::jsonb; v_editors := '[]'::jsonb; v_old_ids := null;
    for v_old in
      select n.id, n.data from public.notifications n
       where n.recipient_id = v_pid and n.event = 'ride_edited' and n.read_at is null
         and n.data ->> 'ride_id' = p_ride_id::text and n.data ? 'stop_notice'
       order by n.created_at, n.id
    loop
      if v_old_ids is null then v_times := v_old.data -> 'times_before'; end if;
      v_old_ids := array_append(v_old_ids, v_old.id);
      v_places := v_places || coalesce(v_old.data -> 'places', '[]'::jsonb);
      v_joined_all := v_joined_all || coalesce(v_old.data -> 'joined', '[]'::jsonb);
      v_editors := v_editors || coalesce(v_old.data -> 'editors', '[]'::jsonb);
    end loop;
    if v_old_ids is not null then delete from public.notifications where id = any (v_old_ids); end if;
    v_places := v_places || to_jsonb(array[coalesce(v_place, '')]);
    v_joined_all := v_joined_all || to_jsonb(v_joined);
    if not v_editors @> to_jsonb(array[coalesce(v_actor_name, '')]) then
      v_editors := v_editors || to_jsonb(array[coalesce(v_actor_name, '')]);
    end if;
    v_lines := array[public._frag('ride_edit.stop_added', jsonb_build_object('place',
      public._and_list(array(select jsonb_array_elements_text(v_places)))))];
    if jsonb_array_length(v_joined_all) > 0 then
      v_lines := v_lines || public._frag('ride_edit.joined', jsonb_build_object('names',
        array_to_string(array(select jsonb_array_elements_text(v_joined_all)), ', ')));
    end if;
    if v_times is not null and v_after ? v_pid::text then
      v_lines := v_lines || public._ride_person_time_lines(v_times, v_after -> v_pid::text);
    end if;
    v_notif := public.enqueue_notification(v_pid, 'ride_edited', v_ride.department_id, v_ride.week_start,
      jsonb_build_object('byName', public._and_list(array(select jsonb_array_elements_text(v_editors))),
        'route', coalesce(v_route, ''), 'day', v_day, 'changes', array_to_string(v_lines, ' · ')),
      jsonb_build_object('ride_id', p_ride_id, 'stop_notice', true, 'places', v_places, 'joined', v_joined_all,
        'times_before', v_times, 'editors', v_editors),
      format('ride_stop:%s:%s:%s', p_ride_id, v_pid, clock_timestamp()));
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
