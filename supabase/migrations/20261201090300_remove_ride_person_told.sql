-- R24U3 (owner 2026-12-01): removing a person from a ride asks first and says who will be told. The names come from a
-- dry run of remove_ride_person itself (rolled back), so the rule of who hears it stays in one place: the notices it
-- would send now or hold for "send all" on the board. {names: [...]} (empty = nobody), or null when the removal would
-- be refused (the real call then shows why).
create or replace function public.remove_ride_person_told(p_ride_id uuid, p_expected_version integer, p_key text)
returns jsonb
language plpgsql security definer
set search_path = public, pg_temp
as $$
declare
  r public.rides%rowtype; v_ids uuid[]; v_ok boolean := false;
  v_notes uuid[]; v_held jsonb;
begin
  select * into r from public.rides where id = p_ride_id;
  if not found then return null; end if;
  -- what the week holds before (a notice merged into a new one is a new row; a held one may be updated in place)
  select coalesce(array_agg(n.id), '{}') into v_notes from public.notifications n
   where n.department_id = r.department_id and n.week_start = r.week_start;
  select coalesce(jsonb_object_agg(h.id, h.updated_at), '{}') into v_held from public.held_notices h
   where h.department_id = r.department_id and h.week_start = r.week_start;
  begin
    perform public.remove_ride_person(p_ride_id, p_expected_version, p_key);
    select array_agg(distinct x) into v_ids from (
      select n.recipient_id as x from public.notifications n
       where n.department_id = r.department_id and n.week_start = r.week_start and n.id <> all(v_notes)
      union
      select h.recipient_id from public.held_notices h
       where h.department_id = r.department_id and h.week_start = r.week_start
         and (v_held ->> h.id::text) is distinct from to_jsonb(h.updated_at) #>> '{}') s;
    v_ok := true;
    raise exception 'remove_ride_person_told_rollback' using errcode = 'P0001';
  exception when others then
    if sqlerrm <> 'remove_ride_person_told_rollback' then v_ok := false; end if;
  end;
  if not v_ok then return null; end if;
  return jsonb_build_object('names', coalesce((select jsonb_agg(p.full_name order by p.full_name) from public.profiles p where p.id = any(v_ids)), '[]'::jsonb));
end $$;
revoke all on function public.remove_ride_person_told(uuid, integer, text) from public;
grant execute on function public.remove_ride_person_told(uuid, integer, text) to authenticated;
