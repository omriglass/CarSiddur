-- Everyone named on a request hears when it is cancelled, also before its day is published (REQ item 296, owner 2026-12-23;
-- production: a member named on a Saturday request was told she was added, and nothing when it was cancelled).
-- One notice per person and action (`outcome_changed`, variants `request_ended` / `requests_ended`), whoever cancelled it:
--   withdraw_request / withdraw_all_requests by the requester, a ride cancelled on a day not published yet
--   (`ride_cancelled` is an outcome and stays hidden there), a request the Sadran closes (held on the board like the
--   requester's own notice). An editor acting for the owner is named as who did it, and is never told of their own act.

create or replace function public._tell_riders_request_ended(p_request_ids uuid[], p_by uuid, p_only uuid default null)
returns void language plpgsql security definer set search_path = public, pg_temp as $$
declare
  v_by uuid := coalesce(nullif(current_setting('app.acting_for_owner', true), '')::uuid, p_by);
  v_name text; c record;
begin
  if coalesce(cardinality(p_request_ids), 0) = 0 then return; end if;
  select full_name into v_name from public.profiles where id = v_by;
  for c in
    with legs as (
      select q.id, q.requester_id, q.department_id, q.week_start, q.version, coalesce(q.series_id, q.id) as trip,
             coalesce(q.depart_at, q.return_at) as at
      from public.requests q
      where q.status in ('withdrawn', 'cancelled') and q.plan_b_parent_id is null
        and (q.id = any(p_request_ids)
             or q.series_id in (select s.series_id from public.requests s where s.id = any(p_request_ids) and s.series_id is not null))
    ), trips as (
      select l.trip, (array_agg(l.id order by l.at, l.id))[1] as id, (array_agg(l.department_id))[1] as department_id,
             min(l.week_start) as week_start, min(l.at) as first_at, max(l.at) as last_at, max(l.version) as version
      from legs l group by l.trip having max(l.at) > now()
    ), who as (
      select distinct l.trip, rc.profile_id
      from legs l join public.request_companions rc on rc.request_id = l.id
      where rc.profile_id <> l.requester_id and rc.profile_id is distinct from v_by
        and (p_only is null or rc.profile_id = p_only)
        -- already told in this action that the ride was cancelled
        and not exists (select 1 from public.notifications n where n.recipient_id = rc.profile_id and n.created_at = now()
                          and n.data ->> 'variant' = 'ride_cancelled' and n.data ->> 'request_id' = l.id::text)
        and not exists (select 1 from public.held_notices h where h.recipient_id = rc.profile_id and h.updated_at = now()
                          and h.data ->> 'variant' = 'ride_cancelled' and h.data ->> 'request_id' = l.id::text)
    )
    select w.profile_id, t.department_id, min(t.week_start) as week_start, count(*) as n,
           (array_agg(t.id order by t.first_at, t.id))[1] as request_id,
           string_agg(t.id::text || '.' || t.version, ',' order by t.first_at, t.id) as key,
           string_agg(concat_ws(' · ', nullif(public.request_route_label(t.id), ''),
             public.day_date_label(t.first_at) || case when public.day_date_label(t.last_at) <> public.day_date_label(t.first_at)
               then '–' || public.day_date_label(t.last_at) else '' end), E'\n' order by t.first_at, t.id) as trips
    from who w join trips t on t.trip = w.trip
    group by w.profile_id, t.department_id
    order by w.profile_id
  loop
    perform public.enqueue_notification(c.profile_id, 'outcome_changed', c.department_id, c.week_start,
      jsonb_build_object('byName', coalesce(v_name, ''), 'trips', c.trips),
      jsonb_build_object('variant', case when c.n > 1 then 'requests_ended' else 'request_ended' end,
        'request_id', c.request_id, 'url', '/my'),
      format('request_ended:%s:%s', md5(c.key), c.profile_id));
  end loop;
end $$;
revoke all on function public._tell_riders_request_ended(uuid[], uuid, uuid) from public;

insert into public.notification_templates (event, channel, variant, title, body, default_title, default_body)
select 'outcome_changed', ch, x.v, x.t, x.b, x.t, x.b
from (values
  ('request_ended', '{{byName}} ביטל/ה בקשה שהיית נוסע/ת בה', E'{{trips}}\nאם עדיין צריך נסיעה, אפשר להגיש בקשה חדשה.'),
  ('requests_ended', '{{byName}} ביטל/ה בקשות שהיית נוסע/ת בהן', E'{{trips}}\nאם עדיין צריך נסיעה, אפשר להגיש בקשה חדשה.')
) as x(v, t, b)
cross join unnest(array['inbox','push']::public.notification_channel[]) as ch
on conflict (event, channel, (coalesce(variant, ''))) do nothing;

-- An editor acts as the owner (REQ §13.202): the real actor stays readable.
CREATE OR REPLACE FUNCTION "public"."_run_as_owner"("p_owner" "uuid", "p_sql" "text") RETURNS "void"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public', 'pg_temp'
    AS $$
declare
  v_claims text := current_setting('request.jwt.claims', true);
  v_sub text := current_setting('request.jwt.claim.sub', true);
  v_actor text := coalesce((select auth.uid())::text, '');
  v_acting text := coalesce(current_setting('app.acting_for_owner', true), '');
begin
  -- item 296: who really acts (read by the notices to the people named on the request)
  perform set_config('app.acting_for_owner', v_actor, true);
  perform set_config('request.jwt.claims', jsonb_build_object('sub', p_owner, 'role', 'authenticated')::text, true);
  perform set_config('request.jwt.claim.sub', p_owner::text, true);
  begin
    execute p_sql;
  exception when others then
    perform set_config('request.jwt.claims', coalesce(v_claims, ''), true);
    perform set_config('request.jwt.claim.sub', coalesce(v_sub, ''), true);
    perform set_config('app.acting_for_owner', v_acting, true);
    raise;
  end;
  perform set_config('request.jwt.claims', coalesce(v_claims, ''), true);
  perform set_config('request.jwt.claim.sub', coalesce(v_sub, ''), true);
  perform set_config('app.acting_for_owner', v_acting, true);
end $$;

CREATE OR REPLACE FUNCTION "public"."_notify_request_withdrawn"("p_request" "uuid", "p_actor" "uuid") RETURNS "void"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public', 'pg_temp'
    AS $$
declare q public.requests%rowtype; v_by text; v_owner text; v_route text; v_day text; c record;
begin
  select * into q from public.requests where id = p_request;
  if q.id is null or p_actor is null then return; end if;
  if p_actor = q.requester_id then
    -- item 296: the requester withdrew it - the people named on it are told. An editor acting for the owner: the
    -- caller (ride_editor_withdraw_request) tells everyone right after, with the editor's name.
    if coalesce(current_setting('app.acting_for_owner', true), '') = '' then
      perform public._tell_riders_request_ended(array[p_request], p_actor);
    end if;
    return;
  end if;
  select full_name into v_by from public.profiles where id = p_actor;
  select full_name into v_owner from public.profiles where id = q.requester_id;
  v_route := coalesce(public.request_route_label(q.id), '');
  v_day := public.day_date_label(coalesce(q.depart_at, q.return_at));
  perform public.enqueue_notification(q.requester_id, 'ride_edited', q.department_id, q.week_start,
    jsonb_build_object('byName', coalesce(v_by, ''), 'route', v_route, 'day', v_day),
    jsonb_build_object('variant', 'editor_withdrew', 'request_id', q.id),
    format('editor_withdrew:%s', q.id));
  for c in select rc.profile_id from public.request_companions rc
           where rc.request_id = q.id and rc.profile_id <> p_actor and rc.profile_id <> q.requester_id order by rc.profile_id loop
    perform public.enqueue_notification(c.profile_id, 'ride_edited', q.department_id, q.week_start,
      jsonb_build_object('byName', coalesce(v_by, ''), 'name', coalesce(v_owner, ''), 'route', v_route, 'day', v_day),
      jsonb_build_object('variant', 'editor_withdrew_companion', 'request_id', q.id),
      format('editor_withdrew_companion:%s:%s', q.id, c.profile_id));
  end loop;
end $$;

CREATE OR REPLACE FUNCTION "public"."_notify_companions_ride_cancelled"("p_ride_id" "uuid", "p_request_ids" "uuid"[], "p_by" "uuid") RETURNS "void"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public', 'pg_temp'
    AS $$
declare r public.rides%rowtype; v_name text; c record; v_public boolean;
begin
  select * into r from public.rides where id = p_ride_id;
  if r.id is null or coalesce(cardinality(p_request_ids), 0) = 0 then return; end if;
  -- item 296: an editor acting for the owner is who did it
  p_by := coalesce(nullif(current_setting('app.acting_for_owner', true), '')::uuid, p_by);
  v_public := public.is_day_public(r.department_id, r.week_start, (r.starts_at at time zone 'Asia/Jerusalem')::date);
  select full_name into v_name from public.profiles where id = p_by;
  for c in
    select distinct on (rc.profile_id) rc.profile_id, rc.request_id
    from public.request_companions rc join public.requests q on q.id = rc.request_id
    where rc.request_id = any(p_request_ids) and q.status in ('cancelled', 'withdrawn')
      and rc.profile_id is distinct from p_by
      and not exists (select 1 from public.requests q2 where q2.id = any(p_request_ids) and q2.requester_id = rc.profile_id)
      and not exists (select 1 from public.ride_requests rr join public.requests q3 on q3.id = rr.request_id
                      where rr.ride_id = p_ride_id and q3.requester_id = rc.profile_id)
      and not exists (select 1 from public.ride_passengers rp where rp.ride_id = p_ride_id and rp.person_id = rc.profile_id)
    order by rc.profile_id, rc.request_id
  loop
    -- item 296: before the day is published they never saw a ride - they are told their request ended
    if not v_public then
      perform public._tell_riders_request_ended(p_request_ids, p_by, c.profile_id);
      continue;
    end if;
    perform public.enqueue_notification(c.profile_id, 'outcome_changed', r.department_id, r.week_start,
      jsonb_build_object('byName', coalesce(v_name, '')),
      jsonb_build_object('variant', 'ride_cancelled', 'ride_id', p_ride_id, 'request_id', c.request_id),
      format('ride_cancelled:%s:%s:%s', p_ride_id, c.request_id, c.profile_id));
  end loop;
end $$;

CREATE OR REPLACE FUNCTION "public"."withdraw_all_requests"("p_department_id" "uuid", "p_week_start" "date") RETURNS integer
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public', 'pg_temp'
    AS $$
declare w public.weeks%rowtype; n int; request_row record; v_ids uuid[];
begin
  if not public.member_of(p_department_id) then raise exception 'not_authorized'; end if;
  select * into w from public.weeks where department_id=p_department_id and week_start=p_week_start for update;
  if not found or w.phase not in ('open','solving') or now()<w.open_at or now()>w.close_at then raise exception 'request_window_closed'; end if;
  for request_row in select id from public.requests where department_id=p_department_id and week_start=p_week_start and requester_id=(select auth.uid()) and status not in ('withdrawn','cancelled') for update loop
    perform public.release_request_draft_rides(request_row.id);
  end loop;
  perform set_config('app.audit_reason','withdraw_all_requests',true);
  with gone as (
  update public.requests q set status='withdrawn',status_reason='WITHDRAWN_BY_MEMBER'
  where department_id=p_department_id and week_start=p_week_start and requester_id=(select auth.uid())
    and status not in ('withdrawn','cancelled')
    and not exists(select 1 from public.ride_requests rr join public.rides r on r.id=rr.ride_id where rr.request_id=q.id and r.status<>'cancelled')
  returning q.id)
  select count(*), array_agg(id) into n, v_ids from gone;
  -- item 296: one notice per person named on any of them
  perform public._tell_riders_request_ended(v_ids, (select auth.uid()));
  return n;
end $$;

CREATE OR REPLACE FUNCTION "public"."_close_request"("p_request_id" "uuid") RETURNS "uuid"[]
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public', 'pg_temp'
    AS $$
declare
  v_req public.requests%rowtype; v_ids uuid[]; v_id uuid; v_prop uuid;
  v_prev text := coalesce(current_setting('app.system_status_transition', true), 'off');
  v_audit text := current_setting('app.audit_reason', true);
begin
  select * into v_req from public.requests where id = p_request_id for update;
  if v_req.id is null then raise exception 'request_not_found' using errcode = 'P0001'; end if;
  select coalesce(array_agg(q.id order by q.id), '{}') into v_ids from public.requests q
  where (q.id = p_request_id or (v_req.series_id is not null and q.series_id = v_req.series_id))
    and q.status not in ('draft', 'withdrawn', 'cancelled');
  if cardinality(v_ids) = 0 then return v_ids; end if;

  -- REQ §13.90: pending proposals of / with these requests end with them.
  for v_prop in
    select p.id from public.proposals p
    where p.status in ('draft', 'sent')
      and (p.request_id = any(v_ids) or exists (
        select 1 from public.proposal_parties pp where pp.proposal_id = p.id and pp.request_id = any(v_ids)))
    order by p.id for update
  loop
    update public.proposals set status = 'withdrawn' where id = v_prop;
  end loop;

  -- Every booking it still holds is released (other people on those rides are told as usual).
  foreach v_id in array v_ids loop
    perform public.release_request_booking(v_id);
  end loop;
  -- One notice per member, the caller's: a "your ride was cancelled" that a release just queued for this member
  -- (cancel_ride_without_passengers, a ride only they were on) is taken back before anything is sent; its pending
  -- push_outbox rows go with it (ON DELETE CASCADE).
  delete from public.notifications n using public.requests q
  where q.id = any(v_ids) and n.recipient_id = q.requester_id and n.created_at = now()
    and n.event = 'outcome_changed' and n.data ->> 'variant' = 'ride_cancelled' and n.data ->> 'request_id' = q.id::text;
  delete from public.held_notices h using public.requests q
  where q.id = any(v_ids) and h.recipient_id = q.requester_id and h.created_at = now()
    and h.event = 'outcome_changed' and h.data ->> 'variant' = 'ride_cancelled' and h.data ->> 'request_id' = q.id::text;

  -- closed (a release may already have ended it as RIDE_CANCELLED; the closing reason stands, and the closing audit
  -- row carries the caller's reason, not the one a release set)
  perform set_config('app.audit_reason', coalesce(v_audit, ''), true);
  perform set_config('app.system_status_transition', 'on', true);
  update public.requests set status = 'cancelled', status_reason = 'CLOSED_BY_SADRAN' where id = any(v_ids);
  perform set_config('app.system_status_transition', v_prev, true);
  -- item 296: the people named on it are told too (held on the board like the requester's own notice)
  perform public._tell_riders_request_ended(v_ids, (select auth.uid()));
  return v_ids;
end $$;

-- Undoing a close takes the notice back from the people named on it too.
CREATE OR REPLACE FUNCTION "public"."restore_closed_request"("p_request_id" "uuid", "p_expected_version" integer) RETURNS "jsonb"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public', 'pg_temp'
    AS $$
declare
  v_req public.requests%rowtype; v_ids uuid[]; v_all uuid[]; v_removed int; v_held int; v_seen boolean; v_by text;
  v_prev text := coalesce(current_setting('app.system_status_transition', true), 'off');
begin
  select * into v_req from public.requests where id = p_request_id for update;
  if v_req.id is null then raise exception 'request_not_found' using errcode = 'P0001'; end if;
  if not public.can_manage_week(v_req.department_id, v_req.week_start) then raise exception 'not_authorized' using errcode = 'P0001'; end if;
  if p_expected_version is null or v_req.version <> p_expected_version then perform public.raise_stale_version(); end if;
  if v_req.status <> 'cancelled' or v_req.status_reason is distinct from 'CLOSED_BY_SADRAN' then
    raise exception 'request_not_closed' using errcode = 'P0001';
  end if;
  if exists (select 1 from public.weeks where department_id = v_req.department_id and week_start = v_req.week_start and phase = 'archived') then
    raise exception 'week_archived' using errcode = 'P0001';
  end if;
  perform set_config('app.audit_reason', 'restore_closed_request', true);

  -- the request and the series days closed with it, then the plan-B pair the cascade cancelled with them
  select coalesce(array_agg(q.id), '{}') into v_ids from public.requests q
  where (q.id = p_request_id or (v_req.series_id is not null and q.series_id = v_req.series_id))
    and q.status = 'cancelled' and q.status_reason = 'CLOSED_BY_SADRAN';
  select v_ids || coalesce(array_agg(q.id), '{}') into v_all from public.requests q
  where q.status = 'cancelled' and q.status_reason = 'PLAN_B_PAIR'
    and (q.plan_b_parent_id = any(v_ids) or q.id in (select x.plan_b_parent_id from public.requests x where x.id = any(v_ids)));

  perform set_config('app.system_status_transition', 'on', true);
  update public.requests set status = 'waitlisted', status_reason = 'CLOSE_UNDONE' where id = any(v_all);
  perform set_config('app.system_status_transition', v_prev, true);

  -- Did the closing notice reach the member? (read in the inbox, or a push already sent)
  select exists (
    select 1 from public.notifications n
    where n.event = 'outcome_changed' and n.data ->> 'variant' in ('request_closed', 'request_closed_plain')
      and n.data ->> 'request_id' = any(select x::text from unnest(v_all) x)
      and (n.read_at is not null or exists (select 1 from public.push_outbox o where o.notification_id = n.id and o.status = 'sent')))
  into v_seen;

  -- Take the notice back: the inbox row (its undelivered push_outbox rows cascade) and a notice still held on the board.
  with gone as (
    delete from public.notifications n
    where n.event = 'outcome_changed' and n.data ->> 'variant' in ('request_closed', 'request_closed_plain', 'request_ended')
      and n.data ->> 'request_id' = any(select x::text from unnest(v_all) x)
    returning 1)
  select count(*) into v_removed from gone;
  with gone as (
    delete from public.held_notices h
    where h.event = 'outcome_changed' and h.data ->> 'variant' in ('request_closed', 'request_closed_plain', 'request_ended')
      and h.data ->> 'request_id' = any(select x::text from unnest(v_all) x)
    returning 1)
  select count(*) into v_held from gone;

  -- O29-2 (2): one short correction, only when there is something seen to correct
  if v_seen and v_req.requester_id is distinct from (select auth.uid()) then
    select full_name into v_by from public.profiles where id = (select auth.uid());
    perform public.enqueue_notification(v_req.requester_id, 'outcome_changed', v_req.department_id, v_req.week_start,
      jsonb_build_object('byName', coalesce(v_by, ''),
        'route', coalesce(public.request_route_label(p_request_id), ''),
        'day', public.day_date_label(coalesce(v_req.original_depart_at, v_req.depart_at, v_req.original_return_at, v_req.return_at))),
      jsonb_build_object('variant', 'request_restored', 'request_id', p_request_id, 'url', '/my'),
      format('request_restored:%s:%s', p_request_id, v_req.version));
  end if;

  return jsonb_build_object('request_id', p_request_id, 'status', 'waitlisted', 'restored', to_jsonb(v_all),
    'notices_removed', v_removed + v_held, 'member_told', coalesce(v_seen, false));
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
                 or coalesce(data ->> 'variant', '') in ('request_closed', 'request_closed_plain', 'external_accepted', 'duplicate_withdrawn', 'request_ended'))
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
