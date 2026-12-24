// node games/kart/race/sync.test.mjs [races] — a race on 1–8 phones over a bad network: they must tell one story. A fake network delays everything, and loses some of the news about places.
import assert from "node:assert/strict";
import { buildTrack, roadOf, TRACKS } from "./track.js";
import { SEATS, CARS, DT, FEEL } from "./sim.js";
import { newRace, stepRace } from "./race.js";
import { claim, state, news, hear, see, fade } from "./sync.js";
const RACES = +(process.argv[2] || 12),
  T = buildTrack(
    TRACKS[process.argv[3]] || process.argv[3]
      ? TRACKS[process.argv[3]] || roadOf((await import(`../maps/${process.argv[3]}.js`)).default)
      : Object.values(TRACKS)[0],
  );
const rng = (a) => () => {
  a |= 0;
  a = (a + 0x6d2b79f5) | 0;
  let t = Math.imul(a ^ (a >>> 15), 1 | a);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
};
/** people phones; lag = seconds one way, loss = part of the states that never arrive, leave = [phone, second] */
export function race({ people, seed, lag = 0.06, jitter = 0.05, loss = 0.08, leave = null }) {
  const r = rng(seed),
    ids = Array.from({ length: people }, (_, i) => i + 1),
    taken = CARS.map((_, i) => i)
      .sort(() => r() - 0.5)
      .slice(0, people),
    // eight places, and one car more than that: whoever is not taken by a person may stay at home
    rest = CARS.map((_, i) => i)
      .filter((i) => !taken.includes(i))
      .sort(() => r() - 0.5)
      .slice(0, SEATS - people),
    grid = [...taken, ...rest].sort(() => r() - 0.5);
  const P = ids.map((id, n) => {
    const R = newRace(T, { me: taken[n], seed, grid, people: taken });
    R.auto = true;
    const owner = grid.map((k) => (taken.includes(k) ? ids[taken.indexOf(k)] : null));
    claim(R, owner, id, 1);
    return { id, R, owner, late: Math.floor(r() * 4), box: [], n: 0, log: [], bytes: 0, msgs: 0, order: 0 };
  });
  let live = P,
    host = 1,
    off = [],
    jumps = [],
    max = 0;
  const post = (p, m, sure) => {
    const t = JSON.stringify(m);
    p.bytes += t.length;
    p.msgs++;
    for (const q of live)
      if (q !== p) {
        if (!sure && r() < loss) continue;
        let at = now + lag + r() * jitter;
        if (sure) {
          q.last ??= {};
          at = Math.max(at, q.last[p.id] || 0);
          q.last[p.id] = at;
        }
        q.box.push({ at, m: t });
      }
  };
  let now = 0;
  for (let k = 0; k < 400 / DT; k++) {
    now = k * DT;
    if (leave && live.length === people && now > leave[1]) {
      live = P.filter((p) => p.id !== leave[0]);
      host = Math.min(...live.map((p) => p.id));
      for (const p of live) {
        p.owner = p.owner.map((o) => (o === leave[0] ? null : o));
        p.owner.forEach((o, i) => {
          if (o === null) p.R.cars[i].bot = true;
        });
        claim(p.R, p.owner, p.id, host);
      }
    }
    for (const p of live) {
      if (k < p.late) continue;
      p.box = p.box.filter((b) => {
        if (b.at > now) return true;
        const m = JSON.parse(b.m);
        if (m.k === "s") see(p.R, m, FEEL);
        else hear(p.R, m);
        return false;
      });
      const ev = stepRace(p.R, { steer: 0 });
      fade(p.R);
      for (const e of ev)
        if (!e.net) p.log.push({ ...e, t: p.R.t });
        else (p.net ??= []).push(e);
      const n = news(p.R, ev);
      if (n) post(p, n, true);
      if (++p.n % 4 === 0) post(p, state(p.R), false);
      for (const c of p.R.cars) {
        assert(Number.isFinite(c.x + c.z + c.v + c.prog), "a number got lost");
        if (c.err) jumps.push(Math.hypot(c.err.x, c.err.z));
      }
    }
    if (k % 30 === 0)
      for (let i = 0; i < 8; i++) {
        const boss = live.find((p) => p.R.own[i]);
        for (const p of live)
          if (p !== boss && !boss.R.cars[i].inside && !boss.R.cars[i].done) {
            const a = boss.R.cars[i],
              b = p.R.cars[i],
              q = Math.hypot(a.x - b.x, a.z - b.z);
            off.push(q);
            if (q > max) max = q;
          }
      }
    if (live.every((p) => p.R.done.length === 8)) break;
  }
  return { P: live, off: off.sort((a, b) => a - b), jumps: jumps.sort((a, b) => a - b), max, now };
}
const at = (L, f) => (L.length ? L[Math.floor(L.length * f)] : 0),
  sum = {};
for (const people of [1, 2, 3, 8])
  for (let n = 0; n < RACES; n++) {
    const q = race({ people, seed: 50 + n, leave: people > 1 && n % 3 === 2 ? [1 + (n % people), 25] : null }),
      S = (sum[people] ??= {
        off: [],
        jump: [],
        t: 0,
        kb: 0,
        msgs: 0,
        same: 0,
        hits: 0,
        swaps: 0,
        use: 0,
        N: 0,
        left: 0,
      });
    for (const p of q.P) {
      assert.equal(
        p.R.done.length,
        8,
        `${people} phones, race ${n}: everyone finishes everywhere (${p.R.done.length})`,
      );
      for (let i = 0; i < 8; i++)
        assert(
          Math.abs(p.R.cars[i].doneAt - q.P[0].R.cars[i].doneAt) < 1e-6,
          "the same finishing times on every phone",
        );
      S.kb += p.bytes / 1024 / q.now;
      S.msgs += p.msgs / q.now;
      S.N++;
      for (const e of p.log) {
        if (e.e === "hit") S.hits++;
        if (e.e === "swap") S.swaps++;
        if (e.e === "use") S.use++;
      }
    }
    for (const p of q.P) {
      const o = [...p.R.cars.keys()].sort((a, b) => p.R.cars[a].doneAt - p.R.cars[b].doneAt);
      p.final = o.join();
    }
    assert(q.P.every((p) => p.final === q.P[0].final));
    S.off.push(at(q.off, 0.5), at(q.off, 0.95));
    S.jump.push(at(q.jumps, 0.95));
    S.t += q.now;
    S.races = (S.races || 0) + 1;
  }
for (const [k, S] of Object.entries(sum)) {
  const av = (L) => L.reduce((a, b) => a + b, 0) / (L.length || 1);
  console.log(
    `${k} phones: race ${(S.t / S.races).toFixed(0)}s, uses ${(S.use / S.races).toFixed(0)}, hits ${(S.hits / S.races).toFixed(0)}, swaps ${(S.swaps / S.races).toFixed(1)}; a car is elsewhere by ${av(S.off.filter((_, i) => i % 2 === 0)).toFixed(2)} m (half), ${av(S.off.filter((_, i) => i % 2)).toFixed(2)} m (95%); unfaded jump ${av(S.jump).toFixed(2)} m (95%); sends ${(S.msgs / S.N).toFixed(0)}/s, ${(S.kb / S.N).toFixed(1)} KB/s`,
  );
}
console.log("ok");
