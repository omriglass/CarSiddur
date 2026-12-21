-- Where a car is at an instant counts only rides that started strictly before it (production 2026-12-21:
-- a multi-day ride carried into the next week starts at Sunday 00:00; `car_start_locations()` asks
-- `car_location_at(car, Sunday 00:00)`, which counted that very ride and answered its destination, so the
-- board and the siddur saw the car "elsewhere" and drew the ride red, and autofill got the wrong start place).
-- A ride starting at the instant has not moved the car yet; every caller asks "where is the car when something
-- starts at T". Same change in `car_location_excluding`.
create or replace function public.car_location_at(_car uuid, _at timestamptz) returns uuid
language sql stable security definer set search_path = public, pg_temp as $$
  select case when exists (select 1 from public.cars c where c.id = _car and c.type = 'temporary')
    then public.car_base_location(_car)
    else coalesce(
      (select r.destination_id from public.rides r
        where r.car_id = _car and r.status <> 'cancelled' and r.starts_at < _at
          and not public.ride_is_reservation(r.id)
        order by r.starts_at desc limit 1),
      public.car_base_location(_car)) end;
$$;

create or replace function public.car_location_excluding(_car uuid, _at timestamptz, _exclude uuid) returns uuid
language sql stable security definer set search_path = public, pg_temp as $$
  select case when exists (select 1 from public.cars c where c.id = _car and c.type = 'temporary')
    then public.car_base_location(_car)
    else coalesce(
      (select r.destination_id from public.rides r
        where r.car_id = _car and r.status <> 'cancelled' and r.starts_at < _at and r.id is distinct from _exclude
          and not public.ride_is_reservation(r.id)
        order by r.starts_at desc limit 1),
      public.car_base_location(_car)) end;
$$;
