-- REQ item 258 (f), owner 2026-12-08: the admin review screen adds a production turn to the evaluation set; to replay it
-- exactly, the conversation keeps the context sent to Google (the date, the member's rides, places, people) - written
-- once, on the conversation's first turn, by the `ask` edge function through ask_record_turn. Kept 7 days (housekeeping),
-- longer only for conversations with an evaluation case. RLS unchanged: own or admin (ask_conversations_select).

alter table public.ask_conversations add column context jsonb;

comment on column public.ask_conversations.context is
  'REQ item 258 (f): the context sent to the model on the first turn (replays an evaluation case); cleared after 7 days unless a turn of the conversation is an evaluation case.';

CREATE OR REPLACE FUNCTION "public"."ask_record_turn"("p_conversation_id" "uuid", "p_position" integer, "p_turn" "jsonb") RETURNS "uuid"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public', 'pg_temp'
    AS $$
declare
  v_conv public.ask_conversations;
  v_id uuid;
begin
  select * into v_conv from public.ask_conversations where id = p_conversation_id;
  if not found then raise exception 'not_found' using errcode = 'P0001'; end if;
  insert into public.ask_turns (conversation_id, profile_id, department_id, position, user_text, draft_in, raw_answer, draft,
    flags, error, prompt_version, model, latency_ms)
  values (v_conv.id, v_conv.profile_id, v_conv.department_id, p_position, p_turn ->> 'user_text',
    p_turn -> 'draft_in', p_turn -> 'raw_answer', p_turn -> 'draft',
    coalesce(array(select jsonb_array_elements_text(coalesce(p_turn -> 'flags', '[]'::jsonb))), '{}'),
    p_turn ->> 'error', coalesce(p_turn ->> 'prompt_version', ''), coalesce(p_turn ->> 'model', ''),
    nullif(p_turn ->> 'latency_ms', '')::int)
  returning id into v_id;
  -- the context the conversation runs with: kept from its first turn that carries one
  if v_conv.context is null and jsonb_typeof(p_turn -> 'context') = 'object' then
    update public.ask_conversations set context = p_turn -> 'context' where id = v_conv.id;
  end if;
  return v_id;
end $$;

CREATE OR REPLACE FUNCTION "public"."housekeeping"("p_now" timestamp with time zone DEFAULT "now"()) RETURNS "void"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public', 'pg_temp'
    AS $$
declare v_hour int; v_last_prune date;
begin
  perform public.assert_not_direct_rpc('housekeeping');
  perform public.expire_freed_offers(p_now);

  v_hour := extract(hour from (p_now at time zone 'Asia/Jerusalem'));
  -- The marker is stored as a bare JSON string ("2026-10-29"); older rows may hold {"value": ...}. Reading only the
  -- object form made the daily block run on every tick (production 2026-10-29).
  select coalesce(value ->> 'value', value #>> '{}')::date into v_last_prune from public.app_settings where key = 'housekeeping_last_run';

  if v_last_prune is null or v_last_prune < (p_now at time zone 'Asia/Jerusalem')::date then
    perform public.materialize_templates();

    if v_hour >= 3 then
      delete from public.notifications where created_at < p_now - interval '90 days';
      delete from public.push_outbox where status in ('sent', 'dead') and created_at < p_now - interval '30 days';
      delete from public.client_errors where created_at < p_now - interval '90 days';
      delete from public.ask_conversations where created_at < p_now - interval '1 month';
      -- REQ item 258 (f): the context a conversation ran with is kept a week, longer only when a turn of it is an
      -- evaluation case (it replays that case); the rest of the conversation stays the month.
      update public.ask_conversations c set context = null
      where c.context is not null and c.created_at < p_now - interval '7 days'
        and not exists (select 1 from public.ask_turns t where t.conversation_id = c.id and t.eval_expect is not null);
      delete from public.push_subscriptions where last_used_at < p_now - interval '180 days';
      -- token_hash cannot be null (unique not-null column); scramble it instead so old links die (once per row).
      update public.proposal_parties pp set token_hash = 'scrambled:' || gen_random_uuid()::text
      from public.proposals p
      where p.id = pp.proposal_id and pp.token_hash not like 'scrambled:%'
        and coalesce(p.expires_at, p.updated_at) < p_now - interval '30 days'
        and p.status in ('expired', 'withdrawn', 'applied', 'declined');
      update public.proposals set token_hash = 'scrambled:' || gen_random_uuid()::text
      where token_hash not like 'scrambled:%'
        and coalesce(expires_at, updated_at) < p_now - interval '30 days'
        and status in ('expired', 'withdrawn', 'applied', 'declined');
      delete from public.audit_log where at < p_now - interval '1 year'
        and table_name not in ('requests', 'rides', 'proposals', 'policies', 'weeks', 'siddur_versions');
      delete from public.audit_log where at < p_now - interval '3 years';
      delete from public.request_templates where not is_active and updated_at < p_now - interval '1 year';

      insert into public.app_settings (key, value, updated_at)
      values ('housekeeping_last_run', to_jsonb((p_now at time zone 'Asia/Jerusalem')::date::text), p_now)
      on conflict (key) do update set value = excluded.value, updated_at = excluded.updated_at;
    end if;
  end if;
end;
$$;
