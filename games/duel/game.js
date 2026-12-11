import { Board, START, END, STEP, fmt } from "./engine.js";
import { BoardView } from "./view.js";
import { flip } from "./flap.js";
import { LEVELS, botChoose } from "./bot.js";
import { buildDay, destinations, rng, pick, dayLabel } from "./data.js";
import * as snd from "./sound.js";

const $ = (id) => document.getElementById(id);
const WAIT_LIMIT = 5;
const t = {
  req: (i, n) => `בחרו רכב לבקשה (${i} מתוך ${n})`, urgentNow: "בקשה דחופה! בחרו רכב מהר", nofit: "לא נכנס כאן", late: "נגמר הזמן — הבקשה עברה להמתנה",
  full: "אין מקום ברכב", done: "סיימתם! מחכים לבוט", ready: "מוכנים?",
  merge: (n) => `איחוד! +${n} ${n === 1 ? "נוסע/ת" : "נוסעים"}`, chain: (n) => `רצף צמוד ×${n}`,
};
const SHORT = { "urgent-in": "הבוט שלח לכם בקשה דחופה", "garage-in": (c) => `הבוט שלח את ${c} למוסך`, "urgent-out": "שלחתם לבוט בקשה דחופה", "garage-out": "שלחתם רכב של הבוט למוסך" };
const EXPL = {
  "urgent-in": "בקשה דחופה: הבוט שלח לכם בקשה נוספת — צריך לשבץ אותה מהר",
  "garage-in": "מוסך: הבוט שלח לכם רכב למוסך — הרכב חסום לשעתיים וחצי",
  "urgent-out": "בקשה דחופה: שלחתם לבוט בקשה נוספת שהוא צריך לשבץ מהר",
  "garage-out": "מוסך: שלחתם רכב של הבוט למוסך — חסום לשעתיים וחצי",
};

export class Game {
  constructor(day, levelKey, onEnd, pause) {
    this.day = day; this.lvl = LEVELS[levelKey]; this.levelKey = levelKey; this.onEnd = onEnd;
    this.r = rng((Math.random() * 1e9) | 0); this.t = 0; this.over = false; this.banner = null; this.shift = 0; this.sel = 0; this.paused = !!pause;
    const mk = (name) => ({ name, board: new Board(day.cars), queue: day.pieces.map((p) => ({ ...p })), idx: 0, wait: 0, people: 0, rides: 0, merges: 0, sent: 0, streak: 0, flex: 0, lastAtk: -99, handled: 0, filled: new Set(), left: 0, timeMax: 1, urgentPending: 0 });
    this.me = mk("אתם"); this.bot = mk("בוט");
    this.mv = new BoardView($("my-view"), this.me.board, { onColumn: (i) => this.tapColumn(i) });
    this.bv = new BoardView($("bot-view"), this.bot.board, { mini: true });
    flip($("my-lab"), "אתם"); flip($("bot-lab"), "בוט");
    
    this.meter($("my-wait"), 0); this.meter($("bot-wait"), 0);
    this.people(this.me, "my-people"); this.people(this.bot, "bot-people");
    this.setStatus(t.ready, true); $("toast").classList.add("hidden");
    this.startPiece(this.me); this.startPiece(this.bot);
    this.botWait = 3 + this.r() * 2 + 1.5;
    this.kd = (e) => this.key(e); addEventListener("keydown", this.kd);
    this.last = performance.now();
    this.iv = setInterval(() => this.tick(), 100);
    this.refresh(); this.mv.sync(); this.bv.sync();
  }
  destroy() { clearInterval(this.iv); removeEventListener("keydown", this.kd); }
  cur(s) { return s.queue[s.idx]; }
  baseLeft(s) { return s.queue.slice(s.idx).filter((p) => !p.urgent).length; }
  timerFor(s, p) {
    const base = s.handled === 0 ? 26 : Math.max(8, 21 - s.handled * 0.9);
    return base * this.lvl.timer * (p.urgent ? 0.7 : 1);
  }
  startPiece(s) { const p = this.cur(s); if (!p) { s.left = 0; return; } s.left = s.timeMax = this.timerFor(s, p); }
  meter(el, n) { el.innerHTML = ""; for (let i = 0; i < WAIT_LIMIT; i++) { const b = document.createElement("i"); if (i < n) b.className = "on"; el.append(b); } }
  people(s, id) { flip($(id), String(s.people), { dir: "ltr", delay: 120 }); }
  setStatus(text, instant) { flip($("status"), text, { instant }); }
  say(text, ms = 2600) { clearTimeout(this.bt); this.setStatus(text); this.bt = setTimeout(() => this.setStatus(this.defaultStatus()), ms); }
  defaultStatus() { const s = this.me, p = this.cur(s); return p ? (p.urgent ? t.urgentNow : t.req(Math.min(s.idx + 1, s.queue.length), s.queue.length)) : t.done; }
  toast(lines, ms = 2400) { const el = $("toast"); el.textContent = [].concat(lines).filter(Boolean).join("\n"); el.classList.remove("hidden", "pop"); void el.offsetWidth; el.classList.add("pop"); clearTimeout(this.tt); this.tt = setTimeout(() => el.classList.add("hidden"), ms); }

  // ---- player input
  fitsAt(c, p = this.cur(this.me)) { return p ? this.me.board.evaluate(c, p, this.shift) : null; }
  refresh() {
    const s = this.me, p = this.cur(s);
    if (!p) { this.mv.hideGhost(); this.mv.mark(s.board.cars.map(() => null)); this.mv.setMergeTargets(new Set()); this.mv.select(-1); this.showCard(null); this.setStatus(this.defaultStatus()); return; }
    const evs = s.board.cars.map((_, c) => s.board.evaluate(c, p, this.shift));
    this.mv.mark(evs.map((e) => e.ok), evs.map((e) => e.kind === "merge"));
    this.mv.setMergeTargets(new Set(evs.filter((e) => e.kind === "merge").map((e) => e.target.id)));
    this.mv.select(this.sel);
    const e = evs[this.sel];
    this.mv.setGhost(this.sel, p.dep + this.shift, p.ret + this.shift, e.ok, e.kind === "merge");
    this.showCard(p);
    if (!this.banner) this.setStatus(this.defaultStatus());
  }
  showCard(p) {
    const s = this.me;
    if (!p) { flip($("c-src"), ""); flip($("c-dest"), "סיימתם"); flip($("c-time"), "", { dir: "ltr" }); flip($("c-ppl"), ""); flip($("c-tag"), ""); }
    else {
      const d = this.day.title.date ? dayLabel(this.day.title.date) : null;
      flip($("c-src"), d ? `${d.wd} ${d.dm} · נסיעה אמיתית מהסידור` : "נסיעה לדוגמה");
      flip($("c-dest"), p.dest);
      flip($("c-time"), `${fmt(p.dep + this.shift)}–${fmt(p.ret + this.shift)}`, { dir: "ltr" });
      flip($("c-ppl"), p.people === 1 ? "נוסע/ת אחד/ת" : `${p.people} נוסעים`);
      flip($("c-tag"), p.urgent ? "דחוף" : "");
      $("card").classList.toggle("urgent", p.urgent);
    }
    const nx = s.queue.slice(s.idx + 1, s.idx + 3);
    flip($("n-lab"), nx.length ? "הבאות:" : "");
    flip($("n-1"), nx[0] ? `${fmt(nx[0].dep)} ${nx[0].dest}` : "", { delay: 100 });
    flip($("n-2"), nx[1] ? `${fmt(nx[1].dep)} ${nx[1].dest}` : "", { delay: 100 });
  }
  moveSel(d) { const n = this.me.board.cars.length; this.sel = (this.sel + d + n) % n; snd.click(); this.refresh(); }
  setShift(d) { const s = Math.max(-60, Math.min(60, this.shift + d)); if (s === this.shift) { snd.buzz(); return; } this.shift = s; this.refresh(); }
  tapColumn(i) { if (this.over || this.paused || !this.cur(this.me)) return; this.sel = i; this.drop(); }
  drop() {
    if (this.over || !this.cur(this.me)) return;
    snd.unlock();
    const s = this.me, p = this.cur(s);
    const ev = this.commit(s, this.bot, p, this.sel, this.shift, true);
    if (!ev.ok) { snd.buzz(); this.mv.shake(this.sel); this.toast(ev.reason === "seats" ? t.full : t.nofit, 1300); this.refresh(); }
  }
  toWait(side = this.me, why) {
    const s = side, other = s === this.me ? this.bot : this.me;
    if (!this.cur(s)) return;
    s.wait++; s.handled++; this.removeCur(s);
    if (s === this.me) { this.meter($("my-wait"), s.wait); snd.hit(); if (why) this.toast(why, 1800); } else this.meter($("bot-wait"), s.wait);
    this.after(s);
    if (s.wait > WAIT_LIMIT) this.finish(other === this.me ? "me" : "bot", "overflow", s);
  }
  removeCur(s) { const p = s.queue[s.idx]; if (p.urgent) s.urgentPending = Math.max(0, s.urgentPending - 1); s.idx++; this.startPiece(s); }
  after(s) {
    if (s === this.me) {
      this.shift = 0; const p = this.cur(s);
      if (p) { const evs = s.board.cars.map((_, c) => s.board.evaluate(c, p, 0)); let k = evs.findIndex((e) => e.kind === "merge"); if (k < 0 && !evs[this.sel].ok) k = evs.findIndex((e) => e.ok); if (k >= 0) this.sel = k; }
      this.refresh();
    }
    this.checkEnd();
  }

  // ---- shared placement (player + bot)
  commit(s, other, p, c, shift, isMe) {
    const ev = s.board.place(c, p, shift);
    if (!ev.ok) return ev;
    s.rides++; s.people += p.people; s.handled++; if (shift) s.flex += Math.abs(shift) / 30;
    let atk = null; const lines = [];
    if (ev.kind === "merge") { s.merges++; atk = "urgent"; if (isMe) lines.push(t.merge(p.people)); }
    if (ev.adj) { s.streak++; if (s.streak >= 2 && s.streak % 2 === 0) { atk = s.streak >= 4 ? "garage" : atk || "urgent"; if (isMe) lines.push(t.chain(s.streak)); } } else s.streak = 0;
    if (ev.fill >= 0.7 && !s.filled.has(c)) { s.filled.add(c); atk = "garage"; }
    this.removeCur(s);
    this.mvOf(s).sync();
    if (isMe) { snd.thunk(); this.people(s, "my-people"); } else this.people(s, "bot-people");
    if (atk && this.canAttack(s, other)) lines.push(...this.attack(s, other, atk, isMe));
    if (isMe && ev.kind === "merge" || lines.length) { if (isMe) snd.combo(); }
    if (lines.length) this.toast(lines, lines.some((l) => l.includes(":")) ? 5200 : 2600);
    this.after(s);
    return ev;
  }
  mvOf(s) { return s === this.me ? this.mv : this.bv; }
  canAttack(s, o) {
    return this.t > 22 && this.t - s.lastAtk > 7 && this.baseLeft(o) > 1 && o.urgentPending < 2;
  }
  explain(key, short) {
    const k = "duel.x." + key;
    if (localStorage.getItem(k)) return short;
    localStorage.setItem(k, "1"); return EXPL[key];
  }
  attack(s, o, kind, isMe) {
    s.lastAtk = this.t;
    if (kind === "garage") {
      const len = 5 * STEP;
      const spot = o.board.garageSpot(this.r, len);
      if (spot) {
        o.board.addGarage(spot[0], spot[1], spot[1] + len); this.mvOf(o).sync(); s.sent++;
        if (!isMe) { snd.hit(); setTimeout(() => this.refresh(), 0); }
        return [this.explain(isMe ? "garage-out" : "garage-in", isMe ? SHORT["garage-out"] : SHORT["garage-in"](o.board.cars[spot[0]].name))];
      }
    }
    const dest = pick(this.r, [...new Set(this.day.pieces.map((p) => p.dest)), ...destinations().slice(0, 10)]);
    const dep = START + 120 + STEP * Math.floor(this.r() * 20), dur = STEP * (2 + Math.floor(this.r() * 4));
    const piece = { id: "u" + Math.floor(this.r() * 1e9), dep, ret: Math.min(END, dep + dur), dest, people: 1 + Math.floor(this.r() * 3), urgent: true };
    o.queue.splice(Math.min(o.queue.length, o.idx + 1), 0, piece); o.urgentPending++; s.sent++;
    if (!isMe) { snd.warn(); setTimeout(() => this.refresh(), 0); }
    return [this.explain(isMe ? "urgent-out" : "urgent-in", SHORT[isMe ? "urgent-out" : "urgent-in"])];
  }

  // ---- loop
  tick() {
    if (this.over) return;
    const now = performance.now(); let dt = Math.min(0.25, (now - this.last) / 1000); this.last = now;
    if (document.hidden || this.paused) return;
    this.t += dt;
    const me = this.me;
    if (this.cur(me)) {
      me.left -= dt;
      if (me.left <= 0) { snd.warn(); this.toWait(me, t.late); }
      else if (me.left < 3 && Math.floor(me.left * 2) !== Math.floor((me.left + dt) * 2)) snd.tick();
    }
    const frac = this.cur(me) ? Math.max(0, me.left / me.timeMax) : 0;
    const bar = $("timer-bar"); bar.style.width = frac * 100 + "%"; bar.classList.toggle("low", me.left < 3 && !!this.cur(me));
    // bot
    const b = this.bot;
    if (this.cur(b)) {
      this.botWait -= dt * (this.cur(me) ? 1 : 3);
      if (this.botWait <= 0) this.botAct();
    }
  }
  botAct() {
    const b = this.bot, p = this.cur(b), [lo, hi] = this.lvl.delay;
    const early = this.t < 30 ? 1.35 : 1;
    this.botWait = (lo + this.r() * (hi - lo)) * early * (p.urgent ? 0.7 : 1);
    const ch = botChoose(b.board, p, this.lvl, this.r);
    if (!ch) { this.toWait(b); return; }
    const ev = this.commit(b, this.me, p, ch.c, ch.sh, false);
    if (!ev.ok) this.toWait(b);
  }
  key(e) {
    if (!this.me || this.over) return;
    const k = e.key;
    if (k === "ArrowLeft" || k === "a") this.moveSel(-1);
    else if (k === "ArrowRight" || k === "d") this.moveSel(1);
    else if (k === " " || k === "Enter" || k === "ArrowDown") { e.preventDefault(); this.drop(); }
    else if (k === "ArrowUp" || k === "w") this.setShift(-STEP);
    else if (k === "s") this.setShift(STEP);
    else if (k === "x") this.toWait(this.me);
    else return;
    e.preventDefault();
  }
  checkEnd() {
    if (this.over) return;
    if (!this.cur(this.me) && !this.cur(this.bot)) this.finish(null, "day");
  }
  finish(overflowWinner, how, loser) {
    if (this.over) return;
    this.over = true; this.destroy();
    const m = this.me, b = this.bot;
    let result;
    if (overflowWinner) result = overflowWinner === "me" ? "win" : "lose";
    else if (m.people !== b.people) result = m.people > b.people ? "win" : "lose";
    else if (m.flex !== b.flex) result = m.flex < b.flex ? "win" : "lose";
    else result = "draw";
    snd.fanfare(result === "win");
    setTimeout(() => this.onEnd({ result, how, me: m, bot: b, level: this.levelKey, day: this.day }), 900);
  }
}
