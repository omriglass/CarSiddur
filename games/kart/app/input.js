// What the player presses: thumbs, tilting the phone, a keyboard or a controller (pad.js). On a phone there are three ways to steer: dragging the left thumb, tilting the
// phone, or two buttons on the left; the right side is always the same: a tap jumps, holding is the handbrake; the gas is always down.
// Who has keys or a controller has a gas pedal, a brake and a reverse gear instead. What was touched last counts.
import * as A from "../sound/audio.js";
import { $, clamp, stage, store, S, toStage, touch, ui } from "./page.js";
import { leaveMenu, pad, pollPad, pressAt } from "./pad.js";
import { bound, doing, nameFor } from "./bindings.js";
import { G } from "./game.js";
import { LAB } from "./services.js";
import { start } from "./rounds.js";
import { startTilt, stopTilt, tilt, tiltSteer } from "./tilt.js";

export const inp = { steer: 0, drift: false, brake: false, gas: undefined };
export const keys = new Set();
/** With what one plays now: "touch", "keys" or "pad". */
export const by = { with: "", sony: false };
const held = (k) => bound.keys[k].some((c) => keys.has(c));
/** What a button is called on what one plays with; "" on a phone. */
export const nameOfKey = (k) => (by.with === "touch" ? "" : nameFor(by.with, k));
/** The names on the buttons of the display. */
export function paintNames() {
  for (const k of ["drift", "item", "fuel"]) stage.style.setProperty("--key-" + k, JSON.stringify(nameOfKey(k)));
}
function playWith(what) {
  if (by.with === what && by.sony === pad.sony) return;
  by.with = what;
  by.sony = pad.sony;
  stage.dataset.with = what;
  paintNames();
  if (what === "touch") leaveMenu();
}
playWith(touch ? "touch" : "keys");
/** The left thumb: its pointer, where it went down, how far it steers, whether it brakes; the last flick upwards; the fingers on the right side, and whether one
 * came down since the last step: a quick tap between two pictures must not get lost. */
export const thumb = {
  id: null,
  from: 0,
  x: 0,
  steer: 0,
  brake: false,
  drift: new Set(),
  tap: false,
  flickY: 0,
  flickT: 0,
};
export const press = { item: false, fuel: false };
const RANGE = 58; // how far the thumb goes for full steering

/** The ways to steer; see steerBy. */
export const STEERING = {
  drag: { he: "גרירה", how: "גוררים את האגודל השמאלי ימינה ושמאלה, בכל מקום בצד שמאל" },
  tilt: { he: "הטיה", how: "מטים את הטלפון כמו הגה. האגודל השמאלי: לחיצה ארוכה בולמת" },
  keys: { he: "כפתורים", how: "שני כפתורים בצד שמאל: שמאלה וימינה" },
};
export const steering = { way: store.get("steer", "drag") in STEERING ? store.get("steer", "drag") : "drag" };
const show = () => {
  stage.dataset.steer = steering.way;
};
show();
/** Choose how to steer. Tilting needs a yes from the phone, so this must come from a touch; answers what is used from now on. */
export async function steerBy(way) {
  if (way === "tilt" && !(await startTilt())) return steering.way;
  if (way !== "tilt") stopTilt();
  steering.way = way;
  store.set("steer", way);
  show();
  return way;
}
/** Before a race: the sensor sleeps after a reload, and an iPhone wants a touch to wake it. */
export const wakeTilt = () => {
  if (steering.way === "tilt" && !tilt.on)
    startTilt().then((ok) => {
      if (ok) return;
      steering.way = "drag"; // no sensor today: the thumb always works
      show();
    });
};

function letGo() {
  thumb.id = null;
  thumb.steer = 0;
  thumb.brake = false;
  $("pad").style.display = "none";
  for (const id of ["goLeft", "goRight"]) $(id).classList.remove("on");
}
/** Nothing is pressed any more. */
export function releaseAll() {
  keys.clear();
  thumb.drift.clear();
  letGo();
}

/** Where the left thumb is now, and what that means. */
function steerWith(x, y, now) {
  thumb.x = x;
  if (now - thumb.flickT > 140 || y > thumb.flickY) {
    thumb.flickY = y;
    thumb.flickT = now;
  } else if (thumb.flickY - y > 34) {
    press.fuel = true; // a quick flick up burns fuel
    thumb.flickY = -1e9;
  }
  if (steering.way === "tilt") return;
  if (steering.way === "keys") {
    const box = $("goLeft").offsetLeft + $("goLeft").offsetWidth + 6;
    thumb.steer = x < box ? -1 : 1;
    $("goLeft").classList.toggle("on", thumb.steer < 0);
    $("goRight").classList.toggle("on", thumb.steer > 0);
    return;
  }
  let d = x - thumb.from;
  if (Math.abs(d) > RANGE) {
    thumb.from = x - Math.sign(d) * RANGE; // the centre follows the thumb
    d = Math.sign(d) * RANGE;
  }
  const u = d / RANGE;
  thumb.steer = Math.sign(u) * Math.abs(u) ** 1.25;
  $("knob").style.transform = `translateX(${thumb.steer * 3.2}rem)`;
}

stage.addEventListener("pointerdown", (e) => {
  A.unlock();
  if (e.target.closest("#labJump")) {
    thumb.drift.add(e.pointerId);
    thumb.tap = true;
    return;
  }
  leaveMenu();
  if (e.pointerType !== "mouse") playWith("touch");
  if (G.mode !== "race" || LAB.on || e.target.closest("button,#tune,#help")) return;
  e.preventDefault();
  const act = e.target.closest("[data-act]");
  if (act) {
    press[act.dataset.act] = true;
    return;
  }
  if (by.with !== "touch") return; // a mouse only presses buttons
  const p = toStage(e);
  if (p.x >= S.w / 2) {
    thumb.drift.add(e.pointerId);
    thumb.tap = true;
    return;
  }
  if (thumb.id !== null) return;
  const now = performance.now();
  Object.assign(thumb, {
    id: e.pointerId,
    from: p.x,
    steer: 0,
    flickY: p.y,
    flickT: now,
    brake: steering.way === "tilt",
  });
  if (steering.way === "drag") Object.assign($("pad").style, { display: "block", left: p.x + "px", top: p.y + "px" });
  steerWith(p.x, p.y, now);
});
addEventListener("pointermove", (e) => {
  if (e.pointerId !== thumb.id) return;
  const { x, y } = toStage(e);
  steerWith(x, y, performance.now());
});
const up = (e) => {
  thumb.drift.delete(e.pointerId);
  if (e.pointerId === thumb.id) letGo();
};
addEventListener("pointerup", up);
addEventListener("pointercancel", up);
addEventListener("contextmenu", (e) => e.preventDefault());
addEventListener("blur", releaseAll);

const typing = (e) => e.target.matches?.("input:not([type=range])");
addEventListener("keydown", (e) => {
  if (typing(e) && e.code !== "Escape" && e.code !== "Enter") return;
  if (/^Arrow|^Space$/.test(e.code) || (G.mode === "race" && doing("keys", e.code))) e.preventDefault();
  if (e.repeat) return;
  A.unlock();
  if (e.isTrusted) {
    keys.add(e.code);
    if (G.mode === "race" && doing("keys", e.code)) playWith("keys");
  }
  if (e.code === "Escape" && $("help").classList.contains("open")) return ui.help(false);
  const does = doing("keys", e.code);
  if (G.mode === "menu" && (does === "left" || does === "right")) ui.pick(does === "left" ? 1 : -1);
  if (LAB.on) return;
  if (e.code === "Enter" && (G.mode === "menu" || G.mode === "podium")) ui.go();
  else if (e.code === "Enter" && G.mode === "end") start(true);
  if (e.code === "Escape" && G.mode !== "menu") ui.menu();
  if (e.code === "Space" && G.mode === "fly") $("flyGo").click();
  if (does === "item") press.item = true;
  if (does === "fuel") press.fuel = true;
});
addEventListener("keyup", (e) => keys.delete(e.code));

/** The controller, once per picture. */
export function hearPad(dt) {
  const racing = G.mode === "race" && !LAB.on;
  const before = pad.at;
  const as = (code) => dispatchEvent(new KeyboardEvent("keydown", { code, bubbles: true, cancelable: true })); // what a key does already
  pollPad(dt, racing, (k) => {
    A.unlock();
    if (k === "leave") return as("Escape");
    if (racing) {
      if (ui.filming?.()) return as("Enter"); // it ends the replay
      const does = doing("pad", k);
      if (does === "drift") thumb.tap = true;
      if (does === "item") press.item = true;
      if (does === "fuel") press.fuel = true;
      return;
    }
    if (k === "a") pressAt();
    if (k === "b") as("Escape");
    if (k === "start") as("Enter");
    if ((k === "lb" || k === "rb") && G.mode === "menu") ui.pick(k === "lb" ? 1 : -1);
  });
  if (pad.at !== before) playWith("pad");
}
export function readInput() {
  if (by.with === "touch") {
    inp.steer = clamp(steering.way === "tilt" ? tiltSteer() : thumb.steer, -1, 1);
    inp.gas = undefined; // always down
    inp.brake = thumb.brake;
  } else if (by.with === "pad") {
    inp.steer = pad.steer;
    const deep = (k) => Math.max(...bound.pad[k].map(pad.value));
    inp.gas = deep("gas") < 0.06 ? 0 : Math.min(1, deep("gas") * 1.12);
    inp.brake = deep("brake") > 0.12;
  } else {
    inp.steer = (held("right") ? 1 : 0) - (held("left") ? 1 : 0);
    inp.gas = held("gas") ? 1 : 0;
    inp.brake = held("brake");
  }
  inp.drift =
    thumb.tap ||
    thumb.drift.size > 0 ||
    held("drift") ||
    (by.with === "pad" && bound.pad.drift.some((k) => pad.value(k) > 0.4));
  thumb.tap = false;
  inp.item = press.item;
  inp.fuel = press.fuel;
  return inp;
}
