-- R24B5 (owner 2026-12-01): a person named as a companion on someone's request whose own request then rides the same
-- ride over the same way is taken off as the companion (seat and all); the other requester is told on a published day.
-- A companion on the other way stays. Transactional (rolled back).
begin;
do $$
declare
  dept uuid := '00000000-0000-0000-0000-000000000001'; manager uuid := '00000000-0000-0000-0000-000000000102';
  tomer uuid := '00000000-0000-0000-0000-000000000103'; maya uuid := '00000000-0000-0000-0000-000000000104';
  home uuid := '00000000-0000-0000-0000-000000000010'; haifa uuid := '00000000-0000-0000-0000-000000000011';
  typ uuid := '00000000-0000-0000-0000-000000000021'; car1 uuid := '00000000-0000-0000-0000-000000000040';
  w date := public.current_week_start() + 1526; d0 timestamptz; qT uuid; qM uuid; qM2 uuid; r uuid; pub uuid;
begin
  d0 := ((w + 1) + time '08:00') at time zone 'Asia/Jerusalem';
  insert into public.weeks(department_id, week_start, phase, open_at, close_at, publish_at)
    values (dept, w, 'open', now() - interval '2 days', now() + interval '1 day', now() + interval '2 days');
  insert into public.siddur_versions(department_id, week_start, snapshot, published_by) values (dept, w, '{}', manager) returning id into pub;
  perform set_config('app.in_publish', 'on', true);
  update public.weeks set phase = 'published', published_version_id = pub, published_at = now(), published_days = array[w + 1]
    where department_id = dept and week_start = w;
  perform set_config('app.in_publish', 'off', true);
  insert into public.requests(department_id, week_start, requester_id, filed_by, origin_id, destination_id, ride_type_id, depart_at, return_at, trip_shape, trip_type, status, adults)
    values (dept, w, tomer, tomer, home, haifa, typ, d0, d0 + interval '4 hours', 'round_trip', 'round_trip', 'assigned', 2) returning id into qT;
  insert into public.request_companions(request_id, profile_id) values (qT, maya);
  insert into public.rides(department_id, week_start, car_id, starts_at, ends_at, origin_id, destination_id, driver_id, status, created_by)
    values (dept, w, car1, d0, d0 + interval '4 hours', home, home, tomer, 'confirmed', manager) returning id into r;
  insert into public.ride_requests(ride_id, request_id, role, leg, car_mode) values (r, qT, 'driver', 'both', 'keep');
  -- Maya's own trip joins the same ride (the Sadran merges it)
  insert into public.requests(department_id, week_start, requester_id, filed_by, origin_id, destination_id, ride_type_id, depart_at, return_at, trip_shape, trip_type, status)
    values (dept, w, maya, maya, home, haifa, typ, d0, d0 + interval '4 hours', 'round_trip', 'round_trip', 'merged') returning id into qM;
  perform set_config('request.jwt.claims', jsonb_build_object('sub', manager, 'role', 'authenticated')::text, true);
  insert into public.ride_requests(ride_id, request_id, role, leg, car_mode) values (r, qM, 'passenger', 'both', 'passenger');
  assert not exists (select 1 from public.request_companions where request_id = qT and profile_id = maya), 'R24B5: her own request leads - off as a companion';
  assert (select adults from public.requests where id = qT) = 1, 'R24B5: her seat on Tomer''s request goes with her';
  assert exists (select 1 from public.notifications where recipient_id = tomer and data ->> 'variant' = 'companion_removed'
                 and data ->> 'request_id' = qT::text), 'R24B5: Tomer is told';
  -- a companion on the other way only stays: Maya is named on the admin's way out, her own trip rides the way back
  delete from public.ride_requests where request_id = qM;
  insert into public.requests(department_id, week_start, requester_id, filed_by, origin_id, destination_id, ride_type_id, depart_at, return_at, trip_shape, trip_type, status, adults)
    values (dept, w, '00000000-0000-0000-0000-000000000101', manager, home, haifa, typ, d0, d0 + interval '4 hours', 'round_trip', 'round_trip', 'merged', 2) returning id into qM2;
  insert into public.request_companions(request_id, profile_id) values (qM2, maya);
  insert into public.ride_requests(ride_id, request_id, role, leg, car_mode) values (r, qM2, 'passenger', 'out', 'passenger');
  update public.requests set depart_at = d0 + interval '2 hours' where id = qM;
  insert into public.ride_requests(ride_id, request_id, role, leg, car_mode) values (r, qM, 'passenger', 'return', 'passenger');
  assert exists (select 1 from public.request_companions where request_id = qM2 and profile_id = maya), 'R24B5: a companion on the other way stays';
  raise notice 'own_request_leads.sql: all assertions passed';
end $$;
rollback;
