import { Board, START, END, STEP, fmt } from "./engine.js";
import { BoardView } from "./view.js";
import { flip } from "./flap.js";
import { LEVELS, botChoose } from "./bot.js";
import { buildDay, destinations, rng, pick } from "./data.js";
import * as snd from "./sound.js";

const rv = (x) => [...String(x)].reverse().join("");
const $ = (id) => document.getElementById(id);
const WAIT_LIMIT = 5;
const t = {
  req: (i, n) => `בקשה ${rv(i)} מתוך ${rv(n)}`, urgentIn: "בקשה דחופה", merge: "איחוד!", chain: (n) => `רצף ${rv(n)}`,
  gotUrgent: "הבוט שלח לך בקשה דחופה", gotGarage: (c) => `מוסך! ${c} בתיקון`, sentUrgent: "שלחת לבוט בקשה דחופה",
  sentGarage: "שלחת מוסך לבוט", nofit: "לא נכנס כאן", late: "נגמר הזמן — להמתנה", done: "סיימת! מחכים לבוט",
  ready: "מוכנים?", full: "רכב מלא!",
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
    flip($("g-day"), day.title.fake ? "יום מומצא" : "");
    this.meter($("my-wait"), 0); this.meter($("bot-wait"), 0);
    this.people(this.me, "my-people"); this.people(this.bot, "bot-people");
    this.setStatus(t.ready, true);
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
  defaultStatus() { const s = this.me, p = this.cur(s); return p ? t.req(Math.min(s.idx + 1, s.queue.length), s.queue.length) : t.done; }

  // ---- player input
  fitsAt(c, p = this.cur(this.me)) { return p ? this.me.board.evaluate(c, p, this.shift) : null; }
  refresh() {
    const s = this.me, p = this.cur(s);
    if (!p) { this.mv.hideGhost(); this.mv.mark(s.board.cars.map(() => null)); this.mv.select(-1); this.showCard(null); return; }
    const evs = s.board.cars.map((_, c) => s.board.evaluate(c, p, this.shift));
    this.mv.mark(evs.map((e) => e.ok));
    this.mv.select(this.sel);
    const e = evs[this.sel];
    this.mv.setGhost(this.sel, p.dep + this.shift, p.ret + this.shift, e.ok, e.kind === "merge");
    this.showCard(p);
  }
  showCard(p) {
    const s = this.me;
    if (!p) { flip($("c-dest"), "סיימת"); flip($("c-time"), "", { dir: "ltr" }); flip($("c-ppl"), ""); flip($("c-tag"), ""); }
    else {
      flip($("c-dest"), p.dest);
      flip($("c-time"), `${fmt(p.dep + this.shift)}-${fmt(p.ret + this.shift)}`, { dir: "ltr" });
      flip($("c-ppl"), `${p.people} נוסעים`.replace("1 נוסעים", "נוסע/ת"));
      flip($("c-tag"), p.urgent ? t.urgentIn : "");
      $("card").classList.toggle("urgent", p.urgent);
    }
    const nx = s.queue.slice(s.idx + 1, s.idx + 3);
    flip($("n-lab"), nx.length ? "הבא" : "");
    flip($("n-1"), nx[0] ? `${rv(fmt(nx[0].dep))} ${nx[0].dest}` : "", { delay: 100 });
    flip($("n-2"), nx[1] ? `${rv(fmt(nx[1].dep))} ${nx[1].dest}` : "", { delay: 100 });
  }
  moveSel(d) { const n = this.me.board.cars.length; this.sel = (this.sel + d + n) % n; snd.click(); this.refresh(); }
  setShift(d) { const s = Math.max(-60, Math.min(60, this.shift + d)); if (s === this.shift) { snd.buzz(); return; } this.shift = s; this.refresh(); }
  tapColumn(i) { if (this.over || this.paused || !this.cur(this.me)) return; this.sel = i; this.drop(); }
  drop() {
    if (this.over || !this.cur(this.me)) return;
    snd.unlock();
    const s = this.me, p = this.cur(s);
    const ev = this.commit(s, this.bot, p, this.sel, this.shift, true);
    if (!ev.ok) { snd.buzz(); this.mv.shake(this.sel); this.say(ev.reason === "seats" ? t.full : t.nofit, 1400); this.refresh(); }
  }
  toWait(side = this.me, why) {
    const s = side, other = s === this.me ? this.bot : this.me;
    if (!this.cur(s)) return;
    s.wait++; s.handled++; this.removeCur(s);
    if (s === this.me) { this.meter($("my-wait"), s.wait); snd.hit(); if (why) this.say(why, 1800); } else this.meter($("bot-wait"), s.wait);
    this.after(s);
    if (s.wait > WAIT_LIMIT) this.finish(other === this.me ? "me" : "bot", "overflow", s);
  }
  removeCur(s) { const p = s.queue[s.idx]; if (p.urgent) s.urgentPending = Math.max(0, s.urgentPending - 1); s.idx++; this.startPiece(s); }
  after(s) { if (s === this.me) { this.shift = 0; this.sel = Math.min(this.sel, s.board.cars.length - 1); this.refresh(); } this.checkEnd(); }

  // ---- shared placement (player + bot)
  commit(s, other, p, c, shift, isMe) {
    const ev = s.board.place(c, p, shift);
    if (!ev.ok) return ev;
    s.rides++; s.people += p.people; s.handled++; if (shift) s.flex += Math.abs(shift) / 30;
    let atk = null, msg = null;
    if (ev.kind === "merge") { s.merges++; atk = "urgent"; msg = t.merge; }
    if (ev.adj) { s.streak++; if (s.streak >= 2 && s.streak % 2 === 0) { atk = s.streak >= 4 ? "garage" : atk || "urgent"; msg = msg || t.chain(s.streak); } } else s.streak = 0;
    if (ev.fill >= 0.7 && !s.filled.has(c)) { s.filled.add(c); atk = "garage"; msg = t.full; }
    this.removeCur(s);
    this.mvOf(s).sync();
    if (isMe) { snd.thunk(); this.people(s, "my-people"); }
    else this.people(s, "bot-people");
    if (atk && this.canAttack(s, other)) this.attack(s, other, atk, isMe, msg);
    else if (isMe && msg) { snd.combo(); this.say(msg, 1500); }
    this.after(s);
    return ev;
  }
  mvOf(s) { return s === this.me ? this.mv : this.bv; }
  canAttack(s, o) {
    return this.t > 22 && this.t - s.lastAtk > 7 && this.baseLeft(o) > 1 && o.urgentPending < 2;
  }
  attack(s, o, kind, isMe, msg) {
    s.lastAtk = this.t;
    if (kind === "garage") {
      const len = 5 * STEP;
      const spot = o.board.garageSpot(this.r, len);
      if (spot) {
        o.board.addGarage(spot[0], spot[1], spot[1] + len); this.mvOf(o).sync(); s.sent++;
        if (isMe) { snd.combo(); this.say(`${msg || ""} ${t.sentGarage}`.trim()); } else { snd.hit(); this.say(t.gotGarage(o.board.cars[spot[0]].name), 3200); this.refresh(); }
        return;
      }
      kind = "urgent";
    }
    const dest = pick(this.r, [...new Set(this.day.pieces.map((p) => p.dest)), ...destinations().slice(0, 10)]);
    const dep = START + 120 + STEP * Math.floor(this.r() * 20), dur = STEP * (2 + Math.floor(this.r() * 4));
    const piece = { id: "u" + Math.floor(this.r() * 1e9), dep, ret: Math.min(END, dep + dur), dest, people: 1 + Math.floor(this.r() * 3), urgent: true };
    o.queue.splice(Math.min(o.queue.length, o.idx + 1), 0, piece); o.urgentPending++; s.sent++;
    if (isMe) { snd.combo(); this.say(`${msg || ""} ${t.sentUrgent}`.trim()); } else { snd.warn(); this.say(t.gotUrgent, 3000); this.refresh(); }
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
