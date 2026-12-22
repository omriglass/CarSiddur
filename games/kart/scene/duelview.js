// What the items for good drivers look like: bats and ball, the salted fish, drums, the hitch-hiker, the rope, the ring of a shared ride,
// and the ring that is aimed. The rules are in race/duels.js.
import { MAT } from "../engine/gl.js";
import { ahead, RULES } from "../race/rules.js";
import { sweet } from "../race/duels.js";
import { highY } from "../race/actions.js";

const SIN = Math.sin;
const COS = Math.cos;
const TAU = Math.PI * 2;
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const GOLD = [1, 0.75, 0.25];
const MINT = [0.3, 1, 0.75];

export function makeDuelView({ R, M, T, G, F, glow, stage, rod, sound, nextRing }) {
  const near = (o, r = 200) => R.sees(o.x, o.z, 8) && Math.hypot(o.x - R.camPos[0], o.z - R.camPos[2]) < r;
  const ring = (o, s, tint, alpha = 1, y = 0.08) =>
    R.draw(M.ring, { x: o.x, y, z: o.z, s, tint, alpha, mat: MAT.glow, add: true, both: true });
  const wall = (o, s, h, tint, alpha) =>
    R.draw(M.wallRing, {
      x: o.x,
      y: 0.05,
      z: o.z,
      sx: s,
      sz: s,
      sy: h,
      tint,
      alpha,
      mat: MAT.glow,
      add: true,
      both: true,
    });
  const roof = (c) => ({ x: c.x, y: 1.9 + highY(c, F), z: c.z });
  const thing = (name, o) => R.draw(stage(name), { gloss: 0.1, both: true, ...o });

  function matkot(cars, me) {
    for (const m of G.race.rallies) {
      const [a, b] = [cars[m.from], cars[m.to]];
      if (!near(a, 260) && !near(b, 260)) continue;
      const u = clamp(1 - (m.t - G.acc) / m.T, 0, 1);
      const [p, q] = [roof(a), roof(b)];
      const ball = {
        x: p.x + (q.x - p.x) * u,
        y: p.y + (q.y - p.y) * u + 9 * u * (1 - u) + 0.5,
        z: p.z + (q.z - p.z) * u,
      };
      R.draw(M.ball, { ...ball, s: 0.3, tint: [0.05, 0.05, 0.06], gloss: 0.6 });
      glow(ball.x, ball.y, ball.z, 1.1 + m.n * 0.12, [1, 0.5 - m.n * 0.05, 0.2], 0.55);
      for (const [c, hit] of [
        [a, 1 - clamp(u * 4, 0, 1)],
        [b, clamp((u - 0.8) * 5, 0, 1)],
      ])
        thing("bat", { ...roof(c), yaw: c.th + 1.2 - hit * 2.4, roll: -0.7 + hit * 1.2, s: 1.7 });
      // for whoever has to hit it: a ring that closes round the car, green when it is time to jump
      if (b !== me) continue;
      const left = Math.max(0, m.t);
      const now = left < 0.32;
      ring(b, 2.3 + left * 7, now ? MINT : [1, 0.7, 0.3], 1);
      ring(b, 2.3, now ? MINT : [1, 1, 1], now ? 1 : 0.35);
    }
  }

  const heard = {};
  /** It hangs over the road ahead of whoever is looked at, wherever he is: nobody can say he has not seen it. */
  function fish(me) {
    const K = RULES.fish;
    for (const h of G.race.fishes) {
      const count = h.t < K.chant ? Math.floor((h.t / K.chant) * 4) : 4;
      if (heard.id !== h.id || heard.count !== count) {
        Object.assign(heard, { id: h.id, count });
        if (count < 4) sound("chant", count);
        else sound("stare");
      }
      const up = clamp(h.t / 0.45, 0, 1) * clamp((K.chant + K.look - h.t) / 0.25, 0, 1);
      const p = T.on(me.s + 30, 0);
      const turned = clamp((h.t - K.chant + 0.02) / 0.14, 0, 1); // it turns round in no time
      const beat = Math.abs(SIN((h.t / (K.chant / 4)) * Math.PI));
      const looks = turned >= 1;
      const o = {
        x: p.x,
        z: p.z,
        y: -7 + up * 14 + (looks ? 0 : beat * 0.45),
        yaw: p.th + Math.PI * turned,
        roll: looks ? SIN(h.t * 30) * 0.03 : SIN(h.t * 6) * 0.08,
        s: 1.5 + (looks ? 0.15 : 0),
      };
      thing("fish", { ...o, gloss: 0.9 });
      if (!looks) continue;
      const c = COS(p.th);
      const s = SIN(p.th);
      for (const e of [-1, 1])
        for (let k = 0; k < 10; k++) {
          // the beam of a very strict look
          const u = k / 9;
          const [x, z] = [
            p.x + c * e * (0.7 + u * 2) - s * (1.3 + u * 20),
            p.z - s * e * (0.7 + u * 2) - c * (1.3 + u * 20),
          ];
          glow(x, 9.6 - u * 8.6, z, 0.4 + u * 1.1, [1, 0.25, 0.15], 0.26);
        }
    }
  }

  function drums() {
    const t = G.t;
    for (const h of G.race.drums)
      for (const p of h.pads) {
        if (!near(p, 170)) continue;
        if (p.gone) p.hit ??= t;
        const a = p.gone ? t - p.hit : 0;
        if (a > 0.6) continue;
        const beat = Math.max(0, SIN((t / RULES.drums.beat) * TAU - p.n * 1.2));
        thing("darbuka", {
          x: p.x,
          z: p.z,
          y: a * 1.5,
          yaw: t + p.n,
          pitch: a * 3,
          s: (1 + beat * 0.12) * Math.max(0.05, 1 - a / 0.5),
          gloss: 0.4,
        });
        if (p.gone) ring(p, 1.5 + a * 9, GOLD, 1 - a / 0.6);
        else {
          ring(p, 1.6 + beat * 0.5, GOLD, 0.5 + 0.5 * beat);
          glow(p.x, 1.3, p.z, 1.6, GOLD, 0.16 + 0.25 * beat);
        }
      }
  }

  /** An arrow of light over a place at the kerb, and a strip on the road where one has to drive. */
  function mark(o, tint) {
    const t = G.t;
    const q = T.on(o.s, o.side * (T.def.half - 1));
    for (let k = 0; k < 5; k++) glow(o.x, 3.4 + k * 0.32 + 0.25 * SIN(t * 5), o.z, 0.2 + k * 0.1, tint, 0.8);
    R.draw(M.shadow, {
      x: q.x,
      z: q.z,
      y: 0.06,
      yaw: q.th,
      sx: 1.2,
      sz: 3.2,
      both: true,
      mat: MAT.glow,
      add: true,
      tint,
      alpha: 0.35 + 0.2 * SIN(t * 7),
    });
  }
  function tremps(cars, me) {
    const t = G.t;
    for (const h of G.race.tremps) {
      const look = h.look % 3;
      if (h.rider < 0) {
        if (near(h.at, 230)) {
          const side = h.at.th + (h.at.side * Math.PI) / 2;
          thing("hiker" + look, {
            x: h.at.x,
            z: h.at.z,
            yaw: side + h.at.side * 0.7,
            y: Math.abs(SIN(t * 5)) * 0.12,
            s: 1.1,
          });
          mark(h.at, GOLD);
        }
        continue;
      }
      const c = cars[h.rider];
      if (near(c)) {
        // head and arms through the roof
        const y = highY(c, F) + 0.55 + 0.05 * SIN(t * 11);
        thing("rider" + look, { x: c.x, z: c.z, y, yaw: c.th + SIN(t * 2) * 0.5, roll: -(c.st || 0) * 0.25, s: 0.95 });
      }
      if (near(h.to, 260)) {
        thing("goal", { x: h.to.x, z: h.to.z, yaw: h.to.th + Math.PI, s: 1.15 });
        mark(h.to, c === me ? MINT : [0.5, 0.5, 0.5]);
      }
    }
  }

  function ropes(cars) {
    for (const h of G.race.hooks) {
      const c = cars[h.by];
      if (!near(h, 200)) continue;
      rod({ x: c.x, y: 0.7, z: c.z }, { x: h.x, y: 0.8, z: h.z }, 0.05, [0.95, 0.75, 0.2]);
      R.draw(M.ball, { x: h.x, y: 0.8, z: h.z, s: 0.24, tint: [0.7, 0.72, 0.75], gloss: 1 });
      glow(h.x, 0.8, h.z, 0.8, GOLD, 0.6);
    }
    for (const c of cars) {
      if (!c.rope || !near(c)) continue;
      const o = cars[c.rope.k];
      const now = sweet(c);
      const [la, lb] = [c.spec.size[0] / 2, o.spec.size[0] / 2];
      const a = { x: c.x + SIN(c.th) * la, y: 0.6 + highY(c, F), z: c.z + COS(c.th) * la };
      const b = { x: o.x - SIN(o.th) * lb, y: 0.6 + highY(o, F), z: o.z - COS(o.th) * lb };
      rod(a, b, now ? 0.08 : 0.05, now ? [1.6, 1.2, 0.4] : [0.8, 0.6, 0.2]);
      for (let k = 0; k < 9; k++) {
        const u = (k / 9 + G.t * 1.5) % 1;
        glow(
          a.x + (b.x - a.x) * u,
          0.65,
          a.z + (b.z - a.z) * u,
          now ? 0.5 : 0.2,
          now ? GOLD : [0.9, 0.7, 0.4],
          now ? 0.9 : 0.4,
        );
      }
    }
  }

  /** A shared ride: a green car-pool lane under both cars, and their passengers who hop from one roof to the other, one more for every
   * third of the way. No line and no ring: those belong to the rope and to the car swap. */
  function pools(cars) {
    const t = G.t;
    for (const c of cars) {
      if (!c.pool) continue;
      const o = cars[c.pool.k];
      if (!near(c, 220) && !near(o, 220)) continue;
      const close = Math.hypot(c.x - o.x, c.z - o.z) < RULES.pool.near;
      const tint = close ? [0.1, 0.95, 0.35] : [0.9, 0.35, 0.1];
      for (const q of [c, o]) {
        const flat = { y: 0.055, yaw: T.on(q.s).th, mat: MAT.glow, add: true, both: true, tint };
        for (let k = -2; k <= 2; k++) {
          const p = T.on(q.s + k * 4.2, q.d);
          thing("diamond", { ...flat, x: p.x, z: p.z, alpha: (close ? 0.95 : 0.5) * (1 - Math.abs(k) * 0.28) });
        }
      }
      const [a, b] = [roof(c), roof(o)];
      const n = close ? 1 + Math.floor(c.pool.fill * 2.99) : 1;
      for (let k = 0; k < n; k++) {
        const u = (t * 0.85 + k / n) % 2;
        const go = close ? (u < 1 ? u : 2 - u) : 0;
        const hop = close ? Math.sin(go * Math.PI) * 2.4 : Math.abs(SIN(t * 7)) * 0.2;
        const at = { x: a.x + (b.x - a.x) * go, y: a.y - 0.35 + (b.y - a.y) * go + hop, z: a.z + (b.z - a.z) * go };
        thing("rider" + k, {
          ...at,
          yaw: Math.atan2(b.x - a.x, b.z - a.z) + (u < 1 ? 0 : Math.PI),
          pitch: close ? go * TAU : 0,
          s: 0.85,
        });
      }
    }
  }

  /** The way through a roundabout, as arrows of light on the road that run ahead. */
  function wayRound(me) {
    const g = nextRing(me, 2.2);
    if (!g || me.done || me.alt > 2) return;
    for (let s = g.a - 14; s < g.b + 16; s += 4.5) {
      const q = ahead(T, me.s, s);
      if (q < 3 || q > 75) continue;
      const p = T.on(s, 0);
      const run = Math.max(0, SIN(G.t * 7 - s * 0.35));
      const tint = [0.95 + run * 0.6, 0.62 + run * 0.4, 0.04];
      thing("chevron", {
        x: p.x,
        y: 0.09,
        z: p.z,
        yaw: p.th,
        tint,
        alpha: 0.95 * clamp((q - 3) / 6, 0, 1),
        s: 1.25,
        gloss: 0,
      });
    }
  }

  /** The ring that runs up the road until its owner stops it. */
  function aims(cars, me) {
    for (const c of cars) {
      if (!c.aim) continue;
      const p = T.on(c.s + c.aim.m, clamp(c.d, -T.def.half, T.def.half) * (c.aim.kind === "vortex" ? 1 : 0.5));
      if (!near(p, 260)) continue;
      const tint = c.aim.kind === "vortex" ? [0.62, 0.3, 1] : [1, 0.16, 0.08];
      const bright = c === me ? 1 : 0.5;
      ring(p, 5.2, tint, bright);
      ring(p, 5.2 * (0.4 + 0.5 * ((G.t * 2.5) % 1)), [1, 0.9, 0.7], 0.7 * bright);
      wall(p, 5.2, 1.8, tint, 0.7 * bright);
      for (let k = 0; k < 4; k++) glow(p.x, 1 + k * 1.1, p.z, 0.5 - k * 0.08, tint, 0.8 * bright);
    }
  }

  return {
    solids(cars, me) {
      if (G.race.rallies.length) matkot(cars, me);
      if (G.race.fishes.length) fish(me);
      drums();
      tremps(cars, me);
      ropes(cars);
      pools(cars);
      wayRound(me);
      aims(cars, me);
    },
  };
}
