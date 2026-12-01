-- R24B4 (owner 2026-12-01): a ride keeps its hours when a rider leaves (they may have widened for other reasons), but
-- the driver's "X לא נוסע/ת איתך יותר" notice names them and asks to check them. Other riders get the notice unchanged.
insert into public.text_fragments (key, body) values
  ('ride.hours_check', ' · הנסיעה עדיין {{from}}–{{to}} — כדאי לבדוק שהשעות עדיין מתאימות')
on conflict (key) do update set body = excluded.body, updated_at = now();

update public.notification_templates set body = '{{route}} · {{day}}{{hoursLine}}', updated_at = now()
 where event = 'outcome_changed' and variant in ('passenger_left', 'passenger_left_many') and channel in ('push', 'inbox');

create or replace function public._notify_rider_left(p_recipient uuid, p_ride_id uuid, p_leaver_name text, p_route text, p_day text, p_dedupe text)
returns void
language plpgsql security definer
set search_path = public, pg_temp
as $$
declare
  r public.rides%rowtype; v_old record; v_old_ids uuid[]; v_leavers jsonb := to_jsonb(array[coalesce(p_leaver_name, '')]);
  v_names text; v_notif uuid; v_hours text := '';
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
  end if;
  v_notif := public.enqueue_notification(p_recipient, 'outcome_changed', r.department_id, r.week_start,
    jsonb_build_object('names', v_names, 'route', coalesce(p_route, ''), 'day', p_day, 'hoursLine', v_hours),
    jsonb_build_object('variant', case when jsonb_array_length(v_leavers) > 1 then 'passenger_left_many' else 'passenger_left' end,
      'ride_id', r.id, 'leavers', v_leavers),
    p_dedupe);
  if v_notif is not null and v_old_ids is not null then
    delete from public.notifications where id = any(v_old_ids);
    delete from public.push_outbox where notification_id = v_notif;
  end if;
end $$;
