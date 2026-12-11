// Simulation: roads, cars, queues, demand, rings, weeks. No drawing here.
import { COLS, ROWS, mulberry } from "./data.js";

export const WEEK_SECONDS = 80;
export const HPS = (24 * 7) / WEEK_SECONDS; // game hours per real second
const CAR_SPEED = 2.0; // cells per second
const key = (x, y) => y * COLS + x;
const INF = 1e9;

export class Sim {
  constructor(world, seed = 1) {
    this.world = world;
    this.rng = mulberry(seed * 977 + 3);
    this.homeKey = key(world.home.x, world.home.y);
    this.destKey = world.dests.map((d) => key(d.x, d.y));
    this.active = world.dests.map((_, i) => i < 3);
    this.appearAt = world.dests.map(() => -1); // sim time of appearance, for animation
    this.roads = new Map();
    this.inv = { roads: 38, bridges: 2, hwy: 0, round: 0, park: 0 };
    this.cap = 1;
    this.toQ = world.dests.map(() => []); // waiting at home for dest i
    this.homeQ = world.dests.map(() => []); // waiting at dest i for home
    this.ring = world.dests.map(() => 0);
    this.park = world.dests.map(() => 0);
    this.returns = [];
    this.cars = [];
    this.time = 0;
    this.hours = 8; // Sunday 08:00
    this.weekIndex = 0;
    this.delivered = 0;
    this.version = 0;
    this.over = null;
    this.pending = null; // upgrade options awaiting a choice
    this.events = [];
    this.firstDelivery = false;
    this.armed = false; // the clock starts when the first road reaches a place
    this.armedAt = 0;
    this.armCheck = 0;
    for (let i = 0; i < 2; i++) this.addCar();
  }
  get dow() { return Math.floor(this.hours / 24) % 7; }
  get hour() { return this.hours % 24; }
  get week() { return this.weekIndex + 1; }
  get nodeCount() { return this.active.filter(Boolean).length; }

  addCar() {
    const name = this.world.cars[this.cars.length % this.world.cars.length];
    const c = { name, cell: this.homeKey, path: null, pi: 0, p: 0, cargo: null, target: -1, node: "home", cool: 0, wait: 0, stuck: 0, ang: 0 };
    this.cars.push(c);
    return c;
  }
  nextCarName() { return this.world.cars[this.cars.length % this.world.cars.length]; }

  // ---- graph -------------------------------------------------------------------------------------------------
  isNode(k) { return this.roads.has(k) || k === this.homeKey || this.destKey.some((dk, i) => dk === k && this.active[i]); }
  cellSpeed(k) { const r = this.roads.get(k); return r && r.fast ? 2 : 1; }
  neighbors(k) {
    const x = k % COLS, y = (k / COLS) | 0, out = [];
    if (x > 0) out.push(k - 1);
    if (x < COLS - 1) out.push(k + 1);
    if (y > 0) out.push(k - COLS);
    if (y < ROWS - 1) out.push(k + COLS);
    return out;
  }
  dijkstra(from) {
    const n = COLS * ROWS, dist = new Float64Array(n).fill(INF), prev = new Int32Array(n).fill(-1), done = new Uint8Array(n);
    dist[from] = 0;
    for (;;) {
      let u = -1, best = INF;
      // linear scan is fine for a 15x26 grid
      for (let k = 0; k < n; k++) if (!done[k] && dist[k] < best) { best = dist[k]; u = k; }
      if (u < 0) break;
      done[u] = 1;
      for (const v of this.neighbors(u)) {
        if (done[v] || !this.isNode(v)) continue;
        const nd = best + 1 / this.cellSpeed(v);
        if (nd < dist[v]) { dist[v] = nd; prev[v] = u; }
      }
    }
    return { dist, prev };
  }
  pathFrom(prev, from, to) {
    const out = [to];
    let k = to;
    while (k !== from) { k = prev[k]; if (k < 0) return null; out.push(k); }
    return out.reverse();
  }

  // ---- building ----------------------------------------------------------------------------------------------
  addRoad(x, y) {
    if (x < 0 || y < 0 || x >= COLS || y >= ROWS) return "out";
    const k = key(x, y);
    if (this.roads.has(k)) return "exists";
    if (k === this.homeKey) return "node";
    const di = this.destKey.indexOf(k);
    if (di >= 0) return this.active[di] ? "node" : "blocked";
    const river = this.world.river.has(k);
    if (this.inv.roads < 1) return "no_budget";
    if (river && this.inv.bridges < 1) return "no_bridge";
    this.inv.roads--;
    if (river) this.inv.bridges--;
    this.roads.set(k, { fast: false, round: false, bridge: river });
    this.version++;
    return "ok";
  }
  removeRoad(x, y) {
    const k = key(x, y), r = this.roads.get(k);
    if (!r) return false;
    this.inv.roads++;
    if (r.bridge) this.inv.bridges++;
    if (r.fast) this.inv.hwy++;
    if (r.round) this.inv.round++;
    this.roads.delete(k);
    this.version++;
    return true;
  }
  setFast(x, y) { const r = this.roads.get(key(x, y)); if (!r || r.fast || this.inv.hwy < 1) return false; r.fast = true; this.inv.hwy--; this.version++; return true; }
  setRound(x, y) { const r = this.roads.get(key(x, y)); if (!r || r.round || this.inv.round < 1) return false; r.round = true; this.inv.round--; return true; }
  buildPark(i) { if (!this.active[i] || this.inv.park < 1 || this.park[i] >= 2) return false; this.park[i]++; this.inv.park--; return true; }
  capOf(i) { return 5 + 5 * this.park[i]; }
  pile(i) { return this.toQ[i].length + this.homeQ[i].length; }

  // ---- upgrades ----------------------------------------------------------------------------------------------
  makeOptions() {
    const pool = [];
    if (this.cars.length < 8) pool.push({ id: "car", title: "עוד רכב", sub: this.nextCarName(), desc: "מצטרף לצי ויוצא מהבית", apply: () => this.addCar() });
    if (this.cap < 4) pool.push({ id: "pool", title: "קארפול", sub: "עד " + (this.cap + 1) + " נוסעים", desc: "כל רכב לוקח נוסע נוסף לאותו יעד", apply: () => { this.cap++; } });
    pool.push({ id: "bridge", title: "גשר / מנהרה", sub: "+2", desc: "מעבר מעל הנחל", apply: () => { this.inv.bridges += 2; } });
    pool.push({ id: "round", title: "כיכר", sub: "+2", desc: "מונעת עומס בצומת עמוס", apply: () => { this.inv.round += 2; } });
    pool.push({ id: "hwy", title: "כביש מהיר", sub: "+10 קטעים", desc: "רכבים נוסעים בו פי שניים מהר", apply: () => { this.inv.hwy += 10; } });
    pool.push({ id: "park", title: "חניון ביעד", sub: "+1", desc: "יעד מחזיק עוד 5 ממתינים", apply: () => { this.inv.park += 1; } });
    pool.push({ id: "roads", title: "עוד אספלט", sub: "+20", desc: "תקציב כבישים נוסף", apply: () => { this.inv.roads += 20; } });
    const out = [];
    // early weeks always offer a car; otherwise two random distinct options
    if (this.weekIndex <= 2 && pool[0].id === "car") out.push(pool.shift());
    while (out.length < 2 && pool.length) out.push(pool.splice(Math.floor(this.rng() * pool.length), 1)[0]);
    return out;
  }
  choose(opt) { opt.apply(); this.pending = null; this.events.push({ type: "upgrade" }); }

  // ---- update ------------------------------------------------------------------------------------------------
  update(dt) {
    if (this.over || this.pending) return;
    if (!this.armed) {
      this.armCheck -= dt;
      if (this.armCheck > 0) return;
      this.armCheck = 0.25;
      const { dist } = this.dijkstra(this.homeKey);
      const i = this.destKey.findIndex((k, j) => this.active[j] && dist[k] < INF);
      if (i < 0) return;
      this.armed = true; this.armedAt = this.time;
      this.toQ[i].push({ t: this.time }); // someone is already waiting, so the first car leaves at once
      this.events.push({ type: "armed" });
      return;
    }
    this.time += dt;
    const dH = dt * HPS;
    const prevWeek = Math.floor(this.hours / 168);
    this.hours += dH;
    this.spawn(dH);
    this.deliverReturns();
    this.moveCars(dt);
    this.updateRings(dt);
    if (Math.floor(this.hours / 168) > prevWeek) this.endOfWeek();
  }
  endOfWeek() {
    this.weekIndex++;
    this.inv.roads += 14;
    const nxt = this.active.indexOf(false);
    if (nxt >= 0) {
      // a road on the cell where the new place appears is swept away (refunded)
      const x = this.world.dests[nxt].x, y = this.world.dests[nxt].y;
      this.removeRoad(x, y);
      this.active[nxt] = true; this.appearAt[nxt] = this.time;
      this.events.push({ type: "newDest", i: nxt });
    }
    this.pending = this.makeOptions();
  }
  spawn(dH) {
    const ramp = Math.min(2.4, 1 + 0.13 * this.weekIndex);
    const h = Math.floor(this.hour), dow = this.dow;
    this.world.dests.forEach((d, i) => {
      if (!this.active[i]) return;
      let mean = 0.010 * d.w * d.hf[h] * d.df[dow] * ramp * dH;
      while (mean > 0) {
        if (this.rng() < Math.min(1, mean)) this.toQ[i].push({ t: this.time });
        mean -= 1;
      }
    });
  }
  deliverReturns() {
    for (let j = this.returns.length - 1; j >= 0; j--) {
      const r = this.returns[j];
      if (r.at <= this.hours) { this.homeQ[r.i].push({ t: this.time }); this.returns.splice(j, 1); }
    }
  }
  updateRings(dt) {
    this.world.dests.forEach((_, i) => {
      if (!this.active[i]) return;
      const fill = this.weekIndex === 0 ? 40 : 26;
      if (this.pile(i) > this.capOf(i) && this.time > this.armedAt + 25) {
        const before = this.ring[i];
        this.ring[i] = Math.min(1, before + dt / fill);
        if (Math.floor(before * 10) !== Math.floor(this.ring[i] * 10) && this.ring[i] > 0.4) this.events.push({ type: "warn", i });
        if (this.ring[i] >= 1) { this.over = { i }; this.events.push({ type: "over", i }); }
      } else this.ring[i] = Math.max(0, this.ring[i] - dt / 12);
    });
  }

  carsHeading(i) { return this.cars.filter((c) => c.target === i && !c.cargo && c.path).length; }

  startPath(c, path, target) {
    if (c.cell === this.homeKey) c.leftAt = this.time;
    c.path = path; c.pi = 0; c.p = 0; c.target = target; c.pv = this.version; c.stuck = 0;
  }
  dispatch(c) {
    const at = c.cell;
    const { dist, prev } = this.dijkstra(at);
    const reach = (k) => dist[k] < INF;
    if (at === this.homeKey) {
      let best = -1, bt = INF;
      this.world.dests.forEach((_, i) => { if (this.active[i] && this.toQ[i].length && reach(this.destKey[i]) && this.toQ[i][0].t < bt) { bt = this.toQ[i][0].t; best = i; } });
      if (best >= 0) {
        const n = Math.min(this.cap, this.toQ[best].length);
        c.cargo = { dest: best, items: this.toQ[best].splice(0, n), dir: "out" };
        c.wait = 0.35;
        this.startPath(c, this.pathFrom(prev, at, this.destKey[best]), best);
        return;
      }
      // pick someone up from a far queue nobody is driving to
      best = -1; bt = INF;
      this.world.dests.forEach((_, i) => {
        if (!this.active[i] || !this.homeQ[i].length || !reach(this.destKey[i])) return;
        if (this.carsHeading(i) * this.cap >= this.homeQ[i].length) return;
        if (this.homeQ[i][0].t < bt) { bt = this.homeQ[i][0].t; best = i; }
      });
      if (best >= 0) this.startPath(c, this.pathFrom(prev, at, this.destKey[best]), best);
      return;
    }
    const di = this.destKey.indexOf(at);
    if (di >= 0 && this.homeQ[di].length && reach(this.homeKey)) {
      const n = Math.min(this.cap, this.homeQ[di].length);
      c.cargo = { dest: di, items: this.homeQ[di].splice(0, n), dir: "in" };
      c.wait = 0.35;
      this.startPath(c, this.pathFrom(prev, at, this.homeKey), -1);
    } else if (reach(this.homeKey)) {
      this.startPath(c, this.pathFrom(prev, at, this.homeKey), -1); // go back to the gate
    }
  }
  arrive(c) {
    c.cell = c.path[c.path.length - 1];
    c.path = null; c.p = 0; c.target = -1;
    if (c.cargo) {
      const cg = c.cargo; c.cargo = null;
      this.delivered += cg.items.length;
      this.firstDelivery = true;
      const px = c.cell % COLS, py = (c.cell / COLS) | 0;
      this.events.push({ type: "deliver", x: px, y: py, n: cg.items.length });
      if (cg.dir === "out") for (let j = 0; j < cg.items.length; j++) if (this.rng() < 0.92) this.returns.push({ i: cg.dest, at: this.hours + 3 + this.rng() * 7 });
    }
    c.cool = 0.1; c.wait = 0.3;
  }
  dumpCargo(c) {
    if (c.cargo) { (c.cargo.dir === "out" ? this.toQ : this.homeQ)[c.cargo.dest].unshift(...c.cargo.items); c.cargo = null; }
  }
  moveCars(dt) {
    const load = new Map();
    for (const c of this.cars) if (c.path) { const k = c.path[Math.min(c.path.length - 1, c.pi + (c.p > 0.5 ? 1 : 0))]; load.set(k, (load.get(k) ?? 0) + 1); }
    for (const c of this.cars) {
      if (c.wait > 0) { c.wait -= dt; continue; }
      if (!c.path) {
        // a car on a removed cell is lifted back to the gate
        if (!this.isNode(c.cell)) { this.dumpCargo(c); c.cell = this.homeKey; }
        c.cool -= dt;
        if (c.cool <= 0) { c.cool = 0.3; this.dispatch(c); }
        continue;
      }
      if (c.pv !== this.version) {
        c.pv = this.version;
        const rest = c.path.slice(c.pi);
        const ok = rest.every((k, j) => this.isNode(k) && (j === 0 || this.neighbors(rest[j - 1]).includes(k)));
        if (!ok) {
          const here = c.path[c.pi];
          if (!this.isNode(here)) { this.dumpCargo(c); c.path = null; c.cell = this.homeKey; continue; }
          const goal = c.path[c.path.length - 1];
          const { dist, prev } = this.dijkstra(here);
          if (dist[goal] < INF) { c.path = this.pathFrom(prev, here, goal); c.pi = 0; c.p = 0; }
          else { c.stuck += dt; if (c.stuck > 8) { this.dumpCargo(c); c.path = null; c.cell = this.homeKey; } continue; }
        }
      }
      if (c.pi >= c.path.length - 1) { this.arrive(c); continue; }
      const next = c.path[c.pi + 1], r = this.roads.get(next);
      const n = load.get(next) ?? 1;
      const jam = r && r.round ? 1 : 1 / (1 + 0.3 * Math.max(0, n - 1));
      const aroundRound = this.neighbors(next).some((q) => this.roads.get(q)?.round) ? 1 : jam;
      c.p += dt * CAR_SPEED * this.cellSpeed(next) * Math.max(jam, aroundRound);
      const a = c.path[c.pi], b = next;
      c.ang = Math.atan2(((b / COLS) | 0) - ((a / COLS) | 0), (b % COLS) - (a % COLS));
      while (c.p >= 1 && c.pi < c.path.length - 1) { c.p -= 1; c.pi++; c.cell = c.path[c.pi]; if (c.pi >= c.path.length - 1) break; }
      if (c.pi >= c.path.length - 1) this.arrive(c);
    }
  }
}
export { key };
