// Every station of the driving school with every car: on rails with the right buttons it is done, without any button time stands still; alone a good pupil passes, and who presses
// nothing does not.
import assert from "node:assert";
import { TRACKS, buildTrack, roadOf } from "../race/track.js";
import { CARS } from "../race/sim.js";
import { stepRace } from "../race/race.js";
import { LESSONS, alone, guide, others, pupil, rail, stage, verdict } from "./school.js";

const tracks = { mat1: buildTrack(TRACKS.mat1), hadar: buildTrack(roadOf((await import("../maps/hadar.js")).default)) };
const only = process.argv[2];
let bad = 0;
const NOTHING = { steer: 0, drift: false, item: false, fuel: false };
for (const L of LESSONS)
  for (const st of L.stations) {
    if (only && st.id !== only) continue;
    const T = tracks[L.track || "mat1"];
    CARS.forEach((spec, car) => {
      const say = (t) => (bad++, console.log(`${L.id}/${st.id} ${spec.id}: ${t}`));
      for (const mode of st.alone ? ["alone"] : ["show", "alone"]) {
        const o = stage(T, st, car, mode === "show");
        let r;
        let n = 0;
        for (; n < 1500 && r === undefined; n++) {
          others(o);
          r = verdict(st, o, stepRace(o.R, pupil(st, o)));
        }
        if (o.got?.includes(0)) say(`the test: ${o.got}`);
        if (r !== true)
          say(
            `${mode}: ${r} after ${(n / 60).toFixed(1)} s, ${(o.c.prog - o.from).toFixed(0)} m, cue ${o.k}, d ${o.c.d.toFixed(1)}, v ${o.c.v.toFixed(0)}`,
          );
        else if (only)
          console.log(L.id, st.id, spec.id, mode, `${(n / 60).toFixed(1)} s, ${(o.c.prog - o.from).toFixed(0)} m`);
      }
      // who presses nothing: on rails time stands still for ever, alone it is not done (it only keeps its lane)
      if (!st.alone) {
        const o = stage(T, st, car, true);
        let still = 0;
        for (let n = 0; n < 900; n++) {
          others(o);
          const q = guide(st, o, NOTHING);
          if (!q) still++;
          else if (verdict(st, o, stepRace(o.R, q)) !== undefined) break;
        }
        if (still < 50) say("rails: it went on without the button");
      }
      if (st.id !== "wheel") {
        const o = stage(T, st, car, false);
        let r;
        for (let n = 0; n < 1500 && r === undefined; n++) {
          others(o);
          const q = {
            ...alone(st, o, NOTHING),
            ...(st.id === "cans" ? {} : { steer: rail(T, o.c, st.lane ? st.lane(o) : 0) }),
          };
          r = verdict(st, o, stepRace(o.R, q));
        }
        if (r === true) say("alone: passed without doing anything");
        if (r === undefined) say("alone: it never ends");
      }
    });
  }
assert.equal(bad, 0, `${bad} do not work`);
console.log("ok");
