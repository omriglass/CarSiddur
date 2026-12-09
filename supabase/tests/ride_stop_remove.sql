-- REQ item 289 (owner 2026-12-09): removing a stop - ride_stop_remove_preview (who gets on / off there, nothing kept)
-- and remove_ride_stop (the stop off the ride's main trip, each rider there kept for that way or taken off it, the
-- hours never move; one merged notice per person; a stop added and removed before it is read is not mentioned).
-- Transactional; safe against a seeded db.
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
  w date:=public.current_week_start()+1386;
  dt timestamptz; q uuid; rd uuid; res jsonb; prev jsonb; r public.rides%rowtype; ver int; n int; body text;
  pv uuid; guest_id text; member_id text; bname text; zname text;
begin
  dt:=((w+2)+time '13:00') at time zone 'Asia/Jerusalem';
  select name into bname from public.destinations where id=binyamina;
  select name into zname from public.destinations where id=zichron;
  insert into public.weeks(department_id,week_start,phase,open_at,close_at,publish_at)
  values(dept,w,'solving',now()-interval '3 days',now()-interval '2 days',now()-interval '1 day');
  insert into public.siddur_versions(department_id,week_start,snapshot,published_by) values(dept,w,'{}',sadran) returning id into pv;
  perform set_config('app.in_publish','on',true);
  update public.weeks set published_days=array[w+2],phase='published',published_version_id=pv where department_id=dept and week_start=w;
  perform set_config('app.in_publish','off',true);
  update public.department_settings set detour_limit_minutes=600 where department_id=dept;
  insert into public.requests(department_id,week_start,requester_id,filed_by,origin_id,destination_id,ride_type_id,depart_at,return_at,trip_shape,status)
    values(dept,w,driver_m,driver_m,home,pardes,typ,dt,dt+interval '3 hours','round_trip','assigned') returning id into q;
  insert into public.rides(department_id,week_start,car_id,starts_at,ends_at,origin_id,destination_id,driver_id,status,created_by)
    values(dept,w,car,dt,dt+interval '3 hours',home,home,driver_m,'confirmed',sadran) returning id into rd;
  insert into public.ride_requests(ride_id,request_id,role,leg,car_mode) values(rd,q,'driver','both','keep');
  set constraints all immediate;

  perform set_config('request.jwt.claims',jsonb_build_object('sub',sadran,'role','authenticated')::text,true);
  -- a stop at בנימינה on the way there: a member gets off there (and rides the way back whole), a guest gets off there
  select version into ver from public.rides where id=rd;
  perform public.add_ride_stop(rd,ver,'out',0,binyamina,null,'earlier','{long_detour}',
    jsonb_build_array(jsonb_build_object('person_id',rider_m,'display_name','member','seat_kind','adult','leg','both','alight_place_id',binyamina),
                      jsonb_build_object('display_name','guest off','seat_kind','adult','leg','out','alight_place_id',binyamina)));
  set constraints all immediate;
  delete from public.notifications where created_at=now();

  -- (1) the preview: both riders, kept = ride on to the end of the way there; nothing removed
  prev:=public.ride_stop_remove_preview(rd,'out',binyamina,null);
  assert jsonb_array_length(prev->'riders')=2, format('preview riders: %s',prev);
  assert (select bool_and(x->>'side'='off' and x->>'keep_place'=(select name from public.destinations where id=pardes)) from jsonb_array_elements(prev->'riders') x),
    format('keep place: %s',prev);
  assert (prev->'notify') @> to_jsonb(array[(select coalesce(display_name,full_name) from public.profiles where id=driver_m)]), format('driver told: %s',prev);
  assert exists(select 1 from public.request_stops where request_id=q and place_id=binyamina), 'the preview removed the stop';
  assert (select count(*) from public.ride_passengers where ride_id=rd)=2, 'the preview changed the riders';
  select x->>'id' into guest_id from jsonb_array_elements(prev->'riders') x where x->>'name'='guest off';
  select x->>'id' into member_id from jsonb_array_elements(prev->'riders') x where x->>'name'<>'guest off';

  -- (2) a stop not on the trip is refused
  begin
    perform public.ride_stop_remove_preview(rd,'out',zichron,null);
    raise exception 'removing a stop that is not there was allowed';
  exception when raise_exception then if sqlerrm<>'invalid_ride_stop' then raise; end if; end;

  -- (3) remove it: the member kept (rides on to the end), the guest taken off the way there (its only way: gone)
  select version into ver from public.rides where id=rd;
  begin
    perform public.remove_ride_stop(rd,ver-1,'out',binyamina,null,array[guest_id]);
    raise exception 'a stale version was accepted';
  exception when others then if sqlerrm not like '%stale%' then raise; end if; end;
  res:=public.remove_ride_stop(rd,ver,'out',binyamina,null,array[guest_id]);
  set constraints all immediate;
  select * into r from public.rides where id=rd;
  assert r.version>ver and (res->>'version')::int=r.version, format('version not moved: %s',res);
  assert r.starts_at=dt and r.ends_at=dt+interval '3 hours', 'the hours moved';
  assert not exists(select 1 from public.request_stops where request_id=q), 'the stop is still there';
  assert not exists(select 1 from public.ride_passengers where ride_id=rd and display_name='guest off'), 'the guest is still on';
  assert exists(select 1 from public.ride_passengers where ride_id=rd and person_id=rider_m and leg='both'
                and alight_place_id is null and alight_place_text is null), 'the member was not kept to the end';

  -- (4) notices: the driver and the member, one each; never the Sadran who removed it
  assert not exists(select 1 from public.notifications where created_at=now() and recipient_id=sadran), 'the remover was told';
  select count(*) into n from public.notifications where created_at=now() and event='ride_edited' and recipient_id=driver_m;
  assert n=1, format('driver got %s',n);
  select body_he into body from public.notifications where created_at=now() and event='ride_edited' and recipient_id=driver_m;
  assert body like '%'||bname||'%' and body like '%guest off%', format('driver body: %s',body);
  select count(*) into n from public.notifications where created_at=now() and event='ride_edited' and recipient_id=rider_m;
  assert n=1, format('member got %s',n);

  -- (5) added and removed again before the driver read it: one notice, the second place not mentioned
  select version into ver from public.rides where id=rd;
  perform public.add_ride_stop(rd,ver,'out',0,zichron,null,'earlier','{long_detour}');
  set constraints all immediate;
  select version into ver from public.rides where id=rd;
  perform public.remove_ride_stop(rd,ver,'out',zichron,null);
  set constraints all immediate;
  select count(*) into n from public.notifications where created_at=now() and event='ride_edited' and recipient_id=driver_m;
  assert n=1, format('driver got %s after add+remove',n);
  select body_he into body from public.notifications where created_at=now() and event='ride_edited' and recipient_id=driver_m;
  assert body like '%'||bname||'%' and body not like '%'||zname||'%', format('add+remove not cancelled: %s',body);

  -- (6) a member of the department who is not on the ride may remove a stop (same people as "+ עצירה")
  select version into ver from public.rides where id=rd;
  perform public.add_ride_stop(rd,ver,'return',0,zichron,null,'earlier','{long_detour}');
  set constraints all immediate;
  perform set_config('request.jwt.claims',jsonb_build_object('sub','00000000-0000-0000-0000-000000000101','role','authenticated')::text,true);
  select version into ver from public.rides where id=rd;
  perform public.remove_ride_stop(rd,ver,'return',zichron,null);
  set constraints all immediate;
  assert not exists(select 1 from public.request_stops where request_id=q), 'the member could not remove the stop';
end $$;
rollback;
