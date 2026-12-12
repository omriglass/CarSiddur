// A whole race as pure code: eight cars, the computer drivers, items, fuel and urea. No DOM, no clock; chance comes from a seed.
// Every effect is applied by the car it happens to, so in multiplayer each phone can run this for its own cars (design doc D2, D3).
import { angDiff } from "./track.js";
import { CARS, FEEL, DT, newCar, stepCar, hopY } from "./sim.js";

/** Every number of items and fuel in one place (owner: "wild", and most powers need timing or aim). */
export const RULES = {
  spin: 1.15, safe: 1.6,          // seconds lost to a hit, seconds of protection after it
  boxBack: 4, boxBackLast: 2,     // seconds until a crate returns; faster once someone is on the last lap
  roll: 0.9,                      // seconds the item wheel turns
  shield: 3, perfect: 0.45,       // the shield's life; raised this shortly before the hit, it throws the hit back
  mud: 3.4, mudV: 40, mudLife: 1.9, mudTop: 0.86, splash: 5,
  hole: 40, cam: 25, camTop: 19, camSlow: 1.3, tractor: 14, tractorV: 9, tractorLead: 55,
  cast: 1, castFar: 90,           // car swap: seconds until it happens, and how far ahead it reaches
  rocketV: 58, rocketLife: 6,
  sneak: 3, dash: 0.95, seat: 1.5, trunk: 4, cruise: 3.4, long: 4.5, trailer: 6, bale: 25,
  tank: 3, startFuel: 1, canBack: 1.6,
  draft: 0.05,                    // extra speed right behind another car
  petrol: { time: 1.0, top: 1.44 }, diesel: { time: 1.9, top: 1.35 }, // one portion of boost
  battery: 11,                    // seconds of drifting that give the plug-in hybrid one portion
  urea: 1.5, ureaLow: 0.3,        // laps a full tank lasts; below this share the smoke starts
};
/** Computer drivers: skill, top speed, how much they wait for you when ahead and hurry when behind, how often they use items. */
export const LEVELS = {
  easy: { name: "קל", skill: 0.2, top: 0.93, wait: 0.13, rush: 0.01, act: 0.4 }, mid: { name: "בינוני", skill: 0.42, top: 0.965, wait: 0.1, rush: 0.035, act: 0.7 },
  hard: { name: "קשה", skill: 0.65, top: 1, wait: 0.06, rush: 0.06, act: 1 }, wild: { name: "מטורף", skill: 0.95, top: 1.015, wait: 0.025, rush: 0.08, act: 1.5 },
};
export const ITEMS = { shield: "מגן", hole: "בור בכביש", cam: "מצלמת מהירות", mud: "כדור בוץ", tractor: "פקק", swap: "החלפת רכבים", tank: "מיכל מלא" };
/** The golden crate: each car's own power, by car. */
export const SPECIALS = { bruno: "sneak", shrek: "dash", hushi: "seat", rita: "trunk", silvia: "cruise", marisa: "long", tosia: "trailer", michel: "rocket" };
export const POWERS = { sneak: "משתחל", dash: "זינוק", seat: "כיסא בטיחות", trunk: "תא מטען", cruise: "בקרת שיוט", long: "נסיעה ארוכה", trailer: "נגרר", rocket: "רקטה מהגג" };
const ODDS = [ // by place: first, 2–4, 5–8
  { hole: 5, cam: 3, shield: 3 }, { hole: 2.5, cam: 2.5, shield: 2.5, mud: 4 }, { tank: 4, mud: 4, tractor: 2.5, swap: 2.5, shield: 1 },
];
const rng = (a) => () => { a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
/** How far b is ahead of a along the closed track, -len/2 … len/2. */
export const ahead = (T, a, b) => { const d = (((b - a) % T.len) + T.len) % T.len; return d > T.len / 2 ? d - T.len : d; };
const TIMERS = ["shield", "mud", "nitro", "sneak", "dash", "seat", "trunk", "cruise", "long", "trailer"];

/** me = index in CARS of the person's car, or -1 when only computers race. grid = the order on the start line; solo = a bare track, without items and cans. */
export function newRace(T, { me = -1, seed = 1, level = "hard", grid, solo = false } = {}) {
  const r = rng(seed), L = LEVELS[level] || LEVELS.hard, order = grid || CARS.map((_, i) => i).filter((i) => i !== me).sort(() => r() - 0.5);
  if (me >= 0 && !grid) order.splice(5, 0, me); // the person starts sixth
  const R = { T, r, L, t: 0, me: order.indexOf(me), hazards: [], shots: [], mudT: 0, done: [], id: 0 };
  R.cars = order.map((k, slot) => Object.assign(newCar(T, CARS[k], slot), {
    k, bot: k !== me, skill: clamp(L.skill + (r() - 0.5) * 0.3, 0.05, 1), mem: {}, item: null, roll: 0, fuel: RULES.startFuel, urea: CARS[k].fuel === "diesel" ? 1 : null, smoke: 0,
    cast: null, place: slot + 1, batt: 0, usedItem: false, usedFuel: false, tr: null, ...Object.fromEntries(TIMERS.map((t) => [t, 0])),
  }));
  R.boxes = []; R.gold = []; [0.1, 0.34, 0.58, 0.83].forEach((f, row) => { R.gold.push(Math.floor(r() * 4)); [-5.4, -1.8, 1.8, 5.4].forEach((d, col) => R.boxes.push({ ...T.on(f * T.len, d), row, col, back: 0 })); });
  // cans: petrol and diesel side by side (choose your line), and petrol alone in between, because more cars need it
  R.cans = []; for (let i = 0; i < 8; i++) { const s = ((i + 0.6) / 8) * T.len, d = [4.6, -4.2, 2, -5, 5, -2][i % 6]; R.cans.push({ ...T.on(s, d), kind: "petrol", back: 0 }); if (i % 2 === 0) R.cans.push({ ...T.on(s + 3, -d), kind: "diesel", back: 0 }); }
  moveUrea(R); if (solo) { R.boxes = []; R.cans = []; R.urea = null; R.cars[0].urea = null; R.cars[0].fuel = 0; }
  return R;
}
function moveUrea(R) { const f = [0.05, 0.22, 0.4, 0.53, 0.7, 0.92], was = R.urea ? R.urea.f : -1; let f2; do f2 = f[Math.floor(R.r() * f.length)]; while (f2 === was); R.urea = { ...R.T.on(f2 * R.T.len, (R.r() * 2 - 1) * 5), f: f2, kind: "urea", back: 2 }; }

/** Something is about to hit car i: its kind and how many seconds are left, or null. The HUD warns with it, computer drivers react to it. */
export function threat(R, i) {
  const c = R.cars[i]; let best = null; const put = (kind, t, jump) => { if (t > 0 && (!best || t < best.t)) best = { kind, t, jump }; };
  for (const h of R.shots) { const q = ahead(R.T, h.s, c.s), rel = h.v - c.v; if (q > 0 && rel > 1 && h.by !== i && (h.kind === "rocket" ? h.target === i : q < 45 && Math.abs(h.d - c.d) < 2.6)) put(h.kind, q / rel, true); }
  R.cars.forEach((o) => { if (o.cast && o.cast.k === i) put("swap", o.cast.t, true); });
  return best && best.t < 3 ? best : null;
}

/** One step. input is the person's: { steer, drift, brake, fuel, item } (fuel and item count once per press). Returns [{ e, c, … }], c = index in R.cars. */
export function stepRace(R, input, F = FEEL) {
  const { T, cars, r, L } = R, out = [], say = (e, c, o) => out.push({ e, c, ...o }); R.t += DT; R.mudT = Math.max(0, R.mudT - DT);
  const rank = cars.map((c, i) => i).sort((a, b) => (cars[a].doneAt ?? 1e9) - (cars[b].doneAt ?? 1e9) || cars[b].prog - cars[a].prog || a - b); rank.forEach((i, k) => (cars[i].place = k + 1));
  const leader = cars[rank[0]], last = cars.some((c) => c.lap >= T.laps), person = cars[R.me];

  const spin = (i, why, by) => { const c = cars[i]; if (c.hit > 0 || c.safe > 0 || c.done) return false; c.hit = RULES.spin; c.safe = RULES.spin + RULES.safe; c.boost = c.nitro = c.dash = c.long = c.cruise = 0; c.drift = 0; c.charge = 0; c.level = 0; c.cast = null; say("hit", i, { why, by }); return true; };
  /** Does something stop this attack? Decided by the car it would happen to. back = may be thrown back at the sender. */
  const guarded = (i, why, by, back = true) => {
    const c = cars[i]; if (c.sneak > 0 || c.safe > 0 || c.hit > 0 || c.done) return true; const sender = cars[by];
    if (c.trunk > 0) { c.trunk = 0; const it = { hole: "hole", mud: "mud", rocket: "rocket", swap: "swap", cam: "cam", tractor: "tractor", bale: "hole", trailer: "tank", dash: "tank" }[why]; c.item = it; c.roll = 0; c.safe = 0.6; say("swallow", i, { item: it, by }); return true; }
    const perfect = c.seat > 0 || c.shield > RULES.shield - RULES.perfect; if (c.seat <= 0 && c.shield <= 0) return false;
    c.seat = c.shield = 0; c.safe = 0.8; say(perfect ? "perfect" : "saved", i, { why, by }); if (perfect && back && sender && by !== i) { if (why === "mud") muddy(by, i); else spin(by, "back", i); } return true;
  };
  const strike = (i, why, by) => !guarded(i, why, by) && spin(i, why, by);
  const muddy = (i, by) => { const c = cars[i]; c.mud = RULES.mud; c.boost = c.nitro = 0; say("mud", i, { by }); if (i === R.me) R.mudT = 8; };
  const use = (i) => {
    const c = cars[i], it = c.item; if (!it || c.roll > 0 || c.hit > 0 || c.cast) return; c.item = null; const no = () => { c.item = it; say("no", i, { item: it }); };
    if (it === "swap") { const k = rank[c.place - 2]; if (k === undefined || cars[k].done || cars[k].prog - c.prog > RULES.castFar) return no(); c.cast = { t: RULES.cast, k }; }
    if (it === "rocket") { const k = rank[c.place - 2]; R.shots.push({ kind: "rocket", id: ++R.id, by: i, target: k !== undefined && !cars[k].done ? k : -1, s: c.s + 2.5, d: c.d, v: Math.max(RULES.rocketV, c.v + 18), life: RULES.rocketLife, y: 2.2, ...place(c.s + 2.5, c.d) }); }
    if (it === "mud") { const off = angDiff(c.mv, T.at(c.s).th); R.shots.push({ kind: "mud", id: ++R.id, by: i, s: c.s + 2.5, d: c.d, dv: clamp(-Math.sin(off) * c.v, -14, 14), v: c.v + RULES.mudV, life: RULES.mudLife, y: 1.2, ...place(c.s + 2.5, c.d) }); }
    if (it === "tank") c.fuel = RULES.tank; if (it in RULES && TIMERS.includes(it)) c[it] = RULES[it];
    if (it === "dash") { c.v = Math.max(c.v, F.top * 1.25); c.rug = false; } if (it === "trailer") c.tr = { th: c.th, x: c.x, z: c.z, drop: 1.4 };
    if (it === "hole") lay("hole", i, c.s - 5.5, clamp(c.d, -T.def.half + 1.6, T.def.half - 1.6), RULES.hole);
    if (it === "cam") lay("cam", i, c.s - 8, 0, RULES.cam); if (it === "tractor") lay("tractor", i, leader.s + RULES.tractorLead, (r() < 0.5 ? -1 : 1) * 2.8, RULES.tractor);
    say("use", i, { item: it });
  };
  const place = (s, d) => { const q = T.on(s, d); return { x: q.x, z: q.z, th: q.th }; };
  const lay = (kind, by, s, d, life) => R.hazards.push({ ...T.on(s, d), kind, id: ++R.id, life, age: 0, by, seen: [] });
  const burn = (i) => { const c = cars[i]; if (c.fuel < 1 || c.hit > 0 || c.nitro > 0) return; const f = RULES[c.spec.fuel]; c.fuel--; c.boost = Math.max(c.boost, f.time); c.bk = Math.max(c.bk, f.top); c.nitro = f.time; say("nitro", i); };
  const push = (c, k) => { c.boost = Math.max(c.boost, DT * 2); c.bk = Math.max(c.bk, k); };

  // 1. every car drives
  cars.forEach((c, i) => {
    const auto = c.bot || c.done || R.auto; let q = auto ? botInput(R, i) : input;
    if (!auto && c.cruise > 0) { const b = botInput(R, i, 1); q = { ...input, steer: b.steer, drift: input.drift && Math.abs(b.steer) < 0.2 }; } // the car steers, you may still jump
    c.band = 1; if (c.bot && person && !person.done && !c.done) { const g = clamp((person.prog - c.prog) / 140, -1, 1); c.band = L.top * (1 + (g < 0 ? g * L.wait : g * L.rush)); }
    c.draft = !c.done && c.v > 15 && cars.some((o) => { if (o === c) return false; const w = ahead(T, c.s, o.s); return w > 4 && w < 17 && Math.abs(o.d - c.d) < 2.2; }); if (c.draft) c.band += RULES.draft; if (c.mud > 0) c.band *= RULES.mudTop;
    if (q.item && !c.usedItem) use(i); if (q.fuel && !c.usedFuel) burn(i); c.usedItem = !!q.item; c.usedFuel = !!q.fuel;
    for (const t of TIMERS) if (c[t] > 0) { c[t] = Math.max(0, c[t] - DT); if (!c[t] && t !== "nitro" && t !== "mud") say("over", i, { item: t }); }
    if (c.dash > 0) push(c, 1.7); if (c.sneak > 0) push(c, 1.1); if (c.cruise > 0) push(c, 1.24); if (c.long > 0) push(c, 1.1 + 0.5 * (1 - c.long / RULES.long));
    if (c.roll > 0) { c.roll -= DT; if (c.roll <= 0) say("item", i); }
    const was = c.prog; for (const e of stepCar(c, q, T, F)) { say(e, i); if (e === "bump") c.long = 0; if (e === "finish") { c.doneAt = R.t; R.done.push(i); c.trailer = 0; } } if (c.rug) c.long = 0;
    if (c.cast) { const o = cars[c.cast.k]; c.cast.t -= DT; if (o.done || c.hit > 0) c.cast = null; else if (c.cast.t <= 0) { const k = c.cast.k; c.cast = null; if (hopY(o) > 0.25) say("dodge", k, { why: "swap", by: i }); else if (!guarded(k, "swap", i)) { for (const f of ["x", "z", "th", "mv", "v", "i", "s", "d", "prog", "lap", "lapStart"]) { const w = c[f]; c[f] = o[f]; o[f] = w; } for (const w of [c, o]) { w.drift = 0; w.level = 0; w.charge = 0; w.safe = Math.max(w.safe, 1); } say("swap", k, { by: i }); say("swap", i, { by: i }); } } }
    if (c.trailer > 0 && c.tr) {
      const t = c.tr, back = c.spec.size[0] / 2, hx = c.x - Math.sin(c.th) * back, hz = c.z - Math.cos(c.th) * back, arm = 3; t.th += clamp(angDiff(c.th - c.drift * 0.75, t.th), -1.3, 1.3) * Math.min(1, (c.v / arm) * DT * 1.15); t.x = hx - Math.sin(t.th) * arm; t.z = hz - Math.cos(t.th) * arm;
      cars.forEach((o, k) => { if (k !== i && near(o, t, 2.3) && hopY(o) < 0.9) strike(k, "trailer", i); });
      if ((t.drop -= DT) <= 0) { t.drop = 1.5; const w = T.locate(t.x, t.z, c.i); if (Math.abs(w.d) < T.def.half) lay("bale", i, w.s - 2, w.d, RULES.bale); }
    } else if (c.trailer <= 0) c.tr = null;
    if (c.spec.battery && c.drift && c.fuel < RULES.tank) { c.batt += DT / RULES.battery; if (c.batt >= 1) { c.batt = 0; c.fuel++; say("fuel", i, { own: true }); } }
    if (c.urea !== null && !c.done) { c.urea = Math.max(0, c.urea - Math.max(0, c.prog - was) / (RULES.urea * T.len)); const lv = c.urea <= 0 ? 2 : c.urea < RULES.ureaLow ? 1 : 0; if (lv > c.smoke) say("smoke", i, { level: lv }); c.smoke = lv; }
  });

  // 2. cars push each other apart; the lighter one gives way
  for (let a = 0; a < cars.length; a++) for (let b = a + 1; b < cars.length; b++) {
    const A = cars[a], B = cars[b]; if (A.sneak > 0 || B.sneak > 0 || Math.abs(A.x - B.x) > 5 || Math.abs(A.z - B.z) > 5 || Math.abs(hopY(A) - hopY(B)) > 0.8) continue;
    let best = 0, nx = 0, nz = 0; const [la, wa] = A.spec.size, [lb, wb] = B.spec.size, ra = wa / 2, rb = wb / 2;
    for (const u of [-1, 0, 1]) for (const w of [-1, 0, 1]) { // each car is three circles in a row
      const dx = A.x + Math.sin(A.th) * u * (la / 2 - ra) - B.x - Math.sin(B.th) * w * (lb / 2 - rb), dz = A.z + Math.cos(A.th) * u * (la / 2 - ra) - B.z - Math.cos(B.th) * w * (lb / 2 - rb), q = Math.hypot(dx, dz) || 0.01, over = ra + rb - q;
      if (over > best) { best = over; nx = dx / q; nz = dz / q; }
    }
    if (!best) continue; if (A.dash > 0 && !(B.dash > 0)) strike(b, "dash", a); if (B.dash > 0 && !(A.dash > 0)) strike(a, "dash", b);
    const ma = 2 + A.spec.weight, mb = 2 + B.spec.weight, sa = mb / (ma + mb), sb = 1 - sa;
    const va = [Math.sin(A.mv) * A.v, Math.cos(A.mv) * A.v], vb = [Math.sin(B.mv) * B.v, Math.cos(B.mv) * B.v], close = (vb[0] - va[0]) * nx + (vb[1] - va[1]) * nz;
    for (const [C, s, m] of [[A, 1, sa], [B, -1, sb]]) {
      C.x += nx * s * best * m; C.z += nz * s * best * m;
      if (close > 0) { const p = (close * 0.7 + 1.5) * m * 2 * s, along = (nx * Math.sin(C.mv) + nz * Math.cos(C.mv)) * p; C.v = clamp(C.v + along * 0.6, 0, 60); C.kx += nx * p * 0.8; C.kz += nz * p * 0.8; }
    }
    if (close > 3 && !(A.knock > 0)) { const at = { x: (A.x + B.x) / 2, z: (A.z + B.z) / 2 }; say("knock", a, { o: b, f: close, ...at }); say("knock", b, { o: a, f: close }); A.knock = B.knock = 0.4; A.long = B.long = 0; }
  }

  // 3. mud balls and rockets in flight. A jump at the right moment lets them pass below
  for (const h of R.shots) {
    h.life -= DT; h.s += h.v * DT;
    if (h.kind === "mud") { h.d += h.dv * DT; h.y = 1.2 + Math.sin((1 - h.life / RULES.mudLife) * Math.PI) * 1.1; if (Math.abs(h.d) > T.def.half + 5) h.life = 0; }
    else { const o = cars[h.target]; h.y = Math.max(1, h.y - 2 * DT); if (o) h.d += clamp(o.d - h.d, -16 * DT, 16 * DT); else h.d *= 0.98; }
    Object.assign(h, place(h.s, h.d)); h.s = ((h.s % T.len) + T.len) % T.len;
    cars.forEach((c, i) => {
      if (h.life <= 0 || i === h.by || c.done || !near(c, h, 2.3)) return;
      if (hopY(c) > 0.35) { if (!h.over || h.over !== i) { h.over = i; say("dodge", i, { why: h.kind, by: h.by }); if (h.kind === "rocket") h.target = -1; } return; }
      h.life = 0; say("boom", i, { kind: h.kind, x: h.x, z: h.z });
      if (h.kind === "rocket") strike(i, "rocket", h.by); else cars.forEach((o, k) => { if (k !== h.by && !o.done && (k === i || (near(o, h, RULES.splash) && hopY(o) < 0.35)) && !guarded(k, "mud", h.by)) muddy(k, h.by); });
    });
  }
  R.shots = R.shots.filter((h) => h.life > 0);

  // 4. things on the road
  for (const b of R.boxes) {
    const gold = R.gold[b.row] === b.col; if (b.back > 0) { b.back -= DT; if (b.back <= 0 && gold) R.gold[b.row] = Math.floor(r() * 4); continue; }
    const i = cars.findIndex((c) => !c.done && near(c, b, 2.3)); if (i < 0) continue; b.back = last ? RULES.boxBackLast : RULES.boxBack; const c = cars[i]; say("box", i, { x: b.x, z: b.z, gold });
    if (!c.item) { if (gold) { c.item = SPECIALS[c.spec.id]; c.roll = 0.35; } else { c.item = draw(r, ODDS[c.place === 1 ? 0 : c.place <= 4 ? 1 : 2]); c.roll = RULES.roll; } }
  }
  for (const b of R.urea ? [...R.cans, R.urea] : R.cans) {
    if (b.back > 0) { b.back -= DT; continue; }
    const i = cars.findIndex((c) => !c.done && (b.kind !== "urea" || c.urea !== null) && hopY(c) < 0.45 && near(c, b, 2.2)); if (i < 0) continue; const c = cars[i];
    if (b.kind === "urea") { c.urea = 1; c.smoke = 0; say("urea", i); moveUrea(R); continue; }
    b.back = RULES.canBack;
    if (b.kind === c.spec.fuel) { c.fuel = Math.min(RULES.tank, c.fuel + 1); say("fuel", i); }
    else { const had = c.fuel >= 1 || c.nitro > 0; if (c.nitro > 0) { c.nitro = 0; c.boost = 0; } else c.fuel = Math.max(0, c.fuel - 1); if (had) say("wrong", i); }
  }
  for (const h of R.hazards) {
    h.life -= DT; h.age += DT; if (h.kind === "tractor") Object.assign(h, T.on(h.s + RULES.tractorV * DT, h.d));
    cars.forEach((c, i) => {
      if (c.done || h.life <= 0 || (i === h.by && h.age < 1)) return;
      if ((h.kind === "hole" || h.kind === "bale") && near(c, h, h.kind === "hole" ? 1.9 : 1.7)) { if (hopY(c) > 0.3) { if (!h.seen.includes(i)) { h.seen.push(i); say("dodge", i, { why: h.kind, by: h.by }); } } else if (!h.seen.includes(i)) { h.seen.push(i); if (strike(i, h.kind, h.by)) h.hits = (h.hits || 0) + 1; if (h.kind === "bale" || h.hits > 2) h.life = 0; } }
      if (h.kind === "tractor" && c.sneak <= 0 && near(c, h, 3)) { strike(i, "tractor", h.by); const q = Math.hypot(c.x - h.x, c.z - h.z) || 1; c.x += ((c.x - h.x) / q) * 0.25; c.z += ((c.z - h.z) / q) * 0.25; }
      if (h.kind === "cam" && i !== h.by && !h.seen.includes(i) && Math.abs(ahead(T, h.s, c.s)) < 2) { h.seen.push(i); if (c.v > RULES.camTop && !guarded(i, "cam", h.by, false)) { c.slow = RULES.camSlow; c.boost = c.nitro = 0; say("flash", i, { x: h.x, z: h.z, by: h.by }); } }
    });
  }
  R.hazards = R.hazards.filter((h) => h.life > 0);
  return out;
}
const near = (c, o, q) => Math.abs(c.x - o.x) < q && Math.abs(c.z - o.z) < q && Math.hypot(c.x - o.x, c.z - o.z) < q;
function draw(r, odds) { const e = Object.entries(odds); let x = r() * e.reduce((a, [, w]) => a + w, 0); for (const [k, w] of e) if ((x -= w) < 0) return k; return e[0][0]; }

/** A computer driver: aims at a point ahead, drifts through long bends, picks what it needs, avoids what it can. skill 0…1. */
export function botInput(R, i, skill = R.cars[i].skill) {
  const { T, cars, r } = R, c = cars[i], m = c.mem, half = T.def.half, look = 6 + c.v * 0.35, p = T.at(c.s + look), far = T.at(c.s + look + 14);
  let want = clamp(far.k * 34, -1, 1) * -0.2 * half * skill, goal = 1e9; // lean to the inside of the bend
  m.think = (m.think || 0) - DT;
  if (m.think <= 0 && !c.done) { // a few times a second: what is worth a detour, what must be avoided?
    m.think = 0.16 + r() * 0.1; m.want = null; m.shy = [];
    const pick = (o, worth) => { const q = ahead(T, c.s, o.s); if (o.back > 0.3 || q < 5 || q > 46) return; const cost = q + Math.abs(o.d - c.d) * 2.6 - worth; if (Math.abs(o.d - c.d) < q * 0.42 && cost < goal) { goal = cost; m.want = { s: o.s, d: o.d }; } };
    if (!c.item) for (const b of R.boxes) pick(b, 10 + ((b.s * 7 + b.d * 13 + i * 31) % 9) + (R.gold[b.row] === b.col ? 8 * skill : 0));
    for (const b of R.cans) if (b.kind === c.spec.fuel) { if (c.fuel < RULES.tank) pick(b, 8 + skill * 10); } else if (ahead(T, c.s, b.s) > 0 && ahead(T, c.s, b.s) < 24 && b.back <= 0) m.shy.push([b.s, b.d, 2.6]);
    if (c.urea !== null && c.urea < 0.75) pick(R.urea, 22);
    for (const h of R.hazards) { const q = ahead(T, c.s, h.s); if (h.kind !== "cam" && q > 0 && q < 14 + skill * 24 && !(m.blind === h.id)) { if (m.saw !== h.id) { m.saw = h.id; if (r() > 0.4 + skill * 0.55) { m.blind = h.id; continue; } } m.shy.push([h.s, h.d, h.kind === "tractor" ? 4.2 : 3.2]); } }
  }
  if (m.want) { const q = ahead(T, c.s, m.want.s); if (q < 1) m.want = null; else want = m.want.d; }
  for (const [s, d, w] of m.shy || []) if (ahead(T, c.s, s) > 0 && Math.abs(want - d) < w) want = d + (c.d >= d ? w : -w) * (Math.abs(d + (c.d >= d ? w : -w)) > half - 0.8 ? -1 : 1);
  for (const o of cars) { if (o === c) continue; const q = ahead(T, c.s, o.s); if (q > 1 && q < 11 && o.v < c.v + 1 && Math.abs(want - o.d) < 2.5) { want = o.d + (c.d >= o.d ? 2.7 : -2.7); break; } } // overtake
  want = clamp(want, -half + 1.2, half - 1.2); m.d = (m.d ?? c.d) + (want - (m.d ?? c.d)) * Math.min(1, DT * 4);
  const tx = p.x + p.rx * m.d, tz = p.z + p.rz * m.d, err = angDiff(Math.atan2(tx - c.x, tz - c.z), c.mv);
  let bend = 0; for (let a = 4; a < 34; a += 5) bend += T.at(c.s + a).k * 5; // turn over the next stretch
  m.wait = Math.max(0, (m.wait || 0) - DT); const was = m.hold;
  if (!c.drift) m.hold = !c.rug && !m.wait && skill > 0.3 && Math.abs(bend) > 0.9 && Math.abs(err) > 0.1 && Math.sign(bend) === Math.sign(err);
  else if (Math.abs(bend) < 0.16 || Math.sign(bend) !== -c.drift || c.d * -c.drift > p.half - 0.5) m.hold = false;
  if (was && !m.hold) m.wait = 0.5;
  let steer = clamp(-err * (c.drift ? 5 : 3.2), -1, 1); if (c.mud > 0) steer = clamp(steer + Math.sin(R.t * 5 + i) * 0.35, -1, 1);
  // buttons: react to what is coming (once per threat, the better drivers more often), then attack
  let item = false, fuel = false, jump = false; m.act = (m.act ?? 1 + r() * 2) - DT;
  const th = c.done ? null : threat(R, i); if (!th) m.seen = null; else if (m.seen !== th.kind) { m.seen = th.kind; m.react = r() < 0.15 + skill * 0.6; }
  if (th && m.react) { if (c.item === "shield" || c.item === "seat" || c.item === "trunk") { if (th.t < (skill > 0.6 ? 0.35 : 1)) item = true; } else if (th.t < 0.2) jump = true; }
  for (const h of R.hazards) if ((h.kind === "hole" || h.kind === "bale") && m.blind !== h.id && Math.abs(h.d - c.d) < 1.8) { const q = ahead(T, c.s, h.s); if (q > 0 && q < c.v * 0.2) jump = true; }
  if (m.act <= 0 && !c.done) {
    m.act = (0.35 + r() * 0.5) / (c.bot ? R.L.act : 1); const gap = (o) => ahead(T, c.s, o.s), me = cars[R.me], atMe = me && c.bot && me.prog > c.prog;
    const behind = cars.some((o) => o !== c && gap(o) < -4 && gap(o) > -22), lane = cars.some((o) => o !== c && !o.done && gap(o) > 8 && gap(o) < 48 && Math.abs(o.d - c.d) < 2.2 + (1 - skill) * 3), front = cars.some((o) => o !== c && gap(o) > 3 && gap(o) < 14 && Math.abs(o.d - c.d) < 2.5);
    if (c.item && c.roll <= 0 && !item) {
      m.held = (m.held || 0) + 1; const calm = !(atMe && R.mudT > 0), straight = Math.abs(bend) < 0.4;
      item = { tank: c.fuel < 2, shield: m.held > 14, seat: m.held > 14, trunk: m.held > 8, hole: behind && r() < 0.5, cam: behind && r() < 0.5, swap: c.place > 1 && r() < 0.4, mud: lane && calm, rocket: c.place > 1 && calm && r() < 0.4, tractor: r() < 0.35, dash: front || m.held > 12, sneak: front || m.held > 12, cruise: !straight || m.held > 10, long: straight && !front, trailer: behind }[c.item]; if (item) m.held = 0;
    }
    if (c.fuel >= 1 && c.boost <= 0 && Math.abs(bend) < 0.35 && !c.rug && r() < 0.25 + skill * 0.5) fuel = true;
  }
  if (!c.item) m.held = 0;
  const camAhead = R.hazards.some((h) => h.kind === "cam" && h.by !== i && !h.seen.includes(i) && ahead(T, c.s, h.s) > 0 && ahead(T, c.s, h.s) < 9);
  return { steer, drift: !!m.hold || (jump && !c.held), brake: camAhead && skill > 0.75 && c.v > RULES.camTop && c.safe <= 0, item, fuel };
}
