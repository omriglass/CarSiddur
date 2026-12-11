// The case: a real day's rides with the car names smudged off the siddur page. The player matches cars to rides
// from evidence. Pure (no DOM): build a case, generate clues until exactly one matching fits, then drop the
// clues that are not needed.

export function rng(seed) {
  let a = typeof seed === "string" ? [...seed].reduce((h, c) => Math.imul(h ^ c.charCodeAt(0), 2654435761) >>> 0, 1779033703) : seed >>> 0;
  return () => { a |= 0; a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}
const shuffle = (arr, rand) => { const a = [...arr]; for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(rand() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; };
export const hhmm = (m) => `${String(Math.floor(m / 60) % 24).padStart(2, "0")}:${String(Math.round(m % 60)).padStart(2, "0")}`;

export const LEVELS = { easy: 4, normal: 5, hard: 6 };

/** compass direction from home, Hebrew */
function direction(home, r) {
  if (r.lat == null || home?.lat == null) return null;
  const dy = r.lat - home.lat, dx = (r.lng - home.lng) * Math.cos((home.lat * Math.PI) / 180);
  if (Math.hypot(dx, dy) < 0.02) return null;
  const ang = (Math.atan2(dy, dx) * 180) / Math.PI; // 0 = east, 90 = north
  if (ang >= 45 && ang < 135) return "צפונה";
  if (ang >= -135 && ang < -45) return "דרומה";
  return ang >= -45 && ang < 45 ? "מזרחה" : "מערבה";
}

/**
 * pick N rides of N different cars from a day (varied destinations and hours); fills in with made-up rides when
 * the day is short
 */
export function buildCase(day, home, carsAll, n, seed) {
  const rand = rng(seed);
  const byCar = new Map();
  for (const r of shuffle(day.rides, rand)) {
    if (byCar.has(r.car)) continue;
    if ([...byCar.values()].some((x) => x.dest === r.dest)) continue;
    byCar.set(r.car, r);
  }
  let rides = [...byCar.values()].slice(0, n);
  // too few distinct cars/places: invent the rest from other days' places
  const spare = shuffle(carsAll.filter((c) => !rides.some((r) => r.car === c)), rand);
  while (rides.length < n) {
    const base = FAKE_PLACES[Math.floor(rand() * FAKE_PLACES.length)];
    if (rides.some((r) => r.dest === base.dest)) continue;
    const start = 7 * 60 + Math.floor(rand() * 20) * 30;
    rides.push({ ...base, car: spare.pop(), start, end: start + base.mins * 2 + 60 + Math.floor(rand() * 6) * 30, adults: 1 + Math.floor(rand() * 3), kids: rand() < 0.25 ? 1 : 0, shared: false, stops: 0, fake: true });
  }
  rides = rides.map((r, i) => ({ ...r, id: i, dir: direction(home, r), people: (r.adults || 1) + (r.kids || 0) }));
  const cars = shuffle(rides.map((r) => r.car), rand);
  const truth = Object.fromEntries(rides.map((r) => [r.car, r.id]));
  // ride cards in departure order, as on the siddur page
  rides.sort((a, b) => a.start - b.start || a.id - b.id);
  return { date: day.date, rides, cars, truth };
}

const FAKE_PLACES = [
  { dest: "חיפה", km: 45, mins: 40, lat: 32.79, lng: 34.99 }, { dest: "חדרה", km: 12, mins: 15, lat: 32.43, lng: 34.92 },
  { dest: "תל אביב", km: 60, mins: 55, lat: 32.08, lng: 34.78 }, { dest: "כרכור", km: 8, mins: 12, lat: 32.48, lng: 34.98 },
  { dest: "עפולה", km: 40, mins: 40, lat: 32.61, lng: 35.29 }, { dest: "נתניה", km: 30, mins: 30, lat: 32.32, lng: 34.86 },
];

// ---- clues: { kind, text, test(car, ride) for one-car facts | test2(rideA, rideB) for relations, a, b }
function candidateClues(cs, rand) {
  const out = [];
  const rides = cs.rides, rideOf = (c) => rides.find((r) => r.id === cs.truth[c]);
  const otherRides = (c) => rides.filter((r) => r.id !== cs.truth[c]);
  for (const c of cs.cars) {
    const r = rideOf(c);
    // odometer: the whole trip there and back, rounded — close distances stay ambiguous on purpose
    if (r.km) {
      const km = Math.max(5, Math.round((r.km * 2) / 5) * 5);
      out.push({ kind: "odometer", car: c, text: `במד הקילומטרים של ${c} נוספו בערך ${km} ק״מ`, test: (car, x) => car !== c || Math.abs(x.km * 2 - km) <= Math.max(6, km * 0.18), w: 2 });
    }
    // the gate: back in the lot at
    const late = r.end >= 15 * 60;
    out.push({ kind: "gate", car: c, text: `השומר בשער: ${c} חזרה ${late ? "אחרי" : "לפני"} 15:00`, test: (car, x) => car !== c || (x.end >= 15 * 60) === late, w: 3 });
    // seen in the lot at some hour: so not on a ride then
    const probe = [8, 10, 12, 14, 16].map((h) => h * 60).find((t) => (t < r.start || t >= r.end) && otherRides(c).some((x) => x.start <= t && t < x.end));
    if (probe != null) out.push({ kind: "photo", car: c, text: `בתמונה מהחניה ב-${hhmm(probe)} רואים את ${c} עומדת במקום`, test: (car, x) => car !== c || !(x.start <= probe && probe < x.end), w: 3 });
    // child seat
    out.push({ kind: "seat", car: c, text: r.kids ? `ב${c} נשאר כיסא בטיחות מותקן` : `ב${c} אין כיסא בטיחות`, test: (car, x) => car !== c || (x.kids > 0) === (r.kids > 0), w: 2 });
    // seats moved: how many travelled
    if (r.people >= 3) out.push({ kind: "seats", car: c, text: `ב${c} כל המושבים האחוריים הוזזו — נסעו לפחות 3`, test: (car, x) => car !== c || x.people >= 3, w: 2 });
    if (r.people === 1) out.push({ kind: "seats", car: c, text: `ב${c} רק מושב הנהג/ת זז — נסע/ה לבד`, test: (car, x) => car !== c || x.people === 1, w: 2 });
    // direction at the gate
    if (r.dir) out.push({ kind: "compass", car: c, text: `השומר בשער: ${c} פנתה ${r.dir}`, test: (car, x) => car !== c || x.dir === r.dir, w: 3 });
    // not there
    for (const x of otherRides(c)) out.push({ kind: "alibi", car: c, text: `${c} לא נסעה ל${x.dest}`, test: (car, y) => car !== c || y.id !== x.id, w: 0.3 });
  }
  // relations between two cars
  for (const a of cs.cars) for (const b of cs.cars) {
    if (a >= b) continue;
    const ra = rideOf(a), rb = rideOf(b);
    const [first, second] = ra.start < rb.start ? [a, b] : [b, a];
    if (ra.start !== rb.start) out.push({ kind: "order", a: first, b: second, text: `${first} יצאה לפני ${second}`, rel: (x, y) => x.start < y.start, w: 3 });
    if (ra.km && rb.km && Math.abs(ra.km - rb.km) > 4) {
      const [far, near] = ra.km > rb.km ? [a, b] : [b, a];
      out.push({ kind: "further", a: far, b: near, text: `${far} נסעה רחוק יותר מ${near}`, rel: (x, y) => x.km > y.km, w: 3 });
    }
  }
  return shuffle(out, rand).sort((p, q) => q.w - p.w + (rand() - 0.5) * 1.5);
}

/** every matching of cars to rides that fits the clues (at most `cap`) */
export function solutions(cs, clues, cap = 2) {
  const found = [];
  const cars = cs.cars, rides = cs.rides;
  const used = new Set(), pick = {};
  const ok = () => clues.every((cl) => (cl.rel ? cl.rel(rides.find((r) => r.id === pick[cl.a]), rides.find((r) => r.id === pick[cl.b])) : cars.every((c) => cl.test(c, rides.find((r) => r.id === pick[c])))));
  (function rec(i) {
    if (found.length >= cap) return;
    if (i === cars.length) { if (ok()) found.push({ ...pick }); return; }
    for (const r of rides) {
      if (used.has(r.id)) continue;
      // prune with one-car clues for this car
      if (!clues.every((cl) => cl.rel || cl.test(cars[i], r))) continue;
      used.add(r.id); pick[cars[i]] = r.id; rec(i + 1); used.delete(r.id); delete pick[cars[i]];
    }
  })(0);
  return found;
}

/** clues until exactly one matching fits, then drop the ones not needed */
export function makeClues(cs, seed) {
  const rand = rng(seed + ":clues");
  const pool = candidateClues(cs, rand);
  const chosen = [];
  // greedy with variety: the next clue must narrow the matchings; among those, prefer interesting kinds not used yet
  let open = solutions(cs, chosen, 200).length;
  while (open > 1) {
    let pick = null, pickScore = -1e9;
    for (const cl of pool) {
      if (chosen.includes(cl)) continue;
      if (cl.kind === "alibi" && chosen.filter((c) => c.kind === "alibi").length >= Math.floor(cs.cars.length / 2)) continue;
      const after = solutions(cs, [...chosen, cl], 200).length;
      if (after >= open || after === 0) continue;
      const same = chosen.filter((c) => c.kind === cl.kind || (c.rel && cl.rel)).length;
      // a clue that alone settles almost everything is less fun
      const blunt = after === 1 && open > 6 ? 2 : 0;
      const score = cl.w - 1.6 * same - blunt + rand() * 1.2;
      if (score > pickScore) { pickScore = score; pick = cl; }
    }
    if (!pick) break;
    chosen.push(pick); open = solutions(cs, chosen, 200).length;
  }
  if (solutions(cs, chosen).length !== 1) return null;
  for (let i = chosen.length - 1; i >= 0; i--) {
    const without = chosen.filter((_, j) => j !== i);
    if (solutions(cs, without).length === 1) chosen.splice(i, 1);
  }
  // no two clues of the same car read the same way twice
  return chosen;
}

/**
 * a case for a day: tries several shuffles and keeps the hardest — the one where the one-car clues alone leave the
 * most matchings open (so the relations between cars have to be combined), then the most clues
 */
export function makeCase(day, home, carsAll, level, seed = day.date) {
  let best = null, bestScore = -1;
  const tries = LEVELS[level] >= 6 ? 5 : LEVELS[level] >= 5 ? 9 : 16; // 6 cars: each try is costly (720 matchings)
  for (let k = 0; k < tries; k++) {
    const cs = buildCase(day, home, carsAll, LEVELS[level], `${seed}:${level}:${k}`);
    const clues = makeClues(cs, `${seed}:${k}`);
    if (!clues || clues.length < Math.max(2, cs.cars.length - 1)) continue;
    const open = solutions(cs, clues.filter((c) => !c.rel), 200).length;
    const score = open * 10 + clues.length + clues.filter((c) => c.kind !== "alibi").length;
    if (score > bestScore) { bestScore = score; best = { ...cs, clues, level, open }; }
  }
  return best;
}

/** a made-up day (endless cases): real car names, real and invented places, plausible hours */
export function fakeDay(seed, carsAll, realPlaces = []) {
  const rand = rng("fake:" + seed);
  const places = shuffle([...realPlaces, ...FAKE_PLACES].filter((p, i, a) => p.lat && a.findIndex((q) => q.dest === p.dest) === i), rand);
  const cars = shuffle(carsAll, rand);
  const rides = cars.slice(0, 6).map((car, i) => {
    const p = places[i % places.length];
    const start = 6 * 60 + 30 + Math.floor(rand() * 22) * 30;
    const kids = rand() < 0.3 ? 1 + Math.floor(rand() * 2) : 0;
    return { car, dest: p.dest, km: p.km, mins: p.mins, lat: p.lat, lng: p.lng, start, end: Math.min(23 * 60 + 30, start + (p.mins || 20) * 2 + 30 + Math.floor(rand() * 10) * 30), adults: 1 + Math.floor(rand() * 3), kids, shared: false, stops: 0 };
  });
  return { date: `fake-${seed}`, fake: true, rides };
}

/** a hint: one car whose ride follows from the clues alone (the same in every matching), or the truth for one */
export function hint(cs, placed) {
  const all = solutions(cs, cs.clues, 200);
  for (const c of cs.cars) {
    if (placed[c] === cs.truth[c]) continue;
    if (all.every((s) => s[c] === cs.truth[c])) return c;
  }
  return cs.cars.find((c) => placed[c] !== cs.truth[c]);
}
