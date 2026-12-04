-- WH1 / REQ item 282 (owner 2026-12-02, production ריטה 2.12): anyone on a ride sets its driver from the אנשים tab.
-- Transactional.
--   1 the production case: a "+ נוסעים" rider on the out leg only cannot drive (one_leg_out); one on both legs can - the
--     old driver stays as a passenger, the new driver and the old one are told, the actor is not
--   2 a merged rider takes the wheel: their request drives, the old driver's rides along (statuses follow)
--   3 a companion on the driver's own request takes the wheel: the request keeps driving, the requester stays on
--   4 does_not_drive is refused with its reason; someone unrelated cannot (anyone-edits off) and can (on)
--   5 a הקפצה rider is asked first (own_dropoff_driver_choice); a volunteer driver replaced stays as a "+ נוסעים" passenger
begin;
do $$
declare dept uuid:='00000000-0000-0000-0000-000000000001'; sadran uuid:='00000000-0000-0000-0000-000000000102';
  a uuid:='00000000-0000-0000-0000-000000000103'; b uuid:='00000000-0000-0000-0000-000000000104';
  c uuid:=gen_random_uuid(); d uuid:=gen_random_uuid(); e uuid:=gen_random_uuid(); nd uuid:=gen_random_uuid(); outsider uuid:=gen_random_uuid();
  home uuid:='00000000-0000-0000-0000-000000000010'; dest uuid:='00000000-0000-0000-0000-000000000011';
  typ uuid:='00000000-0000-0000-0000-000000000021'; car uuid:='00000000-0000-0000-0000-000000000040';
  w date:=public.current_week_start()+231; pub uuid; res jsonb; r uuid; q uuid; q2 uuid; rp_b uuid; rp_c uuid; rp_nd uuid;
  refused text; n int; v_text text;
begin
  insert into auth.users(id, email, raw_user_meta_data) values (c, 'wh1-c@test.local', '{}'), (d, 'wh1-d@test.local', '{}'),
    (e, 'wh1-e@test.local', '{}'), (nd, 'wh1-nd@test.local', '{}'), (outsider, 'wh1-out@test.local', '{}');
  update public.profiles set approval_status='approved', full_name='wh1-' || left(id::text, 4), does_not_drive=false where id in (c,d,e,nd,outsider);
  update public.profiles set does_not_drive=true where id=nd;
  update public.profiles set does_not_drive=false where id in (a,b);
  insert into public.department_members(department_id, profile_id, role) select dept, x, 'member' from unnest(array[c,d,e,nd,outsider]) x;

  insert into public.weeks(department_id,week_start,phase,open_at,close_at,publish_at)
    values(dept,w,'solving',now()-interval '10 days',now()-interval '5 days',now()-interval '4 days');
  insert into public.siddur_versions(department_id,week_start,snapshot,published_by) values(dept,w,'{}',sadran) returning id into pub;
  perform set_config('app.in_publish','on',true);
  update public.weeks set phase='published',published_version_id=pub,published_at=now()-interval '4 days',
    published_days=array[w+1,w+2,w+3,w+4,w+5] where department_id=dept and week_start=w;
  perform set_config('app.in_publish','off',true);

  -- 1: ריטה - the driver's own round trip; b added on the out leg only, c on both
  insert into public.requests(department_id,week_start,requester_id,filed_by,destination_id,ride_type_id,trip_shape,needs_car_at_destination,
    depart_at,return_at,status)
  values(dept,w,a,a,dest,typ,'round_trip',true,((w+1)+time '08:30') at time zone 'Asia/Jerusalem',((w+1)+time '12:30') at time zone 'Asia/Jerusalem','assigned')
  returning id into q;
  insert into public.rides(department_id,week_start,car_id,starts_at,ends_at,origin_id,destination_id,driver_id,status,created_by)
  values(dept,w,car,((w+1)+time '08:30') at time zone 'Asia/Jerusalem',((w+1)+time '12:30') at time zone 'Asia/Jerusalem',home,home,a,'confirmed',sadran)
  returning id into r;
  insert into public.ride_requests(ride_id,request_id,role,leg,car_mode) values(r,q,'driver','both','keep');
  insert into public.ride_passengers(ride_id,department_id,week_start,person_id,display_name,seat_kind,added_by,leg)
    values(r,dept,w,b,'b','adult',a,'out') returning id into rp_b;
  insert into public.ride_passengers(ride_id,department_id,week_start,person_id,display_name,seat_kind,added_by,leg)
    values(r,dept,w,c,'c','adult',a,'both') returning id into rp_c;

  perform set_config('request.jwt.claims',format('{"sub":"%s","role":"authenticated"}',b),true);
  res := public.ride_driver_choices(r);
  assert (res->>'available')::boolean, format('TEST 1 FAILED: a rider may set the driver: %s', res);
  assert res->'people'->>('added:'||rp_b)='one_leg_out' and (res->'people'->('added:'||rp_c)) = 'null'::jsonb
     and res->'people'->>('driver:'||a)='already_driver', format('TEST 1 FAILED: choices %s', res);
  refused:=null;
  begin perform public.set_ride_driver_from_people(r,'added:'||rp_b,(select version from public.rides where id=r));
  exception when others then refused:=sqlerrm; end;
  assert refused like 'ride_driver_not_assignable%', format('TEST 1 FAILED: the out-leg rider was made the driver (%s)', refused);
  perform public.set_ride_driver_from_people(r,'added:'||rp_c,(select version from public.rides where id=r));
  assert (select driver_id=c and status='confirmed' from public.rides where id=r), 'TEST 1 FAILED: c drives';
  assert not exists(select 1 from public.ride_passengers where id=rp_c), 'TEST 1 FAILED: the new driver is not also a passenger';
  assert (select role='passenger' and car_mode='passenger' from public.ride_requests where ride_id=r and request_id=q), 'TEST 1 FAILED: the old driver rides along';
  select body_he into v_text from public.notifications where recipient_id=a and data->>'variant'='driver_replaced_stays' and data->>'ride_id'=r::text;
  assert v_text like '%נשאר/ת בנסיעה כנוסע/ת%', format('TEST 1 FAILED: the old driver is told they stay on: %s', v_text);
  assert exists(select 1 from public.notifications where recipient_id=c and data->>'variant'='driver_assigned' and data->>'ride_id'=r::text),
    'TEST 1 FAILED: the new driver is told';
  assert not exists(select 1 from public.notifications where recipient_id=b and data->>'ride_id'=r::text and event='outcome_changed'),
    'TEST 1 FAILED: the actor is not told about their own change';
  raise notice 'TEST 1 PASSED: the ריטה case - out-leg rider refused, both-legs rider drives, old driver stays and is told';

  -- 2: a merged rider takes the wheel
  insert into public.requests(department_id,week_start,requester_id,filed_by,destination_id,ride_type_id,trip_shape,needs_car_at_destination,
    depart_at,return_at,status)
  values(dept,w,a,a,dest,typ,'round_trip',true,((w+2)+time '08:00') at time zone 'Asia/Jerusalem',((w+2)+time '10:00') at time zone 'Asia/Jerusalem','assigned')
  returning id into q;
  insert into public.requests(department_id,week_start,requester_id,filed_by,destination_id,ride_type_id,trip_shape,needs_car_at_destination,
    depart_at,return_at,status)
  values(dept,w,d,d,dest,typ,'round_trip',true,((w+2)+time '08:00') at time zone 'Asia/Jerusalem',((w+2)+time '10:00') at time zone 'Asia/Jerusalem','merged')
  returning id into q2;
  insert into public.rides(department_id,week_start,car_id,starts_at,ends_at,origin_id,destination_id,driver_id,status,created_by)
  values(dept,w,car,((w+2)+time '08:00') at time zone 'Asia/Jerusalem',((w+2)+time '10:00') at time zone 'Asia/Jerusalem',home,home,a,'confirmed',sadran)
  returning id into r;
  insert into public.ride_requests(ride_id,request_id,role,leg,car_mode) values(r,q,'driver','both','keep'),(r,q2,'passenger','both','passenger');
  perform set_config('request.jwt.claims',format('{"sub":"%s","role":"authenticated"}',a),true);
  perform public.set_ride_driver_from_people(r,'req:'||q2,(select version from public.rides where id=r));
  assert (select driver_id=d from public.rides where id=r), 'TEST 2 FAILED: d drives';
  assert (select role='driver' from public.ride_requests where ride_id=r and request_id=q2)
     and (select role='passenger' from public.ride_requests where ride_id=r and request_id=q), 'TEST 2 FAILED: the roles swap';
  assert (select status='assigned' from public.requests where id=q2) and (select status='merged' from public.requests where id=q),
    'TEST 2 FAILED: the statuses follow the wheel';
  assert not exists(select 1 from public.notifications where recipient_id=a and data->>'ride_id'=r::text), 'TEST 2 FAILED: the actor (old driver) is not told';
  raise notice 'TEST 2 PASSED: a merged rider drives their own request, the old driver rides along';

  -- 3: a companion on the driver's own request
  insert into public.requests(department_id,week_start,requester_id,filed_by,destination_id,ride_type_id,trip_shape,needs_car_at_destination,
    depart_at,return_at,status,adults)
  values(dept,w,a,a,dest,typ,'round_trip',true,((w+3)+time '08:00') at time zone 'Asia/Jerusalem',((w+3)+time '10:00') at time zone 'Asia/Jerusalem','assigned',2)
  returning id into q;
  insert into public.request_companions(request_id,profile_id) values(q,e);
  insert into public.rides(department_id,week_start,car_id,starts_at,ends_at,origin_id,destination_id,driver_id,status,created_by)
  values(dept,w,car,((w+3)+time '08:00') at time zone 'Asia/Jerusalem',((w+3)+time '10:00') at time zone 'Asia/Jerusalem',home,home,a,'confirmed',sadran)
  returning id into r;
  insert into public.ride_requests(ride_id,request_id,role,leg,car_mode) values(r,q,'driver','both','keep');
  perform set_config('request.jwt.claims',format('{"sub":"%s","role":"authenticated"}',e),true);
  perform public.set_ride_driver_from_people(r,'comp:'||q||':'||e,(select version from public.rides where id=r));
  assert (select driver_id=e from public.rides where id=r) and (select role='driver' from public.ride_requests where ride_id=r and request_id=q),
    'TEST 3 FAILED: the companion drives the same request';
  assert (select requester_id=a and status='assigned' from public.requests where id=q), 'TEST 3 FAILED: the requester stays on their request';
  -- e took the wheel themselves (RM1): "e לוקח/ת את הנהיגה"
  assert exists(select 1 from public.notifications where recipient_id=a and data->>'variant'='driver_took_over_stays' and data->>'ride_id'=r::text),
    'TEST 3 FAILED: the requester is told';
  raise notice 'TEST 3 PASSED: a companion drives the driver''s own request';

  -- 4: does_not_drive, unrelated, anyone-edits
  insert into public.requests(department_id,week_start,requester_id,filed_by,destination_id,ride_type_id,trip_shape,needs_car_at_destination,
    depart_at,return_at,status)
  values(dept,w,a,a,dest,typ,'round_trip',true,((w+4)+time '08:00') at time zone 'Asia/Jerusalem',((w+4)+time '10:00') at time zone 'Asia/Jerusalem','assigned')
  returning id into q;
  insert into public.rides(department_id,week_start,car_id,starts_at,ends_at,origin_id,destination_id,driver_id,status,created_by)
  values(dept,w,car,((w+4)+time '08:00') at time zone 'Asia/Jerusalem',((w+4)+time '10:00') at time zone 'Asia/Jerusalem',home,home,a,'confirmed',sadran)
  returning id into r;
  insert into public.ride_requests(ride_id,request_id,role,leg,car_mode) values(r,q,'driver','both','keep');
  insert into public.ride_passengers(ride_id,department_id,week_start,person_id,display_name,seat_kind,added_by,leg)
    values(r,dept,w,nd,'nd','adult',a,'both') returning id into rp_nd;
  perform set_config('request.jwt.claims',format('{"sub":"%s","role":"authenticated"}',a),true);
  res := public.ride_driver_choices(r);
  assert res->'people'->>('added:'||rp_nd)='does_not_drive', format('TEST 4 FAILED: %s', res);
  update public.department_settings set anyone_edits_rides=false where department_id=dept;
  perform set_config('request.jwt.claims',format('{"sub":"%s","role":"authenticated"}',outsider),true);
  assert not (public.ride_driver_choices(r)->>'available')::boolean, 'TEST 4 FAILED: an unrelated member sees the action';
  refused:=null;
  begin perform public.set_ride_driver_from_people(r,'added:'||rp_nd,(select version from public.rides where id=r));
  exception when others then refused:=sqlerrm; end;
  assert refused='not_authorized', format('TEST 4 FAILED: expected not_authorized, got %s', refused);
  update public.department_settings set anyone_edits_rides=true where department_id=dept;
  assert (public.ride_driver_choices(r)->>'available')::boolean, 'TEST 4 FAILED: with anyone-edits on, any member may';
  raise notice 'TEST 4 PASSED: does_not_drive refused with its reason; anyone-edits decides for the unrelated';

  -- 5: a הקפצה rider is asked; a volunteer driver replaced stays on as a passenger
  insert into public.requests(department_id,week_start,requester_id,filed_by,destination_id,ride_type_id,trip_shape,needs_car_at_destination,
    depart_at,return_at,status)
  values(dept,w,b,b,dest,typ,'round_trip',false,((w+5)+time '08:00') at time zone 'Asia/Jerusalem',((w+5)+time '10:00') at time zone 'Asia/Jerusalem','merged')
  returning id into q;
  insert into public.rides(department_id,week_start,car_id,starts_at,ends_at,origin_id,destination_id,driver_id,status,created_by)
  values(dept,w,car,((w+5)+time '08:00') at time zone 'Asia/Jerusalem',((w+5)+time '10:00') at time zone 'Asia/Jerusalem',home,home,a,'confirmed',sadran)
  returning id into r;
  insert into public.ride_requests(ride_id,request_id,role,leg,car_mode) values(r,q,'passenger','both','chauffeur');
  insert into public.ride_passengers(ride_id,department_id,week_start,person_id,display_name,seat_kind,added_by,leg)
    values(r,dept,w,c,'c','adult',b,'both') returning id into rp_c;
  perform set_config('request.jwt.claims',format('{"sub":"%s","role":"authenticated"}',b),true);
  refused:=null;
  begin perform public.set_ride_driver_from_people(r,'req:'||q,(select version from public.rides where id=r));
  exception when others then refused:=sqlerrm; end;
  assert refused='own_dropoff_driver_choice', format('TEST 5 FAILED: the הקפצה rider is asked first, got %s', refused);
  -- (the answer is kept for the end of the test: first the volunteer case on the same ride)
  perform public.set_ride_driver_from_people(r,'added:'||rp_c,(select version from public.rides where id=r));
  assert (select driver_id=c from public.rides where id=r), 'TEST 5 FAILED: c drives';
  assert exists(select 1 from public.ride_passengers where ride_id=r and person_id=a), 'TEST 5 FAILED: the volunteer driver stays as a passenger';
  select count(*) into n from public.notifications where recipient_id=a and data->>'variant'='driver_replaced_stays' and data->>'ride_id'=r::text;
  assert n=1, format('TEST 5 FAILED: the volunteer is told once (%s)', n);
  -- the answer: b's הקפצה becomes a round trip b drives, on this ride
  perform public.set_ride_driver_from_people(r,'req:'||q,(select version from public.rides where id=r),false,true);
  assert (select driver_id=b from public.rides where id=r), 'TEST 5 FAILED: b drives after the answer';
  assert (select trip_type='round_trip' and trip_shape='round_trip' and needs_car_at_destination from public.requests where id=q),
    'TEST 5 FAILED: the הקפצה became a round trip';
  assert (select role='driver' and car_mode='keep' from public.ride_requests where ride_id=r and request_id=q), 'TEST 5 FAILED: b''s request drives';
  assert exists(select 1 from public.ride_passengers where ride_id=r and person_id=c), 'TEST 5 FAILED: the replaced volunteer c stays on';
  -- RM1 (U1): b took the wheel themselves - c hears "b לוקח/ת את הנהיגה", never "b שיבצ/ה את b"
  select title_he || ' | ' || body_he into v_text from public.notifications where recipient_id=c and data->>'variant'='driver_took_over_stays' and data->>'ride_id'=r::text;
  assert v_text like (select full_name from public.profiles where id=b) || ' לוקח/ת את הנהיגה | %נשאר/ת בנסיעה כנוסע/ת.',
    format('TEST 5 FAILED: the old driver hears the new one took the wheel: %s', v_text);
  raise notice 'TEST 5 PASSED: a הקפצה rider is asked first, then drives it as a round trip; a replaced volunteer stays on';
end $$;
rollback;
