#!/usr/bin/env node
// Export the "roads" game data from the LOCAL debug copy of production (SELECT only). Writes games/data/roads.json
// (gitignored). No people names: only places, counts, demand profiles and car names.
//   node games/tools/export-roads.mjs
import { execFileSync } from "node:child_process";
import { mkdirSync, writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const out = path.join(path.dirname(fileURLToPath(import.meta.url)), "..", "data");
const CONTAINER = "supabase_db_carshare-debug";
const psql = (sql) => execFileSync("docker", ["exec", "-i", CONTAINER, "psql", "-U", "postgres", "-At", "-v", "ON_ERROR_STOP=1"], { input: sql, maxBuffer: 1 << 28 }).toString().trim();
mkdirSync(out, { recursive: true });
const DEPT = "998ce266-0d83-4fc7-92dd-62f0384efff3";

const raw = JSON.parse(psql(`
 with rq as (
   select r.destination_id, r.week_start, r.status,
          (r.depart_at at time zone 'Asia/Jerusalem') d, greatest(r.adults,1) people
   from requests r where r.department_id = '${DEPT}' and r.destination_id is not null and r.depart_at is not null
     and r.status in ('assigned','merged','waitlisted','submitted','external','denied')
 )
 select json_build_object(
  'home', (select json_build_object('name', h.name, 'lat', h.lat, 'lng', h.lng) from departments dp join destinations h on h.id = dp.home_destination_id where dp.id = '${DEPT}'),
  'homeId', (select home_destination_id from departments where id = '${DEPT}'),
  'cars', (select json_agg(name order by name) from cars where type = 'shared' and retired_at is null and department_id = '${DEPT}'),
  'firstWeek', (select min(week_start) from rq),
  'dests', (select json_agg(x) from (
     select d.id, d.name, d.lat::float lat, d.lng::float lng, count(rq.*) n,
            min(rq.week_start) first_week, avg(rq.people)::float avg_people,
            (select json_agg(c order by h) from (select h, count(*) c from (select extract(hour from d) h from rq q where q.destination_id = d.id) z group by h) y) hours,
            (select json_agg(c order by w) from (select w, count(*) c from (select extract(dow from d) w from rq q where q.destination_id = d.id) z group by w) y) dows
     from destinations d join rq on rq.destination_id = d.id
     where d.lat is not null and d.department_id = '${DEPT}' group by d.id) x)
 );`));

const firstWeek = new Date(raw.firstWeek).getTime();
const dests = raw.dests.filter((d) => d.id !== raw.homeId && d.n >= 4);
// merge destinations sharing coordinates (keep the busiest name)
const byCoord = new Map();
for (const d of dests.sort((a, b) => b.n - a.n)) {
  const k = d.lat.toFixed(2) + "," + d.lng.toFixed(2);
  if (byCoord.has(k)) { byCoord.get(k).n += d.n; continue; }
  byCoord.set(k, d);
}
const total = { hours: Array(24).fill(0), dows: Array(7).fill(0) };
// the json_agg lost the index, so re-query the profiles by place in a second pass
const profile = JSON.parse(psql(`
 select json_agg(json_build_object('id', destination_id, 'h', h, 'w', w, 'c', c)) from (
  select destination_id, extract(hour from d)::int h, extract(dow from d)::int w, count(*) c from (
   select destination_id, depart_at at time zone 'Asia/Jerusalem' d from requests
   where department_id = '${DEPT}' and destination_id is not null and depart_at is not null and status in ('assigned','merged','waitlisted','submitted','external','denied')) q
  group by 1,2,3) z;`));
const out2 = [...byCoord.values()].map((d) => {
  const hours = Array(24).fill(0), dows = Array(7).fill(0);
  for (const p of profile) if (p.id === d.id) { hours[p.h] += p.c; dows[p.w] += p.c; }
  for (let i = 0; i < 24; i++) total.hours[i] += hours[i];
  for (let i = 0; i < 7; i++) total.dows[i] += dows[i];
  return { name: d.name, lat: d.lat, lng: d.lng, requests: d.n, avgPeople: +d.avg_people.toFixed(2),
    firstWeek: Math.max(1, Math.floor((new Date(d.first_week).getTime() - firstWeek) / (7 * 864e5)) + 1), hours, dows };
}).sort((a, b) => a.firstWeek - b.firstWeek || b.requests - a.requests);

writeFileSync(path.join(out, "roads.json"), JSON.stringify({ home: raw.home, cars: raw.cars, destinations: out2, hours: total.hours, dows: total.dows }));
console.log(`roads: home ${raw.home.name}, ${out2.length} destinations, ${raw.cars.length} cars`);
console.log(out2.map((d) => `${d.name}(w${d.firstWeek},${d.requests})`).join(" "));
