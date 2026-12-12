// A whole race as pure code: eight cars, the computer drivers, items, fuel and urea. No DOM, no clock; chance comes from a seed.
// Every effect is applied by the car it happens to, so in multiplayer each phone can run this for its own cars (design doc D2, D3).
import { angDiff } from "./track.js";
import { CARS, FEEL, DT, newCar, stepCar, hopY } from "./sim.js";

/** Every number of items and fuel in one place (owner: "wild"). */
export const RULES = {
  spin: 1.15, safe: 1.6,          // seconds lost to a hit, seconds of protection after it
  boxBack: 4, boxBackLast: 2,     // seconds until a box returns; faster once someone is on the last lap
  roll: 0.9,                      // seconds the item wheel turns
  belt: 14, mud: 3.2, hole: 40, cam: 25, camTop: 19, camSlow: 1.3, tractor: 14, tractorV: 9, tractorLead: 55,
  tank: 3, startFuel: 1, canBack: 1.6,
  draft: 0.05,                    // extra speed right behind another car
  petrol: { time: 1.0, top: 1.44 }, diesel: { time: 1.9, top: 1.35 }, // one portion of boost
  battery: 11,                    // seconds of drifting that give the plug-in hybrid one portion
  urea: 1.5, ureaLow: 0.3,        // laps a full tank lasts; below this share the smoke starts
  band: 0.07,                     // how much faster or slower a computer driver gets to stay near the person
};
export const ITEMS = { belt: "חגורת בטיחות", hole: "בור בכביש", cam: "מצלמת מהירות", mud: "בוץ על השמשה", tractor: "פקק", swap: "החלפת רכבים", tank: "מיכל מלא" };
const ODDS = [ // by place: first, 2–4, 5–8
  { hole: 5, cam: 3, belt: 2 }, { hole: 3, cam: 3, belt: 2, mud: 3 }, { tank: 4, mud: 3, tractor: 3, swap: 2, belt: 1 },
];
const rng = (a) => () => { a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
/** How far b is ahead of a along the closed track, -len/2 … len/2. */
const ahead = (T, a, b) => { const d = (((b - a) % T.len) + T.len) % T.len; return d > T.len / 2 ? d - T.len : d; };
const spot = (T, s, d, o) => { s = ((s % T.len) + T.len) % T.len; const p = T.at(s); return { s, d, x: p.x + p.rx * d, z: p.z + p.rz * d, th: p.th, ...o }; };

/** me = index in CARS of the person's car, or -1 when only computers race. grid = the order on the start line; solo = a bare track, without items and cans. */
export function newRace(T, { me = -1, seed = 1, skill = 0.6, grid, solo = false } = {}) {
  const r = rng(seed), order = grid || CARS.map((_, i) => i).filter((i) => i !== me).sort(() => r() - 0.5);
  if (me >= 0 && !grid) order.splice(5, 0, me); // the person starts sixth
  const R = { T, r, t: 0, me: order.indexOf(me), hazards: [], mudT: 0, done: [], id: 0 };
  R.cars = order.map((k, slot) => Object.assign(newCar(T, CARS[k], slot), {
    k, bot: k !== me, skill: clamp(skill + (r() - 0.5) * 0.3, 0.05, 1), mem: {}, item: null, roll: 0, fuel: RULES.startFuel, urea: CARS[k].fuel === "diesel" ? 1 : null, smoke: 0,
    belt: 0, mud: 0, place: slot + 1, batt: 0, usedItem: false, usedFuel: false,
  }));
  R.boxes = []; for (const f of [0.1, 0.34, 0.58, 0.83]) for (const d of [-5.4, -1.8, 1.8, 5.4]) R.boxes.push(spot(T, f * T.len, d, { back: 0 }));
  // cans: petrol and diesel side by side (choose your line), and petrol alone in between, because more cars need it
  R.cans = []; for (let i = 0; i < 8; i++) { const s = ((i + 0.6) / 8) * T.len, d = [4.6, -4.2, 2, -5, 5, -2][i % 6]; R.cans.push(spot(T, s, d, { kind: "petrol", back: 0 })); if (i % 2 === 0) R.cans.push(spot(T, s + 3, -d, { kind: "diesel", back: 0 })); }
  moveUrea(R); if (solo) { R.boxes = []; R.cans = []; R.urea = null; R.cars[0].urea = null; R.cars[0].fuel = 0; }
  return R;
}
function moveUrea(R) { const f = [0.05, 0.22, 0.4, 0.53, 0.7, 0.92], was = R.urea ? R.urea.f : -1; let f2; do f2 = f[Math.floor(R.r() * f.length)]; while (f2 === was); R.urea = spot(R.T, f2 * R.T.len, (R.r() * 2 - 1) * 5, { f: f2, kind: "urea", back: 2 }); }

/** One step. input is the person's: { steer, drift, brake, fuel, item } (fuel and item count once per press). Returns [{ e, c, … }], c = index in R.cars. */
export function stepRace(R, input, F = FEEL) {
  const { T, cars, r } = R, out = [], say = (e, c, o) => out.push({ e, c, ...o }); R.t += DT; R.mudT = Math.max(0, R.mudT - DT);
  const rank = cars.map((c, i) => i).sort((a, b) => (cars[a].doneAt ?? 1e9) - (cars[b].doneAt ?? 1e9) || cars[b].prog - cars[a].prog || a - b); rank.forEach((i, k) => (cars[i].place = k + 1));
  const leader = cars[rank[0]], last = cars.some((c) => c.lap >= T.laps), person = cars[R.me];

  /** A hit, decided by the car it happens to. Returns false when protected. */
  const hit = (i, why) => { const c = cars[i]; if (c.hit > 0 || c.safe > 0) return false; if (c.belt > 0) { c.belt = 0; c.safe = 0.8; say("saved", i); return false; } c.hit = RULES.spin; c.safe = RULES.spin + RULES.safe; c.boost = 0; c.drift = 0; c.charge = 0; c.level = 0; say("hit", i, { why }); return true; };
  const use = (i) => {
    const c = cars[i], it = c.item; if (!it || c.roll > 0 || c.hit > 0) return; c.item = null; say("use", i, { item: it });
    if (it === "tank") c.fuel = RULES.tank;
    if (it === "belt") c.belt = RULES.belt;
    if (it === "hole") R.hazards.push({ ...spot(T, c.s - 5.5, clamp(c.d, -T.def.half + 1.6, T.def.half - 1.6)), kind: "hole", id: ++R.id, life: RULES.hole, by: i });
    if (it === "cam") R.hazards.push({ ...spot(T, c.s - 8, 0), kind: "cam", id: ++R.id, life: RULES.cam, by: i, seen: [] });
    if (it === "tractor") { const s = leader.s + RULES.tractorLead; R.hazards.push({ ...spot(T, s, (r() < 0.5 ? -1 : 1) * 2.8), kind: "tractor", id: ++R.id, life: RULES.tractor, by: i }); }
    if (it === "mud") cars.forEach((o, k) => { if (k !== i && o.prog > c.prog && !o.done) { if (o.belt > 0) { o.belt = 0; say("saved", k); } else { o.mud = RULES.mud; say("mud", k); if (k === R.me) R.mudT = 9; } } });
    if (it === "swap") { const k = rank[c.place - 2]; if (k === undefined || cars[k].done) { c.item = it; out.pop(); return; } const o = cars[k]; for (const f of ["x", "z", "th", "mv", "v", "i", "s", "d", "prog", "lap", "lapStart"]) { const q = c[f]; c[f] = o[f]; o[f] = q; } for (const q of [c, o]) { q.drift = 0; q.level = 0; q.charge = 0; q.safe = Math.max(q.safe, 1); } say("swap", k, { by: i }); say("swap", i, { by: i }); }
  };
  const burn = (i) => { const c = cars[i]; if (c.fuel < 1 || c.hit > 0 || c.nitro > 0) return; const f = RULES[c.spec.fuel]; c.fuel--; c.boost = Math.max(c.boost, f.time); c.bk = Math.max(c.bk, f.top); c.nitro = f.time; say("nitro", i); };

  // 1. every car drives
  cars.forEach((c, i) => {
    const auto = c.bot || c.done || R.auto; let q = auto ? botInput(R, i) : input;
    if (auto && person && person !== c && !c.done) c.band = 1 + clamp((person.prog - c.prog) / 160, -1, 1) * RULES.band;
    c.draft = !c.done && c.v > 15 && cars.some((o) => { if (o === c) return false; const q2 = ahead(T, c.s, o.s); return q2 > 4 && q2 < 17 && Math.abs(o.d - c.d) < 2.2; }); if (!auto || !person || person === c) c.band = 1; if (c.draft) c.band += RULES.draft;
    if (q.item && !c.usedItem) use(i); if (q.fuel && !c.usedFuel) burn(i); c.usedItem = !!q.item; c.usedFuel = !!q.fuel;
    c.nitro = Math.max(0, (c.nitro || 0) - DT); c.belt = Math.max(0, c.belt - DT); c.mud = Math.max(0, c.mud - DT);
    if (c.roll > 0) { c.roll -= DT; if (c.roll <= 0) say("item", i); }
    const was = c.prog; for (const e of stepCar(c, q, T, F)) { say(e, i); if (e === "finish") { c.doneAt = R.t; R.done.push(i); } }
    if (c.spec.battery && c.drift && c.fuel < RULES.tank) { c.batt += DT / RULES.battery; if (c.batt >= 1) { c.batt = 0; c.fuel++; say("fuel", i, { own: true }); } }
    if (c.urea !== null && !c.done) { c.urea = Math.max(0, c.urea - Math.max(0, c.prog - was) / (RULES.urea * T.len)); const lv = c.urea <= 0 ? 2 : c.urea < RULES.ureaLow ? 1 : 0; if (lv > c.smoke) say("smoke", i, { level: lv }); c.smoke = lv; }
  });

  // 2. cars push each other apart; the lighter one gives way
  for (let a = 0; a < cars.length; a++) for (let b = a + 1; b < cars.length; b++) {
    const A = cars[a], B = cars[b]; if (Math.abs(A.x - B.x) > 5 || Math.abs(A.z - B.z) > 5 || Math.abs(hopY(A) - hopY(B)) > 0.8) continue;
    let best = 0, nx = 0, nz = 0; const [la, wa] = A.spec.size, [lb, wb] = B.spec.size, ra = wa / 2, rb = wb / 2;
    for (const u of [-1, 0, 1]) for (const w of [-1, 0, 1]) { // each car is three circles in a row
      const dx = A.x + Math.sin(A.th) * u * (la / 2 - ra) - B.x - Math.sin(B.th) * w * (lb / 2 - rb), dz = A.z + Math.cos(A.th) * u * (la / 2 - ra) - B.z - Math.cos(B.th) * w * (lb / 2 - rb), q = Math.hypot(dx, dz) || 0.01, over = ra + rb - q;
      if (over > best) { best = over; nx = dx / q; nz = dz / q; }
    }
    if (!best) continue;
    const ma = 2 + A.spec.weight, mb = 2 + B.spec.weight, sa = mb / (ma + mb), sb = 1 - sa;
    const va = [Math.sin(A.mv) * A.v, Math.cos(A.mv) * A.v], vb = [Math.sin(B.mv) * B.v, Math.cos(B.mv) * B.v], close = (vb[0] - va[0]) * nx + (vb[1] - va[1]) * nz;
    for (const [C, s, m] of [[A, 1, sa], [B, -1, sb]]) {
      C.x += nx * s * best * m; C.z += nz * s * best * m;
      if (close > 0) { const p = (close * 0.7 + 1.5) * m * 2 * s, along = (nx * Math.sin(C.mv) + nz * Math.cos(C.mv)) * p; C.v = clamp(C.v + along * 0.6, 0, 60); C.kx += nx * p * 0.8; C.kz += nz * p * 0.8; }
    }
    if (close > 3 && !(A.knock > 0) ) { say("knock", a, { o: b, f: close }); say("knock", b, { o: a, f: close }); A.knock = B.knock = 0.4; }
  }

  // 3. things on the road
  const near = (c, o, q) => Math.abs(c.x - o.x) < q && Math.abs(c.z - o.z) < q && Math.hypot(c.x - o.x, c.z - o.z) < q;
  for (const b of R.boxes) { if (b.back > 0) { b.back -= DT; continue; } const i = cars.findIndex((c) => !c.done && near(c, b, 2.3)); if (i < 0) continue; b.back = last ? RULES.boxBackLast : RULES.boxBack; const c = cars[i]; say("box", i, { x: b.x, z: b.z }); if (!c.item) { c.item = draw(r, ODDS[c.place === 1 ? 0 : c.place <= 4 ? 1 : 2]); c.roll = RULES.roll; } }
  for (const b of R.urea ? [...R.cans, R.urea] : R.cans) {
    if (b.back > 0) { b.back -= DT; continue; }
    const i = cars.findIndex((c) => !c.done && (b.kind !== "urea" || c.urea !== null) && hopY(c) < 0.45 && near(c, b, 2.2)); if (i < 0) continue; const c = cars[i];
    if (b.kind === "urea") { c.urea = 1; c.smoke = 0; say("urea", i); moveUrea(R); continue; }
    b.back = RULES.canBack;
    if (b.kind === c.spec.fuel) { c.fuel = Math.min(RULES.tank, c.fuel + 1); say("fuel", i); }
    else { const had = c.fuel >= 1 || c.nitro > 0; if (c.nitro > 0) { c.nitro = 0; c.boost = 0; } else c.fuel = Math.max(0, c.fuel - 1); if (had) say("wrong", i); }
  }
  for (const h of R.hazards) {
    h.life -= DT;
    if (h.kind === "tractor") Object.assign(h, spot(T, h.s + RULES.tractorV * DT, h.d));
    cars.forEach((c, i) => {
      if (c.done) return;
      if (h.kind === "hole" && hopY(c) < 0.3 && near(c, h, 1.9) && !(h.life > RULES.hole - 0.6 && i === h.by)) { if (hit(i, "hole")) h.hits = (h.hits || 0) + 1; if (h.hits > 2) h.life = 0; }
      if (h.kind === "tractor" && near(c, h, 3)) { hit(i, "tractor"); const q = Math.hypot(c.x - h.x, c.z - h.z) || 1; c.x += ((c.x - h.x) / q) * 0.25; c.z += ((c.z - h.z) / q) * 0.25; }
      if (h.kind === "cam" && i !== h.by && !h.seen.includes(i) && Math.abs(ahead(T, h.s, c.s)) < 2) { h.seen.push(i); if (c.v > RULES.camTop && !(c.safe > 0)) { if (c.belt > 0) { c.belt = 0; say("saved", i); } else { c.slow = RULES.camSlow; c.boost = 0; c.nitro = 0; say("flash", i, { x: h.x, z: h.z }); } } }
    });
  }
  R.hazards = R.hazards.filter((h) => h.life > 0);
  return out;
}
function draw(r, odds) { const e = Object.entries(odds); let x = r() * e.reduce((a, [, w]) => a + w, 0); for (const [k, w] of e) if ((x -= w) < 0) return k; return e[0][0]; }

/** A computer driver: aims at a point ahead, drifts through long bends, picks what it needs, avoids what it can. skill 0…1. */
export function botInput(R, i) {
  const { T, cars, r } = R, c = cars[i], m = c.mem, half = T.def.half, look = 6 + c.v * 0.35, p = T.at(c.s + look), far = T.at(c.s + look + 14), skill = c.skill;
  let want = clamp(far.k * 34, -1, 1) * -0.2 * half * skill, goal = 1e9; // lean to the inside of the bend
  m.think = (m.think || 0) - DT;
  if (m.think <= 0 && !c.done) { // a few times a second: what is worth a detour, what must be avoided?
    m.think = 0.16 + r() * 0.1; m.want = null; m.shy = [];
    const pick = (o, worth) => { const q = ahead(T, c.s, o.s); if (o.back > 0.3 || q < 5 || q > 46) return; const cost = q + Math.abs(o.d - c.d) * 2.6 - worth; if (Math.abs(o.d - c.d) < q * 0.42 && cost < goal) { goal = cost; m.want = { s: o.s, d: o.d }; } };
    if (!c.item) for (const b of R.boxes) pick(b, 10 + ((b.s * 7 + b.d * 13 + i * 31) % 9));
    for (const b of R.cans) if (b.kind === c.spec.fuel) { if (c.fuel < RULES.tank) pick(b, 8 + skill * 10); } else if (ahead(T, c.s, b.s) > 0 && ahead(T, c.s, b.s) < 24 && b.back <= 0) m.shy.push([b.s, b.d, 2.6]);
    if (c.urea !== null && c.urea < 0.75) pick(R.urea, 22);
    for (const h of R.hazards) { const q = ahead(T, c.s, h.s); if (h.kind !== "cam" && q > 0 && q < 14 + skill * 24 && !(m.blind === h.id)) { if (m.saw !== h.id) { m.saw = h.id; if (r() > 0.45 + skill * 0.5) { m.blind = h.id; continue; } } m.shy.push([h.s, h.d, h.kind === "hole" ? 3.2 : 4.2]); } }
  }
  if (m.want) { const q = ahead(T, c.s, m.want.s); if (q < 1) m.want = null; else want = m.want.d; }
  for (const [s, d, w] of m.shy || []) if (ahead(T, c.s, s) > 0 && Math.abs(want - d) < w) want = d + (c.d >= d ? w : -w) * (Math.abs(d + (c.d >= d ? w : -w)) > half - 0.8 ? -1 : 1);
  for (const o of cars) { if (o === c) continue; const q = ahead(T, c.s, o.s); if (q > 1 && q < 11 && o.v < c.v + 1 && Math.abs(want - o.d) < 2.5) { want = o.d + (c.d >= o.d ? 2.7 : -2.7); break; } } // overtake
  want = clamp(want, -half + 1.2, half - 1.2); m.d = (m.d ?? c.d) + (want - (m.d ?? c.d)) * Math.min(1, DT * 4);
  const tx = p.x + p.rx * m.d, tz = p.z + p.rz * m.d, err = angDiff(Math.atan2(tx - c.x, tz - c.z), c.mv);
  let bend = 0; for (let a = 4; a < 34; a += 5) bend += T.at(c.s + a).k * 5; // turn over the next stretch
  m.wait = Math.max(0, (m.wait || 0) - DT); const was = m.hold;
  if (!c.drift) m.hold = !c.rug && !m.wait && skill > 0.4 && Math.abs(bend) > 0.9 && Math.abs(err) > 0.1 && Math.sign(bend) === Math.sign(err);
  else if (Math.abs(bend) < 0.16 || Math.sign(bend) !== -c.drift || c.d * -c.drift > p.half - 0.5) m.hold = false;
  if (was && !m.hold) m.wait = 0.5;
  let steer = clamp(-err * (c.drift ? 5 : 3.2), -1, 1); if (c.mud > 0) steer = clamp(steer + Math.sin(R.t * 5 + i) * 0.35, -1, 1);
  // buttons
  let item = false, fuel = false; m.act = (m.act ?? 1 + r() * 2) - DT;
  if (m.act <= 0 && !c.done) {
    m.act = 0.35 + r() * 0.5;
    const behind = cars.some((o) => o !== c && ahead(T, o.s, c.s) > 4 && ahead(T, o.s, c.s) < 22), me = cars[R.me], atMe = me && c.bot && me.prog > c.prog;
    if (c.item && c.roll <= 0) { m.held = (m.held || 0) + 1; item = c.item === "tank" ? c.fuel < 2 : c.item === "belt" ? m.held > 2 : c.item === "hole" || c.item === "cam" ? behind && r() < 0.5 : c.item === "swap" ? c.place > 1 && r() < 0.3 : !(atMe && R.mudT > 0) && r() < 0.35; if (item) m.held = 0; }
    if (c.fuel >= 1 && c.boost <= 0 && Math.abs(bend) < 0.35 && !c.rug && r() < 0.25 + skill * 0.5) fuel = true;
  }
  const camAhead = R.hazards.some((h) => h.kind === "cam" && h.by !== i && !h.seen.includes(i) && ahead(T, c.s, h.s) > 0 && ahead(T, c.s, h.s) < 9);
  return { steer, drift: !!m.hold, brake: camAhead && skill > 0.75 && c.v > RULES.camTop, item, fuel };
}
