-- AI2 (REQ item 287): the raw week a plan is made on — the body of the future `ask_plan_context(dept, week)`.
-- psql -v dept=<uuid> -v week=<yyyy-mm-dd>. Read-only. Ids stay here; `askPlan.ts` turns them into refs.
select jsonb_build_object(
  'home', (select d2.name from departments d join destinations d2 on d2.id = d.home_destination_id where d.id = :'dept'),
  'days', (select jsonb_agg(jsonb_build_object('date', g::date, 'published',
              w.phase in ('published','live') and (w.published_days is null or g::date = any(w.published_days))) order by g)
           from weeks w, generate_series(w.week_start, w.week_start + 6, interval '1 day') g
           where w.department_id = :'dept' and w.week_start = :'week'),
  'cars', (select jsonb_agg(jsonb_build_object('id', c.id, 'name', c.name, 'private', c.type = 'temporary',
              'features', c.features, 'base', b.name,
              'seats', (select max(s.adults) from car_seat_configs s where s.car_id = c.id)) order by c.name)
           from cars c left join destinations b on b.id = c.base_location_id
           where c.department_id = :'dept' and c.retired_at is null),
  'members', (select jsonb_agg(jsonb_build_object('id', p.id, 'name', coalesce(p.display_name, p.full_name),
                 'drives', not coalesce(p.does_not_drive, false)) order by p.full_name)
              from department_members m join profiles p on p.id = m.profile_id
              where m.department_id = :'dept' and m.removed_at is null),
  'rides', (select jsonb_agg(jsonb_build_object('id', r.id, 'car_id', r.car_id, 'starts_at', r.starts_at, 'ends_at', r.ends_at,
               'status', r.status, 'driver_id', r.driver_id, 'needs_driver', r.needs_driver, 'is_chauffeur', r.is_chauffeur,
               'auto_relocation', r.auto_relocation, 'origin', r.origin_name, 'destination', r.destination_name,
               'series_index', r.series_index, 'series_count', r.series_count,
               'route', (select jsonb_agg(coalesce(x ->> 'name', x ->> 'place_text') order by (x ->> 'eta')) from jsonb_array_elements(r.route) x),
               'people', (select jsonb_agg(distinct jsonb_build_object('person_id', x -> 'person_id', 'name', x ->> 'display_name',
                             'source', x ->> 'source', 'leg', x ->> 'leg', 'request_id', x -> 'request_id'))
                          from jsonb_array_elements(r.people) x),
               'requests', (select jsonb_agg(distinct jsonb_build_object('request_id', x -> 'request_id', 'requester_id', x -> 'requester_id',
                               'role', x ->> 'role', 'trip_type', x ->> 'trip_type',
                               'status', (select q.status from requests q where q.id = (x ->> 'request_id')::uuid)))
                            from jsonb_array_elements(r.served) x))
             order by r.starts_at, r.id)
           from v_board_rides r where r.department_id = :'dept' and r.week_start = :'week' and r.status <> 'cancelled'),
  'waiting', (select jsonb_agg(jsonb_build_object('id', q.id, 'requester_id', q.requester_id, 'status', q.status,
                 'depart_at', q.depart_at, 'return_at', q.return_at, 'trip_type', q.trip_type,
                 'origin', coalesce(o.name, q.origin_text), 'destination', coalesce(d.name, q.destination_text)) order by q.depart_at, q.id)
              from requests q left join destinations o on o.id = q.origin_id left join destinations d on d.id = q.destination_id
              where q.department_id = :'dept' and q.week_start = :'week'
                and q.status in ('submitted','waitlisted','denied','external','proposed')
                and not exists (select 1 from ride_requests rr where rr.request_id = q.id))
);
