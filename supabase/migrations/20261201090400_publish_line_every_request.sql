-- R24B9 (owner 2026-12-01): every request on a published day gets its line in the publish notice. A request with no
-- live ride that is not on the waiting list was left out (R10B4): arranging it themselves after an external proposal,
-- denied, or a proposal still waiting for the member's answer. New lines (wording approved 2026-12-01):
-- "מסתדר/ת בעצמך: …", "לא נמצא רכב: …", "מחכה לתשובה שלך: …". Full definition of publish_siddur.

insert into public.text_fragments (key, body) values
  ('publish.external', 'מסתדר/ת בעצמך: {{line}}'),
  ('publish.denied', 'לא נמצא רכב: {{line}}'),
  ('publish.awaiting', 'מחכה לתשובה שלך: {{line}}')
on conflict (key) do update set body = excluded.body, updated_at = now();

create or replace function public.publish_siddur(p_department_id uuid, p_week_start date, p_profile_scores jsonb default '[]'::jsonb,
  p_expected_fingerprint text default null::text, p_policy_scores jsonb default '[]'::jsonb, p_days date[] default null::date[],
  p_allow_unanswered boolean default false, p_allow_driverless boolean default false)
returns uuid
language plpgsql security definer
set search_path = public, pg_temp
as $$
declare
  v_snapshot jsonb;
  v_days date[]; v_prior_days date[]; v_public_days date[]; readiness jsonb;
  v_day date;
  v_version_id uuid := gen_random_uuid();
  v_prev record;
  v_phase public.week_phase;
  v_req record;
  v_notified int := 0;
  v_items jsonb; v_dates date[]; v_extra text; v_old_ids uuid[]; v_old record; v_notif uuid; v_lines text; v_days_txt text;
  v_prev_publishing text := coalesce(current_setting('app.publishing', true), '');
  v_prev_status text;
  v_event public.notification_event;
  policy_score jsonb;
  n int; served_n int; total numeric; served_total numeric;
begin
  -- REQ §13.138 (c): publishing's own notices are never held as board changes.
  perform set_config('app.publishing', 'on', true);
  if not public.can_manage_week(p_department_id, p_week_start) then
    raise exception 'not_authorized' using errcode = 'P0001';
  end if;

  perform 1 from public.weeks where department_id=p_department_id and week_start=p_week_start for update;
  if not found then raise exception 'week_not_open'; end if;
  if exists(select 1 from public.weeks where department_id=p_department_id and week_start=p_week_start and phase='archived') then raise exception 'week_archived'; end if;
  if exists(select 1 from public.weeks where department_id=p_department_id and week_start=p_week_start and phase='upcoming') then raise exception 'week_not_open'; end if;
  -- Lock publication inputs while the snapshot and scores are checked and saved.
  lock table public.requests,public.rides,public.ride_requests,public.policies,public.department_settings,public.cars,public.car_seat_configs,public.car_maintenance_blocks,public.destinations,public.proposals,public.proposal_parties,public.ride_change_requests,public.ride_change_parties in share mode;
  if p_expected_fingerprint is not null and p_expected_fingerprint<>public.publish_scores_fingerprint(p_department_id,p_week_start) then
    raise exception 'stale_input' using errcode='P0409';
  end if;
  select array_agg(distinct d order by d) into v_days from unnest(coalesce(p_days,array(select p_week_start+i from generate_series(0,6) i))) d;
  if coalesce(cardinality(v_days),0)=0 or exists(select 1 from unnest(v_days) d where d is null or d<p_week_start or d>p_week_start+6) then
    raise exception 'invalid_publication_days';
  end if;
  select published_days into v_prior_days from public.weeks where department_id=p_department_id and week_start=p_week_start;
  select array_agg(distinct d order by d) into v_public_days from unnest(v_prior_days||v_days) d;
  if exists(select 1 from public.publication_conflicting_ride_ids(p_department_id,p_week_start,v_days)) then raise exception 'publication_conflicts';end if;
  readiness:=public.publication_readiness(p_department_id,p_week_start);
  -- 20260910091800: `unresolvedRequests` is informational now. A still-unresolved
  -- round-trip request no longer blocks publication — form_waitlist_groups() below either
  -- auto-approves it onto a free car or puts it into a contested group (REQ §7.3,
  -- consistency decision 25). What still blocks is a *defective* board: a request that IS
  -- assigned/merged but whose legs are not fully covered (`incompleteAssignments`), a
  -- pending proposal/ride change, or a ride with no driver.
  -- 20261005110300 (REQ §13.94): unsent draft proposals on a selected day always block, and
  -- `p_allow_unanswered` does not bypass it — a draft is the Sadran's own unfinished work.
  if exists(select 1 from jsonb_array_elements(readiness) item
    where (item->>'day')::date=any(v_days) and (item->>'alternativeProposals')::int>0)
  then raise exception 'publication_alternatives_pending';end if;
  if exists(select 1 from jsonb_array_elements(readiness) item
    where (item->>'day')::date=any(v_days) and (item->>'draftProposals')::int>0)
  then raise exception 'publication_drafts';end if;
  -- REQ §13.138 (g): board changes not yet told block the day, not bypassable either.
  if exists(select 1 from jsonb_array_elements(readiness) item
    where (item->>'day')::date=any(v_days) and coalesce((item->>'heldNotices')::int,0)>0)
  then raise exception 'publication_held_notices';end if;
  -- R20B7 (owner 2026-11-14): a pending proposal blocks the day, not bypassable - a late "yes" must never change a
  -- published ride behind the Sadran's back. Answer it, withdraw it, or mark it agreed (agree_proposals_offline).
  if exists(select 1 from jsonb_array_elements(readiness) item
    where (item->>'day')::date=any(v_days) and (item->>'pendingProposals')::int>0)
  then raise exception 'publication_proposals_pending';end if;
  if not coalesce(p_allow_unanswered,false) and exists(select 1 from jsonb_array_elements(readiness) item
    where (item->>'day')::date=any(v_days) and (item->>'incompleteAssignments')::int>0)
  then raise exception 'publication_unanswered';end if;
  -- R12M3 (REQ §13.119): rides still without a driver are not "unanswered"; the UI asks "publish anyway?" and sends
  -- p_allow_driverless (the older p_allow_unanswered keeps meaning "publish despite everything open", driverless included).
  if not coalesce(p_allow_driverless,false) and not coalesce(p_allow_unanswered,false) and exists(select 1 from jsonb_array_elements(readiness) item
    where (item->>'day')::date=any(v_days) and (item->>'missingDriverRides')::int>0)
  then raise exception 'publication_driverless';end if;
  if jsonb_typeof(p_profile_scores) is distinct from 'array' or jsonb_typeof(p_policy_scores) is distinct from 'array' then
    raise exception 'invalid_publication_scores';
  end if;
  if p_expected_fingerprint is null then
    raise exception 'stale_input' using errcode='P0409';
  end if;
  -- A missing or unavailable score calculation must never prevent publication — scores are
  -- a reporting snapshot and can be recomputed later. But score data that IS supplied must
  -- still be complete (one entry per scoreable request, no orphan entries) and internally
  -- consistent (per-policy sums match); wrong/partial data would otherwise corrupt the
  -- fairness history permanently.
  if jsonb_array_length(p_profile_scores) > 0 then
    if exists(select 1 from jsonb_array_elements(p_profile_scores) score where not exists (
        select 1 from public.requests q where q.requester_id=(score->>'profile_id')::uuid and q.department_id=p_department_id and q.week_start=p_week_start
      )) or exists (
        select 1 from public.requests q where q.department_id=p_department_id and q.week_start=p_week_start and q.status not in ('draft','withdrawn','cancelled')
          and (select count(*) from jsonb_array_elements(p_profile_scores) score cross join lateral jsonb_array_elements(score->'requests') item
               where (score->>'profile_id')::uuid=q.requester_id and (item->>'request_id')::uuid=q.id and jsonb_typeof(item->'score')='number')<>1
      ) or exists (
        select 1 from jsonb_array_elements(p_profile_scores) score cross join lateral jsonb_array_elements(score->'requests') item
        where not exists(select 1 from public.requests q where q.id=(item->>'request_id')::uuid and q.requester_id=(score->>'profile_id')::uuid
          and q.department_id=p_department_id and q.week_start=p_week_start and q.status not in ('draft','withdrawn','cancelled'))
      ) then raise exception 'invalid_publication_scores'; end if;
    perform public.assert_publication_scores(p_department_id,p_week_start,p_profile_scores);
  end if;
  if jsonb_array_length(p_policy_scores) > 0 then
    if (select count(distinct x->>'policy_id') from jsonb_array_elements(p_policy_scores) x)<>jsonb_array_length(p_policy_scores) then raise exception 'invalid_publication_scores'; end if;
    if exists(select 1 from public.policies p where (department_id=p_department_id or department_id is null) and current_version_id is not null
      and not exists(select 1 from jsonb_array_elements(p_policy_scores) x where (x->>'policy_id')::uuid=p.id and (x->>'policy_version_id')::uuid=p.current_version_id)
    ) then raise exception 'invalid_publication_scores'; end if;
    for policy_score in select * from jsonb_array_elements(p_policy_scores) loop
      if not exists(select 1 from public.policies p where p.id=(policy_score->>'policy_id')::uuid and p.current_version_id=(policy_score->>'policy_version_id')::uuid
        and (p.department_id=p_department_id or p.department_id is null)) then raise exception 'invalid_publication_scores'; end if;
      perform public.assert_publication_scores(p_department_id,p_week_start,policy_score->'profiles');
      select coalesce(sum((x->>'request_count')::int),0),coalesce(sum((x->>'served_count')::int),0),
        coalesce(sum((x->>'priority_total')::numeric),0),coalesce(sum((x->>'served_priority_total')::numeric),0)
        into n,served_n,total,served_total from jsonb_array_elements(policy_score->'profiles') x;
      if (policy_score->>'request_count')::int is distinct from n or (policy_score->>'served_count')::int is distinct from served_n
        or abs(coalesce((policy_score->>'priority_total')::numeric,'Infinity'::numeric)-total)>0.000001
        or abs(coalesce((policy_score->>'served_priority_total')::numeric,'Infinity'::numeric)-served_total)>0.000001
      then raise exception 'invalid_publication_scores'; end if;
    end loop;
  end if;
  -- 20260910091800 (contested waiting-list groups, REQ §7.3): before the snapshot is taken
  -- and before anybody is notified, settle each published day's leftovers — every trivially
  -- satisfiable round-trip request is auto-approved onto a free shared car, and each set of
  -- mutually overlapping requests that cannot all be served becomes one waitlist_groups row
  -- whose members are all told at once. Deliberately placed after the score validation
  -- above (which is checked against the pre-publish board) and before the snapshot below
  -- (so `rides`/`requests` in the siddur version, and the `published` notifications, carry
  -- the final outcome). Idempotent, so re-publishing a day is safe.
  foreach v_day in array v_days loop
    perform public.form_waitlist_groups(p_department_id, p_week_start, v_day);
  end loop;

  select * into v_prev from public.siddur_versions
  where department_id = p_department_id and week_start = p_week_start order by version_no desc limit 1;

  select jsonb_build_object(
    'selected_days',to_jsonb(v_days),
    'published_days',to_jsonb(v_public_days),
    'unanswered_acknowledged',coalesce(p_allow_unanswered,false),
    'scores_scope','whole_board',
    'profile_scores',p_profile_scores,
    'policy_scores',p_policy_scores,
    'policy_version_id',(select current_version_id from public.policies where is_active and (department_id=p_department_id or department_id is null) order by department_id nulls last limit 1),
    'scores_fingerprint',p_expected_fingerprint,
    'rides', (select coalesce(jsonb_agg(to_jsonb(r)), '[]') from public.rides r
              where r.department_id = p_department_id and r.week_start = p_week_start and r.status <> 'cancelled'),
    -- R13U9: a request whose offer lapses at this publish is stored with the status it returns to (the offer's
    -- previous_status), so the next publish does not report "proposed -> waitlisted" as news.
    'requests', (select coalesce(jsonb_agg(jsonb_build_object(
                    'id', q.id, 'requester_id', q.requester_id,
                    'status', coalesce(case when q.status = 'proposed'
                        and (coalesce(q.depart_at,q.return_at) at time zone 'Asia/Jerusalem')::date = any(v_days) then
                      (select pp.previous_status from public.proposals pp where pp.request_id = q.id and pp.status = 'sent'
                         and (pp.type not in ('shift','merge') or pp.created_via <> 'sadran'
                              or (coalesce(q.depart_at,q.return_at) at time zone 'Asia/Jerusalem')::date < (now() at time zone 'Asia/Jerusalem')::date)
                       order by pp.created_at limit 1) end, q.status),
                    'status_reason', q.status_reason)), '[]')
                 from public.requests q where q.department_id = p_department_id and q.week_start = p_week_start),
    'cars', (select coalesce(jsonb_agg(to_jsonb(c)), '[]') from public.cars c where c.department_id = p_department_id),
    'blocks', (select coalesce(jsonb_agg(to_jsonb(b)), '[]') from public.car_maintenance_blocks b where b.department_id = p_department_id)
  ) into v_snapshot;

  perform set_config('app.audit_reason', 'publish_siddur', true);

  -- Compute notified_count up front (§ above) — enqueue_notification writes are safe to
  -- run before the siddur_versions row exists since this whole RPC is one transaction:
  -- either everything commits together or everything rolls back together.
  -- 20260910096000 (owner decision, REQ §9): one notification per recipient per publish
  -- call, not one per request. Group every non-cancelled request in scope by requester,
  -- split into a `published` set (day newly public) and an `outcome_changed` set (status
  -- changed since the previous version, on an already-public day), and enqueue at most one
  -- notification of each kind per recipient, listing every affected day/request. The
  -- explicit `days`/`outcomeLine`/`diffLine` vars below win over the single-request
  -- defaults notification_context() would otherwise compute from `data.request_id`
  -- (enqueue_notification does `notification_context(...) || _vars`, right side wins).
  for v_req in
    with scoped as (
      select q.id, q.requester_id, q.status,
        (coalesce(q.depart_at,q.return_at) at time zone 'Asia/Jerusalem')::date as request_day,
        (coalesce(q.depart_at,q.return_at) at time zone 'Asia/Jerusalem')::date = any(v_prior_days) as day_was_public,
        (select elem ->> 'status' from jsonb_array_elements(coalesce(v_prev.snapshot -> 'requests','[]'::jsonb)) elem
          where (elem ->> 'id')::uuid = q.id) as prev_status,
        coalesce(rd.starts_at,q.depart_at,q.return_at) as line_dt,
        coalesce(rd.starts_at,q.depart_at) as line_depart,
        coalesce(rd.ends_at,q.return_at) as line_return,
        coalesce(c.name,dest.name,q.destination_text,'') as line_place,
        -- R13U9: an offer this publish lapses (the rule of expire_proposals) — its line goes in this notice
        q.status = 'proposed' and exists (select 1 from public.proposals pp where pp.request_id = q.id and pp.status = 'sent'
          and (pp.type not in ('shift','merge') or pp.created_via <> 'sadran'
               or (coalesce(q.depart_at,q.return_at) at time zone 'Asia/Jerusalem')::date < (now() at time zone 'Asia/Jerusalem')::date)) as offer_lapses
      from public.requests q
      left join lateral (
        select rr.ride_id from public.ride_requests rr join public.rides x on x.id = rr.ride_id
        where rr.request_id = q.id and x.status <> 'cancelled' limit 1
      ) rl on true
      left join public.rides rd on rd.id = rl.ride_id
      left join public.cars c on c.id = rd.car_id
      left join public.destinations dest on dest.id = q.destination_id
      where q.department_id = p_department_id and q.week_start = p_week_start and q.status not in ('draft','withdrawn','cancelled')  -- R24B9: an external request gets its line too
        and (coalesce(q.depart_at,q.return_at) at time zone 'Asia/Jerusalem')::date = any(v_days)
    ), ride_chg as (
      -- REQ §13.102 R2Q3 / COPY_DRAFT §7: one line per changed ride, old -> new against the previous published
      -- snapshot (rides by id). A ride with no earlier snapshot (or a status change) reads as the new placement.
      select s.id as request_id, s.requester_id, s.request_day, x.id as ride_id,
        public.day_date_label(coalesce(x.starts_at, s.line_dt)) as line_day,
        public.request_route_label(s.id) as route,
        case
          -- REQ §13.204 (a): "removed" only for a request the previous publish showed placed; one that became
          -- waitlisted since gets "on the waiting list"; one filed since the previous publish has no line (its
          -- member was told at filing) - was: every new waitlisted request read publish.removed.
          when x.id is null then case
            when s.prev_status in ('assigned', 'merged') then public._frag('publish.removed')
            when s.prev_status is not null and s.prev_status is distinct from s.status::text and s.status = 'waitlisted'
              then public._frag('publish.now_waitlisted')
            else '' end
          when pv.elem is null or s.prev_status is distinct from s.status::text then
            public._frag('publish.new_ride', jsonb_build_object('car', coalesce((select cc.name from public.cars cc where cc.id = x.car_id), ''),
              'depart', public._hhmm(x.starts_at), 'return', public._hhmm(x.ends_at)))
          else concat_ws(' · ',
            nullif(public._time_change_line((pv.elem ->> 'starts_at')::timestamptz, (pv.elem ->> 'ends_at')::timestamptz, x.starts_at, x.ends_at), ''),
            case when (pv.elem ->> 'car_id')::uuid is distinct from x.car_id then
              public._frag('change.car', jsonb_build_object('newCar', coalesce((select cc.name from public.cars cc where cc.id = x.car_id), ''),
                'oldCar', coalesce((select cc.name from public.cars cc where cc.id = (pv.elem ->> 'car_id')::uuid), ''))) end,
            case when (pv.elem ->> 'driver_id')::uuid is distinct from x.driver_id and x.driver_id is not null then
              public._frag('change.driver', jsonb_build_object('driverName', coalesce((select pf.full_name from public.profiles pf where pf.id = x.driver_id), ''))) end)
        end as line_change
      from scoped s
      left join lateral (
        select r2.* from public.ride_requests rr join public.rides r2 on r2.id = rr.ride_id
        where rr.request_id = s.id and r2.status <> 'cancelled'
      ) x on true
      left join lateral (
        select elem from jsonb_array_elements(coalesce(v_prev.snapshot -> 'rides','[]'::jsonb)) elem
        where (elem ->> 'id')::uuid = x.id limit 1
      ) pv on true
      where v_prev is not null and s.day_was_public
    ), classified as (
      select s.*,
        case when v_prev is null or not day_was_public then 'published'
          when prev_status is distinct from status::text
            or exists (select 1 from ride_chg rc where rc.request_id = s.id and rc.line_change <> '') then 'outcome_changed'
          else null end as event_kind,
        concat_ws(' · ',
          -- a one-way request has no return: its line keeps the day and departure (was: the whole part went null)
          public.day_date_label(line_dt) || ' ' ||
            concat_ws('–', to_char(line_depart at time zone 'Asia/Jerusalem','HH24:MI'),
                           to_char(line_return at time zone 'Asia/Jerusalem','HH24:MI')),
          nullif(line_place,'')
        ) as request_line
      from scoped s
    ), extra_rides as (
      -- RC1B7 (owner 2026-10-29): a newly published ride the member is on without a request of their own on it -
      -- driving it for someone else, or a companion named on a request it serves - is one of "your rides" too
      -- (my-rides lists it). The line is the ride's line as its served request reads it.
      select distinct on (p.pid, x.id) p.pid as requester_id, p.request_id,
        (x.starts_at at time zone 'Asia/Jerusalem')::date as request_day, x.starts_at as line_start,
        public._publish_ride_line(p.request_id, x.id, p.pid) as line
      from public.rides x
      cross join lateral (
        select x.driver_id as pid, rr.request_id from public.ride_requests rr where rr.ride_id = x.id
        union all
        select rc.profile_id, rr.request_id from public.ride_requests rr
        join public.request_companions rc on rc.request_id = rr.request_id where rr.ride_id = x.id
      ) p
      where x.department_id = p_department_id and x.week_start = p_week_start and x.status <> 'cancelled'
        and (x.starts_at at time zone 'Asia/Jerusalem')::date = any(v_days)
        and (v_prev is null or not coalesce((x.starts_at at time zone 'Asia/Jerusalem')::date = any(v_prior_days), false))
        and p.pid is not null
        and not exists (select 1 from public.ride_requests rr2 join public.requests q2 on q2.id = rr2.request_id
                        where rr2.ride_id = x.id and q2.requester_id = p.pid)
      order by p.pid, x.id, p.request_id
    ), pub_ride_lines as (
      -- R5U4: one line per ride the member is on (a pickup is its own ride and its own line); a request with
      -- no live ride keeps its single requested-time line. Rides outside the published days are not listed.
      -- R14B4: one line per ride, even when the request rides it on two legs (two ride_requests rows).
      select distinct on (c.id, x.id) c.requester_id, c.id as request_id, c.request_day, x.starts_at as line_start,
        public._publish_ride_line(c.id, x.id, c.requester_id) as line
      from classified c
      join public.ride_requests rr on rr.request_id = c.id
      join public.rides x on x.id = rr.ride_id and x.status <> 'cancelled'
      where c.event_kind = 'published'
        and (x.starts_at at time zone 'Asia/Jerusalem')::date = any(v_days)
      union all
      -- R10B4: a request with no live ride is not one of "your rides"; a waitlisted one gets its own line
      -- ("on the waiting list: ..."), any other (denied, still open) is left out.
      select c.requester_id, c.id, c.request_day, coalesce(c.line_depart, c.line_dt),
        public._frag(case when c.offer_lapses then 'publish.offer_expired' else 'publish.waitlisted' end, jsonb_build_object('line', c.request_line))
      from classified c
      where c.event_kind = 'published' and (c.status = 'waitlisted' or c.offer_lapses)
        and not exists (select 1 from public.ride_requests rr join public.rides x on x.id = rr.ride_id
                        where rr.request_id = c.id and x.status <> 'cancelled')
      union all
      -- R24B9 (owner 2026-12-01): every request on a published day gets its line - one with no live ride that is not
      -- waiting either: arranging it themselves (external), no car (denied), or a proposal still waiting for their answer
      select c.requester_id, c.id, c.request_day, coalesce(c.line_depart, c.line_dt),
        public._frag(case c.status when 'external' then 'publish.external' when 'denied' then 'publish.denied' else 'publish.awaiting' end,
          jsonb_build_object('line', c.request_line))
      from classified c
      where c.event_kind = 'published' and c.status in ('external', 'denied', 'proposed') and not c.offer_lapses
        and not exists (select 1 from public.ride_requests rr join public.rides x on x.id = rr.ride_id
                        where rr.request_id = c.id and x.status <> 'cancelled')
      union all
      -- silent drops 6 (owner 2026-11-24): a two-way request with one way on a ride - the way still waiting gets its own
      -- "on the waiting list" line (the ride line alone read like the whole trip)
      select c.requester_id, c.id, c.request_day, case when cov.missing = 'out' then q.depart_at else q.return_at end,
        public._frag('publish.waitlisted', jsonb_build_object('line', public._publish_waiting_leg_line(c.id, cov.missing)))
      from classified c
      join public.requests q on q.id = c.id
      cross join lateral (
        select case when bool_or(rr.covers_out) and not bool_or(rr.covers_return) then 'return'
                    when bool_or(rr.covers_return) and not bool_or(rr.covers_out) then 'out' end as missing
        from public.ride_requests rr join public.rides x on x.id = rr.ride_id
        where rr.request_id = c.id and x.status <> 'cancelled'
      ) cov
      where c.event_kind = 'published' and q.depart_at is not null and q.return_at is not null and q.series_id is null
        and cov.missing is not null
      union all
      select e.requester_id, e.request_id, e.request_day, e.line_start, e.line from extra_rides e
    ), days_agg as (
      select requester_id, event_kind, string_agg(public.day_date_label(request_day), ', ' order by request_day) as days_list,
        array_agg(request_day order by request_day) as days_arr
      from (select distinct c.requester_id, c.event_kind, c.request_day from classified c where c.event_kind is not null
        and (c.event_kind <> 'published' or c.status in ('waitlisted', 'external', 'denied', 'proposed') or c.offer_lapses or exists (select 1 from public.ride_requests rr join public.rides x on x.id = rr.ride_id
                where rr.request_id = c.id and x.status <> 'cancelled'))
        union select e.requester_id, 'published', e.request_day from extra_rides e) d
      group by requester_id, event_kind
    ), chg_lines as (
      select rc.requester_id, rc.request_id, rc.request_day,
        public._frag('publish.line', jsonb_build_object('route', rc.route, 'day', rc.line_day, 'changeLine', rc.line_change)) as line,
        row_number() over (partition by rc.requester_id order by rc.request_day, rc.request_id, rc.ride_id) as rn,
        count(*) over (partition by rc.requester_id) as tot
      from ride_chg rc join classified cl on cl.id = rc.request_id and cl.event_kind = 'outcome_changed'
      where rc.line_change <> ''
    ), lines_agg as (
      -- R14B4: an identical line (the same ride reached by two of the member's requests) appears once.
      select requester_id, 'published'::text as event_kind,
        string_agg(line, chr(10) order by line_start, line) as lines,
        (array_agg(request_id order by line_start, request_id))[1] as first_id,
        jsonb_agg(jsonb_build_object('t', line_start, 'line', line) order by line_start, line) as items
      from (select requester_id, line, min(line_start) as line_start, (array_agg(request_id order by line_start, request_id))[1] as request_id
            from pub_ride_lines group by requester_id, line) pl
      group by requester_id
      union all
      select cl.requester_id, 'outcome_changed',
        string_agg(cl.line, chr(10) order by cl.rn) filter (where cl.rn <= 3)
          || case when max(cl.tot) > 3 then chr(10) || public._frag('publish.more', jsonb_build_object('count', (max(cl.tot) - 3)::text)) else '' end,
        (array_agg(cl.request_id order by cl.rn))[1],
        null::jsonb
      from chg_lines cl group by cl.requester_id
    ), per_kind as (
      select l.requester_id, l.event_kind, d.days_list, d.days_arr, l.lines, l.first_id, l.items
      from lines_agg l join days_agg d using (requester_id, event_kind)
    )
    -- R13U9: ONE notice per member per publish — newly published days and changes on days already public share it
    -- (`published` first; its days are disjoint from the changed ones).
    select k.requester_id,
      case when bool_or(k.event_kind = 'published') then 'published' else 'outcome_changed' end as event_kind,
      string_agg(k.days_list, ', ' order by k.event_kind desc) as days_list,
      string_agg(k.lines, chr(10) order by k.event_kind desc) as lines,
      (array_agg(k.first_id order by k.event_kind desc))[1] as first_id,
      (array_agg(k.items) filter (where k.event_kind = 'published'))[1] as items,
      (array_agg(k.lines) filter (where k.event_kind = 'outcome_changed'))[1] as extra,
      (select array_agg(distinct d order by d) from per_kind k2 cross join lateral unnest(k2.days_arr) d where k2.requester_id = k.requester_id) as days_arr
    from per_kind k group by k.requester_id
  loop
    v_event := v_req.event_kind::public.notification_event;
    v_items := coalesce(v_req.items, '[]'::jsonb); v_dates := v_req.days_arr; v_extra := v_req.extra; v_old_ids := null;
    if v_event = 'published' then
      -- R14B3 (owner 2026-10-23, "merge if unread"): publishing in several calls must not send several notices. An
      -- earlier `published` notice of this week that the member has not opened is replaced by this one, which lists
      -- the lines and days of both (identical lines once, in day order); the member was already pushed for it, so the
      -- merged notice is inbox only. One the member opened stays, and the new notice pushes once.
      for v_old in
        select n.id, n.data from public.notifications n
        where n.recipient_id = v_req.requester_id and n.event = 'published' and n.week_start = p_week_start
          and n.read_at is null and n.data ? 'pub_items' order by n.created_at, n.id
      loop
        v_old_ids := array_append(v_old_ids, v_old.id);
        v_items := (v_old.data -> 'pub_items') || v_items;
        v_dates := array(select distinct d from unnest(v_dates || array(select jsonb_array_elements_text(v_old.data -> 'pub_days')::date)) d order by d);
        if coalesce(v_old.data ->> 'pub_extra', '') <> '' then
          v_extra := concat_ws(chr(10), v_old.data ->> 'pub_extra', v_extra);
        end if;
      end loop;
      select string_agg(line, chr(10) order by t, line) into v_lines
      from (select e ->> 'line' as line, min((e ->> 't')::timestamptz) as t from jsonb_array_elements(v_items) e group by e ->> 'line') x;
      if v_extra is not null then
        select string_agg(l, chr(10) order by o) into v_extra
        from (select l, min(o) as o from unnest(string_to_array(v_extra, chr(10))) with ordinality u(l, o) group by l) y;
        v_lines := concat_ws(chr(10), v_lines, v_extra);
      end if;
    else
      v_lines := v_req.lines;
    end if;
    select string_agg(public.day_date_label(d), ', ' order by d) into v_days_txt from unnest(v_dates) d;
    v_notif := public.enqueue_notification(v_req.requester_id, v_event, p_department_id, p_week_start,
      case when v_event = 'published' then jsonb_build_object('days', v_days_txt, 'outcomeLine', v_lines)
        else jsonb_build_object('days', v_days_txt, 'diffLine', v_lines) end,
      case when v_event = 'published' then jsonb_build_object('request_id', v_req.first_id, 'pub_items', v_items,
             'pub_days', to_jsonb(v_dates), 'pub_extra', v_extra)
        else jsonb_build_object('request_id', v_req.first_id) end,
      format('%s:%s:%s', v_event, v_version_id, v_req.requester_id));
    if v_notif is not null and v_old_ids is not null then
      delete from public.notifications where id = any(v_old_ids);
      delete from public.push_outbox where notification_id = v_notif;
    end if;
    v_notified := v_notified + 1;
  end loop;

  insert into public.siddur_versions (id, department_id, week_start, snapshot, published_by, notified_count)
  values (v_version_id, p_department_id, p_week_start, v_snapshot, (select auth.uid()), v_notified);

  perform set_config('app.in_publish', 'on', true);

  v_phase := case when p_week_start <= public.current_week_start() then 'live' else 'published' end;

  update public.weeks set published_version_id = v_version_id, published_at = now(), phase = v_phase, published_days=v_public_days,
    open_at=least(open_at,now()-interval '1 second'),close_at=now(),publish_at=greatest(publish_at,now())
  where department_id = p_department_id and week_start = p_week_start;

  update public.rides set status = 'confirmed'
  where department_id = p_department_id and week_start = p_week_start and status = 'draft'
    and (starts_at at time zone 'Asia/Jerusalem')::date=any(v_days);

  perform set_config('app.in_publish', 'off', true);

  -- New (this migration): the day(s) just published are now public per is_day_public(), so
  -- any `sent` proposal still pending for one of them is settled face-to-face — expire it
  -- now instead of leaving it for the next app.tick().
  perform public.expire_proposals();

  perform set_config('app.publishing', v_prev_publishing, true);
  return v_version_id;
end;
$$;
