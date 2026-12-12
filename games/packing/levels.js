// Levels: exact-fill loading-order puzzles generated and verified offline (gen-levels.mjs -> levelset.js).
// The fleet mirrors the real cars. Nothing here needs the network; ../data/packing.json is no longer used.
import { buildCar } from "./rules.js";
import { DEFAULT_FLEET, rng } from "./fleet.js";
import { LEVELSET } from "./levelset.js";
export { DEFAULT_FLEET, rng };

export async function loadData() { return null; }

const mk = (cars, d, extra) => ({
  ...extra, source: "made", merged: false,
  items: d.items.map((i) => ({ ...i })), cars: d.cars.map((n) => cars.find((c) => c.name === n)), intro: d.intro || [],
});
// first appearance of a rule gets its one-line hint
const featuresOf = (items, cars) => {
  const f = [];
  const has = (fn) => items.some(fn);
  if (has((i) => i.type === "childSeat" || i.type === "booster")) f.push("kid");
  if (has((i) => i.build === "wide")) f.push("wide");
  if (has((i) => i.build === "slim")) f.push("slim");
  if (has((i) => i.fussy)) f.push("fussy");
  if (has((i) => i.half)) f.push("stack");
  if (cars.some((c) => c.middleRule)) f.push("bruno");
  return f;
};
export function buildLevels() {
  const cars = DEFAULT_FLEET.map((d) => buildCar(d));
  const out = [], seen = new Set();
  LEVELSET.tiers.forEach((list, ti) => {
    list.forEach((d) => {
      const lvl = mk(cars, d, { tier: ti, group: ti === 5 ? "B" : ti === 6 ? "C" : "A" });
      lvl.intro = [...(d.intro || [])];
      if (ti > 0) for (const k of featuresOf(lvl.items, lvl.cars.slice(0, 1))) if (!seen.has(k)) { seen.add(k); if (lvl.intro.length < 1) lvl.intro.push(k); }
      (d.intro || []).forEach((k) => seen.add(k));
      out.push(lvl);
    });
  });
  out.forEach((l, i) => { l.num = i + 1; l.id = "L" + (i + 1); });
  return { levels: out, cars };
}
export function endlessLevel(n, cars) {
  const list = LEVELSET.endless;
  const d = list[(n - 1) % list.length];
  return { ...mk(cars, d, { tier: 7, group: "E" }), id: "E" + n, num: n };
}
