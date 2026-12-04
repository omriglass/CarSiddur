-- DB3-R / REQ item 285 (owner 2026-12-04): a שמירת זמן (a ride serving no request) is a question, not a refusal.
-- * `rides.holds_time_only`: a שמירת זמן with nobody on it - it only holds time. Set when the board makes one with
--   nobody on it, cleared for good once anyone (driver, named person, request) is on it. Such a ride may stand under
--   another ride on the same car (`rides_no_overlap_per_car` leaves it out); two real rides still never share a car.
-- * A ride placed / moved / grown over a שמירת זמן raises `ride_over_reservation` (detail: the question). The app asks
--   and calls again with `x-reservation-answers` {"<id>": keep|shorten|remove|join}: keep (nobody on it only), shorten
--   (what stays beside the ride, split in two when the ride is in its middle), remove, join (its people become the
--   ride's passengers). The answer is applied in the same transaction; the people on it get one notice.
-- * A new empty שמירת זמן over rides raises `reservation_over_rides`; {"rides": "keep"} goes ahead, nobody is told.

alter table public.rides add column holds_time_only boolean not null default false;
comment on column public.rides.holds_time_only is
  'DB3-R: a time reservation with nobody on it - holds time only; may stand under a ride after the question. Cleared once anyone is on it.';

-- the empty reservations of today (no version bump, no audit: a new derived column)
alter table public.rides disable trigger user;
update public.rides r set holds_time_only = true
where r.status <> 'cancelled' and not r.auto_relocation and r.driver_id is null
  and not exists (select 1 from public.ride_requests rr where rr.ride_id = r.id)
  and not exists (select 1 from public.ride_passengers rp where rp.ride_id = r.id);
alter table public.rides enable trigger user;

alter table public.rides drop constraint rides_no_overlap_per_car;
alter table public.rides add constraint rides_no_overlap_per_car exclude using gist
  (car_id with =, tstzrange(starts_at, ends_at, '[)') with &&)
  where (status <> 'cancelled'::public.ride_status and not planning_conflict and not draft_hold and not holds_time_only)
  deferrable;

-- once anyone is on it, it is a ride like any other
create or replace function public.rides_a_holds_time_only() returns trigger
    language plpgsql
    set search_path to 'public', 'pg_temp'
    as $$
begin
  if new.driver_id is not null or new.auto_relocation then new.holds_time_only := false; end if;
  return new;
end $$;
revoke all on function public.rides_a_holds_time_only() from public, anon, authenticated;
create trigger rides_a_holds_time_only before insert or update of driver_id, auto_relocation, holds_time_only on public.rides
  for each row execute function public.rides_a_holds_time_only();

create or replace function public._clear_holds_time_only() returns trigger
    language plpgsql security definer
    set search_path to 'public', 'pg_temp'
    as $$
begin
  update public.rides set holds_time_only = false where id = new.ride_id and holds_time_only;
  return null;
end $$;
revoke all on function public._clear_holds_time_only() from public, anon, authenticated;
create trigger ride_requests_clear_holds_time_only after insert on public.ride_requests
  for each row execute function public._clear_holds_time_only();
create trigger ride_passengers_clear_holds_time_only after insert on public.ride_passengers
  for each row execute function public._clear_holds_time_only();

-- the answers the app sent with this call
create or replace function public._reservation_answers() returns jsonb
    language plpgsql stable
    set search_path to 'public', 'pg_temp'
    as $$
declare v jsonb;
begin
  v := nullif(nullif(current_setting('request.headers', true), '')::jsonb ->> 'x-reservation-answers', '')::jsonb;
  return case when jsonb_typeof(v) = 'object' then v else '{}'::jsonb end;
exception when others then
  return '{}'::jsonb;
end $$;
revoke all on function public._reservation_answers() from public, anon, authenticated;

-- What the question shows: the reservation, its people (driver first) and what would stay of it beside a ride that
-- takes [p_from, p_until) (p_until = the ride's end + its turnaround; the part before keeps its own turnaround).
create or replace function public._reservation_question(p_res uuid, p_from timestamptz, p_until timestamptz) returns jsonb
    language sql stable security definer
    set search_path to 'public', 'pg_temp'
    as $$
  select jsonb_build_object(
    'reservation_id', r.id, 'version', r.version, 'car', coalesce(c.name, ''), 'notes', r.notes,
    'starts_at', r.starts_at, 'ends_at', r.ends_at, 'can_keep', r.holds_time_only,
    'names', coalesce((
      select jsonb_agg(x.name order by x.ord, x.name) from (
        select 0 as ord, p.full_name as name from public.profiles p where p.id = r.driver_id
        union all
        select 1, rp.display_name from public.ride_passengers rp
        where rp.ride_id = r.id and (rp.person_id is null or rp.person_id is distinct from r.driver_id)) x), '[]'::jsonb),
    'before', case when p_from - r.turnaround - r.starts_at >= interval '15 minutes'
                   then jsonb_build_array(r.starts_at, p_from - r.turnaround) end,
    'after', case when r.ends_at - p_until >= interval '15 minutes' then jsonb_build_array(p_until, r.ends_at) end)
  from public.rides r left join public.cars c on c.id = r.car_id
  where r.id = p_res
$$;
revoke all on function public._reservation_question(uuid, timestamptz, timestamptz) from public, anon, authenticated;

-- DB3-R: a שמירת זמן made with nobody on it holds time only (full definition; only the insert changed)
CREATE OR REPLACE FUNCTION "public"."edit_ride_before_planning"("p_ride" "jsonb", "p_expected_version" integer DEFAULT NULL::integer) RETURNS "uuid"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public', 'pg_temp'
    AS $$
declare
  v_prev_reason text;
  v_left record;
  v_id uuid := nullif(p_ride->>'id', '')::uuid;
  v_dept uuid := (p_ride->>'department_id')::uuid;
  v_week date := (p_ride->>'week_start')::date;
  v_existing public.rides%rowtype;
  v_manage boolean;
  v_served jsonb;
  v_prev_status public.request_status; v_rq_requester uuid;
  v_old_requests uuid[];
  v_needs_driver boolean;
  v_override smallint;
  v_car_row public.cars%rowtype;
  v_one jsonb; v_req public.requests%rowtype; v_leg public.ride_leg; v_min int;
  v_s timestamptz; v_e timestamptz; v_day date;
  -- REQ §13.129 (a): a private car's owner moving someone's ride onto that car.
  v_owner_move boolean := false;
  -- REQ §13.179 (b): the other people's own parts before a member's move
  v_spans jsonb := '{}'::jsonb; v_person record; v_span tstzrange;
begin
  if not public.is_approved() then raise exception 'not_authorized'; end if;
  if v_id is not null then
    select * into v_existing from public.rides where id = v_id for update;
    if not found then raise exception 'ride_not_found'; end if;
    if v_dept is distinct from v_existing.department_id or v_week is distinct from v_existing.week_start then raise exception 'not_authorized'; end if;
    if p_expected_version is null or v_existing.version <> p_expected_version then perform public.raise_stale_version(); end if;
    if v_existing.status = 'cancelled' then raise exception 'ride_not_found'; end if;
  end if;
  v_manage := public.can_manage_week(v_dept,v_week);
  if exists (select 1 from public.weeks where department_id=v_dept and week_start=v_week and phase='archived') then raise exception 'week_archived'; end if;
  if not v_manage then
    v_owner_move := v_id is not null and (p_ride->>'car_id')::uuid is distinct from v_existing.car_id
      and exists (select 1 from public.cars c where c.id = (p_ride->>'car_id')::uuid and c.type = 'temporary' and public.may_use_private_car(c.id, (select auth.uid()), v_week));
    -- REQ §13.127: the driver, or anyone related to the ride (who filed it, a passenger, the private car's owner);
    -- REQ §13.129 (a): or the owner of the private car the ride moves onto.
    -- REQ §13.205 (b): with the department's "anyone edits rides" switch on (REQ §13.169), a member related to its requests
    -- (request_related: every approved member then) moves and resizes it like their own.
    if v_id is null or not (v_existing.driver_id is not distinct from (select auth.uid()) or public.ride_related(v_id, (select auth.uid())) or v_owner_move
         or (exists (select 1 from public.department_settings s where s.department_id = v_dept and s.anyone_edits_rides)
             and exists (select 1 from public.ride_requests rr where rr.ride_id = v_id and public.request_related(rr.request_id, (select auth.uid())))))
       or not public.is_week_public(v_dept,v_week) then raise exception 'not_authorized'; end if;
    -- REQ §13.128 (a): editable until the ride's day is over (the day itself is fixed below), not only until it starts.
    if (v_existing.starts_at at time zone 'Asia/Jerusalem')::date < (now() at time zone 'Asia/Jerusalem')::date then
      raise exception 'ride_in_past';
    end if;
    if (p_ride ? 'driver_id' and (p_ride->>'driver_id')::uuid is distinct from v_existing.driver_id)
      or (p_ride ? 'origin_id' and (p_ride->>'origin_id')::uuid is distinct from v_existing.origin_id)
      or (p_ride ? 'destination_id' and (p_ride->>'destination_id')::uuid is distinct from v_existing.destination_id)
      or ((p_ride->>'starts_at')::timestamptz at time zone 'Asia/Jerusalem')::date <> (v_existing.starts_at at time zone 'Asia/Jerusalem')::date
      -- REQ §13.127: every request on the ride must be one the mover is related to (the requester's own, one they filed, …).
      or exists (select 1 from public.ride_requests rr join public.requests q on q.id=rr.request_id where rr.ride_id=v_id and ((q.requester_id <> (select auth.uid()) and not public.request_related(q.id, (select auth.uid())) and not v_owner_move)
        -- Owner 2026-10-11: my own one-way (הלוך בלבד, a relay leg) moves like a ride that keeps the car — never a הקפצה relay leg.
        or not (rr.car_mode = 'keep' or (rr.car_mode = 'relay' and q.trip_type = 'one_way')
          -- REQ §13.179 (a): someone riding along (a merge) never stops the people on the ride from moving it
          or (rr.role = 'passenger' and rr.car_mode = 'passenger')
          -- REQ §13.181 (a): a הקפצה leg (chauffeur ride) moves too - its rider, or anyone on it, may move it
          or (rr.role = 'passenger' and rr.car_mode = 'chauffeur'))))
      -- A one-way leaves THIS car at its destination: it never moves to another car.
      or ((p_ride->>'car_id')::uuid is distinct from v_existing.car_id and exists (select 1 from public.ride_requests rr
        where rr.ride_id=v_id and rr.car_mode = 'relay'))
    then raise exception 'not_authorized'; end if;
  end if;
  if not exists (select 1 from public.cars where id=(p_ride->>'car_id')::uuid and status='active' and department_id=v_dept) then raise exception 'car_unavailable'; end if;
  -- REQ §13.99: only the owner puts requests on a private (temporary) car.
  select * into v_car_row from public.cars where id=(p_ride->>'car_id')::uuid;
  if v_car_row.type='temporary' and not public.may_use_private_car(v_car_row.id, (select auth.uid()), v_week)
     and not public._may_use_ownerless_car(v_car_row.id, (select auth.uid())) then
    if v_id is not null and v_existing.car_id is distinct from v_car_row.id then
      raise exception 'private_car_owner_only' using errcode='P0001';  -- moving a ride onto it
    elsif v_id is null and (jsonb_array_length(coalesce(p_ride->'served','[]'))=0 or exists(
        select 1 from jsonb_array_elements(p_ride->'served') s join public.requests q on q.id=(s->>'request_id')::uuid
        where not public.may_use_private_car(v_car_row.id, q.requester_id, v_week))) then
      raise exception 'private_car_owner_only' using errcode='P0001';  -- a new ride that is not the owner's own
    elsif v_id is not null and v_manage and p_ride ? 'served' and exists(
        select 1 from jsonb_array_elements(p_ride->'served') s join public.requests q on q.id=(s->>'request_id')::uuid
        where not public.may_use_private_car(v_car_row.id, q.requester_id, v_week)
          and not exists(select 1 from public.ride_requests rr where rr.ride_id=v_id and rr.request_id=q.id)) then
      raise exception 'private_car_owner_only' using errcode='P0001';  -- adding someone else's request
    end if;
  end if;
  -- REQ §13.100 QB5: a single chauffeur leg of a drop-off request keeps a chauffeur-length window.
  if v_manage and jsonb_typeof(p_ride->'served')='array' and jsonb_array_length(p_ride->'served')=1
     and coalesce((p_ride->>'needs_driver')::boolean,false) then
    v_one:=p_ride->'served'->0;
    select * into v_req from public.requests where id=(v_one->>'request_id')::uuid;
    v_leg:=coalesce((v_one->>'leg')::public.ride_leg,'both');
    if v_req.id is not null and v_req.trip_type='drop_off' and v_leg in ('out','return')
       and coalesce(v_one->>'car_mode','')='chauffeur' then
      v_min:=public.chauffeur_ride_minutes(v_req.id,v_leg);
      v_s:=(p_ride->>'starts_at')::timestamptz; v_e:=(p_ride->>'ends_at')::timestamptz;
      v_day:=(v_s at time zone 'Asia/Jerusalem')::date;
      if extract(epoch from (v_e-v_s))/60 < v_min then
        if v_leg='out' then
          v_e:=v_s+make_interval(mins=>v_min);
          if (v_e at time zone 'Asia/Jerusalem')::date<>v_day then v_e:=((v_day+time '23:59') at time zone 'Asia/Jerusalem'); end if;
        else
          v_s:=v_e-make_interval(mins=>v_min);
          if (v_s at time zone 'Asia/Jerusalem')::date<>v_day then v_s:=(v_day::timestamp at time zone 'Asia/Jerusalem'); end if;
        end if;
        p_ride:=p_ride||jsonb_build_object('starts_at',v_s,'ends_at',v_e);
      end if;
    end if;
  end if;
  -- REQ §13.181 (a): a member's move keeps a driverless הקפצה driverless (it never turns into a reservation)
  v_needs_driver:=case when v_manage then coalesce((p_ride->>'needs_driver')::boolean,v_existing.needs_driver,false) else coalesce(v_existing.needs_driver,false) end;
  if not v_manage and v_id is not null then
    for v_person in select x.pid from public._ride_person_ids(v_id) x where x.pid is distinct from (select auth.uid()) order by x.pid loop
      v_span := public.person_ride_span(v_id, v_person.pid);
      if v_span is not null then
        v_spans := v_spans || jsonb_build_object(v_person.pid::text, jsonb_build_array(lower(v_span), upper(v_span)));
      end if;
    end loop;
  end if;
  perform set_config('app.audit_reason','edit_ride',true);
  if v_manage then
    -- DB3-R: a new שמירת זמן with nobody on it is asked about the rides it overlaps (reservation_over_rides), not refused
    perform set_config('app.placing_hold', case when v_id is null and jsonb_array_length(coalesce(p_ride->'served','[]'::jsonb))=0
      and nullif(p_ride->>'driver_id','') is null then 'on' else '' end, true);
    v_override:=public.prepare_manual_ride_window((p_ride->>'car_id')::uuid,v_week,(p_ride->>'starts_at')::timestamptz,(p_ride->>'ends_at')::timestamptz,v_id);
    perform set_config('app.placing_hold', '', true);
  elsif v_id is not null and coalesce(current_setting('app.short_turnaround',true),'')='allow' then
    -- REQ §13.190, two-sided since 2026-11-15 (owner, PR3): after "תיאמתם עם X…?" / "סיכמת עם X שנוסע/ת לפניך?" a
    -- member may end less than the turnaround before the car's next ride and start less than it after the ride
    -- before; each neighbour's driver (else first rider), when it is someone else, is told.
    perform public._notify_short_turnaround_before((p_ride->>'car_id')::uuid,(p_ride->>'starts_at')::timestamptz,v_id,(select auth.uid()));
    v_override:=public.prepare_manual_ride_window((p_ride->>'car_id')::uuid,v_week,(p_ride->>'starts_at')::timestamptz,(p_ride->>'ends_at')::timestamptz,v_id);
    perform public._notify_short_turnaround((p_ride->>'car_id')::uuid,(p_ride->>'ends_at')::timestamptz,v_id,(select auth.uid()));
  end if;
  if v_id is null then
    insert into public.rides(department_id,week_start,car_id,starts_at,ends_at,origin_id,destination_id,driver_id,status,is_pinned,pin_reason,created_by,notes,needs_driver,turnaround_override_minutes,holds_time_only)
    values(v_dept,v_week,(p_ride->>'car_id')::uuid,(p_ride->>'starts_at')::timestamptz,(p_ride->>'ends_at')::timestamptz,
      (p_ride->>'origin_id')::uuid,(p_ride->>'destination_id')::uuid,nullif(p_ride->>'driver_id','')::uuid,
      case when public.is_week_public(v_dept,v_week) then 'confirmed'::public.ride_status else 'draft'::public.ride_status end,
      true,coalesce(p_ride->>'pin_reason','SADRAN_MANUAL'),(select auth.uid()),nullif(trim(p_ride->>'notes'),''),v_needs_driver,v_override,
      -- DB3-R: a שמירת זמן made with nobody on it only holds time (a ride may be placed over it after a question)
      jsonb_array_length(coalesce(p_ride->'served','[]'::jsonb))=0 and nullif(p_ride->>'driver_id','') is null) returning id into v_id;
  else
    update public.rides set needs_driver=v_needs_driver,turnaround_override_minutes=v_override,car_id=(p_ride->>'car_id')::uuid,starts_at=(p_ride->>'starts_at')::timestamptz,ends_at=(p_ride->>'ends_at')::timestamptz,
      origin_id=coalesce((p_ride->>'origin_id')::uuid,origin_id),destination_id=coalesce((p_ride->>'destination_id')::uuid,destination_id),
      driver_id=case when v_manage and p_ride ? 'driver_id' then nullif(p_ride->>'driver_id','')::uuid else driver_id end,
      notes=case when v_manage and p_ride ? 'notes' then nullif(trim(p_ride->>'notes'),'') else notes end,
      overflow_allowed=case when v_manage then coalesce((p_ride->>'overflow_allowed')::boolean,overflow_allowed) else overflow_allowed end,
      overnight_ack_by=case when v_manage and (p_ride->>'overnight_ack')::boolean then (select auth.uid()) else overnight_ack_by end,
      overnight_ack_at=case when v_manage and (p_ride->>'overnight_ack')::boolean then now() else overnight_ack_at end,
      is_pinned=case when v_needs_driver then true when v_manage then coalesce((p_ride->>'is_pinned')::boolean,true) else true end,pin_reason=case
        -- R6B11: a moved chauffeur leg is not a manual placement (whatever pin reason the board echoes back), so
        -- connect_drop_off_legs applies its normal rule to it: connect only if a driver is on board and the wait is not needed elsewhere.
        when v_manage and v_existing.car_id is distinct from (p_ride->>'car_id')::uuid
          and exists(select 1 from public.ride_requests rr where rr.ride_id=v_id and rr.car_mode='chauffeur') then 'SADRAN_MOVED'
        else coalesce(p_ride->>'pin_reason',case when v_manage then 'SADRAN_EDIT' else 'MEMBER_EDIT' end) end
    where id=v_id;
  end if;
  if v_manage and p_ride ? 'served' then
    select array_agg(request_id) into v_old_requests from public.ride_requests where ride_id=v_id;
    delete from public.ride_requests where ride_id=v_id;
    for v_served in select * from jsonb_array_elements(p_ride->'served') loop
      if exists (select 1 from public.rides where id=v_id and driver_id is null and not needs_driver) then raise exception 'reservation_cannot_serve_requests'; end if;
      select status, requester_id, status_reason into v_prev_status, v_rq_requester, v_prev_reason from public.requests where id=(v_served->>'request_id')::uuid;
      insert into public.ride_requests(ride_id,request_id,role,leg,car_mode,detour_minutes)
      values(v_id,(v_served->>'request_id')::uuid,(v_served->>'role')::public.ride_role,
        coalesce((v_served->>'leg')::public.ride_leg,'both'),(v_served->>'car_mode')::public.leg_car_mode,coalesce((v_served->>'detour_minutes')::smallint,0));
      update public.requests set status=case when v_needs_driver then 'waitlisted'::public.request_status when v_served->>'role'='driver' then 'assigned'::public.request_status else 'merged'::public.request_status end,status_reason=case when v_needs_driver then 'UNMET_NEEDS_DRIVER' else 'SADRAN_ASSIGNED' end
      where id=(v_served->>'request_id')::uuid;
      if v_manage and not v_needs_driver and v_prev_status in ('waitlisted','submitted','proposed')
         and v_rq_requester is distinct from (select auth.uid())
         -- R4B8: not when the request was already on this ride, or already placed and only awaiting a driver
         and not ((v_served->>'request_id')::uuid = any(coalesce(v_old_requests,'{}'::uuid[])))
         and v_prev_reason is distinct from 'UNMET_NEEDS_DRIVER'
         and public.is_day_public(v_dept,v_week,((p_ride->>'starts_at')::timestamptz at time zone 'Asia/Jerusalem')::date) then
        perform public.enqueue_notification(v_rq_requester,'outcome_changed',v_dept,v_week,'{}'::jsonb,
          jsonb_build_object('variant','placed_by_sadran','request_id',(v_served->>'request_id')::uuid,'ride_id',v_id),
          format('placed_by_sadran:%s:%s',(v_served->>'request_id')::uuid,v_id));
      end if;
    end loop;
    -- R14B1: a member the Sadran takes off this ride (and who is on no other ride) is told, once: held on the board
    -- (REQ §13.138 c) so it nets against the ride they are put on next; sent at once off the board. Nobody is told
    -- about a request that already ended, nor about their own action.
    for v_left in
      with u as (
        update public.requests q set status='waitlisted',status_reason='SADRAN_UNASSIGNED'
        where q.id=any(v_old_requests) and q.status not in ('cancelled','withdrawn','denied','external')
          and not exists(select 1 from public.ride_requests rr join public.rides r on r.id=rr.ride_id where rr.request_id=q.id and r.status<>'cancelled')
        returning q.id, q.requester_id)
      select u.id, u.requester_id from u order by u.id
    loop
      if v_left.requester_id is distinct from (select auth.uid()) then
        perform public.enqueue_notification(v_left.requester_id,'outcome_changed',v_dept,v_week,
          jsonb_build_object('byName',coalesce((select full_name from public.profiles where id=(select auth.uid())),'')),
          jsonb_build_object('variant','unassigned_by_sadran','request_id',v_left.id,'ride_id',v_id),
          format('unassigned_by_sadran:%s:%s:%s',v_id,v_left.id,clock_timestamp()));
      end if;
    end loop;
  end if;
  perform public.assert_ride_driver(v_id);
  if v_manage then
    perform public.refresh_car_turnarounds((p_ride->>'car_id')::uuid,v_week);
    if v_existing.car_id is not null and v_existing.car_id<>(p_ride->>'car_id')::uuid then perform public.refresh_car_turnarounds(v_existing.car_id,v_week); end if;
  end if;
  perform public.assert_ride_request_day(v_id);
  perform public.assert_ride_seats_fit(v_id);
  perform public.assert_car_chain((p_ride->>'car_id')::uuid,v_week);
  if v_existing.car_id is not null and v_existing.car_id<>(p_ride->>'car_id')::uuid then perform public.assert_car_chain(v_existing.car_id,v_week); end if;
  -- REQ §13.129 (a): the people of the ride are told their ride moved onto the owner's private car.
  if v_owner_move and public.is_day_public(v_dept, v_week, (v_existing.starts_at at time zone 'Asia/Jerusalem')::date) then
    perform public.enqueue_notification(x.pid, 'outcome_changed', v_dept, v_week,
      jsonb_build_object('changeLine', public._frag('change.car', jsonb_build_object(
        'newCar', coalesce((select name from public.cars where id = (p_ride->>'car_id')::uuid), ''),
        'oldCar', coalesce((select name from public.cars where id = v_existing.car_id), '')))),
      jsonb_build_object('variant', 'car_changed', 'request_id', x.rid, 'ride_id', v_id),
      format('owner_move:%s:%s:%s', v_id, x.pid, clock_timestamp()))
    from (select distinct q.requester_id as pid, q.id as rid from public.ride_requests rr join public.requests q on q.id = rr.request_id
          where rr.ride_id = v_id and q.requester_id is distinct from (select auth.uid())) x;
  end if;
  if v_spans <> '{}'::jsonb then
    perform public._ride_moved_by_member(v_id, v_spans, coalesce((p_ride->>'agreed')::boolean, false));
  end if;
  return v_id;
end $$;




create or replace function public.rides_before_write() returns trigger
    language plpgsql security definer
    set search_path to 'public', 'pg_temp'
    as $$
declare required int; collision boolean; planning boolean; same_window boolean:=false; v_mine uuid[];
  v_moved boolean; v_answers jsonb := public._reservation_answers(); v_res record; v_ans text; v_over jsonb;
begin
  perform pg_advisory_xact_lock(hashtextextended(new.car_id::text,0));
  required:=coalesce(public.required_turnaround_minutes(new.department_id,new.week_start),30);
  planning:=coalesce(current_setting('app.coordinator_planning',true),'')='on'
    and public.can_manage_week(new.department_id,new.week_start);
  if tg_op='UPDATE' then same_window:=new.car_id=old.car_id and new.starts_at=old.starts_at and new.ends_at=old.ends_at and new.status=old.status; end if;
  -- REQ §13.161 (b): the requests on this ride; their own open proposals never block it.
  if tg_op='UPDATE' then select coalesce(array_agg(request_id),'{}') into v_mine from public.ride_requests where ride_id=new.id; end if;
  -- DB3-R: the Sadran's planning mode keeps its private planning drafts, a שמירת זמן included (no question there).
  select coalesce(current_setting('app.day_car_swap',true),'')<>'on' and (exists(select 1 from public.rides r where r.car_id=new.car_id and r.id<>new.id and r.status<>'cancelled'
    and not r.draft_hold
    and tstzrange(r.starts_at,r.ends_at,'[)') && tstzrange(new.starts_at,new.ends_at,'[)'))
    or (planning and tg_op='UPDATE' and not new.draft_hold and public._draft_hold_conflict(new.car_id,new.starts_at,new.ends_at,v_mine))) into collision;
  if planning and collision and not new.draft_hold then
    -- Existing published rides are intercepted by edit_ride and saved as shadows.
    if tg_op='UPDATE' and old.status<>'draft' then raise exception 'published_ride_requires_planning_shadow'; end if;
    new.status:='draft'; new.planning_conflict:=true; new.turnaround_override_minutes:=0;
  elsif new.planning_conflict then
    if new.status<>'draft' or not collision then new.planning_conflict:=false;
    elsif not same_window then raise exception 'not_authorized'; end if;
  end if;
  new.turnaround:=make_interval(mins=>least(required,coalesce(new.turnaround_override_minutes,required)));
  new.blocked_until:=new.ends_at+new.turnaround;
  -- A held ride stands aside (its time is not reserved), so it is checked again only when it takes its time back.
  if new.status<>'cancelled' and not new.draft_hold then
    -- REQ §13.114: only a ride that is new, or whose car / window changed, is checked against maintenance. A
    -- status / flag / driver update on a ride that already sits inside a period (e.g. `flag_rides_in_maintenance`
    -- flagging it when someone extends the period) must not be refused — that made every non-admin who created or
    -- extended a period over a booked ride fail with `ride_conflicts_with_maintenance`.
    if not public.overlap_confirmed()
       and (tg_op='INSERT' or new.car_id is distinct from old.car_id or new.starts_at is distinct from old.starts_at
            or new.blocked_until is distinct from old.blocked_until)
       and exists(select 1 from public.car_maintenance_blocks b where b.car_id=new.car_id
      and tstzrange(b.starts_at,b.ends_at,'[)') && tstzrange(new.starts_at,new.blocked_until,'[)')) then
      raise exception 'ride_conflicts_with_maintenance' using detail = public._maintenance_conflict_detail(new.car_id, new.starts_at, new.blocked_until); end if;

    -- DB3-R (REQ item 285, owner 2026-12-04): a שמירת זמן is a question, not a refusal, wherever a ride is placed or
    -- moved. Only a ride that is new, moved, or grown is asked (shrinking never takes more time); while an answer is
    -- being applied, nothing is asked again. The answer travels on the retried call (`x-reservation-answers`,
    -- {"<reservation id>": keep|shorten|remove|join, "rides": keep}) and is applied together with this write.
    v_moved := tg_op='INSERT' or old.status='cancelled' or old.draft_hold or new.car_id is distinct from old.car_id
      or new.starts_at < old.starts_at or new.blocked_until > old.blocked_until;
    if v_moved and not new.planning_conflict and coalesce(current_setting('app.day_car_swap',true),'')<>'on'
       and coalesce(current_setting('app.reservation_applying',true),'')<>'on' then
      if new.holds_time_only then
        -- an empty שמירת זמן over rides: asked once, nobody is told; other reservations under it do not matter
        select coalesce(jsonb_agg(jsonb_build_object('ride_id', r.id, 'name', coalesce(p.full_name, ''),
                 'starts_at', r.starts_at, 'ends_at', r.ends_at) order by r.starts_at, r.id), '[]'::jsonb) into v_over
        from public.rides r left join public.profiles p on p.id = public._ride_owner_id(r.id)
        where r.car_id=new.car_id and r.id<>new.id and r.status<>'cancelled' and not r.draft_hold
          and tstzrange(r.starts_at,r.ends_at,'[)') && tstzrange(new.starts_at,new.ends_at,'[)')
          and not public.ride_is_reservation(r.id);
        if jsonb_array_length(v_over) > 0 and coalesce(v_answers ->> 'rides', '') <> 'keep' then
          raise exception 'reservation_over_rides' using errcode = 'P0001', detail = jsonb_build_object('rides', v_over)::text;
        end if;
      else
        for v_res in
          select r.id, r.holds_time_only from public.rides r
          where r.car_id=new.car_id and r.id<>new.id and r.status<>'cancelled' and not r.draft_hold
            and not (new.series_id is not null and r.series_id is not distinct from new.series_id)
            -- the time itself; the turnaround next to a שמירת זמן is not asked about
            and tstzrange(r.starts_at,r.ends_at,'[)') && tstzrange(new.starts_at,new.ends_at,'[)')
            and public.ride_is_reservation(r.id)
          order by r.starts_at, r.id
        loop
          v_ans := v_answers ->> v_res.id::text;
          if v_ans is null then
            raise exception 'ride_over_reservation' using errcode = 'P0001',
              detail = public._reservation_question(v_res.id, new.starts_at, new.blocked_until)::text;
          elsif v_ans = 'keep' then
            -- only a שמירת זמן with nobody on it stays under a ride
            if not v_res.holds_time_only then raise exception 'not_authorized' using errcode = 'P0001'; end if;
          elsif v_ans in ('shorten', 'remove', 'join') then
            perform set_config('app.reservation_pending',
              (coalesce(nullif(current_setting('app.reservation_pending', true), ''), '[]')::jsonb
               || jsonb_build_array(jsonb_build_object('res', v_res.id, 'action', v_ans, 'ride', new.id,
                    'from', new.starts_at, 'until', new.blocked_until)))::text, true);
            -- applied right after this row is written (rides_apply_reservation_answers); checked at commit
            set constraints public.rides_no_overlap_per_car deferred;
          else
            raise exception 'not_authorized' using errcode = 'P0001';
          end if;
        end loop;
      end if;
    end if;

    if not new.planning_conflict and coalesce(current_setting('app.day_car_swap',true),'')<>'on' and exists(select 1 from public.rides r where r.car_id=new.car_id and r.id<>new.id and r.status<>'cancelled'
      and not r.draft_hold
      and (not same_window or not r.planning_conflict)
      -- REQ §13.77: consecutive legs of one multi-day series need no turnaround buffer.
      and not (new.series_id is not null and r.series_id = new.series_id)
      -- DB3-R: a שמירת זמן over the ride's own time was asked about above (and answered); next to one the turnaround
      -- stays as it was. A שמירת זמן with nobody on it that shares the ride's time was kept there ("לשבץ בכל זאת").
      and not (public.ride_is_reservation(r.id) and v_answers ? r.id::text)
      and not ((new.holds_time_only or r.holds_time_only)
               and tstzrange(r.starts_at,r.ends_at,'[)') && tstzrange(new.starts_at,new.ends_at,'[)'))
      and tstzrange(r.starts_at,r.blocked_until,'[)') && tstzrange(new.starts_at,new.blocked_until,'[)')) then
      raise exception 'ride_turnaround_conflict' using errcode='23P01';
    end if;
    -- REQ §13.161 (b): another request's open draft holds this car + time (checked when the window or car moves; a
    -- new ride is checked when a request is linked to it - ride_requests_respect_draft_holds).
    if tg_op='UPDATE' and not new.planning_conflict and coalesce(current_setting('app.day_car_swap',true),'')<>'on'
       and (new.car_id is distinct from old.car_id or new.starts_at is distinct from old.starts_at
            or new.blocked_until is distinct from old.blocked_until or old.status='cancelled' or old.draft_hold)
       and public._draft_hold_conflict(new.car_id,new.starts_at,new.blocked_until,v_mine) then
      raise exception 'ride_held_by_draft' using errcode='23P01';
    end if;
  end if;
  return new;
end $$;

-- Apply one answer to a reservation in the way of p_ride (which takes [p_from, p_until)). Called right after the
-- ride's row is written. The people on the reservation (not the actor) get one notice; "join" tells them as "+ נוסעים".
create or replace function public._apply_reservation_answer(p_res uuid, p_action text, p_ride uuid, p_from timestamptz, p_until timestamptz)
returns void
    language plpgsql security definer
    set search_path to 'public', 'pg_temp'
    as $$
declare
  r public.rides%rowtype; v_ride public.rides%rowtype;
  v_actor uuid := (select auth.uid()); v_by text; v_car text; v_people uuid[]; v_who uuid;
  v_before_end timestamptz; v_has_before boolean; v_has_after boolean; v_copy uuid; v_list jsonb;
  v_old_range text; v_new_range text; v_prev_reason text := current_setting('app.audit_reason', true);
  v_prev_applying text := current_setting('app.reservation_applying', true);
begin
  select * into r from public.rides where id = p_res for update;
  if not found or r.status = 'cancelled' or not public.ride_is_reservation(r.id)
     or not (tstzrange(r.starts_at, r.blocked_until, '[)') && tstzrange(p_from, p_until, '[)')) then
    return;
  end if;
  perform set_config('app.reservation_applying', 'on', true);
  perform set_config('app.audit_reason', 'reservation_' || p_action, true);
  select full_name into v_by from public.profiles where id = v_actor;
  select name into v_car from public.cars where id = r.car_id;
  select coalesce(array_agg(distinct x.pid), '{}') into v_people
  from (select r.driver_id as pid union all select rp.person_id from public.ride_passengers rp where rp.ride_id = r.id) x
  where x.pid is not null and x.pid is distinct from v_actor;
  v_old_range := public._hhmm(r.starts_at) || '–' || public._hhmm(r.ends_at);

  if p_action = 'join' then
    -- the driver first, then the named people (as reservation_into_ride); they move, nothing is cancelled for them
    select coalesce(jsonb_agg(x.item order by x.ord, x.id), '[]'::jsonb) into v_list
    from (
      select 0 as ord, p.id, jsonb_build_object('person_id', p.id, 'display_name', p.full_name, 'seat_kind', 'adult') as item
      from public.profiles p where p.id = r.driver_id
      union all
      select 1, rp.id, jsonb_build_object('person_id', rp.person_id, 'child_id', rp.child_id,
        'display_name', rp.display_name, 'seat_kind', rp.seat_kind)
      from public.ride_passengers rp
      where rp.ride_id = r.id and (rp.person_id is null or rp.person_id is distinct from r.driver_id)
    ) x;
    if jsonb_array_length(v_list) = 0 then raise exception 'invalid_ride_passenger' using errcode = 'P0001'; end if;
    delete from public.ride_passengers where ride_id = r.id;
    update public.rides set status = 'cancelled', cancelled_at = now(), cancelled_by = v_actor, cancel_reason = 'RESERVATION_REMOVED'
    where id = r.id;
    select * into v_ride from public.rides where id = p_ride;
    perform set_config('app.reservation_applying', coalesce(v_prev_applying, ''), true);
    perform public.add_ride_passengers(p_ride, v_ride.version, v_list, true);

  elsif p_action = 'shorten' then
    v_before_end := p_from - r.turnaround;
    v_has_before := v_before_end - r.starts_at >= interval '15 minutes';
    v_has_after := r.ends_at - p_until >= interval '15 minutes';
    if not v_has_before and not v_has_after then raise exception 'reservation_cannot_shorten' using errcode = 'P0001'; end if;
    if v_has_before and v_has_after then
      insert into public.rides(department_id, week_start, car_id, starts_at, ends_at, origin_id, destination_id, driver_id,
        status, is_pinned, pin_reason, created_by, notes, needs_driver, turnaround_override_minutes, holds_time_only)
      values (r.department_id, r.week_start, r.car_id, p_until, r.ends_at, r.origin_id, r.destination_id, r.driver_id,
        r.status, r.is_pinned, r.pin_reason, coalesce(v_actor, r.created_by), r.notes, r.needs_driver, r.turnaround_override_minutes,
        r.holds_time_only)
      returning id into v_copy;
      insert into public.ride_passengers(ride_id, department_id, week_start, person_id, child_id, display_name, seat_kind,
        added_by, leg, board_place_id, board_place_text, alight_place_id, alight_place_text,
        return_board_place_id, return_board_place_text, return_alight_place_id, return_alight_place_text)
      select v_copy, rp.department_id, rp.week_start, rp.person_id, rp.child_id, rp.display_name, rp.seat_kind,
        rp.added_by, rp.leg, rp.board_place_id, rp.board_place_text, rp.alight_place_id, rp.alight_place_text,
        rp.return_board_place_id, rp.return_board_place_text, rp.return_alight_place_id, rp.return_alight_place_text
      from public.ride_passengers rp where rp.ride_id = r.id;
      update public.rides set ends_at = v_before_end where id = r.id;
      v_new_range := public._and_list(array[public._hhmm(r.starts_at) || '–' || public._hhmm(v_before_end),
        public._hhmm(p_until) || '–' || public._hhmm(r.ends_at)]);
    elsif v_has_before then
      update public.rides set ends_at = v_before_end where id = r.id;
      v_new_range := public._hhmm(r.starts_at) || '–' || public._hhmm(v_before_end);
    else
      update public.rides set starts_at = p_until where id = r.id;
      v_new_range := public._hhmm(p_until) || '–' || public._hhmm(r.ends_at);
    end if;
    foreach v_who in array v_people loop
      perform public.enqueue_notification(v_who, 'outcome_changed', r.department_id, r.week_start,
        jsonb_build_object('byName', coalesce(v_by, ''), 'day', public.day_date_label(r.starts_at), 'car', coalesce(v_car, ''),
          'timeRange', v_new_range, 'oldRange', v_old_range),
        jsonb_build_object('variant', 'reservation_shortened', 'ride_id', r.id),
        format('reservation_shortened:%s:%s:%s', r.id, v_who, txid_current()));
    end loop;

  elsif p_action = 'remove' then
    foreach v_who in array v_people loop
      perform public.enqueue_notification(v_who, 'outcome_changed', r.department_id, r.week_start,
        jsonb_build_object('byName', coalesce(v_by, ''), 'day', public.day_date_label(r.starts_at), 'car', coalesce(v_car, ''),
          'timeRange', v_old_range),
        jsonb_build_object('variant', 'reservation_removed', 'ride_id', r.id),
        format('reservation_removed:%s:%s:%s', r.id, v_who, txid_current()));
    end loop;
    update public.rides set status = 'cancelled', cancelled_at = now(), cancelled_by = v_actor, cancel_reason = 'RESERVATION_REMOVED'
    where id = r.id;
  else
    raise exception 'not_authorized' using errcode = 'P0001';
  end if;

  perform set_config('app.reservation_applying', coalesce(v_prev_applying, ''), true);
  perform set_config('app.audit_reason', coalesce(v_prev_reason, ''), true);
end $$;
revoke all on function public._apply_reservation_answer(uuid, text, uuid, timestamptz, timestamptz) from public, anon, authenticated;

create or replace function public.rides_apply_reservation_answers() returns trigger
    language plpgsql security definer
    set search_path to 'public', 'pg_temp'
    as $$
declare v_pending jsonb := nullif(current_setting('app.reservation_pending', true), '')::jsonb; v_item jsonb;
begin
  if v_pending is null or jsonb_array_length(v_pending) = 0
     or not exists (select 1 from jsonb_array_elements(v_pending) e where (e.value ->> 'ride')::uuid = new.id) then
    return null;
  end if;
  perform set_config('app.reservation_pending',
    coalesce((select jsonb_agg(e.value) from jsonb_array_elements(v_pending) e where (e.value ->> 'ride')::uuid <> new.id), '[]')::text, true);
  for v_item in select e.value from jsonb_array_elements(v_pending) e where (e.value ->> 'ride')::uuid = new.id loop
    perform public._apply_reservation_answer((v_item ->> 'res')::uuid, v_item ->> 'action', new.id,
      (v_item ->> 'from')::timestamptz, (v_item ->> 'until')::timestamptz);
  end loop;
  return null;
end $$;
revoke all on function public.rides_apply_reservation_answers() from public, anon, authenticated;
create trigger rides_apply_reservation_answers after insert or update on public.rides
  for each row execute function public.rides_apply_reservation_answers();

-- the two notices to the people on a שמירת זמן (wordings owner-approved 2026-12-04); seed.sql mirrors them
insert into public.notification_templates(event, channel, variant, title, body, default_title, default_body)
select 'outcome_changed', ch, v.variant, v.title, v.body, v.title, v.body
from unnest(array['inbox', 'push']::public.notification_channel[]) ch
cross join (values
  ('reservation_removed', 'שמירת הזמן שלך בוטלה',
   '{{byName}} ביטל/ה את שמירת הזמן ביום {{day}} {{timeRange}}, {{car}}, כדי לשבץ שם נסיעה. אם עדיין צריך רכב — אפשר להגיש בקשה.'),
  ('reservation_shortened', 'שמירת הזמן שלך קוצרה',
   '{{byName}} קיצר/ה את שמירת הזמן ביום {{day}}, {{car}}, כדי לשבץ שם נסיעה: עכשיו {{timeRange}} (היה {{oldRange}}).')
) as v(variant, title, body)
on conflict (event, channel, (coalesce(variant, ''))) do update set title = excluded.title, body = excluded.body,
  default_title = excluded.default_title, default_body = excluded.default_body;
-- DB3-R: a שמירת זמן over the ride's time is asked about by rides_before_write, not refused here
CREATE OR REPLACE FUNCTION "public"."prepare_manual_ride_window"("p_car_id" "uuid", "p_week_start" "date", "p_starts_at" timestamp with time zone, "p_ends_at" timestamp with time zone, "p_ride_id" "uuid" DEFAULT NULL::"uuid") RETURNS smallint
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public', 'pg_temp'
    AS $$
begin
  perform pg_advisory_xact_lock(hashtextextended(p_car_id::text,0));
  -- REQ §13.138 (f): a swap applied as one group checks overlap and turnaround on the final state (_apply_proposal_group).
  if coalesce(current_setting('app.day_car_swap',true),'')='on' then return null; end if;
  if coalesce(current_setting('app.coordinator_planning',true),'')='on'
    and exists(select 1 from public.cars c where c.id=p_car_id and public.can_manage_week(c.department_id,p_week_start))
    and exists(select 1 from public.rides r where r.car_id=p_car_id and r.id is distinct from p_ride_id and r.status<>'cancelled' and not r.draft_hold and not public.ride_is_reservation(r.id)
      and tstzrange(r.starts_at,r.ends_at,'[)') && tstzrange(p_starts_at,p_ends_at,'[)')) then return 0; end if;
  return public.prepare_manual_ride_window_before_planning(p_car_id,p_week_start,p_starts_at,p_ends_at,p_ride_id);
end $$;




CREATE OR REPLACE FUNCTION "public"."prepare_manual_ride_window_before_planning"("p_car_id" "uuid", "p_week_start" "date", "p_starts_at" timestamp with time zone, "p_ends_at" timestamp with time zone, "p_ride_id" "uuid" DEFAULT NULL::"uuid") RETURNS smallint
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public', 'pg_temp'
    AS $$
declare required int; next_start timestamptz; result smallint; previous record;
begin
  perform pg_advisory_xact_lock(hashtextextended(p_car_id::text,0));
  if p_ends_at<=p_starts_at then raise exception 'invalid_ride_window'; end if;
  if exists(select 1 from public.rides where car_id=p_car_id and id is distinct from p_ride_id and status<>'cancelled' and not draft_hold and not public.ride_is_reservation(id)
    and tstzrange(starts_at,ends_at,'[)') && tstzrange(p_starts_at,p_ends_at,'[)')) then
    -- DB3-R: a שמירת זמן with nobody on it over rides is asked about by rides_before_write; it squeezes nobody
    if coalesce(current_setting('app.placing_hold',true),'')='on'
       or coalesce((select holds_time_only from public.rides where id=p_ride_id), false) then
      return null;
    end if;
    raise exception 'ride_time_overlap' using errcode='23P01';
  end if;
  select public.required_turnaround_minutes(c.department_id,p_week_start) into required from public.cars c where c.id=p_car_id;
  for previous in select * from public.rides where car_id=p_car_id and id is distinct from p_ride_id and status<>'cancelled' and not draft_hold
    and ends_at<=p_starts_at and blocked_until>p_starts_at order by starts_at for update loop
    update public.rides set turnaround_override_minutes=(extract(epoch from(p_starts_at-previous.ends_at))/60)::smallint where id=previous.id;
  end loop;
  select min(starts_at) into next_start from public.rides where car_id=p_car_id and id is distinct from p_ride_id and status<>'cancelled' and not draft_hold and starts_at>=p_ends_at;
  if next_start is not null and p_ends_at+make_interval(mins=>required)>next_start then result:=(extract(epoch from(next_start-p_ends_at))/60)::smallint; end if;
  return result;
end $$;





-- DB3-R: multi-day rides placed or moved by hand ask about a שמירת זמן over their days instead of refusing
CREATE OR REPLACE FUNCTION "public"."place_series"("p_series_id" "uuid", "p_car_id" "uuid", "p_pin" boolean DEFAULT false, "p_pin_reason" "text" DEFAULT NULL::"text") RETURNS "jsonb"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public', 'pg_temp'
    AS $$
declare
  v_dept uuid; v_origin uuid; v_dest uuid; v_first timestamptz; v_last timestamptz;
  v_first_week date; v_turnaround interval; v_legs int; v_expected int; v_actor uuid := (select auth.uid());
  v_ride_ids uuid[] := '{}'; v_weeks date[] := '{}';
  leg record; v_ride_id uuid; v_origin_leg uuid; v_destination uuid; v_pin boolean; v_reason text;
  w date; v_after interval; v_gap smallint; v_last_ride uuid;
begin
  begin
    select q.department_id, min(q.depart_at), max(q.return_at), count(*)::int, max(q.series_count)::int
      into v_dept, v_first, v_last, v_legs, v_expected
    from public.requests q
    where q.series_id = p_series_id and q.status not in ('withdrawn','cancelled','denied','external')
    group by q.department_id;
    if v_dept is null or v_legs is distinct from v_expected then
      raise exception 'series_car_unavailable' using errcode = 'MDR03', detail = 'series_incomplete';
    end if;

    select min(q.week_start) into v_first_week from public.requests q where q.series_id = p_series_id;
    select q.origin_id into v_origin from public.requests q
    where q.series_id = p_series_id order by q.series_index limit 1;
    if v_origin is null then raise exception 'no_home_location' using errcode = 'P0412'; end if;
    select coalesce(q.destination_id, v_origin) into v_dest
    from public.requests q where q.series_id = p_series_id order by q.series_index limit 1;

    if not exists (select 1 from public.cars c
      where c.id = p_car_id and c.department_id = v_dept and c.status = 'active' and c.type = 'shared') then
      raise exception 'series_car_unavailable' using errcode = 'MDR03', detail = 'car_not_shared_active';
    end if;
    if exists (select 1 from public.requests q where q.series_id = p_series_id
      and not public.car_fits(p_car_id, q.adults, q.child_seats, q.boosters)) then
      raise exception 'series_car_unavailable' using errcode = 'MDR03', detail = 'seat_config_violation';
    end if;
    -- Every leg on the SAME car: a leg already parked on a different car blocks the move.
    if exists (select 1 from public.rides r
      where r.series_id = p_series_id and r.status <> 'cancelled' and r.car_id <> p_car_id) then
      raise exception 'series_car_unavailable' using errcode = 'MDR03', detail = 'series_split_across_cars';
    end if;

    -- A series can span weeks; the span check uses the largest turnaround any of its weeks requires.
    select make_interval(mins => coalesce(max(public.required_turnaround_minutes(v_dept, wk.week_start)), 30)) into v_turnaround
    from (select distinct q.week_start from public.requests q
          where q.series_id = p_series_id and q.status not in ('withdrawn','cancelled','denied','external')) wk;

    -- REQ §13.190 (TG2): after "תיאמתם עם X…?" (`app.short_turnaround` = 'allow') the car's next ride may start less
    -- than the turnaround after the last day ends; the turnaround after the ride before stays.
    v_after := case when coalesce(current_setting('app.short_turnaround', true), '') = 'allow' then interval '0' else v_turnaround end;
    -- Nobody else uses the car anywhere inside the span.
    if exists (select 1 from public.rides r
      where r.car_id = p_car_id and r.status <> 'cancelled' and not r.draft_hold and not r.planning_conflict
        and r.series_id is distinct from p_series_id
        -- DB3-R: placed by hand, a שמירת זמן over the days themselves is asked about when the days are written
        and not ((p_pin_reason is not distinct from 'SADRAN_MANUAL' or coalesce(current_setting('app.manual_series', true), '') = 'on')
                 and public.ride_is_reservation(r.id) and tstzrange(r.starts_at, r.ends_at, '[)') && tstzrange(v_first, v_last, '[)'))
        and tstzrange(r.starts_at, r.blocked_until, '[)') && tstzrange(v_first, v_last + v_after, '[)')) then
      raise exception 'series_car_unavailable' using errcode = 'MDR03', detail = public._series_blocked_detail('car_busy', p_series_id, p_car_id, v_first, v_last + v_after, v_origin);
    end if;
    if not public.overlap_confirmed() and exists (select 1 from public.car_maintenance_blocks b where b.car_id = p_car_id
      and tstzrange(b.starts_at, b.ends_at, '[)') && tstzrange(v_first, v_last + v_turnaround, '[)')) then
      raise exception 'series_car_unavailable' using errcode = 'MDR03', detail = public._series_blocked_detail('ride_conflicts_with_maintenance', p_series_id, p_car_id, v_first, v_last + v_turnaround, v_origin);
    end if;
    -- The car must be at the series' own origin when the series starts (own legs ignored so
    -- re-runs are idempotent).
    if coalesce((select r.destination_id from public.rides r
      where r.car_id = p_car_id and r.status <> 'cancelled' and not r.draft_hold and not r.planning_conflict
        and r.series_id is distinct from p_series_id and r.starts_at < v_first
        and not public.ride_is_reservation(r.id)
      order by r.starts_at desc limit 1), v_origin) <> v_origin then
      raise exception 'series_car_unavailable' using errcode = 'MDR03', detail = public._series_blocked_detail('car_not_home', p_series_id, p_car_id, v_first, v_last, v_origin);
    end if;

    perform set_config('app.audit_reason', 'place_series', true);
    for leg in select q.* from public.requests q where q.series_id = p_series_id order by q.series_index loop
      v_weeks := v_weeks || leg.week_start;
      if exists (select 1 from public.ride_requests rr join public.rides r on r.id = rr.ride_id
                 where rr.request_id = leg.id and r.status <> 'cancelled') then
        continue;                                   -- already placed on p_car_id (checked above)
      end if;
      v_origin_leg  := case when leg.series_index = 1 then v_origin else v_dest end;
      v_destination := case when leg.series_index = leg.series_count then v_origin else v_dest end;
      v_pin    := p_pin or leg.week_start <> v_first_week;
      v_reason := case when leg.week_start <> v_first_week then 'SERIES_CARRY_OVER'
                       else coalesce(p_pin_reason, 'SERIES_PLACED') end;
      v_gap := case when v_after = interval '0' and leg.series_index = leg.series_count
                    then (public._short_turnaround_info(p_car_id, leg.return_at, null) ->> 'gap')::smallint end;
      insert into public.rides (department_id, week_start, car_id, starts_at, ends_at, origin_id, destination_id,
        driver_id, status, is_pinned, pin_reason, created_by, series_id, turnaround_override_minutes)
      values (v_dept, leg.week_start, p_car_id, leg.depart_at, leg.return_at, v_origin_leg, v_destination,
        leg.requester_id,
        case when public.is_week_public(v_dept, leg.week_start) then 'confirmed'::public.ride_status
             else 'draft'::public.ride_status end,
        v_pin, case when v_pin then v_reason else null end, coalesce(v_actor, leg.requester_id), p_series_id, v_gap)
      returning id into v_ride_id;
      if v_gap is not null then v_last_ride := v_ride_id; end if;
      insert into public.ride_requests (ride_id, request_id, role, leg, car_mode)
      values (v_ride_id, leg.id, 'driver', 'both', 'keep');
      perform public.assert_ride_seats_fit(v_ride_id);
      v_ride_ids := array_append(v_ride_ids, v_ride_id);
    end loop;

    perform set_config('app.system_status_transition', 'on', true);
    update public.requests set status = 'assigned', status_reason = 'SERIES_PLACED' where series_id = p_series_id;
    perform set_config('app.system_status_transition', 'off', true);

    for w in select distinct x from unnest(v_weeks) x order by 1 loop
      perform public.assert_car_chain(p_car_id, w);
    end loop;
    if v_last_ride is not null then
      perform public._notify_short_turnaround(p_car_id, v_last, v_last_ride,
        coalesce(v_actor, (select q.requester_id from public.requests q where q.series_id = p_series_id order by q.series_index limit 1)));
    end if;
  exception when others then
    if sqlstate = 'MDR03' then raise; end if;
    -- DB3-R: the שמירת זמן question (and its detail) reaches the app as it is
    if sqlerrm in ('ride_over_reservation', 'reservation_over_rides') then raise; end if;
    raise exception 'series_car_unavailable' using errcode = 'MDR03', detail = sqlerrm;
  end;

  return jsonb_build_object('series_id', p_series_id, 'car_id', p_car_id,
    'ride_ids', coalesce(to_jsonb(v_ride_ids), '[]'::jsonb),
    'weeks', coalesce(to_jsonb((select array_agg(distinct x order by x) from unnest(v_weeks) x)), '[]'::jsonb));
end $$;




CREATE OR REPLACE FUNCTION "public"."move_series"("p_series_id" "uuid", "p_new_car_id" "uuid", "p_expected_version" integer DEFAULT NULL::integer) RETURNS "jsonb"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public', 'pg_temp'
    AS $$
declare
  v_result jsonb;
  v_dept uuid; v_home uuid; v_first timestamptz; v_last timestamptz; v_turnaround interval;
  v_weeks date[]; w date; v_first_ride public.rides%rowtype; v_old_car uuid;
begin
  select (array_agg(q.department_id))[1], min(q.depart_at), max(q.return_at), array_agg(distinct q.week_start)
    into v_dept, v_first, v_last, v_weeks
  from public.requests q where q.series_id = p_series_id and q.status not in ('withdrawn','cancelled');
  if v_dept is null then raise exception 'request_not_found' using errcode = 'P0001'; end if;

  foreach w in array v_weeks loop
    if not public.can_manage_week(v_dept, w) then raise exception 'not_authorized' using errcode = 'P0001'; end if;
  end loop;

  select * into v_first_ride from public.rides
  where series_id = p_series_id and status <> 'cancelled' order by starts_at, id limit 1 for update;
  if v_first_ride.id is null then
    -- DB3-R: a move by hand - a שמירת זמן in the way is a question
    perform set_config('app.manual_series', 'on', true);
    v_result := public.place_series(p_series_id, p_new_car_id, true, 'SERIES_PLACED');
    perform set_config('app.manual_series', '', true);
    return v_result;
  end if;
  if p_expected_version is not null and v_first_ride.version <> p_expected_version then
    perform public.raise_stale_version();
  end if;
  v_old_car := v_first_ride.car_id;
  if v_old_car = p_new_car_id then
    return jsonb_build_object('series_id', p_series_id, 'car_id', p_new_car_id, 'moved', 0);
  end if;

  begin
    if not exists (select 1 from public.cars c
      where c.id = p_new_car_id and c.department_id = v_dept and c.status = 'active' and c.type = 'shared') then
      raise exception 'series_car_unavailable' using errcode = 'MDR03', detail = 'car_not_shared_active';
    end if;
    if exists (select 1 from public.requests q where q.series_id = p_series_id
      and not public.car_fits(p_new_car_id, q.adults, q.child_seats, q.boosters)) then
      raise exception 'series_car_unavailable' using errcode = 'MDR03', detail = 'seat_config_violation';
    end if;

    -- A series can span weeks; the span check uses the largest turnaround any of its weeks requires.
    select make_interval(mins => coalesce(max(public.required_turnaround_minutes(v_dept, wk)), 30)) into v_turnaround
    from unnest(v_weeks) as wk;
    select d.home_destination_id into v_home from public.departments d where d.id = v_dept;

    if exists (select 1 from public.rides r
      where r.car_id = p_new_car_id and r.status <> 'cancelled' and not r.draft_hold and not r.planning_conflict
        and r.series_id is distinct from p_series_id
        -- DB3-R: a שמירת זמן over the days themselves is asked about when the days are written (rides_before_write)
        and not (public.ride_is_reservation(r.id) and tstzrange(r.starts_at, r.ends_at, '[)') && tstzrange(v_first, v_last, '[)'))
        and tstzrange(r.starts_at, r.blocked_until, '[)') && tstzrange(v_first, v_last + v_turnaround, '[)')) then
      raise exception 'series_car_unavailable' using errcode = 'MDR03', detail = public._series_blocked_detail('car_busy', p_series_id, p_new_car_id, v_first, v_last + v_turnaround, v_home);
    end if;
    if not public.overlap_confirmed() and exists (select 1 from public.car_maintenance_blocks b where b.car_id = p_new_car_id
      and tstzrange(b.starts_at, b.ends_at, '[)') && tstzrange(v_first, v_last + v_turnaround, '[)')) then
      raise exception 'series_car_unavailable' using errcode = 'MDR03', detail = public._series_blocked_detail('ride_conflicts_with_maintenance', p_series_id, p_new_car_id, v_first, v_last + v_turnaround, v_home);
    end if;
    if coalesce((select r.destination_id from public.rides r
      where r.car_id = p_new_car_id and r.status <> 'cancelled' and not r.draft_hold and not r.planning_conflict
        and r.series_id is distinct from p_series_id and r.starts_at < v_first
        and not public.ride_is_reservation(r.id)
      order by r.starts_at desc limit 1), v_home) <> v_home then
      raise exception 'series_car_unavailable' using errcode = 'MDR03', detail = public._series_blocked_detail('car_not_home', p_series_id, p_new_car_id, v_first, v_last, v_home);
    end if;

    perform set_config('app.audit_reason', 'move_series', true);
    update public.rides set car_id = p_new_car_id where series_id = p_series_id and status <> 'cancelled';

    foreach w in array v_weeks loop
      perform public.refresh_car_turnarounds(p_new_car_id, w);
      perform public.refresh_car_turnarounds(v_old_car, w);
      perform public.assert_car_chain(p_new_car_id, w);
      perform public.assert_car_chain(v_old_car, w);
    end loop;
  exception when others then
    if sqlstate = 'MDR03' then raise; end if;
    -- DB3-R: the שמירת זמן question (and its detail) reaches the app as it is
    if sqlerrm in ('ride_over_reservation', 'reservation_over_rides') then raise; end if;
    raise exception 'series_car_unavailable' using errcode = 'MDR03', detail = sqlerrm;
  end;

  return jsonb_build_object('series_id', p_series_id, 'car_id', p_new_car_id,
    'moved', (select count(*) from public.rides where series_id = p_series_id and status <> 'cancelled'));
end $$;





-- DB3-R: a ride over an empty שמירת זמן that was kept there does not block publishing
CREATE OR REPLACE FUNCTION "public"."publication_conflict_details"("p_department_id" "uuid", "p_week_start" "date", "p_days" "date"[]) RETURNS TABLE("ride_id" "uuid", "reason" "text", "other_ride_id" "uuid")
    LANGUAGE "plpgsql" STABLE SECURITY DEFINER
    SET "search_path" TO 'public', 'pg_temp'
    AS $$
declare r record; here uuid; res boolean; o uuid; nxt uuid; v_tight uuid;
begin
  for r in
    select * from public.rides where department_id=p_department_id and week_start=p_week_start and status<>'cancelled'
      and (starts_at at time zone 'Asia/Jerusalem')::date=any(p_days)
  loop
    res:=public.ride_is_reservation(r.id);
    ride_id:=r.id; other_ride_id:=null;
    if r.starts_at>=r.ends_at or (r.starts_at at time zone 'Asia/Jerusalem')::date<>(r.ends_at at time zone 'Asia/Jerusalem')::date
      or (r.ends_at at time zone 'Asia/Jerusalem')::time>'23:59'::time
      or (r.starts_at at time zone 'Asia/Jerusalem')::date not between p_week_start and p_week_start+6 then
      reason:='bad_window'; other_ride_id:=null; return next;
    end if;
    select other.id into o from public.rides other where other.id<>r.id and other.status<>'cancelled' and not other.draft_hold and not r.draft_hold and other.car_id=r.car_id
      and tstzrange(other.starts_at,other.ends_at,'[)') && tstzrange(r.starts_at,r.ends_at,'[)')
      -- DB3-R: an empty שמירת זמן kept under a ride is no overlap
      and not other.holds_time_only and not r.holds_time_only
      order by other.starts_at limit 1;
    if o is not null then reason:='car_overlap'; other_ride_id:=o; return next; end if;
    other_ride_id:=null;
    -- R20B1: the next ride on the car starts inside this ride's turnaround (the ride trigger refuses it on publish);
    -- consecutive days of one series need none, and an approved shorter turnaround is in blocked_until already.
    if o is null and not r.draft_hold then
      select nx.id into v_tight from public.rides nx
       where nx.id<>r.id and nx.car_id=r.car_id and nx.status<>'cancelled' and not nx.draft_hold and not nx.planning_conflict
         and not r.planning_conflict and nx.starts_at>=r.ends_at and nx.starts_at<r.blocked_until
         and not (r.series_id is not null and nx.series_id=r.series_id)
       order by nx.starts_at, nx.id limit 1;
      if v_tight is not null then reason:='turnaround'; other_ride_id:=v_tight; return next; other_ride_id:=null; end if;
    end if;
    if not exists(select 1 from public.cars c where c.id=r.car_id and c.department_id=p_department_id and c.status='active') then
      reason:='car_unavailable'; return next;
    end if;
    if not res then
      select prev.id, prev.destination_id into o, here from public.rides prev
        where prev.car_id=r.car_id and prev.status<>'cancelled' and (prev.starts_at,prev.id)<(r.starts_at,r.id)
          and not public.ride_is_reservation(prev.id)
        order by prev.starts_at desc,prev.id desc limit 1;
      if o is null then here:=public.car_base_location(r.car_id); end if;
      if r.origin_id is distinct from here then reason:='car_not_at_origin'; other_ride_id:=o; return next; end if;
      other_ride_id:=null;
      select nx.id into nxt from public.rides nx
        where nx.car_id=r.car_id and nx.week_start=p_week_start and nx.status<>'cancelled' and (nx.starts_at,nx.id)>(r.starts_at,r.id)
          and not public.ride_is_reservation(nx.id)
        order by nx.starts_at,nx.id limit 1;
      if nxt is not null and exists(select 1 from public.rides f where f.id=nxt and f.origin_id is distinct from r.destination_id) then
        reason:='next_ride_not_here'; other_ride_id:=nxt; return next; other_ride_id:=null;
      end if;
    end if;
    begin perform public.assert_ride_request_day(r.id);
    exception when raise_exception or check_violation then reason:='request_day'; return next; end;
    begin perform public.assert_ride_driver(r.id);
    exception when raise_exception or check_violation then reason:='driver'; return next; end;
    begin perform public.assert_ride_seats_fit(r.id);
    exception when raise_exception or check_violation then reason:='seats'; return next; end;
  end loop;
  -- pending provisional (planning) edits on a live ride block too; a cancelled ride's shadow is not a ride to show.
  return query select distinct c.ride_id, 'planning_edit'::text, null::uuid from public.ride_change_requests c
    join public.rides rr on rr.id=c.ride_id and rr.status<>'cancelled'
    where c.department_id=p_department_id and c.week_start=p_week_start and c.status='pending'
      and coalesce((to_jsonb(c)->>'is_planning')::boolean,false)
      and (c.starts_at at time zone 'Asia/Jerusalem')::date=any(p_days);
end;
$$;


-- DB3-R part 3 (owner 2026-12-04): a טיפול over booked rides asks first, naming the rides ("…הם יקבלו הודעה");
-- the confirmed call (x-confirm-overlap) goes ahead and the riders are told as before (flag_rides_in_maintenance).
-- Rides already inside the period before this change, and empty שמירות זמן, are not asked about.
create or replace function public._maintenance_over_rides(p_car uuid, p_start timestamptz, p_end timestamptz,
  p_old_start timestamptz default null, p_old_end timestamptz default null) returns void
    language plpgsql stable security definer
    set search_path to 'public', 'pg_temp'
    as $$
declare v jsonb;
begin
  if public.overlap_confirmed() then return; end if;
  select jsonb_agg(jsonb_build_object('ride_id', r.id, 'name', coalesce(p.full_name, ''), 'starts_at', r.starts_at, 'ends_at', r.ends_at)
           order by r.starts_at, r.id) into v
  from public.rides r left join public.profiles p on p.id = public._ride_owner_id(r.id)
  where r.car_id = p_car and r.status <> 'cancelled' and not r.draft_hold and not r.holds_time_only
    and tstzrange(r.starts_at, r.blocked_until, '[)') && tstzrange(p_start, p_end, '[)')
    and not (p_old_start is not null and tstzrange(r.starts_at, r.blocked_until, '[)') && tstzrange(p_old_start, p_old_end, '[)'));
  if v is not null then
    raise exception 'maintenance_over_rides' using errcode = 'P0001', detail = jsonb_build_object('kind', 'rides', 'rides', v)::text;
  end if;
end $$;
revoke all on function public._maintenance_over_rides(uuid, timestamptz, timestamptz, timestamptz, timestamptz) from public, anon, authenticated;

CREATE OR REPLACE FUNCTION "public"."create_car_maintenance"("p_car_id" "uuid", "p_starts_at" timestamp with time zone, "p_ends_at" timestamp with time zone, "p_reason" "text" DEFAULT NULL::"text") RETURNS "uuid"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public', 'pg_temp'
    AS $$
declare
  v_dept uuid; v_start timestamptz; v_end timestamptz; v_id uuid; v_ms timestamptz; v_me timestamptz;
  v_reason text;
begin
  select department_id into v_dept from public.cars where id = p_car_id;
  if v_dept is null then raise exception 'car_not_found' using errcode = 'P0001'; end if;
  if not public._can_edit_car_maintenance(p_car_id) then raise exception 'not_authorized' using errcode = 'P0001'; end if;
  if p_ends_at is null then raise exception 'invalid_maintenance_period' using errcode = 'P0001'; end if;
  v_start := public._maintenance_quarter_floor(coalesce(p_starts_at, now()));
  v_end := public._maintenance_quarter_ceil(p_ends_at);
  if v_end <= v_start then raise exception 'invalid_maintenance_period' using errcode = 'P0001'; end if;
  if v_end <= now() then raise exception 'maintenance_in_past' using errcode = 'P0001'; end if;
  v_reason := left(coalesce(nullif(btrim(p_reason), ''), 'SCHEDULED'), 200);
  -- DB3-R: booked rides in the period are asked about first (not for an unsafe car: it is taken out regardless)
  if v_reason <> 'UNSAFE_ISSUE' then
    perform public._maintenance_over_rides(p_car_id, v_start, v_end,
      (select min(b.starts_at) from public.car_maintenance_blocks b where b.car_id = p_car_id and tstzrange(b.starts_at, b.ends_at, '[)') && tstzrange(v_start, v_end, '[)')),
      (select max(b.ends_at) from public.car_maintenance_blocks b where b.car_id = p_car_id and tstzrange(b.starts_at, b.ends_at, '[)') && tstzrange(v_start, v_end, '[)')));
  end if;
  perform set_config('app.audit_reason', 'create_car_maintenance', true);

  -- A period overlapping an existing one of the same car joins it (one band per car, never stacked).
  select b.id into v_id from public.car_maintenance_blocks b
  where b.car_id = p_car_id and tstzrange(b.starts_at, b.ends_at, '[)') && tstzrange(v_start, v_end, '[)')
  order by b.starts_at, b.id limit 1;
  if v_id is not null then
    select least(min(b.starts_at), v_start), greatest(max(b.ends_at), v_end) into v_ms, v_me
    from public.car_maintenance_blocks b
    where b.car_id = p_car_id and tstzrange(b.starts_at, b.ends_at, '[)') && tstzrange(v_start, v_end, '[)');
    update public.car_maintenance_blocks set starts_at = v_ms, ends_at = v_me where id = v_id;
    delete from public.car_maintenance_blocks b
    where b.car_id = p_car_id and b.id <> v_id and tstzrange(b.starts_at, b.ends_at, '[)') && tstzrange(v_ms, v_me, '[)');
    return v_id;
  end if;

  insert into public.car_maintenance_blocks (car_id, department_id, starts_at, ends_at, reason, created_by)
  values (p_car_id, v_dept, v_start, v_end, v_reason, (select auth.uid()))
  returning id into v_id;
  return v_id;
end $$;

CREATE OR REPLACE FUNCTION "public"."update_car_maintenance"("p_block_id" "uuid", "p_starts_at" timestamp with time zone, "p_ends_at" timestamp with time zone) RETURNS "jsonb"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public', 'pg_temp'
    AS $$
declare
  v_old public.car_maintenance_blocks%rowtype; v_start timestamptz; v_end timestamptz; v_flagged int;
begin
  select * into v_old from public.car_maintenance_blocks where id = p_block_id for update;
  if v_old.id is null then raise exception 'maintenance_not_found' using errcode = 'P0001'; end if;
  if not public._can_edit_car_maintenance(v_old.car_id) then raise exception 'not_authorized' using errcode = 'P0001'; end if;
  if v_old.ends_at <= now() then raise exception 'maintenance_finished' using errcode = 'P0001'; end if;
  v_start := public._maintenance_quarter_floor(coalesce(p_starts_at, v_old.starts_at));
  v_end := public._maintenance_quarter_ceil(coalesce(p_ends_at, v_old.ends_at));
  if v_end <= v_start then raise exception 'invalid_maintenance_period' using errcode = 'P0001'; end if;
  if v_end <= now() then raise exception 'maintenance_in_past' using errcode = 'P0001'; end if;
  -- A period already running cannot be stretched back into the past.
  if v_start < v_old.starts_at and v_start < public._maintenance_quarter_floor(now()) then
    raise exception 'maintenance_in_past' using errcode = 'P0001';
  end if;
  if exists (select 1 from public.car_maintenance_blocks b
             where b.car_id = v_old.car_id and b.id <> v_old.id
               and tstzrange(b.starts_at, b.ends_at, '[)') && tstzrange(v_start, v_end, '[)')) then
    raise exception 'maintenance_overlap' using errcode = 'P0001';
  end if;
  -- DB3-R: rides the new hours newly cover are asked about first
  perform public._maintenance_over_rides(v_old.car_id, v_start, v_end, v_old.starts_at, v_old.ends_at);
  perform set_config('app.audit_reason', 'update_car_maintenance', true);
  update public.car_maintenance_blocks set starts_at = v_start, ends_at = v_end where id = p_block_id;
  select count(*) into v_flagged from public.rides r
  where r.car_id = v_old.car_id and r.status <> 'cancelled' and r.flag_reason = 'maintenance'
    and tstzrange(r.starts_at, r.blocked_until, '[)') && tstzrange(v_start, v_end, '[)');
  return jsonb_build_object('id', p_block_id, 'starts_at', v_start, 'ends_at', v_end, 'flagged_rides', v_flagged);
end $$;
