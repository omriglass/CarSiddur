-- QA run 27 (2026-12-20; owner chose B1-B5, B7): who is told what when a ride with stops changes.
--  B1  a Sadran's edit that releases a booked request and places it again: nobody still on it hears "cancelled",
--      the requester gets one "updated your request" notice, the riders hear the change; from the board nothing
--      "cancelled" is left waiting to be sent.
--  B2  a stop on a day that is not published yet tells no member.
--  B3  each person's times before and after a stop are on the same (rush-hour) clock.
--  B5  a rider whose get-off place changed is told the new place and the old one.
--  B7  people joining at a stop on the way back are not news to a rider of the way there only.
-- Transactional; safe against a seeded db.
begin;
do $$
declare
  dept uuid:='00000000-0000-0000-0000-000000000001';
  sadran uuid:='00000000-0000-0000-0000-000000000102';
  driver_m uuid:='00000000-0000-0000-0000-000000000103';
  rider_m uuid:='00000000-0000-0000-0000-000000000104';
  rider2 uuid:='00000000-0000-0000-0000-000000000101';
  home uuid:='00000000-0000-0000-0000-000000000010';
  binyamina uuid:='00000000-0000-0000-0000-000000000012';
  zichron uuid:='00000000-0000-0000-0000-000000000013';
  pardes uuid:='00000000-0000-0000-0000-000000000017';
  typ uuid:='00000000-0000-0000-0000-000000000021';
  car uuid:='00000000-0000-0000-0000-000000000040';
  w date:=public.current_week_start()+1386;
  dt timestamptz; q uuid; rd uuid; nr uuid; res jsonb; prev jsonb; ver int; n int; body text; pv uuid;
  bname text; pname text; zname text; t_before jsonb; t_rush jsonb; id_r text; qq public.requests%rowtype;
begin
  dt:=((w+2)+time '07:00') at time zone 'Asia/Jerusalem';
  select name into bname from public.destinations where id=binyamina;
  select name into pname from public.destinations where id=pardes;
  select name into zname from public.destinations where id=zichron;
  insert into public.weeks(department_id,week_start,phase,open_at,close_at,publish_at)
  values(dept,w,'solving',now()-interval '3 days',now()-interval '2 days',now()-interval '1 day');
  insert into public.siddur_versions(department_id,week_start,snapshot,published_by) values(dept,w,'{}',sadran) returning id into pv;
  perform set_config('app.in_publish','on',true);
  update public.weeks set published_days=array[w+2],phase='published',published_version_id=pv where department_id=dept and week_start=w;
  perform set_config('app.in_publish','off',true);
  update public.department_settings set detour_limit_minutes=600, rush_morning_start='06:00', rush_morning_end='10:00',
    rush_morning_percent=50 where department_id=dept;
  insert into public.requests(department_id,week_start,requester_id,filed_by,origin_id,destination_id,ride_type_id,depart_at,return_at,trip_shape,status)
    values(dept,w,driver_m,driver_m,home,pardes,typ,dt,dt+interval '4 hours','round_trip','assigned') returning id into q;
  insert into public.rides(department_id,week_start,car_id,starts_at,ends_at,origin_id,destination_id,driver_id,status,created_by)
    values(dept,w,car,dt,dt+interval '4 hours',home,home,driver_m,'confirmed',sadran) returning id into rd;
  insert into public.ride_requests(ride_id,request_id,role,leg,car_mode) values(rd,q,'driver','both','keep');
  set constraints all immediate;
  perform set_config('request.jwt.claims',jsonb_build_object('sub',sadran,'role','authenticated')::text,true);

  -- (B3) a direct rush-hour ride: each person's times are the rush-hour ones, as they will be once a stop is added
  t_before:=public._ride_person_times(rd);
  select e into t_rush from jsonb_array_elements(public._ride_route_rush(rd)) e where e->>'leg'='out' order by (e->>'position')::int desc limit 1;
  assert (t_before->driver_m::text->'out'->>'at')::timestamptz=(t_rush->>'eta')::timestamptz, format('free-flow before: %s vs %s',t_before,t_rush);
  assert (t_rush->>'eta')::timestamptz > (select (e->>'eta')::timestamptz from jsonb_array_elements(public._ride_route_shown(rd)) e
                                          where e->>'leg'='out' order by (e->>'position')::int desc limit 1), 'the rush hour did not count';

  -- a stop at בנימינה on the way there: a member gets off there on the way there only
  select version into ver from public.rides where id=rd;
  perform public.add_ride_stop(rd,ver,'out',0,binyamina,null,'earlier','{long_detour}',
    jsonb_build_array(jsonb_build_object('person_id',rider_m,'display_name','member','seat_kind','adult','leg','out','alight_place_id',binyamina)));
  set constraints all immediate;
  -- (B3) the driver's arrival moved by the stop only (both times on the rush clock), not by the rush hour itself
  select body_he into body from public.notifications where created_at=now() and event='ride_edited' and recipient_id=driver_m;
  assert body like '%'||public._hhmm((t_before->driver_m::text->'out'->>'at')::timestamptz)||'%', format('driver before-time: %s / %s',body,t_before);
  delete from public.notifications where created_at=now();

  -- (B7) a stop on the way back with someone joining there: the way-there-only member is not told
  select version into ver from public.rides where id=rd;
  perform public.add_ride_stop(rd,ver,'return',0,zichron,null,'earlier','{long_detour}',
    jsonb_build_array(jsonb_build_object('person_id',rider2,'display_name','back','seat_kind','adult','leg','return','board_place_id',zichron)));
  set constraints all immediate;
  assert not exists(select 1 from public.notifications where created_at=now() and event='ride_edited' and recipient_id=rider_m),
    'the way-there rider was told about the way back';
  assert exists(select 1 from public.notifications where created_at=now() and event='ride_edited' and recipient_id=driver_m), 'the driver was not told';
  delete from public.notifications where created_at=now();

  -- (B5) the stop at בנימינה removed, the member kept: rides on to פרדס חנה - told the new place and the old one
  prev:=public.ride_stop_remove_preview(rd,'out',binyamina,null);
  select version into ver from public.rides where id=rd;
  perform public.remove_ride_stop(rd,ver,'out',binyamina,null,'{}');
  set constraints all immediate;
  select body_he into body from public.notifications where created_at=now() and event='ride_edited' and recipient_id=rider_m;
  assert body like '%ירידה ב'||pname||' ~%(במקום ב'||bname||' ~%)%', format('kept rider: %s',body);
  assert body not like '%הגעה ל'||pname||'%', format('time at one place against another: %s',body);
  delete from public.notifications where created_at=now();

  -- (B1) the Sadran changes the destination (not the form): the request is placed again on a new ride
  insert into public.ride_passengers(ride_id,department_id,week_start,person_id,display_name,seat_kind,leg,added_by)
    select rd,dept,w,rider_m,'member','adult','both',sadran
    where not exists(select 1 from public.ride_passengers where ride_id=rd and person_id=rider_m);
  delete from public.ride_passengers where ride_id=rd and person_id=rider2;
  delete from public.request_stops where request_id=q;
  set constraints all immediate;
  delete from public.notifications where created_at=now();
  select * into qq from public.requests where id=q;
  res:=public.submit_request(jsonb_build_object('request_id',q,'expected_version',qq.version,'department_id',dept,'week_start',w,
    'ride_type_id',typ,'trip_type',qq.trip_type,'origin_id',home,'destination_id',zichron,'depart_at',qq.depart_at,'return_at',qq.return_at,
    'adults',coalesce(qq.adults,1),'child_seats',0,'boosters',0,'stops','[]'::jsonb));
  set constraints all immediate;
  assert res->>'status'='assigned', format('not placed again: %s',res);
  select rr.ride_id into nr from public.ride_requests rr join public.rides x on x.id=rr.ride_id where rr.request_id=q and x.status<>'cancelled';
  assert nr is not null and exists(select 1 from public.ride_passengers where ride_id=nr and person_id=rider_m), 'the rider did not move along';
  assert not exists(select 1 from public.notifications where created_at=now() and event='outcome_changed' and data->>'variant'='ride_cancelled'
                    and recipient_id in (driver_m,rider_m)), 'someone still on it was told it was cancelled';
  select count(*) into n from public.notifications where created_at=now() and recipient_id=driver_m;
  assert n=1, format('requester got %s: %s',n,(select string_agg(event||'/'||coalesce(data->>'variant',''),',') from public.notifications where created_at=now() and recipient_id=driver_m));
  select body_he into body from public.notifications where created_at=now() and recipient_id=driver_m and event='request_changed';
  assert body is not null and body not like '%{{%', format('requester notice: %s',body);
  assert exists(select 1 from public.notifications where created_at=now() and event='ride_edited' and recipient_id=rider_m), 'the rider was not told';

  -- (B1, board) the same edit from the board: nothing "cancelled" waits to be sent to anyone still on it
  perform set_config('request.headers','{"x-app-surface":"board"}',true);
  delete from public.notifications where created_at=now();
  select * into qq from public.requests where id=q;
  res:=public.submit_request(jsonb_build_object('request_id',q,'expected_version',qq.version,'department_id',dept,'week_start',w,
    'ride_type_id',typ,'trip_type',qq.trip_type,'origin_id',home,'destination_id',pardes,'depart_at',qq.depart_at,'return_at',qq.return_at,
    'adults',coalesce(qq.adults,1),'child_seats',0,'boosters',0,'stops','[]'::jsonb));
  set constraints all immediate;
  assert res->>'status'='assigned', format('not placed again from the board: %s',res);
  assert not exists(select 1 from public.held_notices where updated_at=now() and event='outcome_changed' and data->>'variant'='ride_cancelled'
                    and recipient_id in (driver_m,rider_m)), 'a "cancelled" notice is waiting for someone still on it';
  perform set_config('request.headers','',true);

  -- (B2) a day that is not published: a stop tells no member
  update public.weeks set published_days='{}' where department_id=dept and week_start=w;
  select rr.ride_id into nr from public.ride_requests rr join public.rides x on x.id=rr.ride_id where rr.request_id=q and x.status<>'cancelled';
  delete from public.notifications where created_at=now();
  select version into ver from public.rides where id=nr;
  perform public.add_ride_stop(nr,ver,'out',0,binyamina,null,'earlier','{long_detour}');
  set constraints all immediate;
  assert not exists(select 1 from public.notifications where created_at=now() and event='ride_edited' and recipient_id in (driver_m,rider_m)),
    'a member was told about a stop on a day not published';
end $$;
rollback;
