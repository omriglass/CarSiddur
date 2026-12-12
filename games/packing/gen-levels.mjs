// Generates levelset.js: exact-fill loading-order levels, each verified with the game's own search.
// node games/packing/gen-levels.mjs   (takes a few minutes; deterministic)
import { writeFileSync } from "node:fs";
import { buildCar, analyze, check, openCells, rotCells, cellsOf, groupsOf, TY, isLarge } from "./rules.js";
import { DEFAULT_FLEET, SHAPES, rng } from "./fleet.js";

const cars = Object.fromEntries(DEFAULT_FLEET.map((d) => [d.name, buildCar(d)]));
const pick = (r, a) => a[Math.floor(r() * a.length)];
const shuffle = (r, a) => { const b = [...a]; for (let i = b.length - 1; i > 0; i--) { const j = Math.floor(r() * (i + 1)); [b[i], b[j]] = [b[j], b[i]]; } return b; };

// people: fill every seat that is not folded with a random, rule-abiding set of riders
function genPersons(car, F, r, o) {
  const open = car.seats.filter((s) => { const g = car.fold.find((q) => q.seats.includes(s.id)); return !(g && F.has(g.id)); });
  for (let attempt = 0; attempt < 30; attempt++) {
    const pl = {}, items = [];
    const taken = new Set();
    let ok = true;
    for (const s of shuffle(r, open)) {
      if (taken.has(s.id)) continue;
      const w = r();
      let it = { type: "adult" }, target = { t: "seat", seat: s.id };
      if (s.driver) { /* adult who drives */ }
      else if (w < o.kids * 0.5 && s.row > 0) it = { type: "childSeat" };
      else if (w < o.kids && s.row > 0) it = { type: "booster" };
      else if (w < o.kids + o.wide && !s.driver) it = { type: "adult", build: "wide" };
      else if (w < o.kids + o.wide + o.slim) it = { type: "adult", build: "slim" };
      else if (w < o.kids + o.wide + o.slim + o.nd && !s.driver) it = { type: "adult", drives: false };
      if (it.build === "wide") {
        if (s.id === car.frontPass) { /* alone */ }
        else {
          const n = s.nb.map((i) => car.seats.find((q) => q.id === i)).filter((q) => q.x > s.x && !taken.has(q.id) && open.includes(q));
          if (s.row === 0 || !n.length) it = { type: "adult" }; else target = { t: "seat", seat: s.id, seat2: n[0].id };
        }
      }
      if (it.type !== "adult" && r() < o.fussy) it.fussy = true;
      it.id = "p" + items.length;
      const ib = Object.fromEntries(items.map((x) => [x.id, x])); ib[it.id] = it;
      if (check(car, ib, pl, F, it, target)) { it = { type: "adult", id: it.id }; ib[it.id] = it; target = { t: "seat", seat: s.id }; if (check(car, ib, pl, F, it, target)) { ok = false; break; } }
      pl[it.id] = target; items.push(it); target.seat2 ? (taken.add(target.seat), taken.add(target.seat2)) : taken.add(s.id);
    }
    if (!ok || items.length + 0 === 0) continue;
    const ib = Object.fromEntries(items.map((x) => [x.id, x]));
    const drv = car.seats.find((s) => s.driver);
    if (!items.some((i) => pl[i.id].seat === drv.id)) continue;
    // a tired child needs an adult in the row
    let fine = true;
    for (const it of items) if (it.fussy) { const row = car.seats.find((q) => q.id === pl[it.id].seat).row; if (!items.some((x) => x.type === "adult" && car.seats.find((q) => q.id === pl[x.id].seat).row === row)) fine = false; }
    if (fine) return items;
  }
  return null;
}
const keysFor = (o, large) => (large ? o.big : o.small);
// equipment: tile every open cell exactly
function genLuggage(car, F, r, o) {
  const cells = openCells(car, F).sort((a, b) => b[1] - a[1] || a[0] - b[0]);
  const cov = {}; // "x,y" -> height 0..2
  const out = [];
  const keys = car.largeTrunk ? o.big : o.small;
  const fits = (cs, d) => cs.every(([x, y]) => cells.some((c) => c[0] === x && c[1] === y) && (cov[x + "," + y] || 0) + d <= 2 && ((cov[x + "," + y] || 0) === 0 || d === 1));
  for (const c of shuffle(r, cells)) {
    let tries = 0;
    while ((cov[c.join(",")] || 0) < 2) {
      tries++;
      const half = tries > 14 ? (cov[c.join(",")] || 0) === 1 : r() < o.half;
      const key = tries > 14 ? "B1" : pick(r, half ? o.halves : keys);
      const rot = Math.floor(r() * 4);
      const vs = rotCells(SHAPES[key], rot);
      // anchor so that a random piece cell lands on c
      const anchor = pick(r, vs);
      const cs = vs.map(([x, y]) => [x - anchor[0] + c[0], y - anchor[1] + c[1]]);
      const d = half ? 1 : 2;
      if (!fits(cs, d)) { if (tries > 60) break; continue; }
      const item = { id: "x", type: "luggage", cells: SHAPES[key], shape: key, half };
      const t = { t: "trunk", ax: Math.min(...cs.map((p) => p[0])), ay: Math.min(...cs.map((p) => p[1])), rot };
      if (check(car, { x: item }, {}, F, item, t)) continue;
      const place = (n) => { for (const [x, y] of cs) cov[x + "," + y] = (cov[x + "," + y] || 0) + n; };
      place(d); out.push({ ...item, rot, at: cs }); if (half && r() < 0.8) { /* a stacked pair covers the cell completely */ if (fits(cs, 1)) { place(1); out.push({ ...item, rot, at: cs }); } }
    }
    if ((cov[c.join(",")] || 0) < 2) return null;
  }
  if (out.length > (o.lugMax || 9)) return null;
  return out;
}
const R = { people: 0, lug: 0, max: 0 };
export function genLevel(r, o) {
  const car = cars[pick(r, o.cars)];
  const gs = car.fold;
  const F = new Set();
  for (const g of gs) if (r() < o.fold) F.add(g.id);
  if (o.trailer && car.trailer) F.add("tr");
  const people = genPersons(car, F, r, o);
  if (!people) { R.people++; return null; }
  const lug = genLuggage(car, F, r, o);
  if (!lug) { R.lug++; return null; }
  const items = [];
  const cnt = { a: 0, c: 0, b: 0 };
  for (const p of people) {
    const k = p.type === "adult" ? "a" : p.type === "childSeat" ? "c" : "b";
    const q = { id: k + ++cnt[k], type: p.type }; if (p.build) q.build = p.build; if (p.fussy) q.fussy = true; if (p.drives === false) q.drives = false; items.push(q);
  }
  lug.forEach((l, i) => items.push({ id: "l" + (i + 1), type: "luggage", cells: l.cells, shape: l.shape, half: l.half, alt: i % 2 }));
  if (items.length > o.maxItems) { R.max++; return null; }
  return { car: car.name, items, fold: [...F] };
}
const base = { kids: 0, wide: 0, slim: 0, nd: 0, fussy: 0, half: 0, fold: 0, maxItems: 9, cars: ["שרק", "ריטה", "מריסה", "סילביה", "חושי"], big: ["B1", "S1", "I3", "L3", "S2", "I4"], small: ["B1"], halves: ["B1", "S1"], trailer: false };

const sigKey = (L) => L.car + "|" + L.items.map((i) => [i.type, i.build || "", i.fussy ? 1 : 0, i.drives === false ? 1 : 0, i.half ? 1 : 0, i.shape || ""].join(".")).sort().join(",") + "|" + L.fold.join();
const gather = (seed, o, want, accept, budgetMs = 100000) => {
  const r = rng(seed), out = [], keys = new Set(), t0 = Date.now();
  const c = { gen: 0, null: 0, dup: 0, an: 0, notok: 0, inc: 0, lay: 0, acc: 0, ms: 0 };
  while (out.length < want && Date.now() - t0 < Number(process.env.BUDGET || budgetMs)) {
    c.gen++;
    const L = genLevel(r, o); if (!L) { c.null++; continue; }
    const k = sigKey(L); if (keys.has(k)) { c.dup++; continue; }
    keys.add(k);
    const t1 = Date.now(); const a = analyze(cars[L.car], L.items, 40000, 2); c.ms += Date.now() - t1; c.an++;
    if (!a.ok && !a.incomplete) { c.notok++; continue; }
    if (a.incomplete) { c.inc++; continue; }
    if (a.layouts > 2) { c.lay++; continue; }
    if (!accept(L, a)) { c.acc++; continue; }
    L.layouts = a.layouts; L.trap = a.dead / a.total; L.nodes = a.nodes; out.push(L);
  }
  console.error("gather", seed, JSON.stringify(R), JSON.stringify(c), "->", out.length);
  return out;
};
const hardness = (L) => L.items.length + L.trap * 12 + L.fold.length * 2 + L.items.filter((i) => i.half).length * 0.5;
const nPeople = (L) => L.items.filter((i) => i.type !== "luggage").length;
const T = (n, ...rest) => Array.from({ length: n }, (_, i) => ({ id: "a" + (i + 1), type: "adult" }));
const lug = (shape, n, half = false) => Array.from({ length: n }, (_, i) => ({ id: "l" + shape + (half ? "h" : "") + (i + 1), type: "luggage", cells: SHAPES[shape], shape, half }));
const hand = (car, items, intro, tier, extra = {}) => { const L = { car, items, fold: [], intro, tier, hand: true, ...extra }; const a = analyze(cars[car], items, 200000); if (!a.ok || a.incomplete || a.layouts > 2) throw new Error("hand level bad " + car + JSON.stringify(a)); L.layouts = a.layouts; L.trap = a.dead / a.total; return L; };
const renum = (items) => { const c = {}; return items.map((i) => { const k = i.type === "luggage" ? "l" : i.id[0]; c[k] = (c[k] || 0) + 1; return { ...i, id: k + c[k] }; }); };

const out = { tiers: [], endless: [] };
const teach = [
  hand("שרק", renum([...T(5), ...lug("B1", 4)]), ["doors"], 0),
  hand("ריטה", renum([...T(5), ...lug("I4", 3)]), ["trunk"], 0),
  hand("ריטה", renum([...T(3), ...lug("I4", 3), ...lug("I3", 1)]), ["fold"], 0),
  hand("מישל", renum([...T(7), ...lug("B1", 4)]), ["row3"], 0),
  hand("טוסיה", renum([...T(5), ...lug("I4", 3), ...lug("S2", 1)]), ["trailer"], 0),
];
const log = (...a) => console.error(...a);
const P = (o) => ({ ...base, ...o });
import { existsSync, readFileSync, mkdirSync } from "node:fs";
const only = process.argv[2];
const GEN = "/tmp/claude-1000/s/164619955097/scratchpad/packing/gen/"; mkdirSync(GEN, { recursive: true });
const cached = (name, fn) => { const f = GEN + name + ".json"; if (only && only !== name && !(only === "endless" && name[0] === "e")) return existsSync(f) ? JSON.parse(readFileSync(f, "utf8")) : []; if (existsSync(f) && !only) return JSON.parse(readFileSync(f, "utf8")); const v = fn(); if (!Array.isArray(v) || v.length || name[0] !== "e") writeFileSync(f, JSON.stringify(v)); return v; };
let t1 = cached("t1", () => gather(101, P({ cars: ["שרק", "ריטה", "מריסה", "סילביה", "חושי"], maxItems: 9 }), 10, (L, a) => nPeople(L) >= 4 && a.dead / a.total > 0.12 && L.items.length >= 8 && L.fold.length === 0, 90000));
let t2 = cached("t2", () => gather(202, P({ cars: ["ריטה", "מריסה", "מישל", "שרק", "טוסיה"], fold: 0.7, half: 0.35, maxItems: 10 }), 10, (L, a) => (L.fold.length > 0 || L.items.some((i) => i.half)) && !L.fold.includes("tr"), 90000));
let t3 = cached("t3", () => gather(303, P({ cars: ["ברונו", "שרק", "ריטה", "סילביה", "חושי", "מריסה", "טוסיה"], kids: 0.3, wide: 0.1, slim: 0.12, nd: 0.08, fussy: 0.4, fold: 0.3, half: 0.15, maxItems: 10 }), 10, (L) => L.items.some((i) => i.type !== "luggage" && (i.type !== "adult" || i.build || i.drives === false)) && !L.fold.includes("tr"), 90000));
let t4 = cached("t4", () => gather(404, P({ cars: ["טוסיה"], trailer: true, kids: 0.1, half: 0.1, fold: 0.1, maxItems: 11, lugMax: 7, big: ["I4", "I4", "S2", "L4", "T4", "Z4", "P5", "I3", "L3"], small: ["B1"] }), 6, (L) => L.fold.includes("tr"), 90000));
let t5 = cached("t5", () => gather(505, P({ cars: ["ברונו", "מישל", "ריטה", "מריסה", "טוסיה"], kids: 0.25, wide: 0.08, slim: 0.1, nd: 0.05, fussy: 0.4, fold: 0.6, half: 0.2, trailer: false, maxItems: 11, lugMax: 8 }), 8, (L, a) => L.items.length >= 9 && a.dead / a.total > 0.2, 100000));
if (only && only !== "final" && only !== "endless") process.exit(0);
if (only === "endless") { /* tiers come from cache */ }
const sorted = (a) => a.sort((x, y) => hardness(x) - hardness(y));
const tierList = [teach.slice(0, 4), sorted(t1), sorted(t2), sorted(t3), [teach[4], ...sorted(t4)], sorted(t5)];
// which car? take late levels and add decoys that cannot finish
log("choose-car");
const pickc = [];
for (const L of sorted([...t3, ...t5]).slice(-12)) {
  const decoys = Object.keys(cars).filter((n) => n !== L.car && cars[n].total !== cars[L.car].total);
  const bad = decoys.filter((n) => { const a = analyze(cars[n], L.items, 20000); return !a.incomplete && !a.ok; });
  if (bad.length >= 2) pickc.push({ ...L, cars: [L.car, ...bad.slice(0, 2)], fold: L.fold, tier: 6 });
  if (pickc.length >= 5) break;
}
tierList.push(pickc);
out.tiers = tierList.map((l, ti) => l.map((L) => ({ car: L.car, cars: L.cars ? shuffle(rng(L.items.length + ti), L.cars) : [L.car], items: L.items, intro: L.intro || [], layouts: L.layouts, trap: +L.trap.toFixed(2) })));
log("endless");
const names = Object.keys(cars);
const S0 = Number(process.env.START || 0), S1 = Number(process.env.END || 60);
const endless = [];
for (let n = 0; n < 60; n++) {
  endless.push(cached("e" + n, () => {
    if (only === "endless" && (n < S0 || n >= S1)) return [];
    const D = Math.min(1, n / 40);
    const o = P({ cars: names, kids: 0.1 + 0.15 * D, wide: 0.08 * D, slim: 0.1 * D, nd: 0.05, fussy: 0.4, fold: 0.3 + 0.4 * D, half: 0.15 + 0.2 * D, trailer: n % 4 === 3, maxItems: 8 + Math.round(3 * D), lugMax: 8 });
    let g = gather(9000 + n * 31, o, 1, (L, a) => a.dead / a.total > 0.1 + 0.2 * D && L.items.length >= 6 + Math.round(3 * D), 12000);
    if (!g.length) g = gather(7000 + n, P({ cars: names, maxItems: 9 }), 1, (L, a) => a.dead / a.total > 0.1, 20000);
    const L = g[0]; return { car: L.car, cars: [L.car], items: L.items, intro: [], layouts: L.layouts, trap: +L.trap.toFixed(2) };
  }));
}
if (only === "endless") process.exit(0);
out.endless = endless;
writeFileSync(new URL("./levelset.js", import.meta.url), "// GENERATED by gen-levels.mjs (exact-fill loading-order levels, each verified by the game's own search). Do not edit.\nexport const LEVELSET = " + JSON.stringify(out) + ";\n");
log("tiers", out.tiers.map((t) => t.length), "endless", endless.length);
