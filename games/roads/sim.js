// Simulation: homes send cars to the nearest place of the kind they need and back, over roads the player draws.
// Cars queue, give way at junctions, wait for a free spot at a place. Demand that cannot be served fills a ring.
// No drawing here.
import { COLS, ROWS, mulberry, TYPES, AIR, cx, cy } from "./data.js";

export const WEEK_SECONDS = 45;
export const HPS = (24 * 7) / WEEK_SECONDS; // game hours per real second
const CAR_SPEED = 2.0; // cells per second
const GAP = 0.45; // spacing between cars on one road piece (in cells)
const INF = 1e9;
export const key = (x, y) => y * COLS + x;
export const REVEAL_FIRST = 28, REVEAL_EVERY = 25, FILL_EVERY = 8, LIGHT_PERIOD = 3.5, GRACE = 30;
export const ALARM_AT = 0.35; // from here a filling ring is heard and seen
export const HOUSE_CAP = 2, HOME_CAP = 3; // trips waiting at home beyond this start the ring
export const RATE = 0.019; // trips per game hour per home weight and kind share (before the weekly ramp)

// A roundabout is driven anticlockwise (right-hand traffic). For the cell path[i]: the angle where the car joins the ring,
// how far round it goes (radians, the angle decreases on screen), and how far from the middle the cell's ends are.
export const RING_R = 0.42, LANE = 0.15;
export function ringArc(path, i) {
  const x = cx(path[i]), y = cy(path[i]), d = (k) => [cx(k) - x, cy(k) - y];
  const a = d(path[i - 1]), b = d(path[i + 1]), r0 = Math.hypot(...a) / 2, r1 = Math.hypot(...b) / 2;
  const from = Math.atan2(a[1], a[0]) - Math.atan(LANE / r0), to = Math.atan2(b[1], b[0]) + Math.atan(LANE / r1);
  return { from, sweep: mod2pi(from - to), r0: Math.hypot(r0, LANE), r1: Math.hypot(r1, LANE) };
}
const mod2pi = (v) => ((v % 6.283185) + 6.283185) % 6.283185;

class Heap {
  constructor() { this.a = []; }
  push(d, k) { const a = this.a; a.push([d, k]); let i = a.length - 1; while (i > 0) { const p = (i - 1) >> 1; if (a[p][0] <= a[i][0]) break; [a[p], a[i]] = [a[i], a[p]]; i = p; } }
  pop() { const a = this.a, top = a[0], last = a.pop(); if (a.length) { a[0] = last; let i = 0; for (;;) { let l = 2 * i + 1, r = l + 1, m = i; if (l < a.length && a[l][0] < a[m][0]) m = l; if (r < a.length && a[r][0] < a[m][0]) m = r; if (m === i) break; [a[m], a[i]] = [a[i], a[m]]; i = m; } } return top; }
  get size() { return this.a.length; }
}

export class Sim {
  constructor(world, seed = 1) {
    this.world = world;
    this.rng = mulberry(seed * 977 + 3);
    const B = (this.B = world.buildings);
    this.active = B.map(() => false);
    this.appearAt = B.map(() => -1);
    this.pending = B.map(() => []); // homes: trips waiting to leave { t, type }
    this.inside = B.map(() => []); // places: cars parked inside { c, until, port }
    this.ring = B.map(() => 0);
    this.queueLen = B.map(() => 0); // places: cars waiting outside for a free spot
    this.cool = B.map(() => 0);
    this.footOwner = new Map(); // cell -> building (footprints of the shown buildings)
    this.portOwner = new Map(); // cell -> building
    this.roads = new Map(); // key -> { fast, ctl: null|'light'|'round', bridge, born, port?, fixed? }
    this.adj = new Map(); // explicit road links: key -> Set of linked keys (8 directions)
    this.history = [];
    this.viewRect = null; // set by the camera: buildings only appear inside it
    this.inv = { roads: 32, bridges: 2, hwy: 0, round: 0, light: 0 };
    this.slotBonus = 0;
    this.alarm = new Map(); // homes and places about to overflow, getting worse right now: index -> how full the ring is
    AIR.clear(); this.overs = new Map(); this.airId = COLS * ROWS; // overpasses: id -> { a, b, nodes }
    this.lights = new Map(); // junction cell -> { axis, since, clearing }
    this.cars = [];
    this.time = 0; this.hours = 8; this.weekIndex = 0;
    this.delivered = 0; this.trips = 0;
    this.version = 0; this.dc = new Map(); this.dcv = -1;
    this.over = null; this.pending_ = null; this.events = [];
    this.armed = false; this.armedAt = 0; this.armCheck = 0;
    this.fill = world.fill.map((l) => [...l]); this.nextFill = 0;
    this.noRoom = 0; this.fullAt = Infinity;
    this.revIdx = 0; this.nextReveal = Infinity;
    this.serial = 0; this.firstDelivery = false;
    world.start.forEach((i) => this.activate(i));
    const firstDest = world.start.find((i) => B[i].kind === "dest");
    this.pending[world.homes[0]].push({ t: 0, type: B[firstDest].type }); // someone is already waiting
  }
  get pendingCards() { return this.pending_; }
  set pendingCards(v) { this.pending_ = v; }
  get dow() { return Math.floor(this.hours / 24) % 7; }
  get hour() { return this.hours % 24; }
  get week() { return this.weekIndex + 1; }
  slotsOf(i) { return this.B[i].slots + this.slotBonus; }
  // lights answer to whoever is waiting: one way stays green until a car comes from the other way. Then all stop while the
  // junction empties, and the ways alternate for as long as both have cars (LIGHT_PERIOD each).
  light(J) { let l = this.lights.get(J); if (!l) this.lights.set(J, (l = { axis: 0, since: -99, clearing: false })); return l; }
  lightGreen(J) { const l = this.light(J); return l.clearing ? -1 : l.axis; } // 0: east-west goes, 1: north-south goes, -1: all red
  runLight(J, list, here) {
    const l = this.light(J), want = (ax) => list.some((w) => this.axisOf(w.path[w.pi], J) === ax);
    if (want(l.axis)) l.seen = this.time; // a small gap in the queue does not end its green
    if (!l.clearing && want(1 - l.axis) && (this.time - (l.seen ?? -99) > 0.6 || this.time - l.since >= LIGHT_PERIOD)) { l.axis = 1 - l.axis; l.clearing = true; }
    if (l.clearing && here.every((o) => o.grantAxis === l.axis)) { l.clearing = false; l.since = l.seen = this.time; }
    return this.lightGreen(J);
  }
  homesActive() { return this.world.homes.filter((i) => this.active[i]); }

  // ---- buildings ------------------------------------------------------------------------------------------------
  activate(i) {
    const b = this.B[i];
    this.active[i] = true; this.appearAt[i] = this.time;
    const swept = [];
    for (let j = 0; j < b.h; j++) for (let x = 0; x < b.w; x++) { const k = key(b.x + x, b.y + j); this.footOwner.set(k, i); if (this.roads.has(k)) swept.push(k); }
    this.removeCells(swept); // a road under a new building is swept away (and refunded)
    for (const p of b.ports) {
      this.portOwner.set(p.k, i);
      const r = this.roads.get(p.k);
      if (r) { r.port = i; r.fixed = true; r.ctl = null; } else this.roads.set(p.k, { fast: false, ctl: null, bridge: false, born: this.time, port: i, fixed: true });
    }
    if (b.house) this.joinDriveways([this.driveway(i)]);
    this.version++;
  }
  // the neighbouring cell a small house's driveway points at: where its road goes, or went, or else a free side facing the main home
  driveway(i) {
    const b = this.B[i], k = b.ports[0].k, [linked] = this.neighbors(k);
    if (linked !== undefined) return (b.dir = linked);
    if (b.dir === undefined || this.footOwner.has(b.dir)) {
      const main = this.B[this.world.homes[0]], x0 = cx(k), y0 = cy(k);
      const free = this.around(k).filter((q) => !this.footOwner.has(q) && !this.isPort(q) && !this.world.river.has(q));
      const score = (q) => Math.hypot(cx(q) - main.x - 0.5, cy(q) - main.y - 0.5) + (cx(q) !== x0 && cy(q) !== y0 ? 0.9 : 0);
      b.dir = free.sort((p, q) => score(p) - score(q) || p - q)[0];
    }
    return b.dir;
  }
  // a road on the cell a driveway points at meets it: the house is connected
  joinDriveways(cells) {
    const out = [];
    for (const i of this.homesActive()) {
      const b = this.B[i];
      if (!b.house || this.neighbors(b.ports[0].k).size) continue;
      const d = this.driveway(i);
      if (d !== undefined && cells.includes(d) && this.roads.has(d) && this.link(b.ports[0].k, d)) out.push([b.ports[0].k, d]);
    }
    return out;
  }

  // ---- graph ------------------------------------------------------------------------------------------------
  isNode(k) { return this.roads.has(k); }
  cellSpeed(k) { const r = this.roads.get(k); return r && r.fast ? 2 : 1; }
  neighbors(k) { return this.adj.get(k) ?? new Set(); }
  around(k) {
    const x = k % COLS, y = (k / COLS) | 0, out = [];
    for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
      if (!dx && !dy) continue;
      const nx = x + dx, ny = y + dy;
      if (nx >= 0 && ny >= 0 && nx < COLS && ny < ROWS) out.push(ny * COLS + nx);
    }
    return out;
  }
  exists(k) { return this.roads.has(k); }
  isPort(k) { return this.roads.get(k)?.port !== undefined; }
  link(a, b) {
    if (a === b) return false;
    if (!this.adj.has(a)) this.adj.set(a, new Set());
    if (!this.adj.has(b)) this.adj.set(b, new Set());
    if (this.adj.get(a).has(b) || (this.isHouse(a) && this.isHouse(b))) return false;
    for (const h of [a, b]) if (this.isHouse(h)) for (const q of [...this.adj.get(h)]) this.unlink(h, q); // a house has one way out: the new one replaces it
    this.adj.get(a).add(b); this.adj.get(b).add(a); return true;
  }
  unlink(a, b) { this.adj.get(a)?.delete(b); this.adj.get(b)?.delete(a); }
  stepLen(a, b) { return Math.hypot(cx(a) - cx(b), cy(a) - cy(b)); }
  isHouse(k) { const p = this.portOwner.get(k); return p !== undefined && !!this.B[p].house; }
  isJunction(k) { const r = this.roads.get(k); return !!r && this.neighbors(k).size >= 3; }
  // shortest times from some source cells. Cars may drive past an entrance (its cell is an ordinary piece of road), never through a building.
  dijkstra(srcs) {
    const ck = srcs.join(",");
    if (this.dcv !== this.version) { this.dc.clear(); this.dcv = this.version; }
    const hit = this.dc.get(ck); if (hit) return hit;
    const n = this.airId, dist = new Float64Array(n).fill(INF), prev = new Int32Array(n).fill(-1), heap = new Heap(), src = new Set(srcs);
    for (const s of srcs) { dist[s] = 0; heap.push(0, s); }
    while (heap.size) {
      const [d, u] = heap.pop();
      if (d > dist[u]) continue;
      for (const v of this.neighbors(u)) {
        if (!this.isNode(v)) continue;
        const r = this.roads.get(v);
        const nd = d + this.stepLen(u, v) / this.cellSpeed(v) + (!r.ctl && this.isJunction(v) ? 0.35 : 0) + (r.port !== undefined ? 0.6 : 0); // past an entrance only when it saves something
        if (nd < dist[v]) { dist[v] = nd; prev[v] = u; heap.push(nd, v); }
      }
    }
    const res = { dist, prev }; this.dc.set(ck, res); return res;
  }
  pathFrom(prev, to) { const out = [to]; let k = to; while (prev[k] >= 0) { k = prev[k]; out.push(k); } return out.reverse(); }
  homePorts(i) { return this.B[i].ports.map((p) => p.k); }
  // the best place of this kind for a home: nearest by driving time, a little less attractive when cars wait there
  chooseDest(home, type) {
    const { dist, prev } = this.dijkstra(this.homePorts(home));
    let best = null;
    this.B.forEach((b, i) => {
      if (!this.active[i] || b.kind !== "dest" || b.type !== type) return;
      for (const p of b.ports) { const d = dist[p.k]; if (d >= INF) continue; const sc = d + 0.8 * this.queueLen[i] + 0.25 * this.inside[i].length; if (!best || sc < best.sc) best = { sc, i, port: p.k }; }
    });
    return best && { dest: best.i, path: this.pathFrom(prev, best.port) };
  }
  pathHome(c, from) {
    const hp = this.homePorts(c.home), { dist, prev } = this.dijkstra([from]);
    let bk = -1;
    for (const k of hp) if (dist[k] < INF && (bk < 0 || dist[k] < dist[bk])) bk = k;
    return bk < 0 ? null : this.pathFrom(prev, bk);
  }
  typeAvailable(t) { return this.B.some((b, i) => this.active[i] && b.kind === "dest" && b.type === t); }

  // ---- building roads ----------------------------------------------------------------------------------------
  // What would drawing this chain of cells do? Cells already built are skipped; the chain is cut where the budget ends.
  plan(cells) {
    let roads = this.inv.roads, bridges = this.inv.bridges, cut = false;
    const ok = [], over = [], seen = new Set();
    for (const k of cells) {
      if (seen.has(k)) continue;
      seen.add(k);
      if (this.roads.has(k)) continue;
      if (this.footOwner.has(k)) { over.push(k); cut = true; continue; }
      const river = this.world.river.has(k);
      if (cut || roads < 1 || (river && bridges < 1)) { cut = true; over.push(k); continue; }
      roads--; if (river) bridges--;
      ok.push(k);
    }
    return { ok, over, left: roads };
  }
  buildStroke(cells) {
    const plan = this.plan(cells), over = new Set(plan.over), built = [], links = [], turned = [];
    for (const k of plan.ok) {
      const river = this.world.river.has(k);
      this.inv.roads--; if (river) this.inv.bridges--;
      this.roads.set(k, { fast: false, ctl: null, bridge: river, born: this.time });
      built.push(k);
    }
    for (let i = 1; i < cells.length; i++) {
      const a = cells[i - 1], b = cells[i];
      if (over.has(a) || over.has(b)) break;
      for (const h of [a, b]) if (this.isHouse(h) && !this.neighbors(a).has(b)) for (const q of this.neighbors(h)) turned.push([h, q]);
      if (a !== b && this.exists(a) && this.exists(b) && this.link(a, b)) links.push([a, b]);
    }
    links.push(...this.joinDriveways(cells.filter((k) => !over.has(k))));
    if (built.length || links.length) { this.version++; this.history.push({ t: "build", built, links, turned }); if (this.history.length > 40) this.history.shift(); }
    return built.length;
  }
  eraseCells(ks) {
    const overs = [...this.overs].filter(([, o]) => ks.some((k) => k === o.a || k === o.b || o.nodes.includes(k))).map(([id, o]) => ({ id, a: o.a, b: o.b }));
    overs.forEach((o) => this.removeOver(o.id));
    const snap = ks.filter((k) => this.roads.has(k) && !this.roads.get(k).fixed).map((k) => ({ k, r: { ...this.roads.get(k) }, nb: [...this.neighbors(k)] }));
    const n = this.removeCells(snap.map((o) => o.k));
    if (n || overs.length) { this.history.push({ t: "erase", snap, overs }); if (this.history.length > 40) this.history.shift(); }
    return n + overs.length;
  }
  get canUndo() { return this.history.length > 0; }
  undo() {
    const h = this.history.pop();
    if (!h) return null;
    if (h.t === "build") {
      for (const [a, b] of h.links) this.unlink(a, b);
      this.removeCells(h.built.filter((k) => this.roads.has(k)));
      for (const [a, b] of h.turned) if (this.exists(a) && this.exists(b)) this.link(a, b);
    } else if (h.t === "over") {
      this.removeOver(h.id); this.removeCells(h.built.filter((k) => this.roads.has(k)));
    } else {
      for (const { k, r } of h.snap) {
        if (this.roads.has(k) || this.footOwner.has(k) || this.inv.roads < 1 || (r.bridge && this.inv.bridges < 1)) continue;
        this.inv.roads--; if (r.bridge) this.inv.bridges--;
        const keep = { ...r };
        if (keep.ctl === "round") { if (this.inv.round > 0) this.inv.round--; else keep.ctl = null; }
        if (keep.ctl === "light") { if (this.inv.light > 0) this.inv.light--; else keep.ctl = null; }
        this.roads.set(k, keep);
      }
      for (const { k, nb } of h.snap) for (const q of nb) if (q < COLS * ROWS && this.roads.has(k) && this.exists(q) && !(this.isHouse(q) && this.neighbors(q).size)) this.link(k, q);
      for (const o of h.overs) this.buildOver(o.a, o.b, false);
    }
    this.version++;
    return h.t;
  }
  removeCells(ks) {
    let n = 0;
    for (const k of ks) {
      const r = this.roads.get(k);
      if (!r || r.fixed) continue;
      this.inv.roads++;
      if (r.bridge) this.inv.bridges++;
      for (const [id, o] of [...this.overs]) if (o.a === k || o.b === k) this.removeOver(id);
      if (r.ctl === "round") this.inv.round++;
      if (r.ctl === "light") this.inv.light++;
      for (const q of [...this.neighbors(k)]) this.unlink(k, q);
      this.adj.delete(k);
      this.roads.delete(k); n++;
    }
    if (n) this.version++;
    return n;
  }
  // ---- overpass: a fast road from any cell to any cell, over everything in between
  overPlan(a, b) {
    if (a === b || this.inv.hwy < 1) return null;
    const len = this.stepLen(a, b), need = [a, b].filter((k) => !this.roads.has(k));
    if (len < 2 || need.length > this.inv.roads || [a, b].some((k) => this.isHouse(k) || (!this.roads.has(k) && (this.footOwner.has(k) || this.world.river.has(k))))) return null;
    if ([...this.overs.values()].some((o) => (o.a === a && o.b === b) || (o.a === b && o.b === a))) return null;
    return { need, len };
  }
  buildOver(a, b, remember = true) {
    const plan = this.overPlan(a, b);
    if (!plan) return false;
    for (const k of plan.need) { this.inv.roads--; this.roads.set(k, { fast: false, ctl: null, bridge: false, born: this.time }); }
    this.inv.hwy--;
    const n = Math.max(1, Math.round(plan.len) - 1), id = this.airId, nodes = [], dx = cx(b) - cx(a), dy = cy(b) - cy(a);
    for (let i = 1; i <= n; i++) { // points about a cell apart on a slight curve
      const t = i / (n + 1), bow = Math.sin(t * Math.PI) * Math.min(0.9, plan.len * 0.07), k = this.airId++;
      AIR.set(k, { x: cx(a) + dx * t - (dy / plan.len) * bow, y: cy(a) + dy * t + (dx / plan.len) * bow });
      this.roads.set(k, { fast: true, ctl: null, bridge: false, born: this.time, fixed: true, air: id }); nodes.push(k);
    }
    [a, ...nodes, b].reduce((p, q) => (this.link(p, q), q));
    this.overs.set(id, { a, b, nodes }); this.version++;
    if (remember) { this.history.push({ t: "over", id, built: plan.need }); if (this.history.length > 40) this.history.shift(); }
    return true;
  }
  removeOver(id) {
    const o = this.overs.get(id);
    if (!o) return;
    this.overs.delete(id);
    for (const k of o.nodes) { for (const q of [...this.neighbors(k)]) this.unlink(k, q); this.adj.delete(k); this.roads.delete(k); }
    this.inv.hwy++; this.version++;
  }
  setCtl(k, kind) {
    const r = this.roads.get(k), tok = kind === "round" ? "round" : "light";
    if (!r || !this.isJunction(k) || r.port !== undefined || r.ctl || this.inv[tok] < 1) return false;
    r.ctl = kind; this.inv[tok]--; this.version++; return true;
  }

  // ---- upgrades ---------------------------------------------------------------------------------------------
  makeOptions() {
    const pool = [];
    pool.push({ id: "light", icon: "light", title: "רמזור", sub: "+2", desc: "בירוק עוברים בלי להאט. מתחלף כשמחכים מהצד השני", apply: () => { this.inv.light += 2; } });
    pool.push({ id: "round", icon: "round", title: "כיכר", sub: "+1", desc: "צומת זורם בלי לעצור", apply: () => { this.inv.round += 1; } });
    pool.push({ id: "hwy", icon: "hwy", title: "כביש עילי", sub: "+1", desc: "גוררים מנקודה לנקודה, מעל הכול. מהיר פי שניים", apply: () => { this.inv.hwy += 1; } });
    pool.push({ id: "bridge", icon: "bridge", title: "גשר", sub: "+2", desc: "מעבר מעל הנחל", apply: () => { this.inv.bridges += 2; } });
    pool.push({ id: "roads", icon: "road", title: "עוד כביש", sub: "+12 משבצות", desc: "תקציב כבישים נוסף", apply: () => { this.inv.roads += 12; } });
    if (this.slotBonus < 2) pool.push({ id: "park", icon: "park", title: "חניה נוספת", sub: "+1 בכל מקום", desc: "יותר רכבים נכנסים בו־זמנית", apply: () => { this.slotBonus++; } });
    const out = [];
    if (this.weekIndex === 1) out.push(pool.splice(Math.floor(this.rng() * 2), 1)[0]); // the first reward is always a junction helper
    while (out.length < 2 && pool.length) out.push(pool.splice(Math.floor(this.rng() * pool.length), 1)[0]);
    return out;
  }
  choose(opt) { opt.apply(); this.pending_ = null; this.events.push({ type: "upgrade" }); }

  // ---- update -----------------------------------------------------------------------------------------------
  update(dt) {
    if (this.over || this.pending_) return;
    this.time += dt;
    const dH = dt * HPS, prevWeek = Math.floor(this.hours / 168);
    this.hours += dH;
    if (!this.armed) {
      this.armCheck -= dt;
      if (this.armCheck <= 0) {
        this.armCheck = 0.25;
        const h0 = this.world.homes[0];
        if (this.B.some((b, i) => this.active[i] && b.kind === "dest" && this.chooseDest(h0, b.type))) {
          this.armed = true; this.armedAt = this.time; this.nextReveal = this.time + REVEAL_FIRST;
          this.events.push({ type: "armed" });
        }
      }
    }
    this.spawn(dH);
    this.moveCars(dt);
    this.updateRings(dt);
    if (this.time >= this.nextReveal) this.reveal();
    if (this.time >= this.nextFill) this.fillTowns();
    if (Math.floor(this.hours / 168) > prevWeek) this.endOfWeek();
  }
  inView(i) {
    const v = this.viewRect, b = this.B[i];
    if (!v) return true;
    const x0 = Math.min(b.x, ...b.ports.map((p) => p.x)), x1 = Math.max(b.x + b.w, ...b.ports.map((p) => p.x + 1)), y0 = Math.min(b.y, ...b.ports.map((p) => p.y)), y1 = Math.max(b.y + b.h, ...b.ports.map((p) => p.y + 1));
    return x0 >= v.x0 - 0.05 && x1 <= v.x1 + 0.05 && y0 >= v.y0 - 0.05 && y1 <= v.y1 + 0.05;
  }
  // could building i stand (dx, dy) cells away without touching a road, the water or another building (shown or still to come)?
  spotFree(i, dx, dy) {
    const b = this.B[i], river = this.world.river;
    const x0 = b.x + dx, y0 = b.y + dy, moved = dx !== 0 || dy !== 0;
    if (x0 < 1 || y0 < 1 || x0 + b.w > COLS - 1 || y0 + b.h > ROWS - 1) return false;
    const cells = b.house ? [] : b.ports.map((p) => [p.x + dx, p.y + dy]);
    if (cells.some(([x, y]) => x < 1 || y < 1 || x > COLS - 2 || y > ROWS - 2)) return false;
    for (let y = 0; y < b.h; y++) for (let x = 0; x < b.w; x++) cells.push([x0 + x, y0 + y]);
    if (cells.some(([x, y]) => this.roads.has(key(x, y)) || river.has(key(x, y)))) return false;
    return !moved || !this.B.some((o, j) => j !== i && !(b.house && o.town === b.town && (o.x !== x0 || o.y !== y0)) && cells.some(([x, y]) =>
      (x >= o.x - 1 && x <= o.x + o.w && y >= o.y - 1 && y <= o.y + o.h) || o.ports.some((p) => Math.abs(p.x - x) <= 1 && Math.abs(p.y - y) <= 1)));
  }
  moveOffRoads(i, far = 7) {
    const b = this.B[i], spots = [];
    for (let dy = -far; dy <= far; dy++) for (let dx = -far; dx <= far; dx++) if (dx || dy) spots.push([dx, dy, dx * dx + dy * dy]);
    spots.sort((p, q) => p[2] - q[2]);
    const s = spots.find(([dx, dy]) => this.spotFree(i, dx, dy));
    if (!s) return false;
    b.x += s[0]; b.y += s[1];
    b.ports = b.ports.map((p) => ({ ...p, x: p.x + s[0], y: p.y + s[1], k: key(p.x + s[0], p.y + s[1]) }));
    return true;
  }
  // the towns fill up: one more house next to its neighbours every few seconds
  fillTowns() {
    this.nextFill = this.time + FILL_EVERY;
    const open = this.fill.map((l, t) => ({ l, t })).filter(({ l }) => l.length && this.B.some((b, i) => this.active[i] && b.house && b.town === this.B[l[0]].town));
    if (!open.length) return;
    const { l } = open[Math.floor(this.rng() * open.length)], i = l[0];
    if (this.spotFree(i, 0, 0) || this.moveOffRoads(i, 3)) {
      if (this.viewRect && !this.inView(i)) return;
      this.activate(i); this.inv.roads += 1; this.events.push({ type: "house", i });
    }
    l.shift();
  }
  nextBuilding() { return this.world.order[this.revIdx] ?? -1; }
  reveal() {
    const nxt = this.nextBuilding();
    if (nxt < 0 || this.noRoom >= this.world.order.length - this.revIdx) { // nothing left to open: from here demand itself grows
      this.nextReveal = Infinity; this.fullAt = this.time; this.events.push({ type: "full" });
      return;
    }
    if (!this.spotFree(nxt, 0, 0) && !this.moveOffRoads(nxt)) { // no room now: try the next one, come back to this one later
      const o = this.world.order; o.push(o.splice(this.revIdx, 1)[0]);
      this.nextReveal = this.time + 5; this.noRoom++;
      return;
    }
    if (this.viewRect && !this.inView(nxt)) return; // the camera is still zooming out toward it
    this.revIdx++; this.noRoom = 0;
    this.activate(nxt);
    this.nextReveal = this.time + REVEAL_EVERY;
    this.events.push({ type: "newBuilding", i: nxt });
  }
  endOfWeek() {
    this.weekIndex++;
    this.inv.roads += 5;
    this.pending_ = this.makeOptions();
  }
  spawn(dH) {
    const ramp = Math.min(3.2, 1 + 0.2 * this.weekIndex) * (this.homesActive().length < 2 ? 1.8 : 1) * (1 + (0.15 * Math.max(0, this.time - this.fullAt)) / WEEK_SECONDS), h = Math.floor(this.hour), dow = this.dow, w = this.world;
    for (const hi of this.homesActive()) {
      const hb = this.B[hi];
      for (let t = 0; t < TYPES.length; t++) {
        if (!this.typeAvailable(t)) continue;
        // a home or a kind of place that has just appeared gets time to be connected before people ask for it
        const since = Math.max(this.appearAt[hi], Math.min(...this.B.map((b, i) => (this.active[i] && b.kind === "dest" && b.type === t ? this.appearAt[i] : Infinity))));
        if (since > 0 && this.time < since + 20 && !this.chooseDest(hi, t)) continue;
        let mean = RATE * hb.wt * hb.mix[t] * 4 * w.typeHf[t][h] * w.typeDf[t][dow] * ramp * dH;
        while (mean > 0) { if (this.rng() < Math.min(1, mean)) this.pending[hi].push({ t: this.time, type: t, pax: this.rng() < 0.35 ? 2 : 1 }); mean -= 1; }
      }
    }
  }
  updateRings(dt) {
    const fill = this.weekIndex === 0 ? 38 : 28;
    this.alarm.clear();
    this.B.forEach((b, i) => {
      if (!this.active[i]) return;
      const bad = b.kind === "home" ? this.pending[i].length > (b.house ? HOUSE_CAP : HOME_CAP) : this.queueLen[i] >= 2;
      if (bad && this.time > GRACE) {
        this.ring[i] = Math.min(1, this.ring[i] + dt / fill);
        if (this.ring[i] >= ALARM_AT) this.alarm.set(i, this.ring[i]);
        if (this.ring[i] >= 1) { this.over = { i }; this.events.push({ type: "over", i }); }
      } else this.ring[i] = Math.max(0, this.ring[i] - dt / 12);
    });
  }

  // ---- cars -------------------------------------------------------------------------------------------------
  axisOf(a, b) { const dx = Math.abs(cx(a) - cx(b)), dy = Math.abs(cy(a) - cy(b)); return dy > dx ? 1 : 0; }
  // a name from the fleet that no car on the map has now (none left: a car without a name)
  freeName() {
    const all = this.world.carNames ?? [], used = new Set(this.cars.map((c) => c.name));
    this.inside.forEach((l) => l.forEach((e) => used.add(e.c.name)));
    for (let i = 0; i < all.length; i++) { const n = all[(this.serial * 5 + i) % all.length]; if (!used.has(n)) return n; }
    return null;
  }
  newCar(home, type, pax, path, phase, dest) {
    return { id: this.serial++, name: this.freeName(), home, type, pax, dest, phase, path, pi: 0, p: 0, grant: -1, grantAxis: 0, wstart: 0, waitJ: -1, blocked: 0, free: 0, stuck: 0, still: 0, ang: 0, leftAt: this.time, wait: 0.15, pv: this.version, hold: false };
  }
  ringIndex(c, J) { const i = c.path[c.pi] === J ? c.pi : c.pi + 1; return c.path[i] === J && i > 0 && i < c.path.length - 1 ? i : -1; }
  ringSpeed(c, J) { const i = this.ringIndex(c, J); return i < 0 ? 0.8 : Math.min(0.9, 1.1 / Math.max(1, ringArc(c.path, i).sweep * RING_R)); } // a longer way round takes longer
  // give way to whoever is already going round and is about to pass, or has just passed, this way in
  ringClear(w, J, here) {
    const i = this.ringIndex(w, J);
    if (i < 0) return true;
    const me = ringArc(w.path, i).from;
    return here.every((o) => {
      const j = this.ringIndex(o, J);
      if (j < 0) return true;
      const r = ringArc(o.path, j), t = Math.min(1, Math.max(0, o.pi + o.p - (j - 0.5))), at = r.from - r.sweep * t;
      const before = mod2pi(at - me), after = mod2pi(me - at);
      return !(before < 1.3 && r.sweep * (1 - t) > before - 0.3) && !(after < 0.9);
    });
  }
  canEnter(i) { return this.inside[i].length < this.slotsOf(i); }
  carDone(c) { c.gone = true; }
  requeue(c) { if (c.phase === "out") this.pending[c.home].push({ t: this.time, type: c.type, pax: c.pax }); this.carDone(c); }
  moveCars(dt) {
    const edge = new Map(), occ = new Map(), waiters = new Map();
    const ek = (c, o = 0) => c.path[c.pi + o] * 4096 + c.path[c.pi + o + 1];
    const addEdge = (c) => { const k = ek(c); (edge.get(k) ?? edge.set(k, []).get(k)).push(c); };
    for (const c of this.cars) if (c.path && c.pi < c.path.length - 1) addEdge(c);
    const clear = (path) => !(edge.get(path[0] * 4096 + path[1]) ?? []).some((o) => o.p < GAP + 0.15);
    // cars leaving homes
    for (const hi of this.homesActive()) {
      this.cool[hi] -= dt;
      const list = this.pending[hi];
      if (!list.length || this.cool[hi] > 0) continue;
      for (let j = 0; j < Math.min(list.length, 4); j++) {
        const it = list[j], ch = this.chooseDest(hi, it.type);
        if (!ch || ch.path.length < 2 || !clear(ch.path)) continue;
        list.splice(j, 1);
        const c = this.newCar(hi, it.type, it.pax ?? 1, ch.path, "out", ch.dest);
        this.cars.push(c); addEdge(c); this.cool[hi] = 0.5 + this.rng() * 0.3; this.trips++;
        break;
      }
    }
    // cars leaving places after their stay
    this.B.forEach((b, i) => {
      if (!this.active[i] || b.kind !== "dest") return;
      const ins = this.inside[i];
      for (let j = ins.length - 1; j >= 0; j--) {
        const e = ins[j];
        if (e.until > this.time) continue;
        const path = this.pathHome(e.c, e.port);
        if (!path || path.length < 2) { e.until = this.time + 0.5; e.lost = (e.lost ?? 0) + 0.5; if (e.lost > 8) ins.splice(j, 1); continue; }
        if (!clear(path)) continue;
        ins.splice(j, 1);
        const c = e.c; c.gone = false; c.phase = "back"; c.path = path; c.pi = 0; c.p = 0; c.grant = -1; c.hold = false; c.pv = this.version; c.leftAt = this.time; c.stuck = 0; c.blocked = 0; c.wait = 0.1;
        this.cars.push(c); addEdge(c);
      }
    });
    for (const c of this.cars) {
      if (!c.path || c.pi >= c.path.length - 1) continue;
      if (c.grant >= 0) (occ.get(c.grant) ?? occ.set(c.grant, []).get(c.grant)).push(c);
      const J = c.path[c.pi + 1];
      if (c.grant !== J && c.p < 0.5 && this.isJunction(J)) {
        if (c.waitJ !== J) { c.waitJ = J; c.wstart = this.time; }
        (waiters.get(J) ?? waiters.set(J, []).get(J)).push(c);
      }
    }
    // who may enter which junction: roundabout 3 at once, light by axis, otherwise one at a time and give way to the right
    for (const [J, all] of waiters) {
      const list = all.filter((w) => !(w.phase === "out" && w.pi === w.path.length - 2 && !this.canEnter(w.dest))); // waiting for a free spot: the others go first
      list.sort((a, b) => a.wstart - b.wstart || a.id - b.id);
      const ctl = this.roads.get(J)?.ctl, here = occ.get(J) ?? [];
      let taken = here.length;
      const green = ctl === "light" ? this.runLight(J, list, here) : 0, jx = cx(J), jy = cy(J);
      let order = list;
      if (!ctl) {
        const right = (w, x) => { // is x coming from w's right-hand side?
          const a = w.path[w.pi], b = x.path[x.pi];
          const hx = jx - cx(a), hy = jy - cy(a), vx = cx(b) - jx, vy = cy(b) - jy;
          const l = Math.hypot(hx, hy) * Math.hypot(vx, vy) || 1;
          return (-hy * vx + hx * vy) / l > 0.5;
        };
        const free = list.filter((w) => !list.some((x) => x !== w && x.wstart <= w.wstart + 1.2 && right(w, x)));
        order = free.length ? [...free, ...list.filter((w) => !free.includes(w))] : list;
      }
      for (const w of order) {
        const ax = this.axisOf(w.path[w.pi], J);
        let ok;
        if (ctl === "round") ok = taken < 3 && this.ringClear(w, J, here);
        else if (ctl === "light") ok = ax === green && taken < 6 && here.every((o) => o.grantAxis === ax);
        else ok = taken === 0;
        if (ok && w.p > 0.25) { w.grant = J; w.grantAxis = ax; taken++; here.push(w); }
        if (!ok && !ctl) break;
      }
    }
    const qlen = this.B.map(() => 0);
    for (const c of this.cars) {
      if (c.gone) continue;
      if (c.wait > 0) { c.wait -= dt; continue; }
      if (c.pv !== this.version) {
        c.pv = this.version;
        const rest = c.path.slice(c.pi);
        const ok = rest.every((k, j) => this.isNode(k) && (j === 0 || this.neighbors(rest[j - 1]).has(k)));
        if (!ok) {
          const here = c.path[c.pi];
          if (!this.isNode(here)) { this.requeue(c); continue; }
          let np = null;
          if (c.phase === "back") np = this.pathHome(c, here);
          else { const goal = c.path[c.path.length - 1], { dist, prev } = this.dijkstra([here]); np = dist[goal] < INF ? this.pathFrom(prev, goal) : null; }
          if (np && np.length >= 2) { c.path = np; c.pi = 0; c.p = 0; c.grant = -1; c.stuck = 0; }
          else { c.stuck += dt; c.pv = -1; if (c.stuck > 8) this.requeue(c); continue; }
        }
      }
      if (c.pi >= c.path.length - 1) { this.arrive(c); continue; }
      const b = c.path[c.pi + 1], lastEdge = c.pi === c.path.length - 2;
      let sp = CAR_SPEED * this.cellSpeed(b) / this.stepLen(c.path[c.pi], b);
      const cellNow = c.path[c.pi + (c.p >= 0.5 ? 1 : 0)];
      if (c.grant === cellNow) { const ctl = this.roads.get(cellNow)?.ctl; sp *= ctl === "round" ? this.ringSpeed(c, cellNow) : ctl === "light" ? 1 : 0.55; }
      let np = c.p + dt * sp;
      if (c.free > 0) c.free -= dt;
      else {
        let lim = 9;
        for (const o of edge.get(c.path[c.pi] * 4096 + b) ?? []) if (o !== c && !o.gone && (o.p > c.p || (o.p === c.p && o.id < c.id))) lim = Math.min(lim, o.p - GAP);
        let red = false; // waiting at a red light is not being stuck: such a car never pushes through
        if (c.grant !== b && c.p < 0.5 && this.isJunction(b)) { lim = Math.min(lim, 0.46); red = this.roads.get(b).ctl === "light"; }
        if (c.pi + 2 < c.path.length) for (const o of edge.get(c.path[c.pi + 1] * 4096 + c.path[c.pi + 2]) ?? []) if (o.p < GAP + 0.08) lim = Math.min(lim, 0.999);
        if (lastEdge && c.phase === "out" && !this.canEnter(c.dest)) lim = Math.min(lim, 0.86);
        const want = np;
        np = Math.min(np, Math.max(c.p, lim));
        if (np < want - 1e-6 && np - c.p < 1e-4) { if (!red) c.blocked += dt; c.still += dt; if (c.blocked > 6) { c.free = 0.9; c.blocked = 0; } } else { c.blocked = 0; c.still = 0; }
      }
      c.p = np;
      c.hold = lastEdge && c.phase === "out" && c.p >= 0.8 && !this.canEnter(c.dest);
      if (c.phase === "out" && c.still > 0.8 && c.pi >= c.path.length - 4) qlen[c.dest]++;
      const a = c.path[c.pi];
      c.ang = Math.atan2(cy(b) - cy(a), cx(b) - cx(a));
      while (c.p >= 1) {
        if (c.pi >= c.path.length - 2) { if (!this.arrive(c)) c.p = 0.86; break; }
        c.p -= 1; c.pi++;
      }
      if (c.path && !c.gone && c.grant >= 0) {
        const ci = c.path[Math.min(c.path.length - 1, c.pi + (c.p >= 0.5 ? 1 : 0))];
        if (ci !== c.grant && !(c.p < 0.5 && c.path[c.pi + 1] === c.grant)) c.grant = -1;
      }
    }
    this.queueLen = qlen;
    this.cars = this.cars.filter((c) => !c.gone);
  }
  arrive(c) {
    if (c.phase === "out") {
      if (!this.canEnter(c.dest)) return false;
      const port = c.path[c.path.length - 1], b = this.B[c.dest];
      this.inside[c.dest].push({ c, until: this.time + 1.2 + this.rng() * 1.6, port });
      this.delivered += c.pax; this.firstDelivery = true;
      this.events.push({ type: "deliver", x: b.x + b.w / 2 - 0.5, y: b.y + b.h / 2 - 0.5, n: c.pax, to: c.dest });
      c.gone = true; c.path = null;
      return true;
    }
    c.gone = true; c.path = null; // back home
    return true;
  }
}
