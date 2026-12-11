// Pure packing rules: car geometry, placement checks, a small backtracking solver. No DOM.
export const COLS = 4, CELL = 0.68;

export function buildCar(def) {
  const cfgs = (def.configs && def.configs.length ? def.configs : [{ a: 5, c: 0, b: 0 }]).map((f) => ({ a: f.a, c: f.c, b: f.b }));
  let total = Math.max(...cfgs.map((f) => f.a + f.c + f.b));
  total = Math.max(4, Math.min(7, total));
  const seats = [];
  const add = (row, x, y, extra = {}) => seats.push({ id: "s" + seats.length, row, x, y, front: row === 0, ...extra });
  add(0, -0.85, 2.4, { driver: true });
  add(0, 0.85, 2.4);
  let rest = total - 2;
  const r2 = Math.min(3, rest); rest -= r2;
  const xs2 = r2 === 3 ? [-0.95, 0, 0.95] : r2 === 2 ? [-0.6, 0.6] : [0];
  xs2.forEach((x) => add(1, x, 0.8));
  if (rest > 0) (rest === 2 ? [-0.5, 0.5] : [0]).forEach((x) => add(2, x, -0.85));
  const big = total > 5;
  const rows = big ? 2 : 3;
  const y0 = big ? -2.8 : -1.9;
  return {
    name: def.name, largeTrunk: !!def.largeTrunk, towHitch: !!def.towHitch, configs: cfgs, total, seats,
    trunk: { cols: COLS, rows, cell: CELL, x0: -COLS * CELL / 2, y0 },
    rearY: y0 - 0.12, hitch: { x: 0, y: y0 - 0.45 },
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

// Placements: { itemId: {t:'seat', seat} | {t:'trunk', ax, ay, rot} | {t:'hitch'} }
// check(): null when `item` may go to `target` given the OTHER placements `pl`; else {code, msg params}.
export function check(car, itemsById, pl, item, target) {
  const placed = Object.entries(pl).filter(([id]) => id !== item.id).map(([id, p]) => ({ item: itemsById[id], p }));
  const isPerson = item.type === "adult" || item.type === "childSeat" || item.type === "booster";
  const isKid = item.type === "childSeat" || item.type === "booster";
  if (target.t === "seat") {
    if (!isPerson) return { code: item.type === "tow" ? "towSpot" : "luggageSeat" };
    const seat = car.seats.find((s) => s.id === target.seat);
    if (placed.some((o) => o.p.t === "seat" && o.p.seat === seat.id)) return { code: "seatTaken" };
    if (isKid && seat.front) return { code: "kidFront" };
    if (seat.driver) {
      if (isKid) return { code: "driverKid" };
      if (item.drives === false) return { code: "driverNoDrive" };
    }
    let a = 0, c = 0, b = 0;
    for (const o of placed) if (o.p.t === "seat") { if (o.item.type === "adult") a++; else if (o.item.type === "childSeat") c++; else b++; }
    if (item.type === "adult") a++; else if (item.type === "childSeat") c++; else b++;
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
    if (isPerson) return { code: "personTrunk" };
    if (item.type === "tow") return { code: "towSpot" };
    if (!car.largeTrunk) return { code: "noLargeTrunk" };
    const cells = cellsOf(item, target);
    const tr = car.trunk;
    if (cells.some(([x, y]) => x < 0 || y < 0 || x >= tr.cols || y >= tr.rows)) return { code: "luggageFit" };
    const used = new Set();
    for (const o of placed) if (o.p.t === "trunk") for (const [x, y] of cellsOf(o.item, o.p)) used.add(x + "," + y);
    if (cells.some(([x, y]) => used.has(x + "," + y))) return { code: "luggageFit" };
    return null;
  }
  if (target.t === "hitch") {
    if (item.type !== "tow") return { code: isPerson ? "towOnly" : "towOnly" };
    if (!car.towHitch) return { code: "towNoHitch" };
    if (placed.some((o) => o.p.t === "hitch")) return { code: "hitchTaken" };
    return null;
  }
  return { code: "luggageSeat" };
}

export const required = (level) => level.items.filter((i) => !i.extra);
export function driverOk(car, itemsById, pl) {
  const d = car.seats.find((s) => s.driver);
  return Object.entries(pl).some(([id, p]) => p.t === "seat" && p.seat === d.id && itemsById[id].type === "adult" && itemsById[id].drives !== false);
}
export const byId = (items) => Object.fromEntries(items.map((i) => [i.id, i]));

function targetsFor(car, item) {
  const out = [];
  if (item.type === "tow") return [{ t: "hitch" }];
  if (item.type === "luggage") {
    if (!car.largeTrunk) return out;
    const seen = new Set();
    for (let rot = 0; rot < 4; rot++) {
      const key = JSON.stringify(rotCells(item.cells, rot).sort());
      if (seen.has(key)) continue; seen.add(key);
      for (let ay = 0; ay < car.trunk.rows; ay++) for (let ax = 0; ax < car.trunk.cols; ax++) out.push({ t: "trunk", ax, ay, rot });
    }
    return out;
  }
  for (const s of car.seats) out.push({ t: "seat", seat: s.id });
  return out;
}

// Backtracking: returns a full placement map for `items` (extending `fixed`) or null.
export function solve(car, items, fixed = {}, cap = 60000) {
  const ib = byId(items);
  const order = items.filter((i) => !fixed[i.id]).sort((a, b) => {
    const w = (i) => ({ luggage: 0, tow: 1, childSeat: 2, booster: 3, adult: 4 }[i.type]) * 10 - (i.cells ? i.cells.length : 0) + (i.type === "adult" && i.drives === false ? -1 : 0);
    return w(a) - w(b) || (a.id < b.id ? -1 : 1);
  });
  const tg = order.map((i) => targetsFor(car, i));
  const pl = { ...fixed };
  let nodes = 0;
  const sig = (i) => i.type + (i.cells ? JSON.stringify(i.cells) : "") + (i.drives === false ? "n" : "");
  const rec = (k, lastIdx) => {
    if (++nodes > cap) return false;
    if (k === order.length) return driverOk(car, ib, pl);
    const it = order[k];
    const sameAsPrev = k > 0 && sig(order[k - 1]) === sig(it);
    for (let t = sameAsPrev ? lastIdx + 1 : 0; t < tg[k].length; t++) {
      const target = tg[k][t];
      if (check(car, ib, pl, it, target)) continue;
      pl[it.id] = target;
      if (rec(k + 1, t)) return true;
      delete pl[it.id];
    }
    return false;
  };
  return rec(0, -1) ? { ...pl } : null;
}
export const slackOf = (car, pl) => car.total - Object.values(pl).filter((p) => p.t === "seat").length;
