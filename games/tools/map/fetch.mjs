// Downloads for a track round real places, kept in .debug/geo/<id>/ (gitignored) so that a rebuild needs no network.
//  - roads, houses, fields, trees, poles: OpenStreetMap through Overpass (© OpenStreetMap contributors, ODbL: the game must say so)
//  - ground heights: "terrarium" tiles of the AWS open data terrain set (SRTM and others, free with credit)
import fs from "node:fs"; import zlib from "node:zlib"; import path from "node:path"; import { fileURLToPath } from "node:url";
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../../../.debug/geo"), UA = { "User-Agent": "track-builder/1.0" };
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
async function keep(file, get) { if (!fs.existsSync(file)) { fs.mkdirSync(path.dirname(file), { recursive: true }); fs.writeFileSync(file, await get()); } return fs.readFileSync(file); }

/** box = [south, west, north, east] */
export async function osm(id, box) {
  const text = await keep(path.join(ROOT, id, "osm.json"), async () => {
    for (let i = 0; i < 6; i++) { const r = await fetch("https://overpass-api.de/api/interpreter", { method: "POST", headers: UA, body: new URLSearchParams({ data: `[out:json][timeout:150];(nwr(${box.join(",")}););out geom;` }) }), t = await r.text(); if (t.startsWith("{")) return t; console.log("map server busy, trying again"); await wait(15000); }
    throw new Error("the map server did not answer");
  });
  return JSON.parse(text).elements;
}

/** 8-bit RGB(A) PNG without interlacing → { w, h, ch, px } */
function png(b) {
  let o = 8, w, h, ch; const parts = [];
  while (o < b.length) { const n = b.readUInt32BE(o), k = b.toString("latin1", o + 4, o + 8), d = b.subarray(o + 8, o + 8 + n); if (k === "IHDR") { w = d.readUInt32BE(0); h = d.readUInt32BE(4); ch = { 2: 3, 6: 4 }[d[9]]; if (d[8] !== 8 || !ch || d[12]) throw new Error("unexpected png"); } if (k === "IDAT") parts.push(d); o += n + 12; }
  const raw = zlib.inflateSync(Buffer.concat(parts)), L = w * ch, px = Buffer.alloc(L * h);
  for (let y = 0; y < h; y++) { const f = raw[y * (L + 1)]; for (let i = 0; i < L; i++) { const a = i >= ch ? px[y * L + i - ch] : 0, u = y ? px[(y - 1) * L + i] : 0, c = y && i >= ch ? px[(y - 1) * L + i - ch] : 0, p = a + u - c, pa = Math.abs(p - a), pb = Math.abs(p - u), pc = Math.abs(p - c); px[y * L + i] = raw[y * (L + 1) + 1 + i] + [0, a, u, (a + u) >> 1, pa <= pb && pa <= pc ? a : pb <= pc ? u : c][f]; } }
  return { w, h, ch, px };
}
/** Ground height in metres at any place: (lat, lon) → m */
export async function heights(box, z = 14) {
  const n = 2 ** z, X = (lon) => ((lon + 180) / 360) * n, Y = (lat) => ((1 - Math.asinh(Math.tan((lat * Math.PI) / 180)) / Math.PI) / 2) * n, tiles = new Map();
  for (let x = Math.floor(X(box[1])); x <= Math.floor(X(box[3])); x++) for (let y = Math.floor(Y(box[2])); y <= Math.floor(Y(box[0])); y++)
    tiles.set(`${x}/${y}`, png(await keep(path.join(ROOT, "terrain", `${z}-${x}-${y}.png`), async () => Buffer.from(await (await fetch(`https://s3.amazonaws.com/elevation-tiles-prod/terrarium/${z}/${x}/${y}.png`, { headers: UA })).arrayBuffer()))));
  const one = (i, j) => { const t = tiles.get(`${i >> 8}/${j >> 8}`); if (!t) return null; const o = ((j & 255) * 256 + (i & 255)) * t.ch; return t.px[o] * 256 + t.px[o + 1] + t.px[o + 2] / 256 - 32768; };
  return (lat, lon) => { const u = X(lon) * 256 - 0.5, v = Y(lat) * 256 - 0.5, i = Math.floor(u), j = Math.floor(v), a = u - i, b = v - j, q = [one(i, j), one(i + 1, j), one(i, j + 1), one(i + 1, j + 1)]; if (q.includes(null)) throw new Error("outside the height tiles"); return (q[0] * (1 - a) + q[1] * a) * (1 - b) + (q[2] * (1 - a) + q[3] * a) * b; };
}
