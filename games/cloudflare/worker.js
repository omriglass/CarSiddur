// The race on the internet: the files of the game, and one small object per room that passes messages on. It knows nothing of the
// car-sharing app: its own name, its own free quota, no database and no names. See README.md for what it may use.
import { DurableObject } from "cloudflare:workers";
import { Room, ROOM_PATH } from "../kart/net/room.js";
export class KartRoom extends DurableObject {
  /** The object may be put to sleep between two messages; who is here is then read back from the open lines. */
  constructor(ctx, env) { super(ctx, env); this.room = new Room(new Map(ctx.getWebSockets().map((s) => [s, s.deserializeAttachment()]).filter(([, w]) => w))); }
  fetch(q) {
    const u = new URL(q.url), m = ROOM_PATH.exec(u.pathname + u.search), [mine, theirs] = Object.values(new WebSocketPair()); this.ctx.acceptWebSocket(theirs);
    const who = this.room.join(theirs, m[2], +m[3] || 0); if (who) theirs.serializeAttachment(who); return new Response(null, { status: 101, webSocket: mine });
  }
  webSocketMessage(s, text) { this.room.message(s, text); }
  webSocketClose(s) { this.room.leave(s); }
  webSocketError(s) { this.room.leave(s); }
}
export default {
  async fetch(q, env) {
    const u = new URL(q.url), m = ROOM_PATH.exec(u.pathname + u.search);
    if (m) { if (q.headers.get("upgrade") !== "websocket") return new Response("a room needs a websocket", { status: 426 }); if (new URL(q.headers.get("origin") || "http://nobody").host !== u.host) return new Response("not from here", { status: 403 }); return env.ROOMS.get(env.ROOMS.idFromName(m[1])).fetch(q); }
    if (u.pathname === "/") return Response.redirect(new URL("/kart/" + u.search, u).href, 302); return env.ASSETS.fetch(q);
  },
};
