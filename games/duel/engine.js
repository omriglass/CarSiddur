// Pure game rules: a Board is a set of cars, each a column of non-overlapping rides across the day.
export const START = 360, END = 1320, STEP = 30, ROWS = (END - START) / STEP;
export const fmt = (m) => String(Math.floor(m / 60)).padStart(2, "0") + ":" + String(m % 60).padStart(2, "0");

export class Board {
  constructor(cars) { this.cars = cars; this.rides = cars.map(() => []); this.garages = cars.map(() => []); this.ver = 0; }
  busy(c, dep, ret, ignore) {
    for (const r of this.rides[c]) if (r !== ignore && dep < r.ret && ret > r.dep) return r;
    for (const g of this.garages[c]) if (dep < g.ret && ret > g.dep) return g;
    return null;
  }
  adjacent(c, dep, ret, ignore) { return this.rides[c].some((r) => r !== ignore && (r.ret === dep || r.dep === ret)); }
  evaluate(c, p, shift = 0) {
    const dep = p.dep + shift, ret = p.ret + shift;
    if (dep < START || ret > END) return { ok: false, reason: "range" };
    const car = this.cars[c];
    if (p.people > car.seats) return { ok: false, reason: "seats" };
    const hit = this.busy(c, dep, ret);
    if (!hit) return { ok: true, kind: "plain", dep, ret, adj: this.adjacent(c, dep, ret) };
    const t = this.rides[c].find((r) => r.dest === p.dest && dep < r.ret && ret > r.dep);
    if (t && t.people + p.people <= car.seats) {
      const d = Math.min(dep, t.dep), e = Math.max(ret, t.ret);
      if (!this.busy(c, d, e, t)) return { ok: true, kind: "merge", target: t, dep: d, ret: e, adj: this.adjacent(c, d, e, t) };
    }
    return { ok: false, reason: hit.isGarage ? "garage" : "busy" };
  }
  place(c, p, shift = 0) {
    const ev = this.evaluate(c, p, shift);
    if (!ev.ok) return ev;
    if (ev.kind === "merge") { Object.assign(ev.target, { dep: ev.dep, ret: ev.ret, people: ev.target.people + p.people, merged: ev.target.merged + 1 }); ev.ride = ev.target; }
    else { ev.ride = { id: p.id, dep: ev.dep, ret: ev.ret, dest: p.dest, people: p.people, merged: 1, urgent: p.urgent }; this.rides[c].push(ev.ride); }
    ev.fill = this.rides[c].reduce((s, r) => s + r.ret - r.dep, 0) / (END - START);
    this.ver++; return ev;
  }
  addGarage(c, dep, ret) { this.garages[c].push({ id: "g" + this.ver + "-" + c + "-" + dep, dep, ret, isGarage: true }); this.ver++; }
  garageSpot(r, len) {
    const spots = [];
    for (let c = 0; c < this.cars.length; c++) for (let s = START + 60; s + len <= END - 30; s += STEP) if (!this.busy(c, s, s + len)) spots.push([c, s]);
    return spots.length ? spots[Math.floor(r() * spots.length)] : null;
  }
}
