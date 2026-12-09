-- REQ item 290 (owner 2026-12-09): the weekly place/travel refresh after the request window closes —
-- typed places linked (placed requests too), week_travel_todo (the week's consecutive list-place pairs with no stored
-- drive), store_week_travel (coordinates, home presets, stored pairs; idempotent), refresh_week_travel (once per close,
-- again after a reopen + close; calls the destination-route function). Transactional; safe against a seeded db.
begin;
do $$
declare
  dept uuid:='00000000-0000-0000-0000-000000000001';
  member uuid:='00000000-0000-0000-0000-000000000103';
  home uuid:='00000000-0000-0000-0000-000000000010';
  binyamina uuid:='00000000-0000-0000-0000-000000000012';
  zichron uuid:='00000000-0000-0000-0000-000000000013';
  pardes uuid:='00000000-0000-0000-0000-000000000017';
  typ uuid:='00000000-0000-0000-0000-000000000021';
  car uuid:='00000000-0000-0000-0000-000000000040';
  w date:=public.current_week_start()+1386;
  dt timestamptz; q_rt uuid; q_ow uuid; q_un uuid; rd uuid; station uuid; nowhere uuid; todo jsonb; res jsonb; n int;
  pairs text[];
begin
  dt:=((w+2)+time '07:00') at time zone 'Asia/Jerusalem';
  insert into public.weeks(department_id,week_start,phase,open_at,close_at,publish_at)
  values(dept,w,'solving',now()-interval '5 days',now()-interval '1 hour',now()+interval '1 day');

  -- two list places without coordinates or a home preset
  insert into public.destinations(department_id,name,is_approved) values(dept,'תחנת בדיקה',true) returning id into station;
  insert into public.destinations(department_id,name,is_approved) values(dept,'מקום בלי מפה',true) returning id into nowhere;

  -- a placed round trip home → pardes, typed destination later; a placed one-way; an unplaced one-way
  insert into public.requests(department_id,week_start,requester_id,filed_by,origin_id,destination_id,ride_type_id,depart_at,return_at,trip_shape,status)
    values(dept,w,member,member,home,pardes,typ,dt,dt+interval '3 hours','round_trip','assigned') returning id into q_rt;
  insert into public.rides(department_id,week_start,car_id,starts_at,ends_at,origin_id,destination_id,driver_id,status,created_by)
    values(dept,w,car,dt,dt+interval '3 hours',home,home,member,'confirmed',member) returning id into rd;
  insert into public.ride_requests(ride_id,request_id,role,leg,car_mode) values(rd,q_rt,'driver','both','keep');
  insert into public.requests(department_id,week_start,requester_id,filed_by,origin_id,destination_id,ride_type_id,depart_at,trip_shape,trip_type,one_way_car_mode,status)
    values(dept,w,member,member,binyamina,zichron,typ,dt+interval '5 hours','one_way_to','one_way','relay','assigned') returning id into q_ow;
  insert into public.requests(department_id,week_start,requester_id,filed_by,origin_id,destination_id,ride_type_id,depart_at,trip_shape,trip_type,one_way_car_mode,status)
    values(dept,w,member,member,zichron,nowhere,typ,dt+interval '8 hours','one_way_to','one_way','relay','waitlisted') returning id into q_un;
  set constraints all immediate;

  -- (1) a list place added after a placed request's stop was typed links that stop (it used to skip placed requests)
  insert into public.request_stops(request_id,department_id,leg,"position",place_text) values(q_rt,dept,'out',1,'רכבת בדיקה');
  insert into public.destinations(department_id,name,is_approved) values(dept,'רכבת בדיקה',true);
  assert (select place_id from public.request_stops where request_id=q_rt and leg='out')
       = (select id from public.destinations where department_id=dept and name='רכבת בדיקה'),
    'a placed request''s typed stop was not linked when the place was added';

  -- (2) the weekly sweep links what the triggers missed: a placed round trip's typed destination and a typed stop;
  -- never a placed one-way's destination (where the car ends)
  set local session_replication_role = replica;
  update public.requests set destination_id=null, destination_text='תחנת  בדיקה' where id=q_rt;
  update public.requests set destination_id=null, destination_text='תחנת בדיקה' where id=q_ow;
  insert into public.request_stops(request_id,department_id,leg,"position",place_text) values(q_rt,dept,'return',1,'תחנת בדיקה');
  set local session_replication_role = origin;
  n:=public.refresh_week_travel(now());
  assert n>=1, 'no week refreshed';
  assert (select travel_refreshed_at from public.weeks where department_id=dept and week_start=w) is not null, 'week not marked';
  assert (select destination_id from public.requests where id=q_rt)=station
     and (select destination_text from public.requests where id=q_rt) is null, 'placed round trip destination not linked';
  assert (select place_id from public.request_stops where request_id=q_rt and leg='return')=station, 'typed stop not linked';
  assert (select destination_id from public.requests where id=q_ow) is null, 'a placed one-way''s destination was linked';
  -- once per close: a second tick does nothing for this week
  update public.weeks set travel_refreshed_at=now()-interval '1 minute' where department_id=dept and week_start=w;
  perform public.refresh_week_travel(now());
  assert (select travel_refreshed_at from public.weeks where department_id=dept and week_start=w)=now()-interval '1 minute',
    'refreshed twice for one close';
  -- reopened and closed again later: refreshed again
  update public.weeks set close_at=now()-interval '10 seconds' where department_id=dept and week_start=w;
  perform public.refresh_week_travel(now());
  assert (select travel_refreshed_at from public.weeks where department_id=dept and week_start=w)=now(), 'not refreshed after a new close';
  -- a window that closed long ago is not picked up
  update public.weeks set close_at=now()-interval '3 days', travel_refreshed_at=null where department_id=dept and week_start=w;
  perform public.refresh_week_travel(now());
  assert (select travel_refreshed_at from public.weeks where department_id=dept and week_start=w) is null, 'an old close was refreshed';
  update public.weeks set close_at=now()-interval '1 hour' where department_id=dept and week_start=w;

  -- (3) what to ask: consecutive list places of the week's legs, typed hops skipped, home ↔ a preset place skipped
  todo:=public.week_travel_todo(dept,w);
  select array_agg((p->'from'->>'name')||'|'||(p->'to'->>'name') order by 1) into pairs from jsonb_array_elements(todo->'pairs') p;
  assert (todo->'home'->>'id')::uuid=home, format('home: %s',todo->'home');
  -- out: home → רכבת בדיקה → station; return: station → station (the stop, same place) → home; the placed one-way
  -- binyamina → typed (skipped); zichron → nowhere. Neither new place has a home preset, so home ↔ them is asked.
  assert jsonb_array_length(todo->'pairs')=4, format('pairs: %s',pairs);
  assert exists(select 1 from jsonb_array_elements(todo->'pairs') p
                where (p->'from'->>'id')::uuid in (zichron,nowhere) and (p->'to'->>'id')::uuid in (zichron,nowhere)), 'zichron–nowhere missing';
  assert not exists(select 1 from jsonb_array_elements(todo->'pairs') p
                where (p->'from'->>'id')::uuid=binyamina or (p->'to'->>'id')::uuid=binyamina), 'a typed hop was asked';
  assert not exists(select 1 from jsonb_array_elements(todo->'pairs') p where p->'from'->>'id'=p->'to'->>'id'), 'a place paired with itself';
  assert exists(select 1 from jsonb_array_elements(todo->'locate') l where (l->>'id')::uuid=station)
     and exists(select 1 from jsonb_array_elements(todo->'locate') l where (l->>'id')::uuid=nowhere), format('locate: %s',todo->'locate');
  assert not exists(select 1 from jsonb_array_elements(todo->'locate') l where (l->>'id')::uuid=binyamina), 'a located place asked again';
  assert jsonb_array_length(public.week_travel_todo(dept,w,2)->'pairs')=2, 'limit ignored';

  -- (4) storing Google's answers: coordinates, home presets, pairs; a second call changes nothing
  res:=public.store_week_travel(dept,
    jsonb_build_array(jsonb_build_object('id',station,'lat',32.4,'lng',34.9), jsonb_build_object('id',binyamina,'lat',1,'lng',1)),
    jsonb_build_array(
      jsonb_build_object('from_id',zichron,'to_id',binyamina,'distance_km',9.4,'travel_minutes',11),
      jsonb_build_object('from_id',binyamina,'to_id',zichron,'distance_km',9.9,'travel_minutes',12),
      jsonb_build_object('from_id',station,'to_id',home,'distance_km',30,'travel_minutes',25),
      jsonb_build_object('from_id',home,'to_id',pardes,'distance_km',99,'travel_minutes',99)));
  assert res=jsonb_build_object('located',1,'presets',1,'routes',1), format('stored: %s',res);
  assert (select lat from public.destinations where id=binyamina)=32.519500, 'a located place was moved';
  assert (select travel_minutes from public.destinations where id=pardes)=8, 'an existing home preset was overwritten';
  assert (select travel_minutes from public.destinations where id=station)=25, 'home preset not filled';
  assert (select travel_minutes from public.place_travel(binyamina,zichron))=11
     and (select source from public.place_travel(zichron,binyamina))='route', 'stored drive not used';
  res:=public.store_week_travel(dept,'[]',jsonb_build_array(jsonb_build_object('from_id',binyamina,'to_id',zichron,'distance_km',1,'travel_minutes',1)));
  assert res=jsonb_build_object('located',0,'presets',0,'routes',0), format('second store: %s',res);
  -- another department's place is never stored
  res:=public.store_week_travel(dept,'[]',jsonb_build_array(jsonb_build_object('from_id',binyamina,'to_id',gen_random_uuid(),'distance_km',1,'travel_minutes',1)));
  assert (res->>'routes')::int=0, 'a pair outside the department was stored';
  -- the stored pairs are no longer asked
  todo:=public.week_travel_todo(dept,w);
  assert jsonb_array_length(todo->'pairs')=3, format('pairs after store: %s',todo->'pairs');
  assert not exists(select 1 from jsonb_array_elements(todo->'locate') l where (l->>'id')::uuid=station), 'located place asked again';

  -- (5) the edge function is called when its address is known (derived from on_ride_cancelled_url)
  insert into public.app_settings(key,value) values('on_ride_cancelled_url',jsonb_build_object('value','http://fn.invalid/functions/v1/on-ride-cancelled'))
    on conflict (key) do update set value=excluded.value;
  update public.weeks set travel_refreshed_at=null where department_id=dept and week_start=w;
  perform public.refresh_week_travel(now());
  assert exists(select 1 from net.http_request_queue where url='http://fn.invalid/functions/v1/destination-route'
                and convert_from(body,'utf8')::jsonb @> jsonb_build_object('mode','refresh_week','week_start',w)),
    'destination-route not called';

  -- (6) the browser has no way in
  assert not has_function_privilege('authenticated','public.week_travel_todo(uuid,date,integer)','execute'), 'todo is browser-callable';
  assert not has_function_privilege('authenticated','public.store_week_travel(uuid,jsonb,jsonb)','execute'), 'store is browser-callable';
  assert not has_function_privilege('authenticated','public.refresh_week_travel(timestamptz)','execute'), 'refresh is browser-callable';
  raise notice 'weekly_travel_refresh: ok';
end $$;
rollback;
