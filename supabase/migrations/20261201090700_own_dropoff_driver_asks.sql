-- R24B7 a (owner 2026-12-01, wording approved): the Sadran making a member the driver of their own הקפצה (or one they
-- ride as a named companion) is asked, not done: set_ride_driver raises own_dropoff_driver_choice (DETAIL request_id,
-- request_version, name); the board asks "X ינהג/ת בעצמו/ה?" with "להפוך להלוך-חזור" / "להפוך להלוך בלבד" / "חזרה".
-- Full definition of set_ride_driver (on top of 20261201090200).

create or replace function public.set_ride_driver(p_ride_id uuid, p_driver_id uuid, p_expected_version integer, p_allow_busy boolean default false)
returns jsonb
language plpgsql security definer
set search_path = public, pg_temp
as $$
declare
  r public.rides%rowtype; v_actor uuid := (select auth.uid()); v_by text; v_driver_name text; v_car text;
  v_route text; v_day text; v_depart text; v_ret text; p record; v_notified uuid[] := '{}';
  v_old_driver uuid; v_replace boolean := false; v_own_req uuid; v_own_n int; v_prev_sys text; v_was_comp boolean := false;
  v_own_drop record;
begin
  select * into r from public.rides where id = p_ride_id for update;
  if not found or r.status = 'cancelled' then raise exception 'ride_not_found' using errcode = 'P0001'; end if;
  if not public.can_manage_week(r.department_id, r.week_start) then raise exception 'not_authorized' using errcode = 'P0001'; end if;
  if p_expected_version is null or r.version <> p_expected_version then perform public.raise_stale_version(); end if;
  if exists (select 1 from public.weeks where department_id = r.department_id and week_start = r.week_start and phase = 'archived') then
    raise exception 'week_archived' using errcode = 'P0001';
  end if;
  if (r.starts_at at time zone 'Asia/Jerusalem')::date < (now() at time zone 'Asia/Jerusalem')::date then raise exception 'ride_in_past' using errcode = 'P0001'; end if;   -- ED1
  if exists (select 1 from public.cars c where c.id = r.car_id and c.type = 'temporary') then
    raise exception 'private_car_owner_only' using errcode = 'P0001';
  end if;

  select full_name into v_by from public.profiles where id = v_actor;
  select name into v_car from public.cars where id = r.car_id;
  v_route := public.ride_notice_route(r.id);
  v_day := public.day_date_label(r.starts_at);
  v_depart := to_char(r.starts_at at time zone 'Asia/Jerusalem', 'HH24:MI');
  v_ret := to_char(r.ends_at at time zone 'Asia/Jerusalem', 'HH24:MI');
  perform set_config('app.audit_reason', 'set_ride_driver', true);

  if p_driver_id is null then
    -- back to needs-driver: only a volunteer driver (no request of their own on the ride) can be taken off
    -- R24B12: the refusal says why (detail.reason; the board shows the reason and what to do instead)
    if r.needs_driver or r.driver_id is null then perform public._driver_not_assignable('no_driver', null); end if;
    if not exists (select 1 from public.ride_requests where ride_id = r.id) then perform public._driver_not_assignable('reservation', null); end if;
    if exists (select 1 from public.ride_requests where ride_id = r.id and role = 'driver') then
      perform public._driver_not_assignable('own_request', r.driver_id);
    end if;
    update public.rides set driver_id = null, needs_driver = true, is_pinned = true, pin_reason = 'MISSING_DRIVER',
      status = case when status = 'draft' then 'draft'::public.ride_status else 'flagged'::public.ride_status end,
      flag_reason = 'NEEDS_DRIVER' where id = r.id;
    perform public.assert_ride_driver(r.id);
    -- nobody is told about a day that is not published yet
    if not public.is_day_public(r.department_id, r.week_start, (r.starts_at at time zone 'Asia/Jerusalem')::date) then
      return jsonb_build_object('ride_id', r.id, 'needs_driver', true);
    end if;
    for p in
      select q.requester_id as pid from public.ride_requests rr join public.requests q on q.id = rr.request_id where rr.ride_id = r.id
      union select rp.person_id from public.ride_passengers rp where rp.ride_id = r.id and rp.person_id is not null
    loop
      continue when p.pid = v_actor;
      perform public.enqueue_notification(p.pid, 'outcome_changed', r.department_id, r.week_start,
        jsonb_build_object('byName', coalesce(v_by, ''), 'route', v_route, 'day', v_day, 'car', coalesce(v_car, '')),
        jsonb_build_object('variant', 'driver_unassigned', 'ride_id', r.id),
        format('driver_unassigned:%s:%s:%s', r.id, r.version, p.pid));
    end loop;
    return jsonb_build_object('ride_id', r.id, 'needs_driver', true);
  end if;

  if not r.needs_driver then
    -- R6B8/R6M1: a volunteer driver (no request of their own on the ride) is replaced in one step.
    -- Owner 2026-10-16: so is a driver who drives their own request; that request moves to the new driver.
    if r.driver_id is null then perform public._driver_not_assignable('no_driver', null); end if;
    if r.driver_id = p_driver_id then perform public._driver_not_assignable('same_driver', r.driver_id); end if;
    if not exists (select 1 from public.ride_requests where ride_id = r.id) then perform public._driver_not_assignable('reservation', null); end if;
    select count(*), min(rr.request_id::text)::uuid into v_own_n, v_own_req
    from public.ride_requests rr where rr.ride_id = r.id and rr.role = 'driver';
    if v_own_n > 1 then perform public._driver_not_assignable('several_drivers', null); end if;
    if v_own_n = 1 then
      if not exists (select 1 from public.requests q where q.id = v_own_req and q.requester_id = r.driver_id and q.series_id is null)
         or exists (select 1 from public.ride_requests rr2 join public.rides r2 on r2.id = rr2.ride_id
                    where rr2.request_id = v_own_req and rr2.ride_id <> r.id and r2.status <> 'cancelled') then
        perform public._driver_not_assignable('linked', (select q.requester_id from public.requests q where q.id = v_own_req));
      end if;
    else
      v_own_req := null;
    end if;
    v_replace := true; v_old_driver := r.driver_id;
  end if;
  if not exists (
    select 1 from public.profiles pr join public.department_members dm on dm.profile_id = pr.id
    where pr.id = p_driver_id and pr.approval_status = 'approved' and dm.department_id = r.department_id and dm.removed_at is null
  ) then raise exception 'driver_not_member' using errcode = 'P0001'; end if;
  if exists (select 1 from public.profiles where id = p_driver_id and does_not_drive) then
    raise exception 'non_driver_cannot_drive' using errcode = 'P0001';
  end if;
  -- R24B7 a (owner 2026-12-01): someone riding a הקפצה on this ride as its requester (or a named companion) driving it
  -- makes it a trip they drive themselves - not a הקפצה any more. Asked, never done silently: the board offers to turn
  -- the request into a round trip or a one-way trip (set_request_trip_type, which places it and tells the member).
  select q.id, q.version into v_own_drop
  from public.ride_requests rr join public.requests q on q.id = rr.request_id
  where rr.ride_id = r.id and rr.car_mode = 'chauffeur'   -- the rule take_over_ride_driver uses (a connected pair they drive is not one)
    and (q.requester_id = p_driver_id or exists (select 1 from public.request_companions c where c.request_id = q.id and c.profile_id = p_driver_id))
  order by rr.created_at, q.id limit 1;
  if v_own_drop.id is not null then
    raise exception 'own_dropoff_driver_choice' using errcode = 'P0001',
      detail = jsonb_build_object('request_id', v_own_drop.id, 'request_version', v_own_drop.version,
        'name', (select full_name from public.profiles where id = p_driver_id))::text;
  end if;
  perform pg_advisory_xact_lock(hashtextextended('ride-driver:' || p_driver_id::text, 0));
  -- REQ §13.176 (owner 2026-11-01): the new driver driving, or riding, elsewhere at that time - only their own part of
  -- that ride counts - is a question for the Sadran ("person_busy", retried with p_allow_busy), never a refusal.
  perform public._person_busy_mode(p_allow_busy);
  perform public._assert_person_free(p_driver_id, tstzrange(r.starts_at, r.ends_at, '[)'), r.id);

  perform set_config('app.audit_reason', case when v_replace then 'replace_ride_driver' else 'set_ride_driver' end, true);
  update public.rides set driver_id = p_driver_id, needs_driver = false,
    status = case when status = 'flagged' and flag_reason = 'NEEDS_DRIVER' then 'confirmed'::public.ride_status else status end,
    flag_reason = case when flag_reason = 'NEEDS_DRIVER' then null else flag_reason end
  where id = r.id;
  if v_own_req is not null then
    -- the driver's own request moves to the new driver; the old filer stays recorded as filed_by
    delete from public.request_companions where request_id = v_own_req and profile_id = p_driver_id;
    v_was_comp := found;
    update public.requests set requester_id = p_driver_id, filed_by = coalesce(filed_by, v_old_driver),
      adults = case when v_was_comp then greatest(adults - 1, 1) else adults end
    where id = v_own_req;
  end if;
  perform public.assert_ride_driver(r.id);
  perform public.assert_ride_seats_fit(r.id);
  perform public.assert_car_chain(r.car_id, r.week_start);
  v_prev_sys := coalesce(current_setting('app.system_status_transition', true), 'off');
  perform set_config('app.system_status_transition', 'on', true);
  update public.requests set status = 'merged', status_reason = 'DRIVER_ASSIGNED'
  where id in (select request_id from public.ride_requests where ride_id = r.id) and status in ('waitlisted', 'submitted', 'proposed');
  perform set_config('app.system_status_transition', v_prev_sys, true);

  select full_name into v_driver_name from public.profiles where id = p_driver_id;
  -- R2B18: nobody is told "a driver was found" for a day that is not published yet.
  if public.is_day_public(r.department_id, r.week_start, (r.starts_at at time zone 'Asia/Jerusalem')::date) then
  if v_replace and v_old_driver is distinct from v_actor then
    perform public.enqueue_notification(v_old_driver, 'outcome_changed', r.department_id, r.week_start,
      jsonb_build_object('byName', coalesce(v_by, ''), 'driverName', coalesce(v_driver_name, ''), 'route', v_route, 'day', v_day, 'car', coalesce(v_car, '')),
      jsonb_build_object('variant', 'driver_replaced_you', 'ride_id', r.id),
      format('driver_replaced_you:%s:%s:%s', r.id, r.version, v_old_driver));
  end if;
  if p_driver_id is distinct from v_actor then
    perform public.enqueue_notification(p_driver_id, 'outcome_changed', r.department_id, r.week_start,
      jsonb_build_object('byName', coalesce(v_by, ''), 'route', v_route, 'day', v_day, 'depart', v_depart, 'return', v_ret, 'car', coalesce(v_car, '')),
      jsonb_build_object('variant', 'driver_assigned', 'ride_id', r.id),
      format('driver_assigned:%s:%s:%s', r.id, r.version, p_driver_id));
  end if;
  for p in
    select q.requester_id as pid from public.ride_requests rr join public.requests q on q.id = rr.request_id where rr.ride_id = r.id
    union select rp.person_id from public.ride_passengers rp where rp.ride_id = r.id and rp.person_id is not null
  loop
    continue when p.pid = p_driver_id or p.pid = v_actor or p.pid = v_old_driver;
    perform public.enqueue_notification(p.pid, 'outcome_changed', r.department_id, r.week_start,
      jsonb_build_object('driverName', coalesce(v_driver_name, ''), 'route', v_route, 'day', v_day, 'car', coalesce(v_car, '')),
      jsonb_build_object('variant', case when v_replace then 'driver_changed_passenger' else 'driver_assigned_passenger' end, 'ride_id', r.id),
      format('driver_assigned_passenger:%s:%s:%s', r.id, r.version, p.pid));
  end loop;
  end if;
  return jsonb_build_object('ride_id', r.id, 'driver_id', p_driver_id, 'needs_driver', false);
end $$;
