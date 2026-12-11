#!/usr/bin/env node
// Export the Sadran-duel data from the LOCAL debug copy of production. SELECT only. No people names.
//   node games/tools/export-duel.mjs  ->  games/data/duel.json (gitignored)
import { execFileSync } from "node:child_process";
import { mkdirSync, writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const here = path.dirname(fileURLToPath(import.meta.url));
const out = path.join(here, "..", "data");
const CONTAINER = "supabase_db_carshare-debug";
const psql = (sql) => execFileSync("docker", ["exec", "-i", CONTAINER, "psql", "-U", "postgres", "-At", "-v", "ON_ERROR_STOP=1"], { input: sql, maxBuffer: 1 << 28 }).toString().trim();
mkdirSync(out, { recursive: true });

const json = psql(`
  with q as (
    select (r.depart_at at time zone 'Asia/Jerusalem')::date as day,
           round(extract(epoch from (r.depart_at at time zone 'Asia/Jerusalem')::time) / 60)::int as dep,
           round(extract(epoch from (r.return_at at time zone 'Asia/Jerusalem')::time) / 60)::int as ret,
           (r.return_at::date - r.depart_at::date) as span,
           coalesce(d.name, r.destination_text, '?') as dest,
           (r.adults + r.child_seats + r.boosters) as people, r.trip_type::text as trip, (r.status in ('assigned','merged'))::int as placed
    from requests r left join destinations d on d.id = r.destination_id
    where r.depart_at is not null and r.status in ('assigned','merged','waitlisted','submitted')
  )
  select json_build_object(
    'cars', (select json_agg(json_build_object('name', c.name,
        'seats', coalesce((select max(s.adults + s.child_seats + s.boosters) from car_seat_configs s where s.car_id = c.id), 5)) order by c.name)
      from cars c where c.type = 'shared' and c.retired_at is null),
    'destinations', (select json_agg(name order by name) from destinations where is_approved and name <> ''),
    'days', (select json_agg(x order by x->>'date') from (
      select json_build_object('date', day, 'requests', json_agg(json_build_object('dep', dep, 'ret', ret, 'dest', dest, 'people', people, 'trip', trip, 'placed', placed) order by dep)) x
      from q where ret is not null and span = 0 and ret > dep group by day having count(*) >= 6) y)
  );`);
writeFileSync(path.join(out, "duel.json"), json);
const p = JSON.parse(json);
console.log(`duel: ${p.days.length} days, ${p.cars.length} cars, ${p.destinations.length} destinations`);
