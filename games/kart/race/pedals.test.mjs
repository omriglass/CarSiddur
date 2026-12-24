// node games/kart/race/pedals.test.mjs: driving with a gas pedal, a brake and a reverse gear (computer, controller); and nothing has changed for who has none (phone)
import assert from "node:assert/strict";
import { buildTrack, roadOf, TRACKS } from "./track.js";
import { newRace, stepRace } from "./race.js";
import { angDiff } from "./track.js";

const T = buildTrack(TRACKS.mat1);
const alone = (track = T) => newRace(track, { seed: 3, grid: [0], slot: 0, people: [0], bots: 0 });
const run = (R, input, sec) => {
  const heard = [];
  for (let i = 0; i < sec * 60; i++) heard.push(...stepRace(R, typeof input === "function" ? input(R.cars[0]) : input).map((e) => e.e)); // prettier-ignore
  return heard;
};
const none = { steer: 0, drift: false, brake: false };
const pedal = (gas, brake = false, steer = 0) => ({ steer, drift: false, brake, gas });

// it stands until the gas is pressed, for as long as one likes, and nobody puts it back
{
  const R = alone();
  const c = R.cars[0];
  const x = [c.x, c.z];
  const heard = run(R, pedal(0), 8);
  assert(Math.hypot(c.x - x[0], c.z - x[1]) < 0.5 && !heard.includes("back"), "no gas: it stands");
  run(R, pedal(1), 1.6);
  assert(c.v > 12, "gas: it goes");
  const fast = c.v;
  run(R, pedal(0), 1);
  assert(c.v < fast - 1.5 && c.v > fast * 0.5, "no gas: it rolls on and gets slower");
}
// full gas is what a phone does by itself, to the last digit
{
  const [A, B] = [alone(), alone()];
  const wheel = (c) => Math.sin(c.t * 1.3) * 0.5;
  run(A, (c) => ({ ...none, steer: wheel(c) }), 12);
  run(B, (c) => pedal(1, false, wheel(c)), 12);
  assert.equal(A.cars[0].x, B.cars[0].x);
  assert.equal(A.cars[0].prog, B.cars[0].prog);
}
// the brake: first it stops, then it goes backwards, looking forward all the while; then forward again
{
  const R = alone();
  const c = R.cars[0];
  run(R, pedal(1), 2);
  const th = c.th;
  run(R, pedal(0, true), 1);
  run(R, pedal(0, true), 1.5);
  assert(c.back && c.v > 5 && c.v <= 9.1, "it goes backwards");
  assert(Math.abs(angDiff(c.th, th)) < 0.2, "and looks forward");
  const far = c.prog;
  run(R, pedal(0, true), 1);
  assert(c.prog < far - 5, "progress goes back with it");
  assert(!c.wrong, "nobody shouts that it goes the wrong way");
  run(R, pedal(1), 2);
  assert(!c.back && c.v > 10 && c.prog > far - 15, "gas: forward again");
  // a phone that brakes just stands
  const P = alone();
  run(P, none, 2);
  run(P, { ...none, brake: true }, 4);
  assert(!P.cars[0].back && P.cars[0].v === 0);
}
// backwards the back of the car goes where one steers: to the right its nose turns left
{
  const turn = (steer) => {
    const R = alone();
    run(R, pedal(1), 1.5);
    run(R, pedal(0, true), 2);
    const th = R.cars[0].th;
    run(R, pedal(0, true, steer), 0.5);
    return angDiff(R.cars[0].th, th);
  };
  assert(turn(1) > 0.1 && turn(-1) < -0.1);
  const R = alone();
  run(R, pedal(1), 1.5);
  const th = R.cars[0].th;
  run(R, pedal(1, false, 1), 0.4);
  assert(angDiff(R.cars[0].th, th) < 0, "forward it is the other way round");
}
// a push carries it without gas
{
  const R = alone();
  run(R, pedal(1), 3);
  R.cars[0].fuel = 1;
  run(R, { ...pedal(0), fuel: true }, 1 / 60);
  const v = R.cars[0].v;
  run(R, pedal(0), 0.8);
  assert(R.cars[0].v >= v - 0.5, "fuel pushes by itself");
}
// somebody who presses anything at all, on every kind of road: nothing breaks, and one can always get away again with gas and reverse
for (const id of ["mat1", "toy", "hadar", "shmuel", "six"]) {
  const track = TRACKS[id] ? buildTrack(TRACKS[id]) : buildTrack(roadOf((await import(`../maps/${id}.js`)).default));
  const R = newRace(track, { seed: 5, me: 2, level: "mid" });
  const me = R.cars[R.me];
  let q = pedal(1);
  let s = 7;
  const r = () => (s = (s * 16807) % 2147483647) / 2147483647;
  for (let i = 0; i < 60 * 90; i++) {
    if (i % 25 === 0) q = { steer: r() * 2 - 1, drift: r() < 0.2, brake: r() < 0.35, gas: r() < 0.3 ? 0 : r(), item: r() < 0.2, fuel: r() < 0.1 }; // prettier-ignore
    stepRace(R, q);
    for (const k of ["x", "z", "th", "mv", "v", "prog"]) assert(Number.isFinite(me[k]), `${id}: ${k}`);
    assert(me.v >= 0 && me.v < 140);
  }
  const at = me.prog;
  for (let i = 0; i < 60 * 12; i++) {
    const p = track.at(me.s + 9);
    const off = Math.atan2(p.x - me.x, p.z - me.z) - me.th;
    stepRace(R, pedal(1, false, Math.max(-1, Math.min(1, -2.5 * Math.atan2(Math.sin(off), Math.cos(off))))));
  }
  assert(me.done || me.prog > at + 60, `${id}: gets going again (${(me.prog - at).toFixed(0)} m)`);
  console.log(`  ${id} ok`);
}
console.log("ok");
