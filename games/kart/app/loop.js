import { DT } from "../race/sim.js";
import * as A from "../sound/audio.js";
import { GFX, LIGHT, Q, store, S } from "./page.js";
import { R, T, layout, G } from "./game.js";
import { ROOM, CAST, FILM, LAB } from "./services.js";
import { say } from "./messages.js";
import { off, step } from "./rounds.js";
import { LESSON, schoolFrame, stands } from "./school.js";
import { hearPad } from "./input.js";
import { benchFrame, benching } from "./bench.js";
import { draw } from "./view.js";
import { hud } from "./hud.js";
import { ambience } from "./ambience.js";
import { replaying, showReplay } from "./replay.js";
import { reel } from "./reel.js";

// ---------- loop ----------
let last = performance.now(),
  slow = 0;
const STEPS = [[0.82], [0, 2], [0.68], [0, 1], [0.55], [0.45]]; // [resolution, effects]: what is given up, one after the other
let given = 0;
const lower = (dt = 0) => {
  const k = STEPS[given];
  if (Q.has("fx") || benching || LIGHT || GFX === "full") return;
  if (!k) {
    store.set("weak", true); // from the next time on: the light version
    if (G.tv && dt > 1 / 26) weak();
    return;
  }
  given++;
  store.set("given", given);
  if (k[0]) S.q = k[0];
  if (k[1]) R.fx = k[1];
  layout();
};
for (let n = LIGHT || GFX === "full" ? 0 : store.get("given", 0) - 1; n > 0; n--) lower(); // start where this phone ended last time, one step better
export function frame(now) {
  requestAnimationFrame(frame);
  if (benching) benchFrame(now - last);
  const dt = Math.max(0, Math.min(0.1, (now - last) / 1000));
  last = now;
  G.t += dt;
  if (reel(dt)) return; // nobody is there: the show race
  if (!G.tv) hearPad(dt);
  if (G.tv) G.tv.frame(dt);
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
          off();
        }
      }
    }
    if (LESSON.on) schoolFrame(dt);
    if (G.count <= 0) {
      G.acc += G.net ? ROOM.pace(dt, G.race.t + G.acc) : dt * (LAB.on ? LAB.rate : LESSON.on ? LESSON.rate : 1);
      while (G.acc >= DT) {
        if (LESSON.on && stands()) {
          G.acc = DT * 0.999; // time stands still until the right button is pressed
          break;
        }
        G.acc -= DT;
        if (LAB.on) LAB.tick();
        step();
        if (G.mode === "podium") break;
      }
    }
    const c = G.me;
    if (!replaying())
      A.motor(
        c.v / (T.def.fast || 1),
        G.mode === "race" && (!c.done || c.v > 1),
        !!c.drift || Math.abs(Math.sin(c.mv - c.th)) > 0.24,
        c.rug,
        c.boost > 0,
        c.spec.fuel === "diesel",
      );
    hud();
  } else if (G.noisy) A.motor(0, false);
  G.noisy = G.mode === "race" || G.mode === "end";
  ambience(dt, G.mode === "race" && !replaying() && !G.tv && !document.hidden);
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
  if (replaying()) showReplay(dt);
  else draw(dt);
}
/** A TV that cannot keep up even so gets video from the phone instead. */
const weak = () => location.replace(`./?tv=${G.tv.code}&film`);
