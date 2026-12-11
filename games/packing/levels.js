// Level construction: real fleet (+ real ride loads for labelling) from ../data/packing.json when present, else made-up.
// Deterministic (seeded). Every level is verified solvable with the same rules the game uses.
import { buildCar, solve, countSolutions, slackOf } from "./rules.js";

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
  B1: [[0, 0]], S1: [[0, 0], [1, 0]], S2: [[0, 0], [1, 0], [0, 1], [1, 1]], L3: [[0, 0], [0, 1], [1, 1]], I3: [[0, 0], [1, 0], [2, 0]],
  L4: [[0, 0], [0, 1], [0, 2], [1, 2]], T4: [[0, 0], [1, 0], [2, 0], [1, 1]], I4: [[0, 0], [1, 0], [2, 0], [3, 0]], Z4: [[0, 0], [1, 0], [1, 1], [2, 1]],
  P5: [[0, 0], [1, 0], [0, 1], [1, 1], [0, 2]],
};
export function makeItems(c, r) {
  const items = [];
  const nd = c.nd || 0, wide = c.wide || 0, slim = c.slim || 0;
  for (let i = 0; i < (c.a || 0); i++) {
    const it = { id: "a" + (i + 1), type: "adult" };
    if (i < nd) it.drives = false;
    else if (i < nd + wide) it.build = "wide";
    else if (i < nd + wide + slim) it.build = "slim";
    items.push(it);
  }
  const kids = [];
  for (let i = 0; i < (c.c || 0); i++) kids.push({ id: "c" + (i + 1), type: "childSeat" });
  for (let i = 0; i < (c.b || 0); i++) kids.push({ id: "b" + (i + 1), type: "booster" });
  kids.forEach((k, i) => { if (i < (c.fussy || 0)) k.fussy = true; items.push(k); });
  (c.lug || []).forEach((k, i) => {
    const half = k.startsWith("h:"), key = half ? k.slice(2) : k;
    items.push({ id: "l" + (i + 1), type: "luggage", cells: SHAPES[key], shape: key, half, alt: i % 2 });
  });
  if (c.tow) items.push({ id: "t1", type: "tow" });
  return items;
}
const extraItem = () => ({ id: "x1", type: "adult", drives: true, extra: true });

function carsFrom(data) {
  const src = data && data.cars ? data.cars.filter((c) => c.type === "shared" && c.configs) : null;
  return (src && src.length ? src : DEFAULT_FLEET).map((d) => buildCar(d));
}

// ---- level specs
const H = (...k) => k.map((x) => "h:" + x);
const HAND = [
  // 0: the basics
  { tier: 0, a: 1, car: "שרק" }, { tier: 0, a: 2, car: "שרק" }, { tier: 0, a: 2, c: 1, car: "שרק", intro: ["kid"] }, { tier: 0, a: 3, b: 1, car: "חושי" },
  // 1: equipment
  { tier: 1, a: 1, lug: ["S1"], car: "ריטה", intro: ["rotate"] }, { tier: 1, a: 2, lug: ["L3", "S1"], car: "מריסה" }, { tier: 1, a: 2, c: 1, lug: ["S2", "I3"], car: "ריטה" },
  { tier: 1, a: 3, lug: ["I4", "L3", "S1"], car: "מריסה" }, { tier: 1, a: 2, lug: ["I4", "I4", "I4", "S1"], car: "ריטה", intro: ["fold"] },
  { tier: 1, a: 2, lug: H("S1", "S1", "S1", "S1"), car: "שרק", intro: ["stack"] }, { tier: 1, a: 2, lug: ["S2", ...H("L3", "S1", "S1")], car: "ריטה" },
  // 2: different people
  { tier: 2, a: 2, wide: 1, car: "שרק", intro: ["wide"] }, { tier: 2, a: 4, wide: 2, car: "שרק" }, { tier: 2, a: 4, c: 1, slim: 1, car: "טוסיה", intro: ["slim"] },
  { tier: 2, a: 2, c: 1, fussy: 1, car: "שרק", intro: ["fussy"] }, { tier: 2, a: 3, c: 1, car: "ברונו", intro: ["bruno"] }, { tier: 2, a: 2, c: 2, car: "ברונו" },
  { tier: 2, a: 3, c: 1, fussy: 1, car: "ברונו" },
];
const need = (c) => ((c.lug || []).some((k) => !k.startsWith("h:") && k !== "B1") ? "lt" : null);

function genSpec(r, D) {
  const tot = 2 + Math.floor(r() * (1 + D * 5));
  let k = Math.floor(r() * (Math.min(3, tot - 1) + 1) * (0.4 + D * 0.6));
  const c = { a: Math.max(1, tot - k), c: 0, b: 0 };
  k = tot - c.a;
  for (let i = 0; i < k; i++) { if (r() < 0.3) c.b++; else c.c++; }
  let spare = c.a - 1;
  if (D > 0.25 && r() < 0.35 + D * 0.3 && spare > 0) { c.wide = 1; spare--; if (D > 0.6 && r() < 0.3 && spare > 0) { c.wide = 2; spare--; } }
  if (k > 0 && spare > 0 && r() < 0.5) { c.slim = 1; spare--; }
  if (k > 0 && D > 0.2 && r() < 0.45) c.fussy = 1;
  if (spare > 0 && r() < 0.25) c.nd = 1;
  const nl = Math.floor(r() * (2 + D * 4));
  const keys = Object.keys(SHAPES);
  c.lug = [];
  for (let i = 0; i < nl; i++) {
    const key = D < 0.4 ? pick(r, ["S1", "S2", "L3", "I3"]) : pick(r, keys);
    c.lug.push(D > 0.3 && r() < 0.35 ? "h:" + key : key);
  }
  if (r() < 0.12 + D * 0.1) c.tow = true;
  return c;
}
const rulesUsed = (c) => (c.wide ? 1 : 0) + (c.slim ? 1 : 0) + (c.fussy ? 1 : 0) + ((c.lug || []).some((k) => k.startsWith("h:")) ? 1 : 0) + ((c.lug || []).length > 3 ? 1 : 0) + (c.tow ? 1 : 0);
const carOk = (car, c) => (!c.tow || car.towHitch);

// pick the car(s) for a spec; null when no car takes it
function levelFromSpec(spec, cars, r, base, opts = {}) {
  const items = makeItems(spec, r);
  if (items.length > 10) return null;
  let cand = cars.filter((car) => carOk(car, spec));
  if (spec.car) { const named = cand.filter((c) => c.name === spec.car); if (named.length) cand = named; }
  const ok = [];
  for (const car of cand.sort(() => r() - 0.5)) { const sol = solve(car, items, {}, [], opts.cap || 2500); if (sol) { ok.push({ car, sol }); if (ok.length >= 3) break; } }
  if (!ok.length) return null;
  ok.sort((x, y) => slackOf(x.car, x.sol) - slackOf(y.car, y.sol) || (x.car.name < y.car.name ? -1 : 1));
  const car = opts.loose ? pick(r, ok).car : ok[0].car;
  const lvl = { ...base, spec, items, cars: [car], intro: spec.intro || [] };
  if (spec.extra) { const w = [...items, extraItem()]; if (solve(car, w)) lvl.items = w; }
  return lvl;
}

const sigOf = (c) => [c.a, c.c || 0, c.b || 0, (c.lug || []).length ? 1 : 0, c.tow ? 1 : 0].join();

export function buildLevels(data) {
  const cars = carsFrom(data);
  const realRides = data && data.rides ? data.rides : [];
  const realSet = new Set(realRides.filter((x) => !x.merged).map((x) => [x.adults, x.childSeats, x.boosters, x.luggage > 0 ? 1 : 0, x.tow ? 1 : 0].join()));
  const isReal = (c) => !c.wide && !c.slim && !c.fussy && !c.nd && !(c.lug || []).some((k) => k.startsWith("h:")) && realSet.has(sigOf(c));
  const r = rng(20261211);
  const out = [];
  for (const spec of HAND) {
    const lvl = levelFromSpec(spec, cars, r, { source: isReal(spec) ? "real" : "made", group: "A", merged: false, tier: spec.tier }, { cap: 30000 });
    if (lvl) out.push(lvl); else console.warn("hand level dropped", JSON.stringify(spec));
  }
  // combined rules, growing difficulty
  const rg = rng(4242);
  let n = 0;
  for (let tries = 0; n < 8 && tries < 3000; tries++) {
    const D = 0.35 + (n / 8) * 0.55;
    const spec = genSpec(rg, D);
    if (rulesUsed(spec) < (D > 0.5 ? 2 : 1) || spec.a + (spec.c || 0) + (spec.b || 0) < 3) continue;
    spec.extra = rg() < 0.3;
    const lvl = levelFromSpec(spec, cars, rg, { source: "made", group: "A", merged: false, tier: 3 }, { loose: true });
    if (!lvl) continue;
    const cnt = countSolutions(lvl.cars[0], lvl.items.filter((i) => !i.extra), 30, 2000);
    if (cnt > (D < 0.5 ? 30 : D < 0.75 ? 14 : 6)) continue;
    out.push(lvl); n++;
  }
  // two rides merged: more people, more equipment
  const rm = rng(5151); n = 0;
  for (let tries = 0; n < 8 && tries < 4000; tries++) {
    const D = 0.55 + (n / 8) * 0.4;
    const spec = genSpec(rm, D);
    if (spec.a + (spec.c || 0) + (spec.b || 0) < 5 || rulesUsed(spec) < 2) continue;
    const lvl = levelFromSpec(spec, cars, rm, { source: "made", group: "B", merged: true, tier: 4 }, { loose: true });
    if (!lvl) continue;
    const cnt = countSolutions(lvl.cars[0], lvl.items, 30, 2000);
    if (cnt > (D < 0.75 ? 14 : 6)) continue;
    out.push(lvl); n++;
  }
  // which of 2-3 cars takes this ride?
  const rc = rng(777); n = 0;
  for (let tries = 0; n < 8 && tries < 6000; tries++) {
    const D = 0.4 + (n / 8) * 0.5;
    const spec = genSpec(rc, D);
    if (spec.a + (spec.c || 0) + (spec.b || 0) < 3 || rulesUsed(spec) < 1) continue;
    const items = makeItems(spec, rc);
    if (items.length > 10) continue;
    const nCars = n < 3 ? 2 : 3;
    const set = []; const pool = [...cars];
    while (set.length < nCars && pool.length) set.push(pool.splice(Math.floor(rc() * pool.length), 1)[0]);
    const fits = set.filter((car) => solve(car, items, {}, [], 2500));
    if (fits.length < 1 || fits.length > Math.ceil(nCars / 2) || fits.length === set.length) continue;
    if (fits.length === 1 && countSolutions(fits[0], items, 30, 2000) > 20) continue;
    out.push({ source: "made", group: "C", merged: false, tier: 5, spec, items, cars: set, intro: [] }); n++;
  }
  out.forEach((l, i) => { l.num = i + 1; l.id = "L" + (i + 1); });
  return { levels: out, cars };
}

// endless: made-up, difficulty grows slowly; deterministic per index
export function endlessLevel(n, cars) {
  const r = rng(9001 + n * 7919);
  const D = Math.min(0.95, 0.35 + n / 40);
  for (let tries = 0; tries < 600; tries++) {
    const spec = genSpec(r, D);
    const people = spec.a + (spec.c || 0) + (spec.b || 0);
    if (people < 3 || rulesUsed(spec) < (D > 0.5 ? 2 : 1)) continue;
    const items = makeItems(spec, r);
    if (items.length > 10) continue;
    const chooseMode = n % 3 === 2;
    const set = []; const pool = [...cars];
    const k = chooseMode ? 3 : 4;
    while (set.length < k && pool.length) set.push(pool.splice(Math.floor(r() * pool.length), 1)[0]);
    const fits = set.filter((car) => solve(car, items, {}, [], 2500));
    if (!fits.length) continue;
    if (chooseMode && fits.length === set.length) continue;
    const best = fits.sort((x, y) => x.total - y.total)[0];
    if (countSolutions(best, items, 30, 2000) > (D < 0.6 ? 30 : 12)) continue;
    const lvl = { id: "E" + n, num: n, source: "made", group: "E", merged: false, tier: 6, spec, intro: [], items, cars: chooseMode ? set : [best] };
    if (r() < 0.35) { const w = [...items, extraItem()]; if (solve(best, w)) lvl.items = w; }
    return lvl;
  }
  const spec = { a: 2 };
  return { id: "E" + n, num: n, source: "made", group: "E", tier: 6, merged: false, spec, intro: [], items: makeItems(spec, r), cars: [cars[0]] };
}
