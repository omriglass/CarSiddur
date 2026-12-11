#!/usr/bin/env node
// Export the games' data from the LOCAL debug copy of production (npm run debug -- load --all), never from
// production itself. Writes games/data/*.json (committed — served at /extras/, owner 2026-12-11). Read-only (SELECT only).
//   node games/tools/export-data.mjs
import { execFileSync } from "node:child_process";
import { mkdirSync, writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const here = path.dirname(fileURLToPath(import.meta.url));
const out = path.join(here, "..", "data");
const CONTAINER = "supabase_db_carshare-debug";
const psql = (sql) => execFileSync("docker", ["exec", "-i", CONTAINER, "psql", "-U", "postgres", "-At", "-v", "ON_ERROR_STOP=1"], { input: sql, maxBuffer: 1 << 28 }).toString().trim();
mkdirSync(out, { recursive: true });

// rhythm: every day's rides per car (car names, times, head counts — no people)
const days = psql(`
  with r as (
    select row from ride_rows where row->>'status' in ('confirmed','flagged')
  ), x as (
    select (row->>'starts_at')::timestamptz s, (row->>'ends_at')::timestamptz e, row->>'car_id' car,
           jsonb_array_length(coalesce(row->'people','[]')) people, jsonb_array_length(coalesce(row->'served','[]')) served,
           (select p->>'name' from jsonb_array_elements(row->'route') p where p->>'kind' = 'destination' and p->>'leg' = 'out' limit 1) dest
    from r where extract(epoch from (row->>'ends_at')::timestamptz - (row->>'starts_at')::timestamptz) < 20 * 3600
  )
  select json_build_object(
    'cars', (select json_agg(json_build_object('id', c.id, 'name', c.name) order by c.name) from cars c where c.type = 'shared' and c.retired_at is null),
    'days', (select json_agg(d order by d->>'date') from (
      select json_build_object('date', ride_day, 'rides', json_agg(json_build_object('car', car,
          'start', extract(epoch from (s at time zone 'Asia/Jerusalem')::time) / 60,
          'end', extract(epoch from (e at time zone 'Asia/Jerusalem')::time) / 60,
          'people', people, 'merged', served > 1, 'to', dest) order by s)) d
      from (select *, (s at time zone 'Asia/Jerusalem')::date as ride_day from x) z group by ride_day having count(*) >= 3) y)
  );`);
writeFileSync(path.join(out, "rhythm.json"), days);
const parsed = JSON.parse(days);
console.log(`rhythm: ${parsed.days.length} days, ${parsed.days.reduce((n, d) => n + d.rides.length, 0)} rides, ${parsed.cars.length} cars`);
