// The show race: on a computer, when nobody has touched anything for a minute, eight cars race by themselves on one of the roads and the director of the TV films them (net/director.js),
// between two black bars, slowly when something happens. Any key, or the mouse, and the menu is back. F, or the small button on the front page, starts it at once.
import { SPECIALS } from "../race/powers.js";
import { angDiff } from "../race/track.js";
import { DT, FLEET, hopY } from "../race/sim.js";
import { highY, newRace, stepRace } from "../race/race.js";
import { dressUp } from "../race/mods.js";
import { makeDirector } from "../net/director.js";
import { ROADS } from "../maps/index.js";
import { Q, S, clamp, fmt, stage, touch, ui } from "./page.js";
import { F, G, R, T, WORLDS, canNight, flagBy, trackId, useTrack } from "./game.js";
import { CAST, LAB, ROOM } from "./services.js";
import { clearDamage } from "./damage.js";
import { after, clearMarks } from "./particles.js";
import { forget } from "./replay.js";
import { before, setMode } from "./rounds.js";
import { react } from "./messages.js";
import { benching } from "./bench.js";
import { draw } from "./view.js";

const IDLE = +Q.get("idle") || 60; // seconds
const LONG = 75; // so long one road is shown
const V = { on: false, busy: false, last: performance.now(), slow: 0, clock: 0, seen: [] };

const box = document.createElement("div");
box.id = "reel";
box.innerHTML = `<svg class="logo" viewBox="0 0 690 270"><use href="#logo"/></svg><b></b><span></span><small>לחיצה כלשהי ומתחילים</small><u></u>`;
stage.append(box);
const [title, road, veil] = ["b", "span", "u"].map((q) => box.querySelector(q));
/** A name of a power or of a winner, for a moment. */
function write(text) {
  title.textContent = text;
  title.animate([{ opacity: 0, transform: "translateX(2rem)" }, { opacity: 1, transform: "none", offset: 0.12 }, { opacity: 1, offset: 0.8 }, { opacity: 0 }], { duration: 2300, fill: "both" }); // prettier-ignore
}
const DIR = makeDirector({
  G,
  T,
  R,
  hopY: (c) => hopY(c, F),
  highY: (c) => highY(c, F),
  angDiff,
  fmt,
  title: write,
  people: () => G.race.cars.map((_, i) => i),
  turned: (c) => (G.me = c),
});

/** Only from the front page, with nothing open, nobody else in the room, and somebody who might be looking. */
const free = () => G.mode === "menu" && /^(home|lobby)$/.test(G.at || "home") && !G.tale && !ROOM.friends() && !CAST.on && !LAB.on && !document.hidden && !document.querySelector(".sheet.open, #talk.open") && document.getElementById("splash").style.display === "none"; // prettier-ignore

/** asked = somebody wants to see it now. */
async function begin(wanted) {
  V.busy = true;
  const since = V.last;
  // a road that stands already, and not the one before
  const all = ROADS.map((t) => t.id).filter((id) => id !== V.seen.at(-1));
  const ready = all.filter((id) => WORLDS.has(id, false, false));
  const from = ready.length ? ready : all;
  const fresh = from.filter((id) => !V.seen.includes(id));
  const id = (fresh.length ? fresh : from)[Math.floor(Math.random() * (fresh.length || from.length))];
  try {
    veil.style.opacity = 1;
    if (V.on) await new Promise((ok) => setTimeout(ok, 450));
    if (wanted && !ready.length) await window.splash?.on(ui.shortName(id));
    await useTrack(id, canNight(id) && WORLDS.has(id, true, false) && Math.random() < 0.3, false, V.on || !!wanted);
  } catch {
    return;
  } finally {
    V.busy = false;
    if (wanted) window.splash?.off();
  }
  const still = V.on || (wanted ? G.mode === "menu" : since === V.last && free()); // the picture of the loading is still there when it was asked for
  if (trackId !== id || !still) return void (V.on && stop());
  V.seen = [...V.seen, id].slice(-4);
  const seed = Date.now() % 1e9;
  G.race = newRace(T, { me: FLEET[Math.floor(Math.random() * FLEET.length)], seed, level: "hard", bots: 7 });
  G.race.auto = true;
  Object.assign(G, { solo: false, net: false, tale: null, ghost: null, count: 0, lastCount: 0, acc: 0, n: 0, parts: [], rec: [], smoke: 0, flash: 0, shake: 0, ended: false, warn: null, gapT: 0 }); // prettier-ignore
  G.race.cars.forEach((c, i) => {
    c.flag = flagBy(c.spec.flag);
    c.nick = "";
    c.mods = dressUp(seed + i * 31, 0.45);
    if (i % 3 === 0 && c.spec.id in SPECIALS) c.item = SPECIALS[c.spec.id]; // something to look at from the beginning
  });
  G.me = G.race.cars[G.race.me];
  G.vis = G.race.cars.map(() => ({ spin: 0 }));
  G.prev = G.race.cars.map((c) => ({ ...c }));
  clearDamage();
  forget();
  clearMarks();
  G.was.clear();
  Object.assign(V, { on: true, slow: 0, clock: 0 });
  G.reel = V;
  setMode("race");
  stage.classList.add("reel");
  DIR.start(G.race.me);
  DIR.cut.kind = "heli";
  road.textContent = ui.shortName(id);
  title.textContent = "";
  veil.style.opacity = 0;
}
function stop() {
  if (!V.on) return;
  V.on = false;
  G.reel = null;
  R.cold = 0;
  stage.classList.remove("reel");
  ui.menu(G.at);
}
/** Once per picture, always. */
export function reel(dt) {
  if (!V.on) {
    if (!V.busy && !touch && !G.tv && !benching && (performance.now() - V.last) / 1000 > IDLE && free()) begin();
    return false;
  }
  if ([...(navigator.getGamepads?.() || [])].some((p) => p?.buttons.some((b) => b.pressed))) wake();
  if (!V.on) return false;
  V.clock += dt;
  V.slow = Math.max(0, V.slow - dt);
  const rate = V.slow > 0 ? 0.3 : 1;
  G.acc += dt * rate;
  while (G.acc >= DT) {
    G.acc -= DT;
    before(G.race, DT);
    const ev = stepRace(G.race, {}, F);
    react(ev);
    for (const e of ev) {
      DIR.event(e);
      // what the camera is on is worth a slower look, now and then
      if (e.c === DIR.focus() && /^(land|eaten|swap|warp|hit|touch|fire)$/.test(e.e) && V.clock > (V.next || 0)) Object.assign(V, { slow: 1.1, next: V.clock + 7 }); // prettier-ignore
    }
    G.n++;
    after();
  }
  DIR.cut.t += dt * (V.slow > 0 ? 0.5 : 1);
  G.shake = Math.max(0, (G.shake || 0) - dt);
  if (!V.busy && (V.clock > LONG || G.race.done.length > 2)) {
    V.clock = 0;
    begin();
  }
  draw(dt * rate, { focus: DIR.focus, camera: DIR.camera });
  return true;
}
/** Somebody is there. What woke it does nothing else. */
function wake(e) {
  V.last = performance.now();
  if (!V.on) return;
  e?.preventDefault?.();
  e?.stopImmediatePropagation?.();
  stop();
}
let was = null;
const ask = () => !V.on && !V.busy && !touch && free() && begin(true);
document.getElementById("toReel").onclick = ask;
addEventListener("keydown", (e) => e.code === "KeyF" && !e.repeat && !e.ctrlKey && !e.metaKey && !e.target.matches?.("input") && ask()); // prettier-ignore
for (const k of ["pointerdown", "keydown", "wheel", "touchstart"]) addEventListener(k, wake, { capture: true, passive: false }); // prettier-ignore
addEventListener("pointermove", (e) => {
    const now = performance.now();
    const p = [e.clientX, e.clientY, now];
    if (V.on && V.clock < 1.2) return void (was = p); // it just pressed the button
    if (was && now - was[2] > 500) return void (was = p); // so slowly only a hand moves that rests on it
    if (was && Math.hypot(p[0] - was[0], p[1] - was[1]) < clamp(S.w * 0.01, 4, 16)) return; // a table that shakes is nobody
    if (was) wake();
    was = p;
  }, true); // prettier-ignore
