-- DB3-R follow-up (owner 2026-12-04): the board's drop outside a request's hours onto a שמירת זמן is a shift proposal
-- carrying the Sadran's answer (`payload.reservation_answers`); it is applied together with the ride when the proposal
-- is applied, in the Sadran's name, whoever accepts.
--   1 join, accepted through the link (no session): the reservation is cancelled by the Sadran, its person rides
--   2 keep (nobody on it), "כבר סיכמנו": the ride is placed over it, both stay
--   3 shorten, "כבר סיכמנו": what stays before the ride
--   4 declined: the reservation is untouched
--   5 no answer: sending refuses it (the trial placement asks `ride_over_reservation`) before the member is asked
-- Transactional. Seeded נבו department, Sadran …0102, members …0103/…0104/…0105, home …0010, car …0040.
begin;
create function pg_temp.at(d date, t text) returns timestamptz language sql immutable as $f$
  select (d + t::time) at time zone 'Asia/Jerusalem';
$f$;
create function pg_temp.as_user(p uuid) returns void language sql as $f$
  select set_config('request.jwt.claims', case when p is null then '' else jsonb_build_object('sub', p, 'role', 'authenticated')::text end, true);
$f$;

do $$
declare
  dept uuid:='00000000-0000-0000-0000-000000000001'; sadran uuid:='00000000-0000-0000-0000-000000000102';
  a uuid:='00000000-0000-0000-0000-000000000103'; b uuid:='00000000-0000-0000-0000-000000000104';
  home uuid:='00000000-0000-0000-0000-000000000010'; haifa uuid:='00000000-0000-0000-0000-000000000011';
  typ uuid:='00000000-0000-0000-0000-000000000021'; car uuid:='00000000-0000-0000-0000-000000000040';
  w date:=public.current_week_start()+924; d date; q uuid; res uuid; p uuid; sent jsonb; v_ride uuid; i int;
begin
  insert into public.weeks(department_id,week_start,phase,open_at,close_at,publish_at)
    values(dept,w,'open',now()-interval '2 days',now()+interval '1 day',now()+interval '2 days');

  for i in 1..5 loop
    d := w + i;
    perform pg_temp.as_user(sadran);
    -- a's waiting request 07:00-08:00; the Sadran drops it on the car at 11:00-12:00, outside its hours
    insert into public.requests(department_id,week_start,requester_id,filed_by,origin_id,destination_id,ride_type_id,depart_at,return_at,trip_shape,trip_type,needs_car_at_destination,status)
      values(dept,w,a,a,home,haifa,typ,pg_temp.at(d,'07:00'),pg_temp.at(d,'08:00'),'round_trip','round_trip',true,'waitlisted') returning id into q;
    -- the שמירת זמן 10:00-14:00: b on it for join / declined; nobody on it otherwise
    res := public.edit_ride(jsonb_build_object('department_id',dept,'week_start',w,'car_id',car,'origin_id',home,'destination_id',home,
      'starts_at',pg_temp.at(d,'09:00'),'ends_at',pg_temp.at(d,'14:00'),'served','[]'::jsonb,'notes','ציוד')
      || case when i in (1, 4) then jsonb_build_object('driver_id', b) else '{}'::jsonb end);
    set constraints all immediate; set constraints all deferred;
    p := public.create_proposal(q, null, 'shift', jsonb_build_object('car_id',car,'depart_at',pg_temp.at(d,'11:00'),'return_at',pg_temp.at(d,'12:00'))
      || case i when 1 then jsonb_build_object('reservation_answers', jsonb_build_object(res::text,'join'))
                when 2 then jsonb_build_object('reservation_answers', jsonb_build_object(res::text,'keep'))
                when 3 then jsonb_build_object('reservation_answers', jsonb_build_object(res::text,'shorten'))
                when 4 then jsonb_build_object('reservation_answers', jsonb_build_object(res::text,'remove'))
                else '{}'::jsonb end, 'x');

    if i in (2, 3) then
      perform public.agree_proposal_offline(p);
    elsif i = 5 then
      begin
        perform public.send_proposal(p);
        assert false, 'TEST 5 FAILED: sending without an answer must be refused';
      exception when others then
        assert sqlerrm = 'ride_over_reservation', format('TEST 5 FAILED: %s', sqlerrm);
      end;
    else
      sent := public.send_proposal(p);
      perform pg_temp.as_user(null);   -- the member answers through the link, no session
      perform public.answer_proposal(sent->'party_tokens'->>a::text, i <> 4);
    end if;
    set constraints all immediate; set constraints all deferred;
    select rr.ride_id into v_ride from public.ride_requests rr join public.rides x on x.id=rr.ride_id
      where rr.request_id=q and x.status<>'cancelled' limit 1;

    if i = 1 then
      assert (select status from public.proposals where id=p)='applied', 'TEST 1 FAILED: applied through the link';
      assert (select status from public.rides where id=res)='cancelled', 'TEST 1 FAILED: the reservation is gone';
      assert (select cancelled_by from public.rides where id=res)=sadran, 'TEST 1 FAILED: cancelled in the Sadran''s name';
      assert exists(select 1 from public.ride_passengers where ride_id=v_ride and person_id=b), 'TEST 1 FAILED: its person rides';
      assert coalesce(current_setting('request.jwt.claims', true), '') = '', 'TEST 1 FAILED: the caller is restored';
    elsif i = 2 then
      assert (select status from public.proposals where id=p)='applied', 'TEST 2 FAILED: applied';
      assert v_ride is not null and (select status from public.rides where id=res)<>'cancelled', 'TEST 2 FAILED: both stay';
      assert (select starts_at from public.rides where id=res)=pg_temp.at(d,'09:00'), 'TEST 2 FAILED: the reservation is unchanged';
    elsif i = 3 then
      assert (select status from public.proposals where id=p)='applied', 'TEST 3 FAILED: applied';
      assert (select ends_at from public.rides where id=res) <= pg_temp.at(d,'10:30')
         and (select starts_at from public.rides where id=res)=pg_temp.at(d,'09:00'), 'TEST 3 FAILED: shortened to before the ride';
    elsif i = 4 then
      assert (select status from public.proposals where id=p)='declined', 'TEST 4 FAILED: declined';
      assert (select status from public.rides where id=res)<>'cancelled'
         and (select ends_at from public.rides where id=res)=pg_temp.at(d,'14:00'), 'TEST 4 FAILED: the reservation is untouched';
    else
      assert (select status from public.proposals where id=p)='draft', 'TEST 5 FAILED: still a draft';
      assert (select status from public.rides where id=res)<>'cancelled', 'TEST 5 FAILED: the reservation is untouched';
    end if;
  end loop;
  raise notice 'proposal_reservation_answers.sql: all assertions passed';
end $$;
rollback;
