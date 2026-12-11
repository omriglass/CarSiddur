#!/usr/bin/env node
// Runner data from the LOCAL debug copy (never production), read-only SELECT: every day's rides per car — destination,
// distance, drive time, start/end (Asia/Jerusalem), adults / kids, stops. First names only (owner approved 2026-12-11).
//   node games/tools/export-runner.mjs  → games/data/runner.json
import { execFileSync } from "node:child_process";
import { mkdirSync, writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const out = path.join(path.dirname(fileURLToPath(import.meta.url)), "..", "data");
const psql = (sql) => execFileSync("docker", ["exec", "-i", "supabase_db_carshare-debug", "psql", "-U", "postgres", "-At", "-v", "ON_ERROR_STOP=1", "-c", sql], { maxBuffer: 1 << 28 }).toString().trim();
mkdirSync(out, { recursive: true });
const json = psql(`
  with r as (select row from ride_rows where row->>'status' in ('confirmed','flagged')),
  x as (
    select (row->>'starts_at')::timestamptz s, (row->>'ends_at')::timestamptz e, c.name car,
      (select p->>'place_id' from jsonb_array_elements(row->'route') p where p->>'kind' = 'destination' and p->>'leg' = 'out' limit 1) dest_id,
      (select count(*) from jsonb_array_elements(coalesce(row->'people','[]')) p where p->>'seat_kind' = 'adult') adults,
      (select count(*) from jsonb_array_elements(coalesce(row->'people','[]')) p where p->>'seat_kind' <> 'adult') kids,
      (select count(*) from jsonb_array_elements(row->'route') p where p->>'kind' = 'stop') stops,
      (select coalesce(json_agg(split_part(p->>'display_name', ' ', 1) order by ord), '[]'::json) from jsonb_array_elements(coalesce(row->'people','[]')) with ordinality t(p, ord) where nullif(p->>'display_name','') is not null) names,
      (select coalesce(json_agg(p->>'name' order by (p->>'position')::int), '[]'::json) from jsonb_array_elements(row->'route') p where p->>'kind' = 'stop' and nullif(p->>'name','') is not null) stop_names
    from r join cars c on c.id = (row->>'car_id')::uuid
    where c.type = 'shared' and extract(epoch from (row->>'ends_at')::timestamptz - (row->>'starts_at')::timestamptz) < 16 * 3600
  ),
  y as (
    select (s at time zone 'Asia/Jerusalem')::date ride_day, x.*, d.name dest, d.distance_km km, d.travel_minutes mins
    from x join destinations d on d.id = x.dest_id::uuid
    where d.name <> 'גבעת חביבה'
  )
  select json_build_object(
    'home', 'גבעת חביבה',
    'cars', (select json_agg(name order by name) from cars where type = 'shared' and retired_at is null),
    'days', (select json_agg(z order by z->>'date') from (
      select json_build_object('date', ride_day, 'rides', json_agg(json_build_object(
        'car', car, 'dest', dest, 'km', km, 'mins', mins,
        'start', round(extract(epoch from (s at time zone 'Asia/Jerusalem')::time) / 60),
        'end', round(extract(epoch from (e at time zone 'Asia/Jerusalem')::time) / 60),
        'adults', adults, 'kids', kids, 'stops', stops, 'names', names, 'stopNames', stop_names) order by s)) z
      from y group by ride_day having count(distinct car) >= 2) q)
  );`);
writeFileSync(path.join(out, "runner.json"), json);
const d = JSON.parse(json);
console.log(`runner: ${d.days.length} days, ${d.days.reduce((n, x) => n + x.rides.length, 0)} rides; sample`, JSON.stringify(d.days[5].rides[0]));
