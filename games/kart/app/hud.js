import { paceSign } from "./pace.js";
import { RULES } from "../race/rules.js";
import { INFO, ITEMS, POWERS } from "../race/powers.js";
import { buildDash } from "./dash.js";
import { $, clamp, fmt, hex } from "./page.js";
import { T, G } from "./game.js";
import { by, inp, nameOfKey } from "./input.js";
import { say } from "./messages.js";
import { ghostAt, ghostTimeAt } from "./rounds.js";
import { wipe } from "./windscreen.js";
import { ICON } from "./view.js";

let DASH = buildDash($("speed"));
let dashFor = 180;
let still = 0;
/** The name of the place one comes to, for a few seconds. */
function whereSign() {
  const c = G.me;
  // a way of its own has names of its own
  const C = c.s > T.len ? T.cuts[T.at(c.s).cut - 1] : null;
  const own = C && (C.names || (C.fork && [[20, C.name]]));
  const at = own ? c.s - C.s0 : T.flat(c.s);
  const near = (own || T.names || T.def.land?.names || []).find(([s]) => at >= s && at < s + 130);
  const show = near && !c.done && c.t > 1 ? near[1] : "";
  if (show === G.shown.where) return;
  G.shown.where = show;
  if (show) $("where").textContent = show;
  $("where").classList.toggle("on", !!show);
}
/** Something is new here: it jumps up and settles. */
export const bounce = (el, from = 1.5) =>
  el.animate?.([{ transform: `scale(${from})` }, { transform: "scale(1)" }], { duration: 200, easing: "cubic-bezier(.16,.9,.25,1)" }); // prettier-ignore
/** Write into the page only what has changed. */
const set = (id, v, f = (el, x) => (el.textContent = x)) => {
  if (G.shown[id] !== v) {
    G.shown[id] = v;
    f($(id), v);
  }
};
let MB_, ms;
export const map = $("map"),
  mc = map.getContext("2d");
export function mapFrame() {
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
G.onTrack = () => {
  mapFrame();
  const max = T.def.fast ? 400 : 180;
  if (max !== dashFor) DASH = buildDash($("speed"), (dashFor = max));
};
// x grows to the left when looking along +z, so the map mirrors x to match what the driver sees
const mp = (x, z) => [112 - (x - (MB_.x0 + MB_.x1) / 2) * ms, 88 - (z - (MB_.z0 + MB_.z1) / 2) * ms];
/** The road itself is drawn once for every track, the cars twenty times a second. */
let roadOf = null;
let road = null;
let drawnAt = 0;
function drawRoad() {
  road = document.createElement("canvas");
  road.width = 224;
  road.height = 176;
  const g = road.getContext("2d");
  const line = (pts, shut) => {
    pts.forEach((p, i) => {
      const [x, y] = mp(p.x, p.z);
      if (i) g.lineTo(x, y);
      else g.moveTo(x, y);
    });
    if (shut) g.closePath();
  };
  g.beginPath();
  line(T.pts, !T.open);
  for (const C of T.def.toy ? [] : T.cuts) line(C.pts, false); // on a toy track that one is for whoever finds it
  g.lineJoin = "round";
  for (const [w, c] of [
    [14, "#0a0e1a"],
    [6.5, "#fff"],
  ]) {
    g.lineWidth = w;
    g.strokeStyle = c;
    g.stroke();
  }
  if (!T.open) startMark(g, mp(T.pts[0].x, T.pts[0].z), mp(T.pts[4].x, T.pts[4].z));
}
/** Where a lap begins: a chequered bar across the road, and an arrow the way one drives. */
export function startMark(g, a, b, size = 1) {
  g.save();
  g.translate(...a);
  g.rotate(Math.atan2(b[1] - a[1], b[0] - a[0]));
  g.scale(size, size);
  g.fillStyle = "#0a0e1a";
  g.fillRect(-6.5, -14.5, 13, 29);
  for (let i = 0; i < 2; i++)
    for (let k = 0; k < 5; k++) {
      g.fillStyle = (i + k) % 2 ? "#0a0e1a" : "#fff";
      g.fillRect(-5 + i * 5, -12.5 + k * 5, 5, 5);
    }
  g.beginPath();
  g.moveTo(11, -7.5);
  g.lineTo(23, 0);
  g.lineTo(11, 7.5);
  g.closePath();
  g.fillStyle = "#ff6410";
  g.strokeStyle = "#0a0e1a";
  g.lineWidth = 3;
  g.stroke();
  g.fill();
  g.restore();
}
export function drawMap(always = false) {
  if (!always && G.t - drawnAt < 0.05 && G.t >= drawnAt) return;
  drawnAt = G.t;
  if (roadOf !== T.pts) {
    roadOf = T.pts;
    drawRoad();
  }
  mc.clearRect(0, 0, 224, 176);
  mc.drawImage(road, 0, 0);
  const dot = (o, col, r, edge = "#0a0e1a") => {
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
export function hud() {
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
  set("speed", c.back ? "R" : "", (el, v) => (el.dataset.gear = v));
  set("drift", (inp.drift ? "on" : "") + (c.level ? " l" + c.level : ""), (el, v) => (el.className = "hud " + v));
  // who has a gas pedal and has not found it yet is told which one it is
  still = by.with !== "touch" && G.count <= 0 && !c.done && c.v < 1 && !inp.gas && !inp.brake ? still + 1 : 0;
  const pedal = still > 50 ? `${nameOfKey("gas")} · גז` : "";
  if (G.solo) {
    if (pedal) say(pedal, 300, true);
    if (!c.done && c.t > 3 && G.t - G.gapT > 0.3) {
      G.gapT = G.t;
      const d = c.t - ghostTimeAt(c.prog),
        el = $("gap");
      el.textContent = `${d <= 0 ? "לפני" : "אחרי"} הבבואה ב־${Math.abs(d).toFixed(1)} שנ׳`;
      el.className = "tag hud " + (d <= 0 ? "good" : "bad");
    }
  } else {
    set("place", c.place, (el, v) => {
      el.innerHTML = `<b>${v}</b><small>מתוך ${race.cars.length}</small>`;
      el.dataset.n = v;
      if (c.t > 1) bounce(el.firstChild);
    });
    const roll = c.roll > 0 && !(c.item in POWERS) ? ROLL[Math.floor(G.t * 14) % ROLL.length] : c.item,
      gold = roll in POWERS;
    set("item", (roll || "") + (c.roll > 0 ? "~" : ""), (el) => {
      el.className = "hud" + (roll ? " has" : "") + (gold ? " gold" : "");
      el.style.setProperty("--pic", roll ? `url(${ICON[roll]})` : "none");
      el.innerHTML = `<i></i><span>${roll && c.roll <= 0 ? INFO[roll].he : ""}</span>`;
      if (roll && c.roll <= 0) bounce(el.firstChild, 1.35);
    });
    set("fuel", `${c.fuel}${c.nitro > 0 ? "!" : ""}`, (el) => {
      el.className = "hud" + (c.fuel ? " has" : "") + (c.nitro > 0 ? " burn" : "");
      if (c.fuel > had) bounce(el.firstElementChild, 1.2);
      had = c.fuel;
    });
    // in colour only what can be burnt now; a portion that good driving is still filling is a pale shadow until it is whole
    set("fuelFill", c.fuel, level);
    set("fuelSoon", Math.round(Math.min(3, c.fuel + (c.batt || 0)) * 20) / 20, level);
    // only what the thumb has to do, and only when it is time to do it
    const looks = race.fishes.some((h) => h.by !== race.me && h.t > RULES.fish.chant - 0.5);
    const w = looks ? "לא לזוז!" : (G.warn && callFor(G.warn)) || pedal;
    set("warn", w || "", (el) => {
      el.className = "hud" + (w ? " on now" : "");
      if (w) el.querySelector("b").textContent = w;
    });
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
  paceSign();
  whereSign();
  drawMap();
}
let had = 0; // so many portions there were
let tops = []; // how high none, one, two and three portions stand in the can
const level = (el, v) => {
  const [a, b] = [tops[Math.floor(v)], tops[Math.ceil(v)]];
  el.style.transform = `translateY(${a + (b - a) * (v % 1) - 5}px)`;
};
const ROLL = Object.keys(ITEMS);
/** The word for a danger, once it is near enough; most dangers one sees, and need none. */
function callFor(w) {
  if (w.kind === "police") return w.t < 1.2 ? "דלק!" : "";
  return w.jump && w.t < 0.5 ? "קפיצה!" : "";
}
/** The fuel gauge is the outline of what you collect, a jerrycan or a barrel, and fills with it. */
const SHAPE = {
  petrol: [
    "M10 22h26v-7h10v7h2a6 6 0 0 1 6 6v30a6 6 0 0 1-6 6H16a6 6 0 0 1-6-6z",
    '<path d="M18 30l28 28M46 30 18 58"/>',
    "M14 22v-9h19v9",
    "#ff3026",
    [65, 50, 36, 5], // three equal parts of what one sees
  ],
  diesel: [
    "M12 12q20-8 40 0v10q3 1 0 3v13q3 1 0 3v13q3 1 0 3v3q-20 8-40 0v-3q-3-2 0-3V41q-3-2 0-3V25q-3-2 0-3z",
    '<path d="M12 12q20 7 40 0"/>',
    "",
    "#ffb21e",
    [65, 45, 25, 5],
  ],
};
export function buildGauge(f) {
  const [d, inner, handle, col, at] = SHAPE[f];
  tops = at;
  $("fuel").innerHTML =
    `<svg viewBox="0 0 64 68"><clipPath id="can"><path d="${d}"/></clipPath><path d="${d}${handle}" fill="none" stroke="#0a0e1a" stroke-width="10" stroke-linejoin="round"/><path d="${d}${handle}" fill="none" stroke="#fff" stroke-width="5" stroke-linejoin="round"/><path d="${d}" fill="#1a2133"/><g clip-path="url(#can)"><rect id="fuelSoon" x="0" y="5" width="64" height="62" fill="#fff" opacity=".2"/><g id="fuelFill"><rect x="0" y="5" width="64" height="62" fill="${col}"/></g><path d="M0 ${at[1]}h64M0 ${at[2]}h64" stroke="#0a0e1a" stroke-width="3"/></g><g fill="none" stroke="#fff" stroke-width="2.500" opacity=".3">${inner}</g></svg><span>${f === "diesel" ? "סולר" : "בנזין"}</span>`; // prettier-ignore
}
