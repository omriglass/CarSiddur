// What a player has on this phone: money, what was done to each car, and how far the story has come (app/story.js). Only here, never on a server.
import { CARS, FLEET } from "../race/sim.js";
import { clean, LOOKS, MOST, PRISM, STOCK, TUNE } from "../race/mods.js";
import { store } from "./page.js";

const FRESH = { money: 400, cars: {}, done: {}, seen: {}, chapter: 0, school: {} };
export const CAREER = { ...structuredClone(FRESH), ...store.get("career", {}) };
for (const o of Object.values(CAREER.cars)) o.has = o.has.map((q) => (q === "p:gold" ? `p:${PRISM}` : q)); // its name on the first day
export const save = () => store.set("career", CAREER);
const own = (id) => (CAREER.cars[id] ||= { mods: clean(null), has: [] });

/** The car at the end of the story hangs on the board for whoever has hung up its key. Whoever did that before there was such a car (6.6 and earlier) is known by the present of that evening. */
export const PRIZE = CARS.findIndex((c) => c.prize);
if (!CAREER.prize && FLEET.every((i) => CAREER.cars[CARS[i].id]?.has.includes(`p:${PRISM}`)))
  Object.assign(CAREER, { prize: 1, fresh: 1 }); // fresh: not seen yet
export const free = (i) => i !== PRIZE || !!CAREER.prize;
export const hangKey = () => {
  Object.assign(CAREER, { prize: 1, fresh: 0 });
  save();
};
/** What a car wears; i = its number in CARS. The prize stays as everybody's parts made it: only its rims, stickers and lights are one's own. */
export const modsOf = (i) => {
  const o = CAREER.cars[CARS[i].id];
  if (!o) return clean(STOCK);
  if (i !== PRIZE) return clean(o.mods);
  const { e, w, n, g, l, x } = o.mods;
  return clean({ e, w, n, g, l, x });
};
export const has = (id, k, what) => !what || own(id).has.includes(`${k}:${what}`);
export const optionOf = (k, id) => LOOKS[k].list.find((o) => o.id === id);
/** What the next step of an upgrade costs (null = there is none). */
export const nextPrice = (id, i) => TUNE[i].price[own(id).mods.e[i] + 1] ?? null;
export const earn = (n) => {
  CAREER.money = Math.max(0, Math.round(CAREER.money + n));
  save();
};
const pay = (n) => {
  if (CAREER.money < n) return false;
  earn(-n);
  return true;
};
/** Buy the next step of upgrade i. */
export function tune(id, i) {
  const price = nextPrice(id, i);
  if (price === null || !pay(price)) return false;
  own(id).mods.e[i]++;
  save();
  return true;
}
/** Put on a look, and buy it first when it is new. */
export function wear(id, k, what) {
  const o = own(id);
  if (!has(id, k, what)) {
    if (!pay(optionOf(k, what).price)) return false;
    o.has.push(`${k}:${what}`);
  }
  if (what) o.mods[k] = what;
  else delete o.mods[k];
  save();
  return true;
}
/** Stick a sticker on the back window, or take it off again; "" takes all off. Costs nothing; false = the window is full. */
export function stick(id, what) {
  const m = own(id).mods;
  const g = m.g || [];
  if (what && !g.includes(what) && g.length >= MOST) return false;
  m.g = !what ? [] : g.includes(what) ? g.filter((q) => q !== what) : [...g, what];
  if (!m.g.length) delete m.g;
  save();
  return true;
}
/** The colour of the decal costs nothing. */
export function tone(id, c) {
  own(id).mods.c = c;
  save();
}
/** A present: a look that is now owned on every car. */
export function gift(k, what) {
  for (const c of CARS) if (!has(c.id, k, what)) own(c.id).has.push(`${k}:${what}`);
  save();
}
/** Money for any race: [place, how many drove, how long it was in metres, how hard]. */
export function prize(place, of, run, level = 1) {
  const base = 60 + run * 0.025;
  const share = [1, 0.7, 0.5, 0.35, 0.25, 0.2, 0.15, 0.12][place - 1] ?? 0.1;
  return Math.round((base * share * level * Math.min(1, 0.4 + of * 0.09)) / 10) * 10;
}
/** A race with friends pays so many times as much as one alone, and never less than this. */
export const FRIENDS = { times: 2, least: 60 };
export const LEVEL_PAY = { easy: 0.7, mid: 1, hard: 1.35, wild: 1.8 };
