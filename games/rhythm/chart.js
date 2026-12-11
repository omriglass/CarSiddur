// A real day → a playable chart. The day is "bent" where it has to be (owner 2026-12-11: if real rides are not fun,
// bend the rules): night is squeezed and the rush hours stretched, every note snaps to the beat, a lane never gets
// two notes too close, quiet stretches get echo fills, and the density matches the difficulty.

export const DIFFICULTY = {
  easy: { lanes: 4, grid: 2, minGap: 2, maxChord: 1, perSec: 1.0, look: 2.3, holdMax: 2.2 },
  normal: { lanes: 5, grid: 1, minGap: 2, maxChord: 2, perSec: 1.7, look: 1.9, holdMax: 2.6 },
  hard: { lanes: 6, grid: 0.5, minGap: 2, maxChord: 2, perSec: 2.6, look: 1.55, holdMax: 3 },
};

/** a small seeded random (mulberry32) */
export function rng(seed) {
  let a = typeof seed === "string" ? [...seed].reduce((h, c) => Math.imul(h ^ c.charCodeAt(0), 2654435761) >>> 0, 1779033703) : seed >>> 0;
  return () => { a |= 0; a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}

/**
 * @param day { date, rides: [{car, start, end, people, merged, to}] } — minutes of the day
 * @param cars [{id, name}]
 * @param opts { difficulty, bpm, beats (optional fixed beat times for a user's song), songLength (s, optional) }
 */
export function buildChart(day, cars, opts) {
  const D = DIFFICULTY[opts.difficulty];
  const rand = rng(day.date + opts.difficulty);
  const rides = day.rides.filter((r) => r.end > r.start);
  // lanes: the day's cars, busiest first, spread round-robin so two busy cars never share a lane
  const used = [...new Set(rides.map((r) => r.car))];
  used.sort((a, b) => rides.filter((r) => r.car === b).length - rides.filter((r) => r.car === a).length);
  const laneOf = new Map(used.map((c, i) => [c, i % D.lanes]));
  const laneNames = Array.from({ length: D.lanes }, (_, l) => used.filter((c, i) => i % D.lanes === l).map((c) => cars.find((x) => x.id === c)?.name ?? "?"));

  // events of the real day (minutes)
  const events = [];
  for (const r of rides) {
    events.push({ min: r.start, lane: laneOf.get(r.car), kind: "dep", ride: r });
    events.push({ min: r.end, lane: laneOf.get(r.car), kind: "ret", ride: r });
  }
  const first = Math.max(240, Math.min(...events.map((e) => e.min)) - 40), last = Math.min(1440, Math.max(...events.map((e) => e.min)) + 30);

  // time warp: 15-minute slots, each worth (calm + its events) of song time
  const slots = [];
  for (let m = first; m < last; m += 15) slots.push({ m, w: 0.35 + events.filter((e) => e.min >= m && e.min < m + 15).length * 1.0 });
  const total = slots.reduce((n, s) => n + s.w, 0);
  const beat = 60 / opts.bpm;
  const intro = 4 * 4 * beat; // a bar of four before the first note… four bars
  const songLen = opts.songLength ?? Math.min(170, Math.max(80, 50 + events.length * 1.15));
  const playLen = songLen - intro - 2 * 4 * beat;
  let acc = 0;
  const slotStart = slots.map((s) => { const t = acc; acc += (s.w / total) * playLen; return t; });
  const toSong = (min) => {
    const i = Math.min(slots.length - 1, Math.max(0, Math.floor((min - first) / 15)));
    const within = Math.min(1, Math.max(0, (min - slots[i].m) / 15));
    return intro + slotStart[i] + within * (slots[i].w / total) * playLen;
  };
  // the beat grid: fixed beats (a user's song) or the bpm
  const gridStep = beat * D.grid;
  const snap = opts.beats
    ? (t) => { let best = opts.beats[0]; for (const b of opts.beats) { if (Math.abs(b - t) < Math.abs(best - t)) best = b; if (b > t + 1) break; } return best; }
    : (t) => Math.round(t / gridStep) * gridStep;

  const notes = [];
  // with a user's song the grid is its beats; keep notes a little apart there too
  const minGapS = opts.beats ? Math.max(gridStep * D.minGap, 0.28) : gridStep * D.minGap;
  const chordAt = new Map();
  const place = (t, lane, extra) => {
    for (let k = 0; k < 4; k++) {
      const tt = snap(t + k * gridStep);
      const key = tt.toFixed(3);
      if (tt < intro - 0.01 || tt > songLen - 2 * beat) return null;
      // a lane is busy around each note and along a hold
      const end = tt + (extra.hold ?? 0);
      if (notes.some((n) => n.lane === lane && end > n.t - minGapS && tt < n.t + (n.hold ?? 0) + minGapS)) continue;
      if ((chordAt.get(key) ?? 0) >= D.maxChord) continue;
      const n = { t: tt, lane, ...extra };
      notes.push(n); chordAt.set(key, (chordAt.get(key) ?? 0) + 1);
      return n;
    }
    return null;
  };

  // real events first: departures (short rides become holds), then returns
  const deps = events.filter((e) => e.kind === "dep").sort((a, b) => a.min - b.min);
  for (const e of deps) {
    const t0 = toSong(e.ride.start), t1 = toSong(e.ride.end), len = t1 - t0;
    // a short ride is a hold as long as it is; a long one (3 h+) is "the car pulls out": a two-beat hold
    const hold = len >= gridStep * 2 && len <= D.holdMax && e.ride.end - e.ride.start <= 240 ? snap(t0 + len) - snap(t0)
      : e.ride.end - e.ride.start >= 180 ? 2 * beat : 0;
    const n = place(t0, e.lane, { kind: e.ride.merged ? "gold" : "dep", hold: hold > 0 ? hold : 0, ride: e.ride, min: e.min });
    if (n && hold > 0) e.ride._held = true;
  }
  for (const e of events.filter((x) => x.kind === "ret" && !x.ride._held)) place(toSong(e.min), e.lane, { kind: "ret", ride: e.ride, min: e.min });

  // fills: short musical figures (stairs, ping-pong, doubles) that lead into the next real note's lane — more of
  // them where the real day was busy, a few where it was quiet: the rhythm of the day, bent into a song
  const target = Math.round(D.perSec * playLen);
  const barLen = 4 * beat, stepsPerBar = Math.max(2, Math.round(4 / D.grid));
  const realNotes = [...notes].sort((a, b) => a.t - b.t);
  const nextReal = (t) => realNotes.find((n) => n.t > t) ?? realNotes[0];
  const busy = (t) => realNotes.filter((n) => Math.abs(n.t - t) < barLen * 1.5).length;
  const FIGURES = [
    (l) => [[0, l], [1, l + 1], [2, l + 2], [3, l + 3]],          // stairs up
    (l) => [[0, l + 3], [1, l + 2], [2, l + 1], [3, l]],          // stairs down
    (l) => [[0, l], [2, l + 2], [4, l], [6, l + 2]],              // ping-pong
    (l) => [[0, l], [1, l], [4, l + 1], [5, l + 1]],              // doubles
    (l) => [[0, l + 1], [2, l], [3, l + 2], [6, l + 1]],          // syncopated
  ];
  let guard = 0;
  for (let b = Math.ceil(intro / barLen); b * barLen < songLen - 2 * barLen && guard++ < 999; b++) {
    if (notes.length >= target) break;
    const t0 = b * barLen, near = busy(t0);
    // quiet bars: a figure every other bar; busy bars: one or two
    const figures = near === 0 ? (b % 2 === 0 ? 1 : 0) : near < 3 ? 1 : 2;
    for (let f = 0; f < figures; f++) {
      const lead = nextReal(t0);
      const fig = FIGURES[Math.floor(rand() * FIGURES.length)](0);
      const span = Math.max(...fig.map(([st]) => st)) + 1;
      // end the figure next to the coming real note's lane
      const base = ((lead?.lane ?? 0) - fig[fig.length - 1][1] + D.lanes * 4 + (rand() < 0.5 ? 1 : -1)) % D.lanes;
      const offset = f * Math.floor(stepsPerBar / 2) + (span < stepsPerBar ? Math.floor(rand() * (stepsPerBar - span + 1)) : 0);
      for (const [st, ln] of fig) {
        if (st >= stepsPerBar * 2) continue;
        place(t0 + (offset + st) * gridStep, (base + ln) % D.lanes, { kind: "fill" });
      }
    }
  }
  // and the opposite: too dense for the difficulty → thin the fills first, then the returns
  const cap = Math.round(D.perSec * 1.25 * playLen);
  for (const kind of ["fill", "ret"]) {
    while (notes.length > cap) {
      const i = notes.findIndex((n) => n.kind === kind);
      if (i < 0) break;
      notes.splice(i, 1);
    }
  }
  notes.sort((a, b) => a.t - b.t || a.lane - b.lane);

  // intensity per bar for the music: how busy that part of the real day was
  const bars = Math.ceil(songLen / (4 * beat));
  const intensity = Array.from({ length: bars }, (_, b) => {
    const t0 = b * 4 * beat, t1 = t0 + 4 * beat;
    return notes.filter((n) => n.t >= t0 && n.t < t1 && n.kind !== "fill").length;
  });
  const peak = Math.max(1, ...intensity);
  return {
    notes, lanes: D.lanes, laneNames, songLen, beat, intro, look: D.look,
    intensity: intensity.map((v, b) => (b * 4 * beat < intro ? 0 : Math.min(3, Math.round((v / peak) * 3 + 0.3)))),
    clockAt: (t) => { // song time → the real time of day (minutes), for the sign
      if (t <= intro) return first;
      for (let i = slots.length - 1; i >= 0; i--) if (intro + slotStart[i] <= t) return Math.min(last, slots[i].m + ((t - intro - slotStart[i]) / ((slots[i].w / total) * playLen)) * 15);
      return first;
    },
    realRides: rides.length,
  };
}

/** a made-up day: a morning rush, an afternoon wave, a few odd ones — for endless play */
export function fakeDay(seed, cars) {
  const rand = rng("fake" + seed);
  const n = 10 + Math.floor(rand() * 14);
  const places = ["חיפה", "בנימינה", "חריש", "פרדס חנה", "מצר", "תל אביב", "כרכור", "חדרה", "זכרון יעקב", "עפולה"];
  const rides = [];
  for (let i = 0; i < n; i++) {
    const wave = rand();
    const start = wave < 0.5 ? 380 + rand() * 120 : wave < 0.85 ? 840 + rand() * 240 : 600 + rand() * 180;
    const len = 45 + Math.floor(rand() * 8) * 45;
    rides.push({ car: cars[Math.floor(rand() * cars.length)].id, start: Math.round(start / 15) * 15, end: Math.min(1430, Math.round((start + len) / 15) * 15), people: 1 + Math.floor(rand() * 3), merged: rand() < 0.15, to: places[Math.floor(rand() * places.length)] });
  }
  rides.sort((a, b) => a.start - b.start);
  return { date: `fake-${seed}`, fake: true, rides };
}
