// What the whole page shares: the track, the pictures and models, and G, the state of the game.
import { createRenderer, loadPhotos, rgb } from "../engine/gl.js";
import { TRACKS, buildTrack, roadOf } from "../race/track.js";
import { ROADS } from "../maps/index.js";
import { buildLand } from "../world/land.js";
import { buildToy } from "../world/toy.js";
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
import { $, stage, Q, clamp, store, touch, S, LIGHT } from "./page.js";

export const CAM = { dist: 8.2, height: 3.7, ahead: 7, lag: 6.5, fov: 0.98 };
export const F = { ...FEEL, ...(Q.has("tune") ? store.get("feel", {}) : {}) };
export const env = { fog: rgb(0xaeb6bd), fogSun: rgb(0xf0c78c), far: 560, half: 8 };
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
    ...["toy", "night", "campus"].map((id) => ({
      id,
      name: TRACKS[id].name,
      laps: TRACKS[id].laps,
      length: { toy: 2700, night: 2420, campus: 4460 }[id],
      line: TRACKS[id].pts.flat().map(Math.round),
    })),
    ...ROADS,
  ];
export let dark = false; // is the road that stands there a night one?
export let wet = false; // … and does it rain on it?
export let trackId = "mat1",
  land = null;
$("msg").className = "small";
$("msg").textContent = "טוען…";
const photos = await loadPhotos().catch(() => null);
export let R;
try {
  R = createRenderer($("gl"), photos, !LIGHT, LIGHT);
  if (LIGHT) S.q = 0.62;
  $("msg").textContent = "";
} catch (e) {
  $("msg").textContent = photos ? "המכשיר לא תומך בתלת־ממד" : "הטעינה נכשלה. כדאי לרענן";
  throw e;
}
if (Q.has("fx")) R.fx = +Q.get("fx");
export const world = buildWorld(R, T, photos),
  M = buildBits(R),
  MODELS = { megane, mazda2, p2008, focus, arkana, combo, tiggo8 };
world.stand();
export const models = Object.fromEntries(CARS.map((c) => [c.id, buildCarModel(R, MODELS[c.model], c.name)]));
loadFlags(R);
export const skyTex = R.texture(photos.sky, false, true, false);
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
  night: store.get("night", false),
  rain: store.get("rain", false),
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
/** Which roads can be driven in the dark or in the rain by choice; the toy tracks have their own hour, and a roof. */
export const canNight = (id) => id !== "mat1" && !TRACKS[id]?.toy;
/** night = the same road in the dark: lamps and headlights are all there is; rain = it is wet, and the tyres hold less (race/sim.js). */
export async function useTrack(id, night = false, rain = false) {
  if (!LISTED.some((t) => t.id === id)) id = "mat1";
  night = !!night && canNight(id);
  rain = !!rain && canNight(id);
  while (loading) await loading;
  if (id === trackId && night === dark && rain === wet) return;
  let done;
  loading = new Promise((r) => (done = r));
  try {
    let def = TRACKS[id] || roadOf((await import(`../maps/${id}.js`)).default);
    if (night || rain) def = { ...def, night, rain };
    await new Promise((r) => setTimeout(r, 30));
    land?.free();
    land = null;
    Object.assign(T, { home: undefined }, buildTrack(def));
    if (id === "mat1") world.stand();
    else if (def.toy) land = buildToy(R, T, photos, world.tex);
    else land = buildLand(R, T, photos, world.tex);
    trackId = id;
    dark = night;
    wet = rain;
    env.half = def.half;
    env.lanes = def.lanes || 2;
    // the mist takes the colour of the hour
    Object.assign(
      env,
      def.night
        ? { fog: rgb(0x0b101c), fogSun: rgb(0x121a2c) }
        : def.rain
          ? { fog: rgb(0x8b949c), fogSun: rgb(0x8b949c) }
          : { fog: rgb(0xaeb6bd), fogSun: rgb(0xf0c78c) },
    );
    Object.assign(
      env,
      def.toy
        ? { far: 1500, deep: 9000 }
        : {
            far: def.night ? 420 : def.rain ? 330 : def.laps > 1 ? 480 : 560,
            deep: def.land?.style === "hadar" ? 2300 : 1100,
          },
    );
    if (LIGHT) env.far *= def.toy ? 0.7 : def.land?.style === "hadar" ? 0.44 : 0.62; // what is not drawn is in the mist
    G.onTrack?.(); // the little map measures itself again
  } finally {
    loading = null;
    done();
  }
}
export const flagBy = (id) => FLAGS.find((f) => f.id === id);
