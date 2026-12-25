// What the eight special powers look like. Everything is light and the meshes of buildBits; the rules are in race.js.
import { MAT, rgb } from "../engine/gl.js";
import { ahead, RULES, tollGate } from "../race/rules.js";
import { CARS } from "../race/sim.js";
import { drawCarModel } from "../engine/carkit.js";
const lerp = (a, b, t) => a + (b - a) * t,
  clamp = (v, a, b) => Math.max(a, Math.min(b, v)),
  SIN = Math.sin,
  COS = Math.cos,
  TAU = 6.28319;
const GREEN = [0.45, 1, 0.3],
  GOLD = [1, 0.75, 0.25],
  VIOLET = [0.62, 0.3, 1],
  RED = [1, 0.16, 0.08],
  FIRE = [1, 0.5, 0.12];

export function makeEffects({ R, M, T, G, models, skyTex, glow, sprite, spot, flat, size }) {
  const light = (m, o) => R.draw(m, { mat: MAT.glow, add: true, both: true, ...o });
  const near = (o, r = 200) => R.sees(o.x, o.z, 12) && Math.hypot(o.x - R.camPos[0], o.z - R.camPos[2]) < r;
  const wagon = (w, yaw, n, extra) =>
    R.draw(M.wagons[n % 3], {
      x: w.x,
      z: w.z,
      yaw,
      tex: flat.surf,
      mat: MAT.built,
      gloss: 0.3,
      tint: [0.86, 0.86, 0.86],
      ...extra,
    });
  const bruno = CARS[0];
  /** Where a rocket of the barrage is, u = 0 (roof) … 1 (road). */
  const path = (m, u) => ({
    x: lerp(m.x0, m.x, u ** 1.4),
    z: lerp(m.z0, m.z, u ** 1.4),
    y: 1.55 * (1 - u) + 0.3 * u + 19 * 4 * u * (1 - u) * 0.8,
  });
  return {
    /** Shadows on the ground of what is solid. */
    shadows(cars, hazards) {
      const o = { mat: MAT.cast, alpha: 0.62, both: true, tex: undefined };
      for (const c of cars)
        if (c.cars)
          for (const [n, w] of c.cars.entries())
            if (near(w, 120)) R.draw(M.wagons[n % 3], { x: w.x, z: w.z, yaw: w.th, ...o });
      for (const h of hazards)
        if (h.kind === "wagon" && near(h, 120)) R.draw(M.wagons[h.n % 3], { x: h.x, z: h.z, yaw: h.yaw, ...o });
    },
    solids(cars, hazards, minis) {
      for (const c of cars) if (c.cars) c.cars.forEach((w, n) => near(w) && wagon(w, w.th, n));
      for (const h of hazards) if (h.kind === "wagon" && near(h)) wagon(h, h.yaw, h.n);
      for (const c of cars)
        if (c.show > 0 && near(c, 160))
          for (let k = 0; k < c.pearls; k++) {
            // strung round the car, one behind the other
            const a = (k / 8) * TAU + G.t * 2.2;
            const y = 1.25 + highY0(c) + SIN(a * 2 + G.t * 3) * 0.12;
            R.draw(M.ball, { x: c.x + COS(a) * 1.75, y, z: c.z + SIN(a) * 1.75, s: 0.25, tint: k % 2 ? [1.25, 1.18, 1.12] : [1.3, 1.05, 1.12], gloss: 1 }); // prettier-ignore
          }
      for (const m of minis)
        if (near(m, 150)) {
          // toy-sized Brunos: they run in little hops, and hang on to the boot of their victim
          const o = m.on && cars[m.k],
            k = m.id * 1.7,
            hop = Math.abs(SIN(G.t * 13 + k)) * 0.35;
          let x = m.x,
            y = hop,
            z = m.z,
            yaw = m.th + SIN(G.t * 9 + k) * 0.25;
          if (o) {
            const back = o.spec.size[0] / 2 + 0.45;
            x = o.x - SIN(o.th) * back;
            z = o.z - COS(o.th) * back;
            y = 0.55 + (o.alt || 0) + hop * 0.6;
            yaw = o.th + SIN(G.t * 15) * 0.5;
          }
          R.draw(M.shadow, {
            x,
            y: 0.05,
            z,
            yaw,
            sx: 0.5,
            sz: 0.9,
            mat: MAT.shade,
            tex: flat.car,
            alpha: 0.7,
            both: true,
          });
          drawCarModel(R, models.bruno, {
            x,
            y,
            z,
            yaw,
            s: 0.42,
            color: bruno.color,
            flag: null,
            spin: G.t * 30,
            roll: SIN(G.t * 11 + k) * 0.14,
            far: true,
          });
          for (const e of [-1, 1])
            glow(
              x + COS(yaw) * e * 0.26 + SIN(yaw) * 0.85,
              y + 0.3,
              z - SIN(yaw) * e * 0.26 + COS(yaw) * 0.85,
              0.2,
              [1, 0.95, 0.8],
              0.8,
            );
        }
      for (const c of cars) {
        const v = G.vis[c.i0],
          p = v?.pose;
        if (!p || !(v.door > 0.3) || p.m.door?.kind !== "roof") continue; // the rockets that still wait stand in the open roof and rise out of it
        const up = clamp((v.door - 0.5) * 2, 0, 1);
        for (const m of G.race.marks)
          if (m.by === c.i0 && m.x === undefined) {
            const [x, y, z] = spot(
              p,
              ((m.n % 4) - (m.n > 3 ? 1 : 1.5)) * 0.2,
              0.85 + up * 0.55,
              p.m.door.at[2] - (m.n > 3 ? 0.66 : 0.3),
            );
            R.draw(M.rocket, { x, y, z, yaw: p.yaw, pitch: -1.5, s: 0.45, gloss: 0.8 });
          }
      }
      for (const m of G.race.marks)
        if (m.x !== undefined && m.t > 0) {
          const u = 1 - m.t / RULES.barrage.first,
            a = path(m, u),
            b = path(m, Math.min(1, u + 0.02));
          R.draw(M.rocket, {
            ...a,
            s: lerp(0.45, 1.35, Math.min(1, u * 5)),
            yaw: Math.atan2(b.x - a.x, b.z - a.z),
            pitch: -Math.atan2(b.y - a.y, Math.hypot(b.x - a.x, b.z - a.z) || 0.01),
            gloss: 0.8,
          });
        }
      for (const h of hazards)
        if (h.kind === "vortex" && near(h, 260)) {
          const q = open(h);
          R.draw(M.ball, { x: h.x, y: 1.9, z: h.z, s: 1.55 * q, tint: [0, 0, 0], gloss: 0 });
        }
      for (const p of G.race.portals)
        for (const [g, o] of [
          [p, 1],
          [p.out, 0.85],
        ])
          if (near(g, 260)) {
            const q = clamp(p.age * 4, 0, 1) * clamp(p.life * 4, 0, 1);
            R.draw(M.disc, {
              x: g.x,
              y: 2.7,
              z: g.z,
              yaw: g.th,
              s: 2.95 * q * o,
              mat: MAT.built,
              tex: skyTex,
              tint: [0.62, 0.5, 0.62],
              gloss: 0,
              both: true,
            });
          }
      R.hole = null;
      for (const h of hazards)
        if (h.kind === "vortex" && near(h, 110)) {
          const a = R.project(h.x, 1.9, h.z);
          if (a && (!R.hole || a[2] < R.hole.far)) {
            R.hole = [a[0], 1 - a[1], (1.9 * open(h)) / (a[2] * R.tan) / 2];
            R.hole.far = a[2];
          }
        }
    },
    /** Where a car cannot go: lamps on the barriers of closed roads, and a line of light along a railing or parapet that comes close. */
    limits(me) {
      const t = G.t;
      for (const b of T.closed) {
        if (!b.lamps || !near(b, 230)) continue;
        b.lamps.forEach(([x, y, z], k) => {
          const on = SIN(t * 7 + k * 2.1) > 0;
          glow(x, y, z, on ? 0.6 : 0.16, [1, 0.6, 0.1], on ? 0.95 : 0.5);
        });
      }
      // along a bend where the street goes on and the race does not (world/closures.js): they run one after the other, the way it goes
      (T.lamps || []).forEach(([x, y, z], k) => {
        if (!near({ x, z }, 230)) return;
        const on = Math.floor(t * 9 + k * 5) % 6 < 2;
        glow(x, y, z, on ? 0.7 : 0.16, [1, 0.6, 0.1], on ? 0.95 : 0.4);
      });
      if (me.i >= T.N || me.alt > 1.5) return;
      for (const k of [0, 1]) {
        const e = k ? 1 : -1;
        const lim = T.at(me.s).lim?.[k] ?? 99;
        if (lim > 16) continue;
        const heat = clamp(1 - (lim - me.d * e - 0.4) / 3.6, 0, 1); // 0 far away … 1 touching
        if (heat <= 0) continue;
        for (let m = -4; m <= 16; m += 1.2) {
          const s = me.s + m;
          const p = T.at(s);
          if (!(p.lim?.[k] < 16)) continue;
          const q = T.on(s, e * (p.lim[k] + 0.9));
          const fade = heat * (1 - Math.abs(m - 5) / 13);
          if (fade > 0) glow(q.x, 0.45, q.z, 0.5, heat > 0.75 ? RED : [1, 0.62, 0.15], 0.55 * fade, 1.1);
        }
      }
    },
    /** Light, after everything solid. */
    lights(cars, hazards, waves) {
      const t = G.t;
      for (const c of cars) {
        const v = G.vis[c.i0],
          p = v.pose;
        if (c.leap > 0 && near(c))
          for (let k = 0; k < 14; k++) {
            const a = (k / 14) * TAU + t * 5;
            glow(c.x + COS(a) * 1.6, c.alt * ((k % 5) / 5) + 0.3, c.z + SIN(a) * 1.6, 0.4, GREEN, 0.7);
          }
        if (c.slowmo > 0 && v.trail)
          v.trail.forEach((q, n) => {
            const k = n / v.trail.length;
            if (near(q, 120) && n > 3 && n < v.trail.length - 1) {
              R.draw(models[c.spec.id].far, {
                x: q.x,
                y: q.y,
                z: q.z,
                yaw: q.yaw,
                s: size,
                paint: models[c.spec.id].paint,
                tint: [1, 0.72, 0.16],
                alpha: 0.1 + 0.4 * (k - 0.4),
                gloss: 0.3,
              });
              glow(q.x, 0.8 + q.y, q.z, 1.9, [1, 0.55, 0], 0.3 * k);
            }
          });
        if (c.show > 0 && near(c)) {
          // a thread of light, as long as the time that is left
          const left = c.show / RULES.pearls.time;
          for (let k = 0; k < 40 * left; k++) {
            const a = (k / 40) * TAU + t * 2.2;
            glow(
              c.x + COS(a) * 1.75,
              1.25 + highY0(c) + SIN(a * 2 + t * 3) * 0.12,
              c.z + SIN(a) * 1.75,
              0.13,
              [1, 0.8, 0.86],
              0.6,
            );
          }
        }
        if (c.slowmo > 0 && near(c))
          R.draw(M.ball, {
            x: c.x,
            y: 0.8 + highY0(c),
            z: c.z,
            yaw: c.th,
            sx: 1.6,
            sy: 1.5,
            sz: 3,
            tint: [1, 0.55, 0.02],
            mat: MAT.bubble,
            alpha: 1,
          });
        if (c.slowed > 0 && near(c, 90))
          for (let k = 0; k < 12; k++) {
            const a = (k / 12) * TAU - t * 0.6;
            glow(
              c.x + COS(a) * 2.2,
              1 + (c.alt || 0) + SIN(t + k) * 0.2,
              c.z + SIN(a) * 2.2,
              k % 3 ? 0.1 : 0.24,
              [0.6, 0.85, 1],
              0.8,
            );
          }
        if (c.skyway > 0 || (v.deckT > 0 && c.alt > 0.4)) {
          // the toll road: built in front of the car, falling to pieces behind it
          const H = RULES.skyway.high,
            age = v.deckT || 0,
            n = Math.floor(c.s / 3);
          for (let k = -10; k < 26; k++) {
            const q = T.on((n + k) * 3, 0);
            if (!R.sees(q.x, q.z)) continue;
            const drop = Math.max(0, -2 - k),
              up = clamp(age * 2.2 - k * 0.05, 0, 1) * clamp(c.skyway * 3, 0, 1),
              y = H * up - 0.12 - drop * drop * 0.09,
              al = (k < -2 ? 1 - drop / 9 : 1 - Math.max(0, k) / 30) * up;
            if (y > 0 && al > 0)
              light(M.deck, {
                x: q.x,
                y,
                z: q.z,
                yaw: q.th + drop * 0.05 * (k % 2 ? 1 : -1),
                roll: drop * 0.12 * (k % 2 ? 1 : -1),
                sx: T.def.half / 2.75,
                tint: [0.8, 0.55, 1.3],
                alpha: al * 0.6,
              });
          }
        }
        if (c.skyway > 0.3)
          for (let k = 0; k < 3; k++) {
            const g = tollGate(T, (c.toll ?? c.s + 12) + k * RULES.skyway.every);
            const q = T.on(g.s, g.d);
            if (ahead(T, c.s, g.s) > 0 && near(q, 120)) toll(q, c === cars[G.race.me] ? 1 : 0.5);
          }
        if (v.door > 0 && p && p.m.door) {
          if (p.m.door.kind === "boot") {
            const [x, y, z] = spot(p, 0, 0.95, -p.m.len / 2 + 0.7);
            glow(x, y, z, 0.8 * v.door, VIOLET, 0.45);
          } else if (v.door > 0.95)
            for (let k = 0; k < 2; k++)
              sprite(
                p.x + (Math.random() - 0.5),
                p.y + p.m.high + 0.3 + k * 0.4,
                p.z + (Math.random() - 0.5),
                0.6,
                [0.75, 0.73, 0.7],
                0.18,
              );
        }
        if (v.glide && near(c)) {
          const q = v.glide,
            e = q.at(c);
          for (let k = 1; k < 26; k++) {
            const w = e - k * 0.022;
            if (w < 0) break;
            const o = q.point(c, w);
            glow(o.x, 0.5, o.z, 0.85 * (1 - k / 28), [0.3, 0.7, 1], 0.2 * (1 - k / 26));
          }
        } // changing places: a streak of light
      }
      for (const h of hazards)
        if (h.kind === "vortex" && near(h, 260)) {
          const q = open(h),
            y = 1.9;
          for (const [s, pitch, roll, tint, a] of [
            [3.6, 0.32, 0.1, FIRE, 1],
            [3.1, 0.32, 0.1, [1, 0.85, 0.6], 1],
            [4.6, 0.36, 0.06, VIOLET, 0.7],
            [2.1, 1.45, 0.1, [1, 0.8, 0.5], 0.8],
          ])
            light(M.ring, {
              x: h.x,
              y,
              z: h.z,
              s: s * q * (1 + 0.03 * SIN(t * 9 + s)),
              pitch: pitch + 0.06 * SIN(t * 2),
              roll,
              yaw: t * 1.6,
              tint,
              alpha: a,
            });
          for (let k = 0; k < 34; k++) {
            const u = (t * 0.55 + k * 0.618) % 1,
              r = lerp(RULES.vortex.pull * 0.8, 1.6, u ** 0.7) * q,
              a = k * 2.4 + u * 7;
            glow(
              h.x + COS(a) * r,
              lerp(0.2, y, u),
              h.z + SIN(a) * r,
              0.12 + 0.22 * u,
              k % 3 ? FIRE : VIOLET,
              0.25 + 0.7 * u,
            );
          }
          light(M.ring, {
            x: h.x,
            y: 0.07,
            z: h.z,
            s: RULES.vortex.pull * (1 - ((t * 0.7) % 1) * 0.75) * q,
            tint: VIOLET,
            alpha: 0.5 * ((t * 0.7) % 1),
          });
          const u = cars[h.by];
          if (u && near(u) && !(G.vis[u.i0].door > 0)) {
            const b = u.spec.size[0] / 2 + 0.15;
            glow(u.x - SIN(u.th) * b, 0.9, u.z - COS(u.th) * b, 0.9 + 0.12 * SIN(t * 20), VIOLET, 0.8);
          }
        }
      for (const p of G.race.portals)
        for (const [g, tint, o] of [
          [p, FIRE, 1],
          [p.out, [0.3, 0.7, 1], 0.85],
        ])
          if (near(g, 260)) {
            const q = clamp(p.age * 4, 0, 1) * clamp(p.life * 4, 0, 1) * o,
              c = COS(g.th),
              s = SIN(g.th);
            light(M.hoop, { x: g.x, y: 2.7, z: g.z, yaw: g.th, s: 3.1 * q, tint, alpha: 1 });
            light(M.hoop, { x: g.x, y: 2.7, z: g.z, yaw: g.th, s: 2.85 * q, roll: t, tint: [1, 0.9, 0.7], alpha: 0.6 });
            for (let k = 0; k < 30; k++) {
              const a = (k / 30) * TAU + t * 3.2,
                r = (3.1 + 0.35 * SIN(k * 5.1 + t * 11)) * q,
                u = COS(a) * r;
              glow(g.x + c * u, 2.7 + SIN(a) * r, g.z - s * u, 0.28 + 0.2 * SIN(k * 3 + t * 8), tint, 0.85);
            }
            light(M.ring, { x: g.x, y: 0.07, z: g.z, sx: 3.4 * q, sz: 2 * q, yaw: g.th, tint, alpha: 0.6 });
          }
      for (const m of G.race.marks)
        if (m.x !== undefined && m.t > 0) {
          const B = RULES.barrage,
            u = 1 - m.t / B.first,
            blink = m.t < 0.4 ? 0.6 + 0.4 * SIN(t * 50) : 1;
          if (near(m)) {
            light(M.ring, { x: m.x, y: 0.08, z: m.z, s: B.hit, tint: RED, alpha: blink });
            light(M.ring, { x: m.x, y: 0.09, z: m.z, s: B.hit * (1 - u) + 0.3, tint: [1, 0.6, 0.3], alpha: 0.9 });
            light(M.wallRing, {
              x: m.x,
              y: 0.05,
              z: m.z,
              sx: B.hit,
              sz: B.hit,
              sy: 1.1,
              tint: RED,
              alpha: 0.5 * blink,
            });
          }
          const a = path(m, u);
          glow(a.x, a.y, a.z, 0.9, [1, 0.8, 0.45], 1);
          for (let k = 1; k < 13; k++) {
            const w = u - k * 0.028;
            if (w < 0) break;
            const q = path(m, w);
            (k < 3 ? glow : sprite)(
              q.x,
              q.y,
              q.z,
              0.3 + k * 0.09,
              k < 3 ? FIRE : [0.8, 0.76, 0.72],
              k < 3 ? 0.9 : 0.42 * (1 - k / 13),
            );
          }
        }
      for (const w of waves) {
        // a shock wave (green, low, with dust) or a wave of slow time (gold and blue, high and thin)
        const a = clamp(1.25 - w.r / w.reach, 0, 1),
          q = w.kind === "quake";
        if (w.r < 0.3) continue;
        light(M.ring, { x: w.x, y: 0.09, z: w.z, s: w.r, tint: q ? GREEN : GOLD, alpha: a * 0.75 });
        light(M.wallRing, {
          x: w.x,
          y: 0.05,
          z: w.z,
          sx: w.r,
          sz: w.r,
          sy: q ? 2.2 : 5,
          tint: q ? GREEN : [0.45, 0.75, 1],
          alpha: a * (q ? 0.8 : 0.5),
        });
        if (q) light(M.ring, { x: w.x, y: 0.08, z: w.z, s: w.r * 0.8, tint: GOLD, alpha: a * 0.6 });
        if (q)
          for (let k = 0; k < 40; k++) {
            const b = (k / 40) * TAU + w.id,
              r = w.r * (0.93 + 0.1 * Math.random()),
              x = w.x + COS(b) * r,
              z = w.z + SIN(b) * r;
            if (R.sees(x, z)) sprite(x, 0.5 + Math.random() * 0.8, z, 1.1, [0.5, 0.44, 0.35], 0.4 * a);
          }
      }
    },
  };
  /** A toll gate: two pillars of light and a beam; the way is through the middle. */
  function toll(q, bright) {
    const y = RULES.skyway.high;
    const w = RULES.skyway.gate + 0.3;
    for (const e of [-1, 1])
      for (let k = 0; k < 6; k++)
        glow(q.x + COS(q.th) * e * w, y + 0.2 + k * 0.5, q.z - SIN(q.th) * e * w, 0.42, GOLD, 0.8 * bright);
    for (let k = -3; k <= 3; k++) {
      const u = (k / 3) * w;
      glow(
        q.x + COS(q.th) * u,
        y + 3.1 + 0.12 * SIN(G.t * 6 + k),
        q.z - SIN(q.th) * u,
        0.4,
        k ? GOLD : [1, 1, 1],
        0.8 * bright,
      );
    }
  }
  function highY0(c) {
    return (c.alt || 0) + (c.hop > 0 ? 0.6 : 0);
  }
  function open(h) {
    return clamp(h.age * 2.2, 0, 1) * clamp(h.life * 2.5, 0, 1);
  }
}
