import { createRenderer, loadPhotos, rgb, MAT } from "./gl.js";
import { TRACKS, buildTrack, roadOf, angDiff } from "./track.js";
import { ROADS } from "./maps/index.js";
import { buildLand } from "./land.js";
import { drawTractor } from "./tractor.js";
import { CARS, FEEL, DT, hopY } from "./sim.js";
import { RULES, LEVELS, newRace, stepRace, threat, highY, ahead } from "./race.js";
import { INFO, ITEMS, POWERS, SPECIALS } from "./powers.js";
import { makeTraffic } from "./trafficview.js";
import { makeEffects } from "./effects.js";
import { makeIcons } from "./icons.js";
import { makeLab } from "./lab.js";
import { makeFly } from "./fly.js";
import { buildDash } from "./dash.js";
import { makePodium } from "./podium.js";
import { buildWorld, buildBits } from "./meshes.js";
import { buildCarModel, drawCarModel } from "./carkit.js";
import { FLAGS, CHOICE, flagCanvas, loadFlags } from "./flags.js";
import megane from "./cars/megane.js";
import mazda2 from "./cars/mazda2.js";
import p2008 from "./cars/p2008.js";
import focus from "./cars/focus.js";
import arkana from "./cars/arkana.js";
import combo from "./cars/combo.js";
import tiggo8 from "./cars/tiggo8.js";
import { makeCast } from "./cast.js";
import { makeRoom, randomCode, tidy } from "./mp.js";
import { drawQr } from "./qr.js";
import { makeTv } from "./tv.js";
import { callIt, nameOf } from "./director.js";
import { makeFilm } from "./film.js";
import * as A from "./audio.js";

const $ = (id) => document.getElementById(id),
  stage = $("stage"),
  Q = new URLSearchParams(location.search);
const clamp = (v, a, b) => Math.max(a, Math.min(b, v)),
  lerp = (a, b, t) => a + (b - a) * t;
const store = {
  get(k, d) {
    try {
      return JSON.parse(localStorage.getItem("kart." + k)) ?? d;
    } catch {
      return d;
    }
  },
  set(k, v) {
    try {
      localStorage.setItem("kart." + k, JSON.stringify(v));
    } catch {
      /* private mode */
    }
  },
};
const touch = matchMedia("(pointer: coarse)").matches;
const CAM = { dist: 8.2, height: 3.7, ahead: 7, lag: 6.5, fov: 0.98 };
const F = { ...FEEL, ...(Q.has("tune") ? store.get("feel", {}) : {}) };
const env = { fog: rgb(0xb9b6b0), fogSun: rgb(0xf6d9a2), far: 520, half: 8 };

// T is one object for the whole page: choosing another track fills it with that one (useTrack). "mat1" = laps on the first track; the others are roads that exist.
const T = buildTrack(TRACKS.mat1),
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
let trackId = "mat1",
  land = null;
$("msg").className = "small";
$("msg").textContent = "טוען…";
const photos = await loadPhotos().catch(() => null);
let R;
try {
  R = createRenderer($("gl"), photos);
  $("msg").textContent = "";
} catch (e) {
  $("msg").textContent = photos ? "המכשיר לא תומך בתלת־ממד" : "הטעינה נכשלה. כדאי לרענן";
  throw e;
}
if (Q.has("fx")) R.fx = +Q.get("fx");
const world = buildWorld(R, T, photos),
  M = buildBits(R),
  MODELS = { megane, mazda2, p2008, focus, arkana, combo, tiggo8 };
const models = Object.fromEntries(CARS.map((c) => [c.id, buildCarModel(R, MODELS[c.model], c.name)]));
loadFlags(R);
const skyTex = R.texture(photos.sky, false, true, false),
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

// ---------- the stage: always sideways ----------
const S = { w: 0, h: 0, turned: false, q: 1 };
const SKIDS = 900,
  skid = R.dynamic(SKIDS * 6);
let skidAt = 0;
function layout() {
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
const toStage = (e) => (S.turned ? { x: e.clientY, y: innerWidth - e.clientX } : { x: e.clientX, y: e.clientY });

// ---------- input ----------
const inp = { steer: 0, drift: false, brake: false },
  keys = new Set();
let steerId = null,
  steer0 = 0,
  driftIds = new Set(),
  touchSteer = 0;
const RANGE = 58,
  press = { item: false, fuel: false };
let flickY = 0,
  flickT = 0;
stage.addEventListener("pointerdown", (e) => {
  A.unlock();
  if (e.target.closest("#labJump")) {
    driftIds.add(e.pointerId);
    return;
  }
  if (G.mode !== "race" || LAB.on || e.target.closest("button,#tune,#help")) return;
  e.preventDefault();
  const act = e.target.closest("[data-act]");
  if (act) {
    press[act.dataset.act] = true;
    return;
  }
  const p = toStage(e);
  if (p.x < S.w / 2 && steerId === null) {
    steerId = e.pointerId;
    steer0 = p.x;
    flickY = p.y;
    flickT = performance.now();
    touchSteer = 0;
    const pad = $("pad");
    pad.style.display = "block";
    pad.style.left = p.x + "px";
    pad.style.top = p.y + "px";
    knob();
  } else if (p.x >= S.w / 2) driftIds.add(e.pointerId);
});
addEventListener("pointermove", (e) => {
  if (e.pointerId !== steerId) return;
  const { x, y } = toStage(e),
    now = performance.now();
  let d = x - steer0;
  if (Math.abs(d) > RANGE) {
    steer0 = x - Math.sign(d) * RANGE;
    d = Math.sign(d) * RANGE;
  } // the centre follows the thumb
  if (now - flickT > 140 || y > flickY) {
    flickY = y;
    flickT = now;
  } else if (flickY - y > 34) {
    press.fuel = true;
    flickY = -1e9;
  } // a quick flick up burns fuel
  const u = d / RANGE;
  touchSteer = Math.sign(u) * Math.pow(Math.abs(u), 1.25);
  knob();
});
const up = (e) => {
  driftIds.delete(e.pointerId);
  if (e.pointerId === steerId) {
    steerId = null;
    touchSteer = 0;
    $("pad").style.display = "none";
  }
};
addEventListener("pointerup", up);
addEventListener("pointercancel", up);
addEventListener("contextmenu", (e) => e.preventDefault());
addEventListener("blur", () => {
  keys.clear();
  driftIds.clear();
  steerId = null;
  touchSteer = 0;
  $("pad").style.display = "none";
});
const knob = () => {
  $("knob").style.transform = `translateX(${touchSteer * 50}px)`;
};
addEventListener("keydown", (e) => {
  if (/^Arrow|^Space$/.test(e.code)) e.preventDefault();
  if (e.repeat) return;
  A.unlock();
  keys.add(e.code);
  if (e.code === "Escape" && $("help").classList.contains("open")) {
    help(false);
    return;
  }
  if (G.mode === "menu" && /^Arrow(Left|Right)$/.test(e.code)) pick(e.code === "ArrowLeft" ? 1 : -1);
  if (LAB.on) return;
  if (e.code === "Enter") {
    if (G.mode === "menu" || G.mode === "podium") go();
    else if (G.mode === "end") start(true);
  }
  if (e.code === "Escape" && G.mode !== "menu") menu();
  if (e.code === "Space" && G.mode === "fly") $("flyGo").click();
  if (e.code === "KeyX" || e.code === "Enter") press.item = true;
  if (e.code === "ArrowUp" || e.code === "KeyW") press.fuel = true;
});
addEventListener("keyup", (e) => keys.delete(e.code));
function readInput() {
  const l = keys.has("ArrowLeft") || keys.has("KeyA"),
    r = keys.has("ArrowRight") || keys.has("KeyD");
  inp.steer = l || r ? (r ? 1 : 0) - (l ? 1 : 0) : touchSteer;
  inp.drift = driftIds.size > 0 || keys.has("Space") || keys.has("ShiftLeft") || keys.has("ShiftRight");
  inp.brake = keys.has("ArrowDown") || keys.has("KeyS");
  inp.item = press.item;
  inp.fuel = press.fuel;
  return inp;
}

const FLY = makeFly({ T, R, $, keys, toStage, S });
let shown = {}; // what the display says now
// ---------- race ----------
// solo = against the clock, with the echo of your best run; otherwise eight cars with items and fuel
const G = {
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
let TV = null; // the TV that this page is
const ROOM = makeRoom({
    G,
    CARS,
    F,
    hooks: {
      // friends with phones, and the screens that watch
      changed: (tv) => {
        roomUi();
        if (tv) CAST.hello();
        else if (G.mode === "menu") CAST.menu();
      },
      move: (i) => {
        pick(i - G.car);
        say("הרכב הזה כבר נלקח", 1500, true);
      },
      boss: () => CAST.hello(),
      eyes: (m) => FILM.hear(m, CAST.on),
      begin: (m, slot) => start(false, m, slot),
      end: (list) => podium(list),
    },
  }),
  CAST = makeCast({ G, ROOM, film: () => FILM.size });
/** Make a track the one that is driven. A real road is loaded and its world built, which takes a moment; one at a time is kept. */
let loading = null;
async function useTrack(id) {
  if (!LISTED.some((t) => t.id === id)) id = "mat1";
  while (loading) await loading;
  if (id === trackId) return;
  let done;
  loading = new Promise((r) => (done = r));
  try {
    const def = id === "mat1" ? TRACKS.mat1 : roadOf((await import(`./maps/${id}.js`)).default);
    await new Promise((r) => setTimeout(r, 30));
    land?.free();
    land = null;
    const laps = { home: undefined };
    Object.assign(T, laps, buildTrack(def));
    if (id !== "mat1") land = buildLand(R, T, photos, world.tex);
    trackId = id;
    env.half = def.half;
    mapFrame();
  } finally {
    loading = null;
    done();
  }
}
const REC = 6; // a sample of the run every 6 steps = 10 a second
const bestKey = () => `best.${trackId}`;
const fmt = (t) => `${Math.floor(t / 60)}:${(t % 60).toFixed(2).padStart(5, "0")}`;
/** The first echo, until there is a best run of your own: a decent computer driver does it in advance. */
function botGhost() {
  const q = newRace(T, { grid: [3], solo: true, level: "mid" }),
    c = q.cars[0],
    pts = [];
  let n = 0;
  while (!c.done && c.t < 300) {
    if (n++ % REC === 0) pts.push(pt(c));
    stepRace(q, {});
  }
  pts.push(pt(c));
  return { car: 3, time: c.t, pts, bot: true };
}
const pt = (c) => [+c.x.toFixed(2), +c.z.toFixed(2), +c.th.toFixed(3), +c.prog.toFixed(1)];
function setMode(m) {
  G.mode = m;
  if (m !== "fly") FLY.stop();
  stage.className =
    (m === "fly"
      ? "fly"
      : m === "race"
        ? "race"
        : m === "end"
          ? "race end"
          : m === "podium"
            ? "race end podium"
            : "menu") + (G.solo ? " solo" : "");
  if (m !== "race") {
    shown = {};
    if (m !== "end") for (const id of ["mud", "haze", "flash"]) $(id).style.opacity = 0;
    A.motor(0, false);
    $("pad").style.display = "none";
    steerId = null;
    touchSteer = 0;
    driftIds.clear();
  }
}
/** m = a race with friends: the same cars, places and chance on every phone */
function start(solo = false, m = null, slot = 0) {
  const want = m ? m.track || "mat1" : G.track;
  if (want !== trackId && !LAB.on) {
    say("טוען את המסלול…", 1e5, true);
    return void useTrack(want)
      .catch(() => say("המסלול לא נטען. כדאי לרענן", 4000, true))
      .then(() => {
        if (want === trackId && (!m || (ROOM.race && !ROOM.race.out))) {
          say("", 0);
          start(solo, m, slot);
          ROOM.begun();
        }
      });
  }
  for (const id of ["room", "cast", "tracks", "help"]) $(id).classList.remove("open");
  G.solo = solo;
  G.net = !!m;
  G.race = m
    ? Object.assign(
        newRace(T, {
          me: m.grid[slot],
          grid: m.grid,
          people: m.grid.filter((k, i) => m.owner[i]),
          seed: m.seed,
          level: m.level,
        }),
        { seed: m.seed },
      )
    : newRace(
        T,
        solo
          ? { me: G.car, grid: [G.car], solo: true }
          : { me: G.car, seed: Date.now() % 1e9, level: G.level, bots: Math.max(1, G.bots) },
      );
  G.race.auto = G.auto;
  G.me = G.race.cars[G.race.me];
  G.race.cars.forEach((c, i) => (c.flag = m ? flagBy(m.flags[i]) : c === G.me ? G.flag : flagBy(c.spec.flag)));
  G.race.cars.forEach((c, i) => (c.nick = m ? tidy(m.names[i]) : c === G.me ? G.nick : ""));
  G.ghost = solo ? store.get(bestKey(), null) || botGhost() : null;
  G.vis = G.race.cars.map(() => ({ spin: 0 }));
  G.prev = G.race.cars.map((c) => ({ ...c }));
  G.rec = [];
  G.n = 0;
  G.count = 3.2;
  G.lastCount = 4;
  G.acc = 0;
  G.parts = [];
  G.gapT = 0;
  G.smoke = 0;
  G.flash = 0;
  G.shake = 0;
  G.ended = false;
  press.item = press.fuel = false;
  G.cam.a = G.me.th;
  G.was.clear();
  skid.count = 0;
  skidAt = 0;
  G.warn = null;
  $("feed").textContent = "";
  buildGauge(G.me.spec.fuel);
  setMode("race");
  if (!solo) readySplats();
  CAST.race();
  $("gap").textContent = !solo
    ? ""
    : G.ghost.bot
      ? T.open
        ? "הבבואה: נסיעת היכרות"
        : "הבבואה: סיבוב היכרות"
      : "הבבואה: השיא שלך";
  $("gap").className = "tag hud";
  say("", 0);
  shown = {};
  hud();
}
function finish() {
  const c = G.me;
  G.ended = true;
  if (G.solo) {
    const old = store.get(bestKey(), null),
      best = !old || c.t < old.time,
      d = G.ghost.time - c.t;
    G.rec.push(pt(c));
    if (best && !G.auto) store.set(bestKey(), { car: G.car, time: c.t, pts: G.rec });
    $("eT").textContent = best ? "שיא חדש!" : d > 0 ? "ניצחון על הבבואה" : "הבבואה ניצחה";
    $("eP").innerHTML =
      `זמן: <bdi dir="ltr">${fmt(c.t)}</bdi> ${T.open ? "" : ` · ההקפה הכי טובה: <bdi dir="ltr">${fmt(Math.min(...c.laps))}</bdi>`}<br>${d > 0 ? "לפני" : "אחרי"} הבבואה ב־<bdi dir="ltr">${Math.abs(d).toFixed(2)}</bdi> שניות`;
  } else {
    const k = G.race.done.indexOf(G.race.me) + 1;
    $("eT").textContent = k === 1 ? "מקום ראשון!" : `מקום ${k}`;
  }
  setTimeout(
    () => {
      if (G.mode === "race" && G.me === c) {
        if (G.solo) setMode("end");
        else if (G.net) say("מחכים שכולם יסיימו", 1e6, true);
        else podium();
      }
    },
    T.open && !G.solo ? 6500 : 1500,
  ); // a real road ends somewhere worth a look
}
/** The others drive home without pictures, so that the table is complete; then the first three go up. */
function podium(list) {
  const R0 = G.race,
    me = G.me;
  if (list) {
    if (!list.length || !R0) return menu();
    for (const [i, t] of list) R0.cars[i].doneAt = t ?? undefined;
    const k = list.findIndex(([i]) => i === R0.me);
    $("eT").textContent = k === 0 ? "מקום ראשון!" : `מקום ${k + 1}`;
  } else for (let n = 0; n < 60 * 40 && R0.done.length < R0.cars.length; n++) stepRace(R0, {}, F);
  const L = list
    ? list.map(([i]) => R0.cars[i])
    : R0.cars.slice().sort((a, b) => (a.doneAt ?? 1e9) - (b.doneAt ?? 1e9) || b.prog - a.prog);
  $("eP").innerHTML =
    `<span class="table">${L.map((q, i) => `<span class="${q === me ? "me" : ""}"><b>${i + 1}</b><em>${nameOf(q)}</em><bdi dir="ltr">${q.doneAt ? fmt(q.doneAt) : ""}</bdi></span>`).join("")}</span>`;
  POD.start(L.slice(0, 3).map((q) => ({ spec: q.spec, flag: q.flag, nick: q.nick })));
  CAST.podium(POD.list);
  say("", 0);
  setMode("podium");
  roomUi();
}
function drawPodium(dt, aside) {
  for (const n of POD.draw(dt)) {
    A.sfx.land();
    if (n === 0) A.sfx.fanfare();
  }
  R.end();
  if (aside) return;
  TAGS.forEach((el, n) => {
    const at = POD.pos[n],
      q = POD.list[n];
    el.style.display = at ? "block" : "none";
    if (!at) return;
    el.className = q.spec === G.me.spec ? "mine" : "hurt";
    el.textContent = nameOf(q);
    el.style.opacity = 1;
    el.style.transform = `translate(${(at[0] * S.w).toFixed(1)}px,${(at[1] * S.h).toFixed(1)}px) translate(-50%,-100%)`;
  });
}
function say(t, ms = 900, small = false) {
  $("msg").textContent = t;
  $("msg").className = small ? "small" : "";
  clearTimeout(say.t);
  say.t = setTimeout(() => ($("msg").textContent = ""), ms);
}
// what is written when something happens to you, and when something of yours happens to another car
const WHY = {
  hole: "נפלת לבור!",
  tractor: "נתקעת בפקק!",
  train: "הרכבת העיפה אותך!",
  rocket: "רקטה פגעה בך!",
  quake: "גל ההדף העיף אותך!",
  stomp: "נחתו עליך!",
  back: "חטפת בחזרה!",
  traffic: "תנועה רגילה לא זזה הצידה!",
  works: "עבודות בכביש!",
};
const MINE = {
  mud: (n) => `בוץ על ${n}!`,
  hole: (n) => `${n} בבור שלך!`,
  tractor: (n) => `${n} בפקק שלך!`,
  train: (n) => `הרכבת פגעה: ${n}!`,
  rocket: (n) => `הרקטה פגעה: ${n}!`,
  quake: (n) => `${n} באוויר!`,
  stomp: (n) => `נחתת על ${n}!`,
  swarm: (n) => `ברונו קטן תפס את ${n}!`,
  eaten: (n) => `${n} יצא מתא המטען!`,
  back: (n) => `חזר אל ${n}!`,
  flash: (n) => `${n} בצילום!`,
  swap: (n) => `התחלפת עם ${n}`,
};
const TAG = {
  mud: "בוץ",
  hole: "בור",
  tractor: "פקק",
  train: "רכבת",
  rocket: "פגיעה",
  quake: "הדף",
  stomp: "נחיתה",
  swarm: "נתפס",
  eaten: "נשאב",
  back: "בומרנג",
  flash: "צולם",
  swap: "החלפה",
};
/** A line at the top about something you did to somebody. */
function feed(t, good = true) {
  const d = document.createElement("div");
  d.textContent = t;
  d.className = good ? "" : "bad";
  $("feed").prepend(d);
  while ($("feed").children.length > 3) $("feed").lastChild.remove();
  setTimeout(() => d.remove(), 3200);
}
const tagOn = (i, text, good) => {
  G.vis[i].tag = { text, t: 2.4, good };
};

/** What is remembered of the last moment, before the next one comes. */
function before(R0, dt) {
  R0.cars.forEach((c, i) => {
    G.prev[i] = { ...c, cars: c.cars && c.cars.map((w) => ({ ...w })), err: c.err && { ...c.err } };
    const v = G.vis[i];
    const busy =
      R0.marks.some((m) => m.by === i && (m.x === undefined || m.t > RULES.barrage.first - 0.35)) ||
      R0.cars.some((o) => o.inside && o.inside.by === i);
    v.door = clamp((v.door || 0) + (busy ? dt / 0.4 : -dt / 0.5), 0, 1);
    if (v.glide && (v.glide.t += dt) >= GLIDE) v.glide = null;
    v.deckT = c.skyway > 0 || c.alt > 0.4 ? (v.deckT || 0) + (c.skyway > 0 ? dt : 0) : 0;
    v.deck = v.deckT > dt * 2 ? lerp(v.deck, c.d, 0.05) : c.d;
    if (c.slowmo > 0) {
      if (TV || G.n % 4 === 0) (v.trail ||= []).push({ x: c.x, y: highY(c, F), z: c.z, yaw: c.th - c.drift * 0.28 });
      if (v.trail?.length > 9) v.trail.shift();
    } else v.trail = null;
  });
  G.was.clear();
  for (const h of [...R0.shots, ...R0.hazards, ...R0.minis]) G.was.set(h.id, { x: h.x, z: h.z, y: h.y, th: h.th });
}
function step() {
  const R0 = G.race;
  if (G.net) ROOM.before();
  before(R0, DT);
  if (!G.me.done && G.n++ % REC === 0 && G.solo) G.rec.push(pt(G.me));
  const ev = stepRace(R0, readInput(), F);
  press.item = press.fuel = false;
  react(ev);
  ev.forEach(FILM.event);
  after();
  CAST.step(ev);
  if (G.net) ROOM.after(ev);
}
/** Sparks, sounds and words for what has just happened. On a TV nobody in the race is "me". */
function react(ev) {
  const R0 = G.race,
    me = TV ? -1 : R0.me;
  for (const e of ev) {
    const c = R0.cars[e.c],
      mine = e.c === me,
      from = e.by >= 0 && e.by !== e.c ? R0.cars[e.by] : null,
      name = nameOf(c),
      kind = e.e === "hit" ? e.why : e.e;
    if (e.e.startsWith("boost") || e.e === "nitro")
      for (let i = 0; i < 8; i++) puff(c, 0.8, [1, 0.6, 0.24], 0.35, false, true);
    if (e.e === "wrong") for (let i = 0; i < 8; i++) puff(c, 1.3, [0.2, 0.2, 0.2], 0.9);
    if (e.e === "box") burst(e.x, 0.9, e.z, e.gold ? 40 : 9, e.gold ? [1, 0.8, 0.3] : [0.55, 0.4, 0.24], e.gold);
    if (e.e === "knock" && e.x !== undefined) burst(e.x, 0.6, e.z, Math.min(40, 8 + e.f * 2), [1, 0.75, 0.35], true);
    if (e.e === "bump")
      burst(
        c.x + Math.cos(c.th) * Math.sign(-c.d) * 0.9,
        0.6,
        c.z - Math.sin(c.th) * Math.sign(-c.d) * 0.9,
        34,
        [1, 0.75, 0.35],
        true,
      );
    if (e.e === "boom") {
      burst(
        e.x,
        1,
        e.z,
        e.kind === "rocket" ? 44 : 22,
        e.kind === "rocket" ? [1, 0.6, 0.2] : [0.27, 0.18, 0.1],
        e.kind === "rocket",
      );
      if (e.kind === "rocket")
        for (let i = 0; i < 9; i++)
          G.parts.push({
            x: e.x,
            y: 1,
            z: e.z,
            vx: (Math.random() - 0.5) * 6,
            vy: 1 + Math.random() * 4,
            vz: (Math.random() - 0.5) * 6,
            t: 1,
            life: 1,
            s: 1.9,
            tint: [0.16, 0.15, 0.15],
          });
    }
    if (e.e === "perfect") burst(c.x, 1, c.z, 44, [0.6, 0.9, 1], true);
    if (e.e === "use" && e.item === "slowmo")
      feed(e.c === me ? "כולם בהילוך איטי!" : `${name} האט/ה את הזמן`, e.c === me);
    if (e.e === "warp" || e.e === "eaten") {
      const gold = e.e === "warp" ? [1, 0.6, 0.2] : [0.65, 0.35, 1];
      G.prev[e.c] = { ...c };
      burst(e.from.x, 1.2, e.from.z, 46, gold, true);
      if (!c.inside) burst(c.x, 1.2, c.z, 46, gold, true);
      if (mine) {
        G.cam.a = c.th;
        G.flash = 0.5;
      }
    }
    if (e.e === "land") {
      burst(e.x, 0.3, e.z, 60, [0.5, 1, 0.35], true);
      burst(e.x, 0.3, e.z, 30, [0.3, 0.28, 0.25]);
      const q = Math.hypot(e.x - G.me.x, e.z - G.me.z);
      if (q < 70) G.shake = Math.max(G.shake, 0.7 * (1 - q / 80));
    }
    if (e.e === "down") burst(e.x, 0.3, e.z, 30, [0.75, 0.5, 1], true);
    if (e.e === "shaken") burst(c.x, 1, c.z, 14, [1, 0.95, 0.8], true);
    if (e.e === "out") burst(e.x, 0.5, e.z, 34, [0.65, 0.35, 1], true);
    if (e.e === "swap") {
      G.vis[e.c].glide = glide(G.prev[e.c], c, e.by === e.c ? 1 : -1);
      G.prev[e.c] = { ...c };
      burst(c.x, 1, c.z, 40, [0.55, 0.85, 1], true);
    }
    // who was hurt, by whom: over the car itself, and in words when it is yours
    if (kind in TAG && !(e.e === "swap" && e.by === e.c)) tagOn(e.c, TAG[kind], e.by === me);
    if (e.by === me && !mine) {
      if (kind in MINE) feed(MINE[kind](name));
      else if (e.e === "dodge") feed(`בקפיצה מעל: ${name}`, false);
      else if (e.e === "saved" || e.e === "perfect")
        feed(e.back ? `${name} החזיר/ה לך את זה!` : `נעצר במגן: ${name}`, false);
      if (kind in MINE) A.sfx.score();
    }
    if (e.e === "sling") for (let i = 0; i < 10; i++) puff(c, 1.1, [0.75, 0.9, 1], 0.4, false, true);
    if (e.e === "close" && mine) say("שנייה משם!", 600, true);
    if (mine && from && kind in TAG) feed(`${TAG[kind]} מאת ${nameOf(from)}`, false);
    if ((TV || FILM.on) && from && kind in TAG) (TV ? feed : FILM.feed)(`${name}: ${TAG[kind]} מאת ${nameOf(from)}`);
    if (TV && e.c === TV.focus()) A.sfx[e.e]?.(e);
    if (!mine) continue;
    A.sfx[e.e]?.(e);
    if (e.e === "lap") say(c.lap === T.laps ? "הקפה אחרונה!" : `הקפה ${c.lap}`, 1200, true);
    if (e.e === "finish") {
      say("סיום!", 1300);
      if (T.open) stage.classList.add("home");
      finish();
    }
    if (e.e === "bump" || (e.e === "knock" && e.f > 6)) {
      G.shake = 0.2;
      navigator.vibrate?.(20);
    }
    if (e.e === "hit") {
      G.shake = 0.45;
      navigator.vibrate?.(60);
      say(WHY[e.why], 1100, true);
    }
    if (e.e === "saved") say("המגן עצר את זה", 1000, true);
    if (e.e === "perfect") say("תזמון מושלם! חזר לשולח", 1200, true);
    if (e.e === "dodge") say("התחמקות יפה!", 800, true);
    if (e.e === "flash") {
      G.flash = 1;
      say(`צולמת! ${Math.round(e.v * 3.6)} קמ״ש`, 1200, true);
    }
    if (e.e === "use" && e.item in POWERS) {
      say(POWERS[e.item], 900, true);
      A.sfx.power?.();
    }
    if (e.e === "swarm") say("ברונו קטן נתלה עליך: שתי קפיצות!", 1600, true);
    if (e.e === "slowed") say("הילוך איטי…", 1300, true);
    if (e.e === "eaten") say(e.home ? "יצאת מתא המטען של ריטה!" : "נשאבת!", 1400, true);
    if (e.e === "warp") say("קיצור דרך!", 900, true);
    if (e.e === "shaken") say("השתחררת!", 700, true);
    if (e.e === "wrong")
      say(c.spec.fuel === "diesel" ? "זה בנזין! הרכב על סולר" : "זה סולר! הרכב על בנזין", 1300, true);
    if (e.e === "smoke") say(e.level === 2 ? "נגמרה האוריאה" : "האוריאה עומדת להיגמר", 1300, true);
    if (e.e === "mud") splat();
    if (e.e === "swap") {
      if (e.by !== me) say("החליפו איתך!", 1000, true);
    }
  }
}
/** Smoke, dust and tyre marks of every moment. */
function after() {
  const R0 = G.race,
    me = R0.me;
  if (!TV) {
    const th = G.me.done ? null : threat(R0, me);
    if (th && (!G.warn || G.warn.kind !== th.kind)) {
      if (th.kind === "traffic") A.sfx.horn();
      else A.sfx.warn();
    }
    G.warn = th;
  }
  R0.cars.forEach((c, i) => {
    const n = G.n + i,
      slide = c.drift || (c.hit > 0 && c.v > 6);
    if (c.drift && n % 2 === 0) puff(c, 0.75, [0.72, 0.7, 0.67], 0.7);
    if (c.level && n % 2 === 0) puff(c, 0.13, c.level === 2 ? [1, 0.3, 0.5] : [1, 0.66, 0.2], 0.3, false, true);
    else if ((c.rug || T.at(c.s).dirt) && c.v > 8 && n % 3 === 0) puff(c, 1.1, [0.6, 0.5, 0.37], 0.8);
    if (c.smoke && n % (c.smoke === 2 ? 4 : 12) === 0)
      puff(c, c.smoke === 2 ? 2.4 : 1.1, [0.13, 0.13, 0.14], c.smoke === 2 ? 1.7 : 0.9, true);
    marks(c, i, slide && !c.rug && !T.at(c.s).dirt && highY(c, F) <= 0);
  });
  for (const h of R0.shots)
    if (G.n % 3 === 0 && h.life < RULES.mudLife - 0.25)
      G.parts.push({
        x: h.x,
        y: h.y,
        z: h.z,
        vx: Math.sin(h.th) * h.v * 0.7,
        vy: 0.5,
        vz: Math.cos(h.th) * h.v * 0.7,
        t: 0.35,
        life: 0.35,
        s: 0.2,
        tint: [0.3, 0.2, 0.12],
        fall: 16,
      }); // drops fly on with the ball, so that your own car never drives through them
}
/** A car swap is drawn as a dash along the road, each car on its own side, although the rules move both at once. */
const GLIDE = 0.5;
function glide(a, c, side) {
  const ds = ahead(T, c.s, a.s),
    dd = a.d - c.d;
  return {
    t: 0,
    at(o) {
      const u = clamp((this.t + (o === this.now ? G.acc : 0)) / GLIDE, 0, 1);
      return u * u * (3 - 2 * u);
    },
    point: (o, e) =>
      T.on(o.s + ds * (1 - e), clamp(o.d + dd * (1 - e) + side * 2.1 * Math.sin(e * Math.PI), -T.def.half, T.def.half)),
  };
}
function dash(o, v) {
  const q = v.glide;
  if (!q) return o;
  q.now = o;
  const e = q.at(o),
    p = q.point(o, e),
    turn = angDiff(p.th, T.on(o.s).th);
  return Object.assign(o, { x: p.x, z: p.z, th: o.th + turn, mv: o.mv + turn });
}
/** Black tyre marks where a car slides, kept in a ring of the last SKIDS pieces. */
function marks(c, i, on) {
  const v = G.vis[i];
  if (!on || Math.abs(c.x - G.me.x) + Math.abs(c.z - G.me.z) > 180) {
    v.mark = null;
    return;
  }
  if (G.n % 2) return;
  const L = c.spec.size[0] * 0.31,
    w = c.spec.size[1] * 0.4,
    yaw = c.th - c.drift * 0.28,
    s = Math.sin(yaw),
    k = Math.cos(yaw),
    now = [-1, 1].map((e) => [c.x - s * L + k * e * w, c.z - k * L - s * e * w]);
  if (v.mark) {
    const V = [],
      vx = Math.sin(c.mv),
      vz = Math.cos(c.mv),
      q = (p, e) => ({
        p: [p[0] + vz * e * 0.11, 0.032, p[1] - vx * e * 0.11],
        n: [0, 1, 0],
        c: [1, 1, 1],
        u: [0.5, 0.5],
      });
    now.forEach((p, n) => {
      const o = v.mark[n];
      V.push(q(o, -1), q(p, -1), q(p, 1), q(o, -1), q(p, 1), q(o, 1));
    });
    R.write(skid, skidAt * 6, V);
    skidAt = (skidAt + 2) % SKIDS;
    skid.count = Math.max(skid.count, Math.min(SKIDS, skidAt || SKIDS) * 6);
  }
  v.mark = now;
}
/** Sparks (glow) or splinters flying from one point. */
function burst(x, y, z, n, tint, glow = false) {
  if (Math.abs(x - G.me.x) + Math.abs(z - G.me.z) > 200) return;
  for (let i = 0; i < n; i++) {
    const a = Math.random() * 6.283,
      v = 2 + Math.random() * 7;
    G.parts.push({
      x,
      y,
      z,
      vx: Math.cos(a) * v,
      vy: 1 + Math.random() * 6,
      vz: Math.sin(a) * v,
      t: 0.35 + Math.random() * 0.5,
      life: 0.85,
      s: glow ? 0.055 : 0.3,
      tint,
      glow,
      fall: 15,
      roll: glow ? Math.random() * 2 - 1 : 0,
    });
  }
}
/** Smoke, dust and sparks behind a car. tall = rises high, so that others see it from afar. */
function puff(c, s, tint, life = 0.45, tall = false, glow = false) {
  if (Math.abs(c.x - G.me.x) + Math.abs(c.z - G.me.z) > 260) return;
  const side = Math.random() < 0.5 ? -1 : 1,
    th = c.th,
    back = c.y ? 0 : (c.spec.size[0] / 2) * 0.95;
  G.parts.push({
    x: c.x - Math.sin(th) * back - Math.cos(th) * side * 0.6,
    z: c.z - Math.cos(th) * back + Math.sin(th) * side * 0.6,
    y: c.y || 0.35,
    vx: (Math.random() - 0.5) * 2.5,
    vy: tall ? 2.5 + Math.random() * 2 : 0.6 + Math.random() * 1.4,
    vz: (Math.random() - 0.5) * 2.5,
    t: life,
    life,
    s,
    tint,
    glow,
  });
  while (G.parts.length > 230) G.parts.shift();
}
function ghostAt(t) {
  const p = G.ghost.pts,
    u = clamp(t / (REC * DT), 0, p.length - 1),
    i = Math.min(p.length - 2, Math.floor(u)),
    a = p[i],
    b = p[i + 1],
    f = u - i;
  return {
    x: lerp(a[0], b[0], f),
    z: lerp(a[1], b[1], f),
    th: a[2] + angDiff(b[2], a[2]) * f,
    prog: lerp(a[3], b[3], f),
  };
}
function ghostTimeAt(prog) {
  const p = G.ghost.pts;
  let a = 0,
    b = p.length - 1;
  while (a < b) {
    const m = (a + b) >> 1;
    if (p[m][3] < prog) a = m + 1;
    else b = m;
  }
  const q = p[Math.max(0, a - 1)],
    r = p[a];
  return (Math.max(0, a - 1) + (r[3] > q[3] ? clamp((prog - q[3]) / (r[3] - q[3]), 0, 1) : 0)) * REC * DT;
}
/** Mud on the windscreen: thick blots that run down and thin out, painted once per hit, fading as it ends. */
let splats = [];
/** Painting the mud takes a moment, so two windscreens are painted before the race and only copied when it hits. */
function readySplats() {
  const H = Math.round((960 * S.h) / S.w);
  if (splats[0]?.height !== H) splats = [paintSplat(H), paintSplat(H)];
}
function splat() {
  readySplats();
  const c = $("mud"),
    g = c.getContext("2d"),
    q = splats[G.n % 2];
  c.width = 640;
  c.height = Math.round((q.height * 2) / 3);
  if (Math.random() < 0.5) {
    g.translate(640, 0);
    g.scale(-1, 1);
  }
  g.drawImage(q, 0, 0, 640, c.height);
  g.setTransform(1, 0, 0, 1, 0, 0);
  G.wipe = null;
}
function paintSplat(H) {
  const c = document.createElement("canvas"),
    g = c.getContext("2d"),
    rn = Math.random,
    n = 18,
    blots = [];
  c.width = 960;
  c.height = H;
  for (let i = 0; i < n; i++) {
    const x = 90 + (i % 5) * 195 + (Math.floor(i / 5) % 2) * 95 + (rn() - 0.5) * 150,
      y = H * (0.1 + Math.floor(i / 5) * 0.27) + (rn() - 0.5) * 90,
      r = 19 + rn() * 42;
    blots.push([x, y, r]);
    for (let k = 0; k < 16; k++) {
      const a = rn() * 6.283,
        q = r * (0.75 + rn() * 0.6);
      blots.push([x + Math.cos(a) * q * 1.2, y + Math.sin(a) * q, r * (0.12 + rn() * 0.3)]);
    }
    for (let k = 0; k < 16; k++) {
      const a = rn() * 6.283,
        q = r * (1.3 + rn() * rn() * 2.6);
      blots.push([x + Math.cos(a) * q * 1.2, y + Math.sin(a) * q, 1.5 + rn() * rn() * 9]);
    }
    if (rn() < 0.75) {
      const w = 4 + rn() * 6,
        dx = (rn() - 0.5) * r,
        l = r * (1.2 + rn() * 1.8);
      for (let q = 0; q < l; q += 2)
        blots.push([x + dx + Math.sin(q * 0.05) * 2, y + q + r * 0.3, w * (1 - (q / l) * 0.55)]);
      blots.push([x + dx, y + l + r * 0.3, w * 1.1]);
    }
  }
  const pass = (dx, dy, dr, col) => {
    g.fillStyle = col;
    g.beginPath();
    for (const [x, y, r] of blots) {
      const q = r + dr;
      if (q <= 0) continue;
      g.moveTo(x + dx + q, y + dy);
      g.arc(x + dx, y + dy, q, 0, 6.2832);
    }
    g.fill();
  };
  g.filter = "blur(5px)";
  pass(3, 6, 0, "rgba(0,0,0,.5)");
  g.filter = "none";
  pass(0, 0, 0, "#2e2013");
  g.filter = "blur(3px)";
  g.save();
  g.globalCompositeOperation = "source-atop";
  pass(-1, -2, -4, "#4d3722");
  pass(-2, -4, -11, "#644a2e");
  pass(-4, -6, -22, "#75593a");
  g.filter = "none";
  for (let i = 0; i < 2600; i++) {
    g.fillStyle = rn() < 0.6 ? `rgba(25,15,6,${rn() * 0.4})` : `rgba(190,160,120,${rn() * 0.28})`;
    const q = 1 + rn() * 2.6;
    g.fillRect(rn() * 960, rn() * H, q, q);
  }
  g.restore();
  return c; // grit
}
/** Two wipers clean the windscreen: four strokes, the first leaves streaks. What they cannot reach fades at the end. */
const WIPE = {
    from: 1.05,
    stroke: 0.48,
    rest: 0.07,
    left: -1.42,
    right: 1.2,
    at: [0.2, 0.6],
    keep: [0.35, 0.5, 0.85, 1],
  },
  WIPERS = document.querySelectorAll(".wiper");
function wipe(c) {
  const age = RULES.mud - c.mud,
    each = WIPE.stroke + WIPE.rest,
    n = Math.floor((age - WIPE.from) / each),
    on = G.mode === "race" && c.mud > 0 && n >= 0 && n < WIPE.keep.length;
  if (!on) {
    if (G.wipe) {
      G.wipe = null;
      WIPERS.forEach((w) => (w.style.display = "none"));
    }
    return;
  }
  const u = clamp((age - WIPE.from - n * each) / WIPE.stroke, 0, 1),
    e = u * u * (3 - 2 * u),
    a = lerp(WIPE.left, WIPE.right, n % 2 ? 1 - e : e),
    cv = $("mud"),
    W = cv.width,
    H = cv.height,
    len = H * 1.04,
    y0 = H + H * 0.03,
    k = S.w / W;
  if (!G.wipe)
    WIPERS.forEach((w) => {
      w.style.display = "block";
      w.style.height = `${len * k}px`;
    });
  if (G.wipe?.n !== n) {
    // one stroke: how clean each ring under the blade gets, as a gradient round the wiper's foot
    const g = cv.getContext("2d"),
      rub = Array.from({ length: 34 }, () =>
        clamp(WIPE.keep[n] + (Math.random() - 0.35) * 0.8 * (n < 2 ? 1 : 0), 0.05, 1),
      );
    G.wipe = {
      n,
      a: n % 2 ? WIPE.right : WIPE.left,
      g,
      fill: WIPE.at.map((x) => {
        const q = g.createRadialGradient(x * W, y0, len * 0.12, x * W, y0, len);
        rub.forEach((v, m) => q.addColorStop(m / 33, `rgba(0,0,0,${v.toFixed(2)})`));
        return q;
      }),
    };
    A.sfx.wipe();
  }
  const q = G.wipe,
    g = q.g,
    move = Math.abs(a - q.a) > 0.05 || u >= 1;
  if (move) {
    g.globalCompositeOperation = "destination-out";
    const from = Math.min(a, q.a) - Math.PI / 2,
      to = Math.max(a, q.a) - Math.PI / 2;
    WIPE.at.forEach((x, m) => {
      g.fillStyle = q.fill[m];
      g.beginPath();
      g.arc(x * W, y0, len, from, to);
      g.arc(x * W, y0, len * 0.12, to, from, true);
      g.fill();
    });
    g.globalCompositeOperation = "source-over";
    q.a = a;
  }
  WIPE.at.forEach(
    (x, m) => (WIPERS[m].style.transform = `translate3d(${x * S.w - 13}px,${(y0 - len) * k}px,0) rotate(${a}rad)`),
  );
}

// ---------- drawing ----------
function camera(dt, c) {
  const K = G.cam,
    aim = c.th + angDiff(c.mv, c.th) * 0.55;
  K.a += angDiff(aim, K.a) * (1 - Math.exp(-CAM.lag * dt));
  const fast = clamp((c.v - 20) / 22, 0, 1),
    fov = CAM.fov + 0.1 * fast + (c.boost > 0 ? 0.12 : 0.12 * clamp((c.v - F.top - 2) / 8, 0, 1));
  K.fov += (fov - K.fov) * Math.min(1, dt * (fov < K.fov ? 2.2 : 5));
  G.shake = Math.max(0, (G.shake || 0) - dt);
  const sh = (G.shake || 0) * 1.1;
  K.tow = (K.tow || 0) + ((c.cars ? 1 : 0) - (K.tow || 0)) * Math.min(1, dt * 4);
  const back = CAM.dist + K.tow * 4.5,
    x = c.x - Math.sin(K.a) * back,
    z = c.z - Math.cos(K.a) * back; // higher and further back, to see over your own wagons
  const up = highY(c, F) - hopY(c, F);
  K.up = (K.up || 0) + (up - (K.up || 0)) * Math.min(1, dt * 9);
  R.cold += ((c.slowmo > 0 || c.slowed > 0 ? 1 : 0) - R.cold) * Math.min(1, dt * 7);
  if (T.open && c.done) K.end = Math.min(1, (K.end || 0) + dt / 5);
  else K.end = 0;
  if (K.end) {
    const e = K.end * K.end * (3 - 2 * K.end),
      a = K.a + e * 0.5,
      far = back + e * 9;
    return {
      pos: [c.x - Math.sin(a) * far, CAM.height + e * 5.5, c.z - Math.cos(a) * far],
      target: [c.x + Math.sin(K.a) * CAM.ahead * (1 + e), 1.2 + e * 1.6, c.z + Math.cos(K.a) * CAM.ahead * (1 + e)],
      fov: K.fov,
    };
  } // at the end of a road: up and back, to see where we have come to
  if (LAB.on && LAB.view !== "chase") {
    const t = LAB.view === "front" ? { d: -15, h: 5.2, a: 2 } : { d: 17, h: 19, a: 13 };
    return {
      pos: [c.x - Math.sin(K.a) * t.d, t.h + K.up * 0.8, c.z - Math.cos(K.a) * t.d],
      target: [
        c.x + Math.sin(K.a) * t.a * (LAB.view === "front" ? -2 : 1),
        0.8 + K.up * 0.7,
        c.z + Math.cos(K.a) * t.a * (LAB.view === "front" ? -2 : 1),
      ],
      fov: 0.95,
    };
  }
  return {
    pos: [x + (Math.random() - 0.5) * sh, CAM.height + K.tow * 3.4 + K.up * 0.85 + (Math.random() - 0.5) * sh, z],
    target: [c.x + Math.sin(K.a) * CAM.ahead, 1.2 + K.up * 0.7, c.z + Math.cos(K.a) * CAM.ahead],
    fov: K.fov,
  };
}
const hex = (c) => "#" + c.toString(16).padStart(6, "0");
const SIN = Math.sin,
  SIZE = 0.92; // one scale for all cars, so they differ in size as the real ones do
const blob = (m, o) =>
  R.draw(M.shadow, {
    y: 0.045,
    mat: MAT.shade,
    tex: world.tex.car,
    alpha: 0.8,
    both: true,
    sx: (m.spec.halfW + 0.22) * SIZE,
    sz: (m.len / 2 + 0.22) * SIZE,
    ...o,
  });
const flagBy = (id) => FLAGS.find((f) => f.id === id);
const off = (o, k) => (o.err ? o.err[k] : 0); // a friend's car that was not quite where we thought moves there softly
/** How a car stands right now, for everything that is drawn of it; null = not worth drawing. */
function pose(c, i, dt) {
  const spec = c.spec,
    s = SIZE * (c.leap > 0 ? 1 + 0.75 * Math.sin((1 - c.leap / RULES.quake.air) * Math.PI) : 1),
    far = Math.hypot(c.x - R.camPos[0], c.z - R.camPos[2]),
    vis = G.vis[i];
  vis.pose = null;
  vis.spin = (vis.spin + c.v * dt * 2.2 * (c.tempo || 1)) % 6.2832;
  if (!c.inside && (!R.sees(c.x, c.z) || far > 420 || (far < 4.6 && c !== G.me && i !== G.race.me))) return null; // a car right at the camera would only block the view
  const turn = c.hit > 0 ? (1 - c.hit / RULES.spin) ** 0.6 * 6.2832 : 0;
  return (
    (vis.pose = {
      i,
      c,
      m: models[spec.id],
      dist: far,
      x: c.x,
      y: highY(c, F),
      z: c.z,
      yaw: c.th - (c.drift || 0) * 0.28 + turn,
      roll: (c.st || 0) * (c.drift ? 0.07 : 0.035) + (c.toss > 0 ? Math.sin(c.toss * 9) * 0.5 : 0),
      s,
      color: spec.color,
      flag: far > 130 ? null : c.flag,
      steer: -(c.st || 0),
      spin: vis.spin,
      t: G.t + i,
      wind: clamp(c.v / 30, 0, 1.3),
      far: far > 34,
      dirt: clamp(c.mud / 1.2, 0, 1),
      door: vis.door,
    }),
    c.inside ? emerge(vis.pose) : vis.pose
  );
}
/** Swallowed by a black hole: hidden while the tailgate swings up, then out of the boot, growing to full size on the way down. */
function emerge(p) {
  const { by, t } = p.c.inside,
    u = clamp((1 - t / RULES.vortex.carry - 0.4) / 0.6, 0, 1),
    o = G.now[by];
  if (u <= 0) return (G.vis[p.i].pose = null);
  const b = o.spec.size[0] / 2 - 0.5,
    w = u ** 1.7;
  p.x = lerp(o.x - Math.sin(o.th) * b, p.x, w);
  p.z = lerp(o.z - Math.cos(o.th) * b, p.z, w);
  p.y = 0.85 * (1 - u) + 3.2 * Math.sin(u ** 1.2 * Math.PI);
  p.s *= lerp(0.3, 1, Math.min(1, u * 1.4));
  p.yaw += (1 - u) ** 2 * 4;
  p.flag = null;
  p.dist = Math.hypot(p.x - R.camPos[0], p.z - R.camPos[2]);
  p.far = p.dist > 34;
  return R.sees(p.x, p.z) && p.dist < 200 && p.dist > 2.6 ? p : (G.vis[p.i].pose = null);
}
/** A point of the car: sideways, up and along, in its own metres. */
const spot = (p, x, y, z) => [
  p.x + (x * Math.cos(p.yaw) + z * Math.sin(p.yaw)) * p.s,
  p.y + y * p.s,
  p.z + (z * Math.cos(p.yaw) - x * Math.sin(p.yaw)) * p.s,
];
const BUBBLE = { shield: [0.35, 0.75, 1] };
/** The wind shadow of the car ahead: streaks of air along both sides, longer and brighter as the push builds up. */
function wind(p) {
  const c = p.c,
    u = clamp((c.sling || 0) / RULES.sling.charge, 0, 1);
  if (!c.draft || u < 0.12 || p.dist > 90) return;
  const L = p.m.len / 2,
    w = p.m.spec.halfW,
    full = u >= 1;
  for (const e of [-1, 1])
    for (let k = 0; k < 5; k++) {
      const q = (G.t * 2.6 + k * 0.2 + (e > 0 ? 0.1 : 0)) % 1;
      for (let n = 0; n < 3; n++) {
        const z = spot(p, e * (w + 0.22 + 0.1 * Math.sin(k * 2.1)), 0.35 + k * 0.24, L * (1.1 - q * 2.6) - n * 0.26);
        glow(
          z[0],
          z[1],
          z[2],
          0.1 + 0.08 * u,
          full ? [1, 0.85, 0.45] : [0.7, 0.88, 1],
          (0.25 + 0.5 * u) * Math.sin(q * 3.14),
        );
      }
    }
}
/** Light that belongs to a car: lamps, flames, its bubble, and the thread of a swap that is being cast. */
function aura(p) {
  const c = p.c,
    back = p.m.len / 2,
    w = p.m.spec.halfW;
  if (p.dist > 190) return;
  if ((R.camPos[0] - p.x) * Math.sin(p.yaw) + (R.camPos[2] - p.z) * Math.cos(p.yaw) < 0)
    for (const e of [-1, 1]) glow(...spot(p, e * w * 0.8, p.m.high * 0.57, -back - 0.02), 0.25, [1, 0.1, 0.05], 0.6);
  else for (const e of [-1, 1]) glow(...spot(p, e * w * 0.72, 0.68, back), 0.55, [1, 0.93, 0.8], 0.6);
  wind(p);
  if (c.boost > 0)
    for (const e of [-1, 1])
      for (let k = 0; k < 4; k++)
        glow(
          ...spot(p, e * w * 0.55, 0.3, -back - 0.1 - k * 0.28 * (0.8 + Math.random() * 0.5)),
          0.34 - k * 0.05,
          c.nitro > 0 ? (k < 2 ? [0.5, 0.7, 1] : [0.35, 0.4, 1]) : k < 2 ? [1, 0.75, 0.35] : [1, 0.35, 0.1],
          0.85 - k * 0.15,
        );
  for (const [k, tint] of Object.entries(BUBBLE))
    if (c[k] > 0) {
      const fresh = k === "shield" ? clamp((c.shield - RULES.shield + RULES.perfect) / RULES.perfect, 0, 1) : 0,
        dying = c[k] < 0.7 ? 0.5 + 0.5 * SIN(G.t * 30) : 1;
      R.draw(M.ball, {
        x: p.x,
        y: p.y + 0.75,
        z: p.z,
        yaw: p.yaw,
        sx: w * 1.55,
        sy: 1.5 + fresh * 0.25,
        sz: back * 1.28,
        tint,
        mat: MAT.bubble,
        alpha: (0.75 + fresh * 0.25) * dying,
      });
    }
  if (c.safe > 0 && c.hit <= 0 && SIN(G.t * 22) > 0) glow(p.x, 0.9 + p.y, p.z, 2.4, [0.8, 0.9, 1], 0.16);
  if (c.cast) {
    const o = G.now[c.cast.k],
      q = 1 - c.cast.t / RULES.cast;
    for (let k = 0; k < 16; k++) {
      const u = (k / 16 + G.t * 0.9) % 1;
      glow(lerp(c.x, o.x, u), 1 + SIN(u * 3.14) * 2.2, lerp(c.z, o.z, u), 0.22 + q * 0.25, [0.4, 0.8, 1], 0.8);
    }
    for (let k = 0; k < 10; k++) {
      const a = (k / 10) * 6.283 + G.t * 4,
        r = 3.4 - q * 1.4;
      glow(o.x + Math.cos(a) * r, 0.5 + q, o.z + Math.sin(a) * r, 0.3, [0.4, 0.8, 1], 0.9);
    }
  }
}
const sprite = (x, y, z, s, tint, alpha, _l, _r) =>
  R.draw(M.puff, {
    x,
    y,
    z,
    s,
    tint,
    alpha,
    mat: MAT.glow,
    both: true,
    yaw: Math.atan2(R.camPos[0] - x, R.camPos[2] - z),
  });
const glow = (x, y, z, s, tint, alpha, long = 1, roll = 0) =>
  R.draw(M.puff, {
    x,
    y,
    z,
    sx: s,
    sy: s * long,
    roll,
    tint,
    alpha,
    add: true,
    mat: MAT.glow,
    both: true,
    yaw: Math.atan2(R.camPos[0] - x, R.camPos[2] - z),
  });
const ICON = makeIcons({ R, M, models, tex: world.tex, skyTex, limitTex, glow });
layout();
const DASH = buildDash($("speed"));
const FXS = makeEffects({ R, M, T, G, models, skyTex, limitTex, glow, sprite, spot, flat: world.tex, size: SIZE });
const ROADSIDE = makeTraffic({ R, M, T, G, models, glow, flat: world.tex, blob: (m, o) => blob(m, o), size: SIZE });
ROADSIDE.knocked = (c) => {
  burst(c.x, 0.5, c.z, 5, [1, 0.6, 0.25], true);
  if (Math.hypot(c.x - G.me.x, c.z - G.me.z) < 3) A.sfx.knock();
};
const POD = makePodium({ R, M, G, models, world, glow, size: SIZE, env, land: () => land });
/** The car picker: the chosen car turns on a table, its neighbours wait beside it at the same scale. */
const SHOW = { at: 0, to: 0, yaw: CARS.map(() => -0.5) },
  n8 = CARS.length;
function drawPicker(dt) {
  SHOW.at += (SHOW.to - SHOW.at) * (1 - Math.exp(-9 * dt));
  if (Math.abs(SHOW.to - SHOW.at) < 0.002) SHOW.at = SHOW.to;
  const cars = [];
  CARS.forEach((spec, i) => {
    const off = ((((i - SHOW.at + n8 / 2) % n8) + n8) % n8) - n8 / 2;
    if (Math.abs(off) > 1.6) return;
    const on = i === G.car,
      near = clamp(1 - Math.abs(off), 0, 1);
    SHOW.yaw[i] = on
      ? SHOW.yaw[i] - dt * 0.45
      : SHOW.yaw[i] + angDiff(off > 0 ? 0.6 : -0.6, SHOW.yaw[i]) * (1 - Math.exp(-6 * dt));
    cars.push({
      m: models[spec.id],
      x: -off * 5,
      y: 0.21 * clamp(near * 2, 0, 1),
      z: -1.6 * (1 - near),
      yaw: SHOW.yaw[i],
      s: SIZE,
      color: spec.color,
      flag: on ? G.flag : null,
      t: G.t,
      wind: 0.25,
    });
  });
  R.begin({ pos: [0, 2.3, 11.5], target: [0, 0.75, 0], fov: 0.37 }, env);
  if (R.fx >= 3) {
    R.mirror(true);
    world.yardTall();
    for (const c of cars) if (c.y < 0.1) drawCarModel(R, c.m, { ...c, flag: null, far: true });
    R.mirror(false);
  }
  world.drawYard(SHOW.yaw[G.car]);
  for (const c of cars) blob(c.m, { x: c.x, y: c.y + 0.02, z: c.z, yaw: c.yaw, alpha: 0.7 });
  R.shadows(true);
  for (const c of cars) R.draw(c.m.far, { ...c, mat: MAT.cast, ground: c.y, alpha: 0.6, both: true });
  R.shadows(false);
  for (const c of cars) drawCarModel(R, c.m, c);
}
/** cam: who films instead of the driver: the TV that this page is, or the phone for a TV (then the names over the cars are returned) */
function draw(dt, cam = TV) {
  R.time = G.t;
  R.rush = 0;
  env.land = false;
  if (G.mode === "menu") {
    R.cold = 0;
    R.hole = null;
  }
  if (G.mode === "menu") {
    drawPicker(dt);
    R.end();
    return;
  }
  if (G.mode === "podium") {
    drawPodium(dt, cam !== TV);
    return;
  }
  env.land = !!land;
  if (G.mode === "fly") {
    const w = land || world;
    R.cold = 0;
    R.hole = null;
    R.begin(FLY.camera(dt), { ...env, far: 820 });
    if (R.fx >= 3) {
      R.mirror(true);
      w.drawTall();
      R.mirror(false);
    }
    w.draw();
    ROADSIDE.look(FLY.road(), G.t, dt, true);
    ROADSIDE.blobs();
    R.shadows(true);
    ROADSIDE.shadows();
    R.shadows(false);
    ROADSIDE.solids();
    ROADSIDE.lights();
    R.end();
    return;
  }
  const scene = land || world,
    u = G.acc / G.dt,
    race = G.race,
    mid = (a, o) =>
      a
        ? {
            ...o,
            x: lerp(a.x + off(a, "x"), o.x + off(o, "x"), u),
            z: lerp(a.z + off(a, "z"), o.z + off(o, "z"), u),
            y: a.y === undefined ? o.y : lerp(a.y, o.y, u),
            th: a.th + off(a, "th") + angDiff(o.th + off(o, "th"), a.th + off(a, "th")) * u,
          }
        : o; // moving things are drawn between two steps
  const cars = (G.now = race.cars.map((c, i) => {
      const a = G.prev[i];
      return (TV ? (o) => TV.soften(o, a, u) : (o) => o)(
        dash(
          {
            ...mid(a, c),
            mv: a.mv + angDiff(c.mv, a.mv) * u,
            i0: i,
            alt: lerp(a.alt, c.alt, u),
            cars: c.cars && c.cars.map((w, n) => mid(a.cars?.[n], w)),
          },
          G.vis[i],
        ),
      );
    })),
    me = cars[cam ? cam.focus() : race.me],
    shots = race.shots.map((h) => mid(G.was.get(h.id), h)),
    hazards = race.hazards.map((h) => (h.kind === "tractor" || h.kind === "wagon" ? mid(G.was.get(h.id), h) : h)),
    minis = race.minis.map((h) => mid(G.was.get(h.id), h));
  const full = F.top + 2;
  G.haste =
    (G.haste || 0) +
    ((me.boost > 0 ? 1 : clamp((me.v - full) / 8, 0, 1)) - (G.haste || 0)) * Math.min(1, (dt || 0.016) * 6);
  R.rush = clamp((me.v - full) / 26, 0, 0.5) + 0.45 * G.haste + (G.vis[race.me].glide ? 0.5 : 0);
  if (cam) R.rush *= 0.4;
  R.begin(cam ? cam.camera(dt, cars) : camera(dt, me), env);
  const P = cars.map((c, i) => pose(c, i, dt)).filter(Boolean),
    t = G.t,
    on = (o, r = 160) => R.sees(o.x, o.z) && Math.hypot(o.x - me.x, o.z - me.z) < r;
  if (R.fx >= 3) {
    R.mirror(true);
    scene.drawTall();
    for (const p of P) if (p.dist < 60) drawCarModel(R, p.m, { ...p, flag: null, far: true });
    R.mirror(false);
  }
  scene.draw();
  R.draw(skid, { mat: MAT.shade, tex: world.tex.round, alpha: 0.62, both: true });
  ROADSIDE.look(race, race.t - G.dt + G.acc, dt);
  ROADSIDE.blobs();
  for (const p of P) blob(p.m, { x: p.x, z: p.z, yaw: p.yaw, alpha: clamp(0.8 - p.y * 0.5, 0.12, 0.8) });
  R.shadows(true);
  for (const p of P) if (p.dist < 120) R.draw(p.m.far, { ...p, mat: MAT.cast, alpha: 0.62, both: true });
  for (const h of hazards)
    if (h.kind === "tractor" && on(h, 260))
      drawTractor(R, M.tractor, { x: h.x, z: h.z, yaw: h.th, mat: MAT.cast, alpha: 0.62, both: true });
  FXS.shadows(cars, hazards);
  ROADSIDE.shadows();
  R.shadows(false);
  for (const b of race.boxes)
    if (b.back <= 0 && on(b)) {
      const gold = race.gold[b.row] === b.col,
        y = 0.45 + SIN(t * 2 + b.d) * 0.1;
      shadow1(b, 0.9);
      R.draw(gold ? M.gold : M.crate, {
        x: b.x,
        y,
        z: b.z,
        yaw: b.th + t * (gold ? 1.6 : 0.9) + b.d,
        mat: MAT.built,
        tex: world.tex.surf,
        gloss: gold ? 1 : 0,
      });
      if (gold) {
        glow(b.x, y + 0.8, b.z, 2.6, [1, 0.72, 0.2], 0.34 + 0.08 * SIN(t * 5));
        for (let k = 0; k < 9; k++) {
          const a = k * 2.4 + t * 1.3,
            q = (t * 0.6 + k * 0.37) % 1;
          glow(
            b.x + Math.cos(a) * 1.25,
            0.3 + q * 2.4,
            b.z + Math.sin(a) * 1.25,
            0.17 * Math.abs(SIN(t * 7 + k * 1.9)) + 0.03,
            [1, 0.95, 0.7],
            1 - q,
          );
        }
      }
    }
  for (const b of [...race.cans, ...(race.urea ? [race.urea] : [])])
    if (b.back <= 0 && on(b)) {
      shadow1(b, 0.8);
      R.draw(M[b.kind], {
        x: b.x,
        y: 0.2 + SIN(t * 2.4 + b.s) * 0.06,
        z: b.z,
        yaw: b.th + Math.PI + SIN(t * 1.3 + b.s) * 0.5,
        s: 1.15,
        mat: MAT.built,
        tex: world.tex.surf,
        gloss: 0.5,
      });
    }
  for (const h of hazards)
    if (on(h, 260)) {
      if (h.kind === "hole") R.draw(M.hole, { x: h.x, z: h.z, gloss: 0 });
      if (h.kind === "cam") {
        const p = T.at(h.s),
          d = p.half + 1.2;
        R.draw(M.line, { x: h.x, z: h.z, yaw: p.th, gloss: 0 });
        R.draw(M.cam, { x: h.x + p.rx * d, z: h.z + p.rz * d, yaw: p.th });
        if (SIN(t * 6) > 0.3) glow(h.x + p.rx * d, 4.35, h.z + p.rz * d, 0.5, [1, 0.6, 0.1], 0.9);
      }
      if (h.kind === "tractor") {
        drawTractor(R, M.tractor, { x: h.x, z: h.z, yaw: h.th }, 0, h.s);
        if (SIN(t * 8) > 0)
          glow(h.x - Math.sin(h.th) * 0.75, 2.8, h.z - Math.cos(h.th) * 0.75, 0.55, [1, 0.6, 0.1], 0.9);
      }
    }
  for (const p of P) drawCarModel(R, p.m, p);
  FXS.solids(cars, hazards, minis);
  ROADSIDE.solids();
  for (const h of shots)
    if (on(h, 300)) {
      shadow1(h, 0.6);
      R.draw(M.lump, { x: h.x, y: h.y, z: h.z, yaw: t * 9, pitch: t * 13, s: 1.15, gloss: 0.6 });
    }
  if (G.solo) {
    const g = ghostAt(me.t),
      spec = CARS[G.ghost.car],
      m = models[spec.id];
    R.draw(m.body, {
      x: g.x,
      z: g.z,
      yaw: g.th,
      s: SIZE,
      alpha: clamp(Math.hypot(g.x - me.x, g.z - me.z) / 14, 0.12, 0.45),
      paint: m.paint,
      tint: rgb(spec.color),
    });
  }
  for (const p of G.parts) {
    p.t -= dt;
    p.x += p.vx * dt;
    p.y = Math.max(0.05, p.y + p.vy * dt);
    p.z += p.vz * dt;
    if (p.fall) p.vy -= p.fall * dt;
    const k = 1 - p.t / p.life;
    if (p.t > 0 && R.sees(p.x, p.z))
      (p.glow ? glow : sprite)(
        p.x,
        p.y,
        p.z,
        p.fall ? p.s : p.s * (0.45 + k * 1.4),
        p.tint,
        p.glow ? clamp((1 - k) * 2, 0, 1) : clamp((1 - k) * 1.2, 0, 0.55),
        p.fall && p.glow ? 4.5 : 1,
        p.roll,
      );
  }
  G.parts = G.parts.filter((p) => p.t > 0);
  for (const p of P) aura(p);
  FXS.lights(cars, hazards, race.waves);
  ROADSIDE.lights();
  R.end();
  if (cam !== TV) return labels(P);
  tags(P, dt);
}
/** Names over the cars near you; a car that was just hurt says by what. */
const TAGS = CARS.map(() => {
  const d = document.createElement("div");
  $("tags").append(d);
  return d;
});
const labels = (P) =>
  P.flatMap((p) => {
    const v = G.vis[p.i],
      at = p.dist < (v.tag ? 170 : 42) && p.dist > 5 && R.project(p.x, p.y + p.m.high * SIZE + 0.35, p.z);
    return !at || at[0] < 0.03 || at[0] > 0.97 || at[1] < 0.06 || at[1] > 0.95
      ? []
      : [
          [
            v.tag ? `${v.tag.text} · ${nameOf(p.c)}` : nameOf(p.c),
            at,
            v.tag ? 18 : 16 * clamp(16 / p.dist, 0.7, 1),
            v.tag ? 1 : clamp((42 - p.dist) / 14, 0, 0.85),
            !!v.tag,
          ],
        ];
  });
function tags(P, dt) {
  TAGS.forEach((el, i) => {
    const v = G.vis[i],
      p = P.find((q) => q.i === i),
      hurt = v?.tag;
    if (hurt && (hurt.t -= dt) <= 0) v.tag = null;
    const at =
      p &&
      (TV || i !== G.race.me) &&
      p.dist < (v.tag ? 170 : 42) &&
      p.dist > 5 &&
      R.project(p.x, p.y + p.m.high * SIZE + 0.35, p.z);
    if (!at || at[0] < 0.03 || at[0] > 0.97 || at[1] < 0.03 || at[1] > 0.95) {
      el.style.display = "none";
      return;
    }
    const text = v.tag ? `${v.tag.text} · ${nameOf(p.c)}` : nameOf(p.c);
    if (el.textContent !== text) el.textContent = text;
    el.className = v.tag ? (v.tag.good ? "mine" : "hurt") : "";
    el.style.display = "block";
    el.style.opacity = v.tag ? 1 : clamp((42 - p.dist) / 14, 0, 0.85);
    el.style.transform = `translate(${(at[0] * S.w).toFixed(1)}px,${(at[1] * S.h).toFixed(1)}px) translate(-50%,-100%) scale(${v.tag ? 1 : clamp(16 / p.dist, 0.65, 1).toFixed(2)})`;
  });
}
const shadow1 = (b, s) =>
  R.draw(M.shadow, { x: b.x, y: 0.045, z: b.z, s, mat: MAT.shade, tex: world.tex.round, alpha: 0.6, both: true });
let MB_, ms;
const map = $("map"),
  mc = map.getContext("2d");
function mapFrame() {
  MB_ = { x0: 1e9, x1: -1e9, z0: 1e9, z1: -1e9 };
  for (const p of T.pts) {
    MB_.x0 = Math.min(MB_.x0, p.x);
    MB_.x1 = Math.max(MB_.x1, p.x);
    MB_.z0 = Math.min(MB_.z0, p.z);
    MB_.z1 = Math.max(MB_.z1, p.z);
  }
  ms = Math.min(204 / (MB_.x1 - MB_.x0), 156 / (MB_.z1 - MB_.z0));
}
mapFrame();
// x grows to the left when looking along +z, so the map mirrors x to match what the driver sees
const mp = (x, z) => [112 - (x - (MB_.x0 + MB_.x1) / 2) * ms, 88 - (z - (MB_.z0 + MB_.z1) / 2) * ms];
function drawMap() {
  mc.clearRect(0, 0, 224, 176);
  mc.beginPath();
  T.pts.forEach((p, i) => {
    const [x, y] = mp(p.x, p.z);
    if (i) mc.lineTo(x, y);
    else mc.moveTo(x, y);
  });
  if (!T.open) mc.closePath();
  for (const C of T.cuts)
    C.pts.forEach((p, i) => {
      const [x, y] = mp(p.x, p.z);
      if (i) mc.lineTo(x, y);
      else mc.moveTo(x, y);
    });
  mc.lineJoin = "round";
  mc.lineWidth = 15;
  mc.strokeStyle = "rgba(60,200,230,.22)";
  mc.stroke();
  mc.lineWidth = 8;
  mc.strokeStyle = "#0b1a20";
  mc.stroke();
  mc.lineWidth = 5;
  mc.strokeStyle = "#a9ecf7";
  mc.stroke();
  const dot = (o, col, r, edge = "#15181b") => {
    const [x, y] = mp(o.x, o.z);
    mc.beginPath();
    mc.arc(x, y, r, 0, 7);
    mc.fillStyle = col;
    mc.fill();
    mc.lineWidth = 2.5;
    mc.strokeStyle = edge;
    mc.stroke();
  };
  if (G.solo) dot(ghostAt(G.me.t), "#b9b1a4", 8);
  for (const c of G.race.cars)
    if (c.smoke === 2) {
      const [x, y] = mp(c.x, c.z);
      mc.fillStyle = "rgba(25,25,25,.55)";
      mc.beginPath();
      mc.arc(x, y, 17, 0, 7);
      mc.fill();
    }
  const own = G.race.cars[G.race.me];
  for (const c of G.race.cars) if (c !== own) dot(c, hex(c.flag.color), c.bot ? 7 : 9, c.bot ? undefined : "#fff");
  dot(own, hex(own.flag.color), 11, "#fff");
}
const set = (id, v, f = (el, x) => (el.textContent = x)) => {
  if (shown[id] !== v) {
    shown[id] = v;
    f($(id), v);
  }
};
function hud() {
  const c = G.me,
    race = G.race;
  set(
    "lap",
    T.open
      ? c.done
        ? "הגעת!"
        : `עוד ${(Math.max(0, T.run - Math.max(0, c.prog)) / 1000).toFixed(1)} ק״מ`
      : `הקפה ${Math.min(Math.max(1, c.lap), T.laps)} מתוך ${T.laps}`,
  );
  set("time", fmt(c.t));
  DASH.speed(c.v * 3.6, c.boost > 0);
  set("drift", (inp.drift ? "on" : "") + (c.level ? " l" + c.level : ""), (el, v) => (el.className = "hud " + v));
  if (G.solo) {
    if (!c.done && c.t > 3 && G.t - G.gapT > 0.3) {
      G.gapT = G.t;
      const d = c.t - ghostTimeAt(c.prog),
        el = $("gap");
      el.textContent = `${d <= 0 ? "לפני" : "אחרי"} הבבואה ב־${Math.abs(d).toFixed(1)} שנ׳`;
      el.className = "tag hud " + (d <= 0 ? "good" : "bad");
    }
  } else {
    set("place", c.place, (el, v) => (el.innerHTML = `${v}<small>מתוך ${race.cars.length}</small>`));
    const roll = c.roll > 0 && !(c.item in POWERS) ? ROLL[Math.floor(G.t * 14) % ROLL.length] : c.item,
      gold = roll in POWERS;
    set("item", (roll || "") + (c.roll > 0 ? "~" : ""), (el) => {
      el.className = "hud" + (roll ? " has" : "") + (gold ? " gold" : "");
      el.style.setProperty("--pic", roll ? `url(${ICON[roll]})` : "none");
      el.innerHTML = `<i></i><span>${roll && c.roll <= 0 ? INFO[roll].he : ""}</span>`;
    });
    set("fuel", `${c.fuel}${c.nitro > 0 ? "!" : ""}`, (el) => {
      el.className = "hud" + (c.fuel ? " has" : "") + (c.nitro > 0 ? " burn" : "");
    });
    set(
      "fuelFill",
      Math.round((Math.min(3, c.fuel + (c.batt || 0)) / 3) * 60),
      (el, v) => (el.style.transform = `translateY(${60 - v}px)`),
    );
    const w = G.warn,
      now = w && w.jump && w.t < 0.5;
    set("warn", w ? w.kind + (now ? "!" : "") : "", (el) => {
      el.className = "hud" + (w ? " on" : "") + (now ? " now" : "");
      if (w) el.querySelector("b").textContent = now ? "קפיצה!" : WARN[w.kind];
    });
    if (w) $("warnBar").style.transform = `scaleX(${clamp(w.t / 1.6, 0, 1)})`;
    set("urea", c.urea === null ? "-" : Math.ceil(c.urea * 20), (el, v) => {
      el.style.display = v === "-" ? "none" : "";
      el.className = "tag hud" + (c.smoke ? " low" : "");
      el.style.setProperty("--w", v * 5 + "%");
    });
  }
  wipe(c);
  set("mud", Math.ceil(clamp(c.mud * 1.6, 0, 1) * 20), (el, v) => (el.style.opacity = v / 20));
  set("haze", c.smoke, (el, v) => (el.style.opacity = v * 0.5));
  G.flash = Math.max(0, (G.flash || 0) - 0.04);
  set("flash", Math.ceil(G.flash * 10), (el, v) => (el.style.opacity = v / 10));
  if (c.wrong > 1.2) say("הפוך!", 400);
  drawMap();
}
const ROLL = Object.keys(ITEMS),
  WARN = {
    mud: "כדור בוץ מאחור",
    rocket: "רקטה: צאו מהטבעת",
    swap: "מחליפים איתך",
    quake: "גל הדף",
    slowmo: "גל זמן",
    swarm: "ברונו קטן בדרך אליך",
    vortex: "חור שחור: תתרחקו",
    cam: "מצלמה! מעל 120",
    traffic: "רכב ממול!",
    works: "עבודות בכביש",
  };
/** The fuel gauge is the outline of what you collect, a jerrycan or a barrel, and fills with it. */
const SHAPE = {
  petrol: [
    "M10 22h26v-7h10v7h2a6 6 0 0 1 6 6v30a6 6 0 0 1-6 6H16a6 6 0 0 1-6-6z",
    '<path d="M18 30l28 28M46 30 18 58"/>',
    "M14 22v-9h19v9",
    "#e0382c",
  ],
  diesel: [
    "M12 12q20-8 40 0v10q3 1 0 3v13q3 1 0 3v13q3 1 0 3v3q-20 8-40 0v-3q-3-2 0-3V41q-3-2 0-3V25q-3-2 0-3z",
    '<path d="M12 23q20 7 40 0M12 40q20 7 40 0M12 12q20 7 40 0"/>',
    "",
    "#f0a91c",
  ],
};
function buildGauge(f) {
  const [d, inner, handle, col] = SHAPE[f];
  $("fuel").innerHTML =
    `<svg viewBox="0 0 64 68"><linearGradient id="tube"><stop offset="0" stop-color="#000" stop-opacity=".55"/><stop offset=".3" stop-color="#fff" stop-opacity=".4"/><stop offset=".55" stop-color="#fff" stop-opacity="0"/><stop offset="1" stop-color="#000" stop-opacity=".6"/></linearGradient><linearGradient id="steel" x2="0" y2="1"><stop offset="0" stop-color="#fff"/><stop offset=".45" stop-color="#98a2a8"/><stop offset=".55" stop-color="#59636a"/><stop offset="1" stop-color="#dde2e5"/></linearGradient><clipPath id="can"><path d="${d}"/></clipPath><path d="${d}" fill="#0c0f12cc"/><g clip-path="url(#can)"><g id="fuelFill"><rect x="0" y="5" width="64" height="62" fill="${col}"/><rect x="0" y="5" width="64" height="62" fill="url(#tube)"/><ellipse cx="32" cy="6" rx="30" ry="3.500" fill="#fff" opacity=".55"/></g><path d="M0 25h64M0 45h64" stroke="#000a" stroke-width="1.5"/><path d="M8 0h14v68H8z" fill="#fff" opacity=".16"/></g><g fill="none" stroke="#fff" stroke-width="2" opacity=".35">${inner}</g><path d="${d}${handle}" fill="none" stroke="#000" stroke-width="6" stroke-linejoin="round" opacity=".6"/><path d="${d}${handle}" fill="none" stroke="url(#steel)" stroke-width="3.600" stroke-linejoin="round"/></svg><span>${f === "diesel" ? "סולר" : "בנזין"}</span>`;
}
// ---------- loop ----------
let last = performance.now(),
  slow = 0;
const STEPS = [[0.82], [0, 2], [0.68], [0, 1], [0.55], [0.45]]; // [resolution, effects]: what is given up, one after the other
let given = 0;
const lower = (dt = 0) => {
  const k = STEPS[given];
  if (Q.has("fx")) return;
  if (!k) {
    if (TV && dt > 1 / 26) weak();
    return;
  }
  given++;
  store.set("given", given);
  if (k[0]) S.q = k[0];
  if (k[1]) R.fx = k[1];
  layout();
};
for (let n = store.get("given", 0) - 1; n > 0; n--) lower(); // start where this phone ended last time, one step better
function frame(now) {
  requestAnimationFrame(frame);
  const dt = Math.min(0.1, (now - last) / 1000);
  last = now;
  G.t += dt;
  if (TV) TV.frame(dt);
  else if (G.mode === "race" || G.mode === "end") {
    if (G.net) G.count = ROOM.left();
    if (G.count > 0 || G.lastCount > 0) {
      if (!G.net) G.count -= dt;
      const n = Math.max(0, Math.ceil(G.count));
      if (n !== G.lastCount && n < 4) {
        G.lastCount = n;
        CAST.count(n);
        if (n > 0) {
          say(String(n), 900);
          A.sfx.count();
        } else {
          say("סעו!", 800);
          A.sfx.go();
        }
      }
    }
    if (G.count <= 0) {
      G.acc += G.net ? ROOM.pace(dt, G.race.t + G.acc) : dt * (LAB.on ? LAB.rate : 1);
      while (G.acc >= DT) {
        G.acc -= DT;
        if (LAB.on) LAB.tick();
        step();
        if (G.mode === "podium") break;
      }
    }
    const c = G.me;
    A.motor(c.v, G.mode === "race" && (!c.done || c.v > 1), !!c.drift, c.rug, c.boost > 0, c.spec.fuel === "diesel");
    hud();
  } else if (G.noisy) A.motor(0, false);
  G.noisy = G.mode === "race" || G.mode === "end";
  // resolution gives way before the frame rate does; before drawing, because a resize empties the picture
  if (!document.hidden && dt < 0.1) {
    if (dt > 1 / 48) slow++;
    else slow = Math.max(0, slow - 0.5);
    if (slow > 40) {
      slow = 0;
      lower(dt);
    }
  }
  FILM.frame(dt, CAST.on);
  draw(dt);
}
/** A TV that cannot keep up even so gets video from the phone instead. */
const weak = () => location.replace(`./?tv=${TV.code}&film`);
if (Q.has("tv"))
  TV = makeTv({
    useTrack,
    G,
    T,
    $,
    Q,
    stage,
    R,
    before,
    react,
    after,
    setMode,
    flagBy,
    SHOW,
    POD,
    say,
    hopY: (c) => hopY(c, F),
    highY: (c) => highY(c, F),
    angDiff,
    drawMap,
    fmt,
  });
const FILM = makeFilm({
  G,
  T,
  R,
  ROOM,
  map,
  draw: (cam) => draw(0, cam),
  hopY: (c) => hopY(c, F),
  highY: (c) => highY(c, F),
  angDiff,
  fmt,
  POD,
});
document.addEventListener("visibilitychange", () => {
  if (document.hidden) A.motor(0, false);
});

// ---------- menu ----------
function menu() {
  if (G.net) ROOM.quit();
  G.net = false;
  say("", 0);
  shown = {};
  setMode("menu");
  roomUi();
  CAST.menu();
  $("mute").classList.toggle("off", A.isMuted());
  $("mute").setAttribute("aria-label", A.isMuted() ? "הפעלת הסאונד" : "השתקה");
}
let roomReady = false;
for (const [id, l] of Object.entries(LEVELS)) {
  const b = document.createElement("button");
  b.textContent = l.name;
  b.onclick = () => level(id);
  b.dataset.id = id;
  $("levels").append(b);
}
function level(id) {
  G.level = LEVELS[id] ? id : "mid";
  store.set("level", G.level);
  for (const b of $("levels").children) {
    b.classList.toggle("sel", b.dataset.id === G.level);
    b.setAttribute("aria-pressed", b.dataset.id === G.level);
  }
  if (roomReady) roomUi();
}
function help(on) {
  $("help").classList.toggle("open", on);
  if (!on) return;
  const own = Object.fromEntries(CARS.map((c) => [SPECIALS[c.id], c.name])),
    row = (k) =>
      `<div><img src="${ICON[k]}" alt=""><p><b>${INFO[k].he}</b>${own[k] ? ` <i>${own[k]}</i>` : ""}<br>${INFO[k].how}</p></div>`;
  $("helpBody").innerHTML =
    `<p>${touch ? "הגז אוטומטי. צד שמאל: גוררים כדי לפנות, והחלקה מהירה למעלה שורפת דלק. צד ימין: נגיעה לקפיצה, החזקה בפנייה להחלקה, ושחרור לדחיפה." : "חיצים לפנייה, רווח לקפיצה (בפנייה: החלקה), X לפריט, חץ למעלה לדלק. הגז אוטומטי."}</p><p>בנזין בג׳ריקן אדום, סולר בחבית שחורה. הסוג הלא נכון מוחק מנה.</p><h3>ארגזים רגילים</h3><section>${Object.keys(ITEMS).map(row).join("")}</section><h3>הארגז הזהוב: הכוח של הרכב שלך</h3><section class="gold">${Object.keys(POWERS).map(row).join("")}</section>`;
}
$("howBtn").onclick = () => help(true);
$("helpX").onclick = () => help(false);
level(G.level);
const flagOf = (i) =>
  CHOICE.find((f) => f.id === store.get("flag", null)) ||
  CHOICE.find((f) => f.id === CARS[i].flag) ||
  CHOICE.find((f) => f.id === "red");
for (const f of CHOICE) {
  const b = document.createElement("button"),
    c = flagCanvas(f, 96, 64);
  b.setAttribute("aria-label", f.name);
  b.append(c);
  b.onclick = () => {
    store.set("flag", f.id);
    pick(0);
  };
  $("flags").append(b);
}
const bar = (n, v) => `<span>${n}<u style="--w:${v * 20}%"></u></span>`;
/** d: 1 = the car waiting on the left, -1 = the one on the right */
function pick(d) {
  if (d && ROOM.friends()) {
    const a = (((G.car + d) % n8) + n8) % n8,
      b = ROOM.free(a, Math.sign(d));
    d += (((((b - a) * Math.sign(d)) % n8) + n8) % n8) * Math.sign(d);
  } // a friend's car is taken
  if (d) G.ready = false;
  SHOW.to += d;
  G.car = (((G.car + d) % n8) + n8) % n8;
  const c = CARS[G.car],
    m = models[c.id];
  G.flag = flagOf(G.car);
  store.set("car", G.car);
  $("name").innerHTML =
    `${c.name}<small>אורך ${m.len.toFixed(1)} מ׳ · גובה ${m.high.toFixed(1)} מ׳ · ${c.fuel === "diesel" ? "סולר" : "בנזין"} · הכוח: ${POWERS[SPECIALS[c.id]]}</small>`;
  $("stats").innerHTML =
    bar("מהירות", c.speed) + bar("תאוצה", c.accel) + bar("פניות", c.handling) + bar("משקל", c.weight);
  ROOM.pick();
  CAST.menu();
  [...$("flags").children].forEach((b, i) => b.classList.toggle("sel", CHOICE[i] === G.flag));
}
SHOW.at = SHOW.to = G.car;
pick(0);
$("next").onclick = () => pick(1);
$("prev").onclick = () => pick(-1);
let swipe = null;
$("menu").addEventListener("pointerdown", (e) => {
  swipe = e.target.closest("button") ? null : toStage(e).x;
});
addEventListener("pointerup", (e) => {
  if (swipe === null) return;
  const d = toStage(e).x - swipe;
  swipe = null;
  if (G.mode === "menu" && !$("help").classList.contains("open") && Math.abs(d) > 40) pick(d > 0 ? 1 : -1);
});
$("go").onclick = go;
$("again").onclick = () => {
  wide();
  if (G.solo) start(true);
  else go();
};
$("back").onclick = menu;
$("quit").onclick = menu;
$("mute").onclick = () => {
  A.unlock();
  A.setMuted(!A.isMuted());
  menu();
};

const LAB = makeLab({ G, T, $, stage, ICON, newRace, press, say, buildGauge, pickCar: pick });
$("labBtn").onclick = async () => {
  help(false);
  await useTrack("mat1");
  LAB.start();
};

// ---------- which track ----------
const trackOf = (id) => LISTED.find((t) => t.id === id) || LISTED[0];
function pickTrack(id) {
  G.track = trackOf(id).id;
  store.set("track", G.track);
  ROOM.pick();
  roomUi();
  if (G.mode === "menu") useTrack(G.track).catch(() => {});
} // loaded while you choose a car
/** The way of a track as a small drawing: green where it starts, red where it ends. */
function outline(c, t) {
  const g = c.getContext("2d"),
    L = t.line;
  let a0 = 1e9,
    a1 = -1e9,
    b0 = 1e9,
    b1 = -1e9;
  for (let i = 0; i < L.length; i += 2) {
    a0 = Math.min(a0, L[i]);
    a1 = Math.max(a1, L[i]);
    b0 = Math.min(b0, L[i + 1]);
    b1 = Math.max(b1, L[i + 1]);
  }
  c.width = 260;
  c.height = 150;
  const k = Math.min(220 / (a1 - a0), 110 / (b1 - b0)),
    q = (i) => [130 - (L[i] - (a0 + a1) / 2) * k, 75 - (L[i + 1] - (b0 + b1) / 2) * k];
  g.beginPath();
  for (let i = 0; i < L.length; i += 2) g.lineTo(...q(i));
  if (t.laps > 1) g.closePath();
  g.lineJoin = g.lineCap = "round";
  for (const [w, s] of [
    [13, "#0b1a20"],
    [7, "#ffcf7a"],
  ]) {
    g.lineWidth = w;
    g.strokeStyle = s;
    g.stroke();
  }
  for (const [i, s] of t.laps > 1
    ? []
    : [
        [0, "#7ee08a"],
        [L.length - 2, "#ff6a4d"],
      ]) {
    g.beginPath();
    g.arc(...q(i), 10, 0, 7);
    g.fillStyle = s;
    g.fill();
  }
}
for (const t of LISTED) {
  const b = document.createElement("button"),
    c = document.createElement("canvas");
  outline(c, t);
  const p = document.createElement("p");
  p.innerHTML = `<b></b><br>${t.laps > 1 ? `${t.laps} הקפות של ${(t.length / 1000).toFixed(1)} ק״מ` : `${(t.length / 1000).toFixed(1)} ק״מ, מהתחלה לסוף`}`;
  p.firstChild.textContent = t.name;
  b.append(c, p);
  b.dataset.id = t.id;
  b.onclick = () => {
    pickTrack(t.id);
    sheet("tracks", false);
  };
  $("trackList").append(b);
}

// ---------- tuning panel (?tune=1) ----------
if (Q.has("tune")) {
  const box = $("tune"),
    RG = {
      top: [15, 50],
      accel: [5, 40],
      turn: [0.8, 3],
      steerIn: [3, 25],
      grip: [2, 20],
      driftGrip: [1, 9],
      driftTurn: [0.9, 2],
      driftHold: [0, 0.7],
      charge1: [0.3, 2],
      charge2: [0.8, 4],
      boost1: [0.2, 2],
      boost2: [0.4, 3],
      boostTop: [1, 1.8],
      boostPull: [15, 90],
      rug: [0.2, 1],
    },
    CG = { dist: [4, 16], height: [1.5, 10], ahead: [0, 20], lag: [2, 16], fov: [0.6, 1.4] };
  Object.assign(CAM, store.get("cam", {}));
  const rows = (o, rg, save) =>
    Object.entries(rg).forEach(([k, [a, b]]) => {
      const l = document.createElement("label");
      l.innerHTML = `<span>${k}</span><input type="range" min="${a}" max="${b}" step="${(b - a) / 200}" value="${o[k]}"><output>${(+o[k]).toFixed(2)}</output>`;
      l.querySelector("input").oninput = (e) => {
        o[k] = +e.target.value;
        l.querySelector("output").textContent = o[k].toFixed(2);
        save();
      };
      box.append(l);
    });
  rows(F, RG, () => store.set("feel", F));
  rows(CAM, CG, () => store.set("cam", CAM));
  const reset = document.createElement("button");
  reset.textContent = "reset all";
  reset.onclick = () => {
    localStorage.removeItem("kart.feel");
    localStorage.removeItem("kart.cam");
    location.reload();
  };
  const out = document.createElement("textarea");
  out.readOnly = true;
  out.style.cssText = "width:100%;height:90px;user-select:text;-webkit-user-select:text";
  const show = document.createElement("button");
  show.textContent = "show values";
  show.onclick = () => {
    out.value = JSON.stringify({ F, CAM }, (k, v) => (typeof v === "number" ? +v.toFixed(3) : v));
    out.select();
  };
  box.append(reset, show, out);
  $("tuneBtn").style.display = "block";
  $("tuneBtn").onclick = () => box.classList.toggle("open");
}
// ---------- together, and on a TV ----------
/** With friends the one who came first starts for everybody. */
/** A phone held upright turns the picture by itself, but its own top edge is then at the side of the race, and a finger there pulls down the phone's menu.
 * So the race fills the whole screen and asks for a lying one. An iPhone has no such thing for pages: there everything stays as it is. */
function wide() {
  if (!touch || TV || !document.documentElement.requestFullscreen) return;
  const lie = () => screen.orientation?.lock?.("landscape").catch(() => {});
  if (document.fullscreenElement) lie();
  else
    document.documentElement
      .requestFullscreen({ navigationUI: "hide" })
      .then(lie)
      .catch(() => {});
}
if (touch)
  addEventListener(
    "pointerup",
    (e) => {
      if (G.mode === "race" && !document.fullscreenElement && !e.target.closest?.("button")) wide();
    },
    true,
  ); // a friend started the race, or the phone left the full screen
function go() {
  wide();
  if (!ROOM.friends()) return start(false);
  if (ROOM.lead()) {
    if (!ROOM.race) ROOM.start();
  } else if (!G.ready) {
    G.ready = true;
    ROOM.pick();
    roomUi();
  }
}
function roomUi() {
  const { code, status: s } = ROOM,
    n = ROOM.others(),
    lead = ROOM.lead() || !n,
    run = !!ROOM.race,
    text = run ? "מרוץ באמצע…" : lead ? (n ? `למרוץ! (${n + 1})` : "למרוץ") : G.ready ? "מחכים למארח/ת" : "זה הרכב שלי";
  for (const id of ["go", "again"]) {
    $(id).textContent = id === "again" && !n ? "שוב" : text;
    $(id).disabled = !!n && ((!lead && G.ready) || run) && !(id === "again" && G.solo);
  }
  {
    const id = lead ? G.track : ROOM.leader()?.track || "mat1";
    $("trackBtn").lastChild.textContent = trackOf(id).name.split("–").pop().trim();
    if ($("trackBtn").dataset.id !== id) {
      $("trackBtn").dataset.id = id;
      outline($("trackBtn").firstChild, trackOf(id));
    }
    $("trackBtn").classList.toggle("off", !lead);
    for (const b of $("trackList").children) b.classList.toggle("sel", b.dataset.id === id);
    if (!lead && G.mode === "menu" && !ROOM.race) useTrack(id).catch(() => {});
  }
  $("castBtn").classList.toggle("on", ROOM.tv > 0);
  $("friends").classList.toggle("on", n > 0);
  const who = ROOM.phones.map((p) => [p, ROOM.players.get(p)]).filter(([, q]) => q),
    wait = who.filter(([p, q]) => !q.ready && p !== ROOM.phones[0]).length,
    row = ([p, q]) =>
      `<span class="${p === ROOM.me ? "me" : ""}${q.out ? " out" : ""}${q.ready || p === ROOM.phones[0] ? " ok" : ""}"><i style="background:${hex((flagBy(q.flag) || FLAGS[0]).color)}"></i>${callIt(CARS[q.car] || CARS[0], q.nick)}<u></u></span>`;
  $("party").innerHTML =
    code && (n || ROOM.tv) ? `<b>חדר <bdi dir="ltr">${code}</bdi></b>` + (n ? who.map(row).join("") : "") : "";
  $("roomList").innerHTML = who.map(row).join("");
  for (const id of ["party", "roomList"]) $(id).classList.toggle("many", who.length > 4);
  const bots = code && n ? ROOM.bots() : Math.max(1, G.bots),
    most = CARS.length - Math.max(1, ROOM.phones.length);
  $("botsN").textContent = bots;
  $("rivalsBtn").textContent =
    `${LEVELS[G.level].name}, ${bots === 0 ? "בלי בוטים" : bots === 1 ? "בוט אחד" : `${bots} בוטים`}`;
  $("rivalsBtn").classList.toggle("off", !lead);
  $("botsLess").disabled = bots <= (n ? 0 : 1);
  $("botsMore").disabled = bots >= most;
  const state =
    s === "full"
      ? "החדר מלא: כבר יש בו שמונה"
      : s === "wait"
        ? "מתחברים…"
        : s === "on"
          ? n
            ? `${n + 1} בחדר, ${wait ? `${wait} עוד בוחרים רכב` : "כולם בחרו רכב"}`
            : "מחכים לחברים…"
          : "";
  $("roomState").textContent = state;
  $("castState").textContent =
    s === "on" && ROOM.tv
      ? `מחובר לטלוויזיה ${code}`
      : s === "wait"
        ? "מתחברים…"
        : s === "on" && $("castCode").value === code
          ? "אין טלוויזיה עם הקוד הזה"
          : "";
  $("roomIn").style.display = code ? "" : "none";
  $("roomNew").style.display = $("roomType").style.display = code ? "none" : "";
  $("castStop").style.display = code && ROOM.tv ? "" : "none";
  if (code && $("roomCode").textContent !== code) {
    $("roomCode").textContent = code;
    drawQr($("roomQr"), new URL(`./?room=${code}`, location.href).href, 6);
  }
}
const moreBots = (d) => {
  G.bots = clamp((ROOM.friends() ? ROOM.bots() : Math.max(1, G.bots)) + d, 0, CARS.length - 1);
  store.set("bots", G.bots);
  ROOM.pick();
  roomUi();
};
$("botsLess").onclick = () => moreBots(-1);
$("botsMore").onclick = () => moreBots(1);
$("nick").value = G.nick;
$("nick").oninput = (e) => {
  G.nick = tidy(e.target.value);
  store.set("nick", G.nick);
  ROOM.pick();
  roomUi();
};
$("nick").onkeydown = (e) => {
  e.stopPropagation();
  if (e.key === "Enter") e.target.blur();
};
const sheet = (id, on) => {
    $(id).classList.toggle("open", on);
    if (on) roomUi();
  },
  field = (id, then) => {
    $(id).oninput = (e) => {
      const v = e.target.value.replace(/\D/g, "").slice(0, 4);
      e.target.value = v;
      if (v.length === 4) {
        then(v);
        e.target.blur();
      }
    };
    $(id).onkeydown = (e) => e.stopPropagation();
  };
$("friends").onclick = () => sheet("room", true);
$("roomX").onclick = () => sheet("room", false);
$("castBtn").onclick = () => {
  sheet("cast", true);
  CAST.ready().then((ok) => ($("castGo").style.display = ok ? "" : "none"));
};
$("castGo").onclick = () => {
  if (!ROOM.code) ROOM.join(randomCode(), true);
  CAST.show().catch((e) => {
    if ((e?.code ?? e) !== "cancel") $("castState").textContent = "השידור לא הצליח. לוחצים שוב";
  });
};
$("castX").onclick = () => sheet("cast", false);
$("roomNew").onclick = () => ROOM.join(randomCode(), true);
$("roomOut").onclick = $("castStop").onclick = () => {
  if (CAST.loading) CAST.hide();
  $("castCode").value = $("roomField").value = "";
  ROOM.leave();
};
$("castAddr").textContent = CAST.address;
field("roomField", (v) => ROOM.join(v));
field("castCode", (v) => ROOM.move(v));
$("roomShare").style.display = navigator.share ? "" : "none";
$("roomShare").onclick = () =>
  navigator
    .share({
      title: "המרוץ להגשמה",
      text: `בואו למרוץ! חדר ${ROOM.code}`,
      url: new URL(`./?room=${ROOM.code}`, location.href).href,
    })
    .catch(() => {});
if (location.pathname.startsWith("/extras/")) $("friends").style.display = $("castBtn").style.display = "none"; // the app's own address has no rooms
roomReady = true;
roomUi();
if (!TV && /^\d{4}$/.test(Q.get("room") || "")) {
  ROOM.join(Q.get("room"));
  if (!G.nick) sheet("room", true);
  history.replaceState(null, "", location.pathname + location.search.replace(/[?&]room=\d+/, "").replace(/^&/, "?"));
}
window.__kart = {
  FILM,
  ROADSIDE,
  FLY,
  useTrack,
  land: () => land,
  CAST,
  ROOM,
  TV: () => TV,
  podium,
  LAB,
  G,
  T,
  S,
  F,
  CAM,
  start,
  step,
  R,
};
const fly = async () => {
  sheet("tracks", false);
  await useTrack(G.track);
  keys.clear();
  setMode("fly");
  FLY.start();
};
$("flyBtn").onclick = fly;
$("flyX").onclick = menu;
$("trackBtn").onclick = () => sheet("tracks", true);
$("rivalsBtn").onclick = () => sheet("rivals", true);
$("rivalsX").onclick = () => sheet("rivals", false);
$("tracksX").onclick = () => sheet("tracks", false);
if (!TV) {
  menu();
  pickTrack(Q.get("track") || G.track);
}
if (Q.has("fly")) fly();
if (Q.has("lab")) useTrack("mat1").then(() => LAB.start());
requestAnimationFrame(frame);
