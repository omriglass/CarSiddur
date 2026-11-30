-- QS1 / DP1-8: whole-week check for the QA mock week (docs/QA_SIMULATION.md §3 4b), run after publishing and after the
-- live phase by scripts/qa/week-check.mjs. Read-only. Variables: dept, week. One line per finding:
--   FINDING|<code>|<person id>|<request id or ->|<ride id or ->|<day>|<detail>|<notice events that person got about it>
-- Codes:
--   SKIPPED_STOP      a stop of the request that its ride's route does not pass
--   RIDER_OFF_ROUTE   a rider's get-on / get-off place that the ride's route does not pass
--   ONE_WAY_ONLY      a placed round trip with only one way on a ride
--   NO_DRIVER         a ride on a published day with no driver (everyone on it is listed)
--   NO_DRIVER_UNTOLD  someone on such a ride whose publish notice does not say there is no driver yet
--   PUBLISH_SHORT     a member's publish notice has fewer lines than their requests on the published days
with wk as (
  select w.published_days from public.weeks w where w.department_id = :'dept' and w.week_start = :'week'
),
pub_day(d) as (select unnest(published_days) from wk),
reqs as (
  select q.* from public.requests q
  where q.department_id = :'dept' and q.week_start = :'week' and q.status not in ('withdrawn', 'cancelled', 'draft')
),
links as (
  select rr.request_id, rr.ride_id, rr.leg, rw.row as r
  from public.ride_requests rr join public.ride_rows rw on rw.ride_id = rr.ride_id join public.rides x on x.id = rr.ride_id
  where x.status <> 'cancelled' and rr.request_id in (select id from reqs)
),
told as (   -- notice events per person and request / ride this week
  select n.recipient_id, n.data ->> 'request_id' as request_id, n.data ->> 'ride_id' as ride_id,
         n.event::text || coalesce(':' || (n.data ->> 'variant'), '') as ev
  from public.notifications n where n.department_id = :'dept' and n.week_start = :'week'
),
skipped as (
  select q.requester_id as person, q.id as request_id, l.ride_id, (q.depart_at at time zone 'Asia/Jerusalem')::date as day,
         coalesce(d.name, s.place_text) as place, s.leg
  from reqs q
  join public.request_stops s on s.request_id = q.id and (s.leg = 'out' or q.return_at is not null)
  left join public.destinations d on d.id = s.place_id
  join links l on l.request_id = q.id and (l.leg = 'both' or l.leg::text = s.leg::text)
  where not exists (
    select 1 from jsonb_array_elements(l.r -> 'route') e
    where e ->> 'leg' = s.leg::text
      and ((s.place_id is not null and e ->> 'place_id' = s.place_id::text) or (s.place_id is null and e ->> 'place_text' = s.place_text)))
),
rider_off as (
  select coalesce(p.id, q.requester_id) as person, q.id as request_id, l.ride_id, (q.depart_at at time zone 'Asia/Jerusalem')::date as day,
         coalesce((select dd.name from public.destinations dd where dd.id = v.pid), v.ptext) as place
  from reqs q
  join public.request_rider_stops rs on rs.request_id = q.id
  join links l on l.request_id = q.id
  left join public.profiles p on p.id::text = split_part(rs.rider_key, ':', 3)
  cross join lateral (values (rs.board_place_id, rs.board_place_text), (rs.alight_place_id, rs.alight_place_text)) as v(pid, ptext)
  where (v.pid is not null or v.ptext is not null)
    and not exists (
      select 1 from jsonb_array_elements(l.r -> 'route') e
      where (v.pid is not null and e ->> 'place_id' = v.pid::text) or (v.pid is null and e ->> 'place_text' = v.ptext))
),
one_way as (
  select q.requester_id as person, q.id as request_id, min(l.ride_id::text) as ride_id, (q.depart_at at time zone 'Asia/Jerusalem')::date as day,
         case when bool_or(l.leg in ('both', 'out')) then 'out only' else 'return only' end as detail
  from reqs q join links l on l.request_id = q.id
  where q.trip_type = 'round_trip' and q.return_at is not null and q.status in ('assigned', 'merged')
  group by q.id, q.requester_id, q.depart_at
  having not (bool_or(l.leg in ('both', 'out')) and bool_or(l.leg in ('both', 'return')))
),
driverless as (
  select rw.ride_id, rw.row as r, ((rw.row ->> 'starts_at')::timestamptz at time zone 'Asia/Jerusalem')::date as day
  from public.ride_rows rw join public.rides x on x.id = rw.ride_id
  where rw.department_id = :'dept' and rw.week_start = :'week' and x.status <> 'cancelled' and x.driver_id is null
    and not public.ride_is_reservation(x.id)
    and ((rw.row ->> 'starts_at')::timestamptz at time zone 'Asia/Jerusalem')::date in (select d from pub_day)
),
driverless_people as (
  select distinct dl.ride_id, dl.day, p ->> 'person_id' as person, p ->> 'request_id' as request_id
  from driverless dl, jsonb_array_elements(dl.r -> 'people') p where p ->> 'person_id' is not null
),
pub_notice as (
  select n.recipient_id, jsonb_array_length(coalesce(n.data -> 'pub_items', '[]')) as lines, n.body_he
  from public.notifications n
  where n.department_id = :'dept' and n.week_start = :'week' and n.event = 'published'
),
pub_reqs as (
  select q.requester_id as person, count(*) as n
  from reqs q where (q.depart_at at time zone 'Asia/Jerusalem')::date in (select d from pub_day)
  group by q.requester_id
)
select 'FINDING|SKIPPED_STOP|' || person || '|' || request_id || '|' || ride_id || '|' || day || '|' || leg || ': ' || coalesce(place, '?') || '|'
       || coalesce((select string_agg(distinct t.ev, ',') from told t where t.recipient_id = s.person and (t.request_id = s.request_id::text or t.ride_id = s.ride_id::text)), '-')
from skipped s
union all
select 'FINDING|RIDER_OFF_ROUTE|' || person || '|' || request_id || '|' || ride_id || '|' || day || '|' || coalesce(place, '?') || '|'
       || coalesce((select string_agg(distinct t.ev, ',') from told t where t.recipient_id = o.person and (t.request_id = o.request_id::text or t.ride_id = o.ride_id::text)), '-')
from rider_off o
union all
select 'FINDING|ONE_WAY_ONLY|' || person || '|' || request_id || '|' || ride_id || '|' || day || '|' || detail || '|'
       || coalesce((select string_agg(distinct t.ev, ',') from told t where t.recipient_id = w.person and t.request_id = w.request_id::text), '-')
from one_way w
union all
select 'FINDING|NO_DRIVER|' || dp.person || '|' || coalesce(dp.request_id, '-') || '|' || dp.ride_id || '|' || dp.day || '|' || coalesce(dl.r ->> 'car_id', '') || '|'
       || coalesce((select string_agg(distinct t.ev, ',') from told t where t.recipient_id::text = dp.person and t.ride_id = dp.ride_id::text), '-')
from driverless_people dp join driverless dl on dl.ride_id = dp.ride_id
union all
select 'FINDING|NO_DRIVER_UNTOLD|' || dp.person || '|' || coalesce(dp.request_id, '-') || '|' || dp.ride_id || '|' || dp.day || '|publish notice has no "אין נהג"|-'
from driverless_people dp
where not exists (select 1 from pub_notice pn where pn.recipient_id::text = dp.person and pn.body_he like '%אין נהג%')
union all
select 'FINDING|PUBLISH_SHORT|' || pr.person || '|-|-|-|' || pr.n || ' requests, ' || coalesce(sum(pn.lines), 0) || ' notice lines|'
       || count(pn.recipient_id) || ' publish notice(s)'
from pub_reqs pr left join pub_notice pn on pn.recipient_id = pr.person
group by pr.person, pr.n
having coalesce(sum(pn.lines), 0) < pr.n;
