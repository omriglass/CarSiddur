// The moment of the race: the longest slide or the best jump, kept while one drives and shown once more after the finish, slowly and from close by. A touch skips it.
import { DT } from "../race/sim.js";
import * as A from "../sound/audio.js";
import { clamp, stage, ui } from "./page.js";
import { G, R, T, land } from "./game.js";
import { draw } from "./view.js";
import { trails } from "./particles.js";
import { benching } from "./bench.js";
import { LAB } from "./services.js";

const EVERY = 2; // steps between two pictures that are kept
const RATE = 1 / (EVERY * DT);
const KEEP = Math.round(6 * RATE); // so many pictures are remembered
const LEAD = 0.9; // seconds before the moment …
const TAIL = 0.9; // … and after it
const MOST = 3.6; // no moment is longer than this
const V = { ring: [], from: null, jump: null, wait: null, best: null, on: null };
const EMPTY = Object.fromEntries(["hazards", "shots", "waves", "marks", "minis", "portals", "patrols", "rallies", "fishes", "drums", "tremps", "hooks"].map((k) => [k, []])); // prettier-ignore

const box = document.createElement("div");
box.id = "replay";
box.innerHTML = "<b></b><span></span>";
stage.append(box);

/** A new race: nothing has happened yet. */
export function forget() {
  stop();
  Object.assign(V, { ring: [], from: null, jump: null, wait: null, best: null });
}
/** After every step: G.prev = how all cars stood before it, which nobody changes any more. */
export function remember(events) {
  const c = G.me;
  if (c.done && !V.wait) return;
  if (G.n % EVERY === 0) {
    V.ring.push({ t: c.t, race: G.race.t, cars: G.prev.slice() });
    if (V.ring.length > KEEP) V.ring.shift();
  }
  // a slide: from the first moment to the last, if it was not ended by a wall
  if (c.drift && V.from === null) V.from = c.t;
  if (!c.drift && V.from !== null) {
    const long = c.t - V.from;
    if (long > 1.1 && !events.some((e) => e.c === G.race.me && (e.e === "bump" || e.e === "hit")))
      offer({ kind: "slide", from: V.from, to: c.t, worth: Math.min(4, long), text: `${long.toFixed(1)} שנ׳` });
    V.from = null;
  }
  for (const e of events) {
    if (e.c !== G.race.me) continue;
    if (e.e === "hurdle" && T.ledge?.(c.s)) offer({ kind: "jump", from: c.t, to: c.t + 0.6, worth: 2.7, text: "מעל המדרגות" }); // prettier-ignore
    if (e.e === "touch" && c.flown > 0.7) offer({ kind: "jump", from: c.t - Math.min(2.6, c.flown), to: c.t, worth: 2 + c.flown, text: `${c.flown.toFixed(1)} שנ׳ באוויר` }); // prettier-ignore
  }
  const w = V.wait;
  if (w && (c.t >= w.to + TAIL || c.done)) {
    V.best = { ...w, frames: V.ring.filter((f) => f.t >= Math.max(w.from, w.to - MOST) - LEAD && f.t <= w.to + TAIL) };
    V.wait = null;
  }
}
/** Something worth seeing again; the better of two stays, and of two alike the later one. */
function offer(o) {
  if (o.worth < (V.wait || V.best || { worth: 0 }).worth) return;
  V.wait = o;
}
/** Is there something to show? Not where it would be in the way: the test ground, a measurement. */
export const canReplay = () => !!V.best && V.best.frames.length > 20 && !LAB.on && !benching && !G.solo;
export const replaying = () => !!V.on;
ui.filming = replaying;
/** Show it; then = what comes after it, also when somebody skips it. */
export function play(then) {
  const { frames, kind, text } = V.best;
  const long = (frames.length - 1) / RATE;
  V.on = { frames, kind, then, at: 0, clock: 0, rate: clamp(long / 5.2, 0.42, 0.7), long, side: 0, n: 0 };
  box.firstElementChild.textContent = kind === "slide" ? "ההחלקה שלך" : "הקפיצה שלך";
  box.lastElementChild.textContent = text;
  stage.classList.add("replay");
  A.sfx.whoosh();
}
/** Away with it, without what comes after. */
export function stop() {
  if (!V.on) return;
  V.on = null;
  V.best = null;
  stage.classList.remove("replay");
}
function over() {
  const then = V.on?.then;
  stop();
  then?.();
}
stage.addEventListener("pointerdown", (e) => {
  if (!V.on || V.on.clock < 0.4) return;
  e.stopPropagation();
  over();
}, true); // prettier-ignore
addEventListener("keydown", (e) => {
  if (!V.on || e.repeat || !/^(Enter|Space|Escape)$/.test(e.code)) return;
  e.stopImmediatePropagation();
  e.preventDefault();
  if (V.on.clock > 0.4) over();
}, true); // prettier-ignore

/** Where the picture is taken from. A slide: from low in front of the car, round its outer side to behind it. A jump: from the edge of the road, as somebody who stands there sees it. */
function filming(cars) {
  const o = V.on;
  const me = cars[G.race.me];
  const u = o.at / o.long;
  const ease = u * u * (3 - 2 * u);
  const y = T.high ? T.high(me.s) : (T.ledge?.(me.s) ?? 0);
  const up = (me.air || 0) + (me.alt || 0);
  let pos;
  let high;
  if (o.kind === "slide") {
    o.side ||= -Math.sign(o.frames[Math.floor(o.frames.length / 2)].cars[G.race.me].drift) || 1;
    const a = me.mv + o.side * (0.75 + ease * 1.75);
    const far = 5.6 + ease * 1.6;
    pos = [me.x + Math.sin(a) * far, me.z + Math.cos(a) * far];
    high = 0.95 + ease * 1.1;
  } else {
    // it stands a little beyond the middle of the way, and only turns its head
    const mid = o.frames[Math.floor(o.frames.length * (T.high ? 0.8 : 0.62))].cars[G.race.me];
    o.side ||= mid.d > 0 ? -1 : 1;
    const q = T.on(mid.s + 3, clamp(mid.d + o.side * 5, -T.at(mid.s).half - 1, T.at(mid.s).half + 1));
    o.stand ||= { pos: [q.x, q.z], s: q.s };
    pos = o.stand.pos;
    high = 0.8;
  }
  let at = o.stand?.s;
  if (at === undefined) {
    // it never goes through a house: beside the road there is always a little room
    const q = T.locate(pos[0], pos[1], me.i);
    const room = q.p.half + 1.2;
    at = q.s;
    if (Math.abs(q.d) > room) {
      const p = T.on(q.s, Math.sign(q.d) * room);
      pos = [p.x, p.z];
    }
  }
  const near = Math.hypot(pos[0] - me.x, pos[1] - me.z);
  const ground = T.high ? T.high(at) : (T.ledge?.(at) ?? 0);
  return {
    free: !!T.high,
    pos: [pos[0], ground + high + (T.high ? up * 0.35 : 0), pos[1]],
    target: [me.x, y + 0.75 + up, me.z],
    fov: clamp(6.2 / Math.max(near, 4), T.high ? 0.2 : 0.42, 0.95),
    roll: o.kind === "slide" ? o.side * 0.05 : 0,
  };
}
/** One picture of it, in place of the race. The race itself goes on behind it: with friends the others are still driving. */
export function showReplay(dt) {
  const o = V.on;
  o.clock += dt;
  o.at += dt * o.rate;
  if (o.at >= o.long) return over();
  const k = Math.min(o.frames.length - 2, Math.floor(o.at * RATE));
  const [a, b] = [o.frames[k], o.frames[k + 1]];
  const keep = { race: G.race, prev: G.prev, acc: G.acc, me: G.me, deep: G.deep };
  G.race = { ...keep.race, ...EMPTY, cars: b.cars, t: b.race };
  G.prev = a.cars;
  G.acc = (o.at * RATE - k) * G.dt;
  G.me = b.cars[keep.race.me];
  if (k !== o.n) {
    o.n = k;
    trails(G.race, k, true);
  }
  draw(dt * o.rate, { focus: () => keep.race.me, camera: (_, cars) => filming(cars) });
  const c = G.me;
  A.motor((c.v / (T.def.fast || 1)) * 0.7, true, !!c.drift, c.rug, c.boost > 0, c.spec.fuel === "diesel");
  Object.assign(G, keep);
}
