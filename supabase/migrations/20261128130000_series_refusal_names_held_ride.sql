-- DB3 (owner 2026-11-28): a multi-day refusal caused by a ride a sent proposal still holds says so.
CREATE OR REPLACE FUNCTION "public"."_series_blocked_detail"("p_reason" "text", "p_series_id" "uuid", "p_car_id" "uuid", "p_from" timestamp with time zone, "p_to" timestamp with time zone, "p_origin" "uuid") RETURNS "text"
    LANGUAGE "plpgsql" STABLE SECURITY DEFINER
    SET "search_path" TO 'public', 'pg_temp'
    AS $$
declare r public.rides%rowtype; m public.car_maintenance_blocks%rowtype; v_kind text;
begin
  if p_reason = 'ride_conflicts_with_maintenance' then
    select b.* into m from public.car_maintenance_blocks b
    where b.car_id = p_car_id and tstzrange(b.starts_at, b.ends_at, '[)') && tstzrange(p_from, p_to, '[)')
    order by b.starts_at, b.id limit 1;
    if m.id is null then return p_reason; end if;
    return jsonb_build_object('kind', 'maintenance', 'starts_at', m.starts_at, 'ends_at', m.ends_at)::text;
  end if;
  if p_reason = 'car_busy' then
    select x.* into r from public.rides x
    where x.car_id = p_car_id and x.status <> 'cancelled' and not x.draft_hold and not x.planning_conflict
      and x.series_id is distinct from p_series_id
      and tstzrange(x.starts_at, x.blocked_until, '[)') && tstzrange(p_from, p_to, '[)')
    order by x.starts_at, x.id limit 1;
    v_kind := 'ride';
    -- a ride a sent proposal would move still holds the car until the answer
    if r.id is not null and exists (
      select 1 from public.proposals p
      where p.status in ('sent', 'accepted')
        and ((p.type = 'merge' and p.ride_id is distinct from r.id
              and exists (select 1 from public.ride_requests x where x.ride_id = r.id and x.request_id = p.request_id)
              and not exists (select 1 from public.ride_requests x where x.ride_id = r.id and x.request_id <> p.request_id))
          or (p.type in ('shift', 'origin') and p.ride_id = r.id))
    ) then v_kind := 'held'; end if;
  else
    -- car_not_home: the last ride before the series, the one that leaves the car elsewhere (p_from = the series' start)
    select x.* into r from public.rides x
    where x.car_id = p_car_id and x.status <> 'cancelled' and not x.draft_hold and not x.planning_conflict
      and x.series_id is distinct from p_series_id and x.starts_at < p_from and not public.ride_is_reservation(x.id)
    order by x.starts_at desc, x.id limit 1;
    v_kind := 'away';
  end if;
  if r.id is null then return p_reason; end if;
  return jsonb_build_object('kind', v_kind, 'starts_at', r.starts_at, 'ends_at', r.ends_at,
    'name', (select p.full_name from public.profiles p where p.id = public._ride_owner_id(r.id)),
    'place', (select d.name from public.destinations d where d.id = r.destination_id))::text;
end $$;
