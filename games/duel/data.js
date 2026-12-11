// Day building: real days from ../data/duel.json (no names), plus a seeded fake-day generator.
import { START, END, STEP } from "./engine.js";
export function rng(seed) { let a = seed >>> 0; return () => { a = (a + 0x6D2B79F5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
export const pick = (r, a) => a[Math.floor(r() * a.length)];
export function shuffle(r, a) { a = a.slice(); for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(r() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; }
const WD = ["א׳", "ב׳", "ג׳", "ד׳", "ה׳", "ו׳", "ש׳"];
export function dayLabel(iso) { const [y, m, d] = iso.split("-").map(Number); return { wd: WD[new Date(y, m - 1, d).getDay()], dm: `${d}.${m}` }; }

let DATA = null, FREQ = null;
export async function load() {
  const res = await fetch("../data/duel.json");
  DATA = await res.json();
  DATA.destinations = [...new Set(DATA.destinations)];
  const f = {}; const deps = [], durs = [], ppl = [];
  for (const d of DATA.days) for (const q of d.requests) { f[q.dest] = (f[q.dest] || 0) + 1; deps.push(q.dep); durs.push(q.ret - q.dep); ppl.push(q.people); }
  FREQ = { dests: Object.entries(f).flatMap(([k, n]) => Array(Math.min(n, 12)).fill(k)), deps, durs, ppl };
  return DATA;
}
export const days = () => DATA.days.slice().reverse();
export const destinations = () => DATA.destinations;

function norm(q, i) {
  let dep = Math.max(START, Math.floor(q.dep / STEP) * STEP);
  let ret = Math.min(END, Math.ceil(q.ret / STEP) * STEP);
  if (dep > END - STEP) dep = END - STEP;
  if (ret < dep + STEP) ret = dep + STEP;
  if (ret - dep > 480) ret = dep + 480;
  return { id: "p" + i, dep, ret, dest: q.dest, people: Math.max(1, Math.min(4, q.people || 1)), urgent: false };
}
function fakeRequests(seed) {
  const r = rng(seed), n = 12 + Math.floor(r() * 5), out = [];
  for (let i = 0; i < n; i++) {
    if (i > 3 && r() < 0.28) { // a partner to an earlier trip: same place, similar hours (a merge chance)
      const b = pick(r, out); const s = (r() < 0.5 ? -1 : 1) * 30 * Math.floor(r() * 3);
      out.push({ dep: b.dep + s, ret: b.ret + s + (r() < 0.5 ? 0 : 30), dest: b.dest, people: 1 + Math.floor(r() * 2) }); continue;
    }
    const dep = pick(r, FREQ.deps), dur = pick(r, FREQ.durs);
    out.push({ dep: dep + Math.round((r() - 0.5) * 60), ret: dep + Math.max(30, dur) + Math.round((r() - 0.5) * 60), dest: pick(r, FREQ.dests), people: pick(r, FREQ.ppl) });
  }
  return out;
}
export function buildDay(spec) {
  let reqs, seed, id, title;
  if (spec.fake) { seed = spec.seed; reqs = fakeRequests(seed); id = "fake-" + seed; title = { fake: true, seed }; }
  else { const d = DATA.days.find((x) => x.date === spec.date); seed = Number(d.date.replace(/-/g, "")); reqs = d.requests; id = d.date; title = { date: d.date }; }
  const r = rng(seed ^ 0x5bd1e995);
  const pieces = shuffle(r, reqs.map(norm)).map((p, i) => ({ ...p, id: "p" + i }));
  const load = pieces.reduce((s, p) => s + (p.ret - p.dep), 0) / (END - START);
  const n = Math.max(3, Math.min(6, Math.ceil(load / 0.7)));
  const cars = shuffle(r, DATA.cars).slice(0, n).sort((a, b) => a.name.localeCompare(b.name, "he"));
  const real = spec.fake ? null : (() => { const q = DATA.days.find((x) => x.date === spec.date).requests; return { placed: q.filter((x) => x.placed).length, total: q.length, people: q.filter((x) => x.placed).reduce((s, x) => s + x.people, 0) }; })();
  return { id, title, real, pieces, cars: cars.map((c) => ({ name: c.name, seats: c.seats })), seed };
}
