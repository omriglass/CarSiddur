-- SB5 (owner 2026-11-28): moving a ride onto a "שמירת זמן" asks what to do with the reservation (remove / shorten /
-- nothing) instead of saving a pending change. The answer and the move are one transaction (and one board undo).
create or replace function public.edit_ride_over_reservation(
  p_ride jsonb,
  p_expected_version integer,
  p_reservation_id uuid,
  p_reservation_version integer,
  p_trimmed jsonb default null
) returns uuid
language plpgsql security definer set search_path = public, pg_temp
as $$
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

revoke all on function public.edit_ride_over_reservation(jsonb, integer, uuid, integer, jsonb) from public, anon;
grant execute on function public.edit_ride_over_reservation(jsonb, integer, uuid, integer, jsonb) to authenticated;
