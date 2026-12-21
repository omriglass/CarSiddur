// A room: up to eight phones that play and a few screens that watch. It only passes messages on, so the same class works in the home
// server (tools/serve.mjs) and in a Cloudflare Durable Object (worker.js). No names, nothing is stored.
/** …/room/1234?tv, …/room/1234?phone, or …?phone=<number> to come back as who you were. */
export const ROOM_PATH = /\/room\/(\d{4})\?(tv|phone)(?:=(\d{1,10}))?$/,
  MAX = { phone: 8, tv: 4 };
export class Room {
  /** socket → { id, role }. The lowest number is the phone that came first; it leads. */
  constructor(all = new Map()) {
    this.all = all;
  }
  get size() {
    return this.all.size;
  }
  /** Returns { id, role }, or null when there is no place. */
  join(s, role, id = 0) {
    if (id)
      for (const [o, w] of this.all)
        if (w.id === +id) {
          this.all.delete(o);
          shut(o);
        } // the same phone on a new line
    if ([...this.all.values()].filter((w) => w.role === role).length >= MAX[role]) {
      put(s, '{"k":"full"}');
      shut(s);
      return null;
    }
    const who = {
      role,
      id: +id || Math.max(Math.floor(Date.now() / 100) % 1e9, ...[...this.all.values()].map((w) => w.id + 1)),
    };
    this.all.set(s, who);
    this.tell();
    return who;
  }
  /** The first letter says for whom: P = the other phones, T = the screens, anything else = everybody else. */
  message(s, text) {
    if (!this.all.has(s) || typeof text !== "string" || text.length > 60000) return;
    const to = { P: "phone", T: "tv" }[text[0]],
      body = to ? text.slice(1) : text;
    for (const [o, w] of this.all) if (o !== s && (!to || w.role === to)) put(o, body);
  }
  leave(s) {
    if (this.all.delete(s)) this.tell();
  }
  tell() {
    const L = [...this.all.values()],
      phones = L.filter((w) => w.role === "phone")
        .map((w) => w.id)
        .sort((a, b) => a - b),
      tv = L.filter((w) => w.role === "tv").length;
    for (const [o, w] of this.all) put(o, JSON.stringify({ k: "peers", you: w.id, phones, tv }));
  }
}
const put = (s, t) => {
    try {
      s.send(t);
    } catch {
      /* it is just leaving */
    }
  },
  shut = (s) => {
    try {
      s.close(1000, "bye");
    } catch {
      /* gone */
    }
  };
