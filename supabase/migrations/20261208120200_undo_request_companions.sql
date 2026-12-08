-- REQ §13.195 gap found by the AI2 apply/undo eval (2026-12-08): taking a companion off a ride on the board deletes a
-- `request_companions` row, which was never audited — the board's undo (`undo_board_change`) silently left the person
-- off. The table is now audited and part of what an undo restores (keyed by request + person; its department is the
-- request's).
create trigger audit_row after insert or delete or update on public.request_companions
  for each row execute function public.audit_row();

create or replace function public._undo_tables() returns text[]
  language sql immutable set search_path = public, pg_temp as $$
  select array['rides', 'ride_requests', 'requests', 'ride_passengers', 'proposals', 'proposal_parties',
               'waitlist_groups', 'waitlist_group_members', 'freed_slot_offers', 'freed_slot_claims', 'weeks',
               'request_companions'];
$$;

create or replace function public._undo_row_where(p_table text) returns text
  language sql immutable set search_path = public, pg_temp as $_$
  select case p_table
    when 'ride_requests' then 'ride_id = ($1->>''ride_id'')::uuid and request_id = ($1->>''request_id'')::uuid and leg = ($1->>''leg'')::public.ride_leg'
    when 'weeks' then 'department_id = ($1->>''department_id'')::uuid and week_start = ($1->>''week_start'')::date'
    when 'request_companions' then 'request_id = ($1->>''request_id'')::uuid and profile_id = ($1->>''profile_id'')::uuid'
    else 'id = ($1->>''id'')::uuid' end;
$_$;

create or replace function public._undo_row_department(p_table text, p_row jsonb) returns uuid
  language sql stable security definer set search_path = public, pg_temp as $$
  select coalesce(
    nullif(p_row ->> 'department_id', '')::uuid,
    case p_table
      when 'ride_requests' then (select r.department_id from public.rides r where r.id = (p_row ->> 'ride_id')::uuid)
      when 'proposal_parties' then (select p.department_id from public.proposals p where p.id = (p_row ->> 'proposal_id')::uuid)
      when 'freed_slot_claims' then (select o.department_id from public.freed_slot_offers o where o.id = (p_row ->> 'offer_id')::uuid)
      when 'request_companions' then (select q.department_id from public.requests q where q.id = (p_row ->> 'request_id')::uuid)
    end);
$$;

-- An undo that puts a removed companion back restores the request as it was; it is not a new "you were added" — the
-- board's held removal nets out against it, so the companion hears nothing (REQ §13.195).
CREATE OR REPLACE FUNCTION "public"."on_request_companion_added"() RETURNS "trigger"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public', 'pg_temp'
    AS $$
declare
  q public.requests%rowtype;
  v_actor uuid;
  v_name text;
  v_at timestamptz;
begin
  if coalesce(current_setting('app.audit_reason', true), '') = 'undo_board_change' then
    return new;
  end if;
  select * into q from public.requests where id = new.request_id;
  if not found
     or q.status in ('withdrawn', 'cancelled')
     or q.plan_b_parent_id is not null
     or new.profile_id = q.requester_id
     or new.profile_id = coalesce(q.filed_by, q.requester_id) then
    return new;
  end if;
  v_actor := coalesce(q.filed_by, q.requester_id);
  select full_name into v_name from public.profiles where id = v_actor;
  v_at := coalesce(q.depart_at, q.return_at);
  perform public.enqueue_notification(
    new.profile_id, 'companion_added', q.department_id, q.week_start,
    jsonb_build_object(
      'name', coalesce(v_name, ''),
      'day', public.day_date_label(v_at),
      'depart', to_char(v_at at time zone 'Asia/Jerusalem', 'HH24:MI'),
      'return', coalesce(to_char(case when q.depart_at is not null then q.return_at end at time zone 'Asia/Jerusalem', 'HH24:MI'), '')),
    jsonb_build_object('request_id', q.id)
      || case when q.depart_at is not null and q.return_at is not null then '{}'::jsonb else jsonb_build_object('variant', 'no_return') end,
    'companion_added:' || coalesce(q.series_id, q.id)::text || ':' || new.profile_id::text);
  return new;
end;
$$;
