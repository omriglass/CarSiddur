-- SW1 (TODO "App hangs = database swapping"): a status change by someone who manages the request's week is allowed
-- whether or not they are related to it, so ask that first and skip `request_related` (ride / car-owner lookups,
-- planned per row) for the Sadran's bulk writes (apply_solver_result, publish). Same answers as before:
--  * related + manages the week  -> allowed (unchanged);
--  * not related + manages the week -> allowed (unchanged; the request's own department and week, which did not move);
--  * everything else goes the old way.
create or replace function public.requests_status_guard()
returns trigger
language plpgsql
as $$
begin
  if tg_op = 'INSERT' then
    return new;
  end if;
  if new.status = old.status and new.status_reason is not distinct from old.status_reason then
    return new;
  end if;
  if coalesce(current_setting('app.system_status_transition', true), 'off') = 'on' then
    return new;
  end if;
  -- No JWT at all (service role / cron / a plain `postgres` session): trusted, same as the
  -- system-transition flag above.
  if (select auth.uid()) is null then
    return new;
  end if;
  if old.status in ('withdrawn', 'cancelled') then
    raise exception 'invalid_request_status_transition' using errcode = 'P0001',
      detail = format('request %s status %s is terminal', old.id, old.status);
  end if;
  -- SW1: whoever manages the request's own week may move it either way; no need to ask who is related.
  if new.department_id = old.department_id and new.week_start = old.week_start
     and public.can_manage_week(old.department_id, old.week_start) then
    return new;
  end if;
  -- REQ §13.127: whoever filed the request (or is related to it) moves it like the requester.
  if (select auth.uid()) = old.requester_id or public.request_related(old.id, (select auth.uid())) then
    -- A requester may move their own request only to withdrawn/cancelled, unless they can also manage
    -- the week (Sadran/admin acting on their own request).
    if not public.can_manage_week(old.department_id, old.week_start) and new.status not in ('withdrawn', 'cancelled') then
      raise exception 'invalid_request_status_transition' using errcode = 'P0001',
        detail = format('member cannot move request %s from %s to %s', old.id, old.status, new.status);
    end if;
    return new;
  end if;
  -- R12: anyone else touching this row must manage ITS OWN department/week.
  if public.can_manage_week(new.department_id, new.week_start) then
    return new;
  end if;
  raise exception 'not_authorized' using errcode = 'P0001';
end;
$$;

revoke all on function public.requests_status_guard() from public;
