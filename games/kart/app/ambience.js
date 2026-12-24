// What one hears of the place while one drives: which sounds a track has, and how near one is to each of them. The sounds themselves are in sound/places.js.
import * as A from "../sound/audio.js";
import { boltAt, BOLT } from "../world/land.js";
import { clamp } from "./page.js";
import { G, T, land } from "./game.js";
import { ROADSIDE } from "./view.js";

const P = A.PLACES;
const Z = { of: null, spots: [], green: [], t: 0, bolt: 0, shout: 0, bird: 0, moo: 0, bus: 0 };
const REACH = { market: 95, cows: 120, chime: 60, highway: 190 };
const box = (a) => {
  const [xs, zs] = [[], []];
  for (let i = 1; i + 1 < a.length; i += 2) {
    xs.push(a[i]);
    zs.push(a[i + 1]);
  }
  return [Math.min(...xs), Math.max(...xs), Math.min(...zs), Math.max(...zs)];
};
/** What there is to hear on this track. */
function survey() {
  Object.assign(Z, { of: T.def, spots: [], green: [], bolt: 0, once: {} });
  const L = T.def.land;
  if (!L) return;
  const spot = (kind, x, z) => Z.spots.push({ kind, x, z });
  for (const m of L.marks || []) {
    if (m.kind === "stalls") spot("market", ...m.at);
    if (m.kind === "carmelit") spot("chime", ...m.at);
    if (m.kind === "vats") spot("cows", ...m.at); // the milk goes into them
  }
  for (const [s, name] of L.names || []) if (/כביש 6/.test(name)) spot("highway", T.at(s + 90).x, T.at(s + 90).z);
  Z.green = L.areas.filter((a) => /forest|orchard|meadow/.test(a[0])).map(box);
  const need = [T.def.rain && "rain", T.def.rain && "thunder", T.def.night && !T.def.rain && "crickets"];
  if (Z.spots.some((q) => q.kind === "market")) need.push("market", "shout0", "shout1", "shout2");
  if (Z.spots.some((q) => q.kind === "highway")) need.push("highway");
  if (land?.movers?.some((o) => o.train)) need.push("train");
  P.prepare(need.filter(Boolean));
}
/** Every picture of a race. */
export function ambience(dt, on) {
  if (!on) {
    if (Z.on) P.hush();
    Z.on = false;
    return;
  }
  Z.on = true;
  if ((Z.t -= dt) > 0) return;
  Z.t = 0.1;
  if (Z.of !== T.def) survey();
  const me = G.me;
  /** How loud something is from there, and on which side. */
  const from = (x, z, reach) => {
    const [dx, dz] = [x - me.x, z - me.z];
    const d = Math.hypot(dx, dz);
    const right = -dx * Math.cos(me.th) + dz * Math.sin(me.th);
    return [clamp(1 - d / reach, 0, 1) ** 1.5, clamp((right / Math.max(d, 8)) * 0.85, -0.85, 0.85)];
  };
  const loudest = (kind, reach = REACH[kind]) =>
    Z.spots.filter((q) => q.kind === kind).reduce((best, q) => ((v) => (v[0] > best[0] ? v : best))(from(q.x, q.z, reach)), [0, 0]); // prettier-ignore
  const t = G.t;
  if (T.def.toy) {
    const deep = T.under ? T.under(me.s) : 0;
    P.loop("drip", deep * 0.35);
    P.loop("crickets", T.def.night && !deep ? 0.05 : 0);
    return;
  }
  if (!T.def.land) return;
  const { rain, night } = T.def;
  if (rain) {
    P.loop("rain", 0.2 + 0.08 * clamp(me.v / 34, 0, 1));
    const n = Math.floor(t / BOLT);
    if (Z.bolt !== n && t > boltAt(n) + 1.6) {
      Z.bolt = n;
      if (t < boltAt(n) + 3) P.once("thunder", 0.55, Math.sin(n * 2.3) * 0.6, 0.85 + (n % 3) * 0.12, 0.6);
    }
  }
  const town = T.def.land.town
    ? +T.def.land.town[Math.round((T.flat(me.s) / T.len) * (T.def.land.town.length - 1))]
    : 0;
  P.loop("crickets", night && !rain ? (town ? 0.025 : 0.075) : 0);
  {
    const [v, pan] = loudest("market");
    P.loop("market", Math.max(v * 0.55, T.def.land.style === "hadar" ? 0.035 : 0) * (night ? 0.35 : 1), pan);
    if (v > 0.12 && !night && t > Z.shout) {
      Z.shout = t + 1.3 + Math.random() * 1.6;
      P.once(`shout${Math.floor(Math.random() * 3)}`, v * 0.5, pan + (Math.random() - 0.5) * 0.7, 0.92 + Math.random() * 0.2, 0.7); // prettier-ignore
    }
  }
  {
    const [v] = loudest("chime");
    if (v > 0.35 && !(Z.chime > t)) {
      Z.chime = t + 20;
      A.sfx.chime(0.6);
    }
  }
  {
    const [v] = loudest("cows");
    if (v > 0.1 && t > Z.moo) {
      Z.moo = t + 2.6 + Math.random() * 3;
      A.sfx.moo();
    }
  }
  P.loop("highway", loudest("highway")[0] * 0.4);
  // birds in what is green
  if (!night && !rain && t > Z.bird) {
    const at = Z.green.some(([a, b, c, d]) => me.x > a - 15 && me.x < b + 15 && me.z > c - 15 && me.z < d + 15);
    Z.bird = t + (at ? 0.7 : 2.5) + Math.random() * (at ? 1.6 : 4);
    if (!town || at) P.bird((at ? 0.05 : 0.025) * (0.6 + Math.random() * 0.6), Math.random() * 1.8 - 0.9);
  }
  // the nearest bus growls, and lets go of its air as one passes it
  {
    let best = [0, 0];
    for (const o of ROADSIDE.buses?.() || []) {
      const v = from(o.x, o.z, 55);
      if (v[0] > best[0]) best = v;
    }
    P.loop("bus", best[0] * 0.3, best[1], 0.46, 420);
    if (best[0] > 0.6 && t > Z.bus) {
      Z.bus = t + 5;
      A.sfx.hiss(best[0]);
    }
  }
  const at = land?.movers?.map((o) => o.train?.()).find(Boolean);
  if (at) {
    const [v, pan] = from(at.x, at.z, 760);
    P.loop("train", v * 0.75, pan, 1.05);
    if (v > 0.22 && t > (Z.whistle || 0)) {
      Z.whistle = t + 26;
      A.sfx.whistle(0.5 + v);
    }
  } else P.loop("train", 0);
}
