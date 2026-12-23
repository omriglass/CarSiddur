// After a race: the first three cars drop onto the podium, where the race ended (the test track: in the kibbutz yard), third place first, then confetti.
import { MAT, rgb } from "../engine/gl.js";
import { drawCarModel } from "../engine/carkit.js";
const STEPS = [
  [0, 1.55, 1.75],
  [-3.75, 1.05, 1.0],
  [3.75, 0.7, 0.35],
]; // by place: across, height, when the car lands
const METAL = [
    ["#fff3c0", "#d9971f", "#7c4e0c"],
    ["#ffffff", "#a9b3b9", "#50595f"],
    ["#ffd9b8", "#b8733a", "#5c300f"],
  ],
  PAPER = [0xffc233, 0xe2361f, 0x2f86d6, 0x3fae5a, 0xf06a9a, 0xf4f3ee];
const rnd = (i) => {
    const s = Math.sin(i * 127.1) * 43758.5453;
    return s - Math.floor(s);
  },
  clamp = (v, a, b) => Math.max(a, Math.min(b, v));
export function makePodium({ R, M, G, models, world, glow, size, env, land, stands }) {
  const plate = R.quadMesh(0.78, 0.46),
    nums = METAL.map((m, n) => {
      const c = document.createElement("canvas");
      c.width = 256;
      c.height = 128;
      const g = c.getContext("2d"),
        q = g.createLinearGradient(0, 14, 0, 116);
      m.forEach((k, i) => q.addColorStop(i / 2, k));
      g.font = "italic 900 132px Arial,sans-serif";
      g.textAlign = "center";
      g.textBaseline = "middle";
      g.lineWidth = 9;
      g.strokeStyle = "#0009";
      g.strokeText(n + 1, 128, 70);
      g.fillStyle = q;
      g.fillText(n + 1, 128, 70);
      return R.texture(c, true);
    });
  const S = { t: 0, list: [], landed: 0, pos: [] };
  // the camera round the podium: where it stands (radians), how far a finger has raised it, how fast it still turns, how long nobody has touched it
  const eye = { a: 0, up: 0, spin: 0, rest: 99, held: false, good: 0, far: 17 };
  return Object.assign(S, {
    /** list: [{ spec, flag }] by place. aside = how far left of the middle the cars stand, to leave room for words. */
    start(list, aside = 2.4) {
      S.aside = aside;
      S.t = 0;
      S.list = list;
      S.landed = 0;
      Object.assign(eye, { a: 0, up: 0, spin: 0, rest: 99, held: false, good: 0, far: 17 });
    },
    /** A finger moved: across and up, as parts of the width of the picture. null = it was lifted. */
    drag(x, y, dt = 1 / 60) {
      eye.held = x !== null;
      eye.rest = 0;
      if (!eye.held) return;
      eye.a -= x * 4.5;
      eye.up = clamp(eye.up + y * 2, -0.1, 0.95);
      eye.spin = eye.spin * 0.6 - (x * 4.5 * 0.4) / Math.max(dt, 0.004);
    },
    /** Returns the places (0…2) whose car touched down in this picture. */
    draw(dt) {
      // where a real road ends, the podium stands there: w = the place of its middle and the way it faces
      const scene = land(),
        w = scene?.stand,
        cs0 = w ? Math.cos(w.th) : 1,
        sn0 = w ? Math.sin(w.th) : 0,
        spot = ([x, y, z]) => (w ? [w.x + x * cs0 + z * sn0, y, w.z - x * sn0 + z * cs0] : [x, y, z]),
        there = (o) => {
          if (!w) return o;
          const [x, , z] = spot([o.x || 0, 0, o.z || 0]);
          return { ...o, x, z, yaw: (o.yaw || 0) + w.th };
        },
        put = (m, o) => R.draw(m, there(o)),
        light = (x, y, z, ...r) => {
          const p = spot([x, y, z]);
          glow(p[0], p[1], p[2], ...r);
        };
      const lift = R.lift;
      if (w?.y) R.lift = () => w.y; // it stands on something: everything of it is so much higher
      S.t += dt;
      const t = S.t,
        ease = 1 - Math.exp(-t * 0.8),
        sway = Math.sin(t * 0.22) * 0.9,
        down = [];
      const cars = S.list.map((q, n) => {
        const [x, h, at] = STEPS[n],
          u = t - at,
          fall = u < 0 ? 7 + u * -9 : u < 0.22 ? 0.28 * Math.sin((u / 0.22) * Math.PI) : 0;
        if (u >= 0 && !(S.landed & (1 << n))) {
          S.landed |= 1 << n;
          down.push(n);
        }
        return {
          m: models[q.spec.id],
          x,
          y: h + Math.max(0, fall),
          z: 0,
          yaw: [-0.42, 0.28, -0.62][n] + Math.sin(t * 0.35 + n) * 0.06,
          s: size,
          color: q.spec.color,
          flag: q.flag,
          dmg: q.dmg,
          mods: q.mods,
          t: G.t + n,
          wind: 0.4,
          show: u > -0.8,
        };
      });
      R.cold = 0;
      R.hole = null;
      R.rush = 0;
      env.land = !!scene;
      // one may turn it with a finger; where there is something to see all round it also goes round slowly by itself, once the cars have landed
      eye.rest += dt;
      if (!eye.held) {
        eye.a += eye.spin * dt;
        eye.spin *= Math.exp(-2.6 * dt);
        if (w?.round && t > 4)
          eye.a += dt * 0.14 * clamp((Math.min(eye.rest, t - 4) - (eye.rest < 90 ? 2.5 : 0)) / 3, 0, 1);
      }
      // not into a house: it stops where there is no room behind the cars, and comes closer where there is little
      const ray = (a) => {
        let r = 5;
        while (w && r < 20 && !stands(w.x + Math.sin(w.th + a) * r, w.z + Math.cos(w.th + a) * r)) r += 0.7;
        return w ? r : 20;
      };
      const room = (a) => Math.min(...[-0.26, -0.13, 0, 0.13, 0.26].map((q) => ray(a + q))); // the picture is wide
      if (room(eye.a) < 11 && eye.a !== eye.good) {
        eye.a = eye.good;
        eye.spin = 0;
      }
      eye.good = eye.a;
      eye.far += (Math.min(17, room(eye.a) - 1.5) - eye.far) * Math.min(1, dt * 5);
      const [cr, sr] = [Math.cos(eye.a), Math.sin(eye.a)];
      const [near, rise] = [Math.cos(eye.up), Math.sin(eye.up) * 15];
      const seen = ([x, y, z]) => spot([x * cr + z * sr, y, z * cr - x * sr]);
      R.begin(
        {
          pos: seen([
            1.2 + sway,
            rise + (scene ? 2.5 : 2.1) + (w?.round ? 1.6 : 0) + (1 - ease) * 4,
            (Math.min(w?.round ? 17 : 15.5, eye.far) + (1 - ease) * 7) * near,
          ]),
          target: seen([S.aside, (scene ? 2.2 : 1.75) + (w?.round ? 0.5 : 0), 0]),
          fov: w?.round ? 0.6 : 0.52,
        },
        env,
      );
      if (R.fx >= 3) {
        R.mirror(true);
        if (scene) scene.drawTall();
        else world.yardTall();
        R.mirror(false);
      }
      if (scene) scene.draw();
      else world.drawYard(0, false);
      STEPS.forEach(([x, h], n) => {
        put(M.shadow, {
          x: x - 0.6,
          y: 0.03,
          z: -0.5,
          sx: 2.7,
          sz: 3.4,
          mat: MAT.shade,
          tex: world.tex.car,
          alpha: 0.85,
          both: true,
        });
        put(M.step, {
          x,
          y: 0,
          z: 0,
          sy: h - 0.12,
          mat: MAT.built,
          tex: world.tex.surf,
          tint: [0.2, 0.22, 0.25],
          gloss: 0.9,
        });
        put(M.trim, {
          x,
          y: h - 0.13,
          z: 0,
          mat: MAT.built,
          tex: world.tex.surf,
          tint: n === 0 ? [1, 1, 1] : n === 1 ? [0.85, 1.05, 1.5] : [0.95, 0.75, 0.72],
          gloss: 1,
        });
        for (const e of w?.round ? [1, -1] : [1])
          put(plate, {
            x,
            y: (h - 0.13) / 2 + 0.02,
            z: 2.36 * e,
            yaw: e > 0 ? 0 : Math.PI,
            s: n === 0 ? 1.25 : n === 1 ? 0.92 : 0.6,
            paint: nums[n],
            tint: [0.17, 0.19, 0.215],
            gloss: 0.4,
          });
      });
      for (const c of cars)
        if (c.show) {
          put(M.shadow, {
            x: c.x,
            y: STEPS[cars.indexOf(c)][1] + 0.015,
            z: 0,
            yaw: c.yaw,
            sx: 1,
            sz: 2.2,
            mat: MAT.shade,
            tex: world.tex.car,
            alpha: clamp(0.8 - (c.y - STEPS[cars.indexOf(c)][1]) * 0.2, 0.1, 0.8),
            both: true,
          });
          drawCarModel(R, c.m, there(c));
        }
      const T0 = STEPS[0][2];
      if (t > T0)
        for (let i = 0; i < 130; i++) {
          const k = t - T0,
            born = rnd(i) * 1.2 + Math.floor(Math.max(0, k - rnd(i) * 1.2) / 7) * 7 + (k > 7 ? 0 : 0),
            u = (k - rnd(i) * 1.2) % 7;
          if (k < rnd(i) * 1.2) continue;
          const side = i % 2 ? 1 : -1,
            up = Math.min(1, u / 0.9),
            x = side * 6.8 - side * (rnd(i + 7) * 9) * (1 - Math.exp(-u * 1.1)) + Math.sin(u * 2 + i) * 0.3,
            y = 0.4 + (4.5 + rnd(i + 3) * 3.5) * (1 - (1 - up) ** 2) - Math.max(0, u - 0.9) * 1.25,
            z = (rnd(i + 5) * 2 - 1) * 4 + 1;
          if (y > 0.03 && born >= 0)
            put(M.paper, {
              x,
              y,
              z,
              yaw: i + u * 3,
              pitch: u * (4 + rnd(i) * 5),
              roll: u * 2.5 + i,
              tint: rgb(PAPER[i % PAPER.length]),
              gloss: 0.3,
              both: true,
            });
        }
      if (t > T0) {
        const k = Math.min(1, (t - T0) * 2) * (t - T0 < 5 ? 1 : 0.35);
        for (const e of [-1, 1])
          for (let i = 0; i < 26; i++) {
            const u = (G.t * 1.5 + i * 0.618) % 1,
              a = (rnd(i + e * 40) - 0.5) * 1.3;
            light(
              e * 6.6 + a * u * 2,
              0.2 + u * 5.2 * k - u * u * 2.2,
              2 + (rnd(i) - 0.5) * u,
              0.15 * (1 - u) + 0.04,
              [1, 0.8 - u * 0.4, 0.3],
              1 - u,
              2,
            );
          }
        light(0, STEPS[0][1] + 1.2, -2.5, 4, [1, 0.72, 0.25], 0.07 + 0.02 * Math.sin(t * 3));
      }
      for (const c of cars)
        if (c.show)
          for (const e of [-1, 1]) {
            const w = c.m.spec.halfW * 0.72,
              L = c.m.len / 2,
              cs = Math.cos(c.yaw),
              sn = Math.sin(c.yaw);
            light(
              c.x + (e * w * cs + L * sn) * size,
              c.y + 0.64,
              (L * cs - e * w * sn) * size,
              0.3,
              [1, 0.93, 0.8],
              0.45,
            );
          }
      S.pos = cars.map((c) =>
        c.show ? (([x, y, z]) => R.project(x, y, z))(spot([c.x, c.y + c.m.high * size + 0.35, 0])) : null,
      );
      R.lift = lift;
      return down;
    },
  });
}
