-- Bug (found 2026-12-04 while building DB3-R): a multi-day ride got no turnaround buffer against an ordinary ride on
-- the same car. The series exemption read `not (new.series_id is not null and r.series_id = new.series_id)`: with
-- the other ride outside any series, `r.series_id = new.series_id` is null, the whole condition is null and `exists`
-- dropped that ride. REQ §13.77 waives the buffer only between legs of the same series. Overlaps were never at risk
-- (rides_no_overlap_per_car). The function below is the current definition with only that line changed.
CREATE OR REPLACE FUNCTION "public"."rides_before_write"() RETURNS "trigger"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public', 'pg_temp'
    AS $$
declare required int; collision boolean; planning boolean; same_window boolean:=false; v_mine uuid[];
  v_moved boolean; v_answers jsonb := public._reservation_answers(); v_res record; v_ans text; v_over jsonb;
begin
  perform pg_advisory_xact_lock(hashtextextended(new.car_id::text,0));
  required:=coalesce(public.required_turnaround_minutes(new.department_id,new.week_start),30);
  planning:=coalesce(current_setting('app.coordinator_planning',true),'')='on'
    and public.can_manage_week(new.department_id,new.week_start);
  if tg_op='UPDATE' then same_window:=new.car_id=old.car_id and new.starts_at=old.starts_at and new.ends_at=old.ends_at and new.status=old.status; end if;
  -- REQ §13.161 (b): the requests on this ride; their own open proposals never block it.
  if tg_op='UPDATE' then select coalesce(array_agg(request_id),'{}') into v_mine from public.ride_requests where ride_id=new.id; end if;
  -- DB3-R: the Sadran's planning mode keeps its private planning drafts, a שמירת זמן included (no question there).
  select coalesce(current_setting('app.day_car_swap',true),'')<>'on' and (exists(select 1 from public.rides r where r.car_id=new.car_id and r.id<>new.id and r.status<>'cancelled'
    and not r.draft_hold
    and tstzrange(r.starts_at,r.ends_at,'[)') && tstzrange(new.starts_at,new.ends_at,'[)'))
    or (planning and tg_op='UPDATE' and not new.draft_hold and public._draft_hold_conflict(new.car_id,new.starts_at,new.ends_at,v_mine))) into collision;
  if planning and collision and not new.draft_hold then
    -- Existing published rides are intercepted by edit_ride and saved as shadows.
    if tg_op='UPDATE' and old.status<>'draft' then raise exception 'published_ride_requires_planning_shadow'; end if;
    new.status:='draft'; new.planning_conflict:=true; new.turnaround_override_minutes:=0;
  elsif new.planning_conflict then
    if new.status<>'draft' or not collision then new.planning_conflict:=false;
    elsif not same_window then raise exception 'not_authorized'; end if;
  end if;
  new.turnaround:=make_interval(mins=>least(required,coalesce(new.turnaround_override_minutes,required)));
  new.blocked_until:=new.ends_at+new.turnaround;
  -- A held ride stands aside (its time is not reserved), so it is checked again only when it takes its time back.
  if new.status<>'cancelled' and not new.draft_hold then
    -- REQ §13.114: only a ride that is new, or whose car / window changed, is checked against maintenance. A
    -- status / flag / driver update on a ride that already sits inside a period (e.g. `flag_rides_in_maintenance`
    -- flagging it when someone extends the period) must not be refused — that made every non-admin who created or
    -- extended a period over a booked ride fail with `ride_conflicts_with_maintenance`.
    if not public.overlap_confirmed()
       and (tg_op='INSERT' or new.car_id is distinct from old.car_id or new.starts_at is distinct from old.starts_at
            or new.blocked_until is distinct from old.blocked_until)
       and exists(select 1 from public.car_maintenance_blocks b where b.car_id=new.car_id
      and tstzrange(b.starts_at,b.ends_at,'[)') && tstzrange(new.starts_at,new.blocked_until,'[)')) then
      raise exception 'ride_conflicts_with_maintenance' using detail = public._maintenance_conflict_detail(new.car_id, new.starts_at, new.blocked_until); end if;

    -- DB3-R (REQ item 285, owner 2026-12-04): a שמירת זמן is a question, not a refusal, wherever a ride is placed or
    -- moved. Only a ride that is new, moved, or grown is asked (shrinking never takes more time); while an answer is
    -- being applied, nothing is asked again. The answer travels on the retried call (`x-reservation-answers`,
    -- {"<reservation id>": keep|shorten|remove|join, "rides": keep}) and is applied together with this write.
    v_moved := tg_op='INSERT' or old.status='cancelled' or old.draft_hold or new.car_id is distinct from old.car_id
      or new.starts_at < old.starts_at or new.blocked_until > old.blocked_until;
    if v_moved and not new.planning_conflict and coalesce(current_setting('app.day_car_swap',true),'')<>'on'
       and coalesce(current_setting('app.reservation_applying',true),'')<>'on' then
      if new.holds_time_only then
        -- an empty שמירת זמן over rides: asked once, nobody is told; other reservations under it do not matter
        select coalesce(jsonb_agg(jsonb_build_object('ride_id', r.id, 'name', coalesce(p.full_name, ''),
                 'starts_at', r.starts_at, 'ends_at', r.ends_at) order by r.starts_at, r.id), '[]'::jsonb) into v_over
        from public.rides r left join public.profiles p on p.id = public._ride_owner_id(r.id)
        where r.car_id=new.car_id and r.id<>new.id and r.status<>'cancelled' and not r.draft_hold
          and tstzrange(r.starts_at,r.ends_at,'[)') && tstzrange(new.starts_at,new.ends_at,'[)')
          and not public.ride_is_reservation(r.id);
        if jsonb_array_length(v_over) > 0 and coalesce(v_answers ->> 'rides', '') <> 'keep' then
          raise exception 'reservation_over_rides' using errcode = 'P0001', detail = jsonb_build_object('rides', v_over)::text;
        end if;
      else
        for v_res in
          select r.id, r.holds_time_only from public.rides r
          where r.car_id=new.car_id and r.id<>new.id and r.status<>'cancelled' and not r.draft_hold
            and not (new.series_id is not null and r.series_id is not distinct from new.series_id)
            -- the time itself; the turnaround next to a שמירת זמן is not asked about
            and tstzrange(r.starts_at,r.ends_at,'[)') && tstzrange(new.starts_at,new.ends_at,'[)')
            and public.ride_is_reservation(r.id)
          order by r.starts_at, r.id
        loop
          v_ans := v_answers ->> v_res.id::text;
          if v_ans is null then
            raise exception 'ride_over_reservation' using errcode = 'P0001',
              detail = public._reservation_question(v_res.id, new.starts_at, new.blocked_until)::text;
          elsif v_ans = 'keep' then
            -- only a שמירת זמן with nobody on it stays under a ride
            if not v_res.holds_time_only then raise exception 'not_authorized' using errcode = 'P0001'; end if;
          elsif v_ans in ('shorten', 'remove', 'join') then
            perform set_config('app.reservation_pending',
              (coalesce(nullif(current_setting('app.reservation_pending', true), ''), '[]')::jsonb
               || jsonb_build_array(jsonb_build_object('res', v_res.id, 'action', v_ans, 'ride', new.id,
                    'from', new.starts_at, 'until', new.blocked_until)))::text, true);
            -- applied right after this row is written (rides_apply_reservation_answers); checked at commit
            set constraints public.rides_no_overlap_per_car deferred;
          else
            raise exception 'not_authorized' using errcode = 'P0001';
          end if;
        end loop;
      end if;
    end if;

    if not new.planning_conflict and coalesce(current_setting('app.day_car_swap',true),'')<>'on' and exists(select 1 from public.rides r where r.car_id=new.car_id and r.id<>new.id and r.status<>'cancelled'
      and not r.draft_hold
      and (not same_window or not r.planning_conflict)
      -- REQ §13.77: consecutive legs of one multi-day series need no turnaround buffer.
      and not (new.series_id is not null and r.series_id is not distinct from new.series_id)
      -- DB3-R: a שמירת זמן over the ride's own time was asked about above (and answered); next to one the turnaround
      -- stays as it was. A שמירת זמן with nobody on it that shares the ride's time was kept there ("לשבץ בכל זאת").
      and not (public.ride_is_reservation(r.id) and v_answers ? r.id::text)
      and not ((new.holds_time_only or r.holds_time_only)
               and tstzrange(r.starts_at,r.ends_at,'[)') && tstzrange(new.starts_at,new.ends_at,'[)'))
      and tstzrange(r.starts_at,r.blocked_until,'[)') && tstzrange(new.starts_at,new.blocked_until,'[)')) then
      raise exception 'ride_turnaround_conflict' using errcode='23P01';
    end if;
    -- REQ §13.161 (b): another request's open draft holds this car + time (checked when the window or car moves; a
    -- new ride is checked when a request is linked to it - ride_requests_respect_draft_holds).
    if tg_op='UPDATE' and not new.planning_conflict and coalesce(current_setting('app.day_car_swap',true),'')<>'on'
       and (new.car_id is distinct from old.car_id or new.starts_at is distinct from old.starts_at
            or new.blocked_until is distinct from old.blocked_until or old.status='cancelled' or old.draft_hold)
       and public._draft_hold_conflict(new.car_id,new.starts_at,new.blocked_until,v_mine) then
      raise exception 'ride_held_by_draft' using errcode='23P01';
    end if;
  end if;
  return new;
end $$;


