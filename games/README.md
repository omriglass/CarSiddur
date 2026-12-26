# Games

Small browser games built from the fleet's real data, for fun. Nothing here is part of the app: no build, no
dependencies, not linted or tested by the repo (`eslint.config.js` and `vitest.config.ts` ignore `games/`).

- `rhythm/` — "סידור על הכביש": a rhythm game on an LED bus sign. You stand at the gate: the day's siddur is listed in the intro and
  its rows turn into the notes; a hit sends that car out on time, a miss makes it late, and the result says who was late.
  "Special days" (busiest, one car's big day…) come from `rhythm/days.js`. Each note is a real ride of a real day
  (departure solid, return hollow, a ride with several riders gold); the day is "bent" into a song (busy hours
  stretched, notes snapped to the beat, fills where the day was quiet). Procedural music, or your own song file.
  Keys D F J K (L S for hard, space in the middle for normal), or tap the lanes. `?auto=1` plays itself.
- `packing/` — "תאכלס, מי נכנס?": a packing puzzle (exact fit, loading order through the doors, folding seats, trailer) in an assembly-manual look (3D line art on canvas). Each level is a real ride's load (adults, child seats, boosters, large luggage, tow hitch) to seat in a cut-away car with its real seat configurations; merged rides and "which car fits?" levels, endless made-up levels. Tap-tap or drag; works without data (made-up levels).
- `runner/` — "הטרמפ האחרון": a cel-shaded comic 3D lane runner (own WebGL renderer, no build). Each run is one real ride of a real day (destination, distance, riders = people to collect); finishing a ride unlocks the car's next ride that day. Swipe / arrows to change lane, swipe up to hop; gas, fuel, speed cameras, ramps and a countdown; `window.__runner` is the test hook. Works with made-up rides when `data/runner.json` is missing.
- `duel/` — Sadran duel (split-flap board), `roads/` — road-building game (small towns that fill with houses, each sending only to places of its colour; the main home sends to all; overpasses, jams). See each folder.
- `kart/` — "המרוץ להגשמה": kart racer with the fleet's cars, **version 6.8.1** (tags `kart-v1` … `kart-v6.8.1`; how to put an earlier one back: design doc §13) (a circuit and a real road, 7 computer drivers on four levels, items, a special power per car, fuel), not linked from the extras page. Design: `docs/KART_DESIGN_2026-12.md`. `?lab=1` = test ground for items and powers, `tools/powers.html` = table of all of them, `?tune=1` = live sliders, `?fx=3` = keep all effects, `?light` = the version for old phones; photographs in `img/` are CC0 (`img/CREDITS.md`); `?bench=1` = frame rate of this phone; tests `node games/kart/race/rules.test.mjs`, `race/sim.test.mjs`, `race/sync.test.mjs`, `race/pumps.test.mjs`, `race/toy.test.mjs`, `story/school.test.mjs` (the driving school: every station with every car). Real roads: `tools/map/places/<id>.json` → `node games/tools/map/build.mjs <id>` → `kart/maps/<id>.js` (OpenStreetMap data, ODbL: keep the credit in the track sheet).

## Data

`games/data/` is committed (owner 2026-12-11: the games are published at `/extras/` on the app's site, reached by a
direct link; the detective game shows drivers' real first names, the others no names). Build it from the local debug copy of production
(`npm run debug -- load --all`), read-only:

    node games/tools/export-data.mjs      # rhythm
    node games/tools/export-duel.mjs      # duel
    node games/tools/export-roads.mjs     # roads
    node games/tools/export-runner.mjs    # runner
    node games/tools/export-packing.mjs   # packing (fleet + ride loads, no names)

## Play

Serve this folder (not the repo root — that would expose `.env` files):

    node games/tools/serve.mjs 8097    # also runs the rooms for the kart game on a TV and with friends (open <address>/tv there)

and open `http://<this machine's LAN address>:8097/` on a phone.

## Published as "extras"

`npm run build` copies this folder (minus `tools/` and this file) to `dist/extras/` (the `extras` plugin in
`vite.config.ts`), so every release serves it at `https://<app host>/extras/`. Not linked from the app, not
precached by the service worker, its own Content-Security-Policy in `public/_headers`. `fun/` holds the
self-contained fun pages (year in numbers, the fleet time-lapse).

## The kart race on the internet

`cloudflare/` is a Worker of its own (`kart`), apart from the app: the game's files and the rooms (a Durable Object). Free plan.

    cd games/cloudflare
    npx wrangler@4 dev       # try it here
    npx wrangler@4 deploy    # publish; only when the owner says so
