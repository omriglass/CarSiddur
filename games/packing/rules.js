// Pure packing rules: car geometry, placement checks, a small backtracking solver. No DOM.
export const COLS = 4, CELL = 0.68, HALF_H = 0.24;

// def: {name, largeTrunk, towHitch, configs:[{a,c,b}], fold?: [[seatIndex,...],...], middleRule?}
export function buildCar(def) {
  const cfgs = (def.configs && def.configs.length ? def.configs : [{ a: 5, c: 0, b: 0 }]).map((f) => ({ a: f.a, c: f.c, b: f.b }));
  let total = Math.max(...cfgs.map((f) => f.a + f.c + f.b));
  total = Math.max(4, Math.min(7, total));
  const big = total > 5;
  const seats = [];
  const add = (row, x, y, extra = {}) => seats.push({ id: "s" + seats.length, row, x, y, front: row === 0, ...extra });
  add(0, -0.85, 2.4, { driver: true });
  add(0, 0.85, 2.4);
  let rest = total - 2;
  const r2 = Math.min(3, rest); rest -= r2;
  const xs2 = r2 === 3 ? [-0.95, 0, 0.95] : r2 === 2 ? [-0.6, 0.6] : [0];
  xs2.forEach((x) => add(1, x, 0.55));
  if (rest > 0) (rest === 2 ? [-0.5, 0.5] : [0]).forEach((x) => add(2, x, -1.1));
  for (const row of [0, 1, 2]) {
    const rs = seats.filter((s) => s.row === row).sort((a, b) => a.x - b.x);
    rs.forEach((s, i) => { s.nb = [rs[i - 1], rs[i + 1]].filter(Boolean).map((q) => q.id); });
  }
  const rows = big ? 2 : 3;
  const y0 = big ? -2.8 : -1.9;
  const trunk = { cols: COLS, rows, cell: CELL, x0: -COLS * CELL / 2, y0, gridRows: rows + 1 };
  // fold groups: the back seats next to the trunk (left pair + right single of the 5-seater's bench, each seat of the third row)
  const shelfRow = big ? 2 : 1;
  const shelfSeats = seats.filter((s) => s.row === shelfRow);
  let groups;
  if (def.fold) groups = def.fold.map((g) => g.map((i) => seats[i]).filter((s) => s && s.row === shelfRow)).filter((g) => g.length);
  else if (shelfSeats.length === 3) groups = [[shelfSeats[0], shelfSeats[1]], [shelfSeats[2]]];
  else groups = shelfSeats.map((s) => [s]);
  const fold = groups.map((g, i) => {
    const x0 = Math.min(...g.map((s) => s.x)) - 0.58, x1 = Math.max(...g.map((s) => s.x)) + 0.58;
    const cols = []; for (let c = 0; c < COLS; c++) { const cx = trunk.x0 + (c + 0.5) * CELL; if (cx >= x0 && cx <= x1) cols.push(c); }
    return { id: "f" + i, seats: g.map((s) => s.id), cols };
  });
  const mid = seats.find((s) => s.row === 1 && s.nb.length === 2);
  return {
    name: def.name, largeTrunk: !!def.largeTrunk, towHitch: !!def.towHitch, configs: cfgs, total, seats, fold,
    middleRule: !!(def.middleRule || def.name === "ברונו") && !!mid, middleId: mid ? mid.id : null, frontPass: seats[1].id,
    trunk, rearY: y0 - 0.12, hitch: { x: 0, y: y0 - 0.45 },
  };
}

export const rotCells = (cells, rot) => {
  let c = cells.map((p) => [...p]);
  for (let i = 0; i < ((rot % 4) + 4) % 4; i++) c = c.map(([x, y]) => [-y, x]);
  const mx = Math.min(...c.map((p) => p[0])), my = Math.min(...c.map((p) => p[1]));
  return c.map(([x, y]) => [x - mx, y - my]);
};
export const cellsOf = (item, pl) => rotCells(item.cells, pl.rot || 0).map(([x, y]) => [pl.ax + x, pl.ay + y]);
export const configOk = (car, a, c, b) => car.configs.some((f) => f.a >= a && f.c >= c && f.b >= b);
export const seatsOf = (p) => (p.seat2 ? [p.seat, p.seat2] : [p.seat]);
export const isKid = (i) => i.type === "childSeat" || i.type === "booster";
export const isPerson = (i) => i.type === "adult" || isKid(i);
export const isRegular = (i) => i.type === "adult" && i.build !== "slim"; // takes full width beside a child seat
const foldOf = (car, seatId) => car.fold.find((g) => g.seats.includes(seatId));
const seatById = (car, id) => car.seats.find((s) => s.id === id);

export function cellOpen(car, folded, x, y) {
  const t = car.trunk;
  if (x < 0 || y < 0 || x >= t.cols || y >= t.gridRows) return false;
  if (y < t.rows) return car.largeTrunk ? true : y === 0;
  return car.fold.some((g) => folded.has(g.id) && g.cols.includes(x));
}
export const isLarge = (item) => item.type === "luggage" && !item.half && item.cells.length >= 2;

function occupancy(car, ib, pl, skipId) {
  const occ = {};
  for (const [id, p] of Object.entries(pl)) if (id !== skipId && p.t === "seat") for (const s of seatsOf(p)) occ[s] = ib[id];
  return occ;
}
function cellStacks(ib, pl, skipId) {
  const m = {};
  for (const [id, p] of Object.entries(pl)) if (id !== skipId && p.t === "trunk") for (const [x, y] of cellsOf(ib[id], p)) (m[x + "," + y] ||= []).push(ib[id]);
  return m;
}
// stack level a piece would rest on (0 floor, 1 on a half piece)
export function stackLevel(car, ib, pl, item, target) {
  const m = cellStacks(ib, pl, item.id);
  const c = cellsOf(item, target)[0];
  return (m[c[0] + "," + c[1]] || []).length;
}
// something rests on this piece: it cannot be lifted
export function isCovered(ib, pl, id) {
  const p = pl[id]; if (!p || p.t !== "trunk" || (p.z || 0) > 0) return false;
  const mine = new Set(cellsOf(ib[id], p).map((c) => c.join(",")));
  return Object.entries(pl).some(([o, q]) => o !== id && q.t === "trunk" && (q.z || 0) > 0 && cellsOf(ib[o], q).some((c) => mine.has(c.join(","))));
}

// Placements: { itemId: {t:'seat', seat, seat2?} | {t:'trunk', ax, ay, rot, z?} | {t:'hitch'} }
// check(): null when `item` may go to `target` given the OTHER placements `pl` and the folded seat groups; else {code, ...}.
export function check(car, ib, pl, folded, item, target) {
  const person = isPerson(item), kid = isKid(item);
  const placed = Object.entries(pl).filter(([id]) => id !== item.id).map(([id, p]) => ({ item: ib[id], p }));
  if (target.t === "seat") {
    if (!person) return { code: item.type === "tow" ? "towSpot" : "luggageSeat" };
    const ids = seatsOf(target), seats = ids.map((i) => seatById(car, i));
    const seat = seats[0];
    const occ = occupancy(car, ib, pl, item.id);
    const wide = item.build === "wide";
    if (wide) {
      if (ids.length === 1) { if (seat.id !== car.frontPass) return { code: seat.driver ? "wideDriver" : "wideAlone" }; }
      else {
        if (seats[0].row !== seats[1].row || !seats[0].nb.includes(seats[1].id)) return { code: "widePair" };
        if (seats.some((s) => s.driver)) return { code: "wideDriver" };
        if (seats[0].row === 0) return { code: "wideDriver" };
      }
    } else if (ids.length > 1) return { code: "widePair" };
    for (const s of seats) { const g = foldOf(car, s.id); if (g && folded.has(g.id)) return { code: "seatFolded" }; }
    if (ids.some((i) => occ[i])) return { code: "seatTaken" };
    if (kid && seat.front) return { code: "kidFront" };
    if (seat.driver) {
      if (kid) return { code: "driverKid" };
      if (item.drives === false) return { code: "driverNoDrive" };
    }
    // ברונו: nobody in the middle beside a child, no child in the middle
    if (car.middleRule) {
      const mid = seatById(car, car.middleId);
      if (ids.includes(mid.id)) {
        if (kid) return { code: "kidMiddle" };
        if (mid.nb.some((n) => occ[n] && isKid(occ[n]))) return { code: "middleBlocked" };
      } else if (kid && mid.nb.includes(seat.id) && occ[mid.id]) return { code: "sideBlocked" };
    }
    // child seats take extra width: only slim adults (or children) beside them
    for (const s of seats) for (const n of s.nb) {
      if (ids.includes(n) || !occ[n]) continue;
      const o = occ[n];
      if (item.type === "childSeat" && isRegular(o)) return { code: "childWidth" };
      if (isRegular(item) && o.type === "childSeat") return { code: "adultWidth" };
    }
    let a = 0, c = 0, b = 0;
    for (const o of placed) if (o.p.t === "seat") { if (o.item.type === "adult") a += seatsOf(o.p).length; else if (o.item.type === "childSeat") c++; else b++; }
    if (item.type === "adult") a += ids.length; else if (item.type === "childSeat") c++; else b++;
    if (!configOk(car, a, c, b)) {
      const maxC = Math.max(...car.configs.map((f) => f.c)), maxB = Math.max(...car.configs.map((f) => f.b));
      if (item.type === "childSeat" && c > maxC) return maxC === 0 ? { code: "cfgChild0" } : { code: "cfgChild", n: maxC };
      if (item.type === "booster" && b > maxB) return maxB === 0 ? { code: "cfgBooster0" } : { code: "cfgBooster", n: maxB };
      if (item.type === "adult") return { code: "cfgAdult" };
      return { code: "cfgMix" };
    }
    return null;
  }
  if (target.t === "trunk") {
    if (person) return { code: "personTrunk" };
    if (item.type === "tow") return { code: "towSpot" };
    if (isLarge(item) && !car.largeTrunk) return { code: "noLargeTrunk" };
    const cells = cellsOf(item, target);
    if (cells.some(([x, y]) => x < 0 || y < 0 || x >= car.trunk.cols || y >= car.trunk.gridRows)) return { code: "luggageFit" };
    if (cells.some(([x, y]) => !cellOpen(car, folded, x, y))) return { code: car.largeTrunk ? "luggageFit" : "closedCell" };
    const m = cellStacks(ib, pl, item.id);
    const counts = cells.map(([x, y]) => (m[x + "," + y] || []).length);
    const occs = cells.flatMap(([x, y]) => m[x + "," + y] || []);
    if (!item.half) { if (counts.some((n) => n > 0)) return { code: "luggageFit" }; return null; }
    if (occs.some((o) => !o.half)) return { code: "stackOnFull" };
    if (counts.some((n) => n >= 2)) return { code: "stackTooHigh" };
    if (new Set(counts).size > 1) return { code: "stackUneven" };
    if (counts[0] === 1) { // only a half that lies fully under the new piece's footprint cells is a base: no overhang
      const lower = new Set(occs.map((o) => o.id));
      if (lower.size > 1) return { code: "stackUneven" };
    }
    return null;
  }
  if (target.t === "hitch") {
    if (item.type !== "tow") return { code: "towOnly" };
    if (!car.towHitch) return { code: "towNoHitch" };
    if (placed.some((o) => o.p.t === "hitch")) return { code: "hitchTaken" };
    return null;
  }
  return { code: "luggageSeat" };
}

export const required = (level) => level.items.filter((i) => !i.extra);
export function driverOk(car, ib, pl) {
  const d = car.seats.find((s) => s.driver);
  return Object.entries(pl).some(([id, p]) => p.t === "seat" && p.seat === d.id && ib[id].type === "adult" && ib[id].drives !== false);
}
// a tired, crying child wants an adult in the same row
export function fussyBad(car, ib, pl) {
  const out = [];
  for (const [id, p] of Object.entries(pl)) {
    const it = ib[id];
    if (p.t !== "seat" || !isKid(it) || !it.fussy) continue;
    const row = seatById(car, p.seat).row;
    const ok = Object.entries(pl).some(([o, q]) => q.t === "seat" && ib[o].type === "adult" && seatsOf(q).some((s) => seatById(car, s).row === row));
    if (!ok) out.push(id);
  }
  return out;
}
export const byId = (items) => Object.fromEntries(items.map((i) => [i.id, i]));

function targetsFor(car, item) {
  const out = [];
  if (item.type === "tow") return [{ t: "hitch" }];
  if (item.type === "luggage") {
    const seen = new Set();
    for (let rot = 0; rot < 4; rot++) {
      const key = JSON.stringify(rotCells(item.cells, rot).sort());
      if (seen.has(key)) continue; seen.add(key);
      for (let ay = 0; ay < car.trunk.gridRows; ay++) for (let ax = 0; ax < car.trunk.cols; ax++) out.push({ t: "trunk", ax, ay, rot });
    }
    return out;
  }
  if (item.build === "wide") {
    out.push({ t: "seat", seat: car.frontPass });
    for (const s of car.seats) if (s.row > 0) { const n = s.nb.map((i) => seatById(car, i)).find((q) => q.x > s.x); if (n) out.push({ t: "seat", seat: s.id, seat2: n.id }); }
    return out;
  }
  for (const s of car.seats) out.push({ t: "seat", seat: s.id });
  return out;
}

const sig = (i) => [i.type, i.build || "", i.fussy ? "f" : "", i.drives === false ? "n" : "", i.half ? "h" : "", i.cells ? JSON.stringify(i.cells) : ""].join("|");
function subsets(ids) { const out = [[]]; for (const id of ids) for (const s of [...out]) out.push([...s, id]); return out.sort((a, b) => a.length - b.length); }

// Search every folding choice; onFull(pl, folded) returns true to stop. Returns nodes used.
function search(car, items, fixed, fixedFolded, cap, onFull) {
  const ib = byId(items);
  const w = (i) => ({ luggage: 0, tow: 1, adult: 2, childSeat: 3, booster: 4 }[i.type]) * 10 + (i.type === "luggage" ? -i.cells.length * (i.half ? 0.5 : 1) : i.build === "wide" ? -5 : i.build === "slim" ? 4 : i.drives === false ? 1 : 2);
  const order = items.filter((i) => !fixed[i.id]).sort((a, b) => w(a) - w(b) || (a.id < b.id ? -1 : 1));
  const tg = order.map((i) => targetsFor(car, i));
  let nodes = 0, stop = false;
  { // quick capacity prechecks (most unsatisfiable draws die here)
    const seatsNeeded = items.reduce((a, i) => a + (isPerson(i) ? (i.build === "wide" ? 2 : 1) : 0), 0);
    if (seatsNeeded > car.total + 1) return 0;
    const full = items.filter((i) => i.type === "luggage" && !i.half).reduce((a, i) => a + i.cells.length, 0);
    const half = items.filter((i) => i.type === "luggage" && i.half).reduce((a, i) => a + i.cells.length, 0);
    const open = (car.largeTrunk ? car.trunk.rows * COLS : COLS) + COLS;
    if (full + half / 2 > open) return 0;
    if (!car.largeTrunk && items.some((i) => isLarge(i))) return 0;
    if (items.some((i) => i.type === "tow") && !car.towHitch) return 0;
  }
  for (const fs of subsets(car.fold.map((g) => g.id))) {
    if (fixedFolded.some((f) => !fs.includes(f))) continue;
    const folded = new Set(fs), pl = { ...fixed };
    const tgs = tg.map((list, k) => list.filter((t) => !check(car, ib, {}, folded, order[k], t)));
    const rec = (k, lastIdx) => {
      if (stop || ++nodes > cap) return;
      if (k === order.length) {
        if (!driverOk(car, ib, pl) || fussyBad(car, ib, pl).length) return;
        if (onFull({ ...pl }, fs)) stop = true;
        return;
      }
      const it = order[k];
      const same = k > 0 && sig(order[k - 1]) === sig(it);
      for (let t = same ? lastIdx + 1 : 0; t < tgs[k].length && !stop && nodes <= cap; t++) {
        const target = tgs[k][t]; nodes++;
        if (check(car, ib, pl, folded, it, target)) continue;
        pl[it.id] = it.type === "luggage" ? { ...target, z: stackLevel(car, ib, pl, it, target) } : target;
        rec(k + 1, t);
        delete pl[it.id];
      }
    };
    rec(0, -1);
    if (stop || nodes > cap) break;
  }
  return nodes;
}
// first solution: { pl, folded:[ids] } or null
export function solve(car, items, fixed = {}, fixedFolded = [], cap = 8000) {
  const T0 = performance.now(); if (globalThis.__t) globalThis.__t.ns++;
  let res = null;
  search(car, items, fixed, fixedFolded, cap, (pl, folded) => { res = { pl, folded }; return true; });
  if (globalThis.__t) globalThis.__t.solve += performance.now() - T0;
  return res;
}
// number of distinct full solutions, up to `limit` (difficulty gauge)
export function countSolutions(car, items, limit = 30, cap = 4000) {
  const seen = new Set();
  search(car, items, {}, [], cap, (pl, folded) => { seen.add(JSON.stringify([folded, Object.keys(pl).sort().map((k) => [k, pl[k]])])); return seen.size >= limit; });
  return seen.size;
}
export const slackOf = (car, sol) => car.total - Object.values(sol.pl).reduce((a, p) => a + (p.t === "seat" ? seatsOf(p).length : 0), 0);
