# המרוץ להגשמה — kart racer, requirements and design (version 2, 2026-12-22)

**Version 2 (§13) changed driving, edges, powers, light and the code layout. Where §4–§7 and §12 say something else, §13 holds.**

Status: **M2 and the new look built** (§12), not linked from the extras page. Folder: `games/kart/`, served at `/extras/kart/`. Name (owner, 2026-12-12): **המרוץ להגשמה**. `D<n>` = a dilemma for the owner; **Rec** = recommendation, not a decision.

**Decided by the owner (2026-12-12):** WebRTC, but single-player first with a simulation ready for multiplayer (D1);
each phone owns its car (D2); own phone plus a TV, the TV in phase 2 or 3 (D4); realistic landscape (D8, changed 2026-12-12); the cars must
resemble the real cars' make and model (§5.1),
built by a generator in code (D12); the TV is a shared show (D11); a special power per car, from a golden crate (D6); wild items (D7); the victim's phone decides a hit (D3); arcade
physics, fun before realism (D5); the runner's renderer, extended (D9); hyper-realistic evening look and timing-based powers (D8, §6). What a car can do follows from the real car: only a
towing car uses a trailer, diesel cars need their own fuel and need it less often (fuel = stored boost; the wrong one drains it, §6.1) and diesel
cars smoke when they run low on urea (§6.2), the Chery fires from its open roof (§5, §6.1).

## 1. What it is

A short arcade race between the eight shared cars of the fleet. Each car has its own stats, taken from its real
record. Power-ups lie on the track. Up to eight people race each other from their own phones; bots fill the empty
places, so it is also a full single-player game.

## 2. Requirements

| # | Requirement |
|---|---|
| K1 | Playable from a link, no install and no sign-in, on an iPhone or Android phone and on a computer |
| K2 | 8 cars per race, each fleet car at most once; people pick, bots take the rest |
| K3 | A race takes 2–3 minutes (3 laps); from opening the link to driving alone takes under 20 seconds |
| K4 | Multiplayer for 2–8 people: one opens a room, the others join by link, QR or a 4-character code |
| K5 | Your own car reacts at once, however bad the network is |
| K6 | Someone who drops out becomes a bot and can return to the same car; the race never stops for them |
| K7 | Wild: the order can flip until the last bend. Good driving helps, but is no guarantee |
| K8 | No personal data: players are shown by their car's name; nothing is stored on a server after the race |
| K9 | Free tiers only, and no load on the app's Supabase project. If the game breaks or runs out of quota, the app does not notice |
| K10 | 60 frames/s on a mid-range phone, never below 30; resolution drops by itself before frame rate does |
| K11 | Hebrew, large and legible. Own look, names and items, not those of an existing kart game |
| K12 | Each car is recognisable as the real one (body shape, proportions, lights, colour) as a toy version. No maker logos, no licence plates |

Not in scope: accounts, ranking tables, matchmaking with strangers, anti-cheat beyond sanity limits, voice.

## 3. Multiplayer

### D1 — How do the phones talk to each other?

Bluetooth is out: iOS Safari has no Web Bluetooth, and the API connects a browser to a *device*, not to another
browser. A local Wi-Fi server is out too: a page served over https may not open a plain `ws://` connection to a LAN
address, and a browser cannot listen for connections.

| Option | For | Against |
|---|---|---|
| **A. Relay**: WebSocket to a Cloudflare Durable Object, one per room | Works on every network, also home ↔ mobile data. One connection per phone. The room is a natural referee | Every message leaves the house and returns. The room probably runs in Europe, so I guess 60–120 ms phone to phone (**not measured**). TCP: one lost packet delays those behind it |
| B. WebRTC data channels, phone to phone | Same Wi-Fi: usually a few ms. Can drop old packets instead of waiting | Still needs a server to introduce the phones. Fails where guest Wi-Fi isolates devices or on some mobile networks, so it needs A as a fallback anyway. 8 phones = a 28-link mesh or one host phone |
| C. Supabase Realtime | Already there | Free limit is 100 messages/s for the whole project; one race needs more. It would compete with the app's live updates. **Rejected (K9)** |

Both sit behind one small `Transport` interface (`send`, `onMessage`, `rtt`).

**Decided: WebRTC (B), after single-player.** What follows from it:

- A small Cloudflare room is still needed: it introduces the phones to each other, then stays connected as the
  referee (start, item boxes, finish), a few messages a second.
- **Mesh**, each phone to each other phone: 7 links per phone, ~105 small messages/s. The alternative, one host phone
  for everyone, stops for all when that phone gets a call.
- Two data channels per link: position (unordered, never resent) and events (reliable).
- A pair that cannot connect within ~4 s sends through the room instead. Only that pair pays the delay.
- Different networks need a public STUN server, which sees IP addresses but no game data. No TURN server: the room does that job.

**Does the fallback fit the free tier?** Worst case, everyone through the room: 8 phones × 15 messages/s = 120/s. Cloudflare bills 20 incoming messages as 1 request and
outgoing ones not at all: about 1,080 requests for a 3-minute race, against 100,000 a day = **about 90 full races a
day**. Duration: 128 MB × 240 s = 30 GB-s a race against 13,000 a day, so requests are the limit.

**Isolation.** A separate Worker (`carsiddur-games`) with its own deploy. The app's Worker stays assets-only. The
`/extras/*` policy in `public/_headers` gets that one `wss://` host in `connect-src`.

### D2 — Who decides what really happened?

| Option | For | Against |
|---|---|---|
| **A. Each phone owns its car**, the room referees shared things (**Rec**) | No input lag at all (K5). Small: send position, draw the others ~100 ms in the past | Two phones can disagree about a bump. Cheating is trivial |
| B. The server simulates everything; phones predict and get corrected | One truth, fair bumps, no cheating | The simulation runs in the Durable Object for the whole race; prediction and correction are the hardest part of game networking; corrections show as jerks |
| C. Deterministic rollback, only inputs are sent | Best for contact-heavy games; tiny messages | Needs bit-identical maths on Safari and Chrome (`Math.sin` may differ), so fixed-point everything; re-simulating 8 cars several frames on a weak phone |

Friends in one room do not need anti-cheat, and a kart race is mostly about your own line. With A, the room alone
decides: the start time, who got an item box first, finishing order, and who takes over a dropped car.

### D3 (decided: victim) — Whose view counts when an item hits?

With D2-A, on your screen the others are slightly in the past.

- **Victim decides (Rec):** you are hit only if it hit you on *your* screen. Dodging always works. Sometimes a shot
  that looked good passes through.
- Shooter decides: what you aimed at, you hit. Sometimes you are hit after you dodged.

Same rule for car-to-car bumps: each phone pushes only its own car, and sends the other an impulse.

### Decided unless you object

- Simulation at a fixed 60 steps/s, drawing interpolated; state sent 15 times/s in a binary message of ~20 bytes; the
  room bundles all cars into one message. Clock offset from repeated pings, so all start on the same instant.
- Bots are simulated by one phone, picked by the room. Their state is public, so any phone can take over.
- Room: expires 10 minutes after the last person leaves; limits on message size and rate, 8 people, our origin only.
- The simulation is a pure module (no DOM, no clock), so thousands of bot races can run in Node for balancing.
- A fake network (`?lag=120&jitter=40&loss=2`) makes multiplayer testable on one computer.

## 4. Driving

### D4 — One phone each, or one big screen?

| Option | For | Against |
|---|---|---|
| **A. Each on their own phone, held sideways (Rec)** | See far ahead and into bends; two thumbs; can play from anywhere | The road needs room, so labels must be few |
| B. Own phone, upright, as the other games | Consistent; one hand | Narrow view: neighbours and bends are off screen |
| C. One TV or laptop shows the race, phones are controllers | Best party; no car syncing | Needs a big screen; *your* steering now takes the network trip, so it needs WebRTC from day one; split screen for 8 is tiny |

**Decided: own phone, and a TV as well** (phase 2 or 3). Phones are held sideways. The TV joins the same room as one more member. What it shows is D11.

iPhones cannot be rotated by a web page, and many people lock rotation. So the game draws itself sideways inside an
upright page when needed, and turns the touch input to match.

### D11 — What does the TV do?

- **Shared show (Rec):** everyone drives on their own phone; the TV shows a live camera that follows the action, the whole
  rug from above, and the standings. It only listens, so it cannot slow anyone down.
- Split screen: the TV shows each player's view and the phones are controllers. Up to 4 players; steering takes the
  Wi-Fi trip.
- Whole rug: one fixed view from above for everyone, phones are controllers. No split, but a different game (tiny cars,
  other tracks and steering).

**Controls:** gas is automatic. Left thumb slides to steer. Right thumb: one button is **קפיצה / החלקה** (owner): a tap jumps, which
clears holes and cans; held in a turn it drifts, and letting go after a long enough drift gives a short boost. A second button uses
the item (also the special one), a third burns fuel; a quick flick up of the steering thumb does the same (owner: keep both). Keyboard: arrows, space, X, up arrow. No tilt (iOS asks permission, and
it is imprecise).

### D5 — How does the track work inside?

- **A. Closed curve with a width, car moves freely in 2D (Rec):** the curve gives progress, height and wrong-way detection
  cheaply. Shortcuts are separate curve pieces that rejoin. Own arcade physics, ~300 lines.
- B. A physics engine (Rapier, cannon-es): real jumps and collisions, but +0.2–1.5 MB, hard to tune to feel "arcade",
  and more to keep in step over the network.
- C. Car locked to lanes on a curve: easiest to sync, but that is the runner game again.

## 5. Cars

Four stats, 1–5, **12 points each car**, so no car is simply better. Sources: ride count and average ride length (local
copy of production, 2026-12-04), seats, large trunk, tow hitch, roof rack.

| Car | Real car | Fuel | Speed | Accel. | Handling | Weight | Power (D6) |
|---|---|---|---|---|---|---|---|
| ברונו | Mazda 2 | petrol | 2 | 4 | 5 | 1 | **להקת ברונו**: five tiny Brunos cling to the cars ahead |
| שרק | Peugeot 2008 | petrol | 3 | 4 | 3 | 2 | **נחיתת ענק**: leaps, grows, lands with a shock wave |
| חושי | Renault Mégane Grand Coupé | diesel | 3 | 3 | 4 | 2 | **חוש שישי**: slow motion for everyone else |
| ריטה | Ford Focus estate | petrol | 3 | 3 | 3 | 3 | **חור שחור**: swallows cars, which leave through her trunk, behind her |
| סילביה | Renault Arkana | petrol | 4 | 3 | 3 | 2 | **כביש 6**: a private toll road of light over the others |
| מריסה | Renault Mégane Grand Coupé | diesel | 5 | 2 | 3 | 2 | **קיצור דרך**: a gate to drive through, 110 m further on |
| טוסיה | Opel Combo, tow hitch | diesel | 3 | 2 | 2 | 5 | **רכבת נגררים**: three caged trailers (red with boxes, green with poles, blue with tools) that whip and can be let go |
| מישל | Chery, plug-in hybrid, 7 seats | petrol + battery | 4 | 3 | 1 | 4 | **מטח מהגג**: seven rockets, each with a red ring on the road |

חושי and מריסה are the same model: one body, told apart by colour, stats and button.

### 5.1 Real cars as toy models

Models, fuels and colours are from the owner (2026-12-12); all cars are from 2022–2026, so the latest body shapes.

| Car | Model | Colour | Usual flag |
|---|---|---|---|
| ברונו | Mazda 2 | white | blue |
| שרק | Peugeot 2008 | white | green |
| סילביה | Renault Arkana | white | purple |
| טוסיה | Opel Combo | white | orange |
| מישל | Chery Tiggo 8, plug-in hybrid | white | teal |
| מריסה | Renault Mégane Grand Coupé | dark grey | pink |
| ריטה | Ford Focus estate | medium grey | red |
| חושי | Renault Mégane Grand Coupé | light grey | yellow |

Five white cars and three greys look the same at speed. **Decided (owner): no painted accents; the car looks as real as possible.**
Instead each car flies **one flag, on the left rear window** (owner, 2026-12-12: two were too much), as on Independence Day. The
player picks it: the Israeli flag, השומר הצעיר (red, gold emblem and tassels), the pride flag, or one of ten plain colours
(`flags.js`). The map dot takes the flag's main colour. The yellow number plate shows the car's name. Seven bodies are needed,
not eight. Open for multiplayer: may two cars fly the same flag, and what tells their map dots apart?

**Size:** all cars share one scale, so ברונו (4.1 m long, 1.5 m high) is as much smaller than טוסיה (1.8 m high) and מישל (4.7 m long) as in real life.

**Choosing a car:** the car turns on a turntable with its flag; arrows (or a swipe, or the arrow keys) bring the next one. The
neighbours wait on both sides at the same scale, which also shows the difference in size.

### D12 — How are the models made?

| Option | For | Against |
|---|---|---|
| **A. A car generator in code (Rec)** | Each car is ~60 numbers: side outline, width seen from above, windows, wheels, lamps. All cars share one toy style; a few KB in total; no new dependency | Soft compound curves are only approximate. The generator itself is new work |
| B. Blender, driven by scripts | Real subdivision surfaces and bevels; you could also edit by hand | Blender on this computer, binary files in the repo, and a model loader (then Three.js makes sense, D9-B) |
| C. Ready-made models from the web | Most realistic | Mixed styles and licences, heavy files, and exact models (Israeli trims) may not exist |
| D. AI, photo to 3D | Fast first result | Blobby meshes that need cleaning; mostly paid or uploads photos to a service |

**The tool for A:** a workbench page, `games/kart/tools/garage.html`, not published. It lays the model over a side, front and rear
reference picture with adjustable transparency, and shows it turning at race size. What makes a car recognisable, in
order: side outline, window shape, wheel size and position, lamps and grille, colour. Lamps and grille are drawn onto
the body as a texture. References stay local in `.debug/` and are never published.

**Built (2026-12-12):** `carkit.js` (the generator), `tools/garage.html` (the workbench) and all seven bodies in `cars/`
(~11,000–13,500 triangles each, one 1024² picture painted in code). `cars/shared.js` holds the drawing helpers and `car()`,
which lets a body be written in centimetres. Sources: makers' dimension drawings for the Mégane, Arkana and Mazda 2; photos
straightened onto a centimetre grid (from the wheel positions) for the Combo, 2008, Focus and Tiggo 8, so those are less exact.

Shapes chosen: Mégane with the 2020 facelift bumpers, Combo before the 2024 facelift, 2008 before the 2023 facelift, Mazda 2
after the 2023 facelift, Focus after the 2022 facelift, Tiggo 8 Pro. Badges are plain ovals, never maker logos.

### D6 — Stats only, or a trait for each car?

**Decided (owner, 2026-12-12, replaces the separate button): one of the four crates in every row is golden and sparkles.** It holds
the power of the car that takes it, used with the ordinary item button. Which of the four is golden changes after each pick.

Bot races in Node check balance: every car should win 9–16% of the time (even = 12.5%).

## 6. Items

Random crate; the further back you are, the stronger the item. **Most of them need timing or aim (owner):** some are easy, some can be evaded.

**The list of all items and powers** (what, whom, targeting, how to avoid, the closest thing in Mario Kart) is `games/kart/race/powers.js`; `tools/powers.html`
shows it as a table, and the game's help page and test ground read the same file. The numbers are `RULES` in `race/rules.js`.

**Golden powers must be unique and a show to look at (owner, 2026-12-12)**: an ordinary shield or boost is not one. The speed camera only catches cars above
120 km/h, so that plain driving and a slipstream pass and a boost does not.

**Test ground (`?lab=1`, also from the help page):** every item and power on one straight, used by you or on you, with any car, three cameras and slow motion. The computer steers;
jump and shield can be tried.

What is coming at you is announced, with a bar that runs out and "קפיצה!" at the right moment. What you did to somebody shows over the
hurt car itself (its name on an orange label, mud on its body) and as a line beside the map.

**Levels (owner):** קל, בינוני (default), קשה, מטורף. They change the computer drivers' skill, speed, how much they wait for you, and how
often they use items (`LEVELS` in `race.js`). In simulation a steady driver finishes 1st, 2nd–3rd, 5th and 7th on average.

Driving right behind another car also gives a little extra speed, for the same reason.

### D7 — How cruel?

**Decided: wild.** A hit costs about 1.5 s with 1 s of protection after it; the back half gets much stronger items; on
the last lap boxes refill twice as fast. Against bots this can feel unfair, so bots never gang up: at most one aims at
you at a time. All these numbers sit in one config object.

### 6.1 Fuel

**Decided (D13, D14):** fuel is stored boost, like nitro. An empty tank never slows the car: it drives normally, just without
extra boost. The right can adds boost; **the wrong can takes away boost you already had**, with a cough and a puff of smoke.
With an empty tank the wrong can does nothing. Jerrycans lie where you must choose a line.

| | Petrol (ברונו, ריטה, סילביה, שרק, מישל) | Diesel (חושי, מריסה, טוסיה) |
|---|---|---|
| Can | a red jerrycan, "בנזין" | a black barrel with a yellow band, "סולר" |
| Tank | 3 portions | 3 portions |
| One portion | strong and short, about 1 s | a little weaker but longer, about 1.8 s |
| Cans on the track | more | fewer, since diesel goes further |
| Wrong can | lose one portion; a boost that is running stops | the same |

- מישל also fills its tank slowly by drifting (the battery).
- The drift boost stays separate and free, so driving well always pays, even with an empty tank.
- **Firing it:** a button above the drift button, or a quick flick up of the steering thumb (keyboard: up arrow). Both stay (owner).
  The button is the gauge: the outline of the jerrycan or the barrel, filling up with every can.

### 6.2 Urea (diesel cars only)

**Decided:** diesel cars (חושי, מריסה, טוסיה) also need urea, which is much rarer than fuel. When it runs low, the car smokes: this
partly blocks the view and shows everyone, from afar, where the car is. It is the price of diesel's longer boosts.

Proposed details, to tune in M2:

- A full tank at the start lasts about 1.5 laps, so a three-lap race needs at least one refill.
- One blue can, "אוריאה", on the whole track at a time. It moves to another spot after it is taken. Petrol cars drive through it.
- Smoke builds up in steps: light puffs as a warning, then a thick trail. **Speed is never affected.**
- The driver sees a thin haze at the edges of the screen, never over the next bend. Cars right behind get the thick
  cloud, so a smoking car is also harder to overtake (decided: a consolation, and skipping urea on purpose is allowed).
- Seen from afar: a tall dark column over the car, above houses and trees, and a smoke mark on everyone's map.
- A smoking car is visible to מישל's rocket from further away.
- Network: one more timed state ("smoking", two levels). Smoke itself is drawn by each phone and never sent.
- Balance check: bot races must show the three diesel cars inside the same 9–16% win range.

## 7. Look

### D8 — Which look?

**Decided (owner, 2026-12-12, replaces the play mat): hyper-realistic, in the direction of Need for Speed: Most Wanted (2012).** Low evening sun,
bronze light with cool shadows, a damp road that mirrors cars and trees, long shadows, light shafts, bloom, speed blur, tyre
marks, sparks and flames. No look, name or track of that game is copied.

Ground, trees, roofs and sky are now **photographs and scans from Poly Haven, CC0** (free for any use), baked into `games/kart/img/` (1.5 MB,
`img/CREDITS.md`). Trees are 3D scans rendered beforehand as flat pictures, once lit from the front and once from behind; the game mixes the two
by where the sun is. Houses, signs, cans and all cars are still made in code. When a phone cannot keep up, the game gives up resolution
and effects step by step (mirrored scenery first, then bloom and blur) and remembers where it ended. `?fx=3|2|1` fixes the level.

The options weighed at first:

The existing games took: LED sign, split-flap board, assembly manual, comic cel-shading, clay, minimal map.

- **A. Play mat (Rec):** toy cars on a children's road rug of the area. Roads, fields and place names are woven into a
  flat, fuzzy rug; blocks, cushions and table legs stand on it. Cheap to draw, since the ground is mostly one texture,
  and unlike everything we have.
- B. Night: dark road, headlights, glowing signs. Striking and cheap, but tracks look alike and hazards are harder to see.
- C. Early-3D console: chunky polygons, low-resolution textures. Most "racing", most texture work.

### D9 — Renderer (follows D12: generator → A, Blender → B)

- **A. Extend our own WebGL code from the runner (Rec):** ~270 lines, proven on phones, everything is built in code anyway.
  Missing: pitch on slopes, batching of scenery, soft shadows under cars.
- B. Three.js, a copy kept in the repo: shadows, matrices and model loading for free; ~170 KB compressed and the first
  dependency. Better if we ever want real 3D models made in Blender.

**Interface (owner: the flat one did not fit the realistic cars):** real materials instead of flat panels: a speedometer with a needle, buttons of turned metal, backlit amber, a map like a
navigation screen, and item pictures photographed from the game's own models at the start (`icons.js`). The speedometer stays small, under the map. The road is dry, with a few wet patches.

**Podium:** after a race the first three cars drop onto a podium with confetti, beside the table of all eight times.

## 8. Tracks

Invented circuits named after real, frequent destinations, not real road shapes (those are mostly straight).

1. **גבעת חביבה** — short, easy: paths, the dining hall, sprinklers.
2. **חריש** — roundabouts everywhere, going through them either way round.
3. **חיפה** — climbs and hairpins with a fast descent.
4. **תל אביב** — narrow streets, parked cars, traffic.

**D10 — first version:** one track polished until driving feels good, the other three later
(**Rec**; the owner chose single-player before multiplayer).

## 9. Order of work

| Step | Result | Question it answers |
|---|---|---|
| M1 | One track, plain shapes, one car against a ghost | Is driving fun without items? **Stop here until yes** |
| M1b | The garage tool and one real car | Do you recognise it? (D12) |
| M2 | Eight cars, stats, bots, items, fuel (done); the special power per car (done) | Balance, in Node and by hand |
| M3 | The look, all eight models, sound, menus. **First release, single-player** | 60 frames/s on your phone |
| M4 | Multiplayer: room, WebRTC, fallback, dropping out and returning | Real delay, 4+ real phones |
| M5 | The TV | D11 |
| M6 | Three more tracks, a cup of four races | Can move earlier |

From M1 on, the simulation takes only inputs and other cars' states, and a second, fake-networked player runs in the tests, so
M4 adds a transport and does not rewrite the game.

Roughly: M1 is like one of our larger games; the whole is about three or four of them. M4 needs a Cloudflare deploy
of the new Worker, which is yours to approve.

## 10. Risks

1. **Feel.** No document settles it; M1 is for tuning with your thumbs.
2. **Delay** of the fallback is a guess until M4.
3. **iOS:** sound only after a touch, no real full screen on iPhone, and links opened inside WhatsApp may run in a limited browser.
4. **Abuse:** a public relay can have its quota burnt. Only the game would stop until midnight UTC.

Sources: [Durable Objects pricing](https://developers.cloudflare.com/durable-objects/platform/pricing/),
[Supabase Realtime limits](https://supabase.com/docs/guides/realtime/limits),
[Web Bluetooth support](https://caniuse.com/web-bluetooth),
[mDNS in WebRTC](https://datatracker.ietf.org/doc/html/draft-ietf-mmusic-mdns-ice-candidates).

## 11. Still open

1. Names: the game, the abilities and the items are proposals.

## 12. Log

- 2026-12-12: M1 prototype in `games/kart/` (not linked from the extras page): one track, plain shapes, race against a
  ghost. `?tune=1` opens sliders for every driving number; `node games/kart/race/sim.test.mjs` checks the track and the bots.
- 2026-12-12: M2 without the special buttons: `race.js` (pure, seeded) runs eight cars with computer drivers, bumping, seven items, fuel
  and urea; `node games/kart/race/sim.test.mjs 400` runs 400 races and fails when a car wins under 7% or over 18%. Each car has a hidden
  top-speed touch of up to 1.4% (`even`) for this. Computer drivers get up to 7% faster or slower to stay near the person.
  Two modes: a race, and נגד השעון against הבבואה (the earlier ghost). New name and realistic look (D8).
- 2026-12-12: the Mégane got the facelift bumpers and lamps; the other six bodies were built, so every car in the game is its real model.
- 2026-12-12: levels, shield, golden crates with the eight powers, timing and evading, who-was-hurt labels, new can shapes with a filling gauge,
  smooth tractors (moving things are drawn between two steps), and the photographic evening look.
- 2026-12-12: eight new special powers (`effects.js`), the test ground (`lab.js`), metal and glass interface (`dash.js`, `icons.js`), podium (`podium.js`), drier road, camera limit 120.

### Moving parts of the powers (2026-12-12)

- **Trailers** fan out when let go: one to each side of the road and one down the middle. Faded paint colours.
- **Michel:** the glass roof lifts and slides back (0.4 s), seven rockets rise in the opening, the first leaves 0.8 s after the press.
- **Rita:** a swallowed car is inside for 0.85 s. The tailgate swings up, the car flies out of the boot, small at first, and lands 9 m behind her. It cannot be hit or collect anything meanwhile.
- **Car swap:** the rules still move both cars at once; they are drawn dashing past each other for 0.5 s, each on its own side.
- `door` in a car spec (carkit.js) cuts a real opening out of the body: `boot` (hinged) or `roof` (sliding).

### The TV (2026-12-12, first part of multiplayer)

**Decided (owner):** in single-player the phone stays the game; the TV shows the race for everybody else in the room.

- The TV opens `<address>/tv` and shows a QR code and a 4-digit code. Scanning it, or the button "שידור" in the menu, joins the room.
- The phone sends the race 20 times a second (`cast.js`); the TV (`tv.js`) simulates nothing. It plays about 0.15 s later, draws the same
  world, and a director chooses whom to film and from where: mostly the player, cutting to golden powers, hits and the finish.
- The map, the standings, the car picker and the podium show on the TV as well. Both sides reconnect by themselves.
- Rooms (`room.js`) only pass messages on. Today `tools/serve.mjs` runs them on the home network; on the internet the same class needs
  the Worker in `games/cloudflare/` (see below), **not deployed yet**. On the app's own `/extras/` the two buttons are hidden.
- **Published 2026-12-13** (owner's go-ahead): https://kart.carsiddur.workers.dev, Worker `kart` on the same Cloudflare account as the app, free plan. Update: `npx wrangler@4 deploy` in `games/cloudflare`.
- Cast button (owner 2026-12-12: TV browsers are cumbersome): in the "שידור" sheet, on https in Chrome for Android or a computer.
  It opens our `?tv` page on a Chromecast through DashCast, a free public receiver. iPhones have no
  such button in any browser.
- **A TV that cannot draw it gets video** (owner 2026-12-13: "rasterize before sending"). The owner's bedroom Chromecast (Chrome 90, WebGL 1)
  showed black; simplified 3D ran there at 1 picture a second. Now a TV without WebGL 2, or one that stays under 26 pictures a second on the
  lowest settings, loads only `screen.js`: a video and the words over it. The phone that leads draws the director's picture (`director.js`,
  shared with `tv.js`) a second time at 960 × 540, 30 a second, and sends it straight over the home network (`film.js`, WebRTC, VP8, 4 Mbit/s;
  the room only introduces the two). Measured there: 30 a second at this size, 18 at 1280 × 720. If the host leaves, the next phone films.
  Phone and TV must be on the same Wi-Fi. A phone that cannot keep up films 20 a second. `?tv=1234&film` forces it.
- Menu (owner 2026-12-13): sound is an icon, "שידור" instead of "טלוויזיה", no "נגד השעון" button, flags to choose: the three painted ones, blue,
  green, red, white, black (the computer's cars keep the other colours); the bar at the bottom is one row.

### Friends (2026-12-13)

- Up to **eight phones, one per car**. "עם חברים" opens a room: code, QR, link; everyone types a **nickname** (kept on the phone, shown as
  "מריסה (נדב המלך)" over the car, in the standings and on the podium). A car that somebody has is skipped in the picker.
- The lobby lists everyone with their car, and ✓ once they pressed "זה הרכב שלי". The phone that came first is the host: it picks the
  level and the **number of computer drivers** (0 up to the free cars; alone at least 1) and starts. It may start before all are ready.
- Every phone runs the whole race and decides only about its own car; the host's phone also drives the computer's cars (`sync.js`, tested
  by `race/sync.test.mjs` with delay and loss). States go 15 times a second, events at once. One clock, measured against the host.
- A phone that leaves, sleeps or is silent for 3.5 s: the computer drives its car until it is back. If the host leaves, the next phone
  takes over the computer's cars and the TV. The race ends when all people finished, or 75 s after the winner.
- `mp.js` the room on the phone, `room.js` the relay (no names, nothing stored), `tools/serve.mjs` runs it at home,
  `games/cloudflare/` on the internet: a Worker of its own named `kart`, apart from the app. Free plan: an eight-phone race is about
  16,000 messages = 800 of the 100,000 daily requests, so some 100 races a day; over the limit it stops, it does not bill.
- Direct phone-to-phone lines (WebRTC) were left out: simpler, and to be added only if the relay feels slow.
- A cast button on a phone (Chromecast) needs a receiver registered with Google ($5, once). Chrome on a computer can cast the page without it;
  that path is written ("שידור למסך", shown only where the browser offers it, https only) but untested on a real Chromecast.
- Mud: wipers clean the windscreen in four strokes.

### Real places (2026-12-13)

Owner: tracks on real roads round Givat Haviva, same realistic look, recognisable, and later any place at all. First one: **גבעת חביבה – צומת כרכור**, 4.1 km.

- **An open road**, not a lap: one race from start to finish; instead of the lap the screen says "עוד X ק״מ". The old circuit stays. The
  host picks the track in the room; the TV and the other phones load the same one.
- **What is real** (OpenStreetMap): the line of the road, every side road, junction, roundabout and traffic light, outlines of some 650 houses,
  fields, woods, orchards, streams, power lines, bus stops, names on the signs, the water tower. Heights of the ground and the skyline come
  from open height data (AWS Terrain Tiles); the hills on the horizon are drawn 2.6 times too high, the Hadera chimneys 2.2 times.
- **What is invented by rule** (always the same): single trees, crops, straw rolls, how a house looks (tiled home, flat roof with solar
  heater, shed, coop, by the kind of area), the shape of the water tower, the open yellow gate.
- **What is bent for racing**: the road is 12 m wide (owner: 16 m looked too wide), crates stand three in a row, bends are never tighter than 13.5 m, one-way streets may be driven the wrong way, houses too
  near the road move back.
- **Junctions and roundabouts** (owner: they did not look like the real thing, and the gate road meets route 574 at a right angle): a sharp turn
  stays sharp, with the asphalt of the crossing road beside it, so it reads as a junction and not as a bend. A roundabout is a full ring with
  an island (kerb, low hill, olives, arrow boards); the race goes round its right side, the island is solid. Side roads open out where they
  join, without paint, and are closed off with red and white plastic barriers. The build writes where the paving is wider than 12 m and
  where the island stops a car (`edge`, read by `track.js` as `p.ex` / `p.wall`). Rings are a little larger than the real ones.
- **Looking from the air** (`fly.js`): track sheet → "סיור מהאוויר", or `?fly=1&track=<id>`. Follows the road on its own, with a slider for the
  place, three speeds and three heights; or freely by finger, mouse or keys. No race runs meanwhile.
- **Life on the straights** (owner 2026-12-13: "1-3 are all good, just make 3 not too often"): (1) ordinary traffic, oncoming and slow (car, van,
  bus, tractor; `traffic.js`), which pulls out of the shoulder and back, never moves aside, and slows whoever hits it; passing close gives a little
  push. (2) Slipstream: about a second close behind another car, then pulling out, gives a short burst (`RULES.sling`). (3) Roadworks: one lane closed
  for 44 m, solid, in a bit over half of the races and never more than one (`TRAFFIC.works`). Traffic and roadworks follow from the race's seed
  and clock, so all phones and the TV agree without a message. None on the circuit or in a race against the clock.
- **The road has a body** (owner: some height to the road and the kerbs): it lies 0.8 m above the fields (`BANK` in `land.js`) and slopes down
  behind its shoulder; everything that stands or drives there is lifted with it (a fine height picture beside the coarse ground heights, `R.setLand`).
  Kerbs with a paved strip: plain inside the campus, red and white at roundabouts and at junctions with lights.
- **Junctions with lights** are one paved area (`pads`, the outline of all roads that meet there) with crossings and stop lines.
- **One map, several tracks** (2026-12-13): `places/haviva.json` is a region: one download, one origin, and everything that is said about places
  (the gate, halls, cities) once. Its `tracks` add only a name, a way (`via`), a finish and how much traffic. A fix to a shared place reaches all.
- **Harish** (`harish`, 7 km, about 3½ minutes): north from Givat Haviva on 574, east on 6353 past Barkai and over highway 6 (a real bridge on the
  map: the road below goes into a tunnel mouth, `under`), then down דרך ארץ, האחווה, and into the yard of אתגרי העתיד. In a city (`cities`: an
  outline and the name of the main street) `build.mjs` marks every 4 m as street / avenue / main street (`land.town`, `land.gap` = how far the other
  roadway is) and brings the walls in behind the kerb; `city.js` builds pavements, the planted strip with its path, lamps, zebra crossings, arcades
  with invented shops, and blocks of flats whose upper floors step back. Streets and footprints are from the map; looks follow public photographs of
  the street by rule. Traffic there is 0.6 of the usual, without tractors, and one-way on the avenue.
- **A big road below the race road** (motorway or trunk): it lies 7 m lower and runs into a concrete mouth on each side, in line with the road itself,
  both carriageways side by side; the ground goes on over it up to 18 m from the middle of the race road (`under` in the map, `portals` in `city.js`).
- **Short cuts** (`cuts` in a track): a second way that leaves the road and comes back to it. A car in one has a progress `s` beyond the end of the
  road (1000 m per cut); `T.flat(s)` turns it into the place along the road, for ranks and distances. First one: through the shopping centre of
  Harish, right before the roundabout, 319 m instead of 410; about 43% of the computer drivers take it.
- **Ma'anit and back** (`maanit`, 3.3 km, about 1½ minutes) and **Metzer and back** (`metzer`, 10.7 km, about 5 minutes; home through Meiser and the
  woods). A race may use field tracks (`paths: true`: brown earth, dust) and join gaps of the map (`links`). Villages (`village`) have low houses
  and pavements; where the map has no houses they are made up (`fill`). Single buildings known from photographs are in `landmarks.js` (`marks`: the silo and
  vats of Ma'anit, the dining hall of Metzer; seen on Wikimedia Commons, modelled by hand, no picture is shipped).
- **Menu**: one button with the picture of the track, one button for level and number of computer drivers ("קל, 2 בוטים"). Harish is the first choice.
- **Tractor** (`tractor.js`): a model in real proportions with ribbed wheels that turn, and a hay wagon; also the one of the power פקק.
- **Givat Haviva as the owner describes it** (2026-12-13; `begin` and `halls` in `places/haviva.json`): up to the gate the road is one lane without
  any paint (drawn 6.8 m wide; the gravel beside it drives like the road, so racing stays as before). Behind the start line is the parking lot of
  kurkar, whitish gravel. The small houses next to the start are single-storey mobile homes with yellowish rough plaster, behind a waist-high
  fence of oak planks. The gate is a tangerine sliding gate. The dining hall near the gate is one high room under a shingle roof over its main
  part, with flat gables to the main road and to the campus (east and west).
- **Bus stops** stand at a bay: the road widens by 3.2 m, with a red and yellow kerb and paving for 20 m each way; the shelter stops a car (`bays`).
- **The finish** (owner) is near the plant nursery before Karkur junction: the road turns right and down into its parking lot, a greenhouse behind it
  (`finish` in `places/haviva.json`). It stands where the map still has the restaurant אורייתא (owner, 2026-12-13).
- **No street-level photos**: Google Street View may not be copied or traced, and the open collections have none on this road. Photos or a
  dashcam film taken by us would be the way to make single buildings recognisable.
- **Adding a place**: `games/tools/map/places/<id>.json` (name, centre, box, the points the road passes), then
  `node games/tools/map/build.mjs <region> [track]`: writes `kart/maps/<id>.js` (about 270 KB, loaded only when picked) and the list for the menu.
  Then `node games/kart/race/sim.test.mjs 60 <id>`. Source data is cached in `.debug/geo/`.
- The map data is under the ODbL: the credit in the track sheet must stay.
- **Help for who is behind** (owner: through the items, `RULES.help`): from 30 m behind the leader, growing up to 200 m: any crate may hold the
  car's own power (up to half of them), more jerrycans come out of crates, and a fuel boost lasts up to 60% longer. Same for people and
  computer drivers. The person's car itself never gets faster. Before it 22% of road races were won by a car that started in the back half of the grid, with it about 32%.
- Each car has a small trim of its top speed, one for the circuit (`even`) and one for roads (`road`), so each wins about one race in eight.

### After the first evening on the public site (2026-12-13)

Owner: the cast stays on its first screen, its film is choppy, the sound is poor, the podium comes too early, the cars are a little slow.

- **Cast:** the page is now opened *inside* DashCast (`force: false`). Before, it replaced DashCast, so a TV that still showed an old game
  did not hear the next cast. A TV left over from the old version needs its cast stopped once.
- **Film:** whole phone pictures at an even pace (aim 30 a second), simpler effects, 3 Mbit/s, a 0.12 s buffer on the TV. The TV reports every
  2 s what it really shows, and the phone films smaller when the TV cannot follow. Smoothness from a real phone is not measured yet.
- **Sound:** recordings instead of generated tones: `kart/sounds.wav`, made by `kart/tools/sounds.mjs` from CC0 packs (see `img/CREDITS.md`).
- **Speed:** top speed 32 (was 30). Extra speed from fuel fades slowly; a hit, mud or a crash still takes it at once.
- **Finish:** on open roads 6.5 s of the destination before the podium (7 s with friends). The podium stands at the destination: the school, the nursery, the campus.
- **Full screen:** a phone that allows it goes to full screen and lies on its side during a race, so that a finger at the edge does not pull down its
  own menu. iPhones do not allow this for pages.

## 13. Version 2 (2026-12-22)

**Decided by the owner (2026-12-21/22):** keep the golden evening, but without the white sky, the yellow tint and the black shadows. Handling
weightier, in the direction of Need for Speed, which fits the narrow roads; the gas stays automatic. No walls in open country; turns that
cannot be taken must look like it. Roundabouts may be driven either way round. Powers may be reworked freely, except that the themes of
מישל, טוסיה and סילביה (כביש 6) stay. Steering by tilting the phone (replaces "no tilt" in §4). A lesson that explains the mechanics and
lets one choose how to steer. Versions have names, so that an earlier one can be put back.

### Versions

`kart-v1` (git tag) = the game before this rework, as published on 2026-12-13. `kart-v2` = this one. The menu shows the number
(`app/version.js`). To put version 1 back: `git checkout kart-v1 -- games/kart games/tools games/cloudflare games/tv`, commit, deploy.

### Driving (`race/sim.js`, numbers in `FEEL`): **replaced in 2.2, see §15**

- The nose turns, and the tyres pull the movement after it as well as they can hold (`grip`). Asking for more makes the car slide wide
  and lose speed, so sharp bends need the brake. Without steering the car follows the road a little (`assist`, people only).
- **One button:** a tap is a jump (also in a bend); held in a bend it is the handbrake: the car slides at an angle that the steering
  chooses and cannot spin; letting go after a long enough slide gives a push (two levels). Held while driving straight it brakes.
- **Perfect start:** pressing within 0.4 s after "סעו!" gives a push.
- **Good driving fills the tank:** a long slide, a near miss and a jump over trouble are each worth a part of a portion (`RULES.style`).
- **Sign for the next bend** (`app/pace.js`): direction and sharpness, orange = too fast for the bend, red = brake now. Roundabouts have their own.

### Where a car can go (`race/ground.js`)

- **Open country:** no walls. The verge is firm for the first metre, then the field takes half the speed and a third of the grip. More than 46 m
  from the road (less where another stretch is near), or stuck for 1.4 s: back on the road, with 1.6 s of protection.
- **What stops a car is something one can see:** tree trunks, houses, poles, bus shelters, railings along town pavements, parapets on bridges, barriers.
  Bushes only slow it. Close to a railing or parapet a line of light runs along it, yellow, then red.
- **Closed side roads:** barriers right at the mouth, a board of arrows that point where the race goes, no-entry signs and flashing amber lamps.
  Side roads that the map data left open are found and closed too (`forgotten`).
- **Roundabouts:** the whole ring is road. On the far side of the island progress is counted by the angle, so both ways lead on and going round and round
  gains nothing. On about 60% of them an ordinary car keeps going round, the lawful way. Some computer drivers take the forbidden side.

### Items and powers (before → after)

| | Version 1 | Version 2 |
|---|---|---|
| מצלמת מהירות | catches cars above 120 | **gone** |
| ניידת | – | **new:** hunts the next car ahead; outrun it with fuel or leave the road, where it does not follow |
| ממטרה | – | **new:** 34 m of wet road behind you, less than half the grip |
| עדר חוצה | – | **new:** five cows cross before the leader, always with a gap |
| מגן, בור, כדור בוץ, פקק, החלפה, מיכל | | as before |
| ברונו, להקת ברונו | cling and slow | they also drink their victim's fuel for ברונו |
| שרק, נחיתת ענק | wave 46 m/s | wave 62 m/s: it now catches cars that drive away from it |
| סילביה, כביש 6 | steers itself, 4.2 s | one steers oneself, 5 s, a toll gate every 34 m: through the middle = a push |
| טוסיה, רכבת נגררים | 7 s | 8 s, and the trailers stop mud balls and patrol cars from behind |
| מישל, מטח מהגג | a hit spins | also pushes aside whoever is close to it |
| חושי, ריטה, מריסה | | as before |

### Steering and lesson

גרירה (left thumb), הטיה (the phone as a wheel, `app/tilt.js`; how it is held at "סעו!" is straight ahead; the left thumb brakes; needs https, and an iPhone asks
once), כפתורים (two buttons). Chosen in the preferences or at the first station of the driving school (§40). The first race with
version 2 offers the lesson.

### Look and speed

- Sky, light and grading reworked (`engine/shaders.js`); houses, signs and poles near the camera throw real shadows; grass along the road (`world/verge.js`);
  bodies lean, dive and squat; the camera looks into the bend and falls back with speed.
- Sparks, smoke and lamps are drawn in two goes instead of one call each; a corner of a mesh takes 40 bytes instead of 56; what lies to the side of the picture is not drawn.
  **WebGL 2 is required** (a TV without it already gets video).
- `?bench=1` drives half a minute on each of two roads at full quality and shows the frame rate: the way to compare phones and versions.

### Code

`app/` what the player sees and presses · `race/` the rules, pure code · `engine/` drawing · `world/` the places · `scene/` things that move · `net/` friends and TV ·
`sound/` · `cars/`, `maps/`, `img/` data · `tools/`. Formatted with prettier (`games/kart/.prettierrc.json`). Tests: `node games/kart/race/rules.test.mjs` (what version 2 promises),
`race/sim.test.mjs [races] [track]`, `race/sync.test.mjs`.

## 14. Version 2.1 (2026-12-22): powers that want a good driver, and a road worth looking at

**Asked by the owner:** more powers that require skill; the sides of the road are bland, go wild (birds, a youth camp), not repetitive. The ideas were judged by a critic
first. Dropped as too ordinary: hot potato, balloons, a UFO, a dog, a bouncing pita. Rethought: scenery must take part in the race, and one power must need two rivals together.

### Items (`race/duels.js`, looks in `scene/duelview.js`)

| | The skill |
|---|---|
| מטקות | a rally between two cars: jump when the ball arrives; every return is 13% faster |
| דג מלוח | it counts, turns round and slaps every rival who moves the wheel; call it before a bend |
| דרבוקות | five drums on the road, a slalom; each a stronger push, four in a row end in a shock wave; rivals can take them |
| טרמפ | brush the kerb to pick up, brush the other kerb to drop off: full tank, push, golden power; whoever comes first has the passenger |
| חבל גרירה | aim the hook, be pulled, let go while the rope is gold; the steering chooses the side; the victim shakes it off with two jumps |
| נסיעה משותפת | two rivals stay within 10 m for 3.2 s and both are paid |
| ריטה, מישל | a second press now stops a ring that runs up the road (before: automatic) |

About three quarters of what an ordinary crate gives now needs skill (`ODDS`). Second presses go through `act.again`.

### Scenes (`race/scenes.js` = where, which, and the rules; `scene/scenery.js` = life; `world/stage.js` = meshes; `scene/words.js` = texts)

`T.sites` = free places (away from houses, roads, streams, closures), found once per track; nothing is planted there. Each race deals from the seed: one of each kind (only a very long road
repeats), different places, a camp always, never two crowds in a row; unused places get trees. Every phone deals the same hand.

Taking part: the pensioners' marks for a slide (9–10 = a portion of fuel) · straw people as skittles (all ten = full tank) · the water cannon that wets the road 9 s apart and washes
mud off · the bride's bouquet (caught = golden power) · the car nobody brought back to the siddur (about one race in three; full tank and golden power).
Watching: the camp with the leader's name in fire · the film on the lawn, which shows this race · sunflowers that look at the leader · boards that write about the standings · gazelles that race
along · egrets behind a combine · kites shaped like the fleet · the pool · storks, cranes and starlings.

## 15. Version 2.2 (2026-12-22): light steering again, and nothing that stops you

**The owner after driving 2.1:** the heavier steering is much less fun than the lighter one; too many powers make you stop; the shared ride looks like the swap and the rope;
too many words; the roundabout sign confuses. This overrules the "weightier" decision of §13.

- **Steering** is version 1's model: the wheel turns the nose, the movement follows, no tyre simulation. A press always jumps; kept down in a bend it becomes a drift that pays. Open country,
  roundabouts both ways and closed roads stay. Bends hardly need the brake.
- **Hits** cost time but never stop a car. Spin 0.8 s at 62% speed and one can still steer. Fish, matkot and drums knock aside instead (`act.bonk`). After anything that others do to a car
  nobody can touch it for 5 s (`RULES.rest`). Mud, tickets, small Brunos, slow time and the rope slow less. Crates hold more that makes oneself faster and fewer attacks.
- **Measured** (karkur, 20 races, drivers who never hold still or dodge): average 125 → 139 km/h, spinning 3.0 → 0.8 s a minute, time under 65 km/h 4.2 → 0.0 s a minute.
  Version 1 had 125 km/h, 2.3 s and 3.8 s.
- **Shared ride:** a green car-pool lane of diamonds under both cars and passengers who hop between the roofs, one more for each third.
- **Words** (`app/messages.js`): `NOW` = what to do this moment, `TEACH` = twice on a phone and never again, `JOY` = rare. The red banner shows only "קפיצה!", "לא לזוז!", "דלק!". About 64 → 26 words a minute.
- **Roundabouts:** a blue sign with one plain arrow (which way one leaves), and yellow arrows on the asphalt all the way through. Yellow signs only for sharp bends.

## 16. Version 3, first part (2026-12-22): Givat Haviva and Nevo as they are

**Asked by the owner:** the Giva in the kart must look like the real one, with the data of the other game (haviva-world).

- **One way, facts only:** `games/tools/map/giva.mjs` reads that project's data (permit site plan, the owner's house plans, roofs, trees, walks and lawns from the air photo) and writes
  `kart/places/giva.js` (90 KB). After a change there: run it again. No code and no model is shared; its models are too heavy for a phone.
- **A place over the map** (`"place": "giva"` in `places/haviva.json`; `race/place.js`): inside the outline of the place, the ordinary map's houses, footpaths and invented trees go, the real
  ones come. The rules and the picture read the same data, so what one sees is what stops a car, fences included.
- **Room for the race road:** it is 12 m wide where the real one is 4–5. Everything beside it moves out (3.6 m, fading with distance). Nevo's houses stand wall to wall, so each side
  of the street moves as one block: about 9 m south, 5 m north. Along the street this is the one thing that is not true to the place.
- **Built** (`world/giva.js`, picture `world/givasheet.js`): 19 houses of Nevo from their plans (walls, windows, doors, roofs, decks, pergolas), 74 other buildings, by hand after the photos:
  Moreshet, Abba Kovner, Yad Yaari, Golan hall, library, dining hall, art centre, water tower, the glass house of the Kibbutz Movement, hostels, dome; fences, sails, court, Sindiana's yard;
  1,250 trees at their places and heights. Pine and palm are new pictures.
- **Cost:** about 40% more triangles on the campus (200,000 instead of 140,000), a similar number of draw calls. To be judged on a real phone.
- **Fixed on the way:** a car that shook in a corner was never put back on the road, so a race on the Karkur road could go on without it for ever (`still` in `sim.js`).


## 17. Version 3, second part (2026-12-22): toy cars inside Nevo

**Asked by the owner:** a level inside the kibbutz as toy cars: through windows, over roofs, round the houses, a fenced track with ramps and a loop; also outside by the big lawn south of
13–15; a tilt-shift look; sparkles; no traffic. **Decided:** the insides are the real ones, everywhere; mixed track look (orange plastic for ramps, loop and roofs, real floors and
household fences elsewhere).

- **One lap** (3 km of the game = 150 m of the place, about 78 s, two laps): the lawn → the deck of 13 → its living room → out of the side door → up a ramp and through the bedroom
  window of 12 → under its dining table → the loop in the courtyard → the living room of 9 → a long climb past the old building → **a spiral of glass** above the roofs → a dive onto
  the roofs of 14 and 15 → the great jump down to the lawn.
- **Scale 1:20** (`TOY` in `race/toy.js`): a car is 21 cm long, the track 54 cm wide; real doors (80–90 cm) and windows are wide enough. The way is written there in metres of the
  place or of a house's plan. Data: `games/tools/map/toy.mjs` → `places/nevo.js` (whole plans, furniture). Furniture on the way is left out by rule.
- **Up and down** (new for the rules): `T.high(s)` = height of the road; a car leaves the road only where it ends in the air (`fly` in `sim.js`). In the loop the track
  holds the car, steering rests. A place on the ground has one height (`T.lift`), which the renderer adds to everything
  (`R.lift`); where the spiral passes over itself it is the storey the camera is on, and cars on two storeys do not touch.
- **The vista** (owner: somewhere one should see the Giva, perhaps through glass, all the way round): one turn and a half, up to 8.5 m, with the whole of Givat Haviva at its real distance
  around it (`buildGiva` at scale 20, drawn only from up high). No crates or cans there, less tilt-shift, more distance to the camera.
- **The great jump** (owner: scripted, with the camera changing its angle): the camera swings round to the side in the air and comes back behind the car on landing. Nobody has to steer in it.
- **Fun:** strips that push (`pads`), stars worth a little fuel, glitter behind fast and flying cars, lamps round the loop.
- **Look** (`world/toy.js`): tilt-shift in the last pass (`R.tilt`, only at effect level 2 and up); blocks, hose, planks and pickets as edges; toys lying about.
- **Surroundings** (owner: whatever one can see from the roof of 14): Ma'anit's 297 houses, roads and silo, fields, groves, and the real skyline, out of the map (`world/around.js`; the
  look of a house and single trees are invented by rule).
- **Small things** (owner's wishes, `world/toybits.js`): solar water heaters on the roofs (also on the real roads), a colourful baby swing with a teddy on the beam between houses 10 and 12, two
  nests with eggs, bicycles, tricycles, washing on a line, dishes in the sinks, cats on the roofs, flower pots, and about 130 toys beside the way. Ground: brownish green, not yellow; paths
  between the houses: concrete grey.
- **No traffic**, and no traffic jam (פקק) out of the crates here (`calm`).
- **Tests:** `node games/kart/race/toy.test.mjs` proves that the way fits through every wall and lies on the roofs, and that all eight cars finish 24 races.
- **3.3, after the owner's first drive:** the wheels stay on the road down every slope (it was like stairs: the car left the road and landed again at each step); only the great jump lets
  go, and its ramp bends upwards. On the glass the camera looks across the inside of the bend and leans to that side. The loop is filmed from the side. Trees whose crown hung into the way
  or before the camera stand aside or are smaller (`toyTrees`; on the climb after house 9 one filled the whole screen). **A short cut:** off the deck of 13 to the left, narrow, through a
  cardboard box and up to the window of 12 instead of through 13's living room (about 2.7 s a lap; `cuts` now also work on a closed lap and have a height). The podium stands on the deck,
  at its edge, with the lawn behind it.
- **3.4, after the second drive:** the bend comes before the loop, wide, and after the loop it goes straight on into house 9 (a sharp turn right after it was too hard). In the great jump the
  camera looks from the garden's side at the houses and the lawn, and time goes at half speed for every car alike (2.8 s in the air instead of 1.5; `floating` in `sim.js`). Pressing the button on the green and white
  stripe at the end of the roof gives a push that lasts until after the landing (`vault`). The camera goes slowly round the podium. The short cut looks like a gap in the edge of the deck: no orange, no arrow and no line on the map before the ramp. Every support stands on the roof that is
  really there (`roofSpan`), and no rod stands on the glass below. The tall pine by the spiral is small.
- **3.5: no loop any more** (owner: "it doesn't work well"). In the courtyard there is one wide bend from house 12 into house 9; everything above about a loop is history.
- **Open:** how it feels on a phone; the speed there; the TV's cameras do not know heights yet; whether the balance of the cars matters here (סילביה and טוסיה win more often).

## 18. Version 3.6 (2026-12-22): better cars, and damage

**Asked by the owner:** cars that look better; damage (doors, bumpers, windows, mirrors) that is only for the eye, with a switch in the main menu; Tosia's tailgate opens and things fall
out, only right after it breaks; empty child seats in some cars.

- **The shapes and paintings are the old ones** (§5.1). What is new is worked out from them (`engine/carparts.js`): every colour of a painter says what the spot is made of (glass, rough
  plastic, lacquer, lamp, chrome) and how high it lies, so joints and creases catch the light. A new colour in a car spec therefore also chooses a material (`substance`, `relief`).
- **Real windows:** cabin with seats, dashboard, a driver, and child seats in the 2008, Focus, Combo, Tiggo and both Méganes. Wheels with rounded tyres, open spokes and brake discs; shaped
  mirrors; linings in the wheel arches. Cars far away, and all of them on the lowest effect level, are drawn with dark glass and no cabin.
- **Damage** (`app/damage.js`): the rules know nothing of it. From the events (`knock`, `bump`, `hit`, `touch`) each of six zones collects load; at fixed loads (`YIELD`, a little different for
  every car) something cracks, hangs, falls off. Up to five dents a car are pushed in by the shader. Which spot belongs to which part stands in a small picture made from `DOORS`. Parts that fell
  off lie about for 11 s. Every phone and TV works it out for itself, so two screens can differ. The cars stand on the podium as they arrived.
- **Tosia:** a hit from behind opens her tailgate, once in a race; spare wheel, boxes, toolbox, tools, triangle and blanket fall out in the next two seconds.
- **Switch:** "נזקים" in the main menu, on by default, remembered on the phone.
- **Cost:** building all seven models takes about a second longer on a slow phone; drawing about the same number of triangles. To be judged on a real phone.

## 19. Version 3.7 (2026-12-22): both sides of the main street, a wider toy road, turning the podium

- **The other side of the street** (owner: a choice, with the traffic or against it, which also limits whom one can hurt and who can hurt one). In Harish the main street is divided by a planted
  strip. Between every two roundabouts (six stretches, 260–540 m) one may leave the roundabout to the left, past a sign "נגד התנועה", and drive on the other roadway. `race/avenue.js` makes
  these out of the compiled map (`land.gap`); every other town with a divided street gets them by itself. They are cuts (`T.cuts`, `avenue: true`).
  - Traffic there comes towards you in both lanes, more of it than elsewhere; passing it closely gives the usual push. A row of crates stands on every longer stretch.
  - Cars on different sides cannot hurt each other: no power picks, reaches or waits for a car across the strip (`T.apart`, `T.gap`).
  - Computer drivers take it in about a third of the cases. For them it is about 10% slower, with fewer hits on most stretches.
  - A computer driver that has turned round for 2.5 s is put back on the road.
- **Toy road:** 63 cm wide instead of 54 (`half` 6.3), the short cut 42 instead of 37.
- **Podium:** a finger or the mouse turns the camera round it and raises it; it goes on turning a little. In the toy level it also goes round by itself again after a few seconds. It does not
  go into a house (`stands`).
- **3.8, roundabouts** (owner: "very weird"): in 3.7 the other lane ran slantwise over the junctions. Now both roadways run straight into the roundabout, each on its own side of the strip,
  as the real ones do, and one changes over inside it, on either side of the island. An avenue has no paving in common with the race road (`C.rings`, no gates); the tip of the strip is solid,
  with a red and white wall and arrows (`C.noses`). `race/avenue.test.mjs` drives all eight ways through a roundabout and finds hidden edges. Computer drivers who come from the other side go
  on past the island on that side (`roundIsland` in `bots.js`); one that rolls backwards for 2 s is put back on the road.

## 20. Version 3.9 (2026-12-23): one road with two halves, and straight on in Harish

**Asked by the owner:** the other side of the road looked like a service road beside a main road, "while truthfully it is about different lanes"; every road from the gate of the Giva to any destination.
And straight on at the big roundabout of Harish, right after the short cut through the mall.

- **What the map says is now told apart** (`tools/map/build.mjs`, `PAIR`): two directions closer than 10 m (13 m with one lane each) are one strip of asphalt and become one road on the line in the
  middle (outside the Giva, Karkur junction, Metzer). Further apart they are a divided road, and both move outwards until there is room for two whole roads and a strip. The race also drove the wrong
  roadway of road 574 before צומת חריש; a wrong way now costs four times as much in the search for the route.
- **One maker for every roadway** (`ways` in `world/land.js`): race road, other half, fork and its other half get surface, paint, kerb, bank, verge, pavement, shops, hedge, lamps from the same
  functions, mirrored. Nothing about the other half is a special case any more. In town a planted strip with railing and double lamps, in the country a kerbed strip paved in sand colour. All 6 m half.
- **In open country the strip may be crossed anywhere** (`p.soft`), progress stays the same (`flats`); in town one changes sides at the roundabouts.
- **Straight on** (`forks` in `places/haviva.json`): road 6353 through the forest and past the olive groves, 1,892 m instead of 2,012, through a small roundabout, back at the end of דרך ארץ. The real
  course from the map, the look from aerial pictures. It is divided too. Computer drivers: 53.7 s against 56.2 s on the main street.
- Loading the world of Harish: 2.1 s instead of 3.8 (`taken` looks only at near roads). Tests: `avenue.test.mjs`.


## 21. Version 4.0 (2026-12-23): the story, the garage, five more tracks, night

**Asked by the owner:** a single player mode of challenges in a logical order, each a race against somebody who says "you can't beat me"; upgrades and looks after races, with the bonnet open and the
part lit; the car carries over to races with friends, where two may bring the same one; more maps; a part under the ground where one sees the light. "Go wild but polished."

- **Tracks.** Real: Giva – צומת מג״ב – גן שמואל (`shmuel`), road 6 from מחלף עירון to the station after מחלף בקעה (`six`, three lanes, `fast` 1.75), the ring of Harish, two laps (`loop`). Toys
  (`race/toytracks.js`): Nevo by night through the pipes under the lawn (`night`), round the library of the Giva (`campus`).
- **Light.** Up to eight lamps near the car, headlights, glow under cars, darkness under the ground (`R.day`, `R.light`, `R.head`, `R.pits`). Every real road can be driven by night: "לילה" in the
  list of tracks, also for a room (the leader decides).
- **What can be done to a car** (`race/mods.js`): five upgrades of three steps (all together 3.3% faster, about 5 s in a race) and 14 kinds of looks. Drawn by `engine/addons.js`; the garage is
  `app/garage.js`. Money and parts are only on the phone (`app/career.js`, `kart.career`). Every race pays, also with friends.
- **Story** (`story/`): five chapters of three challenges. `data.js` = people, words, goals; `rules.js` = grid, counting, stars (pure); `faces.js` = portraits as SVG with four moods; `app/story.js` =
  map, dialogue, the strip of goals, remarks of the rival when one passes the other, results. Star 1 = the goal, 2 = first place (or something else where that would be the same), 3 = a special one.
  Each lost attempt makes the rival a little slower, up to 4%. Everybody in it is invented. `node story/story.test.mjs 5 0.6` prints how often a middling driver wins each challenge.
- **How the story ends** (owner, the same day: winning a car of one's own, which nobody can take, "is a really bad lesson"; the point of the siddur is to handle this together). The rumour of chapter 1
  promises a car without a queue. It turns out to be the first car of the kibbutz, in parts: every rival has kept one and mentions it when beaten. The player chooses what to do with the key. Keeping
  it: it does not start. Hanging it on the board: everybody brings a part, it runs, and the last picture is its first week in the siddur, with the player on Thursday, "like everybody, in the queue".
  **Keep this meaning in anything added later.**
- **Friends:** a phone sends its `mods`; places on the grid count, not cars, so a car may be there twice (`net/mp.js`, `cast.js`, `tv.js`).
- **Cost:** on effect level 1 on average 103–346 thousand triangles a picture, the ring of Harish the most. Not yet measured on a phone.

## 22. Version 4.1 (2026-12-23): styles, work one can watch, light under the car

- **Seven styles** (owner: many, distinct): clean, sport, rally, track, heavy, future, end of the world (`STYLES` in `race/mods.js`). 14 spoilers, 12 front and 13 rear bumpers, 11 skirts, 14 rims,
  one to three of each style; 18 things for the roof. `engine/spoilers.js`, `bumpers.js`, `rims.js`, `roof.js`, built from `shapes.js` and the measured curves of every body. A part that stands before the
  number plate moves it (`PLATE` in `addons.js`).
- **Decals** (`engine/decals.js`) are a pattern in space: every point of the car asks for its colour by where it is in metres, so nothing breaks where the side meets the bonnet. New: tiger, honeycomb, rust.
- **Work** (`scene/fitting.js`), without people: paint and finish are sprayed, decals and window film rolled on, parts fly in and are bolted (heavy and scrap ones welded), wheels change places on a lift,
  engine parts sink in. The half-finished car: `wipe` in `drawCarModel`, `uCut` in the shader. A tap on any button skips it.
- **Light under the car** (owner: weird while jumping, and round shadows): it lies on the road however high the car flies and grows paler; by day it covers the edge of the car's own shadow.
- **Stickers on the back window** (25; the owner chose all of the sheet they were shown and added the emblem of the Nahal; up to three on a car, free). Round, square and diamond ones must keep their shape: pictures are drawn longer by as much as the view of the garage or the race shortens them (`R.eye`): `STICKERS` in `race/mods.js` (`mods.g`, a list), drawn by `games/tools/stickers/draw.mjs` into
  one sheet, laid on the glass of every body by `engine/stickers.js`. They go when the window breaks and lift with the tailgate. No party politics on purpose; the emblems belong to their owners.

## 23. Version 4.2 (2026-12-23): the paint of the finished story

**Owner:** the ultimate colour may be anything, "just not yellow". "ההגשמה" (`PRISM` in `race/mods.js`) is a mirror that shifts between violet, blue, turquoise, pink and silver with the angle (`prism()` in
`engine/shaders.js`). It takes only the brightness of what it mirrors, so that the evening sky cannot make it yellow. No finish goes over it, computer drivers never wear it; whoever had the gold of 4.0/4.1 has it now.

## 24. Version 4.3 (2026-12-23)

- **צומת כרכור** (owner: "you drive into the משתלה instead of getting to the צומת as it was before"): since 3.9 a wrong way costs more, so the search for the route left the gate of the Giva northwards and made
  a U-turn; rounding tight bends then ate the U-turn and the last 70 m of the road. `gaps` in `places/*.json` = breaks in the strip where a car may cross to the other roadway. The build now stops when the
  road no longer reaches its yard.
- **Cards after a race** always fit the screen: wider first, then smaller (`fit` in `app/story.js`). The list of what a chapter opens in the garage had grown to 25 names; now it says how many, and three of them.
- **Zvika's car** looks as it left the factory (owner: one of the rivals should); all of it is under the bonnet, and he says so.

## 25. Version 4.4 (2026-12-23): money with friends

Races in a room paid from 4.0 on, but by each phone's own level, so that the last could get more than the one before. Now by the level of the room, twice as much as alone and at least 60 (`FRIENDS` in `app/career.js`).

## 26. Version 4.5 (2026-12-23): bumps no longer close the way

**Owner:** bumps are inevitable among toy cars. Dr. Safra's race (`safra`) needed at most ten bumps to go on, about what the computer driver has on average. Now beating her is enough; up to ten bumps is the
second star, instead of the first place. A goal that stands in second (`second` in `story/data.js`) is counted in the strip while driving, also with Maxim, everybody and the Sadran.

## 27. Version 4.6 (2026-12-24): Shira without a compulsory slide

**Owner:** 22 seconds of sliding cannot be done on the road to Harish, it is too straight. Measured: the computer driver slides about 4 s there, and 19 s when it slides at every chance, at the cost of the race.
Beating her is now enough; first place is the second star, 8 seconds of sliding the third.

## 28. Version 4.7 (2026-12-24): the road to Gan Shmuel as it is, real bridges, and nobody gets stuck

**Asked by the owner:** one did not know where one was on the way to גן שמואל; מחלף מגב must look like the trumpet it is, over road 65; Pardes Hanna and צומת כרכור recognisable; the finish in the
shopping centre before the juice factory; the silos of Granot if there are pictures; an underpass below road 6 instead of a wall; no driving inside the ground; walls that lead instead of stopping; a power
that is of no use can be thrown away; bends for drifting on the roof of אולם גולן; nothing between the nursery and the road. **The camera stays as it is** (owner: the best it can be).

- **Crossings** (`tools/map/crossings.mjs`; settings per track in `crossing`: `dig`, `ramp`). Race over a road: its bank is real ground, the road below runs through in the open, and the race stands on a
  deck. The picture of the bank (one byte per 2 m) carries the deck too (`land.decks`, up to 9.5 m), and what lies below it is drawn lower by the same amount (`lifted` in `land.js`). Race under a road:
  the bridge is as long as the bend below it needs, with pillars only where there is room. What hangs below the road goes into the mesh `flat`: it must neither be mirrored in wet asphalt nor throw a shadow on it.
- **Places** (`places/shared.json` = said once for all regions; `emek.json`, `haviva.json`): `marks` (`world/sights.js`: silos, factory, pylon, station, nursery, oak), shops from the map with their
  names (`world/shops.js`), `clear` (no houses there), `alleys` (rows of trees), `soil: "hamra"`, `lot`, `asphalt`, `names` (shown for some seconds while one passes, `whereSign` in `hud.js`). Names on
  buildings have a picture of their own (`world/boards.js`, 48 cells). Orchards are citrus in cut rows. Built after free photographs on Wikimedia Commons (Ambar feed mill, food factory, WikiAir
  flights); none is shipped.
- **Nobody gets stuck** (`race/ground.js`, `race/sim.js`): a wall hit head-on turns the car along it, in the direction of the race, with almost half its speed; round sharp turns and before fences runs a
  smooth wall one does not see (`leadTurns`, `smoothSides`); barriers are wider than the mouth they close, bent like the road or the roundabout, with ends that turn away; the strip of a divided road
  begins with a point. Measured with sloppy computer drivers who make a mistake every few seconds: halts per 10 km before / after: Harish 2.0 / 0.3, ring 1.6 / 0.1, Metzer 0.7 / 0, Ma'anit 4.3 / 0.3.
- **Under the ground:** paving no longer covers the trenches (`dug`, four pieces per trench), the wide pipe is closed round its narrower mouth, the camera stays between the walls. The coarse ground counts
  as a little further away than it is, so it does not come up through the asphalt.
- **Campus:** seven bends on the roof of the Golan hall (6.76 m), about two seconds each; sliding through them is about 11% faster than steering. A race there takes about 75 s longer (time goal now 4:58).
- **Powers:** pressed with nobody to use it on, a person's power is thrown away (`drop`); a computer driver keeps it. **Rivals of the story** hurry half as much when they are behind. Roni's slide: 8 s.
- **Speed:** streaks of air that hang still in the world, from 90 km/h on.

## 29. Version 4.8 (2026-12-24): two shopping centres as they are, and filling stations to drive through

**Asked by the owner:** דוכן גן שמואל more like the real one; the אלונית of עין שמר, north-west of צומת כרכור; filling stations beside the road that one can drive through, with a petrol and a diesel lane between
pumps that fill the tank to the top, only where that is convenient.

- **Looks of shopping centres** (`world/centres.js`; `looks` in the place files says which stands where). `arcade` = Gan Shmuel: halls of grey metal, a covered walk with a bent cream roof on white ribs, a band
  of crimson slats with oval signs, leaning salmon-red walls over a yellow beam. `cream` = Alon Ein Shemer: two storeys of cream plaster between grey pillars, arches, iron balconies, sails over the street.
  Built after photographs on public pages (the cladding company of Gan Shmuel, Harish Hayom, flashnet); none is shipped.
- **Finish** (`finish.path`, `finish.after`): the last 120 m run through the car park along the arcade; the race ends facing the דוכן (`SIGHT.duchan`). Where exactly the supermarket stands in the centre is not on
  the map: its place at the western end is a guess.
- **The Alonit** (`SIGHT.alonit`) stands north of the big car park, by road 6502. The fuel point of OpenStreetMap is in the wrong place (between the shops); the place comes from the outline of the old
  building and from photographs, and the owner said so too.
- **Stations** (`race/pumps.js` rules, `world/pumps.js` looks, `pumps` per track in the place files). The paving widens on one side by 18.4 m: a green strip, the petrol lane, the pumps, the diesel lane; then
  the shop. Passing the pumps in the lane of one's own fuel fills the tank (`filled`), once a visit; the other lane is the wrong fuel, as with cans. Islands come to a point and are solid; behind the lanes is
  a wall one does not see. Computer drivers go in the sooner the emptier they are (`pumpLane`), and never into the wrong lane. Measured, 48 passes each: Harish ring 42 went in, Metzer 33, road 6 26;
  going in costs 0 to 0.4 s.
- **Where:** road 6 (Dor Alon, Magal), the ring of Harish (road 6353), צומת מצר (Delek). Not: Sonol on road 65 (on the side of those who come the other way), Sonol in Gan Shmuel and the Alonit in Karkur (off the road).
- **Road 6** used to end in that station, where fuel is of no use. It goes on for 1.3 km and ends at a toll gate with cameras (`SIGHT.toll`). Maxim's time goal 2:52 → 3:14, the same average speed.
- **Colours:** petrol is green everywhere (lane, boards, hoses, the cans on the road, the gauge), diesel yellow (owner: petrol is usually green, not red).

## 30. Version 4.9 (2026-12-24): a new menu, a short cut through the council of Menashe, and road 65 in one piece

**Asked by the owner:** the other side of the road near גן שמואל was bumpy and not symmetrical, צומת חנה most of all; צומת נרבתה among the names, neighbourhoods in Harish, מצר earlier; the name of a house one drives
into in the toy tracks; a technical short cut without fuel through דור אלון, the council of Menashe and its schools; a menu of three (story, friends, preferences); the car of a challenge chosen right before
the race; a higher top speed on road 6. While it was being built: the house of the council is a landmark and must be there.

- **Road 65** is divided all the way (`split: ["65"]` in the place file: its two directions never become one strip, and holes of the map are filled). Its other half keeps its distance over 84 m to each side
  (`AVENUE.calm`). What the map draws beside it (turning lanes, the road for bus stops) is left out, and ramps lead into the roadway itself (`beside`, `join`). A road below a bridge of the race is drawn as it
  is only near that bridge. Side roads are graded like the race road, and the ground under them is drawn in smaller squares where it is uneven (`uneven` in `land.js`): that was the bumpiness.
- **The short cut** (`cuts` with a `name`; `race/lanes.js`, `world/lanes.js`): 1,533 m instead of 2,654. Left at the lights of road 574, round the forecourt of Dor Alon ("אזל הדלק"), past the council and between the
  school houses, through the car park, round the second roundabout and out at צומת מנשה. No crates, no fuel; top speed × 0.83; six speed bumps that halve the speed of whoever does not jump over them.
  Computer drivers: 61 s against 71 on the road; they take it seldom (0.08 + 0.2 × skill), so that it stays the player's. Such a lane may cross the other half of a divided road (`crossOver` in `track.js`).
- **The council** (`SIGHT.council`): Weinstein Vaadia architects, 1999. After a free photograph on Wikimedia Commons (none shipped).
- **Names:** a way of its own shows its own names; toy tracks name the houses one drives into (`names` in `toy.js`, `toytracks.js`); names appear before one arrives.
- **Menu** (`app/menu.js`, `G.at`): `home` = title and three buttons, `lobby` = a race alone or with friends, `choose` = the car right before a challenge. Everything that can be set is in one sheet, `#prefs`.
- **Road 6:** `fast` 1.75 → 2.2 (basic top speed 207 → 261 km/h). Maxim's time goal 3:14 → 2:37, his own speed × 0.97, and he is now called 300.
- **Loading** is quicker: the nearest place of a road is looked for in squares (`nearest`) and in two steps (`anywhere`). גן שמואל 3.4 → 3.0 s on the same computer.

## 31. Version 5.0 (2026-12-24): Herzl street in Haifa

**Asked by the owner:** a level in Hadar HaCarmel, about Herzl street, after pictures.

- **The ring** (`places/hadar.json`, a region of its own round 32.81, 34.998; build with `build.mjs hadar`): Herzl from הנביאים to בית התעשייה, back on יל״ג and החלוץ, 2.8 km, two laps. The real streets, slopes
  and outlines of 1,736 houses. `close` = how far the houses stand from the asphalt (6.4 m; in Harish 12), `style: "hadar"` = what they look like, `dress` = a house of note: floors, wall, tint, name.
- **Look** after about 35 free photographs on Wikimedia Commons (none shipped): `engine/hadarsheet.js` paints old stone, shutters, iron balconies, blinds and shops into the cells that a new town uses for its
  walls; `world/hadar.js` builds the houses flat along the street (shops that go down with the pavement, awnings, balconies, boilers) and what stands on the pavement (cars, jacarandas, beds, racks of
  clothes, people), and hangs the lamps on wires over the road. Names of shops are made up.
- **Landmarks** (`world/hadarsights.js`): the orange arch of the Carmelit, בית הקרנות and its square, the first house of the Technion on the slope behind it, קולנוע אורה, the great synagogue, שוק תלפיות with
  its stalls, city hall at the end of Bialik, בית התעשייה. Two are guesses: which house was the cinema (the place of the photographer is known, not the house), and that the arches of the synagogue look at
  Herzl street (one source says it is the side of Rabbi Herzog street).
- **For all tracks:** parked cars have a real shape (`world/parkedcar.js`); rings of real streets have as many crates and cans as the open roads (also the ring of Harish).
- **Cost:** 311 thousand triangles a picture on average at effect level 1, the most of all tracks (Harish 247). Not measured on a phone.

## 32. Version 5.1 (2026-12-24): a chapter in Haifa, stairs, rain, the sounds of places, the best moment once more

**Asked by the owner:** of six suggestions all but the third (records and ghosts per track): a story chapter in Hadar, a short cut down stairs, sounds of places, rain by choice next to night, a short replay of the
best slide or jump. While it was being built: the מדעטק, בית הקרנות and the like must look brilliant.

- **Stairs** (`cuts` of `hadar.json` with `flights`, `ledge`, `slope`; `race/lanes.js`, `world/stairs.js`): from Herzl down to HeHalutz beside בית התעשייה, 135 m instead of 280, 6.5 m down. A jump at the top edge
  of a flight (`hurdle`) gives a push of 0.8 s, rolling down (`stairs`) costs a quarter of the speed. Computer drivers: 11.3 s against 12.3 on the road, taken seldom. The race stays flat: `T.ledge(s)` only says
  how high the paving is drawn over the ground, and the car on it.
- **Rain** (`G.rain`, `useTrack(id, night, rain)`, `def.rain`; sent to friends and to the TV like `night`): `R.wet` makes all asphalt shine and mirror, with full hollows and rings in them, `R.pour` draws the drops in one call,
  clouds in the sky shader, spray behind wheels, lightning that thunder follows. Rules: grip × 0.68, in a slide × 0.8, and a slide gathers its push 1.2 times as fast (`FEEL.rain…`). Computer drivers lose
  0 to 3%. Not on the toy tracks or the test track.
- **Sounds of places** (`sound/places.js` makes them from noise and tones, `app/ambience.js` says how near one is): market and its criers, buses, the bell of the Carmelit, cows, birds in green places, crickets at
  night, road 6 from the bridges, drips in the pipes, rain. A train goes by behind Granot (`world/train.js`), 200 m nearer than the real line. Checked by spectrum and level only: nobody has listened yet.
- **Replay** (`app/replay.js`): the last 6 s are kept anyway (`G.prev`); the longest slide over 1.1 s, a flight of stairs or a toy jump is kept with 0.9 s before and after it, and shown after the finish for
  about 5 s, slowed to 0.42–0.7. A slide is filmed from close round the car, a jump from the edge of the road. A touch skips it. With friends it is shown while one waits for the others. The camera of the
  drive is as it was.
- **Chapter 5, "העיר על ההר"** (three challenges, all in Hadar): נביל (falafel, by day; three flights to jump over), תמר (drives the Carmelit; rain), דודו (wild boar department of the city; night and rain). The
  last chapter is now the sixth. Whoever had finished the story keeps everything (`chaptersDone`), and what was won stays open. Tamar has the headlights of ההגשמה. New for the roof: a cable car, a boar.
- **Landmarks** (`world/haifa.js`, after free photographs, none shipped): the MadaTech, the city hall and the market house of Talpiot stand at the head of a stretch of road instead of a street or two away, where
  nobody saw them (`sites` in `hadar.json`: a cleared place, a level terrace, a lawn). בית הקרנות has its walk behind columns, the round hall at the corner and its square; קולנוע אורה a neon tower and a lit
  roof; the great synagogue coloured windows on the side one sees first (made up). At night they are lit from below (`pull` of a lamp).
- **Walls of stone** (`engine/stone.js`; owner: many houses are historical and clad in stone, and it looked like brick): a relief that repeats every 4.3 m, made once in code: courses of 25 to 40 cm, stones that bulge
  out of their joints. What is stone in the sheet of walls is 0.8 opaque (hewn) or 0.66 (sawn: larger, flatter); there the shader for walls (`M == 6`) looks once more into a picture, in metres along the wall, and lets
  the sun, the sky and the lamps fall on each stone. Only where a place has it (`R.stone`). Measured on a computer: 0.4 ms of 11 at 1688 × 780. Cornices, string courses, sills and lintels are real edges.
- **Carmelit** (`HADAR.carmelit`): the entrance after the photograph, one and a half times as large; three stations: הנביאים where it is, הדר – עירייה beside the city hall, מסדה beside the MadaTech (really further
  up the hill).
- **No parked cars** in Hadar (owner: odd on the pavement, and on the road they would be in the way). With that the track draws about as much as in 5.0: 354 thousand triangles against 343 (effect level 1,
  twelve places).

## 33. Version 5.2 (2026-12-24): Hadar as a loop through its real streets, and a light version for old phones

**Asked by the owner:** the rivals of Haifa a little slower; the MadaTech, the Carmelit and the city hall did not stand as they really do, and the street was not to be recognised; less straight on: through Hassan
Shukri, round the Memorial Garden, down Ma'ale HaShichrur (מסדה would have been fine too: it lies on the other side of Balfour and would add about 1.5 km, better a track of its own); החלוץ was bumpy and twisted
the cars; a less flashy version for old phones, for every track (lower priority).

- **The loop** (2.85 km, two laps, 50 m between its lowest and highest place, up to 14% steep): Herzl, Balfour past the MadaTech, Pevzner, Haim Weizmann, Herzl, Yehiel at the Talpiot market, HeHalutz, Baerwald, the
  roundabout with the brothers, Hassan Shukri before the city hall, Ma'ale HaShichrur, up beside the Memorial Garden (steps in reality, the one invented piece of road: 54 m), Omar al-Khayyam, Hassan Shukri,
  HaNevi'im. Everything of section 32 that had been moved stands in its real place and looks the way it really looks: outlines from the map, fronts after about 50 photographs of the streets on Wikimedia Commons.
- **The short cut** is now the real stairs named after Hillel Yaffe: Jerusalem street, four flights down across Nordau, along Herzl past the Ora: 442 m instead of 596, 1.8 s quicker for computer drivers.
- **New:** the Clock House, the Memorial Garden with its pool, the old ficus trees of Hassan Shukri, the stone wall and the blue board on Ma'ale HaShichrur, the towers on the skyline, painted dinosaurs before the museum.
  Streets where people only live (`quiet`) have garden walls and hedges instead of shops. Not in it any more: the great synagogue and בית התעשייה (off the loop), the מסדה station (350 m up the hill).
- **Bumps:** terraces and side streets pulled at points of the ground that also carry the race road. Now nothing moves a point nearer than `clearOf`; the ground of Hadar is measured every 8 m instead of 12.5, and inside
  a bend its height is a mean (`profAt`). And cars are stiff: `R.stiff` lifts a whole car by one plane, where every corner of it used to follow the ground by itself (all tracks).
- **A roundabout the race only passes** (`by`) is not driven round: a computer driver once went round it for ever.
- **Light version** (`LIGHT` in `page.js`, `R.frugal`; preferences: גרפיקה אוטומטית / קלה / מלאה): no effects over the picture, no smoothed edges, 0.62 of the resolution, about two thirds of the distance, a third of the
  sparks, no shadows of houses. Automatic switches to it by itself, from the next time on, where a phone stayed too slow with everything else given up. Measured: 40 to 60% fewer triangles, 62% fewer points. Not tried on an old phone.
- **Rivals:** נביל, תמר and דודו about 2 to 4% slower, and less skilled.

## 34. Version 5.3 (2026-12-24): the lower town, a net of real streets, road 6, everything loaded once

**Asked by the owner:** at Beit HaKranot the road to Balfour looked as if it were Herzl; the house itself was mirrored; the way up beside the Memorial Garden out, on instead through HaMeginim, HaTsiyonut and Khoury
street (an alley); the net of roads better; enough glass on the tower of the prophets; road 6: the acoustic wall towards Harish, and something wrong at the interchange; everything loaded at the start and kept, with a splash picture.

- **The loop** is now 4.1 km (two laps, about 3:20), 83 m between its lowest and highest place: as in section 33 as far as Ma'ale HaShichrur, then down to Shivat Zion, HaMeginim, round the roundabout to Ein Dor, HaTsiyonut,
  Khoury, HaNevi'im. No invented piece of road any more. The real junction of Herzl and Balfour is driven (it used the slip road before), so Herzl is seen to go straight on.
- **Net of streets** (`sideStreets` in `world/hadar.js`; `trim`, `wide`, `narrow`, `parts` in `tools/map/build.mjs`): pavements, kerbs, crossings, parked cars and trees on every side street; short pieces are no longer
  dropped; a house in the way is cut along the street and not pushed into the street behind it; main streets have their real width (`wide`); a roundabout drawn in several pieces is one (also without a name); Khoury is a
  lane (`narrow`: 7.8 m of asphalt, houses close by, no middle line); the ground of the city is concrete with a garden here and there.
- **By hand** (`world/downtown.js`, `haifa.js`; about 90 more photographs on Wikimedia Commons looked at, none shipped): Beit HaKranot in its three real parts (high block and round hall at the HaNevi'im end, long wing with
  its gallery, wing on Balfour); the tower of the prophets in steps of mirror glass (`dirt: -1` in the paint shader = a wall of mirrors); St. Elijah, St. John, St. Louis, St. Luke; Beit Salim Bey; Beit Magdalani's turret; palms on
  the squares; a mural, a mosaic wall, washing, pots and stalls in Khoury; old quarters (`old`) with arched windows and shutters; the Shrine of the Bab and the Panorama towers on a Carmel of its true height.
- **Road 6:** the wall (`acoustic`), a bridge with a real roadway, ramps that run along and merge. The bridge to Harish was called מחלף עירון; that name now stands at the real one. By OpenStreetMap there are still no ramps at Harish.
- **Loading** (`boot.js`, `sw.js`, `tools/files.mjs`): the page fetches every file once (5 MB) with a bar over a picture by chance from `img/splash/` (never the same twice in a row; a file put there takes part by itself), keeps them by the hash of their content and starts from the phone after that, also offline; a new
  version fetches only what changed and is used only when complete. The same picture stands while a road is being built. Over plain http (home network) and on old TVs nothing is kept. The owner makes the pictures (1600 × 900 or larger, same name).
- **Cost:** small things (`fine`) are only drawn close by: 560k triangles on average in Hadar, as before.

**5.3.1 (same day).** The MadaTech, the city hall, the Memorial Garden and the Talpiot market lay 32 m under the ground: the height of a terrace was counted from the lowest place of the race, and that moved when the race went
down to the lower town. Heights of terraces and marks are now metres above the sea (`asl`), and the build stops if a terrace is more than 9 m off its ground. The Baha'i gardens ran down the wrong diagonal: now they stand
in line with Ben Gurion avenue on the real slope (`slope`, 40 × 80 m), with terraces, arcade, drum and dome after photographs, woods and houses beside them.

## 35. Version 5.4 (2026-12-25): a keyboard and a controller drive for real

**Asked by the owner:** WASD on a computer, a controller, therefore no automatic gas there, and a reverse gear; keys that one can choose.

- **What one plays with** (`by.with` in `app/input.js`: touch, keys, pad) is whatever was touched last. On a phone nothing has changed: the gas is always down (`input.gas` is missing). With keys or a controller `input.gas`
  is 0 … 1: it stands, rolls when the pedal is let go, brakes, and a brake kept down puts it in reverse (`gear` in `race/sim.js`: th = where it looks, mv = th + half a turn, v stays above zero; 9 m/s at most). Full gas is the
  same race as a phone's, to the last digit (`race/pedals.test.mjs`). A push (fuel, pad, drift) carries the car without gas. Who has pedals is only put back on the road after 2.4 s of useless gas.
- **Keys:** W A S D or the arrows, space = jump and drift, E = item (X, Enter too), Shift = fuel (Q too). **Controller** (`app/pad.js`): RT gas, LT brake and reverse, left stick or cross, A (RB) jump and drift, X (LB) item,
  B (Y) fuel, half a second of View leaves the race; it shakes on hits. In the menus: stick or cross, A, B = back, LB / RB = another car. PlayStation controllers show their own signs.
- **Choosing** (`app/bindings.js`, preferences: מקשים ושלט): a key that did something else swaps with it; kept on the computer (`kart.bind.keys`, `kart.bind.pad`).
- The display shows which key a button is, and who has not found the gas is told. The camera did not change (backwards it keeps looking forward).

## 36. Version 5.5 (2026-12-25): Givatayim, the quarter of the first ones and the diamond exchange

**Asked by the owner:** a map round שכונת הראשונים that starts in דב פרידמן.

- **The loop** (2.57 km, three laps, about 3:25, almost flat): Dov Fridman, HaRishonim, Schneiderman square, Borochov, Arvei Nahal, Ariel Sharon between the towers, under Jabotinsky along Begin, round the diamond exchange
  (Tuval, HaYetsira, Abba Hillel past the Moshe Aviv tower), HaMaayan. One short piece is invented: 54 m where the real way dives under Jabotinsky. **Short cut:** through the Diamond Garden, 141 m instead of 182, with two humps.
- **Region** `places/givatayim.json`, style `hadar` with `look: "dan"`: the same streets, pavements and parked cars, but houses of white and grey plaster, many on pillars, no stone, no Carmel; own names over the shops.
- **Towers** (`world/towers.js`): every house of twelve floors or more has its outline and height from the map (or from `dress`), fronts of seven kinds; the glass is the mirror of 5.3, one picture of 12 m by four floors laid over
  and over, so that forty towers are a few thousand triangles; by night windows are lit. By hand: Moshe Aviv (235 m, the rim lights up green), the Azrieli towers on the horizon, the house of Schneiderman, the glass bridge of the exchange.
- About 420k triangles on average.
- **Computer drivers** that lay against an island with the slide button down were never put back (all tracks): fixed in `stepCar`.

## 37. Version 5.6 (2026-12-25): the streets as they are, no waiting, Pnina

**Asked by the owner:** the streets of the Givatayim map were hardly recognisable; the home for the elderly in Dov Fridman above all (after the owner's photographs); no more loading when a car or a map is picked; a lower top speed in Haifa; what a car was tuned with must show in its stats; a new car, Pnina, like Bruno, with a style power of her own.

- **Streets with a face of their own** (`world/danstreets.js`, `streets` = [[from, to, style] …] in the map file): paving, garden wall or hoarding or rail, hedge, the row of trees, what grows in the gardens, wooden poles with wires, bins, benches, motorcycles. Dov Fridman: washed gravel walls, dense gardens, wires; Borochov: a roof of ficus trees and the brown signs of the old quarter; Ariel Sharon: a building site; Begin: palms, green rails, red slabs; the exchange: dark and light slabs, trees in steel boxes; Abba Hillel: palms and black rails. After geotagged photographs on Wikimedia Commons and Panoramax (only looked at, none is shipped).
- **By hand:** the home for the elderly on the corner (steps, ramp with blue rails, the wing over the bins, the old house with wooden eaves and banana plants) with two people who wave at whoever passes; no sign, name or address of it anywhere. The empty Mamluk pharmacy, the bridge of the diamond exchange, the car park at the foot of the Moshe Aviv tower. More fronts for towers: stone, pink granite, white ribbons, green glass. The water tower of Borochov is 350 m off the route and the place of the synagogue Ohel Moshe is not known to the map: neither is built.
- **No waiting** (`app/worlds.js`): `buildLand`, `buildToy` and the track are generators; a world is built on a desk of its own (`R.bench()`) beside the one on the screen, 7 ms in every picture, and stays on a shelf (up to 360 MB of graphics memory on a phone, 190 on a weak one, 1500 on a computer; the longest unused goes first). Built ahead: the picked map, the road of the next challenge of the story, on a computer all of them (about 25 s). Whoever starts before that sees the splash picture, and the rest is built at full speed. Nothing is built ahead during a race. On a phone four times slower than the test computer: 8 s for Givatayim while one goes on choosing.
- **Haifa:** `pace: 0.82` in the map file: top speed × 0.82 for everybody, traffic too (a race takes about 4:25 instead of 3:38). The opposite of `fast` on road 6.
- **Stats** (`gains` in `race/mods.js`): one scale for the menu and the garage; amber = the car, green with a number = the garage, pale = the next step.
- **Pnina** (Mazda 2, pearl white, the numbers of Bruno; ninth in `CARS`, a race still has eight places: `SEATS`). **String of pearls** (`pearls`): 8 s in which every trick strings a pearl and pushes (jump, slide, overtaking, near miss, slipstream, dodge; never the same twice in a row); eight = a full tank and a long push. When the time is up, or at a second press, the string breaks and the pearls roll over the road: whoever drives over them slides for a second, a jump or a shield saves. Found by some hundred races: she wins about as often as the others.

**5.6.1 (same day).** 5.6 drew the ground at the heights of whichever map was built last: a race on a map built earlier ran under the ground. The heights, the picture and the banks of the map in use are now laid out again after every build and at every change (`lay` in `engine/gl.js`). **Lesson:** a world built ahead must be driven after others were built (many maps, mixed order), not only right after itself. New loading pictures by the owner.

## 38. Version 6.0 (2026-12-25): a new look, springs, a sunny film

**Asked by the owner:** polish everything: the screens ("the UI is atrocious"), the tracks, animation, performance. Direction chosen by the owner: like the loading pictures, a sunny animated film.

- **Screens** (`styles/base.css`, `menu.css`, `race.css`, `story.css`; the old `style.css` is gone): cream cards with a thick white edge, buttons like toys that go down when pressed, dark blue letters, a logo drawn as SVG, small pictures (`#i-…` in `index.html`, `pic()` in `app/page.js`) instead of words where a picture says it (back, close, sound, garage). Font: Fredoka (OFL, 38 KB, Hebrew and Latin). **Everything is measured in rem**; `layout()` in `app/game.js` makes the root as large as the screen allows, so a phone and a wide screen show the same picture (before, a computer showed tiny letters); `data-tight` = the smallest phones.
- Track cards show the place itself (`img/tracks/<id>.webp`, taken in the game); the story is a road over hills with signs beside it; how to play is eight short tiles instead of paragraphs; the workshop is a bright kibbutz garage with open doors on the fields; coloured podium; icons of the items on bright grounds; speedometer, map and fuel gauge redrawn.
- **Light** (`engine/shaders.js`): golden and green fields, bluer sky with white clouds, greener leaves, cleaner asphalt with fewer damp stains, more colour in the final picture, less darkening at the edges, brighter nights. Anemones, crown daisies, lupins and cyclamens beside the country roads (`world/verge.js`).
- **Movement** (`springs` in `app/view.js`, `squash` in `engine/carkit.js`): real springs that shoot over and swing back; a car is stretched when it leaps and squashed when it lands, leans further, revs on the line; the chosen car hops onto its table; numbers, places and items jump in; three coloured bands sweep between the places (off with "reduce motion"). The camera has not changed.
- **Performance:** a vertex array for every mesh and no number said twice to the graphics card (about 15% less work for the page in every picture); mirrors, plates and undersides of distant cars are left out; the little map draws its road once; names over the cars are layers that are only moved. About 2 ms of script in every picture on the test computer.
- Checked: all tracks, light graphics, night and rain, an upright phone and four sizes of screens (568 × 320 … 1440 × 810), keyboard, controller, two devices in a room, offline. Not tried: a real phone, a real controller, sounds by ear.

**6.0.1 (same day).** A calmer turntable. Never published by itself.

## 39. Version 6.1 (2026-12-25): cool, not childish

**Asked by the owner:** the turntable was too bright, and the new look a bit childish: "good in general but should be cool rather than childish". What was good stays (order of the screens, sizes in rem, light, speed); what looked like a toy shop is gone: bubble letters, glossy buttons, thick white frames, pastel floors, bouncing.

- **The look** (`styles/*.css`): dark glass over the picture, plates cut at an angle (`--lean`, a skewed `::before` behind upright content), one hot orange (`--hot`) for the one thing to press, white for what is chosen, gold only for the first place, stars and the golden box. Nothing bounces: short, fast movements (`--quick`). Two dark bands and an orange one cut between the places.
- **Letters:** Noto Sans Hebrew, narrow, heavy and slanted for titles, buttons and numbers, upright for text; called `Race` in the page so that it does not touch the letters painted on signs. Cut down to what is used: 27 KB for both files (`fonts/`). New logo of the same letters with orange speed marks.
- **On the road:** a rev counter of strokes that turn orange under a push, a big slanted place number, a thin line under each goal of a challenge that is green or red, flat fuel can, dark drift button that lights up orange and then red.
- **The workshop** (`scene/workshop.js`): concrete, a black board of tools, strips of light, a polished floor that mirrors, a graphite turntable with an orange line, and outside the doors the last light of the day with hills, cypresses and the water tower (one painted picture, made in code, that shines by itself). **The front page and the choice of a car now stand in it** instead of the yard with the lawn (`drawPicker`); the yard is only left for the podium of the test track.
- **People of the story** (`story/faces.js`): drawn like a poster, with a hard light from the left (`two()`: one slanted line over the whole picture), straight brows, narrower eyes, no red cheeks.
- Podium of graphite with an edge of gold, silver or bronze; icons of the items on dark blue and violet; crates hover and turn slowly; cars are stretched and squashed much less (`squash` × 0.4); colours a little less strong, shade a little deeper. New pictures for the track cards. The camera has not changed.
- **Petrol is red again** (owner, same day; it had become green in 4.8): the can, the gauge, the boards and the lanes of the filling stations, the help. Diesel stays yellow.
- **The fuel gauge** showed the portion that good driving is still filling (`batt`) in the same colour as fuel, so there seemed to be something left that could not be burnt. Now only whole portions are in colour; the one that is filling is a pale shadow, and the gauge jumps when it is whole. The three portions take equal parts of the can.
- **Fixed:** after a race the big place number stayed over the menu, the story and the garage (since 6.0).
- **Checked:** every screen at 568 × 320, 844 × 390 and 1440 × 810; nine maps built ahead and raced in mixed order; all tracks by day, two by night or in rain; light graphics; an upright phone; keyboard, controller, two devices in a room, offline; the end of the story. Not tried: a real phone, a real controller, sounds by ear.

## 40. Version 6.2 (2026-12-25): Tzvika's driving school

**Asked by the owner:** a training course before the story that gives a licence and teaches "in a very on rails hands on manner" how to drive well and use the powers. **Chosen by the owner:** always optional, taught by צביקה, spread over the story: a short licence first, then one lesson for every chapter. It replaces the lesson of one minute (`app/tutorial.js` is gone).

- **Every station is driven twice.** *Together:* the car steers itself, and at the moment that matters time slows, stands still and loses its colours until the right button is pressed; that button glows, and one word says what to do (עכשיו!, להחזיק, לשחרר!, ימינה). Who lets go too early stands still again. *Alone:* the same once more in full speed. Where the wheel is not what is learnt, the car keeps its lane until somebody steers (`free` = it does not). One short reason when it did not work (מוקדם מדי, מאוחר מדי …), and the car is put back at once; after three times it is shown again, after four there is a button to go on.
- **Lessons** (`LESSONS` in `story/school.js`): licence: steering between cones (on a phone: which way to steer), jump, slide, start, and a test of three things of which two are enough · fuel: one's own colour, burning, the long slide · crates: mud ball, the shield that throws back, a hole for whoever is behind · open road: slipstream, patrol car · city, on the real streets of Hadar: the stairs, the hairpin · one's own golden power (each car another task), rockets, a small Bruno that clings.
- **The licence** (`licence` in `app/school.js`): רישיון לסידור, with name, car, number, stars and a stamp for every lesson; gold when all six are there. "בתוקף עד שמישהו אחר צריך את הרכב". It is nobody's permission for anything: no challenge waits for it. The first time a lesson pays 200–300 ₪.
- **Where:** an outlined card at the beginning of every chapter on the map of the story (open when the chapter is), the preferences, and the question before the first race ever.
- **How:** `story/school.js` is pure: `stage` sets a station up, `guide` is the pupil on rails (answers null while time stands still), `alone`, `verdict`, `pupil` (a good pupil, for `?auto=1` and the tests). The loop asks `stands()` before every step. `story/school.test.mjs` drives all 19 stations with all nine cars: on rails, without any button (time must stand still), alone and good (must pass), alone and idle (must not).

**6.2.1 (same day).** The corner in Dov Fridman, corrected by the owner: the middle of the house has eaves of wood and a roof of shingles like the old house beside it, an awning on two posts stands over the front door, and the empty lot next to it is what it is: a soccer court (`court` in `world/danstreets.js`; outline from OpenStreetMap, moved a little away from the widened street) behind a fence of bars six metres high, with goals under basketball hoops. Between the two the way to the back is open. Guessed: the colours of the court, the shape of the awning.

## 41. Version 6.3 (2026-12-25): the landmarks of Givatayim and Ramat Gan

Named by the owner: the court and the park, the Elite junction, Savidor Central, the red line of the Dankal, the diamond exchange, the Moshe Aviv tower and the skyline on both banks of the Ayalon.

- **The court and the park** (`world/playground.js`, after the owner's photographs; none is shipped): the court of 6.2.1 is redone: a blue-green floor, the great blue sail with round holes that hangs from two arches, posts in blue padding, a fence of bars below and mesh above, green bows along the kerb. Across the street the park: a wall of field stones with a green rail, yellow sails, two towers with blue and cream tube slides, a swing, the flags of Israel and of Ramat Gan. A mark with `open` keeps the generic garden walls away.
- **The Elite junction** (`elite` in `world/ramatgan.js`): the white house of the old chocolate factory, today a college: round corner drum with ledges like hat brims, ribbons of windows, the black sign עלית on the roof as in old pictures, red letters as today.
- **The red line** (`dankal`): the three entrances of the station אבא הלל where they are on the map: stairs behind a low wall (darker step by step, not really deep), the white house over the deep end, the lift, the pillar with the name.
- **Savidor Central** (`savidor`): three platforms under long roofs, five tracks, wires, the glass hall and the bridge over the tracks, the old house behind, a train that waits and one that goes through (`train` with `pin` = one height through the station, `flat`, `speed`). Everything lies about two metres higher than in truth and its signs are larger: from Begin road one would not see it otherwise. `bare` keeps trees out of the line of sight. `flow` = cars on the Ayalon, three to a mesh, by the clock.
- **The diamond exchange** (`exchange`): its name over the long house of stone, and a cut diamond of glass that turns slowly on the roundabout. The map says that a sculpture stands there; which one is not known, so the diamond is invented.
- **The skyline** (`world/towers.js`): the true heights from the map; `plan` = a tower in its real steps on a foot (`pod`), `crown` = `ring`, `teeth`, `pyramid`. City Tower with its pointed roof, the ring of Rogovin-Tidhar, Gibor Sport, Sapir, Maccabi with its white ribs, HaShahar, ONE, Icon. `skyline` = 67 more towers beyond the map with outline and height from OpenStreetMap (Park Tzameret, Azrieli, Midtown, ToHa, Sarona, Bavli, Bnei Brak, Ramat Gan), and the roofs of the towns between them; Azrieli and the spiral tower stand on their true outlines now. The fronts of the far ones are guessed.
- Checked: day, night, rain and the light version without errors, 3.6–5.4 ms a frame at 700–800 thousand triangles (light: 373 thousand, 3.1 ms).

## 42. Version 6.4 (2026-12-25): a show race, and updates that never mix two versions

- **The show race** (`app/reel.js`): on a computer, when nobody has touched the front page for a minute, eight dressed-up cars race by themselves on a road that is ready, filmed by the director of the TV (`net/director.js`) between two black bars, slowly for a second when something happens to the car on the picture. After 75 seconds another road. Any key, the wheel, a real movement of the mouse or a button of the controller ends it, and does nothing else. No sound, no money, no record. `?idle=6` = after six seconds. Not on phones, not in the light version, not with friends in the room.
- **Updates:** on the first visit after every update the styles still came from the box of the last version while the code was new already (the owner saw the licence of 6.2 with the styles of 6.0: unreadable, no button). Now the page names its styles and `boot.js` by their content, carries the mark of its version (`data-build`), and is itself one of the kept files; if page and files are not of one version (the network broke off, or was slow), the kept page is loaded instead (`?kept`). `siteOf` in `tools/files.mjs`, `sw.js`, the end of `boot.js`. Tried: 6.0 and 6.2 → 6.4, a broken-off update, a slow page, no network.

## 43. Version 6.5 (2026-12-25): turns one sees coming, a diploma, less text while learning

After the owner's first hours with 6.2–6.4.

- **Two turns** (`turn` marks, `markBend` in `world/closures.js`): into אריאל שרון in Givatayim, and in Hadar the one before the city hall. At both the real street goes on straight ahead, wide and empty, and only the race turns off. Now barriers run along the outer edge (exactly where the car is stopped), with four tall boards of arrows that face whoever comes, amber lamps that run in the direction of the turn, arrows on the asphalt, and a green sign with the name on an arm over the road. Another such place: `{"kind": "turn", "at": [x, z], "text": …}`.
- **The lesson** says what it wants in one thin line at the top, without a face; while one drives alone the sentence goes away after three seconds and comes back, orange, with the reason when it did not work. While time stands still there is only the large word and the button. The dark band under people who talk is lower too.
- **The diploma** (`diploma` in `app/school.js`): תעודת סיום with the name, a stamp with stars, every attempt written down by exercise, the worst one in orange, and a remark by Tzvika that depends on how many there were. Buttons: המשך, הרישיון שלי, שוב, and an × in the corner. The licence counts the attempts of all lessons (`CAREER.tries`).
- **Found on the way:** a touch anywhere on the licence, or Enter, began the lesson again (the talk before it was still open); two quick touches on "skip" began it several times.
- **The show race** also starts with F, or with the small button on the front page (computers only), and in the light version, into which a slow computer falls by itself. A hand that only rests on the mouse no longer counts as somebody who is there.
- Not tried: Safari (its engine does not run on the machine this was built on).

## 44. Version 6.6 (2026-12-25): every turn in the two cities

- **All turns of Hadar and Givatayim were looked at from the driver's seat** (55, 30 and 8 metres before each). Most had nothing, or a low barrier across the street with an arrow now and then. Now every one of them speaks the same language (`turn` marks, `markBend` in `world/closures.js`): a green sign over the road with the real name of the street one turns into (from OpenStreetMap) and an arrow, arrows on the asphalt at 44, 27 and 13 metres, barriers along the outer edge, three or four tall boards of arrows turned to whoever comes. Before a roundabout only the sign (`ring`). A new bend in a city gets such a mark, too.
- **The roundabouts, the other way round.** The map closed "side roads" that point at the island itself, so a barrier with a no-entry sign ran round its left side, into the lane (מעלה השחרור and the diamond exchange): left out now (`T.closed`). The edge of the circle met the edge of the street in an invisible corner: the two run over into each other now (`obstacles` in `race/sim.js`, `WIDE`). No trees, beds and posts at the mouths, and nobody drives round and round where the other way is no shorter (`planRounds`). Tried with a car that drives itself round on both sides at two distances: on מעלה השחרור the wider line touches nothing any more and the tighter one only clips the island itself; before, both hit the invisible corner at the way out.
- **הטבעת of Harish** began in the middle of a divided road: where the lap closes, the strip and the other roadway were torn apart and grass lay on the asphalt. It begins on the undivided stretch of road 6353 now (`via` in `haviva.json`); the rule for new laps: never let one begin beside an avenue. Best runs from before the move are not used any more (`bestRun`).
- **The little map** shows where a lap begins: a chequered bar, and an arrow the way one drives. The pictures in the list of tracks as well.

## 45. Version 6.7 (2026-12-25): the car ההגשמה, and the name of the model

**Asked by the owner:** after the story there must be a new car one can drive, with a look of its own that nobody can copy, better than the average, and with another car's power every time; best of all a tiny Susita. And the names of the models, flashing by when one switches cars, without changing the screen.

- **Why a Susita:** the first car many kibbutzim shared, made here, and long gone: whoever still has one put it together from parts. That is what the story is about: everybody brought a part, now everybody may take it and has to bring it back. `cars/susita.js`: 350 × 146 × 146 cm, every panel of another car's colour (orange wing, teal door, mustard side, sky-blue bonnet, plum roof, green tailgate), chrome, white wheels. On the roof (`engine/susita.js`): suitcases, a crate of oranges, a mattress, a brass horn, and a hen that looks about and flaps when the car flies.
- **How one gets it:** the last page of the story hands over the key (`hangKey` in `app/career.js`, `CAREER.prize`), and its button takes one straight to the car in the lobby. Whoever finished the story before this version finds it at the next visit ("ההגשמה הגיעה"); it is told apart by the prism paint, which only the end of the story gives. Until then the car is not in the list at all (`free`, `n8`), and no computer driver ever has it (`FLEET` in `race/sim.js` = all cars but this one; use it wherever cars are dealt).
- **What it can do:** speed 4, acceleration 5, handling 5, light (2). Alone against the clock 2.4 to 3.5% faster than the average of the other nine (test circuit, Givatayim, Karkur). Its golden power is borrowed (`BORROWED`, `powerOf` in `race/powers.js`): each golden crate deals the power of another car, the same on every phone of a room.
- **What cannot be copied:** paint, body parts and film are not for sale for it (`tabsOf` in `app/garage.js`, `modsOf` in `app/career.js`); engine, rims, stickers, lights and flame are.
- **The model** (`MAKES` in `race/sim.js`): when one switches cars, "Mazda 2", "Chery Tiggo 8" … shows for a moment under the car, in the garage under its name (`flash` in `app/menu.js`). Nothing else on the screen moved.
- **The road back from Metzer:** where the race leaves the village a track of fields 25 m long lay between two streets, so a brown rectangle covered the bend and hid where it goes. Such a piece (less than 60 m between asphalt) is paved now and belongs to the village (`paved` in `race/track.js`). All 18 turns of that map got the marks of version 6.6, without street names (the map has none there). `node games/tools/map/build.mjs haviva metzer --turns` writes only these marks into a map: a whole build with today's tool would move the road by up to ten metres.
- **The stairs of Hadar** came out behind the barrier of the bend into Herzl. One could drive through it, but it looked shut. No barrier and no board stands in the mouth of a short cut any more (`onShortCut` in `world/closures.js`); this was the only place on all maps.
- **All cars:** the floor under the car ran through the space of the wheels, and a turned front wheel stuck in it. It ends at the wheel arches now.

**6.7.1 (2026-12-26).** The tyres of ten garage rims carried five white dashes each, meant as white lettering; they looked like loose pieces. All tyres are plain black now (`buildRim` in `engine/rims.js`).

## 46. Version 6.8 (2026-12-26): the toy cars of the Giva on a ski slope

**Asked by the owner:** the race round the Giva is boring, because on its long stretches there is nothing to do; a little wider, so that one can drift on a straight as well: "a level of drifting ski".

- **Why it was boring, in numbers:** 4,500 of the 5,500 metres of a lap were almost straight, and whoever drove well was only 1% faster than whoever drove straight on.
- **Wider:** half the road is 8.6 instead of 6.3 (`half` in `race/toytracks.js`). Tried with a driver who slides from side to side with mistakes: from 6.3 to 8.5 he hits the edge almost half as often, beyond that it hardly helps. The pipe grows with the road (`world/pipes.js`: its radius follows from the width).
- **Gates** (`race/gates.js`, `scene/gates.js`; `ski: true` in the way of a toy track): 95 in a lap, on every long stretch, right and left in turn, 44 m apart and 4.2 m beside the middle: one slide a second, each just long enough for its push. Two thin poles with pennants, red on the right, blue on the left, a star between them. A pole bends when a car touches it and never stops anybody; between the camera and the car it ducks. The roof of the Golan hall keeps its own seven bends, the great jump stays free.
- **What a gate gives:** a little fuel, twice as much for whoever slides or is still pushed by the last slide, and a tone that climbs with every gate in a row. It is counted for each car by itself, so nobody finds an empty gate. No words, and nothing is lost by driving straight on.
- **Computer drivers** ski, too (`ski`): the better the driver, the more often. On the slope sliding is now about 14% faster than driving straight on (269 s against 313 s for two laps alone). Against computer drivers: on "medium" somebody who never slides comes second or third, on "hard" seventh; who takes every gate wins there, and has to fight on "wild".
- **The librarian** (story): her top speed is 3% lower, because she skis now; somebody who slides on about half of the way beats her about every second time. The star for the time: 4:50 instead of 4:58.
- **Trees:** one oak stood so close to the wider road that the camera flew through its trunk in a slide; on a ski run the thickness of a trunk counts now (`toyTrees`). A whole lap was looked at in pictures.
- A new toy track with long stretches needs only `ski: true` and enough width.

**6.8.1 (same day).** In the minute after a deploy the network hands out a mix of old and new files. A phone that opened the game just then kept an old file under the name of the new one, and stayed with it, however often it was reloaded. `boot.js` now compares every file with its fingerprint before it is kept (a wrong one is asked for again; until then the last version is played), and looks once through what is kept already. Tried with a server that mixes two versions.

Also in 6.8.1, reported by the owner with a picture from the phone: **the front page showed a black box between brown rings** (the roof of the workshop, seen from above) when the last road driven was the Giva of the toy cars; since the game remembers the road, loading it again did not help. On a toy track everything is lifted to the height of the road (`R.lift`), and that stayed on in the workshop: camera and room were lifted by different heights. The menu, the garage and the story are drawn without it now (`indoors` in `app/view.js`). Looking for its relatives brought up two podiums that nobody had looked at: that of the Giva stood under the paving of its square (`stand` has a height now), that of Nevo by night in the doorway of a house (it stands beside the finish now, and no toys lie in front of it). **Rule:** after a change of a toy track look at the front page, the garage and the podium with that track remembered, too.
