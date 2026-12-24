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
export function drawMap() {
  mc.clearRect(0, 0, 224, 176);
  mc.beginPath();
  T.pts.forEach((p, i) => {
    const [x, y] = mp(p.x, p.z);
    if (i) mc.lineTo(x, y);
    else mc.moveTo(x, y);
  });
  if (!T.open) mc.closePath();
  for (const C of T.def.toy ? [] : T.cuts)
    // that one is for whoever finds it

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
    "#23b455",
  ],
  diesel: [
    "M12 12q20-8 40 0v10q3 1 0 3v13q3 1 0 3v13q3 1 0 3v3q-20 8-40 0v-3q-3-2 0-3V41q-3-2 0-3V25q-3-2 0-3z",
    '<path d="M12 23q20 7 40 0M12 40q20 7 40 0M12 12q20 7 40 0"/>',
    "",
    "#f0a91c",
  ],
};
export function buildGauge(f) {
  const [d, inner, handle, col] = SHAPE[f];
  $("fuel").innerHTML =
    `<svg viewBox="0 0 64 68"><linearGradient id="tube"><stop offset="0" stop-color="#000" stop-opacity=".55"/><stop offset=".3" stop-color="#fff" stop-opacity=".4"/><stop offset=".55" stop-color="#fff" stop-opacity="0"/><stop offset="1" stop-color="#000" stop-opacity=".6"/></linearGradient><linearGradient id="steel" x2="0" y2="1"><stop offset="0" stop-color="#fff"/><stop offset=".45" stop-color="#98a2a8"/><stop offset=".55" stop-color="#59636a"/><stop offset="1" stop-color="#dde2e5"/></linearGradient><clipPath id="can"><path d="${d}"/></clipPath><path d="${d}" fill="#0c0f12cc"/><g clip-path="url(#can)"><g id="fuelFill"><rect x="0" y="5" width="64" height="62" fill="${col}"/><rect x="0" y="5" width="64" height="62" fill="url(#tube)"/><ellipse cx="32" cy="6" rx="30" ry="3.500" fill="#fff" opacity=".55"/></g><path d="M0 25h64M0 45h64" stroke="#000a" stroke-width="1.5"/><path d="M8 0h14v68H8z" fill="#fff" opacity=".16"/></g><g fill="none" stroke="#fff" stroke-width="2" opacity=".35">${inner}</g><path d="${d}${handle}" fill="none" stroke="#000" stroke-width="6" stroke-linejoin="round" opacity=".6"/><path d="${d}${handle}" fill="none" stroke="url(#steel)" stroke-width="3.600" stroke-linejoin="round"/></svg><span>${f === "diesel" ? "סולר" : "בנזין"}</span>`;
}
