-- RM1 (owner 2026-12-04, QA run 25 seed 2834): taking people off a ride. Transactional.
--   1 B1: "הוסרת מנסיעה" names the person's own trip (תל אביב), not where the car ends; the place stays on the ride,
--     marked maybe_unneeded; the driver is told, with " · ייתכן שכבר לא צריך לעצור בתל אביב"
--   2 back to waiting alone: the companion stays with their places, so the place is needed (not marked); the hours stay;
--     the requester's notice says the companion continues
--   3 the only request leaves a ride driven by a volunteer: the ride keeps that trip's route (not home -> home) and
--     its notices still name it; a placeless rider needs the far end
--   4 a "+ נוסעים" rider who takes themselves off: the driver gets "X לא נוסע/ת איתך יותר", never "X הסיר/ה את X"
--   5 B6: a named guest taken off on the board - the driver's held notice is sent by "שלח את כל ההצעות" although the
--     ride's hours, car and driver did not change
--   6 the told preview names the driver (the same rule as the real call)
begin;
do $$
declare dept uuid:='00000000-0000-0000-0000-000000000001'; sadran uuid:='00000000-0000-0000-0000-000000000102';
  a uuid:='00000000-0000-0000-0000-000000000103'; b uuid:='00000000-0000-0000-0000-000000000104'; c uuid:=gen_random_uuid();
  home uuid:='00000000-0000-0000-0000-000000000010'; haifa uuid:='00000000-0000-0000-0000-000000000011';
  tlv uuid:='00000000-0000-0000-0000-000000000015';
  typ uuid:='00000000-0000-0000-0000-000000000021'; car uuid:='00000000-0000-0000-0000-000000000040';
  w date:=public.current_week_start()+252; pub uuid; r uuid; qa uuid; qb uuid; rp uuid; route jsonb; res jsonb; n int; d int;
  t0 timestamptz; body text; v_flushed int;
begin
  insert into auth.users(id, email, raw_user_meta_data) values (c, 'rm1-c@test.local', '{}');
  update public.profiles set approval_status='approved', full_name='rm1-c', does_not_drive=false where id=c;
  insert into public.department_members(department_id, profile_id, role) values (dept, c, 'member');
  insert into public.weeks(department_id,week_start,phase,open_at,close_at,publish_at)
    values(dept,w,'solving',now()-interval '10 days',now()-interval '5 days',now()-interval '4 days');
  insert into public.siddur_versions(department_id,week_start,snapshot,published_by) values(dept,w,'{}',sadran) returning id into pub;
  perform set_config('app.in_publish','on',true);
  update public.weeks set phase='published',published_version_id=pub,published_at=now()-interval '4 days',
    published_days=array[w+1,w+2,w+3,w+4,w+5,w+6] where department_id=dept and week_start=w;
  perform set_config('app.in_publish','off',true);

  for d in 1..6 loop
    perform set_config('request.headers', '{}', true);
    perform set_config('request.jwt.claims', '', true);
    t0 := ((w+d)+time '08:00') at time zone 'Asia/Jerusalem';
    -- a drives to Haifa; b rides along (merged) to Tel Aviv, with c as companion on days 2 and 6, a named guest on day 5
    insert into public.requests(department_id,week_start,requester_id,filed_by,destination_id,ride_type_id,trip_shape,needs_car_at_destination,
      depart_at,return_at,status)
    values(dept,w,a,a,haifa,typ,'round_trip',true,t0,t0+interval '8 hours','assigned') returning id into qa;
    insert into public.requests(department_id,week_start,requester_id,filed_by,destination_id,ride_type_id,trip_shape,needs_car_at_destination,
      depart_at,return_at,status,adults,guest_passenger_names)
    values(dept,w,b,b,tlv,typ,'round_trip',true,t0,t0+interval '8 hours','merged',
      case when d in (2,6) then 2 when d = 5 then 2 else 1 end, case when d = 5 then array['אורח'] else '{}' end) returning id into qb;
    if d in (2,6) then insert into public.request_companions(request_id,profile_id) values(qb,c); end if;
    insert into public.rides(department_id,week_start,car_id,starts_at,ends_at,origin_id,destination_id,driver_id,status,created_by)
    values(dept,w,car,t0,t0+interval '10 hours',home,home,case when d = 3 then c else a end,'confirmed',sadran) returning id into r;
    if d = 3 then
      -- a volunteer driver (c), b's request the only one; a rides along with no places of their own
      update public.requests set status='withdrawn', status_reason='WITHDRAWN_BY_MEMBER' where id=qa;
      update public.requests set status='assigned' where id=qb;
      insert into public.ride_requests(ride_id,request_id,role,leg,car_mode) values(r,qb,'passenger','both','passenger');
      insert into public.ride_passengers(ride_id,department_id,week_start,person_id,display_name,seat_kind,added_by)
        values(r,dept,w,a,'a','adult',sadran);
    else
      insert into public.ride_requests(ride_id,request_id,role,leg,car_mode) values(r,qa,'driver','both','keep'),(r,qb,'passenger','both','passenger');
    end if;
    if d = 4 then
      insert into public.ride_passengers(ride_id,department_id,week_start,person_id,display_name,seat_kind,added_by)
        values(r,dept,w,c,'rm1-c','adult',a) returning id into rp;
    end if;
    set constraints all immediate; set constraints all deferred;
    perform set_config('request.jwt.claims',format('{"sub":"%s","role":"authenticated"}',sadran),true);

    if d = 1 then
      perform public.remove_ride_person(r, (select version from public.rides where id=r), 'req:' || qb);
      set constraints all immediate; set constraints all deferred;
      select body_he into body from public.notifications where recipient_id=b and data->>'variant'='passenger_removed_request' and data->>'ride_id'=r::text;
      assert body like '%תל אביב%' and body not like '%גבעת חביבה%', format('TEST 1 FAILED: the removed person''s notice names their own trip: %s', body);
      route := public.ride_route_json(r);
      assert exists(select 1 from jsonb_array_elements(route) e where e->>'place_id'=tlv::text and e->>'leg'='out' and (e->>'maybe_unneeded')::boolean),
        format('TEST 1 FAILED: Tel Aviv stays on the route, marked: %s', route);
      assert not exists(select 1 from jsonb_array_elements(route) e where e->>'place_id'=haifa::text and (e->>'maybe_unneeded')::boolean),
        'TEST 1 FAILED: the driver''s own place is never marked';
      select body_he into body from public.notifications where recipient_id=a and data->>'variant'='passengers_removed' and data->>'ride_id'=r::text;
      assert body like '%ייתכן שכבר לא צריך לעצור בתל אביב%', format('TEST 1 FAILED: the driver is told about the stop: %s', body);
      raise notice 'TEST 1 PASSED: own trip in the notice, the place kept and marked, the driver told';
    elsif d = 2 then
      perform public.remove_ride_requester(r, qb, (select version from public.rides where id=r), 'wait_alone');
      set constraints all immediate; set constraints all deferred;
      assert exists(select 1 from public.ride_passengers where ride_id=r and person_id=c and alight_place_id=tlv and return_board_place_id=tlv),
        'TEST 2 FAILED: the companion stays with their places';
      route := public.ride_route_json(r);
      assert exists(select 1 from jsonb_array_elements(route) e where e->>'place_id'=tlv::text and e->>'leg'='out' and not coalesce((e->>'maybe_unneeded')::boolean, false)),
        format('TEST 2 FAILED: Tel Aviv stays, needed by the companion: %s', route);
      assert (select starts_at=t0 and ends_at=t0+interval '10 hours' from public.rides where id=r), 'TEST 2 FAILED: the hours stay';
      select body_he into body from public.notifications where recipient_id=b and data->>'variant'='passenger_removed_waiting' and data->>'request_id'=qb::text;
      assert body like '%rm1-c ממשיך/ה בנסיעה.%', format('TEST 2 FAILED: the requester hears who continues: %s', body);
      select body_he into body from public.notifications where recipient_id=a and data->>'variant' in ('passenger_left','passenger_left_many') and data->>'ride_id'=r::text;
      assert body not like '%ייתכן%', format('TEST 2 FAILED: no stop line for a needed place: %s', body);
      raise notice 'TEST 2 PASSED: wait_alone - the companion keeps the place, the requester told who continues';
    elsif d = 3 then
      perform public.remove_ride_requester(r, qb, (select version from public.rides where id=r), 'remove');
      set constraints all immediate; set constraints all deferred;
      route := public.ride_route_json(r);
      assert exists(select 1 from jsonb_array_elements(route) e where e->>'place_id'=tlv::text and e->>'leg'='out' and e->>'kind'='destination'
                    and not coalesce((e->>'maybe_unneeded')::boolean, false)),
        format('TEST 3 FAILED: the ride keeps the trip to Tel Aviv, needed by the placeless rider: %s', route);
      assert public.ride_notice_route(r) like '%תל אביב%', format('TEST 3 FAILED: notices still name the trip: %s', public.ride_notice_route(r));
      raise notice 'TEST 3 PASSED: a ride kept for nobody keeps its trip';
    elsif d = 4 then
      perform set_config('request.jwt.claims',format('{"sub":"%s","role":"authenticated"}',c),true);
      perform public.remove_ride_person(r, (select version from public.rides where id=r), 'added:' || rp);
      set constraints all immediate; set constraints all deferred;
      assert exists(select 1 from public.notifications where recipient_id=a and data->>'variant'='passenger_left' and data->>'ride_id'=r::text),
        'TEST 4 FAILED: the driver hears the rider left';
      assert not exists(select 1 from public.notifications where recipient_id=a and data->>'variant'='passengers_removed' and data->>'ride_id'=r::text),
        'TEST 4 FAILED: no "X הסיר/ה את X"';
      raise notice 'TEST 4 PASSED: leaving on your own is "לא נוסע/ת איתך יותר"';
    elsif d = 5 then
      perform set_config('request.headers', '{"x-app-surface":"board"}', true);
      perform set_config('app.held_audit_floor', (select max(id) from public.audit_log)::text, true);
      select count(*) into n from public.notifications where recipient_id=a;
      perform public.remove_ride_person(r, (select version from public.rides where id=r), 'guest:' || qb || ':1');
      assert (select count(*) from public.notifications where recipient_id=a) = n, 'TEST 5 FAILED: the board holds the notice';
      assert exists(select 1 from public.held_notices where recipient_id=a and data->>'variant'='passengers_removed'), 'TEST 5 FAILED: the driver''s notice is held';
      v_flushed := public.flush_held_notices(dept, w, array[w+5]);
      assert exists(select 1 from public.notifications where recipient_id=a and data->>'variant'='passengers_removed' and data->>'ride_id'=r::text),
        format('TEST 5 FAILED: send-all sends it (%s sent)', v_flushed);
      raise notice 'TEST 5 PASSED: a held "X הוסר/ה" survives send-all';
    else
      res := public.remove_ride_person_told(r, (select version from public.rides where id=r), 'comp:' || qb || ':' || c);
      assert res->'names' @> to_jsonb(array[(select full_name from public.profiles where id=a)]), format('TEST 6 FAILED: %s', res);
      assert exists(select 1 from public.request_companions where request_id=qb and profile_id=c), 'TEST 6 FAILED: the preview changed nothing';
      raise notice 'TEST 6 PASSED: the told preview names the driver (%)', res->'names';
    end if;
  end loop;
end $$;
rollback;
