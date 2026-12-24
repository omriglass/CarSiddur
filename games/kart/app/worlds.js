// Worlds are built before they are needed, on a desk of their own (R.bench) beside the one that is on the screen: a few milliseconds in every picture, so that nothing ever stands still.
// What is ready stays on a shelf, as many as this device has room for, and the one that was not driven for the longest time goes first.
import { TRACKS, roadOf, trackSteps } from "../race/track.js";
import { ROADS } from "../maps/index.js";
import { buildLand } from "../world/land.js";
import { buildToy } from "../world/toy.js";
import { LIGHT, touch } from "./page.js";

const MB = 1e6;
const SMALL = (navigator.deviceMemory || 8) <= 4;
const ROOM = LIGHT || SMALL ? 190 * MB : touch ? 360 * MB : 1500 * MB; // of the memory of the graphics card
const NEXT = 130 * MB; // what one more needs, about
const SLICE = 7; // milliseconds of work in one picture while somebody looks at something else …
const RUSH = 45; // … and while somebody waits for it

export function makeWorlds({ R, photos, shared, busy }) {
  const shelf = new Map(); // "hadar", "hadar night rain" … → { def, track, land, desk, used }
  const keyOf = (id, night, rain) => id + (night ? " night" : "") + (rain ? " rain" : "");
  let job = null; // the one that is being built
  let queue = []; // what may be built when there is time: [id, night, rain]
  let clock = 0;

  function* build(id, night, rain, desk) {
    let def = TRACKS[id] || roadOf((yield import(`../maps/${id}.js`)).default);
    if (night || rain) def = { ...def, night, rain };
    const track = yield* trackSteps(def);
    const land = yield* (def.toy ? buildToy : buildLand)(desk, track, photos, shared);
    return { def, track, land, desk };
  }
  /** Works on the job for one picture. A step may answer with something to wait for (the file of a map). */
  async function work() {
    const me = job;
    while (job === me) {
      if (!me.asked && busy()) {
        await new Promise((ok) => setTimeout(ok, 400)); // nobody builds during a race
        continue;
      }
      const end = performance.now() + (me.rush ? RUSH : SLICE);
      let r;
      do {
        r = me.steps.next(me.gave);
        me.gave = undefined;
        if (r.done || r.value?.then) break;
      } while (performance.now() < end);
      if (r.done) return r.value;
      if (r.value?.then) me.gave = await r.value;
      await new Promise((ok) => (document.hidden || busy.still ? setTimeout(ok, 0) : requestAnimationFrame(() => setTimeout(ok, 0)))); // prettier-ignore
    }
    me.desk.clear(); // something else was wanted more
    return null;
  }
  const full = () => [...shelf.values()].reduce((s, w) => s + w.desk.bytes, 0);
  /** Makes room: the ones that were not driven for the longest time go. */
  function tidy(keep, more = 0) {
    const old = [...shelf].filter(([k, w]) => k !== keep && k !== api.now).sort((a, b) => a[1].used - b[1].used);
    while (full() + more > ROOM && old.length) {
      const [k, w] = old.shift();
      w.desk.clear();
      shelf.delete(k);
    }
  }
  function begin(id, night, rain, rush, asked) {
    const key = keyOf(id, night, rain);
    if (job?.key === key) {
      job.rush ||= rush;
      job.asked ||= asked;
      return job.ready;
    }
    tidy(key, NEXT);
    const desk = R.bench();
    job = { key, desk, rush, asked, steps: build(id, night, rain, desk) };
    const me = job;
    me.ready = work().then(
      (w) => {
        if (job === me) job = null;
        if (!w) return null;
        w.used = ++clock;
        shelf.set(key, w);
        tidy(key);
        next();
        return w;
      },
      (e) => {
        if (job === me) job = null;
        desk.clear();
        throw e;
      },
    );
    return me.ready;
  }
  /** Goes on with what is likely to be driven next, as long as there is room. */
  function next() {
    if (job) return;
    while (queue.length) {
      const [id, ...o] = queue.shift();
      if (id === "mat1" || shelf.has(keyOf(id, ...o))) continue;
      if (full() + NEXT > ROOM) return void (queue = []);
      return void begin(id, ...o, false, false).catch(() => {});
    }
  }
  const api = {
    now: "mat1", // the key of the one on the screen
    keyOf,
    /** Is it there already? */
    has: (id, night, rain) => shelf.has(keyOf(id, night, rain)),
    /** The world of a road; rush = somebody is waiting. null = meanwhile another one was asked for. */
    async get(id, night, rain, rush) {
      const key = keyOf(id, night, rain);
      const w = shelf.get(key) || (await begin(id, night, rain, rush, true));
      if (w) w.used = ++clock;
      return w;
    },
    /** These may well be next: [[id, night, rain] …], the likeliest first. */
    soon(list) {
      queue = [...list, ...queue.filter((o) => !list.some((q) => keyOf(...q) === keyOf(...o)))];
      setTimeout(next, 600);
    },
    /** All of them, when there is time and room; not on a phone, which has better things to do with its battery. */
    all() {
      if (touch || LIGHT) return;
      api.soon([...ROADS.map((t) => [t.id, false, false]), ...["toy", "night", "campus"].map((id) => [id, false, false])]); // prettier-ignore
    },
    stats: () => [...shelf].map(([k, w]) => [k, Math.round(w.desk.bytes / MB)]),
  };
  return api;
}
