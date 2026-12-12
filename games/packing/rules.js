// Pure packing rules: car geometry, placement checks, a small backtracking solver. No DOM.
export const COLS = 4, CELL = 0.68, HALF_H = 0.24, TY = 10; // trailer cells live at y = TY, TY+1 (x 1..2)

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
    trunk, rearY: y0 - 0.12, hitch: { x: 0, y: y0 - 0.45 }, trailer: def.towHitch ? { id: "tr", seats: [], cols: [1, 2], trailer: true } : null,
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
  if (y >= TY) return !!car.trailer && folded.has("tr") && y < TY + 2 && x >= 1 && x <= 2;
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
    if (!person) return { code: "luggageSeat" };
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
    const cells = cellsOf(item, target);
    const inTr = cells.some(([, y]) => y >= TY);
    if (isLarge(item) && !car.largeTrunk && !inTr) return { code: "noLargeTrunk" };
    if (cells.some(([x, y]) => x < 0 || (y >= TY ? !car.trailer || y >= TY + 2 || x < 1 || x > 2 : y < 0 || x >= car.trunk.cols || y >= car.trunk.gridRows))) return { code: "luggageFit" };
    if (cells.some(([, y]) => (y >= TY) !== inTr)) return { code: "luggageFit" };
    if (cells.some(([x, y]) => !cellOpen(car, folded, x, y))) return { code: inTr ? "trailerOff" : car.largeTrunk ? "luggageFit" : "closedCell" };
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
  return { code: "luggageSeat" };
}

export const required = (level) => level.items;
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
export const groupsOf = (car) => (car.trailer ? [...car.fold, car.trailer] : car.fold);

// ---------------------------------------------------------------- loading order
// Doors: 1 front doors (front seats), 2 back doors (bench, and the third row past the bench), 3 the trunk door (equipment, from the rear).
// reach(): null when `item` can get to `target` right now, else {code, blockers:[itemIds], door:{kind,side}, cell?}.
const sideOf = (x) => (x < -0.01 ? "L" : x > 0.01 ? "R" : "M");
export function reach(car, ib, pl, folded, item, target) {
  if (target.t === "seat") {
    if (!isPerson(item)) return null;
    const occ = occupancy(car, ib, pl, item.id);
    const seats = seatsOf(target).map((i) => seatById(car, i));
    const row1 = car.seats.filter((s) => s.row === 1).sort((a, b) => a.x - b.x);
    let bad = null;
    for (const s of seats) {
      if (s.row === 0) continue;
      let need; // seats that would have to be empty for a way in
      if (s.row === 1) { if (s.nb.length < 2) continue; need = s.nb.map((i) => seatById(car, i)); }
      else need = sideOf(s.x) === "L" ? [row1[0]] : sideOf(s.x) === "R" ? [row1[row1.length - 1]] : [row1[0], row1[row1.length - 1]];
      if (need.some((q) => !occ[q.id])) continue;
      const side = sideOf(s.x);
      bad = { code: "rowBlocked", blockers: [...new Set(need.map((q) => occ[q.id].id))], door: { kind: 2, side: s.row === 1 && s.nb.length === 2 ? "B" : side === "M" ? "B" : side }, seatIds: need.map((q) => q.id) };
      break;
    }
    return bad;
  }
  if (target.t !== "trunk") return null;
  const cells = cellsOf(item, target), t = car.trunk;
  const tall = {};
  for (const [id, p] of Object.entries(pl)) if (id !== item.id && p.t === "trunk" && !ib[id].half) for (const [x, y] of cellsOf(ib[id], p)) (tall[x] ||= []).push([y, id]);
  const row1 = car.seats.filter((s) => s.row === 1).sort((a, b) => a.x - b.x);
  const occ = occupancy(car, ib, pl, item.id);
  for (const [x, y] of cells) {
    if (y >= TY) continue;
    if (y < t.rows && folded.has("tr")) return { code: "trailerBlocks", blockers: [], door: { kind: 3, side: "M" }, cell: [x, y] };
    if (y >= t.rows) { // a folded seat: through its side door when that side is empty, else through the trunk
      const g = car.fold.find((q) => q.cols.includes(x));
      let side = false;
      if (!g || g.seats.some((i) => seatById(car, i).row === 1)) side = true;
      else { const s = seatById(car, g.seats[0]); const q = sideOf(s.x) === "L" ? row1[0] : row1[row1.length - 1]; side = !occ[q.id]; }
      if (side) continue;
    }
    const lim = Math.min(y, t.rows);
    const blk = (tall[x] || []).filter(([yy]) => yy < lim && !cells.some(([cx, cy]) => cx === x && cy === yy));
    if (blk.length) return { code: "trunkBlocked", blockers: [...new Set(blk.map((b) => b[1]))], door: { kind: 3, side: "M" }, cell: [x, y] };
  }
  return null;
}

export function openCells(car, folded) {
  const out = [], t = car.trunk;
  for (let y = 0; y < t.gridRows; y++) for (let x = 0; x < t.cols; x++) if (cellOpen(car, folded, x, y)) out.push([x, y]);
  if (car.trailer && folded.has("tr")) for (let y = TY; y < TY + 2; y++) for (const x of [1, 2]) out.push([x, y]);
  return out;
}
const heightMap = (ib, pl) => {
  const m = {};
  for (const [id, p] of Object.entries(pl)) if (p.t === "trunk") for (const [x, y] of cellsOf(ib[id], p)) m[x + "," + y] = (m[x + "," + y] || 0) + (ib[id].half ? 1 : 2);
  return m;
};
export function fullOk(car, ib, pl, folded) {
  const occ = occupancy(car, ib, pl, null);
  for (const s of car.seats) { const g = foldOf(car, s.id); if (g && folded.has(g.id)) continue; if (!occ[s.id]) return false; }
  const h = heightMap(ib, pl);
  return openCells(car, folded).every(([x, y]) => h[x + "," + y] === 2);
}
export function goalOk(car, items, ib, pl, folded) {
  return items.every((i) => pl[i.id]) && driverOk(car, ib, pl) && !fussyBad(car, ib, pl).length && fullOk(car, ib, pl, folded);
}
// which groups (folding seats, the trailer) may still change: {g, on, fixed}
export function groupStates(car, ib, pl, folded) {
  const seatOcc = new Set(), shelf = new Set(); let tr = false;
  for (const [id, p] of Object.entries(pl)) {
    if (p.t === "seat") seatsOf(p).forEach((s) => seatOcc.add(s));
    else if (p.t === "trunk") for (const [x, y] of cellsOf(ib[id], p)) { if (y >= TY) tr = true; else if (y >= car.trunk.rows) shelf.add(x); }
  }
  return groupsOf(car).map((g) => {
    const on = folded.has(g.id);
    const busy = g.trailer ? on && tr : on ? g.cols.some((c) => shelf.has(c)) : g.seats.some((s) => seatOcc.has(s));
    return { g, on, fixed: busy };
  });
}
export const toggleReason = (car, ib, pl, folded, gid) => {
  const st = groupStates(car, ib, pl, folded).find((q) => q.g.id === gid);
  return st && st.fixed ? (st.g.trailer ? "trailerLoaded" : st.on ? "foldLoad" : "foldBusy") : null;
};

export const sig = (i) => [i.type, i.build || "", i.fussy ? "f" : "", i.drives === false ? "n" : "", i.half ? "h" : "", i.cells ? JSON.stringify(i.cells) : ""].join("|");
function targetsFor(car, item) {
  const out = [];
  if (item.type === "luggage") {
    const seen = new Set();
    const rowsList = [...Array(car.trunk.gridRows).keys()]; if (car.trailer) rowsList.push(TY, TY + 1);
    for (let rot = 0; rot < 4; rot++) {
      const key = JSON.stringify(rotCells(item.cells, rot).sort());
      if (seen.has(key)) continue; seen.add(key);
      for (const ay of rowsList) for (let ax = 0; ax < car.trunk.cols; ax++) out.push({ t: "trunk", ax, ay, rot });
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

// exact cover of the uncovered cell heights by the remaining pieces (order ignored): a cheap necessary condition
const tileMemo = new Map();
const variants = (item) => {
  if (item._v) return item._v;
  const seen = new Set(), out = [];
  for (let rot = 0; rot < 4; rot++) {
    const c = rotCells(item.cells, rot).sort((a, b) => a[1] - b[1] || a[0] - b[0]);
    const k = JSON.stringify(c); if (seen.has(k)) continue; seen.add(k); out.push(c);
  }
  Object.defineProperty(item, "_v", { value: out, enumerable: false });
  return out;
};
function tileable(dem, pieces) {
  const keyCells = Object.keys(dem).filter((k) => dem[k] > 0).sort();
  const key = keyCells.map((k) => k + ":" + dem[k]).join(" ") + "|" + pieces.map(sig).sort().join(";");
  if (tileMemo.has(key)) return tileMemo.get(key);
  const cells = keyCells.map((k) => k.split(",").map(Number)).sort((a, b) => a[1] - b[1] || a[0] - b[0]);
  const d = { ...dem };
  const left = [...pieces];
  const rec = () => {
    const c = cells.find(([x, y]) => d[x + "," + y] > 0);
    if (!c) return left.length === 0;
    const tried = new Set();
    for (let i = 0; i < left.length; i++) {
      const p = left[i], sg = sig(p); if (tried.has(sg)) continue; tried.add(sg);
      for (const v of variants(p)) {
        const dx = c[0] - v[0][0], dy = c[1] - v[0][1];
        const need = p.half ? 1 : 2;
        if (!v.every(([x, y]) => (p.half ? (d[x + dx + "," + (y + dy)] || 0) >= 1 : d[x + dx + "," + (y + dy)] === 2))) continue;
        v.forEach(([x, y]) => { d[x + dx + "," + (y + dy)] -= need; });
        left.splice(i, 1);
        const ok = rec();
        left.splice(i, 0, p);
        v.forEach(([x, y]) => { d[x + dx + "," + (y + dy)] += need; });
        if (ok) return true;
      }
    }
    return false;
  };
  const res = rec();
  if (tileMemo.size > 200000) tileMemo.clear();
  tileMemo.set(key, res);
  return res;
}

const assignments = (gs) => {
  const free = gs.filter((s) => !s.fixed);
  const out = [];
  for (let m = 0; m < 1 << free.length; m++) {
    const f = new Set(gs.filter((s) => s.fixed && s.on).map((s) => s.g.id));
    free.forEach((s, i) => { if (m & (1 << i)) f.add(s.g.id); });
    out.push(f);
  }
  return out;
};

// The search over loading orders. Moves: place one item (check + reach) or toggle a group (fold a seat, hitch the trailer).
// alive(state) = some order of moves reaches a full car. Memoised; identical items are placed lowest id first.
export function makeSearch(car, items, cap = 120000) {
  const ib = byId(items);
  const allOn = new Set(groupsOf(car).map((g) => g.id));
  const tg = {};
  for (const i of items) tg[i.id] = targetsFor(car, i).filter((t) => !check(car, ib, {}, i.type === "luggage" ? allOn : new Set(), i, t));
  const memo = new Map();
  const S = { car, items, ib, nodes: 0, cap, incomplete: false, memo, goals: new Set(), dead: 0, total: 0, states: 0, maxGoals: Infinity };
  const keyOf = (pl, folded) => {
    const gs = groupStates(car, ib, pl, folded);
    const p = Object.entries(pl).map(([id, t]) => sig(ib[id]) + "@" + JSON.stringify([t.t, t.seat, t.seat2, t.ax, t.ay, t.rot, t.z || 0])).sort().join(";");
    return p + "#" + gs.map((s) => (s.fixed ? (s.on ? "F" : "U") : "?")).join("");
  };
  S.keyOf = keyOf;
  const reps = (pl) => { const seen = new Set(), out = []; for (const i of items) { if (pl[i.id]) continue; const g = sig(i); if (seen.has(g)) continue; seen.add(g); out.push(i); } return out; };
  const feasible = (pl, gs) => {
    const rest = items.filter((i) => !pl[i.id]);
    const demand = rest.reduce((a, i) => a + (isPerson(i) ? (i.build === "wide" ? 2 : 1) : 0), 0);
    const lug = rest.filter((i) => i.type === "luggage");
    const occ = occupancy(car, ib, pl, null), h = heightMap(ib, pl);
    for (const F of assignments(gs)) {
      let free = 0;
      for (const s of car.seats) { const g = foldOf(car, s.id); if (g && F.has(g.id)) continue; if (!occ[s.id]) free++; }
      if (free !== demand) continue;
      const dem = {}; let bad = false;
      for (const [x, y] of openCells(car, F)) { const d = 2 - (h[x + "," + y] || 0); if (d < 0) bad = true; if (d > 0) dem[x + "," + y] = d; }
      if (bad) continue;
      if (tileable(dem, lug)) return true;
    }
    return false;
  };
  // children of a state: [{F, id, target}]
  S.children = (pl, folded, stop) => {
    const gs = groupStates(car, ib, pl, folded), out = [];
    for (const F of assignments(gs)) for (const it of reps(pl)) for (const t of tg[it.id]) {
      if (check(car, ib, pl, F, it, t) || reach(car, ib, pl, F, it, t)) continue;
      out.push({ F, id: it.id, target: it.type === "luggage" ? { ...t, z: stackLevel(car, ib, pl, it, t) } : t });
    }
    return out;
  };
  S.alive = (pl, folded, collect) => {
    const key = keyOf(pl, folded);
    if (memo.has(key)) return memo.get(key);
    if (++S.nodes > cap) { S.incomplete = true; return false; }
    const gs = groupStates(car, ib, pl, folded);
    let res = false;
    if (items.every((i) => pl[i.id])) {
      for (const F of assignments(gs)) if (goalOk(car, items, ib, pl, F)) { res = true; if (collect) { S.goals.add(key + "!" + [...F].sort().join(",")); if (S.goals.size > S.maxGoals) { S.incomplete = true; S.nodes = Infinity; } } }
    } else if (feasible(pl, gs)) {
      for (const c of S.children(pl, folded)) {
        const npl = { ...pl, [c.id]: c.target };
        const a = S.alive(npl, c.F, collect);
        if (collect) { S.total++; if (!a && !S.incomplete) S.dead++; }
        if (a) { res = true; if (!collect) break; }
      }
    }
    if (!S.incomplete || res) memo.set(key, res);
    return res;
  };
  // the moves from this state to a full car: [{k:'toggle',g,on}|{k:'place',id,target}] or null
  S.plan = (pl0 = {}, folded0 = new Set()) => {
    let pl = { ...pl0 }, F = new Set(folded0); const moves = [];
    const toggles = (to) => { for (const g of groupsOf(car)) if (F.has(g.id) !== to.has(g.id)) moves.push({ k: "toggle", g: g.id, on: to.has(g.id) }); F = new Set(to); };
    if (!S.alive(pl, F)) return null;
    for (let guard = 0; guard < 40; guard++) {
      if (items.every((i) => pl[i.id])) { for (const to of assignments(groupStates(car, ib, pl, F))) if (goalOk(car, items, ib, pl, to)) { toggles(to); return moves; } return null; }
      let found = false;
      for (const c of S.children(pl, F)) { const npl = { ...pl, [c.id]: c.target }; if (S.alive(npl, c.F)) { toggles(c.F); moves.push({ k: "place", id: c.id, target: c.target }); pl = npl; found = true; break; } }
      if (!found) return null;
    }
    return null;
  };
  return S;
}
// analysis for the generator: distinct final layouts reachable in order, share of mistakes among moves
export function analyze(car, items, cap = 150000, maxGoals = Infinity) {
  const S = makeSearch(car, items, cap); S.maxGoals = maxGoals;
  const ok = S.alive({}, new Set(), true);
  return { ok, incomplete: S.incomplete, layouts: S.goals.size, dead: S.dead, total: S.total, nodes: S.nodes };
}
const searches = new WeakMap();
export function searchFor(car, items) { let m = searches.get(items); if (!m) { m = new Map(); searches.set(items, m); } let s = m.get(car); if (!s) { s = makeSearch(car, items, 60000); m.set(car, s); } return s; }
