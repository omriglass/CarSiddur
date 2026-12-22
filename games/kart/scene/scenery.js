// The scenes beside the road, alive: what race/scenes.js has dealt is drawn here, and answers to whoever drives past.
import { MAT, MB } from "../engine/gl.js";
import { TREES } from "../engine/pictures.js";
import { drawCarModel } from "../engine/carkit.js";
import { makeStage, FLOWERS, LAMPS } from "../world/stage.js";
import { ahead, RULES } from "../race/rules.js";
import { BIG, boardsOf, gunAt, inScene, STRIP } from "../race/scenes.js";
import { boardLines, fireName } from "./words.js";

const SIN = Math.sin;
const COS = Math.cos;
const TAU = Math.PI * 2;
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const FIRE = [1, 0.5, 0.12];
const WARM = [1, 0.8, 0.45];
const RAINBOW = [
  [1, 0.1, 0.1],
  [1, 0.5, 0.05],
  [1, 0.95, 0.1],
  [0.1, 0.9, 0.25],
  [0.1, 0.4, 1],
  [0.5, 0.15, 0.9],
];
const TALL = { oak: 11, euca: 14, acacia: 12, shady: 14 };

export function makeScenery({ R, M, T, G, models, tex, glow, sprite, sound }) {
  const stage = makeStage(R);
  const S = { key: null, seen: {}, me: null };
  let cards = null;
  const GROVES = 1800;
  const groves = R.dynamic(GROVES);
  const flat = { mat: MAT.cast, alpha: 0.5, both: true };

  // ---------- small helpers ----------
  const far = (o) => Math.hypot(o.x - R.camPos[0], o.z - R.camPos[2]);
  const shows = (o, r, room = 15) => R.sees(o.x, o.z, room) && far(o) < r;
  /** A piece at u, w of a scene, turned by turn. */
  const piece = (name, q, u = 0, w = 0, turn = 0, more = {}) =>
    R.draw(stage(name), {
      ...inScene(q, u, w),
      yaw: q.th + turn,
      s: BIG,
      gloss: 0,
      both: true,
      ...more,
      y: (more.y || 0) * BIG,
    });
  const lamp = (q, u, y, w, s, tint, alpha, long) => {
    const p = inScene(q, u, w);
    glow(p.x, y * BIG, p.z, s * BIG, tint, alpha, long);
  };
  const smoke = (q, u, y, w, s, tint, alpha) => {
    const p = inScene(q, u, w);
    sprite(p.x, y * BIG, p.z, s * BIG, tint, alpha);
  };
  /** What a scene remembers for as long as the race lasts. */
  const memory = (q) => (S.seen[q.id] ||= { t: -1 });
  /** The moment something begins, once. */
  const once = (m, key, now, f) => {
    if (m[key] !== undefined || !now) return m[key] === undefined ? -1 : G.t - m[key];
    m[key] = G.t;
    f?.();
    return 0;
  };
  const picture = (w, h, paint) => {
    const c = document.createElement("canvas");
    c.width = w;
    c.height = h;
    paint(c.getContext("2d"));
    return R.texture(c, true);
  };
  const font = (g, size, weight = 900) => {
    g.font = `${weight} ${size}px "Noto Sans Hebrew","Arial Hebrew",Heebo,Arial,sans-serif`;
    g.textAlign = "center";
    g.textBaseline = "middle";
    g.direction = "rtl";
  };

  /** Letters as little flames: where a dot of the name is, in metres. */
  function letters(text) {
    const c = document.createElement("canvas");
    [c.width, c.height] = [260, 52];
    const g = c.getContext("2d", { willReadFrequently: true });
    let size = 50;
    font(g, size);
    while (g.measureText(text).width > 246 && size > 16) font(g, --size);
    g.fillText(text, 130, 28);
    const px = g.getImageData(0, 0, 260, 52).data;
    const out = [];
    const step = 4;
    for (let y = 1; y < 52; y += step)
      for (let x = 1; x < 260; x += step)
        if (px[(y * 260 + x) * 4 + 3] > 110) out.push([((x - 130) / 260) * 12.6, 5.75 - (y / 52) * 3.1]);
    return out;
  }

  // ---------- the scenes ----------
  const DRAW = {
    camp(q, t, near) {
      const m = memory(q);
      piece("camp", q);
      const happy = near < 70 ? 1 : 0.25;
      piece("campKids", q, 0, 0, 0, { y: Math.abs(SIN(t * 6)) * 0.35 * happy });
      piece("campKids2", q, 0, 0, 0, { y: Math.abs(SIN(t * 6 + 1.3)) * 0.35 * happy });
      for (let k = 0; k < 9; k++) {
        const u = (t * 0.9 + k * 0.37) % 1;
        lamp(
          q,
          SIN(k * 3 + t) * 0.35 * (1 - u),
          0.3 + u * 2.1,
          -1.5,
          0.75 * (1 - u) + 0.1,
          u < 0.4 ? WARM : FIRE,
          0.8 * (1 - u),
          1.4,
        );
        if (k < 4)
          smoke(q, SIN(k + t * 0.4) * u, 2 + u * 7, -1.5 - u, 0.6 + u * 1.5, [0.55, 0.52, 0.5], 0.16 * (1 - u));
      }
      // the writing in fire: lit by whoever leads, letter after letter, with his or her name
      const { race } = S;
      const burns = once(
        m,
        "lit",
        race.t > 0 && ahead(T, race.leader.s, q.s) < 95 && ahead(T, race.leader.s, q.s) > -30,
        () => {
          m.dots = letters(fireName(race));
          if (near < 130) sound("fire");
        },
      );
      if (burns < 0 || near > 190) return;
      for (const [k, [u, y]] of m.dots.entries()) {
        const on = clamp(burns * 9 - (6.3 - u) * 0.75, 0, 1); // from right to left, as one reads
        if (on <= 0) continue;
        const f = 0.75 + 0.25 * SIN(t * 13 + k * 2.4);
        lamp(
          q,
          u,
          y + 0.08 * f,
          6.1,
          (0.15 + 0.06 * f) * (1 + (1 - on) * 3),
          k % 4 ? [1, 0.36, 0.05] : FIRE,
          0.8 * on,
          1.7,
        );
      }
      for (let k = 0; k < 6; k++) {
        const u = (t * 0.7 + k * 0.29) % 1;
        lamp(q, SIN(k * 7.7 + Math.floor(t * 0.7 + k * 0.29)) * 6, 4 + u * 5, 6 - u * 2, 0.07, FIRE, 1 - u);
      }
    },

    cinema(q, t, near) {
      piece("cinema", q);
      const jump = 0.95 + 0.05 * SIN(t * 31) * SIN(t * 7);
      const film = near < 210 ? R.film() : tex.surf;
      R.draw(stage("screen"), {
        ...inScene(q, 0, -5.98),
        y: 4.15 * BIG,
        yaw: q.th,
        sx: BIG,
        sz: BIG,
        sy: -BIG, // what was drawn is stored upside down
        mat: MAT.built,
        tex: film,
        gloss: 0,
        both: true,
        tint: [0.98 * jump, 0.93 * jump, 0.84 * jump],
      });
      if (near > 120) return;
      for (let k = 0; k < 9; k++) lamp(q, 0, 1.4 + k * 0.3, 6 - k * 1.3, 0.12 + k * 0.17, WARM, 0.1);
      lamp(q, 0, 1.2, 6.2, 0.5, [1, 0.95, 0.8], 0.8 * jump);
    },

    wedding(q, t, near) {
      const m = memory(q);
      const { race } = S;
      piece("wedding", q);
      const party = once(
        m,
        "glass",
        race.t > 0 && Math.abs(ahead(T, race.leader.s, q.s)) < 30,
        () => near < 130 && sound("glass"),
      );
      const wild = party >= 0 ? 1.7 : 1;
      m.turn = (m.turn || 0) + S.dt * wild;
      piece("hora", q, 0, 0, m.turn, { y: Math.abs(SIN(t * 5 * wild)) * 0.16 });
      piece("couple", q, 0, 0, SIN(t * 0.7) * 0.4, { y: 1.75 + Math.abs(SIN(t * 5 * wild)) * 0.35 });
      if (near < 150)
        LAMPS.forEach(([x, z], i) => {
          const [X, Z] = LAMPS[[1, 3, 4, 2, 0][[0, 1, 4, 3, 2].indexOf(i)]] || LAMPS[4];
          for (let k = 0; k < 9; k++) {
            const u = k / 9;
            lamp(
              q,
              x + (X - x) * u,
              4.35 - 4 * u * (1 - u),
              z + (Z - z) * u,
              0.2,
              WARM,
              0.75 + 0.2 * SIN(t * 3 + k * 5),
            );
          }
        });
      if (party >= 0 && party < 5)
        for (let k = 0; k < 30; k++) {
          const u = (party * 0.4 + k * 0.137) % 1;
          smoke(q, SIN(k * 9.1) * 7, 6 - u * 6, COS(k * 5.3) * 6, 0.09, RAINBOW[k % 6], 0.9 * clamp(5 - party, 0, 1));
        }
      const B = q.bouquet;
      if (B.taken) return;
      const goal = T.on(q.s + 6, B.d);
      const hand = inScene(q, 0, 4);
      const u = clamp(B.t / RULES.bouquet.fly, 0, 1);
      const at = { x: hand.x + (goal.x - hand.x) * u, z: hand.z + (goal.z - hand.z) * u };
      const y = 1.6 * (1 - u) + 0.1 + 26 * u * (1 - u);
      R.draw(stage("bouquet"), { ...at, y, yaw: t * 3, pitch: u < 1 ? t * 5 : 0, s: 1.7, gloss: 0 });
      if (B.t < 0) return;
      const pulse = 1 + 0.12 * SIN(t * 9);
      R.draw(M.ring, {
        x: goal.x,
        y: 0.07,
        z: goal.z,
        s: 2.1 * pulse,
        tint: [1, 0.45, 0.65],
        mat: MAT.glow,
        add: true,
        both: true,
      });
      glow(at.x, y + 0.8, at.z, 1.3, [1, 0.6, 0.75], 0.5);
    },

    bales(q, t) {
      for (const p of q.pins) {
        if (!shows(p, 210, 3)) continue;
        const up = { x: p.x, z: p.z, yaw: q.th + SIN(p.n * 3 + p.k) * 0.3, y: 0, gloss: 0 };
        if (p.down > 0 && p.push) {
          const a = S.race.t - p.push.t;
          const back = clamp((0.7 - p.down) / 0.7, 0, 1); // set up again in the last moment
          const go = 0.55 * (1 - Math.exp(-2.2 * a)) * (1 - back);
          up.x += p.push.vx * go;
          up.z += p.push.vz * go;
          up.y = Math.max(0, 7 * a - 9 * a * a) + 0.4 * (1 - back);
          up.pitch = Math.min(a * 7, 7.7) * (1 - back);
          up.yaw = Math.atan2(p.push.vx, p.push.vz);
        } else up.roll = SIN(t * 2 + p.k + p.n * 2) * 0.03;
        R.draw(stage("doll"), up);
      }
    },

    sunflowers(q, t, near) {
      piece("stems", q);
      const { race, me } = S;
      const close = Math.hypot(me.x - q.x, me.z - q.z) < 45;
      const star = close ? me : race.leader;
      for (const [i, [x, z, h]] of FLOWERS.entries()) {
        const p = inScene(q, x, z);
        const yaw = Math.atan2(star.x - p.x, star.z - p.z);
        const nod = 0.12 * SIN(t * 1.7 + i) + (close ? 0.1 * SIN(t * 9 + i) : 0);
        if (near < 170) R.draw(stage("flower"), { ...p, y: (h + 0.1) * BIG, yaw, pitch: 0.12 + nod, s: 1.6, gloss: 0 });
      }
    },

    gun(q, t, near) {
      piece("reel", q, 0, 6);
      const { over, wet } = gunAt(q, S.race.t);
      const from = inScene(q, 0, 6);
      const p = { ...T.at(q.s), ...T.on(q.s, 0) };
      const cross = Math.max(-0.35, over);
      const along =
        Math.sqrt(Math.max(0, 1 - cross * cross)) * Math.sign(COS(((S.race.t + q.phase) / RULES.gun.every) * TAU) || 1);
      const e = -q.side;
      const [dx, dz] = [dirX(p, along, cross * e), dirZ(p, along, cross * e)];
      const long = 27;
      for (let k = 0; k < 46; k++) {
        const u = (k / 46 + t * 0.9) % 1;
        const y = 1.9 + 34 * u * (1 - u) * 0.62 - 1.7 * u;
        const fray = u * u * 1.4 * SIN(k * 12.9);
        sprite(
          from.x + dx * long * u + dz * fray,
          y,
          from.z + dz * long * u - dx * fray,
          0.18 + u * 1.25,
          [0.86, 0.93, 1],
          0.62 - 0.34 * u,
        );
      }
      if (wet) {
        const o = { x: p.x, z: p.z, yaw: p.th, sx: T.def.half * 1.1, sz: RULES.gun.wide, both: true, tex: tex.round };
        R.draw(M.shadow, { ...o, y: 0.05, mat: MAT.shade, alpha: 0.7 });
        for (let k = 0; k < 10; k++) {
          const s = T.on(q.s + SIN(k * 7.3) * 6, COS(k * 4.1) * T.def.half * 0.8);
          sprite(s.x, 0.25 + ((t * 3 + k * 0.3) % 1) * 0.8, s.z, 0.5, [0.85, 0.92, 1], 0.3);
        }
      }
      // a rainbow stands where the sun is behind one's back
      const back = clamp(-(R.fwd[0] * 0.86 + R.fwd[2] * 0.51) * 1.4 + 0.25, 0, 1);
      if (back > 0 && near < 220)
        R.draw(stage("rainbow"), {
          x: q.x,
          y: -1,
          z: q.z,
          yaw: Math.atan2(-R.fwd[0], -R.fwd[2]),
          mat: MAT.glow,
          add: true,
          both: true,
          alpha: 0.3 * back,
        });
    },

    harvest(q, t, near) {
      const m = memory(q);
      const shake = SIN(t * 40) * 0.015;
      piece("combine", q, 0, 0, 1.15, { y: shake });
      const nose = q.th + 1.15;
      R.draw(stage("spool"), {
        x: q.x + SIN(nose) * 4.6,
        y: 1.2,
        z: q.z + COS(nose) * 4.6,
        yaw: nose,
        pitch: t * 3,
        gloss: 0,
        both: true,
      });
      if (near < 200)
        for (let k = 0; k < 12; k++) {
          const u = (t * 0.45 + k / 12) % 1;
          sprite(
            q.x - SIN(nose) * (3 + u * 9) + SIN(k * 5) * u * 3,
            1 + u * 3,
            q.z - COS(nose) * (3 + u * 9),
            0.8 + u * 2.6,
            [0.72, 0.6, 0.4],
            0.3 * (1 - u),
          );
        }
      // the egrets that walk behind it take off all at once
      const { me } = S;
      const gone = once(m, "fly", Math.hypot(me.x - q.x, me.z - q.z) < 42 && me.v > 8, () => sound("wings"));
      for (let k = 0; k < 13; k++) {
        const a = k * 2.4;
        const p = inScene(q, SIN(a) * (3.5 + (k % 4) * 1.6), 3 + COS(a) * (2.5 + (k % 3) * 1.8));
        const fly = Math.max(0, gone - k * 0.05);
        if (gone > 14) continue;
        const dir = q.th + SIN(k * 3.3) * 0.9 + fly * 0.25;
        const go = fly * (5 + (k % 3));
        const o = {
          x: p.x + SIN(dir) * go,
          z: p.z + COS(dir) * go,
          y: 0.42 + fly * (2.6 + (k % 4) * 0.5),
          yaw: gone >= 0 ? dir : a + SIN(t * 0.6 + k),
        };
        if (!shows(o, 200, 2)) continue;
        R.draw(stage("egret"), {
          ...o,
          s: 1.25,
          gloss: 0,
          pitch: gone < 0 ? Math.max(0, SIN(t * 2 + k * 2)) * 0.6 : 0,
        });
        R.draw(stage("wings"), {
          ...o,
          s: 1.25,
          sy: gone >= 0 ? 1.7 * SIN(t * 15 + k) : -0.35,
          sx: gone >= 0 ? 1.25 : 0.4,
          gloss: 0,
          both: true,
        });
      }
    },

    /** Kites that look like the cars of the fleet. */
    kites(q, t) {
      piece("campKids", q, 0, -6);
      Object.values(models)
        .filter((_, i) => (i + q.id) % 2 === 0)
        .slice(0, 4)
        .forEach((m, i) => {
          const hand = inScene(q, (i - 1.5) * 3, 3 + (i % 2));
          const u = (i - 1.5) * 6 + SIN(t * 0.7 + i * 2) * 2.5;
          const p = { ...inScene(q, u, -7 - i), y: 12 + i * 2.6 + SIN(t * 1.1 + i) * 1.4 };
          const o = {
            ...p,
            yaw: q.th + SIN(t + i) * 0.4,
            pitch: 1.05 + SIN(t * 1.6 + i) * 0.15,
            roll: SIN(t * 1.3 + i * 2) * 0.35,
          };
          drawCarModel(R, m, {
            ...o,
            s: 1.05,
            color: [0xd8483a, 0xe0a62c, 0x2f8f6a, 0x7a4fa0][i],
            flag: null,
            plain: true,
            far: true,
          });
          rod({ ...hand, y: 1.7 }, p, 0.02, [0.95, 0.95, 0.9]);
          for (let k = 1; k < 9; k++) tail(p, o, k, t, i);
        });
    },

    pool(q, t, near) {
      piece("pool", q);
      // cannonballs: along the board, up, and down
      const u = (t * 0.42 + q.id * 0.3) % 1;
      const jump =
        u < 0.35
          ? { x: -7 + u * 6, y: 3.65 }
          : { x: -4.9 + (u - 0.35) * 7, y: 3.65 + 9 * (u - 0.35) - 62 * (u - 0.35) ** 2 };
      if (u < 0.35) piece("rider1", q, jump.x, -2.4, Math.PI / 2, { y: 3.28 });
      else if (jump.y > 0.2) piece("bomb", q, jump.x, -2.4, Math.PI / 2, { y: jump.y, pitch: u * 14 });
      else if (near < 170) {
        const a = u - 0.7;
        for (let k = 0; k < 26; k++) {
          const w = k * 0.2417;
          const v = 5 + (k % 5) * 2;
          const y = 0.3 + (8 + (k % 7)) * a * 3 - 60 * a * a;
          if (y > 0.2 && a > 0)
            smoke(q, -2.5 + COS(w) * a * v * 2, y, -2.4 + SIN(w) * a * v * 2, 0.28, [0.85, 0.95, 1], 0.85);
        }
      }
    },

    /** The car that nobody brought back: weeds up to the doors, an owl on the roof, and the hazard lights still blinking. */
    lost(q, t) {
      const at = inScene(q, 0, RULES.lost.w);
      const m = models[["bruno", "rita", "shrek"][q.id % 3]];
      const o = { x: at.x, y: -0.06, z: at.z, yaw: q.th + 1.9, s: 0.92 };
      drawCarModel(R, m, {
        ...o,
        roll: 0.05,
        color: 0x9db2a5,
        flag: null,
        plain: true,
        dirt: 0.8,
        far: far(at) > 40,
        t,
      });
      R.draw(stage("weeds"), { ...o, gloss: 0, both: true });
      if (SIN(t * 6) < 0 && !q.found) return;
      for (const e of [-1, 1])
        for (const z of [-1.9, 1.9])
          glow(
            at.x + COS(o.yaw) * e * 0.62 + SIN(o.yaw) * z,
            0.68,
            at.z - SIN(o.yaw) * e * 0.62 + COS(o.yaw) * z,
            0.6,
            q.found ? [0.4, 1, 0.5] : [1, 0.55, 0.1],
            0.95,
          );
      glow(at.x, 2.6, at.z, 1.5, [1, 0.8, 0.4], q.found ? 0 : 0.22);
    },

    judges(q, t, near) {
      piece("judges", q);
      const show = S.me.shows?.[q.id];
      if (near > 120 || !show || ahead(T, q.s, S.me.s) > 30) return;
      cards ||= picture(1024, 128, (g) => {
        for (let n = 1; n <= 10; n++) {
          g.fillStyle = n > 8 ? "#ffd75a" : "#fbf8ee";
          g.fillRect((n - 1) * 102.4, 0, 102.4, 128);
          g.fillStyle = "#1a1a1a";
          font(g, n === 10 ? 74 : 92);
          g.fillText(String(n), (n - 0.5) * 102.4, 68);
        }
      });
      const m = memory(q);
      m.up = Math.min(1, (m.up || 0) + S.dt * 3);
      [show.mark, clamp(show.mark + (show.mark > 5 ? 1 : -1), 1, 10), Math.max(1, Math.min(4, show.mark - 3))].forEach(
        (n, k) => {
          const p = inScene(q, (k - 1) * 1.25, 0.35);
          const o = { ...p, y: BIG * (1.2 + m.up * 1.25) + 0.05 * SIN(t * 8 + k), yaw: q.th };
          R.draw(cardMesh(n), {
            ...o,
            s: 1.25,
            mat: MAT.built,
            tex: cards,
            gloss: 0,
            both: true,
            tint: [1.25, 1.25, 1.25],
          });
        },
      );
    },

    signs(q) {
      const m = memory(q);
      const { race, me } = S;
      const to = ahead(T, me.s, q.s);
      if (!m.tex && to < 260 && to > -90)
        m.tex = boardLines(race, me, q).map((line) =>
          picture(512, 256, (g) => {
            g.fillStyle = "#e9dcb8";
            g.fillRect(0, 0, 512, 256);
            g.strokeStyle = "#8a5a2c";
            g.lineWidth = 12;
            g.strokeRect(8, 8, 496, 240);
            g.fillStyle = "#26364a";
            const rows = line.split("|");
            let size = rows.length > 1 ? 92 : 108;
            font(g, size);
            while (rows.some((r) => g.measureText(r).width > 460)) font(g, (size -= 4));
            rows.forEach((r, i) => g.fillText(r, 256, 134 + (i - (rows.length - 1) / 2) * size * 1.08));
          }),
        );
      boardsOf(T, q).forEach((p, i) => {
        if (!shows(p, 260, 3)) return;
        const o = { x: p.x, z: p.z, yaw: p.th + Math.PI - q.side * 0.2, s: 1.35, gloss: 0 };
        R.draw(stage("board"), { ...o, both: true });
        if (m.tex)
          R.draw(stage("boardText"), {
            ...o,
            y: 2.15 * 1.35,
            mat: MAT.built,
            tex: m.tex[i],
            tint: [1.15, 1.15, 1.15],
            both: true,
          });
      });
    },

    /** They graze until somebody comes, race along for a while, and win. */
    gazelles(q, t) {
      const m = memory(q);
      const { me } = S;
      const to = ahead(T, me.s, q.s - STRIP.long / 2);
      if (m.s === undefined) m.s = q.s - STRIP.long / 2 + 12;
      const end = q.s + STRIP.long / 2 - 8;
      const run = to < 14 && ahead(T, m.s, end) > 1 && me.v > 6;
      m.v =
        (m.v || 0) +
        ((run ? clamp(me.v * 0.96 + (ahead(T, m.s, me.s) + 11) * 0.8, 9, 33) : 0) - (m.v || 0)) *
          Math.min(1, S.dt * 2.4);
      m.s += Math.max(0, Math.min(m.v * S.dt, ahead(T, m.s, end)));
      for (let k = 0; k < 5; k++) {
        const p = T.on(m.s - k * 2.1 + SIN(k * 5) * 1.5, q.d + ((k % 3) - 1) * 2.4 * q.side);
        if (!shows(p, 230, 3)) continue;
        const beat = t * 9 + k * 1.7;
        const air = Math.abs(SIN(beat / 2));
        const fast = clamp(m.v / 12, 0, 1);
        R.draw(stage(fast > 0.2 && air > 0.55 ? "gazelle" : "gazelle2"), {
          x: p.x,
          z: p.z,
          y: air * 0.95 * fast,
          yaw: p.th + (fast < 0.1 ? SIN(k * 9) * 1.5 : 0),
          pitch: -COS(beat / 2) * Math.sign(SIN(beat / 2)) * 0.22 * fast,
          s: 1.25,
          gloss: 0,
        });
      }
    },
  };
  const dirX = (p, along, cross) => p.tx * along + p.rx * cross;
  const dirZ = (p, along, cross) => p.tz * along + p.rz * cross;
  const cardMeshes = [];
  const cardMesh = (n) =>
    (cardMeshes[n] ||= (() => {
      const m = new MB();
      const v = (x, y, u, w) =>
        m.v.push({ p: [x * 0.36, y * 0.44, 0], n: [0, 0, 1], c: [1, 1, 1], u: [(n - 1 + u) / 10, w] });
      for (const a of [
        [-1, -1, 0, 1],
        [1, -1, 1, 1],
        [1, 1, 1, 0],
        [-1, -1, 0, 1],
        [1, 1, 1, 0],
        [-1, 1, 0, 0],
      ])
        v(...a);
      return R.upload(m);
    })());
  /** The tail of a kite. */
  const tail = (p, o, k, t, i) =>
    sprite(
      p.x - SIN(o.yaw) * (1.6 + k * 0.6),
      p.y - k * 0.42 + SIN(t * 4 + k * 0.8 + i) * 0.25,
      p.z - COS(o.yaw) * (1.6 + k * 0.6),
      0.2,
      RAINBOW[(k + i) % 6],
      0.95,
    );
  /** A line from a to b. */
  function rod(a, b, r, tint) {
    const d = [b.x - a.x, b.y - a.y, b.z - a.z];
    const l = Math.hypot(...d);
    R.draw(stage("rod"), {
      x: a.x,
      y: a.y,
      z: a.z,
      yaw: Math.atan2(d[0], d[2]),
      pitch: -Math.asin(d[1] / l),
      sx: r * 2,
      sy: r * 2,
      sz: l,
      tint,
      gloss: 0.2,
      loose: false,
      both: true,
    });
  }

  // ---------- the sky ----------
  function birds(sky, t) {
    for (const b of sky) {
      const at = T.on(b.s, b.side * 95);
      const d = far(at);
      if (d > 430) continue;
      const base = R.groundAt(R.camPos[0], R.camPos[2]);
      const o = { mat: MAT.plain, gloss: 0, both: true, loose: true, haze: 900 };
      if (b.kind === "storks")
        // a column of warm air: they turn in it without a beat of their wings
        for (let k = 0; k < 4; k++)
          R.draw(stage("storks"), {
            ...o,
            x: at.x + SIN(k * 2) * 5,
            z: at.z + COS(k * 2) * 5,
            y: base + 24 + k * 13 + SIN(t * 0.2 + k) * 3,
            yaw: (t * 0.33 + k * 1.3 + b.seed) * 1,
            s: 1.5 + k * 0.15,
          });
      if (b.kind === "cranes")
        for (let k = 0; k < 2; k++) {
          const u = (((t + b.seed) * 11 + k * 60) % 420) - 210;
          const th = at.th + b.side * 0.9;
          R.draw(stage("cranes"), {
            ...o,
            x: at.x + SIN(th) * u + k * 25,
            z: at.z + COS(th) * u,
            y: base + 40 + k * 9,
            yaw: th,
            sy: 1.6 * SIN(t * 4.4 + k * 2),
            sx: 1.1,
            sz: 1.1,
          });
        }
      if (b.kind === "starlings")
        for (let k = 0; k < 7; k++) {
          // one cloud that folds, stretches and pours itself through the air
          const w = t * 0.55 + b.seed;
          const x = SIN(w + k * 0.55) * 26 + SIN(w * 1.7 + k) * 8;
          const y = 30 + SIN(w * 1.3 + k * 0.8) * 11;
          const z = COS(w * 0.8 + k * 0.5) * 20;
          R.draw(stage("starlings"), {
            ...o,
            x: at.x + x,
            y: base + y,
            z: at.z + z,
            yaw: w + k,
            roll: SIN(w * 1.9 + k) * 1.2,
            sx: 1.15 + 0.6 * SIN(w * 2.1 + k),
            sy: 0.6 + 0.35 * SIN(w * 2.7 + k * 1.4),
            sz: 1.2 + 0.5 * COS(w * 1.6 + k),
          });
        }
    }
  }

  /** Trees where this race has no scene. One buffer for all races: nothing is thrown away while a picture is being drawn. */
  function plant(list) {
    const m = new MB();
    for (const g of list) {
      const [i, j] = TREES[g.kind];
      const s = TALL[g.kind] * g.s;
      const v = (x, y, u, w) => ({
        p: [g.x, -0.1, g.z],
        n: [0, 1, 0],
        o: [x * s, y * s, 0],
        c: [0.95, 0.95, 0.92],
        u: [(i + u) / 4, (j + w) / 4],
      });
      const V = [v(-0.5, 0, 0.01, 0.99), v(0.5, 0, 0.99, 0.99), v(0.5, 1, 0.99, 0.01), v(-0.5, 1, 0.01, 0.01)];
      for (const k of [0, 1, 2, 0, 2, 3]) m.v.push(V[k]);
    }
    if (m.v.length) R.write(groves, 0, m.v.slice(0, GROVES));
    groves.count = Math.min(GROVES, m.v.length);
  }

  return {
    /** Before drawing: whose race, who is looked at. */
    look(race, me, dt) {
      const key = `${race.seed} ${T.name}`;
      if (S.key !== key || S.deal !== race.scenes) {
        for (const m of Object.values(S.seen)) for (const x of m.tex || []) R.gl.deleteTexture(x);
        Object.assign(S, { key, deal: race.scenes, seen: {} });
        plant(race.groves || []);
      }
      Object.assign(S, { race, me, dt });
    },
    shadows() {
      for (const q of S.race.scenes) {
        if (!shows(q, 100)) continue;
        if (["camp", "wedding", "cinema"].includes(q.kind)) piece(q.kind, q, 0, 0, 0, flat);
        if (q.kind === "harvest") piece("combine", q, 0, 0, 1.15, flat);
        if (q.kind === "judges") piece("judges", q, 0, 0, 0, flat);
        if (q.kind === "bales")
          for (const p of q.pins) if (p.down <= 0) R.draw(stage("doll"), { x: p.x, z: p.z, yaw: q.th, ...flat });
      }
    },
    draw() {
      const { race } = S;
      if (groves.count) R.draw(groves, { mat: MAT.leaf, tex: tex.tree });
      for (const q of race.scenes) {
        const long = q.room === "strip";
        const near = far(q);
        if (near > 300 || (!long && !R.sees(q.x, q.z, 28))) continue;
        DRAW[q.kind](q, G.t, near);
      }
      birds(race.sky || [], G.t);
    },
    stage,
    rod,
  };
}
