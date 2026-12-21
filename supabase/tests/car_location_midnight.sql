-- Production 2026-12-21: a multi-day ride carried into the next week starts at Sunday 00:00 from where the
-- car stood (נהריה). Where the car is at that instant counts only rides that started strictly before it,
-- so the week starts with the car at the previous ride's end, not at the carried ride's own destination.
-- Transactional; safe against a seeded db.
begin;
do $$
declare
  dept uuid:='00000000-0000-0000-0000-000000000001';
  sadran uuid:='00000000-0000-0000-0000-000000000102';
  driver_m uuid:='00000000-0000-0000-0000-000000000103';
  home uuid:='00000000-0000-0000-0000-000000000010';
  pardes uuid:='00000000-0000-0000-0000-000000000017';
  car uuid:='00000000-0000-0000-0000-000000000040';
  w date:=public.current_week_start()+1386;
  typ uuid:='00000000-0000-0000-0000-000000000021';
  sun timestamptz; ra uuid; rb uuid; qa uuid; qb uuid; loc uuid;
begin
  sun:=((w+7)::timestamp) at time zone 'Asia/Jerusalem';
  insert into public.weeks(department_id,week_start,phase,open_at,close_at,publish_at) values
    (dept,w,'solving',now()-interval '3 days',now()-interval '2 days',now()-interval '1 day'),
    (dept,w+7,'open',now()-interval '1 day',now()+interval '2 days',now()+interval '3 days');
  -- Saturday evening: home -> פרדס חנה, the car stays there over midnight
  insert into public.rides(department_id,week_start,car_id,starts_at,ends_at,origin_id,destination_id,driver_id,status,created_by)
    values(dept,w,car,sun-interval '4 hours',sun-interval '2 hours',home,pardes,driver_m,'confirmed',sadran) returning id into ra;
  insert into public.requests(department_id,week_start,requester_id,filed_by,origin_id,destination_id,ride_type_id,depart_at,trip_shape,trip_type,one_way_car_mode,status)
    values(dept,w,driver_m,driver_m,home,pardes,typ,sun-interval '4 hours','one_way_to','one_way','relay','assigned') returning id into qa;
  insert into public.ride_requests(ride_id,request_id,role,leg,car_mode) values(ra,qa,'driver','out','relay');
  -- Sunday 00:00 (next week): פרדס חנה -> home
  insert into public.rides(department_id,week_start,car_id,starts_at,ends_at,origin_id,destination_id,driver_id,status,created_by)
    values(dept,w+7,car,sun,sun+interval '7 hours 30 minutes',pardes,home,driver_m,'draft',sadran) returning id into rb;
  insert into public.requests(department_id,week_start,requester_id,filed_by,origin_id,destination_id,ride_type_id,depart_at,trip_shape,trip_type,one_way_car_mode,status)
    values(dept,w+7,driver_m,driver_m,pardes,home,typ,sun,'one_way_to','one_way','relay','assigned') returning id into qb;
  insert into public.ride_requests(ride_id,request_id,role,leg,car_mode) values(rb,qb,'driver','out','relay');
  set constraints all immediate;

  assert public.car_location_at(car,sun)=pardes, 'a ride starting at the instant moved the car already';
  assert public.car_location_at(car,sun+interval '1 minute')=home, 'a ride started before the instant did not count';
  assert public.car_location_excluding(car,sun,gen_random_uuid())=pardes, 'excluding: a ride starting at the instant counted';
  assert public.car_location_excluding(car,sun+interval '1 minute',rb)=pardes, 'excluding: the excluded ride counted';

  perform set_config('request.jwt.claims',jsonb_build_object('sub',sadran,'role','authenticated')::text,true);
  select location_id into loc from public.car_start_locations(dept,w+7) where car_id=car;
  assert loc=pardes, format('the week starts with the car at %s, not where the Saturday ride left it', loc);
end $$;
rollback;
