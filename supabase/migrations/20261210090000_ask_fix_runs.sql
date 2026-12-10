-- AI3 (REQ item 288 f, owner 2026-12-10): the "סוכן חכם" asked through Gemini, its policy score per alternative and
-- which alternative the Sadran picked.
--
-- * `ask_fix_runs` — one row per question to the agent (the Gemini path: written by the `ask-fix` edge function as the
--   Sadran; the copy/paste path: written by the board when the pasted answer is checked): the problem, the model's
--   answer, the tool calls it made, how many alternatives were shown and which one was picked (or none). Kept a month
--   (pruned by `ask_fix_log` itself, per department). Read: its author and admins.
-- * `ask_fix_log` / `ask_fix_outcome` — write a run / record what was shown and picked. Same guard as every AI2/AI3
--   function (`_ask_plan_guard`: manages the week + the admin's opt-in).
-- * `ask_plan_run` now also returns `served_gained` / `served_lost` (requests served after the plan and not before, and
--   the reverse), so the board shows each alternative's policy score before → after.

create table public.ask_fix_runs (
  id uuid primary key default gen_random_uuid(),
  department_id uuid not null,
  week_start date not null,
  created_by uuid not null references public.profiles(id) on delete cascade,
  source text not null check (source in ('gemini', 'paste')),
  problem text not null check (char_length(problem) between 1 and 2000),
  model text,
  prompt_version text not null,
  raw_answer jsonb,
  tool_calls jsonb not null default '[]'::jsonb,
  flags text[] not null default '{}',
  error text,
  latency_ms integer,
  -- what the board showed after our checks, and the Sadran's choice (index into the shown alternatives, 1-based)
  shown integer check (shown is null or shown >= 0),
  picked integer check (picked is null or picked >= 1),
  picked_plan_id uuid references public.board_plans(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  foreign key (department_id, week_start) references public.weeks(department_id, week_start) on delete cascade
);
create index ask_fix_runs_dept_idx on public.ask_fix_runs (department_id, created_at);
create index ask_fix_runs_creator_idx on public.ask_fix_runs (created_by);
create index ask_fix_runs_plan_idx on public.ask_fix_runs (picked_plan_id) where picked_plan_id is not null;
create trigger ask_fix_runs_set_updated_at before update on public.ask_fix_runs for each row execute function public.set_updated_at();
alter table public.ask_fix_runs enable row level security;
alter table public.ask_fix_runs force row level security;
create policy ask_fix_runs_select on public.ask_fix_runs for select to authenticated using (
  created_by = (select auth.uid()) or (select public.is_admin()));
grant select on public.ask_fix_runs to authenticated;

create or replace function public.ask_fix_log(
  p_department_id uuid, p_week_start date, p_source text, p_problem text, p_raw_answer jsonb,
  p_model text default null, p_prompt_version text default '', p_tool_calls jsonb default '[]'::jsonb,
  p_flags text[] default '{}', p_error text default null, p_latency_ms integer default null
) returns uuid language plpgsql security definer set search_path = public, pg_temp as $$
declare v_id uuid;
begin
  perform public._ask_plan_guard(p_department_id, p_week_start);
  if p_source not in ('gemini', 'paste') then raise exception 'invalid_source' using errcode = 'P0001'; end if;
  insert into public.ask_fix_runs (department_id, week_start, created_by, source, problem, model, prompt_version, raw_answer,
                                   tool_calls, flags, error, latency_ms)
    values (p_department_id, p_week_start, (select auth.uid()), p_source, left(btrim(coalesce(p_problem, '')), 2000),
            left(p_model, 100), left(coalesce(p_prompt_version, ''), 100), p_raw_answer,
            coalesce(p_tool_calls, '[]'::jsonb), coalesce(p_flags, '{}'), left(p_error, 200), p_latency_ms)
    returning id into v_id;
  -- kept a month (REQ item 288 f, as the chat's turns)
  delete from public.ask_fix_runs where department_id = p_department_id and created_at < now() - interval '1 month';
  return v_id;
end $$;

create or replace function public.ask_fix_outcome(
  p_run_id uuid, p_shown integer default null, p_picked integer default null, p_plan_id uuid default null
) returns void language plpgsql security definer set search_path = public, pg_temp as $$
declare v_run public.ask_fix_runs;
begin
  select * into v_run from public.ask_fix_runs where id = p_run_id;
  if not found or v_run.created_by is distinct from (select auth.uid()) then
    raise exception 'not_found' using errcode = 'P0001';
  end if;
  perform public._ask_plan_guard(v_run.department_id, v_run.week_start);
  if p_plan_id is not null and not exists (
    select 1 from public.board_plans b
    where b.id = p_plan_id and b.department_id = v_run.department_id and b.week_start = v_run.week_start and b.source = 'fix') then
    raise exception 'not_found' using errcode = 'P0001';
  end if;
  update public.ask_fix_runs
     set shown = coalesce(p_shown, shown),
         picked = coalesce(p_picked, picked),
         picked_plan_id = coalesce(p_plan_id, picked_plan_id)
   where id = p_run_id;
end $$;

-- The requests served on the week: on a ride that is not cancelled and does not still need a driver (as the board's
-- policy score counts them, `board/policyScore.ts`).
create or replace function public._ask_plan_served(p_department_id uuid, p_week_start date) returns uuid[]
  language sql stable security definer set search_path = public, pg_temp as $$
  select coalesce(array_agg(distinct rr.request_id), '{}')
  from public.ride_requests rr
  join public.rides r on r.id = rr.ride_id
  where r.department_id = p_department_id and r.week_start = p_week_start
    and r.status <> 'cancelled' and not coalesce(r.needs_driver, false);
$$;

create or replace function public.ask_plan_run(
  p_department_id uuid, p_week_start date, p_steps jsonb, p_apply boolean,
  p_fingerprint text default null, p_agreed uuid[] default null, p_accept text[] default '{}',
  p_text text default '', p_source text default 'plan', p_idea text default null, p_summary jsonb default '{}'::jsonb
) returns jsonb language plpgsql security definer set search_path = public, pg_temp as $$
declare
  v_fp text; v_before jsonb; v_after jsonb; v_wait_before int; v_wait_after int;
  v_step jsonb; v_i int := 0; v_out jsonb; v_report jsonb := '[]'::jsonb; v_failed boolean := false;
  v_people jsonb; v_agreed boolean; v_told jsonb; v_changes jsonb; v_res jsonb; v_status text;
  v_plan uuid; v_txid bigint; v_msg text; v_detail text;
  v_served_before uuid[]; v_served_after uuid[];
begin
  perform public._ask_plan_guard(p_department_id, p_week_start);
  if jsonb_typeof(p_steps) <> 'array' or jsonb_array_length(p_steps) = 0 then raise exception 'plan_empty' using errcode = 'P0001'; end if;
  if jsonb_array_length(p_steps) > 30 then raise exception 'plan_too_long' using errcode = 'P0001'; end if;
  perform public._board_week_lock(p_department_id, p_week_start);
  v_fp := public._ask_plan_fingerprint(p_department_id, p_week_start);
  if p_apply and p_fingerprint is distinct from v_fp then
    return jsonb_build_object('status', 'stale', 'fingerprint', v_fp);
  end if;
  v_before := public._ask_plan_rides_view(p_department_id, p_week_start);
  v_wait_before := public._ask_plan_waiting_count(p_department_id, p_week_start);
  v_served_before := public._ask_plan_served(p_department_id, p_week_start);

  begin
    for v_step in select value from jsonb_array_elements(p_steps) loop
      v_i := v_i + 1;
      begin
        v_out := public._ask_plan_step(p_department_id, p_week_start, v_step, p_accept);
        v_people := coalesce(v_out -> 'people', '[]'::jsonb);
        v_status := 'done';
        if v_out ->> 'proposal' is not null then
          v_agreed := p_agreed is null or not exists (
            select 1 from jsonb_array_elements_text(v_people) x where not (x::uuid = any(p_agreed)));
          if v_agreed then
            v_res := public.agree_proposal_offline((v_out ->> 'proposal')::uuid);
            if v_res ->> 'status' = 'withdrawn_stale' then
              raise exception '%', coalesce(v_res ->> 'reason', 'proposal_stale') using errcode = 'P0001';
            end if;
            v_status := case when v_res ->> 'status' = 'waiting' then 'waiting' else 'done' end;
          else
            v_status := 'draft';
          end if;
        end if;
        v_report := v_report || jsonb_build_object('i', v_i, 'op', v_step ->> 'op', 'ok', true, 'status', v_status, 'people', v_people);
      exception when others then
        get stacked diagnostics v_msg = message_text, v_detail = pg_exception_detail;
        v_failed := true;
        v_report := v_report || jsonb_build_object('i', v_i, 'op', v_step ->> 'op', 'ok', false, 'error', v_msg, 'detail', nullif(v_detail, ''));
      end;
    end loop;

    v_after := public._ask_plan_rides_view(p_department_id, p_week_start);
    v_wait_after := public._ask_plan_waiting_count(p_department_id, p_week_start);
    v_served_after := public._ask_plan_served(p_department_id, p_week_start);
    -- who hears about it: held board notices and immediate ones written by this transaction
    select coalesce(jsonb_agg(distinct x.pid), '[]'::jsonb) into v_told from (
      select h.recipient_id as pid from public.held_notices h
        where h.department_id = p_department_id and h.week_start = p_week_start and h.created_at = now()
      union select n.recipient_id from public.notifications n
        where n.department_id = p_department_id and n.created_at = now() and n.recipient_id <> (select auth.uid())) x;

    if not p_apply or v_failed then
      raise exception 'ask_plan_rollback' using errcode = 'P0001';
    end if;
    v_txid := public._audit_txid();
    insert into public.board_plans (department_id, week_start, created_by, source, text, idea, steps, summary, txid)
      values (p_department_id, p_week_start, (select auth.uid()), coalesce(p_source, 'plan'), coalesce(p_text, ''), p_idea, p_steps,
              coalesce(p_summary, '{}'::jsonb), v_txid)
      returning id into v_plan;
  exception when others then
    get stacked diagnostics v_msg = message_text;
    if v_msg <> 'ask_plan_rollback' then raise; end if;
  end;

  select coalesce(jsonb_agg(jsonb_build_object('ride_id', k, 'before', v_before -> k, 'after', v_after -> k) order by k), '[]'::jsonb)
    into v_changes
    from (select jsonb_object_keys(v_before) k union select jsonb_object_keys(v_after)) keys
    where (v_before -> k) is distinct from (v_after -> k);

  return jsonb_build_object(
    'status', case when v_plan is not null then 'applied' when v_failed then 'refused' else 'checked' end,
    'plan_id', v_plan, 'txid', v_txid, 'fingerprint', v_fp, 'steps', v_report, 'changes', v_changes, 'told', v_told,
    'waiting_before', v_wait_before, 'waiting_after', v_wait_after,
    'served_gained', to_jsonb(coalesce(array(select unnest(v_served_after) except select unnest(v_served_before) order by 1), '{}')),
    'served_lost', to_jsonb(coalesce(array(select unnest(v_served_before) except select unnest(v_served_after) order by 1), '{}')));
end $$;

revoke all on function public.ask_fix_log(uuid, date, text, text, jsonb, text, text, jsonb, text[], text, integer) from public, anon;
revoke all on function public.ask_fix_outcome(uuid, integer, integer, uuid) from public, anon;
revoke all on function public._ask_plan_served(uuid, date) from public, anon, authenticated;
grant execute on function public.ask_fix_log(uuid, date, text, text, jsonb, text, text, jsonb, text[], text, integer) to authenticated;
grant execute on function public.ask_fix_outcome(uuid, integer, integer, uuid) to authenticated;
