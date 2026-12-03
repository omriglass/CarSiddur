-- WH1 / REQ item 282 (owner 2026-12-02, production ריטה 2.12; wordings 2026-12-03): anyone on a ride - or anyone who may
-- edit it (anyone-edits switch, ride editors) - taps a name in the אנשים tab and sets that person as the driver. Same tap
-- for a merged rider, a named companion and a "+ נוסעים" person; the old driver stays on the ride as a passenger.
-- The Sadran's board picker (set_ride_driver) is unchanged.

insert into public.notification_templates (event, channel, variant, title, body)
select 'outcome_changed', ch, 'driver_replaced_stays', 'הוחלפת בנהיגה',
       '{{byName}} שיבצ/ה את {{driverName}} כנהג/ת בנסיעה {{route}} · {{day}}. את/ה נשאר/ת בנסיעה כנוסע/ת.'
from unnest(array['inbox', 'push']::public.notification_channel[]) ch
on conflict do nothing;

-- Who is behind a people key ('req:<request>', 'comp:<request>:<person>', 'added:<ride_passengers id>', 'driver:<person>')
-- and why they cannot drive this ride (null = they can). Internal; the browser asks ride_driver_choices().
create or replace function public._driver_choice(p_ride uuid, p_key text)
returns jsonb
language plpgsql stable security definer
set search_path = public, pg_temp
as $$
declare
  r public.rides%rowtype; v_parts text[] := string_to_array(coalesce(p_key, ''), ':');
  v_person uuid; v_req uuid; v_rp uuid; v_source text; v_leg text; v_reason text;
begin
  select * into r from public.rides where id = p_ride;
  if not found then return null; end if;
  if v_parts[1] = 'driver' then
    v_source := 'driver'; v_person := r.driver_id;
  elsif v_parts[1] = 'req' then
    v_source := 'requester'; v_req := v_parts[2]::uuid;
    select q.requester_id into v_person from public.ride_requests rr join public.requests q on q.id = rr.request_id
    where rr.ride_id = r.id and rr.request_id = v_req;
    if not found then return null; end if;
  elsif v_parts[1] = 'comp' then
    v_source := 'companion'; v_req := v_parts[2]::uuid; v_person := v_parts[3]::uuid;
    if not exists (select 1 from public.ride_requests rr join public.request_companions rc on rc.request_id = rr.request_id
                   where rr.ride_id = r.id and rr.request_id = v_req and rc.profile_id = v_person) then return null; end if;
  elsif v_parts[1] = 'added' then
    v_source := 'added'; v_rp := v_parts[2]::uuid;
    select rp.person_id, rp.leg::text into v_person, v_leg from public.ride_passengers rp where rp.id = v_rp and rp.ride_id = r.id;
    if not found then return null; end if;
  else
    v_source := 'other';   -- a child, a guest name: never a driver
  end if;

  if v_req is not null then
    v_leg := public.ride_request_ride_leg(r.id, v_req)::text;
  end if;

  v_reason := case
    when v_person is not null and v_person = r.driver_id then 'already_driver'
    when v_person is null or not exists (
      select 1 from public.profiles pr join public.department_members dm on dm.profile_id = pr.id
      where pr.id = v_person and pr.approval_status = 'approved' and dm.department_id = r.department_id and dm.removed_at is null)
      then 'not_member'
    when exists (select 1 from public.profiles where id = v_person and does_not_drive) then 'does_not_drive'
    when exists (select 1 from public.ride_requests rr join public.requests q on q.id = rr.request_id
                 where rr.ride_id = r.id and q.series_id is not null) then 'series'
    -- a הקפצה rider on the whole ride is asked first (own_dropoff_driver_choice) and it becomes a round trip they drive
    when v_leg = 'out' then 'one_leg_out'
    when v_leg = 'return' then 'one_leg_return'
    else null end;
  return jsonb_build_object('source', v_source, 'person_id', v_person, 'request_id', v_req, 'ride_passenger_id', v_rp,
    'reason', v_reason);
end $$;
revoke all on function public._driver_choice(uuid, text) from public, anon, authenticated;

-- May the caller set this ride's driver from its people? (closed when the ride is not one a driver can change this way)
create or replace function public._may_set_driver_from_people(p_ride uuid, p_actor uuid)
returns boolean
language sql stable security definer
set search_path = public, pg_temp
as $$
  select exists (select 1 from public.rides r where r.id = p_ride and r.status <> 'cancelled'
    and not exists (select 1 from public.weeks w where w.department_id = r.department_id and w.week_start = r.week_start and w.phase = 'archived')
    and (r.starts_at at time zone 'Asia/Jerusalem')::date >= (now() at time zone 'Asia/Jerusalem')::date
    and not exists (select 1 from public.cars c where c.id = r.car_id and c.type = 'temporary')   -- a private car: its owner rule
    and exists (select 1 from public.ride_requests rr where rr.ride_id = r.id)                    -- a reservation: the Sadran's editor
    and (public.can_manage_week(r.department_id, r.week_start)
         or (public.is_day_public(r.department_id, r.week_start, (r.starts_at at time zone 'Asia/Jerusalem')::date)
             and public._ride_member_may_move(r.id, p_actor))));
$$;
revoke all on function public._may_set_driver_from_people(uuid, uuid) from public, anon, authenticated;

-- The אנשים tab: for each person on the ride, can they be set as the driver, and if not, why (`people`: key → reason or
-- null). `available` false = no
-- "הגדרה כנהג/ת" at all (no permission, past, private car, reservation).
create or replace function public.ride_driver_choices(p_ride_id uuid)
returns jsonb
language plpgsql stable security definer
set search_path = public, pg_temp
as $$
declare r public.rides%rowtype; v_keys text[]; v_out jsonb := '{}'; k text; v jsonb;
begin
  select * into r from public.rides where id = p_ride_id;
  if not found or (select auth.uid()) is null or not public._may_set_driver_from_people(r.id, (select auth.uid())) then
    return jsonb_build_object('available', false, 'people', '{}'::jsonb);
  end if;
  v_keys := array(
    select 'driver:' || r.driver_id where r.driver_id is not null
    union all select 'req:' || rr.request_id from public.ride_requests rr where rr.ride_id = r.id
    union all select 'comp:' || rr.request_id || ':' || rc.profile_id from public.ride_requests rr
      join public.request_companions rc on rc.request_id = rr.request_id where rr.ride_id = r.id
    union all select 'added:' || rp.id from public.ride_passengers rp where rp.ride_id = r.id);
  foreach k in array v_keys loop
    v := public._driver_choice(r.id, k);
    if v is not null then v_out := v_out || jsonb_build_object(k, v -> 'reason'); end if;
  end loop;
  -- told: the day is published, so the change is announced (the confirmation names who hears about it)
  return jsonb_build_object('available', true, 'people', v_out,
    'told', public.is_day_public(r.department_id, r.week_start, (r.starts_at at time zone 'Asia/Jerusalem')::date));
end $$;
revoke all on function public.ride_driver_choices(uuid) from public, anon;
grant execute on function public.ride_driver_choices(uuid) to authenticated;

-- p_round_trip: the answer to own_dropoff_driver_choice - the person's הקפצה on this ride becomes a round trip they drive
-- (members cannot change a trip type otherwise; only the whole ride, so the request keeps its hours and this car).
create or replace function public.set_ride_driver_from_people(p_ride_id uuid, p_person_key text, p_expected_version integer,
  p_allow_busy boolean default false, p_round_trip boolean default false)
returns jsonb
language plpgsql security definer
set search_path = public, pg_temp
as $$
declare
  r public.rides%rowtype; v_actor uuid := (select auth.uid()); c jsonb; v_new uuid; v_source text; v_req uuid; v_rp uuid;
  v_old uuid; v_old_row uuid; v_keep_row boolean := false; v_own_drop record; v_prev_sys text; p record;
  v_by text; v_driver_name text; v_car text; v_route text; v_day text; v_depart text; v_ret text;
begin
  select * into r from public.rides where id = p_ride_id for update;
  if not found or r.status = 'cancelled' then raise exception 'ride_not_found' using errcode = 'P0001'; end if;
  if v_actor is null or not public._may_set_driver_from_people(r.id, v_actor) then
    raise exception 'not_authorized' using errcode = 'P0001';
  end if;
  if p_expected_version is null or r.version <> p_expected_version then perform public.raise_stale_version(); end if;

  c := public._driver_choice(r.id, p_person_key);
  if c is null then raise exception 'ride_not_found' using errcode = 'P0001'; end if;
  v_new := nullif(c ->> 'person_id', '')::uuid; v_source := c ->> 'source';
  v_req := nullif(c ->> 'request_id', '')::uuid; v_rp := nullif(c ->> 'ride_passenger_id', '')::uuid;
  if c ->> 'reason' is not null then perform public._driver_not_assignable(c ->> 'reason', v_new); end if;

  -- R24B7 a: someone riding a הקפצה driving it makes it a trip they drive themselves - asked first (the same question
  -- the board asks; the answer converts the request with set_request_trip_type, then this runs again)
  select q.id, q.version into v_own_drop
  from public.ride_requests rr join public.requests q on q.id = rr.request_id
  where rr.ride_id = r.id and rr.car_mode = 'chauffeur'
    and (q.requester_id = v_new or exists (select 1 from public.request_companions x where x.request_id = q.id and x.profile_id = v_new))
  order by rr.created_at, q.id limit 1;
  if v_own_drop.id is not null and coalesce(p_round_trip, false) then
    -- the הקפצה rides the whole ride (checked by _driver_choice): the same hours, now a round trip on this car
    perform set_config('app.audit_reason', 'set_ride_driver_from_people', true);
    v_prev_sys := coalesce(current_setting('app.system_status_transition', true), 'off');
    perform set_config('app.system_status_transition', 'on', true);
    update public.requests set trip_type = 'round_trip', trip_shape = 'round_trip', needs_car_at_destination = true,
      keep_car_at_destination = false, one_way_car_mode = null, kept_return_at = null
    where id = v_own_drop.id;
    perform set_config('app.system_status_transition', v_prev_sys, true);
    update public.ride_requests set car_mode = 'passenger' where ride_id = r.id and request_id = v_own_drop.id and car_mode = 'chauffeur';
    if v_req is null then v_req := v_own_drop.id; end if;   -- a companion drives the request they are named on
  elsif v_own_drop.id is not null then
    raise exception 'own_dropoff_driver_choice' using errcode = 'P0001',
      detail = jsonb_build_object('request_id', v_own_drop.id, 'request_version', v_own_drop.version,
        'name', (select full_name from public.profiles where id = v_new))::text;
  end if;

  perform pg_advisory_xact_lock(hashtextextended('ride-driver:' || v_new::text, 0));
  perform public._person_busy_mode(p_allow_busy);
  perform public._assert_person_free(v_new, tstzrange(r.starts_at, r.ends_at, '[)'), r.id);

  perform set_config('app.audit_reason', 'set_ride_driver_from_people', true);
  v_old := r.driver_id;
  select rr.request_id into v_old_row from public.ride_requests rr where rr.ride_id = r.id and rr.role = 'driver';
  -- the driving request stays the driving one when the new driver is on it (its requester, or a named companion
  -- standing in for them); otherwise it becomes a passenger request - the old driver keeps their seat
  if v_old_row is not null then
    v_keep_row := coalesce(v_req = v_old_row, false);
    if not v_keep_row then
      update public.ride_requests set role = 'passenger', car_mode = 'passenger' where ride_id = r.id and request_id = v_old_row;
    end if;
  elsif v_old is not null and not exists (
      select 1 from public.ride_requests rr join public.requests q on q.id = rr.request_id
      where rr.ride_id = r.id and (q.requester_id = v_old
        or exists (select 1 from public.request_companions x where x.request_id = q.id and x.profile_id = v_old)))
    and not exists (select 1 from public.ride_passengers rp where rp.ride_id = r.id and rp.person_id = v_old) then
    -- a volunteer driver (no request of their own on the ride) stays on as a "+ נוסעים" passenger
    insert into public.ride_passengers (ride_id, department_id, week_start, person_id, display_name, seat_kind, added_by)
    select r.id, r.department_id, r.week_start, v_old, coalesce(full_name, ''), 'adult', v_actor from public.profiles where id = v_old;
  end if;
  if v_source = 'added' then
    -- a "+ נוסעים" person becomes the volunteer driver: their passenger row goes (the driver's seat counts them)
    delete from public.ride_passengers where id = v_rp;
  end if;
  update public.rides set driver_id = v_new, needs_driver = false,
    status = case when status = 'flagged' and flag_reason = 'NEEDS_DRIVER' then 'confirmed'::public.ride_status else status end,
    flag_reason = case when flag_reason = 'NEEDS_DRIVER' then null else flag_reason end
  where id = r.id;
  -- after the ride's driver changed (ride_requests_leg_location checks a driving row against it)
  if not v_keep_row and v_req is not null then
    -- a merged rider drives their own request; a companion drives the request they are named on
    update public.ride_requests set role = 'driver', car_mode = 'keep' where ride_id = r.id and request_id = v_req;
  end if;
  perform public.assert_ride_driver(r.id);
  perform public.assert_ride_seats_fit(r.id);
  perform public.assert_car_chain(r.car_id, r.week_start);
  -- statuses follow the wheel: the driving request is placed, the one riding along is merged
  v_prev_sys := coalesce(current_setting('app.system_status_transition', true), 'off');
  perform set_config('app.system_status_transition', 'on', true);
  if v_old_row is not null and not v_keep_row then
    update public.requests set status = 'merged', status_reason = 'DRIVER_CHANGED' where id = v_old_row and status = 'assigned';
  end if;
  if v_req is not null and not v_keep_row then
    update public.requests set status = 'assigned', status_reason = 'DRIVER_CHANGED' where id = v_req and status = 'merged';
  end if;
  perform set_config('app.system_status_transition', v_prev_sys, true);

  -- never silent: the new driver, the old driver and the riders, on a published day (the board holds them as usual)
  if public.is_day_public(r.department_id, r.week_start, (r.starts_at at time zone 'Asia/Jerusalem')::date) then
    select full_name into v_by from public.profiles where id = v_actor;
    select full_name into v_driver_name from public.profiles where id = v_new;
    select name into v_car from public.cars where id = r.car_id;
    v_route := public.ride_notice_route(r.id);
    v_day := public.day_date_label(r.starts_at);
    v_depart := to_char(r.starts_at at time zone 'Asia/Jerusalem', 'HH24:MI');
    v_ret := to_char(r.ends_at at time zone 'Asia/Jerusalem', 'HH24:MI');
    if v_new is distinct from v_actor then
      perform public.enqueue_notification(v_new, 'outcome_changed', r.department_id, r.week_start,
        jsonb_build_object('byName', coalesce(v_by, ''), 'route', v_route, 'day', v_day, 'depart', v_depart, 'return', v_ret, 'car', coalesce(v_car, '')),
        jsonb_build_object('variant', 'driver_assigned', 'ride_id', r.id),
        format('driver_assigned:%s:%s:%s', r.id, r.version, v_new));
    end if;
    if v_old is not null and v_old is distinct from v_actor then
      perform public.enqueue_notification(v_old, 'outcome_changed', r.department_id, r.week_start,
        jsonb_build_object('byName', coalesce(v_by, ''), 'driverName', coalesce(v_driver_name, ''), 'route', v_route, 'day', v_day, 'car', coalesce(v_car, '')),
        jsonb_build_object('variant', 'driver_replaced_stays', 'ride_id', r.id),
        format('driver_replaced_stays:%s:%s:%s', r.id, r.version, v_old));
    end if;
    for p in
      select q.requester_id as pid from public.ride_requests rr join public.requests q on q.id = rr.request_id where rr.ride_id = r.id
      union select x.profile_id from public.ride_requests rr join public.request_companions x on x.request_id = rr.request_id where rr.ride_id = r.id
      union select rp.person_id from public.ride_passengers rp where rp.ride_id = r.id and rp.person_id is not null
    loop
      continue when p.pid = v_new or p.pid = v_actor or p.pid is not distinct from v_old;
      perform public.enqueue_notification(p.pid, 'outcome_changed', r.department_id, r.week_start,
        jsonb_build_object('driverName', coalesce(v_driver_name, ''), 'route', v_route, 'day', v_day, 'car', coalesce(v_car, '')),
        jsonb_build_object('variant', 'driver_changed_passenger', 'ride_id', r.id),
        format('driver_changed_passenger:%s:%s:%s', r.id, r.version, p.pid));
    end loop;
  end if;
  return jsonb_build_object('ride_id', r.id, 'driver_id', v_new);
end $$;
revoke all on function public.set_ride_driver_from_people(uuid, text, integer, boolean, boolean) from public, anon;
grant execute on function public.set_ride_driver_from_people(uuid, text, integer, boolean, boolean) to authenticated;
