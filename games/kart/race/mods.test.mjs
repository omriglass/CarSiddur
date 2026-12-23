// node games/kart/race/mods.test.mjs — upgrades make a car faster, but not much; looks change nothing; whatever comes from outside is cleaned; two people may drive the same car.
import assert from "node:assert/strict";
import { PRISM, STICKERS, hexOf } from "./mods.js";
import { SHEET } from "../engine/stickersheet.js";
import { clean, dressUp, isStock, LOOKS, power, STOCK, TUNE, worth } from "./mods.js";
import { newRace, stepRace } from "./race.js";
import { CARS, newCar, statsOf, FEEL } from "./sim.js";
import { buildTrack, TRACKS } from "./track.js";

const ok = (what) => console.log("  ok", what);
assert.deepEqual(clean(null), { e: [0, 0, 0, 0, 0] });
assert.deepEqual(clean({ e: [9, -1, 2.7, "x", 3], p: "red", s: "<b>", d: 7, zz: "red", c: "blue" }), { e: [3, 0, 2, 0, 3], p: "red", c: "blue" }); // prettier-ignore
assert(isStock(STOCK) && !isStock(clean({ p: "red" })));
for (const t of TUNE) assert(t.price.length === 4 && t.levels.length === 4 && t.price.every((p, i) => !i || p > t.price[i - 1])); // prettier-ignore
for (const l of Object.values(LOOKS)) assert(l.list[0].id === "" && l.list[0].price === 0 && new Set(l.list.map((o) => o.id)).size === l.list.length); // prettier-ignore
assert.deepEqual(dressUp(5, 0.5), dressUp(5, 0.5));
assert(isStock(dressUp(5, 0)) && worth(dressUp(5, 1)) > 2000);
ok("only what exists, and always the same");

const T = buildTrack(TRACKS.mat1);
const best = { e: [3, 3, 3, 3, 3] };
const [a, b] = [statsOf(CARS[3], T, FEEL), statsOf(CARS[3], T, FEEL, best)];
assert(b.top / a.top > 1.02 && b.top / a.top < 1.05 && b.pull > a.pull && b.grip > a.grip && b.turn > a.turn);
assert.deepEqual(statsOf(CARS[3], T, FEEL, clean({ p: "red", s: "gt" })), a, "a colour makes no car faster");
assert.equal(power(null).top, 1);
ok(`a car with everything drives ${((b.top / a.top - 1) * 100).toFixed(1)}% faster`);

// the same computer driver in the same race, without and with everything
let [plain, tuned] = [0, 0];
for (let seed = 1; seed <= 12; seed++)
  for (const mods of [[], [, , , best]]) {
    // prettier-ignore
    const R = newRace(T, { grid: [0, 1, 2, 3, 4, 5, 6, 7], seed, mods });
    while (R.done.length < 8 && R.t < 400) stepRace(R, { steer: 0 });
    if (mods.length) tuned += R.cars[3].doneAt / 12;
    else plain += R.cars[3].doneAt / 12;
  }
assert(plain - tuned > 1 && plain - tuned < 14, `${plain.toFixed(1)} s without, ${tuned.toFixed(1)} s with everything`);
ok(`over a race that is ${(plain - tuned).toFixed(1)} s of ${plain.toFixed(0)}`);

// two people with the same car, each with a look of their own
const R = newRace(T, { grid: [3, 3, 1, 3], slot: 1, people: [0, 1], mods: [{ p: "red" }, best, null, null], seed: 4 });
assert.equal(R.me, 1);
assert.deepEqual(R.cars.map((c) => c.bot), [false, false, true, true]); // prettier-ignore
assert(R.cars[0].mods.p === "red" && R.cars[1].mods.e[0] === 3 && isStock(R.cars[2].mods));
ok("the same car twice, each as its driver made it");
assert(newCar(T, CARS[0]).mods === undefined);
// stickers: only real ones, each once, three at most
assert.deepEqual(clean({ g: ["toda", "toda", "nothing", 5, "golani", "yam", "kulam"] }).g, ["toda", "golani", "yam"]);
assert.equal(clean({ g: "toda" }).g, undefined);
assert.deepEqual(Object.keys(SHEET).sort(), STICKERS.map((o) => o.id).sort());
// the paint of the finished story: kept by whoever had it under its first name, worn by no computer driver, and not yellow
assert.equal(clean({ p: "gold" }).p, PRISM);
assert(!Array.from({ length: 400 }, (_, i) => dressUp(i, 1)).some((m) => m.p === PRISM || m.c === PRISM));
assert((hexOf("p", PRISM) & 255) >= ((hexOf("p", PRISM) >> 16) & 255));
console.log("ok");
