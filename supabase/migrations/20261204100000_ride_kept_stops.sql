-- RM1 (owner 2026-12-04, QA run 25 seed 2834): when someone leaves a ride - taken off it, back to the waiting list,
-- or leaving on their own - the places of their trip stay on the ride's route. The route is otherwise rebuilt from the
-- requests on the ride, so the places of a request that left are kept here. A kept place nobody left on the ride needs
-- is marked "maybe_unneeded" in the route JSON (the driver decides), and the driver's notice says so.
-- Written only by _keep_request_stops() (internal); read only by the SECURITY DEFINER route builders.

create table public.ride_kept_stops (
  id uuid primary key default gen_random_uuid(),
  ride_id uuid not null references public.rides(id) on delete cascade,
  department_id uuid not null references public.departments(id),
  week_start date not null,
  request_id uuid not null references public.requests(id) on delete cascade,
  leg public.ride_leg not null check (leg in ('out', 'return')),
  "position" smallint not null,
  place_id uuid references public.destinations(id) on delete cascade,
  place_text text check (place_text is null or length(place_text) between 1 and 200),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint ride_kept_stops_week_fk foreign key (department_id, week_start) references public.weeks(department_id, week_start),
  constraint ride_kept_stops_place_ck check (place_id is null or place_text is null),
  unique (ride_id, request_id, leg, "position")
);
create index ride_kept_stops_ride_idx on public.ride_kept_stops (ride_id);
create index ride_kept_stops_request_idx on public.ride_kept_stops (request_id);
comment on table public.ride_kept_stops is
  'RM1: the route places of a request that left a ride, kept on that ride''s route. Internal (no browser access); written by _keep_request_stops().';

alter table public.ride_kept_stops enable row level security;
alter table public.ride_kept_stops force row level security;
-- no policies and no grants: only SECURITY DEFINER functions read or write it
revoke all on public.ride_kept_stops from public, anon, authenticated;

create trigger set_updated_at before update on public.ride_kept_stops
  for each row execute function public.set_updated_at();
create trigger audit_row after insert or delete or update on public.ride_kept_stops
  for each row execute function public.audit_row();
create trigger ride_rows_mark after insert or delete or update on public.ride_kept_stops
  for each row execute function public._ride_rows_mark_trg();

-- The places of a request as it rides this ride, kept on the ride (called just before the request leaves it).
create or replace function public._keep_request_stops(p_ride_id uuid, p_request_id uuid)
returns void
language plpgsql security definer
set search_path = public, pg_temp
as $$
declare r public.rides%rowtype; v_out boolean; v_ret boolean; v_swap boolean; l text; v_src public.ride_leg;
begin
  select * into r from public.rides where id = p_ride_id;
  if r.id is null then return; end if;
  select coalesce(bool_or(rr.covers_out), false), coalesce(bool_or(rr.covers_return), false) into v_out, v_ret
  from public.ride_requests rr where rr.ride_id = p_ride_id and rr.request_id = p_request_id;
  if not (v_out or v_ret) then return; end if;
  -- R6B5: a one-way request riding a round trip's way back in its own direction
  v_swap := public._merge_guest_swapped(p_ride_id, p_request_id);
  delete from public.ride_kept_stops where ride_id = p_ride_id and request_id = p_request_id;
  foreach l in array array['out', 'return'] loop
    continue when (l = 'out' and (not v_out or v_swap)) or (l = 'return' and not (v_ret or (v_swap and v_out)));
    v_src := case when v_swap then 'out' else l end::public.ride_leg;
    insert into public.ride_kept_stops (ride_id, department_id, week_start, request_id, leg, "position", place_id, place_text)
    select r.id, r.department_id, r.week_start, p_request_id, l::public.ride_leg, p."position", p.place_id, nullif(btrim(p.place_text), '')
    from public.request_leg_route_points(p_request_id, v_src) p
    where p.place_id is not null or nullif(btrim(p.place_text), '') is not null;
  end loop;
end $$;
revoke all on function public._keep_request_stops(uuid, uuid) from public, anon, authenticated;

-- The route JSON with every kept place nobody on the ride needs marked "maybe_unneeded": true. Needed = a rider added
-- to the ride (a "+ נוסעים" row) or a rider of a request still on it gets on or off there; the far end of the trip a
-- ride keeps for nobody (its requests all left) is needed while someone rides it without places of their own. The
-- ride's own start (way there) and end (way back) are never marked.
create or replace function public._route_kept_marks(p_ride_id uuid, p_route jsonb)
returns jsonb
language sql stable security definer
set search_path = public, pg_temp
as $$
  select case
    when p_route is null or jsonb_typeof(p_route) <> 'array'
      or not exists (select 1 from public.ride_kept_stops k where k.ride_id = p_ride_id) then p_route
    else (
      with gone as (
        select distinct k.request_id from public.ride_kept_stops k
         where k.ride_id = p_ride_id
           and not exists (select 1 from public.ride_requests rr where rr.ride_id = p_ride_id and rr.request_id = k.request_id)),
      no_requests as (select not exists (select 1 from public.ride_requests rr where rr.ride_id = p_ride_id) as v),
      wanted as (
        select x.leg, coalesce(x.pid::text, 't:' || lower(btrim(x.ptext))) as k
        from public.ride_passengers rp
        cross join lateral (values
          (case when rp.leg = 'return' then 'return' else 'out' end, rp.board_place_id, rp.board_place_text),
          (case when rp.leg = 'return' then 'return' else 'out' end, rp.alight_place_id, rp.alight_place_text),
          ('return', case when rp.leg = 'both' then rp.return_board_place_id end, case when rp.leg = 'both' then rp.return_board_place_text end),
          ('return', case when rp.leg = 'both' then rp.return_alight_place_id end, case when rp.leg = 'both' then rp.return_alight_place_text end)
        ) x(leg, pid, ptext)
        where rp.ride_id = p_ride_id
        union all
        select s.leg::text, coalesce(x.pid::text, 't:' || lower(btrim(x.ptext)))
        from public.request_rider_stops s
        join public.ride_requests rr on rr.request_id = s.request_id and rr.ride_id = p_ride_id
        cross join lateral (values (s.board_place_id, s.board_place_text), (s.alight_place_id, s.alight_place_text)) x(pid, ptext)
        where s.rides),
      -- riders with no places of their own on a leg ride it to its far end
      placeless as (
        select l.leg from (values ('out'), ('return')) l(leg)
        where exists (
          select 1 from public.ride_passengers rp
          where rp.ride_id = p_ride_id and (rp.leg::text = 'both' or rp.leg::text = l.leg)
            and case when l.leg = 'out' or rp.leg = 'return'
                     then rp.board_place_id is null and rp.board_place_text is null and rp.alight_place_id is null and rp.alight_place_text is null
                     else rp.return_board_place_id is null and rp.return_board_place_text is null
                          and rp.return_alight_place_id is null and rp.return_alight_place_text is null end)),
      last_ret as (select max((e ->> 'position')::int) as p from jsonb_array_elements(p_route) e where e ->> 'leg' = 'return')
      select jsonb_agg(case when
            (t.e ->> 'request_id') in (select g.request_id::text from gone g)
            and not (t.e ->> 'leg' = 'out' and (t.e ->> 'position')::int = 0)
            and not (t.e ->> 'leg' = 'return' and (t.e ->> 'position')::int = (select p from last_ret))
            and not exists (select 1 from wanted w where w.leg = t.e ->> 'leg'
                            and w.k = coalesce(nullif(t.e ->> 'place_id', ''), 't:' || lower(btrim(t.e ->> 'place_text'))))
            and not ((select v from no_requests)
                     and ((t.e ->> 'leg' = 'out' and t.e ->> 'kind' = 'destination') or (t.e ->> 'leg' = 'return' and t.e ->> 'kind' = 'origin'))
                     and exists (select 1 from placeless pl where pl.leg = t.e ->> 'leg'))
          then t.e || '{"maybe_unneeded": true}'::jsonb else t.e end order by t.ord)
      from jsonb_array_elements(p_route) with ordinality t(e, ord))
  end
$$;
revoke all on function public._route_kept_marks(uuid, jsonb) from public, anon, authenticated;

-- The kept places nobody on the ride needs, each place once, way there first (for the driver's notice).
create or replace function public._ride_kept_unneeded_names(p_ride_id uuid)
returns text[]
language sql stable security definer
set search_path = public, pg_temp
as $$
  select coalesce(array_agg(x.nm order by x.o), '{}'::text[]) from (
    select nm, min(o) as o from (
      select coalesce(e ->> 'name', e ->> 'place_text') as nm, t.ord as o
      from jsonb_array_elements(public._route_kept_marks(p_ride_id,
             coalesce((select jsonb_agg(jsonb_build_object('leg', r.leg, 'position', r."position", 'place_id', r.place_id,
                 'place_text', r.place_text, 'name', d.name, 'request_id', r.request_id, 'kind', r.kind)
                 order by r.leg::text, r."position")
               from public._ride_route(p_ride_id) r left join public.destinations d on d.id = r.place_id), '[]'::jsonb)))
           with ordinality t(e, ord)
      where (e ->> 'maybe_unneeded')::boolean) y
    where nm is not null and btrim(nm) <> ''
    group by nm) x
$$;
revoke all on function public._ride_kept_unneeded_names(uuid) from public, anon, authenticated;

CREATE OR REPLACE FUNCTION "public"."_ride_rows_mark_trg"() RETURNS "trigger"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public', 'pg_temp'
    AS $$
begin
  case tg_table_name
  when 'rides' then
    if tg_op in ('UPDATE', 'DELETE') then
      perform public._ride_rows_mark(array[old.id]);
      perform public._ride_rows_mark_car_week(old.department_id, old.car_id, old.week_start);
    end if;
    if tg_op in ('INSERT', 'UPDATE') then
      perform public._ride_rows_mark(array[new.id]);
      if tg_op = 'INSERT' or (old.car_id, old.week_start) is distinct from (new.car_id, new.week_start) then
        perform public._ride_rows_mark_car_week(new.department_id, new.car_id, new.week_start);
      end if;
    end if;
  when 'ride_requests' then
    -- the ride itself, and every other ride of the request (a request's leg / route on one ride reads its others)
    if tg_op in ('UPDATE', 'DELETE') then
      perform public._ride_rows_mark(array[old.ride_id]);
      perform public._ride_rows_mark_requests(array[old.request_id]);
    end if;
    if tg_op in ('INSERT', 'UPDATE') then
      perform public._ride_rows_mark(array[new.ride_id]);
      perform public._ride_rows_mark_requests(array[new.request_id]);
    end if;
  when 'requests' then
    if tg_op = 'UPDATE' and old is not distinct from new then return null; end if;
    perform public._ride_rows_mark_requests(array[coalesce(new.id, old.id)]);
  when 'request_stops', 'request_companions', 'request_children' then
    perform public._ride_rows_mark_requests(array_remove(array[
      case when tg_op <> 'INSERT' then old.request_id end,
      case when tg_op <> 'DELETE' then new.request_id end], null));
  when 'request_rider_stops' then
    perform public._ride_rows_mark_requests(array_remove(array[
      case when tg_op <> 'INSERT' then old.request_id end,
      case when tg_op <> 'DELETE' then new.request_id end], null));
  when 'car_seat_configs' then
    perform public._ride_rows_mark(array(select r.id from public.rides r
      where r.status <> 'cancelled'
        and r.car_id in (case when tg_op <> 'INSERT' then old.car_id end, case when tg_op <> 'DELETE' then new.car_id end)));
  when 'ride_passengers', 'ride_kept_stops' then
    perform public._ride_rows_mark(array_remove(array[
      case when tg_op <> 'INSERT' then old.ride_id end,
      case when tg_op <> 'DELETE' then new.ride_id end], null));
  when 'children' then
    if tg_op = 'UPDATE' and old.full_name is not distinct from new.full_name then return null; end if;
    perform public._ride_rows_mark(public._ride_rows_not_archived(array(
      select rr.ride_id from public.request_children rc join public.ride_requests rr on rr.request_id = rc.request_id
       where rc.child_id = coalesce(new.id, old.id))));
  when 'profiles' then
    if old.full_name is not distinct from new.full_name then return null; end if;
    perform public._ride_rows_mark(public._ride_rows_not_archived(array(
      select r.id from public.rides r where r.driver_id = new.id
      union
      select rr.ride_id from public.requests q join public.ride_requests rr on rr.request_id = q.id
       where q.requester_id = new.id
      union
      select rr.ride_id from public.request_companions rc join public.ride_requests rr on rr.request_id = rc.request_id
       where rc.profile_id = new.id)));
  when 'ride_types' then
    if old.code is not distinct from new.code then return null; end if;
    perform public._ride_rows_mark(public._ride_rows_not_archived(array(
      select rr.ride_id from public.requests q join public.ride_requests rr on rr.request_id = q.id
       where q.ride_type_id = new.id)));
  when 'destinations', 'place_distances' then
    if tg_op <> 'INSERT' then perform public._ride_rows_mark_department(old.department_id); end if;
    if tg_op <> 'DELETE' and (tg_op = 'INSERT' or new.department_id is distinct from old.department_id) then
      perform public._ride_rows_mark_department(new.department_id);
    end if;
  when 'departments' then
    if old.home_destination_id is not distinct from new.home_destination_id then return null; end if;
    perform public._ride_rows_mark_department(new.id);
  when 'department_settings' then
    if tg_op = 'UPDATE'
       and (old.stop_minutes, old.travel_margin_percent,
            old.rush_morning_start, old.rush_morning_end, old.rush_morning_percent,
            old.rush_afternoon_start, old.rush_afternoon_end, old.rush_afternoon_percent)
           is not distinct from
           (new.stop_minutes, new.travel_margin_percent,
            new.rush_morning_start, new.rush_morning_end, new.rush_morning_percent,
            new.rush_afternoon_start, new.rush_afternoon_end, new.rush_afternoon_percent) then
      return null;
    end if;
    perform public._ride_rows_mark_department(coalesce(new.department_id, old.department_id));
  end case;
  return null;
end $$;


CREATE OR REPLACE FUNCTION "public"."_ride_route_with"("p_ride_id" "uuid", "p_extra_request" "uuid", "p_extra_leg" "public"."ride_leg", "p_chain" "jsonb") RETURNS TABLE("leg" "public"."ride_leg", "position" integer, "place_id" "uuid", "place_text" "text", "request_id" "uuid", "kind" "text", "eta" timestamp with time zone, "refused" "text")
    LANGUAGE "plpgsql" STABLE SECURITY DEFINER
    SET "search_path" TO 'public', 'pg_temp'
    AS $$
#variable_conflict use_column
declare
  v_ride public.rides%rowtype;
  v_base uuid; v_out boolean; v_ret boolean;
  v_stop_min int;
  v_leg text;
  v_route jsonb; g record;
  v_board int; v_tmp record; v_refused text;
  v_n int; i int; v_t timestamptz; v_e jsonb; v_prev_id uuid; v_cur_id uuid;
  v_b_id uuid; v_b_text text; v_a_id uuid; v_a_text text; v_covers boolean; v_swap boolean; v_fwd boolean;
  v_chain_req uuid; v_chain_side text; v_p jsonb;
  v_phantom uuid; kg record; v_kb record; v_ka record;
begin
  select * into v_ride from public.rides r where r.id = p_ride_id;
  if v_ride.id is null then return; end if;
  select coalesce(ds.stop_minutes, 5) into v_stop_min from public.department_settings ds where ds.department_id = v_ride.department_id;
  v_stop_min := coalesce(v_stop_min, 5);

  -- CM1 phase 2: a chained ride - the base trip's route with the chained (short) trip joined before or after it
  if p_chain is not null and jsonb_typeof(p_chain) = 'object' then
    v_chain_req := (p_chain ->> 'request_id')::uuid; v_chain_side := p_chain ->> 'side';
    v_base := (p_chain ->> 'base_request_id')::uuid;
    v_ride.starts_at := coalesce((p_chain ->> 'starts_at')::timestamptz, v_ride.starts_at);
    v_ride.ends_at := coalesce((p_chain ->> 'ends_at')::timestamptz, v_ride.ends_at);
  else
    select rr.request_id, rr.chain into v_chain_req, v_chain_side from public.ride_requests rr
     where rr.ride_id = p_ride_id and rr.chain is not null order by rr.request_id limit 1;
    select rr.request_id into v_base from public.ride_requests rr
     where rr.ride_id = p_ride_id and rr.request_id is distinct from v_chain_req
     order by (rr.role = 'driver') desc, rr.created_at, rr.request_id limit 1;
    if v_base is null then
      v_chain_req := null; v_chain_side := null;
      select rr.request_id into v_base from public.ride_requests rr where rr.ride_id = p_ride_id
      order by (rr.role = 'driver') desc, rr.created_at, rr.request_id limit 1;
    end if;
  end if;

  -- RM1 (owner 2026-12-04): nobody left on the ride is travelling on a request of their own - the ride keeps the route
  -- of the trip it was for (the request that left first), its places kept as they were
  if v_base is null then
    select k.request_id into v_phantom from public.ride_kept_stops k
     where k.ride_id = p_ride_id
       and not exists (select 1 from public.ride_requests rx where rx.ride_id = p_ride_id and rx.request_id = k.request_id)
     group by k.request_id order by min(k.created_at), k.request_id limit 1;
  end if;

  if v_base is null and v_phantom is null then
    leg := 'out'; "position" := 0; place_id := v_ride.origin_id; place_text := null; request_id := null; kind := 'origin'; eta := v_ride.starts_at; refused := null;
    return next;
    "position" := 1; place_id := v_ride.destination_id; kind := 'destination'; eta := v_ride.ends_at;
    return next;
    return;
  end if;

  if v_phantom is not null then
    select coalesce(bool_or(k.leg = 'out'), false), coalesce(bool_or(k.leg = 'return'), false) into v_out, v_ret
    from public.ride_kept_stops k where k.ride_id = p_ride_id and k.request_id = v_phantom;
  else
    select coalesce(bool_or(rr.covers_out), false), coalesce(bool_or(rr.covers_return), false) into v_out, v_ret
    from public.ride_requests rr where rr.ride_id = p_ride_id and rr.request_id = v_base;
  end if;
  if v_chain_req is not null then v_out := true; v_ret := true; end if;   -- a chain's base rides both ways

  foreach v_leg in array array['out', 'return'] loop
    if (v_leg = 'out' and not v_out) or (v_leg = 'return' and not v_ret) then continue; end if;

    select coalesce(jsonb_agg(jsonb_build_object('place_id', p.place_id, 'place_text', p.place_text,
        'request_id', v_base,
        'kind', case when p."position" = 0 then 'origin'
                     when p."position" = (select max(p2."position") from public.request_leg_route_points(v_base, v_leg::public.ride_leg) p2) then 'destination'
                     else 'stop' end) order by p."position"), '[]'::jsonb)
      into v_route
    from public.request_leg_route_points(v_base, v_leg::public.ride_leg) p;
    if v_phantom is not null then
      select coalesce(jsonb_agg(jsonb_build_object('place_id', k.place_id, 'place_text', k.place_text, 'request_id', v_phantom,
          'kind', case when k."position" = x.lo then 'origin' when k."position" = x.hi then 'destination' else 'stop' end)
          order by k."position"), '[]'::jsonb)
        into v_route
      from public.ride_kept_stops k
      cross join (select min(k2."position") as lo, max(k2."position") as hi from public.ride_kept_stops k2
                   where k2.ride_id = p_ride_id and k2.request_id = v_phantom and k2.leg = v_leg::public.ride_leg) x
      where k.ride_id = p_ride_id and k.request_id = v_phantom and k.leg = v_leg::public.ride_leg;
    end if;
    if jsonb_array_length(v_route) < 2 then continue; end if;

    -- before: out = [start] ++ the chained trip's way there (its stops, its far end) ++ the base's way there;
    -- after: return = the base's way back without its end ++ the chained trip's way there and back after its start ++ [end].
    -- The shared start / end place stays the base's (both trips start from the same place).
    -- CM1 phase 3: before_via also drives the chained trip's way back (to the start again, a stop of the chained trip)
    -- before the base's way there; after_via drives from the base's far end to the start first (a stop), then the
    -- chained trip's way there and back.
    if v_chain_req is not null and v_leg = 'out' and v_chain_side like 'before%' then
      select coalesce(jsonb_agg(y.e order by y.part, y.pos), '[]'::jsonb) into v_p from (
        select 1 as part, p."position" as pos,
               jsonb_build_object('place_id', p.place_id, 'place_text', p.place_text, 'request_id', v_chain_req,
                 'kind', case when p."position" = x.m then 'alight' else 'stop' end) as e
          from public.request_leg_route_points(v_chain_req, 'out') p
          cross join (select max(p2."position") as m from public.request_leg_route_points(v_chain_req, 'out') p2) x
         where p."position" > 0
        union all
        select 2, p."position",
               jsonb_build_object('place_id', p.place_id, 'place_text', p.place_text, 'request_id', v_chain_req, 'kind', 'stop')
          from public.request_leg_route_points(v_chain_req, 'return') p
         where v_chain_side = 'before_via' and p."position" > 0) y;
      v_route := jsonb_build_array(v_route -> 0) || v_p || (v_route - 0);
    elsif v_chain_req is not null and v_leg = 'return' and v_chain_side like 'after%' then
      select coalesce(jsonb_agg(y.e order by y.part, y.pos), '[]'::jsonb) into v_p from (
        select 1 as part, p."position" as pos,
               jsonb_build_object('place_id', p.place_id, 'place_text', p.place_text, 'request_id', v_chain_req,
                 'kind', case when p."position" = x.m then 'board' else 'stop' end) as e
          from public.request_leg_route_points(v_chain_req, 'out') p
          cross join (select max(p2."position") as m from public.request_leg_route_points(v_chain_req, 'out') p2) x
         where p."position" > case when v_chain_side = 'after_via' then -1 else 0 end
        union all
        select 2, p."position",
               jsonb_build_object('place_id', p.place_id, 'place_text', p.place_text, 'request_id', v_chain_req, 'kind', 'stop')
          from public.request_leg_route_points(v_chain_req, 'return') p
          cross join (select max(p2."position") as m from public.request_leg_route_points(v_chain_req, 'return') p2) x
         where p."position" > 0 and p."position" < x.m) y;
      v_route := (v_route - (-1)) || v_p || jsonb_build_array(v_route -> (-1));
    end if;

    v_refused := null;
    for g in
      select q.id, q.origin_id, q.origin_text, q.destination_id, q.destination_text,
             bool_or(rr.covers_out) as c_out, bool_or(rr.covers_return) as c_ret, min(rr.created_at) as first_at
      from public.ride_requests rr join public.requests q on q.id = rr.request_id
      where rr.ride_id = p_ride_id and rr.request_id <> v_base and rr.request_id is distinct from v_chain_req
      group by q.id, q.origin_id, q.origin_text, q.destination_id, q.destination_text
      union all
      select q.id, q.origin_id, q.origin_text, q.destination_id, q.destination_text,
             (p_extra_leg in ('out', 'both')), (p_extra_leg in ('return', 'both')), 'infinity'::timestamptz
      from public.requests q
      where q.id = p_extra_request and q.id <> v_base and q.id is distinct from v_chain_req
        and not exists (select 1 from public.ride_requests rx where rx.ride_id = p_ride_id and rx.request_id = q.id)
      order by first_at, id
    loop
      -- R6B5: a one-way request that is exactly the reverse of a round-trip host rides the host's RETURN leg
      -- (boards at the out leg's end, alights at the return leg's end), in its own direction.
      v_swap := public._merge_guest_swapped(p_ride_id, g.id);
      if v_swap and v_leg = 'out' then continue; end if;
      v_covers := case when v_swap then (v_leg = 'return' and (g.c_out or g.c_ret))
                       when v_leg = 'out' then g.c_out else g.c_ret end;
      if not v_covers then continue; end if;
      v_fwd := v_leg = 'out' or v_swap;
      if v_fwd then
        v_b_id := g.origin_id; v_b_text := g.origin_text; v_a_id := g.destination_id; v_a_text := g.destination_text;
      else
        v_b_id := g.destination_id; v_b_text := g.destination_text; v_a_id := g.origin_id; v_a_text := g.origin_text;
      end if;
      select * into v_tmp from public._route_add_place(v_route, v_b_id, v_b_text, g.id, 'board', 0);
      if v_tmp.o_idx < 0 then
        v_refused := coalesce(v_refused, 'merge_boards_at_end');
        continue; -- this guest is left off the route; the refusal is reported on the leg
      end if;
      v_route := v_tmp.o_route; v_board := v_tmp.o_idx;
      select * into v_tmp from public._route_add_place(v_route, v_a_id, v_a_text, g.id, 'alight', v_board);
      if v_tmp.o_idx >= 0 then v_route := v_tmp.o_route; end if;
    end loop;

    -- RM1: the places of someone who left the ride stay on it (where they boarded and got off, as a guest's would);
    -- a place inserted for them is a plain stop. ride_kept_unneeded() tells which of them nobody on the ride needs.
    for kg in
      select k.request_id from public.ride_kept_stops k
       where k.ride_id = p_ride_id and k.leg = v_leg::public.ride_leg and k.request_id is distinct from v_phantom
         and k.request_id is distinct from p_extra_request
         and not exists (select 1 from public.ride_requests rx where rx.ride_id = p_ride_id and rx.request_id = k.request_id)
       group by k.request_id order by min(k.created_at), k.request_id
    loop
      select k.place_id, k.place_text into v_kb from public.ride_kept_stops k
       where k.ride_id = p_ride_id and k.request_id = kg.request_id and k.leg = v_leg::public.ride_leg order by k."position" limit 1;
      select k.place_id, k.place_text into v_ka from public.ride_kept_stops k
       where k.ride_id = p_ride_id and k.request_id = kg.request_id and k.leg = v_leg::public.ride_leg order by k."position" desc limit 1;
      select * into v_tmp from public._route_add_place(v_route, v_kb.place_id, v_kb.place_text, kg.request_id, 'board', 0);
      continue when v_tmp.o_idx < 0;
      v_route := v_tmp.o_route; v_board := v_tmp.o_idx;
      if v_route -> (v_board - 1) ->> 'request_id' = kg.request_id::text then
        v_route := jsonb_set(v_route, array[(v_board - 1)::text, 'kind'], '"stop"'::jsonb);
      end if;
      select * into v_tmp from public._route_add_place(v_route, v_ka.place_id, v_ka.place_text, kg.request_id, 'alight', v_board);
      if v_tmp.o_idx >= 0 then
        v_route := v_tmp.o_route;
        if v_route -> (v_tmp.o_idx - 1) ->> 'request_id' = kg.request_id::text then
          v_route := jsonb_set(v_route, array[(v_tmp.o_idx - 1)::text, 'kind'], '"stop"'::jsonb);
        end if;
      end if;
    end loop;

    v_n := jsonb_array_length(v_route);
    if v_leg = 'out' then
      v_t := v_ride.starts_at;
      for i in 1 .. v_n loop
        v_e := v_route -> (i - 1);
        v_cur_id := nullif(v_e ->> 'place_id', '')::uuid;
        if i > 1 then
          v_t := v_t + make_interval(mins => (case when i > 2 then v_stop_min else 0 end)
            + public._route_hop_minutes(v_prev_id, v_cur_id));
        end if;
        leg := 'out'; "position" := i - 1; place_id := v_cur_id; place_text := nullif(v_e ->> 'place_text', '');
        request_id := nullif(v_e ->> 'request_id', '')::uuid; kind := v_e ->> 'kind'; eta := v_t; refused := v_refused;
        return next;
        v_prev_id := v_cur_id;
      end loop;
    else
      v_t := v_ride.ends_at;
      for i in reverse v_n .. 1 loop
        v_e := v_route -> (i - 1);
        v_cur_id := nullif(v_e ->> 'place_id', '')::uuid;
        if i < v_n then
          v_t := v_t - make_interval(mins => (case when i + 1 < v_n then v_stop_min else 0 end)
            + public._route_hop_minutes(v_cur_id, v_prev_id));
        end if;
        leg := 'return'; "position" := i - 1; place_id := v_cur_id; place_text := nullif(v_e ->> 'place_text', '');
        request_id := nullif(v_e ->> 'request_id', '')::uuid; kind := v_e ->> 'kind'; eta := v_t; refused := v_refused;
        return next;
        v_prev_id := v_cur_id;
      end loop;
    end if;
  end loop;
end;
$$;


CREATE OR REPLACE FUNCTION "public"."ride_route_json"("p_ride_id" "uuid") RETURNS "jsonb"
    LANGUAGE "sql" STABLE SECURITY DEFINER
    SET "search_path" TO 'public', 'pg_temp'
    AS $$
  -- REQ item 249 (b)/(c): the route's ~hours count the margin and rush hours (display only)
  select case when public._ride_route_visible(p_ride_id) then
    public._route_kept_marks(p_ride_id, public._route_eta_shown_if_middle(
      coalesce((select jsonb_agg(jsonb_build_object('leg', r.leg, 'position', r."position", 'place_id', r.place_id,
          'place_text', r.place_text, 'name', d.name, 'request_id', r.request_id, 'kind', r.kind, 'eta', r.eta)
          order by r.leg::text, r."position")
        from public._ride_route(p_ride_id) r left join public.destinations d on d.id = r.place_id), '[]'::jsonb),
      x.department_id, x.starts_at, x.ends_at))
    else '[]'::jsonb end
  from public.rides x where x.id = p_ride_id;
$$;


CREATE OR REPLACE FUNCTION "public"."ride_routes_json"("p_ride_ids" "uuid"[]) RETURNS TABLE("ride_id" "uuid", "route" "jsonb")
    LANGUAGE "sql" STABLE SECURITY DEFINER
    SET "search_path" TO 'public', 'pg_temp'
    AS $$
  with
  r as (
    select x.id, x.department_id, x.week_start, x.status, x.starts_at, x.ends_at, x.origin_id, x.destination_id,
           (x.starts_at at time zone 'Asia/Jerusalem')::date as day
      from public.rides x where x.id = any(p_ride_ids)
  ),
  me as (select (select auth.uid()) is null as service, public.is_approved() as approved),
  wk as (
    select w.department_id, w.week_start, public.can_manage_week(w.department_id, w.week_start) as manages
      from (select distinct r.department_id, r.week_start from r) w
  ),
  dy as (
    select y.department_id, y.week_start, y.day, public.is_day_public(y.department_id, y.week_start, y.day) as public_day
      from (select distinct r.department_id, r.week_start, r.day from r, me where not me.service and me.approved) y
  ),
  vis as (
    select r.*
      from r
      cross join me
      join wk on wk.department_id = r.department_id and wk.week_start = r.week_start
      left join dy on dy.department_id = r.department_id and dy.week_start = r.week_start and dy.day = r.day
     where me.service or wk.manages or (me.approved and r.status <> 'draft' and coalesce(dy.public_day, false))
  ),
  -- the base request: the one `_ride_route_with` builds the route from
  base as (
    select v.id as ride_id, b.request_id
      from vis v
      left join lateral (
        select rr.request_id from public.ride_requests rr where rr.ride_id = v.id
         order by (rr.role = 'driver') desc, rr.created_at, rr.request_id limit 1) b on true
  ),
  -- a ride carrying any other request has guests: the full route builder
  guested as (
    select b.ride_id from base b
     where (b.request_id is not null
            and exists (select 1 from public.ride_requests rr where rr.ride_id = b.ride_id and rr.request_id <> b.request_id))
        -- RM1: a ride keeping the places of someone who left
        or exists (select 1 from public.ride_kept_stops k where k.ride_id = b.ride_id)
  ),
  legs as (
    select b.ride_id, b.request_id, l.leg
      from base b
      join lateral (
        select coalesce(bool_or(rr.covers_out), false) as c_out, coalesce(bool_or(rr.covers_return), false) as c_ret
          from public.ride_requests rr where rr.ride_id = b.ride_id and rr.request_id = b.request_id) c on true
      cross join lateral (values ('out'::public.ride_leg), ('return'::public.ride_leg)) l(leg)
     where b.request_id is not null and b.ride_id not in (select g.ride_id from guested g)
       and ((l.leg = 'out' and c.c_out) or (l.leg = 'return' and c.c_ret))
  ),
  -- `request_leg_route_points`: start (0), the leg's active stops, end (stop count + 1)
  pts as (
    select lg.ride_id, lg.request_id, lg.leg, p.stored_pos, p.place_id, nullif(p.place_text, '') as place_text
      from legs lg
      join public.requests q on q.id = lg.request_id
      cross join lateral (
        select 0 as stored_pos,
               case when lg.leg = 'out' then q.origin_id else q.destination_id end as place_id,
               case when lg.leg = 'out' then q.origin_text else q.destination_text end as place_text
        union all
        select s."position", s.place_id, s.place_text
          from public.request_stops s
         where s.request_id = q.id and s.leg = lg.leg and (lg.leg = 'out' or q.return_at is not null)
        union all
        select (select count(*) from public.request_stops s
                 where s.request_id = q.id and s.leg = lg.leg and (lg.leg = 'out' or q.return_at is not null))::int + 1,
               case when lg.leg = 'out' then q.destination_id else q.origin_id end,
               case when lg.leg = 'out' then q.destination_text else q.origin_text end) p
  ),
  seq as (
    select p.*,
           (row_number() over w)::int as i,
           count(*) over (partition by p.ride_id, p.leg) as n,
           max(p.stored_pos) over (partition by p.ride_id, p.leg) as max_pos,
           lag(p.place_id) over w as prev_id,
           lead(p.place_id) over w as next_id
      from pts p
    window w as (partition by p.ride_id, p.leg order by p.stored_pos)
  ),
  pairs as (
    select distinct case when s.leg = 'out' then s.prev_id else s.place_id end as from_id,
                    case when s.leg = 'out' then s.place_id else s.next_id end as to_id
      from seq s
     where (s.leg = 'out' and s.i > 1) or (s.leg = 'return' and s.i < s.n)
  ),
  -- `_route_hop_minutes`, once per pair
  hop as materialized (
    select pr.from_id, pr.to_id,
           case when pr.from_id is null or pr.to_id is null then 60
                else greatest(coalesce((select t.travel_minutes from public.place_travel(pr.from_id, pr.to_id) t), 60), 0) end as m
      from pairs pr
  ),
  timed as (
    select s.*,
           coalesce(h.m, 0) as hop_m,
           coalesce(ds.stop_minutes, 5) as stop_min
      from seq s
      join vis v on v.id = s.ride_id
      left join public.department_settings ds on ds.department_id = v.department_id
      left join hop h on not (h.from_id is distinct from case when s.leg = 'out' then s.prev_id else s.place_id end)
                     and not (h.to_id is distinct from case when s.leg = 'out' then s.place_id else s.next_id end)
                     and ((s.leg = 'out' and s.i > 1) or (s.leg = 'return' and s.i < s.n))
  ),
  simple_rows as (
    -- out: start + every hop so far + a stop at each place passed; return: end - every hop still ahead - stops ahead
    select t.ride_id, t.leg, t.i - 1 as "position", t.place_id, t.place_text, t.request_id,
           case when t.stored_pos = 0 then 'origin' when t.stored_pos = t.max_pos then 'destination' else 'stop' end as kind,
           case when t.leg = 'out'
                then v.starts_at + make_interval(mins => (sum(t.hop_m) over (partition by t.ride_id, t.leg order by t.i))::int
                                                          + t.stop_min * greatest(t.i - 2, 0))
                else v.ends_at - make_interval(mins => (sum(t.hop_m) over (partition by t.ride_id, t.leg order by t.i desc))::int
                                                        + t.stop_min * greatest(t.n::int - 1 - t.i, 0))
           end as eta
      from timed t join vis v on v.id = t.ride_id
    union all
    -- a ride serving no request: its own origin and destination
    select b.ride_id, 'out'::public.ride_leg, e.pos, e.place_id, null::text, null::uuid, e.kind, e.eta
      from base b join vis v on v.id = b.ride_id
      cross join lateral (values (0, v.origin_id, 'origin', v.starts_at), (1, v.destination_id, 'destination', v.ends_at)) e(pos, place_id, kind, eta)
     where b.request_id is null and b.ride_id not in (select g.ride_id from guested g)
  ),
  simple_json as (
    select sr.ride_id,
           jsonb_agg(jsonb_build_object('leg', sr.leg, 'position', sr."position", 'place_id', sr.place_id,
               'place_text', sr.place_text, 'name', d.name, 'request_id', sr.request_id, 'kind', sr.kind, 'eta', sr.eta)
               order by sr.leg::text, sr."position") as route
      from simple_rows sr left join public.destinations d on d.id = sr.place_id
     group by sr.ride_id
  )
  select r.id,
         -- REQ item 249 (b)/(c): the route's ~hours count the margin and rush hours (display only); only a route with
         -- places in the middle is re-timed (PF1: the others skip the department lookup)
         public._route_kept_marks(r.id, public._route_eta_shown_if_middle(case when v.id is null then '[]'::jsonb
              when g.ride_id is not null then
                coalesce((select jsonb_agg(jsonb_build_object('leg', rt.leg, 'position', rt."position", 'place_id', rt.place_id,
                    'place_text', rt.place_text, 'name', d.name, 'request_id', rt.request_id, 'kind', rt.kind, 'eta', rt.eta)
                    order by rt.leg::text, rt."position")
                  from public._ride_route(r.id) rt left join public.destinations d on d.id = rt.place_id), '[]'::jsonb)
              else coalesce(sj.route, '[]'::jsonb) end, v.department_id, v.starts_at, v.ends_at))
    from r
    left join vis v on v.id = r.id
    left join guested g on g.ride_id = r.id
    left join simple_json sj on sj.ride_id = r.id;
$$;


-- the stored ride rows carry the route (SW1): rebuild them once
select public.ride_rows_rebuild_all();
