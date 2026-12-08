-- REQ item 289 (owner 2026-12-08): a new stop along the way - ride_stop_options (every gap tried for real, nothing
-- kept) and add_ride_stop (the stop on the ride's main trip; the ride's hours never move and a stop is never refused
-- for them - owner 2026-12-08 - the people
-- added there, one notice to each person whose own hours moved and to the driver). Transactional; safe against a seeded db.
begin;
do $$
declare
  dept uuid:='00000000-0000-0000-0000-000000000001';
  sadran uuid:='00000000-0000-0000-0000-000000000102';
  driver_m uuid:='00000000-0000-0000-0000-000000000103';
  rider_m uuid:='00000000-0000-0000-0000-000000000104';
  home uuid:='00000000-0000-0000-0000-000000000010';
  binyamina uuid:='00000000-0000-0000-0000-000000000012';
  zichron uuid:='00000000-0000-0000-0000-000000000013';
  pardes uuid:='00000000-0000-0000-0000-000000000017';
  typ uuid:='00000000-0000-0000-0000-000000000021';
  car uuid:='00000000-0000-0000-0000-000000000040';
  w date:=public.current_week_start()+1379;
  dt timestamptz; q uuid; rd uuid; opts jsonb; o jsonb; res jsonb; r public.rides%rowtype; ver int; n int;
  route text; pv uuid;
begin
  dt:=((w+2)+time '13:00') at time zone 'Asia/Jerusalem';
  insert into public.weeks(department_id,week_start,phase,open_at,close_at,publish_at)
  values(dept,w,'solving',now()-interval '3 days',now()-interval '2 days',now()-interval '1 day');
  insert into public.siddur_versions(department_id,week_start,snapshot,published_by) values(dept,w,'{}',sadran) returning id into pv;
  perform set_config('app.in_publish','on',true);
  update public.weeks set published_days=array[w+2],phase='published',published_version_id=pv where department_id=dept and week_start=w;
  perform set_config('app.in_publish','off',true);
  update public.department_settings set detour_limit_minutes=60 where department_id=dept;
  insert into public.requests(department_id,week_start,requester_id,filed_by,origin_id,destination_id,ride_type_id,depart_at,return_at,trip_shape,status)
    values(dept,w,driver_m,driver_m,home,pardes,typ,dt,dt+interval '2 hours','round_trip','assigned') returning id into q;
  insert into public.rides(department_id,week_start,car_id,starts_at,ends_at,origin_id,destination_id,driver_id,status,created_by)
    values(dept,w,car,dt,dt+interval '2 hours',home,home,driver_m,'confirmed',sadran) returning id into rd;
  insert into public.ride_requests(ride_id,request_id,role,leg,car_mode) values(rd,q,'driver','both','keep');
  insert into public.ride_passengers(ride_id,department_id,week_start,person_id,display_name,seat_kind,added_by,leg)
    values(rd,dept,w,rider_m,'rider','adult',driver_m,'both');
  set constraints all immediate;
  delete from public.notifications where created_at=now();

  perform set_config('request.jwt.claims',jsonb_build_object('sub',sadran,'role','authenticated')::text,true);

  -- (1) the gaps of the way there: one (no stops yet), tried for real - the ride's hours stay
  opts:=public.ride_stop_options(rd,'out',binyamina,null,'earlier');
  assert jsonb_array_length(opts->'options')=1 and (opts->>'shortest')::int=0, format('options: %s',opts);
  o:=opts->'options'->0;
  assert (o->>'ok')::boolean and o->>'from_name' is not null and o->>'to_name' is not null, format('gap: %s',o);
  assert (o->>'added_minutes')::int>0, format('no added driving: %s',o);
  assert (o->>'new_starts_at')::timestamptz=dt and (o->>'new_ends_at')::timestamptz=dt+interval '2 hours', format('window moved: %s',o);
  -- QA26 S1: the rider going the whole way arrives later, so the driver and the rider are told
  assert jsonb_array_length(o->'notify')=2, format('driver and whole-way rider are told: %s',o);
  -- nothing kept
  assert not exists(select 1 from public.request_stops where request_id=q), 'options left a stop behind';
  assert (select starts_at from public.rides where id=rd)=dt, 'options moved the ride';

  -- (2) the old timing argument changes nothing
  o:=public.ride_stop_options(rd,'out',binyamina,null,'later')->'options'->0;
  assert (o->>'ok')::boolean and (o->>'new_starts_at')::timestamptz=dt and (o->>'new_ends_at')::timestamptz=dt+interval '2 hours', format('later: %s',o);

  -- (3) a place already on the way is picked from the route instead
  begin
    perform public.ride_stop_options(rd,'out',pardes,null,'earlier');
    raise exception 'a place on the route was offered as a new stop';
  exception when raise_exception then if sqlerrm<>'ride_stop_on_route' then raise; end if; end;

  -- (4) a long detour is asked about: refused without the answer, added with it
  update public.department_settings set detour_limit_minutes=1 where department_id=dept;
  select version into ver from public.rides where id=rd;
  begin
    perform public.add_ride_stop(rd,ver,'out',0,binyamina,null,'earlier');
    raise exception 'a long detour was added without asking';
  exception when raise_exception then if sqlerrm<>'ride_stop_detour' then raise; end if; end;
  res:=public.add_ride_stop(rd,ver,'out',0,binyamina,null,'earlier','{long_detour}',
    jsonb_build_array(jsonb_build_object('display_name','guest off','seat_kind','adult','leg','out','alight_place_id',binyamina)));
  set constraints all immediate;
  select * into r from public.rides where id=rd;
  assert r.version>ver and (res->>'version')::int=r.version, format('version not moved: %s',res);
  assert r.starts_at=dt and r.ends_at=dt+interval '2 hours', format('hours moved: %s-%s',r.starts_at,r.ends_at);
  assert exists(select 1 from public.request_stops where request_id=q and leg='out' and "position"=1 and place_id=binyamina), 'stop not on the trip';
  select string_agg(coalesce(d.name,x.place_text), '>' order by x."position") into route
    from public._ride_route(rd) x left join public.destinations d on d.id=x.place_id where x.leg='out';
  assert route=(select string_agg(name,'>' order by k) from (values (1,(select name from public.destinations where id=home)),
    (2,(select name from public.destinations where id=binyamina)),(3,(select name from public.destinations where id=pardes))) v(k,name)), format('route %s',route);
  assert exists(select 1 from public.ride_passengers where ride_id=rd and display_name='guest off' and alight_place_id=binyamina and leg='out'),
    'the person getting off there was not added';

  -- (5) QA26 B5: one notice each - the driver and the whole-way rider (someone joined, they arrive later); no
  -- separate "joined" notice; never the one adding
  select count(*) into n from public.notifications where created_at=now() and event='ride_edited' and recipient_id=rider_m;
  assert n=1, format('rider got %s notices',n);
  select count(*) into n from public.notifications where created_at=now() and event='ride_edited' and recipient_id=driver_m;
  assert n=1, format('driver got %s notices',n);
  assert not exists(select 1 from public.notifications where created_at=now() and event='outcome_changed' and recipient_id in (driver_m,rider_m)),
    'a separate joined notice was sent';
  assert (select body_he from public.notifications where created_at=now() and event='ride_edited' and recipient_id=rider_m)
    like '%'||(select name from public.destinations where id=pardes)||'%', 'the rider was not told their new arrival';
  assert not exists(select 1 from public.notifications where created_at=now() and recipient_id=sadran and event='ride_edited'), 'the adder was told';

  -- (6) the way back keeps the hours too; a second stop on the way there lists two gaps
  update public.department_settings set detour_limit_minutes=60 where department_id=dept;
  o:=public.ride_stop_options(rd,'return',zichron,null,'earlier')->'options'->0;
  assert (o->>'ok')::boolean and (o->>'new_ends_at')::timestamptz=r.ends_at and (o->>'new_starts_at')::timestamptz=r.starts_at, format('return: %s',o);
  opts:=public.ride_stop_options(rd,'out',zichron,null,'earlier');
  assert jsonb_array_length(opts->'options')=2, format('two gaps expected: %s',opts);

  -- (7) a stop that does not fit in the ride's hours is still offered and added; the hours stay (owner 2026-12-08)
  o:=public.ride_stop_options(rd,'out','00000000-0000-0000-0000-000000000019',null,'earlier')->'options'->0;
  assert (o->>'ok')::boolean and (o->>'new_starts_at')::timestamptz=r.starts_at and (o->>'new_ends_at')::timestamptz=r.ends_at,
    format('a far stop refused or stretched: %s',o);

  -- (8) a stale version is refused
  begin
    perform public.add_ride_stop(rd,ver,'return',0,zichron,null,'later');
    raise exception 'stale version accepted';
  exception when others then if sqlerrm not like '%stale%' then raise; end if; end;

  -- (9) QA26 B2: a rider who gets off before the new stop is not told; the driver's unread notice takes the second stop
  update public.ride_passengers set leg='out', alight_place_id=binyamina where ride_id=rd and person_id=rider_m;
  set constraints all immediate;
  select version into ver from public.rides where id=rd;
  select count(*) into n from public.notifications where created_at=now() and recipient_id=rider_m;
  res:=public.add_ride_stop(rd,ver,'out',1,zichron,null,'earlier','{long_detour}');
  set constraints all immediate;
  assert (select count(*) from public.notifications where created_at=now() and recipient_id=rider_m)=n, 'a rider off before the stop was told';
  assert (select count(*) from public.notifications where created_at=now() and event='ride_edited' and recipient_id=driver_m and read_at is null)=1,
    'the driver got a second notice instead of one merged';
  assert (select body_he from public.notifications where created_at=now() and event='ride_edited' and recipient_id=driver_m)
    like '%'||(select name from public.destinations where id=zichron)||'%', 'the merged notice lacks the second stop';

  -- (10) QA26 B1 + U5: a ride still looking for a driver takes a person at a new stop; they hear where they get on
  update public.ride_requests set role='passenger', car_mode='chauffeur' where ride_id=rd;
  update public.rides set driver_id=null, needs_driver=true where id=rd;
  set constraints all immediate;
  select version into ver from public.rides where id=rd;
  res:=public.add_ride_stop(rd,ver,'return',0,'00000000-0000-0000-0000-000000000014',null,'later','{long_detour}',
    jsonb_build_array(jsonb_build_object('person_id','00000000-0000-0000-0000-000000000101','display_name','admin','seat_kind','adult','leg','return',
      'board_place_id','00000000-0000-0000-0000-000000000014')));
  set constraints all immediate;
  assert (select body_he from public.notifications where created_at=now() and event='outcome_changed'
           and recipient_id='00000000-0000-0000-0000-000000000101' and data->>'variant'='passenger_added_you_at')
    like '%'||(select name from public.destinations where id='00000000-0000-0000-0000-000000000014')||'%', 'the person added was not told where they get on';
end $$;
rollback;
