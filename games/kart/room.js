// A room: one phone that plays and any number of screens that watch. It only passes messages on, so the same class works in the
// home server (tools/serve.mjs) and later in a Cloudflare Durable Object. No names, nothing is stored.
/** …/room/1234?tv or …/room/1234?phone */
export const ROOM_PATH = /\/room\/(\d{4})\?(tv|phone)$/;
export class Room {
  constructor() { this.all = new Map(); }
  get size() { return this.all.size; }
  join(s, role) {
    if (role === "phone") for (const [o, r] of this.all) if (r === "phone") { this.all.delete(o); o.send('{"k":"replaced"}'); o.close(); } // the phone that came last plays
    if (this.all.size >= 8) { s.send('{"k":"full"}'); return s.close(); } this.all.set(s, role); this.tell();
  }
  message(s, text) { const mine = this.all.get(s); if (!mine) return; for (const [o, r] of this.all) if (o !== s && r !== mine) o.send(text); }
  leave(s) { if (this.all.delete(s)) this.tell(); }
  tell() { const n = (role) => [...this.all.values()].filter((r) => r === role).length, t = JSON.stringify({ k: "peers", tv: n("tv"), phone: n("phone") }); for (const o of this.all.keys()) o.send(t); }
}
