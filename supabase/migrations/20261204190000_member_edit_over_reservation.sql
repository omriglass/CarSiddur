-- DB3-R follow-up (owner 2026-12-04, "only the item-285 question"): a member's own edit whose new hours reach a
-- שמירת זמן on the ride's car asked the PR3 "הרכב תפוס בשעות החדשות" question (with an empty name - a reservation has
-- no rider) and offered another car. It now asks the app's one question instead (keep / shorten / remove, or join /
-- shorten / cancel for a named one): when nothing but a reservation stands in the way of the edit's own car, the edit is
-- placed on that car and the ride trigger asks (`ride_over_reservation`) or applies the answer (`x-reservation-answers`).
--
-- `_auto_approve_free_car` ignores the reservations on one car while `app.edit_over_reservation` names that car.

create or replace function public._auto_approve_free_car("p_request_id" "uuid", "p_end" timestamp with time zone, "p_after" interval, "p_turnaround" interval, "p_pref" "uuid", "p_is_one_way" boolean, "p_before_waived" boolean, "p_only" "uuid") RETURNS "uuid"
    LANGUAGE "sql" STABLE SECURITY DEFINER
    SET "search_path" TO 'public', 'pg_temp'
    AS $$
  select c.id
  from public.requests q
  join public.cars c on c.department_id = q.department_id
  join public.car_seat_configs csc on csc.car_id = c.id
  where q.id = p_request_id and c.status = 'active' and c.type = 'shared'
    and (p_only is null or c.id = p_only)
    and csc.adults >= q.adults and csc.child_seats >= q.child_seats and csc.boosters >= q.boosters
    and (not (q.has_luggage and q.luggage_waived_at is null) or 'large_trunk' = any(c.features))
    and (not (q.needs_tow_hitch and q.luggage_waived_at is null) or 'tow_hitch' = any(c.features))   -- REQ §13.200
    and public.car_location_at(c.id, q.depart_at) = q.origin_id
    and not exists (
      select 1 from public.rides r
      where r.car_id = c.id and r.status <> 'cancelled' and not r.draft_hold
        and tstzrange(r.starts_at,
              case when p_before_waived and r.ends_at <= q.depart_at then r.ends_at else r.blocked_until end, '[)')
            && tstzrange(q.depart_at, p_end + p_after, '[)')
        -- DB3-R: an edit over a שמירת זמן on its own car is asked about by the ride trigger, not refused here
        and not coalesce(r.car_id::text = nullif(current_setting('app.edit_over_reservation', true), '')
                         and public.ride_is_reservation(r.id), false)
    )
    and not public._draft_hold_conflict(c.id, q.depart_at, p_end + p_turnaround, array[q.id])
    -- REQ §13.114: never inside a scheduled maintenance period (incl. the turnaround buffer before it).
    and not exists (
      select 1 from public.car_maintenance_blocks b
      where b.car_id = c.id
        and tstzrange(b.starts_at, b.ends_at, '[)') && tstzrange(q.depart_at, p_end + p_turnaround, '[)')
    )
    and (not p_is_one_way or public.car_week_end_ok(c.id, p_end, q.destination_id)
         -- OW1 (REQ §13.210): the person changing their own ride to one way said yes to leaving this car there.
         -- REQ §13.211: 'any' — the member filing a new one-way request said yes to leaving a car there.
         or nullif(current_setting('app.car_stays_away', true), '') in (c.id::text, 'any'))   -- REQ §13.136 c: no next ride -> the base
    -- R15B10: a car an open contested group's member could take stays theirs; the newcomer joins the group instead.
    and not public.car_held_by_waitlist_group(c.id, q.depart_at, p_end + p_turnaround, p_request_id)
  -- a car the trip does not strand comes first (without the allowance every row is such a car)
  order by (not p_is_one_way or public.car_week_end_ok(c.id, p_end, q.destination_id)) desc, (c.id = p_pref) desc nulls last, c.id
  limit 1;
$$;

create or replace function public.try_auto_approve("p_request_id" "uuid") RETURNS "jsonb"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public', 'pg_temp'
    AS $$
declare
  v_req record;
  v_car record;
  v_turnaround interval;
  v_ride_id uuid;
  v_preferred_ok boolean := false;
  v_is_one_way boolean;
  v_end timestamptz;
  v_travel int;
  v_driver uuid;
  v_pref uuid;
  v_status public.ride_status;
  v_offer uuid;
  v_mode text;
  v_car_id uuid;
  v_gap smallint;
  v_short jsonb;
  v_prev jsonb;
  v_before_ok boolean;
  v_public boolean;
  v_edit_car uuid;
  v_strict uuid;
  v_waived uuid;
  v_waive boolean := false;
  v_blocker jsonb;
  v_ask_after boolean;
  v_ask_before boolean;
  v_over_res uuid;
begin
  select * into v_req from public.requests where id = p_request_id for update;
  if v_req.id is null or v_req.status not in ('submitted', 'waitlisted') then
    return null;
  end if;

  -- REQ §13.94: a drop_off (with or without a pickup) is never auto-placed; it is two
  -- separate trips for the Sadran/solver, not one block that holds the car.
  if v_req.trip_type = 'drop_off' then
    return null;
  end if;

  v_is_one_way := v_req.trip_shape = 'one_way_to' and v_req.trip_type = 'one_way';
  if v_req.trip_shape <> 'round_trip' and not v_is_one_way then
    return null;
  end if;
  -- A free-text origin is never auto-placed (REQ §13.93: "the Sadran handles it").
  if v_req.origin_id is null then
    return null;
  end if;

  perform set_config('app.system_status_transition', 'on', true);

  v_turnaround := make_interval(mins => coalesce(public.required_turnaround_minutes(v_req.department_id, v_req.week_start), 30));

  if v_is_one_way then
    -- A free-text destination can never relay (REQ §13.58); no window to compute either.
    if v_req.destination_id is null then
      perform set_config('app.system_status_transition', 'off', true);
      return null;
    end if;
    v_driver := public.eligible_leg_driver(p_request_id);
    if v_driver is null then
      -- No eligible driver on board: not this function's job (submit_request's
      -- non_driver_needs_drop_off guard should have prevented this at submission time).
      perform set_config('app.system_status_transition', 'off', true);
      return null;
    end if;
    v_travel := greatest(coalesce(public.request_leg_route_minutes(p_request_id, 'out'), 30), 0);
    v_end := v_req.depart_at + make_interval(mins => v_travel);
    if not public.is_quarter_hour(v_end) then
      v_end := to_timestamp(ceil(extract(epoch from v_end) / 900) * 900);
    end if;
  else
    v_end := v_req.return_at;
  end if;

  -- Preferred car first: same eligibility rules as the fallback query below (shared,
  -- active, seats fit, at the request's origin at departure, no overlap incl. the
  -- turnaround buffer, and -- for a one-way leg -- no later ride on that car starting
  -- anywhere but the destination, and none -> the destination must be the car's base, REQ §13.136 c), scoped to that single car.
  v_pref := coalesce(v_req.preferred_car_id, nullif(current_setting('app.edit_prefer_car', true), '')::uuid);
  -- REQ §13.190, two-sided since 2026-11-15 (owner, PR3): the turnaround is a warning on both sides of the ride.
  -- `app.short_turnaround` = 'allow' (the member agreed, or there is nobody to ask) waives the turnaround after this
  -- ride and after the ride before it; 'offer' asks first — when only a turnaround stands in the way the request
  -- waits without telling the Sadran yet and the result names the neighbour (`short_turnaround` = the car's next
  -- ride, `short_turnaround_before` = the ride before, asked only when `app.short_turnaround_before` = 'offer');
  -- answer_short_turnaround settles it. A neighbour that is the member's own ride is never asked about.
  v_mode := coalesce(nullif(current_setting('app.short_turnaround', true), ''), 'off');
  v_before_ok := v_mode = 'allow'
    or (v_mode = 'offer' and coalesce(current_setting('app.short_turnaround_before', true), '') = 'offer');
  v_public := public.is_day_public(v_req.department_id, v_req.week_start, (v_req.depart_at at time zone 'Asia/Jerusalem')::date);
  -- an edited request's own car (submit_request sets it while the booking is released and placed again)
  v_edit_car := nullif(current_setting('app.edit_prefer_car', true), '')::uuid;
  v_strict := public._auto_approve_free_car(p_request_id, v_end, v_turnaround, v_turnaround, v_pref, v_is_one_way, false, null);
  -- DB3-R (owner 2026-12-04): an edit whose own car is held only by a שמירת זמן stays on it - writing the ride asks the
  -- one reservation question (`ride_over_reservation`) or applies its answer; another car is not offered.
  if v_edit_car is not null and v_strict is distinct from v_edit_car and exists (
       select 1 from public.rides r
       where r.car_id = v_edit_car and r.status <> 'cancelled' and public.ride_is_reservation(r.id)
         -- only time the two really share (REQ item 285): the turnaround beside a reservation stays as before
         and tstzrange(r.starts_at, r.ends_at, '[)') && tstzrange(v_req.depart_at, v_end, '[)')) then
    perform set_config('app.edit_over_reservation', v_edit_car::text, true);
    v_over_res := public._auto_approve_free_car(p_request_id, v_end, v_turnaround, v_turnaround, v_pref, v_is_one_way, false, v_edit_car);
    perform set_config('app.edit_over_reservation', '', true);
    if v_over_res is not null then
      v_strict := v_over_res;
    end if;
  end if;
  -- An edit stays on its own car when only a turnaround is in the way, before any other car is looked at.
  if v_edit_car is not null and v_strict is distinct from v_edit_car and (v_mode = 'allow' or (v_mode = 'offer' and v_public)) then
    v_waived := public._auto_approve_free_car(p_request_id, v_end, interval '0', v_turnaround, v_pref, v_is_one_way, v_before_ok, v_edit_car);
  end if;
  if v_waived is null and v_strict is not null then
    -- PR3 (owner 2026-11-15): an edit never changes car silently. With `app.edit_other_car` = 'ask' and a ride in the
    -- way on the booked car, nothing is placed and the result names that ride and the free car (submit_request asks).
    if v_edit_car is not null and v_strict <> v_edit_car and coalesce(current_setting('app.edit_other_car', true), '') = 'ask' then
      v_blocker := public._edit_car_blocker(v_edit_car, v_req.depart_at, v_end, v_req.requester_id);
    end if;
    if v_blocker is null then v_car_id := v_strict; end if;
  elsif v_waived is null and (v_mode = 'allow' or (v_mode = 'offer' and v_public)) then
    v_waived := public._auto_approve_free_car(p_request_id, v_end, interval '0', v_turnaround, v_pref, v_is_one_way, v_before_ok, null);
  end if;

  if v_waived is not null then
    v_short := public._short_turnaround_info(v_waived, v_end, null);
    v_prev := case when v_before_ok then public._short_turnaround_before_info(v_waived, v_req.depart_at, null) end;
    v_ask_after := v_short is not null and (v_short ->> 'recipient_id')::uuid is distinct from v_req.requester_id;
    v_ask_before := v_prev is not null and (v_prev ->> 'recipient_id')::uuid is distinct from v_req.requester_id;
    if v_mode = 'offer' and (v_ask_after or v_ask_before) then
      perform set_config('app.audit_reason', 'try_auto_approve:short_turnaround', true);
      update public.requests set status = 'waitlisted', status_reason = 'WAITLISTED_NO_CAR' where id = p_request_id;
      perform set_config('app.system_status_transition', 'off', true);
      return jsonb_strip_nulls(jsonb_build_object('status', 'waitlisted', 'reason', 'WAITLISTED_NO_CAR',
        'short_turnaround', case when v_ask_after then v_short - 'recipient_id' end,
        'short_turnaround_before', case when v_ask_before then v_prev - 'recipient_id' end));
    end if;
    v_car_id := v_waived;
    v_waive := true;
  end if;

  if v_car_id is null and v_blocker is null and v_edit_car is not null
     and coalesce(current_setting('app.edit_other_car', true), '') = 'ask' then
    v_blocker := public._edit_car_blocker(v_edit_car, v_req.depart_at, v_end, v_req.requester_id);   -- no other car either
  end if;
  if v_blocker is not null then
    perform set_config('app.audit_reason', 'try_auto_approve:edit_car_taken', true);
    update public.requests set status = 'waitlisted', status_reason = 'WAITLISTED_NO_CAR' where id = p_request_id;
    perform set_config('app.system_status_transition', 'off', true);
    return jsonb_strip_nulls(jsonb_build_object('status', 'waitlisted', 'reason', 'WAITLISTED_NO_CAR', 'car_blocker', v_blocker,
      'other_car', (select jsonb_build_object('id', c.id, 'name', c.name) from public.cars c where c.id = v_strict)));
  end if;
  select c.* into v_car from public.cars c where c.id = v_car_id;

  if v_car.id is null then
    perform set_config('app.audit_reason', 'try_auto_approve:no_car', true);
    update public.requests set status = 'waitlisted', status_reason = 'WAITLISTED_NO_CAR' where id = p_request_id;
    -- REQ §13.100 (QB24): the publish sweep (form_waitlist_groups) tells the Sadran once, through the
    -- contested-group notice, not with a "new request" notice per leftover request.
    if coalesce(current_setting('app.waitlist_sweep', true), 'off') <> 'on'
       and coalesce(current_setting('app.late_request_notice', true), 'off') <> 'on' then
      perform public.enqueue_notification(s.profile_id, 'waitlisted_request', v_req.department_id, v_req.week_start,
        jsonb_build_object('requestId', p_request_id::text), jsonb_build_object('request_id', p_request_id),
        format('waitlisted_request:%s', p_request_id))
      from public.sadranim_of(v_req.department_id, v_req.week_start) as s(profile_id);
    end if;
    perform set_config('app.system_status_transition', 'off', true);
    -- 20260910091900 (contested waiting-list groups, REQ §7.3): join_waitlist_group() is a
    -- round-trip-only no-op for a one-way leg, so this stays safe to call unconditionally.
    if public.join_waitlist_group(p_request_id) is not null then
      return jsonb_build_object('status', 'waitlisted', 'reason', 'WAITLISTED_CONTESTED');
    end if;
    -- REQ §13.157: an open group this request could join is offered, never joined for them.
    v_offer := public.waitlist_group_offer(p_request_id);
    if v_offer is not null then
      return jsonb_build_object('status', 'waitlisted', 'reason', 'WAITLISTED_NO_CAR', 'group_offer', v_offer);
    end if;
    return jsonb_build_object('status', 'waitlisted', 'reason', 'WAITLISTED_NO_CAR');
  end if;

  perform set_config('app.audit_reason', 'try_auto_approve:assigned', true);
  if v_waive then
    v_gap := (v_short ->> 'gap')::smallint;
    -- the ride before gives up the rest of its turnaround (as a manual placement does)
    update public.rides p
       set turnaround_override_minutes = greatest((extract(epoch from (v_req.depart_at - p.ends_at)) / 60)::int, 0)::smallint
     where p.car_id = v_car.id and p.status <> 'cancelled' and not p.draft_hold
       and p.ends_at <= v_req.depart_at and p.blocked_until > v_req.depart_at;
  end if;
  -- R13B14: a ride on a day that is not published yet is a draft, like every other ride there.
  v_status := case when public.is_day_public(v_req.department_id, v_req.week_start,
                      (v_req.depart_at at time zone 'Asia/Jerusalem')::date)
              then 'confirmed'::public.ride_status else 'draft'::public.ride_status end;
  if v_is_one_way then
    insert into public.rides (department_id, week_start, car_id, starts_at, ends_at, origin_id, destination_id,
      driver_id, status, is_pinned, pin_reason, created_by, turnaround_override_minutes)
    values (v_req.department_id, v_req.week_start, v_car.id, v_req.depart_at, v_end, v_req.origin_id, v_req.destination_id,
      v_driver, v_status, true, 'AUTO_APPROVED', v_req.requester_id, v_gap)
    returning id into v_ride_id;

    insert into public.ride_requests (ride_id, request_id, role, leg, car_mode)
    values (v_ride_id, p_request_id, 'driver', 'out', 'relay');

    update public.requests set status = 'assigned', status_reason = 'AUTO_APPROVED_RELAY' where id = p_request_id;
  else
    insert into public.rides (department_id, week_start, car_id, starts_at, ends_at, origin_id, destination_id,
      driver_id, status, is_pinned, pin_reason, created_by, turnaround_override_minutes)
    values (v_req.department_id, v_req.week_start, v_car.id, v_req.depart_at, v_req.return_at, v_req.origin_id, v_req.origin_id,
      v_req.requester_id, v_status, true, 'AUTO_APPROVED', v_req.requester_id, v_gap)
    returning id into v_ride_id;

    insert into public.ride_requests (ride_id, request_id, role, leg, car_mode)
    values (v_ride_id, p_request_id, 'driver', 'both', 'keep');

    update public.requests set status = 'assigned', status_reason = 'AUTO_APPROVED_FREE_CAR' where id = p_request_id;
  end if;

  perform public.assert_car_chain(v_car.id, v_req.week_start);
  perform set_config('app.system_status_transition', 'off', true);
  if v_gap is not null then
    perform public._notify_short_turnaround(v_car.id, v_end, v_ride_id, coalesce((select auth.uid()), v_req.requester_id));
  end if;
  if v_waive and v_prev is not null then
    perform public._notify_short_turnaround_before(v_car.id, v_req.depart_at, v_ride_id, coalesce((select auth.uid()), v_req.requester_id));
  end if;

  perform public.enqueue_notification(v_req.requester_id, 'auto_approved', v_req.department_id, v_req.week_start,
    jsonb_build_object('requestId', p_request_id::text), jsonb_build_object('request_id', p_request_id, 'ride_id', v_ride_id),
    format('auto_approved:%s', p_request_id));
  perform public.enqueue_notification(s.profile_id, 'auto_approved', v_req.department_id, v_req.week_start,
    jsonb_build_object('requestId', p_request_id::text), jsonb_build_object('request_id', p_request_id, 'ride_id', v_ride_id),
    format('auto_approved:%s:%s', p_request_id, s.profile_id))
  from public.sadranim_of(v_req.department_id, v_req.week_start) as s(profile_id);

  return jsonb_build_object('status', 'assigned', 'ride_id', v_ride_id, 'car_id', v_car.id);
end;
$$;
