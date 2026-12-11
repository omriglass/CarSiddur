# Games

Small browser games built from the fleet's real data, for fun. Nothing here is part of the app: no build, no
dependencies, not linted or tested by the repo (`eslint.config.js` and `vitest.config.ts` ignore `games/`).

- `rhythm/` — "סידור על הכביש": a rhythm game on an LED bus sign. Each note is a real ride of a real day
  (departure solid, return hollow, a ride with several riders gold); the day is "bent" into a song (busy hours
  stretched, notes snapped to the beat, fills where the day was quiet). Procedural music, or your own song file.
  Keys D F J K (L S for hard, space in the middle for normal), or tap the lanes. `?auto=1` plays itself.
- `duel/` — Sadran duel (split-flap board), `roads/` — road-building game (risograph). See each folder.

## Data

Member data never goes into git: `games/data/` is gitignored. Build it from the local debug copy of production
(`npm run debug -- load --all`), read-only:

    node games/tools/export-data.mjs      # rhythm
    node games/tools/export-duel.mjs      # duel
    node games/tools/export-roads.mjs     # roads

## Play

Serve this folder (not the repo root — that would expose `.env` files):

    cd games && python3 -m http.server 8097 --bind 0.0.0.0

and open `http://<this machine's LAN address>:8097/` on a phone.
