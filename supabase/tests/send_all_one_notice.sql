-- R24M1 (owner 2026-12-01): "send all" gives each person ONE notice for all the proposals it sends them - one line per
-- proposal with its own answer link; a person with one proposal keeps its usual notice. Transactional (rolled back).
begin;
do $$
declare
  dept uuid:='00000000-0000-0000-0000-000000000001';
  manager uuid:='00000000-0000-0000-0000-000000000102';
  member uuid:='00000000-0000-0000-0000-000000000103';
  other uuid:='00000000-0000-0000-0000-000000000104';
  home uuid:='00000000-0000-0000-0000-000000000010';
  dest uuid:='00000000-0000-0000-0000-000000000011';
  typ uuid:='00000000-0000-0000-0000-000000000021';
  carA uuid:='00000000-0000-0000-0000-000000000040';
  w date:=public.current_week_start()+189;
  dt timestamptz; q uuid; r uuid; i int; res jsonb; n record;
begin
  dt:=((w+1)+time '08:00') at time zone 'Asia/Jerusalem';
  insert into public.weeks(department_id,week_start,phase,open_at,close_at,publish_at)
    values(dept,w,'open',now()-interval '2 days',now()+interval '1 day',now()+interval '2 days');
  perform set_config('request.jwt.claims',jsonb_build_object('sub',manager,'role','authenticated')::text,true);
  -- member: two placed rides (Mon, Tue), each with a shift draft; other: one
  for i in 0..2 loop
    insert into public.requests(department_id,week_start,requester_id,filed_by,destination_id,ride_type_id,depart_at,return_at,trip_shape,status)
      values(dept,w,case when i<2 then member else other end,manager,dest,typ,dt+make_interval(days=>i),dt+make_interval(days=>i)+interval '2 hours','round_trip','assigned')
      returning id into q;
    insert into public.rides(department_id,week_start,car_id,starts_at,ends_at,origin_id,destination_id,driver_id,status,created_by)
      values(dept,w,carA,dt+make_interval(days=>i),dt+make_interval(days=>i)+interval '2 hours',home,home,case when i<2 then member else other end,'draft',manager)
      returning id into r;
    insert into public.ride_requests(ride_id,request_id,role,leg,car_mode) values(r,q,'driver','both','keep');
    perform public.create_proposal(q,r,'shift',jsonb_build_object('depart_at',dt+make_interval(days=>i)+interval '15 minutes',
      'return_at',dt+make_interval(days=>i)+interval '2 hours 15 minutes'),'s'||i);
  end loop;

  res:=public.send_draft_proposals(dept,w,null);
  assert (select count(*) from jsonb_array_elements(res) e where (e->>'ok')::boolean)=3, format('three sent: %s',res);

  assert (select count(*) from public.notifications where recipient_id=member and week_start=w and event='proposal_received')=1,
    'R24M1: one notice for the member''s two proposals';
  select * into n from public.notifications where recipient_id=member and week_start=w and event='proposal_received';
  assert n.data->>'variant'='many' and jsonb_array_length(n.data->'items')=2, format('R24M1: the combined notice lists both: %s',n.data);
  assert n.title_he like '2 %', format('R24M1: the title counts them: %s',n.title_he);
  assert array_length(string_to_array(n.body_he,chr(10)),1)=2, format('R24M1: one line per proposal: %s',n.body_he);
  assert n.body_he like '%'||public.day_date_label(dt)||'%' and n.body_he like '%'||public.day_date_label(dt+interval '1 day')||'%',
    format('R24M1: each line says its day: %s',n.body_he);
  assert not exists(select 1 from jsonb_array_elements(n.data->'items') e where e->>'url' not like '/p/%'),
    format('R24M1: each line has its own answer link: %s',n.data->'items');
  assert (select count(*) from public.push_outbox o join public.notifications x on x.id=o.notification_id
          where x.recipient_id=member and x.week_start=w and x.event='proposal_received')
       = (select count(*) from public.push_subscriptions where profile_id=member), 'R24M1: one push per device, not one per proposal';
  assert (select count(*) from public.notifications where recipient_id=other and week_start=w and event='proposal_received'
          and data->>'variant' is distinct from 'many')=1, 'R24M1: a single proposal keeps its own notice';
  raise notice 'send_all_one_notice.sql: all assertions passed';
end $$;
rollback;
