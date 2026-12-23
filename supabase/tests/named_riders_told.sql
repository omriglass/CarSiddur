-- REQ item 296: the people named on a request hear when it is cancelled, published day or not; one notice per person
-- and action; an editor acting for the owner is named and never told of their own act. Transactional.
begin;
do $$
declare
  dept uuid:='00000000-0000-0000-0000-000000000001';
  sadran uuid:='00000000-0000-0000-0000-000000000102';
  m1 uuid:='00000000-0000-0000-0000-000000000103';
  m2 uuid:='00000000-0000-0000-0000-000000000104';
  home uuid:='00000000-0000-0000-0000-000000000010';
  dest uuid:='00000000-0000-0000-0000-000000000011';
  typ uuid:='00000000-0000-0000-0000-000000000021';
  carA uuid:='00000000-0000-0000-0000-000000000040';
  w date:=public.current_week_start()+1484;
  dt timestamptz; q uuid; q2 uuid; r uuid; n int; t record; v_m1 text; v_day int;
begin
  select full_name into v_m1 from public.profiles where id=m1;
  insert into public.weeks(department_id,week_start,phase,open_at,close_at,publish_at)
  values(dept,w,'open',now()-interval '1 day',now()+interval '5 days',now()+interval '6 days');
  delete from public.ride_editors where owner_id=m1;
  dt:=((w+1)+time '18:00') at time zone 'Asia/Jerusalem';

  -- (a) the requester withdraws a request that names m2, day not published
  insert into public.requests(department_id,week_start,requester_id,filed_by,destination_id,ride_type_id,depart_at,return_at,trip_shape,status,adults)
    values(dept,w,m1,m1,dest,typ,dt,dt+interval '4 hours','round_trip','submitted',2) returning id into q;
  insert into public.request_companions(request_id,profile_id) values(q,m2);
  perform set_config('request.jwt.claims',jsonb_build_object('sub',m1,'role','authenticated')::text,true);
  perform public.withdraw_request(q,(select version from public.requests where id=q));
  select * into strict t from public.notifications where recipient_id=m2 and data->>'variant'='request_ended' and data->>'request_id'=q::text;
  assert t.title_he = v_m1 || ' ביטל/ה בקשה שהיית נוסע/ת בה', t.title_he;
  assert t.body_he like '%' || public.day_date_label(dt) || E'\nאם עדיין צריך נסיעה, אפשר להגיש בקשה חדשה.', t.body_he;
  assert t.body_he not like '%{{%', t.body_he;
  assert not exists(select 1 from public.notifications where recipient_id=m1 and data->>'request_id'=q::text and data->>'variant'='request_ended'), 'the actor is told';

  -- (b) "withdraw all" of two requests naming m2: one notice with both trips
  for v_day in 2..3 loop
    insert into public.requests(department_id,week_start,requester_id,filed_by,destination_id,ride_type_id,depart_at,return_at,trip_shape,status,adults)
      values(dept,w,m1,m1,dest,typ,dt+make_interval(days=>v_day),dt+make_interval(days=>v_day,hours=>2),'round_trip','submitted',2) returning id into q;
    insert into public.request_companions(request_id,profile_id) values(q,m2);
  end loop;
  assert public.withdraw_all_requests(dept,w)=2;
  select * into strict t from public.notifications where recipient_id=m2 and week_start=w and data->>'variant'='requests_ended';
  assert array_length(string_to_array(t.body_he,E'\n'),1)=3, t.body_he;

  -- (c) the ride already planned on an unpublished day is cancelled by the requester (the production case)
  insert into public.requests(department_id,week_start,requester_id,filed_by,destination_id,ride_type_id,depart_at,return_at,trip_shape,status,adults)
    values(dept,w,m1,m1,dest,typ,dt,dt+interval '4 hours','round_trip','assigned',2) returning id into q;
  insert into public.request_companions(request_id,profile_id) values(q,m2);
  insert into public.rides(department_id,week_start,car_id,starts_at,ends_at,origin_id,destination_id,driver_id,status,is_pinned,pin_reason,created_by)
    values(dept,w,carA,dt,dt+interval '4 hours',home,home,m1,'draft',true,'SADRAN_MANUAL',sadran) returning id into r;
  insert into public.ride_requests(ride_id,request_id,role,leg,car_mode) values(r,q,'driver','both','keep');
  perform public.cancel_ride(r,'CANCELLED_BY_MEMBER',(select version from public.rides where id=r));
  assert (select status from public.requests where id=q)='cancelled';
  select count(*) into n from public.notifications where recipient_id=m2 and data->>'request_id'=q::text and data->>'variant' in ('request_ended','ride_cancelled');
  assert n=1, format('ride on an unpublished day: %s notices',n);

  -- (d) m2 is also m1's ride editor and removes the request m2 is named on: m1 is told, m2 is not
  insert into public.ride_editors(department_id,owner_id,editor_id) values(dept,m1,m2);
  insert into public.requests(department_id,week_start,requester_id,filed_by,destination_id,ride_type_id,depart_at,return_at,trip_shape,status,adults)
    values(dept,w,m1,m1,dest,typ,dt,dt+interval '4 hours','round_trip','submitted',2) returning id into q;
  insert into public.request_companions(request_id,profile_id) values(q,m2);
  perform set_config('request.jwt.claims',jsonb_build_object('sub',m2,'role','authenticated')::text,true);
  perform public.ride_editor_withdraw_request(q,(select version from public.requests where id=q));
  assert not exists(select 1 from public.notifications where recipient_id=m2 and data->>'request_id'=q::text and data->>'variant' in ('request_ended','editor_withdrew_companion')), 'the editor is told of their own act';
  assert exists(select 1 from public.notifications where recipient_id=m1 and data->>'request_id'=q::text and data->>'variant'='editor_withdrew');
  assert coalesce(current_setting('app.acting_for_owner',true),'')='', 'the acting editor leaked';

  -- (e) the Sadran closes a waiting request: the named member is told once; restoring takes it back
  insert into public.requests(department_id,week_start,requester_id,filed_by,destination_id,ride_type_id,depart_at,return_at,trip_shape,status,adults)
    values(dept,w,m1,m1,dest,typ,dt,dt+interval '4 hours','round_trip','submitted',2) returning id into q2;
  insert into public.request_companions(request_id,profile_id) values(q2,m2);
  perform set_config('request.jwt.claims',jsonb_build_object('sub',sadran,'role','authenticated')::text,true);
  perform public.close_request(q2,(select version from public.requests where id=q2),null);
  assert (select count(*) from public.notifications where recipient_id=m2 and data->>'request_id'=q2::text and data->>'variant'='request_ended')=1;
  perform public.restore_closed_request(q2,(select version from public.requests where id=q2));
  assert not exists(select 1 from public.notifications where recipient_id=m2 and data->>'request_id'=q2::text and data->>'variant'='request_ended');

  -- (f) closed on the board: held for the named member as for the requester
  perform set_config('request.headers','{"x-app-surface":"board"}',true);
  perform public.close_request(q2,(select version from public.requests where id=q2),null);
  perform set_config('request.headers','',true);
  assert not exists(select 1 from public.notifications where recipient_id=m2 and data->>'request_id'=q2::text and data->>'variant'='request_ended');
  assert exists(select 1 from public.held_notices where recipient_id=m2 and data->>'request_id'=q2::text and data->>'variant'='request_ended');
  raise notice 'named_riders_told: passed';
end $$;
rollback;
