-- Redo of an undone plan failed with invalid_proposal_transition (owner 2026-12-08): replaying a ride's row fired
-- `rides_withdraw_proposals`, whose `proposal_system_withdraw` withdrew the just-restored proposal, told its members,
-- and overwrote `app.audit_reason` so the proposal guard no longer recognised the replay. During an undo / redo it
-- does nothing. Likewise the answers' roll-up (`proposal_parties_roll_up`): restoring a party's "accepted" re-applied
-- the proposal mid-replay.
CREATE OR REPLACE FUNCTION "public"."proposal_system_withdraw"("p_proposal_id" "uuid", "p_variant" "text", "p_reason" "text" DEFAULT NULL::"text") RETURNS "void"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public', 'pg_temp'
    AS $$
declare v_p public.proposals%rowtype; v_to uuid; v_sadranim uuid[]; v_rv jsonb;
  -- RC1B5: an offer withdrawn for lack of seats says so (members and Sadranim), not "after changes in the siddur".
  v_seats boolean := p_variant = 'withdrawn_stale'
    and coalesce(p_reason, '') in ('seat_config_violation', 'ride_seats_exceeded', 'passenger_names_exceed_seats');
begin
  select * into v_p from public.proposals where id = p_proposal_id for update;
  if not found or v_p.status not in ('sent','accepted') then return; end if;
  -- the board's undo / redo replays rows exactly as they were (REQ §13.195): no withdrawal, no notice, and the replay's
  -- own audit reason is left as it is (the proposal guard steps aside on it)
  if coalesce(current_setting('app.audit_reason', true), '') = 'undo_board_change' then return; end if;
  perform set_config('app.audit_reason', 'proposal_system_withdraw', true);
  -- R5B3 noise: this function tells the Sadran (and, for these variants, the members who accepted) itself, so the
  -- accepted-withdrawn trigger's "still needs a driver" notices would be a second notice about the same thing.
  perform set_config('app.system_withdraw_notifies', case when p_variant in ('withdrawn_stale', 'withdrawn_ride', 'withdrawn_dependency') then 'all' else 'sadran' end, true);
  -- O28-1: the tokens are kept, so the members' links say "withdrawn" (answering refuses a non-`sent` proposal).
  update public.proposals set status = 'withdrawn' where id = p_proposal_id;
  perform set_config('app.system_withdraw_notifies', '', true);
  select coalesce(array_agg(s.profile_id), '{}') into v_sadranim from public.sadranim_of(v_p.department_id, v_p.week_start) as s(profile_id);
  -- REQ §13.103 R3B1: the members who accepted are told their answer no longer leads anywhere.
  if p_variant in ('withdrawn_stale', 'withdrawn_ride', 'withdrawn_dependency') then
    for v_to in select pp.profile_id from public.proposal_parties pp
                where pp.proposal_id = v_p.id and pp.response = 'accepted'
                  and pp.profile_id is distinct from v_p.created_by and not (pp.profile_id = any(v_sadranim)) loop
      v_rv := public.proposal_reader_vars(v_p.id, v_to);
      perform public.enqueue_notification(v_to, 'outcome_changed', v_p.department_id, v_p.week_start,
        jsonb_build_object('route', coalesce(v_rv->'vars'->>'route', ''), 'day', coalesce(v_rv->'vars'->>'day', '')),
        jsonb_build_object('variant', case when p_variant = 'withdrawn_dependency' then 'proposal_withdrawn_dependency'
          when v_seats then 'proposal_withdrawn_seats' else 'proposal_withdrawn_stale' end, 'proposal_id', v_p.id, 'request_id', v_p.request_id),
        format('proposal_withdrawn_member:%s:%s', v_p.id, v_to));
    end loop;
  end if;
  for v_to in
    select x from (select v_p.created_by as x where v_p.created_by is not null and v_p.created_via = 'sadran'
                   union select v_p.sent_by where v_p.sent_by is not null and v_p.created_via = 'sadran'   -- RC1B5
                   union select unnest(v_sadranim)) y
    where x is not null
  loop
    perform public.enqueue_notification(v_to, 'proposal_answered', v_p.department_id, v_p.week_start,
      '{}'::jsonb, jsonb_build_object('variant', case when v_seats then 'withdrawn_seats' else p_variant end, 'proposal_id', v_p.id, 'request_id', v_p.request_id)
        || case when p_reason is null then '{}'::jsonb else jsonb_build_object('reason', p_reason) end,
      format('proposal_withdrawn:%s:%s', v_p.id, v_to));
  end loop;
end $$;


ALTER FUNCTION "public"."proposal_system_withdraw"("p_proposal_id" "uuid", "p_variant" "text", "p_reason" "text") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."proposal_viewer_merge"("p_proposal_id" "uuid", "p_profile_id" "uuid") RETURNS "jsonb"
    LANGUAGE "plpgsql" STABLE SECURITY DEFINER
    SET "search_path" TO 'public', 'pg_temp'
    AS $$
declare
  pr public.proposals%rowtype; q public.requests%rowtype; r public.rides%rowtype;
  v_rides uuid[]; v_role text; v_leg text; v_ride_id uuid; v_mc jsonb; v_jd timestamptz; v_jr timestamptz;
  v_guest text; v_driver text;
begin
  select * into pr from public.proposals where id = p_proposal_id;
  if pr.id is null or pr.type <> 'merge' then return null; end if;
  select * into q from public.requests where id = pr.request_id;
  select full_name into v_guest from public.profiles where id = q.requester_id;
  select array_agg(x.rid order by x.ord) into v_rides
  from (select (l ->> 'ride_id')::uuid as rid, min(ord) as ord
        from jsonb_array_elements(coalesce(pr.payload -> 'legs', '[]')) with ordinality as t(l, ord)
        where coalesce(l ->> 'role', 'passenger') <> 'driver' group by (l ->> 'ride_id')::uuid) x;
  if p_profile_id = q.requester_id then
    v_role := 'guest';
    v_ride_id := v_rides[1];
    select case when count(distinct coalesce(l ->> 'leg', 'both')) > 1 or bool_or(coalesce(l ->> 'leg', 'both') = 'both') then 'both'
                else max(coalesce(l ->> 'leg', 'both')) end into v_leg
    from jsonb_array_elements(coalesce(pr.payload -> 'legs', '[]')) l where coalesce(l ->> 'role', 'passenger') <> 'driver';
  else
    select x.rid into v_ride_id
    from unnest(v_rides) with ordinality as x(rid, ord) join public.rides rd on rd.id = x.rid
    where rd.driver_id = p_profile_id
       or exists (select 1 from public.ride_requests rr join public.requests rq on rq.id = rr.request_id
                  where rr.ride_id = rd.id and rq.requester_id = p_profile_id)
    order by (rd.driver_id = p_profile_id) desc, x.ord limit 1;
    v_ride_id := coalesce(v_ride_id, v_rides[1]);
    select case when count(distinct coalesce(l ->> 'leg', 'both')) > 1 or bool_or(coalesce(l ->> 'leg', 'both') = 'both') then 'both'
                else max(coalesce(l ->> 'leg', 'both')) end into v_leg
    from jsonb_array_elements(coalesce(pr.payload -> 'legs', '[]')) l
    where (l ->> 'ride_id')::uuid = v_ride_id and coalesce(l ->> 'role', 'passenger') <> 'driver';
    v_role := case when exists (select 1 from public.rides rd where rd.id = v_ride_id and rd.driver_id = p_profile_id) then 'host' else 'other' end;
  end if;
  if v_ride_id is null or v_leg is null then return null; end if;
  select * into r from public.rides where id = v_ride_id;
  select full_name into v_driver from public.profiles where id = r.driver_id;
  select jt.dep, jt.ret into v_jd, v_jr from public._joiner_times(r.id, q.id, v_leg::public.ride_leg) jt;
  v_mc := public._merge_check(r.id, q.id, v_leg::public.ride_leg);
  return jsonb_build_object('role', v_role, 'guestName', coalesce(v_guest, ''), 'driverName', coalesce(v_driver, ''), 'leg', v_leg,
    'rideStartsAt', r.starts_at, 'rideEndsAt', r.ends_at,
    'newStartsAt', v_mc ->> 'new_starts_at', 'newEndsAt', v_mc ->> 'new_ends_at',
    'guestDepartAt', case when v_leg in ('out', 'both') then v_jd end,
    'guestReturnAt', case when v_leg in ('return', 'both') then v_jr end,
    'ownDepartAt', case when v_leg in ('out', 'both') then q.depart_at end,
    'ownReturnAt', case when v_leg in ('return', 'both') then q.return_at end);
end $$;


ALTER FUNCTION "public"."proposal_viewer_merge"("p_proposal_id" "uuid", "p_profile_id" "uuid") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."proposals_accepted_withdrawn_notice"() RETURNS "trigger"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public', 'pg_temp'
    AS $$
declare r record; v_to uuid; v_route text; v_day text; v_names text;
begin
  for r in
    select rd.id as ride_id, rd.department_id, rd.week_start, rd.starts_at
    from public.ride_requests rr join public.rides rd on rd.id = rr.ride_id
    where rr.request_id = new.request_id and rd.status <> 'cancelled' and rd.needs_driver
  loop
    v_route := coalesce(public.request_route_label(new.request_id), '');
    v_day := public.day_date_label(r.starts_at);
    select coalesce(p.full_name, '') into v_names from public.requests q join public.profiles p on p.id = q.requester_id where q.id = new.request_id;
    select q.requester_id into v_to from public.requests q where q.id = new.request_id;
    if v_to is not null and coalesce(current_setting('app.system_withdraw_notifies', true), '') <> 'all' then
      perform public.enqueue_notification(v_to, 'outcome_changed', r.department_id, r.week_start,
        jsonb_build_object('route', v_route, 'day', v_day),
        jsonb_build_object('variant', 'ride_still_needs_driver', 'ride_id', r.ride_id, 'request_id', new.request_id, 'proposal_id', new.id),
        format('ride_still_needs_driver:%s:%s', new.id, v_to));
    end if;
    perform public.enqueue_notification(s.profile_id, 'outcome_changed', r.department_id, r.week_start,
      jsonb_build_object('route', v_route, 'day', v_day, 'names', coalesce(v_names, '')),
      jsonb_build_object('variant', 'ride_still_needs_driver_sadran', 'ride_id', r.ride_id, 'request_id', new.request_id, 'proposal_id', new.id),
      format('ride_still_needs_driver_sadran:%s:%s', new.id, s.profile_id))
    from public.sadranim_of(r.department_id, r.week_start) as s(profile_id)
    where s.profile_id is distinct from (select auth.uid())
      and coalesce(current_setting('app.system_withdraw_notifies', true), '') = '';
  end loop;
  return new;
end $$;


ALTER FUNCTION "public"."proposals_accepted_withdrawn_notice"() OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."proposals_clear_inbox"() RETURNS "trigger"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public', 'pg_temp'
    AS $$
begin
  if new.status in ('withdrawn', 'expired') then
    update public.proposal_parties pp set offer_notice_opened = x.opened
    from (select n.recipient_id,
                 bool_or(n.read_at is not null and coalesce(n.data->>'cleared_by', '') <> 'system') as opened
          from public.notifications n
          where n.event = 'proposal_received' and n.data ->> 'proposal_id' = new.id::text
          group by n.recipient_id) x
    where pp.proposal_id = new.id and pp.profile_id = x.recipient_id;
    delete from public.notifications where event = 'proposal_received' and data ->> 'proposal_id' = new.id::text;
    delete from public.held_notices where event = 'proposal_received' and data ->> 'proposal_id' = new.id::text;
    return new;
  end if;
  update public.notifications set read_at = now(), data = coalesce(data, '{}'::jsonb) || jsonb_build_object('cleared_by', 'system')
  where event = 'proposal_received' and read_at is null and data ->> 'proposal_id' = new.id::text;
  return new;
end $$;


ALTER FUNCTION "public"."proposals_clear_inbox"() OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."proposals_release_waiters"() RETURNS "trigger"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public', 'pg_temp'
    AS $$
declare w record;
begin
  if new.status = old.status or coalesce(current_setting('app.applying_proposal_group', true), '') = 'on' then
    return null;
  end if;
  if new.status = 'applied' then
    for w in select id from public.proposals where status = 'accepted' and new.id = any(waiting_for) order by created_at, id loop
      update public.proposals set waiting_for = array_remove(waiting_for, new.id) where id = w.id;
      if (select status from public.proposals where id = w.id) = 'accepted' then
        perform public._apply_or_wait(w.id);
      end if;
    end loop;
  elsif new.status in ('declined', 'withdrawn', 'expired') then
    for w in select id from public.proposals where status = 'accepted' and new.id = any(waiting_for) order by created_at, id loop
      perform public.proposal_system_withdraw(w.id, 'withdrawn_dependency', null);
    end loop;
  end if;
  return null;
end $$;


ALTER FUNCTION "public"."proposals_release_waiters"() OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."proposals_send_ask_to_join"() RETURNS "trigger"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public', 'pg_temp'
    AS $$
declare v_req public.requests%rowtype; v_ride uuid;
begin
  if not exists (select 1 from public.proposals p where p.id = new.id and p.status = 'draft') then return null; end if;
  begin
    perform public.send_proposal(new.id, '{}'::public.notification_channel[]);
  exception when others then
    select * into v_req from public.requests where id = new.request_id;
    v_ride := nullif(new.payload ->> 'ride_id', '')::uuid;
    perform public.enqueue_notification(s.profile_id, 'waitlisted_request', new.department_id, new.week_start,
      jsonb_build_object('requestId', new.request_id::text, 'rideLabel', coalesce(public._ask_to_join_ride_label(v_ride), '')),
      jsonb_build_object('request_id', new.request_id, 'variant', 'ask_to_join'),
      format('waitlisted_request:%s', new.request_id))
    from public.sadranim_of(new.department_id, new.week_start) as s(profile_id);
  end;
  return null;
end $$;


ALTER FUNCTION "public"."proposals_send_ask_to_join"() OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."proposals_status_guard"() RETURNS "trigger"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public', 'pg_temp'
    AS $$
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
CREATE OR REPLACE FUNCTION "public"."proposal_parties_roll_up"() RETURNS "trigger"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public', 'pg_temp'
    AS $$
declare
  v_total int; v_accepted int; v_declined int; v_status public.proposal_status;
  v_prop record;
  v_new_status public.proposal_status;
  v_who jsonb; v_alt jsonb; v_variant text;
begin
  -- the board's undo / redo restores the answers and the proposal exactly as they were: no roll-up, no apply, no notice
  if coalesce(current_setting('app.audit_reason', true), '') = 'undo_board_change' then return new; end if;
  -- the responder's own offer is handled
  update public.notifications set read_at = now()
  where recipient_id = new.profile_id and event = 'proposal_received' and read_at is null
    and data ->> 'proposal_id' = new.proposal_id::text;
  select status into v_status from public.proposals where id = new.proposal_id;
  -- REQ §13.101 b: the texts name WHO answered (a host or fellow passenger may be the one who declined),
  -- not the request's owner; `firstName` is the variable the answer templates use for that name.
  v_who := jsonb_build_object('firstName', coalesce((select full_name from public.profiles where id = new.profile_id), ''),
                              'byName', coalesce((select full_name from public.profiles where id = new.profile_id), ''));
  if v_status <> 'sent' then
    return new;
  end if;
  select count(*), count(*) filter (where response = 'accepted'), count(*) filter (where response = 'declined')
    into v_total, v_accepted, v_declined
  from public.proposal_parties where proposal_id = new.proposal_id;

  if v_declined > 0 then
    v_new_status := 'declined';
  elsif v_accepted = v_total then
    v_new_status := 'accepted';
  end if;

  if v_new_status is not null then
    update public.proposals set status = v_new_status where id = new.proposal_id
    returning * into v_prop;

    -- R10U10: a plan-B answer says it was plan B and names the plan ("הקפצה ל... עד ...") — variants alternative_accepted / alternative_declined.
    v_variant := case when v_prop.type = 'alternative' and v_new_status in ('accepted', 'declined') then 'alternative_' || v_new_status::text else v_new_status::text end;
    v_alt := case when v_prop.type = 'alternative' then public._alternative_vars(v_prop.payload, v_prop.department_id) else '{}'::jsonb end;
    if v_prop.created_by is not null then
      perform public.enqueue_notification(v_prop.created_by, 'proposal_answered', v_prop.department_id, v_prop.week_start,
        v_who || v_alt, jsonb_build_object('variant', v_variant, 'proposal_id', v_prop.id),
        format('proposal_answered:%s:%s', v_prop.id, v_prop.created_by));
    else
      perform public.enqueue_notification(s.profile_id, 'proposal_answered', v_prop.department_id, v_prop.week_start,
        v_who || v_alt, jsonb_build_object('variant', v_variant, 'proposal_id', v_prop.id),
        format('proposal_answered:%s:%s', v_prop.id, s.profile_id))
      from public.sadranim_of(v_prop.department_id, v_prop.week_start) as s(profile_id);
    end if;

    -- QB15: a decline is news for the other parties too (driver, host, fellow passengers).
    if v_new_status = 'declined' then
      perform public.enqueue_notification(pp.profile_id, 'proposal_answered', v_prop.department_id, v_prop.week_start,
        v_who, jsonb_build_object('variant', 'declined_party', 'proposal_id', v_prop.id, 'request_id', v_prop.request_id),
        format('proposal_answered:%s:%s', v_prop.id, pp.profile_id))
      from public.proposal_parties pp
      where pp.proposal_id = v_prop.id and pp.profile_id <> new.profile_id
        and pp.profile_id is distinct from v_prop.created_by;
    end if;

    if v_new_status = 'accepted' then
      perform public.maybe_apply_accepted_proposal(v_prop.id);
    end if;
  end if;

  return new;
end;
$$;
