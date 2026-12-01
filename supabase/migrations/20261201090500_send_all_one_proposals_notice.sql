-- R24M1 (owner 2026-12-01, wording approved): "send all" gives each person ONE notice for all the proposals it sends
-- them - "N הצעות מחכות לתשובה שלך", one line per proposal (its own title · its day), each line its own answer link
-- (data.items[].url = that proposal's /p/<token>). One proposal keeps its own notice exactly as before. The single
-- notices are replaced inside the same transaction, before any push is sent. Full definition of _send_draft_proposals.

insert into public.notification_templates (event, channel, variant, title, body)
select 'proposal_received'::public.notification_event, c::public.notification_channel, 'many', '{{count}} הצעות מחכות לתשובה שלך', '{{lines}}'
from unnest(array['push', 'inbox']) c
on conflict do nothing;

create or replace function public._send_draft_proposals(p_department_id uuid, p_week_start date, p_days date[], p_skip uuid[])
returns jsonb
language plpgsql security definer
set search_path = public, pg_temp
as $$
declare
  v_p record;
  v_prev public.proposals%rowtype;
  v_res jsonb;
  v_out jsonb := '[]'::jsonb;
  v_before uuid[];
  v_r record;
begin
  -- PF1 B3: the whole batch under the week's board lock, so a second "send all" finds what the first left.
  perform public._board_week_lock(p_department_id, p_week_start);
  -- R24M1: the proposal notices this batch adds are the ones not here yet
  select coalesce(array_agg(n.id), '{}') into v_before from public.notifications n
   where n.department_id = p_department_id and n.week_start = p_week_start and n.event = 'proposal_received';
  for v_p in
    select p.id, p.request_id, (coalesce(q.depart_at, q.return_at) at time zone 'Asia/Jerusalem')::date as day
    from public.proposals p
    join public.requests q on q.id = p.request_id
    where p.department_id = p_department_id and p.week_start = p_week_start
      and p.status = 'draft' and p.created_via = 'sadran'
    order by p.created_at, p.id
  loop
    continue when p_days is not null and not (v_p.day = any(p_days));
    continue when v_p.id = any(coalesce(p_skip, '{}'));
    select * into v_prev from public.proposals where request_id = v_p.request_id and status = 'sent' and id <> v_p.id;
    begin
      v_res := public.send_proposal(v_p.id, '{}'::public.notification_channel[], v_prev.id, v_prev.version);
      v_out := v_out || jsonb_build_array(jsonb_build_object('proposal_id', v_p.id, 'day', v_p.day, 'ok', true,
        'party_tokens', coalesce(v_res -> 'party_tokens', '{}'::jsonb), 'car_conflicts', coalesce(v_res -> 'car_conflicts', '[]'::jsonb)));
    exception when others then
      v_out := v_out || jsonb_build_array(jsonb_build_object('proposal_id', v_p.id, 'day', v_p.day, 'ok', false, 'error', sqlerrm));
    end;
  end loop;
  -- R24M1: two or more from this batch to one person become one notice
  for v_r in
    select n.recipient_id, array_agg(n.id) as ids, count(*) as n,
      jsonb_agg(jsonb_build_object('text', n.title_he || coalesce(' · ' || public.day_date_label(
                  (select coalesce(q.depart_at, q.return_at) from public.proposals p join public.requests q on q.id = p.request_id
                    where p.id = (n.data ->> 'proposal_id')::uuid)), ''),
                'url', n.data ->> 'url', 'proposal_id', n.data ->> 'proposal_id')
        order by (select coalesce(q.depart_at, q.return_at) from public.proposals p join public.requests q on q.id = p.request_id
                   where p.id = (n.data ->> 'proposal_id')::uuid), n.created_at, n.id) as items
    from public.notifications n
    where n.department_id = p_department_id and n.week_start = p_week_start and n.event = 'proposal_received'
      and n.id <> all(v_before)
    group by n.recipient_id having count(*) > 1
  loop
    delete from public.notifications where id = any(v_r.ids);   -- their outbox rows go with them (cascade)
    perform public.enqueue_notification(v_r.recipient_id, 'proposal_received', p_department_id, p_week_start,
      jsonb_build_object('count', v_r.n::text,
        'lines', (select string_agg(e ->> 'text', chr(10) order by o) from jsonb_array_elements(v_r.items) with ordinality t(e, o))),
      jsonb_build_object('variant', 'many', 'items', v_r.items, 'url', '/inbox'),
      format('proposals_many:%s:%s:%s', p_week_start, v_r.recipient_id, clock_timestamp()));
  end loop;
  return v_out;
end $$;
