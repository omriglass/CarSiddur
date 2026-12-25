// The page: puts the parts together and starts the loop. app/ = what the player sees and presses, race/ = the rules (pure code),
// engine/ = drawing, world/ + scene/ = what is drawn, net/ = friends and the TV, sound/, cars/ and maps/ = data.
import { angDiff } from "./race/track.js";
import { hopY } from "./race/sim.js";
import { highY } from "./race/race.js";
import { makeTv } from "./net/tv.js";
import * as A from "./sound/audio.js";
import { $, stage, Q, S, fmt, ui } from "./app/page.js";
import { CAM, F, T, land, R, G, WORLDS, useTrack, flagBy } from "./app/game.js";
import { FLY, ROOM, CAST, FILM, LAB } from "./app/services.js";
import { setMode, start, podium, before, step } from "./app/rounds.js";
import { say, react } from "./app/messages.js";
import { after } from "./app/particles.js";
import { ROADSIDE, POD, SHOW, draw } from "./app/view.js";
import { drawMap } from "./app/hud.js";
import "./app/tuning.js";
import { frame } from "./app/loop.js";
import { bench, benching } from "./app/bench.js";
import "./app/garage.js";
import { LESSON } from "./app/school.js";
import { waiting } from "./app/story.js";
import { greet, menu, pickTrack, roomUi, sheet, fly } from "./app/menu.js";

// a page of an earlier version with this code (the first visit after an update, when that version did not know better yet): once more, now everything is there
if (!document.documentElement.dataset.build && navigator.serviceWorker?.controller && !sessionStorage.getItem("kart.fresh")) { sessionStorage.setItem("kart.fresh", 1); location.reload(); } // prettier-ignore

if (Q.has("tv"))
  G.tv = makeTv({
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
document.addEventListener("visibilitychange", () => {
  if (document.hidden) A.motor(0, false);
});
G.roomReady = true;
roomUi();
const invited = !G.tv && /^\d{4}$/.test(Q.get("room") || "");
if (invited) {
  ROOM.join(Q.get("room"));
  if (!G.nick) sheet("room", true);
  history.replaceState(null, "", location.pathname + location.search.replace(/[?&]room=\d+/, "").replace(/^&/, "?"));
}
window.__kart = {
  LESSON,
  ui,
  WORLDS,
  paint: draw,
  FILM,
  ROADSIDE,
  FLY,
  useTrack,
  land: () => land,
  CAST,
  ROOM,
  TV: () => G.tv,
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
if (benching) bench();
else if (!G.tv) {
  menu(invited || Q.has("track") ? "lobby" : "home");
  greet();
  pickTrack(Q.get("track") || G.track);
  WORLDS.all();
  WORLDS.soon(waiting());
}
if (Q.has("fly")) fly();
if (Q.has("lab")) useTrack("mat1").then(() => LAB.start());
requestAnimationFrame(frame);
