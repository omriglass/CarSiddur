// What ordinary traffic and roadworks look like. The rules, and who is where, are in traffic.js; bodies of cars are those of the fleet in other colours, without names.
import { MB, MAT, rgb } from "../engine/gl.js";
import { LOOKS, VANS, placeVehicle, roundAt } from "../race/traffic.js";
import { drawCarModel } from "../engine/carkit.js";
import { drawTractor } from "../world/tractor.js";
const UP = [0, 1, 0],
  WHITE = rgb(0xe9e8e3),
  RED = rgb(0xc0271c),
  DARK = rgb(0x1b1d20),
  ORANGE = rgb(0xe8641a),
  YELLOW = rgb(0xe9b01e);

function busMesh() {
  const m = new MB(),
    L = 5.3,
    w = 1.17,
    green = rgb(0x2f8f5b),
    glass = rgb(0x20282e),
    grey = rgb(0x9aa1a5);
  m.box(0, 0.42, 0, w, 0.75, L, green);
  m.box(0, 1.17, 0, w, 0.18, L, WHITE);
  m.box(0, 1.35, 0, w - 0.03, 1.02, L - 0.04, glass, w - 0.1, L - 0.14);
  m.box(0, 2.37, 0, w - 0.06, 0.34, L - 0.08, WHITE, w - 0.16, L - 0.22);
  m.box(0, 2.71, -1.6, 0.75, 0.2, 1.4, grey, 0.68, 1.3); // body, belt, windows, roof, air conditioner
  for (const e of [-1, 1]) {
    for (let z = -4.5; z < 4.6; z += 1.5) m.box(e * (w - 0.045), 1.35, z, 0.02, 1.02, 0.07, WHITE, 0.02, 0.07, 0);
    for (const z of [-3.1, 3.05]) {
      m.cyl(e * (w - 0.12), 0.5, z, 0.62, 0.3, DARK, "x", 0.62, 18);
      m.cyl(e * (w - 0.1), 0.48, z, 0.48, 0.32, rgb(0x111214), "x", 0.48, 18);
      m.cyl(e * (w - 0.08), 0.48, z, 0.25, 0.3, grey, "x", 0.25, 10);
    }
    m.box(e * 0.85, 0.62, L, 0.2, 0.2, 0.04, rgb(0xfff3d0));
    m.box(e * 0.95, 0.7, -L, 0.12, 0.42, 0.04, RED);
    m.box(e * (w + 0.16), 1.75, L - 0.1, 0.1, 0.42, 0.06, DARK);
  }
  m.box(-w - 0.005, 0.5, 4.35, 0.02, 1.8, 0.5, glass);
  m.box(-w - 0.005, 0.5, 0.2, 0.02, 1.8, 0.6, glass);
  m.box(0, 2.1, L - 0.01, 0.85, 0.26, 0.06, DARK);
  m.box(0, 2.16, L + 0.045, 0.6, 0.13, 0.02, YELLOW);
  m.box(0, 0.42, L - 0.02, w - 0.1, 0.16, 0.07, DARK);
  m.box(0, 0.42, -L + 0.02, w - 0.1, 0.16, 0.07, DARK);
  return m; // doors on the right, sign, bumpers
}
const coneMesh = () => {
  const m = new MB();
  m.box(0, 0, 0, 0.22, 0.05, 0.22, DARK);
  m.cyl(0, 0.22, 0, 0.16, 0.34, ORANGE, "y", 0.11, 10);
  m.cyl(0, 0.46, 0, 0.11, 0.14, WHITE, "y", 0.085, 10);
  m.cyl(0, 0.63, 0, 0.085, 0.2, ORANGE, "y", 0.05, 10);
  return m;
};
function diggerMesh() {
  const m = new MB(),
    y = YELLOW,
    k = DARK;
  for (const e of [-1, 1]) {
    m.box(e * 0.95, 0, 0, 0.26, 0.72, 1.7, k, 0.26, 1.35);
    for (const z of [-1, -0.35, 0.35, 1]) m.cyl(e * 1.2, 0.36, z, 0.24, 0.06, rgb(0x6d7276), "x", 0.24, 10);
  }
  m.box(0, 0.72, -0.1, 1.15, 0.22, 1.2, k);
  m.box(0.2, 0.94, -0.75, 0.95, 0.95, 0.95, y, 0.9, 0.85);
  m.box(-0.62, 0.94, 0.5, 0.48, 1.5, 0.7, rgb(0x26313a), 0.42, 0.6);
  m.box(-0.62, 2.44, 0.5, 0.5, 0.08, 0.72, y);
  const arm = (a, b, t) => {
    const d = [b[0] - a[0], b[1] - a[1]],
      l = Math.hypot(...d),
      n = [(-d[1] / l) * t, (d[0] / l) * t],
      P = (p, s, x) => [x, p[1] + n[1] * s, p[0] + n[0] * s];
    for (const x of [0.2, 0.46]) {
      const s = x < 0.3 ? -1 : 1;
      m.quad(P(a, -1, x), P(b, -1, x), P(b, 1, x), P(a, 1, x), y, null, [s, 0, 0]);
    }
    for (const s of [-1, 1])
      m.quad(P(a, s, 0.2), P(b, s, 0.2), P(b, s, 0.46), P(a, s, 0.46), y, null, [0, n[1] * s, n[0] * s]);
  };
  arm([0.8, 1.3], [2.5, 3.5], 0.2);
  arm([2.4, 3.55], [4.3, 1.9], 0.15);
  m.box(0.33, 1.25, 4.35, 0.42, 0.75, 0.35, rgb(0x55595c), 0.42, 0.2, -0.1);
  return m;
}
/** The roadworks of one race, in the world's own places: torn asphalt, barriers across the lane and along it, a digger at work, signs. */
function worksMesh(T, w) {
  const m = new MB(),
    half = T.def.half,
    e = w.side,
    at = (s, d, y = 0) => {
      const q = T.on(s, d);
      return [q.x, y, q.z];
    },
    flat = (s0, s1, d0, d1, c, y) => {
      for (let s = s0; s < s1 - 0.01; s += 2) {
        const t = Math.min(s1, s + 2);
        m.quad(at(s, d0, y), at(t, d0, y), at(t, d1, y), at(s, d1, y), c, null, UP);
      }
    };
  flat(w.a + 2.5, w.b - 2.5, e * 0.95, e * (half - 0.4), [0.2, 0.18, 0.16], 0.05);
  flat(w.a + 6, w.b - 8, e * 1.7, e * (half - 1), [0.36, 0.27, 0.18], 0.062);
  flat(w.a + 14, w.a + 30, e * 2.6, e * (half - 1.8), [0.15, 0.11, 0.08], 0.07); // milled asphalt, earth, the trench
  const barrier = (s, d, along, red) => {
    const q = T.on(s, d),
      th = q.th + (along ? Math.PI / 2 : 0),
      c = [Math.cos(th), -Math.sin(th)],
      f = [Math.sin(th), Math.cos(th)],
      Q = (u, y, t) => [q.x + c[0] * u + f[0] * t, y, q.z + c[1] * u + f[1] * t],
      S = [
        [0.3, 0],
        [0.3, 0.16],
        [0.16, 0.42],
        [0.11, 0.95],
      ],
      col = red ? [0.72, 0.1, 0.07] : [0.86, 0.85, 0.82];
    for (const g of [1, -1]) {
      for (let k = 0; k < 3; k++)
        m.quad(
          Q(-0.73, S[k][1], S[k][0] * g),
          Q(0.73, S[k][1], S[k][0] * g),
          Q(0.73, S[k + 1][1], S[k + 1][0] * g),
          Q(-0.73, S[k + 1][1], S[k + 1][0] * g),
          col,
          null,
          [f[0] * g, 0.3, f[1] * g],
        );
      m.quad(Q(0.73 * g, 0, -0.3), Q(0.73 * g, 0, 0.3), Q(0.73 * g, 0.95, 0.11), Q(0.73 * g, 0.95, -0.11), col, null, [
        c[0] * g,
        0,
        c[1] * g,
      ]);
    }
    m.quad(Q(-0.73, 0.95, -0.11), Q(0.73, 0.95, -0.11), Q(0.73, 0.95, 0.11), Q(-0.73, 0.95, 0.11), col, null, UP);
  };
  let n = 0;
  for (let d = 1.1; d < half + 3; d += 1.5) barrier(w.a, e * d, false, n++ % 2);
  for (let s = w.a + 1; s < w.b; s += 1.5) barrier(s, w.edge + e * 0.35, true, n++ % 2);
  const heap = (s, d, r, h, c) => {
    const [x, , z] = at(s, d);
    for (let i = 0; i < 12; i++) {
      const p = (j, f, y) => {
        const a = (j / 12) * 6.28319,
          g = r * f * (0.85 + 0.25 * Math.sin(j * 7.3 + s));
        return [x + Math.cos(a) * g, y, z + Math.sin(a) * g];
      };
      m.quad(
        p(i, 1, 0),
        p(i + 1, 1, 0),
        p((i + 1) % 12, 0.5, h * 0.7),
        p(i, 0.5, h * 0.7),
        c.map((v) => v * (0.9 + (i % 3) * 0.08)),
        [x, 0, z],
      );
      m.tri(p(i, 0.5, h * 0.7), p((i + 1) % 12, 0.5, h * 0.7), [x, h, z], c, [x, 0, z]);
    }
  };
  heap(w.a + 9, e * (half + 1.6), 2, 1.5, [0.42, 0.31, 0.2]);
  heap(w.b - 6, e * (half - 0.6), 1.8, 1.2, [0.55, 0.52, 0.48]);
  const board = (s, d, arrow) => {
    const q = T.on(s, d),
      c = [Math.cos(q.th), -Math.sin(q.th)],
      f = [Math.sin(q.th), Math.cos(q.th)],
      Q = (u, y, t = 0) => [q.x + c[0] * u + f[0] * t, y, q.z + c[1] * u + f[1] * t],
      back = [-f[0], 0, -f[1]];
    for (const u of [-0.5, 0.5]) m.box(...Q(u, 0), 0.05, 1.2, 0.05, rgb(0x777c80));
    if (arrow) {
      m.box(q.x, 1.1, q.z, 0.12, 1.5, 0.12, DARK);
      m.quad(Q(-1.1, 1.1, -0.14), Q(1.1, 1.1, -0.14), Q(1.1, 2.5, -0.14), Q(-1.1, 2.5, -0.14), DARK, null, back);
    } else {
      const A = (k, t) => [Q(-0.85 * k, 1.75 - 0.5 * k, t), Q(0.85 * k, 1.75 - 0.5 * k, t), Q(0, 1.75 + 1 * k, t)];
      m.tri(...A(1, -0.1), RED, null, back);
      m.tri(...A(0.74, -0.12), YELLOW, null, back);
      m.tri(...A(1, -0.06), rgb(0x777c80), null, f.length && [f[0], 0, f[1]]);
      m.quad(Q(-0.07, 1.62, -0.14), Q(0.07, 1.62, -0.14), Q(0.09, 2.1, -0.14), Q(-0.09, 2.1, -0.14), DARK, null, back);
      m.quad(
        Q(-0.07, 1.44, -0.14),
        Q(0.07, 1.44, -0.14),
        Q(0.07, 1.55, -0.14),
        Q(-0.07, 1.55, -0.14),
        DARK,
        null,
        back,
      );
    }
  };
  board(w.taper - 38, e * (half + 1.5));
  board(w.taper - 14, e * (half + 1.5));
  board(w.a + 1.2, e * (half / 2 + 0.6), true);
  return m;
}
export function makeTraffic({ R, M, T, G, models, glow, flat, blob, size }) {
  const up = (m) => R.upload(m),
    bus = up(busMesh()),
    cone = up(coneMesh()),
    digger = up(diggerMesh()),
    V = { now: [] };
  let works = null,
    key = null,
    cones = [];
  const look = (v) => (v.kind === "car" ? LOOKS[v.look % LOOKS.length] : ["combo", VANS[v.look % VANS.length]]),
    model = Object.fromEntries([...CARS_BY(models)]);
  function* CARS_BY(m) {
    for (const q of Object.values(m)) yield [q.spec.id, q];
  }
  /** Once for each picture, before anything is drawn: who can be seen. */
  V.look = (race, clock, dt, loop = false) => {
    V.race = race; /* loop: nobody is racing, so every vehicle drives its stretch again and again */
    if (key !== (race.cones || race.seed + race.T?.name)) {
      key = race.cones || race.seed + race.T?.name;
      if (works) R.free(works);
      works = race.works ? up(worksMesh(T, race.works)) : null;
      cones = [];
      for (const q of race.cones || []) cones.push({ ...T.on(q.s, q.d), y: 0 }); // the driving school
      const w = race.works;
      if (w)
        for (let s = w.taper; s < w.a - 0.5; s += 3) {
          const u = (s - w.taper) / (w.a - w.taper),
            q = T.on(s, w.side * (T.def.half + 1) * (1 - u) + (w.edge + w.side * 0.3) * u);
          cones.push({ x: q.x, z: q.z, y: 0, s });
        }
    }
    V.now = [];
    for (const v of race.traffic || []) {
      const t = loop ? v.t0 + ((clock + (v.look % 97)) % (Math.abs(v.b - v.a) / v.v + v.v / 4 + 3)) : clock,
        o = placeVehicle(T, v, t);
      if (loop && o.gone) continue;
      if (!R.sees(o.x, o.z, 8)) continue;
      const far = Math.hypot(o.x - R.camPos[0], o.z - R.camPos[2]);
      if (far > 480 || far < 3) continue;
      V.now.push({ ...o, v, far });
    }
    for (const v of race.rounds || []) {
      const o = roundAt(v, clock); // somebody who keeps going round a roundabout
      const far = Math.hypot(o.x - R.camPos[0], o.z - R.camPos[2]);
      if (far > 300 || !R.sees(o.x, o.z, 8)) continue;
      const size = { kind: "car", look: v.look, len: 4.1, wide: 1.7, dir: 1 };
      V.now.push({ ...o, s: clock * v.v, lamp: v.g.turn < 0 ? 1 : -1, v: size, far });
    }
    for (const c of cones) {
      if (!c.v)
        for (const q of race.cars)
          if (
            Math.abs(q.x - c.x) < 1.2 &&
            Math.abs(q.z - c.z) < 1.2 &&
            Math.hypot(q.x - c.x, q.z - c.z) < 1.15 &&
            !q.inside &&
            !(q.alt > 0.6)
          ) {
            c.v = [
              Math.sin(q.mv) * q.v * 0.7 + (Math.random() - 0.5) * 5,
              3 + Math.random() * 3,
              Math.cos(q.mv) * q.v * 0.7 + (Math.random() - 0.5) * 5,
            ];
            c.spin = 0;
            V.knocked?.(c);
            break;
          }
      if (c.v && !c.still) {
        c.v[1] -= 16 * dt;
        c.x += c.v[0] * dt;
        c.z += c.v[2] * dt;
        c.y += c.v[1] * dt;
        c.spin += dt * 9;
        if (c.y < 0.12) {
          c.y = 0.12;
          c.v = [c.v[0] * 0.55, -c.v[1] * 0.35, c.v[2] * 0.55];
          if (Math.hypot(c.v[0], c.v[2]) < 1) {
            c.still = true;
            c.spin = Math.PI / 2;
          }
        }
      }
    }
  };
  const part = (o, l) => ({ x: o.x + Math.sin(o.th) * l, z: o.z + Math.cos(o.th) * l, yaw: o.th });
  /** The buses that can be seen now. */
  V.buses = () => V.now.filter((q) => q.v.kind === "bus");
  V.shadows = () => {
    const o = { mat: MAT.cast, alpha: 0.62, both: true };
    for (const q of V.now)
      if (q.far < 150) {
        if (q.v.kind === "bus") R.draw(bus, { ...part(q, 0), ...o });
        else if (q.v.kind === "tractor") {
          drawTractor(R, M.tractor, { ...part(q, 1.95), ...o });
          R.draw(M.tractor.wagon, { ...part(q, -2.65), ...o });
        } else R.draw(model[look(q.v)[0]].far, { ...part(q, 0), s: size, ...o });
      }
    if (works) {
      R.draw(works, o);
      const w = V.race.works,
        d = T.on(w.a + 20, w.side * (T.def.half - 1.6));
      R.draw(digger, { x: d.x, z: d.z, yaw: d.th + 0.5 * w.side, ...o });
    }
  };
  V.blobs = () => {
    for (const q of V.now)
      if (q.far < 220 && (q.v.kind === "car" || q.v.kind === "van"))
        blob(model[look(q.v)[0]], { x: q.x, z: q.z, yaw: q.th });
  };
  V.solids = () => {
    for (const q of V.now) {
      const t = q.s * 3;
      if (q.v.kind === "bus") R.draw(bus, { ...part(q, 0), gloss: 0.5 });
      else if (q.v.kind === "tractor") {
        drawTractor(R, M.tractor, part(q, 1.95), q.v.look, q.s * q.v.dir);
        R.draw(M.tractor.wagon, { ...part(q, -2.65), tex: flat.surf, mat: MAT.built, gloss: 0.2 });
      } else {
        const [id, color] = look(q.v);
        drawCarModel(R, model[id], { ...part(q, 0), s: size, color, far: q.far > 30, spin: t, plain: true });
      }
    }
    if (works) {
      const w = V.race.works,
        mid = T.on(w.a + 10);
      if (Math.hypot(mid.x - R.camPos[0], mid.z - R.camPos[2]) < 420) {
        R.draw(works, { gloss: 0.1 });
        const d = T.on(w.a + 20, w.side * (T.def.half - 1.6));
        R.draw(digger, { x: d.x, z: d.z, yaw: d.th + 0.5 * w.side, gloss: 0.4 });
      }
    }
    for (const c of cones)
      if (R.sees(c.x, c.z) && Math.hypot(c.x - R.camPos[0], c.z - R.camPos[2]) < 420)
        R.draw(cone, { x: c.x, y: c.y, z: c.z, pitch: c.spin || 0, gloss: 0.2, s: V.race.cones ? 1.9 : 1.15 });
  };
  V.lights = () => {
    for (const q of V.now) {
      if (q.far > 320) continue;
      const L = q.v.len / 2,
        w = q.v.wide / 2,
        S = Math.sin(q.th),
        C = Math.cos(q.th),
        at = (x, y, z) => [q.x + x * C + z * S, y, q.z - x * S + z * C],
        toMe = (R.camPos[0] - q.x) * S + (R.camPos[2] - q.z) * C > 0,
        y = q.v.kind === "bus" ? 0.75 : 0.7,
        big = 0.5 + Math.min(0.9, q.far / 160);
      if (toMe) {
        if (q.v.kind !== "tractor")
          for (const e of [-1, 1]) glow(...at(e * w * 0.74, y, L), big, [1, 0.94, 0.82], 0.75);
      } else for (const e of [-1, 1]) glow(...at(e * w * 0.8, y + 0.1, -L - 0.03), 0.3, [1, 0.1, 0.05], 0.7);
      if (q.lamp && Math.sin(G.t * 11) > 0)
        for (const z of [L, -L]) glow(...at(q.lamp * -w * 0.95, y + 0.1, z), 0.45, [1, 0.55, 0.08], 0.95);
      if (q.v.kind === "tractor" && Math.sin(G.t * 8) > 0) glow(...at(0, 2.8, 1.2), 0.5, [1, 0.6, 0.1], 0.9);
    }
    if (works) {
      const w = V.race.works,
        b = T.on(w.a + 1.02, w.side * (T.def.half / 2 + 0.6)),
        c = Math.cos(b.th),
        s = Math.sin(b.th);
      if (Math.hypot(b.x - R.camPos[0], b.z - R.camPos[2]) < 300) {
        const run = Math.floor(G.t * 5) % 4;
        for (let k = 0; k < 4; k++)
          if (k <= run)
            for (const [u, y] of [
              [0, 0],
              [-0.22, 0.28],
              [-0.22, -0.28],
            ]) {
              const x = ((k - 1.5) * 0.48 + u) * w.side;
              glow(b.x + x * c, 1.8 + y, b.z - x * s, 0.17, [1, 0.62, 0.1], 1);
            }
        for (let k = 0; k < cones.length; k += 2)
          if (!cones[k].v && Math.sin(G.t * 7 - k * 0.8) > 0.2)
            glow(cones[k].x, 1, cones[k].z, 0.3, [1, 0.6, 0.1], 0.9);
      }
    }
  };
  return V;
}
