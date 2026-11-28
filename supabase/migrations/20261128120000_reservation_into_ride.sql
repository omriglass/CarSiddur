-- SB7 (REQ item 269): a "שמירת זמן" dragged onto a ride - its named people become that ride's passengers and the
-- reservation is removed, in one transaction (one board undo). The ride keeps its hours.
create or replace function public.reservation_into_ride(
  p_reservation_id uuid, p_reservation_version int, p_ride_id uuid, p_ride_version int, p_allow_busy boolean default false
) returns void language plpgsql security definer set search_path = public, pg_temp as $$
declare
  v_res public.rides%rowtype;
  v_ride public.rides%rowtype;
  v_people jsonb;
begin
  select * into v_res from public.rides where id = p_reservation_id for update;
  if not found or v_res.status = 'cancelled' then raise exception 'ride_not_found' using errcode = 'P0001'; end if;
  if not public.can_manage_week(v_res.department_id, v_res.week_start) then
    raise exception 'not_authorized' using errcode = 'P0001';
  end if;
  select * into v_ride from public.rides where id = p_ride_id for update;
  if not found or v_ride.status = 'cancelled' then raise exception 'ride_not_found' using errcode = 'P0001'; end if;
  if v_ride.id = v_res.id or not public.ride_is_reservation(v_res.id) or public.ride_is_reservation(v_ride.id)
     or v_ride.department_id is distinct from v_res.department_id or v_ride.week_start is distinct from v_res.week_start then
    raise exception 'not_authorized' using errcode = 'P0001';
  end if;
  if p_ride_version is null or v_ride.version <> p_ride_version then perform public.raise_stale_version(); end if;

  -- the driver first, then the named people
  select coalesce(jsonb_agg(x.item order by x.ord, x.id), '[]'::jsonb) into v_people
  from (
    select 0 as ord, p.id, jsonb_build_object('person_id', p.id, 'display_name', p.full_name, 'seat_kind', 'adult') as item
    from public.profiles p where p.id = v_res.driver_id
    union all
    select 1, rp.id, jsonb_build_object('person_id', rp.person_id, 'child_id', rp.child_id,
      'display_name', rp.display_name, 'seat_kind', rp.seat_kind)
    from public.ride_passengers rp
    where rp.ride_id = v_res.id and rp.person_id is distinct from v_res.driver_id
  ) x;
  if jsonb_array_length(v_people) = 0 then raise exception 'invalid_ride_passenger' using errcode = 'P0001'; end if;

  -- they move, they are not cancelled: taken off first so removing the reservation tells them nothing
  delete from public.ride_passengers where ride_id = v_res.id;
  perform public.unassign_ride(v_res.id, p_reservation_version);
  select * into v_ride from public.rides where id = p_ride_id;
  perform public.add_ride_passengers(p_ride_id, v_ride.version, v_people, p_allow_busy);
end $$;

revoke all on function public.reservation_into_ride(uuid, int, uuid, int, boolean) from public;
grant execute on function public.reservation_into_ride(uuid, int, uuid, int, boolean) to authenticated, service_role;
