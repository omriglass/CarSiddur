-- REQ item 292 (owner 2026-12-20): whoever asked for a car task hears that someone else did it.
--
-- Until now `complete_car_task` and `_complete_car_tasks` only marked the task done (production 2026-12-19: a replaced
-- key battery, the asker never knew). One `car_task` notice, variant `done`, to the task's asker — not when they did it
-- themselves, and not when the same log already tells them (`log_car_care` → `car_care` to `car_care_recipients`).

insert into public.notification_templates (event, channel, variant, title, body, default_title, default_body)
select 'car_task'::public.notification_event, ch, 'done', t.title, t.body, t.title, t.body
from (values ('{{byName}} ביצע/ה משימה ברכב {{carName}}', '{{tasks}}')) as t(title, body)
cross join unnest(array['inbox', 'push']::public.notification_channel[]) as ch
on conflict (event, channel, coalesce(variant, '')) do nothing;

create or replace function public._notify_car_task_done(p_task_id uuid) returns void
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  t public.car_tasks%rowtype;
begin
  select * into t from public.car_tasks where id = p_task_id and status = 'done';
  if not found or t.done_by = t.requested_by then return; end if;
  if not exists (select 1 from public.profiles p where p.id = t.requested_by and p.approval_status = 'approved') then
    return;
  end if;
  -- a logged tyre fill / wash already goes to the car's recipients
  if t.done_care_event_id is not null
     and exists (select 1 from public.car_care_recipients(t.car_id) r where r = t.requested_by) then
    return;
  end if;
  perform public.enqueue_notification(t.requested_by, 'car_task', t.department_id, null,
    jsonb_build_object(
      'byName', coalesce((select full_name from public.profiles where id = t.done_by), ''),
      'carName', coalesce((select name from public.cars where id = t.car_id), ''),
      'tasks', public._car_task_label(t.kind, t.note)),
    jsonb_build_object('variant', 'done', 'car_id', t.car_id, 'car_task_id', t.id),
    format('car_task_done:%s', t.id));
end $$;
revoke all on function public._notify_car_task_done(uuid) from public, anon, authenticated;

create or replace function public._complete_car_tasks(p_car_id uuid, p_kind public.car_task_kind, p_by uuid,
  p_care_event_id uuid default null, p_odometer_id uuid default null) returns integer
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  n integer := 0;
  v_id uuid;
begin
  for v_id in
    update public.car_tasks
      set status = 'done', done_by = p_by, done_at = clock_timestamp(),
          done_care_event_id = p_care_event_id, done_odometer_reading_id = p_odometer_id
      where car_id = p_car_id and kind = p_kind and status = 'open'
      returning id
  loop
    n := n + 1;
    perform public._notify_car_task_done(v_id);
  end loop;
  return n;
end $$;

create or replace function public.complete_car_task(p_task_id uuid) returns void
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  t public.car_tasks%rowtype;
begin
  select * into t from public.car_tasks where id = p_task_id for update;
  if not found then raise exception 'task_not_found' using errcode = 'P0001'; end if;
  if t.kind <> 'other' then raise exception 'task_not_manual' using errcode = 'P0001'; end if;
  if not exists (select 1 from public._car_tasks_for_profile((select auth.uid()), now()) x where x.task_id = p_task_id) then
    raise exception 'not_authorized' using errcode = 'P0001';
  end if;
  if t.status <> 'open' then raise exception 'task_not_open' using errcode = 'P0001'; end if;
  update public.car_tasks set status = 'done', done_by = (select auth.uid()), done_at = clock_timestamp()
    where id = p_task_id;
  perform public._notify_car_task_done(p_task_id);
end $$;
