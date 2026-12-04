-- Down script for 20261204120000_reservation_holds_time_only.sql (REQ item 285, DB3-R).
-- Restores the car overlap constraint without the holds_time_only exception and every function the migration
-- rewrote, as they were before it (taken from supabase/schema-current.sql at the commit before). The column
-- rides.holds_time_only is kept (additive, unread by the old functions). An empty שמירת זמן kept under a ride would
-- break the old constraint, so it is cancelled first (cancel_reason 'RESERVATION_REMOVED', like a board removal).
begin;

drop trigger if exists rides_apply_reservation_answers on public.rides;
drop trigger if exists rides_a_holds_time_only on public.rides;
drop trigger if exists ride_requests_clear_holds_time_only on public.ride_requests;
drop trigger if exists ride_passengers_clear_holds_time_only on public.ride_passengers;

update public.rides h set status = 'cancelled', cancel_reason = 'RESERVATION_REMOVED'
where h.holds_time_only and h.status <> 'cancelled'
  and exists (select 1 from public.rides r where r.car_id = h.car_id and r.id <> h.id and r.status <> 'cancelled'
    and not r.planning_conflict and not r.draft_hold and not r.holds_time_only
    and tstzrange(r.starts_at, r.ends_at, '[)') && tstzrange(h.starts_at, h.ends_at, '[)'));

alter table public.rides drop constraint rides_no_overlap_per_car;
alter table public.rides add constraint rides_no_overlap_per_car exclude using gist
  (car_id with =, tstzrange(starts_at, ends_at, '[)') with &&)
  where (status <> 'cancelled'::public.ride_status and not planning_conflict and not draft_hold)
  deferrable;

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


ALTER FUNCTION "public"."create_car_maintenance"("p_car_id" "uuid", "p_starts_at" timestamp with time zone, "p_ends_at" timestamp with time zone, "p_reason" "text") OWNER TO "postgres";


CREATE TABLE IF NOT EXISTS "public"."departments" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL,
    "name" "text" NOT NULL,
    "slug" "text" NOT NULL,
    "is_active" boolean DEFAULT true NOT NULL,
    "home_destination_id" "uuid",
    "created_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    "updated_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    CONSTRAINT "departments_slug_format" CHECK (("slug" ~ '^[a-z0-9-]+$'::"text"))
);

ALTER TABLE ONLY "public"."departments" FORCE ROW LEVEL SECURITY;


ALTER TABLE "public"."departments" OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."create_department"("p_name" "text", "p_slug" "text", "p_source_department_id" "uuid" DEFAULT NULL::"uuid") RETURNS "public"."departments"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public', 'pg_temp'
    AS $$
declare d public.departments;
begin
  if not public.is_admin() then raise exception 'not_authorized' using errcode='P0001'; end if;
  insert into public.departments(name,slug) values(p_name,p_slug) returning * into d;
  if p_source_department_id is not null then perform public.initialize_department_catalogs(d.id,p_source_department_id); end if;
  select * into d from public.departments where id=d.id;
  return d;
end $$;


ALTER FUNCTION "public"."create_department"("p_name" "text", "p_slug" "text", "p_source_department_id" "uuid") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."create_policy_version"("p_policy_id" "uuid", "p_rules" "jsonb", "p_note" "text" DEFAULT NULL::"text", "p_settings" "jsonb" DEFAULT '{}'::"jsonb") RETURNS "uuid"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public', 'pg_temp'
    AS $$
declare v_version_id uuid;
begin
  if not exists (select 1 from public.policies p where p.id = p_policy_id and public.can_manage_operations(p.department_id)) then raise exception 'not_authorized' using errcode = 'P0001'; end if;
  perform set_config('app.audit_reason', 'create_policy_version', true);
  insert into public.policy_versions (policy_id, rules, note, settings, created_by)
  values (p_policy_id, p_rules, p_note, coalesce(p_settings, '{}'::jsonb), (select auth.uid()))
  returning id into v_version_id;
  update public.policies set current_version_id = v_version_id where id = p_policy_id;
  return v_version_id;
end;
$$;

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
    v_override:=public.prepare_manual_ride_window((p_ride->>'car_id')::uuid,v_week,(p_ride->>'starts_at')::timestamptz,(p_ride->>'ends_at')::timestamptz,v_id);
  elsif v_id is not null and coalesce(current_setting('app.short_turnaround',true),'')='allow' then
    -- REQ §13.190, two-sided since 2026-11-15 (owner, PR3): after "תיאמתם עם X…?" / "סיכמת עם X שנוסע/ת לפניך?" a
    -- member may end less than the turnaround before the car's next ride and start less than it after the ride
    -- before; each neighbour's driver (else first rider), when it is someone else, is told.
    perform public._notify_short_turnaround_before((p_ride->>'car_id')::uuid,(p_ride->>'starts_at')::timestamptz,v_id,(select auth.uid()));
    v_override:=public.prepare_manual_ride_window((p_ride->>'car_id')::uuid,v_week,(p_ride->>'starts_at')::timestamptz,(p_ride->>'ends_at')::timestamptz,v_id);
    perform public._notify_short_turnaround((p_ride->>'car_id')::uuid,(p_ride->>'ends_at')::timestamptz,v_id,(select auth.uid()));
  end if;
  if v_id is null then
    insert into public.rides(department_id,week_start,car_id,starts_at,ends_at,origin_id,destination_id,driver_id,status,is_pinned,pin_reason,created_by,notes,needs_driver,turnaround_override_minutes)
    values(v_dept,v_week,(p_ride->>'car_id')::uuid,(p_ride->>'starts_at')::timestamptz,(p_ride->>'ends_at')::timestamptz,
      (p_ride->>'origin_id')::uuid,(p_ride->>'destination_id')::uuid,nullif(p_ride->>'driver_id','')::uuid,
      case when public.is_week_public(v_dept,v_week) then 'confirmed'::public.ride_status else 'draft'::public.ride_status end,
      true,coalesce(p_ride->>'pin_reason','SADRAN_MANUAL'),(select auth.uid()),nullif(trim(p_ride->>'notes'),''),v_needs_driver,v_override) returning id into v_id;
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


ALTER FUNCTION "public"."edit_ride_before_planning"("p_ride" "jsonb", "p_expected_version" integer) OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."edit_ride_before_series"("p_ride" "jsonb", "p_expected_version" integer DEFAULT NULL::integer) RETURNS "uuid"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public', 'pg_temp'
    AS $$
declare existing public.rides%rowtype; v_id uuid:=nullif(p_ride->>'id','')::uuid;
  v_dept uuid:=(p_ride->>'department_id')::uuid; v_week date:=(p_ride->>'week_start')::date;
  v_car uuid:=(p_ride->>'car_id')::uuid; v_start timestamptz:=(p_ride->>'starts_at')::timestamptz;
  v_end timestamptz:=(p_ride->>'ends_at')::timestamptz; wants_planning boolean:=coalesce((p_ride->>'allow_conflict')::boolean,false);
  collision boolean; old_setting text:=coalesce(current_setting('app.coordinator_planning',true),''); result uuid; leg record;
begin
  if not public.is_approved() then raise exception 'not_authorized'; end if;
  if wants_planning and not public.can_manage_week(v_dept,v_week) then raise exception 'not_authorized'; end if;
  perform public.assert_same_day_window(v_start,v_end);
  if not(public.week_range(v_week) @> tstzrange(v_start,v_end,'[)')) then raise exception 'ride_outside_week'; end if;
  if v_id is not null then
    select * into existing from public.rides where id=v_id for update;
    if not found or existing.status='cancelled' then raise exception 'ride_not_found'; end if;
    if existing.department_id<>v_dept or existing.week_start<>v_week then raise exception 'not_authorized'; end if;
    if p_expected_version is null or existing.version<>p_expected_version then perform public.raise_stale_version(); end if;
  end if;
  perform pg_advisory_xact_lock(hashtextextended(v_car::text,0));
  select exists(select 1 from public.rides r where r.car_id=v_car and r.id is distinct from v_id and r.status<>'cancelled' and not r.draft_hold
    and tstzrange(r.starts_at,r.ends_at,'[)') && tstzrange(v_start,v_end,'[)')) into collision;
  if wants_planning and collision and existing.id is not null and existing.status<>'draft' then
    if exists(select 1 from public.weeks where department_id=v_dept and week_start=v_week and phase='archived') then raise exception 'week_archived'; end if;
    if not exists(select 1 from public.cars where id=v_car and department_id=v_dept and status='active'
      and (type='shared' or public.may_use_private_car(id, existing.driver_id, v_week))) then raise exception 'car_unavailable'; end if;
    if (v_start at time zone 'Asia/Jerusalem')::date<>(existing.starts_at at time zone 'Asia/Jerusalem')::date then raise exception 'ride_request_day_mismatch'; end if;
    if not public.is_quarter_hour(v_start) or not(public.is_quarter_hour(v_end) or public.is_same_day_end(v_end)) then raise exception 'invalid_ride_window'; end if;
    if not public.overlap_confirmed() and exists(select 1 from public.car_maintenance_blocks b where b.car_id=v_car
      and tstzrange(b.starts_at,b.ends_at,'[)') && tstzrange(v_start,v_end,'[)')) then
      raise exception 'ride_conflicts_with_maintenance' using detail = public._maintenance_conflict_detail(v_car, v_start, v_end); end if;
    -- Seat counts already include request owners. Add the volunteer only if not
    -- represented in this leg; never double count a driver/requester.
    for leg in select side,sum(q.adults)::int adults,sum(q.child_seats)::int children,sum(q.boosters)::int boosters,
      bool_or(q.requester_id=existing.driver_id) driver_included
      from public.ride_requests rr join public.requests q on q.id=rr.request_id
      cross join lateral(values('out'),('return')) legs(side)
      where rr.ride_id=v_id and ((side='out' and rr.covers_out) or (side='return' and rr.covers_return)) group by side loop
      if not public.car_fits(v_car,leg.adults+case when coalesce(leg.driver_included,false) then 0 else 1 end,leg.children,leg.boosters) then raise exception 'seat_config_violation'; end if;
    end loop;
    if exists(select 1 from public.ride_change_requests where ride_id=v_id and status='pending' and not is_planning) then raise exception 'ride_change_already_pending'; end if;
    update public.ride_change_requests set status='cancelled' where ride_id=v_id and status='pending' and is_planning;
    insert into public.ride_change_requests(department_id,week_start,requester_id,ride_id,car_id,starts_at,ends_at,expected_version,is_planning)
      values(v_dept,v_week,(select auth.uid()),v_id,v_car,v_start,v_end,existing.version,true);
    return v_id;
  end if;
  perform set_config('app.coordinator_planning',case when wants_planning then 'on' else '' end,true);
  result:=public.edit_ride_before_planning(p_ride,p_expected_version);
  perform set_config('app.coordinator_planning',old_setting,true);
  -- A successful placement resolves its saved private shadow, if any.
  update public.ride_change_requests set status='cancelled' where ride_id=result and status='pending' and is_planning;
  return result;
end $$;


ALTER FUNCTION "public"."edit_ride_before_series"("p_ride" "jsonb", "p_expected_version" integer) OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."edit_ride_over_reservation"("p_ride" "jsonb", "p_expected_version" integer, "p_reservation_id" "uuid", "p_reservation_version" integer, "p_trimmed" "jsonb" DEFAULT NULL::"jsonb") RETURNS "uuid"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public', 'pg_temp'
    AS $$
declare v_res public.rides%rowtype;
begin
  select * into v_res from public.rides where id = p_reservation_id for update;
  if not found or v_res.status = 'cancelled' then raise exception 'ride_not_found' using errcode = 'P0001'; end if;
  if not public.can_manage_week(v_res.department_id, v_res.week_start) then
    raise exception 'not_authorized' using errcode = 'P0001';
  end if;
  if not public.ride_is_reservation(v_res.id) or v_res.id = nullif(p_ride ->> 'id', '')::uuid
     or v_res.department_id is distinct from (p_ride ->> 'department_id')::uuid
     or v_res.week_start is distinct from (p_ride ->> 'week_start')::date then
    raise exception 'not_authorized' using errcode = 'P0001';
  end if;

  if p_trimmed is null then
    perform public.unassign_ride(v_res.id, p_reservation_version);
  else
    -- shortening only: same ride, same car, inside its old hours
    if (p_trimmed ->> 'id')::uuid is distinct from v_res.id
       or (p_trimmed ->> 'car_id')::uuid is distinct from v_res.car_id
       or (p_trimmed ->> 'starts_at')::timestamptz < v_res.starts_at
       or (p_trimmed ->> 'ends_at')::timestamptz > v_res.ends_at then
      raise exception 'invalid_ride_window' using errcode = 'P0001';
    end if;
    perform public.edit_ride(p_trimmed, p_reservation_version);
  end if;

  return public.edit_ride(p_ride || jsonb_build_object('allow_conflict', false), p_expected_version);
end $$;


ALTER FUNCTION "public"."edit_ride_over_reservation"("p_ride" "jsonb", "p_expected_version" integer, "p_reservation_id" "uuid", "p_reservation_version" integer, "p_trimmed" "jsonb") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."eligible_leg_driver"("p_request_id" "uuid") RETURNS "uuid"
    LANGUAGE "sql" STABLE SECURITY DEFINER
    SET "search_path" TO 'public', 'pg_temp'
    AS $$
  select coalesce(
    (select q.requester_id from public.requests q join public.profiles p on p.id = q.requester_id
     where q.id = p_request_id and not p.does_not_drive),
    (select rc.profile_id from public.request_companions rc join public.profiles p on p.id = rc.profile_id
     where rc.request_id = p_request_id and not p.does_not_drive
     order by rc.profile_id limit 1)
  );
$$;

CREATE OR REPLACE FUNCTION "public"."move_series"("p_series_id" "uuid", "p_new_car_id" "uuid", "p_expected_version" integer DEFAULT NULL::integer) RETURNS "jsonb"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public', 'pg_temp'
    AS $$
declare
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
    return public.place_series(p_series_id, p_new_car_id, true, 'SERIES_PLACED');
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
    raise exception 'series_car_unavailable' using errcode = 'MDR03', detail = sqlerrm;
  end;

  return jsonb_build_object('series_id', p_series_id, 'car_id', p_new_car_id,
    'moved', (select count(*) from public.rides where series_id = p_series_id and status <> 'cancelled'));
end $$;


ALTER FUNCTION "public"."move_series"("p_series_id" "uuid", "p_new_car_id" "uuid", "p_expected_version" integer) OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."my_car_tasks"() RETURNS TABLE("task_id" "uuid", "department_id" "uuid", "car_id" "uuid", "car_name" "text", "kind" "public"."car_task_kind", "note" "text", "requested_at" timestamp with time zone, "requested_by" "uuid", "requested_by_name" "text", "ride_id" "uuid", "ride_starts_at" timestamp with time zone, "ride_ends_at" timestamp with time zone, "window_starts_at" timestamp with time zone, "window_ends_at" timestamp with time zone)
    LANGUAGE "sql" STABLE SECURITY DEFINER
    SET "search_path" TO 'public', 'pg_temp'
    AS $$
  select * from public._car_tasks_for_profile((select auth.uid()), now())
  where public.is_approved();
$$;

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
    raise exception 'series_car_unavailable' using errcode = 'MDR03', detail = sqlerrm;
  end;

  return jsonb_build_object('series_id', p_series_id, 'car_id', p_car_id,
    'ride_ids', coalesce(to_jsonb(v_ride_ids), '[]'::jsonb),
    'weeks', coalesce(to_jsonb((select array_agg(distinct x order by x) from unnest(v_weeks) x)), '[]'::jsonb));
end $$;


ALTER FUNCTION "public"."place_series"("p_series_id" "uuid", "p_car_id" "uuid", "p_pin" boolean, "p_pin_reason" "text") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."place_series_on_car"("p_series_id" "uuid", "p_car_id" "uuid", "p_allow_small_trunk" boolean DEFAULT false) RETURNS "jsonb"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public', 'pg_temp'
    AS $$
declare
  v_dept uuid; v_week date; v_requester uuid;
begin
  select q.department_id, min(q.week_start), (array_agg(q.requester_id order by q.series_index))[1]
    into v_dept, v_week, v_requester
  from public.requests q
  where q.series_id = p_series_id
  group by q.department_id;
  if v_dept is null then raise exception 'request_not_found' using errcode = 'P0001'; end if;
  if not public.can_manage_week(v_dept, v_week) then raise exception 'not_authorized' using errcode = 'P0001'; end if;
  if not exists (select 1 from public.cars c where c.id = p_car_id and c.department_id = v_dept) then
    raise exception 'not_authorized' using errcode = 'P0001';
  end if;
  perform public.assert_private_car_owner_only(p_car_id, (select auth.uid()), v_requester);
  if exists (select 1 from public.ride_requests rr
             join public.rides r on r.id = rr.ride_id
             join public.requests q on q.id = rr.request_id
             where q.series_id = p_series_id and r.status <> 'cancelled') then
    raise exception 'series_edit_not_supported' using errcode = 'MDR02';
  end if;
  -- REQ §13.111 (a): place_series folds every failure into series_car_unavailable, so the large-trunk refusal is raised here.
  perform public._small_trunk_check(array(select q.id from public.requests q where q.series_id = p_series_id), p_car_id, p_allow_small_trunk);
  perform public._small_trunk_mode(p_allow_small_trunk);
  return public.place_series(p_series_id, p_car_id, true, 'SADRAN_MANUAL');
end $$;


ALTER FUNCTION "public"."place_series_on_car"("p_series_id" "uuid", "p_car_id" "uuid", "p_allow_small_trunk" boolean) OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."place_travel"("p_from" "uuid", "p_to" "uuid") RETURNS TABLE("distance_km" numeric, "travel_minutes" integer, "source" "text")
    LANGUAGE "plpgsql" STABLE SECURITY DEFINER
    SET "search_path" TO 'public', 'pg_temp'
    AS $$
declare
  v_from public.destinations;
  v_to public.destinations;
  v_route public.place_distances;
  v_home_from boolean;
  v_home_to boolean;
  v_km numeric;
begin
  if p_from = p_to then
    return query select 0::numeric, 0, 'same'::text;
    return;
  end if;

  select * into v_from from public.destinations where id = p_from;
  select * into v_to from public.destinations where id = p_to;
  if v_from.id is null or v_to.id is null then
    return query select null::numeric, null::int, null::text;
    return;
  end if;

  select * into v_route from public.place_distances pd
    where pd.department_id = v_from.department_id
      and ((pd.from_id = p_from and pd.to_id = p_to) or (pd.from_id = p_to and pd.to_id = p_from))
    limit 1;
  if v_route.id is not null then
    return query select v_route.distance_km, v_route.travel_minutes, 'route'::text;
    return;
  end if;

  v_home_from := exists(select 1 from public.departments d where d.id = v_from.department_id and d.home_destination_id = p_from);
  v_home_to := exists(select 1 from public.departments d where d.id = v_to.department_id and d.home_destination_id = p_to);
  if v_home_from and not v_home_to then
    return query select v_to.distance_km, v_to.travel_minutes, 'preset'::text;
    return;
  elsif v_home_to and not v_home_from then
    return query select v_from.distance_km, v_from.travel_minutes, 'preset'::text;
    return;
  end if;

  if v_from.lat is not null and v_from.lng is not null and v_to.lat is not null and v_to.lng is not null then
    v_km := (6371 * 2 * asin(sqrt(
        power(sin(radians(v_to.lat - v_from.lat) / 2), 2)
        + cos(radians(v_from.lat)) * cos(radians(v_to.lat)) * power(sin(radians(v_to.lng - v_from.lng) / 2), 2)
      ))) * 1.3;
    -- 60 km/h: minutes = km / 60 * 60, i.e. numerically equal to the (road-factored) km.
    return query select round(v_km, 1), round(v_km)::int, 'estimate'::text;
    return;
  end if;

  return query select null::numeric, null::int, null::text;
end;
$$;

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
    and exists(select 1 from public.rides r where r.car_id=p_car_id and r.id is distinct from p_ride_id and r.status<>'cancelled' and not r.draft_hold
      and tstzrange(r.starts_at,r.ends_at,'[)') && tstzrange(p_starts_at,p_ends_at,'[)')) then return 0; end if;
  return public.prepare_manual_ride_window_before_planning(p_car_id,p_week_start,p_starts_at,p_ends_at,p_ride_id);
end $$;


ALTER FUNCTION "public"."prepare_manual_ride_window"("p_car_id" "uuid", "p_week_start" "date", "p_starts_at" timestamp with time zone, "p_ends_at" timestamp with time zone, "p_ride_id" "uuid") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."prepare_manual_ride_window_before_planning"("p_car_id" "uuid", "p_week_start" "date", "p_starts_at" timestamp with time zone, "p_ends_at" timestamp with time zone, "p_ride_id" "uuid" DEFAULT NULL::"uuid") RETURNS smallint
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public', 'pg_temp'
    AS $$
declare required int; next_start timestamptz; result smallint; previous record;
begin
  perform pg_advisory_xact_lock(hashtextextended(p_car_id::text,0));
  if p_ends_at<=p_starts_at then raise exception 'invalid_ride_window'; end if;
  if exists(select 1 from public.rides where car_id=p_car_id and id is distinct from p_ride_id and status<>'cancelled' and not draft_hold
    and tstzrange(starts_at,ends_at,'[)') && tstzrange(p_starts_at,p_ends_at,'[)')) then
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


ALTER FUNCTION "public"."prepare_manual_ride_window_before_planning"("p_car_id" "uuid", "p_week_start" "date", "p_starts_at" timestamp with time zone, "p_ends_at" timestamp with time zone, "p_ride_id" "uuid") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."preview_day_car_swap"("p_department_id" "uuid", "p_week_start" "date", "p_day" "date", "p_car_a" "uuid", "p_car_b" "uuid", "p_from" time without time zone DEFAULT NULL::time without time zone, "p_until" time without time zone DEFAULT NULL::time without time zone) RETURNS "jsonb"
    LANGUAGE "plpgsql" STABLE SECURITY DEFINER
    SET "search_path" TO 'public', 'pg_temp'
    AS $$
declare
  v_actor uuid := (select auth.uid());
  v_day_ids uuid[];
  v_series_ids uuid[];
  v_whole_ids uuid[];
  v_closed uuid[] := '{}';
  v_blockers jsonb;
  v_notices jsonb := '[]'::jsonb;
  v_can_swap boolean;
  v_notify boolean := false;
  -- REQ §13.180: with a cutoff only the rides starting at or after it move; a ride the other car has too few seats for
  -- stays where it is (the dialog asks first) and a ride that would overlap one staying on the other car refuses.
  v_all_ids uuid[] := '{}'; v_skip uuid[] := '{}';
  v_fp_ids uuid[] := '{}';
begin
  v_blockers := public._day_car_swap_authorize(p_department_id, p_week_start, p_day, p_car_a, p_car_b, v_actor);

  if jsonb_array_length(v_blockers) = 0 then
    v_all_ids := public._day_car_swap_day_ride_ids(p_department_id, p_week_start, p_day, p_car_a, p_car_b);
    v_day_ids := public._day_car_swap_ride_ids_from(v_all_ids, p_from, p_until);
    -- REQ §13.186: the fingerprint covers the closed set of the cutoff's rides (same computation in swap_day_cars).
    v_fp_ids := v_all_ids || public._day_car_swap_close_set(p_department_id, p_day, v_day_ids, p_car_a, p_car_b);
    if p_from is not null or p_until is not null then
      v_skip := public._day_car_swap_seat_skips(v_day_ids, p_car_a, p_car_b);
      v_day_ids := array(select x from unnest(v_day_ids) x where x <> all (v_skip) order by x);
    end if;
    v_series_ids := public._day_car_swap_series_ids(v_day_ids);
    v_whole_ids := public._day_car_swap_expand_whole(v_day_ids);
    v_closed := public._day_car_swap_close_set(p_department_id, p_day, v_day_ids, p_car_a, p_car_b);
    v_blockers := v_blockers
      || public._day_car_swap_private_car_blockers(p_car_a, p_car_b, v_actor)
      || public._day_car_swap_physical_blockers(v_whole_ids, p_car_a, p_car_b)
      -- a problem only with a pulled-in ride refuses only the "whole" mode (like series_other_day_busy)
      || coalesce((select jsonb_agg(b || '{"whole_only": true}'::jsonb)
           from jsonb_array_elements(public._day_car_swap_physical_blockers(
             array(select x from unnest(v_closed) x where x <> all (v_whole_ids)), p_car_a, p_car_b)) b), '[]'::jsonb)
      || public._day_car_swap_closure_blockers(v_closed)
      || public._day_car_swap_series_day_blockers(v_closed, p_day, p_car_a, p_car_b)
      || public._day_car_swap_overlap_blockers(v_closed, p_car_a, p_car_b);
    if coalesce(array_length(v_day_ids, 1), 0) > 0 then
      v_notices := public._day_car_swap_notices(v_day_ids, p_car_a, p_car_b, p_day);
    end if;
    v_notify := public.is_day_public(p_department_id, p_week_start, p_day);
  else
    v_day_ids := '{}'; v_series_ids := '{}'; v_whole_ids := '{}';
  end if;

  -- REQ §13.111 (a): a luggage-only blocker is waivable, so the swap can still go ahead (with allow_small_trunk).
  -- REQ §13.92 (2026-10-16): a whole_only blocker refuses only the 'whole' series mode; 'day' mode stays available.
  v_can_swap := not exists (select 1 from jsonb_array_elements(v_blockers) b
    where not coalesce((b ->> 'waivable')::boolean, false) and not coalesce((b ->> 'whole_only')::boolean, false)
      and not coalesce((b ->> 'short_turnaround')::boolean, false));

  return jsonb_build_object(
    'fingerprint', public._day_car_swap_fingerprint(v_fp_ids),
    'rides', public._day_car_swap_rides_json(v_day_ids),
    -- REQ §13.180: rides after the cutoff that stay on their car (too few seats on the other one) - skipped only after "yes"
    'staying', public._day_car_swap_rides_json(v_skip),
    'series', public._day_car_swap_series_json(v_series_ids),
    -- REQ §13.186: rides the "whole" mode also moves (other days' rides of either car pulled in by the chain)
    -- R19B10: every ride moved on another day — chain rides and the other days' legs of the day's series
    'chain', public._day_car_swap_rides_json(array(select x from unnest(v_closed) x where x <> all (v_day_ids))),
    'chain_days', coalesce(array_length(public._day_car_swap_ride_days(v_closed), 1), 0),
    'chain_rides', coalesce(array_length(v_closed, 1), 0),
    'blockers', v_blockers,
    'notices', v_notices,
    'can_swap', v_can_swap,
    'whole_blocked', exists (select 1 from jsonb_array_elements(v_blockers) b where coalesce((b ->> 'whole_only')::boolean, false)),
    'needs_small_trunk', exists (select 1 from jsonb_array_elements(v_blockers) b where coalesce((b ->> 'waivable')::boolean, false)),
    -- REQ §13.186 (owner 2026-11-08): rides coming closer than the turnaround — asked, not refused
    'needs_short_turnaround', exists (select 1 from jsonb_array_elements(v_blockers) b where coalesce((b ->> 'short_turnaround')::boolean, false)),
    'notify', v_notify,
    -- R23M1: rides the swap leaves where the car is not standing - asked before swapping, never refused
    'chain_breaks', case when coalesce(array_length(v_day_ids, 1), 0) > 0
      then public._day_car_swap_chain_breaks(v_day_ids, p_car_a, p_car_b, p_day) else '[]'::jsonb end
  );
end $$;


ALTER FUNCTION "public"."preview_day_car_swap"("p_department_id" "uuid", "p_week_start" "date", "p_day" "date", "p_car_a" "uuid", "p_car_b" "uuid", "p_from" time without time zone, "p_until" time without time zone) OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."preview_send_all"("p_department_id" "uuid", "p_week_start" "date", "p_days" "date"[] DEFAULT NULL::"date"[]) RETURNS "jsonb"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public', 'pg_temp'
    AS $$
declare
  v_seen uuid[];
  v_out jsonb := '[]'::jsonb;
begin
  if not public.can_manage_week(p_department_id, p_week_start) then
    raise exception 'not_authorized' using errcode = 'P0001';
  end if;
  -- Notices this transaction wrote before the preview are not part of it (a SQL suite runs in one transaction).
  v_seen := array(select id from public.notifications where department_id = p_department_id and week_start = p_week_start
    and created_at = now());
  begin
    perform set_config('app.held_preview', 'on', true);
    perform public._send_draft_proposals(p_department_id, p_week_start, p_days, null);
    perform public._flush_held_notices(p_department_id, p_week_start, p_days, null);
    select coalesce(jsonb_agg(jsonb_build_object(
        'id', n.id, 'recipient_id', n.recipient_id, 'recipient_name', coalesce(pr.full_name, ''), 'event', n.event,
        'title', n.title_he, 'body', n.body_he,
        'keys', case when coalesce(n.data ->> 'held_keys', '') <> '' then to_jsonb(string_to_array(n.data ->> 'held_keys', ','))
                     when n.data ? 'proposal_id' then jsonb_build_array('proposal:' || (n.data ->> 'proposal_id'))
                     else '[]'::jsonb end)
      order by pr.full_name, n.recipient_id, n.title_he, n.id), '[]'::jsonb)
    into v_out
    from public.notifications n
    left join public.profiles pr on pr.id = n.recipient_id
    where n.department_id = p_department_id and n.week_start = p_week_start and n.created_at = now()
      and not (n.id = any(v_seen));
    -- SA3: each proposal the probe sent, as each party will read it on WhatsApp
    select v_out || coalesce(jsonb_agg(jsonb_build_object(
        'id', 'wa:' || x.proposal_id || ':' || x.profile_id, 'recipient_id', x.profile_id, 'recipient_name', coalesce(pr.full_name, ''),
        'event', 'whatsapp', 'title', '', 'body', x.body, 'keys', jsonb_build_array('proposal:' || x.proposal_id))
      order by pr.full_name, x.profile_id, x.proposal_id), '[]'::jsonb)
    into v_out
    from (
      select p.id as proposal_id, t.profile_id, t.body
      from public.proposals p
      cross join lateral public.proposal_party_texts(p.id) t
      where p.department_id = p_department_id and p.week_start = p_week_start and p.status = 'sent'
        and p.created_via = 'sadran' and p.updated_at = now() and coalesce(t.body, '') <> ''
    ) x
    left join public.profiles pr on pr.id = x.profile_id;
    raise exception 'send_all_preview' using errcode = 'PXPV1';
  exception when sqlstate 'PXPV1' then
    null;  -- everything the probe did is undone; v_out survives
  end;
  return v_out;
end $$;


ALTER FUNCTION "public"."preview_send_all"("p_department_id" "uuid", "p_week_start" "date", "p_days" "date"[]) OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."private_car_users"("p_department" "uuid", "p_week" "date" DEFAULT NULL::"date") RETURNS TABLE("car_id" "uuid", "person_id" "uuid")
    LANGUAGE "sql" STABLE SECURITY DEFINER
    SET "search_path" TO 'public', 'pg_temp'
    AS $$
  select c.id, dm.profile_id
  from public.cars c
  join public.department_members dm on dm.department_id = c.department_id and dm.removed_at is null
  where c.department_id = p_department and c.type = 'temporary' and c.use_scope <> 'owners'
    and public.member_of(p_department)
    and not public.is_car_owner(c.id, dm.profile_id)
    and public.may_use_private_car(c.id, dm.profile_id, p_week)
  order by c.id, dm.profile_id;
$$;

CREATE OR REPLACE FUNCTION "public"."prepare_manual_ride_window_before_planning"("p_car_id" "uuid", "p_week_start" "date", "p_starts_at" timestamp with time zone, "p_ends_at" timestamp with time zone, "p_ride_id" "uuid" DEFAULT NULL::"uuid") RETURNS smallint
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public', 'pg_temp'
    AS $$
declare required int; next_start timestamptz; result smallint; previous record;
begin
  perform pg_advisory_xact_lock(hashtextextended(p_car_id::text,0));
  if p_ends_at<=p_starts_at then raise exception 'invalid_ride_window'; end if;
  if exists(select 1 from public.rides where car_id=p_car_id and id is distinct from p_ride_id and status<>'cancelled' and not draft_hold
    and tstzrange(starts_at,ends_at,'[)') && tstzrange(p_starts_at,p_ends_at,'[)')) then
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


ALTER FUNCTION "public"."prepare_manual_ride_window_before_planning"("p_car_id" "uuid", "p_week_start" "date", "p_starts_at" timestamp with time zone, "p_ends_at" timestamp with time zone, "p_ride_id" "uuid") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."preview_day_car_swap"("p_department_id" "uuid", "p_week_start" "date", "p_day" "date", "p_car_a" "uuid", "p_car_b" "uuid", "p_from" time without time zone DEFAULT NULL::time without time zone, "p_until" time without time zone DEFAULT NULL::time without time zone) RETURNS "jsonb"
    LANGUAGE "plpgsql" STABLE SECURITY DEFINER
    SET "search_path" TO 'public', 'pg_temp'
    AS $$
declare
  v_actor uuid := (select auth.uid());
  v_day_ids uuid[];
  v_series_ids uuid[];
  v_whole_ids uuid[];
  v_closed uuid[] := '{}';
  v_blockers jsonb;
  v_notices jsonb := '[]'::jsonb;
  v_can_swap boolean;
  v_notify boolean := false;
  -- REQ §13.180: with a cutoff only the rides starting at or after it move; a ride the other car has too few seats for
  -- stays where it is (the dialog asks first) and a ride that would overlap one staying on the other car refuses.
  v_all_ids uuid[] := '{}'; v_skip uuid[] := '{}';
  v_fp_ids uuid[] := '{}';
begin
  v_blockers := public._day_car_swap_authorize(p_department_id, p_week_start, p_day, p_car_a, p_car_b, v_actor);

  if jsonb_array_length(v_blockers) = 0 then
    v_all_ids := public._day_car_swap_day_ride_ids(p_department_id, p_week_start, p_day, p_car_a, p_car_b);
    v_day_ids := public._day_car_swap_ride_ids_from(v_all_ids, p_from, p_until);
    -- REQ §13.186: the fingerprint covers the closed set of the cutoff's rides (same computation in swap_day_cars).
    v_fp_ids := v_all_ids || public._day_car_swap_close_set(p_department_id, p_day, v_day_ids, p_car_a, p_car_b);
    if p_from is not null or p_until is not null then
      v_skip := public._day_car_swap_seat_skips(v_day_ids, p_car_a, p_car_b);
      v_day_ids := array(select x from unnest(v_day_ids) x where x <> all (v_skip) order by x);
    end if;
    v_series_ids := public._day_car_swap_series_ids(v_day_ids);
    v_whole_ids := public._day_car_swap_expand_whole(v_day_ids);
    v_closed := public._day_car_swap_close_set(p_department_id, p_day, v_day_ids, p_car_a, p_car_b);
    v_blockers := v_blockers
      || public._day_car_swap_private_car_blockers(p_car_a, p_car_b, v_actor)
      || public._day_car_swap_physical_blockers(v_whole_ids, p_car_a, p_car_b)
      -- a problem only with a pulled-in ride refuses only the "whole" mode (like series_other_day_busy)
      || coalesce((select jsonb_agg(b || '{"whole_only": true}'::jsonb)
           from jsonb_array_elements(public._day_car_swap_physical_blockers(
             array(select x from unnest(v_closed) x where x <> all (v_whole_ids)), p_car_a, p_car_b)) b), '[]'::jsonb)
      || public._day_car_swap_closure_blockers(v_closed)
      || public._day_car_swap_series_day_blockers(v_closed, p_day, p_car_a, p_car_b)
      || public._day_car_swap_overlap_blockers(v_closed, p_car_a, p_car_b);
    if coalesce(array_length(v_day_ids, 1), 0) > 0 then
      v_notices := public._day_car_swap_notices(v_day_ids, p_car_a, p_car_b, p_day);
    end if;
    v_notify := public.is_day_public(p_department_id, p_week_start, p_day);
  else
    v_day_ids := '{}'; v_series_ids := '{}'; v_whole_ids := '{}';
  end if;

  -- REQ §13.111 (a): a luggage-only blocker is waivable, so the swap can still go ahead (with allow_small_trunk).
  -- REQ §13.92 (2026-10-16): a whole_only blocker refuses only the 'whole' series mode; 'day' mode stays available.
  v_can_swap := not exists (select 1 from jsonb_array_elements(v_blockers) b
    where not coalesce((b ->> 'waivable')::boolean, false) and not coalesce((b ->> 'whole_only')::boolean, false)
      and not coalesce((b ->> 'short_turnaround')::boolean, false));

  return jsonb_build_object(
    'fingerprint', public._day_car_swap_fingerprint(v_fp_ids),
    'rides', public._day_car_swap_rides_json(v_day_ids),
    -- REQ §13.180: rides after the cutoff that stay on their car (too few seats on the other one) - skipped only after "yes"
    'staying', public._day_car_swap_rides_json(v_skip),
    'series', public._day_car_swap_series_json(v_series_ids),
    -- REQ §13.186: rides the "whole" mode also moves (other days' rides of either car pulled in by the chain)
    -- R19B10: every ride moved on another day — chain rides and the other days' legs of the day's series
    'chain', public._day_car_swap_rides_json(array(select x from unnest(v_closed) x where x <> all (v_day_ids))),
    'chain_days', coalesce(array_length(public._day_car_swap_ride_days(v_closed), 1), 0),
    'chain_rides', coalesce(array_length(v_closed, 1), 0),
    'blockers', v_blockers,
    'notices', v_notices,
    'can_swap', v_can_swap,
    'whole_blocked', exists (select 1 from jsonb_array_elements(v_blockers) b where coalesce((b ->> 'whole_only')::boolean, false)),
    'needs_small_trunk', exists (select 1 from jsonb_array_elements(v_blockers) b where coalesce((b ->> 'waivable')::boolean, false)),
    -- REQ §13.186 (owner 2026-11-08): rides coming closer than the turnaround — asked, not refused
    'needs_short_turnaround', exists (select 1 from jsonb_array_elements(v_blockers) b where coalesce((b ->> 'short_turnaround')::boolean, false)),
    'notify', v_notify,
    -- R23M1: rides the swap leaves where the car is not standing - asked before swapping, never refused
    'chain_breaks', case when coalesce(array_length(v_day_ids, 1), 0) > 0
      then public._day_car_swap_chain_breaks(v_day_ids, p_car_a, p_car_b, p_day) else '[]'::jsonb end
  );
end $$;


ALTER FUNCTION "public"."preview_day_car_swap"("p_department_id" "uuid", "p_week_start" "date", "p_day" "date", "p_car_a" "uuid", "p_car_b" "uuid", "p_from" time without time zone, "p_until" time without time zone) OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."preview_send_all"("p_department_id" "uuid", "p_week_start" "date", "p_days" "date"[] DEFAULT NULL::"date"[]) RETURNS "jsonb"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public', 'pg_temp'
    AS $$
declare
  v_seen uuid[];
  v_out jsonb := '[]'::jsonb;
begin
  if not public.can_manage_week(p_department_id, p_week_start) then
    raise exception 'not_authorized' using errcode = 'P0001';
  end if;
  -- Notices this transaction wrote before the preview are not part of it (a SQL suite runs in one transaction).
  v_seen := array(select id from public.notifications where department_id = p_department_id and week_start = p_week_start
    and created_at = now());
  begin
    perform set_config('app.held_preview', 'on', true);
    perform public._send_draft_proposals(p_department_id, p_week_start, p_days, null);
    perform public._flush_held_notices(p_department_id, p_week_start, p_days, null);
    select coalesce(jsonb_agg(jsonb_build_object(
        'id', n.id, 'recipient_id', n.recipient_id, 'recipient_name', coalesce(pr.full_name, ''), 'event', n.event,
        'title', n.title_he, 'body', n.body_he,
        'keys', case when coalesce(n.data ->> 'held_keys', '') <> '' then to_jsonb(string_to_array(n.data ->> 'held_keys', ','))
                     when n.data ? 'proposal_id' then jsonb_build_array('proposal:' || (n.data ->> 'proposal_id'))
                     else '[]'::jsonb end)
      order by pr.full_name, n.recipient_id, n.title_he, n.id), '[]'::jsonb)
    into v_out
    from public.notifications n
    left join public.profiles pr on pr.id = n.recipient_id
    where n.department_id = p_department_id and n.week_start = p_week_start and n.created_at = now()
      and not (n.id = any(v_seen));
    -- SA3: each proposal the probe sent, as each party will read it on WhatsApp
    select v_out || coalesce(jsonb_agg(jsonb_build_object(
        'id', 'wa:' || x.proposal_id || ':' || x.profile_id, 'recipient_id', x.profile_id, 'recipient_name', coalesce(pr.full_name, ''),
        'event', 'whatsapp', 'title', '', 'body', x.body, 'keys', jsonb_build_array('proposal:' || x.proposal_id))
      order by pr.full_name, x.profile_id, x.proposal_id), '[]'::jsonb)
    into v_out
    from (
      select p.id as proposal_id, t.profile_id, t.body
      from public.proposals p
      cross join lateral public.proposal_party_texts(p.id) t
      where p.department_id = p_department_id and p.week_start = p_week_start and p.status = 'sent'
        and p.created_via = 'sadran' and p.updated_at = now() and coalesce(t.body, '') <> ''
    ) x
    left join public.profiles pr on pr.id = x.profile_id;
    raise exception 'send_all_preview' using errcode = 'PXPV1';
  exception when sqlstate 'PXPV1' then
    null;  -- everything the probe did is undone; v_out survives
  end;
  return v_out;
end $$;


ALTER FUNCTION "public"."preview_send_all"("p_department_id" "uuid", "p_week_start" "date", "p_days" "date"[]) OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."private_car_users"("p_department" "uuid", "p_week" "date" DEFAULT NULL::"date") RETURNS TABLE("car_id" "uuid", "person_id" "uuid")
    LANGUAGE "sql" STABLE SECURITY DEFINER
    SET "search_path" TO 'public', 'pg_temp'
    AS $$
  select c.id, dm.profile_id
  from public.cars c
  join public.department_members dm on dm.department_id = c.department_id and dm.removed_at is null
  where c.department_id = p_department and c.type = 'temporary' and c.use_scope <> 'owners'
    and public.member_of(p_department)
    and not public.is_car_owner(c.id, dm.profile_id)
    and public.may_use_private_car(c.id, dm.profile_id, p_week)
  order by c.id, dm.profile_id;
$$;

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
      and tstzrange(other.starts_at,other.ends_at,'[)') && tstzrange(r.starts_at,r.ends_at,'[)') order by other.starts_at limit 1;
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

CREATE OR REPLACE FUNCTION "public"."rides_before_write"() RETURNS "trigger"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public', 'pg_temp'
    AS $$
declare required int; collision boolean; planning boolean; same_window boolean:=false; v_mine uuid[];
begin
  perform pg_advisory_xact_lock(hashtextextended(new.car_id::text,0));
  required:=coalesce(public.required_turnaround_minutes(new.department_id,new.week_start),30);
  planning:=coalesce(current_setting('app.coordinator_planning',true),'')='on'
    and public.can_manage_week(new.department_id,new.week_start);
  if tg_op='UPDATE' then same_window:=new.car_id=old.car_id and new.starts_at=old.starts_at and new.ends_at=old.ends_at and new.status=old.status; end if;
  -- REQ §13.161 (b): the requests on this ride; their own open proposals never block it.
  if tg_op='UPDATE' then select coalesce(array_agg(request_id),'{}') into v_mine from public.ride_requests where ride_id=new.id; end if;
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
    if not new.planning_conflict and coalesce(current_setting('app.day_car_swap',true),'')<>'on' and exists(select 1 from public.rides r where r.car_id=new.car_id and r.id<>new.id and r.status<>'cancelled'
      and not r.draft_hold
      and (not same_window or not r.planning_conflict)
      -- REQ §13.77: consecutive legs of one multi-day series need no turnaround buffer.
      and not (new.series_id is not null and r.series_id = new.series_id)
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


ALTER FUNCTION "public"."rides_before_write"() OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."rides_car_same_department"() RETURNS "trigger"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public', 'pg_temp'
    AS $$
begin
  if not exists (select 1 from public.cars c where c.id = new.car_id and c.department_id = new.department_id) then
    raise exception 'ride_car_department_mismatch' using errcode = 'P0001';
  end if;
  return new;
end;
$$;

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
  perform set_config('app.audit_reason', 'update_car_maintenance', true);
  update public.car_maintenance_blocks set starts_at = v_start, ends_at = v_end where id = p_block_id;
  select count(*) into v_flagged from public.rides r
  where r.car_id = v_old.car_id and r.status <> 'cancelled' and r.flag_reason = 'maintenance'
    and tstzrange(r.starts_at, r.blocked_until, '[)') && tstzrange(v_start, v_end, '[)');
  return jsonb_build_object('id', p_block_id, 'starts_at', v_start, 'ends_at', v_end, 'flagged_rides', v_flagged);
end $$;


ALTER FUNCTION "public"."update_car_maintenance"("p_block_id" "uuid", "p_starts_at" timestamp with time zone, "p_ends_at" timestamp with time zone) OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."update_ride_public_notes"("p_ride_id" "uuid", "p_expected_version" integer, "p_notes" "text") RETURNS "void"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public', 'pg_temp'
    AS $$
declare
  ride_row public.rides%rowtype;
  week_phase public.week_phase;
  clean_notes text := nullif(btrim(p_notes), '');
begin
  if not public.is_approved() then raise exception 'not_authorized'; end if;
  select * into ride_row from public.rides where id = p_ride_id for update;
  if not found or ride_row.status = 'cancelled' then raise exception 'ride_not_found'; end if;

  if not public.can_manage_week(ride_row.department_id, ride_row.week_start) then
    if not public.member_of(ride_row.department_id)
      or not public.is_week_public(ride_row.department_id, ride_row.week_start)
      or not (
        ride_row.driver_id is not distinct from (select auth.uid())
        -- REQ §13.127: anyone related to the ride (who filed it, a passenger, the private car's owner).
        or public.ride_related(ride_row.id, (select auth.uid()))
        or exists (
          select 1 from public.ride_requests rr
          join public.requests q on q.id = rr.request_id
          where rr.ride_id = ride_row.id and q.requester_id = (select auth.uid())
        )
      )
    then raise exception 'not_authorized'; end if;
  end if;

  select phase into week_phase from public.weeks
  where department_id = ride_row.department_id and week_start = ride_row.week_start
  for share;
  if week_phase = 'archived' then raise exception 'week_archived'; end if;
  -- REQ §13.128 (a): until the end of the ride's day.
  if (ride_row.starts_at at time zone 'Asia/Jerusalem')::date < (now() at time zone 'Asia/Jerusalem')::date then raise exception 'ride_in_past'; end if;
  if p_expected_version is null or ride_row.version <> p_expected_version then
    perform public.raise_stale_version();
  end if;
  if char_length(clean_notes) > 1000
    or (clean_notes is null and ride_row.driver_id is null and not ride_row.needs_driver)
  then raise exception 'invalid_ride_description'; end if;

  -- Existing version, updated_at and audit triggers remain authoritative. No ride
  -- scheduling/status/driver fields, linked requests or consent rows are changed.
  if ride_row.notes is distinct from clean_notes then
    perform set_config('app.audit_reason', 'update_ride_public_notes', true);
    update public.rides set notes = clean_notes where id = ride_row.id;
  end if;
end;
$$;

drop function if exists public.rides_apply_reservation_answers();
drop function if exists public._apply_reservation_answer(uuid, text, uuid, timestamptz, timestamptz);
drop function if exists public._reservation_question(uuid, timestamptz, timestamptz);
drop function if exists public._reservation_answers();
drop function if exists public._maintenance_over_rides(uuid, timestamptz, timestamptz, timestamptz, timestamptz);
drop function if exists public.rides_a_holds_time_only();
drop function if exists public._clear_holds_time_only();
delete from public.notification_templates where event = 'outcome_changed' and variant in ('reservation_removed', 'reservation_shortened');

commit;
