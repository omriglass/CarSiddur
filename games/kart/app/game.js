// What the whole page shares: the track, the pictures and models, and G, the state of the game.
import { createRenderer, loadPhotos, rgb } from "../engine/gl.js";
import { TRACKS, buildTrack, roadOf } from "../race/track.js";
import { ROADS } from "../maps/index.js";
import { buildLand } from "../world/land.js";
import { CARS, FEEL, DT } from "../race/sim.js";
import { buildWorld, buildBits } from "../world/circuit.js";
import { buildCarModel } from "../engine/carkit.js";
import { FLAGS, loadFlags } from "../engine/flags.js";
import megane from "../cars/megane.js";
import mazda2 from "../cars/mazda2.js";
import p2008 from "../cars/p2008.js";
import focus from "../cars/focus.js";
import arkana from "../cars/arkana.js";
import combo from "../cars/combo.js";
import tiggo8 from "../cars/tiggo8.js";
import { tidy } from "../net/mp.js";
import { $, stage, Q, clamp, store, touch, S } from "./page.js";

export const CAM = { dist: 8.2, height: 3.7, ahead: 7, lag: 6.5, fov: 0.98 };
export const F = { ...FEEL, ...(Q.has("tune") ? store.get("feel", {}) : {}) };
export const env = { fog: rgb(0xb9b6b0), fogSun: rgb(0xf6d9a2), far: 520, half: 8 };
// T is one object for the whole page: choosing another track fills it with that one (useTrack). "mat1" = laps on the first track; the others are roads that exist.
export const T = buildTrack(TRACKS.mat1),
  LISTED = [
    {
      id: "mat1",
      name: TRACKS.mat1.name,
      laps: TRACKS.mat1.laps,
      length: Math.round(T.len),
      line: TRACKS.mat1.pts.flat(),
    },
    ...ROADS,
  ];
export let trackId = "mat1",
  land = null;
$("msg").className = "small";
$("msg").textContent = "טוען…";
const photos = await loadPhotos().catch(() => null);
export let R;
try {
  R = createRenderer($("gl"), photos);
  $("msg").textContent = "";
} catch (e) {
  $("msg").textContent = photos ? "המכשיר לא תומך בתלת־ממד" : "הטעינה נכשלה. כדאי לרענן";
  throw e;
}
if (Q.has("fx")) R.fx = +Q.get("fx");
export const world = buildWorld(R, T, photos),
  M = buildBits(R),
  MODELS = { megane, mazda2, p2008, focus, arkana, combo, tiggo8 };
export const models = Object.fromEntries(CARS.map((c) => [c.id, buildCarModel(R, MODELS[c.model], c.name)]));
loadFlags(R);
export const skyTex = R.texture(photos.sky, false, true, false),
  limitTex = (() => {
    const c = document.createElement("canvas");
    c.width = c.height = 128;
    const g = c.getContext("2d"),
      d = (q, col) => {
        g.beginPath();
        g.arc(64, 64, q, 0, 7);
        g.fillStyle = col;
        g.fill();
      };
    d(62, "#8d9296");
    d(59, "#c8201a");
    d(45, "#f4f3ee");
    g.fillStyle = "#15171a";
    g.font = "900 46px Arial,sans-serif";
    g.textAlign = "center";
    g.textBaseline = "middle";
    g.fillText("120", 64, 67);
    return R.texture(c, true);
  })();
export function layout() {
  const W = innerWidth,
    H = innerHeight;
  S.turned = touch && H > W;
  S.w = S.turned ? H : W;
  S.h = S.turned ? W : H;
  stage.style.width = S.w + "px";
  stage.style.height = S.h + "px";
  stage.style.transform = S.turned ? `translate(${W}px,0) rotate(90deg)` : "none";
  // notch: top of an upright phone is the left side of the stage
  const sr = S.turned ? "env(safe-area-inset-bottom)" : "env(safe-area-inset-right)",
    sl = S.turned ? "env(safe-area-inset-top)" : "env(safe-area-inset-left)";
  stage.style.setProperty("--sr", `calc(${sr} + 10px)`);
  stage.style.setProperty("--sl", `calc(${sl} + 10px)`);
  R.resize(S.w, S.h, S.q);
}
addEventListener("resize", layout);
layout();
// ---------- race ----------
// solo = against the clock, with the echo of your best run; otherwise eight cars with items and fuel
export const G = {
  tv: null, // the TV that this page is
  shown: {}, // what the display says now
  roomReady: false,
  mode: "menu",
  solo: false,
  level: store.get("level", "mid"),
  track: LISTED.some((t) => t.id === store.get("track", "harish")) ? store.get("track", "harish") : "mat1",
  nick: tidy(store.get("nick", "")),
  bots: clamp(+store.get("bots", 7) || 0, 0, CARS.length - 1),
  ready: false,
  was: new Map(),
  car: clamp(store.get("car", 3), 0, CARS.length - 1),
  race: null,
  me: null,
  prev: [],
  vis: [],
  ghost: null,
  rec: [],
  count: 0,
  acc: 0,
  dt: DT,
  parts: [],
  cam: { a: 0, fov: CAM.fov },
  t: 0,
  auto: Q.has("auto"),
};
/** Make a track the one that is driven. A real road is loaded and its world built, which takes a moment; one at a time is kept. */
let loading = null;
export async function useTrack(id) {
  if (!LISTED.some((t) => t.id === id)) id = "mat1";
  while (loading) await loading;
  if (id === trackId) return;
  let done;
  loading = new Promise((r) => (done = r));
  try {
    const def = id === "mat1" ? TRACKS.mat1 : roadOf((await import(`../maps/${id}.js`)).default);
    await new Promise((r) => setTimeout(r, 30));
    land?.free();
    land = null;
    const laps = { home: undefined };
    Object.assign(T, laps, buildTrack(def));
    if (id !== "mat1") land = buildLand(R, T, photos, world.tex);
    trackId = id;
    env.half = def.half;
    G.onTrack?.(); // the little map measures itself again
  } finally {
    loading = null;
    done();
  }
}
export const flagBy = (id) => FLAGS.find((f) => f.id === id);
