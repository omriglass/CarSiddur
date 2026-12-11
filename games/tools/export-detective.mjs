#!/usr/bin/env node
// Detective data from the LOCAL debug copy (never production), read-only: every day's rides per car — the
// destination (name, distance, drive time, position), hours, adults / child seats, a shared ride, and the
// driver's first name (the owner chose real names for the people mode, 2026-12-11 — committed and served at /extras/ with the owner's OK).
//   node games/tools/export-detective.mjs  → games/data/detective.json
import { execFileSync } from "node:child_process";
import { mkdirSync, writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const out = path.join(path.dirname(fileURLToPath(import.meta.url)), "..", "data");
const psql = (sql) => execFileSync("docker", ["exec", "-i", "supabase_db_carshare-debug", "psql", "-U", "postgres", "-At", "-v", "ON_ERROR_STOP=1"], { input: sql, maxBuffer: 1 << 28 }).toString().trim();
mkdirSync(out, { recursive: true });
const json = psql(`
  with r as (select row from ride_rows where row->>'status' in ('confirmed','flagged')),
  x as (
    select (row->>'starts_at')::timestamptz s, (row->>'ends_at')::timestamptz e, c.name car,
      (select p->>'place_id' from jsonb_array_elements(row->'route') p where p->>'kind' = 'destination' and p->>'leg' = 'out' limit 1) dest_id,
      (select count(*) from jsonb_array_elements(coalesce(row->'people','[]')) p where p->>'seat_kind' = 'adult') adults,
      (select count(*) from jsonb_array_elements(coalesce(row->'people','[]')) p where p->>'seat_kind' <> 'adult') kids,
      jsonb_array_length(coalesce(row->'served','[]')) served,
      split_part(coalesce(row->>'driver_name', ''), ' ', 1) driver,
      (select count(*) from jsonb_array_elements(row->'route') p where p->>'kind' = 'stop') stops
    from r join cars c on c.id = (row->>'car_id')::uuid
    where c.type = 'shared' and extract(epoch from (row->>'ends_at')::timestamptz - (row->>'starts_at')::timestamptz) < 16 * 3600
  ),
  y as (
    select (s at time zone 'Asia/Jerusalem')::date ride_day, x.*, d.name dest, d.distance_km km, d.travel_minutes mins, d.lat, d.lng
    from x join destinations d on d.id = x.dest_id::uuid
    where d.name <> 'גבעת חביבה'
  )
  select json_build_object(
    'home', (select json_build_object('name', d.name, 'lat', d.lat, 'lng', d.lng) from departments dp join destinations d on d.id = dp.home_destination_id where dp.name like 'נבו%'),
    'cars', (select json_agg(name order by name) from cars where type = 'shared' and retired_at is null),
    'days', (select json_agg(z order by z->>'date') from (
      select json_build_object('date', ride_day, 'rides', json_agg(json_build_object(
        'car', car, 'dest', dest, 'km', km, 'mins', mins, 'lat', lat, 'lng', lng,
        'start', extract(epoch from (s at time zone 'Asia/Jerusalem')::time) / 60,
        'end', extract(epoch from (e at time zone 'Asia/Jerusalem')::time) / 60,
        'adults', adults, 'kids', kids, 'who', nullif(driver, ''), 'shared', served > 1, 'stops', stops) order by s)) z
      from y group by ride_day having count(distinct car) >= 3) q)
  );`);
writeFileSync(path.join(out, "detective.json"), json);
const d = JSON.parse(json);
console.log(`detective: ${d.days.length} days, ${d.days.reduce((n, x) => n + x.rides.length, 0)} rides; sample`, JSON.stringify(d.days[5].rides[0]));
