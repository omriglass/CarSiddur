-- REQ item 280 (owner 2026-12-02): a tire fill remembers the car's recommended pressure at that time, so the car
-- history's read-only drawing shows the PSI that applied then, next to each wheel.

alter table public.car_care_events
  add column tire_pressure_front_psi smallint,
  add column tire_pressure_rear_psi smallint;

comment on column public.car_care_events.tire_pressure_front_psi is
  'tire_fill only: the car''s recommended front PSI when the fill was logged (copied by car_care_events_keep_psi).';
comment on column public.car_care_events.tire_pressure_rear_psi is
  'tire_fill only: the car''s recommended rear PSI when the fill was logged (copied by car_care_events_keep_psi).';

-- Every insert path (log_car_care today) gets the values from the car; nobody passes them.
create or replace function public.car_care_events_keep_psi()
returns trigger
language plpgsql
set search_path = public, pg_temp
as $$
begin
  if new.kind = 'tire_fill' then
    select c.tire_pressure_front_psi, c.tire_pressure_rear_psi
      into new.tire_pressure_front_psi, new.tire_pressure_rear_psi
      from public.cars c where c.id = new.car_id;
  else
    new.tire_pressure_front_psi := null;
    new.tire_pressure_rear_psi := null;
  end if;
  return new;
end;
$$;

revoke all on function public.car_care_events_keep_psi() from public, anon, authenticated;

create trigger car_care_events_keep_psi
  before insert on public.car_care_events
  for each row execute function public.car_care_events_keep_psi();

-- Earlier fills: the car's values as of the fill, from the cars audit history — the last change at or before the
-- fill (its "after"), else the state before the first later change (its "before"). A fill from before the car had a
-- recommended pressure at all gets the first value the car was given (the recommendation just was not written down
-- yet), else today's values.
update public.car_care_events e
   set tire_pressure_front_psi = v.front, tire_pressure_rear_psi = v.rear
  from (
    select e2.id,
           coalesce(nullif(then_.snap ->> 'tire_pressure_front_psi', '')::smallint, first_.front, c.tire_pressure_front_psi) as front,
           coalesce(nullif(then_.snap ->> 'tire_pressure_rear_psi', '')::smallint, first_.rear, c.tire_pressure_rear_psi) as rear
      from public.car_care_events e2
      join public.cars c on c.id = e2.car_id
      cross join lateral (
        select coalesce(
          (select a.after from public.audit_log a
            where a.table_name = 'cars' and a.row_id = c.id::text and a.at <= e2.created_at and a.after is not null
            order by a.at desc limit 1),
          (select a.before from public.audit_log a
            where a.table_name = 'cars' and a.row_id = c.id::text and a.at > e2.created_at and a.before is not null
            order by a.at asc limit 1)) as snap
      ) then_
      left join lateral (
        select nullif(a.after ->> 'tire_pressure_front_psi', '')::smallint as front,
               nullif(a.after ->> 'tire_pressure_rear_psi', '')::smallint as rear
          from public.audit_log a
         where a.table_name = 'cars' and a.row_id = c.id::text
           and (a.after ->> 'tire_pressure_front_psi' is not null or a.after ->> 'tire_pressure_rear_psi' is not null)
         order by a.at asc limit 1
      ) first_ on true
     where e2.kind = 'tire_fill'
  ) v
 where e.id = v.id;
