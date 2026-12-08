-- Redo of an undone plan was refused (`not_authorized`, owner 2026-12-08): the undo deletes a proposal together with
-- its parties, and on redo a party row's department was looked up through a proposal that no longer exists. A child
-- row whose parent is gone takes the department from the parent's own last audit row (the same transaction's delete
-- holds it in `before`). Same for ride_requests of a deleted ride, claims of a deleted offer, companions of a deleted
-- request.
CREATE OR REPLACE FUNCTION "public"."_undo_row_department"("p_table" "text", "p_row" "jsonb") RETURNS "uuid"
    LANGUAGE "sql" STABLE SECURITY DEFINER
    SET "search_path" TO 'public', 'pg_temp'
    AS $$
  with parent as (
    select case p_table
             when 'ride_requests' then 'rides'
             when 'proposal_parties' then 'proposals'
             when 'freed_slot_claims' then 'freed_slot_offers'
             when 'request_companions' then 'requests'
           end as tbl,
           case p_table
             when 'ride_requests' then p_row ->> 'ride_id'
             when 'proposal_parties' then p_row ->> 'proposal_id'
             when 'freed_slot_claims' then p_row ->> 'offer_id'
             when 'request_companions' then p_row ->> 'request_id'
           end as id
  )
  select coalesce(
    nullif(p_row ->> 'department_id', '')::uuid,
    case p_table
      when 'ride_requests' then (select r.department_id from public.rides r where r.id = (p_row ->> 'ride_id')::uuid)
      when 'proposal_parties' then (select p.department_id from public.proposals p where p.id = (p_row ->> 'proposal_id')::uuid)
      when 'freed_slot_claims' then (select o.department_id from public.freed_slot_offers o where o.id = (p_row ->> 'offer_id')::uuid)
      when 'request_companions' then (select q.department_id from public.requests q where q.id = (p_row ->> 'request_id')::uuid)
    end,
    (select nullif(coalesce(a.after, a.before) ->> 'department_id', '')::uuid
       from parent, public.audit_log a
      where parent.tbl is not null and a.table_name = parent.tbl and a.row_id = parent.id
      order by a.id desc limit 1));
$$;
