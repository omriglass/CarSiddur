// The world round a road that really exists: built from the compiled map (maps/<id>.js: OpenStreetMap roads, houses, fields, poles, streams; real
// ground heights and skyline). Everything is made on flat ground; the renderer lifts it by the ground heights (R.setLand). What the map does not
// know (single trees, colours of crops, how a house looks) is invented by rule and always comes out the same.
// The road is cut into chunks of CH metres and every mesh belongs to the nearest one, so that only what is near is drawn.
import { MB, MAT, SUN, rgb } from "../engine/gl.js";
import { TREES, TOWN, townSheet } from "../engine/pictures.js";
import { LANDMARK } from "./landmarks.js";
import { barrierRow, closeRoads, markBend, townRailing } from "./closures.js";
import { makeBoards } from "./boards.js";
import { store, mallYard } from "./shops.js";
import { SIGHT } from "./sights.js";
import { buildPumps } from "./pumps.js";
import { buildLanes } from "./lanes.js";
import { train } from "./train.js";
import { plantVerge, drawVerge } from "./verge.js";
import { REACH as STRAY } from "../race/ground.js";
import { ROOM, STRIP } from "../race/scenes.js";
import { buildGiva } from "./giva.js";
import { givaSheet } from "./givasheet.js";
import { placeFrame, within } from "../race/place.js";
import { guardRails, gantry, bridges, decks, nearBridge, acoustic } from "./highway.js";
import { juiceYard, fuelYard } from "./yards.js";
import { parkedCar } from "./parkedcar.js";
import { HADAR } from "./hadarsights.js";
import { HAIFA } from "./haifa.js";
import { DOWNTOWN } from "./downtown.js";
import { DAN, done as doneTowers } from "./towers.js";
import { GIVATAYIM } from "./danstreets.js";
import { PLAYGROUND } from "./playground.js";
import { RAMATGAN } from "./ramatgan.js";
import { stonePicture, STONE_TILE } from "../engine/stone.js";
import { hadarHouse, hadarStreet } from "./hadar.js";
import { cityStreet, cityHouse, mallHouse, schoolYard } from "./city.js";
const EARTH = [-3, 0, 0],
  W = [1, 1, 1],
  UP = [0, 1, 0],
  CH = 220,
  SEE = 760,
  KIND = { euca: 14, acacia: 12, cypress: 13, oak: 11, bush: 3.4, shady: 14, pine: 13, palm: 8 },
  hyp = Math.hypot;
/** The mountain over Hadar: woods, and up to its ridge the white houses of the Carmel; by night their windows. The two round towers stand on top of it. */
function carmel(ring, RAD, K, top, night) {
  const P = (t, r, y) => [Math.cos(t) * r, y, Math.sin(t) * r];
  const at = (t) => { const i = Math.floor((t / 6.28318) * K); const u = (t / 6.28318) * K - i; return top(i) * (1 - u) + top(i + 1) * u; }; // prettier-ignore
  const n = K * 2;
  for (let i = 0; i < n; i++) {
    const [a, b] = [(i / n) * 6.28318, ((i + 1) / n) * 6.28318];
    const N = [-Math.cos(a) * 0.6, 0.6, -Math.sin(a) * 0.6];
    for (let k = 0; k < 4; k++) {
      const [u, v] = [k / 4, (k + 1) / 4];
      const shade = 0.92 + 0.1 * Math.sin(i * 0.31) * Math.sin(k * 1.7 + i * 0.13);
      const col = [0.25 + 0.07 * u, 0.32 + 0.05 * u, 0.27 + 0.1 * u].map((q) => q * shade);
      const y = (t, w) => -60 + (at(t) + 60) * w;
      ring.quad(P(a, RAD, y(a, u)), P(b, RAD, y(b, u)), P(b, RAD, y(b, v)), P(a, RAD, y(a, v)), col, null, N);
    }
  }
  const wide = RAD / 980;
  for (let i = 0; i < 1500; i++) {
    const t = rnd(i, 401) * 6.28318;
    const high = at(t);
    if (high < 34 * wide) continue;
    const y = high * (0.12 + 0.86 * Math.sqrt(rnd(i, 402)));
    const w = (2.2 + rnd(i, 403) * 4) * wide;
    const h = (1.8 + rnd(i, 404) * 3.4) * wide;
    if (y + h > high + 3) continue;
    const d = w / RAD;
    const lit = night && rnd(i, 405) < 0.5;
    const col = lit ? [1.6, 1.2, 0.7] : [0.66, 0.64, 0.6].map((q) => q * (0.8 + rnd(i, 406) * 0.35));
    ring.quad(P(t - d, RAD - 4, y), P(t + d, RAD - 4, y), P(t + d, RAD - 4, y + h), P(t - d, RAD - 4, y + h), col, null, [-Math.cos(t) * 0.7, 0.5, -Math.sin(t) * 0.7]); // prettier-ignore
  }
  for (const o of [0, 0.021]) {
    const t = -0.51 + 6.28318 + o; // where the towers of the Panorama stand, from the middle of the lap
    const [x, , z] = P(t, RAD - 6, 0);
    const y = at(t);
    ring.cyl(x, y + 13 * wide, z, 7 * wide, 34 * wide, [0.62, 0.64, 0.68], "y", 7 * wide, 14);
    for (let k = 0; k < 9; k++) ring.cyl(x, y + (k * 3.6 - 1) * wide, z, 7.2 * wide, 1.3 * wide, night && k % 2 ? [1.5, 1.2, 0.7] : [0.8, 0.8, 0.8], "y", 7.2 * wide, 14); // prettier-ignore
  }
}
/** Rain far away over the sea: once in a while the clouds light up, softly, for less than half a second. The same moments for whoever listens (sound/places.js). */
export const BOLT = 23;
export const boltAt = (n) => n * BOLT + 9 + rnd(n, 5) * 11;
const lightning = (t) => {
  const u = t - boltAt(Math.floor(t / BOLT));
  return u < 0 || u > 0.45 ? 0 : Math.sin((u / 0.45) * Math.PI) ** 2;
};
const rnd = (i, k = 0) => {
  const s = Math.sin(i * 127.1 + k * 311.7) * 43758.5453;
  return s - Math.floor(s);
};
let TALL = 1024; // height of the picture of walls and signs: a place with a city in it has one twice as high
const cor = (k) => {
  const [x, y, w, h] = TOWN[k];
  return [(x + 2) / 1024, (y + 2) / TALL, (x + w - 2) / 1024, (y + h - 2) / TALL];
};
const DIR = [-SUN[0], -SUN[2]],
  DL = hyp(...DIR),
  REACH = DL / SUN[1];
DIR[0] /= DL;
DIR[1] /= DL;

/** Quad a (low left), b (low right), c (high right), d (high left), facing n. */
export function face(mb, a, b, c, d, n, k, col = W) {
  const [u0, v0, u1, v1] = cor(k),
    V = [
      [a, u0, v1],
      [b, u1, v1],
      [c, u1, v0],
      [d, u0, v0],
    ].map(([p, u, v]) => ({ p, n, c: col, u: [u, v] })),
    e = [b[0] - a[0], b[1] - a[1], b[2] - a[2]],
    f = [c[0] - a[0], c[1] - a[1], c[2] - a[2]],
    x = (e[1] * f[2] - e[2] * f[1]) * n[0] + (e[2] * f[0] - e[0] * f[2]) * n[1] + (e[0] * f[1] - e[1] * f[0]) * n[2];
  for (const i of x > 0 ? [0, 1, 2, 0, 2, 3] : [0, 2, 1, 0, 3, 2]) mb.v.push(V[i]);
}
/** Box turned by th; half sizes w (across) and d (along), standing at height y. */
export function block(mb, x, y, z, w, h, d, th, k, col = W, top = k) {
  const c = Math.cos(th),
    s = Math.sin(th),
    P = (u, v, t) => [x + u * c + t * s, y + v, z - u * s + t * c],
    N = (u, t) => [u * c + t * s, 0, -u * s + t * c];
  for (const [u, t] of [
    [0, 1],
    [0, -1],
    [1, 0],
    [-1, 0],
  ]) {
    const a = u ? P(u * w, 0, u * d) : P(-t * w, 0, t * d),
      b = u ? P(u * w, 0, -u * d) : P(t * w, 0, t * d),
      up = (q) => [q[0], y + h, q[2]];
    face(mb, a, b, up(b), up(a), N(u, t), k, col);
  }
  face(mb, P(-w, h, d), P(w, h, d), P(w, h, -d), P(-w, h, -d), UP, top, col);
}
/** Everything added to the mesh by f stands level on the ground of one place. */
export const level = (mb, x, z, f) => {
  const n = mb.v.length;
  f(mb);
  for (let i = n; i < mb.v.length; i++) {
    const q = mb.v[i];
    q.o = [x - q.p[0], 0, z - q.p[2]];
  }
};
/** A polygon [[x, z] …] cut into triangles. */
export function ears(L) {
  const I = L.map((_, i) => i),
    out = [],
    area = (a, b, c) => (b[0] - a[0]) * (c[1] - a[1]) - (c[0] - a[0]) * (b[1] - a[1]);
  let guard = 400;
  while (I.length > 3 && guard--) {
    for (let k = 0; k < I.length; k++) {
      const a = I[(k + I.length - 1) % I.length],
        b = I[k],
        c = I[(k + 1) % I.length];
      if (area(L[a], L[b], L[c]) <= 0) continue;
      if (
        I.some(
          (q) =>
            q !== a &&
            q !== b &&
            q !== c &&
            area(L[a], L[b], L[q]) > 0 &&
            area(L[b], L[c], L[q]) > 0 &&
            area(L[c], L[a], L[q]) > 0,
        )
      )
        continue;
      out.push(a, b, c);
      I.splice(k, 1);
      break;
    }
  }
  if (I.length === 3) out.push(...I);
  return out;
}

/** The fields of the plain of Sharon: red earth, ploughed, and a lot of green. */
const HAMRA = [
  [[0.56, 0.33, 0.21], 1],
  [[0.38, 0.47, 0.2], 1],
  [[0.6, 0.39, 0.25], 1],
  [[0.33, 0.43, 0.18], 1],
  [[0.68, 0.58, 0.35], 0],
  [[0.5, 0.31, 0.21], 1],
  [[0.45, 0.5, 0.24], 0],
];
/** The picture of the map: colour of the ground, and in the alpha channel which way the rows of a field run (0 = no rows). */
function paintMap(M, x0, x1, z0, z1, G) {
  const S = 2048,
    H = 1024,
    c = document.createElement("canvas");
  c.width = S;
  c.height = H;
  const g = c.getContext("2d", { willReadFrequently: true }),
    kx = S / (x1 - x0),
    kz = H / (z1 - z0),
    path = (a, o, k = 1) => {
      g.beginPath();
      for (let i = o; i + 1 < a.length; i += 2) g.lineTo((a[i] / k - x0) * kx, (a[i + 1] / k - z0) * kz);
    };
  const css = (q, t = 1) => `rgb(${q.map((v) => Math.round(Math.min(1, v * t) * 255)).join()})`,
    CROPS = (M.soil === "hamra" && HAMRA) || [
      [[0.72, 0.62, 0.36], 0],
      [[0.4, 0.47, 0.21], 1],
      [[0.5, 0.38, 0.26], 1],
      [[0.58, 0.57, 0.29], 0],
      [[0.34, 0.43, 0.2], 1],
      [[0.68, 0.6, 0.38], 1],
    ];
  const rows = document.createElement("canvas");
  rows.width = S;
  rows.height = H;
  const r = rows.getContext("2d", { willReadFrequently: true });
  r.fillStyle = "#000";
  r.fillRect(0, 0, S, H);
  g.fillStyle = css(M.soil === "hamra" ? [0.42, 0.49, 0.26] : [0.55, 0.53, 0.31]);
  g.fillRect(0, 0, S, H);
  g.lineJoin = g.lineCap = "round";
  const FLAT = {
    meadow: [0.6, 0.57, 0.3],
    forest: [0.36, 0.36, 0.2],
    city: M.style === "hadar" ? [0.6, 0.592, 0.584] : [0.44, 0.49, 0.29],
    orchard: [0.44, 0.42, 0.25],
    town: [0.5, 0.52, 0.32],
    campus: [0.43, 0.53, 0.26],
    works: [0.58, 0.55, 0.45],
    lawn: [0.4, 0.52, 0.24],
    paved: [0.42, 0.42, 0.42],
    water: [0.26, 0.4, 0.46],
  };
  if (M.soil === "hamra") Object.assign(FLAT, { meadow: [0.41, 0.5, 0.25], town: [0.4, 0.5, 0.27], works: [0.5, 0.49, 0.4], orchard: [0.46, 0.34, 0.22] }); // prettier-ignore
  M.areas.forEach((a, n) => {
    if (a[0] !== "farm") {
      path(a, 1);
      g.fillStyle = css(FLAT[a[0]] || FLAT.meadow);
      g.fill();
      r.save();
      r.setTransform(g.getTransform());
      r.beginPath();
      for (let i = 1; i + 1 < a.length; i += 2) r.lineTo((a[i] - x0) * kx, (a[i + 1] - z0) * kz);
      r.fillStyle = "#000";
      r.fill();
      r.restore();
      return;
    }
    // one mapped field is many plots in truth: strips along its longest side, each with its own crop
    let best = 0,
      th = 0,
      X0 = 1e9,
      X1 = -1e9;
    for (let i = 1; i + 3 < a.length; i += 2) {
      const l = hyp(a[i + 2] - a[i], a[i + 3] - a[i + 1]);
      if (l > best) {
        best = l;
        th = Math.atan2(a[i + 3] - a[i + 1], a[i + 2] - a[i]);
      }
      X0 = Math.min(X0, a[i]);
      X1 = Math.max(X1, a[i]);
    }
    let mx = 0,
      mz = 0,
      k = 0;
    for (let i = 1; i + 1 < a.length; i += 2, k++) {
      mx += a[i];
      mz += a[i + 1];
    }
    mx /= k;
    mz /= k;
    const cs = Math.cos(th),
      sn = Math.sin(th);
    g.save();
    r.save();
    for (const q of [g, r]) {
      q.beginPath();
      for (let i = 1; i + 1 < a.length; i += 2) q.lineTo((a[i] - x0) * kx, (a[i + 1] - z0) * kz);
      q.clip();
    }
    const A = 210,
      B = 130;
    for (let i = -14; i < 14; i++)
      for (let j = -18; j < 18; j++) {
        const h = n * 91 + i * 17 + j * 53,
          [col, row] = CROPS[Math.floor(rnd(h, 3) * CROPS.length)],
          P = [
            [i * A, j * B],
            [i * A + A, j * B],
            [i * A + A, j * B + B],
            [i * A, j * B + B],
          ].map(([u, v]) => [(mx + u * cs - v * sn - x0) * kx, (mz + u * sn + v * cs - z0) * kz]);
        if (
          P.every((p) => p[0] < -5) ||
          P.every((p) => p[0] > S + 5) ||
          P.every((p) => p[1] < -5) ||
          P.every((p) => p[1] > H + 5)
        )
          continue;
        const across = ((((th + Math.PI / 2) % Math.PI) + Math.PI) % Math.PI) / Math.PI,
          v = row ? Math.round(255 * Math.max(0.08, across)) : 0;
        for (const [q, f] of [
          [g, css(col, 0.9 + rnd(h, 4) * 0.2)],
          [r, `rgb(${v},${v},${v})`],
        ]) {
          q.beginPath();
          P.forEach((p) => q.lineTo(...p));
          q.closePath();
          q.fillStyle = f;
          q.fill();
        }
        g.strokeStyle = css([0.6, 0.5, 0.34]);
        g.lineWidth = 2.2 * kx;
        g.stroke();
      }
    g.restore();
    r.restore();
  });
  if (G) {
    // the lawns of a known place, as they are green on the air photo, on ground that is drier than they are
    const F = placeFrame(G),
      { x, z, nx, nz, bits } = G.lawns,
      B = Uint8Array.from(atob(bits), (q) => q.charCodeAt(0)),
      green = document.createElement("canvas"),
      [ax, az] = F.to([x + nx * 2, z + nz * 2]),
      poly = (L) => {
        g.beginPath();
        for (const q of L) {
          const [X, Z] = F.to(q);
          g.lineTo((X - x0) * kx, (Z - z0) * kz);
        }
        g.closePath();
        g.fill();
      };
    g.fillStyle = css([0.47, 0.5, 0.29]);
    poly(G.edge);
    green.width = nx;
    green.height = nz;
    const q = green.getContext("2d"),
      I = q.createImageData(nx, nz);
    // the kart looks at the place from the other side: both axes run backwards
    for (let i = 0; i < nx * nz; i++)
      if (B[i >> 3] & (1 << (i & 7))) I.data.set([99, 137, 58, 255], (nx * nz - 1 - i) * 4);
    q.putImageData(I, 0, 0);
    g.imageSmoothingQuality = "high";
    g.drawImage(green, (ax - x0) * kx, (az - z0) * kz, nx * 2 * kx, nz * 2 * kz);
    g.fillStyle = css([0.36, 0.55, 0.22]);
    poly(G.lawn);
  }
  if (M.style === "hadar")
    // courtyards are concrete; behind some houses there is a garden
    M.houses.forEach((a, n) => {
      if (rnd(n, 211) > 0.42) return;
      const [x, z] = [(a[2] + a[6]) / 20, (a[3] + a[7]) / 20];
      const [u, v] = [5 + rnd(n, 212) * 9, rnd(n, 213) * 6.28];
      g.beginPath();
      g.ellipse(
        (x + Math.cos(v) * 9 - x0) * kx,
        (z + Math.sin(v) * 9 - z0) * kz,
        u * kx,
        (4 + rnd(n, 214) * 5) * kz,
        0,
        0,
        7,
      );
      g.fillStyle = css(rnd(n, 215) < 0.6 ? [0.36, 0.46, 0.22] : [0.5, 0.48, 0.28]);
      g.fill();
    });
  for (const w of M.streams) {
    path(w, 1);
    g.strokeStyle = css([0.34, 0.4, 0.19]);
    g.lineWidth = 17 * kx;
    g.stroke();
    g.strokeStyle = css([0.24, 0.29, 0.19]);
    g.lineWidth = 4 * kx;
    g.stroke();
  }
  for (const w of M.roads) {
    const dirt = w[0] < 0;
    path(w, 1, 10);
    g.strokeStyle = css(M.style === "hadar" ? FLAT.city : dirt ? [0.66, 0.55, 0.39] : [0.52, 0.48, 0.36]);
    g.lineWidth = (dirt ? -w[0] * 2 : w[0] * 2 + (M.style === "hadar" ? 9 : 4)) * kx;
    g.stroke();
  }
  for (const h of M.houses) {
    path(h, 2, 10);
    g.closePath();
    g.strokeStyle = css(M.style === "hadar" ? FLAT.city : h[0] === "coop" ? [0.62, 0.54, 0.42] : [0.58, 0.55, 0.48]);
    g.lineWidth = 5 * kx;
    g.stroke();
    g.fillStyle = css([0.4, 0.4, 0.38]);
    g.fill();
  }
  const im = g.getImageData(0, 0, S, H),
    al = r.getImageData(0, 0, S, H).data;
  for (let i = 0; i < al.length; i += 4) im.data[i + 3] = al[i];
  return { width: S, height: H, data: new Uint8Array(im.data.buffer) }; // as plain bytes: a canvas would forget the colour where alpha is 0
}

/** shared = { tree, round, car }: pictures of the other world, used here too. A generator: at every yield it can wait for the next picture on the screen (app/worlds.js). */
export function* buildLand(R, T, photos, shared) {
  const D = T.def,
    M = D.land,
    P = T.pts,
    N = T.N,
    urban =
      /[1-9]/.test(M.town || "") ||
      T.cuts.some((C) => C.avenue) ||
      !!M.over?.length ||
      /juice|fuel|mall/.test(M.yard || "") ||
      M.pumps ||
      M.houses.some((q) => q[0] === "store"), // the second sheet of pictures is needed
    hadar = M.style === "hadar", // streets that look like Haifa and not like a new town
    GOAL = T.open ? T.goal : 1e9, // a closed lap has no end
    streets = /[1-9]/.test(M.town || ""),
    town = P.map((p) => +(M.town?.[Math.min(M.town.length - 1, Math.round((p.s / T.len) * (M.town.length - 1)))] ?? 0)),
    gap = P.map((p) =>
      M.gap?.length ? M.gap[Math.min(M.gap.length - 1, Math.round((p.s / T.len) * (M.gap.length - 1)))] / 10 : 0,
    ),
    h = D.half,
    v = h + T.verge,
    bytes = Uint8Array.from(atob(M.h), (c) => c.charCodeAt(0)),
    H = Float32Array.from(new Int16Array(bytes.buffer), (q) => q / 50),
    [x0, x1, z0, z1] = M.box;
  TALL = urban ? 2048 : 1024;
  const at = (p, d, y = 0) => [p.x + p.rx * d, y, p.z + p.rz * d];
  // Everything as wide as the race road is made by the same rules: the race road itself, the other half of a divided road, and a fork with its other half. way = { L: its points,
  // town, inn: metres to the middle of the other half beside each point (0 = none), e: on which side that is (−1 left, 1 right), C: its cut, road: its number in M.roads }
  const AV = T.cuts.filter((C) => C.avenue),
    halfOf = (C) => AV.find((o) => o.mate && T.cuts[o.base] === C),
    ways = [{ L: P, town, inn: P.map((_, i) => Math.max(0, ...AV.map((C) => (C.base === -1 ? C.off[i] : 0)))), e: -1 }];
  if (!T.open) {
    // round a closed lap: the first point once more at its end
    const w = ways[0];
    ways[0] = { ...w, L: [...P, { ...P[0], s: T.len }], town: [...town, town[0]], inn: [...w.inn, w.inn[0]] };
  }
  AV.forEach((C, j) => {
    const base = C.base === -1 ? P : T.cuts[C.base]?.pts;
    ways.push({
      L: C.pts,
      C,
      town: C.pts.map((_, i) => (base === P ? town[C.mate[i]] : 0)),
      inn: base ? C.mate.map((k) => C.off[k]) : Array.from(halfOf(C)?.off || C.pts.map(() => 0)),
      e: base ? 1 : -1,
      road: M.roads.length - AV.length + j,
    });
  });
  const bounds = (a) => {
      let X0 = 1e9,
        X1 = -1e9,
        Z0 = 1e9,
        Z1 = -1e9;
      for (let i = 1; i + 1 < a.length; i += 2) {
        X0 = Math.min(X0, a[i]);
        X1 = Math.max(X1, a[i]);
        Z0 = Math.min(Z0, a[i + 1]);
        Z1 = Math.max(Z1, a[i + 1]);
      }
      return [Math.max(X0, x0), Math.min(X1, x1), Math.max(Z0, z0), Math.min(Z1, z1)];
    },
    inside = (x, z, a) => {
      let c = false;
      for (let i = 1, j = a.length - 2; i < a.length; j = i, i += 2)
        if (a[i + 1] > z !== a[j + 1] > z && x < ((a[j] - a[i]) * (z - a[i + 1])) / (a[j + 1] - a[i + 1]) + a[i])
          c = !c;
      return c;
    };
  // from here on the race is on the car park where it ends
  const lotAt = (M.lot && P.find((p) => p.s > GOAL - 200 && inside(p.x, p.z, [0, ...M.lot.flat()]))?.s) || 1e9;
  const walk = (a, o, k, step, f) => {
    for (let i = o; i + 3 < a.length; i += 2) {
      const X = a[i] / k,
        Z = a[i + 1] / k,
        dx = a[i + 2] / k - X,
        dz = a[i + 3] / k - Z,
        l = hyp(dx, dz);
      for (let s = 0; s < l; s += step) f(X + (dx * s) / l, Z + (dz * s) / l, dx / l, dz / l);
    }
  };
  // a road that never comes near the place does without it
  const near = (g) => {
    const f = placeFrame(g);
    const [mx, mz] = [0, 1].map((k) => g.edge.reduce((t, q) => t + q[k], 0) / g.edge.length);
    const reach = Math.max(...g.edge.map((q) => hyp(q[0] - mx, q[1] - mz))) + 500;
    return P.some((p) => {
      const q = f.from([p.x, p.z]);
      return hyp(q[0] - mx, q[1] - mz) < reach;
    });
  };
  const G = D.place && near(D.place) ? D.place : null,
    gFrame = G && placeFrame(G),
    known = (x, z) => !!G && within(gFrame.from([x, z]), G.edge); // inside a place that is built as it is
  const inCampus = (p) => M.areas.some((a) => a[0] === "campus" && inside(p.x, p.z, a)),
    campus = P.map(inCampus),
    pads = M.pads.map((a) => {
      const L = [];
      for (let i = 0; i + 1 < a.length; i += 2) L.push([a[i] / 10, a[i + 1] / 10]);
      return L;
    });
  // ---------- the bank: the road lies BANK metres above the fields and slopes down to them behind its shoulder. One byte for every 2 m; everything that stands there is lifted with it ----------
  const BANK = 0.8,
    TALLEST = M.decks?.length ? 9.5 : BANK, // what a full byte of the picture stands for: a bridge is a bank with nothing under it
    SH = 1.2,
    RUN = 3.6,
    bw = Math.ceil((x1 - x0) / 2),
    bh = Math.ceil((z1 - z0) / 2),
    bank = new Uint8Array(bw * bh),
    raise = (x, z, r, a = 1) => {
      const R1 = r + RUN,
        i0 = Math.max(0, Math.floor((x - R1 - x0) / 2)),
        i1 = Math.min(bw - 1, Math.ceil((x + R1 - x0) / 2)),
        j0 = Math.max(0, Math.floor((z - R1 - z0) / 2)),
        j1 = Math.min(bh - 1, Math.ceil((z + R1 - z0) / 2));
      for (let j = j0; j <= j1; j++)
        for (let i = i0; i <= i1; i++) {
          const u =
              Math.min(1, Math.max(0, (R1 - hyp(x0 + i * 2 + 1 - x, z0 + j * 2 + 1 - z)) / RUN)) *
              a *
              255 *
              (BANK / TALLEST),
            o = j * bw + i;
          if (u > bank[o]) bank[o] = u;
        }
    };
  yield;
  {
    let k = 1;
    const gone = Math.min(GOAL + 6, lotAt);
    P.forEach((p, i) => {
      k += Math.max(-0.07, Math.min(0.07, (campus[i] || town[i] || p.s > gone ? 0 : 1) - k));
      if (i === 0) k = campus[0] ? 0 : 1;
      if (k < 0.02) return;
      raise(p.x, p.z, h + SH, k);
      for (const e of [0, 1])
        if (p.ex[e] > 0.4) {
          const d = (e ? 1 : -1) * p.ex[e];
          raise(p.x + p.rx * d, p.z + p.rz * d, h + SH, k);
        }
    });
    for (const [s, e] of M.bays)
      for (let o = -20; o <= 20; o += 2) {
        const p = T.at(s + o);
        raise(p.x + p.rx * e * 8, p.z + p.rz * e * 8, 6.4);
      }
  }
  yield;
  for (const w of ways.slice(1)) {
    yield;
    let k = 0;
    w.L.forEach((p, i) => {
      k += Math.max(-0.07, Math.min(0.07, (w.town[i] ? 0 : 1) - k));
      if (k > 0.02) raise(p.x, p.z, h + SH, k);
      if (k > 0.02 && w.e > 0)
        for (let d = h; d < (w.inn[i] || 0) - h + 1; d += 4) raise(p.x + p.rx * d, p.z + p.rz * d, 4, k); // the strip lies as high as both
    });
  }
  yield;
  for (const [x, z, , r] of M.rounds) raise(x, z, r + SH);
  yield;
  for (const L of pads) {
    yield;
    const c = [0, 1].map((i) => L.reduce((s, p) => s + p[i], 0) / L.length);
    raise(c[0], c[1], Math.max(...L.map((p) => hyp(p[0] - c[0], p[1] - c[1]))));
  }
  yield;
  M.roads.forEach((w, n) => {
    if (w[0] < 0 || M.bits[n] & 16) return;
    const L = [];
    walk(w, 1, 10, 2, (x, z) => L.push([x, z]));
    for (const K of [M.bits[n] & 4 ? L : null, M.bits[n] & 8 ? [...L].reverse() : null])
      if (K)
        for (let i = 0; i < Math.min(K.length, 26); i++) {
          const o = bankOf(K[0][0], K[0][1]);
          raise(K[i][0], K[i][1], w[0] + 0.8, o * Math.min(1, (26 - i) / 16));
        }
  });
  function bankOf(x, z) {
    const i = Math.floor((x - x0) / 2),
      j = Math.floor((z - z0) / 2);
    return i < 0 || j < 0 || i >= bw || j >= bh ? 0 : Math.min(1, (bank[j * bw + i] / 255) * (TALLEST / BANK));
  }
  // bridges: the road lies on a deck, the ground (and a road) goes through below. spans = the squares of the picture that are deck
  const baseAt = (x, z) => {
    const u = Math.max(0, Math.min(M.nx - 1.001, (x - M.x0) / M.step)),
      w = Math.max(0, Math.min(M.nz - 1.001, (z - M.z0) / M.step)),
      i = u | 0,
      j = w | 0,
      [a, b, o] = [u - i, w - j, j * M.nx + i];
    return (H[o] * (1 - a) + H[o + 1] * a) * (1 - b) + (H[o + M.nx] * (1 - a) + H[o + M.nx + 1] * a) * b;
  };
  const spans = new Map();
  yield;
  for (const w of ways)
    w.L.forEach((p, i) => {
      if (p.deck === undefined) return;
      for (let d = -h - 4.4; d <= h + 4.4; d += 1) {
        if (w.inn[i] && d * w.e > w.inn[i] / 2 + 1) continue;
        for (const t of [-1, 0, 1]) {
          const a = Math.floor((p.x + p.rx * d + p.tx * t - x0) / 2),
            b = Math.floor((p.z + p.rz * d + p.tz * t - z0) / 2),
            o = b * bw + a;
          if (a < 0 || b < 0 || a >= bw || b >= bh) continue;
          const up = p.deck + BANK - baseAt(x0 + a * 2 + 1, z0 + b * 2 + 1);
          spans.set(o, Math.max(spans.get(o) || 0, Math.min(255, Math.round((up / TALLEST) * 255))));
        }
      }
    });
  yield;
  for (const [o, q] of spans) bank[o] = Math.max(bank[o], q);
  /** How much higher the picture lies here than what is under a bridge: things below take it off again. */
  const lifted = (x, z) => {
    if (!spans.size) return 0;
    const i = Math.floor((x - x0) / 2),
      j = Math.floor((z - z0) / 2);
    for (const [a, b] of [[0, 0], [1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [-1, -1], [1, -1], [-1, 1]]) if (spans.has((j + b) * bw + i + a)) return R.groundAt(x, z) - baseAt(x, z); // prettier-ignore
    return 0;
  };
  const paint = paintMap(M, x0, x1, z0, z1, G);
  yield;
  R.setLand({ nx: M.nx, nz: M.nz, step: M.step, x0: M.x0, z0: M.z0, h: H }, paint, [x0, x1, z0, z1], {
    nx: bw,
    nz: bh,
    box: [x0, x0 + bw * 2, z0, z0 + bh * 2],
    h: TALLEST,
    v: bank,
  });
  // ---------- chunks ----------
  const NEAR = 330,
    NAMES = [
      "close",
      "afar",
      "road",
      "side",
      "land",
      "built",
      "flat",
      "leaf",
      "dark",
      "cast",
      "solid",
      "tuft",
      "giva",
      "wire",
      "board",
      "fine", // small things, plain colours: only drawn where one can make them out
    ],
    chunkAt = (s) => {
      const p = T.at(s);
      return { x: p.x, z: p.z, r: 0, m: Object.fromEntries(NAMES.map((n) => [n, new MB()])) };
    },
    chunks = Array.from({ length: Math.ceil(T.len / CH) }, (_, i) => chunkAt((i + 0.5) * CH)),
    own0 = new Map();
  const lane0 = chunks.length - 1; // a fork has chunks of its own; the other half of a road shares those of the road
  const apart = (C) => C.fork || (C.name && !C.avenue && !C.hall); // it runs far from the road
  yield;
  for (const C of T.cuts)
    if (apart(C)) {
      own0.set(C, chunks.length);
      for (let i = 0; i < Math.ceil(C.len / CH); i++) chunks.push(chunkAt(C.s0 + Math.min(C.len - 1, (i + 0.5) * CH)));
    }
  const chunkOf = (s) => {
    if (s <= T.len) return Math.max(0, Math.min(lane0, Math.floor(s / CH)));
    const p = T.at(s),
      C = T.cuts[(p.cut || 1) - 1];
    if (own0.has(C)) return own0.get(C) + Math.min(Math.ceil(C.len / CH) - 1, Math.max(0, Math.floor((s - C.s0) / CH)));
    if (!C.mate) return chunkOf(T.flat(s));
    const k = C.mate[Math.max(0, Math.min(C.N - 1, Math.round((s - C.s0) / C.ds)))];
    return chunkOf((C.base === -1 ? P : T.cuts[C.base].pts)[k].s);
  };
  const coarse = [P, ...T.cuts.filter(apart).map((C) => C.pts)].flatMap((L) => L.filter((_, i) => i % 8 === 0)),
    BLOCK = 128, // the points of the road by squares, because this is asked for everything that stands here
    blocks = new Map(),
    nearest = (x, z) => {
      let b = null,
        d = 1e18;
      const look = (list) => {
        for (const p of list) {
          const q = (p.x - x) ** 2 + (p.z - z) ** 2;
          if (q < d) {
            d = q;
            b = p;
          }
        }
      };
      const [u, w] = [Math.floor(x / BLOCK), Math.floor(z / BLOCK)];
      for (let r = 0; r <= 3; r++) {
        for (let i = -r; i <= r; i++)
          for (let j = -r; j <= r; j += Math.abs(i) === r ? 1 : 2 * r || 1) {
            const list = blocks.get((u + i) * 65536 + w + j);
            if (list) look(list);
          }
        if (d < (r * BLOCK) ** 2) return { p: b, d: Math.sqrt(d) }; // nothing in a square further out can be nearer
      }
      look(coarse);
      return { p: b, d: Math.sqrt(d) };
    },
    home = (x, z) => piece(nearest(x, z).p);
  yield;
  for (const p of coarse) {
    yield;
    const k = Math.floor(p.x / BLOCK) * 65536 + Math.floor(p.z / BLOCK);
    if (blocks.has(k)) blocks.get(k).push(p);
    else blocks.set(k, [p]);
  }
  const piece = (p) => chunks[chunkOf(p.s)].m;
  // on which side of the race road does another road join at p?
  const joins = [];
  yield;
  M.roads.forEach((w, n) => {
    for (const [b, i] of [
      [4, 1],
      [8, w.length - 2],
    ])
      if (w[0] > 0 && M.bits[n] & b) {
        const q = T.locate(w[i] / 10, w[i + 1] / 10);
        if (hyp(q.p.x - w[i] / 10, q.p.z - w[i + 1] / 10) < 26) joins.push([q.s, Math.sign(q.d), w[0]]);
      }
  });
  const sideOf = (p, e) => joins.some(([s, k, r]) => k === e && Math.abs(s - p.s) < r + 2.5);
  // ---------- what is taken: 2 m squares where nothing may be planted ----------
  const gw = Math.ceil((x1 - x0) / 2),
    gh = Math.ceil((z1 - z0) / 2),
    busy = new Uint8Array(gw * gh),
    mark = (x, z, r) => {
      const a = Math.max(0, Math.floor((x - r - x0) / 2)),
        b = Math.min(gw - 1, Math.floor((x + r - x0) / 2)),
        c = Math.max(0, Math.floor((z - r - z0) / 2)),
        d = Math.min(gh - 1, Math.floor((z + r - z0) / 2));
      for (let j = c; j <= d; j++) busy.fill(1, j * gw + a, j * gw + b + 1);
    };
  const open = (x, z) => {
    const i = Math.floor((x - x0) / 2),
      j = Math.floor((z - z0) / 2);
    return i >= 0 && j >= 0 && i < gw && j < gh && !busy[j * gw + i];
  };
  yield;
  for (const C of T.cuts) if (apart(C)) for (const p of C.pts) mark(p.x, p.z, C.half + C.verge + 1.5);
  yield;
  for (const w of ways) for (const p of w.L) mark(p.x, p.z, p.deck === undefined ? v + 0.5 : v + 8);
  const E = T.nth(N - 1),
    yard = M.yard && ((f, r, y = 0) => [E.x + E.tx * f + E.rx * r, y, E.z + E.tz * f + E.rz * r]);
  if (yard)
    for (let f = -44; f < 44; f += 2)
      for (let r = -20; r <= 20; r += 2) {
        const [x, , z] = yard(f, r);
        mark(x, z, 2);
      }
  yield;
  // no trees on the car park at the end, nor where they would hide what is worth seeing
  for (const L of [M.lot, ...(M.bare || [])].filter(Boolean)) {
    yield;
    const [xs, zs] = [0, 1].map((k) => L.map((q) => q[k]));
    for (let x = Math.min(...xs); x < Math.max(...xs); x += 2)
      for (let z = Math.min(...zs); z < Math.max(...zs); z += 2) if (inside(x, z, [0, ...L.flat()])) mark(x, z, 1);
  }
  yield;
  for (const L of pads) for (const [x, z] of L) mark(x, z, 3);
  const paved = new Set(); // squares of 2 m on which another road lies: no grass there
  yield;
  for (const w of M.roads)
    walk(w, 1, 10, 2, (x, z) => {
      mark(x, z, Math.abs(w[0]) + 1);
      if (nearest(x, z).d < 30)
        for (let a = -Math.abs(w[0]); a <= Math.abs(w[0]) + 1; a += 2)
          for (let b = -Math.abs(w[0]); b <= Math.abs(w[0]) + 1; b += 2)
            paved.add(Math.floor((x + a) / 2) * 1e5 + Math.floor((z + b) / 2));
    });
  yield;
  // the mouths of a roundabout one can go round on both sides stay clear of trees
  for (const [x, z, , r] of M.rounds) mark(x, z, r + (hadar && T.rings.some((g) => hyp(g.x - x, g.z - z) < 5) ? 9 : 1));
  const polys = M.houses.map((a) => {
    const L = [];
    for (let i = 2; i + 1 < a.length; i += 2) L.push([a[i] / 10, a[i + 1] / 10]);
    return L;
  });
  yield;
  for (const L of polys) {
    yield;
    const a = [0, 1].map((c) => Math.min(...L.map((p) => p[c]))),
      b = [0, 1].map((c) => Math.max(...L.map((p) => p[c])));
    for (let x = a[0] - 1; x <= b[0] + 1; x += 2) for (let z = a[1] - 1; z <= b[1] + 1; z += 2) mark(x, z, 1);
  }
  yield;
  // room for the scenes of a race
  for (const q of T.sites) {
    yield;
    if (q.kind === "field") mark(q.x, q.z, ROOM - 1);
    if (q.kind === "strip")
      for (let m = -STRIP.long / 2; m <= STRIP.long / 2; m += 4) {
        const p = T.on(q.s + m, q.d);
        mark(p.x, p.z, STRIP.r);
      }
  }
  // ---------- planting ----------
  const tree = (mb, kind, x, z, s, t) => {
    const [i, j] = TREES[kind],
      u0 = (i + 0.004) / 4,
      u1 = (i + 0.996) / 4,
      v0 = (j + 0.004) / 4,
      v1 = (j + 0.994) / 4,
      flip = rnd(x, z) < 0.5,
      c = [t, t, t * 0.97],
      q = (sx, y, u, w) => ({ p: [x, -0.1, z], n: UP, o: [sx * s, y * s, 0], c, u: [flip ? u0 + u1 - u : u, w] }),
      V = [q(-0.5, 0, u0, v1), q(0.5, 0, u1, v1), q(0.5, 1, u1, v0), q(-0.5, 1, u0, v0)];
    for (const k of [0, 1, 2, 0, 2, 3]) mb.v.push(V[k]);
  };
  const lay = (mb, x, z, long, wide, back, [u0, v0, u1, v1], y = 0.05) => {
    const [a, b] = DIR,
      Q = (l, s) => [x + a * l - b * s, y, z + b * l + a * s],
      V = [
        [Q(-back, -wide / 2), u0, v0],
        [Q(-back, wide / 2), u1, v0],
        [Q(long, wide / 2), u1, v1],
        [Q(long, -wide / 2), u0, v1],
      ].map(([p, u, w]) => ({ p, n: UP, c: W, u: [u, w] }));
    for (const k of [0, 2, 1, 0, 3, 2]) mb.v.push(V[k]);
  };
  const shade = (mb, x, z, long, wide, back = wide * 0.35) => lay(mb, x, z, long, wide, back, [0, 0, 1, 1], 0.06);
  let trees = 0;
  const plant = (kind, x, z, s = 1, r = 1.6) => {
    if (!open(x, z) || known(x, z) || nearBridge(M, x, z)) return false;
    return grow(kind, x, z, KIND[kind] * s, r);
  };
  /** A tree S metres high at a place that is known to be free. */
  const grow = (kind, x, z, S, r = 1.6) => {
    const q = nearest(x, z);
    if (q.d > 400) return false;
    const m = piece(q.p);
    tree(m.leaf, kind, x, z, S, 0.84 + rnd(x, z + 3) * 0.26);
    if (q.d < 70 && S > 3) {
      const [i, j] = TREES[kind];
      lay(m.cast, x, z, S * REACH, S, 0, [(i + 0.01) / 4, (j + 0.994) / 4, (i + 0.99) / 4, (j + 0.01) / 4]);
    }
    if (q.d < 130) shade(m.dark, x, z, S * 0.16, S * 0.3, S * 0.14);
    mark(x, z, r);
    if (q.d < STRAY + 6) T.solids.circle(x, z, kind === "bush" ? S * 0.3 : 0.22 + S * 0.012, kind === "bush");
    trees++;
    return true;
  };

  // ---------- the road, the roads that meet it, and the land ----------
  // where the paving is wider (corners of junctions, roundabouts) the edge line, gravel and grass move outwards with it
  const noLine = (p) => M.cross.some((c) => Math.abs(c - p.s) < 5.5),
    quad = (mb, p, q, a0, a1, b0, b1, ea, eb, col, y = 0) => {
      const V = [
        [p, a0, ea],
        [p, a1, ea],
        [q, b1, eb],
        [q, b0, eb],
      ].map(([o, d, e]) => ({ p: at(o, d, y), n: UP, c: col, u: [d - e, o.s] }));
      for (const k of a1 > a0 ? [0, 1, 2, 0, 2, 3] : [0, 2, 1, 0, 3, 2]) mb.v.push(V[k]);
    };
  const lit = [];
  yield;
  for (const [x, z] of M.lights) {
    yield;
    const q = T.locate(x, z);
    if (hyp(q.p.x - x, q.p.z - z) < 26 && !lit.some((s) => Math.abs(s - q.s) < 30)) lit.push(q.s);
  }
  // a kerb runs along the road inside the campus, round a roundabout and at a junction with lights; not where another road comes in
  const nearRing = (p) => M.rounds.some(([x, z, , r]) => hyp(p.x - x, p.z - z) < r + 26),
    padBox = pads.map((L) => [0, 1].flatMap((k) => [Math.min(...L.map((q) => q[k])), Math.max(...L.map((q) => q[k]))])),
    padFlat = pads.map((L) => [0, ...L.flat()]),
    onPad = (p) => padBox.some(([a, b, c, d], n) => p.x > a && p.x < b && p.z > c && p.z < d && inside(p.x, p.z, padFlat[n])), // prettier-ignore
    nearMouth = (p) => M.rounds.some(([x, z, , r]) => hyp(p.x - x, p.z - z) < r + 9);
  /** Where a short cut over real lanes crosses the strip of a divided road, the strip is open. */
  const LANES = T.cuts.filter(apart).filter((C) => !C.avenue);
  const laneAt = new Set();
  const laneKey = (x, z) => Math.floor(x / 8) * 65536 + Math.floor(z / 8);
  yield;
  for (const C of LANES) for (const q of C.pts) for (const a of [-8, 0, 8]) for (const b of [-8, 0, 8]) laneAt.add(laneKey(q.x + a, q.z + b)); // prettier-ignore
  const onLane = (x, z) => laneAt.has(laneKey(x, z)) && LANES.some((C) => C.pts.some((q) => hyp(q.x - x, q.z - z) < C.half + 2.4)); // prettier-ignore
  /** What kind of kerb there is beside point i of a way on side e: 0 none, 2 and 3 red and white (yellow at a bus stop), 4 grey. */
  const kerbOf = (w, i, e) => {
    const p = w.L[i],
      race = w === ways[0],
      k = e > 0 ? 1 : 0,
      near = (d, more) => taken(p.x + p.rx * e * d, p.z + p.rz * e * d, more, w.road),
      bay = race && M.bays.some(([s, o]) => o === e && Math.abs(s - p.s) < 20.5),
      s = race ? p.s : w.C.base === -1 ? T.flat(p.s) : -999,
      edge = h + p.ex[k] + 0.9;
    if (race && p.s > GOAL - 4) return 0;
    if (e === w.e && w.inn[i] && !(race && nearRing(p) && p.ex[0] > 0.05)) {
      // along the strip between the two halves
      const m = (e * w.inn[i]) / 2;
      return w.inn[i] / 2 < h + 0.55 ||
        onLane(p.x + p.rx * m, p.z + p.rz * m) ||
        onPad({ x: p.x + p.rx * m, z: p.z + p.rz * m }) ||
        nearMouth(p)
        ? 0
        : 4;
    }
    if (w.town[i] && !nearRing(p)) return near(edge, 1.2) ? 0 : bay ? 3 : 4;
    if (bay) return 3;
    if (race && k === 0 && p.wall[0] < v - 1.1 && (!town[i] || M.rounds.some(([x, z, , r]) => hyp(p.x - x, p.z - z) < r + 8))) return 0; // prettier-ignore
    const kind = nearRing(p) ? 2 : lit.some((o) => Math.abs(o - s) < 62) ? 2 : 0;
    if (!kind || (!race && nearMouth(p))) return 0;
    return near(edge, 2.4) || onPad({ x: p.x + p.rx * e * edge, z: p.z + p.rz * e * edge }) ? 0 : kind;
  };
  yield;
  for (const w of ways) w.kerbed = w.L.map((_, i) => [-1, 1].map((e) => kerbOf(w, i, e)));
  /** Does a road other than number own lie within more metres (at most 3) of this place? The pieces of road are kept by squares, so that only the near ones are measured. */
  function taken(X, Z, more = 2.4, own = -1) {
    const list = takenGrid().get(Math.floor(X / 16) * 65536 + Math.floor(Z / 16));
    if (!list) return false;
    for (const [n, r, ax, az, dx, dz, l2] of list) {
      if (n === own) continue;
      const u = Math.max(0, Math.min(1, ((X - ax) * dx + (Z - az) * dz) / l2));
      if (hyp(ax + dx * u - X, az + dz * u - Z) < r + more) return true;
    }
    return false;
  }
  /** Close to a bridge of the race, where another road passes below. */
  function decked(x, z) {
    return (M.decks || []).some((D) => {
      const p = T.at((D.from + D.to) / 2);
      return hyp(p.x - x, p.z - z) < 95;
    });
  }
  function takenGrid() {
    if (takenGrid.cells) return takenGrid.cells;
    const cells = (takenGrid.cells = new Map());
    M.roads.forEach((w, n) => {
      if (w[0] < 0) return;
      const below = M.bits[n] & 32;
      const r = w[0] + 3;
      for (let i = 1; i + 3 < w.length; i += 2) {
        const [ax, az, bx, bz] = [w[i] / 10, w[i + 1] / 10, w[i + 2] / 10, w[i + 3] / 10],
          [dx, dz] = [bx - ax, bz - az],
          l2 = dx * dx + dz * dz;
        if (!l2 || (below && lifted((ax + bx) / 2, (az + bz) / 2)) || (below && decked(ax, az))) continue;
        const piece = [n, w[0], ax, az, dx, dz, l2],
          k = Math.ceil(Math.sqrt(l2) / 16),
          seen = new Set();
        for (let q = 0; q <= k; q++)
          for (let u = -r - 16; u <= r + 16; u += 8)
            for (let v = -r - 16; v <= r + 16; v += 8)
              seen.add(Math.floor((ax + (dx * q) / k + u) / 16) * 65536 + Math.floor((az + (dz * q) / k + v) / 16));
        for (const c of seen) {
          if (cells.has(c)) cells.get(c).push(piece);
          else cells.set(c, [piece]);
        }
      }
    });
    return cells;
  }
  const B = M.begin,
    inner = P.map((o, i) => {
      let n = 0;
      for (let k = -4; k <= 4; k++) n += campus[Math.max(0, Math.min(N - 1, i + k))] ? 1 : 0;
      return B.lane && !o.dirt ? n / 9 : 0;
    }); // inside the gate: one lane of asphalt, no paint, gravel beside it
  const surface = (w) => {
    const { L, kerbed, inn } = w,
      N = L.length,
      race = w === ways[0],
      slimAt = (i) => (race ? inner[i] || 0 : 0);
    const meets = L.map((p) =>
        [-1, 1].map((e) => {
          const d = e * (h + p.ex[e > 0 ? 1 : 0] + 1);
          return taken(p.x + p.rx * d, p.z + p.rz * d, 0.3, w.road) ? 5 : 0;
        }),
      ),
      met = L.map((_, i) =>
        [0, 1].map((k) => Math.max(...[-2, -1, 0, 1, 2].map((j) => meets[Math.max(0, Math.min(N - 1, i + j))][k]))),
      ); // another road comes in here: asphalt right across its mouth
    for (let i = 0; i < N - 1; i++) {
      const p = L[i],
        q = L[i + 1],
        mb = piece(p).road;
      if (race && yard && (p.s > T.len - 34 || p.s > lotAt)) break;
      if (!race && nearMouth(p)) {
        // into a roundabout: bare asphalt, over what lies there
        for (const e of [-1, 1]) quad(mb, p, q, 0, e * h, 0, e * h, 0.75 * e, 0.75 * e, [0, 0, 0], 0.012);
        continue;
      }
      /* the lot is paved as one */ for (const e of [-1, 1]) {
        const g0 = e === w.e ? (inn[i] || inn[i + 1]) / 2 : 0, // as far as the middle of the strip that divides the road
          g1 = e === w.e ? (inn[i + 1] || inn[i]) / 2 : 0,
          both = g0 > 0 && Math.min(g0, g1) < h + 0.55; // here the two halves are still one strip of asphalt
        if (!race && both && Math.min(g0, g1) < 0.4) continue;
        const k = e > 0 ? 1 : 0,
          a = p.bay ? 0 : p.ex[k], // a filling station has its own paving
          b = q.bay ? 0 : q.ex[k],
          far = v + 3;
        if (
          a + b < 0.05 &&
          !g0 &&
          p.wall[k] > v - 1.1 &&
          p.deck === undefined &&
          !met[i][k] &&
          !met[i + 1][k] &&
          bankOf(p.x, p.z) < 0.02 &&
          !kerbed[i][k] &&
          !kerbed[i + 1][k] &&
          !slimAt(i) &&
          !slimAt(i + 1)
        ) {
          quad(mb, p, q, 0, e * far, 0, e * far, 0, 0, p.dirt ? EARTH : sideOf(p, e) ? [1, 0, 1] : W);
          continue;
        }
        const open = a + b > 0.6,
          isle = race && k === 0 && nearRing(p),
          end = (o, x, g) =>
            Math.min(
              g || 99,
              o.deck === undefined ? 99 : h + 3, // a bridge has no shoulder
              isle ? Math.min(x + far, o.wall[k] + (o.wall[k] < v - 1.1 ? 1.2 : 4)) : Math.min(x + far, v + 3),
            );
        const slim = slimAt(i) + slimAt(i + 1) > 0,
          m0 = slim ? 2 : T.def.lanes === 3 ? h - 2.6 : h - 0.9,
          dash = (both && !race && Math.min(g0, g1) < 4.5) || p.ex[k] < -0.4 ? 0 : 1; // no line down the middle of a lane
        quad(
          mb,
          p,
          q,
          0,
          e * Math.min(m0, g0 || 99),
          0,
          e * Math.min(m0, g1 || 99),
          0,
          0,
          p.dirt ? EARTH : slim ? [0, 0, 0] : [1, 0, dash],
        );
        if (both && Math.min(g0, g1) <= m0) {
          if (Math.max(g0, g1) > m0)
            quad(mb, p, q, e * Math.min(m0, g0), e * g0, e * Math.min(m0, g1), e * g1, e * 3, e * 3, [0, 0, 0]);
          continue;
        }
        const ea = Math.max(Math.min(h, g0 || h), end(p, a, g0)),
          eb = Math.max(Math.min(h, g1 || h), end(q, b, g1)),
          ka = both
            ? 3
            : hadar
              ? 9 -
                a /* asphalt from kerb to kerb and beyond: the picture of the road is pushed so far aside that its verges are never reached */
              : kerbed[i][k]
                ? 0.75
                : met[i][k] || ((B.lane || h) - h) * slimAt(i),
          kb = both
            ? 3
            : hadar
              ? 9 - b
              : kerbed[i + 1][k]
                ? 0.75
                : met[i + 1][k] || ((B.lane || h) - h) * slimAt(i + 1),
          col = p.dirt
            ? EARTH
            : (open && (k === 0 || noLine(p)) && M.rounds.some(([x, z]) => hyp(p.x - x, p.z - z) < 45)) ||
                ka ||
                kb ||
                slim
              ? [0, 0, 0]
              : [1, 1, 0],
          flat = bankOf(p.x, p.z) < 0.02;
        let la = m0,
          lb = m0;
        if (p.deck !== undefined) {
          // asphalt as far as the rail, and the edge line on it
          quad(mb, p, q, e * la, e * ea, e * lb, e * eb, 0, 0, [-1, 0, 0]);
          if (ea > h + a && eb > h + b) {
            const line = (o, d) => at(o, e * (h + d), 0.02);
            face(piece(p).flat, line(p, a - 0.55), line(q, b - 0.55), line(q, b - 0.38), line(p, a - 0.38), UP, "plain", [0.84, 0.83, 0.78]); // prettier-ignore
          }
          continue;
        }
        for (const c of flat ? [99] : [SH, SH + RUN * 0.5, SH + RUN, 99]) {
          const na = Math.min(ea, h + a + c),
            nb = Math.min(eb, h + b + c);
          if (na > la || nb > lb) quad(mb, p, q, e * la, e * na, e * lb, e * nb, e * (a + ka), e * (b + kb), col);
          la = na;
          lb = nb;
        }
      }
    }
  };
  yield;
  for (const w of ways) {
    yield;
    surface(w);
  }
  yield;
  // where one road becomes two, or two become one, there is one piece of asphalt over the seam
  for (const w of ways) {
    yield;
    if (w.e > 0 || T.def.fast) continue;
    for (let i = 0; i < w.L.length - 1; i++) {
      const [a, b] = [w.inn[i], w.inn[i + 1]];
      if (!(a > 0 && b > 0) || Math.min(a, b) > 2 * h + 1.3) continue;
      const [p, q] = [w.L[i], w.L[i + 1]];
      const wide = (g) => Math.min(h - 0.5, Math.max(1.2, g / 2 + 0.6));
      const [ka, kb] = [Math.min(h - 0.5, a / 2 + 1), Math.min(h - 0.5, b / 2 + 1)];
      quad(piece(p).side, p, q, -a / 2 - wide(a), -a / 2 + ka, -b / 2 - wide(b), -b / 2 + kb, 0, 0, [-1, 0, 0], 0.03);
    }
  }
  yield;
  for (const { L, kerbed } of ways)
    for (let i = 0; i < L.length - 1; i++)
      for (const e of [-1, 1]) {
        const k = e > 0 ? 1 : 0,
          kind = kerbed[i][k];
        if (!kind || !kerbed[i + 1][k]) continue;
        /* 2, 3 = red and white, yellow at a bus stop; 4 = grey, as along most streets */ const p = L[i],
          q = L[i + 1],
          mb = piece(p).built,
          a = h + p.ex[k] + 0.05,
          b = h + q.ex[k] + 0.05,
          F = (o, y0, o1, y1, n, skin, col) =>
            face(
              n === UP ? piece(p).flat : mb,
              at(p, e * (a + o), y0),
              at(q, e * (b + o), y0),
              at(q, e * (b + o1), y1),
              at(p, e * (a + o1), y1),
              n,
              skin,
              col,
            ),
          deep = kind === 3 ? 3.6 : kind === 4 ? 0.5 : 1.75,
          tone =
            kind === 4
              ? i % 2
                ? [0.74, 0.73, 0.7]
                : [0.67, 0.66, 0.63]
              : i % 2
                ? kind === 3
                  ? [0.9, 0.68, 0.08]
                  : [0.95, 0.94, 0.9]
                : [0.72, 0.12, 0.09],
          inw = [-p.rx * e, 0.2, -p.rz * e];
        F(0, -0.02, 0.03, 0.17, inw, "plain", tone);
        F(0.03, 0.17, 0.24, 0.18, UP, "plain", tone);
        F(0.24, 0.18, deep, 0.18, UP, "concrete", [0.8, 0.72, 0.64]);
        F(
          deep,
          0.18,
          deep + 0.03,
          -0.3,
          inw.map((w) => -w),
          "concrete",
          [0.7, 0.66, 0.6],
        );
      }
  yield;
  // in open country the strip between the two halves is paved in the colour of sand, with a post here and there and a bush where it is wide
  for (const w of ways)
    if (w.e < 0)
      for (let i = 0; i < w.L.length - 1; i++) {
        const [p, q] = [w.L[i], w.L[i + 1]],
          [a, b] = [w.inn[i], w.inn[i + 1]];
        if (w.town[i] || !w.kerbed[i][0] || !w.kerbed[i + 1][0] || !a || !b) continue;
        const mb = piece(p).built,
          o = h + 0.5;
        face(
          piece(p).flat,
          at(p, -o, 0.18),
          at(q, -o, 0.18),
          at(q, o - b, 0.18),
          at(p, o - a, 0.18),
          UP,
          ...(a > 2 * h + 16 ? ["grass", [0.62, 0.6, 0.42]] : ["paving", [0.98, 0.84, 0.7]]), // a wide one is planted
        );
        for (let u = -a / 2 - 1; u <= -a / 2 + 1; u += 1)
          paved.add(Math.floor((p.x + p.rx * u) / 2) * 1e5 + Math.floor((p.z + p.rz * u) / 2));
        if (i % 12 === 6) block(mb, ...at(p, -a / 2, 0.18), 0.06, 0.75, 0.05, p.th, "plain", [0.94, 0.94, 0.92]);
        else if (a > 2 * h + 4.4 && rnd(i, 71) < 0.35) {
          const [x, , z] = at(p, -a / 2 + (rnd(i, 72) - 0.5) * (a - 2 * h - 3.6));
          tree(piece(p).leaf, "bush", x, z, KIND.bush * (0.24 + rnd(i, 73) * 0.14), 0.9 + rnd(i, 74) * 0.2);
        }
      }
  // a paved place: a polygon of asphalt, cut small enough to follow the ground
  const pave = (L, y, kind = -1) => {
    if (
      L.reduce((s, p, i) => {
        const q = L[(i + 1) % L.length];
        return s + p[0] * q[1] - q[0] * p[1];
      }, 0) < 0
    )
      L = [...L].reverse();
    const tris = ears(L),
      cut = (a, b, c) => {
        const l = [hyp(a[0] - b[0], a[1] - b[1]), hyp(b[0] - c[0], b[1] - c[1]), hyp(c[0] - a[0], c[1] - a[1])],
          m = Math.max(...l);
        if (m > 4.5) {
          const [p, q, r] = m === l[0] ? [a, b, c] : m === l[1] ? [b, c, a] : [c, a, b],
            o = [(p[0] + q[0]) / 2, (p[1] + q[1]) / 2];
          cut(p, o, r);
          cut(o, q, r);
          return;
        }
        const mb = home(a[0], a[1]).side;
        for (const [x, z] of [a, c, b]) mb.v.push({ p: [x, y, z], n: UP, c: [kind, 0, 0], u: [x, z] });
      };
    for (let i = 0; i < tris.length; i += 3) cut(L[tris[i]], L[tris[i + 1]], L[tris[i + 2]]);
  };
  yield;
  for (const L of pads) pave(L, 0.035);
  yield;
  for (const L of M.asphalt || []) pave(L, 0.045); // where the lines of two roads would lie across each other
  yield;
  // where a short cut leaves the road and comes back the narrow corner between the two is paved
  for (const C of T.cuts) {
    yield;
    if (C.avenue) continue;
    const corner = C.pts.map((q) => {
      const p = P.reduce((a, o) => (hyp(o.x - q.x, o.z - q.z) < hyp(a.x - q.x, a.z - q.z) ? o : a));
      const D = (q.x - p.x) * p.rx + (q.z - p.z) * p.rz;
      const [e, gore] = [Math.sign(D), Math.abs(D) - h - C.half];
      if (gore < -1 || gore > 7) return null;
      const a = at(p, e * (h - 0.4));
      const l = hyp(a[0] - q.x, a[2] - q.z);
      const k = (C.half - 0.4) / l;
      return { a: [a[0], a[2]], b: [q.x + (a[0] - q.x) * k, q.z + (a[2] - q.z) * k] };
    });
    for (let j = 0; j + 1 < corner.length; j++) {
      const [u, w] = [corner[j], corner[j + 1]];
      if (u && w && hyp(u.a[0] - w.a[0], u.a[1] - w.a[1]) < 8) pave([u.a, w.a, w.b, u.b], 0.03, -1);
    }
  }
  // where the strip is open there is asphalt from one roadway to the other
  if (LANES.length) {
    const { inn } = ways[0];
    for (let i = 0; i + 1 < N; i++) {
      const [p, q] = [P[i], P[i + 1]];
      const open = (o, w) => w > 2 * h && onLane(o.x - (o.rx * w) / 2, o.z - (o.rz * w) / 2);
      if (!open(p, inn[i]) && !open(q, inn[i + 1])) continue;
      const S = (o, d) => at(o, d).filter((_, k) => k !== 1);
      if (inn[i] && inn[i + 1]) pave([S(p, 1 - h), S(q, 1 - h), S(q, h - 1 - inn[i + 1]), S(p, h - 1 - inn[i])], 0.04);
    }
  }
  yield;
  // stripes for people on foot, and the line where one waits, on both sides of a junction with lights
  for (const s of lit)
    for (const e of [-1, 1]) {
      const p = T.on(s + e * 19),
        c = Math.cos(p.th),
        n = Math.sin(p.th),
        mb = piece(T.at(p.s)).solid,
        strip = (u0, u1, t0, t1) =>
          mb.quad(
            ...[
              [u0, t0],
              [u1, t0],
              [u1, t1],
              [u0, t1],
            ].map(([u, t]) => [p.x - u * c + t * n, 0.05, p.z + u * n + t * c]),
            [0.83, 0.82, 0.77],
            null,
            UP,
          );
      for (let u = -h + 0.7; u < h - 0.8; u += 1.15) strip(u, u + 0.6, -1.6, 1.6);
      if (e < 0) strip(0.3, h - 0.6, -3.4, -3);
      else strip(-h + 0.6, -0.3, 3, 3.4);
    }
  const half = 4.2; // all side roads are drawn as if this wide and squeezed, so that one draw does for all
  yield;
  M.roads.forEach((w, n) => {
    if (w[0] < 0 || M.bits[n] & 16) return;
    const bit = M.bits[n],
      ring = bit & 2,
      L = [];
    walk(w, 1, 10, ring ? 1.5 : 3, (x, z, a, b) => L.push([x, z, a, b]));
    const e = w.length - 2;
    L.push([w[e] / 10, w[e + 1] / 10, L.at(-1)?.[2] ?? 0, L.at(-1)?.[3] ?? 1]);
    let s = 0;
    const k = w[0] / half,
      cum = [0];
    for (let i = 1; i < L.length; i++) cum.push(cum[i - 1] + hyp(L[i][0] - L[i - 1][0], L[i][1] - L[i - 1][1]));
    // towards a junction the road opens out like a trumpet, its paint ends and so does its gravel (bare)
    const end = (i) => Math.min(bit & 4 ? cum[i] : 99, bit & 8 ? cum.at(-1) - cum[i] : 99),
      wide = (i) => {
        const u = Math.max(0, 1 - end(i) / 9);
        return 1 + u * u * (3.2 / w[0]);
      },
      paint = (i) => [w[0] > 2.8 && !ring ? Math.min(1, Math.max(0, (end(i) - 5) / 4)) : 0, 1, bit & 1 ? 0 : 1],
      bare = (i) => (ring || hadar || T.def.fast ? 0.72 : 1 - 0.32 * Math.min(1, Math.max(0, (11 - end(i)) / 4))),
      o = ring ? half : half + 1.1,
      y = ring ? 0.015 : 0.02;
    for (let i = 1; i < L.length; i++) {
      const [ax, az, a, b] = L[i - 1],
        [bx, bz, c, d] = L[i],
        ka = k * wide(i - 1),
        kb = k * wide(i),
        ca = paint(i - 1),
        cb = paint(i),
        V = [
          [ax, az, a, b, -o, cum[i - 1], ka, ca, i - 1],
          [ax, az, a, b, o, cum[i - 1], ka, ca, i - 1],
          [bx, bz, c, d, o, cum[i], kb, cb, i],
          [bx, bz, c, d, -o, cum[i], kb, cb, i],
        ].map(([x, z, p, q, u, t, g, col, n]) => ({
          p: [x - q * u * g, y - (bit & 32 ? lifted(x - q * u * g, z + p * u * g) : 0), z + p * u * g],
          n: UP,
          c: col,
          u: [u * bare(n), t],
        })),
        mb = home(ax, az).side;
      for (const n of [0, 2, 1, 0, 3, 2]) mb.v.push(V[n]);
    }
  });
  // the cuttings of big roads that pass under the race road are narrow: the ground there is made of smaller squares, or it would lie over them
  const fine = new Set(),
    key = (x, z) => Math.floor(x / 16) * 1e5 + Math.floor(z / 16);
  if (M.decks?.length || M.over?.length)
    for (const w of M.roads)
      if (w[0] > 3.2)
        walk(w, 1, 10, 4, (x, z) => {
          if (!decked(x, z) && !(M.over || []).some(([a, b]) => hyp(a - x, b - z) < 90)) return;
          const r = 36;
          for (let a = -r; a <= r; a += 12) for (let b = -r; b <= r; b += 12) fine.add(key(x + a, z + b));
        });
  // under a side road on uneven ground they are smaller too, or it would come up through its asphalt
  const under = new Set();
  yield;
  M.roads.forEach((w, n) => {
    if (w[0] > 2.4 && !(M.bits[n] & 18)) walk(w, 1, 10, 6, (x, z, a, b) => { for (const u of [-w[0], 0, w[0]]) under.add(key(x - b * u, z + a * u)); }); // prettier-ignore
  });
  const uneven = (x, z, s) => {
    if (!under.has(key(x + s / 2, z + s / 2))) return false;
    const H = [0, 0.5, 1].map((a) => [0, 0.5, 1].map((b) => R.groundAt(x + a * s, z + b * s)));
    const flat = (a, b) => (H[0][0] * (1 - a) + H[2][0] * a) * (1 - b) + (H[0][2] * (1 - a) + H[2][2] * a) * b;
    return [[1, 0], [0, 1], [1, 1], [2, 1], [1, 2]].some(([i, j]) => Math.abs(H[i][j] - flat(i / 2, j / 2)) > 0.07); // prettier-ignore
  };
  const isFine = (x, z, s) => {
    if (s <= 16) return fine.has(key(x + s / 2, z + s / 2));
    for (let a = 8; a < s; a += 16) for (let b = 8; b < s; b += 16) if (fine.has(key(x + a, z + b))) return true;
    return false;
  };
  const base = { x0: x0 - 900, z0: z0 - 900, x1: x1 + 900, z1: z1 + 900 },
    cellOf = (x, z, s) => {
      const mx = x + s / 2,
        mz = z + s / 2,
        q = nearest(mx, mz),
        d = q.d - s * 0.71;
      if (
        (s > 16 && d < (s > 64 ? 420 : s > 32 ? 200 : 110)) ||
        (s > 8 && fine.size && d < 420 && isFine(x, z, s)) ||
        (s <= 16 && s > 4 && d < 110 && uneven(x, z, s))
      ) {
        for (const [a, b] of [
          [0, 0],
          [1, 0],
          [0, 1],
          [1, 1],
        ])
          cellOf(x + (a * s) / 2, z + (b * s) / 2, s / 2);
        return;
      }
      if (
        q.d > 1250 ||
        (s <= 16 &&
          !lifted(mx, mz) &&
          q.d <
            (T.rings.some((g) => hyp(g.x - q.p.x, g.z - q.p.z) < 60) || M.cross.some((c) => Math.abs(c - q.p.s) < 45)
              ? 0
              : 7) &&
          q.p.s < T.len - 18 &&
          q.p.s > 18)
      )
        return;
      const mb = piece(q.p).land,
        y = s > 16 ? -0.34 : -0.2,
        V = [
          [x, z],
          [x + s, z],
          [x + s, z + s],
          [x, z + s],
        ].map(([X, Z]) => ({ p: [X, y - lifted(X, Z), Z], n: UP, c: W }));
      for (const i of [0, 2, 1, 0, 3, 2]) mb.v.push(V[i]);
    };
  yield;
  for (let x = base.x0; x < base.x1; x += 128) for (let z = base.z0; z < base.z1; z += 128) cellOf(x, z, 128);

  // ---------- houses ----------
  const signs = [],
    sign = (text, kind) => {
      const k = signs.findIndex((q) => q[0] === text);
      if (k >= 0) return "sign" + k;
      if (signs.length >= 16) return null;
      signs.push([text, kind]);
      return "sign" + (signs.length - 1);
    };
  const boards = makeBoards(hadar || T.cuts.some((C) => C.boards?.length));
  const lamps = []; // street lamps of a night road: { x, y, z, r, c }
  const movers = []; // what goes about by itself, and is drawn after everything that stands: { draw(), free() }
  const ctx = {
    movers,
    mark,
    R,
    T,
    M,
    P,
    N,
    h,
    v,
    at,
    lamps,
    boards,
    grow,
    town,
    ways,
    GOAL,
    taken,
    onPad,
    nearRing,
    lit,
    piece,
    home,
    plant,
    tree,
    shade,
    rnd,
    yard,
    E,
    pave,
    inside,
    polys,
    KIND,
    nearest,
    sideOf,
    joins,
  };
  yield;
  // the pictures of signs are few: the end of the race and the boards over the lanes come first
  for (const t of {
    juice: ["גן שמואל|מיצים", "מיץ|100%"],
    fuel: ["דור אלון|כביש 6", "אלונית|קפה ומאפה", "95: 7.42|סולר 7.98"],
  }[M.yard] || [])
    sign(t, t[0] === "ד" ? "g" : t[0] === "9" ? "b" : "y");
  yield;
  for (const [, , ...texts] of M.signs || []) for (const t of texts) sign(t, "g");
  const placed =
    G &&
    buildGiva(
      {
        ...ctx,
        grow,
        ears,
        level,
        sites: T.sites.map((q) => ({ x: q.x, z: q.z, r: q.kind === "field" ? ROOM - 1 : 4 })),
      },
      G,
    );
  const shopNames = M.shops || [];
  const TINT = [W, [1, 0.97, 0.9], [0.97, 0.98, 1], [1, 0.94, 0.86], [0.95, 0.9, 0.84]],
    groundLow = (L) => Math.min(...L.map(([x, z]) => R.groundAt(x, z)));
  const oneHouse = (a, n) => {
    if (a[0] === "place") return; // buildGiva draws it
    const L = polys[n],
      floors = a[1],
      hall = M.halls.find((o) => inside(...o.of, [0, ...a.slice(2).map((c) => c / 10)])),
      cx = L.reduce((s, p) => s + p[0], 0) / L.length,
      cz = L.reduce((s, p) => s + p[1], 0) / L.length,
      q = nearest(cx, cz),
      m = piece(q.p),
      near = q.d < 260,
      seed = Math.round(cx * 3 + cz * 7);
    let kind = a[0],
      size = 0;
    L.forEach((p, i) => {
      const b = L[(i + 1) % L.length];
      size += (p[0] * b[1] - b[0] * p[1]) / 2;
    });
    if (
      B.homes &&
      q.p.s < T.start + B.homes &&
      q.d < 110 &&
      (kind === "home" || (kind === "public" && Math.abs(size) < 260))
    )
      kind = "mobile";
    const tint =
      kind === "mobile"
        ? [
            [1, 0.87, 0.58],
            [1, 0.9, 0.64],
            [0.98, 0.83, 0.54],
          ][Math.floor(rnd(seed, 1) * 3)]
        : TINT[Math.floor(rnd(seed, 1) * 5)];
    let e0 = 0,
      long = 0;
    const E = L.map((p, i) => {
        const b = L[(i + 1) % L.length],
          l = hyp(b[0] - p[0], b[1] - p[1]);
        if (l > long) {
          long = l;
          e0 = i;
        }
        return [p, b, l];
      }),
      [p0, p1] = E[e0],
      ux = (p1[0] - p0[0]) / long,
      uz = (p1[1] - p0[1]) / long,
      U = L.map(([x, z]) => (x - p0[0]) * ux + (z - p0[1]) * uz),
      V = L.map(([x, z]) => (z - p0[1]) * ux - (x - p0[0]) * uz),
      ua = Math.min(...U),
      ub = Math.max(...U),
      va = Math.min(...V),
      vb = Math.max(...V),
      tris = ears(L);
    let area = 0;
    for (let i = 0; i < tris.length; i += 3) {
      const [A, B, C] = [L[tris[i]], L[tris[i + 1]], L[tris[i + 2]]];
      area += Math.abs((B[0] - A[0]) * (C[1] - A[1]) - (C[0] - A[0]) * (B[1] - A[1])) / 2;
    }
    const boxy = area > 0.86 * (ub - ua) * (vb - va),
      round = L.length > 9 && E.every(([, , l]) => l < long * 1.6),
      dry = kind === "home" && area < 420,
      gable = boxy && (kind === "mobile" || kind === "coop" || kind === "shed" || (dry && rnd(seed, 2) < 0.72)),
      n2 =
        kind === "mobile" || hall
          ? 1
          : floors ||
            (kind === "public"
              ? area > 260
                ? 2
                : 1
              : kind === "home"
                ? area > 420
                  ? 3
                  : rnd(seed, 3) < 0.35
                    ? 2
                    : 1
                : 1),
      wall =
        kind === "mobile" ? 2.75 : hall ? 3.6 : kind === "coop" ? 3 : kind === "shed" ? 5 + rnd(seed, 4) * 2.5 : n2 * 3,
      skin = kind === "coop" ? "coop" : kind === "shed" ? "tin" : null;
    if (kind === "tower") {
      // a concrete water tower: a slim shaft and a wide tank on top (the place is real, the shape is the usual one)
      const r = Math.max(3.4, Math.sqrt(area / Math.PI)),
        c = rgb(0xcfc8b8),
        d = rgb(0xb8b1a1),
        k = rgb(0x4c4a45);
      level(m.solid, cx, cz, (mb) => {
        mb.cyl(cx, 8, cz, r * 0.46, 16, c, "y", r * 0.42, 16)
          .cyl(cx, 17.3, cz, r * 0.42, 2.6, d, "y", r * 1.02, 20)
          .cyl(cx, 21.2, cz, r * 1.02, 5.2, c, "y", r * 1.02, 20)
          .cyl(cx, 24, cz, r * 1.09, 0.4, d, "y", r * 1.09, 20)
          .cyl(cx, 24.7, cz, r * 1.02, 1, c, "y", r * 0.2, 20)
          .cyl(cx, 27.4, cz, 0.06, 5, k, "y", 0.03, 5);
        for (let i = 0; i < 12; i++) {
          const a = (i / 12) * 6.2832;
          mb.cyl(cx + Math.cos(a) * r * 1.02, 21.2, cz + Math.sin(a) * r * 1.02, 0.16, 5.2, d, "y", 0.16, 4);
        }
        for (const y of [4.5, 8, 11.5])
          for (const e of [0, 3.1416]) mb.box(cx + Math.cos(e) * r * 0.43, y, cz, 0.35, 0.9, 0.5, k);
      });
      shade(m.dark, cx, cz, r * 1.6, r * 1.6, r);
      return;
    }
    if (kind === "store" && !hadar) {
      const mine = shopNames.filter(
        ([x, z]) => inside(x, z, [0, ...L.flat()]) || L.some((p) => hyp(p[0] - x, p[1] - z) < 5),
      );
      return store(ctx, { L, E, tris, cx, cz, q, m, seed, area, near: q.d < 330 }, mine);
    }
    if (kind === "mall") return mallHouse(Object.assign(ctx, { sign }), { L, E, tris, cx, cz, q, m, seed, area });
    if (hadar && /flats|home|public|school|store/.test(kind))
      return hadarHouse(ctx, { L, E, tris, cx, cz, q, m, floors, kind, seed, area });
    if (urban && (kind === "flats" || kind === "school"))
      return cityHouse(ctx, { L, E, tris, cx, cz, q, m, floors, kind, seed, area });
    if (area < 9) return;
    const sink = Math.max(0, R.groundAt(cx, cz) - groundLow(L)) + 0.3;
    level(m.built, cx, cz, (mb) => {
      E.forEach(([A, B, l], i) => {
        if (l < 0.3) return;
        const nrm = [(B[1] - A[1]) / l, 0, -(B[0] - A[0]) / l],
          bays = near ? Math.max(1, Math.round(l / (skin ? 8 : 4.6))) : Math.max(1, Math.round(l / 12));
        if (sink > 0.35)
          face(
            mb,
            [A[0], -sink, A[1]],
            [B[0], -sink, B[1]],
            [B[0], 0, B[1]],
            [A[0], 0, A[1]],
            nrm,
            "concrete",
            [0.85, 0.85, 0.85],
          );
        for (let f = 0; f < (skin ? 1 : n2); f++)
          for (let b = 0; b < bays; b++) {
            const P = (t, y) => [A[0] + ((B[0] - A[0]) * t) / bays, y, A[1] + ((B[1] - A[1]) * t) / bays],
              y0 = skin ? 0 : f * 3,
              y1 = skin || hall || kind === "mobile" ? wall : y0 + 3,
              r = rnd(seed + i * 7 + b * 3, f + 5),
              k =
                skin ||
                (kind === "mobile"
                  ? r < 0.4 || l / bays < 2.4
                    ? "blank"
                    : "bay"
                  : l / bays < 2.4
                    ? "blank"
                    : n2 > 2
                      ? r < 0.45
                        ? "balcony"
                        : "flats"
                      : r < 0.2
                        ? "blank"
                        : r < 0.34 && f
                          ? "balcony"
                          : "bay");
            face(mb, P(b, y0), P(b + 1, y0), P(b + 1, y1), P(b, y1), nrm, k, skin ? W : tint);
          }
      });
      const Q = (u, w, y) => [p0[0] + u * ux - w * uz, y, p0[1] + u * uz + w * ux];
      if (gable) {
        // the ridge runs along the longer side
        const turn = ub - ua < vb - va,
          [a0, a1, b0, b1] = turn ? [va, vb, ua, ub] : [ua, ub, va, vb],
          X = (s, t, y) => (turn ? Q(t, s, y) : Q(s, t, y)),
          o = kind === "home" ? 0.5 : 0.35,
          mid = (b0 + b1) / 2,
          rise = (b1 - b0) * (kind === "home" ? 0.3 : kind === "mobile" ? 0.1 : 0.14),
          k = kind === "home" ? "tiles" : "tin",
          S = kind === "home" ? Math.max(1, Math.round((a1 - a0) / 7)) : Math.max(1, Math.round((a1 - a0) / 14));
        for (const [t0, e] of [
          [b0 - o, -1],
          [b1 + o, 1],
        ]) {
          const low = X(a0, t0, 0),
            hi = X(a0, mid, 0),
            dir = [low[0] - hi[0], 0, low[2] - hi[2]],
            l = hyp(dir[0], dir[2]),
            nn = [(dir[0] / l) * 0.45, 0.9, (dir[2] / l) * 0.45];
          for (let s = 0; s < S; s++) {
            const A = a0 - o + ((a1 - a0 + 2 * o) * s) / S,
              B = a0 - o + ((a1 - a0 + 2 * o) * (s + 1)) / S;
            face(
              mb,
              X(A, t0, wall - 0.18),
              X(B, t0, wall - 0.18),
              X(B, mid, wall + rise),
              X(A, mid, wall + rise),
              nn,
              k,
              kind === "home" ? W : [0.92, 0.92, 0.9],
            );
          }
        }
        for (const [s, e] of [
          [a0, -1],
          [a1, 1],
        ]) {
          const A = X(s, b0, wall),
            B = X(s, b1, wall),
            C = X(s, mid, wall + rise - 0.05),
            z = X(s + e, mid, 0),
            y = X(s, mid, 0);
          face(mb, A, B, C, C, [z[0] - y[0], 0, z[2] - y[2]], skin === "tin" ? "tin" : "blank", skin ? W : tint);
        }
      } else {
        const roofK = kind === "shed" || kind === "coop" ? "tin" : "roof";
        const [u0, v0, u1, v1] = cor(roofK),
          uv = (i) => [u0 + (u1 - u0) * ((U[i] - ua) / (ub - ua)), v0 + (v1 - v0) * ((V[i] - va) / (vb - va))];
        for (let i = 0; i < tris.length; i += 3)
          for (const k of [0, 2, 1]) {
            const j = tris[i + k];
            mb.v.push({ p: [L[j][0], wall, L[j][1]], n: UP, c: W, u: uv(j) });
          }
        if (!skin)
          for (const [A, B, l] of E)
            if (l > 1) {
              const nrm = [(B[1] - A[1]) / l, 0, -(B[0] - A[0]) / l];
              face(
                mb,
                [A[0], wall, A[1]],
                [B[0], wall, B[1]],
                [B[0], wall + 0.55, B[1]],
                [A[0], wall + 0.55, A[1]],
                nrm,
                "blank",
                tint,
              );
            } // parapet
      }
      if (hall) {
        // one high room over the main part: shingles on both sides, a flat gable at each end
        const [hx, hz] = hall.at,
          dx = hall.to[0] - hx,
          dz = hall.to[1] - hz,
          l = hyp(dx, dz),
          X = (a, b, y) => [hx + (dx / l) * a - (dz / l) * b, y, hz + (dz / l) * a + (dx / l) * b],
          n = (a, b, y = 0) => [(dx / l) * a - (dz / l) * b, y, (dz / l) * a + (dx / l) * b],
          w = hall.half,
          y0 = wall - 0.1,
          y1 = hall.wall,
          yr = hall.ridge,
          S = 6,
          plas = [0.98, 0.95, 0.87];
        for (const e of [-1, 1]) {
          for (let i = 0; i < S; i++) {
            const a = -l + (2 * l * i) / S,
              b = -l + (2 * l * (i + 1)) / S;
            face(
              mb,
              X(a, w * e, y0),
              X(b, w * e, y0),
              X(b, w * e, y1),
              X(a, w * e, y1),
              n(0, e),
              i % 2 ? "blank" : "bay",
              plas,
            );
            const A = a === -l ? a - 0.8 : a,
              B = i === S - 1 ? b + 0.8 : b,
              lo = y1 - 0.35,
              o = w + 0.8;
            face(
              mb,
              X(A, o * e, lo),
              X(B, o * e, lo),
              X(B, 0, yr),
              X(A, 0, yr),
              n(0, e * 0.55, 0.84),
              "tiles",
              [0.8, 0.7, 0.66],
            );
          }
          face(mb, X(l * e, -w, 0), X(l * e, w, 0), X(l * e, w, y1), X(l * e, -w, y1), n(e, 0), "blank", plas);
          const A = X(l * e, -w, y1),
            B = X(l * e, w, y1),
            C = X(l * e, 0, yr - 0.05);
          face(mb, A, B, C, C, n(e, 0), "blank", plas);
          for (const b of [-4.2, -1.4, 1.4, 4.2])
            face(
              mb,
              X(l * e * 1.003, b - 1, 1),
              X(l * e * 1.003, b + 1, 1),
              X(l * e * 1.003, b + 1, y1 + 2.6 - Math.abs(b) * 0.5),
              X(l * e * 1.003, b - 1, y1 + 2.6 - Math.abs(b) * 0.5),
              n(e, 0),
              "plain",
              [0.13, 0.17, 0.2],
            );
        }
      }
      if (kind === "mobile") {
        const [A, C, l] = E[e0],
          nx = (C[1] - A[1]) / l,
          nz = -(C[0] - A[0]) / l,
          x = A[0] + (C[0] - A[0]) * 0.36,
          z = A[1] + (C[1] - A[1]) * 0.36,
          yaw = Math.atan2(nx, nz),
          OAK = [0.5, 0.35, 0.2];
        block(mb, x + nx * 1.3, -0.2, z + nz * 1.3, 2, 0.55, 1.3, yaw, "plain", OAK);
        block(mb, x + nx * 2.8, -0.2, z + nz * 2.8, 0.7, 0.36, 0.25, yaw, "plain", OAK);
        block(mb, x + nx * 1.4, 2.45, z + nz * 1.4, 2.2, 0.07, 1.5, yaw, "tin");
        for (const e of [-1, 1])
          block(mb, x + nx * 2.7 + nz * e * 2, 0, z + nz * 2.7 - nx * e * 2, 0.05, 2.45, 0.05, yaw, "plain", OAK);
        block(mb, x + nx * 0.04, 0.35, z + nz * 0.04, 0.45, 2, 0.04, yaw, "plain", [0.42, 0.3, 0.2]);
      }
      // a solar heater on the roof: panel and white drum, as on every house here
      if ((kind === "home" || kind === "public") && near && area < 900 && !round && !hall)
        for (let k = 0; k < Math.min(4, Math.ceil(area / 160)); k++) {
          const y = gable ? wall + (vb - va) * 0.16 : wall + 0.1,
            j = tris[(k * 3) % tris.length] ?? 0,
            jx = gable ? cx : cx * 0.45 + L[j][0] * 0.55,
            jz = gable ? cz : cz * 0.45 + L[j][1] * 0.55,
            X = (u, w, t) => [jx - u, y + w, jz - t];
          /* panels face south = -z */ face(
            mb,
            X(-1.1, 0.2, 0.9),
            X(1.1, 0.2, 0.9),
            X(1.1, 1.1, -0.3),
            X(-1.1, 1.1, -0.3),
            [0, 0.8, -0.6],
            "solar",
          );
          face(mb, X(-1.1, 0.2, 0.9), X(1.1, 0.2, 0.9), X(1.1, 1.1, -0.3), X(-1.1, 1.1, -0.3), [0, -0.8, 0.6], "tin");
          for (const u of [-0.9, 0.9]) block(mb, jx - u, y - 0.3, jz + 0.35, 0.04, 1.4, 0.04, 0, "tin");
          block(mb, jx, y + 1.05, jz + 0.55, 0.75, 0.55, 0.28, 0, "plain", [0.96, 0.96, 0.95]);
        }
    });
    if (near) {
      const r = Math.sqrt(area);
      shade(m.dark, cx, cz, wall * REACH * 0.8 + r * 0.45, r * 1.25, r * 0.62);
    }
    if (dry && q.d < 330)
      for (let k = 0; k < 5; k++) {
        const an = rnd(seed, 20 + k) * 6.28,
          d = Math.sqrt(area) * 0.75 + 2 + rnd(seed, 30 + k) * 7,
          kindT = ["shady", "oak", "acacia", "cypress", "bush", "euca"][Math.floor(rnd(seed, 40 + k) * 6)];
        plant(
          kindT,
          cx + Math.cos(an) * d,
          cz + Math.sin(an) * d,
          kindT === "bush" ? 0.8 + rnd(seed, k) * 0.6 : 0.42 + rnd(seed, 50 + k) * 0.4,
          2.5,
        );
      }
  };
  yield;
  for (const [n, a] of M.houses.entries()) {
    yield;
    yield;
    oneHouse(a, n);
  }
  yield;
  for (const [k, x, z] of M.high)
    if (/tower/.test(k)) {
      const q = nearest(x, z),
        m = home(x, z);
      level(m.solid, x, z, (mb) => {
        const c = rgb(0xddd8ca);
        mb.cyl(x, 9, z, 2.1, 18, c, "y", 1.7, 18);
        mb.cyl(x, 19.2, z, 2, 3, c, "y", 5, 24);
        mb.cyl(x, 22.4, z, 5, 3.6, c, "y", 5, 24);
        mb.cyl(x, 24.6, z, 5.2, 0.8, rgb(0xc2bcad), "y", 4.2, 24);
      });
      shade(m.dark, x, z, 30, 9, 4);
    }

  yield;
  buildPumps(ctx);
  yield;
  buildLanes(ctx);
  yield;
  for (const k of M.marks || []) {
    yield;
    if (k.kind === "turn") markBend(ctx, k, level);
    else if (k.kind !== "cars")
      (k.kind === "train"
        ? train
        : k.kind === "acoustic"
          ? acoustic
          : LANDMARK[k.kind] ||
            SIGHT[k.kind] ||
            HADAR[k.kind] ||
            HAIFA[k.kind] ||
            DOWNTOWN[k.kind] ||
            DAN[k.kind] ||
            GIVATAYIM[k.kind] ||
            PLAYGROUND[k.kind] ||
            RAMATGAN[k.kind])(ctx, k);
  }
  yield;
  // rows of trees along the road: [kind, side, from, to, metres beside the asphalt, step, height]
  for (const [kind, side, from, to, off, gapped, tall] of M.alleys || [])
    for (let s = from, i = 0; s < to; s += gapped, i++) {
      const p = T.at(s + rnd(i, 81) * gapped * 0.4);
      const inn = side < 0 ? ways[0].inn[T.idx(p.s)] || 0 : 0;
      const [x, , z] = at(p, side * (h + inn + off + rnd(i, 82) * 2.5));
      // these stand closer to the road than what grows by itself
      const clear = !taken(x, z, 3) && !T.sites.some((q) => hyp(q.x - x, q.z - z) < (q.kind === "field" ? ROOM : 9)) && !polys.some((L) => hyp(L[0][0] - x, L[0][1] - z) < 60 && inside(x, z, [0, ...L.flat()])); // prettier-ignore
      if (clear) grow(kind, x, z, tall * (0.85 + rnd(i, 83) * 0.35), 2);
      if (open(x, z) && !taken(x, z, 2.5)) grow(kind, x, z, tall * (0.85 + rnd(i, 83) * 0.35), 2);
    }
  yield;
  // ponds and reservoirs: still water, level, a little below its banks
  for (const a of M.areas) {
    yield;
    if (a[0] !== "water") continue;
    const L = [];
    for (let i = 1; i + 1 < a.length; i += 2) L.push([a[i], a[i + 1]]);
    if (L.length > 3 && hyp(L[0][0] - L.at(-1)[0], L[0][1] - L.at(-1)[1]) < 1) L.pop();
    let size = 0;
    L.forEach((p, i) => (size += (p[0] * L[(i + 1) % L.length][1] - L[(i + 1) % L.length][0] * p[1]) / 2));
    const c = [0, 1].map((k) => L.reduce((t, p) => t + p[k], 0) / L.length);
    if (Math.abs(size) < 1500 || nearest(...c).d > 420 || L.some((p) => nearest(...p).d < v + 4)) continue;
    const top = Math.max(...L.map((p) => R.groundAt(...p))) - R.groundAt(...c) + 1.6;
    const m = home(...c);
    level(m.flat, ...c, (mb) => {
      const I = ears(size > 0 ? L : L.reverse());
      const Q = (i) => [L[I[i]][0], top, L[I[i]][1]];
      for (let i = 0; i < I.length; i += 3)
        face(mb, Q(i), Q(i + 1), Q(i + 2), Q(i + 2), UP, "plain", [0.2, 0.36, 0.44]);
      L.forEach((p, i) => {
        const q = L[(i + 1) % L.length];
        const l = hyp(q[0] - p[0], q[1] - p[1]) || 1;
        const n = [(q[1] - p[1]) / l, -(q[0] - p[0]) / l];
        const edge = (o, d, y) => [o[0] + n[0] * d, y, o[1] + n[1] * d];
        const foot = (o) => R.groundAt(o[0] + n[0] * 8, o[1] + n[1] * 8) - R.groundAt(...c) - 0.5;
        face(
          mb,
          edge(p, 0, top - 0.1),
          edge(q, 0, top - 0.1),
          edge(q, 1.6, top + 0.8),
          edge(p, 1.6, top + 0.8),
          [-n[0], 0.6, -n[1]],
          "plain",
          [0.12, 0.13, 0.14],
        ); // the black sheet it is lined with // prettier-ignore
        face(mb, edge(p, 1.6, top + 0.8), edge(q, 1.6, top + 0.8), edge(q, 8, foot(q)), edge(p, 8, foot(p)), [n[0], 0.9, n[1]], "concrete", [0.62, 0.47, 0.3]); // prettier-ignore
      });
    });
  }
  // ---------- trees by what the ground is used for ----------
  const fill = (a, step, f) => {
    const [X0, X1, Z0, Z1] = bounds(a);
    for (let x = X0; x < X1; x += step)
      for (let z = Z0; z < Z1; z += step) {
        const s = Math.round(x * 11 + z * 3),
          X = x + rnd(s, 1) * step * 0.8,
          Z = z + rnd(s, 2) * step * 0.8;
        if (inside(X, Z, a)) f(X, Z, s);
      }
  };
  yield;
  for (const a of M.areas) {
    yield;
    if (a[0] === "forest")
      fill(a, 7.5, (x, z, s) => {
        const d = nearest(x, z).d;
        if (d < 330 && (d < 140 || rnd(s, 3) < 0.6))
          plant(["euca", "shady", "euca", "oak"][Math.floor(rnd(s, 4) * 4)], x, z, 0.7 + rnd(s, 5) * 0.5);
      });
    if (a[0] === "campus")
      fill(a, 10, (x, z, s) => {
        if (rnd(s, 3) < 0.62)
          plant(
            ["shady", "oak", "cypress", "euca", "acacia", "bush"][Math.floor(rnd(s, 4) * 6)],
            x,
            z,
            0.55 + rnd(s, 5) * 0.45,
            3,
          );
      });
    if (a[0] === "town")
      fill(a, 15, (x, z, s) => {
        if (rnd(s, 3) < 0.5)
          plant(["shady", "oak", "cypress", "acacia"][Math.floor(rnd(s, 4) * 4)], x, z, 0.4 + rnd(s, 5) * 0.35, 3);
      });
    if (a[0] === "meadow" || a[0] === "works")
      fill(a, 26, (x, z, s) => {
        if (rnd(s, 3) < 0.3)
          plant(["bush", "acacia", "oak", "euca"][Math.floor(rnd(s, 4) * 4)], x, z, 0.5 + rnd(s, 5) * 0.5, 3);
      });
    if (a[0] === "orchard") {
      // citrus grows in rows that are cut like hedges, dark green down to the ground, with fruit in it
      const [X0, X1, Z0, Z1] = bounds(a);
      const [ux, uz] = [0.85, 0.527]; // along the rows
      const [mx, mz] = [(X0 + X1) / 2, (Z0 + Z1) / 2];
      const size = Math.ceil(hyp(X1 - X0, Z1 - Z0) / 2);
      const STEP = 6;
      const at2 = (i, j, o = 0) => [mx + ux * i * STEP - uz * (j * 5.6 + o), mz + uz * i * STEP + ux * (j * 5.6 + o)];
      const fits = (x, z) => inside(x, z, a) && open(x, z) && !known(x, z);
      for (let j = -Math.ceil(size / 5.6); j <= size / 5.6; j++)
        for (let i = -Math.ceil(size / STEP); i <= size / STEP; i++) {
          const [p, q] = [at2(i, j), at2(i + 1, j)];
          if (!fits(...p) || !fits(...q) || rnd(i * 7 + j, 91) < 0.03) continue;
          const far = nearest(...p).d;
          if (far > 270) continue;
          const mb = home(...p).built;
          const [h0, h1] = [i, i + 1].map((k) => 2.5 + rnd(k * 3 + j * 11, 92) * 0.7);
          const [w0, w1] = [i, i + 1].map((k) => 1.25 + rnd(k * 5 + j * 7, 93) * 0.35);
          const g = 0.8 + rnd(i + j * 17, 94) * 0.35;
          const col = [0.66 * g, 0.7 * g, 0.5 * g];
          const T0 = (e, k, y) => {
            const [x, z] = at2(i, j, e * w0 * k);
            return [x, y, z];
          };
          const T1 = (e, k, y) => {
            const [x, z] = at2(i + 1, j, e * w1 * k);
            return [x, y, z];
          };
          for (const e of [-1, 1]) {
            const n = [-uz * e, 0.25, ux * e];
            face(mb, T0(e, 1, -0.2), T1(e, 1, -0.2), T1(e, 1, h1 * 0.68), T0(e, 1, h0 * 0.68), n, "hedge", col);
            face(mb, T0(e, 1, h0 * 0.68), T1(e, 1, h1 * 0.68), T1(e, 0.35, h1), T0(e, 0.35, h0), [n[0], 0.9, n[2]], "hedge", col.map((v) => v * 1.12)); // prettier-ignore
            if (far < 75)
              for (let k = 0; k < 4; k++) {
                const [u, y] = [rnd(i * 31 + j, k + e * 9) * STEP, 0.6 + rnd(j * 13 + i, k + 5) * 1.3];
                const [x, z] = [p[0] + ux * u - uz * e * (Math.min(w0, w1) + 0.05), p[1] + uz * u + ux * e * (Math.min(w0, w1) + 0.05)]; // prettier-ignore
                const O = (a, b) => [x + ux * a, y + b, z + uz * a];
                face(mb, O(-0.13, 0), O(0, -0.13), O(0.13, 0), O(0, 0.13), n, "plain", [1, 0.5, 0.06]);
              }
          }
          face(mb, T0(-1, 0.35, h0), T1(-1, 0.35, h1), T1(1, 0.35, h1), T0(1, 0.35, h0), UP, "hedge", col.map((v) => v * 1.2)); // prettier-ignore
          if (!fits(...at2(i - 1, j)) || !fits(...at2(i + 2, j)))
            for (const [P2, s] of [[T0, -1], [T1, 1]]) face(mb, P2(-1, 1, -0.2), P2(1, 1, -0.2), P2(0.35, 1, 2.6), P2(-0.35, 1, 2.6), [ux * s, 0.1, uz * s], "hedge", col); // prettier-ignore
        }
    }
  }
  yield;
  for (const w of M.streams)
    walk(w, 1, 1, 4, (x, z, a, b) => {
      for (const e of [-1, 1]) {
        const s = Math.round(x * 5 + z * 9 + e);
        plant("bush", x - b * e * (3 + rnd(s, 1) * 5), z + a * e * (3 + rnd(s, 1) * 5), 0.7 + rnd(s, 2) * 0.7, 1);
        if (rnd(s, 3) < 0.07) plant("euca", x - b * e * 9, z + a * e * 9, 0.7 + rnd(s, 4) * 0.4, 3);
      }
    });
  yield;
  for (const w of M.rows) walk(w, 0, 1, 8, (x, z) => plant("cypress", x, z, 0.8, 2));
  yield;
  for (const w of M.roads)
    if (w[0] > 0 && w[0] < 3.5)
      walk(w, 1, 10, 17, (x, z, a, b) => {
        const s = Math.round(x * 3 + z * 13),
          e = rnd(s, 1) < 0.5 ? -1 : 1;
        if (rnd(s, 2) < 0.4)
          plant(
            ["oak", "shady", "cypress"][Math.floor(rnd(s, 3) * 3)],
            x - b * e * 6,
            z + a * e * 6,
            0.45 + rnd(s, 4) * 0.3,
            3,
          );
      });
  yield;
  for (const { L, town, inn, e } of ways)
    for (let i = 4; i < L.length; i += 3)
      for (const s of [-1, 1]) {
        if (town[i] || (s === e && inn[i])) continue;
        const r = rnd(i, s + 31),
          p = L[i];
        if (r < 0.34) {
          const [x, , z] = at(p, s * (v + 1.6 + rnd(i, s + 32) * 7));
          plant("bush", x, z, 0.5 + rnd(i, s + 33) * 0.6, 1);
        } else if (r < 0.4) {
          const [x, , z] = at(p, s * (v + 4 + rnd(i, s + 34) * 16));
          plant(
            ["euca", "acacia", "oak", "shady"][Math.floor(rnd(i, s + 35) * 4)],
            x,
            z,
            0.7 + rnd(i, s + 36) * 0.5,
            4,
          );
        }
      }
  yield;
  for (let i = 0; i < 2600; i++) {
    yield;
    const x = x0 + rnd(i, 11) * (x1 - x0),
      z = z0 + rnd(i, 12) * (z1 - z0),
      grove = rnd(Math.floor(x / 70) * 13 + Math.floor(z / 70), 4);
    if (grove < 0.1) plant(grove < 0.04 ? "oak" : grove < 0.07 ? "euca" : "acacia", x, z, 0.7 + rnd(i, 13) * 0.5, 4);
  }

  // ---------- beside the road ----------
  const crossed = (s) => M.cross.some((c) => Math.abs(c - s) < 15),
    curved = (L, i, e) => {
      for (let k = -4; k <= 4; k++) {
        const q = L[Math.max(0, Math.min(L.length - 1, i + k))];
        if (Math.abs(q.k) > 0.012 && Math.sign(q.k) === e) return true;
      }
      return false;
    };
  const water = T.waters;
  yield;
  for (const way of ways)
    for (let i = 0; i < way.L.length - 1; i++)
      for (const e of [-1, 1]) {
        const p = way.L[i],
          q = way.L[i + 1],
          as = way === ways[0] ? p.s : way.C.base === -1 ? T.flat(p.s) : -999,
          bridge = water.some((w) => Math.abs(w.s - as) < 16),
          mb = piece(p).built;
        if ((e < 0 && p.wall[0] < v - 1.1 && nearRing(p)) || M.bays.some(([s, o]) => o === e && Math.abs(s - p.s) < 24))
          continue;
        if (T.def.fast || p.railed || crossed(as) || way.town[i] || (e === way.e && way.inn[i])) continue;
        if (
          way !== ways[0] &&
          (nearRing(p) || taken(p.x + p.rx * e * (v + 0.5), p.z + p.rz * e * (v + 0.5), 1, way.road))
        )
          continue;
        const d = e * (v + 0.5),
          n = [-p.rx * e, 0.15, -p.rz * e];
        if (bridge) {
          for (const f of [0, 1]) {
            const a = at(p, d + e * f * 0.3),
              b = at(q, d + e * f * 0.3),
              up = (w) => [w[0], 1, w[2]];
            face(mb, a, b, up(b), up(a), f ? n.map((w) => -w) : n, "concrete");
          }
          face(mb, at(p, d, 1), at(q, d, 1), at(q, d + e * 0.3, 1), at(p, d + e * 0.3, 1), UP, "concrete");
          continue;
        }
        if (curved(way.L, i, e)) {
          if (Math.abs(p.k) > 0.02 && i % 4 === 0) {
            const [x, , z] = at(p, d + e * 0.3),
              c = Math.cos(p.th),
              s = Math.sin(p.th),
              Q = (u, y) => [x + p.tx * u - p.rx * e * 0.05, y, z + p.tz * u - p.rz * e * 0.05];
            face(
              mb,
              Q(-0.55 * -e, 0.95),
              Q(0.55 * -e, 0.95),
              Q(0.55 * -e, 2),
              Q(-0.55 * -e, 2),
              [-p.rx * e, 0, -p.rz * e],
              "chevron",
            );
          }
        } else if (i % 12 === 0 && !known(p.x, p.z))
          block(mb, ...at(p, d), 0.06, 0.95, 0.05, p.th, "plain", [0.94, 0.94, 0.92]);
      }
  yield;
  // roundabouts: a kerb in black and white, a paved rim, a low green hill with olives, stones and lavender, and arrow boards
  for (const [x, z, r0] of M.rounds) {
    yield;
    const m = home(x, z),
      n = Math.round((r0 * 5.2) / 2) * 2,
      p = (t, r, y) => [x + Math.cos(t) * r, y, z + Math.sin(t) * r],
      rim = r0 - 1.3,
      hill = [
        [rim - 0.25, 0.3],
        [rim * 0.72, 0.62],
        [rim * 0.38, 0.95],
        [0, 1.05],
      ];
    level(m.built, x, z, (mb) => {
      for (let i = 0; i < n; i++) {
        const a = (i / n) * 6.2832,
          b = ((i + 1) / n) * 6.2832,
          out = [Math.cos(a), 0, Math.sin(a)],
          bw = i % 2 ? [0.95, 0.95, 0.92] : [0.07, 0.07, 0.08];
        face(mb, p(a, r0, 0), p(b, r0, 0), p(b, r0 - 0.04, 0.2), p(a, r0 - 0.04, 0.2), out, "plain", bw);
        face(
          mb,
          p(a, r0 - 0.04, 0.2),
          p(b, r0 - 0.04, 0.2),
          p(b, r0 - 0.3, 0.22),
          p(a, r0 - 0.3, 0.22),
          UP,
          "plain",
          bw,
        );
        face(
          mb,
          p(a, r0 - 0.3, 0.2),
          p(b, r0 - 0.3, 0.2),
          p(b, rim, 0.24),
          p(a, rim, 0.24),
          UP,
          "concrete",
          [0.86, 0.76, 0.68],
        );
        face(
          mb,
          p(a, rim, 0.24),
          p(b, rim, 0.24),
          p(b, rim, 0.42),
          p(a, rim, 0.42),
          out,
          "concrete",
          [0.95, 0.92, 0.85],
        );
        face(
          mb,
          p(a, rim, 0.42),
          p(b, rim, 0.42),
          p(b, rim - 0.25, 0.42),
          p(a, rim - 0.25, 0.42),
          UP,
          "concrete",
          [0.95, 0.92, 0.85],
        );
        if (i % 2 === 0) {
          const c = ((i + 2) / n) * 6.2832;
          for (let k = 0; k < 3; k++) {
            const [ra, ya] = hill[k],
              [rb, yb] = hill[k + 1],
              g = 0.85 + rnd(i, k) * 0.3;
            face(
              mb,
              p(a, ra, ya),
              p(c, ra, ya),
              p(c, rb, yb),
              p(a, rb, yb),
              [out[0] * 0.2, 1, out[2] * 0.2],
              "concrete",
              k === 0 ? [0.62 * g, 0.5 * g, 0.34 * g] : [0.3 * g, 0.4 * g, 0.16 * g],
            );
          }
        }
      }
    });
    const put = (kind, a, r, s) => {
      const S = KIND[kind] * s,
        X = x + Math.cos(a) * r,
        Z = z + Math.sin(a) * r,
        i = m.leaf.v.length;
      tree(m.leaf, kind, X, Z, S, 1);
      for (const w of new Set(m.leaf.v.slice(i))) w.o[1] += 0.6;
      shade(m.dark, X, Z, S * 0.16, S * 0.3, S * 0.14);
    };
    // a sculpture stands alone on its island
    if (
      !(M.marks || []).some(
        (k) => (k.kind === "brothers" || k.kind === "exchange") && hyp(k.at[0] - x, k.at[1] - z) < r0,
      )
    ) {
      put("oak", 0.6, rim * 0.16, 0.6);
      put("oak", 2.7, rim * 0.42, 0.46);
      put("oak", 4.8, rim * 0.42, 0.5);
    }
    for (let i = 0; i < 16; i++) put("bush", i * 0.3927, rim * (0.74 + rnd(i, 71) * 0.1), 0.24 + rnd(i, 72) * 0.14);
    level(m.solid, x, z, (mb) => {
      for (let i = 0; i < 7; i++) {
        const a = i * 0.9 + rnd(i, 73),
          R0 = rim * 0.58,
          q = 0.35 + rnd(i, 74) * 0.4,
          g = 0.8 + rnd(i, 75) * 0.25;
        mb.cyl(
          x + Math.cos(a) * R0,
          0.85,
          z + Math.sin(a) * R0,
          q,
          q * 1.1,
          [0.72 * g, 0.67 * g, 0.56 * g],
          "y",
          q * 0.6,
          7,
        );
      }
    });
    // an arrow board faces everyone who comes in
    const near = ways.flatMap((w) => w.L.filter((q) => hyp(q.x - x, q.z - z) < r0 + 20)),
      first = near[0];
    for (const q of [
      first,
      ...joins
        .filter(([s]) => hyp(T.at(s).x - x, T.at(s).z - z) < r0 + 12)
        .map(([s, e]) => {
          const o = T.at(s);
          return { x: o.x + o.rx * e * 8, z: o.z + o.rz * e * 8 };
        }),
    ]) {
      const a = Math.atan2(q.z - z, q.x - x),
        c = [Math.cos(a), 0, Math.sin(a)],
        s = [-c[2], 0, c[0]],
        Q = (u, y, o = 0) => [x + c[0] * (rim - 0.5 + o) + s[0] * u, y, z + c[2] * (rim - 0.5 + o) + s[2] * u];
      level(m.built, x, z, (mb) => {
        for (const u of [-1, 1]) block(mb, ...Q(u, 0, -0.1), 0.04, 1.3, 0.04, 0, "tin");
        for (const u of [1.5, 0.5, -0.5]) face(mb, Q(u, 0.7), Q(u - 1, 0.7), Q(u - 1, 1.6), Q(u, 1.6), c, "chevron");
        face(
          mb,
          Q(-1.5, 0.7, -0.06),
          Q(1.5, 0.7, -0.06),
          Q(1.5, 1.6, -0.06),
          Q(-1.5, 1.6, -0.06),
          [-c[0], 0, -c[2]],
          "tin",
        );
      });
    }
  }
  yield;
  for (const w of ways)
    plantVerge(
      {
        ...ctx,
        P: w.L,
        town: w.town,
        bare: (i, e) => (e === w.e && w.inn[i] > 0) || w.L[i].deck !== undefined || (w === ways[0] && w.L[i].s > lotAt),
      },
      (p) => piece(p).tuft,
      (x, z) =>
        !paved.has(Math.floor(x / 2) * 1e5 + Math.floor(z / 2)) &&
        !onPad({ x, z }) &&
        !T.rings.some((g) => hyp(x - g.x, z - g.z) < g.r1 + 1),
    );
  yield;
  closeRoads(ctx, level, shade);
  if (!hadar) for (const w of ways) townRailing({ ...ctx, P: w.L, way: w }, face);
  yield;
  // straw in rolls, left on the fields that were painted as cut wheat
  for (const a of M.areas)
    if (a[0] === "farm") {
      const [X0, X1, Z0, Z1] = bounds(a);
      for (let x = X0; x < X1; x += 13)
        for (let z = Z0; z < Z1; z += 24) {
          const n = Math.round(x * 7 + z * 5),
            X = x + rnd(n, 61) * 5,
            Z = z + rnd(n, 62) * 3;
          if (rnd(n, 63) < 0.45 || !open(X, Z) || !inside(X, Z, a)) continue;
          const q =
              (Math.min(1023, Math.max(0, Math.floor(((Z - z0) / (z1 - z0)) * 1024))) * 2048 +
                Math.min(2047, Math.max(0, Math.floor(((X - x0) / (x1 - x0)) * 2048)))) *
              4,
            px = paint.data;
          if (px[q] < 155 || px[q + 2] > 108 || px[q + 3] > 4) continue;
          const w = nearest(X, Z);
          if (w.d > 240 || w.d < v + 3) continue;
          const m = home(X, Z),
            t = 0.85 + rnd(n, 64) * 0.2;
          level(m.solid, X, Z, (mb) =>
            mb.cyl(X, 0.72, Z, 0.78, 1.3, [0.74 * t, 0.58 * t, 0.3 * t], rnd(n, 65) < 0.85 ? "x" : "z", 0.78, 10),
          );
          if (w.d < 110) shade(m.dark, X, Z, 0.9, 1.5, 1);
        }
    }
  yield;
  // electricity poles with wires between them
  for (const w of M.poles) {
    yield;
    let was = null;
    for (let i = 0; i + 1 < w.length; i += 2) {
      const x = w[i],
        z = w[i + 1],
        nx = w[i + 2] ?? x,
        nz = w[i + 3] ?? z,
        px = w[i - 2] ?? x,
        pz = w[i - 1] ?? z,
        th = Math.atan2(nx - px, nz - pz),
        c = Math.cos(th),
        s = Math.sin(th),
        m = home(x, z),
        g0 = R.groundAt(x, z);
      T.solids.circle(x, z, 0.2);
      level(m.solid, x, z, (mb) => {
        mb.cyl(x, 5.2, z, 0.17, 10.4, rgb(0x6f5a44), "y", 0.12, 6);
        const ax = [c, 0, -s],
          bar = (y, l) =>
            mb
              .quad(
                [x - ax[0] * l, y, z - ax[2] * l],
                [x + ax[0] * l, y, z + ax[2] * l],
                [x + ax[0] * l, y + 0.16, z + ax[2] * l],
                [x - ax[0] * l, y + 0.16, z - ax[2] * l],
                rgb(0x4d4034),
                null,
                [s, 0, c],
              )
              .quad(
                [x - ax[0] * l, y, z - ax[2] * l],
                [x + ax[0] * l, y, z + ax[2] * l],
                [x + ax[0] * l, y + 0.16, z + ax[2] * l],
                [x - ax[0] * l, y + 0.16, z - ax[2] * l],
                rgb(0x4d4034),
                null,
                [-s, 0, -c],
              );
        bar(9.7, 1.1);
      });
      const tip = [-1, 0, 1].map((e) => [x + c * e, g0 + (e ? 9.95 : 10.5), z - s * e]);
      if (was)
        tip.forEach((t, k) =>
          level(m.solid, x, z, (mb) => {
            const o = was[k],
              l = hyp(t[0] - o[0], t[2] - o[2]),
              sag = Math.min(3, l * 0.022);
            for (let j = 0; j < 5; j++) {
              const pt = (u) => [
                  o[0] + (t[0] - o[0]) * u,
                  o[1] + (t[1] - o[1]) * u - sag * 4 * u * (1 - u) - g0,
                  o[2] + (t[2] - o[2]) * u,
                ],
                a = pt(j / 5),
                b = pt((j + 1) / 5),
                up = (q) => [q[0], q[1] + 0.05, q[2]];
              for (const e of [1, -1]) mb.quad(a, b, up(b), up(a), [0.09, 0.09, 0.09], null, [c * e, 0, -s * e]);
            }
          }),
        );
      was = tip;
    }
  }
  // signs
  const name = sign("המרוץ להגשמה", "g"),
    over = sign("סיום", "g");
  if (M.yard === "nursery") sign("משתלה", "g");
  if (M.yard === "school") sign("בית ספר|אתגרי העתיד", "w");
  const board = (s, side, off, text, kind, w = 2.4, up = 2, hgt = w * 0.375) => {
    const k = sign(text, kind);
    if (!k) return;
    const p = typeof s === "object" ? s : T.at(s), // a place along the road, or a point of another one
      [x, , z] = at(p, side * off),
      c = Math.cos(p.th),
      n = Math.sin(p.th),
      Q = (u, y, t) => [x + u * c + t * n, y, z - u * n + t * c];
    level(piece(p).built, x, z, (mb) => {
      for (const u of [-0.62, 0.62]) block(mb, ...Q(u * w, 0, 0.08), 0.06, up + hgt * 2 - 0.1, 0.06, p.th, "tin");
      for (const e of [1, -1])
        face(
          mb,
          Q(w * e, up, -0.02 * e),
          Q(-w * e, up, -0.02 * e),
          Q(-w * e, up + hgt * 2, -0.02 * e),
          Q(w * e, up + hgt * 2, -0.02 * e),
          [-n * e, 0, -c * e],
          e > 0 ? k : "tin",
        );
    });
  };
  const where = (x, z) => {
      const q = T.locate(x, z);
      return { s: q.s, d: q.d, far: hyp(q.p.x - x, q.p.z - z) };
    },
    spots = [];
  yield;
  for (const [x, z, name] of M.stops) {
    yield;
    const q = where(x, z);
    if (q.far < 70 && name) spots.push({ ...q, name });
  }
  yield;
  for (const name of new Set(spots.filter((q) => /^צומת/.test(q.name)).map((q) => q.name))) {
    yield;
    const L = spots.filter((q) => q.name === name),
      s = L.reduce((a, q) => a + q.s, 0) / L.length;
    if (s - 110 > T.start + 60) board(s - 110, 1, v + 1.8, name, "g", 2.7);
  }
  yield;
  for (const C of T.cuts) {
    yield;
    if (C.avenue) {
      if (C.fork) {
        // before the roundabout, and where it begins
        board(C.rings[0].a - 70, 1, h + 3.6, `ישר|${C.name}`, "g", 2.7);
        board(T.at(C.s0 + 12), 1, h + 2.8, C.name, "g", 2.2, 1.6);
        continue;
      }
      if (C.rings[0]) board(T.at(C.s0 + 9), -1, C.half + 2.6, "נגד התנועה", "y", 2, 1.6);
      // the end of the strip between the two roadways: a low wall in red and white, and a board with arrows over it
      C.noses.forEach(({ line: [ax, az, bx, bz], bow, end, s }) => {
        const [x, z] = [(bow[5][0] + (ax + bx) / 2) / 2, (bow[5][1] + (az + bz) / 2) / 2];
        const l = hyp(bx - ax, bz - az);
        const [tx, tz] = [(bx - ax) / l, (bz - az) / l];
        const g = C.rings[end];
        const away = (g.x - x) * tz - (g.z - z) * tx > 0 ? 1 : -1; // it looks towards the roundabout
        const n = [tz * away, 0, -tx * away];
        barrierRow(piece({ s }).solid, bow, level);
        level(piece({ s }).built, x, z, (mb) => {
          const w = Math.min(1.7, l / 2 - 0.2);
          for (const e of [-1, 1]) {
            const Q = (u, y) => [x + tx * u + n[0] * 0.05 * e, y, z + tz * u + n[2] * 0.05 * e];
            face(
              mb,
              Q(-w * e * away, 0.8),
              Q(w * e * away, 0.8),
              Q(w * e * away, 1.75),
              Q(-w * e * away, 1.75),
              n.map((v) => v * e),
              e > 0 ? "chevron" : "tin",
            );
          }
        });
      });
      continue;
    }
    const p = C.pts[Math.round((C.gate1 - C.s0) / C.ds)],
      [x, , z] = at(p, -C.hand * (C.half + 1)),
      c = Math.cos(p.th),
      n = Math.sin(p.th),
      Q = (u, y, t) => [x + u * c + t * n, y, z - u * n + t * c];
    board(
      C.from - 60,
      C.hand,
      h + (town[T.idx(C.from)] ? 3.6 : T.verge + 1.8),
      C.hall ? "קניון מור|קיצור דרך" : C.sign,
      "y",
      2.4,
    ); // before it, and an arrow board where the roads part
    level(piece(T.at(C.from)).built, x, z, (mb) => {
      for (const e of [1, -1]) {
        for (const u of [0.5, -0.5])
          face(
            mb,
            Q(u + 0.5, 0.5, -0.04 * e),
            Q(u - 0.5, 0.5, -0.04 * e),
            Q(u - 0.5, 1.5, -0.04 * e),
            Q(u + 0.5, 1.5, -0.04 * e),
            [-n * e, 0, -c * e],
            e > 0 ? "chevron" : "tin",
          );
      }
      for (const u of [-0.8, 0.8]) block(mb, ...Q(u, 0, 0.1), 0.05, 1.5, 0.05, p.th, "tin");
    });
  }
  yield;
  board(T.start + 24, 1, v + 2, `${D.name.split("–").pop().trim()}|${(T.run / 1000).toFixed(1)} ק״מ`, "g", 2.7);
  yield;
  for (const w of water) if (w.name) board(w.s - 26, 1, v + 1.4, w.name, "b", 1.7, 1.6);
  yield;
  for (const [x, z, name, kind] of M.labels) {
    yield;
    const q = where(x, z);
    if (
      /[א-ת]/.test(name) &&
      /village|town|hospital|townhall|cemetery/.test(kind) &&
      q.far < 330 &&
      !signs.some((k) => k[0] === name)
    )
      board(Math.max(T.start + 40, q.s - 30), Math.sign(q.d) || 1, v + 2.2, name, "w", 2, 1.7);
  }
  yield;
  // bus stops: a shelter with a bench, on the side where the map has it
  for (const [s, side, name] of M.bays) {
    yield;
    const shelter = [-2.2, 2.2].map((a) =>
      at(T.at(s), side * (h + T.at(s).ex[side > 0 ? 1 : 0] + 2.4)).map(
        (v, k) => v + [T.at(s).tx, 0, T.at(s).tz][k] * a,
      ),
    );
    T.solids.line(shelter[0][0], shelter[0][2], shelter[1][0], shelter[1][2]);
    const q = { name },
      p = T.at(s),
      off = h + p.ex[side > 0 ? 1 : 0] + 1.7,
      [x, , z] = at(p, side * off);
    const k = q.name && sign(q.name.replace("צומת ", "צ׳ "), "y"),
      n = [-p.rx * side, 0, -p.rz * side],
      Q = (a, b, y) => [x + p.tx * a - n[0] * b, y, z + p.tz * a - n[2] * b];
    level(piece(p).built, x, z, (mb) => {
      for (const a of [-1.9, 1.9])
        face(
          mb,
          Q(a, 0.1, 0),
          Q(a, 1.3, 0),
          Q(a, 1.3, 2.3),
          Q(a, 0.1, 2.3),
          [p.tx * Math.sign(a), 0, p.tz * Math.sign(a)],
          "glass",
        );
      face(mb, Q(-1.9, 1.3, 0.2), Q(1.9, 1.3, 0.2), Q(1.9, 1.3, 2.3), Q(-1.9, 1.3, 2.3), n, "glass");
      face(
        mb,
        Q(-2.2, -0.4, 2.36),
        Q(2.2, -0.4, 2.36),
        Q(2.2, 1.5, 2.4),
        Q(-2.2, 1.5, 2.4),
        UP,
        "tin",
        [0.4, 0.55, 0.5],
      );
      face(
        mb,
        Q(-2.2, -0.4, 2.3),
        Q(2.2, -0.4, 2.3),
        Q(2.2, -0.4, 2.46),
        Q(-2.2, -0.4, 2.46),
        n,
        "tin",
        [0.4, 0.55, 0.5],
      );
      for (const a of [-2, 2]) block(mb, ...Q(a, -0.2, 0), 0.05, 2.36, 0.05, p.th, "tin");
      block(mb, ...Q(0, 0.95, 0.42), 1.3, 0.07, 0.2, p.th + Math.PI / 2, "plain", [0.55, 0.36, 0.2]);
      if (k) {
        const b = Q(2.7, -0.2, 0);
        block(mb, b[0], 0, b[2], 0.04, 2.9, 0.04, p.th, "tin");
        for (const e of [1, -1]) {
          const F = (u, y) => [
            b[0] + Math.cos(p.th) * u - p.tx * 0.06 * e,
            y,
            b[2] - Math.sin(p.th) * u - p.tz * 0.06 * e,
          ];
          face(
            mb,
            F(0.75 * e, 2.3),
            F(-0.75 * e, 2.3),
            F(-0.75 * e, 2.86),
            F(0.75 * e, 2.86),
            [-p.tx * e, 0, -p.tz * e],
            k,
          );
        }
      }
    });
    shade(piece(p).dark, x, z, 4, 4.5, 1.6);
  }
  yield;
  // traffic lights: one pole on the right before every junction that has them
  for (const s of lit)
    for (const e of [1, -1]) {
      const p = T.at(s - 14),
        [x, , z] = at(p, e * (h + 1.4));
      level(piece(p).solid, x, z, (mb) => {
        const k = rgb(0x1a1c1e);
        mb.cyl(x, 2.6, z, 0.09, 5.2, rgb(0x8f979b), "y", 0.07, 8);
        const X = x - p.rx * e * 2.6,
          Z = z - p.rz * e * 2.6;
        for (let j = 0; j < 4; j++) {
          const a = j / 4,
            b = (j + 1) / 4,
            A = [x + (X - x) * a, 5.1, z + (Z - z) * a],
            B = [x + (X - x) * b, 5.1, z + (Z - z) * b],
            up = (q) => [q[0], 5.22, q[2]];
          for (const f of [1, -1]) mb.quad(A, B, up(B), up(A), rgb(0x8f979b), null, [p.tx * f, 0, p.tz * f]);
        }
        for (const [a, b, y] of [
          [x, z, 3],
          [X, Z, 4.7],
        ]) {
          const c = Math.cos(p.th),
            sn = Math.sin(p.th),
            Q = (u, w, t) => [a + u * c + t * sn, y + w, b - u * sn + t * c],
            q4 = (u0, w0, u1, w1, t, col, n) =>
              mb.quad(Q(u0, w0, t), Q(u1, w0, t), Q(u1, w1, t), Q(u0, w1, t), col, null, n);
          q4(-0.24, 0, 0.24, 1.15, -0.16, k, [-sn, 0, -c]);
          q4(-0.24, 0, 0.24, 1.15, 0.1, k, [sn, 0, c]);
          for (const u of [-0.24, 0.24])
            mb.quad(Q(u, 0, -0.16), Q(u, 0, 0.1), Q(u, 1.15, 0.1), Q(u, 1.15, -0.16), k, null, [
              Math.sign(u) * c,
              0,
              -Math.sign(u) * sn,
            ]);
          for (const [w, col] of [
            [0.92, [0.2, 0.05, 0.04]],
            [0.58, [0.22, 0.16, 0.04]],
            [0.24, [0.25, 1, 0.5]],
          ])
            for (let i = 0; i < 10; i++) {
              const r = (j) => Q(Math.cos((j / 10) * 6.2832) * 0.13, w + Math.sin((j / 10) * 6.2832) * 0.13, -0.18);
              mb.tri(Q(0, w, -0.18), r(i), r(i + 1), col, null, [-sn, 0, -c]);
            }
        }
      });
    }

  // a car somebody left there
  const COL = [
      [0.82, 0.82, 0.8],
      [0.12, 0.16, 0.24],
      [0.5, 0.52, 0.54],
      [0.45, 0.07, 0.07],
      [0.2, 0.3, 0.42],
      [0.75, 0.73, 0.66],
    ],
    parked = (m, x, z, yaw, i) => {
      level(m.solid, x, z, (mb) => parkedCar(mb, x, z, yaw, COL[i % COL.length], i));
      shade(m.dark, x, z, 2.6, 4.6, 1.6);
    };
  // ---------- a plant nursery where the race ends: the road goes down into its parking lot, a greenhouse stands behind it ----------
  if (M.yard === "nursery") {
    const [cx, , cz] = yard(0, 0),
      m = home(cx, cz),
      white = [0.84, 0.88, 0.86],
      th = E.th,
      GL = [10, 44],
      W2 = 7,
      flat2 = (a) => [a[0], a[2]],
      on = (f, r, g) => {
        const [x, , z] = yard(f, r);
        level(m.solid, x, z, (mb) => g(mb, x, z));
      };
    pave(
      [
        [-40, -9],
        [-30, -17],
        [9, -17],
        [9, 17],
        [-30, 17],
        [-40, 9],
      ]
        .map(([f, r]) => flat2(yard(f, r)))
        .reverse(),
      0.07,
    );
    // the greenhouse: five tunnels of plastic film side by side, open in front, green inside
    on(26, 0, (mb) => {
      const Q = (f, r, y) => yard(f, r, y),
        arch = (i) => {
          const a = (i / 8) * Math.PI;
          return [-Math.cos(a) * (W2 / 2), 2.9 + Math.sin(a) * 1.9];
        },
        out = (f, r) => [E.tx * f + E.rx * r, 0, E.tz * f + E.rz * r];
      for (let k = -2; k <= 2; k++) {
        const r = k * W2;
        for (let i = 0; i < 8; i++) {
          const [u, y] = arch(i),
            [w, z] = arch(i + 1),
            a = ((i + 0.5) / 8) * Math.PI,
            nn = out(0, -Math.cos(a));
          nn[1] = Math.sin(a);
          for (let f = GL[0]; f < GL[1]; f += 4.25) {
            mb.quad(Q(f, r + u, y), Q(f + 4.1, r + u, y), Q(f + 4.1, r + w, z), Q(f, r + w, z), white, null, nn);
            mb.quad(
              Q(f + 4.1, r + u, y),
              Q(f + 4.25, r + u, y),
              Q(f + 4.25, r + w, z),
              Q(f + 4.1, r + w, z),
              [0.5, 0.54, 0.54],
              null,
              nn,
            );
          }
          mb.tri(Q(GL[0], r, 2.9), Q(GL[0], r + u, y), Q(GL[0], r + w, z), [0.74, 0.8, 0.78], null, out(-1, 0));
          mb.tri(Q(GL[1], r, 2.9), Q(GL[1], r + u, y), Q(GL[1], r + w, z), white, null, out(1, 0));
        }
        mb.quad(
          Q(GL[0] + 9, r - W2 / 2, 0),
          Q(GL[0] + 9, r + W2 / 2, 0),
          Q(GL[0] + 9, r + W2 / 2, 2.9),
          Q(GL[0] + 9, r - W2 / 2, 2.9),
          [0.1, 0.15, 0.07],
          null,
          out(-1, 0),
        );
        if (Math.abs(k) === 2)
          mb.quad(
            Q(GL[0], r - W2 / 2, 0),
            Q(GL[0], r + W2 / 2, 0),
            Q(GL[0], r + W2 / 2, 2.9),
            Q(GL[0], r - W2 / 2, 2.9),
            [0.76, 0.82, 0.8],
            null,
            out(-1, 0),
          );
        mb.quad(
          Q(GL[1], r - W2 / 2, 0),
          Q(GL[1], r + W2 / 2, 0),
          Q(GL[1], r + W2 / 2, 2.9),
          Q(GL[1], r - W2 / 2, 2.9),
          white,
          null,
          out(1, 0),
        );
      }
      for (const e of [-1, 1])
        mb.quad(
          Q(GL[0], e * W2 * 2.5, 0),
          Q(GL[1], e * W2 * 2.5, 0),
          Q(GL[1], e * W2 * 2.5, 2.9),
          Q(GL[0], e * W2 * 2.5, 2.9),
          white,
          null,
          out(0, e),
        );
      for (let k = -3; k < 3; k++) {
        const [x, , z] = Q(GL[0] - 0.05, (k + 0.5) * W2);
        mb.box(x, 0, z, 0.09, 2.9, 0.09, [0.55, 0.58, 0.58]);
      }
    });
    shade(m.dark, ...((q) => [q[0], q[2]])(yard(26, 0)), 22, 40, 20);
    // tables with plants in pots: along the sides of the lot, and inside
    const BLOOM = [
        [0.8, 0.14, 0.2],
        [0.93, 0.62, 0.1],
        [0.62, 0.25, 0.62],
        [0.93, 0.9, 0.82],
        [0.9, 0.4, 0.5],
      ],
      table = (f, r, w, d, s) =>
        on(f, r, (mb) => {
          const b = (df, dr, y, hf, hy, hr, col) => {
            const [x, , z] = yard(f + df, r + dr),
              n = mb.v.length;
            mb.box(x, y - hy, z, hr, hy * 2, hf, col);
            const c = Math.cos(th),
              sn = Math.sin(th);
            for (let i = n; i < mb.v.length; i++) {
              const q = mb.v[i],
                X = q.p[0] - x,
                Z = q.p[2] - z,
                [nx, ny, nz] = q.n;
              q.p = [x + X * c + Z * sn, q.p[1], z - X * sn + Z * c];
              q.n = [nx * c + nz * sn, ny, -nx * sn + nz * c];
            }
          };
          b(0, 0, 0.62, w, 0.04, d, [0.5, 0.36, 0.22]);
          for (const x of [-1, 1]) b(x * (w - 0.2), 0, 0.3, 0.05, 0.3, d * 0.9, [0.42, 0.31, 0.2]);
          for (let i = 0; i * 0.55 < w * 2 - 0.3; i++)
            for (let j = 0; j * 0.55 < d * 2 - 0.2; j++) {
              const q = rnd(i + s * 9, j + 90),
                x = -w + 0.35 + i * 0.55,
                z = -d + 0.3 + j * 0.55,
                t = 0.8 + q * 0.5;
              b(x, z, 0.75, 0.13, 0.1, 0.13, [0.52, 0.26, 0.16]);
              b(x, z, 0.95 + q * 0.06, 0.19, 0.13 + q * 0.06, 0.19, [0.16 * t, 0.34 * t, 0.1 * t]);
              if (rnd(s, 91) < 0.75) b(x, z, 1.12 + q * 0.12, 0.12, 0.05, 0.12, BLOOM[(s + (q > 0.8 ? 1 : 0)) % 5]);
            }
        });
    for (let i = 0; i < 6; i++) {
      table(-27 + i * 5.6, 13.4, 2.1, 0.75, i);
      if (i > 2) table(-27 + i * 5.6, 15.8, 2.1, 0.6, i + 3);
    }
    for (const r of [-6, -2.6, 2.6, 6]) table(14, r, 2.6, 0.7, Math.round(r + 9));
    const green = (kind, f, r, s) => {
      const [x, , z] = yard(f, r),
        S = KIND[kind] * s;
      tree(m.leaf, kind, x, z, S, 1);
      shade(m.dark, x, z, S * 0.2, S * 0.4, S * 0.18);
    };
    for (let i = 0; i < 9; i++) {
      green(["oak", "cypress", "shady"][i % 3], -32 + i * 4.4, 18.6 + (i % 2) * 1.6, 0.2 + rnd(i, 95) * 0.1);
      green("bush", -30 + i * 4.4, 17.2, 0.3);
    }
    for (const r of [-9, 9, -11, 11]) green("cypress", 8.6, r, 0.2);
    // cars of customers, nose to the edge of the lot
    [-26, -20.5, -12, -3.5].forEach((f, i) => {
      const [x, , z] = yard(f, -13.4),
        yaw = th + Math.PI / 2;
      parked(m, x, z, yaw, i);
      for (const d of [-2.4, 2.4]) {
        const a = yard(f + d - 0.06, -16, 0.07),
          b = yard(f + d + 0.06, -16, 0.07),
          c = yard(f + d + 0.06, -11, 0.07),
          e = yard(f + d - 0.06, -11, 0.07);
        m.solid.quad(a, b, c, e, [0.8, 0.8, 0.76], null, UP);
      }
    });
    board(GOAL - 46, 1, v + 1.8, "משתלה", "g", 2.4);
    const k = sign("משתלה", "g");
    if (k) {
      const Q = (r, y) => yard(GL[0] - 0.3, r, y);
      const [x, , z] = yard(26, 0);
      level(m.built, x, z, (mb) => face(mb, Q(-4, 3.1), Q(4, 3.1), Q(4, 6.1), Q(-4, 6.1), [-E.tx, 0, -E.tz], k));
    }
  }

  yield;
  doneTowers(ctx);
  yield;
  if (hadar) yield* hadarStreet(ctx);
  else if (streets) yield* cityStreet(ctx, parked);
  yield;
  guardRails(ctx);
  yield;
  bridges(ctx);
  yield;
  decks(ctx);
  yield;
  for (const [x, z, ...texts] of M.signs || [])
    gantry(
      ctx,
      T.locate(x, z).s,
      texts.map((t) => sign(t, "g")),
    );
  const yardKit = { ...ctx, board, sign, parked };
  yield;
  for (const k of M.marks || []) if (k.kind === "cars") SIGHT.cars(yardKit, k);
  if (M.yard === "mall") mallYard(yardKit);
  if (M.yard === "school") schoolYard(yardKit);
  if (M.yard === "juice") juiceYard(yardKit);
  if (M.yard === "fuel") fuelYard(yardKit);

  yield;
  // ---------- start and goal ----------
  for (const [s, k] of [[T.start, name], ...(T.open ? [[T.goal, over]] : [])]) {
    yield;
    const p = T.at(s),
      c = Math.cos(p.th),
      n = Math.sin(p.th),
      m = piece(p),
      Q = (u, y, t) => [p.x + u * c + t * n, y, p.z - u * n + t * c];
    for (let a = 0; a < 16; a++)
      for (let b = 0; b < 4; b++) {
        const X = (i) => -h + 0.6 + (i * (2 * h - 1.2)) / 16,
          g = (i, l) => Q(X(i), 0.04, l * 0.7);
        m.solid.quad(
          g(a, b),
          g(a + 1, b),
          g(a + 1, b + 1),
          g(a, b + 1),
          (a + b) % 2 ? [0.12, 0.12, 0.13] : [0.88, 0.87, 0.84],
          null,
          UP,
        );
      }
    level(m.built, p.x, p.z, (mb) => {
      for (const e of [-1, 1]) block(mb, ...Q(e * (h + 1.6), 0, 1.4), 0.3, 7.6, 0.3, p.th, "tin");
      for (const e of [1, -1]) {
        const t = 1.4 - 0.3 * e;
        face(
          mb,
          Q(-(h + 2) * e, 5.6, t),
          Q((h + 2) * e, 5.6, t),
          Q((h + 2) * e, 7.8, t),
          Q(-(h + 2) * e, 7.8, t),
          [-n * e, 0, -c * e],
          "plain",
          [0.05, 0.14, 0.24],
        );
        const w = 2.95;
        face(
          mb,
          Q(w * e, 5.6, t - 0.02 * e),
          Q(-w * e, 5.6, t - 0.02 * e),
          Q(-w * e, 7.8, t - 0.02 * e),
          Q(w * e, 7.8, t - 0.02 * e),
          [-n * e, 0, -c * e],
          k,
        );
      }
    });
  }
  // the gate where the road leaves the campus: a sliding one, tangerine, pushed aside along its rail
  if (campus[Math.floor(T.start / T.ds)] && B.gate) {
    let i = Math.floor(T.start / T.ds);
    while (i < N - 1 && campus[i]) i++;
    const p = T.nth(i - 8),
      m = piece(p),
      O = [0.93, 0.36, 0.06],
      D = h + 1.6,
      G = (d, y, t = 0) => [p.x + p.rx * d + p.tx * t, y, p.z + p.rz * d + p.tz * t];
    if (i < N - 60)
      level(m.built, p.x, p.z, (mb) => {
        for (const e of [-1, 1]) block(mb, ...G(e * D, 0), 0.22, 2.6, 0.22, p.th, "concrete");
        block(mb, ...G(D, 0, -0.5), 0.07, 2.5, 0.07, p.th, "plain", O);
        const a = D - 0.9,
          b = a + 9.4,
          bar = (d0, d1, y0, y1, t) => {
            for (const f of [1, -1])
              face(
                mb,
                G(d0, y0, t + f * 0.03),
                G(d1, y0, t + f * 0.03),
                G(d1, y1, t + f * 0.03),
                G(d0, y1, t + f * 0.03),
                [p.tx * f, 0, p.tz * f],
                "plain",
                O,
              );
            face(
              mb,
              G(d0, y1, t - 0.04),
              G(d1, y1, t - 0.04),
              G(d1, y1, t + 0.04),
              G(d0, y1, t + 0.04),
              UP,
              "plain",
              O,
            );
          };
        for (const [y0, y1] of [
          [0.14, 0.32],
          [1.05, 1.15],
          [2, 2.14],
        ])
          bar(a, b, y0, y1, -0.5);
        for (let d = a; d <= b + 0.01; d += 9.4 / 4) block(mb, ...G(d, 0.14, -0.5), 0.05, 2, 0.05, p.th, "plain", O);
        for (let d = a + 0.17; d < b; d += 0.17) bar(d - 0.018, d + 0.018, 0.32, 2, -0.5); // the leaf, with its bars
        face(mb, G(-D, 0.02, -0.56), G(b + 0.5, 0.02, -0.56), G(b + 0.5, 0.02, -0.44), G(-D, 0.02, -0.44), UP, "tin");
        for (const d of [a + 0.9, b - 0.9])
          block(mb, ...G(d, 0, -0.5), 0.05, 0.16, 0.12, p.th, "plain", [0.12, 0.12, 0.12]);
        const c = G(v + 3.4, 0, 2.4);
        block(mb, c[0], 0, c[2], 1.6, 2.9, 1.6, p.th, "bay", W, "roof");
      });
  }
  // a fence of oak planks, waist high, between the mobile homes and the road
  if (B.homes)
    for (const e of [-1, 1])
      for (let i = 2; P[i + 1].s < T.start + B.homes + 14; i++) {
        const p = P[i],
          q = P[i + 1],
          d = e * (v + 0.4),
          o = at(p, d),
          w = at(q, d);
        if (taken(o[0], o[2], 1.2) || taken(w[0], w[2], 1.2)) continue;
        const mb = piece(p).built,
          n = [-p.rx * e, 0, -p.rz * e];
        block(mb, ...at(p, d + e * 0.07), 0.06, 1.12, 0.06, p.th, "plain", [0.4, 0.27, 0.15]);
        for (let k = 0; k < 3; k++) {
          const t = 0.85 + rnd(i * 3 + k, e + 51) * 0.3,
            y = 0.16 + k * 0.32,
            col = [0.58 * t, 0.4 * t, 0.22 * t];
          for (const f of [0, 1])
            face(
              mb,
              at(p, d + e * f * 0.04, y),
              at(q, d + e * f * 0.04, y),
              at(q, d + e * f * 0.04, y + 0.24),
              at(p, d + e * f * 0.04, y + 0.24),
              f ? n.map((g) => -g) : n,
              "plain",
              col,
            );
          face(
            mb,
            at(p, d, y + 0.24),
            at(q, d, y + 0.24),
            at(q, d + e * 0.04, y + 0.24),
            at(p, d + e * 0.04, y + 0.24),
            UP,
            "plain",
            col,
          );
        }
      }
  // behind the start line: a parking lot of kurkar, the whitish gravel of every kibbutz
  if (B.lot) {
    const L = [],
      Z = Math.floor((T.start - 1.5) / T.ds);
    for (let i = 0; i <= Z; i += 4) L.push(P[i]);
    L.push(P[Z]);
    for (let i = 1; i < L.length; i++) {
      const a = L[i - 1],
        b = L[i],
        w = (p) => 13.2 + Math.sin(p.s * 0.21) * 0.8,
        f = (p, e) => {
          const [x, , z] = at(p, e * w(p));
          return [x, z];
        },
        c = (p) => [p.x, p.z];
      pave([f(a, -1), c(a), c(b), f(b, -1)], 0.07, -2);
      pave([c(a), f(a, 1), f(b, 1), c(b)], 0.07, -2);
    }
    [
      [14, -1],
      [17.5, -1],
      [24, -1],
      [38, -1],
      [12, 1],
      [22, 1],
      [25.4, 1],
      [40, 1],
      [47, 1],
    ].forEach(([s, e], i) => {
      const p = T.at(s),
        [x, , z] = at(p, e * 11);
      parked(piece(p), x, z, p.th + (e * Math.PI) / 2 + (rnd(i, 55) - 0.5) * 0.2, i);
    });
  }

  // ---------- the horizon: the real skyline, and what stands on it ----------
  const ring = new MB(),
    RAD = hadar ? 1650 : 980, // behind the gardens on the slope
    sky = M.sky,
    K = sky.length,
    top = (i) => 4 + (sky[((i % K) + K) % K] / 1e4) * RAD * (hadar && !M.look ? 1.35 : 2.6); // the Carmel is close: there it is as high as it is
  if (hadar && !M.look) carmel(ring, RAD, K, top, !!T.def.night);
  else
    for (let i = 0; i < K; i++) {
      const a = (i / K) * 6.2832,
        b = ((i + 1) / K) * 6.2832,
        p = (t, y) => [Math.cos(t) * RAD, y, Math.sin(t) * RAD],
        c = [0.33, 0.38, 0.36].map((q) => q * (0.94 + rnd(i, 2) * 0.1));
      ring.quad(p(a, -60), p(b, -60), p(b, top(i + 1)), p(a, top(i)), c, null, [
        -Math.cos(a) * 0.6,
        0.6,
        -Math.sin(a) * 0.6,
      ]);
    }
  yield;
  for (const f of M.far) {
    yield;
    const dx = f.at[0] - M.mid[0],
      dz = f.at[1] - M.mid[1],
      d = hyp(dx, dz),
      a = Math.atan2(dz, dx),
      r = RAD - 20;
    if (f.kind === "stacks")
      for (const [o, H] of [
        [-260, 250],
        [-90, 250],
        [110, 300],
        [300, 300],
      ]) {
        const b = a + o / d,
          y = (H / d) * r * 2.2;
        ring.cyl(Math.cos(b) * r, y / 2, Math.sin(b) * r, 2.1, y, rgb(0xc9c6c0), "y", 1.3, 8);
        for (const q of [0.82, 0.94])
          ring.cyl(Math.cos(b) * r, y * q, Math.sin(b) * r, 1.7, y * 0.05, rgb(0xb4483a), "y", 1.6, 8);
      }
  }

  const own = G && R.texture(givaSheet(photos), true);
  yield;
  const sheet = townSheet(photos, signs, urban, M.style);
  yield;
  const walls = R.texture(sheet, true);
  yield;
  const names = R.texture(boards.paint(), true);
  yield;
  const bond = hadar && stonePicture();
  yield;
  const stone = bond && { t: R.texture(bond, false, true), wide: STONE_TILE };
  yield;
  const up = (m) => {
    const b = R.upload(m);
    m.v = null;
    return b;
  };
  const horizon = up(ring);
  const byName = {};
  let count = 0;
  yield;
  for (const c of chunks) {
    yield;
    for (const n of ["road", "built", "afar", "leaf", "side", "giva"])
      for (const q of c.m[n].v) c.r = Math.max(c.r, hyp(q.p[0] - c.x, q.p[2] - c.z));
    c.wide = c.r;
    for (const q of c.m.land.v) c.wide = Math.max(c.wide, hyp(q.p[0] - c.x, q.p[2] - c.z));
    for (const n of NAMES) {
      yield;
      count += c.m[n].v.length;
      byName[n] = (byName[n] || 0) + c.m[n].v.length;
      c.m[n] = up(c.m[n]);
    }
  }
  let bx0 = 1e9,
    bx1 = -1e9,
    bz0 = 1e9,
    bz1 = -1e9;
  yield;
  for (const p of P) {
    yield;
    bx0 = Math.min(bx0, p.x);
    bx1 = Math.max(bx1, p.x);
    bz0 = Math.min(bz0, p.z);
    bz1 = Math.max(bz1, p.z);
  }
  const seen = (c, r) =>
      R.sees(c.x, c.z, r) &&
      hyp(c.x - R.camPos[0], c.z - R.camPos[2]) - r <
        (R.frugal ? (hadar ? 0.44 : 0.62) : 1) * Math.min(SEE, T.def.night ? 430 : T.def.laps > 1 ? 500 : SEE), // no further than the mist
    each = (n, o, r = "r") => {
      for (const c of chunks) if (seen(c, c[r])) R.draw(c.m[n], o);
    };
  R.stone = stone || null; // goes up when this world does
  const close = (c, more) => hyp(c.x - R.camPos[0], c.z - R.camPos[2]) < CH / 2 + more;
  return {
    stand: (() => {
      const f = { school: 6, nursery: -4, juice: 4, fuel: 2, mall: 6 }[M.yard] ?? -6,
        th = E.th + Math.PI,
        r = M.yard ? 7 : 0;
      return { x: E.x + E.tx * f + Math.cos(th) * r, z: E.z + E.tz * f - Math.sin(th) * r, th };
    })(), // the podium, a little to the side so that the sign behind it can be read
    box: { x0: bx0, x1: bx1, z0: bz0, z1: bz1 },
    stats: {
      vertices: count,
      byName,
      arcade: Math.round(T.arcade || 0),
      trees,
      signs: signs.map((s) => s[0]),
      chunks: chunks.length,
    },
    lamps,
    movers,
    /** The light of a night road, before a picture is begun: moonlight, the lamps near by, what the cars throw before them. */
    light:
      T.def.night || T.def.rain
        ? (me, y, deep, more = []) => {
            const flash = T.def.rain ? lightning(R.time) : 0;
            R.wet = T.def.rain ? 1 : 0;
            R.dark = T.def.night ? 1 - flash * 0.8 : 0;
            R.day = T.def.night
              ? [0.09, (T.def.rain ? 0.38 : 0.33) + flash * 0.9, (T.def.rain ? 0.45 : 0.4) + flash * 0.5]
              : [0.1, 0.92 + flash * 0.6, 0.66];
            const n = [Math.sin(me.th), Math.cos(me.th)];
            R.light([...lamps, ...more], me.x + n[0] * 16, me.z + n[1] * 16);
            R.head = [
              me.x + n[0] * 2,
              R.groundAt(me.x, me.z) + 1.3,
              me.z + n[1] * 2,
              n[0] * 0.996,
              -0.075,
              n[1] * 0.996,
              T.def.night ? (T.def.rain ? 5.2 : 4.1) : 1.1,
            ];
          }
        : null,
    halos(glow) {
      for (const o of lamps) {
        const d = hyp(o.x - R.camPos[0], o.z - R.camPos[2]);
        if (d > 420 || !R.sees(o.x, o.z)) continue;
        const y = o.y - R.groundAt(o.x, o.z);
        glow(o.x, y, o.z, 2.2, [1, 0.72, 0.4], 0.35);
        glow(o.x, y, o.z, 0.5, [1, 0.95, 0.85], 0.95);
      }
    },
    /** Everything that stands. mirrored = under the road, for its damp patches: only what is near is ever seen there. */
    drawTall(mirrored = false) {
      const wall = { mat: MAT.built, tex: walls, gloss: 0, both: true };
      for (const c of chunks) {
        if (!seen(c, c.r) || (mirrored && !close(c, 60))) continue;
        R.draw(c.m.built, wall);
        if (!mirrored) R.draw(c.m.board, { ...wall, tex: names, both: false });
        if (!mirrored) R.draw(c.m.flat, wall); // pavements and strips: they lie on the ground and throw no shadow
        R.draw(
          hyp(c.x - R.camPos[0], c.z - R.camPos[2]) < (R.frugal ? 105 : R.fx <= 1 ? 190 : NEAR) ? c.m.close : c.m.afar,
          wall,
        ); // fences and detailed fronts only where one can see them
        if (own) for (const n of mirrored ? ["giva"] : ["giva", "wire"]) R.draw(c.m[n], { ...wall, tex: own });
        R.draw(c.m.leaf, { mat: MAT.leaf, tex: shared.tree });
      }
    },
    draw() {
      R.draw(horizon, {
        x: R.camPos[0],
        y: R.groundAt(R.camPos[0], R.camPos[2]),
        z: R.camPos[2],
        gloss: 0,
        haze: hadar ? 1950 : 1150,
        loose: true,
        both: true,
      });
      each("road", { mat: MAT.road, gloss: 0 });
      each("side", { mat: MAT.road, gloss: 0, half: 4.2, both: true });
      each("land", { mat: MAT.land, gloss: 0 }, "wide");
      each("solid", { gloss: 0, both: true });
      if (hadar) for (const c of chunks) if (seen(c, c.r) && close(c, R.frugal ? 45 : R.fx <= 1 ? 80 : 130)) R.draw(c.m.fine, { gloss: 0, both: true }); // prettier-ignore
      each("dark", { mat: MAT.shade, tex: shared.round, alpha: 0.6 });
      each("cast", { mat: MAT.shade, tex: shared.tree, alpha: 0.6 });
      this.drawTall();
      for (const o of movers) o.draw();
      if (!R.frugal) for (const c of chunks) if (seen(c, c.r) && close(c, 40)) drawVerge(R, c.m.tuft, shared.grass);
    },
    /** The shadows of houses, signs and poles near the camera, pressed flat on the ground. */
    shadows() {
      if (R.frugal) return; // the soft ones under trees and houses are enough
      const flat = { mat: MAT.cast, alpha: 0.5, both: true };
      for (const c of chunks)
        if (seen(c, c.r) && close(c, 20))
          for (const n of ["built", "close", "solid", "fine", "giva"]) R.draw(c.m[n], flat);
    },
  };
}
