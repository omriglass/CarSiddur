// node story/story.test.mjs [races]: the data is whole, the grids are right, the stars are counted. With a number: how often a middling driver wins each challenge.
import assert from "node:assert/strict";
import { existsSync } from "node:fs";
import { EPILOGUE, WEEK } from "./data.js";
import { CHAPTERS, LIST, PEOPLE, chaptersDone, count, goalsOf, judge, open, setup, tally } from "./rules.js";
import { CARS, DT } from "../race/sim.js";
import { LOOKS, clean } from "../race/mods.js";
import { buildTrack, roadOf, TRACKS } from "../race/track.js";
import { newRace, stepRace } from "../race/race.js";

for (const [id, p] of Object.entries(PEOPLE)) {
  assert(
    CARS.some((c) => c.id === p.car),
    `${id} has a car`,
  );
  assert.deepEqual(clean(p.mods), { e: p.mods.e, ...p.mods }, `the look of ${id} exists`);
}
assert.equal(LIST.length, 18);
for (const q of LIST) {
  assert(TRACKS[q.track] || existsSync(new URL(`../maps/${q.track}.js`, import.meta.url)), `${q.id} has a track`);
  for (const id of [...q.who, ...q.intro.map((l) => l[0])]) assert(PEOPLE[id], `${id} is somebody`);
  if (q.gift)
    assert(
      LOOKS[q.gift[0]].list.some((o) => o.id === q.gift[1]),
      `the present of ${q.id}`,
    );
  assert.equal(new Set(goalsOf(q)).size, 3, `three different goals: ${q.id}`);
  const g = setup({ ...q }, { car: 3, mods: { e: [1, 0, 0, 0, 0] }, flag: "red", nick: "x" }, 5);
  assert(g.grid.length <= 8 && g.grid.length >= 2);
  assert.equal(g.grid[g.slot], 3);
  assert.equal(Object.keys(g.rivals).length, q.who.length);
  for (const i of Object.keys(g.rivals)) assert(g.who[i] && +i !== g.slot);
}
for (const [who] of Object.values(EPILOGUE).flat()) assert(PEOPLE[who], `${who} is somebody`);
assert.equal(WEEK.filter((d) => d[1] === "me").length, 1);
// nothing done: one is open; a chapter is finished when all of it is won
assert.equal(open({}), 1);
assert.equal(open({ noam: { stars: 1 }, dalia: { stars: 2 } }), 2);
assert.equal(chaptersDone(Object.fromEntries(CHAPTERS[0].items.map((q) => [q.id, { stars: 1 }]))), 1);
// a chapter that was added later closes nothing that had been won
{
  const all = Object.fromEntries(LIST.filter((q) => q.track !== "hadar").map((q) => [q.id, { stars: 1 }]));
  assert.equal(chaptersDone(all), CHAPTERS.length);
  assert.equal(LIST[open(all) - 1].id, "nabil");
}
assert.deepEqual(judge(LIST.find((q) => q.id === "nabil"), { ...tally(), place: 1, beaten: true, leaps: 5 }), [true, true, true]); // prettier-ignore
// a hard knock counts once, not in every step of it
const n = tally();
count(
  n,
  { t: 5, drift: 1 },
  0,
  [
    { e: "bump", c: 0 },
    { e: "hit", c: 1 },
  ],
  DT,
);
count(n, { t: 5.2, drift: 0 }, 0, [{ e: "bump", c: 0 }], DT);
count(
  n,
  { t: 7, drift: 0 },
  0,
  [
    { e: "knock", c: 0, f: 9 },
    { e: "star", c: 0 },
  ],
  DT,
);
assert.deepEqual([n.bumps, n.stars, +n.drift.toFixed(3)], [2, 1, +DT.toFixed(3)]);
assert.deepEqual(judge(LIST[0], { ...n, place: 2, beaten: true, time: 90 }), [true, false, false]);
assert.deepEqual(judge(LIST[0], { ...n, place: 2, beaten: false, stars: 99 }), [false, false, false]);

const RACES = +process.argv[2] || 0;
const SKILL = +process.argv[3] || 0.6;
if (RACES) {
  const loaded = {};
  for (const [k, q] of LIST.entries()) {
    if (process.argv[4] && !process.argv[4].split(",").includes(q.id)) continue;
    const road = async () => ({ ...roadOf((await import(`../maps/${q.track}.js`)).default), rain: q.rain });
    const T = (loaded[q.track + !!q.rain] ||= buildTrack(TRACKS[q.track] || (await road())));
    // about what somebody has bought by then
    const up = Math.min(3, Math.floor((k + 1) / 4));
    let [stars, place, time, gap, bumps, drift, got] = [[0, 0, 0], 0, 0, 0, 0, 0, 0];
    for (let i = 0; i < RACES; i++) {
      const g = setup(
        q,
        { car: (i * 3 + 1) % 8, mods: { e: [up, up, up, up, up] }, flag: "red", nick: "" },
        100 + i * 7,
      );
      const R = newRace(T, { ...g });
      const c = R.cars[g.slot];
      Object.assign(c, { skill: SKILL });
      R.auto = true;
      const f = tally();
      for (let s = 0; s < 60 * 700 && R.cars.some((o) => !o.done); s++) count(f, c, g.slot, stepRace(R, {}), DT);
      const at = (o) => o.doneAt ?? 1e9;
      const rivals = Object.keys(g.rivals).map((j) => at(R.cars[j]));
      Object.assign(f, {
        place: 1 + R.cars.filter((o) => at(o) < at(c)).length,
        time: at(c),
        beaten: rivals.every((t) => t > at(c)),
      });
      judge(q, f).forEach((v, j) => (stars[j] += v));
      place += f.place;
      time += f.time;
      gap += Math.min(...rivals) - at(c);
      bumps += f.bumps;
      drift += f.drift;
      got += f.stars;
    }
    const a = (v, d = 1) => (v / RACES).toFixed(d);
    console.log(
      q.id.padEnd(8),
      `stars ${stars
        .map((v) => `${Math.round((100 * v) / RACES)}%`)
        .join(" ")
        .padEnd(
          15,
        )} place ${a(place)} time ${a(time)} before the rival ${a(gap)} s, bumps ${a(bumps)}, slides ${a(drift)} s, collected ${a(got)}`,
    );
  }
}
console.log("ok");
