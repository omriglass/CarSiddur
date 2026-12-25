import { clearDamage } from "./damage.js";
import { angDiff } from "../race/track.js";
import { DT } from "../race/sim.js";
import { RULES, newRace, stepRace, highY, ahead } from "../race/race.js";
import { tidy } from "../net/mp.js";
import { nameOf } from "../net/director.js";
import * as A from "../sound/audio.js";
import { $, stage, clamp, lerp, store, fmt, ui } from "./page.js";
import { F, T, trackId, dark, wet, G, canNight, useTrack, flagBy, WORLDS } from "./game.js";
import { FRIENDS, LEVEL_PAY, earn, modsOf, prize } from "./career.js";
import { dressUp } from "../race/mods.js";
import { FLY, ROOM, CAST, FILM, LAB } from "./services.js";
import { clearMarks, after } from "./particles.js";
import { press, readInput, releaseAll, steering, wakeTilt } from "./input.js";
import { levelTilt } from "./tilt.js";
import { LESSON, lesson } from "./school.js";
import { say, react } from "./messages.js";
import { readySplats } from "./windscreen.js";
import { POD } from "./view.js";
import { canReplay, forget, play, remember, stop } from "./replay.js";
import { hud, buildGauge } from "./hud.js";

const REC = 6; // a sample of the run every 6 steps = 10 a second
const bestKey = () => `best2.${trackId}`;
/** The best run on this road; null when it was driven before the start was moved. */
const bestRun = () => {
  const b = store.get(bestKey(), null);
  const p = T.on(T.start);
  return b?.pts?.length && Math.hypot(b.pts[0][0] - p.x, b.pts[0][1] - p.z) < 80 ? b : null;
};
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
/** At "go" the way the phone is held means straight ahead. */
export const off = () => steering.way === "tilt" && levelTilt();
/** From one place to another: three bands cut over the picture. */
const bands = document.createElement("div");
bands.id = "sweep";
bands.innerHTML = "<i></i><i></i><i></i>";
stage.append(bands);
export function sweep() {
  if (G.tv || document.getElementById("splash").style.display !== "none" || matchMedia("(prefers-reduced-motion: reduce)").matches) return; // prettier-ignore
  bands.style.display = "block";
  [...bands.children].forEach((b, i) => {
    const a = b.animate([{ transform: "translateX(0) skewX(-14deg)" }, { transform: "translateX(-165%) skewX(-14deg)" }], { duration: 340, delay: 30 + (2 - i) * 45, easing: "cubic-bezier(.6,0,.35,1)", fill: "both" }); // prettier-ignore
    if (!i) a.onfinish = () => (bands.style.display = "none");
  });
}
export function setMode(m) {
  if (m !== G.mode && !(G.mode === "race" && /end|podium/.test(m))) sweep();
  G.mode = m;
  if (m !== "fly") FLY.stop();
  stop();
  stage.className =
    (m === "fly" || m === "garage" || m === "story"
      ? m
      : m === "race"
        ? "race"
        : m === "end"
          ? "race end"
          : m === "podium"
            ? "race end podium"
            : "menu") +
    (G.solo ? " solo" : "") +
    (G.tale ? " tale" : "") +
    (LESSON.on ? " lessonOn" : "");
  if (m !== "race") {
    G.shown = {};
    $("where").classList.remove("on");
    if (m !== "end") for (const id of ["mud", "haze", "flash"]) $(id).style.opacity = 0;
    A.motor(0, false);
    releaseAll();
  }
}
/** m = a race whose grid is given: with friends (the same cars, places and chance on every phone), or a challenge of the story (G.tale). slot = my place on it. */
export function start(solo = false, m = null, slot = 0) {
  if (!m) G.tale = null;
  const want = m ? m.track || "mat1" : G.track;
  const night = !!(m ? m.night : G.night) && canNight(want);
  const rain = !!(m ? m.rain : G.rain) && canNight(want);
  if ((want !== trackId || night !== dark || rain !== wet) && !LAB.on) {
    const ready = want === "mat1" || WORLDS.has(want, night, rain);
    return void Promise.resolve(ready ? 0 : window.splash?.on(ui.shortName?.(want)))
      .then(() => useTrack(want, night, rain, true))
      .catch(() => say("המסלול לא נטען. כדאי לרענן", 4000, true))
      .finally(() => window.splash?.off())
      .then(() => {
        if (want === trackId && (!m || G.tale || (ROOM.race && !ROOM.race.out))) {
          say("", 0);
          start(solo, m, slot);
          if (!G.tale) ROOM.begun();
        }
      });
  }
  for (const id of ["room", "cast", "tracks", "rivals", "help", "steer", "welcome", "talk", "prize"])
    $(id).classList.remove("open");
  G.solo = solo;
  G.net = !!m && !G.tale;
  G.race = m
    ? Object.assign(
        newRace(T, {
          grid: m.grid,
          slot,
          people: m.people || m.grid.flatMap((k, i) => (m.owner[i] ? [i] : [])),
          mods: m.mods || [],
          rivals: m.rivals,
          seed: m.seed,
          level: m.level,
        }),
        { seed: m.seed, level: m.level },
      )
    : newRace(
        T,
        solo
          ? { me: G.car, grid: [G.car], solo: true }
          : { me: G.car, seed: Date.now() % 1e9, level: G.level, bots: Math.max(1, G.bots) },
      );
  // alone: my car as it stands in the garage, the others more dressed up the harder they are
  if (!m) {
    const how = { easy: 0.1, mid: 0.2, hard: 0.35, wild: 0.6 }[G.level];
    G.race.cars.forEach((c, i) => {
      if (i === G.race.me) c.mods = modsOf(G.car);
      else if (!LAB.on) c.mods = dressUp(G.race.seed + i * 31, how);
    });
  }
  G.race.auto = G.auto;
  G.me = G.race.cars[G.race.me];
  G.race.cars.forEach((c, i) => (c.flag = m ? flagBy(m.flags[i]) : c === G.me ? G.flag : flagBy(c.spec.flag)));
  G.race.cars.forEach((c, i) => (c.nick = m ? tidy(m.names[i]) : c === G.me ? G.nick : ""));
  G.ghost = solo ? bestRun() || botGhost() : null;
  G.vis = G.race.cars.map(() => ({ spin: 0 }));
  clearDamage();
  forget();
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
  document.activeElement?.blur?.(); // or a key would press the button one came from
  G.was.clear();
  clearMarks();
  G.warn = null;
  $("feed").textContent = "";
  buildGauge(G.me.spec.fuel);
  setMode("race");
  wakeTilt();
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
  G.shown = {};
  hud();
}
export function finish() {
  const c = G.me;
  G.ended = true;
  if (G.solo) {
    const old = bestRun(),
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
        if (G.solo) return setMode("end");
        const next = () => (G.net ? say("מחכים שכולם יסיימו", 1e6, true) : podium());
        say("", 0);
        if (canReplay()) play(next);
        else next();
      }
    },
    T.open && !G.solo ? (canReplay() ? 3600 : 6500) : 1500,
  ); // a real road ends somewhere worth a look
}
/** The others drive home without pictures, so that the table is complete; then the first three go up. */
export function podium(list) {
  stop();
  const R0 = G.race,
    me = G.me;
  if (list) {
    if (!list.length || !R0) return ui.menu();
    for (const [i, t] of list) R0.cars[i].doneAt = t ?? undefined;
    const k = list.findIndex(([i]) => i === R0.me);
    $("eT").textContent = k === 0 ? "מקום ראשון!" : `מקום ${k + 1}`;
  } else for (let n = 0; n < 60 * 40 && R0.done.length < R0.cars.length; n++) stepRace(R0, {}, F);
  const L = list
    ? list.map(([i]) => R0.cars[i])
    : R0.cars.slice().sort((a, b) => (a.doneAt ?? 1e9) - (b.doneAt ?? 1e9) || b.prog - a.prog);
  $("eP").innerHTML =
    `<span class="table">${L.map((q, i) => `<span class="${q === me ? "me" : ""}"><b>${i + 1}</b><em>${nameOf(q)}</em><bdi dir="ltr">${q.doneAt ? fmt(q.doneAt) : ""}</bdi></span>`).join("")}</span>`;
  if (G.tale) ui.taleEnd(L);
  else if (!LAB.on && !G.auto) {
    // with friends: by the level of the room, the same on every phone, and twice as much
    const pay = prize(L.indexOf(me) + 1, L.length, T.run * (T.open ? 1 : T.laps), LEVEL_PAY[R0.level || G.level]);
    const won = G.net ? Math.max(FRIENDS.least, pay * FRIENDS.times) : pay;
    earn(won);
    $("eP").innerHTML += `<span class="won">הרווחת ${won.toLocaleString("he-IL")} ₪ למוסך</span>`;
  }
  POD.start(
    L.slice(0, 3).map((q) => {
      const i = R0.cars.indexOf(q);
      return { i, mine: q === me, spec: q.spec, flag: q.flag, nick: q.nick, mods: q.mods, dmg: G.vis[i]?.dmg };
    }),
    G.tale ? 3.1 : undefined,
  );
  CAST.podium(POD.list);
  say("", 0);
  setMode("podium");
  ui.roomUi();
  ui.refit?.();
}
/** What is remembered of the last moment, before the next one comes. */
export function before(R0, dt) {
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
      if (G.tv || G.n % 4 === 0) (v.trail ||= []).push({ x: c.x, y: highY(c, F), z: c.z, yaw: c.th });
      if (v.trail?.length > 9) v.trail.shift();
    } else v.trail = null;
  });
  G.was.clear();
  for (const h of [...R0.shots, ...R0.hazards, ...R0.minis, ...R0.patrols, ...R0.hooks])
    G.was.set(h.id, { x: h.x, z: h.z, y: h.y, th: h.th });
}
export function step() {
  const R0 = G.race;
  if (G.net) ROOM.before();
  before(R0, DT);
  if (!G.me.done && G.n++ % REC === 0 && G.solo) G.rec.push(pt(G.me));
  const ev = stepRace(R0, LESSON.on ? LESSON.q : readInput(), F);
  press.item = press.fuel = false;
  react(ev);
  ev.forEach(FILM.event);
  remember(ev);
  after();
  lesson(ev);
  if (G.tale) ui.taleStep(ev);
  CAST.step(ev);
  if (G.net) ROOM.after(ev);
}
/** A car swap is drawn as a dash along the road, each car on its own side, although the rules move both at once. */
const GLIDE = 0.5;
export function glide(a, c, side) {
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
export function dash(o, v) {
  const q = v.glide;
  if (!q) return o;
  q.now = o;
  const e = q.at(o),
    p = q.point(o, e),
    turn = angDiff(p.th, T.on(o.s).th);
  return Object.assign(o, { x: p.x, z: p.z, th: o.th + turn, mv: o.mv + turn });
}
export function ghostAt(t) {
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
export function ghostTimeAt(prog) {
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
