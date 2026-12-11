// node games/packing/rules.test.mjs — the new rules, plus every level and 40 endless ones solvable by the solver.
import assert from "node:assert/strict";
import { buildCar, check, byId, solve } from "./rules.js";
import { DEFAULT_FLEET, buildLevels, endlessLevel } from "./levels.js";
const car = (n) => buildCar(DEFAULT_FLEET.find((c) => c.name === n));
const A = (id, o = {}) => ({ id, type: "adult", ...o }), C = (id, o = {}) => ({ id, type: "childSeat", ...o });
const run = (c, items, pl, folded, id, target) => check(c, byId(items), pl, new Set(folded), items.find((i) => i.id === id), target)?.code ?? null;
const S = (seat, seat2) => ({ t: "seat", seat, seat2 });

const br = car("ברונו"), its = [A("a1"), A("a2"), C("c1"), C("c2")];
assert.equal(run(br, its, {}, [], "c1", S("s3")), "kidMiddle", "Bruno: no child in the middle");
assert.equal(run(br, its, { a1: S("s3") }, [], "c1", S("s2")), "sideBlocked", "Bruno: no child beside an occupied middle");
assert.equal(run(br, its, { c1: S("s2") }, [], "a1", S("s3")), "middleBlocked", "Bruno: nobody in the middle beside a child");
assert.equal(run(car("שרק"), its, { c1: S("s2") }, [], "a1", S("s3")), "adultWidth", "regular adult beside a child seat");
assert.equal(run(car("שרק"), [A("a1", { build: "slim" }), C("c1")], { c1: S("s2") }, [], "a1", S("s3")), null, "slim adult beside a child seat");
const wd = [A("w", { build: "wide" })], sh = car("שרק");
assert.equal(run(sh, wd, {}, [], "w", S("s2")), "wideAlone");
assert.equal(run(sh, wd, {}, [], "w", S("s1")), null, "wide: front passenger alone");
assert.equal(run(sh, wd, {}, [], "w", S("s2", "s3")), null, "wide: two adjacent back seats");
assert.equal(run(sh, wd, {}, [], "w", S("s0", "s1")), "wideDriver");
const lug = [{ id: "l1", type: "luggage", cells: [[0, 0], [1, 0]] }];
assert.equal(run(car("ריטה"), lug, {}, [], "l1", { t: "trunk", ax: 0, ay: 3, rot: 0 }), "luggageFit", "shelf closed while seats are up");
assert.equal(run(car("ריטה"), lug, {}, ["f0"], "l1", { t: "trunk", ax: 0, ay: 3, rot: 0 }), null, "luggage rests on a folded seat");
assert.equal(run(car("ריטה"), [A("a1")], {}, ["f0"], "a1", S("s2")), "seatFolded", "folded seat takes nobody");
const hh = [1, 2, 3].map((n) => ({ id: "h" + n, type: "luggage", cells: [[0, 0]], half: true }));
const t0 = { t: "trunk", ax: 0, ay: 0, rot: 0, z: 0 };
assert.equal(run(sh, hh, { h1: t0 }, [], "h2", { t: "trunk", ax: 0, ay: 0, rot: 0 }), null, "half on half");
assert.equal(run(sh, hh, { h1: t0, h2: { ...t0, z: 1 } }, [], "h3", { t: "trunk", ax: 0, ay: 0, rot: 0 }), "stackTooHigh");
assert.equal(run(sh, [...hh, { id: "f", type: "luggage", cells: [[0, 0]] }], { h1: t0 }, [], "f", { t: "trunk", ax: 0, ay: 0, rot: 0 }), "luggageFit", "nothing on a full piece / full on half");
assert.ok(car("מישל").fold.length === 2 && car("מישל").fold.every((g) => g.seats.length === 1), "מישל: two single foldable back seats");
const { levels, cars } = buildLevels(null);
for (const l of levels) assert.ok(l.cars.some((c) => solve(c, l.items.filter((i) => !i.extra), {}, [], 150000)), "solvable level " + l.num);
for (let i = 1; i <= 40; i++) { const l = endlessLevel(i, cars); assert.ok(l.cars.some((c) => solve(c, l.items.filter((q) => !q.extra), {}, [], 150000)), "solvable endless " + i); }
console.log("rules ok,", levels.length, "levels");
