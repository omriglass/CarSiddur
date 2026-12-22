// The inside of Nevo → games/kart/places/nevo.js, for the level with toy cars. node games/tools/map/toy.mjs [path of the haviva-world project]
// Whole plans this time: every wall with its openings, the furniture, decks and pergolas, trees, walks, the raised lawn. Real places, nothing moved aside.
// Owner, 2026-12-22: the insides are the real ones.
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const FROM = process.argv[2] || path.join(process.env.HOME, "code/haviva-world");
const KART = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../../kart");
const read = (f) => JSON.parse(fs.readFileSync(path.join(FROM, f), "utf8"));
const layout = read("world/houses/nevo-layout.json");
const grounds = read("world/grounds.json");
const campus = read("world/campus/campus.json");
const BOX = [240, -40, 330, 105]; // what one can see from the track
const within = ([x, z]) => x > BOX[0] && x < BOX[2] && z > BOX[1] && z < BOX[3];
const r2 = (v) => (typeof v === "number" ? Math.round(v * 100) / 100 : v);

const houses = layout.models.map((m) => {
  const h = read(`world/houses/${m.model}.json`);
  return {
    id: m.model.replace("nevo-", ""),
    at: m.at,
    rot: m.rot,
    floor: h.floor_above_ground,
    high: h.wall_height,
    stilts: h.stilts || undefined,
    color: h.materials.outside,
    floors: h.floors.map((f) => ({ rect: f.rect, h: f.h, open: f.ceiling === false || undefined })),
    walls: h.walls.map((w) => ({
      a: w.from,
      b: w.to,
      t: w.t,
      h: w.h,
      diag: w.diag,
      out: w.outside,
      in: w.inside,
      holes: (w.openings || []).map((o) => [
        o.kind[0],
        r2(o.at),
        r2(o.w),
        o.sill || 0,
        o.head || 2.1,
        o.style === "back" ? 1 : 0,
      ]),
    })),
    roofs: h.roofs.map(({ block, soffit, ...r }) => r),
    extras: h.extras.filter((e) => e.kind !== "decal"),
    things: (h.furniture || []).map((f) => [
      f.id || f.k,
      r2(f.at[0]),
      r2(f.at[1]),
      f.f[0],
      f.f[1],
      r2(f.w),
      r2(f.d),
      r2(f.h ?? 0),
      r2((f.z || 0) + (f.on || 0)),
      f.mat || "",
    ]),
  };
});
// ---------- what one sees from the roofs: Ma'anit, the fields, the skyline, out of the map of the track that goes there ----------
const giva = (await import(path.join(KART, "places/giva.js"))).default;
const land = (await import(path.join(KART, "maps/maanit.js"))).default.land;
const here = (x, z) => [-x - giva.shift[0], giva.shift[1] - z];
const inside = ([x, z], L) => {
  let c = false;
  for (let i = 0, j = L.length - 1; i < L.length; j = i++)
    if (L[i][1] > z !== L[j][1] > z && x < ((L[j][0] - L[i][0]) * (z - L[i][1])) / (L[j][1] - L[i][1]) + L[i][0])
      c = !c;
  return c;
};
const pairs = (a, o, k) =>
  Array.from({ length: Math.floor((a.length - o) / 2) }, (_, i) => here(a[o + i * 2] / k, a[o + i * 2 + 1] / k));
const middle = (L) => [0, 1].map((k) => L.reduce((s, p) => s + p[k], 0) / L.length);
const REACH = 750;
const close = ([x, z]) => Math.hypot(x - 288, z - 55) < REACH;
const around = { houses: [], roads: [], x: -480, z: -720, step: 20, nx: 78, nz: 78, cells: "", sky: land.sky };
for (const h of land.houses) {
  const L = pairs(h, 2, 10);
  if (close(middle(L)) && !inside(middle(L), giva.edge))
    around.houses.push([h[0], h[1], ...L.flat().map((v) => Math.round(v * 10))]);
}
for (const w of land.roads) {
  const L = pairs(w, 1, 10);
  if (L.some((p) => close(p) && !inside(p, giva.edge)))
    around.roads.push([w[0], ...L.flat().map((v) => Math.round(v * 10))]);
}
const areas = land.areas.map((a) => [a[0], pairs(a, 1, 1)]);
const LETTER = {
  farm: "f",
  meadow: "m",
  forest: "w",
  orchard: "o",
  town: "t",
  city: "t",
  campus: "m",
  works: "s",
  lawn: "l",
  paved: "s",
  water: "a",
};
for (let j = 0; j < around.nz; j++)
  for (let i = 0; i < around.nx; i++) {
    const p = [around.x + i * around.step, around.z + j * around.step];
    around.cells += LETTER[areas.reduce((k, [kind, L]) => (inside(p, L) ? kind : k), "meadow")];
  }
const out = {
  around,
  houses,
  trees: campus.trees.filter(within).map(([x, z, kind, high]) => [r2(x), r2(z), kind, r2(high)]),
  walks: campus.ways
    .filter((w) => /footway|path/.test(w.kind) && w.pts.some(within))
    .map((w) => [w.surface === "concrete" ? 1 : 0, w.w, ...w.pts.flat().map(r2)]),
  lawn: grounds.lawn.pts,
  rocks: grounds.rocks,
  fences: grounds.fences.filter((f) => f.pts.some(within)).map((f) => [f.kind, f.h, ...f.pts.flat()]),
};
const file = path.join(KART, "places/nevo.js");
fs.writeFileSync(
  file,
  `// Made by games/tools/map/toy.mjs from the haviva-world project. Do not edit.\nexport default ${JSON.stringify(out)};\n`,
);
console.log(
  file,
  Math.round(fs.statSync(file).size / 1024) + " KB",
  houses.length,
  "houses",
  out.trees.length,
  "trees",
);
