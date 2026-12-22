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
const out = {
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
