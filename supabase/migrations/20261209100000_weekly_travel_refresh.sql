-- REQ item 290 (owner 2026-12-09): once a week, right after a department's request window closes, the week's
-- places are completed before the Sadran solves:
--   (a) typed text that names exactly one list place is linked to it — now also on a placed request (its stops, and a
--       round trip's destination; where the car is never depends on either), so a stop typed before the place was
--       added to the list stops counting as an hour;
--   (b) list places the week uses that have no coordinates are located on Google, and
--   (c) the drive between every two consecutive places of the week's requests that has no stored time yet is asked
--       of Google once and kept (`place_distances`; a pair with home fills the place's own home preset instead).
-- (a) runs in SQL from app.tick(); (b)/(c) run in the destination-route edge function, which app.tick() calls via
-- pg_net (`mode: 'refresh_week'`, x-cron-secret) and which writes back through store_week_travel().

alter table public.weeks add column if not exists travel_refreshed_at timestamptz;
comment on column public.weeks.travel_refreshed_at is
  'REQ item 290: when the weekly place/travel refresh last ran for this week (after close_at); null = not yet.';

-- (a) ------------------------------------------------------------------------------------------------------------
-- p_place_id: only links to that place (the approval trigger); null = any place (the weekly refresh).
create or replace function public._link_typed_places(p_department_id uuid, p_place_id uuid default null)
returns integer
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_prev text := coalesce(current_setting('app.audit_reason', true), '');
  v_unplaced public.request_status[] := array['draft','submitted','waitlisted','denied','external']::public.request_status[];
  v_placed public.request_status[] := array['assigned','merged']::public.request_status[];
  v_n int := 0; v_c int;
begin
  perform set_config('app.audit_reason', 'place_linked', true);

  -- one UPDATE per request, so the version bumps once. Unplaced: origin and destination. Placed: a round trip's
  -- destination only (the car ends where it started). Never a request with a sent/accepted proposal (an edit would
  -- withdraw it).
  with cand as (
    select q.id,
      case when q.destination_id is null and q.destination_text is not null
                and (q.status = any (v_unplaced) or q.trip_type = 'round_trip')
           then public.match_department_place(q.department_id, q.destination_text) end as dest,
      case when q.origin_id is null and q.origin_text is not null and q.status = any (v_unplaced)
           then public.match_department_place(q.department_id, q.origin_text) end as orig
    from public.requests q
    where q.department_id = p_department_id
      and q.status = any (v_unplaced || v_placed)
      and ((q.destination_id is null and q.destination_text is not null)
           or (q.origin_id is null and q.origin_text is not null))
      and exists (select 1 from public.weeks w where w.department_id = q.department_id
                  and w.week_start = q.week_start and w.phase <> 'archived')
      and not exists (select 1 from public.proposals p where p.request_id = q.id and p.status in ('sent', 'accepted'))
  ), m as (
    select c.id,
      case when p_place_id is null or c.dest = p_place_id then c.dest end as dest,
      case when p_place_id is null or c.orig = p_place_id then c.orig end as orig
    from cand c
  )
  update public.requests q set
    destination_id = coalesce(m.dest, q.destination_id),
    destination_text = case when m.dest is not null then null else q.destination_text end,
    origin_id = coalesce(m.orig, q.origin_id),
    origin_text = case when m.orig is not null then null else q.origin_text end
  from m
  where q.id = m.id and (m.dest is not null or m.orig is not null);
  get diagnostics v_c = row_count; v_n := v_n + v_c;

  -- stops: any live request; a placed one only without a sent/accepted proposal
  update public.request_stops s set place_id = m.pid, place_text = null
  from (
    select s2.id, public.match_department_place(s2.department_id, s2.place_text) as pid
    from public.request_stops s2
    join public.requests q on q.id = s2.request_id
    where s2.department_id = p_department_id and s2.place_id is null and s2.place_text is not null
      and (q.status = any (v_unplaced)
           or (q.status = any (v_placed)
               and not exists (select 1 from public.proposals p where p.request_id = q.id and p.status in ('sent', 'accepted'))))
      and exists (select 1 from public.weeks w where w.department_id = q.department_id
                  and w.week_start = q.week_start and w.phase <> 'archived')
  ) m
  where s.id = m.id and m.pid is not null and (p_place_id is null or m.pid = p_place_id);
  get diagnostics v_c = row_count; v_n := v_n + v_c;

  perform set_config('app.audit_reason', v_prev, true);
  return v_n;
end $$;
revoke all on function public._link_typed_places(uuid, uuid) from public;

create or replace function public.link_typed_places_on_approval()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare v_prev text := coalesce(current_setting('app.audit_reason', true), '');
begin
  perform public._link_typed_places(new.department_id, new.id);

  perform set_config('app.audit_reason', 'place_linked', true);
  update public.request_templates t set destination_id = new.id, destination_text = null
  where t.department_id = new.department_id and t.destination_id is null and t.destination_text is not null
    and public.match_department_place(t.department_id, t.destination_text) = new.id;
  update public.request_templates t set origin_id = new.id, origin_text = null
  where t.department_id = new.department_id and t.origin_id is null and t.origin_text is not null
    and public.match_department_place(t.department_id, t.origin_text) = new.id;

  perform set_config('app.audit_reason', v_prev, true);
  return null;
end $$;

-- (b)/(c) what to ask Google --------------------------------------------------------------------------------------
-- The week's live requests, each leg as its places in order (origin → active stops → destination; the return leg
-- back), consecutive list places paired (typed places are skipped — their drive is unknown). A pair already stored,
-- or home ↔ a place that has its home preset, is left out. At most p_limit pairs (deterministic order).
create or replace function public.week_travel_todo(p_department_id uuid, p_week_start date, p_limit integer default 200)
returns jsonb
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  with q as (
    select r.* from public.requests r
    where r.department_id = p_department_id and r.week_start = p_week_start
      and r.status not in ('withdrawn', 'cancelled')
  ), seq as (
    select q.id, 'out'::text as leg, 0 as pos, q.origin_id as pid from q where q.depart_at is not null
    union all
    select q.id, 'out', s."position", s.place_id from q join public.request_stops s on s.request_id = q.id and s.leg = 'out'
    where q.depart_at is not null
    union all
    select q.id, 'out', 99, q.destination_id from q where q.depart_at is not null
    union all
    select q.id, 'return', 0, q.destination_id from q where q.return_at is not null
    union all
    select q.id, 'return', s."position", s.place_id from q join public.request_stops s on s.request_id = q.id and s.leg = 'return'
    where q.return_at is not null
    union all
    select q.id, 'return', 99, q.origin_id from q where q.return_at is not null
  ), hops as (
    select pid, lead(pid) over (partition by id, leg order by pos) as nid,
           lead(pos) over (partition by id, leg order by pos) as npos
    from seq
  ), pairs as (
    select distinct least(h.pid, h.nid) as a, greatest(h.pid, h.nid) as b
    from hops h
    where h.npos is not null and h.pid is not null and h.nid is not null and h.pid <> h.nid
  ), home as (
    select d.home_destination_id as h from public.departments d where d.id = p_department_id
  ), todo as (
    select p.a, p.b from pairs p, home
    where not exists (select 1 from public.place_distances pd
                      where pd.department_id = p_department_id
                        and ((pd.from_id = p.a and pd.to_id = p.b) or (pd.from_id = p.b and pd.to_id = p.a)))
      and not (home.h in (p.a, p.b) and exists (
                 select 1 from public.destinations o
                 where o.id = case when p.a = home.h then p.b else p.a end and o.travel_minutes is not null))
    order by p.a, p.b
    limit greatest(coalesce(p_limit, 200), 0)
  ), places as (
    select distinct s.pid from seq s where s.pid is not null
    union
    select h from home where h is not null
  )
  select jsonb_build_object(
    'home', (select jsonb_build_object('id', d.id, 'name', d.name, 'lat', d.lat, 'lng', d.lng)
             from public.destinations d, home where d.id = home.h),
    'locate', coalesce((select jsonb_agg(jsonb_build_object('id', d.id, 'name', d.name) order by d.id)
                        from public.destinations d join places pl on pl.pid = d.id
                        where d.department_id = p_department_id and (d.lat is null or d.lng is null)), '[]'::jsonb),
    'pairs', coalesce((select jsonb_agg(jsonb_build_object(
                         'from', jsonb_build_object('id', fa.id, 'name', fa.name, 'lat', fa.lat, 'lng', fa.lng),
                         'to', jsonb_build_object('id', fb.id, 'name', fb.name, 'lat', fb.lat, 'lng', fb.lng))
                       order by t.a, t.b)
                       from todo t
                       join public.destinations fa on fa.id = t.a and fa.department_id = p_department_id
                       join public.destinations fb on fb.id = t.b and fb.department_id = p_department_id), '[]'::jsonb));
$$;
revoke all on function public.week_travel_todo(uuid, date, integer) from public;
grant execute on function public.week_travel_todo(uuid, date, integer) to service_role;

-- (b)/(c) what Google answered, in one transaction (the stored ride rows are rebuilt once, at commit).
-- p_locations: [{id, lat, lng}] — only a place still without coordinates is set.
-- p_routes:    [{from_id, to_id, distance_km, travel_minutes}] — home ↔ X fills X's home preset when it has none;
--              any other pair is stored once (either direction counts).
create or replace function public.store_week_travel(p_department_id uuid, p_locations jsonb, p_routes jsonb)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_prev text := coalesce(current_setting('app.audit_reason', true), '');
  v_home uuid; v_located int := 0; v_presets int := 0; v_routes int := 0;
begin
  select d.home_destination_id into v_home from public.departments d where d.id = p_department_id;
  perform set_config('app.audit_reason', 'travel_refresh', true);

  update public.destinations d set lat = l.lat, lng = l.lng
  from (select (x ->> 'id')::uuid as id, round((x ->> 'lat')::numeric, 6) as lat, round((x ->> 'lng')::numeric, 6) as lng
        from jsonb_array_elements(coalesce(p_locations, '[]'::jsonb)) x
        where jsonb_typeof(x -> 'lat') = 'number' and jsonb_typeof(x -> 'lng') = 'number') l
  where d.id = l.id and d.department_id = p_department_id and (d.lat is null or d.lng is null)
    and abs(l.lat) <= 90 and abs(l.lng) <= 180;
  get diagnostics v_located = row_count;

  create temp table _wt_routes on commit drop as
    select (x ->> 'from_id')::uuid as f, (x ->> 'to_id')::uuid as t,
           round((x ->> 'distance_km')::numeric, 1) as km, (x ->> 'travel_minutes')::int as mins
    from jsonb_array_elements(coalesce(p_routes, '[]'::jsonb)) x
    where jsonb_typeof(x -> 'distance_km') = 'number' and jsonb_typeof(x -> 'travel_minutes') = 'number'
      and (x ->> 'distance_km')::numeric between 0 and 9999 and (x ->> 'travel_minutes')::numeric between 0 and 1440
      and x ->> 'from_id' <> x ->> 'to_id';

  update public.destinations d set distance_km = r.km, travel_minutes = r.mins
  from _wt_routes r
  where v_home is not null and d.department_id = p_department_id and d.travel_minutes is null and d.id <> v_home
    and ((r.f = v_home and d.id = r.t) or (r.t = v_home and d.id = r.f));
  get diagnostics v_presets = row_count;

  insert into public.place_distances (department_id, from_id, to_id, distance_km, travel_minutes)
  select distinct on (least(r.f, r.t), greatest(r.f, r.t)) p_department_id, r.f, r.t, r.km, r.mins
  from _wt_routes r
  where (v_home is null or v_home not in (r.f, r.t))
    and exists (select 1 from public.destinations a where a.id = r.f and a.department_id = p_department_id)
    and exists (select 1 from public.destinations b where b.id = r.t and b.department_id = p_department_id)
    and not exists (select 1 from public.place_distances pd where pd.department_id = p_department_id
                    and ((pd.from_id = r.f and pd.to_id = r.t) or (pd.from_id = r.t and pd.to_id = r.f)))
  order by least(r.f, r.t), greatest(r.f, r.t)
  on conflict (department_id, from_id, to_id) do nothing;
  get diagnostics v_routes = row_count;

  drop table _wt_routes;
  perform set_config('app.audit_reason', v_prev, true);
  return jsonb_build_object('located', v_located, 'presets', v_presets, 'routes', v_routes);
end $$;
revoke all on function public.store_week_travel(uuid, jsonb, jsonb) from public;
grant execute on function public.store_week_travel(uuid, jsonb, jsonb) to service_role;

-- the tick step: every week whose window closed (in the last two days) since its last refresh
create or replace function public.refresh_week_travel(p_now timestamptz default now())
returns integer
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  w record; v_n int := 0;
  v_url text; v_secret text;
begin
  select coalesce(
           nullif((select value ->> 'value' from public.app_settings where key = 'destination_route_url'), ''),
           regexp_replace(nullif((select value ->> 'value' from public.app_settings where key = 'on_ride_cancelled_url'), ''),
                          '/on-ride-cancelled/?$', '/destination-route')),
         (select value ->> 'value' from public.app_secrets where key = 'cron_secret')
    into v_url, v_secret;

  for w in
    select wk.department_id, wk.week_start
    from public.weeks wk
    join public.departments d on d.id = wk.department_id and d.is_active
    where wk.phase <> 'archived'
      and wk.close_at <= p_now and wk.close_at > p_now - interval '2 days'
      and (wk.travel_refreshed_at is null or wk.travel_refreshed_at < wk.close_at)
    order by wk.close_at, wk.department_id
    for update of wk skip locked
  loop
    perform public._link_typed_places(w.department_id, null);
    update public.weeks set travel_refreshed_at = p_now
    where department_id = w.department_id and week_start = w.week_start;
    if v_url is not null and v_url like 'http%/destination-route' then
      perform net.http_post(url := v_url,
        headers := jsonb_build_object('Content-Type', 'application/json', 'x-cron-secret', coalesce(v_secret, '')),
        body := jsonb_build_object('mode', 'refresh_week', 'department_id', w.department_id, 'week_start', w.week_start));
    end if;
    v_n := v_n + 1;
  end loop;
  return v_n;
end $$;
revoke all on function public.refresh_week_travel(timestamptz) from public;

create or replace function app.tick(p_now timestamptz default now())
returns void
language plpgsql
security definer
set search_path = public, pg_temp
as $function$
declare
  v_step text;
begin
  foreach v_step in array array['advance_week_phases', 'notify_unpublished_after_close', 'refresh_week_travel',
    'send_due_reminders', 'expire_proposals', 'remind_unsent_board_changes', 'send_car_task_notices',
    'send_car_checklist_date_reminders', 'flush_sadran_digests', 'drain_push_outbox', 'housekeeping'] loop
    begin
      execute format('select public.%I($1)', v_step) using p_now;
    exception when others then
      raise warning 'app.tick: step % failed: % (%)', v_step, sqlerrm, sqlstate;
      insert into public.app_settings (key, value, updated_at)
      values ('tick_last_error', jsonb_build_object('step', v_step, 'message', sqlerrm, 'sqlstate', sqlstate, 'at', p_now), p_now)
      on conflict (key) do update set value = excluded.value, updated_at = excluded.updated_at;
    end;
  end loop;
end;
$function$;
