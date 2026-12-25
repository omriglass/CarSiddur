// The garage: five upgrades under an open bonnet, and everything that makes a car look like yours. The camera goes to whatever is chosen; what one only looks at is put on the
// car to try, and comes off again when it is not bought. Money and parts: career.js. The room: scene/workshop.js. What there is to buy: race/mods.js.
import { CARS } from "../race/sim.js";
import { DECAL_COLOURS, LOOKS, MOST, PRISM, STICKERS, STYLES, TUNE, clean, gains } from "../race/mods.js";
import { drawCarModel, glowOf } from "../engine/carkit.js";
import { makeWorkshop } from "../scene/workshop.js";
import { makeFitting } from "../scene/fitting.js";
import { SHEET, SHEET_URL, SIZE } from "../engine/stickers.js";
import * as A from "../sound/audio.js";
import { $, S, clamp, hex, lerp, pic, toStage, ui } from "./page.js";
import { G, R, env, models } from "./game.js";
import { CAREER, has, modsOf, nextPrice, optionOf, stick, tone, tune, wear } from "./career.js";
import { setMode } from "./rounds.js";

export const SHOP = makeWorkshop(R);
const fitting = makeFitting(R, (name) => A.sfx[name]?.());
/** The tabs, in the order one builds a car: first what makes it fast, then paint, body, light. */
const TABS = ["engine", "p", "f", "d", "s", "b", "r", "k", "w", "n", "t", "g", "l", "x", "o"];
/** From where each is best seen: [spot of the car, degrees from the nose to its left, metres away, how high]. */
const VIEW = {
  engine: ["bonnet", 24, 2.9, 2.55],
  p: ["mid", 38, 6.4, 1.7],
  f: ["mid", 52, 5.6, 1.5],
  d: ["mid", 64, 5.8, 1.6],
  s: ["tail", 148, 4.2, 2.2],
  b: ["nose", 24, 3.7, 1.05],
  r: ["back", 157, 3.7, 1],
  k: ["side", 66, 4.4, 0.95],
  w: ["wheel", 58, 2.6, 0.75],
  n: ["wheel", 64, 2.4, 0.7],
  t: ["mid", 70, 4.8, 1.55],
  g: ["glass", 172, 2.7, 1.75],
  l: ["mid", 40, 6, 0.95],
  x: ["back", 152, 3.6, 0.9],
  o: ["roof", 44, 4.7, 2.7], // prettier-ignore
};
const Z = {
  on: false,
  tab: "engine",
  zone: 0,
  trial: null,
  job: null, // the work that is being done just now (scene/fitting.js)
  open: 0,
  a: 0.6,
  cam: null,
  turn: 0,
  up: 0,
  car: 0,
  burst: 0,
  t: 0,
  back: null,
  chapter: 0,
};
const el = $("garage");
el.innerHTML = `<div class="gTop"><button class="alt back" data-act="back" aria-label="חזרה">${pic("back")}</button><div class="gCar"><button class="alt back" data-act="prev" aria-label="הרכב הקודם">${pic("back")}</button><b></b><button class="alt back" data-act="next" aria-label="הרכב הבא">${pic("back")}</button></div><div class="money"><i>₪</i><b></b></div></div><div class="gSide"></div><div class="gPanel"><div class="gTabs"></div><div class="gRow"><div class="gList"></div><div class="gDo"></div></div></div>`;
const [top, sideBox, tabs, list, act] = [".gTop", ".gSide", ".gTabs", ".gList", ".gDo"].map((q) => el.querySelector(q));
const car = () => CARS[Z.car];
/** ההגשמה stays as everybody's parts made it. */
const tabsOf = () => (car().prize ? TABS.filter((k) => /^(engine|w|n|g|l|x)$/.test(k)) : TABS);
const worn = () => modsOf(Z.car);
const shekel = (n) => n.toLocaleString("he-IL");

/** Rows that are longer than the screen are pulled with a finger or the mouse, also when the whole stage lies on its side. */
export function pull(box) {
  let from = null;
  box.addEventListener("pointerdown", (e) => (from = { x: toStage(e).x, s: box.scrollLeft, moved: false }));
  addEventListener("pointermove", (e) => {
    if (!from) return;
    const d = toStage(e).x - from.x;
    if (Math.abs(d) > 7) from.moved = true;
    if (from.moved) box.scrollLeft = from.s - d;
  });
  addEventListener("pointerup", () => setTimeout(() => (from = null), 0));
  addEventListener("pointercancel", () => (from = null));
  box.addEventListener("click", (e) => from?.moved && (e.stopPropagation(), e.preventDefault()), true);
  box.addEventListener("wheel", (e) => (box.scrollLeft -= e.deltaY + e.deltaX), { passive: true });
}
pull(tabs);
pull(list);

function paintTop() {
  top.querySelector(".gCar b").textContent = car().name;
  top.querySelector(".money b").textContent = shekel(CAREER.money);
  el.querySelectorAll(".gCar button").forEach((b) => (b.style.visibility = ui.carLocked?.() ? "hidden" : ""));
}
/** Five bars, on the same scale as in the menu: amber = the car itself, green = what was done to it, pale = what the chosen step would add. */
function paintSide() {
  const now = worn();
  const next = clean(now);
  if (Z.tab === "engine" && next.e[Z.zone] < 3) next.e[Z.zone]++;
  const [a, b] = [gains(now), gains(next)];
  const C = car();
  const share = (v) => clamp(v / 8.2, 0.03, 1) * 100;
  sideBox.innerHTML =
    Z.tab === "engine"
      ? [["מהירות", "speed", C.speed], ["תאוצה", "accel", C.accel], ["פניות", "handling", C.handling], ["דחיפה", "push", 3], ["מיכל", "tank", 3]].map(([n, k, v]) => `<span>${n}${a[k] ? `<em>+${a[k].toFixed(1).replace(".0", "")}</em>` : ""}<u style="--o:${share(v)}%;--a:${share(v + a[k])}%;--b:${share(v + b[k])}%"></u></span>`).join("") // prettier-ignore
      : "";
}
function paintTabs() {
  tabs.innerHTML = tabsOf().map((k) => `<button data-tab="${k}" class="${k === Z.tab ? "sel" : ""}">${k === "engine" ? "ביצועים" : k === "g" ? "שמשה אחורית" : LOOKS[k].he}</button>`).join(""); // prettier-ignore
  tabs.querySelector(".sel")?.scrollIntoView({ block: "nearest", inline: "center" });
}
const swatch = (o) => (o.hex !== undefined ? `<i class="dab ${o.id === PRISM ? "prism" : ""}" style="--c:${o.hex === null ? "transparent" : hex(o.hex)}"></i>` : ""); // prettier-ignore
function paintList() {
  const id = car().id;
  if (Z.tab === "engine") {
    const { e } = worn();
    list.innerHTML = TUNE.map(
      (t, i) =>
        `<button data-zone="${i}" class="part ${i === Z.zone ? "sel" : ""}"><b>${t.he}</b><small>${t.what}</small><span class="pips">${[1, 2, 3].map((k) => `<i class="${k <= e[i] ? "on" : ""}"></i>`).join("")}</span></button>`,
    ).join("");
  } else if (Z.tab === "g") {
    const g = worn().g || [];
    list.innerHTML = STICKERS.map(({ id: q, he }) => {
      const [x, y, w, h] = SHEET[q];
      const k = Math.min(92 / w, 40 / h);
      return `<button data-stick="${q}" class="look ${g.includes(q) ? "sel" : ""}" aria-label="${he}" aria-pressed="${g.includes(q)}"><i class="thumb" style="width:${w * k}px;height:${h * k}px;background:url(${SHEET_URL}) ${-x * k}px ${-y * k}px/${SIZE[0] * k}px ${SIZE[1] * k}px"></i><small>${g.includes(q) ? "מודבק" : "חינם"}</small></button>`;
    }).join("");
  } else {
    const at = Z.trial ?? (worn()[Z.tab] || "");
    list.innerHTML =
      LOOKS[Z.tab].list
        .map((o, i, all) => {
          const style = o.style && o.style !== all[i - 1]?.style ? `<h4>${STYLES[o.style]}</h4>` : "";
          const locked = (o.from || 0) > CAREER.chapter && !has(id, Z.tab, o.id);
          const mine = has(id, Z.tab, o.id);
          return `${style}<button data-look="${o.id}" class="look ${o.id === at ? "sel" : ""} ${locked ? "locked" : ""}">${swatch(o)}<b>${o.he}</b><small>${locked ? (o.from > 4 ? "בסוף הסיפור" : `נפתח בפרק ${o.from + 1}`) : mine ? ((worn()[Z.tab] || "") === o.id ? "מורכב" : "שלך") : `${shekel(o.price)} ₪`}</small></button>`;
        })
        .join("") +
      (Z.tab === "d" && at
        ? `<span class="tones">${DECAL_COLOURS.map((o) => `<button data-tone="${o.id}" class="${(worn().c || "white") === o.id ? "sel" : ""}" aria-label="${o.he}">${swatch(o)}</button>`).join("")}</span>`
        : "");
  }
}
/** The one big button: buy, put on, or how much is missing. */
function paintAct() {
  const id = car().id;
  let [text, off, note] = ["", true, ""];
  if (Z.tab === "engine") {
    const t = TUNE[Z.zone];
    const lvl = worn().e[Z.zone];
    const price = nextPrice(id, Z.zone);
    if (price === null) [text, note] = ["מקסימום!", t.levels[3]];
    else {
      text = `שדרוג · ${shekel(price)} ₪`;
      note = t.levels[lvl + 1];
      off = price > CAREER.money;
      if (off) note = `חסרים ${shekel(price - CAREER.money)} ₪`;
    }
  } else if (Z.tab === "g") {
    const n = (worn().g || []).length;
    [text, off, note] = ["להוריד הכול", !n, Z.full ? "עד שלוש. קודם מורידים אחת" : `${n} מתוך ${MOST}`];
  } else {
    const at = Z.trial ?? (worn()[Z.tab] || "");
    const o = optionOf(Z.tab, at);
    if ((worn()[Z.tab] || "") === at) [text, note] = ["מורכב", o.he];
    else if ((o.from || 0) > CAREER.chapter && !has(id, Z.tab, at))
      [text, note] = ["נעול", o.from > 4 ? "מחכה בסוף הסיפור" : `נפתח בפרק ${o.from + 1} של הסיפור`];
    else if (has(id, Z.tab, at)) [text, off, note] = [at ? "להרכיב" : "להוריד", false, o.he];
    else {
      off = o.price > CAREER.money;
      text = `לקנות · ${shekel(o.price)} ₪`;
      note = off ? `חסרים ${shekel(o.price - CAREER.money)} ₪` : o.he;
    }
  }
  if (Z.job) [text, off, note] = ["עובדים…", true, ""];
  act.innerHTML = `<small>${note}</small><button class="go" data-act="buy" ${off ? "disabled" : ""}>${text}</button>`;
}
const paint = () => {
  paintTop();
  paintSide();
  paintTabs();
  paintList();
  paintAct();
};
/** Something was put on: it is sprayed, stuck, bolted or welded before one's eyes. from = the mods before. */
function installed(from) {
  Z.job = fitting(Z.tab, from, clean(worn()), models[car().id], TUNE[Z.zone].zone);
  Object.assign(Z, { turn: 0, up: 0 });
  Z.trial = null;
  paint();
  ui.pick?.(0); // the car in the menu, and what friends see
}
/** … and it is done: sparks, and a sound. */
function finished() {
  Z.job.end?.();
  Z.job = null;
  Z.burst = Z.tab === "g" ? 0 : 1;
  A.sfx.score?.();
  paint();
}
el.addEventListener("click", (e) => {
  const b = e.target.closest("button");
  if (!b) return;
  A.unlock();
  const d = b.dataset;
  const id = car().id;
  if (Z.job) {
    Z.job = null; // whoever is in a hurry does not have to watch
    paint();
    if (d.act === "buy") return;
  }
  if (d.tab) {
    Object.assign(Z, { tab: d.tab, full: false, trial: null, turn: 0, up: 0 });
    list.scrollLeft = 0;
    paint();
  } else if (d.zone) {
    Z.zone = +d.zone;
    Z.turn = 0;
    A.sfx.box?.();
    paint();
  } else if (d.look !== undefined) {
    Z.trial = d.look;
    A.sfx.box?.();
    paintList();
    paintAct();
  } else if (d.stick !== undefined || (d.act === "buy" && Z.tab === "g")) {
    const from = clean(worn());
    Z.full = !stick(id, d.stick || "");
    if (Z.full) {
      A.sfx.no?.();
      paintAct();
    } else installed(from);
  } else if (d.tone) {
    tone(id, d.tone);
    paintList();
    ui.pick?.(0);
  } else if (d.act === "buy") {
    const from = clean(worn());
    const ok = Z.tab === "engine" ? tune(id, Z.zone) : wear(id, Z.tab, Z.trial ?? "");
    if (ok) installed(from);
    else A.sfx.no?.();
  } else if (d.act === "back") close();
  else if (d.act === "prev" || d.act === "next") {
    ui.pick(d.act === "next" ? 1 : -1);
    Object.assign(Z, { car: G.car, trial: null, job: null });
    if (!tabsOf().includes(Z.tab)) Z.tab = "engine";
    paint();
  }
});
// a finger on the picture walks round the car
let hold = null;
$("stage").addEventListener("pointerdown", (e) => {
  if (Z.on && !e.target.closest("button,.gPanel")) hold = toStage(e);
});
addEventListener("pointermove", (e) => {
  if (!hold || !Z.on) return;
  const p = toStage(e);
  Z.turn -= ((p.x - hold.x) / S.w) * 5;
  Z.up = clamp(Z.up + ((p.y - hold.y) / S.h) * 3, -0.9, 2.2);
  hold = p;
});
for (const k of ["pointerup", "pointercancel"]) addEventListener(k, () => (hold = null));

/** back = where to go afterwards; tab = what to show first. */
export function openGarage(back = null, tab = "engine") {
  Object.assign(Z, { on: true, tab, trial: null, job: null, back, car: G.car, turn: 0, up: 0, cam: null, open: 0 });
  if (!tabsOf().includes(Z.tab)) Z.tab = "engine";
  setMode("garage");
  paint();
}
export function close() {
  Z.on = false;
  Z.job = null;
  A.motor(0, false);
  (Z.back || ui.menu)();
}
function look() {
  const m = clean(worn());
  if (Z.trial !== null && Z.tab !== "engine") {
    if (Z.trial) m[Z.tab] = Z.trial;
    else delete m[Z.tab];
  }
  return m;
}
const NOTHING = [0, 0, 0, 0];
export function drawGarage(dt) {
  Z.t += dt;
  const M = models[car().id];
  if (Z.job) {
    Z.job.step(dt);
    if (Z.job.done) finished();
  }
  const work = Z.job?.car();
  const mods = clean(work?.mods || look());
  const spots = { mid: [0, 0.62, 0], glass: M.back?.middle || M.addons.spots.back, ...M.addons.spots };
  const engine = Z.tab === "engine";
  Z.open += ((engine ? 1 : 0) - Z.open) * Math.min(1, dt * 4.5);
  Z.burst = Math.max(0, Z.burst - dt * 1.6);
  const bay = M.addons.bay(mods.e);
  let [spot, deg, far, high] = Z.job?.kind === "film" ? VIEW.d : Z.job?.kind === "wheels" ? VIEW.k : VIEW[Z.tab];
  if (Z.job?.kind === "mount") far += 0.7; // room for what flies in
  let at = spots[spot];
  if (engine) {
    const zone = TUNE[Z.zone].zone;
    at = bay.at[zone].slice();
    if (zone === "tyres") [deg, far, high] = [54, 2.8, 0.8];
    else at = at.map((v, i) => (v + [0, spots.bonnet[1] - 0.15, spots.bonnet[2]][i]) / 2);
  }
  // the panel covers the lower part of the picture: look a little below what is shown
  const a = (deg * Math.PI) / 180 + Z.turn + Math.sin(Z.t * 0.35) * 0.05;
  const goal = {
    pos: [at[0] * 0.4 + Math.sin(a) * far, Math.max(0.35, high + Z.up + 0.15), at[2] * 0.75 + Math.cos(a) * far],
    target: [at[0], at[1] + 0.15 - far * 0.115, at[2]],
  };
  if (!Z.cam) Z.cam = { pos: [Math.sin(a) * 9, 3.4, Math.cos(a) * 9], target: goal.target.slice() };
  const k = 1 - Math.exp(-dt * 4.2);
  for (const n of ["pos", "target"]) Z.cam[n] = Z.cam[n].map((v, i) => lerp(v, goal[n][i], k));
  Z.cam.pos[0] = clamp(Z.cam.pos[0], -10, 10);
  Z.cam.pos[2] = clamp(Z.cam.pos[2], -8, 8);

  R.cold = 0;
  R.hole = null;
  R.tilt = 0;
  env.land = false;
  const glow = glowOf(mods, Z.t);
  SHOP.light(Z.t, glow);
  R.begin({ ...Z.cam, fov: 0.62 }, { ...env, ...SHOP.air });
  const pulse = 0.5 + 0.5 * Math.sin(Z.t * 5);
  const lit = TUNE[Z.zone].zone;
  const tint = (n) => (engine && n === lit ? [1.35 + pulse * 0.9, 1.15 + pulse * 0.55, 0.75 + pulse * 0.1] : n === "room" || !engine ? [1, 1, 1] : [0.55, 0.57, 0.62]); // prettier-ignore
  const up = Z.open > 0.02;
  const dmg = up
    ? { L: NOTHING, R: NOTHING, M: [0, 0, 1, 0], W: NOTHING, dents: null, open: true, mirrors: [0, 0], hang: [{ part: "bonnet", pitch: -1.12 * Z.open }] } // prettier-ignore
    : null;
  const bounce = Math.sin(Z.burst * 9) * Z.burst * 0.05;
  SHOP.draw(
    0,
    (mirrored) =>
      drawCarModel(R, M, {
        x: 0,
        y: 0.15 - Math.abs(bounce) + (work?.lift || 0) - (Z.job?.sink() || 0),
        z: 0,
        yaw: 0,
        color: car().color,
        flag: mirrored ? null : G.flag,
        t: Z.t,
        wind: 0.1,
        steer: Z.tab === "w" || Z.tab === "n" || lit === "tyres" ? -0.7 : 0,
        mods,
        dmg,
        bay: up ? { groups: bay.groups, tint, lift: work?.bay } : null,
        wipe: work?.wipe,
        fit: work?.fit,
        wheelsOut: work?.wheelsOut,
        spin: work?.spin,
      }),
    glow || undefined,
  );
  // light on what is chosen, sparks when it is put on, and the flame to try
  const spr = (p, size, c, al) => R.sprite(p[0], p[1] + 0.15, p[2], size, size, 0, c, al, true);
  if (engine) {
    const p = bay.at[lit];
    spr(p, 0.55 + pulse * 0.12, [1, 0.72, 0.25], 0.16 + pulse * 0.12);
    if (lit === "tyres") for (const z of M.zs) spr([M.addons.wide, M.spec.wheel.r, z], 0.5, [1, 0.72, 0.25], 0.18 + pulse * 0.15); // prettier-ignore
  }
  Z.job?.draw();
  if (Z.burst > 0)
    for (let i = 0; i < 46; i++) {
      const u = 1 - Z.burst;
      const [b, c] = [i * 2.4, 0.5 + ((i * 37) % 10) / 9];
      const p = [
        at[0] + Math.cos(b) * u * c * 1.6,
        at[1] + 0.1 + Math.sin(i * 1.7) * u + u * (1 - u) * 2.2 * c,
        at[2] + Math.sin(b) * u * c * 1.6,
      ];
      spr(p, 0.05 + (i % 3) * 0.02, i % 2 ? [1, 0.85, 0.4] : [1, 0.55, 0.2], Z.burst);
    }
  if (Z.tab === "x") {
    const c = glowFlame(mods.x);
    const roar = Z.job ? 2.4 : 1;
    const [, y, z] = spots.back;
    for (const e of [-1, 1])
      for (let i = 0; i < 7; i++) spr([e * M.addons.wide * 0.55, y - 0.18, z - 0.08 - i * 0.13 * roar * (0.8 + Math.random() * 0.4)], (0.2 - i * 0.02) * roar ** 0.5, i < 2 ? c.map((v) => 0.45 + v * 0.55) : c, 0.75 - i * 0.09); // prettier-ignore
  }
  R.end();
  R.day = [1, 1, 1];
  R.lampCount = 0;
}
const glowFlame = (id) => {
  const h = LOOKS.x.list.find((o) => o.id === (id || "")).hex;
  return [(h >> 16) / 255, ((h >> 8) & 255) / 255, (h & 255) / 255];
};
Object.assign(ui, { openGarage, drawGarage, SHOP });
