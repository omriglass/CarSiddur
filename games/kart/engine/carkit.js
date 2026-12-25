// The car generator: a real car from traced numbers (docs/KART_DESIGN_2026-12.md §5.1).
// A spec gives measured curves along the car (heights and half-widths, in metres, at positions traced in pixels from a side
// view) and paints windows, lamps and gaps on side / top / front / rear views in the pixels of the reference drawing. The kit
// lofts a smooth body through cross-sections, cuts the wheel arches and projects the paint on it. Model: metres, nose at +z.
import { MAT, MB, rgb } from "./gl.js";
import {
  PART,
  buildArches,
  buildBones,
  buildCabin,
  buildMirror,
  buildWheel,
  describeCar,
  doorsOf,
  paintSwatches,
} from "./carparts.js";
import { FINISH, PANES, PLATE, makeAddons, rimOf, under } from "./addons.js";
import { buildBack } from "./stickers.js";
import { buildHen, buildLoad } from "./susita.js";
import { PRISM, hexOf } from "../race/mods.js";

/** Smooth curve through [x, y] points that never overshoots (monotone cubic). */
export function curve(P) {
  const n = P.length,
    d = [],
    m = [];
  for (let i = 0; i < n - 1; i++) d.push((P[i + 1][1] - P[i][1]) / (P[i + 1][0] - P[i][0]));
  for (let i = 0; i < n; i++)
    m.push(
      i === 0 ? d[0] : i === n - 1 ? d[n - 2] : d[i - 1] * d[i] <= 0 ? 0 : (2 * d[i - 1] * d[i]) / (d[i - 1] + d[i]),
    );
  return (x) => {
    if (x <= P[0][0]) return P[0][1];
    if (x >= P[n - 1][0]) return P[n - 1][1];
    let i = 0;
    while (x > P[i + 1][0]) i++;
    const h = P[i + 1][0] - P[i][0],
      t = (x - P[i][0]) / h,
      t2 = t * t,
      t3 = t2 * t;
    return (
      (2 * t3 - 3 * t2 + 1) * P[i][1] +
      (t3 - 2 * t2 + t) * h * m[i] +
      (-2 * t3 + 3 * t2) * P[i + 1][1] +
      (t3 - t2) * h * m[i + 1]
    );
  };
}
const clamp01 = (v) => Math.max(0, Math.min(1, v)),
  ease = (v) => {
    const t = clamp01(v);
    return t * t * (3 - 2 * t);
  };
const lerp = (a, b, t) => a + (b - a) * t,
  SZ = 1024;
// where each painted view sits in the 1024² picture; top, front and rear are painted as one half and mirrored
const BOX = {
  side: [2, 2, 1020, 384],
  top: [2, 402, 1020, 198],
  front: [14, 606, 270, 414],
  rear: [312, 606, 270, 414],
  wheel: [600, 606, 260, 260],
};

/**
 * The painted picture. Every painter draws in the pixel coordinates of its own reference view.
 * wrap: a ctx that changes the colours on the way (see describeCar); base: a colour under everything; q: sharper than 1024 pixels;
 * below(g, view, w, h, geo): something painted on the bare lacquer first (decals.js, which also says what geo is).
 */
export function paintCar(spec, wrap = null, base = null, q = 1, below = null) {
  const c = document.createElement("canvas");
  c.width = c.height = Math.round(SZ * q);
  const g = c.getContext("2d"),
    V = spec.views;
  g.scale(q, q);
  if (base) {
    g.fillStyle = base;
    g.fillRect(0, 0, SZ, SZ);
  }
  // the half views are painted once more mirrored, a few pixels over the middle, so that no seam shows there
  const side = V.side;
  const [top, wide] = [curve(spec.curves.top), curve(spec.curves.half)];
  const along = (f) => (a) => f(Math.max(side.x0 + 1, Math.min(side.x0 + side.w - 1, side.x0 + a * side.k)));
  const geo = { L: side.w / side.k, H: along(top), W: along(wide), half: spec.halfW, front: spec.ends.front, rear: spec.ends.rear }; // prettier-ignore
  const view = (name, x0, y0, w, h, draw, up) => {
    const [bx, by, bw, bh] = BOX[name],
      mx = name === "front" || name === "rear" ? 12 : 0,
      my = name === "top" ? 12 : 0;
    g.save();
    g.beginPath();
    g.rect(bx - mx, by - my, bw + mx, bh + my);
    g.clip();
    g.translate(bx, by);
    g.scale(bw / w, bh / h);
    g.lineJoin = g.lineCap = "round";
    for (const flip of mx || my ? [1, 0] : [0]) {
      g.save();
      if (flip) g.scale(mx ? -1 : 1, my ? -1 : 1);
      g.beginPath();
      if (mx) g.rect(-1, 0, w, h);
      else if (my) g.rect(0, -1, w, h);
      else g.rect(0, 0, w, h);
      g.clip();
      if (below && name !== "wheel") {
        g.save();
        below(g, name, w, h, { ...geo, k: name === "front" ? V.front.k : name === "rear" ? V.rear.k : side.k });
        g.restore();
      }
      if (up) {
        g.translate(-x0, h);
        g.scale(1, -1);
      } else g.translate(-x0, -y0);
      draw(wrap ? wrap(g, name) : g);
      g.restore();
    }
    g.restore();
  };
  const s = V.side,
    f = V.front,
    r = V.rear;
  view("side", s.x0, s.ground - s.h, s.w, s.h, spec.paint.side, s.up);
  view("top", s.x0, 0, s.w, spec.halfW * s.k, spec.paint.top);
  view("front", f.cx, f.ground - f.h, spec.halfW * f.k, f.h, spec.paint.front, f.up);
  view("rear", r.cx, r.ground - r.h, spec.halfW * r.k, r.h, spec.paint.rear, r.up);
  view("wheel", -1, -1, 2, 2, spec.paint.wheel);
  if (!wrap && !base) paintSwatches(g, BOX.wheel);
  return c;
}

/** Cut a mesh with planes [nx, ny, nz, d]: what lies inside all of them (n·p > d), and the rest. */
function cut(v, planes) {
  const part = (P, h, keep) => {
    const o = [];
    P.forEach((a, i) => {
      const b = P[(i + 1) % P.length],
        p = h(a) * keep,
        q = h(b) * keep;
      if (p >= 0) o.push(a);
      if (p * q < 0) {
        const t = p / (p - q),
          m = (k) => a[k].map((x, n) => lerp(x, b[k][n], t));
        o.push({ p: m("p"), n: m("n"), c: a.c, u: m("u") });
      }
    });
    return o;
  };
  const ins = [],
    rest = [],
    fan = (to, P) => {
      for (let i = 1; i < P.length - 1; i++) to.push(P[0], P[i], P[i + 1]);
    };
  for (let i = 0; i < v.length; i += 3) {
    let P = v.slice(i, i + 3);
    for (const [x, y, z, d] of planes) {
      if (P.length < 3) break;
      const h = (q) => q.p[0] * x + q.p[1] * y + q.p[2] * z - d;
      fan(rest, part(P, h, -1));
      P = part(P, h, 1);
    }
    fan(ins, P);
  }
  return [ins, rest];
}
/** A door that opens: a piece cut out of the body, the body without it, and the dark inside that shows through the hole. at = the hinge. */
function buildDoor(R, spec, mb, zOf) {
  const D = spec.door;
  if (!D) return null;
  const at = [0, D.at[1], zOf(D.at[0])],
    z = D.z.map(zOf),
    planes = [
      [1, 0, 0, -D.half],
      [-1, 0, 0, -D.half],
      [0, 0, -1, -z[0]],
      [0, 0, 1, z[1]],
      [0, 1, 0, D.low],
    ],
    [lid, rest] = cut(mb.v, planes);
  const back = (v, c, k = 0) => {
      const o = [];
      for (let i = 0; i < v.length; i += 3)
        for (const j of [0, 2, 1]) {
          const q = v[i + j];
          o.push({ p: q.p.map((x, n) => x - q.n[n] * k), n: q.n.map((x) => -x), c });
        }
      return o;
    },
    put = (v) => {
      const m = new MB();
      m.v = v;
      return R.upload(m);
    },
    local = (v) => v.map((q) => ({ ...q, p: q.p.map((x, n) => x - at[n]) }));
  const room = new MB(),
    k = rgb(0x1a1c20),
    [r0, r1, floor] = D.room,
    a = zOf(r0),
    b = zOf(r1);
  room.box(
    0,
    floor - 0.05,
    (a + b) / 2,
    spec.halfW * (D.kind === "boot" ? 0.7 : 0.84),
    0.05,
    (a - b) / 2,
    rgb(0x24272c),
  );
  // the wheels stand up into the boot on both sides
  if (D.kind === "boot")
    for (const e of [-1, 1])
      room.box(e * spec.halfW * 0.78, floor - 0.2, zOf(spec.axles[1]), spec.halfW * 0.17, spec.arch.y + spec.arch.r + 0.23 - floor, spec.arch.r + 0.04, rgb(0x1b1d21)); // prettier-ignore
  return {
    kind: D.kind,
    slide: D.slide || 0,
    at,
    body: put(rest),
    lid: put(local(lid)),
    lining: put(local(back(lid, rgb(0x2a2d31), 0.02))),
    inner: put(
      back(rest, k).filter((q, i, v) => {
        const n = i - (i % 3);
        return v[n].p[2] > b - 0.6 && v[n].p[2] < a + 0.2 && v[n].p[1] > floor - 0.15;
      }),
    ),
    room: R.upload(room),
  };
}

/** far = a light copy (about a tenth of the triangles) for cars in the distance. */
export function buildBody(spec, far = false) {
  const S = spec.views.side,
    K = S.k,
    L = S.w / K,
    F = {};
  for (const [k, p] of Object.entries(spec.curves)) F[k] = curve(p);
  const zOf = (X) => L / 2 - (X - S.x0) / K,
    arch = spec.arch,
    A = spec.axles;
  // stations along the car: even steps, plus a dense run over each wheel arch so that the cut is round
  const X = new Set();
  for (let x = S.x0 + 1; x < S.x0 + S.w - 1; x += (far ? 0.26 : 0.078) * K) X.add(x);
  if (!far) for (const x of spec.stations || []) X.add(x);
  for (const a of A) for (let t = 0, n = far ? 6 : 18; t <= n; t++) X.add(a + Math.cos((t / n) * Math.PI) * arch.r * K);
  const xs = [...X].sort((a, b) => a - b).filter((v, i, q) => !i || v - q[i - 1] > 0.0036 * K);
  const SUB = far ? 1 : 3,
    ringAt = (x) => {
      const top = F.top(x),
        W = F.half(x);
      let b = F.bottom(x);
      for (const a of A) {
        const d = (x - a) / K;
        if (Math.abs(d) < arch.r) b = Math.max(b, arch.y + Math.sqrt(arch.r * arch.r - d * d));
      }
      const sy = Math.max(b + 0.02, Math.min(F.shoulderY(x), top - 0.015)),
        ry = Math.max(sy + 0.004, top - F.crown(x)),
        sw = Math.min(W, F.shoulder(x)),
        rw = Math.min(sw, F.rail(x));
      const P = [
        [W * 0.95, b],
        [W * 0.99, lerp(b, sy, 0.22)],
        [W, lerp(b, sy, 0.55)],
        [lerp(W, sw, 0.35), lerp(b, sy, 0.84)],
        [sw, sy],
        [lerp(sw, rw, 0.52) + 0.012, lerp(sy, ry, 0.52)],
        [rw, ry],
        [rw * 0.62, lerp(ry, top, 0.68)],
        [0, top],
      ];
      const R = [],
        n = P.length;
      for (let i = 0; i < n - 1; i++) {
        const a = P[Math.max(0, i - 1)],
          p = P[i],
          q = P[i + 1],
          d = P[Math.min(n - 1, i + 2)];
        for (let k = 0; k < SUB; k++) {
          const t = k / SUB,
            t2 = t * t,
            t3 = t2 * t,
            T = spec.tension ?? 0.35,
            f = (u) =>
              (2 * t3 - 3 * t2 + 1) * p[u] +
              (t3 - 2 * t2 + t) * T * (q[u] - a[u]) +
              (-2 * t3 + 3 * t2) * q[u] +
              (t3 - t2) * T * (d[u] - p[u]);
          R.push([f(0), f(1)]);
        }
      }
      R.push(P[n - 1]);
      // the ends are rounded seen from above
      const e = spec.ends,
        fr = Math.max(0, 1 - (x - S.x0) / e.frontLen),
        re = Math.max(0, 1 - (S.x0 + S.w - x) / e.rearLen),
        z = zOf(x);
      return R.map(([px, py]) => {
        const q = Math.pow(Math.min(1, px / W), 2.6);
        return [px, py, z - e.front * q * Math.pow(fr, 1.4) + e.rear * q * Math.pow(re, 1.4)];
      });
    };
  const G = xs.map(ringAt),
    m = G[0].length,
    mb = new MB();
  // smooth normals over the grid (right half; the left is mirrored)
  const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]],
    nrm = (a) => {
      const l = Math.hypot(...a) || 1;
      return a.map((v) => v / l);
    },
    cr = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
  const N = G.map((R, i) =>
    R.map((p, j) => {
      const a = G[Math.max(0, i - 1)][j],
        b = G[Math.min(G.length - 1, i + 1)][j],
        c = R[Math.max(0, j - 1)],
        d = R[Math.min(m - 1, j + 1)];
      let n = nrm(cr(sub(d, c), sub(a, b)));
      if (j === m - 1) n = nrm([0, n[1], n[2]]);
      return n;
    }),
  );
  const f = spec.views.front,
    r = spec.views.rear,
    put = (box, u, v) => {
      const [bx, by, bw, bh] = BOX[box];
      return [(bx + Math.max(0, Math.min(0.998, u)) * bw) / SZ, (by + Math.max(0, Math.min(0.998, v)) * bh) / SZ];
    };
  const uv = (p, face) => {
    const x = Math.abs(p[0]);
    return face === "side"
      ? put("side", (L / 2 - p[2]) / L, 1 - (p[1] * K) / S.h)
      : face === "top"
        ? put("top", (L / 2 - p[2]) / L, x / spec.halfW)
        : face === "front"
          ? put("front", x / spec.halfW, 1 - (p[1] * f.k) / f.h)
          : put("rear", x / spec.halfW, 1 - (p[1] * r.k) / r.h);
  };
  const tri = (a, b, c, na, nb, nc, j = 0) => {
    const n = nrm(cr(sub(b, a), sub(c, a))),
      s = n[0] * na[0] + n[1] * na[1] + n[2] * na[2] < 0;
    if (!isFinite(n[0])) return;
    // Which painted view covers this triangle? Decided from the smooth normals, so that the borders between views are clean.
    // Near the ends the front and rear views reach far round the corners (lamps); away from them they are not used at all.
    // Elsewhere the side view covers everything up to the roof edge, except where the body lies flat (bonnet, boot lid).
    const k = nrm([na[0] + nb[0] + nc[0], na[1] + nb[1] + nc[1], na[2] + nb[2] + nc[2]]),
      mz = (a[2] + b[2] + c[2]) / 3,
      near = L / 2 - Math.abs(mz) < (mz > 0 ? spec.ends.frontZone : spec.ends.rearZone);
    const fx = Math.abs(k[0]),
      fy = Math.abs(k[1]),
      fz = Math.abs(k[2]),
      end = near && fz * 1.8 > fx && fz * 2.3 > fy && k[2] * mz > 0,
      face = end ? (mz > 0 ? "front" : "rear") : j < 4 * SUB || (j < 6 * SUB && fx > fy * 0.55) ? "side" : "top";
    const vs = [
      [a, na],
      [b, nb],
      [c, nc],
    ].map(([p, q]) => ({ p, n: q, c: [1, 1, 1], u: uv(p, face) }));
    const flip = (v) => ({ p: [-v.p[0], v.p[1], v.p[2]], n: [-v.n[0], v.n[1], v.n[2]], c: v.c, u: v.u });
    const o = s ? [vs[0], vs[2], vs[1]] : vs;
    mb.v.push(...o, flip(o[0]), flip(o[2]), flip(o[1]));
  };
  for (let i = 0; i < G.length - 1; i++)
    for (let j = 0; j < m - 1; j++) {
      const a = G[i][j],
        b = G[i + 1][j],
        c = G[i + 1][j + 1],
        d = G[i][j + 1],
        n = N;
      tri(a, b, c, n[i][j], n[i + 1][j], n[i + 1][j + 1], j);
      tri(a, c, d, n[i][j], n[i + 1][j + 1], n[i][j + 1], j);
    }
  // the two ends are closed with a rounded cap
  for (const [i, z, e] of [
    [0, 1, spec.ends.front],
    [G.length - 1, -1, spec.ends.rear],
  ]) {
    const R = G[i],
      W = F.half(xs[i]),
      zm = R[m - 1][2],
      at = (j, t) => {
        const x = R[j][0] * t,
          q = Math.min(1, x / W);
        return [[x, R[j][1], zm + (R[j][2] - zm) * Math.pow(t, 2.6)], nrm([((e * 2.6) / W) * Math.pow(q, 1.6), 0, z])];
      };
    for (let j = 0; j < m - 1; j++)
      for (let k = 0; k < 6; k++) {
        const a = at(j, k / 6),
          b = at(j, (k + 1) / 6),
          c = at(j + 1, (k + 1) / 6),
          d = at(j + 1, k / 6);
        tri(a[0], b[0], c[0], a[1], b[1], c[1]);
        tri(a[0], c[0], d[0], a[1], c[1], d[1]);
      }
  }
  return { mb, L, zOf, F };
}

/** Turned as the shader turns things: first pitch, then roll, then yaw. */
export function turned([x, y, z], { yaw = 0, pitch = 0, roll = 0 }) {
  const [cp, sp, cr, sr, c, s] = [
    Math.cos(pitch),
    Math.sin(pitch),
    Math.cos(roll),
    Math.sin(roll),
    Math.cos(yaw),
    Math.sin(yaw),
  ];
  const [b, d] = [y * cp - z * sp, y * sp + z * cp];
  const [u, v] = [x * cr - b * sr, x * sr + b * cr];
  return [u * c + d * s, v, -u * s + d * c];
}
/** Every triangle looks the way its normals say. */
function orient(mb) {
  const { v } = mb;
  for (let i = 0; i < v.length; i += 3) {
    const [a, b, c] = [v[i], v[i + 1], v[i + 2]];
    const p = [0, 1, 2].map((k) => b.p[k] - a.p[k]);
    const q = [0, 1, 2].map((k) => c.p[k] - a.p[k]);
    const n = [p[1] * q[2] - p[2] * q[1], p[2] * q[0] - p[0] * q[2], p[0] * q[1] - p[1] * q[0]];
    if ([0, 1, 2].reduce((s, k) => s + n[k] * (a.n[k] + b.n[k] + c.n[k]), 0) < 0) [v[i + 1], v[i + 2]] = [c, b];
  }
  return mb;
}
const flipped = (mb) => {
  const m = new MB();
  m.v = mb.v.map((q) => ({ ...q, p: [-q.p[0], q.p[1], q.p[2]], n: [-q.n[0], q.n[1], q.n[2]] }));
  return m;
};
/** For every triangle of a body: which parts it touches, as bits (1 << number), and bit 0 when it touches glass. */
function sortOut(v, matter, parts) {
  const out = new Uint8Array(v.length / 3);
  const N = 4;
  for (let i = 0; i < v.length; i += 3) {
    const [a, b, c] = [v[i].u, v[i + 1].u, v[i + 2].u];
    let bits = 0;
    for (let p = 0; p <= N; p++)
      for (let q = 0; p + q <= N; q++) {
        const [k, l, m] = [p / N, q / N, (N - p - q) / N];
        const x = Math.min(SZ - 1, ((a[0] * k + b[0] * l + c[0] * m) * SZ) | 0);
        const y = Math.min(SZ - 1, ((a[1] * k + b[1] * l + c[1] * m) * SZ) | 0);
        const o = (y * SZ + x) * 4;
        if (matter[o] > 100) bits |= 1;
        if (parts[o]) bits |= 1 << Math.round(parts[o] / 40);
      }
    out[i / 3] = bits;
  }
  return out;
}
const picked = (bits, is) => {
  const L = [];
  for (let i = 0; i < bits.length; i++) if (is(bits[i], i)) L.push(i);
  return L;
};
/** The parts of a body that can come off, each with the place it hangs from. */
function buildPieces(share, bits, spec, mb, zOf, F) {
  const D = doorsOf(spec);
  const V = spec.views.side;
  const at = (cm) => zOf(V.x0 + (cm / 100) * V.k);
  const W = spec.halfW;
  const list = {
    doorFL: [PART.doorF, 1, [W * 0.96, 0.6, at(D.a[2][0])]],
    doorFR: [PART.doorF, -1, [-W * 0.96, 0.6, at(D.a[2][0])]],
    doorRL: [PART.doorR, 1, [W * 0.96, 0.6, at(D.b[2][0])]],
    doorRR: [PART.doorR, -1, [-W * 0.96, 0.6, at(D.b[2][0])]],
    bumperF: [PART.bumperF, 0, [W * 0.8, D.front / 100, at(40)]],
    bumperR: [PART.bumperR, 0, [W * 0.8, D.rear / 100, at((V.w / V.k) * 100 - 30)]],
    bonnet: [PART.bonnet, 0, [0, F.top(V.x0 + (D.bonnet / 100) * V.k), at(D.bonnet)]],
  };
  const out = {};
  for (const [k, [id, side, hinge]] of Object.entries(list)) {
    const T3 = picked(bits, (q, i) => q & (1 << id) && (!side || mb.v[i * 3].p[0] * side + mb.v[i * 3 + 1].p[0] * side > 0)); // prettier-ignore
    const lo = [9, 9, 9];
    const hi = [-9, -9, -9];
    for (const i of T3)
      for (let q = i * 3; q < i * 3 + 3; q++)
        for (let n = 0; n < 3; n++) {
          lo[n] = Math.min(lo[n], mb.v[q].p[n]);
          hi[n] = Math.max(hi[n], mb.v[q].p[n]);
        }
    out[k] = { id, mesh: share.part(T3), hinge, mid: lo.map((v, n) => (v + hi[n]) / 2) };
  }
  return out;
}

/** The body and everything on it; two cars of one model share it. */
const BUILT = new Map();
export function buildCarModel(R, spec, name) {
  if (!BUILT.has(spec)) BUILT.set(spec, buildShape(R, spec));
  const g = plateOf(name);
  const shape = BUILT.get(spec);
  return { ...shape, name: R.texture(g, true), looks: shape.looks };
}
/** The number plate carries the car's name. */
function plateOf(name) {
  const pc = document.createElement("canvas");
  pc.width = 256;
  pc.height = 64;
  const g = pc.getContext("2d");
  g.fillStyle = "#f5c518";
  g.fillRect(0, 0, 256, 64);
  g.strokeStyle = "#1a1a1a";
  g.lineWidth = 5;
  g.strokeRect(3, 3, 250, 58);
  g.fillStyle = "#1a1a1a";
  g.font = '800 46px "Noto Sans Hebrew","Arial Hebrew",Arial,sans-serif';
  g.textAlign = "center";
  g.textBaseline = "middle";
  g.direction = "rtl";
  g.fillText(name, 128, 35);
  return pc;
}
function buildShape(R, spec) {
  const { mb, zOf, F } = buildBody(spec),
    K = spec.views.side.k,
    w = spec.wheel,
    dark = rgb(0x17181b),
    W = [1, 1, 1];
  const under = new MB(),
    wheel = new MB(),
    zs = spec.axles.map(zOf);
  const { mats, matter, parts } = describeCar(spec, paintCar, BOX, SZ);
  const bits = sortOut(mb.v, matter, parts.data);
  const share = R.share(mb);
  const mirror = orient(buildMirror(spec, BOX, SZ));
  const len = zs[0] - zs[1],
    mid = (zs[0] + zs[1]) / 2,
    iw = spec.track / 2 - w.w / 2 - 0.05;
  for (const z of zs) under.box(0, 0.17, z, iw - 0.01, 0.5, spec.arch.r + 0.04, dark);
  under.box(
    0,
    0.17,
    mid,
    spec.halfW * 0.9,
    F.bottom((spec.axles[0] + spec.axles[1]) / 2) - 0.1,
    len / 2 - spec.arch.r,
    dark,
  ); // from arch to arch: a turned wheel needs its room
  under.box(0, 0.2, mid, spec.halfW * 0.62, 0.14, len / 2 + (spec.beyond ?? 0.55), dark);
  buildArches(spec, zOf, under);
  if (spec.rails) {
    // roof bars, following the roof
    const { from, to, half, color, lift = 0.035 } = spec.rails,
      n = 10,
      c = rgb(color),
      at = (i) => {
        const x = from + ((to - from) * i) / n,
          e = Math.min(1, Math.min(i, n - i) / 1.5);
        return [half, F.top(x) - F.crown(x) * 0.75 + lift * e, zOf(x)];
      };
    for (let i = 0; i < n; i++) {
      const a = at(i),
        b = at(i + 1),
        w2 = 0.018,
        h = 0.018;
      for (const s of [-1, 1]) {
        const p = (q, dx, dy) => [s * (q[0] + dx), q[1] + dy, q[2]],
          up = [0, 1, 0],
          out = [s, 0, 0],
          inn = [-s, 0, 0],
          Q = (A, B, C, D, N) => (s > 0 ? under.quad(A, B, C, D, c, null, N) : under.quad(D, C, B, A, c, null, N));
        Q(p(a, -w2, h), p(a, w2, h), p(b, w2, h), p(b, -w2, h), up);
        Q(p(a, w2, h), p(a, w2, -0.03), p(b, w2, -0.03), p(b, w2, h), out);
        Q(p(b, -w2, h), p(b, -w2, -0.03), p(a, -w2, -0.03), p(a, -w2, h), inn);
      }
    }
  }
  if (spec.hitch) {
    const z = zOf(spec.views.side.x0 + spec.views.side.w);
    under.box(0, 0.33, z - 0.05, 0.05, 0.05, 0.2, dark);
    under.box(0, 0.37, z - 0.13, 0.035, 0.08, 0.035, dark);
    under.sphere(0, 0.43, z - 0.13, 0.04, 0.04, 0.04, rgb(0xb9bfc4), 8, 6);
  }
  // wheel: tyre and a painted face on both sides; axis along x
  const seg = 20,
    put = (a, r) => [
      (BOX.wheel[0] + (Math.cos(a) * r * 0.5 + 0.5) * BOX.wheel[2]) / SZ,
      (BOX.wheel[1] + (Math.sin(a) * r * 0.5 + 0.5) * BOX.wheel[3]) / SZ,
    ];
  for (let i = 0; i < seg; i++) {
    const a = (i / seg) * 6.28319,
      b = ((i + 1) / seg) * 6.28319,
      ring = (x, t, r) => [x, Math.sin(t) * w.r * r, Math.cos(t) * w.r * r],
      v = (p, n, u) => ({ p, n, c: W, u }),
      dk = put(0, 0.97);
    for (const s of [-1, 1]) {
      const x = (s * w.w) / 2,
        o = [
          v([x * 0.94, 0, 0], [s, 0, 0], put(0, 0)),
          v(ring(x, a, 0.93), [s, 0, 0], put(a, 0.93)),
          v(ring(x, b, 0.93), [s, 0, 0], put(b, 0.93)),
        ];
      wheel.v.push(...(s < 0 ? o : [o[0], o[2], o[1]]));
      const e = [
        v(ring(x, a, 0.93), [s, 0, 0], dk),
        v(ring(x * 0.86, a, 1), [0, Math.sin(a), Math.cos(a)], dk),
        v(ring(x * 0.86, b, 1), [0, Math.sin(b), Math.cos(b)], dk),
        v(ring(x, b, 0.93), [s, 0, 0], dk),
      ];
      const t = [e[0], e[1], e[2], e[0], e[2], e[3]];
      wheel.v.push(...(s < 0 ? t : [t[0], t[2], t[1], t[3], t[5], t[4]]));
    }
    const x = (w.w / 2) * 0.86,
      q = [
        v(ring(-x, a, 1), [0, Math.sin(a), Math.cos(a)], dk),
        v(ring(x, a, 1), [0, Math.sin(a), Math.cos(a)], dk),
        v(ring(x, b, 1), [0, Math.sin(b), Math.cos(b)], dk),
        v(ring(-x, b, 1), [0, Math.sin(b), Math.cos(b)], dk),
      ];
    wheel.v.push(q[0], q[1], q[2], q[0], q[2], q[3]);
  }
  // flag on the left rear window: a pole, cloth that the shader waves, and gold tassels for flags that have them
  const pole = new MB();
  pole.cyl(0, 0.27, 0, 0.011, 0.54, rgb(0xf4f2ea), "y", 0.009, 6);
  const cloth = new MB(),
    fringe = new MB();
  for (let i = 0; i < 8; i++)
    for (const s of [1, -1]) {
      const v = (k, y) => ({ p: [0, 0.24 + y * 0.29, -k * 0.055], n: [s * 0.4, 0.9, 0], c: W, u: [k / 8, 1 - y] }),
        q = [v(i, 0), v(i + 1, 0), v(i + 1, 1), v(i, 1)];
      cloth.v.push(...(s < 0 ? [0, 1, 2, 0, 2, 3] : [0, 2, 1, 0, 3, 2]).map((k) => q[k]));
    }
  for (const s of [1, -1]) {
    for (let i = 0; i < 18; i++) {
      const z = -i * 0.0244;
      fringe.tri([0, 0.241, z], [0, 0.241, z - 0.0244], [0, 0.205, z - 0.0122], W, null, [s, 0, 0]);
    }
    for (let i = 0; i < 12; i++) {
      const y = 0.24 + i * 0.0242;
      fringe.tri([0, y, -0.439], [0, y + 0.0242, -0.439], [0, y + 0.0121, -0.475], W, null, [s, 0, 0]);
    }
  }
  return {
    spec,
    addons: makeAddons(R, spec, zOf, F),
    looks: new Map(), // paintings with decals, by what they show
    door: buildDoor(R, spec, mb, zOf),
    back: buildBack(R, MB, mb.v, bits, matter, SZ, spec.door?.kind === "boot" ? [0, spec.door.at[1], zOf(spec.door.at[0])] : null), // prettier-ignore
    body: share.whole,
    glass: share.part(picked(bits, (q) => q & 1)),
    far: R.upload(buildBody(spec, true).mb),
    under: R.upload(under),
    cabin: R.upload(orient(buildCabin(spec, zOf, F))),
    bones: R.upload(buildBones(spec, zOf, F)),
    wheel: R.upload(orient(buildWheel(spec, BOX, SZ))),
    wheelFar: R.upload(wheel),
    mirrors: [R.upload(mirror), R.upload(orient(flipped(mirror)))],
    mirrorAt: spec.mirror(zOf),
    pieces: buildPieces(share, bits, spec, mb, zOf, F),
    load: spec.load ? { ...buildLoad(R, spec, zOf, F), hen: buildHen(R) } : null,
    pole: R.upload(pole),
    cloth: R.upload(cloth),
    fringe: R.upload(fringe),
    plate: R.quadMesh(0.26, 0.057),
    paint: R.texture(paintCar(spec, null, null, 1.5), true),
    skin: { matl: R.texture(mats), part: R.texture(parts, false, false, false, true) },
    zs,
    tris: mb.v.length / 3,
    len: spec.views.side.w / K,
    high: Math.max(...spec.curves.top.map((p) => p[1])),
    plates: spec.plates(zOf),
    bumperTop: [doorsOf(spec).front / 100, doorsOf(spec).rear / 100],
    flagAt: spec.flag(zOf, F),
    K,
  };
}

/** Skirts that stand out so far that the wheels follow them. */
const FAT = { wide: 0.05, boxy: 0.07 };
/** A picture of nothing: parts without a painting of their own get the lacquer of a painted body all the same. */
let BLANK = null;
const bare = (R) =>
  (BLANK ||= R.texture(Object.assign(document.createElement("canvas"), { width: 2, height: 2 }), true, false, false));
/** What a car wears besides its own painting: mods (race/mods.js) → the picture, colour, finish, windows, and the parts to put on. */
function wearing(R, M, mods, color) {
  const out = {
    tex: M.paint,
    tint: rgb((mods && hexOf("p", mods.p)) ?? color),
    finish: 0,
    pane: PANES[""],
    parts: [],
    rim: null,
  };
  if (!mods) return out;
  if (mods.d) {
    const key = mods.d + (mods.c || "");
    if (!M.looks.has(key)) {
      if (M.looks.size > 5) {
        // only the last few are kept: each is a large picture
        const [old, tex] = M.looks.entries().next().value;
        R.gl.deleteTexture(tex);
        M.looks.delete(old);
      }
      M.looks.set(key, R.texture(paintCar(M.spec, null, null, 1, under(mods)), true));
    }
    out.tex = M.looks.get(key);
  }
  out.finish = mods.p === PRISM ? 5 : FINISH[mods.f || ""] || 0;
  out.pane = PANES[mods.t || ""];
  for (const k of ["s", "b", "r", "k", "o"]) if (mods[k]) out.parts.push({ k, ...M.addons.get(k, mods[k]) });
  out.rim = mods.w ? rimOf(R, mods.w) : null;
  out.rimTint = rgb(hexOf("n", mods.n) ?? 0xd4d9dd);
  return out;
}
/** o: x, y, z, yaw, roll, color, flag (from flags.js, or null), steer, spin, t (seconds), wind (0..1), s (size), far (light copy), dirt (0…1 mud on it), door (0…1 how far its door or roof is open),
 *  wipe = { z, from, soft }: it is just being painted: behind the place z along the car it still looks as in the mods "from"; fit = { k, at: [x, y, z], wide }: the part k is on its way,
 *  so far from its place; wheelsOut = metres the wheels stand beside the car; mods (what the garage did to it), bay = { groups, tint(name) } draws an engine to look into */
export function drawCarModel(R, M, o) {
  R.stiff(o.x || 0, o.z || 0);
  model(R, M, o);
  R.stiff();
}
function model(R, M, o) {
  const s = o.s ?? 1,
    yaw = o.yaw || 0,
    roll = o.roll || 0,
    c = Math.cos(yaw),
    n = Math.sin(yaw),
    cr = Math.cos(roll),
    sr = Math.sin(roll),
    tilt = o.tilt || 0, // the slope it stands on: nose down
    ct = Math.cos(tilt),
    st = Math.sin(tilt),
    ref = o.ref;
  const at = (x, y0, z0) => {
    const y = y0 * ct - z0 * st,
      z = y0 * st + z0 * ct;
    const u = x * cr - y * sr,
      v = x * sr + y * cr;
    return { x: (o.x || 0) + (u * c + z * n) * s, y: (o.y || 0) + v * s, z: (o.z || 0) + (-u * n + z * c) * s };
  };
  // the body leans and dives on its springs, and is squashed and stretched as in a cartoon (squash: 0 = as it is, −0.2 = flat, 0.2 = tall); the wheels stay on the road
  const flat = o.squash || 0;
  const [tall, wide] = [1 + flat, 1 - flat * 0.55];
  const on = flat ? (x, y, z) => at(x * wide, y * tall, z * wide) : at;
  const base = {
      x: o.x || 0,
      y: o.y || 0,
      z: o.z || 0,
      yaw,
      roll: roll + (o.lean || 0),
      pitch: tilt + (o.dive || 0),
      s,
      ref,
      ...(flat ? { sx: s * wide, sy: s * tall, sz: s * wide } : {}),
    },
    look = wearing(R, M, o.mods, o.color),
    { tint, tex, finish, pane } = look;
  const dmg = o.dmg;
  const near = !o.far && R.fx >= 2; // through the windows one sees the cabin
  const coat = { mat: MAT.car, tex, skin: M.skin, tint, dirt: o.dirt, dmg, finish, pane };
  const inside = near && { mat: MAT.car, tex, skin: M.skin, tint, dmg, pass: 1, clear: true, finish, pane };
  // half sprayed: the new coat before the edge, the old one behind it
  const past = o.wipe && wearing(R, M, o.wipe.from, o.color);
  const old = past && { tex: past.tex, tint: past.tint, finish: past.finish, pane: past.pane };
  const [fresh, stale] = o.wipe ? [1, -1].map((e) => [o.wipe.z, e, o.wipe.soft || 0]) : [];
  const coatAt = (z) => (past && z < o.wipe.z ? past : look);
  const both = (m, q) => {
    R.draw(m, o.wipe ? { ...q, cut: fresh } : q);
    if (o.wipe) R.draw(m, { ...q, ...old, cut: stale });
  };
  const shell = near ? { ...coat, both: true } : { ...coat, pass: 2, both: !!dmg };
  const panes = [];
  const door = Math.max(o.door || 0, dmg?.boot?.open || 0);
  if (door > 0 && M.door) {
    // the tailgate swings up; the glass roof lifts a little and slides back
    const D = M.door,
      q = door,
      up = D.kind === "boot" ? 0 : clamp01(q * 3.5),
      go = D.kind === "boot" ? 0 : ease((q - 0.2) / 0.8),
      [x, y, z] = D.at,
      l = {
        ...base,
        ...on(x, y + up * 0.075, z - go * D.slide),
        pitch: tilt + (D.kind === "boot" ? ease(q) * 1.3 : up * 0.02 + go * 0.035),
      };
    R.draw(D.body, { ...base, ...shell });
    R.draw(D.inner, { ...base, gloss: 0 });
    R.draw(D.room, { ...base, gloss: 0 });
    R.draw(D.lid, { ...l, ...shell, dmg: dmg && { W: dmg.W } });
    R.draw(D.lining, { ...l, gloss: 0 });
    if (near) panes.push([D.body, base], [D.lid, { ...l, dmg: dmg && { W: dmg.W } }]);
  } else {
    both(o.far ? M.far : M.body, { ...base, ...shell });
    if (near) panes.push([M.glass, base]);
  }
  const speck = o.far && o.dist > 75; // nobody sees its mirrors, its plates and what is under it
  if (!speck) R.draw(M.under, { ...base, gloss: 0 });
  if (near) R.draw(M.cabin, { ...base, gloss: 0.15 });
  if (o.bay)
    for (const [n, m] of Object.entries(o.bay.groups))
      R.draw(m, {
        ...base,
        ...(o.bay.lift?.name === n ? at(0, o.bay.lift.y, 0) : {}),
        paint: bare(R),
        gloss: 0.6,
        both: true,
        tint: o.bay.tint?.(n),
      });
  else if (dmg?.open) R.draw(M.bones, { ...base, gloss: 0.3 });
  for (const p of look.parts) {
    const fit = o.fit?.k === p.k ? o.fit : null;
    const where = fit ? { ...base, ...on(...fit.at), sx: s * (fit.wide || 1), sy: s, sz: s } : base;
    const lacquer = coatAt({ b: 1.9, s: -1.9, r: -2.1 }[p.k] || 0);
    if (p.T) R.draw(p.T, { ...where, paint: bare(R), tint: lacquer.tint, gloss: { 1: 0.1, 5: 2 }[lacquer.finish] ?? 1, both: true }); // prettier-ignore
    if (p.D) R.draw(p.D, { ...where, paint: bare(R), gloss: 0.45, both: true });
    if (p.G) R.draw(p.G, { ...where, gloss: 0, both: true });
  }
  if (M.load) {
    R.draw(M.load.mesh, { ...base, gloss: 0.35, both: true });
    if (!speck) {
      // the hen looks about, and spreads her wings when the car is in the air
      const t = (o.t || 0) * 1.7;
      const look = Math.sin(t) + Math.sin(t * 2.3) * 0.6;
      const hop = Math.abs(Math.sin(t * 3.1)) * 0.015 + (o.air > 0.2 ? 0.1 : 0);
      const [x, y, z] = M.load.perch;
      const seat = { ...on(x, y + hop, z), roll: base.roll, s, ref };
      R.draw(M.load.hen.body, { ...seat, yaw: yaw + 0.35 + (look > 0.9 ? 0.5 : look < -0.9 ? -0.6 : 0), pitch: base.pitch, gloss: 0.05 }); // prettier-ignore
      const flap = o.air > 0.2 ? 0.9 + Math.sin((o.t || 0) * 34) * 0.5 : 0;
      for (const e of [-1, 1]) R.draw(M.load.hen.wing[e < 0 ? 0 : 1], { ...seat, yaw: yaw + 0.35, roll: base.roll + e * flap, pitch: base.pitch, gloss: 0.05, both: true }); // prettier-ignore
    }
  }
  if (!speck)
    M.mirrors.forEach((m, i) => {
      const [x, y, z] = M.mirrorAt;
      if (!dmg?.mirrors[i])
        R.draw(m, {
          ...base,
          ...on((i ? -1 : 1) * (x - 0.1), y, z),
          ...coat,
          ...(coatAt(z) === look ? {} : old),
          dmg: null,
        });
    });
  // parts that hang on by one end
  for (const h of dmg?.hang || []) {
    const p = M.pieces[h.part];
    const turn = { yaw: yaw + (h.yaw || 0), pitch: base.pitch + (h.pitch || 0), roll: base.roll + (h.roll || 0) };
    const v = turned(p.hinge, turn);
    const g = on(...p.hinge);
    const place = { x: g.x - v[0] * s, y: g.y - v[1] * s, z: g.z - v[2] * s, ...turn, s, ref: ref || [g.x, g.z] };
    R.draw(p.mesh, { ...place, ...coat, only: p.id, both: true, pass: near ? 0 : 2 });
    if (near) panes.push([p.mesh, { ...place, only: p.id }]);
  }
  for (const [m, l] of panes) both(m, { ...inside, ...l });
  // the stickers on the back window; broken glass takes them along
  const stuck = !o.far && o.mods?.g?.length && M.back && !(dmg?.W[1] > 0.9) && M.back.texture(o.mods.g);
  if (stuck) {
    const open = door > 0 && M.door?.kind === "boot" && M.back.lid;
    const place = open ? { ...base, ...on(...M.door.at), pitch: tilt + ease(door) * 1.3 } : base;
    R.draw(open || M.back.whole, { ...place, mat: MAT.built, tex: stuck, gloss: 0.2, tint: [0.74, 0.74, 0.74] });
  }
  const w = M.spec.wheel;
  M.zs.forEach((z, i) => {
    for (const e of [-1, 1]) {
      const l = {
        ...at(e * (M.spec.track / 2 + (FAT[o.mods?.k] || 0) + (o.wheelsOut || 0)), w.r, z),
        yaw: yaw - (i ? 0 : (o.steer || 0) * 0.45),
        pitch: tilt + (o.spin || 0),
        ref,
      };
      if (look.rim) {
        // rims of the garage: one shape for all, pulled to the size of the wheel
        const size = { sx: (s * w.w) / 2, sy: s * w.r, sz: s * w.r };
        const lit = o.mods.l ? glowOf(o.mods, o.t).map((v) => v + 0.12) : null; // light in the rim follows the light under the car
        if (look.rim.G) R.draw(look.rim.G, { ...l, ...size, gloss: 0, both: true, tint: lit?.map((v, k) => (v * 2.6) / [0.5, 2.1, 2.9][k]) }); // prettier-ignore
        if (look.rim.D) R.draw(look.rim.D, { ...l, ...size, paint: bare(R), gloss: 0.2, both: true });
        if (look.rim.T)
          R.draw(look.rim.T, {
            ...l,
            ...size,
            paint: bare(R),
            tint: coatAt(z).rimTint || look.rimTint,
            gloss: 1,
            both: true,
          });
        continue;
      }
      R.draw(near ? M.wheel : M.wheelFar, { ...l, s, ...(near ? { mat: MAT.car, tex: M.paint, skin: M.skin } : { paint: M.paint, gloss: 0.4 }) }); // prettier-ignore
    }
  });
  for (const [y, z, turn] of o.plain || speck ? [] : M.plates) {
    const out = z > 0 ? PLATE.b[o.mods?.b] : PLATE.r[o.mods?.r];
    const [e, high] = z > 0 ? [1, M.bumperTop[0]] : [-1, M.bumperTop[1]];
    if (out === null || (dmg?.M[e > 0 ? 0 : 1] && y < high)) continue;
    if (z < 0 && door > 0 && M.door?.kind === "boot" && y > M.spec.door.low) continue;
    const where = on(0, y, z + (y < high ? e * (out || 0) : 0));
    R.draw(M.plate, { ...where, s, ref, pitch: Math.cos(turn) * tilt, yaw: yaw + turn, paint: M.name, gloss: 0.2 }); // prettier-ignore
  }
  if (o.mods?.l && !o.far) underglow(R, M, o, at, yaw, s, ref);
  if (o.flag) {
    // on the left rear window, blown a little outwards so that it shows from behind
    const p = on(...M.flagAt),
      f = { ...p, s: s * 1.45, roll: roll - 0.12, pitch: tilt, ref },
      c = { ...f, yaw: yaw - 0.75, gloss: 0, wave: [(o.t || 0) * (7 + 9 * (o.wind || 0)), 0.1] };
    R.draw(M.pole, { ...f, yaw });
    R.draw(M.cloth, { ...c, paint: o.flag.tex, tint: rgb(o.flag.color) });
    if (o.flag.fringe) R.draw(M.fringe, { ...c, tint: rgb(o.flag.fringe) });
  }
}

/** Colour of the light under a car, as it is right now: one of them runs through all colours. */
export function glowOf(mods, t = 0) {
  if (!mods?.l) return null;
  if (mods.l !== "disco") return rgb(hexOf("l", mods.l));
  return [0, 2.1, 4.2].map((o) => 0.5 + 0.5 * Math.sin(t * 4 + o));
}
let POOL = null;
function underglow(R, M, o, at, yaw, s, ref) {
  POOL ||= (() => {
    // a pool of light on the ground, and two thin tubes along the sills
    const pool = R.quadMesh(1, 1);
    const bar = new MB();
    bar.box(0, -0.5, 0, 0.5, 1, 0.5, [1, 1, 1]);
    return { pool, bar: R.upload(bar) };
  })();
  const c = glowOf(o.mods, o.t);
  // the pool lies on the road however high the car flies: it grows paler and wider until the light is lost
  const air = o.air || 0;
  const near = 1 / (1 + (air * 1.4) ** 2);
  const wide = 1 + Math.min(1, air * 0.45);
  if (near > 0.06) {
    const flat = {
      x: o.x || 0,
      y: (o.y || 0) - air + 0.058, // over the shadows, which lie at 5 cm
      z: o.z || 0,
      yaw,
      pitch: -Math.PI / 2 - (air > 0.3 ? 0 : o.tilt || 0),
      ref,
      mat: MAT.glow,
      both: true,
      sx: (M.spec.halfW + 0.75) * s * wide,
      sy: (M.len / 2 + 0.6) * s * wide,
      sz: 1,
    };
    // by day first a coat of colour, so that the edge of the car's own shadow does not cut through the light
    const day = R.day[0];
    if (day > 0.1) for (const v of [0.72, 0.9]) R.draw(POOL.pool, { ...flat, tint: c.map((q) => q * v), alpha: 0.95 * near * day }); // prettier-ignore
    R.draw(POOL.pool, { ...flat, add: true, tint: c, alpha: (0.95 - 0.75 * day) * near });
  }
  const y = M.addons.low - 0.02;
  for (const e of [-1, 1]) R.draw(POOL.bar, { ...at(e * M.spec.halfW * 0.93, y, 0), yaw, ref, sx: 0.025 * s, sy: 0.025 * s, sz: M.len * 0.5 * s, tint: c.map((v) => 2 + v * 2), gloss: 0 }); // prettier-ignore
}
