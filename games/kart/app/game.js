// What the whole page shares: the track, the pictures and models, and G, the state of the game.
import { createRenderer, loadPhotos, rgb } from "../engine/gl.js";
import { TRACKS, buildTrack } from "../race/track.js";
import { ROADS } from "../maps/index.js";
import { makeWorlds } from "./worlds.js";
import { CARS, FEEL, DT, SEATS } from "../race/sim.js";
import { free } from "./career.js";
import { buildWorld, buildBits } from "../world/circuit.js";
import { buildCarModel } from "../engine/carkit.js";
import { FLAGS, loadFlags } from "../engine/flags.js";
import megane from "../cars/megane.js";
import mazda2 from "../cars/mazda2.js";
import susita from "../cars/susita.js";
import p2008 from "../cars/p2008.js";
import focus from "../cars/focus.js";
import arkana from "../cars/arkana.js";
import combo from "../cars/combo.js";
import tiggo8 from "../cars/tiggo8.js";
import { tidy } from "../net/mp.js";
import { $, stage, Q, clamp, store, touch, S, LIGHT } from "./page.js";

export const CAM = { dist: 8.2, height: 3.7, ahead: 7, lag: 6.5, fov: 0.98 };
export const F = { ...FEEL, ...(Q.has("tune") ? store.get("feel", {}) : {}) };
export const env = { fog: rgb(0xbcd9ee), fogSun: rgb(0xffdca4), far: 560, half: 8 };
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
  MODELS = { megane, mazda2, p2008, focus, arkana, combo, tiggo8, susita };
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
  // everything on the screen is measured in rem: a larger screen gets a larger picture, a small phone one that can still be read
  const k = Math.min(S.w / 844, S.h / 390);
  const rem = 16 * (k < 1 ? Math.max(0.84, k) : Math.min(2.6, k ** 0.86));
  document.documentElement.style.fontSize = `${rem.toFixed(2)}px`;
  stage.dataset.tight = +(S.w / rem < 47); // the smallest phones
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
  bots: clamp(+store.get("bots", 7) || 0, 0, SEATS - 1),
  ready: false,
  was: new Map(),
  car: free(clamp(store.get("car", 3), 0, CARS.length - 1)) ? clamp(store.get("car", 3), 0, CARS.length - 1) : 3, // prettier-ignore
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
/** The worlds that are ready, and the one that is being built. Nothing is built while somebody drives. */
export const WORLDS = makeWorlds({ R, photos, shared: world.tex, busy: () => G.mode === "race" || G.mode === "fly" });
let wish = 0; // the last one asked for is the one that comes
/** Which roads can be driven in the dark or in the rain by choice; the toy tracks have their own hour, and a roof. */
export const canNight = (id) => id !== "mat1" && !TRACKS[id]?.toy;
/** Make a track the one that is driven; what was built before stands there at once. rush = somebody is waiting for it.
 *  night = the same road in the dark: lamps and headlights are all there is; rain = it is wet, and the tyres hold less (race/sim.js). */
export async function useTrack(id, night = false, rain = false, rush = false) {
  if (!LISTED.some((t) => t.id === id)) id = "mat1";
  night = !!night && canNight(id);
  rain = !!rain && canNight(id);
  const mine = ++wish;
  if (id === trackId && night === dark && rain === wet) return;
  const w = id === "mat1" ? null : await WORLDS.get(id, night, rain, rush);
  if (mine !== wish || (!w && id !== "mat1")) return; // meanwhile another one was chosen
  Object.assign(T, { home: undefined, lamps: undefined }, w ? w.track : buildTrack(TRACKS.mat1));
  const def = T.def;
  land = w?.land || null;
  WORLDS.now = WORLDS.keyOf(id, night, rain);
  if (w) w.desk.use();
  else {
    R.plain();
    world.stand();
  }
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
        : { fog: rgb(0xbcd9ee), fogSun: rgb(0xffdca4) },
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
}
export const flagBy = (id) => FLAGS.find((f) => f.id === id);
