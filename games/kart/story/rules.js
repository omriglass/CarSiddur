// The story as pure code: who stands where on the grid of a challenge, what is counted while it is driven, and which of its three stars were won. The words and the people are
// in data.js, the screens in app/story.js.
import { CARS } from "../race/sim.js";
import { clean, dressUp } from "../race/mods.js";
import { rng } from "../race/rules.js";
import { CHAPTERS, LIST, PEOPLE } from "./data.js";

/** Everything newRace and the page need for a challenge. me = { car, mods, flag, nick }; tries = how often it was lost: the rival has a slightly worse day each time, and says nothing. */
export function setup(q, me, seed = 1, tries = 0) {
  const r = rng(seed);
  const people = q.who.map((id) => ({ id, ...PEOPLE[id] }));
  const cars = people.map((p) => CARS.findIndex((c) => c.id === p.car));
  // the others: first cars nobody drives yet
  const spare = CARS.map((_, i) => i).sort(() => r() - 0.5);
  spare.sort((a, b) => cars.includes(a) + (a === me.car) - cars.includes(b) - (b === me.car));
  const count = Math.max(0, q.bots - people.length + 1);
  const rest = Array.from({ length: Math.min(count, 7 - people.length) }, (_, i) => spare[i % spare.length]);
  // the rivals near the front, the person near the back
  const grid = rest.map((k, i) => ({ k, look: dressUp(seed + i * 31, 0.18 + q.chapter * 0.1), flag: CARS[k].flag }));
  const ease = Math.min(4, tries) * 0.01;
  people.forEach((p, i) =>
    grid.splice(Math.min(grid.length, 1 + i), 0, {
      k: cars[i],
      look: clean(p.mods),
      flag: p.flag,
      who: p.id,
      nick: p.name,
      rival: { ...q.rival, top: q.rival.top - ease - i * 0.004, skill: q.rival.skill - ease * 2 },
    }),
  );
  grid.splice(Math.ceil(grid.length * 0.75), 0, {
    k: me.car,
    look: clean(me.mods),
    flag: me.flag,
    nick: me.nick,
    me: true,
  });
  const slot = grid.findIndex((g) => g.me);
  return {
    grid: grid.map((g) => g.k),
    slot,
    people: [slot],
    mods: grid.map((g) => g.look),
    flags: grid.map((g) => g.flag),
    names: grid.map((g) => g.nick || ""),
    who: grid.map((g) => g.who || null),
    rivals: Object.fromEntries(grid.flatMap((g, i) => (g.rival ? [[i, g.rival]] : []))),
    level: q.level,
    track: q.track,
    night: !!q.night,
    rain: !!q.rain,
    seed,
  };
}

/** What is counted while driving. */
export const tally = () => ({ bumps: 0, stars: 0, drift: 0, fuel: 0, leaps: 0, last: -9 });
/** One step: the person's car, what happened (events of stepRace), the length of the step. */
export function count(n, c, me, events, dt) {
  if (c.done) return n;
  if (c.drift) n.drift += dt;
  for (const e of events) {
    if (e.c !== me) continue;
    if (e.e === "star") n.stars++;
    if (e.e === "nitro") n.fuel++;
    if (e.e === "hurdle") n.leaps++;
    const hard = e.e === "bump" || e.e === "hit" || (e.e === "knock" && e.f > 6);
    if (hard && c.t - n.last > 0.9) {
      n.bumps++;
      n.last = c.t;
    }
  }
  return n;
}

/** Is a goal met? f = the tally with { place, time, beaten: were all rivals behind }. */
export function met({ kind, n }, f) {
  switch (kind) {
    case "beat":
      return f.beaten;
    case "first":
    case "win":
      return f.place === 1;
    case "top":
      return f.place <= n;
    case "time":
      return f.time <= n;
    case "clean":
      return f.bumps <= n;
    case "drift":
      return f.drift >= n;
    case "stars":
      return f.stars >= n;
    case "leaps":
      return f.leaps >= n;
    case "nofuel":
      return f.fuel === 0;
    default:
      return false;
  }
}
/** The three stars: the challenge itself, the first place (or what stands in second, where that would be the same), and the special one. The others count only when the challenge was won. */
export function judge(q, f) {
  const won = met(q.goal, f);
  return [won, won && met(q.second || { kind: "first" }, f), won && met(q.extra, f)];
}
export const FIRST = "מקום ראשון";
/** What the goal of a challenge is, in words. */
export function goalText(q) {
  if (q.goal.text) return q.goal.text;
  const names = q.who.map((id) => PEOPLE[id].name);
  return `להגיע לפני ${names.join(" ולפני ")}`;
}
/** The three goals in words; no two of them the same. */
export const goalsOf = (q) => [goalText(q), q.second?.text || FIRST, q.extra.text];

/** How the counting stands, for the strip at the top: [text, good, lost] of what can be counted at all, or null. */
export function standing({ kind, n }, f, clock) {
  const left = (v) => Math.max(0, v);
  if (kind === "clean") return [`מכות ${f.bumps}/${n}`, f.bumps <= n];
  if (kind === "drift") return [`החלקות ${Math.floor(f.drift)}/${n} שנ׳`, f.drift >= n];
  if (kind === "stars") return [`כוכבים ${f.stars}/${n}`, f.stars >= n];
  if (kind === "leaps") return [`קפיצות ${f.leaps}/${n}`, f.leaps >= n];
  if (kind === "nofuel") return [f.fuel ? "נשרף דלק" : "בלי דלק", !f.fuel];
  if (kind === "time") {
    const s = Math.ceil(left(n - clock));
    return [s ? `נשארו ${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}` : "הזמן עבר", s > 0];
  }
  return null;
}

/** Which challenges may be driven: everything won, and the first that is not. */
export function open(done) {
  const k = LIST.findIndex((q) => !(done[q.id]?.stars & 1));
  return k < 0 ? LIST.length : k + 1;
}
/** How many chapters are finished: that decides what the garage sells. */
export function chaptersDone(done) {
  if (done[LIST.at(-1).id]?.stars & 1) return CHAPTERS.length; // whoever was at the end before a chapter was added stays there
  const k = CHAPTERS.findIndex((c) => c.items.some((q) => !(done[q.id]?.stars & 1)));
  return k < 0 ? CHAPTERS.length : k;
}
export { CHAPTERS, LIST, PEOPLE };
