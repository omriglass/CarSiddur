-- DP1-2 (owner 2026-11-26, production 30.11): one person on two requests of a ride - e.g. a named companion who also
-- rides on their own request - counts once. The server's seat checks already did (`_ride_seat_dupes`, CM1); the seats
-- per stretch (`ride_stretches`: free seats, missing seats, "+ נוסעים" room) and the people list did not, so the app
-- showed a full car and refused a fifth person on a five-seat car carrying four.
--   * `_ride_leg_riders`: a person already seated on another of the leg's requests takes no second seat.
--   * `_board_rows_build` and `v_board_rides`: the people list shows that person once per way; `served[].requester_id` for the board's
--     and the solver bridge's seat sums.
-- DP1-3: `submit_request` asks (`person_busy`) when a newly named companion already has a request or ride at these hours.

CREATE OR REPLACE FUNCTION "public"."_ride_leg_riders"("p_ride_id" "uuid", "p_leg" "public"."ride_leg", "p_with_passengers" boolean DEFAULT false) RETURNS "jsonb"
    LANGUAGE "plpgsql" STABLE SECURITY DEFINER
    SET "search_path" TO 'public', 'pg_temp'
    AS $$
declare
  v_route jsonb;
  v_n int;
  v_base uuid;
  v_base_idx int[];
  v_riders jsonb := '[]'::jsonb;
  q record; s record; p record;
  v_b int; v_a int; v_from int; v_to int;
  v_rows jsonb;
  v_less_a int; v_less_c int; v_less_b int;
  v_key text;
  v_bid uuid; v_btext text; v_aid uuid; v_atext text;
  v_dup_a int; v_dup_c int;
  v_chain_req uuid; v_chain_side text; v_via int; v_shared text[]; v_req_shared boolean; v_split jsonb; v_split_a int; v_split_c int;
  v_rest int; v_vb int; v_va int; v_pk text;
  v_dupkeys jsonb; v_dk text[]; v_dpk text;
begin
  select coalesce(jsonb_agg(jsonb_build_object('place_id', r.place_id, 'place_text', r.place_text, 'request_id', r.request_id, 'kind', r.kind)
           order by r."position"), '[]'::jsonb)
    into v_route from public._ride_route(p_ride_id) r where r.leg = p_leg;
  v_n := jsonb_array_length(v_route);
  if v_n < 2 then return jsonb_build_object('points', greatest(v_n, 2), 'riders', '[]'::jsonb); end if;

  select rr.request_id into v_base from public.ride_requests rr where rr.ride_id = p_ride_id
   order by (rr.role = 'driver') desc, rr.created_at, rr.request_id limit 1;
  -- route index of each of the base request's own points (origin, its stops, destination), in order
  select array_agg(e.i - 1 order by e.i) into v_base_idx
    from jsonb_array_elements(v_route) with ordinality e(v, i)
   where (e.v ->> 'request_id')::uuid = v_base and e.v ->> 'kind' in ('origin', 'stop', 'destination');
  -- CM1 phase 3: a chain that passes the start place again on this leg - the base trip's people who are not on the
  -- chained trip get on there (before_via, the way there) / off there (after_via, the way back)
  select rr.request_id, rr.chain into v_chain_req, v_chain_side from public.ride_requests rr
   where rr.ride_id = p_ride_id and rr.chain like '%\_via' order by rr.request_id limit 1;
  if v_chain_req is not null and ((p_leg = 'out' and v_chain_side = 'before_via') or (p_leg = 'return' and v_chain_side = 'after_via')) then
    select case when v_chain_side = 'before_via' then max(e.i - 1) else min(e.i - 1) end into v_via
      from jsonb_array_elements(v_route) with ordinality e(v, i) where (e.v ->> 'request_id')::uuid = v_chain_req;
    select public._request_person_keys(v_chain_req)
           || coalesce((select array['p:' || r.driver_id] from public.rides r where r.id = p_ride_id and r.driver_id is not null), '{}'::text[])
      into v_shared;
    if v_via is null or v_via <= 0 or v_via >= v_n - 1 then v_via := null; end if;
  end if;

  -- DP1-2 (owner 2026-11-26): one person counts once on a leg. A named person (requester, companion, child) on two of
  -- the leg's requests takes their seat on one of them only: their own request first, then the base trip, then by id.
  -- Chained trips keep their own rule (CM1 phase 2 below).
  select coalesce(jsonb_object_agg(d.request_id::text, d.keys), '{}'::jsonb) into v_dupkeys
    from (select x.request_id, jsonb_agg(x.k order by x.k) as keys
            from (select o.request_id, o.k,
                         row_number() over (partition by o.k order by o.is_req desc, (o.request_id = v_base) desc, o.request_id) as rn
                    from (select distinct rr.request_id, 'p:' || q0.requester_id as k, true as is_req
                            from public.ride_requests rr join public.requests q0 on q0.id = rr.request_id
                           where rr.ride_id = p_ride_id and rr.chain is null
                             and public._rr_on_leg(p_leg::text, rr.covers_out, rr.covers_return, rr.chain)
                          union
                          select distinct rr.request_id, 'p:' || rc.profile_id, false
                            from public.ride_requests rr join public.request_companions rc on rc.request_id = rr.request_id
                           where rr.ride_id = p_ride_id and rr.chain is null
                             and public._rr_on_leg(p_leg::text, rr.covers_out, rr.covers_return, rr.chain)
                          union
                          select distinct rr.request_id, 'c:' || ch.child_id, false
                            from public.ride_requests rr join public.request_children ch on ch.request_id = rr.request_id
                           where rr.ride_id = p_ride_id and rr.chain is null
                             and public._rr_on_leg(p_leg::text, rr.covers_out, rr.covers_return, rr.chain)) o) x
           where x.rn > 1
           group by x.request_id) d;

  for q in
    select x.id, x.requester_id, x.depart_at, x.adults, x.child_seats, x.boosters, x.origin_id, x.origin_text, x.destination_id, x.destination_text,
           coalesce(cardinality(x.guest_passenger_names), 0) as gn,
           (select count(*) from public.request_companions rc where rc.request_id = x.id)::int as cn
      from public.requests x
     where x.id in (select rr.request_id from public.ride_requests rr where rr.ride_id = p_ride_id
                     and public._rr_on_leg(p_leg::text, rr.covers_out, rr.covers_return, rr.chain))   -- CM1: a chained trip, its own leg only
     order by x.id
  loop
    -- this request's span on the ride route
    if q.id = v_base then
      v_from := 0; v_to := v_n - 1;
    else
      select min(e.i - 1) into v_b from jsonb_array_elements(v_route) with ordinality e(v, i)
       where e.i < v_n and (((e.v ->> 'request_id')::uuid = q.id and e.v ->> 'kind' = 'board')
          or (e.v ->> 'place_id')::uuid = case when p_leg = 'out' then q.origin_id else q.destination_id end);
      select min(e.i - 1) into v_a from jsonb_array_elements(v_route) with ordinality e(v, i)
       where e.i - 1 > coalesce(v_b, 0) and (((e.v ->> 'request_id')::uuid = q.id and e.v ->> 'kind' = 'alight')
          or (e.v ->> 'place_id')::uuid = case when p_leg = 'out' then q.destination_id else q.origin_id end);
      if v_b is null or v_a is null then v_from := 0; v_to := v_n - 1; else v_from := v_b; v_to := v_a; end if;
    end if;

    -- the rider rows that still describe someone on this request
    select coalesce(jsonb_agg(to_jsonb(r) order by r.rider_key), '[]'::jsonb) into v_rows
      from public.request_rider_stops r
     where r.request_id = q.id and r.leg = p_leg
       and ((r.rider_key like 'companion:%' and exists (select 1 from public.request_companions rc
               where rc.request_id = q.id and rc.profile_id = substr(r.rider_key, 11)::uuid))
         or (r.rider_key like 'child:%' and exists (select 1 from public.request_children ch
               where ch.request_id = q.id and ch.child_id = substr(r.rider_key, 7)::uuid))
         or (r.rider_key like 'guest:%' and substr(r.rider_key, 7)::int <= greatest(q.adults - 1 - q.cn, q.gn, 0)));

    select least(coalesce(sum(case when x ->> 'seat_kind' = 'adult' then 1 else 0 end), 0)::int, q.adults),
           least(coalesce(sum(case when x ->> 'seat_kind' = 'child_seat' then 1 else 0 end), 0)::int, q.child_seats),
           least(coalesce(sum(case when x ->> 'seat_kind' = 'booster' then 1 else 0 end), 0)::int, q.boosters)
      into v_less_a, v_less_c, v_less_b
      from jsonb_array_elements(v_rows) x;
    -- CM1 phase 2: a chained trip's people who are on the base trip too are counted there (one person, one seat)
    if exists (select 1 from public.ride_requests rr where rr.ride_id = p_ride_id and rr.request_id = q.id and rr.chain is not null) then
      select count(*) filter (where k like 'p:%'), count(*) filter (where k like 'c:%') into v_dup_a, v_dup_c
        from unnest(public._request_person_keys(q.id)) k where k = any (public._request_person_keys(v_base));
      v_less_a := least(v_less_a + v_dup_a, q.adults); v_less_c := least(v_less_c + v_dup_c, q.child_seats);
    end if;
    -- DP1-2: this request's people who take their seat on another of the leg's requests (their rider rows ride seatless below)
    v_dk := coalesce(array(select jsonb_array_elements_text(v_dupkeys -> q.id::text)), '{}'::text[]);
    if cardinality(v_dk) > 0 then
      select count(*) filter (where z.kind = 'adult'), count(*) filter (where z.kind = 'child_seat') into v_dup_a, v_dup_c
        from (select case when k like 'p:%' then 'adult'
                          else (select case when c.birth_year is not null
                                             and extract(year from coalesce(q.depart_at, now()) at time zone 'Asia/Jerusalem')::int - c.birth_year >= 8
                                            then 'adult' else 'child_seat' end
                                  from public.children c where c.id = substr(k, 3)::uuid) end as kind
                from unnest(v_dk) k
               where not exists (select 1 from jsonb_array_elements(v_rows) r
                                  where r ->> 'rider_key' = case when k like 'p:%' then 'companion:' else 'child:' end || substr(k, 3))) z;
      v_less_a := least(v_less_a + v_dup_a, q.adults); v_less_c := least(v_less_c + v_dup_c, q.child_seats);
    end if;
    -- CM1 phase 3: the base trip on a leg passing the start again - each of its people rides their own part: the
    -- requester's part for the request's row, a row of its own for whoever is on the other part
    v_split := '[]'::jsonb; v_split_a := 0; v_split_c := 0;
    if q.id = v_base and v_via is not null then
      v_req_shared := ('p:' || q.requester_id) = any (v_shared);
      if v_chain_side = 'before_via' then v_vb := v_via; v_va := v_n - 1; else v_vb := 0; v_va := v_via; end if;
      if not v_req_shared then v_from := v_vb; v_to := v_va; end if;
      select coalesce(jsonb_agg(jsonb_build_object('adults', case when y.kind = 'comp' then 1 else 0 end,
               'childSeats', case when y.kind = 'child' then 1 else 0 end, 'boosters', 0,
               'board', case when v_req_shared then v_vb else 0 end, 'alight', case when v_req_shared then v_va else v_n - 1 end,
               'key', y.kind || ':' || q.id || ':' || y.pid) order by y.kind, y.pid), '[]'::jsonb),
             count(*) filter (where y.kind = 'comp')::int, count(*) filter (where y.kind = 'child')::int
        into v_split, v_split_a, v_split_c
        from (select 'comp' as kind, rc.profile_id::text as pid, 'p:' || rc.profile_id as pk, 'companion:' || rc.profile_id as rk
                from public.request_companions rc where rc.request_id = q.id
              union all
              select 'child', ch.child_id::text, 'c:' || ch.child_id, 'child:' || ch.child_id
                from public.request_children ch where ch.request_id = q.id) y
       where (y.pk = any (v_shared)) <> v_req_shared
         and not exists (select 1 from jsonb_array_elements(v_rows) r where r ->> 'rider_key' = y.rk);
      v_split_a := least(v_split_a, greatest(q.adults - v_less_a, 0));
      v_split_c := least(v_split_c, greatest(q.child_seats - v_less_c, 0));
      if v_req_shared then
        -- the unnamed adults are on this trip only
        v_rest := greatest(q.adults - v_less_a - v_split_a - 1
                    - (select count(*) from public.request_companions rc where rc.request_id = q.id
                        and ('p:' || rc.profile_id) = any (v_shared)
                        and not exists (select 1 from jsonb_array_elements(v_rows) r where r ->> 'rider_key' = 'companion:' || rc.profile_id))::int, 0);
        if v_rest > 0 then
          v_split := v_split || jsonb_build_array(jsonb_build_object('adults', v_rest, 'childSeats', 0, 'boosters', 0,
            'board', v_vb, 'alight', v_va, 'key', 'rest:' || q.id));
          v_split_a := v_split_a + v_rest;
        end if;
      end if;
    end if;
    v_riders := v_riders || jsonb_build_array(jsonb_build_object('adults', q.adults - v_less_a - v_split_a, 'childSeats', q.child_seats - v_less_c - v_split_c,
      'boosters', q.boosters - v_less_b, 'board', v_from, 'alight', v_to, 'key', 'req:' || q.id)) || v_split;

    for s in select x as r from jsonb_array_elements(v_rows) x loop
      v_key := case split_part(s.r ->> 'rider_key', ':', 1)
                 when 'companion' then 'comp:' || q.id || ':' || split_part(s.r ->> 'rider_key', ':', 2)
                 when 'child' then 'child:' || q.id || ':' || split_part(s.r ->> 'rider_key', ':', 2)
                 else 'guest:' || q.id || ':' || split_part(s.r ->> 'rider_key', ':', 2) end;
      if not (s.r ->> 'rides')::boolean then
        -- not riding this leg: no seat, the tag says so
        v_riders := v_riders || jsonb_build_array(jsonb_build_object('adults', 0, 'childSeats', 0, 'boosters', 0, 'key', v_key, 'absent', true));
        continue;
      end if;
      v_b := v_from; v_a := v_to;
      if q.id = v_base and v_base_idx is not null then
        -- positions on the base request's own route of this leg, mapped to the ride route
        v_b := null; v_a := null;
        select min(pt."position") into v_b from public.request_leg_route_points(q.id, p_leg) pt
         where pt."position" < cardinality(v_base_idx) - 1
           and ((s.r ->> 'board_place_id' is not null and pt.place_id = (s.r ->> 'board_place_id')::uuid)
             or (s.r ->> 'board_place_text' is not null and lower(pt.place_text) = lower(s.r ->> 'board_place_text')));
        select min(pt."position") into v_a from public.request_leg_route_points(q.id, p_leg) pt
         where pt."position" > coalesce(v_b, 0)
           and ((s.r ->> 'alight_place_id' is not null and pt.place_id = (s.r ->> 'alight_place_id')::uuid)
             or (s.r ->> 'alight_place_text' is not null and lower(pt.place_text) = lower(s.r ->> 'alight_place_text')));
        v_b := coalesce(v_base_idx[coalesce(v_b, 0) + 1], 0);
        v_a := coalesce(v_base_idx[coalesce(v_a, cardinality(v_base_idx) - 1) + 1], v_n - 1);
        -- CM1 phase 3: someone on this trip only gets on (off) where the chain passes the start again
        if v_via is not null then
          v_pk := case split_part(s.r ->> 'rider_key', ':', 1) when 'companion' then 'p:' || split_part(s.r ->> 'rider_key', ':', 2)
                    when 'child' then 'c:' || split_part(s.r ->> 'rider_key', ':', 2) end;
          if v_pk is null or not (v_pk = any (v_shared)) then
            if v_chain_side = 'before_via' then v_b := greatest(v_b, v_via); else v_a := least(v_a, v_via); end if;
          end if;
        end if;
      end if;
      -- DP1-2: seated on another of the leg's requests - rides here without a second seat
      v_dpk := case split_part(s.r ->> 'rider_key', ':', 1) when 'companion' then 'p:' || split_part(s.r ->> 'rider_key', ':', 2)
                 when 'child' then 'c:' || split_part(s.r ->> 'rider_key', ':', 2) end;
      v_riders := v_riders || jsonb_build_array(jsonb_build_object(
        'adults', case when s.r ->> 'seat_kind' = 'adult' and not coalesce(v_dpk = any (v_dk), false) then 1 else 0 end,
        'childSeats', case when s.r ->> 'seat_kind' = 'child_seat' and not coalesce(v_dpk = any (v_dk), false) then 1 else 0 end,
        'boosters', case when s.r ->> 'seat_kind' = 'booster' and not coalesce(v_dpk = any (v_dk), false) then 1 else 0 end,
        'board', v_b, 'alight', v_a, 'key', v_key));
    end loop;
  end loop;

  if p_with_passengers then
    for p in select rp.* from public.ride_passengers rp
              where rp.ride_id = p_ride_id and (rp.leg = 'both' or rp.leg = p_leg) order by rp.id loop
      -- a row riding both ways: the way back's own places
      if p.leg = 'both' and p_leg = 'return' then
        v_bid := p.return_board_place_id; v_btext := p.return_board_place_text; v_aid := p.return_alight_place_id; v_atext := p.return_alight_place_text;
      else
        v_bid := p.board_place_id; v_btext := p.board_place_text; v_aid := p.alight_place_id; v_atext := p.alight_place_text;
      end if;
      select min(e.i - 1) into v_b from jsonb_array_elements(v_route) with ordinality e(v, i)
       where e.i < v_n and ((v_bid is not null and (e.v ->> 'place_id')::uuid = v_bid)
          or (v_btext is not null and lower(e.v ->> 'place_text') = lower(v_btext)));
      select min(e.i - 1) into v_a from jsonb_array_elements(v_route) with ordinality e(v, i)
       where e.i - 1 > coalesce(v_b, 0) and ((v_aid is not null and (e.v ->> 'place_id')::uuid = v_aid)
          or (v_atext is not null and lower(e.v ->> 'place_text') = lower(v_atext)));
      v_riders := v_riders || jsonb_build_array(jsonb_build_object(
        'adults', case when p.seat_kind = 'adult' then 1 else 0 end,
        'childSeats', case when p.seat_kind = 'child_seat' then 1 else 0 end,
        'boosters', case when p.seat_kind = 'booster' then 1 else 0 end,
        'board', v_b, 'alight', v_a, 'key', 'added:' || p.id));
    end loop;
  end if;

  return jsonb_build_object('points', v_n, 'riders', v_riders);
end;
$$;


CREATE OR REPLACE FUNCTION "public"."_board_rows_build"("p_ride_ids" "uuid"[], "p_leg_depts" "uuid"[]) RETURNS SETOF "public"."v_board_rides"
    LANGUAGE "plpgsql" STABLE SECURITY DEFINER
    SET "search_path" TO 'public', 'pg_temp'
    AS $$
declare
  v_ids uuid[]; v_leg_depts uuid[] := coalesce(p_leg_depts, '{}'::uuid[]);
  v_extra jsonb; v_served jsonb; v_legs jsonb; v_legs_all jsonb; v_people jsonb; v_pass jsonb; v_series jsonb; v_relay jsonb; v_route jsonb;
begin
  -- p_leg_depts: the departments whose rides show each person's leg (`people[].leg`; null elsewhere)
  select array_agg(r.id) into v_ids from public.rides r where r.id = any(p_ride_ids) and r.status <> 'cancelled';
  if v_ids is null then return; end if;

  -- per request: child names, companions, stops
  select jsonb_object_agg(q.request_id, jsonb_build_object(
           'child_names', coalesce((select array_agg(c.full_name order by c.full_name)
                                      from public.request_children rc join public.children c on c.id = rc.child_id
                                     where rc.request_id = q.request_id), '{}'::text[]),
           'companions', coalesce((select jsonb_agg(jsonb_build_object('profile_id', p.id, 'name', p.full_name) order by p.full_name, p.id)
                                     from public.request_companions rc join public.profiles p on p.id = rc.profile_id
                                    where rc.request_id = q.request_id), '[]'::jsonb),
           'stops', (select coalesce(jsonb_agg(jsonb_build_object('leg', e.leg, 'position', e.position, 'place_id', e.place_id,
                                     'place_text', e.place_text, 'name', coalesce(d.name, e.place_text), 'eta', e.eta, 'active', e.active)
                                     order by e.leg, e.position), '[]'::jsonb)
                       from public.request_stops_with_eta(q.request_id) e(leg, position, place_id, place_text, eta, active)
                       left join public.destinations d on d.id = e.place_id)))
    into v_extra
    from (select distinct rr.request_id from public.ride_requests rr where rr.ride_id = any(v_ids)) q;

  select jsonb_object_agg(s.ride_id, s.served) into v_served
    from (select rr.ride_id, jsonb_agg(jsonb_build_object(
             'request_id', q.id, 'requester_id', q.requester_id, 'role', rr.role, 'leg', rr.leg, 'car_mode', rr.car_mode,
             'requester', p.full_name, 'destination', coalesce(dst.name, q.destination_text),
             'ride_type', rt.code, 'adults', q.adults, 'child_seats', q.child_seats, 'boosters', q.boosters,
             'luggage', q.has_luggage, 'tow_hitch', q.needs_tow_hitch, 'luggage_waived', (q.luggage_waived_at is not null),
             'origin_id', q.origin_id, 'origin_text', q.origin_text, 'origin_name', og.name,
             'trip_type', q.trip_type, 'keep_car_at_destination', q.keep_car_at_destination,
             'ride_description', q.ride_description, 'guest_passenger_names', q.guest_passenger_names,
             'preferred_car_id', q.preferred_car_id, 'original_depart_at', q.original_depart_at,
             'original_return_at', q.original_return_at) || (v_extra -> q.id::text)
             order by rr.role, p.full_name, q.id, rr.leg) as served
            from public.ride_requests rr
            join public.requests q on q.id = rr.request_id
            left join public.profiles p on p.id = q.requester_id
            left join public.ride_types rt on rt.id = q.ride_type_id
            left join public.destinations dst on dst.id = q.destination_id
            left join public.destinations og on og.id = q.origin_id
           where rr.ride_id = any(v_ids)
           group by rr.ride_id) s;

  -- the part of the ride each request rides (first stored leg; a reversed one-way guest rides the way back)
  select jsonb_object_agg(f.ride_id::text || ':' || f.request_id::text,
           case when (f.role = 'passenger' and f.leg = 'out') or f.chain is not null then public.ride_request_ride_leg(f.ride_id, f.request_id) else f.leg end)
    into v_legs
    from (select distinct on (x.ride_id, x.request_id) x.ride_id, x.request_id, x.role, x.leg, x.chain
            from public.ride_requests x join public.rides r on r.id = x.ride_id
           where x.ride_id = any(v_ids) and r.department_id = any(v_leg_depts)
           order by x.ride_id, x.request_id, x.created_at, x.leg) f;
  -- DP1-2: the same parts for every ride, whoever reads it - which row of a person shows does not depend on the viewer
  select jsonb_object_agg(f.ride_id::text || ':' || f.request_id::text,
           case when (f.role = 'passenger' and f.leg = 'out') or f.chain is not null then public.ride_request_ride_leg(f.ride_id, f.request_id) else f.leg end)
    into v_legs_all
    from (select distinct on (x.ride_id, x.request_id) x.ride_id, x.request_id, x.role, x.leg, x.chain
            from public.ride_requests x
           where x.ride_id = any(v_ids)
           order by x.ride_id, x.request_id, x.created_at, x.leg) f;

  select jsonb_object_agg(g.ride_id, g.people) into v_people
    from (select pe.ride_id, jsonb_agg(jsonb_build_object('key', pe.key, 'source', pe.source, 'request_id', pe.request_id,
                   'ride_passenger_id', pe.ride_passenger_id, 'person_id', pe.person_id, 'child_id', pe.child_id,
                   'display_name', pe.display_name, 'seat_kind', pe.seat_kind, 'added_by', pe.added_by, 'removable', pe.removable,
                   'leg', coalesce(pe.rp_leg::text, v_legs ->> (pe.ride_id::text || ':' || pe.request_id::text)))
                   order by pe.is_driver desc, pe.display_name, pe.key) as people
      from (with pe0 as (
        select r.id as ride_id, ('driver:'::text || r.driver_id) as key, 'driver'::text as source,
               (select q0.id from public.ride_requests rr0 join public.requests q0 on q0.id = rr0.request_id
                 where rr0.ride_id = r.id and q0.requester_id = r.driver_id order by q0.id limit 1) as request_id,
               null::uuid as ride_passenger_id, r.driver_id as person_id, null::uuid as child_id,
               d.full_name as display_name, 'adult'::text as seat_kind, null::uuid as added_by,
               false as removable, true as is_driver, null::public.ride_leg as rp_leg
          from public.rides r left join public.profiles d on d.id = r.driver_id
         where r.id = any(v_ids) and r.driver_id is not null
        union all
        select rr.ride_id, ('req:'::text || q.id), 'requester'::text, q.id, null::uuid, q.requester_id, null::uuid,
               p.full_name, 'adult'::text, null::uuid, true, false, null
          from public.ride_requests rr join public.rides r on r.id = rr.ride_id
          join public.requests q on q.id = rr.request_id join public.profiles p on p.id = q.requester_id
         where rr.ride_id = any(v_ids) and q.requester_id is distinct from r.driver_id
        union all
        select rr.ride_id, ((('comp:'::text || rr.request_id) || ':'::text) || rc.profile_id), 'companion'::text, rr.request_id, null::uuid,
               rc.profile_id, null::uuid, p.full_name, 'adult'::text, null::uuid, true, false, null
          from public.ride_requests rr
          join public.request_companions rc on rc.request_id = rr.request_id join public.profiles p on p.id = rc.profile_id
         where rr.ride_id = any(v_ids)
        union all
        select rr.ride_id, ((('child:'::text || rr.request_id) || ':'::text) || rc.child_id), 'child'::text, rr.request_id, null::uuid,
               null::uuid, rc.child_id, c.full_name, 'child_seat'::text, null::uuid, true, false, null
          from public.ride_requests rr
          join public.request_children rc on rc.request_id = rr.request_id join public.children c on c.id = rc.child_id
         where rr.ride_id = any(v_ids)
        union all
        select rr.ride_id, ((('guest:'::text || q.id) || ':'::text) || gn.n), 'guest'::text, q.id, null::uuid,
               null::uuid, null::uuid, gn.name, 'adult'::text, null::uuid, true, false, null
          from public.ride_requests rr join public.requests q on q.id = rr.request_id
          cross join lateral unnest(q.guest_passenger_names) with ordinality gn(name, n)
         where rr.ride_id = any(v_ids)
        union all
        select rp.ride_id, ('added:'::text || rp.id), 'added'::text, null::uuid, rp.id, rp.person_id, rp.child_id,
               rp.display_name, rp.seat_kind, rp.added_by, true, false, rp.leg
          from public.ride_passengers rp where rp.ride_id = any(v_ids)
      ),
      pe1 as (select pe0.*, coalesce(pe0.rp_leg::text, v_legs_all ->> (pe0.ride_id::text || ':' || pe0.request_id::text)) as leg_eff from pe0)
      -- DP1-2 (owner 2026-11-26): one person, one row per way - a companion or child who is also the driver, rides on
      -- their own request, or is named on an earlier request of the ride over the same way, shows (and counts) once
      select a.* from pe1 a
       where not (a.source in ('companion', 'child') and exists (
               select 1 from pe1 o
                where o.ride_id = a.ride_id and o.key <> a.key
                  and ((a.person_id is not null and o.person_id = a.person_id) or (a.child_id is not null and o.child_id = a.child_id))
                  and (o.source in ('driver', 'requester') or (o.source = a.source and o.key < a.key))
                  and (o.source = 'driver' or o.leg_eff is null or o.leg_eff = 'both' or o.leg_eff = a.leg_eff)))
      ) pe group by pe.ride_id) g;

  select jsonb_object_agg(g.ride_id, g.passengers) into v_pass
    from (select rp.ride_id, jsonb_agg(jsonb_build_object('id', rp.id, 'person_id', rp.person_id, 'child_id', rp.child_id,
                   'display_name', rp.display_name, 'seat_kind', rp.seat_kind, 'added_by', rp.added_by)
                   order by rp.created_at, rp.id) as passengers
            from public.ride_passengers rp where rp.ride_id = any(v_ids) group by rp.ride_id) g;

  select jsonb_object_agg(g.ride_id, jsonb_build_array(g.series_index, g.series_count)) into v_series
    from (select distinct on (rr.ride_id) rr.ride_id, q.series_index, q.series_count
            from public.ride_requests rr join public.requests q on q.id = rr.request_id
           where rr.ride_id = any(v_ids) and q.series_id is not null
           order by rr.ride_id, q.series_index) g;

  select jsonb_object_agg(ex.id, rp.relay_partner) into v_relay
    from public.rides ex
    cross join lateral (
      select jsonb_build_object('ride_id', x.ride_id, 'name', coalesce(x.driver_name, x.first_requester), 'at', x.at) as relay_partner
        from ((select nr.id as ride_id, nr.starts_at as at, dp.full_name as driver_name,
                      (select p.full_name from public.ride_requests rr join public.requests q on q.id = rr.request_id
                         join public.profiles p on p.id = q.requester_id
                        where rr.ride_id = nr.id order by rr.created_at, rr.request_id limit 1) as first_requester
                 from public.rides nr left join public.profiles dp on dp.id = nr.driver_id
                where exists (select 1 from public.ride_requests e where e.ride_id = ex.id
                                 and e.role = 'driver' and e.car_mode = 'relay' and e.leg = 'out')
                  and nr.id <> ex.id and nr.car_id = ex.car_id and nr.department_id = ex.department_id
                  and nr.week_start = ex.week_start and nr.status <> 'cancelled'::public.ride_status
                  and nr.origin_id = ex.destination_id
                  and (nr.starts_at at time zone 'Asia/Jerusalem')::date = (ex.ends_at at time zone 'Asia/Jerusalem')::date
                order by nr.starts_at, nr.id limit 1)
              union all
              (select pr.id as ride_id, pr.ends_at as at, dp2.full_name as driver_name,
                      (select p.full_name from public.ride_requests rr join public.requests q on q.id = rr.request_id
                         join public.profiles p on p.id = q.requester_id
                        where rr.ride_id = pr.id order by rr.created_at, rr.request_id limit 1) as first_requester
                 from public.rides pr left join public.profiles dp2 on dp2.id = pr.driver_id
                where exists (select 1 from public.ride_requests e where e.ride_id = ex.id
                                 and e.role = 'driver' and e.car_mode = 'relay' and e.leg = 'return')
                  and pr.id <> ex.id and pr.car_id = ex.car_id and pr.department_id = ex.department_id
                  and pr.week_start = ex.week_start and pr.status <> 'cancelled'::public.ride_status
                  and pr.destination_id = ex.origin_id
                  and (pr.ends_at at time zone 'Asia/Jerusalem')::date = (ex.starts_at at time zone 'Asia/Jerusalem')::date
                order by pr.ends_at desc, pr.id limit 1)) x
       limit 1) rp
   where ex.id = any(v_ids)
     and exists (select 1 from public.ride_requests e where e.ride_id = ex.id and e.role = 'driver' and e.car_mode = 'relay');

  select jsonb_object_agg(x.ride_id, x.route) into v_route from public.ride_routes_json(v_ids) x;

  return query
  select r.id, r.department_id, r.week_start, r.car_id, r.starts_at, r.ends_at, r.blocked_until,
         r.status, r.is_pinned, r.pin_reason, r.version, r.origin_id, o.name, r.destination_id, e.name,
         r.overflow_allowed, r.overnight_ack_by, r.driver_id, d.full_name,
         (not exists (select 1 from public.ride_requests x where x.ride_id = r.id and x.role = 'driver'::public.ride_role)),
         coalesce(v_served -> r.id::text, '[]'::jsonb),
         r.notes, r.needs_driver, r.turnaround_override_minutes, r.planning_conflict, r.series_id,
         (v_series -> r.id::text ->> 0)::smallint, (v_series -> r.id::text ->> 1)::smallint,
         coalesce(v_pass -> r.id::text, '[]'::jsonb), coalesce(v_people -> r.id::text, '[]'::jsonb),
         r.auto_relocation, nullif(v_relay -> r.id::text, 'null'::jsonb),
         coalesce(v_route -> r.id::text, '[]'::jsonb)
    from public.rides r
    join public.destinations o on o.id = r.origin_id
    join public.destinations e on e.id = r.destination_id
    left join public.profiles d on d.id = r.driver_id
   where r.id = any(v_ids);
end $$;


-- the view twin of _board_rows_build (the PF1 oracle compares them column for column)
create or replace view public.v_board_rides with (security_invoker = true) as
 SELECT id,
    department_id,
    week_start,
    car_id,
    starts_at,
    ends_at,
    blocked_until,
    status,
    is_pinned,
    pin_reason,
    version,
    origin_id,
    origin_name,
    destination_id,
    destination_name,
    overflow_allowed,
    overnight_ack_by,
    driver_id,
    driver_name,
    is_chauffeur,
    served,
    notes,
    needs_driver,
    turnaround_override_minutes,
    planning_conflict,
    series_id,
    series_index,
    series_count,
    passengers,
    people,
    auto_relocation,
    relay_partner,
    ride_route_json(id) AS route
   FROM ( SELECT existing.id,
            existing.department_id,
            existing.week_start,
            existing.car_id,
            existing.starts_at,
            existing.ends_at,
            existing.blocked_until,
            existing.status,
            existing.is_pinned,
            existing.pin_reason,
            existing.version,
            existing.origin_id,
            existing.origin_name,
            existing.destination_id,
            existing.destination_name,
            existing.overflow_allowed,
            existing.overnight_ack_by,
            existing.driver_id,
            existing.driver_name,
            existing.is_chauffeur,
            COALESCE(served_stops.served, existing.served) AS served,
            existing.notes,
            existing.needs_driver,
            existing.turnaround_override_minutes,
            existing.planning_conflict,
            existing.series_id,
            existing.series_index,
            existing.series_count,
            existing.passengers,
            existing.people,
            existing.auto_relocation,
            existing.relay_partner
           FROM ( SELECT existing_1.id,
                    existing_1.department_id,
                    existing_1.week_start,
                    existing_1.car_id,
                    existing_1.starts_at,
                    existing_1.ends_at,
                    existing_1.blocked_until,
                    existing_1.status,
                    existing_1.is_pinned,
                    existing_1.pin_reason,
                    existing_1.version,
                    existing_1.origin_id,
                    existing_1.origin_name,
                    existing_1.destination_id,
                    existing_1.destination_name,
                    existing_1.overflow_allowed,
                    existing_1.overnight_ack_by,
                    existing_1.driver_id,
                    existing_1.driver_name,
                    existing_1.is_chauffeur,
                    existing_1.served,
                    existing_1.notes,
                    existing_1.needs_driver,
                    existing_1.turnaround_override_minutes,
                    existing_1.planning_conflict,
                    existing_1.series_id,
                    existing_1.series_index,
                    existing_1.series_count,
                    existing_1.passengers,
                    existing_1.people,
                    existing_1.auto_relocation,
                    rp.relay_partner
                   FROM ( SELECT existing_1_1.id,
                            existing_1_1.department_id,
                            existing_1_1.week_start,
                            existing_1_1.car_id,
                            existing_1_1.starts_at,
                            existing_1_1.ends_at,
                            existing_1_1.blocked_until,
                            existing_1_1.status,
                            existing_1_1.is_pinned,
                            existing_1_1.pin_reason,
                            existing_1_1.version,
                            existing_1_1.origin_id,
                            existing_1_1.origin_name,
                            existing_1_1.destination_id,
                            existing_1_1.destination_name,
                            existing_1_1.overflow_allowed,
                            existing_1_1.overnight_ack_by,
                            existing_1_1.driver_id,
                            existing_1_1.driver_name,
                            existing_1_1.is_chauffeur,
                            existing_1_1.served,
                            existing_1_1.notes,
                            existing_1_1.needs_driver,
                            existing_1_1.turnaround_override_minutes,
                            existing_1_1.planning_conflict,
                            existing_1_1.series_id,
                            existing_1_1.series_index,
                            existing_1_1.series_count,
                            existing_1_1.passengers,
                            existing_1_1.people,
                            r.auto_relocation
                           FROM ( SELECT existing_1_1_1.id,
                                    existing_1_1_1.department_id,
                                    existing_1_1_1.week_start,
                                    existing_1_1_1.car_id,
                                    existing_1_1_1.starts_at,
                                    existing_1_1_1.ends_at,
                                    existing_1_1_1.blocked_until,
                                    existing_1_1_1.status,
                                    existing_1_1_1.is_pinned,
                                    existing_1_1_1.pin_reason,
                                    existing_1_1_1.version,
                                    existing_1_1_1.origin_id,
                                    existing_1_1_1.origin_name,
                                    existing_1_1_1.destination_id,
                                    existing_1_1_1.destination_name,
                                    existing_1_1_1.overflow_allowed,
                                    existing_1_1_1.overnight_ack_by,
                                    existing_1_1_1.driver_id,
                                    existing_1_1_1.driver_name,
                                    existing_1_1_1.is_chauffeur,
                                    existing_1_1_1.served,
                                    existing_1_1_1.notes,
                                    existing_1_1_1.needs_driver,
                                    existing_1_1_1.turnaround_override_minutes,
                                    existing_1_1_1.planning_conflict,
                                    existing_1_1_1.series_id,
                                    existing_1_1_1.series_index,
                                    existing_1_1_1.series_count,
                                    existing_1_1_1.passengers,
                                    COALESCE(( SELECT jsonb_agg(jsonb_build_object('key', pe.key, 'source', pe.source, 'request_id', pe.request_id, 'ride_passenger_id', pe.ride_passenger_id, 'person_id', pe.person_id, 'child_id', pe.child_id, 'display_name', pe.display_name, 'seat_kind', pe.seat_kind, 'added_by', pe.added_by, 'removable', pe.removable, 'leg', COALESCE(( SELECT rp_leg.leg
     FROM ride_passengers rp_leg
    WHERE rp_leg.id = pe.ride_passenger_id), ride_request_ride_leg(existing_1_1_1.id, pe.request_id))) ORDER BY pe.is_driver DESC, pe.display_name, pe.key) AS jsonb_agg
   FROM ( WITH pe0(key, source, request_id, ride_passenger_id, person_id, child_id, display_name, seat_kind, added_by, removable, is_driver) AS (
         SELECT 'driver:'::text || existing_1_1_1.driver_id AS key,
      'driver'::text AS source,
      ( SELECT q0.id
       FROM ride_requests rr0
         JOIN requests q0 ON q0.id = rr0.request_id
      WHERE rr0.ride_id = existing_1_1_1.id AND q0.requester_id = existing_1_1_1.driver_id
     LIMIT 1) AS request_id,
      NULL::uuid AS ride_passenger_id,
      existing_1_1_1.driver_id AS person_id,
      NULL::uuid AS child_id,
      existing_1_1_1.driver_name AS display_name,
      'adult'::text AS seat_kind,
      NULL::uuid AS added_by,
      false AS removable,
      true AS is_driver
    WHERE existing_1_1_1.driver_id IS NOT NULL
  UNION ALL
   SELECT 'req:'::text || q.id,
      'requester'::text AS text,
      q.id,
      NULL::uuid AS uuid,
      q.requester_id,
      NULL::uuid AS uuid,
      p.full_name,
      'adult'::text AS text,
      NULL::uuid AS uuid,
      true,
      false
     FROM ride_requests rr
       JOIN requests q ON q.id = rr.request_id
       JOIN profiles p ON p.id = q.requester_id
    WHERE rr.ride_id = existing_1_1_1.id AND q.requester_id IS DISTINCT FROM existing_1_1_1.driver_id
  UNION ALL
   SELECT (('comp:'::text || q.id) || ':'::text) || rc.profile_id,
      'companion'::text AS text,
      q.id,
      NULL::uuid AS uuid,
      rc.profile_id,
      NULL::uuid AS uuid,
      p.full_name,
      'adult'::text AS text,
      NULL::uuid AS uuid,
      true,
      false
     FROM ride_requests rr
       JOIN requests q ON q.id = rr.request_id
       JOIN request_companions rc ON rc.request_id = q.id
       JOIN profiles p ON p.id = rc.profile_id
    WHERE rr.ride_id = existing_1_1_1.id
  UNION ALL
   SELECT (('child:'::text || q.id) || ':'::text) || rc.child_id,
      'child'::text AS text,
      q.id,
      NULL::uuid AS uuid,
      NULL::uuid AS uuid,
      rc.child_id,
      c.full_name,
      'child_seat'::text AS text,
      NULL::uuid AS uuid,
      true,
      false
     FROM ride_requests rr
       JOIN requests q ON q.id = rr.request_id
       JOIN request_children rc ON rc.request_id = q.id
       JOIN children c ON c.id = rc.child_id
    WHERE rr.ride_id = existing_1_1_1.id
  UNION ALL
   SELECT (('guest:'::text || q.id) || ':'::text) || gn.n,
      'guest'::text AS text,
      q.id,
      NULL::uuid AS uuid,
      NULL::uuid AS uuid,
      NULL::uuid AS uuid,
      gn.name,
      'adult'::text AS text,
      NULL::uuid AS uuid,
      true,
      false
     FROM ride_requests rr
       JOIN requests q ON q.id = rr.request_id
       CROSS JOIN LATERAL unnest(q.guest_passenger_names) WITH ORDINALITY gn(name, n)
    WHERE rr.ride_id = existing_1_1_1.id
  UNION ALL
   SELECT 'added:'::text || rp_1.id,
      'added'::text AS text,
      NULL::uuid AS uuid,
      rp_1.id,
      rp_1.person_id,
      rp_1.child_id,
      rp_1.display_name,
      rp_1.seat_kind,
      rp_1.added_by,
      true,
      false
     FROM ride_passengers rp_1
    WHERE rp_1.ride_id = existing_1_1_1.id
        ), pe1 AS (
         SELECT pe0.*, COALESCE(( SELECT rp_leg.leg::text FROM ride_passengers rp_leg WHERE rp_leg.id = pe0.ride_passenger_id),
                  ride_request_ride_leg(existing_1_1_1.id, pe0.request_id)::text) AS leg_eff
           FROM pe0
        )
         -- DP1-2 (owner 2026-11-26): one person, one row per way (as _board_rows_build)
         SELECT a.key, a.source, a.request_id, a.ride_passenger_id, a.person_id, a.child_id, a.display_name, a.seat_kind, a.added_by, a.removable, a.is_driver
           FROM pe1 a
          WHERE NOT (a.source = ANY (ARRAY['companion'::text, 'child'::text]) AND EXISTS ( SELECT 1 FROM pe1 o
                  WHERE o.key <> a.key
                    AND (a.person_id IS NOT NULL AND o.person_id = a.person_id OR a.child_id IS NOT NULL AND o.child_id = a.child_id)
                    AND (o.source = ANY (ARRAY['driver'::text, 'requester'::text]) OR o.source = a.source AND o.key < a.key)
                    AND (o.source = 'driver'::text OR o.leg_eff IS NULL OR o.leg_eff = 'both'::text OR o.leg_eff = a.leg_eff)))
         ) pe(key, source, request_id, ride_passenger_id, person_id, child_id, display_name, seat_kind, added_by, removable, is_driver)), '[]'::jsonb) AS people
                                   FROM ( SELECT existing_1_1_1_1.id,
    existing_1_1_1_1.department_id,
    existing_1_1_1_1.week_start,
    existing_1_1_1_1.car_id,
    existing_1_1_1_1.starts_at,
    existing_1_1_1_1.ends_at,
    existing_1_1_1_1.blocked_until,
    existing_1_1_1_1.status,
    existing_1_1_1_1.is_pinned,
    existing_1_1_1_1.pin_reason,
    existing_1_1_1_1.version,
    existing_1_1_1_1.origin_id,
    existing_1_1_1_1.origin_name,
    existing_1_1_1_1.destination_id,
    existing_1_1_1_1.destination_name,
    existing_1_1_1_1.overflow_allowed,
    existing_1_1_1_1.overnight_ack_by,
    existing_1_1_1_1.driver_id,
    existing_1_1_1_1.driver_name,
    existing_1_1_1_1.is_chauffeur,
    existing_1_1_1_1.served,
    existing_1_1_1_1.notes,
    existing_1_1_1_1.needs_driver,
    existing_1_1_1_1.turnaround_override_minutes,
    existing_1_1_1_1.planning_conflict,
    existing_1_1_1_1.series_id,
    existing_1_1_1_1.series_index,
    existing_1_1_1_1.series_count,
    COALESCE(( SELECT jsonb_agg(jsonb_build_object('id', rp_1.id, 'person_id', rp_1.person_id, 'child_id', rp_1.child_id, 'display_name', rp_1.display_name, 'seat_kind', rp_1.seat_kind, 'added_by', rp_1.added_by) ORDER BY rp_1.created_at) AS jsonb_agg
     FROM ride_passengers rp_1
    WHERE rp_1.ride_id = existing_1_1_1_1.id), '[]'::jsonb) AS passengers
   FROM ( SELECT existing_1_1_1_1_1.id,
      existing_1_1_1_1_1.department_id,
      existing_1_1_1_1_1.week_start,
      existing_1_1_1_1_1.car_id,
      existing_1_1_1_1_1.starts_at,
      existing_1_1_1_1_1.ends_at,
      existing_1_1_1_1_1.blocked_until,
      existing_1_1_1_1_1.status,
      existing_1_1_1_1_1.is_pinned,
      existing_1_1_1_1_1.pin_reason,
      existing_1_1_1_1_1.version,
      existing_1_1_1_1_1.origin_id,
      existing_1_1_1_1_1.origin_name,
      existing_1_1_1_1_1.destination_id,
      existing_1_1_1_1_1.destination_name,
      existing_1_1_1_1_1.overflow_allowed,
      existing_1_1_1_1_1.overnight_ack_by,
      existing_1_1_1_1_1.driver_id,
      existing_1_1_1_1_1.driver_name,
      existing_1_1_1_1_1.is_chauffeur,
      existing_1_1_1_1_1.served,
      existing_1_1_1_1_1.notes,
      existing_1_1_1_1_1.needs_driver,
      existing_1_1_1_1_1.turnaround_override_minutes,
      existing_1_1_1_1_1.planning_conflict,
      r_1.series_id,
      ( SELECT q.series_index
       FROM ride_requests rr
         JOIN requests q ON q.id = rr.request_id
      WHERE rr.ride_id = existing_1_1_1_1_1.id AND q.series_id IS NOT NULL
      ORDER BY q.series_index
     LIMIT 1) AS series_index,
      ( SELECT q.series_count
       FROM ride_requests rr
         JOIN requests q ON q.id = rr.request_id
      WHERE rr.ride_id = existing_1_1_1_1_1.id AND q.series_id IS NOT NULL
      ORDER BY q.series_index
     LIMIT 1) AS series_count
     FROM ( SELECT existing_1_1_1_1_1_1.id,
        existing_1_1_1_1_1_1.department_id,
        existing_1_1_1_1_1_1.week_start,
        existing_1_1_1_1_1_1.car_id,
        existing_1_1_1_1_1_1.starts_at,
        existing_1_1_1_1_1_1.ends_at,
        existing_1_1_1_1_1_1.blocked_until,
        existing_1_1_1_1_1_1.status,
        existing_1_1_1_1_1_1.is_pinned,
        existing_1_1_1_1_1_1.pin_reason,
        existing_1_1_1_1_1_1.version,
        existing_1_1_1_1_1_1.origin_id,
        existing_1_1_1_1_1_1.origin_name,
        existing_1_1_1_1_1_1.destination_id,
        existing_1_1_1_1_1_1.destination_name,
        existing_1_1_1_1_1_1.overflow_allowed,
        existing_1_1_1_1_1_1.overnight_ack_by,
        existing_1_1_1_1_1_1.driver_id,
        existing_1_1_1_1_1_1.driver_name,
        existing_1_1_1_1_1_1.is_chauffeur,
        existing_1_1_1_1_1_1.served,
        existing_1_1_1_1_1_1.notes,
        existing_1_1_1_1_1_1.needs_driver,
        existing_1_1_1_1_1_1.turnaround_override_minutes,
        r_1_1.planning_conflict
       FROM ( SELECT existing_1_1_1_1_1_1_1.id,
          existing_1_1_1_1_1_1_1.department_id,
          existing_1_1_1_1_1_1_1.week_start,
          existing_1_1_1_1_1_1_1.car_id,
          existing_1_1_1_1_1_1_1.starts_at,
          existing_1_1_1_1_1_1_1.ends_at,
          existing_1_1_1_1_1_1_1.blocked_until,
          existing_1_1_1_1_1_1_1.status,
          existing_1_1_1_1_1_1_1.is_pinned,
          existing_1_1_1_1_1_1_1.pin_reason,
          existing_1_1_1_1_1_1_1.version,
          existing_1_1_1_1_1_1_1.origin_id,
          existing_1_1_1_1_1_1_1.origin_name,
          existing_1_1_1_1_1_1_1.destination_id,
          existing_1_1_1_1_1_1_1.destination_name,
          existing_1_1_1_1_1_1_1.overflow_allowed,
          existing_1_1_1_1_1_1_1.overnight_ack_by,
          existing_1_1_1_1_1_1_1.driver_id,
          existing_1_1_1_1_1_1_1.driver_name,
          existing_1_1_1_1_1_1_1.is_chauffeur,
          existing_1_1_1_1_1_1_1.served,
          existing_1_1_1_1_1_1_1.notes,
          r_1_1_1.needs_driver,
          r_1_1_1.turnaround_override_minutes
         FROM ( SELECT r_1_1_1_1.id,
            r_1_1_1_1.department_id,
            r_1_1_1_1.week_start,
            r_1_1_1_1.car_id,
            r_1_1_1_1.starts_at,
            r_1_1_1_1.ends_at,
            r_1_1_1_1.blocked_until,
            r_1_1_1_1.status,
            r_1_1_1_1.is_pinned,
            r_1_1_1_1.pin_reason,
            r_1_1_1_1.version,
            r_1_1_1_1.origin_id,
            o.name AS origin_name,
            r_1_1_1_1.destination_id,
            e.name AS destination_name,
            r_1_1_1_1.overflow_allowed,
            r_1_1_1_1.overnight_ack_by,
            r_1_1_1_1.driver_id,
            d.full_name AS driver_name,
            NOT (EXISTS ( SELECT 1
             FROM ride_requests x
            WHERE x.ride_id = r_1_1_1_1.id AND x.role = 'driver'::ride_role)) AS is_chauffeur,
            COALESCE(jsonb_agg(jsonb_build_object('request_id', q.id, 'requester_id', q.requester_id, 'role', rr.role, 'leg', rr.leg, 'car_mode', rr.car_mode, 'requester', p.full_name, 'destination', COALESCE(dst.name, q.destination_text), 'ride_type', rt.code, 'adults', q.adults, 'child_seats', q.child_seats, 'boosters', q.boosters, 'luggage', q.has_luggage, 'tow_hitch', q.needs_tow_hitch, 'luggage_waived', q.luggage_waived_at IS NOT NULL, 'origin_id', q.origin_id, 'origin_text', q.origin_text, 'origin_name', ( SELECT dd.name
             FROM destinations dd
            WHERE dd.id = q.origin_id), 'trip_type', q.trip_type, 'keep_car_at_destination', q.keep_car_at_destination, 'child_names', COALESCE(( SELECT array_agg(c.full_name ORDER BY c.full_name) AS array_agg
             FROM request_children rc
               JOIN children c ON c.id = rc.child_id
            WHERE rc.request_id = q.id), '{}'::text[]), 'ride_description', q.ride_description, 'guest_passenger_names', q.guest_passenger_names, 'companions', COALESCE(( SELECT jsonb_agg(jsonb_build_object('profile_id', p_1.id, 'name', p_1.full_name) ORDER BY p_1.full_name, p_1.id) AS jsonb_agg
             FROM request_companions rc
               JOIN profiles p_1 ON p_1.id = rc.profile_id
            WHERE rc.request_id = q.id), '[]'::jsonb), 'preferred_car_id', q.preferred_car_id, 'original_depart_at', q.original_depart_at, 'original_return_at', q.original_return_at) ORDER BY rr.role, p.full_name) FILTER (WHERE q.id IS NOT NULL), '[]'::jsonb) AS served,
            r_1_1_1_1.notes
           FROM rides r_1_1_1_1
             JOIN destinations o ON o.id = r_1_1_1_1.origin_id
             JOIN destinations e ON e.id = r_1_1_1_1.destination_id
             LEFT JOIN profiles d ON d.id = r_1_1_1_1.driver_id
             LEFT JOIN ride_requests rr ON rr.ride_id = r_1_1_1_1.id
             LEFT JOIN requests q ON q.id = rr.request_id
             LEFT JOIN profiles p ON p.id = q.requester_id
             LEFT JOIN ride_types rt ON rt.id = q.ride_type_id
             LEFT JOIN destinations dst ON dst.id = q.destination_id
          WHERE r_1_1_1_1.status <> 'cancelled'::ride_status
          GROUP BY r_1_1_1_1.id, o.name, e.name, d.full_name) existing_1_1_1_1_1_1_1
           JOIN rides r_1_1_1 ON r_1_1_1.id = existing_1_1_1_1_1_1_1.id) existing_1_1_1_1_1_1
         JOIN rides r_1_1 ON r_1_1.id = existing_1_1_1_1_1_1.id) existing_1_1_1_1_1
       JOIN rides r_1 ON r_1.id = existing_1_1_1_1_1.id) existing_1_1_1_1) existing_1_1_1) existing_1_1
                             JOIN rides r ON r.id = existing_1_1.id) existing_1
                     LEFT JOIN LATERAL ( SELECT jsonb_build_object('ride_id', x.ride_id, 'name', COALESCE(x.driver_name, x.first_requester), 'at', x.at) AS relay_partner
                           FROM (( SELECT nr.id AS ride_id,
                                    nr.starts_at AS at,
                                    dp.full_name AS driver_name,
                                    ( SELECT p.full_name
   FROM ride_requests rr
     JOIN requests q ON q.id = rr.request_id
     JOIN profiles p ON p.id = q.requester_id
  WHERE rr.ride_id = nr.id
  ORDER BY rr.created_at
 LIMIT 1) AS first_requester
                                   FROM rides nr
                                     LEFT JOIN profiles dp ON dp.id = nr.driver_id
                                  WHERE (EXISTS ( SELECT 1
   FROM jsonb_array_elements(existing_1.served) e(value)
  WHERE (e.value ->> 'role'::text) = 'driver'::text AND (e.value ->> 'car_mode'::text) = 'relay'::text AND (e.value ->> 'leg'::text) = 'out'::text)) AND nr.id <> existing_1.id AND nr.car_id = existing_1.car_id AND nr.department_id = existing_1.department_id AND nr.week_start = existing_1.week_start AND nr.status <> 'cancelled'::ride_status AND nr.origin_id = existing_1.destination_id AND (nr.starts_at AT TIME ZONE 'Asia/Jerusalem'::text)::date = (existing_1.ends_at AT TIME ZONE 'Asia/Jerusalem'::text)::date
                                  ORDER BY nr.starts_at
                                 LIMIT 1)
                                UNION ALL
                                ( SELECT pr.id AS ride_id,
                                    pr.ends_at AS at,
                                    dp2.full_name AS driver_name,
                                    ( SELECT p.full_name
   FROM ride_requests rr
     JOIN requests q ON q.id = rr.request_id
     JOIN profiles p ON p.id = q.requester_id
  WHERE rr.ride_id = pr.id
  ORDER BY rr.created_at
 LIMIT 1) AS first_requester
                                   FROM rides pr
                                     LEFT JOIN profiles dp2 ON dp2.id = pr.driver_id
                                  WHERE (EXISTS ( SELECT 1
   FROM jsonb_array_elements(existing_1.served) e(value)
  WHERE (e.value ->> 'role'::text) = 'driver'::text AND (e.value ->> 'car_mode'::text) = 'relay'::text AND (e.value ->> 'leg'::text) = 'return'::text)) AND pr.id <> existing_1.id AND pr.car_id = existing_1.car_id AND pr.department_id = existing_1.department_id AND pr.week_start = existing_1.week_start AND pr.status <> 'cancelled'::ride_status AND pr.destination_id = existing_1.origin_id AND (pr.ends_at AT TIME ZONE 'Asia/Jerusalem'::text)::date = (existing_1.starts_at AT TIME ZONE 'Asia/Jerusalem'::text)::date
                                  ORDER BY pr.ends_at DESC
                                 LIMIT 1)) x
                         LIMIT 1) rp ON true) existing
             LEFT JOIN LATERAL ( SELECT jsonb_agg(elem.value || jsonb_build_object('stops', COALESCE(stop_agg.stops, '[]'::jsonb)) ORDER BY elem.ord) AS served
                   FROM jsonb_array_elements(existing.served) WITH ORDINALITY elem(value, ord)
                     LEFT JOIN LATERAL ( SELECT COALESCE(jsonb_agg(jsonb_build_object('leg', e.leg, 'position', e."position", 'place_id', e.place_id, 'place_text', e.place_text, 'name', COALESCE(d.name, e.place_text), 'eta', e.eta, 'active', e.active) ORDER BY e.leg, e."position"), '[]'::jsonb) AS stops
                           FROM request_stops_with_eta((elem.value ->> 'request_id'::text)::uuid) e(leg, "position", place_id, place_text, eta, active)
                             LEFT JOIN destinations d ON d.id = e.place_id) stop_agg ON true) served_stops ON true) ex;


CREATE OR REPLACE FUNCTION "public"."submit_request"("payload" "jsonb") RETURNS "jsonb"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public', 'pg_temp'
    AS $$
declare
  v_actor uuid := (select auth.uid());
  v_request_id uuid := nullif(payload ->> 'request_id', '')::uuid;
  v_requester_id uuid := coalesce(nullif(payload ->> 'requester_id', '')::uuid, v_actor);
  v_department_id uuid := (payload ->> 'department_id')::uuid;
  v_week_start date := (payload ->> 'week_start')::date;
  v_trip_shape public.trip_shape := coalesce((payload ->> 'trip_shape')::public.trip_shape, 'round_trip');
  v_depart_at timestamptz := nullif(payload ->> 'depart_at', '')::timestamptz;
  v_return_at timestamptz := nullif(payload ->> 'return_at', '')::timestamptz;
  v_one_way_mode public.leg_car_mode := nullif(payload ->> 'one_way_car_mode', '')::public.leg_car_mode;
  v_needs_car boolean := coalesce((payload ->> 'needs_car_at_destination')::boolean, true);
  v_preferred_car_id uuid := nullif(payload ->> 'preferred_car_id', '')::uuid;
  v_origin_id uuid := nullif(payload ->> 'origin_id', '')::uuid;
  v_origin_text text := nullif(payload ->> 'origin_text', '');
  v_trip_type_in text := nullif(payload ->> 'trip_type', '');
  v_trip_type public.trip_type;
  v_week record;
  v_existing record;
  v_can_manage boolean;
  v_is_late boolean;
  v_status public.request_status;
  v_warnings jsonb := '[]'::jsonb;
  v_join_ride_id uuid := nullif(payload ->> 'join_ride_id', '')::uuid;
  v_join_car_type public.car_type;
  v_ask_small boolean; v_allow_small boolean; v_small_car uuid; v_waived_here boolean := false; v_join_car uuid;
  v_join_owner uuid;
  v_auto_result jsonb;
  v_companion_ids uuid[];
  v_series_id uuid := nullif(payload ->> 'series_id', '')::uuid;
  v_series_index smallint := nullif(payload ->> 'series_index', '')::smallint;
  v_series_count smallint := nullif(payload ->> 'series_count', '')::smallint;
  v_eligible_driver uuid;
  v_kept timestamptz; v_prev_return timestamptz; v_prev_kept timestamptz;
  v_own_overlap boolean := false;
  -- Owner 2026-10-11: the requester answered "keep both" to the form's overlap warning (`overlap_confirmed`).
  v_overlap_confirmed boolean := coalesce((payload ->> 'overlap_confirmed')::boolean, false);
  v_overlap_unasked boolean := false;
  -- REQ §13.126 g: "הרכב זמין לשימוש ביעד" — a member-driven round trip whose car waits at the destination.
  v_keep_car boolean := coalesce((payload ->> 'keep_car_at_destination')::boolean, false);
  v_keep_car_id uuid;
  v_published_edit boolean := false; v_old_edit_car uuid; v_edit_ride uuid; v_edit_prev_sys text;
  v_needs_driver boolean;
  v_confirm boolean := coalesce((payload ->> 'confirm_release')::boolean, false);
  v_booking jsonb;
  v_probe jsonb;
  v_carry_from uuid;   -- REQ §13.205: the driver's ride whose added passengers go along to the new one
  v_carry_to uuid;
  v_carry_failed boolean := false;
  v_probe_away jsonb; v_away_car uuid;
  v_overlaps jsonb := '[]'::jsonb;
  v_probe_only boolean := coalesce((payload ->> 'probe_only')::boolean, false);
  v_late_variant text;
  v_depart_anchor public.time_anchor := 'leave'; v_arrive_by timestamptz;
  v_return_anchor public.time_anchor := 'arrive'; v_leave_dest_at timestamptz;
  v_anchors_explicit boolean := false;
  v_locked boolean := false;
  v_fallback public.request_fallback := 'none';
  v_is_edit boolean := nullif(payload ->> 'request_id', '') is not null;
  v_prev_fallback public.request_fallback := 'none'; v_prev_depart timestamptz; v_companion uuid;
  v_unchanged boolean := false; v_neutral boolean := false;
  -- REQ §13.127: filed for someone else; a member doing so follows the member's own flow (the requester's).
  v_on_behalf boolean;
  v_member_flow boolean;
  -- REQ §13.135 (c): a private car chosen in the form (the car's owner is the filer, the requester or who filed it).
  v_own_car uuid; v_own_turnaround int; v_own_by text; v_own_end timestamptz;
  v_hold_group uuid;
  -- REQ §13.169 (b): an edit may move the request to another rider (who drives); (c) a save from the request form.
  v_requester_changed boolean := false;
  v_form_notice boolean := public._ride_edit_notice_applies();
  v_host_guests jsonb := '[]'::jsonb;
  v_guest_return_at timestamptz;
  v_guest_stays boolean := false;   -- R20B8: a guest's new hours still fit the ride they ride in
  v_off_route jsonb;   -- REQ item 248: people whose place is no longer on the route
  v_host_resize jsonb;   -- R22B7: the published ride this request drives, resized in place to the new hours
  v_host_keeps boolean;   -- R20 Q2 redo: the probe of a host's edit, whether the host stays on the car   -- R20 Q2: the guests riding on the draft ride this request hosts
begin
  -- REQ §13.190: the browser asks before a short turnaround (`short_turnaround_ask`: try_auto_approve names the car's
  -- next ride instead of waitlisting) and retries with `allow_short_turnaround` once the member said yes.
  if coalesce((payload ->> 'allow_short_turnaround')::boolean, false) then
    perform set_config('app.short_turnaround', 'allow', true);
  elsif coalesce((payload ->> 'short_turnaround_ask')::boolean, false) then
    perform set_config('app.short_turnaround', 'offer', true);
  end if;
  -- PR3 (owner 2026-11-15): `short_turnaround_before_ask` — the browser can also ask about the ride before
  -- ("סיכמת עם X שנוסע/ת לפניך?"); `car_change_ask` — an edit whose booked car is taken at the new hours asks
  -- (needs_confirmation 'car_taken_choice') instead of moving to another car, until `allow_other_car` says so.
  perform set_config('app.short_turnaround_before',
    case when coalesce((payload ->> 'short_turnaround_before_ask')::boolean, false) then 'offer' else '' end, true);
  perform set_config('app.edit_other_car',
    case when coalesce((payload ->> 'car_change_ask')::boolean, false)
              and not coalesce((payload ->> 'allow_other_car')::boolean, false) then 'ask' else '' end, true);
  -- REQ §13.127: an edit without `requester_id` keeps the stored requester (the editor may be anyone related).
  if v_request_id is not null and nullif(payload ->> 'requester_id', '') is null then
    select requester_id into v_requester_id from public.requests where id = v_request_id;
    v_requester_id := coalesce(v_requester_id, v_actor);
  end if;
  -- REQ §13.127: any approved member of the department may file for another member of it (checked below);
  -- before, only a Sadran could.
  v_can_manage := public.can_manage_week(v_department_id, v_week_start);
  v_on_behalf := v_actor is not null and v_requester_id <> v_actor;
  -- null (not false) for a session without a user, exactly like the `v_requester_id = v_actor` it replaces.
  v_member_flow := v_requester_id = v_actor or (v_on_behalf and not v_can_manage);
  -- REQ §13.135 (c): a private car is a preference only for its owner's requests (the owner files it, is the requester,
  -- or filed the request being edited); anyone else's private car (e.g. a grid tap on its column) is dropped, not refused.
  if v_preferred_car_id is not null and exists (
       select 1 from public.cars c where c.id = v_preferred_car_id and c.type = 'temporary'
         and not public.may_use_private_car(c.id, v_actor, v_week_start) and not public.may_use_private_car(c.id, v_requester_id, v_week_start)
         and (v_request_id is null or not public.may_use_private_car(c.id, (select q.filed_by from public.requests q where q.id = v_request_id), v_week_start))) then
    v_preferred_car_id := null;
  end if;

  select * into v_week from public.weeks where department_id = v_department_id and week_start = v_week_start;
  if v_week is null then
    raise exception 'week_not_open' using errcode = 'P0001';
  end if;
  -- REQ §13.77: a week that only exists as `upcoming` (materialized early for a series leg)
  -- is not open for an ordinary new request; series legs (series_id set) are exactly what
  -- put it there and are accepted.
  if v_week.phase = 'upcoming' and v_series_id is null then
    raise exception 'week_not_open' using errcode = 'P0001';
  end if;

  if not public.is_approved() or not public.member_of(v_department_id) and not v_can_manage then raise exception 'not_authorized'; end if;
  if v_week.phase = 'archived' then raise exception 'week_archived'; end if;
  -- REQ §13.100 (QB16): an immediate ("car now") request needs a live week. Refuse clearly instead of
  -- leaving it `submitted` in a week nobody is placing right now.
  if v_series_id is null and v_week.phase not in ('published', 'live') and not v_can_manage
     and v_depart_at is not null and v_depart_at <= now() + interval '1 hour'
     and v_depart_at >= now() - interval '1 hour' then
    raise exception 'car_now_week_not_live' using errcode = 'P0001';
  end if;
  -- REQ §13.155 (owner 2026-10-26): in a partly published week a day the Sadran has not published yet takes no
  -- member requests or edits (it was auto-approved onto a draft ride before); the week's Sadran still may.
  if v_week.phase in ('published', 'live') and not v_can_manage and cardinality(v_week.published_days) > 0
     and coalesce(v_depart_at, v_return_at) is not null
     and not ((coalesce(v_depart_at, v_return_at) at time zone 'Asia/Jerusalem')::date = any(v_week.published_days)) then
    raise exception 'day_not_published' using errcode = 'P0001';
  end if;
  if not exists (select 1 from public.department_members where department_id=v_department_id and profile_id=v_requester_id and removed_at is null) then raise exception 'not_authorized'; end if;

  if v_trip_shape <> 'round_trip' then
    v_needs_car := true;
    -- REQ §13.88: the member no longer chooses a car mode; when omitted, default to
    -- the requester's driving ability — a non-driver's leg is `passenger`, everyone
    -- else's is `relay`. An explicit value (Sadran/board, older clients) is kept as-is.
    if v_one_way_mode is null then
      select case when p.does_not_drive then 'passenger'::public.leg_car_mode else 'relay'::public.leg_car_mode end
        into v_one_way_mode
      from public.profiles p where p.id = v_requester_id;
    end if;
  end if;

  -- R6B7 (REQ §13.109): asking to join a ride the requester is already on is refused.
  if v_join_ride_id is not null and exists (
    select 1 from public.rides r where r.id = v_join_ride_id
      and (r.driver_id = v_requester_id
           or exists (select 1 from public.ride_passengers rp where rp.ride_id = r.id and rp.person_id = v_requester_id)
           or exists (select 1 from public.ride_requests rr join public.requests q on q.id = rr.request_id
                      where rr.ride_id = r.id and q.requester_id = v_requester_id and q.id is distinct from v_request_id)
           or exists (select 1 from public.ride_requests rr join public.request_companions rc on rc.request_id = rr.request_id
                      where rr.ride_id = r.id and rc.profile_id = v_requester_id))
  ) then
    raise exception 'join_own_ride' using errcode = 'P0001';
  end if;

  -- REQ §13.93: origin defaults to the requester's default_origin_id for this department,
  -- else the department home; an explicit origin_id/origin_text always wins.
  if v_origin_id is null and v_origin_text is null and v_join_ride_id is not null then
    select r.origin_id into v_origin_id from public.rides r where r.id = v_join_ride_id and r.department_id = v_department_id;
  end if;
  if v_origin_id is null and v_origin_text is null then
    select dm.default_origin_id into v_origin_id from public.department_members dm
      where dm.department_id = v_department_id and dm.profile_id = v_requester_id and dm.removed_at is null;
    if v_origin_id is null then
      select home_destination_id into v_origin_id from public.departments where id = v_department_id;
    end if;
  end if;

  -- R7B12 (REQ §13.109 e): the same place as origin and destination is refused.
  if (v_origin_id is not null and v_origin_id = nullif(payload ->> 'destination_id', '')::uuid)
     or (v_origin_text is not null and lower(btrim(v_origin_text)) = lower(btrim(coalesce(nullif(payload ->> 'destination_text', ''), '')))) then
    raise exception 'origin_equals_destination' using errcode = 'P0001';
  end if;

  -- REQ §13.93: trip_type is the source of truth when sent; otherwise derive it from the
  -- legacy fields above (same mapping as the 20261004100200 backfill).
  if v_trip_type_in is not null then
    v_trip_type := v_trip_type_in::public.trip_type;
    case v_trip_type
      when 'round_trip' then
        v_trip_shape := 'round_trip'; v_needs_car := true; v_one_way_mode := null;
      when 'one_way' then
        v_trip_shape := 'one_way_to'; v_needs_car := true; v_one_way_mode := 'relay';
      when 'drop_off' then
        if v_return_at is not null then
          v_trip_shape := 'round_trip'; v_needs_car := false; v_one_way_mode := null;
        else
          v_trip_shape := 'one_way_to'; v_needs_car := false;
          if v_one_way_mode is null then
            select case when p.does_not_drive then 'passenger'::public.leg_car_mode else 'relay'::public.leg_car_mode end
              into v_one_way_mode
            from public.profiles p where p.id = v_requester_id;
          end if;
        end if;
    end case;
  else
    v_trip_type := case when v_trip_shape = 'round_trip' and v_needs_car then 'round_trip'::public.trip_type else 'drop_off'::public.trip_type end;
  end if;
  -- REQ §13.126 g: only a two-way trip the requester drives (stored as a הקפצה with a pickup) keeps the car at the destination.
  if v_keep_car and (v_trip_type <> 'drop_off' or v_trip_shape <> 'round_trip'
     or exists (select 1 from public.profiles p where p.id = v_requester_id and p.does_not_drive)) then
    raise exception 'invalid_keep_car_at_destination' using errcode = 'P0001';
  end if;

  if v_request_id is not null then
    select * into v_existing from public.requests where id = v_request_id for update;
    if v_existing is null then
      raise exception 'request_not_found' using errcode = 'P0001';
    end if;
    -- REQ §13.127: everyone related to the request may edit it, not only the requester.
    if v_existing.requester_id <> v_actor and not public.request_related(v_request_id, v_actor)
       and not public.can_manage_week(v_existing.department_id, v_existing.week_start) then
      raise exception 'not_authorized' using errcode = 'P0001';
    end if;
    if v_existing.department_id is distinct from v_department_id or v_existing.week_start is distinct from v_week_start then raise exception 'not_authorized'; end if;
    -- REQ §13.169 (b): the who chip moves the request to the rider who drives (a member of the department, checked above).
    v_requester_changed := v_existing.requester_id is distinct from v_requester_id;
    -- REQ §13.169 (c): what the riders saw before this save.
    perform public._ride_edit_capture(v_request_id);
    -- REQ §13.77 v1: a multi-day series is cancelled and resubmitted, never edited leg by leg.
    if v_existing.series_id is not null or v_series_id is not null then
      raise exception 'series_edit_not_supported' using errcode = 'MDR02';
    end if;
    -- REQ §13.101 (f): on a published/live day the requester may edit their own request; the new
    -- version is placed (or released to the waiting list after a confirmation). A closed, unpublished
    -- day keeps request_window_closed (the member contacts the Sadran).
    -- REQ §13.127: so may anyone related to it (who filed it, a companion, someone on its ride, the private car's owner).
    -- R21U9 (owner triage 2026-11-16): the week's Sadran saving the form edits the same way, with the same questions,
    -- instead of `request_not_editable` on a request whose ride is confirmed
    v_published_edit := v_week.phase in ('published', 'live')
      and (v_requester_id = v_actor or (v_actor is not null and public.request_related(v_request_id, v_actor)) or v_can_manage);
    if v_published_edit then
      -- ED1 (REQ item 252): editable until the end of the request's day, whatever the hours.
      if (coalesce(v_existing.return_at, v_existing.depart_at) at time zone 'Asia/Jerusalem')::date < (now() at time zone 'Asia/Jerusalem')::date then raise exception 'request_not_editable'; end if;
    elsif not v_can_manage and (v_week.phase not in ('open','solving') or now() > v_week.close_at or now() < v_week.open_at) then raise exception 'request_window_closed'; end if;
    if v_existing.served_by_alternative then raise exception 'request_served_by_alternative' using errcode = 'P0001'; end if;
    if v_existing.status in ('cancelled','withdrawn') or (not v_published_edit and exists(select 1 from public.ride_requests rr join public.rides r on r.id=rr.ride_id where rr.request_id=v_request_id and r.status not in ('draft','cancelled'))) then raise exception 'request_not_editable'; end if;
    -- REQ §13.101 (h), R11B1: a save whose effective content equals the stored request changes nothing.
    v_unchanged := public._request_save_unchanged(v_request_id, payload, v_trip_type, v_trip_shape, v_needs_car, v_one_way_mode,
      v_origin_id, v_origin_text, v_depart_at, v_return_at);
    -- placement-neutral edit on a published/live day: only notes / description / ride type / preferred car / plan B changed
    v_neutral := v_published_edit and not v_unchanged and public._request_save_unchanged(v_request_id, payload, v_trip_type, v_trip_shape, v_needs_car,
      v_one_way_mode, v_origin_id, v_origin_text, v_depart_at, v_return_at, true);
    -- REQ §13.126 g: turning "the car is available at the destination" on or off changes how the trip is placed.
    if v_existing.keep_car_at_destination is distinct from v_keep_car or v_requester_changed then
      v_unchanged := false;
      v_neutral := false;
    end if;
    -- R20B8 (REQ item 235): a guest in someone else's ride who only moves their own hours, still inside that ride's
    -- hours, stays in it as it is (owner 2026-11-14); anything else goes the ordinary way below.
    v_guest_stays := v_published_edit and not v_unchanged and not v_neutral and not v_requester_changed
      and public._guest_edit_stays(v_request_id, payload, v_trip_type, v_trip_shape, v_needs_car, v_one_way_mode,
        v_origin_id, v_origin_text, v_depart_at, v_return_at);
    -- R22B7 (owner 2026-11-22): a driver whose ride carries someone else's trip moves an hour that carries nobody
    -- else: the ride is resized in place (as the siddur's edit-mode drag would), never released and placed again.
    if v_published_edit and not v_unchanged and not v_neutral and not v_guest_stays and not v_requester_changed then
      v_host_resize := public._host_edit_resize(v_request_id, payload, v_trip_type, v_trip_shape, v_needs_car, v_one_way_mode,
        v_origin_id, v_origin_text, v_depart_at, v_return_at);
    end if;
    -- REQ §13.102 (f), R2B20: the form asks before saving whether an edit would lose the current booking.
    -- R20 Q2 redo: a request hosting guests on an unpublished day's ride is put back on its car when it can be, so the
    -- probe tries the edit (every guest answered "release", so it never asks) and rolls it back.
    if v_probe_only and not v_published_edit and not v_unchanged and not v_neutral and exists (
         select 1 from public.rides rd
         join public.ride_requests h on h.ride_id = rd.id and h.request_id = v_request_id
         where rd.status = 'draft'
           and exists (select 1 from public.ride_requests g where g.ride_id = rd.id and g.request_id <> v_request_id)
           and (h.role = 'driver' or rd.driver_id is not distinct from v_existing.requester_id
                or (select b.request_id from public.ride_requests b where b.ride_id = rd.id
                    order by (b.role = 'driver') desc, b.created_at, b.request_id limit 1) = v_request_id)) then
      begin
        -- R21B4: the trial answers "yes" to the overlap question too (asked by the real save) - left unanswered it
        -- stopped the trial, and the form warned "you will lose the car" about an edit that keeps one.
        perform public.submit_request((payload - 'probe_only') || jsonb_build_object('overlap_confirmed', true, 'riders_off_route_ok', true, 'host_guests', (
          select jsonb_object_agg(g.request_id::text, 'release')
          from public.ride_requests h join public.ride_requests g on g.ride_id = h.ride_id and g.request_id <> v_request_id
          where h.request_id = v_request_id)));
        v_host_keeps := exists (select 1 from public.ride_requests rr join public.rides r on r.id = rr.ride_id
                                where rr.request_id = v_request_id and r.status <> 'cancelled');
        raise exception 'host_edit_probe_rollback';
      exception when others then
        if sqlerrm <> 'host_edit_probe_rollback' then v_host_keeps := false; end if;
      end;
    end if;
    if v_probe_only then
      return jsonb_build_object('probe_only', true, 'request_id', v_request_id, 'unchanged', v_unchanged, 'placement_neutral', v_neutral,
        -- REQ §13.158: a published/live-day edit never loses its booking (it is placed or refused).
        'would_lose_booking', not coalesce(v_host_keeps, false) and not v_published_edit and not v_unchanged and not v_neutral and (v_existing.status in ('assigned', 'merged', 'proposed') or exists (
          select 1 from public.ride_requests rr join public.rides r on r.id = rr.ride_id
          where rr.request_id = v_request_id and r.status <> 'cancelled')),
        'drives_others', coalesce((public.request_booking_info(v_request_id) ->> 'drives_others')::boolean, false),
        'affected_names', coalesce(public.request_booking_info(v_request_id) -> 'affected_names', '[]'::jsonb));
    end if;
    if not (payload ? 'expected_version') then perform public.raise_stale_version(); end if;
    if v_existing.version is distinct from (payload ->> 'expected_version')::int then
      perform public.raise_stale_version();
    end if;
    if v_unchanged then
      return jsonb_build_object('ok', true, 'unchanged', true, 'request_id', v_request_id, 'status', v_existing.status,
        'is_late', v_existing.is_late, 'warnings', '[]'::jsonb, 'overlaps', '[]'::jsonb);
    end if;
    if v_neutral then
      -- stored in place (the plan B is validated and saved by the same helper a normal edit uses)
      perform set_config('app.audit_reason', 'submit_request', true);
      update public.requests set
        notes = case when payload ? 'notes' then nullif(payload ->> 'notes', '') else notes end,
        ride_type_id = coalesce((payload ->> 'ride_type_id')::uuid, ride_type_id),
        ride_description = case when payload ? 'ride_description' then payload ->> 'ride_description' else ride_description end,
        preferred_car_id = case when payload ? 'preferred_car_id' then v_preferred_car_id else preferred_car_id end,
        fallback = public._request_fallback_from_payload(payload, fallback)
      where id = v_request_id;
      if payload ? 'fallback' or payload ? 'alternative' or v_existing.fallback <> 'none' then
        perform public._save_request_alternative(v_request_id, payload, v_existing.depart_at);
      end if;
      -- SN1 (REQ item 255): a note-only change is settled by itself — no Sadran notice (the board still marks it).
      if not v_form_notice then perform public._notify_request_edited_by_manager(v_request_id, v_actor); end if;
      return jsonb_build_object('ok', true, 'placement_neutral', true, 'unchanged', false, 'request_id', v_request_id,
        'status', v_existing.status, 'is_late', v_existing.is_late, 'warnings', '[]'::jsonb, 'overlaps', '[]'::jsonb);
    end if;
    if v_published_edit and not v_guest_stays and v_host_resize is null then
      v_booking := public.request_booking_info(v_request_id);
      if (v_booking ->> 'has_booking')::boolean and coalesce(current_setting('app.edit_probe_inner', true), 'off') <> 'on' then
        -- Probe: run the whole edit (release + new placement) in a subtransaction. A clean move onto a
        -- free car is kept (with others on the ride only once the member confirmed); anything else is rolled back.
        -- REQ §13.205 (owner 2026-11-09, production: a driver shortened his ride and the member who had joined it with
        -- "add passengers" was dropped): when the member drives their own ride and nobody else's request is on it — only people
        -- added to it — those people go along to wherever the new hours are placed; no question asked.
        select r.id into v_carry_from
        from public.ride_requests rr join public.rides r on r.id = rr.ride_id
        where rr.request_id = v_request_id and r.status not in ('cancelled', 'draft') and r.driver_id = v_existing.requester_id
          and exists (select 1 from public.ride_passengers rp where rp.ride_id = r.id)
          and not exists (select 1 from public.ride_requests x where x.ride_id = r.id and x.request_id <> v_request_id)
          and (select count(*) from public.ride_requests y join public.rides ry on ry.id = y.ride_id
               where y.request_id = v_request_id and ry.status not in ('cancelled', 'draft')) = 1;
        begin
          perform set_config('app.edit_probe_inner', 'on', true);
          v_probe := public.submit_request(payload || jsonb_build_object('confirm_release', true));
          perform set_config('app.edit_probe_inner', 'off', true);
          -- REQ §13.176: the new hours would be placed but overlap the member's own ride or request: ask first
          if coalesce(v_probe ->> 'status', '') = 'assigned' and coalesce((v_probe ->> 'overlap_unasked')::boolean, false) then
            perform public._ask_request_overlap(v_requester_id, v_depart_at, v_return_at, v_request_id);
          end if;
          if v_carry_from is not null and coalesce(v_probe ->> 'status', '') = 'assigned' then
            select r.id into v_carry_to
            from public.ride_requests rr join public.rides r on r.id = rr.ride_id
            where rr.request_id = v_request_id and r.status not in ('cancelled', 'draft') and r.id <> v_carry_from
            order by r.starts_at limit 1;
            -- the new ride must seat the request and everyone added (the request's own seats are on its row)
            if v_carry_to is null or not public.car_fits((select car_id from public.rides where id = v_carry_to),
                 (select coalesce(q.adults, 1) from public.requests q where q.id = v_request_id)::int
                   + (select count(*) from public.ride_passengers rp where rp.ride_id = v_carry_from and rp.seat_kind = 'adult')::int,
                 (select coalesce(q.child_seats, 0) from public.requests q where q.id = v_request_id)::int
                   + (select count(*) from public.ride_passengers rp where rp.ride_id = v_carry_from and rp.seat_kind = 'child_seat')::int,
                 (select coalesce(q.boosters, 0) from public.requests q where q.id = v_request_id)::int
                   + (select count(*) from public.ride_passengers rp where rp.ride_id = v_carry_from and rp.seat_kind = 'booster')::int) then
              v_carry_failed := true;
              raise exception 'release_probe_rollback' using errcode = 'PXRP1';
            end if;
            update public.ride_passengers set ride_id = v_carry_to where ride_id = v_carry_from;
            -- they were told the old ride was cancelled a moment ago; they are not losing it (the edit notice tells them
            -- the new hours), so that notice is taken back before it is delivered (its outbox rows go with it)
            delete from public.notifications n
            where n.event = 'outcome_changed' and n.data ->> 'variant' = 'ride_cancelled' and n.data ->> 'ride_id' = v_carry_from::text
              and n.recipient_id in (select rp.person_id from public.ride_passengers rp where rp.ride_id = v_carry_to);
            perform set_config('app.edit_probe_inner', 'off', true);
            return v_probe;
          end if;
          if coalesce(v_probe ->> 'status', '') = 'assigned' and (v_confirm or not (v_booking ->> 'drives_others')::boolean) then
            return v_probe;
          end if;
          raise exception 'release_probe_rollback' using errcode = 'PXRP1';
        exception when sqlstate 'PXRP1' then
          null;
        end;
        if coalesce(v_probe ->> 'status', '') = 'assigned' and not v_carry_failed then
          -- the new hours fit a car, but the member drives others who would be left without a driver: ask
          return jsonb_build_object('needs_confirmation', 'release_to_waitlist', 'unchanged', false,
            'drives_others', true, 'would_place', true,
            'affected_names', coalesce(v_booking -> 'affected_names', '[]'::jsonb));
        end if;
        -- OW1 (REQ §13.210): a change to one way that is refused only because the booked car would stay at the
        -- destination (its next ride starts elsewhere, or the week ends with it away from its base) asks instead:
        -- nothing changes now; the form resubmits with `allow_car_away`.
        if v_trip_type = 'one_way' and not coalesce((payload ->> 'allow_car_away')::boolean, false) then
          select r.car_id into v_away_car from public.ride_requests rr join public.rides r on r.id = rr.ride_id
          where rr.request_id = v_request_id and r.status <> 'cancelled' order by r.starts_at limit 1;
          begin
            perform set_config('app.edit_probe_inner', 'on', true);
            v_probe_away := public.submit_request(payload || jsonb_build_object('confirm_release', true, 'allow_car_away', true));
            raise exception 'release_probe_rollback' using errcode = 'PXRP1';
          exception when sqlstate 'PXRP1' then
            null;
          end;
          perform set_config('app.edit_probe_inner', 'off', true);
          perform set_config('app.car_stays_away', '', true);
          if coalesce(v_probe_away ->> 'status', '') = 'assigned'
             and (v_confirm or not coalesce((v_booking ->> 'drives_others')::boolean, false)) then
            return jsonb_build_object('ok', false, 'needs_confirmation', 'car_stays_away', 'unchanged', false,
              'request_id', v_request_id, 'status', v_existing.status,
              'car_name', (select c.name from public.cars c where c.id = v_away_car),
              -- which of the two reasons: a later ride of the car (true), or none and the car ends away from its base
              'next_ride', public.car_next_ride_origin(v_away_car, v_depart_at + interval '1 minute') is not null,
              'warnings', '[]'::jsonb, 'overlaps', '[]'::jsonb);
          end if;
        end if;
        -- PR3 (owner 2026-11-15): the booked car is taken at the new hours by another ride — ask, change nothing.
        if v_probe ? 'car_blocker' then
          return jsonb_build_object('ok', false, 'needs_confirmation', 'car_taken_choice', 'unchanged', false,
            'request_id', v_request_id, 'status', v_existing.status,
            'car_blocker', v_probe -> 'car_blocker', 'other_car', v_probe -> 'other_car',
            'my_ride', (select jsonb_build_object('id', r.id, 'version', r.version, 'car_id', r.car_id)
                          from public.ride_requests rr join public.rides r on r.id = rr.ride_id
                         where rr.request_id = v_request_id and r.status not in ('cancelled', 'draft')
                         order by r.starts_at limit 1),
            'warnings', '[]'::jsonb, 'overlaps', '[]'::jsonb);
        end if;
        -- REQ §13.158: an edit never costs the member the car. No car takes the new hours, so nothing changes;
        -- `discussion` when an open waiting-list discussion holds the car in those hours (try_auto_approve's offer).
        v_hold_group := coalesce(nullif(v_probe ->> 'group_offer', '')::uuid, (
          select public.waitlist_group_holding(c.id, v_depart_at,
            coalesce(v_return_at, v_depart_at) + make_interval(mins => coalesce(public.required_turnaround_minutes(v_department_id, v_week_start), 30)), v_request_id)
          from public.cars c
          where c.department_id = v_department_id and c.status = 'active' and c.type = 'shared'
            and public.waitlist_group_holding(c.id, v_depart_at,
              coalesce(v_return_at, v_depart_at) + make_interval(mins => coalesce(public.required_turnaround_minutes(v_department_id, v_week_start), 30)), v_request_id) is not null
          order by c.id limit 1));
        -- QA run 17 R17B13: `riders` when the member drives others on the ride — the car stays with them, so the new
        -- hours need the Sadran (or the riders' own edits), not "no car".
        -- R21U3 (owner 2026-11-16): a guest whose moved return alone falls outside the ride they ride in may stay and
        -- come back with it — the refusal names the ride's return so the form can offer it (`guest_ride_return`)
        if not coalesce((payload ->> 'guest_ride_return')::boolean, false)
           and public._guest_edit_stays(v_request_id, payload || jsonb_build_object('guest_ride_return', true), v_trip_type, v_trip_shape,
                 v_needs_car, v_one_way_mode, v_origin_id, v_origin_text, v_depart_at, v_return_at) then
          v_guest_return_at := (select max(r.ends_at) from public.ride_requests rr join public.rides r on r.id = rr.ride_id
                                where rr.request_id = v_request_id and rr.covers_return and r.status <> 'cancelled');
        end if;
        return jsonb_build_object('ok', false, 'edit_refused', case when v_hold_group is not null then 'discussion'
            when coalesce((v_booking ->> 'drives_others')::boolean, false) then 'riders' else 'no_car' end,
          'guest_ride_return_at', v_guest_return_at,
          'group_offer', v_hold_group, 'short_turnaround', v_probe -> 'short_turnaround', 'short_turnaround_before', v_probe -> 'short_turnaround_before',
          'request_id', v_request_id, 'unchanged', false, 'status', v_existing.status,
          'warnings', '[]'::jsonb, 'overlaps', '[]'::jsonb);
      end if;
    end if;
  end if;

  if v_probe_only then
    return jsonb_build_object('probe_only', true, 'would_lose_booking', false, 'unchanged', false);
  end if;

  -- A one-way shape stores no return_at: remember the last real one (payload, else the stored one) in
  -- kept_return_at; a shape that needs a return and got none gets the kept one back.
  if v_request_id is not null then
    v_prev_return := v_existing.return_at; v_prev_kept := v_existing.kept_return_at;
    v_prev_fallback := v_existing.fallback; v_prev_depart := v_existing.depart_at;
  end if;
  -- REQ §13.112 (a)/(b): the fallback this submit stores (validated token; the plan B row is written below).
  v_fallback := public._request_fallback_from_payload(payload, v_prev_fallback);
  if v_trip_shape = 'one_way_to' then
    v_kept := coalesce(v_return_at, v_prev_return, v_prev_kept);
    v_return_at := null;
  else
    v_return_at := coalesce(v_return_at, v_prev_kept);
  end if;

  -- REQ §13.110 (b): the way each end was entered. Stored values (update) or defaults (insert) unless the
  -- payload carries the keys; an explicit key set is validated as a whole.
  if v_request_id is not null then
    v_depart_anchor := v_existing.depart_anchor; v_arrive_by := v_existing.arrive_by;
    v_return_anchor := v_existing.return_anchor; v_leave_dest_at := v_existing.leave_dest_at;
  end if;
  if payload ? 'depart_anchor' or payload ? 'arrive_by' then
    if nullif(payload ->> 'depart_anchor', '') is not null and (payload ->> 'depart_anchor') not in ('leave', 'arrive') then
      raise exception 'invalid_anchor' using errcode = 'P0001';
    end if;
    v_depart_anchor := coalesce(nullif(payload ->> 'depart_anchor', '')::public.time_anchor, v_depart_anchor);
    v_arrive_by := nullif(payload ->> 'arrive_by', '')::timestamptz;
    v_anchors_explicit := true;
  end if;
  if payload ? 'return_anchor' or payload ? 'leave_dest_at' then
    if nullif(payload ->> 'return_anchor', '') is not null and (payload ->> 'return_anchor') not in ('leave', 'arrive') then
      raise exception 'invalid_anchor' using errcode = 'P0001';
    end if;
    v_return_anchor := coalesce(nullif(payload ->> 'return_anchor', '')::public.time_anchor, v_return_anchor);
    v_leave_dest_at := nullif(payload ->> 'leave_dest_at', '')::timestamptz;
    v_anchors_explicit := true;
  end if;
  if v_anchors_explicit then
    -- An end entered by its other hour needs that hour. REQ item 249 (a): a way may also carry BOTH of its hours -
    -- "להגיע עד" beside a stated "לצאת ב־" (after it), "לצאת משם ב־" beside a stated "בבית עד" (before it).
    if v_depart_anchor = 'arrive' and v_arrive_by is null then
      raise exception 'anchor_time_mismatch' using errcode = 'P0001';
    end if;
    if v_depart_anchor = 'leave' and v_arrive_by is not null and v_depart_at is not null and v_arrive_by <= v_depart_at then
      raise exception 'invalid_anchor_time' using errcode = 'P0001';
    end if;
    -- A one-way request keeps its (inactive) leave-there time (REQ §13.97), so only a request with a
    -- return needs the return end to be consistent.
    if v_return_at is not null and v_return_anchor = 'leave' and v_leave_dest_at is null then
      raise exception 'anchor_time_mismatch' using errcode = 'P0001';
    end if;
    if v_return_at is not null and v_return_anchor = 'arrive' and v_leave_dest_at is not null and v_leave_dest_at >= v_return_at then
      raise exception 'invalid_anchor_time' using errcode = 'P0001';
    end if;
    if v_arrive_by is not null and (
         not public.is_quarter_hour(v_arrive_by) or v_depart_at is null
         or (v_arrive_by at time zone 'Asia/Jerusalem')::date
              not between (v_depart_at at time zone 'Asia/Jerusalem')::date and (v_depart_at at time zone 'Asia/Jerusalem')::date + 1) then
      raise exception 'invalid_anchor_time' using errcode = 'P0001';
    end if;
    if v_leave_dest_at is not null and (
         not public.is_quarter_hour(v_leave_dest_at)
         or (coalesce(v_return_at, v_kept, v_depart_at) is not null and (v_leave_dest_at at time zone 'Asia/Jerusalem')::date
              not between (coalesce(v_return_at, v_kept, v_depart_at) at time zone 'Asia/Jerusalem')::date - 1
                      and (coalesce(v_return_at, v_kept, v_depart_at) at time zone 'Asia/Jerusalem')::date)) then
      raise exception 'invalid_anchor_time' using errcode = 'P0001';
    end if;
  end if;

  -- REQ §13.112 (c): "N hours somewhere in a window". An explicit `duration_locked` is validated as a whole; without the
  -- key the stored lock survives only an edit that keeps the block's length (a classic-form edit of the times drops it).
  if payload ? 'duration_locked' then
    v_locked := coalesce((payload ->> 'duration_locked')::boolean, false);
    if v_locked then
      perform public.assert_duration_lock(v_trip_type, v_series_id, v_depart_at, v_return_at,
        coalesce(nullif(payload ->> 'flex_depart_early', '')::interval, '0'), coalesce(nullif(payload ->> 'flex_depart_late', '')::interval, '0'),
        coalesce(nullif(payload ->> 'flex_return_early', '')::interval, '0'), coalesce(nullif(payload ->> 'flex_return_late', '')::interval, '0'),
        v_depart_anchor, v_return_anchor);
    end if;
  elsif v_request_id is not null then
    v_locked := v_existing.duration_locked and v_return_at - v_depart_at = v_existing.return_at - v_existing.depart_at;
  end if;

  if coalesce((payload->>'reserve_missing_driver')::boolean,false) and (
    v_request_id is not null or (v_requester_id is distinct from v_actor and not coalesce(v_member_flow, false)) or v_week.phase<>'live' or v_trip_shape='round_trip' or v_trip_type<>'drop_off' or v_join_ride_id is not null
  ) then raise exception 'invalid_quick_reservation';end if;
  -- R20 Q2 (owner 2026-11-14): the guests on a draft ride this request hosts (the same "host" test as
  -- release_request_draft_rides, which cancels such a ride) - put back after the edit when they still fit.
  if v_request_id is not null then
    select coalesce(jsonb_agg(jsonb_build_object('ride_id', rd.id, 'car_id', rd.car_id, 'request_id', g.request_id,
             'role', g.role, 'leg', g.leg, 'car_mode', g.car_mode, 'status', gq.status, 'status_reason', gq.status_reason,
             -- R20 Q2 redo: the editor's answer for this guest ("keep" despite the far hours / "release" to waiting)
             'decision', payload -> 'host_guests' ->> g.request_id::text)
             order by g.created_at, g.request_id), '[]'::jsonb) into v_host_guests
    from public.rides rd
    join public.ride_requests h on h.ride_id = rd.id and h.request_id = v_request_id
    join public.ride_requests g on g.ride_id = rd.id and g.request_id <> v_request_id
    join public.requests gq on gq.id = g.request_id
    where rd.status = 'draft'
      and (h.role = 'driver' or rd.driver_id is not distinct from v_existing.requester_id
           or (select b.request_id from public.ride_requests b where b.ride_id = rd.id
               order by (b.role = 'driver') desc, b.created_at, b.request_id limit 1) = v_request_id);
  end if;
  if v_request_id is not null then perform public.release_request_draft_rides(v_request_id); end if;
  if v_request_id is not null and v_published_edit and coalesce((v_booking ->> 'has_booking')::boolean, false) then
    -- confirmed (or probed) release of the old booking; the request starts over as `submitted`.
    -- R3B14: remember the booked car so the re-placement keeps it when it still fits.
    select r.car_id into v_old_edit_car from public.ride_requests rr join public.rides r on r.id = rr.ride_id
    where rr.request_id = v_request_id and r.status <> 'cancelled' order by r.starts_at limit 1;
    perform set_config('app.edit_prefer_car', coalesce(v_old_edit_car::text, ''), true);
    -- OW1 (REQ §13.210): the member said yes to leaving the booked car at the destination.
    perform set_config('app.car_stays_away', case when v_trip_type = 'one_way' and coalesce((payload ->> 'allow_car_away')::boolean, false)
      then coalesce(v_old_edit_car::text, '') else '' end, true);
    -- REQ §13.158: the old booking keeps counting against waiting-list holds (car_held_by_waitlist_group).
    perform set_config('app.edit_kept_rides', coalesce((select jsonb_agg(jsonb_build_object('car', r.car_id, 'from', r.starts_at, 'until', r.blocked_until))
      from public.ride_requests rr join public.rides r on r.id = rr.ride_id
      where rr.request_id = v_request_id and r.status <> 'cancelled' and r.car_id is not null), '[]'::jsonb)::text, true);
    -- R21B6: the hours the old ride gives up are offered once the new hours are placed (only what they leave free)
    perform set_config('app.edit_defer_offers', 'on', true);
    perform public.release_request_booking(v_request_id);
    perform set_config('app.edit_defer_offers', 'off', true);
    perform set_config('app.system_status_transition', 'on', true);
    update public.requests set status = 'submitted', status_reason = null where id = v_request_id;
    perform set_config('app.system_status_transition', 'off', true);
  end if;

  v_is_late := now() > v_week.close_at;
  -- R13M3: the Sadran editing someone else's request after the closing time does not make it late — it keeps its
  -- own lateness (no "late request" notice either; R13B15 already keeps the acting Sadran out of the Sadran notices).
  if v_request_id is not null and v_can_manage then   -- an edit (v_existing is only loaded for one)
    if v_existing.requester_id is distinct from v_actor then
      v_is_late := coalesce(v_existing.is_late, false);
    end if;
  end if;
  -- R2U4: a late request tells the Sadranim once (below), with its outcome, instead of late + waitlisted + contested.
  perform set_config('app.late_request_notice', case when v_is_late and v_series_id is null and not coalesce((payload->>'reserve_missing_driver')::boolean,false) then 'on' else 'off' end, true);

  perform set_config('app.audit_reason', 'submit_request', true);

  perform set_config('app.reset_request_baseline',case when v_member_flow then 'on' else 'off' end,true);
  if v_request_id is null then
    v_status := 'submitted';
    insert into public.requests (
      department_id, week_start, requester_id, filed_by, destination_id, destination_text, ride_type_id,
      origin_id, origin_text, trip_type,
      trip_shape, depart_at, return_at, one_way_car_mode, needs_car_at_destination,
      adults, child_seats, boosters, has_luggage, needs_tow_hitch,
      flex_depart_early, flex_depart_late, flex_return_early, flex_return_late,
      notes, is_late, submitted_at, status, freed_slot_opt_out, join_ride_id, template_id, preferred_car_id,
      series_id, series_index, series_count, kept_return_at,
      depart_anchor, arrive_by, return_anchor, leave_dest_at, duration_locked, fallback, keep_car_at_destination
    ) values (
      v_department_id, v_week_start, v_requester_id, v_actor,
      nullif(payload ->> 'destination_id', '')::uuid, nullif(payload ->> 'destination_text', ''),
      (payload ->> 'ride_type_id')::uuid,
      v_origin_id, v_origin_text, v_trip_type,
      v_trip_shape, v_depart_at, v_return_at, v_one_way_mode, v_needs_car,
      coalesce((payload ->> 'adults')::smallint, 1), coalesce((payload ->> 'child_seats')::smallint, 0),
      coalesce((payload ->> 'boosters')::smallint, 0), coalesce((payload ->> 'has_luggage')::boolean, false),
      coalesce((payload ->> 'needs_tow_hitch')::boolean, false),
      coalesce(nullif(payload ->> 'flex_depart_early', '')::interval, '0'),
      coalesce(nullif(payload ->> 'flex_depart_late', '')::interval, '0'),
      coalesce(nullif(payload ->> 'flex_return_early', '')::interval, '0'),
      coalesce(nullif(payload ->> 'flex_return_late', '')::interval, '0'),
      nullif(payload ->> 'notes', ''), v_is_late, now(), v_status,
      coalesce((payload ->> 'freed_slot_opt_out')::boolean, false),
      v_join_ride_id, nullif(payload ->> 'template_id', '')::uuid, v_preferred_car_id,
      v_series_id, v_series_index, v_series_count, v_kept,
      v_depart_anchor, v_arrive_by, v_return_anchor, v_leave_dest_at, v_locked, v_fallback, v_keep_car
    ) returning id into v_request_id;
  else
    -- The shift trigger moves a stored entered time with depart_at/return_at unless this statement sets it.
    perform set_config('app.request_anchors_explicit', case when v_anchors_explicit then 'on' else 'off' end, true);
    perform set_config('app.duration_lock_explicit', 'on', true);
    update public.requests set
      requester_id = v_requester_id,
      destination_id = nullif(payload ->> 'destination_id', '')::uuid,
      destination_text = nullif(payload ->> 'destination_text', ''),
      ride_type_id = (payload ->> 'ride_type_id')::uuid,
      origin_id = v_origin_id, origin_text = v_origin_text, trip_type = v_trip_type,
      trip_shape = v_trip_shape, depart_at = v_depart_at, return_at = v_return_at, kept_return_at = v_kept,
      one_way_car_mode = v_one_way_mode, needs_car_at_destination = v_needs_car,
      adults = coalesce((payload ->> 'adults')::smallint, adults),
      child_seats = coalesce((payload ->> 'child_seats')::smallint, child_seats),
      boosters = coalesce((payload ->> 'boosters')::smallint, boosters),
      has_luggage = coalesce((payload ->> 'has_luggage')::boolean, has_luggage),
      needs_tow_hitch = coalesce((payload ->> 'needs_tow_hitch')::boolean, needs_tow_hitch),
      flex_depart_early = coalesce(nullif(payload ->> 'flex_depart_early', '')::interval, flex_depart_early),
      flex_depart_late = coalesce(nullif(payload ->> 'flex_depart_late', '')::interval, flex_depart_late),
      flex_return_early = coalesce(nullif(payload ->> 'flex_return_early', '')::interval, flex_return_early),
      flex_return_late = coalesce(nullif(payload ->> 'flex_return_late', '')::interval, flex_return_late),
      notes = case when payload ? 'notes' then nullif(payload ->> 'notes','') else notes end,
      is_late = v_is_late,
      freed_slot_opt_out = coalesce((payload ->> 'freed_slot_opt_out')::boolean, freed_slot_opt_out),
      join_ride_id = coalesce(v_join_ride_id, join_ride_id),
      preferred_car_id = case when payload ? 'preferred_car_id' then v_preferred_car_id else preferred_car_id end,
      depart_anchor = v_depart_anchor, arrive_by = v_arrive_by,
      return_anchor = v_return_anchor, leave_dest_at = v_leave_dest_at, duration_locked = v_locked,
      fallback = v_fallback,
      keep_car_at_destination = v_keep_car,
      changed_since_solve = (v_week.phase not in ('open','solving'))
    where id = v_request_id
    returning status into v_status;
    perform set_config('app.request_anchors_explicit', 'off', true);
    perform set_config('app.duration_lock_explicit', 'off', true);
    -- REQ §13.169 (b): the new requester is no longer a companion of their own request (the form sends the rest).
    if v_requester_changed then
      delete from public.request_companions where request_id = v_request_id and profile_id = v_requester_id;
    end if;

    if v_week.phase in ('solving','published','live') then
      perform public.enqueue_notification(s.profile_id, 'request_changed', v_department_id, v_week_start,
        jsonb_build_object('requestId', v_request_id::text), jsonb_build_object('request_id', v_request_id),
        format('request_changed:%s:%s', v_request_id, now()))
      from public.sadranim_of(v_department_id, v_week_start) as s(profile_id);
    end if;
    if not v_form_notice then perform public._notify_request_edited_by_manager(v_request_id, v_actor); end if;
  end if;

  perform set_config('app.reset_request_baseline','off',true);
  if payload ? 'ride_description' or payload ? 'guest_passenger_names' then
    if payload ? 'ride_description' and jsonb_typeof(payload->'ride_description') not in ('string','null') then raise exception 'invalid_ride_description';end if;
    if payload ? 'guest_passenger_names' and jsonb_typeof(payload->'guest_passenger_names') not in ('array','null') then raise exception 'invalid_passenger_names';end if;
    if payload ? 'guest_passenger_names' and jsonb_typeof(payload->'guest_passenger_names')='array' and exists(
      select 1 from jsonb_array_elements(payload->'guest_passenger_names') value where jsonb_typeof(value)<>'string') then raise exception 'invalid_passenger_names';end if;
    update public.requests set ride_description=case when payload ? 'ride_description' then payload->>'ride_description' else ride_description end,
      guest_passenger_names=case when payload ? 'guest_passenger_names' then array(select jsonb_array_elements_text(case when payload->'guest_passenger_names'='null'::jsonb then '[]'::jsonb else payload->'guest_passenger_names' end)) else guest_passenger_names end
      where id=v_request_id;
  end if;
  if payload ? 'companion_ids' then
    if jsonb_typeof(payload->'companion_ids') not in ('array','null') then raise exception 'invalid_companions';end if;
    select array_agg(value::uuid) into v_companion_ids from jsonb_array_elements_text(case when payload->'companion_ids'='null'::jsonb then '[]'::jsonb else payload->'companion_ids' end);
    if cardinality(v_companion_ids)>20 or cardinality(v_companion_ids)<>(select count(distinct id) from unnest(v_companion_ids) id)
      or exists(select 1 from unnest(v_companion_ids) candidate(profile_id) where candidate.profile_id=v_requester_id or not exists(
        select 1 from public.profiles p join public.department_members dm on dm.profile_id=p.id where p.id=candidate.profile_id
        and p.approval_status='approved' and dm.department_id=v_department_id and dm.removed_at is null)) then raise exception 'invalid_companions';end if;
    -- DP1-3 (owner 2026-11-26): a newly named companion who already has a request or a ride at these hours is asked
    -- about first, with the shared "busy" question (`person_busy`; the form sends again with `overlap_confirmed`).
    -- Going ahead is fine: one person on two requests of a ride counts once (DP1-2).
    -- (not in a probe: the form's real save asks right after)
    if not v_overlap_confirmed and v_series_id is null and v_depart_at is not null
       and not coalesce((payload ->> 'probe_only')::boolean, false) then
      declare v_new_comp uuid;
      begin
        for v_new_comp in select c.id from unnest(v_companion_ids) c(id)
                           where not exists (select 1 from public.request_companions rc
                                              where rc.request_id = v_request_id and rc.profile_id = c.id)
                           order by c.id loop
          perform public._assert_person_free(v_new_comp, public.request_span(v_depart_at, v_return_at), null, v_request_id, false);
          if coalesce(current_setting('app.person_busy', true), '') <> 'allow' and exists (
               select 1 from public.requests oq
                where oq.id <> v_request_id and oq.department_id = v_department_id and oq.series_id is null
                  and oq.status not in ('withdrawn', 'cancelled', 'denied', 'external')
                  and (oq.requester_id = v_new_comp
                       or exists (select 1 from public.request_companions c where c.request_id = oq.id and c.profile_id = v_new_comp))
                  and public.request_span(oq.depart_at, oq.return_at) && public.request_span(v_depart_at, v_return_at)) then
            raise exception 'person_busy' using errcode = 'P0001',
              detail = jsonb_build_object('person_id', v_new_comp,
                'name', (select full_name from public.profiles where id = v_new_comp), 'rides', '[]'::jsonb)::text;
          end if;
        end loop;
      end;
    end if;
    -- DP1-5 (owner 2026-11-26): a companion taken off in the form hears it, and so does the driver, with the same notices
    -- as "הוצא" on the ride sheet (remove_ride_person) - unless they still ride the same way through another entry.
    declare
      v_gone uuid; v_on record; v_by text; v_route text; v_dest text; v_gone_name text;
    begin
      for v_gone in select rc.profile_id from public.request_companions rc
                    where rc.request_id = v_request_id and not (rc.profile_id = any(coalesce(v_companion_ids, '{}'::uuid[]))) loop
        select full_name into v_gone_name from public.profiles where id = v_gone;
        for v_on in select r.id, r.department_id, r.week_start, r.driver_id, r.origin_id, r.destination_id, rr.leg
                    from public.ride_requests rr join public.rides r on r.id = rr.ride_id
                    where rr.request_id = v_request_id and r.status <> 'cancelled' loop
          continue when v_gone is not distinct from v_on.driver_id or exists (
            select 1 from public.ride_requests o join public.requests oq on oq.id = o.request_id
            where o.ride_id = v_on.id and o.request_id <> v_request_id and (v_on.leg = 'both' and o.leg = 'both' or v_on.leg <> 'both' and o.leg in ('both', v_on.leg))
              and (oq.requester_id = v_gone or exists (select 1 from public.request_companions c where c.request_id = oq.id and c.profile_id = v_gone))
            union all
            select 1 from public.ride_passengers rp where rp.ride_id = v_on.id and rp.person_id = v_gone
              and (v_on.leg = 'both' and rp.leg = 'both' or v_on.leg <> 'both' and rp.leg in ('both', v_on.leg)));
          select full_name into v_by from public.profiles where id = v_actor;
          select name into v_dest from public.destinations where id = v_on.destination_id;
          v_route := public.route_label(v_on.department_id, v_on.origin_id, null, v_on.destination_id, null);
          if v_gone is distinct from v_actor then
            perform public.enqueue_notification(v_gone, 'outcome_changed', v_on.department_id, v_on.week_start,
              jsonb_build_object('byName', coalesce(v_by, ''), 'destination', coalesce(v_dest, ''), 'route', coalesce(v_route, '')),
              jsonb_build_object('variant', 'passenger_removed_you', 'ride_id', v_on.id),
              format('passenger_removed_you:%s:%s:%s', v_on.id, v_gone, clock_timestamp()));
          end if;
          if v_on.driver_id is not null and v_on.driver_id is distinct from v_actor then
            perform public.enqueue_notification(v_on.driver_id, 'outcome_changed', v_on.department_id, v_on.week_start,
              jsonb_build_object('byName', coalesce(v_by, ''), 'names', coalesce(v_gone_name, '')),
              jsonb_build_object('variant', 'passengers_removed', 'ride_id', v_on.id),
              format('passengers_removed:%s:%s:%s', v_on.id, v_gone, clock_timestamp()));
          end if;
        end loop;
      end loop;
    end;
    delete from public.request_companions where request_id=v_request_id;
    insert into public.request_companions(request_id,profile_id) select v_request_id,id from unnest(v_companion_ids) id;
  end if;
  if payload ? 'guest_passenger_names' or payload ? 'companion_ids' then perform public.assert_named_passenger_counts(v_request_id);end if;

  -- REQ §13.93 "Multi-stop rides": payload `stops` replaces the request's whole set, in route
  -- order per leg; absent key = leave existing stops untouched (same convention as `notes`).
  if payload ? 'stops' then
    perform public.replace_request_stops(v_request_id, v_department_id, v_return_at is not null, payload -> 'stops');
  end if;

  -- REQ item 246 h: `riders` = who of this request gets on / off where per direction, the complete list (absent = untouched;
  -- rows equal to the whole ride are not stored).
  if payload ? 'riders' then
    perform public.replace_request_riders(v_request_id, v_department_id, payload -> 'riders');
  end if;

  -- REQ item 248 (owner 2026-11-17): someone on the ride gets on or off at a place the edit took off the route (a removed
  -- stop): never dropped silently. Nothing is saved until the editor said yes (`riders_off_route_ok`); then they ride from
  -- the start / to the end of that way and the change notice says so.
  if v_request_id is not null then
    v_off_route := public._riders_off_route(v_request_id);
    if jsonb_array_length(v_off_route) > 0 then
      if not coalesce((payload ->> 'riders_off_route_ok')::boolean, false) then
        raise exception 'riders_off_route' using errcode = 'P0001', detail = jsonb_build_object('riders', v_off_route)::text;
      end if;
      perform public._clear_riders_off_route(v_request_id, v_off_route);
    end if;
  end if;

  -- REQ §13.112 (a)/(b): plan B / "אסתדר" (validated against the row just written; keys absent = keep, moved with the day).
  if payload ? 'fallback' or payload ? 'alternative' or (v_is_edit and v_fallback <> 'none') then
    perform public._save_request_alternative(v_request_id, payload, v_prev_depart);
  end if;

  -- REQ §13.93: a requester who does not drive, and has no driving companion on board,
  -- may only file a הקפצה (drop_off) -- checked after companions are written above.
  if v_trip_type <> 'drop_off' then
    v_eligible_driver := public.eligible_leg_driver(v_request_id);
    if v_eligible_driver is null then
      raise exception 'non_driver_needs_drop_off' using errcode = 'P0001';
    end if;
  end if;

  -- Duplicate detection (warn, never block, REQ §5.3).
  if exists (
    select 1 from public.requests q
    where q.requester_id = v_requester_id and q.id <> v_request_id and q.status not in ('withdrawn','cancelled','denied','external')
      and q.department_id = v_department_id
      -- REQ §13.77: the legs of one multi-day series overlap each other by construction.
      and (v_series_id is null or q.series_id is distinct from v_series_id)
      and public.request_span(q.depart_at, q.return_at) && public.request_span(v_depart_at, v_return_at)
  ) then
    v_warnings := v_warnings || '"DUPLICATE_OVERLAP"'::jsonb;
    v_own_overlap := v_series_id is null;
  end if;
  -- REQ §13.100 (QB8): an overlapping ride the member already has (driver, or named on a reservation),
  -- not only an overlapping request.
  -- REQ §13.176: only the member's own part of that ride counts (a pickup on the way back leaves the morning free).
  if v_series_id is null and not v_own_overlap and (
    exists (select 1 from public._person_busy_rides(v_requester_id, public.request_span(v_depart_at, v_return_at), null, v_request_id, false) b
            join public.rides r on r.id = b.ride_id where r.department_id = v_department_id)
    or (v_join_ride_id is not null and exists (
      select 1 from public._person_busy_rides(v_requester_id, (select tstzrange(j.starts_at, j.ends_at, '[)') from public.rides j where j.id = v_join_ride_id),
                                              v_join_ride_id, v_request_id, false) b
      join public.rides r on r.id = b.ride_id where r.department_id = v_department_id))
  ) then
    v_warnings := v_warnings || '"DUPLICATE_OVERLAP"'::jsonb;
    v_own_overlap := true;
  end if;

  -- REQ §13.101 (g): name the member's own overlapping requests/rides so the form can offer to cancel one.
  if v_series_id is null then
    select coalesce(jsonb_agg(x.o), '[]'::jsonb) into v_overlaps from (
      select jsonb_build_object('request_id', y.request_id, 'ride_id', y.ride_id) as o from (
        select q.id as request_id,
               (select rr.ride_id from public.ride_requests rr join public.rides r on r.id = rr.ride_id
                 where rr.request_id = q.id and r.status not in ('cancelled', 'draft') order by r.starts_at limit 1) as ride_id
        from public.requests q
        where q.requester_id = v_requester_id and q.id <> v_request_id and q.department_id = v_department_id
          and q.status not in ('withdrawn','cancelled','denied','external')
          and public.request_span(q.depart_at, q.return_at) && public.request_span(v_depart_at, v_return_at)
        union
        select (select rr.request_id from public.ride_requests rr join public.requests rq on rq.id = rr.request_id
                 where rr.ride_id = r.id and rq.requester_id = v_requester_id order by rr.request_id limit 1), r.id
        from public.rides r
        where r.department_id = v_department_id
          and (r.id in (select b.ride_id from public._person_busy_rides(v_requester_id, public.request_span(v_depart_at, v_return_at), null, v_request_id, false) b)
           or (v_join_ride_id is not null and r.id in (select b.ride_id from public._person_busy_rides(v_requester_id,
                 (select tstzrange(j.starts_at, j.ends_at, '[)') from public.rides j where j.id = v_join_ride_id), v_join_ride_id, v_request_id, false) b)))
      ) y
    ) x;
  end if;

  -- Seat-fit warning (warn, never block).
  if not exists (
    select 1 from public.cars c join public.car_seat_configs csc on csc.car_id = c.id
    where c.department_id = v_department_id and c.status = 'active'
      and csc.adults >= coalesce((payload ->> 'adults')::smallint, 1)
      and csc.child_seats >= coalesce((payload ->> 'child_seats')::smallint, 0)
      and csc.boosters >= coalesce((payload ->> 'boosters')::smallint, 0)
  ) then
    v_warnings := v_warnings || '"NO_CAR_FITS_SEATS"'::jsonb;
  end if;
  -- REQ §13.101 (a): large luggage needs a car with a large trunk.
  if coalesce((payload ->> 'has_luggage')::boolean, false) and not exists (
    select 1 from public.cars c where c.department_id = v_department_id and c.status = 'active' and 'large_trunk' = any(c.features)
  ) then
    v_warnings := v_warnings || '"NO_CAR_FITS_LUGGAGE"'::jsonb;
  end if;
  -- REQ §13.200: a towing request needs a car with the hitch.
  if coalesce((payload ->> 'needs_tow_hitch')::boolean, false) and not exists (
    select 1 from public.cars c where c.department_id = v_department_id and c.status = 'active' and 'tow_hitch' = any(c.features)
  ) then
    v_warnings := v_warnings || '"NO_CAR_FITS_TOW_HITCH"'::jsonb;
  end if;

  -- REQ §13.111 (a): a member's own placement choices may waive their large-trunk requirement: a quick / car-now
  -- request (payload `ask_small_trunk`) and ask-to-join (`join_ride_id`) refuse with needs_large_trunk when a car
  -- without a large trunk would be the only way to place them, unless the payload carries `allow_small_trunk`.
  -- Plain submits (no flag) and the automatic placement stay strict.
  v_allow_small := coalesce((payload ->> 'allow_small_trunk')::boolean, false);
  v_ask_small := v_allow_small or coalesce((payload ->> 'ask_small_trunk')::boolean, false) or v_join_ride_id is not null;
  if v_join_ride_id is not null and (public.request_needs_large_trunk(v_request_id) or public.request_needs_tow_hitch(v_request_id)) then
    select r.car_id into v_join_car from public.rides r where r.id = v_join_ride_id;
    if v_join_car is not null and not public.car_meets_needs(v_join_car,
         case when public.request_needs_large_trunk(v_request_id) then 1 else 0 end,
         case when public.request_needs_tow_hitch(v_request_id) then 1 else 0 end) then
      if not v_allow_small then
        raise exception 'needs_large_trunk' using errcode = 'P0001', detail = public._small_trunk_detail(array[v_request_id], v_join_car);
      end if;
      update public.requests set luggage_waived_at = now(), luggage_waived_by = v_actor where id = v_request_id;
    end if;
  end if;

  -- "Ask to join" a temporary car: create + send the merge proposal straight to the owner (REQ §13.43).
  if v_join_ride_id is not null then
    select c.type, c.owner_id into v_join_car_type, v_join_owner
    from public.rides r join public.cars c on c.id = r.car_id where r.id = v_join_ride_id;
    if v_join_car_type = 'temporary' then
      perform public.create_proposal(v_request_id, v_join_ride_id, 'merge',
        jsonb_build_object('ride_id', v_join_ride_id, 'legs', jsonb_build_array(
          jsonb_build_object('leg', 'both', 'ride_id', v_join_ride_id, 'car_mode', 'passenger'))),
        'ASK_TO_JOIN_TEMP_CAR', array[v_join_owner], 'ask_to_join');
    end if;
  end if;

  -- REQ §13.135 (c): a private car chosen in the form takes the round trip at once, in any week phase (never another
  -- car instead); a busy car refuses the submit so the member can pick other times.
  -- REQ §13.206: a one-way trip too - the ride ends after the route time and leaves the car at the destination, so
  -- both ends must be list places (place_request_on_car then also checks the car stands at the origin).
  if v_preferred_car_id is not null and v_trip_type in ('round_trip', 'one_way') and v_series_id is null and v_join_ride_id is null
     and coalesce((payload->>'reserve_missing_driver')::boolean, false) = false
     and exists (select 1 from public.cars c join public.requests q on q.id = v_request_id
                 where c.id = v_preferred_car_id and c.type = 'temporary' and c.status = 'active'
                   and (public.may_use_private_car(c.id, v_actor, v_week_start) or public.may_use_private_car(c.id, q.requester_id, v_week_start) or public.may_use_private_car(c.id, q.filed_by, v_week_start))) then
    v_own_car := v_preferred_car_id;
    if (v_depart_at at time zone 'Asia/Jerusalem')::date < (now() at time zone 'Asia/Jerusalem')::date then raise exception 'ride_in_past' using errcode = 'P0001'; end if;   -- ED1
    v_own_turnaround := coalesce(public.required_turnaround_minutes(v_department_id, v_week_start), 30);
    v_own_end := v_return_at;
    if v_trip_type = 'one_way' then
      if v_depart_at is null or exists (select 1 from public.requests q where q.id = v_request_id
                                         and (q.origin_id is null or q.destination_id is null)) then
        raise exception 'own_car_one_way_place' using errcode = 'P0001';
      end if;
      v_own_end := greatest(public._round_up_ride_end(v_depart_at,
        v_depart_at + make_interval(mins => greatest(coalesce(public.request_leg_route_minutes(v_request_id, 'out'), 30), 0))),
        v_depart_at + interval '15 minutes');
    end if;
    if exists (select 1 from public.rides r where r.car_id = v_own_car and r.status <> 'cancelled'
               and not exists (select 1 from public.ride_requests rr where rr.ride_id = r.id and rr.request_id = v_request_id)
               and tstzrange(r.starts_at, r.blocked_until, '[)') && tstzrange(v_depart_at, v_own_end + make_interval(mins => v_own_turnaround), '[)'))
       or exists (select 1 from public.car_maintenance_blocks b where b.car_id = v_own_car
               and tstzrange(b.starts_at, b.ends_at, '[)') && tstzrange(v_depart_at, v_own_end, '[)')) then
      raise exception 'own_car_not_free' using errcode = 'P0001';
    end if;
  end if;

  -- Placement on submit (REQ §13.93/§13.94): only round_trip and an explicit one_way ("I take the
  -- car") go through try_auto_approve() once a week is published/live. Every drop_off, with or
  -- without a pickup, is two separate trips for the Sadran/solver: waitlisted in a live week.
  -- REQ §13.176 (owner 2026-11-01): an overlap with the member's own ride or request is a question - for whoever files
  -- it, the member or someone on their behalf - never a quiet trip to the waiting list for the Sadran. Confirmed
  -- (`overlap_confirmed`), the request is placed like any other. Inside an edit's trial placement nobody is asked yet:
  -- the trial notes it (`overlap_unasked`) and the edit asks only when the new hours would really be placed.
  if v_own_overlap and not v_overlap_confirmed
     and v_week.phase in ('published', 'live') and v_trip_type in ('round_trip', 'one_way') then
    if coalesce(current_setting('app.edit_probe_inner', true), 'off') = 'on' then
      v_overlap_unasked := true;
    else
      perform public._ask_request_overlap(v_requester_id, v_depart_at, v_return_at, v_request_id);
    end if;
  end if;
  if v_guest_stays then
    -- R20B8: nothing to place; the ride is unchanged (the Sadran got request_changed with the update above)
    -- R21B2: and nobody rides differently, so the request form's "ride edited" notice of this save is dropped
    perform set_config('app.ride_edit_before',
      (coalesce(nullif(current_setting('app.ride_edit_before', true), ''), '{}')::jsonb - v_request_id::text)::text, true);
    v_auto_result := jsonb_build_object('status', v_existing.status, 'reason', 'GUEST_STAYS',
      'ride_id', (select rr.ride_id from public.ride_requests rr join public.rides r on r.id = rr.ride_id
                  where rr.request_id = v_request_id and r.status <> 'cancelled' order by r.starts_at limit 1));
  elsif v_host_resize is not null then
    -- R22B7: the same ride on the same car at the new hours; its riders keep their parts (the form's `ride_edited`
    -- notice tells them the ride's new hours)
    update public.rides set starts_at = (v_host_resize ->> 'starts_at')::timestamptz, ends_at = (v_host_resize ->> 'ends_at')::timestamptz
    where id = (v_host_resize ->> 'ride_id')::uuid;
    v_auto_result := jsonb_build_object('status', 'assigned', 'reason', 'HOST_RESIZED',
      'ride_id', (v_host_resize ->> 'ride_id')::uuid, 'car_id', (v_host_resize ->> 'car_id')::uuid);
    -- the hours the ride gives up are offered (R21B6: an earlier start, or an earlier end when the car comes back)
    if (v_host_resize ->> 'starts_at')::timestamptz > (v_host_resize ->> 'old_starts_at')::timestamptz then
      perform public._offer_freed_time((v_host_resize ->> 'ride_id')::uuid, (v_host_resize ->> 'car_id')::uuid,
        (v_host_resize ->> 'old_starts_at')::timestamptz, (v_host_resize ->> 'starts_at')::timestamptz,
        (v_host_resize ->> 'origin_id')::uuid, 'shorten', false, (v_host_resize ->> 'ride_id')::uuid);
    end if;
    if (v_host_resize ->> 'ends_at')::timestamptz < (v_host_resize ->> 'old_ends_at')::timestamptz
       and (v_host_resize ->> 'brings_back')::boolean then
      perform public._offer_freed_time((v_host_resize ->> 'ride_id')::uuid, (v_host_resize ->> 'car_id')::uuid,
        (v_host_resize ->> 'ends_at')::timestamptz, (v_host_resize ->> 'old_ends_at')::timestamptz,
        (v_host_resize ->> 'origin_id')::uuid, 'shorten', false, (v_host_resize ->> 'ride_id')::uuid);
    end if;
  elsif coalesce((payload->>'reserve_missing_driver')::boolean,false) then
    v_auto_result:=public.reserve_live_one_way_slot(v_request_id);
    perform public.enqueue_notification(s.profile_id,'waitlisted_request',v_department_id,v_week_start,
      jsonb_build_object('requestId',v_request_id::text),jsonb_build_object('request_id',v_request_id,'ride_id',v_auto_result->>'ride_id'),
      format('waitlisted_request:%s',v_request_id)) from public.sadranim_of(v_department_id,v_week_start) as s(profile_id)
    where coalesce(current_setting('app.late_request_notice', true), 'off') <> 'on';
  elsif v_own_car is not null then
    -- REQ §13.135 (c): on the chosen private car (pending proposals of the request are settled like place_on_own_car).
    perform set_config('app.audit_reason', 'own_car_from_form', true);
    update public.proposals p set status = 'withdrawn'
    where p.status in ('draft', 'sent')
      and (p.request_id = v_request_id or exists (select 1 from public.proposal_parties pp where pp.proposal_id = p.id and pp.request_id = v_request_id));
    v_edit_prev_sys := coalesce(nullif(current_setting('app.system_status_transition', true), ''), 'off');
    perform set_config('app.system_status_transition', 'on', true);
    v_edit_ride := public.place_request_on_car(v_request_id, v_own_car, false, v_actor, null, null, null, 'OWN_CAR');
    perform set_config('app.system_status_transition', v_edit_prev_sys, true);
    v_auto_result := jsonb_build_object('status', 'assigned', 'reason', 'OWN_CAR', 'ride_id', v_edit_ride, 'car_id', v_own_car);
    select full_name into v_own_by from public.profiles where id = v_actor;
    perform public.enqueue_notification(s.profile_id, 'outcome_changed', v_department_id, v_week_start,
      jsonb_build_object('byName', coalesce(v_own_by, ''), 'route', coalesce(public.request_route_label(v_request_id), ''),
        'day', public.day_date_label(v_depart_at), 'car', (select name from public.cars where id = v_own_car)),
      jsonb_build_object('variant', 'own_car_placed', 'request_id', v_request_id, 'ride_id', v_edit_ride,
        'url', format('/sadran/%s/%s/board', v_department_id, v_week_start)),
      format('own_car_placed:%s:%s:%s', v_request_id, s.profile_id, clock_timestamp()))
    from public.sadranim_of(v_department_id, v_week_start) as s(profile_id)
    where s.profile_id is distinct from v_actor and v_week.phase in ('published', 'live');
  elsif v_series_id is not null then
    -- REQ §13.77: placement is all-or-nothing across every leg — try_auto_approve_series()
    -- is called once by submit_series_request() after the last leg exists.
    v_auto_result := null;
  elsif v_join_ride_id is not null and v_week.phase in ('published', 'live') then
    -- R3B10: the member asked for THIS ride; no other car is ever picked for them.
    if v_week.phase = 'live' then
      perform set_config('app.system_status_transition', 'on', true);
      update public.requests set status = 'waitlisted', status_reason = 'ASK_TO_JOIN' where id = v_request_id;
      perform set_config('app.system_status_transition', 'off', true);
    end if;
    if v_join_car_type is distinct from 'temporary' then
      perform public.enqueue_notification(s.profile_id, 'waitlisted_request', v_department_id, v_week_start,
        jsonb_build_object('requestId', v_request_id::text, 'rideLabel', public._ask_to_join_ride_label(v_join_ride_id)),
        jsonb_build_object('request_id', v_request_id, 'variant', 'ask_to_join'),
        format('waitlisted_request:%s', v_request_id))
      from public.sadranim_of(v_department_id, v_week_start) as s(profile_id)
      where coalesce(current_setting('app.late_request_notice', true), 'off') <> 'on';
    end if;
    v_auto_result := jsonb_build_object('status', case when v_week.phase = 'live' then 'waitlisted' else 'submitted' end,
      'reason', 'ASK_TO_JOIN');
  elsif v_week.phase in ('published','live')
    and v_trip_type in ('round_trip', 'one_way') then
    -- REQ §13.111 (a): the strict placement (it already prefers a large-trunk car) is tried first; only when it finds
    -- no car and a car without a large trunk would take the request is the member asked ("לשבץ בכל זאת?").
    if v_ask_small and (public.request_needs_large_trunk(v_request_id) or public.request_needs_tow_hitch(v_request_id)) then
      v_small_car := public._small_trunk_probe(v_request_id);
      if v_small_car is not null then
        if not v_allow_small then
          raise exception 'needs_large_trunk' using errcode = 'P0001', detail = public._small_trunk_detail(array[v_request_id], v_small_car);
        end if;
        update public.requests set luggage_waived_at = now(), luggage_waived_by = v_actor where id = v_request_id;
        v_waived_here := true;
      end if;
    end if;
    -- REQ §13.127 (c): an edited round trip that was booked on a private car goes back on that car when it still
    -- fits (try_auto_approve only knows shared cars); place_request_on_car checks the owner's consent.
    -- REQ §13.206: so does a one-way trip.
    if v_published_edit and v_old_edit_car is not null
       and exists (select 1 from public.cars c where c.id = v_old_edit_car and c.type = 'temporary') then
      v_edit_prev_sys := coalesce(nullif(current_setting('app.system_status_transition', true), ''), 'off');
      perform set_config('app.system_status_transition', 'on', true);
      begin
        v_edit_ride := public.place_request_on_car(v_request_id, v_old_edit_car, false, v_actor, null, null, null, 'OWN_CAR');
      exception when others then
        v_edit_ride := null;
      end;
      perform set_config('app.system_status_transition', v_edit_prev_sys, true);
      if v_edit_ride is not null then
        v_auto_result := jsonb_build_object('status', 'assigned', 'reason', 'OWN_CAR', 'ride_id', v_edit_ride, 'car_id', v_old_edit_car);
      end if;
    end if;
    if v_auto_result is null then
      -- REQ §13.211: a NEW one-way request that no car takes only because the trip would leave the car at the
      -- destination asks the member (`car_stays_away`, nothing is filed; the form opts in with `car_away_ask`) and is
      -- placed once they said yes (`allow_car_away`). A "no" files it the usual way, to wait for the Sadran.
      if v_trip_type = 'one_way' and (payload ->> 'request_id') is null and coalesce((payload ->> 'allow_car_away')::boolean, false) then
        perform set_config('app.car_stays_away', 'any', true);
      end if;
      v_auto_result := public.try_auto_approve(v_request_id);
      perform set_config('app.car_stays_away', '', true);
      if v_trip_type = 'one_way' and (payload ->> 'request_id') is null and coalesce(v_auto_result ->> 'status', '') <> 'assigned'
         and coalesce((payload ->> 'car_away_ask')::boolean, false) and not coalesce((payload ->> 'allow_car_away')::boolean, false) then
        begin
          perform set_config('app.car_stays_away', 'any', true);
          perform set_config('app.system_status_transition', 'on', true);
          update public.requests set status = 'submitted', status_reason = null where id = v_request_id;
          v_probe_away := public.try_auto_approve(v_request_id);
          raise exception 'release_probe_rollback' using errcode = 'PXRP1';
        exception when sqlstate 'PXRP1' then
          null;
        end;
        perform set_config('app.car_stays_away', '', true);
        if coalesce(v_probe_away ->> 'status', '') = 'assigned' then
          v_away_car := (v_probe_away ->> 'car_id')::uuid;
          raise exception 'car_stays_away' using errcode = 'P0001', detail = jsonb_build_object(
            'car_name', (select c.name from public.cars c where c.id = v_away_car),
            'next_ride', public.car_next_ride_origin(v_away_car, v_depart_at) is not null)::text;
        end if;
      end if;
    end if;
    if v_waived_here and coalesce(v_auto_result ->> 'status', '') <> 'assigned' then
      update public.requests set luggage_waived_at = null, luggage_waived_by = null where id = v_request_id;
    end if;
  elsif v_week.phase in ('published', 'live') and v_trip_type = 'drop_off' and v_keep_car and v_series_id is null then
    -- REQ §13.126 g: both legs on ONE car, connected (assert_car_chain → connect_drop_off_legs keeps the car waiting at the
    -- destination for a keep-car request); the old booking's car first, then the preferred one. None takes both legs on
    -- one car -> the waiting list (block below).
    v_edit_ride := null;
    v_edit_prev_sys := coalesce(nullif(current_setting('app.system_status_transition', true), ''), 'off');
    perform set_config('app.system_status_transition', 'on', true);
    for v_keep_car_id in
      select c.id from public.cars c
      where c.department_id = v_department_id and c.status = 'active' and c.type = 'shared'
      order by (c.id = v_old_edit_car) desc nulls last, (c.id = v_preferred_car_id) desc nulls last, c.id
    loop
      begin
        v_edit_ride := public.place_request_on_car(v_request_id, v_keep_car_id, false, v_actor, null, null, null, 'AUTO_APPROVED_FREE_CAR');
        if coalesce(array_length(public.request_covered_legs(v_request_id), 1), 0) < 2
           or exists (select 1 from public.ride_requests rr join public.rides r on r.id = rr.ride_id
                      where rr.request_id = v_request_id and r.status <> 'cancelled' and r.car_id <> v_keep_car_id) then
          raise exception 'keep_car_both_legs' using errcode = 'PXKC1';
        end if;
        exit;
      exception when others then
        v_edit_ride := null;
      end;
    end loop;
    perform set_config('app.system_status_transition', v_edit_prev_sys, true);
    if v_edit_ride is not null then
      v_auto_result := jsonb_build_object('status', 'assigned', 'reason', 'AUTO_APPROVED_FREE_CAR', 'ride_id', v_edit_ride, 'car_id', v_keep_car_id);
    else
      perform set_config('app.system_status_transition', 'on', true);
      update public.requests set status = 'waitlisted', status_reason = 'WAITLISTED_NO_CAR' where id = v_request_id;
      perform set_config('app.system_status_transition', v_edit_prev_sys, true);
      v_auto_result := jsonb_build_object('status', 'waitlisted', 'reason', 'WAITLISTED_NO_CAR');
    end if;
  elsif v_published_edit and v_trip_type = 'drop_off' then
    -- Owner 2026-10-11: a member's edit into (or of) a הקפצה on a published/live day is placed when a car
    -- is free — the old booking's car first, then any free shared car — like the Sadran's trip-type switch
    -- (R8B12, REQ §13.117). Only when no car takes it does it go to the waiting list (block below).
    v_edit_ride := null;
    -- place_request_on_car moves the member's own request to `assigned` — a system step (requests_status_guard).
    v_edit_prev_sys := coalesce(nullif(current_setting('app.system_status_transition', true), ''), 'off');
    perform set_config('app.system_status_transition', 'on', true);
    if v_old_edit_car is not null then
      begin
        v_edit_ride := public.place_request_on_car(v_request_id, v_old_edit_car, false, v_actor, null, null, null, 'AUTO_APPROVED_FREE_CAR');
      exception when others then
        v_edit_ride := null;
      end;
    end if;
    if v_edit_ride is null then
      v_edit_ride := public.place_request_on_any_free_car(v_request_id, v_actor, null, null, 'AUTO_APPROVED_FREE_CAR');
    end if;
    perform set_config('app.system_status_transition', v_edit_prev_sys, true);
    if v_edit_ride is not null then
      v_auto_result := jsonb_build_object('status', 'assigned', 'reason', 'AUTO_APPROVED_FREE_CAR', 'ride_id', v_edit_ride,
        'car_id', (select car_id from public.rides where id = v_edit_ride));
    end if;
  elsif v_week.phase in ('published', 'live') and v_trip_type = 'drop_off' and v_request_id is not null
    and public.is_day_public(v_department_id, v_week_start, (coalesce(v_depart_at, v_return_at) at time zone 'Asia/Jerusalem')::date)
    and public.place_request_on_any_free_car_as_system(v_request_id, v_actor) is not null then
    -- REQ §13.192 (HK1, owner 2026-11-07): a NEW הקפצה on a published day is placed like an edit into one (owner
    -- 2026-10-11): on a free shared car, else the waiting list (the branch below). A ride nobody drives yet is
    -- `needs_driver` (the request waits as UNMET_NEEDS_DRIVER) and the driver-wanted flow (REQ §13.170) finds one.
    select r.id, r.car_id, coalesce(bool_or(r.needs_driver) over (), false) into v_edit_ride, v_keep_car_id, v_needs_driver
    from public.ride_requests rr join public.rides r on r.id = rr.ride_id
    where rr.request_id = v_request_id and r.status <> 'cancelled' order by r.starts_at, r.id limit 1;
    if v_needs_driver then
      v_auto_result := jsonb_build_object('status', 'waitlisted', 'reason', 'UNMET_NEEDS_DRIVER', 'needs_driver', true,
        'ride_id', v_edit_ride, 'car_id', v_keep_car_id);
      perform public.enqueue_notification(s.profile_id, 'waitlisted_request', v_department_id, v_week_start,
        jsonb_build_object('requestId', v_request_id::text), jsonb_build_object('request_id', v_request_id, 'ride_id', v_edit_ride),
        format('waitlisted_request:%s', v_request_id))
      from public.sadranim_of(v_department_id, v_week_start) as s(profile_id)
      where coalesce(current_setting('app.late_request_notice', true), 'off') <> 'on'
        and s.profile_id is distinct from v_actor;
    else
      v_auto_result := jsonb_build_object('status', 'assigned', 'reason', 'AUTO_APPROVED_FREE_CAR', 'needs_driver', false,
        'ride_id', v_edit_ride, 'car_id', v_keep_car_id);
    end if;
  elsif v_week.phase = 'live' then
    perform set_config('app.system_status_transition', 'on', true);
    update public.requests set status = 'waitlisted', status_reason = 'WAITLISTED_ONE_WAY' where id = v_request_id;
    perform set_config('app.system_status_transition', 'off', true);
    perform public.enqueue_notification(s.profile_id, 'waitlisted_request', v_department_id, v_week_start,
      jsonb_build_object('requestId', v_request_id::text), jsonb_build_object('request_id', v_request_id),
      format('waitlisted_request:%s', v_request_id))
    from public.sadranim_of(v_department_id, v_week_start) as s(profile_id)
    where coalesce(current_setting('app.late_request_notice', true), 'off') <> 'on';
    v_auto_result := jsonb_build_object('status', 'waitlisted', 'reason', 'WAITLISTED_ONE_WAY');
  end if;

  -- REQ §13.101 (f): an edited request on a published/live day that found no car goes to the waiting list.
  if v_published_edit and not v_guest_stays and v_request_id is not null and coalesce(v_auto_result ->> 'status', '') <> 'assigned' then
    select status into v_status from public.requests where id = v_request_id;
    if v_status is distinct from 'waitlisted' then
      perform set_config('app.system_status_transition', 'on', true);
      update public.requests set status = 'waitlisted', status_reason = 'WAITLISTED_EDITED' where id = v_request_id;
      perform set_config('app.system_status_transition', 'off', true);
      -- R2Q1: an edited request joins an open overlapping group exactly like a late one.
      if public.join_waitlist_group(v_request_id) is not null then
        v_auto_result := coalesce(v_auto_result, '{}'::jsonb) || jsonb_build_object('reason', 'WAITLISTED_CONTESTED');
      end if;
      perform public.enqueue_notification(s.profile_id, 'waitlisted_request', v_department_id, v_week_start,
        jsonb_build_object('requestId', v_request_id::text), jsonb_build_object('request_id', v_request_id),
        format('waitlisted_request:%s', v_request_id))
      from public.sadranim_of(v_department_id, v_week_start) as s(profile_id)
    where coalesce(current_setting('app.late_request_notice', true), 'off') <> 'on'
      and s.profile_id is distinct from (select auth.uid());
      v_auto_result := coalesce(v_auto_result, '{}'::jsonb)
        || jsonb_build_object('status', 'waitlisted', 'reason', coalesce(v_auto_result ->> 'reason', 'WAITLISTED_EDITED'));
    end if;
    -- R6B13: the editor is told the edit was saved and the request now waits (nothing was said before).
    -- REQ §13.169 (c): a requester who did not make the form's edit gets the riders' `ride_edited` notice instead.
    if not v_form_notice or v_requester_id = v_actor then
    perform public.enqueue_notification(v_requester_id, 'outcome_changed', v_department_id, v_week_start,
      -- R20B14: a request that had no car before the edit does not say "the previous car was released".
      '{}'::jsonb, jsonb_build_object('variant', case when v_old_edit_car is null then 'edit_still_waitlisted' else 'edit_waitlisted' end,
        'request_id', v_request_id),
      format('edit_waitlisted:%s:%s', v_request_id, clock_timestamp()));
    end if;
  end if;

  if v_is_late and not v_guest_stays and coalesce(v_auto_result->>'status','') <> 'assigned' and v_series_id is null then
    -- R20B12: a multi-day request's one late notice is sent by submit_series_request, after its placement attempt.
    v_late_variant := case coalesce(v_auto_result->>'reason', '')
      when 'WAITLISTED_CONTESTED' then 'late_contested'
      when 'DUPLICATE_OVERLAP' then 'late_duplicate'
      when 'WAITLISTED_NO_CAR' then 'late_waitlisted'
      else case when coalesce(v_auto_result->>'status', '') = 'waitlisted' then 'late_waitlisted' else null end end;
    -- R5U5: a late ask-to-join is an ask-to-join (naming the ride asked), not a plain late request.
    if v_join_ride_id is not null then v_late_variant := 'ask_to_join'; end if;
    perform public.enqueue_notification(s.profile_id, 'late_request', v_department_id, v_week_start,
      jsonb_build_object('requestId', v_request_id::text)
        || case when v_join_ride_id is not null then jsonb_build_object('rideLabel', public._ask_to_join_ride_label(v_join_ride_id)) else '{}'::jsonb end,
      jsonb_build_object('request_id', v_request_id) || case when v_late_variant is null then '{}'::jsonb else jsonb_build_object('variant', v_late_variant) end,
      format('late_request:%s', v_request_id))
    from public.sadranim_of(v_department_id, v_week_start) as s(profile_id)
    -- R13B15: the Sadran who made the change is not told about it.
    where s.profile_id is distinct from (select auth.uid());
  end if;
  perform set_config('app.late_request_notice', 'off', true);

  -- R21B6: the released ride's hours that the new placement left free are offered now (as an edit, or a shortening)
  if v_published_edit and v_request_id is not null then perform public._offer_freed_after_edit(v_request_id); end if;
  -- R2B20: a post-publish edit that was placed straight away is confirmed to the member.
  perform set_config('app.edit_prefer_car', '', true);
  perform set_config('app.car_stays_away', '', true);
  perform set_config('app.edit_kept_rides', '', true);
  if v_published_edit and coalesce(v_auto_result->>'status', '') = 'assigned' then
    -- R3B14: when the car changed, the confirmation says old -> new including the car.
    -- REQ §13.169 (c): only to a requester who made the form's edit themselves; the other riders get `ride_edited`.
    if v_form_notice and v_requester_id is distinct from v_actor then
      null;
    elsif v_old_edit_car is not null and (v_auto_result->>'car_id') is not null and (v_auto_result->>'car_id')::uuid <> v_old_edit_car then
      perform public.enqueue_notification(v_requester_id, 'outcome_changed', v_department_id, v_week_start,
        jsonb_build_object('changeLine', public._frag('change.car', jsonb_build_object(
          'newCar', coalesce((select name from public.cars where id = (v_auto_result->>'car_id')::uuid), ''),
          'oldCar', coalesce((select name from public.cars where id = v_old_edit_car), '')))),
        jsonb_build_object('variant', 'car_changed', 'request_id', v_request_id, 'ride_id', v_auto_result->>'ride_id'),
        format('edit_applied:%s:%s', v_request_id, clock_timestamp()));
    else
      perform public.enqueue_notification(v_requester_id, 'outcome_changed', v_department_id, v_week_start,
        '{}'::jsonb, jsonb_build_object('variant', 'edit_applied', 'request_id', v_request_id, 'ride_id', v_auto_result->>'ride_id'),
        format('edit_applied:%s:%s', v_request_id, clock_timestamp()));
    end if;
    -- R16B12: the member companions ride at the new hours too - each is told (never the person who edited).
    -- REQ §13.169 (c): a save from the request form tells them with `ride_edited` instead.
    if not v_form_notice and (v_existing.depart_at, v_existing.return_at) is distinct from (v_depart_at, v_return_at) then
      for v_companion in select c.profile_id from public.request_companions c
                         where c.request_id = v_request_id and c.profile_id is distinct from v_actor loop
        perform public.enqueue_notification(v_companion, 'outcome_changed', v_department_id, v_week_start,
          jsonb_build_object('byName', coalesce((select full_name from public.profiles where id = v_requester_id), ''),
            'route', coalesce(public.request_route_label(v_request_id), ''),
            'day', public.day_date_label(coalesce(v_existing.depart_at, v_existing.return_at)),
            'timeChange', public._time_change_line(v_existing.depart_at, v_existing.return_at, v_depart_at, v_return_at),
            'carLine', ''),
          jsonb_build_object('variant', 'time_changed', 'request_id', v_request_id, 'ride_id', v_auto_result->>'ride_id'),
          format('companion_time_changed:%s:%s:%s', v_request_id, v_companion, clock_timestamp()));
      end loop;
    end if;
  end if;

  -- R20 Q2: the host's guests stay on the ride when the new hours still fit them; for any other guest the editor is
  -- asked first (`host_edit_guests`, nothing changed) and answers per guest in `host_guests`.
  if jsonb_array_length(v_host_guests) > 0 then
    perform public._keep_guests_after_host_edit(v_request_id, v_host_guests, v_existing.status_reason);
  end if;

  -- R14B8: /my reads submitted until the day is published (REQ §13.109 a), so a member's form must not announce
  -- "you got car X" for it: the result keeps its fields (tests, the Sadran) and says `outcome_hidden`; the form then
  -- shows the plain "request sent" confirmation.
  if not coalesce(v_can_manage, false) and v_auto_result ? 'status'
     and v_auto_result->>'status' in ('assigned', 'merged', 'waitlisted', 'denied', 'external')
     and not public.is_day_public(v_department_id, v_week_start,
       (coalesce(v_depart_at, v_return_at) at time zone 'Asia/Jerusalem')::date) then
    v_auto_result := v_auto_result || jsonb_build_object('outcome_hidden', true);
  end if;

  return jsonb_build_object('request_id', v_request_id, 'is_late', v_is_late, 'warnings', v_warnings, 'overlaps', v_overlaps)
    || case when v_overlap_unasked then jsonb_build_object('overlap_unasked', true) else '{}'::jsonb end
    || coalesce(v_auto_result, '{}'::jsonb);
end;
$$;


-- every stored ride row outside archived weeks (people, served, stretches)
select public.ride_rows_rebuild_all();
