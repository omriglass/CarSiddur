// Level construction: real fleet + real ride loads from ../data/packing.json when present, else made-up ones.
// Deterministic (seeded). Every level is verified solvable with the same rules the game uses.
import { buildCar, solve, byId, slackOf } from "./rules.js";

export function rng(seed) {
  let s = seed >>> 0;
  return () => { s = (s + 0x6d2b79f5) >>> 0; let t = s; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}
const pick = (r, arr) => arr[Math.floor(r() * arr.length)];

const STD = [{ a: 5, c: 0, b: 0 }, { a: 3, c: 1, b: 0 }, { a: 3, c: 0, b: 1 }, { a: 2, c: 2, b: 0 }];
export const DEFAULT_FLEET = [
  { name: "ברונו", configs: [...STD, { a: 2, c: 0, b: 2 }] },
  { name: "שרק", configs: STD },
  { name: "סילביה", configs: STD },
  { name: "חושי", configs: STD },
  { name: "מריסה", largeTrunk: true, configs: STD },
  { name: "ריטה", largeTrunk: true, configs: STD },
  { name: "טוסיה", largeTrunk: true, towHitch: true, configs: [{ a: 5, c: 0, b: 0 }, { a: 4, c: 1, b: 0 }, { a: 4, c: 0, b: 1 }, { a: 3, c: 2, b: 0 }] },
  { name: "מישל", configs: [{ a: 7, c: 0, b: 0 }, { a: 3, c: 3, b: 0 }, { a: 3, c: 0, b: 3 }, { a: 4, c: 2, b: 1 }, { a: 4, c: 1, b: 2 }] },
];

export async function loadData() {
  try {
    const r = await fetch("../data/packing.json", { cache: "no-store" });
    if (!r.ok) return null;
    const d = await r.json();
    if (!d.cars || !d.cars.length) return null;
    return d;
  } catch (e) { return null; }
}

const SHAPES = {
  S1: [[0, 0], [1, 0]], S2: [[0, 0], [1, 0], [0, 1], [1, 1]], L3: [[0, 0], [0, 1], [1, 1]], I3: [[0, 0], [1, 0], [2, 0]],
  L4: [[0, 0], [0, 1], [0, 2], [1, 2]], T4: [[0, 0], [1, 0], [2, 0], [1, 1]], B1: [[0, 0]],
};
const PIECE_SETS = {
  1: [["S1"], ["S2"], ["L3"], ["I3"]],
  2: [["S1", "L3"], ["S2", "I3"], ["S1", "S1"], ["L3", "L3"]],
  3: [["S1", "L3", "B1"], ["S2", "S1", "L3"], ["I3", "S1", "S1"], ["T4", "S1", "B1"]],
};

export function makeItems(c, r) {
  const items = [];
  const nd = Math.min(c.nd || 0, Math.max(0, c.a - 1));
  for (let i = 0; i < c.a; i++) items.push({ id: "a" + (i + 1), type: "adult", drives: i >= nd });
  for (let i = 0; i < c.c; i++) items.push({ id: "c" + (i + 1), type: "childSeat" });
  for (let i = 0; i < c.b; i++) items.push({ id: "b" + (i + 1), type: "booster" });
  if (c.lug) pick(r, PIECE_SETS[Math.min(3, c.lug)]).forEach((k, i) => items.push({ id: "l" + (i + 1), type: "luggage", cells: SHAPES[k], shape: k, alt: i % 2 }));
  if (c.tow) items.push({ id: "t1", type: "tow" });
  return items;
}

const extraItem = () => ({ id: "x1", type: "adult", drives: true, extra: true });

function carsFrom(data) {
  const src = data && data.cars ? data.cars.filter((c) => c.type === "shared" && c.configs) : null;
  return (src && src.length ? src : DEFAULT_FLEET).map((d) => buildCar(d));
}

// the tightest car that takes the ride (smallest leftover), or a random solvable one when `loose`
function solvableCars(cars, items) {
  const out = [];
  for (const car of cars) { const s = solve(car, items); if (s) out.push({ car, sol: s }); }
  return out;
}

function makeLevel(base, items, cars, r, opts = {}) {
  if (items.length > 10) return null;
  const ok = solvableCars(cars, items);
  if (!ok.length) return null;
  let car;
  if (opts.loose) car = pick(r, ok).car;
  else { ok.sort((x, y) => slackOf(x.car, x.sol) - slackOf(y.car, y.sol) || (x.car.name < y.car.name ? -1 : 1)); car = ok[0].car; }
  const lvl = { ...base, items, cars: [car] };
  if (opts.extra) {
    const withX = [...items, extraItem()];
    if (solve(car, withX)) lvl.items = withX;
  }
  return lvl;
}

const sigOf = (c) => [c.a, c.c, c.b, c.lug, c.tow ? 1 : 0, c.merged ? 1 : 0].join();
const score = (c) => c.a + 1.6 * (c.c + c.b) + 2 * c.lug + 1.8 * (c.tow ? 1 : 0) + (c.nd || 0) * 1.2 + (c.merged ? 1 : 0);

// made-up single-ride loads: a children, b boosters, lug pieces, tow, nd = adults who do not drive
const MADE = [
  { a: 2, c: 0, b: 0, lug: 0 }, { a: 3, c: 0, b: 1, lug: 0 }, { a: 1, c: 0, b: 0, lug: 2, need: "lt" }, { a: 3, c: 0, b: 0, lug: 1, nd: 1, need: "lt" },
  { a: 2, c: 2, b: 0, lug: 0 }, { a: 2, c: 1, b: 0, lug: 2, need: "lt", extra: true }, { a: 3, c: 1, b: 0, lug: 1, nd: 1, need: "lt", extra: true },
  { a: 4, c: 0, b: 0, lug: 2, need: "lt" }, { a: 2, c: 0, b: 0, lug: 1, tow: true, need: "tow" }, { a: 3, c: 2, b: 0, lug: 1, need: "lt", extra: true },
  { a: 4, c: 1, b: 0, lug: 0, extra: true }, { a: 3, c: 2, b: 0, lug: 0, tow: true, need: "tow" }, { a: 5, c: 0, b: 0, lug: 0, nd: 2 },
  { a: 4, c: 2, b: 0, lug: 0, need: "seven" }, { a: 3, c: 2, b: 0, lug: 2, tow: true, need: "tow" }, { a: 4, c: 1, b: 1, lug: 0, need: "seven", extra: true },
];

const carFilter = (need) => (car) => !need || (need === "lt" && car.largeTrunk) || (need === "tow" && car.towHitch) || (need === "seven" && car.total >= 7);

export function buildLevels(data) {
  const cars = carsFrom(data);
  const r = rng(20261211);
  const levels = [];
  const seen = new Set();
  const realRides = data && data.rides ? data.rides : [];
  const toComp = (x) => ({ a: x.adults, c: x.childSeats, b: x.boosters, lug: Math.min(3, x.luggage), tow: !!x.tow, merged: !!x.merged });

  // --- A: single rides (real shapes + made-up) ordered by difficulty
  const poolA = [];
  const realShapes = new Map();
  for (const x of realRides) {
    const c = toComp(x);
    if (c.merged || c.a + c.c + c.b > 6) continue;
    const k = sigOf(c);
    if (!realShapes.has(k)) realShapes.set(k, c);
  }
  for (const c of realShapes.values()) poolA.push({ c, real: true });
  for (const m of MADE) if (!realShapes.has(sigOf(m))) poolA.push({ c: m, real: false });
  poolA.sort((x, y) => score(x.c) - score(y.c) || (sigOf(x.c) < sigOf(y.c) ? -1 : 1));
  if (!realRides.length) poolA.unshift({ c: { a: 1, c: 0, b: 0, lug: 0 }, real: false });
  for (const p of poolA) {
    const c = p.c; const k = sigOf(c);
    if (seen.has(k)) continue;
    const items = makeItems(c, r);
    const cand = cars.filter(carFilter(c.need || (c.lug ? "lt" : c.tow ? "tow" : null)));
    const lvl = makeLevel({ source: p.real ? "real" : "made", group: "A", merged: false }, items, cand, r, { loose: score(c) < 4.5, extra: c.extra || (p.real && score(c) > 5 && r() < 0.5) });
    if (lvl) { seen.add(k); levels.push(lvl); }
  }
  // tiers by position
  levels.forEach((l, i) => { l.tier = i < 4 ? 0 : i < 12 ? 1 : 2; });
  // keep the whole set from growing past ~22 single levels
  const singles = levels.slice(0, 20);

  // --- B: two rides merged into one car
  const merged = [];
  const realMerged = new Map();
  for (const x of realRides) if (x.merged && x.adults + x.childSeats + x.boosters >= 4) { const c = toComp(x); const k = sigOf(c); if (!realMerged.has(k)) realMerged.set(k, c); }
  const bSpecs = [];
  for (const c of [...realMerged.values()].sort((x, y) => score(x) - score(y))) bSpecs.push({ c, real: true });
  const madeB = [{ a: 4, c: 1, b: 0, lug: 1, need: "lt" }, { a: 4, c: 2, b: 0, lug: 0, need: "seven" }, { a: 5, c: 1, b: 1, lug: 0, need: "seven" }, { a: 3, c: 2, b: 0, lug: 2, need: "lt" },
    { a: 5, c: 0, b: 0, lug: 3, need: "lt", nd: 1 }, { a: 4, c: 2, b: 0, lug: 1, tow: true, need: "tow" }, { a: 5, c: 2, b: 0, lug: 0, need: "seven", nd: 1 }, { a: 4, c: 1, b: 2, lug: 0, need: "seven" }];
  for (const c of madeB) bSpecs.push({ c: { ...c, merged: true }, real: false });
  for (const p of bSpecs) {
    const c = p.c; const k = "m" + sigOf(c);
    if (seen.has(k)) continue;
    const items = makeItems(c, r);
    const cand = cars.filter(carFilter(c.need || (c.lug ? "lt" : c.tow ? "tow" : null)));
    const lvl = makeLevel({ source: p.real ? "real" : "made", group: "B", merged: true, tier: 3 }, items, cand, r, { extra: c.a < 5 && r() < 0.4 });
    if (lvl) { seen.add(k); merged.push(lvl); }
  }
  merged.sort((x, y) => x.items.length - y.items.length);

  // --- C: which of 2-3 cars takes this ride?
  const choose = [];
  const rc = rng(777);
  for (let tries = 0; choose.length < 9 && tries < 4000; tries++) {
    const stage = choose.length;
    const c = { a: 2 + Math.floor(rc() * 3), c: Math.floor(rc() * 3), b: rc() < 0.25 ? 1 : 0, lug: rc() < 0.5 ? 1 + Math.floor(rc() * 2) : 0, tow: rc() < 0.18, nd: rc() < 0.3 ? 1 : 0 };
    if (stage < 3) { c.c = Math.min(c.c, 1); c.tow = false; }
    const nCars = stage < 3 ? 2 : 3;
    const set = [];
    const pool = [...cars];
    while (set.length < nCars && pool.length) set.push(pool.splice(Math.floor(rc() * pool.length), 1)[0]);
    const items = makeItems(c, rc);
    const fits = set.filter((car) => solve(car, items));
    if (fits.length < 1 || fits.length > Math.ceil(nCars / 2) || fits.length === set.length) continue;
    if (c.a + c.c + c.b < 3 && !c.lug) continue;
    const k = "c" + sigOf(c) + set.map((x) => x.name).join();
    if (seen.has(k)) continue; seen.add(k);
    const lvl = { source: "made", group: "C", merged: false, tier: 4, items, cars: set };
    if (fits.length && rc() < 0.5) { const w = [...items, extraItem()]; if (solve(fits[0], w) && fits.length === 1) lvl.items = w; }
    choose.push(lvl);
  }
  choose.sort((x, y) => x.items.length + x.cars.length - (y.items.length + y.cars.length));

  const all = [...singles, ...merged.slice(0, 8), ...choose.slice(0, 8)];
  all.forEach((l, i) => { l.num = i + 1; l.id = "L" + (i + 1); });
  return { levels: all, cars };
}

// endless: made-up, difficulty grows slowly; deterministic per index
export function endlessLevel(n, cars) {
  const r = rng(9001 + n * 7919);
  const g = Math.min(1, n / 20);
  for (let tries = 0; tries < 400; tries++) {
    const c = { a: 1 + Math.floor(r() * (2 + g * 4)), c: Math.floor(r() * (1 + g * 2.4)), b: r() < 0.3 + g * 0.2 ? 1 : 0, lug: r() < 0.5 ? 1 + Math.floor(r() * (1 + g * 2)) : 0, tow: r() < 0.1 + g * 0.15, nd: r() < 0.3 ? 1 : 0 };
    if (c.a + c.c + c.b > 7 || c.a + c.c + c.b < 2) continue;
    const items = makeItems(c, r);
    const chooseMode = n % 3 === 2;
    const set = [];
    const pool = [...cars];
    const k = chooseMode ? 3 : 4;
    while (set.length < k && pool.length) set.push(pool.splice(Math.floor(r() * pool.length), 1)[0]);
    const fits = set.filter((car) => solve(car, items));
    if (!fits.length) continue;
    if (chooseMode && fits.length === set.length) continue;
    const cs = chooseMode ? set : [fits.sort((x, y) => x.total - y.total)[0]];
    const lvl = { id: "E" + n, num: n, source: "made", group: "E", merged: false, tier: 5, items, cars: cs };
    if (r() < 0.4) { const w = [...items, extraItem()]; if (solve(fits[0], w)) lvl.items = w; }
    return lvl;
  }
  return { id: "E" + n, num: n, source: "made", group: "E", tier: 5, merged: false, items: makeItems({ a: 2, c: 0, b: 0, lug: 0 }, r), cars: [cars[0]] };
}
