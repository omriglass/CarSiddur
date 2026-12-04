-- DB3-R follow-up (owner 2026-12-04): the board's drop outside a request's hours onto a שמירת זמן asks the same
-- question as everywhere (REQ item 285) — keep / shorten / remove, and "לצרף את X" for a named one. That drop becomes
-- a shift proposal, so there is no ride to write yet: the answer is saved on the proposal
-- (`payload.reservation_answers`, {"<reservation id>": keep|shorten|remove|join}) and applied together with the ride
-- when the proposal is applied (owner: "when the ride is placed" — a declined proposal leaves the שמירת זמן as it was).
-- `apply_proposal` already names the proposal it applies (`app.applying_proposal`); the answers read here are that
-- payload's, then the request header's (the header wins for the same reservation).
create or replace function public._reservation_answers()
returns jsonb
language plpgsql stable
set search_path = public, pg_temp
as $$
declare v jsonb := '{}'::jsonb; h jsonb; p jsonb; v_prop uuid;
begin
  begin
    v_prop := nullif(current_setting('app.applying_proposal', true), '')::uuid;
  exception when others then
    v_prop := null;
  end;
  if v_prop is not null then
    select pr.payload -> 'reservation_answers' into p from public.proposals pr where pr.id = v_prop;
    if jsonb_typeof(p) = 'object' then v := p; end if;
  end if;
  begin
    h := nullif(nullif(current_setting('request.headers', true), '')::jsonb ->> 'x-reservation-answers', '')::jsonb;
  exception when others then
    h := null;
  end;
  if jsonb_typeof(h) = 'object' then v := v || h; end if;
  return v;
end $$;

-- The answer is the Sadran's choice, applied whoever accepts (the member in the app, or nobody through the link): while
-- a proposal is being applied its reservation answers run as the person who made the proposal — they cancel / shorten
-- in their name, the reservation's people are told by them, "join" adds the people as them (as `_act_as_owner`).
create or replace function public.rides_apply_reservation_answers()
returns trigger
language plpgsql security definer
set search_path = public, pg_temp
as $$
declare
  v_pending jsonb := nullif(current_setting('app.reservation_pending', true), '')::jsonb; v_item jsonb;
  v_claims text := current_setting('request.jwt.claims', true);
  v_sub text := current_setting('request.jwt.claim.sub', true);
  v_prop uuid; v_by uuid;
begin
  if v_pending is null or jsonb_array_length(v_pending) = 0
     or not exists (select 1 from jsonb_array_elements(v_pending) e where (e.value ->> 'ride')::uuid = new.id) then
    return null;
  end if;
  perform set_config('app.reservation_pending',
    coalesce((select jsonb_agg(e.value) from jsonb_array_elements(v_pending) e where (e.value ->> 'ride')::uuid <> new.id), '[]')::text, true);
  begin
    v_prop := nullif(current_setting('app.applying_proposal', true), '')::uuid;
  exception when others then
    v_prop := null;
  end;
  if v_prop is not null then
    select created_by into v_by from public.proposals where id = v_prop;
  end if;
  if v_by is not null then
    perform set_config('request.jwt.claims', jsonb_build_object('sub', v_by, 'role', 'authenticated')::text, true);
    perform set_config('request.jwt.claim.sub', v_by::text, true);
  end if;
  begin
    for v_item in select e.value from jsonb_array_elements(v_pending) e where (e.value ->> 'ride')::uuid = new.id loop
      perform public._apply_reservation_answer((v_item ->> 'res')::uuid, v_item ->> 'action', new.id,
        (v_item ->> 'from')::timestamptz, (v_item ->> 'until')::timestamptz);
    end loop;
  exception when others then
    if v_by is not null then
      perform set_config('request.jwt.claims', coalesce(v_claims, ''), true);
      perform set_config('request.jwt.claim.sub', coalesce(v_sub, ''), true);
    end if;
    raise;
  end;
  if v_by is not null then
    perform set_config('request.jwt.claims', coalesce(v_claims, ''), true);
    perform set_config('request.jwt.claim.sub', coalesce(v_sub, ''), true);
  end if;
  return null;
end $$;
