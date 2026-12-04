-- DB3-R / REQ item 285 (owner 2026-12-04): a שמירת זמן in the way of a ride is a question, not a refusal.
--   1 a ride moved over an empty reservation asks (ride_over_reservation, detail can_keep / before / after); "keep"
--     places it and both stay; the reservation is left out of the one-ride-at-a-time rule
--   2 "keep" is refused for a reservation with people; "shorten" with the ride in its middle splits it in two, the
--     people go with both parts and are told once ("שמירת הזמן שלך קוצרה", both ranges)
--   3 "remove" cancels it and tells its people ("שמירת הזמן שלך בוטלה")
--   4 "join": its people become the ride's passengers, the reservation is gone
--   5 an empty reservation made over a ride asks (reservation_over_rides); {"rides":"keep"} goes ahead; naming a
--     person on it afterwards is refused (two real rides never share a car)
--   6 shrinking a ride never asks; an empty reservation loses holds_time_only once someone is on it
--   9 a member's own published-day edit into a reservation on the ride's car asks the same question (not the PR3
--     car-taken question, though another car is free); "remove" cancels it and the ride stays on its car
-- Transactional. Seeded נבו department, Sadran …0102, members …0103/…0104, home …0010, car …0040.
begin;
create function pg_temp.ride_edit(rid uuid, changes jsonb) returns jsonb language sql stable as $f$
  select jsonb_build_object('id', r.id, 'department_id', r.department_id, 'week_start', r.week_start, 'car_id', r.car_id,
    'origin_id', r.origin_id, 'destination_id', r.destination_id, 'driver_id', r.driver_id,
    'starts_at', r.starts_at, 'ends_at', r.ends_at,
    'served', coalesce((select jsonb_agg(jsonb_build_object('request_id', rr.request_id, 'role', rr.role, 'leg', rr.leg, 'car_mode', rr.car_mode))
                 from public.ride_requests rr where rr.ride_id = r.id), '[]'::jsonb)) || changes
  from public.rides r where r.id = rid;
$f$;
create function pg_temp.answer(a jsonb) returns void language sql as $f$
  select set_config('request.headers', jsonb_build_object('x-reservation-answers', a::text)::text, true);
$f$;
create function pg_temp.at(d date, t text) returns timestamptz language sql immutable as $f$
  select (d + t::time) at time zone 'Asia/Jerusalem';
$f$;

do $$
declare
  dept uuid:='00000000-0000-0000-0000-000000000001'; sadran uuid:='00000000-0000-0000-0000-000000000102';
  a uuid:='00000000-0000-0000-0000-000000000103'; b uuid:='00000000-0000-0000-0000-000000000104';
  home uuid:='00000000-0000-0000-0000-000000000010'; haifa uuid:='00000000-0000-0000-0000-000000000011';
  typ uuid:='00000000-0000-0000-0000-000000000021'; car uuid:='00000000-0000-0000-0000-000000000040';
  w date:=public.current_week_start()+917; d date; q uuid; ride uuid; ride2 uuid; hold uuid; res uuid; other uuid; msg text; det jsonb;
  body text; n int; dtext text;
begin
  d := w + 1;
  insert into public.weeks(department_id,week_start,phase,open_at,close_at,publish_at)
    values(dept,w,'open',now()-interval '2 days',now()+interval '1 day',now()+interval '2 days');
  perform set_config('request.jwt.claims',jsonb_build_object('sub',sadran,'role','authenticated')::text,true);

  -- a's ride 07:00-08:00 on the car
  insert into public.requests(department_id,week_start,requester_id,filed_by,origin_id,destination_id,ride_type_id,depart_at,return_at,trip_shape,trip_type,needs_car_at_destination,status)
    values(dept,w,a,a,home,haifa,typ,pg_temp.at(d,'07:00'),pg_temp.at(d,'08:00'),'round_trip','round_trip',true,'assigned') returning id into q;
  insert into public.rides(department_id,week_start,car_id,starts_at,ends_at,origin_id,destination_id,driver_id,status,created_by,is_pinned,pin_reason)
    values(dept,w,car,pg_temp.at(d,'07:00'),pg_temp.at(d,'08:00'),home,home,a,'draft',sadran,true,'TEST') returning id into ride;
  insert into public.ride_requests(ride_id,request_id,role,leg,car_mode) values(ride,q,'driver','both','keep');
  set constraints all immediate; set constraints all deferred;

  -- 1) an empty reservation 10:00-14:00, made on the board with nobody on it
  hold := public.edit_ride(jsonb_build_object('department_id',dept,'week_start',w,'car_id',car,'origin_id',home,'destination_id',home,
    'starts_at',pg_temp.at(d,'10:00'),'ends_at',pg_temp.at(d,'14:00'),'served','[]'::jsonb,'notes','ציוד'));
  assert (select holds_time_only from public.rides where id=hold), 'TEST 1 FAILED: a reservation with nobody on it holds time only';
  begin
    perform public.edit_ride(pg_temp.ride_edit(ride, jsonb_build_object('starts_at',pg_temp.at(d,'11:00'),'ends_at',pg_temp.at(d,'12:00'))),
      (select version from public.rides where id=ride));
    assert false, 'TEST 1 FAILED: moving onto the reservation must ask';
  exception when others then
    get stacked diagnostics msg = message_text, dtext = pg_exception_detail; det := nullif(dtext, '')::jsonb;
    assert msg = 'ride_over_reservation', format('TEST 1 FAILED: %s', msg);
  end;
  assert det->>'reservation_id' = hold::text and (det->>'can_keep')::boolean and det->'names' = '[]'::jsonb
     and det->'before' is not null and det->'after' is not null, format('TEST 1 FAILED: the question %s', det);
  perform pg_temp.answer(jsonb_build_object(hold::text,'keep'));
  perform public.edit_ride(pg_temp.ride_edit(ride, jsonb_build_object('starts_at',pg_temp.at(d,'11:00'),'ends_at',pg_temp.at(d,'12:00'))),
    (select version from public.rides where id=ride));
  set constraints all immediate; set constraints all deferred;
  assert (select starts_at from public.rides where id=ride)=pg_temp.at(d,'11:00'), 'TEST 1 FAILED: the ride moved';
  assert (select status<>'cancelled' and starts_at=pg_temp.at(d,'10:00') and ends_at=pg_temp.at(d,'14:00') from public.rides where id=hold),
    'TEST 1 FAILED: the reservation stays as it was';
  assert not exists(select 1 from public.publication_conflict_details(dept, w, array[d]) x where x.reason='car_overlap'),
    'TEST 1 FAILED: a kept empty reservation under a ride does not block publishing';
  perform pg_temp.answer('{}');
  raise notice 'TEST 1 PASSED: keep - the ride stands over the empty reservation';

  -- 6a) shrinking the ride under it asks nothing
  perform public.edit_ride(pg_temp.ride_edit(ride, jsonb_build_object('ends_at',pg_temp.at(d,'11:30'))), (select version from public.rides where id=ride));
  set constraints all immediate; set constraints all deferred;

  -- 5) naming someone on the reservation under a ride is refused (it would be two real rides on one car)
  begin
    perform public.set_ride_passengers(hold, (select version from public.rides where id=hold),
      jsonb_build_array(jsonb_build_object('person_id',b,'display_name','b','seat_kind','adult')));
    set constraints all immediate;
    assert false, 'TEST 5 FAILED: a person on a reservation under a ride must be refused';
  exception when others then
    get stacked diagnostics msg = message_text;
    assert msg not like 'TEST 5 FAILED%', msg;
  end;
  set constraints all deferred;
  -- the ride goes back to 07:00 (a move away asks nothing); then a new empty reservation over it asks
  perform public.edit_ride(pg_temp.ride_edit(ride, jsonb_build_object('starts_at',pg_temp.at(d,'07:00'),'ends_at',pg_temp.at(d,'08:00'))),
    (select version from public.rides where id=ride));
  set constraints all immediate; set constraints all deferred;
  begin
    perform public.edit_ride(jsonb_build_object('department_id',dept,'week_start',w,'car_id',car,'origin_id',home,'destination_id',home,
      'starts_at',pg_temp.at(d,'06:00'),'ends_at',pg_temp.at(d,'09:00'),'served','[]'::jsonb,'notes','x'));
    assert false, 'TEST 5 FAILED: an empty reservation over a ride must ask';
  exception when others then
    get stacked diagnostics msg = message_text, dtext = pg_exception_detail; det := nullif(dtext, '')::jsonb;
    assert msg = 'reservation_over_rides' and det->'rides'->0->>'ride_id' = ride::text, format('TEST 5 FAILED: %s %s', msg, det);
  end;
  perform pg_temp.answer('{"rides":"keep"}');
  other := public.edit_ride(jsonb_build_object('department_id',dept,'week_start',w,'car_id',car,'origin_id',home,'destination_id',home,
    'starts_at',pg_temp.at(d,'06:00'),'ends_at',pg_temp.at(d,'09:00'),'served','[]'::jsonb,'notes','x'));
  set constraints all immediate; set constraints all deferred;
  assert (select holds_time_only and status<>'cancelled' from public.rides where id=other), 'TEST 5 FAILED: the reservation was made over the ride';
  perform pg_temp.answer('{}');
  raise notice 'TEST 5 PASSED: an empty reservation over a ride asks, then goes ahead; nobody named on one under a ride';

  -- a's second ride, 08:00-09:00 on the next day
  insert into public.requests(department_id,week_start,requester_id,filed_by,origin_id,destination_id,ride_type_id,depart_at,return_at,trip_shape,trip_type,needs_car_at_destination,status)
    values(dept,w,a,a,home,haifa,typ,pg_temp.at(d+1,'08:00'),pg_temp.at(d+1,'09:00'),'round_trip','round_trip',true,'assigned') returning id into q;
  insert into public.rides(department_id,week_start,car_id,starts_at,ends_at,origin_id,destination_id,driver_id,status,created_by,is_pinned,pin_reason)
    values(dept,w,car,pg_temp.at(d+1,'08:00'),pg_temp.at(d+1,'09:00'),home,home,a,'draft',sadran,true,'TEST') returning id into ride2;
  insert into public.ride_requests(ride_id,request_id,role,leg,car_mode) values(ride2,q,'driver','both','keep');
  set constraints all immediate; set constraints all deferred;

  -- 2) a reservation with b on it, 13:00-20:00 on another day; a's ride moved into its middle (15:00-16:00)
  res := public.edit_ride(jsonb_build_object('department_id',dept,'week_start',w,'car_id',car,'origin_id',home,'destination_id',home,
    'starts_at',pg_temp.at(d+1,'13:00'),'ends_at',pg_temp.at(d+1,'20:00'),'served','[]'::jsonb,'notes','b''s'));
  perform public.set_ride_passengers(res, (select version from public.rides where id=res),
    jsonb_build_array(jsonb_build_object('person_id',b,'display_name','b','seat_kind','adult')));
  set constraints all immediate; set constraints all deferred;
  assert not (select holds_time_only from public.rides where id=res), 'TEST 6 FAILED: someone on it - no longer holds time only';
  perform pg_temp.answer(jsonb_build_object(res::text,'keep'));
  begin
    perform public.edit_ride(pg_temp.ride_edit(ride2, jsonb_build_object('starts_at',pg_temp.at(d+1,'15:00'),'ends_at',pg_temp.at(d+1,'16:00'))),
      (select version from public.rides where id=ride2));
    assert false, 'TEST 2 FAILED: keep is refused for a reservation with people';
  exception when others then
    get stacked diagnostics msg = message_text;
    assert msg = 'not_authorized', format('TEST 2 FAILED: %s', msg);
  end;
  perform pg_temp.answer(jsonb_build_object(res::text,'shorten'));
  perform public.edit_ride(pg_temp.ride_edit(ride2, jsonb_build_object('starts_at',pg_temp.at(d+1,'15:00'),'ends_at',pg_temp.at(d+1,'16:00'))),
    (select version from public.rides where id=ride2));
  set constraints all immediate; set constraints all deferred;
  select count(*) into n from public.rides r where r.car_id=car and r.status<>'cancelled' and r.id<>ride2
    and r.starts_at >= pg_temp.at(d+1,'00:00') and r.starts_at < pg_temp.at(d+2,'00:00')
    and exists(select 1 from public.ride_passengers rp where rp.ride_id=r.id and rp.person_id=b);
  assert n = 2, format('TEST 2 FAILED: split into two parts with b on both (%s)', n);
  assert (select ends_at from public.rides where id=res) <= pg_temp.at(d+1,'15:00'), 'TEST 2 FAILED: the first part ends before the ride';
  select body_he into body from public.notifications where recipient_id=b and data->>'variant'='reservation_shortened' and data->>'ride_id'=res::text;
  assert body like '%13:00–%' and body like '%–20:00%' and body like '%(היה 13:00–20:00)%', format('TEST 2 FAILED: the notice %s', body);
  perform pg_temp.answer('{}');
  raise notice 'TEST 2 PASSED: shorten splits around the ride, b told once: %', body;

  -- 3) remove: the second part (from 16:30) - the ride grows into it
  other := (select r.id from public.rides r where r.car_id=car and r.status<>'cancelled' and r.starts_at=pg_temp.at(d+1,'16:30'));
  assert other is not null, 'TEST 3 FAILED: the second part starts after the ride and its turnaround';
  perform pg_temp.answer(jsonb_build_object(other::text,'remove'));
  perform public.edit_ride(pg_temp.ride_edit(ride2, jsonb_build_object('ends_at',pg_temp.at(d+1,'18:00'))), (select version from public.rides where id=ride2));
  set constraints all immediate; set constraints all deferred;
  assert (select status from public.rides where id=other)='cancelled', 'TEST 3 FAILED: removed';
  assert exists(select 1 from public.notifications where recipient_id=b and data->>'variant'='reservation_removed' and data->>'ride_id'=other::text),
    'TEST 3 FAILED: b is told it was cancelled';
  perform pg_temp.answer('{}');
  raise notice 'TEST 3 PASSED: remove cancels it and tells its people';

  -- 4) join: the first part's people ride along
  perform pg_temp.answer(jsonb_build_object(res::text,'join'));
  perform public.edit_ride(pg_temp.ride_edit(ride2, jsonb_build_object('starts_at',pg_temp.at(d+1,'13:00'))), (select version from public.rides where id=ride2));
  set constraints all immediate; set constraints all deferred;
  assert (select status from public.rides where id=res)='cancelled', 'TEST 4 FAILED: the reservation is gone';
  assert exists(select 1 from public.ride_passengers where ride_id=ride2 and person_id=b), 'TEST 4 FAILED: b rides along';
  perform pg_temp.answer('{}');
  raise notice 'TEST 4 PASSED: join - its people ride along';
  set constraints all immediate;
end $$;
-- 7) a multi-day ride placed by hand over an empty reservation in its middle asks, then stands over it
do $$
declare
  dept uuid:='00000000-0000-0000-0000-000000000001'; sadran uuid:='00000000-0000-0000-0000-000000000102';
  a uuid:='00000000-0000-0000-0000-000000000103'; home uuid:='00000000-0000-0000-0000-000000000010';
  dest uuid:='00000000-0000-0000-0000-000000000011'; typ uuid:='00000000-0000-0000-0000-000000000021';
  car uuid:='00000000-0000-0000-0000-000000000040'; w date:=public.current_week_start()+924;
  res jsonb; sid uuid; hold uuid; msg text;
begin
  insert into public.weeks(department_id,week_start,phase,open_at,close_at,publish_at)
    values(dept,w,'open',now()-interval '1 day',now()+interval '1 day',now()+interval '2 days');
  perform set_config('request.jwt.claims',jsonb_build_object('sub',sadran,'role','authenticated')::text,true);
  hold := public.edit_ride(jsonb_build_object('department_id',dept,'week_start',w,'car_id',car,'origin_id',home,'destination_id',home,
    'starts_at',pg_temp.at(w+2,'10:00'),'ends_at',pg_temp.at(w+2,'12:00'),'served','[]'::jsonb,'notes','x'));
  perform set_config('request.jwt.claims',jsonb_build_object('sub',a,'role','authenticated')::text,true);
  res := public.submit_series_request(jsonb_build_object('department_id',dept,'week_start',w,'destination_id',dest,'ride_type_id',typ,
    'trip_shape','round_trip','adults',1,'depart_at',pg_temp.at(w+1,'09:00'),'return_at',pg_temp.at(w+3,'17:00')));
  sid := (res->>'series_id')::uuid;
  perform set_config('request.jwt.claims',jsonb_build_object('sub',sadran,'role','authenticated')::text,true);
  begin
    perform public.place_series_on_car(sid, car);
    assert false, 'TEST 7 FAILED: must ask';
  exception when others then
    get stacked diagnostics msg = message_text;
    assert msg = 'ride_over_reservation', format('TEST 7 FAILED: %s', msg);
  end;
  perform pg_temp.answer(jsonb_build_object(hold::text,'keep'));
  perform public.place_series_on_car(sid, car);
  set constraints all immediate; set constraints all deferred;
  assert (select count(*) from public.rides where series_id=sid and status<>'cancelled' and car_id=car) = 3, 'TEST 7 FAILED: three days on the car';
  assert (select status<>'cancelled' from public.rides where id=hold), 'TEST 7 FAILED: the reservation stays';
  perform pg_temp.answer('{}');
  raise notice 'TEST 7 PASSED: a multi-day ride over an empty reservation asks, then stands over it';
  set constraints all immediate;
end $$;
-- 8) a טיפול over a booked ride asks first, naming the ride; confirmed, it is added and the ride is flagged
do $$
declare
  dept uuid:='00000000-0000-0000-0000-000000000001'; sadran uuid:='00000000-0000-0000-0000-000000000102';
  a uuid:='00000000-0000-0000-0000-000000000103'; home uuid:='00000000-0000-0000-0000-000000000010';
  dest uuid:='00000000-0000-0000-0000-000000000011'; typ uuid:='00000000-0000-0000-0000-000000000021';
  car uuid:='00000000-0000-0000-0000-000000000040'; w date:=public.current_week_start()+931; d date; q uuid; ride uuid;
  msg text; dtext text; det jsonb;
begin
  d := w + 1;
  insert into public.weeks(department_id,week_start,phase,open_at,close_at,publish_at)
    values(dept,w,'open',now()-interval '1 day',now()+interval '1 day',now()+interval '2 days');
  perform set_config('request.jwt.claims',jsonb_build_object('sub',sadran,'role','authenticated')::text,true);
  insert into public.requests(department_id,week_start,requester_id,filed_by,origin_id,destination_id,ride_type_id,depart_at,return_at,trip_shape,trip_type,needs_car_at_destination,status)
    values(dept,w,a,a,home,dest,typ,pg_temp.at(d,'09:00'),pg_temp.at(d,'12:00'),'round_trip','round_trip',true,'assigned') returning id into q;
  insert into public.rides(department_id,week_start,car_id,starts_at,ends_at,origin_id,destination_id,driver_id,status,created_by,is_pinned,pin_reason)
    values(dept,w,car,pg_temp.at(d,'09:00'),pg_temp.at(d,'12:00'),home,home,a,'draft',sadran,true,'TEST') returning id into ride;
  insert into public.ride_requests(ride_id,request_id,role,leg,car_mode) values(ride,q,'driver','both','keep');
  set constraints all immediate; set constraints all deferred;
  begin
    perform public.create_car_maintenance(car, pg_temp.at(d,'10:00'), pg_temp.at(d,'11:00'), 'service');
    assert false, 'TEST 8 FAILED: must ask';
  exception when others then
    get stacked diagnostics msg = message_text, dtext = pg_exception_detail; det := nullif(dtext, '')::jsonb;
    assert msg = 'maintenance_over_rides' and det->'rides'->0->>'ride_id' = ride::text, format('TEST 8 FAILED: %s %s', msg, det);
  end;
  perform set_config('request.headers', '{"x-confirm-overlap":"1"}', true);
  perform public.create_car_maintenance(car, pg_temp.at(d,'10:00'), pg_temp.at(d,'11:00'), 'service');
  perform set_config('request.headers', '{}', true);
  assert exists(select 1 from public.car_maintenance_blocks where car_id=car and starts_at=pg_temp.at(d,'10:00')), 'TEST 8 FAILED: added';
  raise notice 'TEST 8 PASSED: a טיפול over a ride asks, then is added';
  set constraints all immediate;
end $$;
-- 9) a member's own edit (submit_request, published day) into a reservation on the ride's car asks the one question
do $$
declare
  dept uuid:='00000000-0000-0000-0000-000000000001'; sadran uuid:='00000000-0000-0000-0000-000000000102';
  a uuid:='00000000-0000-0000-0000-000000000103'; home uuid:='00000000-0000-0000-0000-000000000010';
  dest uuid:='00000000-0000-0000-0000-000000000011'; typ uuid:='00000000-0000-0000-0000-000000000021';
  car uuid:='00000000-0000-0000-0000-000000000040'; w date:=public.current_week_start()+938; d date; q uuid; ride uuid; hold uuid;
  pub uuid; base jsonb; res jsonb; msg text; dtext text; det jsonb;
begin
  d := w + 1;
  insert into public.weeks(department_id,week_start,phase,open_at,close_at,publish_at)
    values(dept,w,'solving',now()-interval '9 days',now()-interval '8 days',now()-interval '7 days');
  insert into public.siddur_versions(department_id,week_start,snapshot,published_by) values(dept,w,'{}',sadran) returning id into pub;
  perform set_config('app.in_publish','on',true);
  update public.weeks set phase='published',published_version_id=pub,published_days=array[w,w+1,w+2,w+3,w+4,w+5,w+6] where department_id=dept and week_start=w;
  perform set_config('app.in_publish','off',true);
  insert into public.requests(department_id,week_start,requester_id,filed_by,origin_id,destination_id,ride_type_id,depart_at,return_at,trip_shape,trip_type,needs_car_at_destination,status)
    values(dept,w,a,a,home,dest,typ,pg_temp.at(d,'10:00'),pg_temp.at(d,'12:00'),'round_trip','round_trip',true,'assigned') returning id into q;
  insert into public.rides(department_id,week_start,car_id,starts_at,ends_at,origin_id,destination_id,driver_id,status,created_by)
    values(dept,w,car,pg_temp.at(d,'10:00'),pg_temp.at(d,'12:00'),home,home,a,'confirmed',a) returning id into ride;
  insert into public.ride_requests(ride_id,request_id,role,leg,car_mode) values(ride,q,'driver','both','keep');
  insert into public.rides(department_id,week_start,car_id,starts_at,ends_at,origin_id,destination_id,status,created_by,notes)
    values(dept,w,car,pg_temp.at(d,'13:00'),pg_temp.at(d,'16:00'),home,home,'confirmed',sadran,'ציוד') returning id into hold;
  set constraints all immediate; set constraints all deferred;
  base := jsonb_build_object('department_id',dept,'week_start',w,'destination_id',dest,'ride_type_id',typ,'origin_id',home,
    'trip_type','round_trip','adults',1,'request_id',q,'depart_at',pg_temp.at(d,'10:00'),'return_at',pg_temp.at(d,'14:00'),
    'short_turnaround_ask',true,'short_turnaround_before_ask',true,'car_change_ask',true);

  perform set_config('request.jwt.claims',jsonb_build_object('sub',a,'role','authenticated')::text,true);
  begin
    res := public.submit_request(base || jsonb_build_object('expected_version',(select version from public.requests where id=q)));
    assert false, format('TEST 9 FAILED: must ask, got %s', res);
  exception when others then
    get stacked diagnostics msg = message_text, dtext = pg_exception_detail; det := nullif(dtext, '')::jsonb;
    assert msg = 'ride_over_reservation' and det->>'reservation_id' = hold::text, format('TEST 9 FAILED: %s %s', msg, det);
  end;
  assert (select return_at from public.requests where id=q) = pg_temp.at(d,'12:00'), 'TEST 9 FAILED: nothing changed before the answer';

  perform pg_temp.answer(jsonb_build_object(hold::text, 'remove'));
  res := public.submit_request(base || jsonb_build_object('expected_version',(select version from public.requests where id=q)));
  perform set_config('request.headers', '{}', true);
  set constraints all immediate; set constraints all deferred;
  assert coalesce(res->>'edit_refused','') = '' and coalesce(res->>'needs_confirmation','') = '', format('TEST 9 FAILED: saved, got %s', res);
  assert (select return_at from public.requests where id=q) = pg_temp.at(d,'14:00'), 'TEST 9 FAILED: the new hours are saved';
  assert (select status from public.rides where id=hold) = 'cancelled', 'TEST 9 FAILED: the reservation is removed';
  assert (select r.car_id from public.ride_requests rr join public.rides r on r.id=rr.ride_id
          where rr.request_id=q and r.status<>'cancelled') = car, 'TEST 9 FAILED: the ride stays on its car';
  raise notice 'TEST 9 PASSED: a member''s edit into a reservation asks; remove keeps the car';
  set constraints all immediate;
end $$;
rollback;
