-- R24B8 (owner 2026-12-01): changing the closing time sends one notice with the time that actually applies.
-- (a) A closing time already past closes the requests now: the notice names now (to the minute), never the past time.
-- (b) A later change replaces each member's earlier unread window_changed notice of the same week (inbox row deleted,
--     the push carries a replace: tag so the phone swaps it) - as ride_edited does (REQ §13.169 d).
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
begin
  if not public.can_manage_week(p_department_id, p_week_start) then
    raise exception 'not_authorized';
  end if;

  select * into w from public.weeks where department_id = p_department_id and week_start = p_week_start for update;
  if not found or w.phase not in ('open', 'solving') then
    raise exception 'week_close_not_editable';
  end if;

  if p_close_at is null or p_close_at <= w.open_at
    or p_close_at > (p_week_start::timestamp at time zone 'Asia/Jerusalem')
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

  -- (a) the time that applies: a past time closes now
  v_applies := case when p_close_at <= now() then date_trunc('minute', now()) else p_close_at end;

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
      jsonb_build_object(
        'closeDay', public.day_date_label((v_applies at time zone 'Asia/Jerusalem')::date),
        'closeTime', to_char(v_applies at time zone 'Asia/Jerusalem', 'HH24:MI')
      ),
      '{}'::jsonb,
      format('window_changed:%s:%s:%s', p_department_id, p_week_start, p_close_at));
    if v_notif is not null then
      update public.push_outbox set payload = payload || jsonb_build_object('tag', format('replace:window_changed:%s:%s', p_department_id, p_week_start))
       where notification_id = v_notif;
    end if;
  end loop;
end;
$$;
