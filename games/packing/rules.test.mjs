// node games/packing/rules.test.mjs  -- loading-order rules and a solver pass over every level
import assert from "node:assert/strict";
import { buildCar, check, reach, byId, makeSearch, goalOk, TY } from "./rules.js";
import { DEFAULT_FLEET } from "./fleet.js";
import { buildLevels, endlessLevel } from "./levels.js";
const car = (n) => buildCar(DEFAULT_FLEET.find((c) => c.name === n));
const A = (n) => Array.from({ length: n }, (_, i) => ({ id: "a" + (i + 1), type: "adult" }));
const lug = (id, cells, half) => ({ id, type: "luggage", cells, half });
const I4 = [[0, 0], [1, 0], [2, 0], [3, 0]];

{ // bench: the middle seat is unreachable once both side seats are taken
  const c = car("שרק"), items = A(5), ib = byId(items);
  const pl = { a1: { t: "seat", seat: "s2" }, a2: { t: "seat", seat: "s4" } };
  assert.equal(reach(c, ib, pl, new Set(), ib.a3, { t: "seat", seat: "s3" }).code, "rowBlocked");
  assert.equal(reach(c, ib, { a1: pl.a1 }, new Set(), ib.a3, { t: "seat", seat: "s3" }), null);
}
{ // third row behind an occupied second-row seat
  const c = car("מישל"), items = A(7), ib = byId(items);
  const left3 = c.seats.find((s) => s.row === 2 && s.x < 0), left2 = c.seats.find((s) => s.row === 1 && s.x < 0);
  assert.equal(reach(c, ib, { a1: { t: "seat", seat: left2.id } }, new Set(), ib.a2, { t: "seat", seat: left3.id }).code, "rowBlocked");
  assert.equal(reach(c, ib, {}, new Set(), ib.a2, { t: "seat", seat: left3.id }), null);
}
{ // a tall piece blocks the cells behind it; a flat one does not
  const c = car("ריטה"), items = [lug("t1", I4), lug("t2", I4), lug("h1", I4, true)], ib = byId(items);
  const pl = { t1: { t: "trunk", ax: 0, ay: 0, rot: 0, z: 0 } };
  assert.equal(reach(c, ib, pl, new Set(), ib.t2, { t: "trunk", ax: 0, ay: 1, rot: 0 }).code, "trunkBlocked");
  const flat = { h1: { t: "trunk", ax: 0, ay: 0, rot: 0, z: 0 } };
  assert.equal(reach(c, ib, flat, new Set(), ib.t2, { t: "trunk", ax: 0, ay: 1, rot: 0 }), null);
}
{ // a hitched trailer blocks the trunk door
  const c = car("טוסיה"), items = [lug("t1", I4)], ib = byId(items);
  assert.equal(reach(c, ib, {}, new Set(["tr"]), ib.t1, { t: "trunk", ax: 0, ay: 0, rot: 0 }).code, "trailerBlocks");
  assert.equal(reach(c, ib, {}, new Set(["tr"]), ib.t1, { t: "trunk", ax: 0, ay: TY, rot: 0 }), null);
  assert.equal(check(c, ib, {}, new Set(), { ...ib.t1, cells: [[0, 0]] }, { t: "trunk", ax: 1, ay: TY, rot: 0 })?.code, "trailerOff");
}
const { levels } = buildLevels();
let n = 0;
const fl = buildLevels().cars; const all = [...levels, ...Array.from({ length: 60 }, (_, i) => endlessLevel(i + 1, fl))];
for (const l of all) {
  const ok = l.cars.map((c) => { const s = makeSearch(c, l.items, 400000); const m = s.plan(); if (m) { // replay the plan through the rules
    let pl = {}, F = new Set();
    for (const mv of m) { if (mv.k === "toggle") { mv.on ? F.add(mv.g) : F.delete(mv.g); } else { const it = s.ib[mv.id]; assert.equal(check(c, s.ib, pl, F, it, mv.target), null); assert.equal(reach(c, s.ib, pl, F, it, mv.target), null); pl = { ...pl, [mv.id]: mv.target }; } }
    assert.ok(goalOk(c, l.items, s.ib, pl, F), "plan ends full: " + l.id);
  } return !!m; });
  assert.ok(ok.filter(Boolean).length === 1, `${l.id}: exactly one car takes it (${ok})`);
  n++;
}
console.log("rules ok,", n, "levels");
