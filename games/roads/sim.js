// Simulation: roads, cars (queues, junctions), waiting people, rings, weeks. No drawing here.
import { COLS, ROWS, mulberry } from "./data.js";

export const WEEK_SECONDS = 60;
export const HPS = (24 * 7) / WEEK_SECONDS; // game hours per real second
const CAR_SPEED = 2.0; // cells per second
const GAP = 0.42; // spacing between cars on one road piece (in cells)
const INF = 1e9;
export const key = (x, y) => y * COLS + x;
export const REVEAL_FIRST = 38, REVEAL_EVERY = 42, LIGHT_PERIOD = 2.5;

export class Sim {
  constructor(world, seed = 1) {
    this.world = world;
    this.rng = mulberry(seed * 977 + 3);
    this.N = world.dests.length;
    this.HOME = this.N;
    this.nodeKey = [...world.dests.map((d) => key(d.x, d.y)), key(world.home.x, world.home.y)];
    this.homeKey = this.nodeKey[this.N];
    this.keyToNode = new Map(this.nodeKey.map((k, i) => [k, i]));
    this.active = world.dests.map((_, i) => i < 1);
    this.appearAt = world.dests.map(() => -1);
    this.roads = new Map(); // key -> { fast, ctl: null|'light'|'round', bridge, born }
    this.adj = new Map(); // explicit road links: key -> Set of linked keys (8 directions)
    this.history = []; // undoable strokes and erases, newest last
    this.viewRect = null; // set by the camera: places only appear inside it
    this.inv = { roads: 40, bridges: 2, hwy: 0, round: 0, light: 0 };
    this.cap = 2;
    this.q = Array.from({ length: this.N + 1 }, () => []); // waiting at each node: { t, to }
    this.ring = world.dests.map(() => 0);
    this.returns = [];
    this.cars = [];
    this.time = 0;
    this.hours = 8;
    this.weekIndex = 0;
    this.delivered = 0;
    this.version = 0;
    this.over = null;
    this.pending = null;
    this.events = [];
    this.firstDelivery = false;
    this.armed = false;
    this.armedAt = 0;
    this.armCheck = 0;
    this.nextReveal = Infinity;
    this.serial = 0;
    for (let i = 0; i < 2; i++) this.addCar();
  }
  get dow() { return Math.floor(this.hours / 24) % 7; }
  get hour() { return this.hours % 24; }
  get week() { return this.weekIndex + 1; }
  pile(i) { return this.q[i].length + this.q[this.HOME].filter((it) => it.to === i).length; }
  capOf() { return 6; }
  nodeIdx(k) { const n = this.keyToNode.get(k); return n === undefined ? -1 : n === this.HOME || this.active[n] ? n : -1; }
  lightGreen() { return Math.floor(this.time / LIGHT_PERIOD) % 2; } // 0: east-west goes, 1: north-south goes

  addCar() {
    const name = this.world.cars[this.cars.length % this.world.cars.length];
    const c = { id: this.serial++, name, cell: this.homeKey, path: null, pi: 0, p: 0, cargo: null, target: -1, cool: 0, wait: 0, stuck: 0, ang: 0, grant: -1, blocked: 0, free: 0, wstart: 0 };
    this.cars.push(c);
    return c;
  }
  nextCarName() { return this.world.cars[this.cars.length % this.world.cars.length]; }

  // ---- graph ------------------------------------------------------------------------------------------------
  isNode(k) { return this.roads.has(k) || this.nodeIdx(k) >= 0; }
  cellSpeed(k) { const r = this.roads.get(k); return r && r.fast ? 2 : 1; }
  neighbors(k) { return this.adj.get(k) ?? new Set(); }
  // the (up to 8) cells around k, on the grid
  around(k) {
    const x = k % COLS, y = (k / COLS) | 0, out = [];
    for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
      if (!dx && !dy) continue;
      const nx = x + dx, ny = y + dy;
      if (nx >= 0 && ny >= 0 && nx < COLS && ny < ROWS) out.push(ny * COLS + nx);
    }
    return out;
  }
  exists(k) { return this.roads.has(k) || this.nodeIdx(k) >= 0; }
  link(a, b) {
    if (a === b) return false;
    if (!this.adj.has(a)) this.adj.set(a, new Set());
    if (!this.adj.has(b)) this.adj.set(b, new Set());
    if (this.adj.get(a).has(b)) return false;
    this.adj.get(a).add(b); this.adj.get(b).add(a); return true;
  }
  unlink(a, b) { this.adj.get(a)?.delete(b); this.adj.get(b)?.delete(a); }
  isDiag(a, b) { return a % COLS !== b % COLS && ((a / COLS) | 0) !== ((b / COLS) | 0); }
  isJunction(k) { return this.roads.has(k) && this.neighbors(k).size >= 3; }
  dijkstra(from) {
    const n = COLS * ROWS, dist = new Float64Array(n).fill(INF), prev = new Int32Array(n).fill(-1), done = new Uint8Array(n);
    dist[from] = 0;
    for (;;) {
      let u = -1, best = INF;
      for (let k = 0; k < n; k++) if (!done[k] && dist[k] < best) { best = dist[k]; u = k; }
      if (u < 0) break;
      done[u] = 1;
      for (const v of this.neighbors(u)) {
        if (done[v] || !this.isNode(v)) continue;
        const r = this.roads.get(v);
        const nd = best + (this.isDiag(u, v) ? 1.4142 : 1) / this.cellSpeed(v) + (r && !r.ctl && this.isJunction(v) ? 0.35 : 0);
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

  // ---- building ---------------------------------------------------------------------------------------------
  // What would drawing this chain of cells do? Cells already built are skipped; the chain is cut where the budget ends.
  plan(cells) {
    let roads = this.inv.roads, bridges = this.inv.bridges, cut = false;
    const ok = [], over = [], seen = new Set();
    for (const k of cells) {
      if (seen.has(k)) continue;
      seen.add(k);
      if (this.roads.has(k) || k === this.homeKey) continue;
      const di = this.keyToNode.get(k);
      if (di !== undefined) { if (this.active[di]) continue; over.push(k); continue; }
      const river = this.world.river.has(k);
      if (cut || roads < 1 || (river && bridges < 1)) { cut = true; over.push(k); continue; }
      roads--; if (river) bridges--;
      ok.push(k);
    }
    return { ok, over, left: roads };
  }
  // Build a drawn stroke: new tiles (budget permitting) and the links between consecutive cells.
  buildStroke(cells) {
    const plan = this.plan(cells), over = new Set(plan.over), built = [], links = [];
    for (const k of plan.ok) {
      const river = this.world.river.has(k);
      this.inv.roads--; if (river) this.inv.bridges--;
      this.roads.set(k, { fast: false, ctl: null, bridge: river, born: this.time });
      built.push(k);
    }
    for (let i = 1; i < cells.length; i++) {
      const a = cells[i - 1], b = cells[i];
      if (over.has(a) || over.has(b)) break;
      if (a !== b && this.exists(a) && this.exists(b) && this.link(a, b)) links.push([a, b]);
    }
    if (built.length || links.length) { this.version++; this.history.push({ t: "build", built, links }); if (this.history.length > 40) this.history.shift(); }
    return built.length;
  }
  // erase tiles, remembering them so the erase can be undone
  eraseCells(ks) {
    const snap = ks.filter((k) => this.roads.has(k)).map((k) => ({ k, r: { ...this.roads.get(k) }, nb: [...this.neighbors(k)] }));
    const n = this.removeCells(snap.map((o) => o.k));
    if (n) { this.history.push({ t: "erase", snap }); if (this.history.length > 40) this.history.shift(); }
    return n;
  }
  get canUndo() { return this.history.length > 0; }
  undo() {
    const h = this.history.pop();
    if (!h) return null;
    if (h.t === "build") {
      for (const [a, b] of h.links) this.unlink(a, b);
      this.removeCells(h.built.filter((k) => this.roads.has(k)));
    } else {
      for (const { k, r, nb } of h.snap) {
        if (this.roads.has(k) || this.inv.roads < 1 || (r.bridge && this.inv.bridges < 1)) continue;
        this.inv.roads--; if (r.bridge) this.inv.bridges--;
        const keep = { ...r };
        if (keep.fast) { if (this.inv.hwy > 0) this.inv.hwy--; else keep.fast = false; }
        if (keep.ctl === "round") { if (this.inv.round > 0) this.inv.round--; else keep.ctl = null; }
        if (keep.ctl === "light") { if (this.inv.light > 0) this.inv.light--; else keep.ctl = null; }
        this.roads.set(k, keep);
      }
      for (const { k, nb } of h.snap) for (const q of nb) if (this.roads.has(k) && this.exists(q)) this.link(k, q);
    }
    this.version++;
    return h.t;
  }
  removeCells(ks) {
    let n = 0;
    for (const k of ks) {
      const r = this.roads.get(k);
      if (!r) continue;
      this.inv.roads++;
      if (r.bridge) this.inv.bridges++;
      if (r.fast) this.inv.hwy++;
      if (r.ctl === "round") this.inv.round++;
      if (r.ctl === "light") this.inv.light++;
      for (const q of [...this.neighbors(k)]) this.unlink(k, q);
      this.adj.delete(k);
      this.roads.delete(k); n++;
    }
    if (n) this.version++;
    return n;
  }
  setFast(k) { const r = this.roads.get(k); if (!r || r.fast || this.inv.hwy < 1) return false; r.fast = true; this.inv.hwy--; this.version++; return true; }
  setCtl(k, kind) {
    const r = this.roads.get(k), tok = kind === "round" ? "round" : "light";
    if (!r || !this.isJunction(k) || r.ctl || this.inv[tok] < 1) return false;
    r.ctl = kind; this.inv[tok]--; return true;
  }

  // ---- upgrades ---------------------------------------------------------------------------------------------
  makeOptions() {
    const pool = [];
    if (this.cars.length < 8) pool.push({ id: "car", icon: "car", title: "עוד רכב", sub: this.nextCarName(), desc: "מצטרף לצי ויוצא מהבית", apply: () => this.addCar() });
    pool.push({ id: "light", icon: "light", title: "רמזור", sub: "+2", desc: "מסדר את התנועה בצומת עמוס", apply: () => { this.inv.light += 2; } });
    pool.push({ id: "round", icon: "round", title: "כיכר", sub: "+2", desc: "צומת זורם בלי לעצור", apply: () => { this.inv.round += 2; } });
    pool.push({ id: "hwy", icon: "hwy", title: "כביש מהיר", sub: "+10 קטעים", desc: "רכבים נוסעים בו פי שניים מהר", apply: () => { this.inv.hwy += 10; } });
    pool.push({ id: "bridge", icon: "bridge", title: "גשר", sub: "+2", desc: "מעבר מעל הנחל", apply: () => { this.inv.bridges += 2; } });
    pool.push({ id: "roads", icon: "road", title: "עוד כביש", sub: "+20 משבצות", desc: "תקציב כבישים נוסף", apply: () => { this.inv.roads += 20; } });
    const out = [];
    if (this.weekIndex <= 1 && pool[0].id === "car") out.push(pool.shift());
    while (out.length < 2 && pool.length) out.push(pool.splice(Math.floor(this.rng() * pool.length), 1)[0]);
    return out;
  }
  choose(opt) { opt.apply(); this.pending = null; this.events.push({ type: "upgrade" }); }

  // ---- update -----------------------------------------------------------------------------------------------
  update(dt) {
    if (this.over || this.pending) return;
    if (!this.armed) {
      this.armCheck -= dt;
      if (this.armCheck > 0) return;
      this.armCheck = 0.25;
      const { dist } = this.dijkstra(this.homeKey);
      const i = this.world.dests.findIndex((_, j) => this.active[j] && dist[this.nodeKey[j]] < INF);
      if (i < 0) return;
      this.armed = true; this.armedAt = this.time; this.nextReveal = this.time + REVEAL_FIRST;
      this.q[this.HOME].push({ t: this.time, to: i }); // someone is already waiting
      this.events.push({ type: "armed" });
      return;
    }
    this.time += dt;
    const dH = dt * HPS, prevWeek = Math.floor(this.hours / 168);
    this.hours += dH;
    this.spawn(dH);
    this.deliverReturns();
    this.moveCars(dt);
    this.updateRings(dt);
    if (this.time >= this.nextReveal) this.reveal();
    if (Math.floor(this.hours / 168) > prevWeek) this.endOfWeek();
  }
  inView(i) {
    const v = this.viewRect, d = this.world.dests[i];
    return !v || (d.x + 0.5 > v.x0 + 0.9 && d.x + 0.5 < v.x1 - 0.9 && d.y + 0.5 > v.y0 + 1.7 && d.y + 0.5 < v.y1 - 1.3);
  }
  reveal() {
    const nxt = this.active.indexOf(false);
    if (nxt < 0) { this.nextReveal = Infinity; return; }
    if (this.viewRect && !this.inView(nxt)) return; // the camera is still zooming out toward it
    this.removeCells([this.nodeKey[nxt]]); // a road under the new place is swept away (and refunded)
    this.active[nxt] = true; this.appearAt[nxt] = this.time;
    this.nextReveal = this.time + REVEAL_EVERY;
    this.events.push({ type: "newDest", i: nxt });
  }
  endOfWeek() {
    this.weekIndex++;
    this.inv.roads += 12;
    this.pending = this.makeOptions();
  }
  spawn(dH) {
    const ramp = Math.min(2.4, 1 + 0.12 * this.weekIndex), act = this.active.filter(Boolean).length, early = act < 3 ? 1.7 : 1;
    const h = Math.floor(this.hour), dow = this.dow;
    this.world.dests.forEach((d, i) => {
      if (!this.active[i]) return;
      let mean = 0.010 * early * d.w * d.hf[h] * d.df[dow] * ramp * dH;
      while (mean > 0) { if (this.rng() < Math.min(1, mean)) this.q[this.HOME].push({ t: this.time, to: i }); mean -= 1; }
    });
  }
  deliverReturns() {
    for (let j = this.returns.length - 1; j >= 0; j--) {
      const r = this.returns[j];
      if (r.at <= this.hours) { this.q[r.node].push({ t: this.time, to: r.to }); this.returns.splice(j, 1); }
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

  // ---- cars -------------------------------------------------------------------------------------------------
  carsHeading(m) { return this.cars.filter((c) => c.target === m && !c.cargo && c.path).length; }
  startPath(c, path, target) {
    if (!path || path.length < 2) { c.path = null; return; }
    if (c.cell === this.homeKey) c.leftAt = this.time;
    c.path = path; c.pi = 0; c.p = 0; c.target = target; c.pv = this.version; c.stuck = 0; c.grant = -1; c.blocked = 0;
  }
  bonus(m) { return m < this.N && this.ring[m] > 0.25 ? 1000 : 0; }
  dispatch(c) {
    const at = c.cell, n = this.nodeIdx(at);
    const { dist, prev } = this.dijkstra(at);
    const reach = (m) => dist[this.nodeKey[m]] < INF && (m === this.HOME || this.active[m]);
    if (n >= 0 && this.q[n].length) {
      let best = -1, bt = INF;
      for (const it of this.q[n]) if (it.to !== n && reach(it.to)) { const v = it.t - this.bonus(it.to); if (v < bt) { bt = v; best = it.to; } }
      if (best >= 0) {
        const items = [];
        for (let j = 0; j < this.q[n].length && items.length < this.cap; ) { if (this.q[n][j].to === best) items.push(this.q[n].splice(j, 1)[0]); else j++; }
        c.cargo = { to: best, from: n, items }; c.wait = 0.35;
        this.startPath(c, this.pathFrom(prev, at, this.nodeKey[best]), best);
        return;
      }
    }
    let best = -1, bt = INF;
    for (let m = 0; m <= this.N; m++) {
      if (m === n || !this.q[m].length || !reach(m)) continue;
      if (!this.q[m].some((it) => reach(it.to) && it.to !== m)) continue;
      if (this.carsHeading(m) * this.cap >= this.q[m].length) continue;
      const v = this.q[m][0].t - this.bonus(m);
      if (v < bt) { bt = v; best = m; }
    }
    if (best >= 0) { this.startPath(c, this.pathFrom(prev, at, this.nodeKey[best]), best); return; }
    if (n !== this.HOME && reach(this.HOME)) this.startPath(c, this.pathFrom(prev, at, this.homeKey), this.HOME);
  }
  arrive(c) {
    c.cell = c.path[c.path.length - 1];
    c.path = null; c.p = 0; c.target = -1; c.grant = -1;
    if (c.cargo) {
      const cg = c.cargo; c.cargo = null;
      this.delivered += cg.items.length;
      this.firstDelivery = true;
      this.events.push({ type: "deliver", x: c.cell % COLS, y: (c.cell / COLS) | 0, n: cg.items.length, to: cg.to });
      if (cg.to < this.N) for (const it of cg.items) {
        if (this.rng() > 0.92) continue;
        const partners = (this.world.dests[cg.to].partners ?? []).filter((j) => this.active[j] && j !== cg.from);
        const to = partners.length && this.rng() < 0.3 ? partners[Math.floor(this.rng() * partners.length)] : this.HOME;
        this.returns.push({ node: cg.to, to, at: this.hours + 3 + this.rng() * 7 });
        void it;
      }
    }
    c.cool = 0.1; c.wait = 0.3;
  }
  dumpCargo(c) {
    if (c.cargo) { this.q[c.cargo.from].unshift(...c.cargo.items); c.cargo = null; }
  }
  axisOf(a, b) { const dx = Math.abs((a % COLS) - (b % COLS)), dy = Math.abs(((a / COLS) | 0) - ((b / COLS) | 0)); return dy > dx ? 1 : 0; }
  moveCars(dt) {
    const edge = new Map(), occ = new Map(), waiters = new Map();
    const ek = (c, o = 0) => c.path[c.pi + o] * 4096 + c.path[c.pi + o + 1];
    for (const c of this.cars) {
      if (!c.path || c.pi >= c.path.length - 1) continue;
      const k = ek(c); (edge.get(k) ?? edge.set(k, []).get(k)).push(c);
      if (c.grant >= 0) (occ.get(c.grant) ?? occ.set(c.grant, []).get(c.grant)).push(c);
      const J = c.path[c.pi + 1];
      if (c.grant !== J && c.p < 0.5 && this.isJunction(J)) {
        if (c.waitJ !== J) { c.waitJ = J; c.wstart = this.time; }
        (waiters.get(J) ?? waiters.set(J, []).get(J)).push(c);
      }
    }
    // who may enter which junction
    for (const [J, list] of waiters) {
      list.sort((a, b) => a.wstart - b.wstart || a.id - b.id);
      const ctl = this.roads.get(J)?.ctl, here = occ.get(J) ?? [];
      let taken = here.length;
      const green = this.lightGreen();
      for (const w of list) {
        const ax = this.axisOf(w.path[w.pi], J);
        let ok;
        if (ctl === "round") ok = taken < 3;
        else if (ctl === "light") ok = (ax === green || !list.some((x) => this.axisOf(x.path[x.pi], J) === green)) && taken < 2 && here.every((o) => o.grantAxis === ax);
        else ok = taken === 0;
        if (ok && w.p > 0.25) { w.grant = J; w.grantAxis = ax; taken++; here.push(w); }
        if (!ok && ctl !== "round") break;
      }
    }
    for (const c of this.cars) {
      if (c.wait > 0) { c.wait -= dt; continue; }
      if (!c.path) {
        if (!this.isNode(c.cell)) { this.dumpCargo(c); c.cell = this.homeKey; }
        c.cool -= dt;
        if (c.cool <= 0) { c.cool = 0.3; this.dispatch(c); }
        continue;
      }
      if (c.pv !== this.version) {
        c.pv = this.version;
        const rest = c.path.slice(c.pi);
        const ok = rest.every((k, j) => this.isNode(k) && (j === 0 || this.neighbors(rest[j - 1]).has(k)));
        if (!ok) {
          const here = c.path[c.pi];
          if (!this.isNode(here)) { this.dumpCargo(c); c.path = null; c.cell = this.homeKey; continue; }
          const goal = c.path[c.path.length - 1];
          const { dist, prev } = this.dijkstra(here);
          if (dist[goal] < INF) { c.path = this.pathFrom(prev, here, goal); c.pi = 0; c.p = 0; c.grant = -1; }
          else { c.stuck += dt; if (c.stuck > 8) { this.dumpCargo(c); c.path = null; c.cell = this.homeKey; } continue; }
        }
      }
      if (c.pi >= c.path.length - 1) { this.arrive(c); continue; }
      const b = c.path[c.pi + 1];
      let sp = CAR_SPEED * this.cellSpeed(b) / (this.isDiag(c.path[c.pi], b) ? 1.4142 : 1);
      const cellNow = c.path[c.pi + (c.p >= 0.5 ? 1 : 0)];
      if (c.grant === cellNow) { const ctl = this.roads.get(cellNow)?.ctl; sp *= ctl === "round" ? 0.8 : ctl === "light" ? 0.9 : 0.55; }
      let np = c.p + dt * sp;
      if (c.free > 0) c.free -= dt;
      else {
        let lim = 9;
        for (const o of edge.get(ek(c)) ?? []) if (o !== c && (o.p > c.p || (o.p === c.p && o.id < c.id))) lim = Math.min(lim, o.p - GAP);
        if (c.grant !== b && c.p < 0.5 && this.isJunction(b)) lim = Math.min(lim, 0.46);
        if (c.pi + 2 < c.path.length) for (const o of edge.get(ek(c, 1)) ?? []) if (o.p < GAP + 0.08) lim = Math.min(lim, 0.999);
        const want = np;
        np = Math.min(np, Math.max(c.p, lim));
        if (np < want - 1e-6 && np - c.p < 1e-4) { c.blocked += dt; if (c.blocked > 4) { c.free = 0.9; c.blocked = 0; } } else c.blocked = 0;
      }
      c.p = np;
      const a = c.path[c.pi];
      c.ang = Math.atan2(((b / COLS) | 0) - ((a / COLS) | 0), (b % COLS) - (a % COLS));
      while (c.p >= 1) {
        if (c.pi >= c.path.length - 2) { this.arrive(c); break; }
        c.p -= 1; c.pi++; c.cell = c.path[c.pi];
      }
      if (c.path && c.grant >= 0) {
        const ci = c.path[Math.min(c.path.length - 1, c.pi + (c.p >= 0.5 ? 1 : 0))];
        if (ci !== c.grant && !(c.p < 0.5 && c.path[c.pi + 1] === c.grant)) c.grant = -1;
      }
    }
  }
}
