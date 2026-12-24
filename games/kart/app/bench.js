// ?bench=1: how fast does this phone draw the race? The computer drives half a minute on each of two tracks, at full quality and
// with the picture as large as it gets, then the numbers appear, to compare two versions of the game on the same phone.
import { $, Q, S } from "./page.js";
import { G, R, layout, useTrack } from "./game.js";
import { start } from "./rounds.js";
import { say } from "./messages.js";
import { VERSION } from "./version.js";

const LONG = 26; // seconds on each track
const TRACKS = ["harish", "karkur"];
const B = { on: Q.has("bench"), frames: [], done: null };

/** Every picture: how long it took. */
export function benchFrame(ms) {
  if (B.done && G.count <= 0) B.frames.push(ms);
  if (B.done && B.frames.reduce((a, f) => a + f, 0) > LONG * 1000) B.done();
}
export const benching = B.on;

export async function bench() {
  const lines = [];
  for (const id of TRACKS) {
    await useTrack(id, false, false, true);
    G.track = id;
    G.auto = true;
    S.q = 1;
    R.fx = 3;
    layout();
    start(false);
    B.frames = [];
    await new Promise((r) => (B.done = r));
    B.done = null;
    const f = B.frames.sort((a, b) => a - b);
    const mean = f.reduce((a, v) => a + v, 0) / f.length;
    lines.push(
      `${id}: ${(1000 / mean).toFixed(0)} fps, slowest 1%: ${(1000 / f[Math.floor(f.length * 0.99)]).toFixed(0)} fps`,
    );
  }
  G.auto = false;
  G.mode = "bench";
  $("help").classList.add("open");
  $("helpBody").innerHTML =
    `<h3 dir="ltr">${VERSION} · ${R.width} × ${R.height}</h3>${lines.map((l) => `<p dir="ltr">${l}</p>`).join("")}<p dir="ltr">${navigator.userAgent}</p>`;
  say("", 0);
}
