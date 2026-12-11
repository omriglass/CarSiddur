// BoardView: draws a Board as car columns x time rows (time flows down). Hit testing is by column only.
import { START, END, ROWS, fmt } from "./engine.js";
import { flip } from "./flap.js";
const pct = (m) => ((m - START) / (END - START)) * 100;
export class BoardView {
  constructor(root, board, { mini = false, onColumn = null } = {}) {
    this.root = root; this.board = board; this.mini = mini; this.els = new Map(); this.ghost = null;
    root.innerHTML = ""; root.classList.add("bv"); root.classList.toggle("mini", mini);
    root.style.setProperty("--n", board.cars.length);
    this.head = document.createElement("div"); this.head.className = "bv-head";
    this.body = document.createElement("div"); this.body.className = "bv-body";
    if (!mini) {
      const sp = document.createElement("div"); sp.className = "bv-axis-sp"; this.head.append(sp);
      const ax = document.createElement("div"); ax.className = "bv-axis"; this.body.append(ax);
      for (let h = 6; h <= 22; h += 2) { const l = document.createElement("span"); l.style.top = pct(h * 60) + "%"; l.textContent = String(h).padStart(2, "0"); ax.append(l); }
    }
    const lines = document.createElement("div"); lines.className = "bv-lines";
    for (let i = 0; i < ROWS; i++) { const l = document.createElement("i"); l.className = i % 2 ? "half" : "hour"; l.style.top = (i / ROWS) * 100 + "%"; lines.append(l); }
    const cols = document.createElement("div"); cols.className = "bv-cols";
    this.cols = []; this.heads = [];
    board.cars.forEach((car, i) => {
      const h = document.createElement("div"); h.className = "bv-car"; const nm = document.createElement("span"); nm.textContent = car.name; h.append(nm);
      this.head.append(h); this.heads.push(h);
      const c = document.createElement("div"); c.className = "bv-col"; c.dataset.i = i; cols.append(c); this.cols.push(c);
      if (onColumn) c.addEventListener("pointerdown", (e) => { e.preventDefault(); onColumn(i); });
    });
    this.body.append(lines, cols);
    if (mini) root.append(this.body); else root.append(this.head, this.body);
  }
  sync() {
    const seen = new Set();
    this.board.cars.forEach((_, c) => {
      for (const r of [...this.board.rides[c], ...this.board.garages[c]]) {
        seen.add(r.id);
        let el = this.els.get(r.id);
        if (!el) {
          el = document.createElement("div"); el.className = "ride" + (r.isGarage ? " garage" : "") + (r.urgent ? " urgent" : "");
          el.innerHTML = '<div class="lbl"></div>'; this.cols[c].append(el); this.els.set(r.id, el); el.classList.add("land");
          el._lbl = el.firstChild; el._key = "";
        }
        el.style.top = pct(r.dep) + "%"; el.style.height = pct(r.ret) - pct(r.dep) + "%";
        el.classList.toggle("merged", (r.merged || 1) > 1);
        if (!this.mini) {
          const dur = r.ret - r.dep;
          const w = this.cols[c].clientWidth - 8, cap = Math.max(0, Math.floor(w / (11 * 0.74 + 1)));
          const full = r.isGarage ? "מוסך" : r.dest, first = full.split(" ")[0];
          const label = full.length <= cap ? full : first.length <= cap ? first : "";
          const hrs = el.offsetHeight >= 36 && w >= 34 ? fmt(r.dep) : "";
          const key = label + "|" + hrs;
          if (el._key !== key) {
            el._key = key; flip(el._lbl, label, { delay: 300 });
            if (!el._hrs) { el._hrs = document.createElement("div"); el._hrs.className = "hrs"; el.append(el._hrs); }
            el._hrs.textContent = hrs;
          }
          el.classList.toggle("short", dur <= 30);
        }
      }
    });
    for (const [id, el] of this.els) if (!seen.has(id)) { el.remove(); this.els.delete(id); }
  }
  setGhost(col, dep, ret, ok, merge) {
    if (!this.ghost) { this.ghost = document.createElement("div"); this.ghost.className = "ghost"; }
    this.cols[col].append(this.ghost);
    this.ghost.style.top = pct(dep) + "%"; this.ghost.style.height = pct(ret) - pct(dep) + "%";
    this.ghost.className = "ghost " + (ok ? (merge ? "merge" : "ok") : "bad");
  }
  hideGhost() { this.ghost && this.ghost.remove(); }
  mark(fits) { this.heads.forEach((h, i) => h.classList.toggle("fits", !!fits[i])); this.cols.forEach((c, i) => c.classList.toggle("dim", fits[i] === false)); }
  select(i) { this.cols.forEach((c, k) => c.classList.toggle("sel", k === i)); this.heads.forEach((c, k) => c.classList.toggle("sel", k === i)); }
  shake(i) { const c = this.cols[i]; c.classList.remove("shake"); void c.offsetWidth; c.classList.add("shake"); }
}
