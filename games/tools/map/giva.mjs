// The real Givat Haviva → games/kart/places/giva.js. node games/tools/map/giva.mjs [path of the haviva-world project]
// That project (another game, in the owner's hands) holds the place as data: the permit's site plan, the owner's plans of the houses, roofs, trees and
// walks from the air photo. This only copies facts out of it, one way. It works in metres east (x) and south (z) of its own origin; here places stay
// in those metres, and world/giva.js turns them into the kart's (x = west, z = north, the same scale).
// The race road is 12 m wide where the real one is 4 or 5: everything along it moves aside, houses in one piece, so that nothing stands on the road.
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const HERE = path.dirname(fileURLToPath(import.meta.url));
const FROM = process.argv[2] || path.join(process.env.HOME, "code/haviva-world");
const KART = path.resolve(HERE, "../../kart");
const read = (f) => JSON.parse(fs.readFileSync(path.join(FROM, f), "utf8"));
const campus = read("world/campus/campus.json");
const marks = read("world/landmarks.json");
const grounds = read("world/grounds.json");
const layout = read("world/houses/nevo-layout.json");
const region = JSON.parse(fs.readFileSync(path.join(HERE, "places/haviva.json"), "utf8"));

// ---------- the two maps ----------
const K = 111195;
const KX = K * Math.cos((region.centre[0] * Math.PI) / 180);
const SHIFT = [(campus.origin[1] - region.centre[1]) * KX, (campus.origin[0] - region.centre[0]) * K]; // our origin, east and north of the kart's
const toHere = (x, z) => [-x - SHIFT[0], SHIFT[1] - z];
const hyp = Math.hypot;
const middle = (L) => [0, 1].map((k) => L.reduce((s, p) => s + p[k], 0) / L.length);
const r1 = (v) => Math.round(v * 10) / 10;
const r2 = (v) => Math.round(v * 100) / 100;

/** What belongs to Givat Haviva and Nevo; what lies outside comes from the ordinary map. */
const EDGE = [
  [-62, -264],
  [328, -228],
  [347, -208],
  [347, -14],
  [318, -6],
  [316, 190],
  [301, 207],
  [188, 211],
  [112, 150],
  [-24, 106],
  [-36, 37],
  [-54, -60],
];
const inside = ([x, z], L) => {
  let c = false;
  for (let i = 0, j = L.length - 1; i < L.length; j = i++)
    if (L[i][1] > z !== L[j][1] > z && x < ((L[j][0] - L[i][0]) * (z - L[i][1])) / (L[j][1] - L[i][1]) + L[i][0])
      c = !c;
  return c;
};

// ---------- room for the race road ----------
const roads = [];
for (const id of Object.keys(region.tracks)) {
  const { line } = (await import(path.join(KART, "maps", id + ".js"))).default;
  let part = [];
  for (let i = 0; i + 1 < line.length; i += 2) {
    const p = toHere(line[i], line[i + 1]);
    if (p[0] > -120 && p[0] < 400 && p[1] > -310 && p[1] < 250) part.push(p);
    else if (part.length) (roads.push(part), (part = []));
  }
  if (part.length) roads.push(part);
}
/** The nearest point of any race road: how far, and which way is away from it. */
function near([x, z]) {
  let best = { d: 1e9 };
  for (const L of roads)
    for (let i = 1; i < L.length; i++) {
      const [ax, az] = L[i - 1];
      const [dx, dz] = [L[i][0] - ax, L[i][1] - az];
      const u = Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz)));
      const n = [x - ax - dx * u, z - az - dz * u];
      const d = hyp(...n);
      if (d < best.d) best = { d, n: d > 0.01 ? [n[0] / d, n[1] / d] : [-dz / hyp(dx, dz), dx / hyp(dx, dz)] };
    }
  return best;
}
const WIDER = 3.6; // metres that everything beside the road moves away from it; less and less from 26 m on
// Nevo's houses stand wall to wall, so each side of the street moves as one block, with its trees, walks and fences.
const BLOCKS = [
  { of: /^nevo-(\d|E|old)/, box: [240, 5, 304, 82] },
  { of: /^nevo-[ABCD]$/, box: [270, -40, 308, 2] },
];
const inBox = ([x, z], [x0, z0, x1, z1]) => hyp(Math.max(x0 - x, 0, x - x1), Math.max(z0 - z, 0, z - z1));
/** Where a single thing goes: moved aside, and never nearer to the middle of the road than `least`. */
function aside(p, least = 0) {
  if (least && p[0] > 301 && p[0] < 347) least = Math.max(least, 15); // the lot of kurkar behind the start line
  const q = near(p);
  const m = WIDER * Math.max(0, Math.min(1, (74 - q.d) / 48));
  let to = [q.n[0] * m, q.n[1] * m];
  for (const B of BLOCKS) {
    const w = Math.max(0, 1 - inBox(p, B.box) / 16) * (B.move ? 1 : 0);
    if (w && q.n[1] * B.move[1] > 0) to = to.map((v, k) => v + (B.move[k] - v) * w);
  }
  const out = [p[0] + to[0], p[1] + to[1]];
  const e = near(out);
  // still too near, or pushed over to the other side: straight away from where it stood
  if (e.d < least || e.n[0] * q.n[0] + e.n[1] * q.n[1] < 0)
    return [p[0] + q.n[0] * (least - q.d), p[1] + q.n[1] * (least - q.d)];
  return out;
}
/** The same for a building, in one piece: how far it moves. */
const FREE = 7.7;
function shiftOf(pts, name = "") {
  const block = BLOCKS.find((B) => B.of.test(name));
  if (block?.move) return block.move;
  const c = [0, 1].map((k) => pts.reduce((s, p) => s + p[k], 0) / pts.length);
  const a = aside(c);
  let d = [a[0] - c[0], a[1] - c[1]];
  const dense = pts.flatMap((p, i) =>
    [0, 0.25, 0.5, 0.75].map((u) => {
      const q = pts[(i + 1) % pts.length];
      return [p[0] + (q[0] - p[0]) * u, p[1] + (q[1] - p[1]) * u];
    }),
  );
  for (let k = 0; k < 30; k++) {
    let worst = null;
    for (const p of dense) {
      const q = near([p[0] + d[0], p[1] + d[1]]);
      if (q.d < FREE && (!worst || q.d < worst.d)) worst = q;
    }
    if (!worst) break;
    // the side away from the road is where the middle of the house is
    const m = near([c[0] + d[0], c[1] + d[1]]).n;
    const s = m[0] * worst.n[0] + m[1] * worst.n[1] < 0 ? -1 : 1;
    d = [d[0] + worst.n[0] * s * (FREE - worst.d + 0.02), d[1] + worst.n[1] * s * (FREE - worst.d + 0.02)];
  }
  return d.map(r2);
}

for (const B of BLOCKS) {
  const all = campus.buildings
    .filter((b) => B.of.test(b.name || ""))
    .flatMap((b) =>
      b.pts.flatMap((p, i) =>
        [0, 0.25, 0.5, 0.75].map((u) => {
          const q = b.pts[(i + 1) % b.pts.length];
          return [p[0] + (q[0] - p[0]) * u, p[1] + (q[1] - p[1]) * u];
        }),
      ),
    );
  const south = B.box[1] > 0 ? 1 : -1; // which side of the street it stands on
  const bad = ([x, z]) => {
    const n = near([x, z]);
    return n.d < FREE || (z < 22 && Math.abs(n.n[1]) > 0.6 && n.n[1] * south < 0 && n.d < 20);
  };
  // the shortest way out, tried on a grid of 20 cm
  const tries = [];
  for (let x = -9; x <= 3; x += 0.2) for (let z = 0; z <= 12; z += 0.2) tries.push([x, z * south]);
  B.move = tries
    .sort((m, n) => hyp(...m) - hyp(...n))
    .find((d) => !all.some((p) => bad([p[0] + d[0], p[1] + d[1]])))
    .map(r2);
  console.log("block", B.of, "moves", B.move);
}

// ---------- buildings ----------
const area = (L) =>
  L.reduce((s, p, i) => {
    const q = L[(i + 1) % L.length];
    return s + p[0] * q[1] - q[0] * p[1];
  }, 0) / 2;
const buildings = [];
const nevo = [];
const solid = []; // footprints as they stand, for what may not grow through them
let pushed = [];
for (const b of campus.buildings) {
  if (!inside(middle(b.pts), EDGE)) continue;
  const mv = shiftOf(b.pts, b.name);
  pushed.push([b.name || b.id, hyp(...mv)]);
  solid.push(b.pts.map(([x, z]) => [x + mv[0], z + mv[1]]));
  if (b.nevo) {
    const { at, rot } = b.kit[0];
    const h = read(`world/houses/${b.name}.json`);
    const turn = (rot * Math.PI) / 180;
    // its own plan → our metres
    const W = ([x, y]) =>
      [
        at[0] + Math.cos(turn) * x + Math.sin(turn) * y + mv[0],
        at[1] - Math.sin(turn) * x + Math.cos(turn) * y + mv[1],
      ].map(r2);
    const floors = h.floors.map((f) => f.rect);
    const roomAt = (x, y) => floors.some((r) => r[0] <= x && x <= r[2] && r[1] <= y && y <= r[3]);
    const walls = [];
    for (const w of h.walls) {
      const [a, e] = [w.from, w.to];
      const l = hyp(e[0] - a[0], e[1] - a[1]);
      const d = [(e[0] - a[0]) / l, (e[1] - a[1]) / l];
      const across = Math.abs(d[0]) > Math.abs(d[1]);
      const cuts = new Set([0, l]);
      // which parts of it are outside, and on which side: tried every 20 cm
      const sideAt = (s) => {
        const p = [a[0] + d[0] * s, a[1] + d[1] * s];
        const g = w.t / 2 + 0.3;
        const L = !roomAt(p[0] - d[1] * g, p[1] + d[0] * g);
        const R = !roomAt(p[0] + d[1] * g, p[1] - d[0] * g);
        return L && !R ? 1 : R && !L ? -1 : 0;
      };
      let run = null;
      const runs = [];
      for (let s = 0.1; s < l; s += 0.2) {
        const k = sideAt(s);
        if (run && run.k === k) run.b = Math.min(l, s + 0.1);
        else runs.push((run = { k, a: Math.max(0, s - 0.1), b: Math.min(l, s + 0.1) }));
      }
      if (runs.length) runs.at(-1).b = l;
      for (const q of runs) {
        if (!q.k || q.b - q.a < 0.25) continue;
        const holes = (w.openings || [])
          .map((o) => {
            const u = w.diag
              ? [o.at, o.at + o.w]
              : (across
                  ? [(o.at - a[0]) * d[0], (o.at + o.w - a[0]) * d[0]]
                  : [(o.at - a[1]) * d[1], (o.at + o.w - a[1]) * d[1]]
                ).sort((m, n) => m - n);
            return [o.kind[0], u[0], u[1], o.sill || 0, o.head || 2.1, o.style === "back" ? 1 : 0];
          })
          .filter((o) => o[1] > q.a - 0.05 && o[2] < q.b + 0.05);
        // as one stands before it: from the left end to the right one, on its outer face
        const out = [-d[1] * q.k * (w.t / 2), d[0] * q.k * (w.t / 2)];
        const P = (s) => [a[0] + d[0] * s + out[0], a[1] + d[1] * s + out[1]];
        const flip = q.k < 0;
        const [m, n] = flip ? [q.b, q.a] : [q.a, q.b];
        const f = (o) =>
          flip
            ? [o[0], r2(q.b - o[2]), r2(q.b - o[1]), ...o.slice(3)]
            : [o[0], r2(o[1] - q.a), r2(o[2] - q.a), ...o.slice(3)];
        walls.push([
          ...P(m).map(r2),
          ...P(n).map(r2),
          w.h || h.wall_height,
          w.outside || h.materials.outside,
          holes.map(f),
        ]);
      }
    }
    nevo.push({
      id: b.name.replace("nevo-", ""),
      at: W([0, 0]),
      rot: r2(rot),
      mid: middle(solid.at(-1)).map(r2),
      floor: h.floor_above_ground,
      high: h.wall_height,
      stilts: h.stilts || undefined,
      color: h.materials.outside,
      floors,
      walls,
      roofs: h.roofs.map(({ block, soffit, ...r }) => r),
      extras: h.extras.filter((e) => e.kind !== "decal"),
    });
    continue;
  }
  const { id, pts, level, kit, pads, rooms, yard, nevo: _n, ...rest } = b;
  const L = pts.map(([x, z]) => [r2(x + mv[0]), r2(z + mv[1])]);
  buildings.push({
    id,
    ...rest,
    ...(rest.at && { at: [r2(rest.at[0] + mv[0]), r2(rest.at[1] + mv[1])] }),
    ...(rest.gables && { gables: rest.gables.map((g) => [r2(g[0] + mv[0]), r2(g[1] + mv[1]), ...g.slice(2)]) }),
    shift: mv,
    pts: L,
  });
}

// ---------- everything else ----------
const clear = (p, m = 0) =>
  !solid.some(
    (L) =>
      inside(p, L) ||
      (m &&
        L.some((a, i) => {
          const b = L[(i + 1) % L.length],
            dx = b[0] - a[0],
            dz = b[1] - a[1],
            u = Math.max(0, Math.min(1, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dz) / (dx * dx + dz * dz || 1)));
          return hyp(p[0] - a[0] - dx * u, p[1] - a[1] - dz * u) < m;
        })),
  );
const KIND = {
  pine: "p",
  oak: "o",
  olive: "v",
  eucalyptus: "e",
  cypress: "c",
  shrub: "b",
  jacaranda: "j",
  citrus: "i",
  palm: "d",
};
const SEEN = 150; // metres from a race road beyond which a single tree is left out
const trees = {};
let planted = 0;
for (const [x, z, kind, high] of campus.trees) {
  if (!inside([x, z], EDGE) || near([x, z]).d > SEEN) continue;
  const p = aside([x, z], 8.6);
  if (!clear(p, 0.8)) continue;
  (trees[KIND[kind]] ||= []).push(Math.round(p[0] * 10), Math.round(p[1] * 10), Math.round(high * 10));
  planted++;
}
/** A line cut where it would lie on the road, in short steps so that it bends with what moves aside. */
function strips(pts, step, least, push) {
  const out = [];
  let part = [];
  const end = () => {
    if (part.length > 1) out.push(part);
    part = [];
  };
  for (let i = 0; i < pts.length; i++) {
    const a = pts[i],
      b = pts[i + 1];
    const n = b ? Math.max(1, Math.ceil(hyp(b[0] - a[0], b[1] - a[1]) / step)) : 1;
    for (let k = 0; k < (b ? n : 1); k++) {
      const p = b ? [a[0] + ((b[0] - a[0]) * k) / n, a[1] + ((b[1] - a[1]) * k) / n] : a;
      const q = near(p);
      if (q.d < (push ? 1.7 : least)) {
        end();
        continue;
      }
      const to = aside(p, push ? least : 0);
      if (near(to).d < least - 0.1) {
        end();
        continue;
      }
      part.push(to.map(r1));
    }
  }
  end();
  return out;
}
const walks = [];
for (const w of campus.ways) {
  if (!/footway|path|steps|pedestrian/.test(w.kind) || !w.pts.some((p) => inside(p, EDGE) && near(p).d < SEEN))
    continue;
  const concrete = w.surface === "concrete" || w.kind === "footway";
  for (const L of strips(
    w.pts.filter((p) => inside(p, EDGE)),
    4,
    5.2,
    false,
  ))
    walks.push([concrete ? 1 : 0, w.w, ...L.flat()]);
}
const fences = [];
// Nevo's plank fence stands along the street, right where the ordinary map has the middle of the road: it is set on its southern edge
const PLANKS = 6.9;
const street = (p) => {
  let q = near(p);
  let to = p;
  for (let k = 0; k < 40 && (q.d < PLANKS || q.n[1] < 0); k++) q = near((to = [to[0] + 0.05, to[1] + 0.25]));
  return to.map(r1);
};
for (const f of grounds.fences.filter((o) => o.kind === "picket")) {
  let part = [];
  const end = () => {
    if (part.length > 1) fences.push([f.kind, f.h, ...part.flat()]);
    part = [];
  };
  for (let i = 0; i + 1 < f.pts.length; i++) {
    const [a, b] = [f.pts[i], f.pts[i + 1]];
    const n = Math.ceil(hyp(b[0] - a[0], b[1] - a[1]) / 1.7);
    for (let k = 0; k < n; k++) {
      const p = [a[0] + ((b[0] - a[0]) * k) / n, a[1] + ((b[1] - a[1]) * k) / n];
      if (f.gates.some((g) => hyp(p[0] - g.at[0], p[1] - g.at[1]) < g.w) || p[0] > 301) end();
      else part.push(street(p));
    }
  }
  end();
}
for (const f of grounds.fences)
  if (f.kind !== "picket") for (const L of strips(f.pts, 2.5, 7.6, true)) fences.push([f.kind, f.h, ...L.flat()]);
const poly = (pts) => {
  const [dx, dz] = shiftOf(pts);
  return pts.map(([x, z]) => [r2(x + dx), r2(z + dz)]);
};
const plazas = campus.plazas.map((p) => ({ name: p.name, color: p.color, pts: poly(p.pts) }));
const sheds = marks.sheds.map(([kind, color, pts]) => [kind, color, poly(pts)]);
const sails = marks.sails.map((s) => ({ c: s.c, pts: poly(s.pts) }));
const court = campus.areas.filter((a) => a.kind === "court").map((a) => poly(a.pts));
const spot = (p) => aside(p, 9).map(r2);
const utility = [
  ...grounds.utility,
  ...grounds.containers.map((c) => ({
    kind: "container",
    at: c.at,
    rot: c.rot,
    size: [c.l, 2.44, 2.59],
    color: c.color,
  })),
].map(({ _, ...u }) => ({ ...u, at: spot(u.at) }));
const lamps = campus.lamps
  .filter(([x, z]) => inside([x, z], EDGE) && near([x, z]).d < SEEN)
  .flatMap(([x, z]) => aside([x, z], 7.6).map(r1));

// lawns: one bit for every 2 m, row after row
const g = read("world/campus/lawns.json");
const raw = fs.readFileSync(path.join(FROM, "world/campus/lawns.bin"));
const nx = g.nx >> 1,
  nz = g.nz >> 1,
  bits = Buffer.alloc(Math.ceil((nx * nz) / 8));
for (let j = 0; j < nz; j++)
  for (let i = 0; i < nx; i++) {
    let s = 0;
    for (const [a, b] of [
      [0, 0],
      [1, 0],
      [0, 1],
      [1, 1],
    ])
      s += raw[(j * 2 + b) * g.nx + i * 2 + a];
    if (s > 128 * 4) bits[(j * nx + i) >> 3] |= 1 << ((j * nx + i) & 7);
  }
const own = grounds.lawn.pts.map((p) => aside(p, 8).map(r2));

const out = {
  shift: SHIFT.map(r2),
  edge: EDGE,
  buildings,
  nevo,
  trees,
  walks,
  fences,
  plazas,
  sheds,
  sails,
  covered: marks.covered.map((w) => w.map((p) => aside(p).map(r2))),
  court,
  utility,
  bikes: { at: spot(grounds.bike_shed.at), out: grounds.bike_shed.out, size: grounds.bike_shed.size },
  lamps,
  dome: marks.frame_dome,
  lawn: own,
  lawns: { x: g.x, z: g.z, nx, nz, bits: bits.toString("base64") },
};
const file = path.join(KART, "places/giva.js");
fs.mkdirSync(path.dirname(file), { recursive: true });
fs.writeFileSync(
  file,
  `// Made by games/tools/map/giva.mjs from the haviva-world project. Do not edit. Outlines and roads: map data © OpenStreetMap contributors, ODbL.\nexport default ${JSON.stringify(out)};\n`,
);
pushed = pushed.filter((p) => p[1] > 4.2).map((p) => `${p[0]} ${p[1].toFixed(1)}`);
console.log(
  `${file}: ${Math.round(fs.statSync(file).size / 1024)} KB, ${buildings.length} buildings, ${nevo.length} houses of Nevo, ${planted} trees, ${walks.length} walks, ${fences.length} fences\nmoved more than usual: ${pushed.join(", ")}`,
);
// houses that now stand in each other
for (let i = 0; i < solid.length; i++)
  for (let j = i + 1; j < solid.length; j++)
    if (solid[i].some((p) => inside(p, solid[j])) || solid[j].some((p) => inside(p, solid[i])))
      console.log("overlap:", i, j, middle(solid[i]).map(Math.round), middle(solid[j]).map(Math.round));
