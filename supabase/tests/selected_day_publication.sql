-- Transactional publication/RLS regressions; no existing application rows are removed.
begin;
create temporary table publication_ids(k text primary key,id uuid);
grant all on publication_ids to authenticated;

-- Valid arithmetic scores exercise persistence/auth/privacy without depending on
-- a particular seeded policy weighting. The existing RPC validates every row.
create function pg_temp.publication_scores(dept uuid,w date) returns jsonb language sql as $$
  with scored as (
    select q.id,q.requester_id,exists(select 1 from public.ride_requests rr join public.rides r on r.id=rr.ride_id
      where rr.request_id=q.id and r.status<>'cancelled' and not r.needs_driver) served
    from public.requests q where q.department_id=dept and q.week_start=w and q.status not in ('draft','withdrawn','cancelled')
  ), grouped as (
    select requester_id,jsonb_build_object('profile_id',requester_id,'request_count',count(*),'served_count',count(*) filter(where served),
      'priority_total',count(*),'served_priority_total',count(*) filter(where served),
      'requests',jsonb_agg(jsonb_build_object('request_id',id,'score',1,'served',served,'breakdown','{}'::jsonb) order by id)) profile
    from scored group by requester_id
  ), profiles as (select coalesce(jsonb_agg(profile order by requester_id),'[]') value from grouped)
  select jsonb_build_object('profiles',(select value from profiles),'policies',(
    select jsonb_agg(jsonb_build_object('policy_id',p.id,'policy_version_id',p.current_version_id,'policy_name',p.name,
      'request_count',(select count(*) from scored),'served_count',(select count(*) from scored where served),
      'priority_total',(select count(*) from scored),'served_priority_total',(select count(*) from scored where served),
      'profiles',(select value from profiles)))
    from public.policies p where (p.department_id=dept or p.department_id is null) and p.current_version_id is not null));
$$;
grant execute on function pg_temp.publication_scores(uuid, date) to authenticated;  -- functions get no default grants (20260910099000)

select set_config('request.jwt.claims','{"sub":"00000000-0000-0000-0000-000000000102","role":"authenticated"}',true);
do $$
declare dept uuid:='00000000-0000-0000-0000-000000000001'; manager uuid:='00000000-0000-0000-0000-000000000102';
  member uuid:='00000000-0000-0000-0000-000000000103'; other_member uuid:='00000000-0000-0000-0000-000000000104';
  home uuid:='00000000-0000-0000-0000-000000000010'; w date:=public.current_week_start()+210; dt timestamptz; q uuid; r uuid; prop uuid; n int;
begin
  insert into public.weeks(department_id,week_start,phase,open_at,close_at,publish_at)
    values(dept,w,'open',now()-interval '1 day',now()+interval '1 day',now()+interval '2 days');
  for n in 1..5 loop
    dt:=((w+case when n=1 then 1 when n in(2,3) then 2 when n=4 then 3 else 4 end)+time '08:00') at time zone 'Asia/Jerusalem';
    if n=3 then dt:=dt+interval '4 hours';end if;
    insert into public.requests(department_id,week_start,requester_id,filed_by,destination_id,ride_type_id,trip_shape,one_way_car_mode,
      needs_car_at_destination,depart_at,return_at,status)
    values(dept,w,case when n=3 then other_member else member end,manager,'00000000-0000-0000-0000-000000000011',
      '00000000-0000-0000-0000-000000000021',case when n=4 then 'one_way_to'::public.trip_shape else 'round_trip'::public.trip_shape end,
      case when n=4 then 'passenger'::public.leg_car_mode else null end,n<>4,dt,
      case when n=4 then null else dt+interval '2 hours' end,
      case when n=3 then 'submitted'::public.request_status when n=4 then 'waitlisted'::public.request_status when n=5 then 'merged'::public.request_status else 'assigned'::public.request_status end)
    returning id into q;
    insert into publication_ids values('request'||n,q);
    if n=3 then continue;end if;
    insert into public.rides(department_id,week_start,car_id,starts_at,ends_at,origin_id,destination_id,driver_id,needs_driver,status,created_by)
    values(dept,w,case when n=4 then '00000000-0000-0000-0000-000000000042'::uuid else '00000000-0000-0000-0000-000000000040'::uuid end,
      dt,dt+interval '2 hours',home,home,case when n=4 then null when n=5 then other_member else member end,n=4,'draft',manager) returning id into r;
    insert into public.ride_requests(ride_id,request_id,role,leg,car_mode) values(r,q,
      case when n in(4,5) then 'passenger'::public.ride_role else 'driver'::public.ride_role end,
      case when n in(4,5) then 'out'::public.ride_leg else 'both'::public.ride_leg end,
      case when n in(4,5) then 'chauffeur'::public.leg_car_mode else 'keep'::public.leg_car_mode end);
    insert into publication_ids values('ride'||n,r);
  end loop;
  prop:=public.create_proposal((select id from publication_ids where k='request3'),null,'shift',
    jsonb_build_object('depart_at',((w+2)+time '12:15') at time zone 'Asia/Jerusalem','return_at',((w+2)+time '14:15') at time zone 'Asia/Jerusalem'),'Pending publication fixture');
  perform public.send_proposal(prop);
  insert into publication_ids values('proposal',prop);
  -- 20260910090000_expire_proposals_on_day_publication: no timer any more — a sent
  -- proposal only expires once its own day is published or has passed.
  perform public.expire_proposals();
  assert (select status='sent' and expires_at is null from public.proposals where id=prop),'expire_proposals expired a proposal whose day is neither published nor passed';
  perform set_config('app.coordinator_planning','on',true);
  insert into public.rides(department_id,week_start,car_id,starts_at,ends_at,origin_id,destination_id,driver_id,notes,status,created_by)
  values(dept,w,'00000000-0000-0000-0000-000000000040',((w+2)+time '08:30') at time zone 'Asia/Jerusalem',
    ((w+2)+time '09:30') at time zone 'Asia/Jerusalem',home,home,null,'Unresolved planning collision','draft',manager) returning id into r;
  perform set_config('app.coordinator_planning','off',true);
  insert into publication_ids values('conflict',r);
end $$;
set constraints all immediate;
-- R8B2 (REQ §13.115): unsolved = still 'submitted'; run as the table owner (status updates), claims = the Sadran.
do $$
declare dept uuid:='00000000-0000-0000-0000-000000000001'; w date:=public.current_week_start()+210; ready jsonb;
begin
  ready:=public.publication_readiness(dept,w);
  assert (select bool_and((item->>'unsolvedRequests')::int=0) from jsonb_array_elements(ready) item where (item->>'day')::date in (w+1,w+2)),'solved/proposed requests counted as unsolved';
  update public.requests set status='submitted' where id=(select id from publication_ids where k='request3');
  assert (select (item->>'unsolvedRequests')::int=1 and not(item->>'ready')::boolean from jsonb_array_elements(public.publication_readiness(dept,w)) item where (item->>'day')::date=w+2),'unsolved Tuesday request not reported';
  update public.requests set status='waitlisted' where id=(select id from publication_ids where k='request3');
  assert (select (item->>'unsolvedRequests')::int=0 from jsonb_array_elements(public.publication_readiness(dept,w)) item where (item->>'day')::date=w+2),'a waitlisted (solved, unmet) request still counts as unsolved';
  update public.requests set status='proposed' where id=(select id from publication_ids where k='request3');
end $$;
set constraints all deferred;
set local role authenticated;
do $$
declare dept uuid:='00000000-0000-0000-0000-000000000001'; w date:=public.current_week_start()+210; scores jsonb; ready jsonb; v uuid;
begin
  ready:=public.publication_readiness(dept,w);
  assert (select (item->>'ready')::boolean from jsonb_array_elements(ready) item where (item->>'day')::date=w+1),'ready Monday blocked by unrelated Tuesday';
  assert (select (item->>'conflictRides')::int>0 and (item->>'pendingProposals')::int>0 from jsonb_array_elements(ready) item where (item->>'day')::date=w+2),'Tuesday defects not reported';
  assert (select (item->>'missingDriverRides')::int=1 from jsonb_array_elements(ready) item where (item->>'day')::date=w+3),'missing driver not counted';
  assert (select (item->>'unresolvedRequests')::int=1 and not(item->>'ready')::boolean from jsonb_array_elements(ready) item where (item->>'day')::date=w+4),'partial roundtrip considered complete';
  scores:=pg_temp.publication_scores(dept,w);
  v:=public.publish_siddur(dept,w,scores->'profiles',public.publish_scores_fingerprint(dept,w),scores->'policies',array[w+1],false);
  assert (select published_days=array[w+1] and phase='published' and close_at<=now() from public.weeks where department_id=dept and week_start=w),'partial publication did not close/set exactly selected day';
  assert (select status='draft' from public.rides where id=(select id from publication_ids where k='ride2')),'unselected own-driver ride promoted';
  assert (select snapshot->>'scores_scope'='whole_board' and jsonb_array_length(snapshot->'policy_scores')>0 from public.siddur_versions where id=v),'policy comparisons lost';
  begin
    perform public.publish_siddur(dept,w,scores->'profiles',public.publish_scores_fingerprint(dept,w),scores->'policies',array[w+2],true);
    raise exception 'publication accepted physical collisions';
  exception when raise_exception then if sqlerrm<>'publication_conflicts' then raise;end if;end;
end $$;
select set_config('request.jwt.claims','{"sub":"00000000-0000-0000-0000-000000000103","role":"authenticated"}',true);
do $$
declare dept uuid:='00000000-0000-0000-0000-000000000001'; w date:=public.current_week_start()+210;
begin
  assert exists(select 1 from public.v_board_rides where id=(select id from publication_ids where k='ride1')),'published ride invisible';
  assert not exists(select 1 from public.rides where id=(select id from publication_ids where k='ride2')),'own-driver private day leaked through rides';
  assert not exists(select 1 from public.v_board_rides where id=(select id from publication_ids where k='ride2')),'own-driver private day leaked through view';
  assert not exists(select 1 from public.ride_requests where request_id=(select id from publication_ids where k='request2')),'own request leaked unpublished assignment link';
  assert exists(select 1 from public.requests where id=(select id from publication_ids where k='request2')),'own request details hidden';
  assert not exists(select 1 from public.siddur_versions where department_id=dept and week_start=w),'full private snapshot leaked to member';
  begin perform public.reopen_week(dept,w,'open','irrelevant');raise exception 'member reopened publication';
  exception when raise_exception then if sqlerrm<>'not_authorized' then raise;end if;end;
end $$;
select set_config('request.jwt.claims','{"sub":"00000000-0000-0000-0000-000000000104","role":"authenticated"}',true);
do $$ begin
  assert exists(select 1 from public.requests where id=(select id from publication_ids where k='request1')),'published request unavailable to department member';
  assert not exists(select 1 from public.requests where id=(select id from publication_ids where k='request2')),'private request leaked through public request helper';
end $$;
reset role;
update public.rides set status='cancelled',cancelled_at=now(),cancelled_by='00000000-0000-0000-0000-000000000102',cancel_reason='Fixture collision resolved' where id=(select id from publication_ids where k='conflict');
set local role authenticated;
select set_config('request.jwt.claims','{"sub":"00000000-0000-0000-0000-000000000102","role":"authenticated"}',true);
do $$
declare dept uuid:='00000000-0000-0000-0000-000000000001'; w date:=public.current_week_start()+210;
  scores jsonb; before_prop public.proposals%rowtype; old_fingerprint text; ride_count int; link_count int; versions int;
begin
  select * into before_prop from public.proposals where id=(select id from publication_ids where k='proposal');
  scores:=pg_temp.publication_scores(dept,w);
  -- REQ item 230 (f), owner 2026-11-14: a pending proposal blocks its day, and p_allow_unanswered does not bypass it.
  begin
    perform public.publish_siddur(dept,w,scores->'profiles',public.publish_scores_fingerprint(dept,w),scores->'policies',array[w+2],false);
    raise exception 'published over a pending proposal';
  exception when raise_exception then if sqlerrm<>'publication_proposals_pending' then raise;end if;end;
  begin
    perform public.publish_siddur(dept,w,scores->'profiles',public.publish_scores_fingerprint(dept,w),scores->'policies',array[w+2],true);
    raise exception 'p_allow_unanswered bypassed a pending proposal';
  exception when raise_exception then if sqlerrm<>'publication_proposals_pending' then raise;end if;end;
  perform public.withdraw_proposal(before_prop.id);
  scores:=pg_temp.publication_scores(dept,w);   -- the withdrawal settled the request
  perform public.publish_siddur(dept,w,scores->'profiles',public.publish_scores_fingerprint(dept,w),scores->'policies',array[w+2],true);
  assert (select published_days=array[w+1,w+2] from public.weeks where department_id=dept and week_start=w),'incremental publication hid earlier day';
  scores:=pg_temp.publication_scores(dept,w);   -- publishing Tuesday placed the request whose proposal was withdrawn
  begin
    perform public.publish_siddur(dept,w,scores->'profiles',public.publish_scores_fingerprint(dept,w),scores->'policies',array[w+3],false);
    raise exception 'missing driver did not require acknowledgment';
  exception when raise_exception then if sqlerrm<>'publication_driverless' then raise;end if;end;  -- R12M3: its own gate
  perform public.publish_siddur(dept,w,scores->'profiles',public.publish_scores_fingerprint(dept,w),scores->'policies',array[w+3],true);
  assert (select status='flagged' and flag_reason='NEEDS_DRIVER' and needs_driver and driver_id is null from public.rides where id=(select id from publication_ids where k='ride4')),'missing-driver booking could not publish';
  select count(*) into ride_count from public.rides where department_id=dept and week_start=w;
  select count(*) into link_count from public.ride_requests rr join public.rides r on r.id=rr.ride_id where r.department_id=dept and r.week_start=w;
  select count(*) into versions from public.siddur_versions where department_id=dept and week_start=w;
  old_fingerprint:=public.publish_scores_fingerprint(dept,w);
  -- UP1: reopening never unpublishes - the days go back with unpublish_days, then the week reopens
  begin perform public.reopen_week(dept,w,'open',old_fingerprint);raise exception 'reopen_week unpublished a published week';
  exception when raise_exception then if sqlerrm<>'week_published' then raise;end if;end;
  perform public.unpublish_days(dept,w,(select published_days from public.weeks where department_id=dept and week_start=w),old_fingerprint);
  assert (select phase='solving' and published_days='{}' and published_version_id is null from public.weeks where department_id=dept and week_start=w),'unpublish did not remove public visibility';
  assert (select count(*)=ride_count from public.rides where department_id=dept and week_start=w),'unpublish deleted rides';
  assert (select count(*)=link_count from public.ride_requests rr join public.rides r on r.id=rr.ride_id where r.department_id=dept and r.week_start=w),'unpublish deleted assignments';
  assert (select count(*)=versions from public.siddur_versions where department_id=dept and week_start=w),'unpublish erased history';
  begin perform public.reopen_week(dept,w,'open',old_fingerprint);raise exception 'stale reopening accepted';
  exception when sqlstate 'P0409' then null;end;
  perform public.reopen_week(dept,w,'open',public.publish_scores_fingerprint(dept,w));
  assert (select phase='open' and open_at<now() and close_at>now() from public.weeks where department_id=dept and week_start=w),'reopened request window remained closed';
end $$;
select set_config('request.jwt.claims','{"sub":"00000000-0000-0000-0000-000000000103","role":"authenticated"}',true);
do $$ begin
  assert not exists(select 1 from public.rides where id=(select id from publication_ids where k='ride1')),'unpublished own-driver ride remained public';
end $$;

-- One notification per member per publish call (20260910096000_group_publish_notifications_by_recipient.sql):
-- a member with rides on several newly-published days gets exactly one `published`
-- notification listing every day, not one per request; a second member with a single day
-- gets a single-day title/body; republishing with one changed outcome fires exactly one
-- `outcome_changed` notification.
reset role;
select set_config('request.jwt.claims','{"sub":"00000000-0000-0000-0000-000000000102","role":"authenticated"}',true);
do $$
declare dept uuid:='00000000-0000-0000-0000-000000000001'; manager uuid:='00000000-0000-0000-0000-000000000102';
  memberA uuid:='00000000-0000-0000-0000-000000000103'; memberB uuid:='00000000-0000-0000-0000-000000000104';
  w2 date:=public.current_week_start()+217; dt timestamptz; q uuid; body_line_count int; title text;
begin
  insert into public.weeks(department_id,week_start,phase,open_at,close_at,publish_at)
    values(dept,w2,'open',now()-interval '1 day',now()+interval '1 day',now()+interval '2 days');
  -- memberA: Sunday, Monday, Friday round-trip requests, all trivially auto-approvable.
  foreach dt in array array[
    (w2+0+time '08:00') at time zone 'Asia/Jerusalem',
    (w2+1+time '08:00') at time zone 'Asia/Jerusalem',
    (w2+5+time '08:00') at time zone 'Asia/Jerusalem'
  ] loop
    insert into public.requests(department_id,week_start,requester_id,filed_by,destination_id,ride_type_id,trip_shape,
      needs_car_at_destination,depart_at,return_at,status)
    values(dept,w2,memberA,manager,'00000000-0000-0000-0000-000000000011','00000000-0000-0000-0000-000000000021',
      'round_trip'::public.trip_shape,true,dt,dt+interval '2 hours','submitted'::public.request_status);
  end loop;
  -- memberB: Sunday only.
  insert into public.requests(department_id,week_start,requester_id,filed_by,destination_id,ride_type_id,trip_shape,
    needs_car_at_destination,depart_at,return_at,status)
  values(dept,w2,memberB,manager,'00000000-0000-0000-0000-000000000011','00000000-0000-0000-0000-000000000021',
    'round_trip'::public.trip_shape,true,(w2+0+time '09:00') at time zone 'Asia/Jerusalem',
    (w2+0+time '11:00') at time zone 'Asia/Jerusalem','submitted'::public.request_status)
  returning id into q;
  insert into publication_ids values('groupedB_request',q);

  perform public.publish_siddur(dept,w2,'[]'::jsonb,public.publish_scores_fingerprint(dept,w2),'[]'::jsonb,array[w2,w2+1,w2+5],true);

  assert (select count(*) from public.notifications where recipient_id=memberA and department_id=dept and week_start=w2 and event='published')=1,
    'memberA should get exactly one published notification for a 3-day publish';
  select title_he into title from public.notifications where recipient_id=memberA and department_id=dept and week_start=w2 and event='published';
  -- REQ §13.105 e (R5U4): "הסידור פורסם · הנסיעות שלך: א׳ 9.5, ב׳ 10.5, ו׳ 14.5" - the member's own days, in date order.
  assert title like 'הסידור פורסם%'
    and position(public.weekday_short_label(w2) in title) > 0
    and position(public.weekday_short_label(w2) in title) < position(public.weekday_short_label(w2+1) in title)
    and position(public.weekday_short_label(w2+1) in title) < position(public.weekday_short_label(w2+5) in title),
    'memberA published title should list all three days in date order: '||title;
  select array_length(regexp_split_to_array(body_he,E'\n'),1) into body_line_count
    from public.notifications where recipient_id=memberA and department_id=dept and week_start=w2 and event='published';
  assert body_line_count=3,'memberA published body should have one line per request, got '||body_line_count;

  assert (select count(*) from public.notifications where recipient_id=memberB and department_id=dept and week_start=w2 and event='published')=1,
    'memberB should get exactly one published notification';
  select title_he into title from public.notifications where recipient_id=memberB and department_id=dept and week_start=w2 and event='published';
  assert title like 'הסידור פורסם%' and position(public.weekday_short_label(w2) in title) > 0 and position(',' in title) = 0,
    'memberB single-day title should list one day: '||title;

  -- Force a real, sticky status change on memberB's day-0 request (denied is outside the
  -- submitted/waitlisted range form_waitlist_groups() touches) and republish the same day.
  update public.requests set status='denied' where id=(select id from publication_ids where k='groupedB_request');
  perform public.publish_siddur(dept,w2,'[]'::jsonb,public.publish_scores_fingerprint(dept,w2),'[]'::jsonb,array[w2],true);

  assert (select count(*) from public.notifications where recipient_id=memberB and department_id=dept and week_start=w2 and event='outcome_changed')=1,
    'memberB should get exactly one outcome_changed notification after a status change';
  select title_he into title from public.notifications where recipient_id=memberB and department_id=dept and week_start=w2 and event='outcome_changed';
  -- The day now carries its date too ("שינוי בסידור שלך — א׳ 9.5", REQ §13.105 e).
  assert title like format('שינוי בסידור שלך — %s%%',public.weekday_short_label(w2)),'outcome_changed title should list the day: '||title;
  assert (select count(*) from public.notifications where recipient_id=memberA and department_id=dept and week_start=w2 and event='outcome_changed')=0,
    'memberA had no status change and should get no outcome_changed notification';
end $$;

-- 20260910098000_reject_proposals_on_published_day: proposals are not a tool for a day
-- that is already published — create_proposal()/send_proposal() both refuse it, except for
-- "ask to join" (created_via='ask_to_join'), which is filed by submit_request() itself and
-- must still reach the ride owner even on a published day.
reset role;
select set_config('request.jwt.claims','{"sub":"00000000-0000-0000-0000-000000000102","role":"authenticated"}',true);
do $$
declare dept uuid:='00000000-0000-0000-0000-000000000001'; manager uuid:='00000000-0000-0000-0000-000000000102';
  memberA uuid:='00000000-0000-0000-0000-000000000103'; memberB uuid:='00000000-0000-0000-0000-000000000104';
  w3 date:=public.current_week_start()+224; dtA timestamptz; dtB timestamptz; dtC timestamptz;
  reqA uuid; reqB uuid; reqC uuid; propOpen uuid; propAsk uuid;
begin
  insert into public.weeks(department_id,week_start,phase,open_at,close_at,publish_at)
    values(dept,w3,'open',now()-interval '1 day',now()+interval '1 day',now()+interval '2 days');

  dtA:=((w3+1)+time '08:00') at time zone 'Asia/Jerusalem';
  insert into public.requests(department_id,week_start,requester_id,filed_by,destination_id,ride_type_id,trip_shape,
    needs_car_at_destination,depart_at,return_at,status)
  values(dept,w3,memberA,manager,'00000000-0000-0000-0000-000000000011','00000000-0000-0000-0000-000000000021',
    'round_trip'::public.trip_shape,true,dtA,dtA+interval '2 hours','submitted'::public.request_status)
  returning id into reqA;

  dtB:=((w3+2)+time '08:00') at time zone 'Asia/Jerusalem';
  insert into public.requests(department_id,week_start,requester_id,filed_by,destination_id,ride_type_id,trip_shape,
    needs_car_at_destination,depart_at,return_at,status)
  values(dept,w3,memberA,manager,'00000000-0000-0000-0000-000000000011','00000000-0000-0000-0000-000000000021',
    'round_trip'::public.trip_shape,true,dtB,dtB+interval '2 hours','submitted'::public.request_status)
  returning id into reqB;

  -- memberB's own request, "asked to join" against the (fictional, no ride needed for
  -- this fixture) temporary car on the already-published day.
  dtC:=((w3+1)+time '09:00') at time zone 'Asia/Jerusalem';
  insert into public.requests(department_id,week_start,requester_id,filed_by,destination_id,ride_type_id,trip_shape,
    needs_car_at_destination,depart_at,return_at,status)
  values(dept,w3,memberB,manager,'00000000-0000-0000-0000-000000000011','00000000-0000-0000-0000-000000000021',
    'round_trip'::public.trip_shape,true,dtC,dtC+interval '2 hours','submitted'::public.request_status)
  returning id into reqC;

  insert into publication_ids values('gate_reqA',reqA),('gate_reqB',reqB),('gate_reqC',reqC);

  -- Publish only w3+1 (allow_unanswered: these fixture requests carry no ride).
  perform public.publish_siddur(dept,w3,'[]'::jsonb,public.publish_scores_fingerprint(dept,w3),'[]'::jsonb,array[w3+1],true);
  assert (select public.is_day_public(dept,w3,w3+1)),'fixture day did not publish';
  assert (select not public.is_day_public(dept,w3,w3+2)),'unrelated day published too';

  -- Sadran-composed proposals other than shift/merge refuse an already-published day.
  begin
    perform public.create_proposal(reqA,null,'deny',
      jsonb_build_object('reason','X'),'Published-day fixture');
    raise exception 'create_proposal accepted a proposal for an already-published day';
  exception when raise_exception then if sqlerrm<>'proposal_day_public' then raise;end if;end;
  -- REQ §13.100 b: a Sadran shift proposal is allowed on a published day.
  perform public.create_proposal(reqA,null,'shift',
    jsonb_build_object('depart_at',dtA+interval '1 hour','return_at',dtA+interval '3 hours'),'Published-day shift allowed');

  -- Same shape, unpublished day: creation still works.
  propOpen:=public.create_proposal(reqB,null,'shift',
    jsonb_build_object('depart_at',dtB+interval '1 hour','return_at',dtB+interval '3 hours'),'Unpublished-day fixture');
  insert into publication_ids values('gate_propOpen',propOpen);

  -- REQ §13.94: an unsent draft on a day blocks publishing it (publication_drafts), even with
  -- p_allow_unanswered. Once discarded the day publishes, and the (withdrawn) draft cannot be sent.
  begin
    perform public.publish_siddur(dept,w3,'[]'::jsonb,public.publish_scores_fingerprint(dept,w3),'[]'::jsonb,array[w3+2],true);
    raise exception 'publish_siddur published a day that still has a draft proposal';
  exception when raise_exception then if sqlerrm<>'publication_drafts' then raise;end if;end;
  perform public.discard_proposal(propOpen);
  perform public.publish_siddur(dept,w3,'[]'::jsonb,public.publish_scores_fingerprint(dept,w3),'[]'::jsonb,array[w3+2],true);
  assert (select status='withdrawn' from public.proposals where id=propOpen),'discarded draft must stay withdrawn after publishing its day';
  begin
    perform public.send_proposal(propOpen);
    raise exception 'send_proposal sent a withdrawn proposal';
  exception when raise_exception then null;end;

  -- "Ask to join" is exempt from both guards: a manager (or, per submit_request(), the
  -- member themselves) can still create a merge/shift proposal for the requester's own
  -- request on the already-published day (w3+1) — it still needs to reach the ride owner.
  propAsk:=public.create_proposal(reqC,null,'shift',
    jsonb_build_object('depart_at',dtC+interval '1 hour','return_at',dtC+interval '3 hours'),
    'Ask-to-join fixture',array[]::uuid[],'ask_to_join');
  insert into publication_ids values('gate_propAsk',propAsk);
end $$;
-- memberB (the requester) sends their own ask_to_join draft: still exempt at send time too.
select set_config('request.jwt.claims','{"sub":"00000000-0000-0000-0000-000000000104","role":"authenticated"}',true);
do $$
declare propAsk uuid:=(select id from publication_ids where k='gate_propAsk');
begin
  perform public.send_proposal(propAsk);
  assert (select status='sent' from public.proposals where id=propAsk),'ask_to_join send_proposal was blocked on a published day';
end $$;
reset role;

rollback;
