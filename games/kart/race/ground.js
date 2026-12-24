// Where a car can go: open country beside the road, walls only where there is something to see, roundabouts either way round,
// things to run into, and how fast each bend can be taken. Pure code, like everything in race/.
import { angDiff } from "./track.js";

/** How far from the road one may stray into open country (metres from its middle) before being put back on it. */
export const REACH = 46;
const TAU = Math.PI * 2;
const hyp = Math.hypot;

/** Is this point of the road inside a town (pavements, railings, houses close by)? */
const townOf = (T) => {
  const list = T.def.land?.town;
  return (s) => !!list && +list[Math.min(list.length - 1, Math.round((s / T.len) * (list.length - 1)))] > 0;
};

/** Open the country: no wall where nothing stands. p.lim (how far a car may go, [left, right]) stays close only in towns, on bridges and in the yard at the end. */
export function* openCountry(T) {
  const inTown = townOf(T);
  const bridges = (T.waters = bridgesOf(T));
  for (const C of T.cuts)
    for (const p of C.pts) {
      yield;
      p.lim = p.over ? [REACH, REACH] : p.wall;
      if (C.avenue && !p.town && !T.def.fast) p.lim = [REACH, REACH].map((m) => Math.min(m, awayFrom(T, C, p)));
    }
  for (const p of T.pts) {
    yield;
    p.lim = p.wall;
    if (T.def.toy) continue; // a toy track has an edge all the way
    p.town = inTown(p.s);
    p.bridge = bridges.some((o) => Math.abs(o.s - p.s) < 16);
    if (p.town || p.bridge) continue;
    if (T.open && (p.s < T.start - 2 || p.s > T.goal + 4)) continue;
    if (T.def.fast) {
      // a motorway: steel on the right, concrete in the middle, all the way to the exit
      p.lim = [Math.min(p.wall[0], T.def.half + 1.4), T.def.half + 1.4];
      continue;
    }
    const room = clearance(T, p);
    p.lim = [room, room];
  }
  railDecks(T);
  for (const p of T.pts) p.wide = [...p.lim]; // the open country itself, before anything leads round a bend
  yield;
  leadTurns(T);
}

/** Where the road turns sharply there is a wall one does not see on the outside, and a wider one inside: whoever comes too fast slides round the bend instead of ending up in what
 *  stands behind it. It closes in slowly, so that nobody runs into its beginning. */
const LEADS = { sharp: 0.55, tight: 34, out: 4, in: 9, before: 34, after: 26, open: 40 };
function leadTurns(T) {
  const turns = [];
  for (const p of T.pts) {
    if (Math.abs(p.k) < 1 / LEADS.tight) continue;
    const last = turns.at(-1);
    if (last && p.s - last.to < 10 && Math.sign(p.k) === last.sign)
      Object.assign(last, { to: p.s, turn: last.turn + Math.abs(p.k) * T.ds }); // prettier-ignore
    else turns.push({ from: p.s, to: p.s, sign: Math.sign(p.k), turn: Math.abs(p.k) * T.ds });
  }
  for (const b of turns) {
    if (b.turn < LEADS.sharp) continue;
    const out = b.sign > 0 ? 1 : 0; // a bend to the left leads out to the right
    for (const p of T.pts) {
      const far = Math.max(b.from - LEADS.before - p.s, p.s - b.to - LEADS.after, 0);
      if (far > LEADS.open) continue;
      const wide = (far / LEADS.open) ** 2 * REACH;
      p.lim = p.lim.map((v, k) => (v > 60 ? v : Math.min(v, T.def.half + p.ex[k] + (k === out ? LEADS.out : LEADS.in) + wide))); // prettier-ignore
    }
  }
}

/** On a bridge, and on the bank that leads up to it, the edge of the road is a rail: right of the race road, left of it or of its other half. */
export const RAIL = 1.5; // metres from the edge of the asphalt to where a car is stopped
function railDecks(T) {
  const stop = T.def.half + RAIL;
  for (const D of T.def.land?.decks || []) {
    const [a, b] = [D.from - RAMP_RAIL, D.to + RAMP_RAIL];
    for (const p of T.pts) {
      if (p.s < a || p.s > b) continue;
      p.railed = true;
      const other = T.cuts.find((C) => C.base === -1 && !C.closed && C.mates[Math.round(p.s / T.ds)] >= 0);
      p.lim = [other ? p.lim[0] : Math.min(p.lim[0], stop + p.ex[0]), Math.min(p.lim[1], stop + p.ex[1])];
    }
    for (const C of T.cuts) {
      if (C.base !== -1) continue;
      C.pts.forEach((p, i) => {
        const m = T.pts[C.mate[i]];
        if (m.s < a || m.s > b) return;
        if (C.closed) return void Object.assign(p, { railed: true, deck: m.deck });
        Object.assign(p, { railed: true, deck: m.deck, lim: [Math.min(p.lim[0], stop), p.lim[1]] });
      });
    }
    // a rail runs smoothly past corners of the paving
    const on = T.pts.filter((p) => p.railed && p.s >= a && p.s <= b);
    for (const e of [0, 1]) {
      const was = on.map((p) => p.lim[e]);
      if (Math.max(...was) > 30) continue;
      on.forEach((p, i) => {
        const near = was.slice(Math.max(0, i - 9), i + 10);
        p.lim = p.lim.map((v, k) => (k === e ? near.reduce((s, q) => s + q, 0) / near.length : v));
      });
    }
  }
}
const RAMP_RAIL = 70;

/** Half the way from a road of its own to the race road, unless they are the two halves of one road. */
function awayFrom(T, C, p) {
  if (C.base === -1) return REACH;
  let far = REACH * 2;
  for (let i = 0; i < T.N; i += 3) far = Math.min(far, hyp(T.pts[i].x - p.x, T.pts[i].z - p.z));
  return Math.max(T.def.half + 3, far / 2 - 1);
}

/** Where a stream passes under the road: there the road has parapets. [{ s, name }] */
export function bridgesOf(T) {
  const out = [];
  // most of a stream is far away from the road: those points are not worth asking about
  const some = T.pts.filter((_, i) => i % 8 === 0);
  const far = 9 * T.ds;
  for (const w of T.def.land?.streams || [])
    for (let i = 1; i + 3 < w.length; i += 2) {
      const [x, z, u, v] = [w[i], w[i + 1], w[i + 2], w[i + 3]];
      const n = Math.max(1, Math.ceil(hyp(u - x, v - z) / 2));
      for (let k = 0; k < n; k++) {
        const X = x + ((u - x) * k) / n;
        const Z = z + ((v - z) * k) / n;
        if (!some.some((p) => Math.abs(p.x - X) < far && Math.abs(p.z - Z) < far)) continue;
        const q = T.locate(X, Z);
        if (Math.abs(q.d) < 2 && hyp(q.p.x - X, q.p.z - Z) < 4 && !out.some((o) => Math.abs(o.s - q.s) < 40))
          out.push({ s: q.s, name: w[0] });
      }
    }
  return out;
}

/** Half the way to another stretch of the same road, at most REACH: so nobody drives over to a later part of the race. */
function clearance(T, p) {
  let room = REACH;
  for (let i = 0; i < T.N; i += 3) {
    const q = T.pts[i];
    const along = Math.abs(q.s - p.s);
    if ((T.open ? along : Math.min(along, T.len - along)) < 130) continue;
    room = Math.min(room, hyp(q.x - p.x, q.z - p.z) / 2 - 1);
  }
  return Math.max(room, T.def.half + 3);
}

/** The roundabouts the race passes: centre, island r0, outer edge r1, and where the race road comes in (a) and leaves (b). */
export function findRings(T) {
  const rings = [];
  for (const [x, z, r0, r1, by] of T.def.land?.rounds || []) {
    if (by) continue; // the race turns off before it: nobody is to drive round that one, or he never comes out again
    const inside = T.pts.filter((p) => hyp(p.x - x, p.z - z) < r1);
    const runs = [];
    for (const p of inside) {
      if (runs.length && p.s - runs.at(-1).at(-1).s < 5) runs.at(-1).push(p);
      else runs.push([p]);
    }
    for (const run of runs) {
      if (run.length < 6) continue;
      const angle = (p) => Math.atan2(p.z - z, p.x - x);
      let sweep = 0;
      for (let i = 1; i < run.length; i++) sweep += angDiff(angle(run[i]), angle(run[i - 1]));
      const from = angle(run[0]);
      rings.push({
        x,
        z,
        r0,
        r1,
        a: run[0].s,
        b: run.at(-1).s,
        from,
        turn: Math.sign(sweep),
        sweep: Math.abs(sweep),
        town: run[0].town,
      });
    }
  }
  // the map sometimes has one roundabout twice: the longer way through it is the real one
  const kept = rings.filter(
    (g) => !rings.some((o) => o !== g && hyp(o.x - g.x, o.z - g.z) < 12 && o.b - o.a > g.b - g.a),
  );
  for (const g of kept) {
    // where a planted strip begins right behind the roundabout one cannot cut across it
    const strip = (s) => T.cuts.some((C) => C.base === -1 && s > C.from + 15 && s < C.to - 14);
    for (const p of T.pts) if (p.s > g.a - 14 && p.s < g.b + 14 && !strip(p.s)) p.lim = [99, p.lim[1]];
  }
  return kept;
}

/** Where on a roundabout is this place? f = 0 at the entry … 1 at the exit; left = on the side the race road does not take. */
export function onRing(g, x, z) {
  const dist = hyp(x - g.x, z - g.z);
  const turned = ((((Math.atan2(z - g.z, x - g.x) - g.from) * g.turn) % TAU) + TAU) % TAU;
  const left = turned > g.sweep;
  return { dist, left, f: left ? (TAU - turned) / (TAU - g.sweep) : turned / g.sweep };
}

/** A place on the other side of the island, f of the way round, r metres from its centre. */
export function otherWay(g, f, r = (g.r0 + g.r1) / 2) {
  const angle = g.from - g.turn * (TAU - g.sweep) * f;
  const x = g.x + Math.cos(angle) * r;
  const z = g.z + Math.sin(angle) * r;
  const way = -g.turn; // the angle grows or shrinks
  return { x, z, th: Math.atan2(-Math.sin(angle) * way, Math.cos(angle) * way), angle };
}

/** What T.locate answers for a car on the other side of the island: the same shape as on the road. */
export function ringSpot(T, g, spot) {
  const o = otherWay(g, spot.f, spot.dist);
  const mid = (g.r0 + g.r1) / 2;
  const s = g.a + (g.b - g.a) * spot.f;
  const tx = Math.sin(o.th);
  const tz = Math.cos(o.th);
  const p = {
    x: g.x + Math.cos(o.angle) * mid,
    z: g.z + Math.sin(o.angle) * mid,
    s,
    th: o.th,
    tx,
    tz,
    rx: -tz,
    rz: tx,
  };
  Object.assign(p, { half: (g.r1 - g.r0) / 2, ex: [0, 0], lim: [99, 99], k: 0, town: g.town });
  return { i: T.idx(s), s, d: -(mid + spot.dist), p, off: spot.dist - mid };
}

/** Things that stop a car: circles (trunks, poles) and lines (walls, barriers), found quickly through squares of 8 m. */
export function makeSolids() {
  const CELL = 8;
  const cells = new Map();
  const put = (x, z, o) => {
    const key = Math.floor(x / CELL) * 65536 + Math.floor(z / CELL);
    const list = cells.get(key);
    if (!list) cells.set(key, [o]);
    else if (!list.includes(o)) list.push(o);
  };
  return {
    size: 0,
    /** soft = a bush: it slows and gives way. */
    circle(x, z, r, soft = false) {
      this.size++;
      const o = { x, z, r, soft };
      for (const dx of [-r - 2, 0, r + 2]) for (const dz of [-r - 2, 0, r + 2]) put(x + dx, z + dz, o);
    },
    line(ax, az, bx, bz) {
      const l = hyp(bx - ax, bz - az);
      if (l < 0.05) return;
      this.size++;
      const o = { ax, az, dx: (bx - ax) / l, dz: (bz - az) / l, l };
      for (let s = 0; s <= l + 3; s += 3) {
        const X = ax + o.dx * Math.min(s, l);
        const Z = az + o.dz * Math.min(s, l);
        for (const dx of [-2.5, 0, 2.5]) for (const dz of [-2.5, 0, 2.5]) put(X + dx, Z + dz, o);
      }
    },
    /** Everything within r metres of a place, for tests and plans. */
    near(x, z, r) {
      const out = new Set();
      for (let a = -r; a <= r; a += CELL) for (let b = -r; b <= r; b += CELL) for (const o of cells.get(Math.floor((x + a) / CELL) * 65536 + Math.floor((z + b) / CELL)) || []) out.add(o); // prettier-ignore
      return [...out];
    },
    /** What touches a ball of radius r at x, z? hit(nx, nz, depth, soft): n points out of the thing. */
    touch(x, z, r, hit) {
      const list = cells.get(Math.floor(x / CELL) * 65536 + Math.floor(z / CELL));
      if (!list) return;
      for (const o of list) {
        let px = o.x;
        let pz = o.z;
        if (o.l) {
          const u = Math.max(0, Math.min(o.l, (x - o.ax) * o.dx + (z - o.az) * o.dz));
          px = o.ax + o.dx * u;
          pz = o.az + o.dz * u;
        }
        const nx = x - px;
        const nz = z - pz;
        const q = hyp(nx, nz);
        const depth = r + (o.r || 0) - q;
        if (depth > 0 && q > 1e-4) hit(nx / q, nz / q, depth, !!o.soft);
      }
    },
  };
}

/** Side roads that the map leaves open: where each one is clear of the race road, and which way it runs there. */
function forgotten(T, closed) {
  const out = [];
  const { roads = [], bits = [] } = T.def.land || {};
  roads.forEach((w, n) => {
    if (w[0] <= 0 || bits[n] & 2) return; // field tracks, and the rings of roundabouts
    const L = [];
    for (let i = 1; i + 1 < w.length; i += 2) L.push([w[i] / 10, w[i + 1] / 10]);
    for (const line of [bits[n] & 4 ? L : null, bits[n] & 8 ? [...L].reverse() : null]) {
      if (!line || beside(T, ...line[0]) > 25) continue;
      let gone = 0;
      for (let i = 1; i < line.length && gone < 45; i++) {
        const [ax, az] = line[i - 1];
        const l = hyp(line[i][0] - ax, line[i][1] - az) || 1;
        const [dx, dz] = [(line[i][0] - ax) / l, (line[i][1] - az) / l];
        let at = -1;
        for (let s = 0; s < l && at < 0; s += 1) if (beside(T, ax + dx * s, az + dz * s) > 2.6) at = s;
        gone += l;
        if (at < 0) continue;
        const [x, z] = [ax + dx * at, az + dz * at];
        const near = (o) => hyp(o.x - x, o.z - z) < 13;
        if (beside(T, x, z) < 30 && !closed.some(near) && !out.some(near))
          out.push({ x, z, th: Math.atan2(dx, dz), r: w[0] });
        break;
      }
    }
  });
  return out;
}

/** The barriers that close a side road stand right at its mouth, square to the race road, and as wide as the mouth. */
export function closures(T) {
  const out = mapped(T);
  const more = forgotten(T, out).map((o) => [o.x * 10, o.z * 10, o.th * 100, o.r]);
  const all = [...out, ...mapped(T, more, true)];
  for (const b of all) b.line = barrierLine(T, b);
  return all;
}
/** The line on which the barrier of a closed road stands: wider than its mouth, bent like the road (or the roundabout) it stands at, and with both ends turned away from it, so that
 *  whoever touches it slides along and nobody meets the end of a fence. */
function barrierLine(T, b) {
  const FLARE = 4; // metres at each end that lead away from the road
  const free = (p) => beside(T, p[0], p[1]) > 1;
  const middle = [b.x, b.z];
  let place; // u metres along the road from the middle of the barrier, o metres further away from the road
  let wide = b.half + 3.4;
  if (b.ring) {
    const away = (o) => hyp(o.x - b.x, o.z - b.z) - o.r1;
    const g = T.rings.reduce((m, o) => (away(o) < away(m) ? o : m));
    const [R, a] = [hyp(b.x - g.x, b.z - g.z), Math.atan2(b.z - g.z, b.x - g.x)];
    place = (u, o) => [g.x + Math.cos(a + u / R) * (R + o), g.z + Math.sin(a + u / R) * (R + o)];
  } else {
    let [L, i, d] = [null, 0, 1e9];
    for (const list of [T.pts, ...T.cuts.map((C) => C.pts)])
      list.forEach((p, k) => {
        const m = hyp(p.x - b.x, p.z - b.z) - p.half;
        if (m < d) [L, i, d] = [list, k, m];
      });
    const p = L[i];
    const off = (b.x - p.x) * p.rx + (b.z - p.z) * p.rz;
    const side = Math.sign(off);
    const across = Math.abs(Math.cos(b.th) * p.tx - Math.sin(b.th) * p.tz);
    wide = Math.min(16, b.half / Math.max(0.35, across) + 3.4);
    place = (u, o) => {
      const q = L[Math.max(0, Math.min(L.length - 1, i + Math.round(u / T.ds)))];
      const far = Math.max(Math.abs(off), q.half + Math.min(q.bay ? 99 : 8, q.ex[side > 0 ? 1 : 0]) + 1.7) + o;
      return [q.x + q.rx * side * far, q.z + q.rz * side * far];
    };
  }
  const arm = (e) => {
    const out = [];
    for (let u = 2; u <= wide + FLARE; u += 2) {
      const p = place(e * u, Math.max(0, u - wide) * 0.75);
      if (!free(p)) break;
      out.push(p);
    }
    return out;
  };
  const line = [...arm(-1).reverse(), place(0, 0), ...arm(1)];
  if (line.length < 3 || !free(place(0, 0))) return [b.ends.slice(0, 2), middle, b.ends.slice(2)];
  [b.x, b.z] = place(0, 0);
  return line;
}
function mapped(T, blocks = T.def.land?.blocks || [], exact = false) {
  const out = [];
  for (const [bx, bz, th, r] of blocks) {
    let x = bx / 10;
    let z = bz / 10;
    let yaw = th / 100;
    const g = T.rings.find((o) => hyp(o.x - x, o.z - z) < o.r1 + 14);
    const q = T.locate(x, z);
    let s = q.s;
    if (exact) s = g ? g.a + (g.b - g.a) * onRing(g, x, z).f : q.s;
    else if (g) {
      const a = Math.atan2(z - g.z, x - g.x);
      const R = g.r1 + 2.4;
      x = g.x + Math.cos(a) * R;
      z = g.z + Math.sin(a) * R;
      yaw = Math.atan2(Math.cos(a), Math.sin(a));
      s = g.a + (g.b - g.a) * onRing(g, x, z).f;
    } else {
      const side = Math.sign(q.d);
      const keep = T.def.half + 4.6 + q.p.ex[side > 0 ? 1 : 0];
      const back = Math.max(0, Math.abs(q.d) - keep);
      // move along the side road itself, so that the barrier stays in the middle of its mouth
      const dir = [Math.sin(yaw), Math.cos(yaw)];
      const toRoad = -(dir[0] * q.p.rx + dir[1] * q.p.rz) * side;
      const m = Math.abs(toRoad) > 0.35 ? back / toRoad : 0;
      x += dir[0] * m;
      z += dir[1] * m;
    }
    // from the middle outwards, as wide as the mouth but never into the way of the race
    const end = (way) => {
      let u = 0;
      while (u < r + 1.8 && beside(T, x + Math.cos(yaw) * way * (u + 0.3), z - Math.sin(yaw) * way * (u + 0.3)) > 2.2)
        u += 0.3;
      return u;
    };
    const [a, b] = [end(-1), end(1)];
    if (a + b < 1.5) continue;
    const c = Math.cos(yaw);
    const n = Math.sin(yaw);
    const ends = [x - c * a, z + n * a, x + c * b, z - n * b];
    out.push({
      x: (ends[0] + ends[2]) / 2,
      z: (ends[1] + ends[3]) / 2,
      th: yaw,
      half: (a + b) / 2,
      ends,
      s,
      ring: !!g,
    });
  }
  return out;
}

/** How far a place is from the edge of anything that is driven on: the race road and its short cuts. Below 0 = on it. */
function beside(T, x, z) {
  const q = T.locate(x, z);
  let far = hyp(q.p.x - x, q.p.z - z) - q.p.half - Math.min(q.p.bay ? 99 : 8, q.p.ex[q.d > 0 ? 1 : 0]);
  // from one point to the next it cannot change by more than the way between them: whatever is too far to matter is skipped
  for (const C of T.cuts)
    for (let i = 0; i < C.N;) {
      const d = hyp(C.pts[i].x - x, C.pts[i].z - z) - C.half;
      far = Math.min(far, d);
      i += Math.max(1, Math.floor((d - far) / (C.ds * 1.02)));
    }
  return far;
}

/** A wall along a line of points. */
export function wallOf(T, line) {
  for (let i = 1; i < line.length; i++) T.solids.line(...line[i - 1], ...line[i]);
}

/** In front of whatever stands close to the road (fences with gaps, corners of houses) runs a smooth wall that one does not see: nobody gets caught between two pieces of a fence. */
export function smoothSides(T) {
  if (T.def.toy) return;
  const LOOK = 9; // so far beyond the asphalt something is close
  const SLOPE = 0.3; // this fast the wall comes and goes, per metre
  const n = T.pts.length;
  const cone = Math.ceil(LOOK / SLOPE / T.ds);
  for (const k of [0, 1]) {
    const e = k ? 1 : -1;
    const near = T.pts.map((p) => {
      const from = p.half + p.ex[k];
      if (p.lim[k] > 90) return 99;
      let d = 99;
      for (const o of T.solids.near(p.x + p.rx * e * from, p.z + p.rz * e * from, LOOK)) {
        if (!o.l) continue;
        for (let u = 0; u <= o.l; u += Math.min(1, Math.max(0.2, o.l / 2))) {
          const [x, z] = [o.ax + o.dx * u - p.x, o.az + o.dz * u - p.z];
          if (Math.abs(x * p.tx + z * p.tz) > T.ds) continue;
          const side = (x * p.rx + z * p.rz) * e;
          if (side > from - 0.5 && side < d) d = side;
        }
      }
      return d < from + LOOK ? Math.max(from + 0.3, d - 1.4) : 99;
    });
    const lim = T.pts.map((p) => p.lim[k]);
    for (let i = 0; i < n; i++) {
      if (near[i] > 90) continue;
      for (let j = -cone; j <= cone; j++) {
        const q = T.open ? i + j : (i + j + n) % n;
        if (q < 0 || q >= n || lim[q] > 90) continue;
        lim[q] = Math.min(lim[q], Math.max(T.pts[q].half + T.pts[q].ex[k] + 0.3, near[i] + Math.abs(j) * T.ds * SLOPE));
      }
    }
    // no steps: where the wall is close it is evened out
    T.pts.forEach((p, i) => {
      if (lim[i] > 20) return;
      let [sum, m] = [0, 0];
      for (let j = -4; j <= 4; j++) {
        const v = lim[T.open ? Math.max(0, Math.min(n - 1, i + j)) : (i + j + n) % n];
        if (v < 24) [sum, m] = [sum + v, m + 1];
      }
      p.lim = p.lim.map((v, q) => (q === k ? sum / m : v));
    });
  }
}

/** Everything solid that the map itself knows: closed side roads and the walls of houses near the road. Trees come from the picture (land.js). */
export function* fillSolids(T) {
  const L = T.def.land;
  if (!L) return;
  for (const b of T.closed) wallOf(T, b.line);
  for (const r of L.rails || []) if (beside(T, r[0], r[1]) < REACH && beside(T, r[2], r[3]) > 0.9) T.solids.line(...r); // fences of a known place
  // the island of a roundabout that only a fork passes
  for (const [x, z, r0] of L.rounds || []) {
    if (T.rings.some((g) => hyp(g.x - x, g.z - z) < 12)) continue;
    const at = (k) => [x + Math.cos((k / 20) * TAU) * r0, z + Math.sin((k / 20) * TAU) * r0];
    for (let k = 0; k < 20; k++) T.solids.line(...at(k), ...at(k + 1));
  }
  for (const h of L.houses) {
    yield;
    const x = h[2] / 10;
    const z = h[3] / 10;
    const q = T.locate(x, z);
    if (hyp(q.p.x - x, q.p.z - z) > REACH + 40) continue;
    for (let i = 2; i + 1 < h.length; i += 2) {
      const j = i + 3 < h.length ? i + 2 : 2;
      const [ax, az, bx, bz] = [h[i] / 10, h[i + 1] / 10, h[j] / 10, h[j + 1] / 10];
      const n = Math.ceil(hyp(bx - ax, bz - az) / 3);
      // a wall across the way is an arcade that one drives through
      const free = Array.from({ length: n + 1 }, (_, k) => k / n).every(
        (u) => beside(T, ax + (bx - ax) * u, az + (bz - az) * u) > 1,
      );
      if (free) T.solids.line(ax, az, bx, bz);
    }
  }
}

/** For every point: p.fast = the speed at which the bend there can be driven, already counting the way needed to brake for the bends after it. */
export function speedProfile(T, yaw = 1.6, brake = 26) {
  const n = T.N;
  const at = (i) => T.nth(i);
  for (let i = 0; i < n; i++) {
    let sharp = 0;
    for (const w of [5, 9]) sharp = Math.max(sharp, Math.abs(angDiff(at(i + w).th, at(i - w).th)) / (2 * w * T.ds));
    at(i).fast = Math.min(99, yaw / Math.max(sharp, 1e-3));
  }
  for (let pass = 0; pass < (T.open ? 1 : 2); pass++)
    for (let i = n - 2; i >= 0; i--) {
      const next = at(i + 1).fast;
      at(i).fast = Math.min(at(i).fast, Math.sqrt(next * next + 2 * brake * T.ds));
    }
  for (const C of T.cuts) {
    for (const p of C.pts) p.fast = Math.min(99, yaw / Math.max(Math.abs(p.k), 1e-3));
    if (!C.avenue) {
      // one brakes for the bends ahead in a lane too, and before one turns into it
      if (T.def.toy || !C.name) continue;
      for (let i = C.N - 2; i >= 0; i--)
        C.pts[i].fast = Math.min(C.pts[i].fast, Math.sqrt(C.pts[i + 1].fast ** 2 + 2 * brake * C.ds));
      C.slow = Math.min(...C.pts.slice(0, 16).map((p) => p.fast));
      continue;
    }
    // it ends in a roundabout
    C.pts.at(-1).fast = 25;
    for (let i = C.N - 2; i >= 0; i--)
      C.pts[i].fast = Math.min(C.pts[i].fast, Math.sqrt(C.pts[i + 1].fast ** 2 + 2 * brake * C.ds));
  }
}

/** The bends worth a warning: where they begin and end, how far they turn (+ = right), and how fast they can be driven. */
export function findBends(T) {
  const out = [];
  for (const p of T.pts) {
    if (Math.abs(p.k) < 1 / 55) continue;
    const last = out.at(-1);
    if (last && p.s - last.to < 14 && Math.sign(p.k) === -Math.sign(last.turn)) {
      last.to = p.s;
      last.turn -= p.k * T.ds;
      last.fast = Math.min(last.fast, p.fast);
    } else out.push({ from: p.s, to: p.s, turn: -p.k * T.ds || -1e-6, fast: p.fast });
  }
  return out.filter((b) => Math.abs(b.turn) > 0.5);
}
