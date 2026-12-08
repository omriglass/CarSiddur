-- AI2 (REQ item 287): the board's undo (REQ §13.195, `_undo_board_txid`) puts a proposal back exactly as it was before
-- the change (an agreed proposal: applied → accepted → sent → draft, or deleted when the change created it). Those are
-- restorations, not transitions: the guard steps aside (and so do its side effects - the requests come back from their
-- own audit rows). Unchanged otherwise.
create or replace function public.proposals_status_guard() returns trigger
  language plpgsql security definer set search_path = public, pg_temp as $$
declare
  v_prev_flag text := coalesce(current_setting('app.system_status_transition', true), 'off');
begin
  if tg_op = 'INSERT' or new.status = old.status then
    return new;
  end if;
  if coalesce(current_setting('app.audit_reason', true), '') = 'undo_board_change' then
    return new;
  end if;

  if old.status = 'draft' and new.status not in ('sent','withdrawn') then
    raise exception 'invalid_proposal_transition' using errcode = 'P0001';
  elsif old.status = 'sent' and new.status not in ('accepted','declined','expired','withdrawn') then
    raise exception 'invalid_proposal_transition' using errcode = 'P0001';
  elsif old.status in ('accepted','declined','expired','withdrawn','applied') and new.status <> 'applied'
and not (old.status = 'accepted' and new.status = 'withdrawn') then
    raise exception 'invalid_proposal_transition' using errcode = 'P0001';
  elsif old.status = 'applied' then
    raise exception 'invalid_proposal_transition' using errcode = 'P0001';
  elsif new.status = 'applied' and old.status <> 'accepted' then
    raise exception 'invalid_proposal_transition' using errcode = 'P0001';
  end if;

  if new.status = 'sent' then
    perform set_config('app.system_status_transition', 'on', true);
    update public.requests set status = 'proposed' where id = new.request_id;
    perform set_config('app.system_status_transition', v_prev_flag, true);
  elsif new.status in ('declined','expired','withdrawn') and old.status <> 'draft' then
    -- A draft never moved its request out of its own status (only `send_proposal` does), so
    -- discarding one must not "restore" a possibly stale previous_status. Likewise a request that is no
    -- longer `proposed` (it was placed, withdrawn, ...) keeps the status something else gave it.
    perform set_config('app.system_status_transition', 'on', true);
    update public.requests set status = new.previous_status where id = new.request_id and status = 'proposed';
    perform set_config('app.system_status_transition', v_prev_flag, true);
  end if;

  return new;
end;
$$;
