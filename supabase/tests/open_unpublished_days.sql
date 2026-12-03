-- UP1 (owner 2026-12-01, production 1.12): opening a published week for requests never unpublishes a day; unpublishing
-- is its own per-day action. Transactional.
--   1 set_week_close_at on a published week: phase and published days stay; members get one notice naming the days
--   2 a member files on an unpublished day while the window is open (submitted, not late); a published day is untouched
--   3 "סגירה לבקשות" closes the window (phase stays); the Sadranim get one notice naming the days left; the tick
--     does not send it again; a member's request there is refused again
--   4 unpublish_days: a dry run counts who is told; the day goes back to draft, its rides are drafts, they are told once
--   5 a member cannot unpublish; reopen_week refuses a published week; the last day unpublished = the week is unpublished
begin;
do $$
declare dept uuid:='00000000-0000-0000-0000-000000000001'; sadran uuid:='00000000-0000-0000-0000-000000000102';
  member uuid:='00000000-0000-0000-0000-000000000103'; other uuid:='00000000-0000-0000-0000-000000000104';
  home uuid:='00000000-0000-0000-0000-000000000010'; dest uuid:='00000000-0000-0000-0000-000000000011';
  typ uuid:='00000000-0000-0000-0000-000000000021'; car uuid:='00000000-0000-0000-0000-000000000040';
  w date:=public.current_week_start()+224; base jsonb; res jsonb; q uuid; r uuid; pub uuid; refused boolean; n int; v_text text;
  v_close timestamptz;
begin
  insert into public.weeks(department_id,week_start,phase,open_at,close_at,publish_at)
    values(dept,w,'solving',now()-interval '10 days',now()-interval '5 days',now()-interval '4 days');
  insert into public.siddur_versions(department_id,week_start,snapshot,published_by) values(dept,w,'{}',sadran) returning id into pub;
  perform set_config('app.in_publish','on',true);
  update public.weeks set phase='published',published_version_id=pub,published_at=now()-interval '4 days',published_days=array[w+1,w+2]
    where department_id=dept and week_start=w;
  perform set_config('app.in_publish','off',true);
  -- a published ride on day w+1: the member drives their own request, another member was added with "+ נוסעים"
  insert into public.requests(department_id,week_start,requester_id,filed_by,destination_id,ride_type_id,trip_shape,needs_car_at_destination,
    depart_at,return_at,status)
  values(dept,w,member,member,dest,typ,'round_trip',true,((w+1)+time '08:00') at time zone 'Asia/Jerusalem',
    ((w+1)+time '10:00') at time zone 'Asia/Jerusalem','assigned') returning id into q;
  insert into public.rides(department_id,week_start,car_id,starts_at,ends_at,origin_id,destination_id,driver_id,status,created_by)
  values(dept,w,car,((w+1)+time '08:00') at time zone 'Asia/Jerusalem',((w+1)+time '10:00') at time zone 'Asia/Jerusalem',
    home,home,member,'confirmed',sadran) returning id into r;
  insert into public.ride_requests(ride_id,request_id,role,leg,car_mode) values(r,q,'driver','both','keep');
  insert into public.ride_passengers(ride_id,department_id,week_start,person_id,display_name,seat_kind,added_by)
    values(r,dept,w,other,'other','adult',member);
  base:=jsonb_build_object('department_id',dept,'week_start',w,'destination_id',dest,'ride_type_id',typ,'trip_type','round_trip','adults',1);

  -- 1
  perform set_config('request.jwt.claims',format('{"sub":"%s","role":"authenticated"}',sadran),true);
  v_close:=date_trunc('hour',now())+interval '2 hours';
  perform public.set_week_close_at(dept,w,v_close);
  assert (select phase='published' and published_days=array[w+1,w+2] and close_at=v_close from public.weeks where department_id=dept and week_start=w),
    'TEST 1 FAILED: opening for requests changed the published days or the phase';
  select body_he into v_text from public.notifications where recipient_id=member and event='window_changed' and week_start=w and data->>'variant'='unpublished_days';
  assert v_text like '%' || public.day_date_label(w+3) || '%' and v_text not like '%' || public.day_date_label(w+1) || '%',
    format('TEST 1 FAILED: the members'' notice names the unpublished days only: %s', v_text);
  raise notice 'TEST 1 PASSED: a published week opens for requests without unpublishing (%)', v_text;

  -- 2
  perform set_config('request.jwt.claims',format('{"sub":"%s","role":"authenticated"}',member),true);
  res:=public.submit_request(base||jsonb_build_object('depart_at',((w+3)+time '09:00') at time zone 'Asia/Jerusalem',
    'return_at',((w+3)+time '12:00') at time zone 'Asia/Jerusalem'));
  assert (select status='submitted' and not is_late from public.requests where id=(res->>'request_id')::uuid),
    format('TEST 2 FAILED: a request on an open unpublished day stays submitted, not late: %s', res);
  assert (select status='confirmed' from public.rides where id=r), 'TEST 2 FAILED: the published ride changed';
  raise notice 'TEST 2 PASSED: a member files on an unpublished day while the window is open';

  -- 3
  perform set_config('request.jwt.claims',format('{"sub":"%s","role":"authenticated"}',sadran),true);
  perform public.close_week_requests(dept,w);
  assert (select phase='published' and close_at<=now() from public.weeks where department_id=dept and week_start=w), 'TEST 3 FAILED: closing changed the phase';
  select count(*) into n from public.notifications where event='window_closed_solve_now' and week_start=w and data->>'variant'='unpublished_days' and recipient_id=sadran;
  assert n=1, format('TEST 3 FAILED: the Sadran gets one "days still unpublished" notice, got %s', n);
  perform public.notify_unpublished_after_close(now()+interval '1 minute');
  select count(*) into n from public.notifications where event='window_closed_solve_now' and week_start=w and data->>'variant'='unpublished_days' and recipient_id=sadran;
  assert n=1, format('TEST 3 FAILED: the tick sent the notice again (%s)', n);
  perform set_config('request.jwt.claims',format('{"sub":"%s","role":"authenticated"}',member),true);
  refused:=false;
  begin
    perform public.submit_request(base||jsonb_build_object('depart_at',((w+4)+time '09:00') at time zone 'Asia/Jerusalem',
      'return_at',((w+4)+time '12:00') at time zone 'Asia/Jerusalem'));
  exception when others then
    assert sqlerrm='day_not_published', format('TEST 3 FAILED: expected day_not_published, got %s', sqlerrm);
    refused:=true;
  end;
  assert refused, 'TEST 3 FAILED: an unpublished day took a request after the window closed';
  raise notice 'TEST 3 PASSED: closing the window tells the Sadranim once and stops requests';

  -- 5a a member cannot unpublish
  refused:=false;
  begin perform public.unpublish_days(dept,w,array[w+1],public.publish_scores_fingerprint(dept,w));
  exception when others then refused:=sqlerrm='not_authorized'; end;
  assert refused, 'TEST 5 FAILED: a member unpublished a day';

  -- 4
  perform set_config('request.jwt.claims',format('{"sub":"%s","role":"authenticated"}',sadran),true);
  res:=public.unpublish_days(dept,w,array[w+1],null,true);
  assert (res->>'people')::int=2, format('TEST 4 FAILED: the dry run counts the driver and the added passenger: %s', res);
  assert (select published_days=array[w+1,w+2] from public.weeks where department_id=dept and week_start=w), 'TEST 4 FAILED: the dry run changed the week';
  res:=public.unpublish_days(dept,w,array[w+1],public.publish_scores_fingerprint(dept,w));
  assert (select phase='published' and published_days=array[w+2] from public.weeks where department_id=dept and week_start=w), 'TEST 4 FAILED: only that day is unpublished';
  assert (select status='draft' from public.rides where id=r), 'TEST 4 FAILED: the day''s ride is a draft again';
  assert exists(select 1 from public.ride_requests where ride_id=r and request_id=q), 'TEST 4 FAILED: the assignment was kept';
  select count(*) into n from public.notifications where event='outcome_changed' and week_start=w and data->>'variant'='day_unpublished'
    and recipient_id in (member,other) and body_he like '%' || public.day_date_label(w+1) || '%';
  assert n=2, format('TEST 4 FAILED: the driver and the passenger are told once each (%s)', n);
  raise notice 'TEST 4 PASSED: one day back to draft, its people told';

  -- 5b
  refused:=false;
  begin perform public.reopen_week(dept,w,'open',public.publish_scores_fingerprint(dept,w));
  exception when others then refused:=sqlerrm='week_published'; end;
  assert refused, 'TEST 5 FAILED: reopen_week unpublished a published week';
  perform public.unpublish_days(dept,w,array[w+2],public.publish_scores_fingerprint(dept,w));
  assert (select phase='solving' and published_days='{}' and published_version_id is null from public.weeks where department_id=dept and week_start=w),
    'TEST 5 FAILED: no published day left = an unpublished week';
  raise notice 'TEST 5 PASSED: members cannot unpublish, reopen never unpublishes, the last day leaves the week unpublished';
end $$;
rollback;
