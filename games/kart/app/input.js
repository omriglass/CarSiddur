import * as A from "../sound/audio.js";
import { $, stage, S, toStage, ui } from "./page.js";
import { G } from "./game.js";
import { LAB } from "./services.js";
import { start } from "./rounds.js";

// ---------- input ----------
export const inp = { steer: 0, drift: false, brake: false },
  keys = new Set();
/** The steering thumb: its pointer, where it went down, how far it steers; the fingers on the jump side; the last flick upwards. */
export const thumb = { id: null, from: 0, steer: 0, drift: new Set(), flickY: 0, flickT: 0 };
export const RANGE = 58,
  press = { item: false, fuel: false };
stage.addEventListener("pointerdown", (e) => {
  A.unlock();
  if (e.target.closest("#labJump")) {
    thumb.drift.add(e.pointerId);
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
  if (p.x < S.w / 2 && thumb.id === null) {
    thumb.id = e.pointerId;
    thumb.from = p.x;
    thumb.flickY = p.y;
    thumb.flickT = performance.now();
    thumb.steer = 0;
    const pad = $("pad");
    pad.style.display = "block";
    pad.style.left = p.x + "px";
    pad.style.top = p.y + "px";
    knob();
  } else if (p.x >= S.w / 2) thumb.drift.add(e.pointerId);
});
addEventListener("pointermove", (e) => {
  if (e.pointerId !== thumb.id) return;
  const { x, y } = toStage(e),
    now = performance.now();
  let d = x - thumb.from;
  if (Math.abs(d) > RANGE) {
    thumb.from = x - Math.sign(d) * RANGE;
    d = Math.sign(d) * RANGE;
  } // the centre follows the thumb
  if (now - thumb.flickT > 140 || y > thumb.flickY) {
    thumb.flickY = y;
    thumb.flickT = now;
  } else if (thumb.flickY - y > 34) {
    press.fuel = true;
    thumb.flickY = -1e9;
  } // a quick flick up burns fuel
  const u = d / RANGE;
  thumb.steer = Math.sign(u) * Math.pow(Math.abs(u), 1.25);
  knob();
});
const up = (e) => {
  thumb.drift.delete(e.pointerId);
  if (e.pointerId === thumb.id) {
    thumb.id = null;
    thumb.steer = 0;
    $("pad").style.display = "none";
  }
};
addEventListener("pointerup", up);
addEventListener("pointercancel", up);
addEventListener("contextmenu", (e) => e.preventDefault());
addEventListener("blur", () => {
  keys.clear();
  thumb.drift.clear();
  thumb.id = null;
  thumb.steer = 0;
  $("pad").style.display = "none";
});
const knob = () => {
  $("knob").style.transform = `translateX(${thumb.steer * 50}px)`;
};
addEventListener("keydown", (e) => {
  if (/^Arrow|^Space$/.test(e.code)) e.preventDefault();
  if (e.repeat) return;
  A.unlock();
  keys.add(e.code);
  if (e.code === "Escape" && $("help").classList.contains("open")) {
    ui.help(false);
    return;
  }
  if (G.mode === "menu" && /^Arrow(Left|Right)$/.test(e.code)) ui.pick(e.code === "ArrowLeft" ? 1 : -1);
  if (LAB.on) return;
  if (e.code === "Enter") {
    if (G.mode === "menu" || G.mode === "podium") ui.go();
    else if (G.mode === "end") start(true);
  }
  if (e.code === "Escape" && G.mode !== "menu") ui.menu();
  if (e.code === "Space" && G.mode === "fly") $("flyGo").click();
  if (e.code === "KeyX" || e.code === "Enter") press.item = true;
  if (e.code === "ArrowUp" || e.code === "KeyW") press.fuel = true;
});
addEventListener("keyup", (e) => keys.delete(e.code));
export function readInput() {
  const l = keys.has("ArrowLeft") || keys.has("KeyA"),
    r = keys.has("ArrowRight") || keys.has("KeyD");
  inp.steer = l || r ? (r ? 1 : 0) - (l ? 1 : 0) : thumb.steer;
  inp.drift = thumb.drift.size > 0 || keys.has("Space") || keys.has("ShiftLeft") || keys.has("ShiftRight");
  inp.brake = keys.has("ArrowDown") || keys.has("KeyS");
  inp.item = press.item;
  inp.fuel = press.fuel;
  return inp;
}
