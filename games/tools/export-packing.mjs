#!/usr/bin/env node
// Packing-game data from the LOCAL debug copy (never production), read-only SELECTs: the fleet (car name, seat
// configurations, features) and every real ride's load (adults, child seats, boosters, large luggage, tow hitch,
// merged or not). No person names, no dates. Writes games/data/packing.json.
//   node games/tools/export-packing.mjs
import { execFileSync } from "node:child_process";
import { mkdirSync, writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const out = path.join(path.dirname(fileURLToPath(import.meta.url)), "..", "data");
const psql = (sql) => execFileSync("docker", ["exec", "-i", "supabase_db_carshare-debug", "psql", "-U", "postgres", "-At", "-v", "ON_ERROR_STOP=1"], { input: sql, maxBuffer: 1 << 28 }).toString().trim();
mkdirSync(out, { recursive: true });
const json = psql(`
  select json_build_object(
    'cars', (select json_agg(json_build_object('id', c.id, 'name', c.name, 'type', c.type,
        'largeTrunk', 'large_trunk' = any(c.features), 'towHitch', 'tow_hitch' = any(c.features),
        'configs', (select json_agg(json_build_object('a', s.adults, 'c', s.child_seats, 'b', s.boosters) order by s.adults desc)
                    from car_seat_configs s where s.car_id = c.id)) order by c.name)
             from cars c where c.retired_at is null),
    'rides', (select json_agg(x) from (
      select r.car_id,
        coalesce(sum((s->>'adults')::int), 0) adults,
        coalesce(sum((s->>'child_seats')::int), 0) child_seats,
        coalesce(sum((s->>'boosters')::int), 0) boosters,
        coalesce(sum(case when (s->>'luggage')::boolean and not (s->>'luggage_waived')::boolean then 1 else 0 end), 0) luggage,
        coalesce(bool_or((s->>'tow_hitch')::boolean), false) tow,
        count(s) requests
      from (select row->>'car_id' car_id, row->'served' served from ride_rows
            where row->>'status' in ('confirmed','flagged','merged')) r
      cross join lateral jsonb_array_elements(coalesce(r.served, '[]'::jsonb)) s
      group by r.car_id, r.served::text) x)
  );`);
const d = JSON.parse(json);
const cars = (d.cars || []).filter((c) => c.configs && c.configs.length);
const byId = new Map(cars.map((c) => [c.id, c]));
const rides = (d.rides || []).filter((r) => byId.has(r.car_id) && r.adults + r.child_seats + r.boosters > 0)
  .map((r) => ({ car: byId.get(r.car_id).name, adults: r.adults, childSeats: r.child_seats, boosters: r.boosters,
    luggage: r.luggage, tow: r.tow, merged: r.requests > 1 }));
writeFileSync(path.join(out, "packing.json"), JSON.stringify({ cars: cars.map(({ id, ...c }) => c), rides }));
console.log(`packing: ${cars.length} cars, ${rides.length} rides (${rides.filter((r) => r.merged).length} merged, ${rides.filter((r) => r.luggage).length} luggage, ${rides.filter((r) => r.tow).length} tow)`);
