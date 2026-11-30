-- QS1 / DP1-8: what each person sees of one department week, one line per (person, request or ride).
-- Run read-only by scripts/qa/lib/sideEffects.mjs before and after an action; the difference is who the action
-- changed. Variables: dept, week. Output lines (psql -At, field separator |):
--   NOW|<db clock>                     the snapshot instant (notices after it belong to the action)
--   PUB|<yyyy-mm-dd>                   a day members can see (published / live week, day in published_days)
--   VIEW|<person>|<key>|<day>|<json>   key = req:<id> (requester or named companion) or ride:<id> (anyone on it)
select 'NOW|' || clock_timestamp();

select 'PUB|' || d
from public.weeks w, unnest(w.published_days) d
where w.department_id = :'dept' and w.week_start = :'week' and w.phase in ('published', 'live');

with reqs as (
  select q.* from public.requests q where q.department_id = :'dept' and q.week_start = :'week'
),
req_people as (
  select requester_id as person, id as request_id from reqs
  union
  select c.profile_id, c.request_id from public.request_companions c join reqs on reqs.id = c.request_id
),
req_views as (
  select rp.person, rp.request_id,
         (q.depart_at at time zone 'Asia/Jerusalem')::date as day,
         jsonb_build_object(
           'status', q.status,
           'trip', q.trip_type,
           'out', to_char(q.depart_at at time zone 'Asia/Jerusalem', 'DD.MM HH24:MI'),
           'back', to_char(q.return_at at time zone 'Asia/Jerusalem', 'DD.MM HH24:MI'),
           'from', coalesce(o.name, q.origin_text),
           'to', coalesce(d.name, q.destination_text),
           'seats', q.adults || '+' || q.child_seats || '+' || q.boosters,
           'requester', pr.full_name,
           'companions', (select string_agg(p.full_name, ', ' order by p.full_name)
                          from public.request_companions c join public.profiles p on p.id = c.profile_id
                          where c.request_id = q.id),
           'stops', (select string_agg(s.leg || ':' || coalesce(sd.name, s.place_text), ' > ' order by s.leg, s.position)
                     from public.request_stops s left join public.destinations sd on sd.id = s.place_id
                     where s.request_id = q.id),
           'booked', (select string_agg(rq.leg || '@' || right(rq.ride_id::text, 8) || '/' || rq.role, ', '
                                        order by rq.leg, rq.ride_id)
                      from public.ride_requests rq join public.rides x on x.id = rq.ride_id
                      where rq.request_id = q.id and x.status <> 'cancelled')
         ) as v
  from req_people rp
  join reqs q on q.id = rp.request_id
  left join public.destinations o on o.id = q.origin_id
  left join public.destinations d on d.id = q.destination_id
  left join public.profiles pr on pr.id = q.requester_id
)
select 'VIEW|' || person || '|req:' || request_id || '|' || day || '|' || v::text from req_views;

with rides_in as (
  select rr.ride_id, rr.row as r
  from public.ride_rows rr join public.rides x on x.id = rr.ride_id
  where rr.department_id = :'dept' and rr.week_start = :'week' and x.status <> 'cancelled'
),
on_ride as (
  select distinct on (person, ride_id) person, ride_id, r, leg
  from (
    select p->>'person_id' as person, ri.ride_id, ri.r, p->>'leg' as leg, 0 as pref
    from rides_in ri, jsonb_array_elements(ri.r->'people') p
    where p->>'person_id' is not null
    union all
    select ri.r->>'driver_id', ri.ride_id, ri.r, 'both', 1
    from rides_in ri where ri.r->>'driver_id' is not null
  ) s
  order by person, ride_id, pref
)
select 'VIEW|' || o.person || '|ride:' || o.ride_id || '|'
       || ((o.r->>'starts_at')::timestamptz at time zone 'Asia/Jerusalem')::date || '|'
       || jsonb_build_object(
            'status', o.r->>'status',
            'car', c.name,
            'hours', to_char((o.r->>'starts_at')::timestamptz at time zone 'Asia/Jerusalem', 'HH24:MI') || '-'
                     || to_char((o.r->>'ends_at')::timestamptz at time zone 'Asia/Jerusalem', 'HH24:MI'),
            'driver', coalesce(o.r->>'driver_name', case when (o.r->>'needs_driver')::boolean then '(none)' end),
            'my_leg', o.leg,
            'route', (select string_agg(e->>'leg' || ':' || coalesce(e->>'name', e->>'place_text', '?'), ' > '
                                        order by e->>'leg' = 'return', (e->>'position')::int)
                      from jsonb_array_elements(o.r->'route') e),
            'with', (select string_agg(p->>'display_name' || coalesce('(' || nullif(p->>'leg', 'both') || ')', ''), ', '
                                       order by p->>'display_name', p->>'leg')
                     from jsonb_array_elements(o.r->'people') p
                     where (p->>'person_id') is distinct from o.person)
          )::text
from on_ride o
left join public.cars c on c.id = (o.r->>'car_id')::uuid;
