-- Owner 2026-12-03 (REQ item 283): every name in the אנשים tab opens the same dialog; taking out someone who rides on
-- their own request (a guest request on someone else's ride) asks what happens to it:
--   wait_all   - their request leaves the ride with everyone on it and waits again (a free car, else the waiting list)
--   wait_alone - only they wait again; the people riding with them stay on the ride as "+ נוסעים" passengers
--   remove     - their request is cancelled (as remove_ride_person 'req:'); the people with them stay on the ride
-- The ride's own (base) request keeps the single question (remove_ride_person).

insert into public.notification_templates (event, channel, variant, title, body)
select 'outcome_changed', ch, 'passenger_removed_waiting', 'הוצאת מנסיעה',
       '{{byName}} הוציא/ה אותך מהנסיעה {{route}} ביום {{day}}. הבקשה שלך לא בוטלה — מחפשים לה רכב פנוי, ואם אין, היא ברשימת ההמתנה. אם הנסיעה כבר לא רלוונטית, נא לבטל אותה.'
from unnest(array['inbox', 'push']::public.notification_channel[]) ch
on conflict do nothing;

-- The people on a request other than its requester (companions, children, named guests) move to the ride's
-- ride_passengers with the request's leg; the request's seat counts drop by them (as remove_ride_person counts them).
create or replace function public._request_people_to_ride_passengers(p_ride_id uuid, p_request_id uuid, p_actor uuid)
returns void
language plpgsql security definer
set search_path = public, pg_temp
as $$
declare r public.rides%rowtype; q public.requests%rowtype; v_leg public.ride_leg; c record; v_adult boolean; g text;
begin
  select * into r from public.rides where id = p_ride_id;
  select * into q from public.requests where id = p_request_id;
  v_leg := coalesce(public.ride_request_ride_leg(p_ride_id, p_request_id), 'both');
  for c in select rc.profile_id, p.full_name from public.request_companions rc join public.profiles p on p.id = rc.profile_id
           where rc.request_id = p_request_id and rc.profile_id is distinct from r.driver_id loop
    delete from public.request_companions where request_id = p_request_id and profile_id = c.profile_id;
    update public.requests set adults = greatest(adults - 1, 1) where id = p_request_id;
    insert into public.ride_passengers (ride_id, department_id, week_start, person_id, display_name, seat_kind, added_by, leg)
    values (r.id, r.department_id, r.week_start, c.profile_id, coalesce(c.full_name, ''), 'adult', p_actor, v_leg)
    on conflict do nothing;
  end loop;
  for c in select ch.id, ch.full_name, ch.birth_year from public.request_children rc join public.children ch on ch.id = rc.child_id
           where rc.request_id = p_request_id loop
    v_adult := c.birth_year is not null
      and extract(year from coalesce(q.depart_at, now()) at time zone 'Asia/Jerusalem')::int - c.birth_year >= 8;
    delete from public.request_children where request_id = p_request_id and child_id = c.id;
    update public.requests set adults = case when v_adult then greatest(adults - 1, 1) else adults end,
      child_seats = case when v_adult then child_seats else greatest(child_seats - 1, 0) end
    where id = p_request_id;
    insert into public.ride_passengers (ride_id, department_id, week_start, child_id, display_name, seat_kind, added_by, leg)
    values (r.id, r.department_id, r.week_start, c.id, c.full_name, case when v_adult then 'adult' else 'child_seat' end, p_actor, v_leg)
    on conflict do nothing;
  end loop;
  foreach g in array coalesce(q.guest_passenger_names, '{}') loop
    insert into public.ride_passengers (ride_id, department_id, week_start, display_name, seat_kind, added_by, leg)
    values (r.id, r.department_id, r.week_start, g, 'adult', p_actor, v_leg);
  end loop;
  if cardinality(coalesce(q.guest_passenger_names, '{}')) > 0 then
    update public.requests set adults = greatest(adults - cardinality(q.guest_passenger_names), 1), guest_passenger_names = '{}'
    where id = p_request_id;
  end if;
end $$;
revoke all on function public._request_people_to_ride_passengers(uuid, uuid, uuid) from public, anon, authenticated;

create or replace function public.remove_ride_requester(p_ride_id uuid, p_request_id uuid, p_expected_version integer, p_mode text)
returns jsonb
language plpgsql security definer
set search_path = public, pg_temp
as $$
declare
  v_ride public.rides%rowtype; v_actor uuid := (select auth.uid()); q public.requests%rowtype;
  v_told uuid[]; v_by text; v_route text; v_day text; v_prev text; v_res jsonb; p uuid; v_name text;
begin
  if p_mode not in ('wait_all', 'wait_alone', 'remove') then raise exception 'invalid_ride_passenger' using errcode = 'P0001'; end if;
  select * into v_ride from public.rides where id = p_ride_id for update;
  if not found or v_ride.status = 'cancelled' then raise exception 'ride_not_found' using errcode = 'P0001'; end if;
  -- remove_ride_person's gate
  if not public.member_of(v_ride.department_id) then raise exception 'not_authorized' using errcode = 'P0001'; end if;
  if not (public.is_week_public(v_ride.department_id, v_ride.week_start) or public.can_manage_week(v_ride.department_id, v_ride.week_start)) then
    raise exception 'ride_week_not_public' using errcode = 'P0001';
  end if;
  if p_expected_version is null or v_ride.version <> p_expected_version then perform public.raise_stale_version(); end if;
  if exists (select 1 from public.weeks where department_id = v_ride.department_id and week_start = v_ride.week_start and phase = 'archived') then
    raise exception 'week_archived' using errcode = 'P0001';
  end if;
  select * into q from public.requests where id = p_request_id;
  if q.id is null or not exists (select 1 from public.ride_requests where ride_id = p_ride_id and request_id = p_request_id) then
    raise exception 'ride_not_found' using errcode = 'P0001';
  end if;
  if q.requester_id = v_ride.driver_id then raise exception 'ride_driver_not_removable' using errcode = 'P0001'; end if;

  if p_mode <> 'wait_all' then
    perform set_config('app.audit_reason', 'remove_ride_requester', true);
    perform public._request_people_to_ride_passengers(p_ride_id, p_request_id, v_actor);
  end if;
  if p_mode = 'remove' then
    -- the cancel itself, with its own notices (remove_ride_person 'req:')
    perform public.remove_ride_person(p_ride_id, (select version from public.rides where id = p_ride_id), 'req:' || p_request_id);
    return jsonb_build_object('request_status', (select status from public.requests where id = p_request_id));
  end if;

  -- back to waiting: who goes with the request is told (before the companions leave with it)
  v_told := array(select q.requester_id union select rc.profile_id from public.request_companions rc where rc.request_id = p_request_id);
  perform set_config('app.audit_reason', 'passenger_cancelled_own_request', true);
  perform public._unmerge_core(p_ride_id, p_request_id, 'REMOVED_TO_WAITLIST');
  perform set_config('app.audit_reason', 'remove_ride_requester', true);
  if (select status from public.requests where id = p_request_id) = 'submitted' then
    v_res := public.try_auto_approve(p_request_id);
  end if;
  if (select status from public.requests where id = p_request_id) = 'submitted'
     and public.is_day_public(v_ride.department_id, v_ride.week_start, (v_ride.starts_at at time zone 'Asia/Jerusalem')::date) then
    v_prev := coalesce(nullif(current_setting('app.system_status_transition', true), ''), 'off');
    perform set_config('app.system_status_transition', 'on', true);
    update public.requests set status = 'waitlisted', status_reason = 'WAITLISTED_NO_CAR' where id = p_request_id;
    perform set_config('app.system_status_transition', v_prev, true);
  end if;
  if public.is_day_public(v_ride.department_id, v_ride.week_start, (v_ride.starts_at at time zone 'Asia/Jerusalem')::date) then
    select full_name into v_by from public.profiles where id = v_actor;
    v_route := coalesce(public.request_route_label(p_request_id), '');
    v_day := public.day_date_label(v_ride.starts_at);
    foreach p in array v_told loop
      continue when p is null or p = v_actor;
      perform public.enqueue_notification(p, 'outcome_changed', v_ride.department_id, v_ride.week_start,
        jsonb_build_object('byName', coalesce(v_by, ''), 'route', v_route, 'day', v_day),
        jsonb_build_object('variant', 'passenger_removed_waiting', 'ride_id', p_ride_id, 'request_id', p_request_id),
        format('passenger_removed_waiting:%s:%s:%s', p_ride_id, p_request_id, p));
    end loop;
    -- the driver hears it as a passenger leaving (leave_ride_as_guest's notice)
    select full_name into v_name from public.profiles where id = q.requester_id;
    if v_ride.driver_id is not null and v_ride.driver_id is distinct from v_actor and v_ride.driver_id is distinct from q.requester_id then
      perform public._notify_rider_left(v_ride.driver_id, p_ride_id, v_name, v_route, v_day,
        format('passenger_left:%s:%s:%s', p_ride_id, p_request_id, v_ride.driver_id));
    end if;
  end if;
  return coalesce(v_res, '{}'::jsonb) || jsonb_build_object('request_status', (select status from public.requests where id = p_request_id));
end $$;
revoke all on function public.remove_ride_requester(uuid, uuid, integer, text) from public, anon;
grant execute on function public.remove_ride_requester(uuid, uuid, integer, text) to authenticated;

-- Who would be told by remove_ride_requester (the confirmation's "יקבלו הודעה: …"): the real call, rolled back.
create or replace function public.remove_ride_requester_told(p_ride_id uuid, p_request_id uuid, p_expected_version integer, p_mode text)
returns jsonb
language plpgsql security definer
set search_path = public, pg_temp
as $$
declare r public.rides%rowtype; v_ids uuid[]; v_ok boolean := false; v_notes uuid[]; v_held jsonb;
begin
  select * into r from public.rides where id = p_ride_id;
  if not found then return null; end if;
  select coalesce(array_agg(n.id), '{}') into v_notes from public.notifications n
   where n.department_id = r.department_id and n.week_start = r.week_start;
  select coalesce(jsonb_object_agg(h.id, h.updated_at), '{}') into v_held from public.held_notices h
   where h.department_id = r.department_id and h.week_start = r.week_start;
  begin
    perform public.remove_ride_requester(p_ride_id, p_request_id, p_expected_version, p_mode);
    select array_agg(distinct x) into v_ids from (
      select n.recipient_id as x from public.notifications n
       where n.department_id = r.department_id and n.week_start = r.week_start and n.id <> all(v_notes)
      union
      select h.recipient_id from public.held_notices h
       where h.department_id = r.department_id and h.week_start = r.week_start
         and (v_held ->> h.id::text) is distinct from to_jsonb(h.updated_at) #>> '{}') s;
    v_ok := true;
    raise exception 'remove_ride_requester_told_rollback' using errcode = 'P0001';
  exception when others then
    if sqlerrm <> 'remove_ride_requester_told_rollback' then v_ok := false; end if;
  end;
  if not v_ok then return null; end if;
  return jsonb_build_object('names', coalesce((select jsonb_agg(p.full_name order by p.full_name) from public.profiles p where p.id = any(v_ids)), '[]'::jsonb));
end $$;
revoke all on function public.remove_ride_requester_told(uuid, uuid, integer, text) from public, anon;
grant execute on function public.remove_ride_requester_told(uuid, uuid, integer, text) to authenticated;
