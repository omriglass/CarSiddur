-- UP1 (owner 2026-12-01, production 1.12): opening a week for requests never unpublishes a day; unpublishing is its own,
-- per-day action. Wordings approved 2026-12-03.
--  * set_week_close_at also works on a published/live week: a closing time ahead opens the days not published yet for
--    member requests (submit_request, next migration); published days are untouched. Members get one notice naming them.
--  * when that window closes (the tick, or "סגירה לבקשות") the Sadranim get one notice naming the days still unpublished.
--    Nothing is published automatically.
--  * unpublish_days(): "ביטול פרסום ימים" - chosen published days go back to draft; the people on their rides are told.
--  * reopen_week() no longer unpublishes: it only reopens a week that was never published (`solving`).

insert into public.notification_templates (event, channel, variant, title, body)
select 'window_changed'::public.notification_event, c::public.notification_channel, 'unpublished_days',
  'אפשר להגיש בקשות לימים שעוד לא פורסמו',
  'בשבוע {{weekLabel}}: אפשר להגיש בקשות לימים {{days}} עד יום {{closeDay}} בשעה {{closeTime}}.'
from unnest(array['push', 'inbox']) c
on conflict do nothing;

insert into public.notification_templates (event, channel, variant, title, body)
select 'window_closed_solve_now'::public.notification_event, c::public.notification_channel, 'unpublished_days',
  'חלון הבקשות נסגר',
  'בשבוע {{weekLabel}} עוד לא פורסמו: {{days}}. החברים לא רואים אותם עד שיפורסמו.'
from unnest(array['push', 'inbox']) c
on conflict do nothing;

insert into public.notification_templates (event, channel, variant, title, body)
select 'outcome_changed'::public.notification_event, c::public.notification_channel, 'day_unpublished',
  'הסידור חזר לעריכה',
  'הסידור של {{days}} חזר לעריכה — הנסיעה שלך עשויה להשתנות. נעדכן כשיפורסם שוב.'
from unnest(array['push', 'inbox']) c
on conflict do nothing;

-- The week's days (from today on) that are not published yet, e.g. "ד׳ 9.12, ה׳ 10.12 וו׳ 11.12"; '' when none.
create or replace function public._unpublished_days_label(p_department_id uuid, p_week_start date, p_now timestamptz default now())
returns text
language sql stable security definer
set search_path = public, pg_temp
as $$
  select public._and_list(coalesce(array_agg(public.day_date_label(d::date) order by d), '{}'))
  from public.weeks w, generate_series(w.week_start, w.week_start + 6, interval '1 day') d
  where w.department_id = p_department_id and w.week_start = p_week_start
    and d::date >= (p_now at time zone 'Asia/Jerusalem')::date
    and not (d::date = any(coalesce(w.published_days, '{}')));
$$;
revoke all on function public._unpublished_days_label(uuid, date, timestamptz) from public, anon, authenticated;

create or replace function public.set_week_close_at(p_department_id uuid, p_week_start date, p_close_at timestamptz)
returns void
language plpgsql security definer
set search_path = public, pg_temp
as $$
declare
  w public.weeks%rowtype;
  v_new_phase public.week_phase;
  v_applies timestamptz;
  m record;
  v_notif uuid;
  v_published boolean;
  v_days text;
  v_vars jsonb;
  v_limit timestamptz;
begin
  if not public.can_manage_week(p_department_id, p_week_start) then
    raise exception 'not_authorized';
  end if;

  select * into w from public.weeks where department_id = p_department_id and week_start = p_week_start for update;
  if not found or w.phase not in ('open', 'solving', 'published', 'live') then
    raise exception 'week_close_not_editable';
  end if;
  -- UP1: a published/live week opens only its days not published yet (from today on), never a published one
  v_published := w.phase in ('published', 'live');
  if v_published then
    v_days := public._unpublished_days_label(p_department_id, p_week_start);
    if v_days = '' then raise exception 'week_all_published' using errcode = 'P0001'; end if;
  end if;

  -- an unpublished week closes by its start; a published one's extra window by the week's end
  v_limit := p_week_start::timestamp at time zone 'Asia/Jerusalem';
  if v_published then v_limit := upper(public.week_range(p_week_start)); end if;
  if p_close_at is null or p_close_at <= w.open_at or p_close_at > v_limit
    or not public.is_quarter_hour(p_close_at) then
    raise exception 'week_close_out_of_range';
  end if;

  v_new_phase := w.phase;
  if w.phase = 'solving' and p_close_at > now() then
    v_new_phase := 'open';
  elsif w.phase = 'open' and p_close_at <= now() then
    v_new_phase := 'solving';
  end if;

  perform set_config('app.audit_reason', 'set_week_close_at', true);
  update public.weeks set close_at = p_close_at, publish_at = greatest(publish_at, p_close_at), phase = v_new_phase
    where department_id = p_department_id and week_start = p_week_start;

  -- Same transition, same event and recipients as advance_week_phases()'s own open->solving
  -- branch — a fresh dedupe key (folding in the new close_at) so a later *natural* close
  -- (after the Sadran reopens and it elapses again via app.tick()) is never silently
  -- deduped against this manual one.
  if w.phase = 'open' and v_new_phase = 'solving' then
    perform public.enqueue_notification(s.profile_id, 'window_closed_solve_now', p_department_id, p_week_start,
      '{}'::jsonb, '{}'::jsonb, format('window_closed_solve_now:%s:%s:%s', p_department_id, p_week_start, p_close_at))
    from public.sadranim_of(p_department_id, p_week_start) as s(profile_id);
  end if;
  -- UP1: closing a published week's window now tells the Sadranim which days are still unpublished
  if v_published and p_close_at <= now() and w.close_at > now() then
    perform public._notify_unpublished_after_close(p_department_id, p_week_start, p_close_at);
  end if;

  -- (a) the time that applies: a past time closes now
  v_applies := case when p_close_at <= now() then date_trunc('minute', now()) else p_close_at end;
  v_vars := jsonb_build_object(
    'closeDay', public.day_date_label((v_applies at time zone 'Asia/Jerusalem')::date),
    'closeTime', to_char(v_applies at time zone 'Asia/Jerusalem', 'HH24:MI'));
  -- a published week closing its window again: nothing to tell members
  if v_published and p_close_at <= now() then return; end if;
  if v_published then v_vars := v_vars || jsonb_build_object('days', v_days); end if;

  for m in
    select dm.profile_id from public.department_members dm
    join public.profiles p on p.id = dm.profile_id
    where dm.department_id = p_department_id and dm.removed_at is null and p.approval_status = 'approved'
  loop
    -- (b) one notice: the earlier unread one of this week goes (its outbox rows cascade)
    delete from public.notifications n
     where n.recipient_id = m.profile_id and n.event = 'window_changed' and n.read_at is null
       and n.department_id = p_department_id and n.week_start = p_week_start;
    -- notification_context() reads weeks.close_at fresh, so the auto-computed {{weekLabel}}
    -- already reflects the row we just updated; closeDay/closeTime are explicit here because
    -- the auto {{closeTime}} is "DD/MM HH24:MI" (other window events), not the bare "HH:MM"
    -- this copy wants.
    v_notif := public.enqueue_notification(m.profile_id, 'window_changed', p_department_id, p_week_start,
      v_vars,
      case when v_published then jsonb_build_object('variant', 'unpublished_days') else '{}'::jsonb end,
      format('window_changed:%s:%s:%s', p_department_id, p_week_start, p_close_at));
    if v_notif is not null then
      update public.push_outbox set payload = payload || jsonb_build_object('tag', format('replace:window_changed:%s:%s', p_department_id, p_week_start))
       where notification_id = v_notif;
    end if;
  end loop;
end;
$$;

-- UP1: one notice to the week's Sadranim naming the days still unpublished when a published week's request window
-- closes. Deduped per closing time (the tick and a manual close never send it twice).
create or replace function public._notify_unpublished_after_close(p_department_id uuid, p_week_start date, p_close_at timestamptz)
returns void
language plpgsql security definer
set search_path = public, pg_temp
as $$
declare v_days text := public._unpublished_days_label(p_department_id, p_week_start);
begin
  if v_days = '' then return; end if;
  perform public.enqueue_notification(s.profile_id, 'window_closed_solve_now', p_department_id, p_week_start,
    jsonb_build_object('days', v_days), jsonb_build_object('variant', 'unpublished_days'),
    format('unpublished_after_close:%s:%s:%s', p_department_id, p_week_start, p_close_at))
  from public.sadranim_of(p_department_id, p_week_start) as s(profile_id);
end;
$$;
revoke all on function public._notify_unpublished_after_close(uuid, date, timestamptz) from public, anon, authenticated;

-- UP1 (tick step): a published/live week whose extra request window (opened after a publish: published_at < close_at)
-- closed since the last day.
create or replace function public.notify_unpublished_after_close(p_now timestamptz default now())
returns integer
language plpgsql security definer
set search_path = public, pg_temp
as $$
declare w record; n integer := 0;
begin
  for w in
    select department_id, week_start, close_at from public.weeks
    where phase in ('published', 'live') and published_at is not null and published_at < close_at
      and close_at <= p_now and close_at > p_now - interval '1 day'
  loop
    perform public._notify_unpublished_after_close(w.department_id, w.week_start, w.close_at);
    n := n + 1;
  end loop;
  return n;
end;
$$;
revoke all on function public.notify_unpublished_after_close(timestamptz) from public, anon, authenticated;

create or replace function app.tick(p_now timestamptz default now())
returns void
language plpgsql
security definer
set search_path = public, pg_temp
as $function$
declare
  v_step text;
begin
  foreach v_step in array array['advance_week_phases', 'notify_unpublished_after_close', 'send_due_reminders', 'expire_proposals',
    'remind_unsent_board_changes', 'send_car_task_notices', 'send_car_checklist_date_reminders', 'flush_sadran_digests',
    'drain_push_outbox', 'housekeeping'] loop
    begin
      execute format('select public.%I($1)', v_step) using p_now;
    exception when others then
      raise warning 'app.tick: step % failed: % (%)', v_step, sqlerrm, sqlstate;
      insert into public.app_settings (key, value, updated_at)
      values ('tick_last_error', jsonb_build_object('step', v_step, 'message', sqlerrm, 'sqlstate', sqlstate, 'at', p_now), p_now)
      on conflict (key) do update set value = excluded.value, updated_at = excluded.updated_at;
    end;
  end loop;
end;
$function$;

-- "סגירה לבקשות" also closes a published week's extra window (phase unchanged; the Sadranim hear which days are left).
create or replace function public.close_week_requests(p_department_id uuid, p_week_start date)
returns void
language plpgsql security definer
set search_path = public, pg_temp
as $$
declare
  w public.weeks%rowtype;
  v_now timestamptz := now();
begin
  if not public.is_approved() or not public.can_manage_week(p_department_id, p_week_start) then
    raise exception 'not_authorized';
  end if;

  select * into w from public.weeks where department_id = p_department_id and week_start = p_week_start for update;
  if found and w.phase in ('published', 'live') and w.close_at > v_now then
    perform set_config('app.audit_reason', 'close_week_requests', true);
    update public.weeks set close_at = v_now where department_id = p_department_id and week_start = p_week_start;
    perform public._notify_unpublished_after_close(p_department_id, p_week_start, v_now);
    return;
  end if;
  if not found or w.phase <> 'open' then
    raise exception 'week_close_not_editable';
  end if;

  perform set_config('app.audit_reason', 'close_week_requests', true);
  update public.weeks set phase = 'solving', close_at = v_now
    where department_id = p_department_id and week_start = p_week_start;

  perform public.enqueue_notification(s.profile_id, 'window_closed_solve_now', p_department_id, p_week_start,
    '{}'::jsonb, '{}'::jsonb, format('window_closed_solve_now:%s:%s:%s', p_department_id, p_week_start, v_now))
  from public.sadranim_of(p_department_id, p_week_start) as s(profile_id);
end;
$$;

-- UP1: reopening for requests never unpublishes. A published/live week opens its unpublished days with
-- set_week_close_at and takes days back with unpublish_days.
create or replace function public.reopen_week(p_department_id uuid, p_week_start date, p_phase public.week_phase, p_expected_fingerprint text)
returns void
language plpgsql security definer
set search_path = public, pg_temp
as $$
declare w public.weeks%rowtype; deadline timestamptz;
begin
  if not public.is_approved() or not public.can_manage_week(p_department_id,p_week_start) then raise exception 'not_authorized';end if;
  if p_phase not in ('open','solving') or p_phase is null then raise exception 'not_authorized';end if;
  select * into w from public.weeks where department_id=p_department_id and week_start=p_week_start for update;
  if not found then raise exception 'week_not_open';end if;
  if w.phase='archived' or now()>=upper(public.week_range(p_week_start)) then raise exception 'week_archived';end if;
  if w.phase in ('published','live') then raise exception 'week_published' using errcode='P0001';end if;
  lock table public.requests,public.rides,public.ride_requests,public.proposals,public.proposal_parties,public.ride_change_requests,public.ride_change_parties in share mode;
  if p_expected_fingerprint is null or p_expected_fingerprint<>public.publish_scores_fingerprint(p_department_id,p_week_start) then
    raise exception 'stale_input' using errcode='P0409';
  end if;
  deadline:=case when p_phase='open' then greatest(w.close_at,upper(public.week_range(p_week_start))) else now() end;
  perform set_config('app.audit_reason','reopen_week',true);
  update public.weeks set phase=p_phase,
    open_at=least(open_at,now()-interval '1 second'),close_at=deadline,publish_at=greatest(publish_at,deadline)
    where department_id=p_department_id and week_start=p_week_start;
end;
$$;

-- UP1 "ביטול פרסום ימים": the chosen published days (today or later) go back to draft - hidden from members, every
-- assignment kept for the board. Everyone on those days' rides is told once. With p_dry_run nothing changes and the
-- result only counts who would be told (the confirmation shows it). No published day left = the week is unpublished
-- (`open` while its request window is still ahead, else `solving`).
create or replace function public.unpublish_days(p_department_id uuid, p_week_start date, p_days date[], p_expected_fingerprint text,
  p_dry_run boolean default false)
returns jsonb
language plpgsql security definer
set search_path = public, pg_temp
as $$
declare
  w public.weeks%rowtype;
  v_actor uuid := (select auth.uid());
  v_today date := (now() at time zone 'Asia/Jerusalem')::date;
  v_people uuid[];
  v_left date[];
  v_label text;
  v_pid uuid;
begin
  if not public.is_approved() or not public.can_manage_week(p_department_id, p_week_start) then raise exception 'not_authorized'; end if;
  select * into w from public.weeks where department_id = p_department_id and week_start = p_week_start for update;
  if not found or w.phase not in ('published', 'live') then raise exception 'week_not_published' using errcode = 'P0001'; end if;
  if coalesce(cardinality(p_days), 0) = 0
     or exists (select 1 from unnest(p_days) d where not (d = any(coalesce(w.published_days, '{}'))) or d < v_today) then
    raise exception 'invalid_publication_days';
  end if;

  select coalesce(array_agg(distinct pid), '{}') into v_people from (
    select r.driver_id as pid from public.rides r
      where r.department_id = p_department_id and r.week_start = p_week_start and r.status in ('confirmed', 'flagged')
        and r.starts_at > now() and (r.starts_at at time zone 'Asia/Jerusalem')::date = any(p_days)
    union select q.requester_id from public.rides r join public.ride_requests rr on rr.ride_id = r.id join public.requests q on q.id = rr.request_id
      where r.department_id = p_department_id and r.week_start = p_week_start and r.status in ('confirmed', 'flagged')
        and r.starts_at > now() and (r.starts_at at time zone 'Asia/Jerusalem')::date = any(p_days)
    union select c.profile_id from public.rides r join public.ride_requests rr on rr.ride_id = r.id join public.request_companions c on c.request_id = rr.request_id
      where r.department_id = p_department_id and r.week_start = p_week_start and r.status in ('confirmed', 'flagged')
        and r.starts_at > now() and (r.starts_at at time zone 'Asia/Jerusalem')::date = any(p_days)
    union select rp.person_id from public.rides r join public.ride_passengers rp on rp.ride_id = r.id
      where r.department_id = p_department_id and r.week_start = p_week_start and r.status in ('confirmed', 'flagged')
        and r.starts_at > now() and (r.starts_at at time zone 'Asia/Jerusalem')::date = any(p_days)
  ) x where pid is not null and pid is distinct from v_actor;
  if p_dry_run then return jsonb_build_object('people', cardinality(v_people)); end if;

  lock table public.requests,public.rides,public.ride_requests,public.proposals,public.proposal_parties,public.ride_change_requests,public.ride_change_parties in share mode;
  if p_expected_fingerprint is null or p_expected_fingerprint <> public.publish_scores_fingerprint(p_department_id, p_week_start) then
    raise exception 'stale_input' using errcode = 'P0409';
  end if;

  select coalesce(array_agg(d order by d), '{}') into v_left from unnest(w.published_days) d where not (d = any(p_days));
  perform set_config('app.audit_reason', 'unpublish_days', true);
  perform set_config('app.in_publish', 'on', true);
  if cardinality(v_left) = 0 then
    update public.weeks set published_days = '{}', published_version_id = null, published_at = null,
      phase = case when close_at > now() then 'open'::public.week_phase else 'solving'::public.week_phase end
      where department_id = p_department_id and week_start = p_week_start;
  else
    update public.weeks set published_days = v_left where department_id = p_department_id and week_start = p_week_start;
  end if;
  -- the rides keep every id, window, driver, seat, pin and request link (as reopen_week did per week)
  update public.rides set status = 'draft' where department_id = p_department_id and week_start = p_week_start
    and status in ('confirmed', 'flagged') and starts_at > now() and (starts_at at time zone 'Asia/Jerusalem')::date = any(p_days);
  perform set_config('app.in_publish', 'off', true);

  select public._and_list(array_agg(public.day_date_label(d) order by d)) into v_label from unnest(p_days) d;
  -- told at once, also from the board (the Sadran confirmed it naming who is told)
  perform set_config('app.publishing', 'on', true);
  foreach v_pid in array v_people loop
    perform public.enqueue_notification(v_pid, 'outcome_changed', p_department_id, p_week_start,
      jsonb_build_object('days', v_label), jsonb_build_object('variant', 'day_unpublished'),
      format('day_unpublished:%s:%s:%s:%s', p_department_id, p_week_start, array_to_string(p_days, ','), now()));
  end loop;
  perform set_config('app.publishing', '', true);
  return jsonb_build_object('people', cardinality(v_people), 'published_days', to_jsonb(v_left));
end;
$$;
revoke all on function public.unpublish_days(uuid, date, date[], text, boolean) from public, anon;
grant execute on function public.unpublish_days(uuid, date, date[], text, boolean) to authenticated;
