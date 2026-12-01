-- R24B5 (owner 2026-12-01): one person on a ride twice - named as a companion on someone's request and riding on their
-- own request too (QA: after an unmerge she still rode as the companion while her own request waited). The person's own
-- request leads: when it starts riding a ride on which they are a companion of another request over the same way, they
-- are taken off that request as a companion (the seat goes with them, as DP1-4), and its requester is told on a
-- published day (the existing companion_removed notice).
create or replace function public._own_request_leads_over_companion()
returns trigger
language plpgsql security definer
set search_path = public, pg_temp
as $$
declare
  v_person uuid; v_name text; v_actor uuid := (select auth.uid()); v_by text; r public.rides%rowtype; q record;
begin
  select requester_id into v_person from public.requests where id = new.request_id;
  if v_person is null then return null; end if;
  select * into r from public.rides where id = new.ride_id;
  if r.id is null or r.status = 'cancelled' then return null; end if;
  for q in
    select rr.request_id, x.requester_id
    from public.ride_requests rr
    join public.requests x on x.id = rr.request_id
    join public.request_companions c on c.request_id = rr.request_id and c.profile_id = v_person
    where rr.ride_id = new.ride_id and rr.request_id <> new.request_id
      and ((rr.covers_out and new.covers_out) or (rr.covers_return and new.covers_return))
  loop
    delete from public.request_companions where request_id = q.request_id and profile_id = v_person;
    update public.requests set adults = greatest(adults - 1, 1), updated_at = now() where id = q.request_id;
    if q.requester_id is distinct from v_actor and q.requester_id is distinct from v_person
       and public.is_day_public(r.department_id, r.week_start, (r.starts_at at time zone 'Asia/Jerusalem')::date) then
      select full_name into v_name from public.profiles where id = v_person;
      select full_name into v_by from public.profiles where id = coalesce(v_actor, v_person);
      perform public.enqueue_notification(q.requester_id, 'outcome_changed', r.department_id, r.week_start,
        jsonb_build_object('byName', coalesce(v_by, ''), 'names', coalesce(v_name, ''),
          'route', coalesce(public.route_label(r.department_id, r.origin_id, null, r.destination_id, null), '')),
        jsonb_build_object('variant', 'companion_removed', 'ride_id', r.id, 'request_id', q.request_id),
        format('own_request_leads:%s:%s:%s', r.id, q.request_id, v_person));
    end if;
  end loop;
  return null;
end $$;
revoke all on function public._own_request_leads_over_companion() from public;

create trigger ride_requests_own_request_leads
  after insert on public.ride_requests
  for each row execute function public._own_request_leads_over_companion();
