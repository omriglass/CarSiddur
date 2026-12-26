import { rgb, MAT } from "../engine/gl.js";
import { angDiff } from "../race/track.js";
import { CARS, hopY } from "../race/sim.js";
import { RULES, highY } from "../race/race.js";
import { makeTraffic } from "../scene/trafficview.js";
import { makeEffects } from "../scene/effects.js";
import { makeRoadThings } from "../scene/roadthings.js";
import { makeIcons } from "../scene/icons.js";
import { makeScenery } from "../scene/scenery.js";
import { makeDuelView } from "../scene/duelview.js";
import { makeGateView } from "../scene/gates.js";
import { makePodium } from "../scene/podium.js";
import { drawCarModel, glowOf } from "../engine/carkit.js";
import { hexOf } from "../race/mods.js";
import { PRIZE, free, modsOf } from "./career.js";
import { nameOf } from "../net/director.js";
import * as A from "../sound/audio.js";
import { $, clamp, lerp, S, stage, toStage, ui } from "./page.js";
import { CAM, F, env, T, land, R, world, M, models, skyTex, G, layout } from "./game.js";
import { FLY, LAB } from "./services.js";
import { LESSON } from "./school.js";
import { nextRing } from "./pace.js";
import { skid, burst } from "./particles.js";
import { dash, ghostAt } from "./rounds.js";
import { drawPieces, pieceShadows, stepDamage } from "./damage.js";

// on the podium a finger (or the mouse) turns the camera
const finger = { id: null, x: 0, y: 0, t: 0 };
stage.addEventListener("pointerdown", (e) => {
  if (G.mode !== "podium" || G.tv || e.target.closest("button")) return;
  Object.assign(finger, { id: e.pointerId, ...toStage(e), t: e.timeStamp });
});
addEventListener("pointermove", (e) => {
  if (e.pointerId !== finger.id || G.mode !== "podium") return;
  const p = toStage(e);
  POD.drag((p.x - finger.x) / S.w, (p.y - finger.y) / S.w, (e.timeStamp - finger.t) / 1000);
  Object.assign(finger, p, { t: e.timeStamp });
});
for (const what of ["pointerup", "pointercancel"])
  addEventListener(what, (e) => {
    if (e.pointerId !== finger.id) return;
    finger.id = null;
    POD.drag(null);
  });
/** The podium by night: three lamps on stands, and a warm one behind. */
function podiumLight() {
  const at = land?.stand;
  if (!at || !land.light) return;
  const y = (at.y || 0) + (T.high ? 0 : R.groundAt(at.x, at.z));
  const lamp = (x, h, z, r, c) => ({
    x: at.x + x * Math.cos(at.th) + z * Math.sin(at.th),
    y: y + h,
    z: at.z - x * Math.sin(at.th) + z * Math.cos(at.th),
    r,
    c,
  });
  const lamps = [
    lamp(-7, 5.5, 7, 22, [2.6, 2.4, 2.1]),
    lamp(7, 5.5, 7, 22, [2.6, 2.4, 2.1]),
    lamp(0, 4, 9, 18, [1.7, 1.6, 1.5]),
    lamp(0, 5, -4, 13, [2.2, 1.4, 0.6]),
  ];
  land.light({ x: at.x, z: at.z, th: at.th }, y, 0, R.day[0] < 0.5 || T.def.night ? lamps : []);
  R.head = null;
}
function drawPodium(dt, aside) {
  podiumLight();
  const heard = POD.draw(dt);
  pour(dt, aside);
  for (const n of heard) {
    A.sfx.land();
    if (n === 0) A.sfx.fanfare();
  }
  R.end();
  if (aside) return;
  TAGS.forEach((el, n) => {
    const at = POD.pos[n],
      q = POD.list[n];
    el.style.display = at ? "block" : "none";
    if (!at) return;
    el.className = q.mine ? "mine" : "hurt";
    el.textContent = nameOf(q);
    el.style.opacity = 1;
    el.style.transform = `translate(${(at[0] * S.w).toFixed(1)}px,${(at[1] * S.h).toFixed(1)}px) translate(-50%,-100%)`;
  });
}
// ---------- drawing ----------
function camera(dt, c) {
  const K = G.cam,
    aim = c.th + (c.back ? 0 : angDiff(c.mv, c.th) * 0.55); // backwards one still looks forward
  K.a += angDiff(aim, K.a) * (1 - Math.exp(-CAM.lag * dt));
  const fast = clamp((c.v - 20) / 22, 0, 1),
    fov = CAM.fov + 0.1 * fast + (c.boost > 0 ? 0.12 : 0.12 * clamp((c.v - F.top - 2) / 8, 0, 1));
  K.fov += (fov - K.fov) * Math.min(1, dt * (fov < K.fov ? 2.2 : 5));
  G.shake = Math.max(0, (G.shake || 0) - dt);
  const field = c.soft > 0.1 && c.v > 5 && highY(c, F) < 0.2 ? c.soft * 0.05 * Math.min(1, c.v / 16) : 0;
  const sh = (G.shake || 0) * 1.1 + field;
  K.tow = (K.tow || 0) + ((c.cars ? 1 : 0) - (K.tow || 0)) * Math.min(1, dt * 4);
  K.far =
    (K.far || 0) +
    (clamp((c.v - 14) / 26, 0, 1) * 0.7 + (c.boost > 0 ? 0.8 : 0) - (K.far || 0)) * Math.min(1, dt * 2.2); // speed pulls away from the camera
  const back = CAM.dist - 0.2 + K.far + K.tow * 4.5,
    x = c.x - Math.sin(K.a) * back,
    z = c.z - Math.cos(K.a) * back; // higher and further back, to see over your own wagons
  const up = highY(c, F) - hopY(c, F) + ledge(c);
  K.up = (K.up || 0) + (up - (K.up || 0)) * Math.min(1, dt * 9);
  R.cold += ((c.slowmo > 0 || c.slowed > 0 ? 1 : LESSON.on && LESSON.still ? 0.75 : 0) - R.cold) * Math.min(1, dt * 7);
  if (T.open && c.done) K.end = Math.min(1, (K.end || 0) + dt / 5);
  else K.end = 0;
  if (K.end) {
    const e = K.end * K.end * (3 - 2 * K.end),
      a = K.a + e * 0.5,
      far = back + e * 9;
    return {
      pos: [c.x - Math.sin(a) * far, CAM.height + e * 5.5, c.z - Math.cos(a) * far],
      target: [c.x + Math.sin(K.a) * CAM.ahead * (1 + e), 1.2 + e * 1.6, c.z + Math.cos(K.a) * CAM.ahead * (1 + e)],
      fov: K.fov,
    };
  } // at the end of a road: up and back, to see where we have come to
  if (T.high) return toyCamera(dt, c, K, back, sh);
  if (LAB.on && LAB.view !== "chase") {
    const t = LAB.view === "front" ? { d: -15, h: 5.2, a: 2 } : { d: 17, h: 19, a: 13 };
    return {
      pos: [c.x - Math.sin(K.a) * t.d, t.h + K.up * 0.8, c.z - Math.cos(K.a) * t.d],
      target: [
        c.x + Math.sin(K.a) * t.a * (LAB.view === "front" ? -2 : 1),
        0.8 + K.up * 0.7,
        c.z + Math.cos(K.a) * t.a * (LAB.view === "front" ? -2 : 1),
      ],
      fov: 0.95,
    };
  }
  return {
    pos: [x + (Math.random() - 0.5) * sh, CAM.height + K.tow * 3.4 + K.up * 0.85 + (Math.random() - 0.5) * sh, z],
    target: [c.x + Math.sin(K.a) * CAM.ahead, 1.2 + K.up * 0.7, c.z + Math.cos(K.a) * CAM.ahead],
    fov: K.fov,
  };
}
/** Where the road climbs and falls the camera has a height of its own, which follows softly. */
function toyCamera(dt, c, K, back, sh) {
  const soft = (k, goal, stiff) =>
    (K[k] = K[k] === undefined || Math.abs(K[k] - goal) > 60 ? goal : K[k] + (goal - K[k]) * Math.min(1, dt * stiff));
  const air = highY(c, F) - hopY(c, F);
  const road = T.high(c.s) + air;
  // the road ends in the air: before that the camera must not look down to the landing, nor after it back up to the roof
  const cut = (s) => (c.s <= T.edge ? Math.min(s, T.edge) : Math.max(s, T.edge + 1));
  const at = soft("yAt", Math.max(road, T.high(cut(c.s - back)) + air * 0.8), 9);
  const to = soft("yTo", T.high(cut(c.s + 9)) * 0.5 + T.high(cut(c.s + 3)) * 0.5 + air, 8);
  const onGlass = c.s > T.glass.a && c.s < T.glass.b;
  soft("view", onGlass ? 1 : 0, 1.6);
  // the great jump: the camera swings round to the side while the car is in the air, and comes back behind it on the way down
  soft("film", c.air > 2 && c.s > T.leap.a && c.s < T.leap.b ? 1 : 0, c.air > 2 ? 5 : 3.2);
  T.eye.y = T.high(c.s);
  env.far = lerp(1500, 7000, soft("haze", clamp((T.eye.y - 45) / 60, 0, 1), 1.5));
  const swing = K.film * -1.75; // from the side of the garden, so that one looks at the houses and the grass
  const far = back + K.view * 5 + K.film * 9;
  const shake = () => (Math.random() - 0.5) * sh;
  // on the glass one looks across the inside of the bend, over the roofs, with the head a little on that side
  const look = K.a - K.view * 0.42;
  let [px, pz] = [c.x - Math.sin(K.a + swing) * far, c.z - Math.cos(K.a + swing) * far];
  if (T.pipe && c.s > T.pipe.dig - 6 && c.s < T.pipe.up + 14) {
    // between walls the camera stays between them too, or it would look out of the ground
    const q = T.locate(px, pz, c.i);
    const inside = clamp(Math.min(q.s - T.pipe.dig, T.pipe.up - q.s) / 12, 0, 1);
    const most = lerp(T.def.half + 6, T.def.half - 1.2, inside);
    if (Math.abs(q.d) > most) {
      const o = T.on(q.s, Math.sign(q.d) * most);
      [px, pz] = [o.x, o.z];
    }
  }
  const chase = {
    pos: [px + shake(), at + CAM.height * 0.95 + K.view * 6 - K.film * 5 + shake(), pz],
    target: [
      c.x + Math.sin(look) * CAM.ahead * (1 - K.film * 0.8),
      lerp(to, road, K.film) + 1.2 + K.view * 3,
      c.z + Math.cos(look) * CAM.ahead * (1 - K.film * 0.8),
    ],
  };
  return {
    free: true,
    pos: chase.pos,
    target: chase.target,
    fov: K.fov,
    roll: K.view * -0.1,
  };
}
/** On stairs a car stands higher than the ground beside them, and is shaken by every step it rolls over. */
const ledge = (c) => (T.ledge ? T.ledge(c.s) : 0);
const steps = (c) => (T.steps?.(c.s) && highY(c, F) < 0.12 && c.v > 4 ? 1 : 0);
const SIN = Math.sin,
  SIZE = 0.92; // one scale for all cars, so they differ in size as the real ones do
const blob = (m, o) =>
  R.draw(M.shadow, {
    y: 0.045,
    mat: MAT.shade,
    tex: world.tex.car,
    alpha: 0.8,
    both: true,
    sx: (m.spec.halfW + 0.22) * SIZE,
    sz: (m.len / 2 + 0.22) * SIZE,
    ...o,
  });
const off = (o, k) => (o.err ? o.err[k] : 0); // a friend's car that was not quite where we thought moves there softly
/** Something on a spring: v.x runs after goal, shoots over it and swings until it is still. */
function swing(v, goal, dt, stiff, loss) {
  v.v += ((goal - v.x) * stiff - v.v * loss) * dt;
  v.x += v.v * dt;
  return v.x;
}
/** The body on its springs: it leans out of a bend, squats when it pulls away and dives when it brakes; it is stretched when it leaps up and squashed when it lands. */
function springs(vis, c, dt) {
  if (!dt) return;
  const S = (vis.springs ||= {
    lean: { x: 0, v: 0 },
    dive: { x: 0, v: 0 },
    flat: { x: 0, v: 0 },
    up: 0,
    boost: 0,
    hit: 0,
  });
  dt = Math.min(dt, 1 / 30);
  const pull = clamp((c.v - (vis.v ?? c.v)) / dt / 60, -0.6, 0.6);
  vis.v = c.v;
  const rough = c.soft > 0.2 && c.v > 6 ? c.soft * 0.05 : steps(c) * 0.2;
  const shake = () => (Math.random() - 0.5) * rough;
  const up = highY(c, F);
  if (up > 0.02 && S.up <= 0.02) S.flat.v += 3.4; // off it goes
  if (up <= 0.02 && S.up > 0.02) {
    S.flat.v -= clamp(2.6 + S.top * 1.5, 2.6, 7); // and lands: the higher it was, the flatter
    S.dive.v += 0.7;
  }
  S.top = up > 0.02 ? Math.max(S.top || 0, up) : 0;
  S.up = up;
  if (c.boost > S.boost + 0.2) {
    S.dive.v -= 1.5; // the nose goes up
    S.flat.v -= 1.6;
  }
  S.boost = c.boost;
  if (c.hit > 0 && S.hit <= 0) S.flat.v -= 4;
  S.hit = c.hit;
  // on the line, before the start: engines
  if (G.count > 0) {
    S.flat.v += (Math.random() - 0.5) * 1.1;
    S.dive.v += (Math.random() - 0.5) * 0.22;
  }
  vis.lean = clamp(swing(S.lean, clamp((c.yr || 0) * c.v * -0.0026, -0.13, 0.13) + c.drift * 0.05 + shake(), dt, 150, 11), -0.24, 0.24); // prettier-ignore
  vis.dive = clamp(swing(S.dive, clamp(-pull * 0.16, -0.07, 0.09) + shake(), dt, 170, 11), -0.2, 0.18);
  vis.squash = clamp(swing(S.flat, 0, dt, 420, 13) * 0.4, -0.1, 0.08); // only a little: these are heavy cars
  vis.slide = (vis.slide || 0) + (c.drift * 0.32 - (vis.slide || 0)) * Math.min(1, dt * 9); // in a drift the nose points further in than the car goes
}
/** How a car stands right now, for everything that is drawn of it; null = not worth drawing. */
function pose(c, i, dt) {
  const spec = c.spec,
    s = SIZE * (c.leap > 0 ? 1 + 0.75 * Math.sin((1 - c.leap / RULES.quake.air) * Math.PI) : 1),
    far = Math.hypot(c.x - R.camPos[0], c.z - R.camPos[2]),
    vis = G.vis[i];
  vis.pose = null;
  springs(vis, c, dt);
  vis.spin = (vis.spin + (c.back ? -c.v : c.v) * dt * 2.2 * (c.tempo || 1)) % 6.2832;
  let place = { x: c.x, y: highY(c, F), z: c.z },
    tilt = 0;
  const stand = ledge(c);
  if (stand) {
    place.y += stand + steps(c) * 0.05 * Math.abs(SIN(c.s * 2.6));
    const slope = (T.ledge(c.s + 1.4) - T.ledge(c.s - 1.4)) / 2.8;
    vis.tilt = (vis.tilt || 0) + (clamp(slope, -0.25, 0.25) - (vis.tilt || 0)) * Math.min(1, dt * 14);
    tilt = -vis.tilt;
  } else if (!T.high) vis.tilt = 0;
  if (T.high) {
    const q = T.locate(c.x, c.z, c.i);
    // on the road it lies on the slope; in the air the nose follows the way it flies
    const goal = c.air > 0 ? clamp(Math.atan2(c.up, Math.max(20, c.v)) * 0.6, -0.5, 0.5) : T.slope(q.s);
    vis.tilt = (vis.tilt || 0) + (goal - (vis.tilt || 0)) * Math.min(1, dt * (c.air > 0 ? 3 : 14));
    tilt = -vis.tilt;
    const [h, now] = [T.high(q.s), T.high(c.s)]; // between two steps, but never on the other side of the edge
    place.y += (Math.abs(h - now) > 6 ? now : h) - T.lift(c.x, c.z); // exact also where the road passes over itself
  }
  if (!c.inside && (!R.sees(c.x, c.z) || far > 420 || (far < 4.6 && c !== G.me && i !== G.race.me))) return null; // a car right at the camera would only block the view
  const turn = c.hit > 0 ? (1 - c.hit / RULES.spin) ** 0.6 * 6.2832 : 0;
  return (
    (vis.pose = {
      i,
      c,
      m: models[spec.id],
      dist: far,
      ...place,
      air: highY(c, F),
      stand,
      tilt,
      ref: T.high ? [place.x, place.z] : undefined,
      yaw: c.th - (vis.slide || 0) + turn,
      roll: c.toss > 0 ? Math.sin(c.toss * 9) * 0.5 : 0,
      lean: vis.lean,
      dive: vis.dive,
      squash: vis.squash,
      s,
      color: spec.color,
      mods: c.mods,
      flag: far > 130 ? null : c.flag,
      steer: -(c.st || 0),
      spin: vis.spin,
      t: G.t + i,
      wind: clamp(c.v / 30, 0, 1.3),
      far: far > (R.frugal ? 11 : 27),
      dirt: clamp(c.mud / 1.2, 0, 1),
      door: vis.door,
      dmg: vis.dmg,
    }),
    c.inside ? emerge(vis.pose) : vis.pose
  );
}
/** Swallowed by a black hole: hidden while the tailgate swings up, then out of the boot, growing to full size on the way down. */
function emerge(p) {
  const { by, t } = p.c.inside,
    u = clamp((1 - t / RULES.vortex.carry - 0.4) / 0.6, 0, 1),
    o = G.now[by];
  if (u <= 0) return (G.vis[p.i].pose = null);
  const b = o.spec.size[0] / 2 - 0.5,
    w = u ** 1.7;
  p.x = lerp(o.x - Math.sin(o.th) * b, p.x, w);
  p.z = lerp(o.z - Math.cos(o.th) * b, p.z, w);
  p.y = 0.85 * (1 - u) + 3.2 * Math.sin(u ** 1.2 * Math.PI);
  p.s *= lerp(0.3, 1, Math.min(1, u * 1.4));
  p.yaw += (1 - u) ** 2 * 4;
  p.flag = null;
  p.dist = Math.hypot(p.x - R.camPos[0], p.z - R.camPos[2]);
  p.far = p.dist > 34;
  return R.sees(p.x, p.z) && p.dist < 200 && p.dist > 2.6 ? p : (G.vis[p.i].pose = null);
}
/** Stars to collect, dust in the sun: what makes a room a fairground. */
const RAINBOW = [
  [1, 0.35, 0.3],
  [1, 0.75, 0.2],
  [0.35, 1, 0.5],
  [0.35, 0.7, 1],
  [0.95, 0.45, 1],
];
/** Lamps, headlights and night: whatever the place has of them. */
function dark(scene, me) {
  if (!scene.light) return;
  const y = T.high ? T.high(me.s) : 0;
  const deep = T.under ? T.under(me.s) : 0;
  G.deep = (G.deep || 0) + (deep - (G.deep || 0)) * 0.12;
  // what the cars near by throw before them, and the colour under their bellies
  const more = [];
  const night = R.day[0] < 0.5 || G.deep > 0.05;
  if (night)
    for (const c of G.now || []) {
      const d = Math.hypot(c.x - me.x, c.z - me.z);
      if (d > 90) continue;
      const h = (T.high ? T.high(c.s) : R.groundAt(c.x, c.z)) + (c.alt || 0);
      const n = [Math.sin(c.th), Math.cos(c.th)];
      if (c !== me && d > 6)
        more.push({ x: c.x + n[0] * 7, y: h + 1.6, z: c.z + n[1] * 7, r: 17, c: [0.9, 0.84, 0.68] });
      const l = glowOf(c.mods, G.t);
      const air = highY(c, F);
      if (l && air < 2.5) more.push({ x: c.x, y: h - (c.alt || 0) + 0.5, z: c.z, r: 9, c: l.map((v) => (v * 1.7) / (1 + (air * 1.4) ** 2)) }); // prettier-ignore
    }
  scene.light(me, y, G.deep, more);
}
function toyLights(race, me) {
  land.halos?.((x, y, z, s, c, a) => glow(x, y - T.lift(x, z), z, s, c, a), G.t);
  const t = G.t;
  const close = (x, z, r) => R.sees(x, z) && Math.hypot(x - R.camPos[0], z - R.camPos[2]) < r;
  T.stars.forEach((o, k) => {
    if (race.stars?.[k] || !close(o.x, o.z, 260)) return;
    const y = o.h + Math.sin(t * 2.6 + k) * 0.25;
    R.draw(M.star, { x: o.x, y, z: o.z, yaw: t * 2.4 + k, s: 1, gloss: 1 });
    glow(o.x, y, o.z, 1.9, [1, 0.8, 0.3], 0.3);
    for (let i = 0; i < 3; i++) {
      const a = t * 2 + i * 2.1 + k;
      const w = Math.max(0, Math.sin(t * 6 + i * 2.6 + k * 1.7));
      glow(
        o.x + Math.cos(a) * 1.3,
        y + Math.sin(a * 1.3) * 1.1,
        o.z + Math.sin(a) * 1.3,
        0.09 + 0.2 * w,
        [1, 0.97, 0.8],
        w,
        1,
      );
    }
  });
  if (T.gates.length) GATES(race.cars, me.row ? me.gate : -1);
  for (const p of T.pads) {
    const q = T.on(p.s + ((t * 26) % p.long));
    if (close(q.x, q.z, 200))
      for (const e of [-1, 1])
        glow(q.x - Math.cos(q.th) * e * 3.8, 0.5, q.z + Math.sin(q.th) * e * 3.8, 0.7, [1, 0.9, 0.35], 0.9);
  }
  // motes of glitter in the air round the camera; each has its own place in the world and comes round again
  const E = 46;
  for (let i = 0; i < 46; i++) {
    const wrap = (v, c) => c + ((((v - c) % E) + E * 1.5) % E) - E / 2;
    const x = wrap(i * 17.3 + Math.sin(t * 0.4 + i) * 2, me.x + Math.sin(me.th) * 16);
    const z = wrap(i * 29.7 + Math.cos(t * 0.3 + i * 2) * 2, me.z + Math.cos(me.th) * 16);
    const w = Math.max(0, Math.sin(t * 3 + i * 1.9)) ** 6;
    if (w > 0.05) glow(x, 1 + ((i * 7.1) % 9), z, 0.06 + 0.16 * w, i % 3 ? [1, 0.93, 0.7] : RAINBOW[i % 5], w * 0.9);
  }
}
/** A point of the car: sideways, up and along, in its own metres. */
const spot = (p, x, y, z) => [
  p.x + (x * Math.cos(p.yaw) + z * Math.sin(p.yaw)) * p.s,
  p.y + y * p.s,
  p.z + (z * Math.cos(p.yaw) - x * Math.sin(p.yaw)) * p.s,
];
const BUBBLE = { shield: [0.35, 0.75, 1] };
/** The wind shadow of the car ahead: streaks of air along both sides, longer and brighter as the push builds up. */
function wind(p) {
  const c = p.c,
    u = clamp((c.sling || 0) / RULES.sling.charge, 0, 1);
  if (!c.draft || u < 0.12 || p.dist > 90) return;
  const L = p.m.len / 2,
    w = p.m.spec.halfW,
    full = u >= 1;
  for (const e of [-1, 1])
    for (let k = 0; k < 5; k++) {
      const q = (G.t * 2.6 + k * 0.2 + (e > 0 ? 0.1 : 0)) % 1;
      for (let n = 0; n < 3; n++) {
        const z = spot(p, e * (w + 0.22 + 0.1 * Math.sin(k * 2.1)), 0.35 + k * 0.24, L * (1.1 - q * 2.6) - n * 0.26);
        glow(
          z[0],
          z[1],
          z[2],
          0.1 + 0.08 * u,
          full ? [1, 0.85, 0.45] : [0.7, 0.88, 1],
          (0.25 + 0.5 * u) * Math.sin(q * 3.14),
        );
      }
    }
}
/** Streaks of air at high speed. They hang still in the world, so they pass exactly as fast as one drives. */
function air(c) {
  const u = clamp((c.v - 25) / 14, 0, 1);
  if (u <= 0 || c.inside || c.hit > 0) return;
  const GAP = 3.4;
  const y0 = highY(c, F);
  const from = Math.floor(c.s / GAP);
  for (let k = from; k < from + 13; k++) {
    const h = (n) => {
      const q = SIN(k * 12.9898 + n * 78.233) * 43758.5453;
      return q - Math.floor(q);
    };
    const s = k * GAP + h(1) * GAP;
    const side = k % 2 ? 1 : -1;
    const q = T.on(s, c.d + side * (2.6 + h(2) * 4.6));
    const y = 0.7 + h(3) * 3;
    const at = R.project(q.x, y0 + y, q.z);
    if (!at || at[0] < -0.1 || at[0] > 1.1) continue;
    const far = clamp((s - c.s) / 40, 0, 1);
    // each lies along the line that leads away from the middle of the picture
    const roll = Math.atan2((at[0] - 0.5) * (S.w / S.h), at[1] - 0.45);
    glow(q.x, y0 + y, q.z, 0.035, [0.8, 0.88, 1], u * 0.34 * SIN(3.14 * (1 - far) ** 0.6), 22 + u * 26, roll);
  }
}
/** The flame of an exhaust in the colour somebody paid for: pale at its root. */
const flameOf = (id, k) => rgb(hexOf("x", id)).map((v) => (k < 2 ? 0.4 + v * 0.6 : v));
/** Light that belongs to a car: lamps, flames, its bubble, and the thread of a swap that is being cast. */
function aura(p) {
  const c = p.c,
    back = p.m.len / 2,
    w = p.m.spec.halfW;
  if (p.dist > 190) return;
  if ((R.camPos[0] - p.x) * Math.sin(p.yaw) + (R.camPos[2] - p.z) * Math.cos(p.yaw) < 0)
    for (const e of [-1, 1]) glow(...spot(p, e * w * 0.8, p.m.high * 0.57, -back - 0.02), 0.16, [1, 0.08, 0.04], 0.5);
  else
    for (const e of [-1, 1])
      glow(...spot(p, e * w * 0.72, 0.68, back), 0.55, [1, 0.93, 0.8], 0.6 * clamp((p.dist - 5) / 11, 0.08, 1)); // not into the eyes of whoever drives just ahead
  wind(p);
  if (c.boost > 0)
    for (const e of [-1, 1])
      for (let k = 0; k < 4; k++)
        glow(
          ...spot(p, e * w * 0.55, 0.3, -back - 0.1 - k * 0.28 * (0.8 + Math.random() * 0.5)),
          0.26 - k * 0.045,
          c.mods?.x
            ? flameOf(c.mods.x, k)
            : c.nitro > 0
              ? k < 2
                ? [0.5, 0.7, 1]
                : [0.35, 0.4, 1]
              : k < 2
                ? [1, 0.75, 0.35]
                : [1, 0.35, 0.1],
          0.6 - k * 0.12,
        );
  for (const [k, tint] of Object.entries(BUBBLE))
    if (c[k] > 0) {
      const fresh = k === "shield" ? clamp((c.shield - RULES.shield + RULES.perfect) / RULES.perfect, 0, 1) : 0,
        dying = c[k] < 0.7 ? 0.5 + 0.5 * SIN(G.t * 30) : 1;
      R.draw(M.ball, {
        x: p.x,
        y: p.y + 0.75,
        z: p.z,
        yaw: p.yaw,
        sx: w * 1.55,
        sy: 1.5 + fresh * 0.25,
        sz: back * 1.28,
        tint,
        mat: MAT.bubble,
        alpha: (0.75 + fresh * 0.25) * dying,
      });
    }
  if (c.safe > 0 && c.hit <= 0 && SIN(G.t * 22) > 0) glow(p.x, 0.9 + p.y, p.z, 2.4, [0.8, 0.9, 1], 0.16);
  if (c.cast) {
    const o = G.now[c.cast.k],
      q = 1 - c.cast.t / RULES.cast;
    for (let k = 0; k < 16; k++) {
      const u = (k / 16 + G.t * 0.9) % 1;
      glow(lerp(c.x, o.x, u), 1 + SIN(u * 3.14) * 2.2, lerp(c.z, o.z, u), 0.22 + q * 0.25, [0.4, 0.8, 1], 0.8);
    }
    for (let k = 0; k < 10; k++) {
      const a = (k / 10) * 6.283 + G.t * 4,
        r = 3.4 - q * 1.4;
      glow(o.x + Math.cos(a) * r, 0.5 + q, o.z + Math.sin(a) * r, 0.3, [0.4, 0.8, 1], 0.9);
    }
  }
}
/** Rain: the drops in the air, and where they hit the road before one. */
function pour(dt, aside) {
  if (!R.wet) return;
  const night = !!T.def.night;
  R.pour(dt, [0.3, 0.5, 0.8, 1][R.fx] ?? 1, night ? [0.5, 0.58, 0.72, 0.2] : [0.8, 0.85, 0.9, 0.3], aside);
  const [x, , z] = R.camPos;
  for (let i = 0; i < 14 + R.fx * 12; i++) {
    const far = 4 + Math.random() ** 1.5 * 24;
    const side = (Math.random() - 0.5) * far * 1.5;
    const [a, b] = [x + R.fwd[0] * far - R.fwd[2] * side, z + R.fwd[2] * far + R.fwd[0] * side];
    R.sprite(a, 0.04, b, 0.05 + far * 0.005, 0.012 + far * 0.001, 0, [0.8, 0.85, 0.9], night ? 0.14 : 0.4, false);
  }
}
/** Smoke and dust. */
const sprite = (x, y, z, s, tint, alpha) => R.sprite(x, y, z, s, s, 0, tint, alpha, false);
/** Light: added to what is behind it. long = stretched along its own height, roll = turned. */
const glow = (x, y, z, s, tint, alpha, long = 1, roll = 0) => R.sprite(x, y, z, s, s * long, roll, tint, alpha, true);
const SCENERY = makeScenery({ R, M, T, G, models, tex: world.tex, glow, sprite, sound: (k) => A.sfx[k]?.() });
export const ICON = makeIcons({ R, M, models, tex: world.tex, skyTex, glow, stage: SCENERY.stage });
layout(); // the pictures of the items were taken with this renderer, at their own size
const THINGS = makeRoadThings({ R, M, T, G, models, tex: world.tex, glow, sprite, size: SIZE });
const GATES = makeGateView({ R, T, G, star: M.star, glow });
const FXS = makeEffects({ R, M, T, G, models, skyTex, glow, sprite, spot, flat: world.tex, size: SIZE });
const DUELS = makeDuelView({
  R,
  M,
  T,
  G,
  F,
  glow,
  stage: SCENERY.stage,
  rod: SCENERY.rod,
  nextRing,
  sound: (k, v) => A.sfx[k]?.(v),
});
export const ROADSIDE = makeTraffic({
  R,
  M,
  T,
  G,
  models,
  glow,
  flat: world.tex,
  blob: (m, o) => blob(m, o),
  size: SIZE,
});
ROADSIDE.knocked = (c) => {
  burst(c.x, 0.5, c.z, 5, [1, 0.6, 0.25], true);
  if (Math.hypot(c.x - G.me.x, c.z - G.me.z) < 3) A.sfx.knock();
};
/** Does something stand here that one cannot look through? */
const stands = (x, z) => {
  let n = 0;
  T.solids.touch(x, z, 0.8, () => n++);
  return n > 0;
};
export const POD = makePodium({ R, M, G, models, world, glow, size: SIZE, env, land: () => land, stands });
/** The car picker, in the workshop: the chosen car turns on the table, its neighbours wait beside it at the same scale. */
export const SHOW = { at: 0, to: 0, side: 1, yaw: CARS.map(() => -0.5), flat: { x: 0, v: 0 } }; // side: 1 = it stands beside the title
/** So many cars one can walk along: all that are free (the one at the end of CARS may not be, yet). A screen shows whatever the phones have. */
export const n8 = () => (G.tv || free(PRIZE) ? CARS.length : CARS.length - 1);
function drawPicker(dt) {
  SHOW.at += (SHOW.to - SHOW.at) * (1 - Math.exp(-9 * dt));
  if (Math.abs(SHOW.to - SHOW.at) < 0.002) SHOW.at = SHOW.to;
  if (SHOW.last !== G.car) {
    if (SHOW.last !== undefined) SHOW.flat.v -= 3; // it comes to a halt, and sits down on its springs
    SHOW.last = G.car;
  }
  swing(SHOW.flat, 0, Math.min(dt, 1 / 30), 300, 9);
  const front = G.at === "home" && !G.tv;
  SHOW.side += ((front ? 1 : 0) - SHOW.side) * (1 - Math.exp(-5 * dt));
  const cars = [];
  const n = n8();
  CARS.forEach((spec, i) => {
    if (i >= n) return;
    const off = ((((i - SHOW.at + n / 2) % n) + n) % n) - n / 2;
    if (Math.abs(off) > (front ? 0.5 : 1.6)) return;
    const on = i === G.car,
      near = clamp(1 - Math.abs(off), 0, 1);
    SHOW.yaw[i] = on
      ? SHOW.yaw[i] - dt * 0.45
      : SHOW.yaw[i] + angDiff(off > 0 ? 0.6 : -0.6, SHOW.yaw[i]) * (1 - Math.exp(-6 * dt));
    cars.push({
      m: models[spec.id],
      x: -off * 5,
      y: 0.15 * clamp(near * 2, 0, 1),
      squash: on ? clamp(SHOW.flat.x * 0.4, -0.08, 0.05) : 0,
      z: -1.6 * (1 - near),
      yaw: SHOW.yaw[i],
      s: SIZE,
      color: spec.color,
      mods: on && G.guest ? G.guest : modsOf(i), // on a TV: as the phone has it
      flag: on ? G.flag : null,
      t: G.t,
      wind: 0.25,
    });
  });
  const aside = SHOW.side * clamp((S.w / S.h) * 0.88, 1.2, 2); // in the middle of what the buttons leave free
  const room = ui.SHOP;
  const own = glowOf(modsOf(G.car), G.t);
  env.land = false;
  room.light(G.t, own);
  R.begin({ pos: [aside, 2.3, 11.5], target: [aside, 0.75, 0], fov: 0.37 }, { ...env, ...room.air });
  room.draw(
    SHOW.yaw[G.car],
    (mirrored) => {
      if (!mirrored) for (const c of cars) blob(c.m, { x: c.x, y: c.y + 0.012, z: c.z, yaw: c.yaw, alpha: 0.85 });
      for (const c of cars) drawCarModel(R, c.m, mirrored ? { ...c, flag: null, far: true } : c);
    },
    own || undefined,
  );
}
/** The workshop, in the menu, the garage and the story. It stands nowhere: the heights of the road that was driven last (R.lift, of a toy track) must not lift it, or the camera. */
function indoors(dt) {
  const { lift } = R;
  R.lift = null;
  if (G.mode === "garage") ui.drawGarage(dt);
  else if (G.mode === "story") ui.drawStory(dt);
  else {
    R.cold = 0;
    R.hole = null;
    drawPicker(dt);
    R.end();
  }
  R.lift = lift;
}
/** cam: who films instead of the driver: the TV that this page is, or the phone for a TV (then the names over the cars are returned) */
export function draw(dt, cam = G.tv) {
  R.time = G.t;
  R.rush = 0;
  // broad daylight, until the place that is drawn says otherwise
  R.day = [1, 1, 1];
  R.head = null;
  R.lampCount = 0;
  R.wet = 0;
  R.dark = null;
  R.eye = { race: 0.36, end: 0.36, garage: 0.24 }[G.mode] ?? 0.12; // from how high one looks at a back window (engine/stickers.js)
  R.tilt = T.high && G.mode !== "menu" ? (G.mode === "fly" ? 0.4 : 1 - 0.8 * (G.cam.view || 0)) : 0; // from the glass one is to see far
  R.focus = 0.36;
  env.land = false;
  if (/^(menu|garage|story)$/.test(G.mode)) return indoors(dt);
  if (G.mode === "podium") {
    drawPodium(dt, cam !== G.tv);
    return;
  }
  env.land = !!land;
  if (G.mode === "fly") {
    const w = land || world;
    R.cold = 0;
    R.hole = null;
    const film = FLY.camera(dt);
    w.light?.(
      { x: film.pos[0], z: film.pos[2], th: 0 },
      T.high ? film.pos[1] : 0,
      T.high ? Math.max(0, Math.min(1, -film.pos[1] / 8)) : 0,
    );
    R.head = null;
    R.begin(film, { ...env, far: T.high ? 5000 : 820 });
    if (R.fx >= 3) {
      R.mirror(true);
      w.drawTall(true);
      R.mirror(false);
    }
    w.draw();
    ROADSIDE.look(FLY.road(), G.t, dt, true);
    ROADSIDE.blobs();
    R.shadows(true);
    w.shadows();
    ROADSIDE.shadows();
    R.shadows(false);
    ROADSIDE.solids();
    const tour = FLY.road();
    const [x, , z] = R.camPos;
    Object.assign(tour.leader, { x, z, s: T.locate(x, z).s });
    tour.t = G.t;
    tour.rank = null;
    SCENERY.look({ ...tour, cars: [tour.leader] }, tour.leader, dt || 0);
    SCENERY.draw();
    ROADSIDE.lights();
    pour(dt);
    R.end();
    return;
  }
  const scene = land || world,
    u = G.acc / G.dt,
    race = G.race,
    mid = (a, o) =>
      a
        ? {
            ...o,
            x: lerp(a.x + off(a, "x"), o.x + off(o, "x"), u),
            z: lerp(a.z + off(a, "z"), o.z + off(o, "z"), u),
            y: a.y === undefined ? o.y : lerp(a.y, o.y, u),
            th: a.th + off(a, "th") + angDiff(o.th + off(o, "th"), a.th + off(a, "th")) * u,
          }
        : o; // moving things are drawn between two steps
  const cars = (G.now = race.cars.map((c, i) => {
      const a = G.prev[i];
      return (G.tv ? (o) => G.tv.soften(o, a, u) : (o) => o)(
        dash(
          {
            ...mid(a, c),
            mv: a.mv + angDiff(c.mv, a.mv) * u,
            i0: i,
            alt: lerp(a.alt, c.alt, u),
            cars: c.cars && c.cars.map((w, n) => mid(a.cars?.[n], w)),
          },
          G.vis[i],
        ),
      );
    })),
    me = cars[cam ? cam.focus() : race.me],
    shots = race.shots.map((h) => mid(G.was.get(h.id), h)),
    hazards = race.hazards.map((h) => (h.kind === "tractor" || h.kind === "wagon" ? mid(G.was.get(h.id), h) : h)),
    minis = race.minis.map((h) => mid(G.was.get(h.id), h)),
    patrols = race.patrols.map((h) => mid(G.was.get(h.id), h));
  const full = F.top * (T.def.fast || 1) + 2;
  G.haste =
    (G.haste || 0) +
    ((me.boost > 0 ? 1 : clamp((me.v - full) / 8, 0, 1)) - (G.haste || 0)) * Math.min(1, (dt || 0.016) * 6);
  R.rush = clamp((me.v - full) / 26, 0, 0.5) + 0.45 * G.haste + (G.vis[race.me].glide ? 0.5 : 0);
  if (cam) R.rush *= 0.4;
  const eye = cam ? cam.camera(dt, cars) : camera(dt, me);
  dark(scene, me);
  R.begin(eye, env);
  stepDamage(dt || 0);
  const P = cars.map((c, i) => pose(c, i, dt)).filter(Boolean);
  if (R.fx >= 3) {
    R.mirror(true);
    scene.drawTall(true);
    for (const p of P) if (p.dist < 60) drawCarModel(R, p.m, { ...p, flag: null, far: true });
    R.mirror(false);
  }
  scene.draw();
  R.draw(skid, { mat: MAT.shade, tex: world.tex.round, alpha: 0.6, both: true });
  ROADSIDE.look(race, race.t - G.dt + G.acc, dt);
  SCENERY.look(race, me, dt || 0);
  ROADSIDE.blobs();
  for (const p of P)
    if (!(p.c.air > 0) || p.y < 12)
      blob(p.m, {
        x: p.x,
        y: T.high && !(p.c.air > 0) ? p.y + 0.045 : 0.075 * !!p.stand + p.stand + 0.045,
        z: p.z,
        yaw: p.yaw,
        pitch: p.c.air > 0 ? 0 : p.tilt,
        alpha: clamp(0.8 - p.y * 0.5, 0.12, 0.8),
      });
  R.shadows(true);
  for (const p of P)
    if (p.dist < 120 && Math.abs(p.tilt) < 0.12)
      R.draw(p.m.far, { ...p, mat: MAT.cast, ground: p.stand ? p.stand + 0.08 : 0, alpha: 0.6, both: true });
  pieceShadows();
  scene.shadows();
  THINGS.shadows(race, hazards);
  FXS.shadows(cars, hazards);
  SCENERY.shadows();
  ROADSIDE.shadows();
  R.shadows(false);
  SCENERY.draw();
  if (T.high) {
    land.drawGlass();
    toyLights(race, me);
  }
  THINGS.lying(race, hazards);
  drawPieces();
  for (const p of P) drawCarModel(R, p.m, p);
  FXS.solids(cars, hazards, minis);
  ROADSIDE.solids();
  THINGS.moving({ ...race, patrols }, shots);
  DUELS.solids(cars, me);
  if (G.solo) {
    const g = ghostAt(me.t),
      spec = CARS[G.ghost.car],
      m = models[spec.id];
    R.draw(m.body, {
      x: g.x,
      z: g.z,
      yaw: g.th,
      s: SIZE,
      alpha: clamp(Math.hypot(g.x - me.x, g.z - me.z) / 14, 0.12, 0.45),
      paint: m.paint,
      tint: rgb(spec.color),
    });
  }
  const dim = clamp(R.day[1], 0.12, 1); // smoke and dust are lit by the same sky as everything else
  for (const p of G.parts) {
    p.t -= dt;
    p.x += p.vx * dt;
    p.y = Math.max(0.05, p.y + p.vy * dt);
    p.z += p.vz * dt;
    if (p.fall) p.vy -= p.fall * dt;
    const k = 1 - p.t / p.life;
    if (p.t > 0 && R.sees(p.x, p.z))
      (p.glow ? glow : sprite)(
        p.x,
        p.y,
        p.z,
        p.fall ? p.s : p.s * (0.45 + k * 1.4),
        p.glow || dim === 1 ? p.tint : p.tint.map((v) => v * dim),
        p.glow ? clamp((1 - k) * 2, 0, 1) : clamp((1 - k) * 1.2, 0, 0.55) * (p.thin || 1),
        p.fall && p.glow ? 4.5 : 1,
        p.roll,
      );
  }
  G.parts = G.parts.filter((p) => p.t > 0);
  for (const p of P) aura(p);
  FXS.lights(cars, hazards, race.waves);
  FXS.limits(me);
  if (!cam && R.fx > 1 && G.mode === "race") air(me);
  ROADSIDE.lights();
  if (!T.high && scene.light) scene.halos(glow);
  pour(dt, cam !== G.tv);
  R.end();
  if (cam !== G.tv) return labels(P);
  tags(P, dt);
}
/** Names over the cars near you; a car that was just hurt says by what. */
const TAGS = CARS.map(() => {
  const d = document.createElement("div");
  $("tags").append(d);
  return d;
});
const labels = (P) =>
  P.flatMap((p) => {
    const v = G.vis[p.i],
      at = p.dist < (v.tag ? 170 : 42) && p.dist > 5 && R.project(p.x, p.y + p.m.high * SIZE + 0.35, p.z);
    return !at || at[0] < 0.03 || at[0] > 0.97 || at[1] < 0.06 || at[1] > 0.95
      ? []
      : [
          [
            v.tag ? `${v.tag.text} · ${nameOf(p.c)}` : nameOf(p.c),
            at,
            v.tag ? 18 : 16 * clamp(16 / p.dist, 0.7, 1),
            v.tag ? 1 : clamp((42 - p.dist) / 14, 0, 0.85),
            !!v.tag,
          ],
        ];
  });
function tags(P, dt) {
  TAGS.forEach((el, i) => {
    const v = G.vis[i],
      p = P.find((q) => q.i === i),
      hurt = v?.tag;
    if (hurt && (hurt.t -= dt) <= 0) v.tag = null;
    const at =
      p &&
      (G.tv || i !== G.race.me) &&
      p.dist < (v.tag ? 170 : 42) &&
      p.dist > 5 &&
      R.project(p.x, p.y + p.m.high * SIZE + 0.35, p.z);
    if (!at || at[0] < 0.03 || at[0] > 0.97 || at[1] < 0.03 || at[1] > 0.95) {
      el.style.display = "none";
      return;
    }
    const text = v.tag ? `${v.tag.text} · ${nameOf(p.c)}` : nameOf(p.c);
    if (el.textContent !== text) el.textContent = text;
    el.className = v.tag ? (v.tag.good ? "mine" : "hurt") : "";
    el.style.display = "block";
    el.style.opacity = v.tag ? 1 : clamp((42 - p.dist) / 14, 0, 0.85);
    el.style.transform = `translate(${(at[0] * S.w).toFixed(1)}px,${(at[1] * S.h).toFixed(1)}px) translate(-50%,-100%) scale(${v.tag ? 1 : clamp(16 / p.dist, 0.65, 1).toFixed(2)})`;
  });
}
