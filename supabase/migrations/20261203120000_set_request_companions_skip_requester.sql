-- R25B1 e (owner 2026-12-03, production 3.12): "it simply shouldn't be an issue" - the person a request is for, named
-- again among the people riding with them, is skipped instead of failing the call (companion_cannot_be_requester).
-- The trigger request_companions_not_requester stays as the safety net for every other path.
create or replace function public.set_request_companions(p_request_id uuid, p_profile_ids uuid[])
returns void
language plpgsql security definer
set search_path = public, pg_temp
as $$
declare q public.requests%rowtype; v_ids uuid[];
begin
  select * into q from public.requests where id = p_request_id for update;
  if not found then raise exception 'request_not_found' using errcode = 'P0001'; end if;
  -- REQ §13.127: everyone related to the request may change who rides in it.
  if q.requester_id <> (select auth.uid()) and not public.request_related(q.id, (select auth.uid()))
     and not public.can_manage_week(q.department_id, q.week_start) then
    raise exception 'not_authorized' using errcode = 'P0001';
  end if;
  if q.status in ('withdrawn', 'cancelled') then
    raise exception 'request_not_editable' using errcode = 'P0001';
  end if;
  v_ids := array(select distinct u.id from unnest(coalesce(p_profile_ids, '{}'::uuid[])) as u(id)
                 where u.id is not null and u.id is distinct from q.requester_id);
  perform set_config('app.audit_reason', 'set_request_companions', true);
  delete from public.request_companions
  where request_id = p_request_id and not (profile_id = any(v_ids));
  insert into public.request_companions (request_id, profile_id)
  select p_request_id, u.profile_id
  from unnest(v_ids) as u(profile_id)
  on conflict (request_id, profile_id) do nothing;
end $$;
revoke all on function public.set_request_companions(uuid, uuid[]) from public, anon;
grant execute on function public.set_request_companions(uuid, uuid[]) to authenticated;
