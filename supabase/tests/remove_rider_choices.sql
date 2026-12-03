-- REQ item 283 (owner 2026-12-03): taking out someone who rides on their own (guest) request asks what happens to it.
-- Transactional.
--   1 wait_all: the request leaves with its companion and waits again; both are told (passenger_removed_waiting)
--   2 wait_alone: only the requester waits again; the companion and the named guest stay on the ride as passengers
--   3 remove: the request is cancelled; its companion stays on the ride
--   4 the told preview names the people the real call tells, and changes nothing
begin;
do $$
declare dept uuid:='00000000-0000-0000-0000-000000000001'; sadran uuid:='00000000-0000-0000-0000-000000000102';
  a uuid:='00000000-0000-0000-0000-000000000103'; b uuid:='00000000-0000-0000-0000-000000000104'; c uuid:=gen_random_uuid();
  home uuid:='00000000-0000-0000-0000-000000000010'; dest uuid:='00000000-0000-0000-0000-000000000011';
  typ uuid:='00000000-0000-0000-0000-000000000021'; car uuid:='00000000-0000-0000-0000-000000000040';
  w date:=public.current_week_start()+238; pub uuid; r uuid; qa uuid; qb uuid; res jsonb; n int; d int;
begin
  insert into auth.users(id, email, raw_user_meta_data) values (c, 'rrc-c@test.local', '{}');
  update public.profiles set approval_status='approved', full_name='rrc-c', does_not_drive=false where id=c;
  insert into public.department_members(department_id, profile_id, role) values (dept, c, 'member');
  insert into public.weeks(department_id,week_start,phase,open_at,close_at,publish_at)
    values(dept,w,'solving',now()-interval '10 days',now()-interval '5 days',now()-interval '4 days');
  insert into public.siddur_versions(department_id,week_start,snapshot,published_by) values(dept,w,'{}',sadran) returning id into pub;
  perform set_config('app.in_publish','on',true);
  update public.weeks set phase='published',published_version_id=pub,published_at=now()-interval '4 days',
    published_days=array[w+1,w+2,w+3,w+4] where department_id=dept and week_start=w;
  perform set_config('app.in_publish','off',true);

  for d in 1..4 loop
    insert into public.requests(department_id,week_start,requester_id,filed_by,destination_id,ride_type_id,trip_shape,needs_car_at_destination,
      depart_at,return_at,status)
    values(dept,w,a,a,dest,typ,'round_trip',true,((w+d)+time '08:00') at time zone 'Asia/Jerusalem',((w+d)+time '10:00') at time zone 'Asia/Jerusalem','assigned')
    returning id into qa;
    insert into public.requests(department_id,week_start,requester_id,filed_by,destination_id,ride_type_id,trip_shape,needs_car_at_destination,
      depart_at,return_at,status,adults,guest_passenger_names)
    values(dept,w,b,b,dest,typ,'round_trip',true,((w+d)+time '08:00') at time zone 'Asia/Jerusalem',((w+d)+time '10:00') at time zone 'Asia/Jerusalem','merged',3,array['אורח'])
    returning id into qb;
    insert into public.request_companions(request_id,profile_id) values(qb,c);
    insert into public.rides(department_id,week_start,car_id,starts_at,ends_at,origin_id,destination_id,driver_id,status,created_by)
    values(dept,w,car,((w+d)+time '08:00') at time zone 'Asia/Jerusalem',((w+d)+time '10:00') at time zone 'Asia/Jerusalem',home,home,a,'confirmed',sadran)
    returning id into r;
    insert into public.ride_requests(ride_id,request_id,role,leg,car_mode) values(r,qa,'driver','both','keep'),(r,qb,'passenger','both','passenger');
    set constraints all immediate; set constraints all deferred;
    perform set_config('request.jwt.claims',format('{"sub":"%s","role":"authenticated"}',a),true);

    if d = 1 then
      perform public.remove_ride_requester(r, qb, (select version from public.rides where id=r), 'wait_all');
      assert not exists(select 1 from public.ride_requests where ride_id=r and request_id=qb), 'TEST 1 FAILED: the request left the ride';
      assert (select status in ('waitlisted','assigned') from public.requests where id=qb), 'TEST 1 FAILED: the request waits again';
      assert exists(select 1 from public.request_companions where request_id=qb and profile_id=c), 'TEST 1 FAILED: the companion went with it';
      select count(*) into n from public.notifications where data->>'variant'='passenger_removed_waiting' and data->>'request_id'=qb::text and recipient_id in (b,c);
      assert n=2, format('TEST 1 FAILED: the requester and the companion are told (%s)', n);
      raise notice 'TEST 1 PASSED: wait_all - the request and its people wait again, both told';
    elsif d = 2 then
      perform public.remove_ride_requester(r, qb, (select version from public.rides where id=r), 'wait_alone');
      assert exists(select 1 from public.ride_passengers where ride_id=r and person_id=c) and exists(select 1 from public.ride_passengers where ride_id=r and display_name='אורח'),
        'TEST 2 FAILED: the companion and the guest stay on the ride';
      assert (select adults=1 and guest_passenger_names='{}' and status in ('waitlisted','assigned') from public.requests where id=qb), 'TEST 2 FAILED: only the requester waits';
      assert not exists(select 1 from public.notifications where data->>'variant'='passenger_removed_waiting' and data->>'request_id'=qb::text and recipient_id=c),
        'TEST 2 FAILED: the companion who stays is not told they wait';
      set constraints all immediate; set constraints all deferred;
      raise notice 'TEST 2 PASSED: wait_alone - the requester waits, the people with them stay on the ride';
    elsif d = 3 then
      perform public.remove_ride_requester(r, qb, (select version from public.rides where id=r), 'remove');
      assert (select status='withdrawn' from public.requests where id=qb), 'TEST 3 FAILED: the request is cancelled';
      assert exists(select 1 from public.ride_passengers where ride_id=r and person_id=c), 'TEST 3 FAILED: the companion stays';
      set constraints all immediate; set constraints all deferred;
      raise notice 'TEST 3 PASSED: remove - the request is cancelled, the people with it stay';
    else
      res := public.remove_ride_requester_told(r, qb, (select version from public.rides where id=r), 'wait_all');
      assert res->'names' @> to_jsonb(array[(select full_name from public.profiles where id=b), 'rrc-c']), format('TEST 4 FAILED: %s', res);
      assert exists(select 1 from public.ride_requests where ride_id=r and request_id=qb), 'TEST 4 FAILED: the preview changed nothing';
      raise notice 'TEST 4 PASSED: the told preview (%)', res->'names';
    end if;
  end loop;
end $$;
rollback;
