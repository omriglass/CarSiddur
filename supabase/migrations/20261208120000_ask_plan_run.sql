-- AI2 (REQ item 287): changes in words on the Sadran's board — the week the model sees (`ask_plan_context`), the
-- dry run / all-or-nothing apply of a plan (`ask_plan_run`), the plan's record (`board_plans`) and its whole-plan undo
-- (`ask_plan_undo`). AI3 (REQ item 288) uses the same three: an alternative is a plan.
--
-- Every step calls the server function the same tap on the board would (same permissions, same refusals). A plan runs
-- in ONE transaction, so its audit rows share one txid: the board's undo (`undo_board_change`, REQ §13.195) reverts it
-- whole and `board_plans.txid` groups it in the change log. Only a Sadran the admin opted in (`ask_access`, owner
-- 2026-12-08) may call these.

create table public.board_plans (
  id uuid primary key default gen_random_uuid(),
  department_id uuid not null,
  week_start date not null,
  created_by uuid not null references public.profiles(id),
  source text not null default 'plan' check (source in ('plan', 'fix')),
  -- the words the Sadran typed (a plan) or the problem described (a fix); the chosen alternative's idea for a fix
  text text not null default '',
  idea text,
  steps jsonb not null default '[]'::jsonb,
  summary jsonb not null default '{}'::jsonb,
  txid bigint not null,
  undone_at timestamptz,
  undo_txid bigint,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  foreign key (department_id, week_start) references public.weeks(department_id, week_start) on delete cascade
);
create index board_plans_week_idx on public.board_plans (department_id, week_start, created_at desc);
create trigger board_plans_set_updated_at before update on public.board_plans for each row execute function public.set_updated_at();
alter table public.board_plans enable row level security;
alter table public.board_plans force row level security;
create policy board_plans_select on public.board_plans for select to authenticated using (
  (select public.is_admin())
  or department_id in (select d from public.my_sadran_department_ids() d)
  or (department_id, week_start) in (select w.department_id, w.week_start from public.my_sadran_weeks() w));
grant select on public.board_plans to authenticated;

-- The caller may plan on this week: manages it and was opted in by an admin.
create or replace function public._ask_plan_guard(p_department_id uuid, p_week_start date) returns void
  language plpgsql stable security definer set search_path = public, pg_temp as $$
begin
  if not public.can_manage_week(p_department_id, p_week_start) then
    raise exception 'not_authorized' using errcode = 'P0001';
  end if;
  if not exists (select 1 from public.ask_access a where a.profile_id = (select auth.uid())) then
    raise exception 'ask_not_enabled' using errcode = 'P0001';
  end if;
  if exists (select 1 from public.weeks where department_id = p_department_id and week_start = p_week_start and phase = 'archived') then
    raise exception 'week_archived' using errcode = 'P0001';
  end if;
end $$;

-- The raw week (ids stay here; `askPlan.ts` turns them into refs). Same body as scripts/ai-eval/plan/context.sql, plus
-- what a fix needs (AI3): the waiting requests' size, needs and flexibility, the department's turnaround and detour.
create or replace function public.ask_plan_context(p_department_id uuid, p_week_start date) returns jsonb
  language plpgsql stable security definer set search_path = public, pg_temp as $$
begin
  perform public._ask_plan_guard(p_department_id, p_week_start);
  return public._ask_plan_raw_week(p_department_id, p_week_start)
    || jsonb_build_object('history', public._ask_plan_history(p_department_id, p_week_start));
end $$;

create or replace function public._ask_plan_raw_week(p_department_id uuid, p_week_start date) returns jsonb
  language sql stable security definer set search_path = public, pg_temp as $$
select jsonb_build_object(
  'home', (select d2.name from departments d join destinations d2 on d2.id = d.home_destination_id where d.id = p_department_id),
  'settings', (select jsonb_build_object('turnaround_minutes', public.required_turnaround_minutes(p_department_id, p_week_start),
                 'detour_limit_minutes', s.detour_limit_minutes)
               from department_settings s where s.department_id = p_department_id),
  'days', (select jsonb_agg(jsonb_build_object('date', g::date, 'published',
              w.phase in ('published','live') and (w.published_days is null or g::date = any(w.published_days))) order by g)
           from weeks w, generate_series(w.week_start, w.week_start + 6, interval '1 day') g
           where w.department_id = p_department_id and w.week_start = p_week_start),
  'cars', (select jsonb_agg(jsonb_build_object('id', c.id, 'name', c.name, 'private', c.type = 'temporary',
              'features', c.features, 'base', b.name,
              'seats', (select max(s.adults) from car_seat_configs s where s.car_id = c.id),
              'unavailable', (select jsonb_agg(jsonb_build_object('starts_at', m.starts_at, 'ends_at', m.ends_at) order by m.starts_at)
                              from car_maintenance_blocks m where m.car_id = c.id
                                and m.ends_at > (p_week_start::timestamp at time zone 'Asia/Jerusalem')
                                and m.starts_at < ((p_week_start + 7)::timestamp at time zone 'Asia/Jerusalem'))) order by c.name)
           from cars c left join destinations b on b.id = c.base_location_id
           where c.department_id = p_department_id and c.retired_at is null and c.status = 'active'),
  'members', (select jsonb_agg(jsonb_build_object('id', p.id, 'name', coalesce(p.display_name, p.full_name),
                 'drives', not coalesce(p.does_not_drive, false)) order by p.full_name)
              from department_members m join profiles p on p.id = m.profile_id
              where m.department_id = p_department_id and m.removed_at is null),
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
           from v_board_rides r where r.department_id = p_department_id and r.week_start = p_week_start and r.status <> 'cancelled'),
  'waiting', (select jsonb_agg(jsonb_build_object('id', q.id, 'requester_id', q.requester_id, 'status', q.status,
                 'depart_at', q.depart_at, 'return_at', q.return_at, 'trip_type', q.trip_type,
                 'origin', coalesce(o.name, q.origin_text), 'destination', coalesce(d.name, q.destination_text),
                 'adults', q.adults, 'luggage', q.has_luggage, 'tow', q.needs_tow_hitch,
                 'flex_minutes', jsonb_build_object(
                   'leave_earlier', extract(epoch from q.flex_depart_early)::int / 60, 'leave_later', extract(epoch from q.flex_depart_late)::int / 60,
                   'back_earlier', extract(epoch from q.flex_return_early)::int / 60, 'back_later', extract(epoch from q.flex_return_late)::int / 60),
                 'companions', (select jsonb_agg(c.profile_id) from request_companions c where c.request_id = q.id),
                 -- a request waiting for one leg only (a הקפצה whose drop-off has a car but its pickup not)
                 'placed_legs', (select jsonb_agg(distinct rr.leg) from ride_requests rr join rides r2 on r2.id = rr.ride_id
                                 where rr.request_id = q.id and r2.status <> 'cancelled'))
                 order by q.depart_at, q.id)
              from requests q left join destinations o on o.id = q.origin_id left join destinations d on d.id = q.destination_id
              where q.department_id = p_department_id and q.week_start = p_week_start
                and q.status in ('submitted','waitlisted','denied','external','proposed'))
);
$$;

-- AI3 (owner 2026-12-08): the department's own recent history, as a hint for which changes hurt less — never shown to
-- anyone, never a reason in a suggestion. The last 8 weeks before this one: per person (requests, how many they
-- cancelled / withdrew, how many of those within a day of leaving, change requests they accepted / declined) and per
-- place (requests, cancelled). Only people with 3+ requests and places with 5+.
create or replace function public._ask_plan_history(p_department_id uuid, p_week_start date) returns jsonb
  language sql stable security definer set search_path = public, pg_temp as $$
  with q as (
    select r.id, r.requester_id, coalesce(d.name, r.destination_text) as place, r.status, r.depart_at, r.updated_at
    from requests r left join destinations d on d.id = r.destination_id
    where r.department_id = p_department_id and r.week_start >= p_week_start - 56 and r.week_start < p_week_start
      and r.status <> 'draft'
  ), answers as (
    select pp.profile_id, count(*) filter (where pp.response = 'accepted') as accepted, count(*) filter (where pp.response = 'declined') as declined
    from proposal_parties pp join proposals p on p.id = pp.proposal_id
    where p.department_id = p_department_id and p.week_start >= p_week_start - 56 and p.week_start < p_week_start
      and p.type in ('shift', 'merge') and pp.response <> 'pending'
    group by pp.profile_id
  )
  select jsonb_build_object(
    'weeks', 8,
    'people', (select coalesce(jsonb_agg(jsonb_build_object('id', x.requester_id, 'requests', x.n, 'cancelled', x.cancelled,
                  'cancelled_last_day', x.late, 'changes_accepted', coalesce(a.accepted, 0), 'changes_declined', coalesce(a.declined, 0))), '[]'::jsonb)
               from (select requester_id, count(*) n, count(*) filter (where status in ('withdrawn', 'cancelled')) cancelled,
                            count(*) filter (where status in ('withdrawn', 'cancelled') and depart_at is not null and updated_at > depart_at - interval '1 day') late
                     from q group by requester_id having count(*) >= 3) x
               left join answers a on a.profile_id = x.requester_id),
    'places', (select coalesce(jsonb_agg(jsonb_build_object('place', place, 'requests', n, 'cancelled', cancelled)), '[]'::jsonb)
               from (select place, count(*) n, count(*) filter (where status in ('withdrawn', 'cancelled')) cancelled
                     from q where place is not null group by place having count(*) >= 5) y));
$$;

-- What the plan card shows per ride (before / after): the board's own view of it.
create or replace function public._ask_plan_rides_view(p_department_id uuid, p_week_start date) returns jsonb
  language sql stable security definer set search_path = public, pg_temp as $$
  select coalesce(jsonb_object_agg(r.id, jsonb_build_object(
    'car_id', r.car_id, 'starts_at', r.starts_at, 'ends_at', r.ends_at, 'status', r.status, 'driver_id', r.driver_id,
    'needs_driver', r.needs_driver, 'origin', r.origin_name, 'destination', r.destination_name,
    'people', (select coalesce(jsonb_agg(distinct x ->> 'display_name'), '[]'::jsonb) from jsonb_array_elements(r.people) x))), '{}'::jsonb)
  from v_board_rides r where r.department_id = p_department_id and r.week_start = p_week_start and r.status <> 'cancelled';
$$;

-- The rides and requests of the week as they stand: a plan applies only on the week its dry run saw.
create or replace function public._ask_plan_fingerprint(p_department_id uuid, p_week_start date) returns text
  language sql stable security definer set search_path = public, pg_temp as $$
  select md5(coalesce((select string_agg(r.id::text || ':' || r.version || ':' || r.status, ',' order by r.id)
                       from rides r where r.department_id = p_department_id and r.week_start = p_week_start), '')
          || '|' || coalesce((select string_agg(q.id::text || ':' || q.version, ',' order by q.id)
                       from requests q where q.department_id = p_department_id and q.week_start = p_week_start), ''));
$$;

create or replace function public._ask_plan_waiting_count(p_department_id uuid, p_week_start date) returns int
  language sql stable security definer set search_path = public, pg_temp as $$
  select count(*)::int from requests q
  where q.department_id = p_department_id and q.week_start = p_week_start
    and q.status in ('submitted','waitlisted','denied','external','proposed');
$$;

-- "HH:MM" on a day (or the day of an instant) → an instant, Israel time.
create or replace function public._ask_plan_at(p_day date, p_hhmm text) returns timestamptz
  language sql immutable set search_path = public, pg_temp as $$
  select case when p_hhmm is null or p_hhmm = '' then null
              else (p_day + p_hhmm::time) at time zone 'Asia/Jerusalem' end;
$$;

-- One step, run as the caller. Returns {people: [who has to agree], proposal: id|null}; raises the step's refusal.
create or replace function public._ask_plan_step(p_department_id uuid, p_week_start date, p_step jsonb, p_accept text[])
  returns jsonb language plpgsql security definer set search_path = public, pg_temp as $$
declare
  v_op text := p_step ->> 'op';
  v_me uuid := (select auth.uid());
  v_ride public.rides%rowtype; v_req public.requests%rowtype;
  v_day date; v_s timestamptz; v_e timestamptz; v_res jsonb; v_key text; v_prop uuid; v_people uuid[] := '{}';
  v_from uuid; v_to uuid; v_min int; v_legs text; v_payload jsonb; v_owner uuid; v_pid uuid;
  v_small boolean := 'small_trunk' = any(coalesce(p_accept, '{}'));
  v_short boolean := 'short_turnaround' = any(coalesce(p_accept, '{}'));
begin
  if v_op = 'swap_cars' then
    v_day := (p_step ->> 'day')::date;
    v_res := public.preview_day_car_swap(p_department_id, p_week_start, v_day, (p_step ->> 'car_a')::uuid, (p_step ->> 'car_b')::uuid,
      nullif(p_step ->> 'from', '')::time, nullif(p_step ->> 'until', '')::time);
    -- the card names what blocks it (an overlap, seats, a series day …), not only that it is blocked
    if exists (select 1 from jsonb_array_elements(coalesce(v_res -> 'blockers', '[]'::jsonb)) b
               where not (v_small and coalesce((b ->> 'waivable')::boolean, false))
                 and not (v_short and coalesce((b ->> 'short_turnaround')::boolean, false))) then
      raise exception 'day_car_swap_blocked' using errcode = 'P0001', detail = (v_res -> 'blockers')::text;
    end if;
    perform public.swap_day_cars(p_department_id, p_week_start, v_day, (p_step ->> 'car_a')::uuid, (p_step ->> 'car_b')::uuid,
      v_res ->> 'fingerprint', 'whole', v_small, nullif(p_step ->> 'from', '')::time, false, v_short, nullif(p_step ->> 'until', '')::time);
    return jsonb_build_object('people', '[]'::jsonb);

  elsif v_op = 'merge' then
    v_legs := coalesce(nullif(p_step ->> 'legs', ''), 'both');
    v_payload := jsonb_build_object('ride_id', p_step ->> 'into', 'legs', jsonb_build_array(jsonb_build_object(
      'ride_id', p_step ->> 'into', 'role', 'passenger', 'leg', v_legs, 'car_mode', 'passenger')))
      || case when v_small then '{"allow_small_trunk": true}'::jsonb else '{}'::jsonb end;
    v_prop := public.create_proposal((p_step ->> 'request')::uuid, (p_step ->> 'into')::uuid, 'merge', v_payload, '', '{}', 'sadran');
    select coalesce(array_agg(pp.profile_id), '{}') into v_people from public.proposal_parties pp where pp.proposal_id = v_prop and pp.profile_id <> v_me;
    return jsonb_build_object('people', to_jsonb(v_people), 'proposal', v_prop);

  elsif v_op = 'unmerge' then
    select * into v_ride from public.rides where id = (p_step ->> 'ride')::uuid;
    perform public.unmerge_request(v_ride.id, (p_step ->> 'request')::uuid, v_ride.version);
    return jsonb_build_object('people', '[]'::jsonb);

  elsif v_op = 'move_ride' then
    select * into v_ride from public.rides where id = (p_step ->> 'ride')::uuid and department_id = p_department_id and week_start = p_week_start;
    if not found or v_ride.status = 'cancelled' then raise exception 'ride_not_found' using errcode = 'P0001'; end if;
    v_day := (v_ride.starts_at at time zone 'Asia/Jerusalem')::date;
    v_s := coalesce(public._ask_plan_at(v_day, p_step ->> 'start'), v_ride.starts_at);
    v_e := coalesce(public._ask_plan_at(v_day, p_step ->> 'end'), v_ride.ends_at);
    if v_s = v_ride.starts_at and v_e = v_ride.ends_at then
      -- another car, same hours: the board's drag (nobody has to agree; the people on it are told)
      perform public.edit_ride(jsonb_build_object('id', v_ride.id, 'department_id', p_department_id, 'week_start', p_week_start,
        'car_id', coalesce(nullif(p_step ->> 'car', '')::uuid, v_ride.car_id), 'starts_at', v_ride.starts_at, 'ends_at', v_ride.ends_at,
        'origin_id', v_ride.origin_id, 'destination_id', v_ride.destination_id, 'driver_id', v_ride.driver_id)
        || case when v_small then '{"allow_small_trunk": true}'::jsonb else '{}'::jsonb end, v_ride.version);
      return jsonb_build_object('people', '[]'::jsonb);
    end if;
    -- other hours: a shift of the ride's own request, as dragging beyond its flexibility (the member has to agree)
    select q.* into v_req from public.ride_requests rr join public.requests q on q.id = rr.request_id
      where rr.ride_id = v_ride.id and q.status <> 'merged' order by (rr.role = 'driver') desc, q.id limit 1;
    if v_req.id is null then
      perform public.edit_ride(jsonb_build_object('id', v_ride.id, 'department_id', p_department_id, 'week_start', p_week_start,
        'car_id', coalesce(nullif(p_step ->> 'car', '')::uuid, v_ride.car_id), 'starts_at', v_s, 'ends_at', v_e,
        'origin_id', v_ride.origin_id, 'destination_id', v_ride.destination_id, 'driver_id', v_ride.driver_id), v_ride.version);
      return jsonb_build_object('people', '[]'::jsonb);
    end if;
    v_payload := jsonb_build_object('car_id', coalesce(nullif(p_step ->> 'car', '')::uuid, v_ride.car_id), 'depart_at', v_s, 'return_at', v_e,
      'origin_id', v_ride.origin_id, 'destination_id', v_ride.destination_id, 'ride_id', v_ride.id)
      || case when v_small then '{"allow_small_trunk": true}'::jsonb else '{}'::jsonb end;
    v_prop := public.create_proposal(v_req.id, v_ride.id, 'shift', v_payload, '', '{}', 'sadran');
    select coalesce(array_agg(pp.profile_id), '{}') into v_people from public.proposal_parties pp where pp.proposal_id = v_prop and pp.profile_id <> v_me;
    return jsonb_build_object('people', to_jsonb(v_people), 'proposal', v_prop);

  elsif v_op = 'edit_request' then
    select * into v_req from public.requests where id = (p_step ->> 'request')::uuid and department_id = p_department_id and week_start = p_week_start;
    if not found then raise exception 'request_not_found' using errcode = 'P0001'; end if;
    if nullif(p_step ->> 'trip_type', '') is not null and (p_step ->> 'trip_type') <> v_req.trip_type::text then
      v_res := public.set_request_trip_type(v_req.id, (p_step ->> 'trip_type')::public.trip_type, v_req.version);
      if coalesce((v_res ->> 'ok')::boolean, true) is false then
        raise exception '%', coalesce(v_res ->> 'blocked', v_res ->> 'error', 'trip_type_refused') using errcode = 'P0001';
      end if;
      select * into v_req from public.requests where id = v_req.id;
    end if;
    if nullif(p_step ->> 'start', '') is null and nullif(p_step ->> 'end', '') is null then
      return jsonb_build_object('people', '[]'::jsonb);
    end if;
    v_day := (coalesce(v_req.depart_at, v_req.return_at) at time zone 'Asia/Jerusalem')::date;
    v_payload := jsonb_strip_nulls(jsonb_build_object(
      'depart_at', coalesce(public._ask_plan_at(v_day, p_step ->> 'start'), v_req.depart_at),
      'return_at', coalesce(public._ask_plan_at(v_day, p_step ->> 'end'), v_req.return_at),
      'car_id', (select r.car_id from public.ride_requests rr join public.rides r on r.id = rr.ride_id
                 where rr.request_id = v_req.id and r.status <> 'cancelled' order by r.starts_at limit 1)));
    v_prop := public.create_proposal(v_req.id, null, 'shift', v_payload, '', '{}', 'sadran');
    select coalesce(array_agg(pp.profile_id), '{}') into v_people from public.proposal_parties pp where pp.proposal_id = v_prop and pp.profile_id <> v_me;
    return jsonb_build_object('people', to_jsonb(v_people), 'proposal', v_prop);

  elsif v_op = 'add_people' then
    select * into v_ride from public.rides where id = (p_step ->> 'ride')::uuid;
    perform public.add_ride_passengers(v_ride.id, v_ride.version, (
      select jsonb_agg(jsonb_strip_nulls(jsonb_build_object('person_id', p.id, 'display_name', coalesce(p.display_name, p.full_name),
        'seat_kind', 'adult', 'leg', nullif(p_step ->> 'legs', ''))))
      from jsonb_array_elements_text(p_step -> 'people') x join public.profiles p on p.id = x::uuid), true);
    return jsonb_build_object('people', '[]'::jsonb);

  elsif v_op = 'remove_person' then
    select * into v_ride from public.rides where id = (p_step ->> 'ride')::uuid;
    select x ->> 'key' into v_key from public.v_board_rides r, jsonb_array_elements(r.people) x
      where r.id = v_ride.id and x ->> 'person_id' = p_step ->> 'person' and x ->> 'source' <> 'driver' limit 1;
    if v_key is null then raise exception 'person_not_on_ride' using errcode = 'P0001'; end if;
    perform public.remove_ride_person(v_ride.id, v_ride.version, v_key);
    return jsonb_build_object('people', '[]'::jsonb);

  elsif v_op = 'set_driver' then
    select * into v_ride from public.rides where id = (p_step ->> 'ride')::uuid;
    v_res := public.set_ride_driver(v_ride.id, (p_step ->> 'person')::uuid, v_ride.version, true);
    if coalesce((v_res ->> 'ok')::boolean, true) is false then
      raise exception '%', coalesce(v_res ->> 'blocked', v_res ->> 'error', 'set_driver_refused') using errcode = 'P0001';
    end if;
    return jsonb_build_object('people', '[]'::jsonb);

  elsif v_op = 'place_waiting' then
    select * into v_req from public.requests where id = (p_step ->> 'request')::uuid and department_id = p_department_id and week_start = p_week_start;
    if not found then raise exception 'request_not_found' using errcode = 'P0001'; end if;
    v_day := (coalesce(v_req.depart_at, v_req.return_at) at time zone 'Asia/Jerusalem')::date;
    v_s := coalesce(public._ask_plan_at(v_day, p_step ->> 'start'), v_req.depart_at);
    v_e := coalesce(public._ask_plan_at(v_day, p_step ->> 'end'), v_req.return_at);
    v_payload := jsonb_strip_nulls(jsonb_build_object('car_id', p_step ->> 'car',
      'depart_at', case when v_req.trip_shape = 'one_way_from' then null else v_s end,
      'return_at', case when v_req.trip_type = 'one_way' and v_req.trip_shape <> 'one_way_from' then null else v_e end))
      || case when v_small then '{"allow_small_trunk": true}'::jsonb else '{}'::jsonb end;
    v_prop := public.create_proposal(v_req.id, null, 'shift', v_payload, '', '{}', 'sadran');
    -- the member's own hours: nothing to agree on (as a drop inside their flexibility); other hours: they agree
    if v_s is not distinct from v_req.depart_at and v_e is not distinct from v_req.return_at then
      return jsonb_build_object('people', '[]'::jsonb, 'proposal', v_prop);
    end if;
    select coalesce(array_agg(pp.profile_id), '{}') into v_people from public.proposal_parties pp where pp.proposal_id = v_prop and pp.profile_id <> v_me;
    return jsonb_build_object('people', to_jsonb(v_people), 'proposal', v_prop);

  elsif v_op = 'car_move' then
    v_day := (p_step ->> 'day')::date;
    v_s := public._ask_plan_at(v_day, p_step ->> 'at');
    select id into v_to from public.destinations where department_id = p_department_id and (name = p_step ->> 'to' or (p_step ->> 'to') = any(aliases)) limit 1;
    if v_to is null then raise exception 'unknown_place' using errcode = 'P0001'; end if;
    v_from := coalesce(public.car_location_at((p_step ->> 'car')::uuid, v_s), (select home_destination_id from public.departments where id = p_department_id));
    v_min := greatest(15, ceil(coalesce((select t.travel_minutes from public.place_travel(v_from, v_to) t limit 1), 30) / 15.0)::int * 15);
    perform public.mark_car_move((p_step ->> 'car')::uuid, v_from, v_to, v_s, v_min, '{}');
    return jsonb_build_object('people', '[]'::jsonb);
  end if;
  raise exception 'unknown_step' using errcode = 'P0001';
end $$;

-- The dry run (p_apply = false: every step runs, the result is reported, everything is rolled back) and the apply
-- (p_apply = true: only on the week the dry run saw — p_fingerprint — and only when every step succeeds; one
-- transaction, one txid). `p_agreed`: the people the Sadran said "כן, כבר סיכמנו" for; a step whose people are not all
-- in it stays a draft proposal (REQ §13.138). Null = as if everyone agreed (the dry run's default).
create or replace function public.ask_plan_run(
  p_department_id uuid, p_week_start date, p_steps jsonb, p_apply boolean,
  p_fingerprint text default null, p_agreed uuid[] default null, p_accept text[] default '{}',
  p_text text default '', p_source text default 'plan', p_idea text default null, p_summary jsonb default '{}'::jsonb
) returns jsonb language plpgsql security definer set search_path = public, pg_temp as $$
declare
  v_fp text; v_before jsonb; v_after jsonb; v_wait_before int; v_wait_after int;
  v_step jsonb; v_i int := 0; v_out jsonb; v_report jsonb := '[]'::jsonb; v_failed boolean := false;
  v_people jsonb; v_agreed boolean; v_told jsonb; v_changes jsonb; v_res jsonb; v_status text;
  v_plan uuid; v_txid bigint; v_msg text; v_detail text;
begin
  perform public._ask_plan_guard(p_department_id, p_week_start);
  if jsonb_typeof(p_steps) <> 'array' or jsonb_array_length(p_steps) = 0 then raise exception 'plan_empty' using errcode = 'P0001'; end if;
  if jsonb_array_length(p_steps) > 30 then raise exception 'plan_too_long' using errcode = 'P0001'; end if;
  perform public._board_week_lock(p_department_id, p_week_start);
  v_fp := public._ask_plan_fingerprint(p_department_id, p_week_start);
  if p_apply and p_fingerprint is distinct from v_fp then
    return jsonb_build_object('status', 'stale', 'fingerprint', v_fp);
  end if;
  v_before := public._ask_plan_rides_view(p_department_id, p_week_start);
  v_wait_before := public._ask_plan_waiting_count(p_department_id, p_week_start);

  begin
    for v_step in select value from jsonb_array_elements(p_steps) loop
      v_i := v_i + 1;
      begin
        v_out := public._ask_plan_step(p_department_id, p_week_start, v_step, p_accept);
        v_people := coalesce(v_out -> 'people', '[]'::jsonb);
        v_status := 'done';
        if v_out ->> 'proposal' is not null then
          v_agreed := p_agreed is null or not exists (
            select 1 from jsonb_array_elements_text(v_people) x where not (x::uuid = any(p_agreed)));
          if v_agreed then
            v_res := public.agree_proposal_offline((v_out ->> 'proposal')::uuid);
            if v_res ->> 'status' = 'withdrawn_stale' then
              raise exception '%', coalesce(v_res ->> 'reason', 'proposal_stale') using errcode = 'P0001';
            end if;
            v_status := case when v_res ->> 'status' = 'waiting' then 'waiting' else 'done' end;
          else
            v_status := 'draft';
          end if;
        end if;
        v_report := v_report || jsonb_build_object('i', v_i, 'op', v_step ->> 'op', 'ok', true, 'status', v_status, 'people', v_people);
      exception when others then
        get stacked diagnostics v_msg = message_text, v_detail = pg_exception_detail;
        v_failed := true;
        v_report := v_report || jsonb_build_object('i', v_i, 'op', v_step ->> 'op', 'ok', false, 'error', v_msg, 'detail', nullif(v_detail, ''));
      end;
    end loop;

    v_after := public._ask_plan_rides_view(p_department_id, p_week_start);
    v_wait_after := public._ask_plan_waiting_count(p_department_id, p_week_start);
    -- who hears about it: held board notices and immediate ones written by this transaction
    select coalesce(jsonb_agg(distinct x.pid), '[]'::jsonb) into v_told from (
      select h.recipient_id as pid from public.held_notices h
        where h.department_id = p_department_id and h.week_start = p_week_start and h.created_at = now()
      union select n.recipient_id from public.notifications n
        where n.department_id = p_department_id and n.created_at = now() and n.recipient_id <> (select auth.uid())) x;

    if not p_apply or v_failed then
      raise exception 'ask_plan_rollback' using errcode = 'P0001';
    end if;
    v_txid := public._audit_txid();
    insert into public.board_plans (department_id, week_start, created_by, source, text, idea, steps, summary, txid)
      values (p_department_id, p_week_start, (select auth.uid()), coalesce(p_source, 'plan'), coalesce(p_text, ''), p_idea, p_steps,
              coalesce(p_summary, '{}'::jsonb), v_txid)
      returning id into v_plan;
  exception when others then
    get stacked diagnostics v_msg = message_text;
    if v_msg <> 'ask_plan_rollback' then raise; end if;
  end;

  select coalesce(jsonb_agg(jsonb_build_object('ride_id', k, 'before', v_before -> k, 'after', v_after -> k) order by k), '[]'::jsonb)
    into v_changes
    from (select jsonb_object_keys(v_before) k union select jsonb_object_keys(v_after)) keys
    where (v_before -> k) is distinct from (v_after -> k);

  return jsonb_build_object(
    'status', case when v_plan is not null then 'applied' when v_failed then 'refused' else 'checked' end,
    'plan_id', v_plan, 'txid', v_txid, 'fingerprint', v_fp, 'steps', v_report, 'changes', v_changes, 'told', v_told,
    'waiting_before', v_wait_before, 'waiting_after', v_wait_after);
end $$;

-- Undo (or redo) a whole plan: the board's own undo of the plan's transaction (REQ §13.195 — refused when something
-- it touched changed since, or it already told someone).
create or replace function public.ask_plan_undo(p_plan_id uuid, p_redo boolean default false) returns jsonb
  language plpgsql security definer set search_path = public, pg_temp as $$
declare v_plan public.board_plans%rowtype; v_tx bigint;
begin
  select * into v_plan from public.board_plans where id = p_plan_id for update;
  if not found then raise exception 'plan_not_found' using errcode = 'P0001'; end if;
  perform public._ask_plan_guard(v_plan.department_id, v_plan.week_start);
  if not p_redo then
    if v_plan.undone_at is not null then raise exception 'plan_already_undone' using errcode = 'P0001'; end if;
    v_tx := public.undo_board_change(v_plan.department_id, v_plan.week_start, array[v_plan.txid]);
    update public.board_plans set undone_at = now(), undo_txid = v_tx where id = p_plan_id;
  else
    if v_plan.undone_at is null then raise exception 'plan_not_undone' using errcode = 'P0001'; end if;
    v_tx := public.undo_board_change(v_plan.department_id, v_plan.week_start, array[v_plan.undo_txid]);
    update public.board_plans set undone_at = null, undo_txid = null, txid = v_tx where id = p_plan_id;
  end if;
  return jsonb_build_object('plan_id', p_plan_id, 'txid', v_tx, 'undone', not p_redo);
end $$;

revoke all on function public._ask_plan_guard(uuid, date) from public, anon, authenticated;
revoke all on function public._ask_plan_raw_week(uuid, date) from public, anon, authenticated;
revoke all on function public._ask_plan_history(uuid, date) from public, anon, authenticated;
revoke all on function public._ask_plan_rides_view(uuid, date) from public, anon, authenticated;
revoke all on function public._ask_plan_fingerprint(uuid, date) from public, anon, authenticated;
revoke all on function public._ask_plan_waiting_count(uuid, date) from public, anon, authenticated;
revoke all on function public._ask_plan_at(date, text) from public, anon, authenticated;
revoke all on function public._ask_plan_step(uuid, date, jsonb, text[]) from public, anon, authenticated;
revoke all on function public.ask_plan_context(uuid, date) from public, anon;
revoke all on function public.ask_plan_run(uuid, date, jsonb, boolean, text, uuid[], text[], text, text, text, jsonb) from public, anon;
revoke all on function public.ask_plan_undo(uuid, boolean) from public, anon;
grant execute on function public.ask_plan_context(uuid, date) to authenticated;
grant execute on function public.ask_plan_run(uuid, date, jsonb, boolean, text, uuid[], text[], text, text, text, jsonb) to authenticated;
grant execute on function public.ask_plan_undo(uuid, boolean) to authenticated;
