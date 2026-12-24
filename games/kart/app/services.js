// The parts that live beside the race: friends in a room, the screen in the living room, the test ground, the flight over a track.
import { angDiff } from "../race/track.js";
import { CARS, hopY } from "../race/sim.js";
import { newRace, highY } from "../race/race.js";
import { makeCast } from "../net/cast.js";
import { makeRoom } from "../net/mp.js";
import { makeFilm } from "../net/film.js";
import { $, stage, S, toStage, fmt, ui } from "./page.js";
import { modsOf } from "./career.js";
import { T, R, F, G, dark, wet, flagBy } from "./game.js";
import { keys, press } from "./input.js";
import { makeLab } from "./lab.js";
import { makeFly } from "./fly.js";
import { start, podium } from "./rounds.js";
import { say } from "./messages.js";
import { ICON, POD, draw } from "./view.js";
import { map, buildGauge } from "./hud.js";

export const FLY = makeFly({ T, R, $, keys, toStage, S });
export const ROOM = makeRoom({
    G,
    CARS,
    F,
    hooks: {
      // friends with phones, and the screens that watch
      changed: (tv) => {
        ui.roomUi();
        if (tv) CAST.hello();
        else if (G.mode === "menu") CAST.menu();
      },
      boss: () => CAST.hello(),
      eyes: (m) => FILM.hear(m, CAST.on),
      begin: (m, slot) => {
        G.tale = null; // whoever is in the middle of the story comes along
        start(false, m, slot);
      },
      mods: () => modsOf(G.car),
      end: (list) => podium(list),
    },
  }),
  CAST = makeCast({ G, ROOM, film: () => FILM.size, mods: () => modsOf(G.car), dark: () => dark, wet: () => wet });
export const FILM = makeFilm({
  G,
  T,
  R,
  ROOM,
  map,
  draw: (cam) => draw(0, cam),
  hopY: (c) => hopY(c, F),
  highY: (c) => highY(c, F),
  angDiff,
  fmt,
  POD,
});
export const LAB = makeLab({
  flagBy,
  G,
  T,
  $,
  stage,
  ICON,
  newRace,
  press,
  say,
  buildGauge,
  pickCar: (d) => ui.pick(d),
});
