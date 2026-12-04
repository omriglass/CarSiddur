-- RM1 (owner 2026-12-04, QA run 25 seed 2834) - taking people off a ride, notices:
--  * B1: "הוסרת מנסיעה" / a removed companion / child names the person's own trip, not where the car ends;
--  * the driver is told whenever someone is taken off their ride (a free-text guest too) unless the driver did it,
--    and the notice names a kept place nobody needs any more (" · ייתכן שכבר לא צריך לעצור בעין שמר ובתל אביב");
--  * someone leaving on their own is "X לא נוסע/ת איתך יותר" for the driver (never "X הסיר/ה את X"), and someone taking
--    the wheel themselves is "X לוקח/ת את הנהיגה" for the old driver (never "X שיבצ/ה את X");
--  * "back to waiting alone": the people riding with them get their places on the ride, and the requester's notice
--    says who continues ("אמי ו-שני ממשיכים בנסיעה.");
--  * the places of whoever leaves stay on the ride (_keep_request_stops, 20261204100000);
--  * B6: a held "X הוסר/ה" for the driver is no longer dropped at "שלח את כל ההצעות" because the ride's own hours, car
--    and driver did not change.

insert into public.text_fragments (key, body) values
  ('ride.stop_maybe_unneeded', ' · ייתכן שכבר לא צריך לעצור {{places}}'),
  ('ride.stop_at', 'ב{{place}}'),
  ('ride.stop_and', ' ו'),
  ('ride.continue_one', ' {{names}} ממשיך/ה בנסיעה.'),
  ('ride.continue_many', ' {{names}} ממשיכים בנסיעה.')
on conflict (key) do update set body = excluded.body, updated_at = now();

update public.notification_templates set body = '{{route}} · {{day}}{{hoursLine}}{{stopLine}}', updated_at = now()
 where event = 'outcome_changed' and variant in ('passenger_left', 'passenger_left_many') and channel in ('push', 'inbox');
update public.notification_templates set body = '{{byName}} הסיר/ה את {{names}} מהנסיעה שלך ביום {{day}}{{stopLine}}', updated_at = now()
 where event = 'outcome_changed' and variant = 'passengers_removed' and channel in ('push', 'inbox');
update public.notification_templates
   set body = '{{byName}} הוציא/ה אותך מהנסיעה {{route}} ביום {{day}}.{{staysLine}} הבקשה שלך לא בוטלה — מחפשים לה רכב פנוי, ואם אין, היא ברשימת ההמתנה. אם הנסיעה כבר לא רלוונטית, נא לבטל אותה.',
       updated_at = now()
 where event = 'outcome_changed' and variant = 'passenger_removed_waiting' and channel in ('push', 'inbox');

insert into public.notification_templates (event, channel, variant, title, body)
select 'outcome_changed', ch, 'driver_took_over_stays', '{{driverName}} לוקח/ת את הנהיגה',
       '{{driverName}} נוהג/ת עכשיו בנסיעה {{route}} · {{day}}. את/ה נשאר/ת בנסיעה כנוסע/ת.'
from unnest(array['inbox', 'push']::public.notification_channel[]) ch
on conflict do nothing;

-- " · ייתכן שכבר לא צריך לעצור בעין שמר ובתל אביב" for the ride's kept places nobody needs, '' when none.
create or replace function public._kept_stop_line(p_ride_id uuid)
returns text
language plpgsql stable security definer
set search_path = public, pg_temp
as $$
declare v_names text[] := public._ride_kept_unneeded_names(p_ride_id); v_at text[]; n int;
begin
  n := cardinality(v_names);
  if n = 0 then return ''; end if;
  select array_agg(public._frag('ride.stop_at', jsonb_build_object('place', x.nm)) order by x.o) into v_at
  from unnest(v_names) with ordinality x(nm, o);
  return public._frag('ride.stop_maybe_unneeded', jsonb_build_object('places',
    case when n = 1 then v_at[1]
         else array_to_string(v_at[1 : n - 1], ', ') || public._frag('ride.stop_and') || v_at[n] end));
end $$;
revoke all on function public._kept_stop_line(uuid) from public, anon, authenticated;

-- Where a request's own riders get on and off, as ride_passengers columns (leg 'both': the way back in return_*).
create or replace function public._request_rider_places(q public.requests, p_leg public.ride_leg)
returns table (b_id uuid, b_text text, a_id uuid, a_text text, rb_id uuid, rb_text text, ra_id uuid, ra_text text)
language sql stable
set search_path = public, pg_temp
as $$
  select case when p_leg = 'return' then q.destination_id else q.origin_id end,
         nullif(btrim(case when p_leg = 'return' then q.destination_text else q.origin_text end), ''),
         case when p_leg = 'return' then q.origin_id else q.destination_id end,
         nullif(btrim(case when p_leg = 'return' then q.origin_text else q.destination_text end), ''),
         case when p_leg = 'both' then q.destination_id end,
         case when p_leg = 'both' then nullif(btrim(q.destination_text), '') end,
         case when p_leg = 'both' then q.origin_id end,
         case when p_leg = 'both' then nullif(btrim(q.origin_text), '') end
$$;
revoke all on function public._request_rider_places(public.requests, public.ride_leg) from public, anon, authenticated;

-- A ride kept for nobody (its requests all left) is still named by the trip it was for, not "home → home".
create or replace function public.ride_notice_route(p_ride_id uuid)
returns text
language sql stable security definer
set search_path = public, pg_temp
as $$
  select coalesce(
    public.request_route_label(public.ride_notice_request(p_ride_id)),
    public.request_route_label((select k.request_id from public.ride_kept_stops k where k.ride_id = p_ride_id
                                 group by k.request_id order by min(k.created_at), k.request_id limit 1)),
    (select public.route_label(r.department_id, r.origin_id, null, r.destination_id, null) from public.rides r where r.id = p_ride_id),
    '');
$$;

CREATE OR REPLACE FUNCTION "public"."_notify_rider_left"("p_recipient" "uuid", "p_ride_id" "uuid", "p_leaver_name" "text", "p_route" "text", "p_day" "text", "p_dedupe" "text") RETURNS "void"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public', 'pg_temp'
    AS $$
declare
  r public.rides%rowtype; v_old record; v_old_ids uuid[]; v_leavers jsonb := to_jsonb(array[coalesce(p_leaver_name, '')]);
  v_names text; v_notif uuid; v_hours text := ''; v_stop text := '';
begin
  select * into r from public.rides where id = p_ride_id;
  for v_old in
    select n.id, n.data from public.notifications n
    where n.recipient_id = p_recipient and n.event = 'outcome_changed' and n.read_at is null
      and n.data ->> 'variant' in ('passenger_left', 'passenger_left_many') and n.data ->> 'ride_id' = p_ride_id::text
      and n.data ? 'leavers' order by n.created_at, n.id
  loop
    v_old_ids := array_append(v_old_ids, v_old.id);
    v_leavers := (v_old.data -> 'leavers') || v_leavers;
  end loop;
  -- each name once, first mention first
  select jsonb_agg(nm order by o) into v_leavers
  from (select nm, min(o) as o from jsonb_array_elements_text(v_leavers) with ordinality u(nm, o) group by nm) x;
  select case when jsonb_array_length(v_leavers) = 1 then v_leavers ->> 0
    else array_to_string(array(select jsonb_array_elements_text(v_leavers) offset 0 limit jsonb_array_length(v_leavers) - 1), ', ')
         || public._frag('list.and') || (v_leavers ->> (jsonb_array_length(v_leavers) - 1)) end into v_names;
  -- R24B4: the driver is asked to check the hours the ride kept
  if r.id is not null and r.status <> 'cancelled' and r.driver_id = p_recipient then
    v_hours := public._frag('ride.hours_check', jsonb_build_object(
      'from', to_char(r.starts_at at time zone 'Asia/Jerusalem', 'HH24:MI'),
      'to', to_char(r.ends_at at time zone 'Asia/Jerusalem', 'HH24:MI')));
    -- RM1: a place on the ride nobody needs any more since they left
    v_stop := public._kept_stop_line(r.id);
  end if;
  v_notif := public.enqueue_notification(p_recipient, 'outcome_changed', r.department_id, r.week_start,
    jsonb_build_object('names', v_names, 'route', coalesce(p_route, ''), 'day', p_day, 'hoursLine', v_hours, 'stopLine', v_stop),
    jsonb_build_object('variant', case when jsonb_array_length(v_leavers) > 1 then 'passenger_left_many' else 'passenger_left' end,
      'ride_id', r.id, 'leavers', v_leavers),
    p_dedupe);
  if v_notif is not null and v_old_ids is not null then
    delete from public.notifications where id = any(v_old_ids);
    delete from public.push_outbox where notification_id = v_notif;
  end if;
end $$;


CREATE OR REPLACE FUNCTION "public"."_request_people_to_ride_passengers"("p_ride_id" "uuid", "p_request_id" "uuid", "p_actor" "uuid") RETURNS "void"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public', 'pg_temp'
    AS $$
declare r public.rides%rowtype; q public.requests%rowtype; v_leg public.ride_leg; c record; v_adult boolean; g text;
begin
  select * into r from public.rides where id = p_ride_id;
  select * into q from public.requests where id = p_request_id;
  v_leg := coalesce(public.ride_request_ride_leg(p_ride_id, p_request_id), 'both');
  for c in select rc.profile_id, p.full_name from public.request_companions rc join public.profiles p on p.id = rc.profile_id
           where rc.request_id = p_request_id and rc.profile_id is distinct from r.driver_id loop
    delete from public.request_companions where request_id = p_request_id and profile_id = c.profile_id;
    update public.requests set adults = greatest(adults - 1, 1) where id = p_request_id;
    insert into public.ride_passengers (ride_id, department_id, week_start, person_id, display_name, seat_kind, added_by, leg,
      board_place_id, board_place_text, alight_place_id, alight_place_text,
      return_board_place_id, return_board_place_text, return_alight_place_id, return_alight_place_text)
    select r.id, r.department_id, r.week_start, c.profile_id, coalesce(c.full_name, ''), 'adult', p_actor, v_leg,
      pl.b_id, pl.b_text, pl.a_id, pl.a_text, pl.rb_id, pl.rb_text, pl.ra_id, pl.ra_text
    from public._request_rider_places(q, v_leg) pl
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
    insert into public.ride_passengers (ride_id, department_id, week_start, child_id, display_name, seat_kind, added_by, leg,
      board_place_id, board_place_text, alight_place_id, alight_place_text,
      return_board_place_id, return_board_place_text, return_alight_place_id, return_alight_place_text)
    select r.id, r.department_id, r.week_start, c.id, c.full_name, case when v_adult then 'adult' else 'child_seat' end, p_actor, v_leg,
      pl.b_id, pl.b_text, pl.a_id, pl.a_text, pl.rb_id, pl.rb_text, pl.ra_id, pl.ra_text
    from public._request_rider_places(q, v_leg) pl
    on conflict do nothing;
  end loop;
  foreach g in array coalesce(q.guest_passenger_names, '{}') loop
    insert into public.ride_passengers (ride_id, department_id, week_start, display_name, seat_kind, added_by, leg,
      board_place_id, board_place_text, alight_place_id, alight_place_text,
      return_board_place_id, return_board_place_text, return_alight_place_id, return_alight_place_text)
    select r.id, r.department_id, r.week_start, g, 'adult', p_actor, v_leg,
      pl.b_id, pl.b_text, pl.a_id, pl.a_text, pl.rb_id, pl.rb_text, pl.ra_id, pl.ra_text
    from public._request_rider_places(q, v_leg) pl;
  end loop;
  if cardinality(coalesce(q.guest_passenger_names, '{}')) > 0 then
    update public.requests set adults = greatest(adults - cardinality(q.guest_passenger_names), 1), guest_passenger_names = '{}'
    where id = p_request_id;
  end if;
end $$;


CREATE OR REPLACE FUNCTION "public"."remove_ride_person"("p_ride_id" "uuid", "p_expected_version" integer, "p_key" "text") RETURNS "void"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public', 'pg_temp'
    AS $$
declare
  v_ride public.rides%rowtype;
  v_actor uuid := (select auth.uid());
  v_actor_name text;
  v_destination_name text;
  v_route text;
  v_prefix text;
  v_request_id uuid;
  v_profile_id uuid;
  v_child_id uuid;
  v_ride_passenger_id uuid;
  v_n int;
  v_display_name text;
  v_new_version int;
  v_removed_person_id uuid;
  v_removed_child_id uuid;
  v_removed_display_name text;
  v_skip_notify boolean := false;
  v_guardian record;
  v_requester uuid;
  v_child_adult boolean;
  v_leg public.ride_leg;
  v_still_rides boolean := false;
  v_rp_board_id uuid; v_rp_board_text text; v_rp_alight_id uuid; v_rp_alight_text text;
begin
  select * into v_ride from public.rides where id = p_ride_id for update;
  if not found or v_ride.status = 'cancelled' then raise exception 'ride_not_found' using errcode = 'P0001'; end if;

  if not public.member_of(v_ride.department_id) then
    raise exception 'not_authorized' using errcode = 'P0001';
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

  v_prefix := split_part(coalesce(p_key, ''), ':', 1);
  perform set_config('app.audit_reason', 'remove_ride_person', true);

  if v_prefix = 'driver' then
    raise exception 'ride_driver_not_removable' using errcode = 'P0001';

  elsif v_prefix = 'added' then
    v_ride_passenger_id := nullif(split_part(p_key, ':', 2), '')::uuid;
    select person_id, child_id, display_name into v_removed_person_id, v_removed_child_id, v_removed_display_name
    from public.ride_passengers where id = v_ride_passenger_id and ride_id = p_ride_id;
    if not found then raise exception 'ride_not_found' using errcode = 'P0001'; end if;
    select leg, board_place_id, board_place_text, alight_place_id, alight_place_text
      into v_leg, v_rp_board_id, v_rp_board_text, v_rp_alight_id, v_rp_alight_text
      from public.ride_passengers where id = v_ride_passenger_id;
    delete from public.ride_passengers where id = v_ride_passenger_id;
    v_skip_notify := v_removed_person_id is null and v_removed_child_id is null; -- free-text guest

  elsif v_prefix = 'comp' then
    v_request_id := nullif(split_part(p_key, ':', 2), '')::uuid;
    v_profile_id := nullif(split_part(p_key, ':', 3), '')::uuid;
    if v_request_id is null or v_profile_id is null
      or not exists (select 1 from public.ride_requests where ride_id = p_ride_id and request_id = v_request_id)
    then
      raise exception 'ride_not_found' using errcode = 'P0001';
    end if;
    -- DP1-4: the driver stays (as split_ride_companion); a named companion is one of the request's adults, so the seat goes too
    if v_profile_id is not distinct from v_ride.driver_id then raise exception 'ride_driver_not_removable' using errcode = 'P0001'; end if;
    select full_name into v_removed_display_name from public.profiles where id = v_profile_id;
    delete from public.request_companions where request_id = v_request_id and profile_id = v_profile_id;
    if not found then raise exception 'ride_not_found' using errcode = 'P0001'; end if;
    update public.requests set adults = greatest(adults - 1, 1), updated_at = now() where id = v_request_id
    returning requester_id into v_requester;
    v_removed_person_id := v_profile_id;
    select leg into v_leg from public.ride_requests where ride_id = p_ride_id and request_id = v_request_id;

  elsif v_prefix = 'child' then
    v_request_id := nullif(split_part(p_key, ':', 2), '')::uuid;
    v_child_id := nullif(split_part(p_key, ':', 3), '')::uuid;
    if v_request_id is null or v_child_id is null
      or not exists (select 1 from public.ride_requests where ride_id = p_ride_id and request_id = v_request_id)
    then
      raise exception 'ride_not_found' using errcode = 'P0001';
    end if;
    -- DP1-4: the child's seat goes with them, counted as set_request_children counts it (eight and above = an adult seat)
    select c.full_name, c.birth_year is not null
           and extract(year from coalesce(q.depart_at, now()) at time zone 'Asia/Jerusalem')::int - c.birth_year >= 8
      into v_removed_display_name, v_child_adult
      from public.children c, public.requests q where c.id = v_child_id and q.id = v_request_id;
    delete from public.request_children where request_id = v_request_id and child_id = v_child_id;
    if not found then raise exception 'ride_not_found' using errcode = 'P0001'; end if;
    update public.requests
      set adults = case when v_child_adult then greatest(adults - 1, 1) else adults end,
          child_seats = case when v_child_adult then child_seats else greatest(child_seats - 1, 0) end,
          updated_at = now()
      where id = v_request_id;
    v_removed_child_id := v_child_id;
    select leg into v_leg from public.ride_requests where ride_id = p_ride_id and request_id = v_request_id;

  elsif v_prefix = 'guest' then
    v_request_id := nullif(split_part(p_key, ':', 2), '')::uuid;
    v_n := nullif(split_part(p_key, ':', 3), '')::int;
    if v_request_id is null or v_n is null or v_n < 1
      or not exists (select 1 from public.ride_requests where ride_id = p_ride_id and request_id = v_request_id)
    then
      raise exception 'ride_not_found' using errcode = 'P0001';
    end if;
    select guest_passenger_names[v_n] into v_removed_display_name from public.requests where id = v_request_id;
    update public.requests
      set guest_passenger_names = guest_passenger_names[1 : v_n - 1] || guest_passenger_names[v_n + 1 : cardinality(guest_passenger_names)],
          adults = greatest(adults - 1, 1)   -- DP1-4: a named guest is one of the request's adults
      where id = v_request_id and v_n <= cardinality(guest_passenger_names);
    if not found then raise exception 'ride_not_found' using errcode = 'P0001'; end if;
    v_skip_notify := true; -- free-text guest: nobody is notified

  elsif v_prefix = 'req' then
    v_request_id := nullif(split_part(p_key, ':', 2), '')::uuid;
    if v_request_id is null then raise exception 'ride_not_found' using errcode = 'P0001'; end if;
    select requester_id into v_profile_id from public.requests where id = v_request_id;
    if v_profile_id is null
      or not exists (select 1 from public.ride_requests where ride_id = p_ride_id and request_id = v_request_id)
    then
      raise exception 'ride_not_found' using errcode = 'P0001';
    end if;
    if v_profile_id = v_ride.driver_id then
      raise exception 'ride_driver_not_removable' using errcode = 'P0001';
    end if;
    select full_name into v_removed_display_name from public.profiles where id = v_profile_id;
    select leg into v_leg from public.ride_requests where ride_id = p_ride_id and request_id = v_request_id;
    -- RM1: the places of their trip stay on the ride (marked for the driver when nobody needs them)
    perform public._keep_request_stops(p_ride_id, v_request_id);
    delete from public.ride_requests where ride_id = p_ride_id and request_id = v_request_id;
    perform set_config('app.system_status_transition', 'on', true);
    update public.requests set status = 'withdrawn', status_reason = 'WITHDRAWN_BY_MEMBER' where id = v_request_id;
    perform set_config('app.system_status_transition', 'off', true);
    v_removed_person_id := v_profile_id;

  else
    raise exception 'invalid_ride_passenger' using errcode = 'P0001';
  end if;

  update public.rides set updated_at = now() where id = p_ride_id
  returning version into v_new_version;

  -- DP1-4 (production 30.11): the person removed may still ride on the same way through another of the ride's entries
  -- (עומר, named on אלי's request and on his own). Then they never left the ride: no "you were removed" for them and no
  -- "X was removed" for the driver. The requester whose request lost them is still told (below).
  if v_removed_person_id is not null or v_removed_child_id is not null then
    v_still_rides := exists (
      select 1
      from public.ride_requests rr join public.requests q on q.id = rr.request_id
      where rr.ride_id = p_ride_id and (v_leg is null or v_leg = 'both' and rr.leg = 'both' or v_leg <> 'both' and rr.leg in ('both', v_leg))
        and ((v_removed_person_id is not null and (q.requester_id = v_removed_person_id
               or exists (select 1 from public.request_companions c where c.request_id = q.id and c.profile_id = v_removed_person_id)))
          or (v_removed_child_id is not null
               and exists (select 1 from public.request_children c where c.request_id = q.id and c.child_id = v_removed_child_id)))
      union all
      select 1 from public.ride_passengers rp
      where rp.ride_id = p_ride_id and (v_leg is null or v_leg = 'both' and rp.leg = 'both' or v_leg <> 'both' and rp.leg in ('both', v_leg))
        and (rp.person_id = v_removed_person_id or rp.child_id = v_removed_child_id));
  end if;

  select full_name into v_actor_name from public.profiles where id = v_actor;
  -- RM1 / B1: a notice names the person's own trip - their request's route, or where a "+ נוסעים" rider gets on and
  -- off - never only where the car ends (home, for a round trip)
  if v_request_id is not null then
    v_route := public.request_route_label(v_request_id);
    select coalesce(d.name, q.destination_text) into v_destination_name
      from public.requests q left join public.destinations d on d.id = q.destination_id where q.id = v_request_id;
  elsif v_rp_alight_id is not null or v_rp_alight_text is not null then
    v_route := public.route_label(v_ride.department_id, v_rp_board_id, v_rp_board_text, v_rp_alight_id, v_rp_alight_text);
    v_destination_name := coalesce((select d.name from public.destinations d where d.id = v_rp_alight_id), v_rp_alight_text);
  end if;
  v_route := coalesce(nullif(v_route, ''), public.ride_notice_route(p_ride_id));
  if v_destination_name is null then
    select name into v_destination_name from public.destinations where id = v_ride.destination_id;
  end if;

  -- The driver is always told who was taken off (a free-text guest too), unless the driver did it (RM1). Someone who
  -- left on their own is "X לא נוסע/ת איתך יותר", never "X הסיר/ה את X". A place nobody needs any more is named.
  if v_ride.driver_id is not null and v_ride.driver_id is distinct from v_actor and not v_still_rides then
    if v_actor is not null and v_removed_person_id is not distinct from v_actor then
      perform public._notify_rider_left(v_ride.driver_id, p_ride_id, v_removed_display_name, v_route,
        public.day_date_label(v_ride.starts_at), format('passenger_left:%s:%s:%s', p_ride_id, v_new_version, v_ride.driver_id));
    else
      perform public.enqueue_notification(v_ride.driver_id, 'outcome_changed', v_ride.department_id, v_ride.week_start,
        jsonb_build_object('byName', coalesce(v_actor_name, ''), 'names', coalesce(v_removed_display_name, ''),
          'stopLine', public._kept_stop_line(p_ride_id)),
        jsonb_build_object('variant', 'passengers_removed', 'ride_id', p_ride_id,
          'gone', case when v_removed_person_id is not null then jsonb_build_array(jsonb_build_object('person', v_removed_person_id))
                       when v_removed_child_id is not null then jsonb_build_array(jsonb_build_object('child', v_removed_child_id))
                       else '[]'::jsonb end),
        format('passengers_removed:%s:%s:%s', p_ride_id, v_new_version, v_ride.driver_id));
    end if;
  end if;

  if not v_skip_notify then
    if v_removed_person_id is not null and v_removed_person_id is distinct from v_actor and not v_still_rides then
      perform public.enqueue_notification(v_removed_person_id, 'outcome_changed', v_ride.department_id, v_ride.week_start,
        jsonb_build_object('byName', coalesce(v_actor_name, ''), 'destination', coalesce(v_destination_name, ''), 'route', coalesce(v_route, '')),
        jsonb_build_object('variant', case when v_prefix = 'req' then 'passenger_removed_request' else 'passenger_removed_you' end, 'ride_id', p_ride_id),
        format('passenger_removed_you:%s:%s:%s', p_ride_id, v_new_version, v_removed_person_id));
    end if;

    -- DP1-6: the person whose request it is hears who was taken off it (not the driver: told above; not the actor)
    if v_prefix = 'comp' and v_requester is not null and v_requester is distinct from v_actor
       and v_requester is distinct from v_ride.driver_id and v_requester is distinct from v_removed_person_id then
      perform public.enqueue_notification(v_requester, 'outcome_changed', v_ride.department_id, v_ride.week_start,
        jsonb_build_object('byName', coalesce(v_actor_name, ''), 'names', coalesce(v_removed_display_name, ''), 'route', coalesce(v_route, '')),
        jsonb_build_object('variant', 'companion_removed', 'ride_id', p_ride_id, 'request_id', v_request_id),
        format('companion_removed:%s:%s:%s', p_ride_id, v_new_version, v_requester));
    end if;

    if v_removed_child_id is not null and not v_still_rides then
      for v_guardian in select cg.profile_id from public.child_guardians cg where cg.child_id = v_removed_child_id loop
        if v_guardian.profile_id is distinct from v_actor then
          perform public.enqueue_notification(v_guardian.profile_id, 'outcome_changed', v_ride.department_id, v_ride.week_start,
            jsonb_build_object('byName', coalesce(v_actor_name, ''), 'childName', coalesce(v_removed_display_name, ''), 'destination', coalesce(v_destination_name, ''), 'route', coalesce(v_route, '')),
            jsonb_build_object('variant', 'child_removed', 'ride_id', p_ride_id),
            format('child_removed:%s:%s:%s:%s', p_ride_id, v_new_version, v_removed_child_id, v_guardian.profile_id));
        end if;
      end loop;
    end if;
  end if;
end;
$$;


CREATE OR REPLACE FUNCTION "public"."remove_ride_requester"("p_ride_id" "uuid", "p_request_id" "uuid", "p_expected_version" integer, "p_mode" "text") RETURNS "jsonb"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public', 'pg_temp'
    AS $$
declare
  v_ride public.rides%rowtype; v_actor uuid := (select auth.uid()); q public.requests%rowtype;
  v_told uuid[]; v_by text; v_route text; v_day text; v_prev text; v_res jsonb; p uuid; v_name text;
  v_stays text[] := '{}'; v_stays_line text := '';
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

  -- RM1 (Q2 decided 2026-12-04): "back to waiting alone" stays - the people riding with them may well be riding on a
  -- favour - and their own notice says who continues on the ride
  if p_mode = 'wait_alone' then
    select coalesce(array_agg(x.nm order by x.o, x.nm), '{}') into v_stays from (
      select p2.full_name as nm, 1 as o from public.request_companions rc join public.profiles p2 on p2.id = rc.profile_id
       where rc.request_id = p_request_id and rc.profile_id is distinct from v_ride.driver_id
      union all
      select ch.full_name, 2 from public.request_children rc join public.children ch on ch.id = rc.child_id where rc.request_id = p_request_id
      union all
      select g, 3 from unnest(coalesce(q.guest_passenger_names, '{}')) g) x
    where nullif(btrim(x.nm), '') is not null;
    if cardinality(v_stays) > 0 then
      v_stays_line := public._frag(case when cardinality(v_stays) = 1 then 'ride.continue_one' else 'ride.continue_many' end,
        jsonb_build_object('names', case when cardinality(v_stays) = 1 then v_stays[1]
          else array_to_string(v_stays[1 : cardinality(v_stays) - 1], ', ') || public._frag('list.and') || v_stays[cardinality(v_stays)] end));
    end if;
  end if;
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
  -- RM1: the places of their trip stay on the ride (so the ride keeps its route and hours)
  perform public._keep_request_stops(p_ride_id, p_request_id);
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
        jsonb_build_object('byName', coalesce(v_by, ''), 'route', v_route, 'day', v_day,
          'staysLine', case when p = q.requester_id then v_stays_line else '' end),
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


CREATE OR REPLACE FUNCTION "public"."leave_ride_as_guest"("p_ride_id" "uuid", "p_request_id" "uuid", "p_expected_version" integer) RETURNS "jsonb"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public', 'pg_temp'
    AS $$
declare
  v_ride public.rides%rowtype;
  v_actor uuid := (select auth.uid());
  v_res jsonb; v_leaver uuid; v_name text; v_prev text;
begin
  select * into v_ride from public.rides where id = p_ride_id for update;
  if not found or v_ride.status = 'cancelled' then raise exception 'ride_not_found' using errcode = 'P0001'; end if;
  if not public.member_of(v_ride.department_id) or not public.request_related(p_request_id, v_actor) then
    raise exception 'not_authorized' using errcode = 'P0001';
  end if;
  if p_expected_version is null or v_ride.version <> p_expected_version then perform public.raise_stale_version(); end if;
  if exists (select 1 from public.weeks w where w.department_id = v_ride.department_id and w.week_start = v_ride.week_start and w.phase = 'archived') then
    raise exception 'week_archived' using errcode = 'P0001';
  end if;
  -- the other people on the ride hear it as a passenger leaving (ride_requests_notify_fellows, merged when unread)
  perform set_config('app.audit_reason', 'passenger_cancelled_own_request', true);
  -- RM1: the places of their trip stay on the ride (the driver is told when nobody needs them any more)
  perform public._keep_request_stops(p_ride_id, p_request_id);
  perform public._unmerge_core(p_ride_id, p_request_id, 'LEFT_SHARED_RIDE');
  perform set_config('app.audit_reason', 'leave_ride_as_guest', true);
  -- and the ride's driver too (that trigger leaves the driver to the caller): one notice, merged the same way
  select q.requester_id, p.full_name into v_leaver, v_name from public.requests q join public.profiles p on p.id = q.requester_id
   where q.id = p_request_id;
  if v_ride.driver_id is not null and v_ride.driver_id is distinct from v_actor and v_ride.driver_id is distinct from v_leaver then
    perform public._notify_rider_left(v_ride.driver_id, p_ride_id, v_name, coalesce(public.request_route_label(p_request_id), ''),
      public.day_date_label(v_ride.starts_at), format('passenger_left:%s:%s:%s', p_ride_id, p_request_id, v_ride.driver_id));
  end if;
  if (select q.status from public.requests q where q.id = p_request_id) = 'submitted' then
    v_res := public.try_auto_approve(p_request_id);
  end if;
  -- QA run seed 3972 (R-LT1-M4): what try_auto_approve does not place (a הקפצה never is) waits on the waiting list on a
  -- published day, like a new request there - not 'submitted' with nobody looking at it
  if (select q.status from public.requests q where q.id = p_request_id) = 'submitted'
     and public.is_day_public(v_ride.department_id, v_ride.week_start, (v_ride.starts_at at time zone 'Asia/Jerusalem')::date) then
    v_prev := coalesce(nullif(current_setting('app.system_status_transition', true), ''), 'off');
    perform set_config('app.system_status_transition', 'on', true);
    update public.requests set status = 'waitlisted', status_reason = 'WAITLISTED_NO_CAR' where id = p_request_id;
    perform set_config('app.system_status_transition', v_prev, true);
  end if;
  return coalesce(v_res, '{}'::jsonb) || jsonb_build_object('request_status', (select q.status from public.requests q where q.id = p_request_id));
end;
$$;


CREATE OR REPLACE FUNCTION "public"."set_ride_driver_from_people"("p_ride_id" "uuid", "p_person_key" "text", "p_expected_version" integer, "p_allow_busy" boolean DEFAULT false, "p_round_trip" boolean DEFAULT false) RETURNS "jsonb"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public', 'pg_temp'
    AS $$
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
        -- RM1 (U1): someone taking the wheel themselves is "X לוקח/ת את הנהיגה", never "X שיבצ/ה את X"
        jsonb_build_object('variant', case when v_new = v_actor then 'driver_took_over_stays' else 'driver_replaced_stays' end, 'ride_id', r.id),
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


CREATE OR REPLACE FUNCTION "public"."_flush_held_notices"("p_department_id" "uuid", "p_week_start" "date", "p_days" "date"[], "p_skip" "text"[]) RETURNS integer
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public', 'pg_temp'
    AS $$
declare
  v_prev text := coalesce(current_setting('app.flushing_held_notices', true), '');
  g record;
  v_first public.held_notices%rowtype;
  v_last public.held_notices%rowtype;
  v_mem public.held_notices%rowtype;
  v_row public.held_notices%rowtype;
  v_now jsonb; v_now_related boolean; v_before_related boolean;
  v_sent integer := 0;
  k record; gm record; v_f public.held_notices%rowtype;
  v_fb boolean; v_nr boolean; v_vw jsonb;
  v_l_first uuid[]; v_j_first uuid[]; v_l_sorted uuid[]; v_j_sorted uuid[];
  v_lf public.held_notices%rowtype; v_jf public.held_notices%rowtype; v_jlast public.held_notices%rowtype; v_i integer;
  v_skip text[] := coalesce(p_skip, '{}');
  v_key text;
begin
  -- Two Sadrans pressing "שלח את כל ההצעות" together: one flush per week at a time, the second then finds only what the
  -- first left (hardening 2026-10-29; before, both walked the same held rows and only a notice's dedupe key stopped a
  -- second copy).
  perform pg_advisory_xact_lock(hashtextextended('flush_held_notices:' || p_department_id::text || ':' || p_week_start::text, 0));
  perform set_config('app.flushing_held_notices', 'on', true);

  for v_row in
    select * from public.held_notices
    where department_id = p_department_id and week_start = p_week_start and subject_kind = 'other'
      and (p_days is null or day is null or day = any(p_days))
      and not (recipient_id::text || ':other:' || id::text = any(v_skip))
    order by seq
  loop
    perform set_config('app.held_keys', v_row.recipient_id::text || ':other:' || v_row.id::text, true);
    perform public._send_held(v_row);
    v_sent := v_sent + 1;
    delete from public.held_notices where id = v_row.id;
  end loop;

  -- R14B2: a member taken off one ride and put on another in the same batch (unassign, then place again) is ONE change
  -- of that member's ride, not a "left" notice plus a "joined" notice. Per (recipient, request) the rides they net-left
  -- are paired with the rides they net-joined (by start time): same car/start/end/driver as before = nothing is sent,
  -- otherwise one board_changes notice old -> new. Unpaired ones fall through to the per-ride logic below.
  for k in
    select distinct h.recipient_id, h.data ->> 'request_id' as req
    from public.held_notices h
    where h.department_id = p_department_id and h.week_start = p_week_start and h.subject_kind = 'ride'
      and h.change_kind in ('joins', 'leaves') and nullif(h.data ->> 'request_id', '') is not null
  loop
    v_l_first := '{}'; v_j_first := '{}';
    for gm in
      select h.subject_id, array_agg(h.id order by h.seq) as ids, bool_or(h.day is null or p_days is null or h.day = any(p_days)) as in_days
      from public.held_notices h
      where h.department_id = p_department_id and h.week_start = p_week_start and h.subject_kind = 'ride'
        and h.recipient_id = k.recipient_id
        and h.subject_id in (select h2.subject_id from public.held_notices h2
          where h2.recipient_id = k.recipient_id and h2.subject_kind = 'ride' and h2.change_kind in ('joins', 'leaves')
            and h2.data ->> 'request_id' = k.req)
      group by h.subject_id
    loop
      continue when not gm.in_days;
      select * into v_f from public.held_notices where id = gm.ids[1];
      v_vw := public._held_ride_view(gm.subject_id);
      v_nr := v_vw is not null and (v_vw ->> 'status') <> 'cancelled' and public.ride_related(gm.subject_id, k.recipient_id);
      v_fb := v_f.change_kind <> 'joins';
      if v_fb and not v_nr then v_l_first := v_l_first || v_f.id;
      elsif not v_fb and v_nr then v_j_first := v_j_first || v_f.id;
      end if;
    end loop;
    if cardinality(v_l_first) = 0 or cardinality(v_l_first) <> cardinality(v_j_first) then continue; end if;
    select array_agg(f.id order by nullif(f.before_view ->> 'starts_at', '')::timestamptz, f.id) into v_l_sorted
      from public.held_notices f where f.id = any(v_l_first);
    select array_agg(f.id order by nullif(public._held_ride_view(f.subject_id) ->> 'starts_at', '')::timestamptz, f.id) into v_j_sorted
      from public.held_notices f where f.id = any(v_j_first);
    for v_i in 1 .. cardinality(v_l_sorted) loop
      select * into v_lf from public.held_notices where id = v_l_sorted[v_i];
      select * into v_jf from public.held_notices where id = v_j_sorted[v_i];
      -- SA2: an unticked pair stays held, both rides.
      continue when (k.recipient_id::text || ':ride:' || v_lf.subject_id::text) = any(v_skip)
        or (k.recipient_id::text || ':ride:' || v_jf.subject_id::text) = any(v_skip);
      perform set_config('app.held_keys', k.recipient_id::text || ':ride:' || v_lf.subject_id::text || ','
        || k.recipient_id::text || ':ride:' || v_jf.subject_id::text, true);
      v_vw := public._held_ride_view(v_jf.subject_id);
      if not public._held_views_equal(v_lf.before_view, v_vw) then
        select * into v_jlast from public.held_notices
          where recipient_id = k.recipient_id and subject_kind = 'ride' and subject_id = v_jf.subject_id order by seq desc limit 1;
        perform public._send_board_changes(v_jlast, v_lf.before_view, v_vw);
        v_sent := v_sent + 1;
      end if;
      delete from public.held_notices
        where recipient_id = k.recipient_id and subject_kind = 'ride' and subject_id in (v_lf.subject_id, v_jf.subject_id);
    end loop;
  end loop;

  for g in
    select recipient_id, subject_kind, subject_id, array_agg(id order by seq) as ids
    from public.held_notices
    where department_id = p_department_id and week_start = p_week_start and subject_kind <> 'other'
      and not (recipient_id::text || ':' || subject_kind || ':' || subject_id::text = any(v_skip))
    group by recipient_id, subject_kind, subject_id
    having p_days is null or bool_or(day is null or day = any(p_days))
  loop
    perform set_config('app.held_keys', g.recipient_id::text || ':' || g.subject_kind || ':' || g.subject_id::text, true);
    select * into v_first from public.held_notices where id = g.ids[1];
    select * into v_last from public.held_notices where id = g.ids[cardinality(g.ids)];
    if g.subject_kind = 'request' then
      v_now := public._held_request_view(g.subject_id);
      if not public._held_views_equal(v_first.before_view, v_now) then
        for v_row in
          select distinct on (event, coalesce(data ->> 'variant', '')) * from public.held_notices
          where id = any(g.ids)
            -- RC1B9: a request closed since the change was held (external accepted, withdrawn, cancelled) gets only
            -- the notice that closed it - never an older "your trip type changed" after "your request was closed".
            and (coalesce(v_now ->> 'status', '') not in ('external', 'withdrawn', 'cancelled')
                 or coalesce(data ->> 'variant', '') in ('request_closed', 'request_closed_plain', 'external_accepted', 'duplicate_withdrawn'))
          order by event, coalesce(data ->> 'variant', ''), seq desc
        loop
          perform public._send_held(v_row);
          v_sent := v_sent + 1;
        end loop;
      end if;
    else
      v_now := public._held_ride_view(g.subject_id);
      v_now_related := v_now is not null and (v_now ->> 'status') <> 'cancelled'
        and public.ride_related(g.subject_id, g.recipient_id);
      v_before_related := v_first.change_kind <> 'joins';
      if v_before_related = v_now_related
         and (not v_now_related or public._held_views_equal(v_first.before_view, v_now)) then
        -- RM1 (B6): the ride itself is the same for them, but who rides with them changed - "X הוסר/ה" / "X לא נוסע/ת
        -- איתך יותר" still goes out, unless everyone it names is back on the ride
        if v_now_related then
          for v_row in
            select * from public.held_notices h
            where h.id = any(g.ids) and h.data ->> 'variant' in ('passengers_removed', 'passenger_left', 'passenger_left_many')
              and (not (h.data ? 'gone') or jsonb_array_length(h.data -> 'gone') = 0 or exists (
                select 1 from jsonb_array_elements(h.data -> 'gone') x
                where case when x ? 'person' then not public.ride_related(g.subject_id, (x ->> 'person')::uuid)
                           else not exists (select 1 from public.ride_passengers rp where rp.ride_id = g.subject_id and rp.child_id = (x ->> 'child')::uuid)
                            and not exists (select 1 from public.request_children rc join public.ride_requests rr on rr.request_id = rc.request_id
                                            where rr.ride_id = g.subject_id and rc.child_id = (x ->> 'child')::uuid) end))
            order by h.seq
          loop
            perform public._send_held(v_row);
            v_sent := v_sent + 1;
          end loop;
        end if;
      else
        v_mem := null;
        select * into v_mem from public.held_notices
        where id = any(g.ids) and change_kind in ('joins', 'leaves') order by seq desc limit 1;
        if v_mem.id is null then
          if cardinality(g.ids) = 1 and public._held_views_equal(v_first.after_view, v_now) then
            perform public._send_held(v_first);
          else
            perform public._send_board_changes(v_last, v_first.before_view, v_now);
          end if;
          v_sent := v_sent + 1;
        else
          perform public._send_held(v_mem);
          v_sent := v_sent + 1;
          if v_now_related and v_mem.change_kind = 'joins' and not public._held_views_equal(v_mem.after_view, v_now) then
            perform public._send_board_changes(v_last, v_mem.after_view, v_now);
            v_sent := v_sent + 1;
          end if;
        end if;
      end if;
    end if;
    delete from public.held_notices where id = any(g.ids);
  end loop;

  perform set_config('app.flushing_held_notices', v_prev, true);
  return v_sent;
end $$;


