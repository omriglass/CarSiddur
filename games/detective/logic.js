// The case: a real day's rides whose names got smudged off the siddur page — the cars, the people, or both. The
// player matches them back from evidence. Pure (no DOM): build a case, generate clues until exactly one matching
// fits, drop the clues that are not needed, and keep the hardest of several shuffles.
//
// "Agents" are what the player places: cars (feminine verbs: חזרה) and/or people (slash forms: חזר/ה). Each agent
// kind is a one-to-one match onto the rides.

export function rng(seed) {
  let a = typeof seed === "string" ? [...seed].reduce((h, c) => Math.imul(h ^ c.charCodeAt(0), 2654435761) >>> 0, 1779033703) : seed >>> 0;
  return () => { a |= 0; a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}
const shuffle = (arr, rand) => { const a = [...arr]; for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(rand() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; };
export const hhmm = (m) => `${String(Math.floor(m / 60) % 24).padStart(2, "0")}:${String(Math.round(m % 60)).padStart(2, "0")}`;

/** levels: how many rides, and which names were smudged */
export const LEVELS = {
  easy: { n: 4, cars: true, people: false },
  normal: { n: 5, cars: false, people: true },
  hard: { n: 4, cars: true, people: true },
};

// verb forms: a car is feminine (מכונית); a person gets the slash form (REQ §11 style)
const V = {
  חזר: ["חזרה", "חזר/ה"], יצא: ["יצאה", "יצא/ה"], נסע: ["נסעה", "נסע/ה"], פנה: ["פנתה", "פנה/תה"],
  עומד: ["עומדת", "עומד/ת"], לקח: ["לקחה", "לקח/ה"],
};
const v = (agent, verb) => V[verb][agent.kind === "car" ? 0 : 1];

function direction(home, r) {
  if (r.lat == null || home?.lat == null) return null;
  const dy = r.lat - home.lat, dx = (r.lng - home.lng) * Math.cos((home.lat * Math.PI) / 180);
  if (Math.hypot(dx, dy) < 0.02) return null;
  const ang = (Math.atan2(dy, dx) * 180) / Math.PI;
  if (ang >= 45 && ang < 135) return "צפונה";
  if (ang >= -135 && ang < -45) return "דרומה";
  return ang >= -45 && ang < 45 ? "מזרחה" : "מערבה";
}

const FAKE_PLACES = [
  { dest: "חיפה", km: 45, mins: 40, lat: 32.79, lng: 34.99 }, { dest: "חדרה", km: 12, mins: 15, lat: 32.43, lng: 34.92 },
  { dest: "תל אביב", km: 60, mins: 55, lat: 32.08, lng: 34.78 }, { dest: "כרכור", km: 8, mins: 12, lat: 32.48, lng: 34.98 },
  { dest: "עפולה", km: 40, mins: 40, lat: 32.61, lng: 35.29 }, { dest: "נתניה", km: 30, mins: 30, lat: 32.32, lng: 34.86 },
];
const FAKE_PEOPLE = ["דנה", "יואב", "רותי", "עמרי", "נועה", "איתי", "שירה", "גלעד", "מאיה", "אורי"];

/** N rides with N different cars, places and (when people are in play) drivers; made-up rides fill a short day */
export function buildCase(day, home, carsAll, lv, seed) {
  const rand = rng(seed);
  const picked = [];
  for (const r of shuffle(day.rides, rand)) {
    if (picked.some((x) => x.car === r.car || x.dest === r.dest)) continue;
    if (lv.people && (!r.who || picked.some((x) => x.who === r.who))) continue;
    picked.push(r);
    if (picked.length === lv.n) break;
  }
  const spareCars = shuffle(carsAll.filter((c) => !picked.some((r) => r.car === c)), rand);
  const spareWho = shuffle(FAKE_PEOPLE.filter((p) => !picked.some((r) => r.who === p)), rand);
  let guard = 0;
  while (picked.length < lv.n && guard++ < 50) {
    const base = FAKE_PLACES[Math.floor(rand() * FAKE_PLACES.length)];
    if (picked.some((r) => r.dest === base.dest)) continue;
    const start = 7 * 60 + Math.floor(rand() * 20) * 30;
    picked.push({ ...base, car: spareCars.pop(), who: spareWho.pop(), start, end: start + base.mins * 2 + 60 + Math.floor(rand() * 6) * 30, adults: 1 + Math.floor(rand() * 3), kids: rand() < 0.25 ? 1 : 0, fake: true });
  }
  const rides = picked.map((r, i) => ({ ...r, id: i, dir: direction(home, r), people: (r.adults || 1) + (r.kids || 0) }));
  const agents = [];
  if (lv.cars) for (const r of shuffle(rides, rand)) agents.push({ name: r.car, kind: "car" });
  if (lv.people) for (const r of shuffle(rides, rand)) agents.push({ name: r.who, kind: "person" });
  const truth = {};
  for (const r of rides) { if (lv.cars) truth[r.car] = r.id; if (lv.people) truth[r.who] = r.id; }
  rides.sort((a, b) => a.start - b.start || a.id - b.id);
  return { date: day.date, rides, agents, truth, lv };
}

// ---- clues. one-agent: { a, test(ride) } · two agents: { a, b, rel(rideA, rideB) }
function candidateClues(cs, rand) {
  const out = [];
  const byId = (id) => cs.rides.find((r) => r.id === id);
  const others = (ag) => cs.rides.filter((r) => r.id !== cs.truth[ag.name]);
  for (const ag of cs.agents) {
    const r = byId(cs.truth[ag.name]), n = ag.name;
    const one = (kind, text, test, w) => out.push({ kind, a: n, text, test, w });
    if (ag.kind === "car" && r.km) {
      const km = Math.max(5, Math.round((r.km * 2) / 5) * 5);
      one("odometer", `במד הקילומטרים של ${n} נוספו בערך ${km} ק״מ`, (x) => Math.abs(x.km * 2 - km) <= Math.max(6, km * 0.18), 2);
    }
    const late = r.end >= 15 * 60;
    one("gate", `השומר בשער: ${n} ${v(ag, "חזר")} ${late ? "אחרי" : "לפני"} 15:00`, (x) => (x.end >= 15 * 60) === late, 3);
    const probe = [8, 10, 12, 14, 16].map((h) => h * 60).find((t) => (t < r.start || t >= r.end) && others(ag).some((x) => x.start <= t && t < x.end));
    if (probe != null) one("photo", ag.kind === "car" ? `בתמונה מהחניה ב-${hhmm(probe)} רואים את ${n} ${v(ag, "עומד")} במקום` : `בתמונה מחדר האוכל ב-${hhmm(probe)} רואים את ${n}`, (x) => !(x.start <= probe && probe < x.end), 3);
    if (ag.kind === "car") one("seat", r.kids ? `ב${n} נשאר כיסא בטיחות מותקן` : `ב${n} אין כיסא בטיחות`, (x) => (x.kids > 0) === (r.kids > 0), 2);
    else if (r.kids) one("seat", `${n} ${v(ag, "לקח")} כיסא בטיחות מהמחסן`, (x) => x.kids > 0, 2);
    if (r.people >= 3) one("seats", ag.kind === "car" ? `ב${n} המושבים האחוריים הוזזו — נסעו לפחות 3` : `${n} ${v(ag, "נסע")} עם לפחות עוד שניים`, (x) => x.people >= 3, 2);
    if (r.people === 1) one("seats", ag.kind === "car" ? `ב${n} רק מושב הנהג/ת זז — נסעו לבד` : `${n} ${v(ag, "נסע")} לבד`, (x) => x.people === 1, 2);
    if (r.dir) one("compass", `השומר בשער: ${n} ${v(ag, "פנה")} ${r.dir}`, (x) => x.dir === r.dir, 3);
    for (const x of others(ag)) one("alibi", `${n} לא ${v(ag, "נסע")} ל${x.dest}`, (y) => y.id !== x.id, 0.3);
  }
  // relations between two agents (same kind, or a person and a car)
  for (const A of cs.agents) for (const B of cs.agents) {
    if (A.name >= B.name) continue;
    const ra = byId(cs.truth[A.name]), rb = byId(cs.truth[B.name]);
    if (A.kind !== B.kind) {
      const [car, per] = A.kind === "car" ? [A, B] : [B, A];
      if (ra.id === rb.id) continue;
      out.push({ kind: "link", a: per.name, b: car.name, text: `${per.name} לא ${v(per, "נסע")} ב${car.name}`, rel: (x, y) => x.id !== y.id, w: 2.2 });
    }
    if (ra.start !== rb.start) {
      const [f, s] = ra.start < rb.start ? [A, B] : [B, A];
      out.push({ kind: "order", a: f.name, b: s.name, text: `${f.name} ${v(f, "יצא")} לפני ${s.name}`, rel: (x, y) => x.start < y.start, w: 3 });
    }
    if (ra.km && rb.km && Math.abs(ra.km - rb.km) > 4) {
      const [far, near] = ra.km > rb.km ? [A, B] : [B, A];
      out.push({ kind: "further", a: far.name, b: near.name, text: `${far.name} ${v(far, "נסע")} רחוק יותר מ${near.name}`, rel: (x, y) => x.km > y.km, w: 3 });
    }
  }
  const pool = shuffle(out, rand).sort((p, q) => q.w - p.w + (rand() - 0.5) * 1.5);
  pool.forEach((cl, i) => (cl.i = i));
  return pool;
}

/** every matching that fits the clues (stops at `cap`); agents are placed one by one, each clue checked as soon as its agents are placed */
export function solutions(cs, clues, cap = 2) {
  const found = [];
  const agents = cs.agents, rides = cs.rides;
  const idx = Object.fromEntries(agents.map((a, i) => [a.name, i]));
  const byId = new Map(rides.map((r) => [r.id, r]));
  const due = agents.map(() => []);
  for (const cl of clues) due[cl.b != null ? Math.max(idx[cl.a], idx[cl.b]) : idx[cl.a]].push(cl);
  const pick = new Array(agents.length);
  const usedCar = new Set(), usedPer = new Set();
  (function rec(i) {
    if (found.length >= cap) return;
    if (i === agents.length) { found.push(Object.fromEntries(agents.map((a, k) => [a.name, pick[k]]))); return; }
    const used = agents[i].kind === "car" ? usedCar : usedPer;
    for (const r of rides) {
      if (used.has(r.id)) continue;
      pick[i] = r.id;
      const ok = due[i].every((cl) => (cl.rel ? cl.rel(byId.get(pick[idx[cl.a]]), byId.get(pick[idx[cl.b]])) : cl.test(r)));
      if (!ok) continue;
      used.add(r.id); rec(i + 1); used.delete(r.id);
    }
  })(0);
  return found;
}

/** clues until exactly one matching fits (variety first), then drop the ones not needed */
export function makeClues(cs, seed) {
  const rand = rng(seed + ":clues");
  const pool = candidateClues(cs, rand);
  const chosen = [];
  const both = cs.lv.cars && cs.lv.people;
  const CAP = both ? 3000 : 400;
  // cars and people: 14 400 matchings — seed with a few varied one-agent clues first (each a different kind and
  // agent), so the counting below starts under the cap
  const fact = (k) => (k <= 1 ? 1 : k * fact(k - 1));
  if (both && fact(cs.rides.length) ** 2 > CAP) for (const cl of pool) {
    if (chosen.length >= 3) break;
    if (cl.rel || cl.kind === "alibi" || chosen.some((c) => c.kind === cl.kind || c.a === cl.a)) continue;
    chosen.push(cl);
  }
  let open = solutions(cs, chosen, CAP).length;
  while (open > 1) {
    let pick = null, pickScore = -1e9;
    for (const cl of pool) {
      if (chosen.includes(cl)) continue;
      if (cl.kind === "alibi" && chosen.filter((c) => c.kind === "alibi").length >= Math.floor(cs.rides.length / 2)) continue;
      const after = solutions(cs, [...chosen, cl], CAP).length;
      if (after >= open || after === 0) continue;
      const same = chosen.filter((c) => c.kind === cl.kind).length;
      const blunt = after === 1 && open > 6 ? 2 : 0;
      const score = cl.w - 1.6 * same - blunt + rand() * 1.2;
      if (score > pickScore) { pickScore = score; pick = cl; }
    }
    if (!pick) break;
    chosen.push(pick); open = solutions(cs, chosen, CAP).length;
  }
  if (solutions(cs, chosen).length !== 1) return null;
  for (let i = chosen.length - 1; i >= 0; i--) {
    const without = chosen.filter((_, j) => j !== i);
    if (solutions(cs, without).length === 1) chosen.splice(i, 1);
  }
  return chosen;
}

/** the hardest of several shuffles: one-agent clues alone leave the most matchings open */
export function makeCase(day, home, carsAll, level, seed = day.date) {
  const lv = LEVELS[level];
  let best = null, bestScore = -1;
  const tries = lv.cars && lv.people ? (lv.n >= 5 ? 3 : 8) : lv.n >= 5 ? 8 : 14;
  for (let k = 0; k < tries; k++) {
    const cs = buildCase(day, home, carsAll, lv, `${seed}:${level}:${k}`);
    if (cs.rides.length < lv.n) continue;
    const clues = makeClues(cs, `${seed}:${k}`);
    if (!clues || clues.length < Math.max(2, lv.n - 1)) continue;
    const open = solutions(cs, clues.filter((c) => !c.rel), 400).length;
    const score = open * 10 + clues.length;
    if (score > bestScore) { bestScore = score; best = { ...cs, clues, level, open, k, idx: clues.map((c) => c.i) }; }
  }
  return best;
}

/** a made-up day (endless cases): real cars, real and invented places and people, plausible hours */
export function fakeDay(seed, carsAll, realPlaces = [], realPeople = []) {
  const rand = rng("fake:" + seed);
  const places = shuffle([...realPlaces, ...FAKE_PLACES].filter((p, i, a) => p.lat && a.findIndex((q) => q.dest === p.dest) === i), rand);
  const people = shuffle([...new Set([...realPeople, ...FAKE_PEOPLE])], rand);
  const rides = shuffle(carsAll, rand).slice(0, 6).map((car, i) => {
    const p = places[i % places.length];
    const start = 6 * 60 + 30 + Math.floor(rand() * 22) * 30;
    return { car, who: people[i], dest: p.dest, km: p.km, mins: p.mins, lat: p.lat, lng: p.lng, start, end: Math.min(23 * 60 + 30, start + (p.mins || 20) * 2 + 30 + Math.floor(rand() * 10) * 30), adults: 1 + Math.floor(rand() * 3), kids: rand() < 0.3 ? 1 + Math.floor(rand() * 2) : 0 };
  });
  return { date: `fake-${seed}`, fake: true, rides };
}

/** a hint: an agent not yet in its right place */
export function hint(cs, placed) { return cs.agents.find((a) => placed[a.name] !== cs.truth[a.name])?.name; }

/**
 * rebuild a case from what a worker found (clues hold functions, so they cannot cross postMessage): the same seed
 * gives the same rides and the same clue pool; `idx` picks the clues
 */
export function rebuildCase(day, home, carsAll, level, seed, k, idx) {
  const cs = buildCase(day, home, carsAll, LEVELS[level], `${seed}:${level}:${k}`);
  const pool = candidateClues(cs, rng(`${seed}:${k}:clues`));
  return { ...cs, clues: idx.map((i) => pool[i]), level };
}
