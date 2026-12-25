// The games on the home network: the files (never cached, so that old and new modules do not mix) and the rooms in which a phone and
// a TV find each other. Usage: node games/tools/serve.mjs [port]. Serves only games/, never the repo root.
import http from "node:http"; import { createHash } from "node:crypto"; import { readFile, stat } from "node:fs/promises"; import { fileURLToPath } from "node:url"; import path from "node:path";
import { Room, ROOM_PATH } from "../kart/net/room.js"; import { siteOf } from "./files.mjs";
const ROOT = fileURLToPath(new URL("..", import.meta.url)), PORT = +(process.argv[2] || 8097), rooms = new Map();
const TYPE = { ".html": "text/html; charset=utf-8", ".js": "text/javascript; charset=utf-8", ".mjs": "text/javascript; charset=utf-8", ".css": "text/css; charset=utf-8", ".json": "application/json", ".webp": "image/webp", ".woff2": "font/woff2", ".jpg": "image/jpeg", ".png": "image/png", ".svg": "image/svg+xml", ".mp3": "audio/mpeg", ".wav": "audio/wav", ".ico": "image/x-icon" };
const server = http.createServer(async (q, a) => {
  try {
    const u = new URL(q.url, "http://x"); let f = path.join(ROOT, path.normalize(decodeURIComponent(u.pathname))); if (!f.startsWith(ROOT)) throw 0;
    if (/^\/kart\/(files\.json|build\.txt|index\.html)?$/.test(u.pathname)) { const s = siteOf(path.join(ROOT, "kart")), list = u.pathname.endsWith("json"); a.writeHead(200, { "content-type": list ? "application/json" : TYPE[u.pathname.endsWith("txt") ? ".txt" : ".html"] || "text/plain", "cache-control": "no-store" }); return a.end(list ? JSON.stringify(s.list) : u.pathname.endsWith("txt") ? s.build : s.page); }
    if ((await stat(f)).isDirectory()) { if (!u.pathname.endsWith("/")) { a.writeHead(302, { location: u.pathname + "/" + u.search }); return a.end(); } f = path.join(f, "index.html"); }
    const body = await readFile(f); a.writeHead(200, { "content-type": TYPE[path.extname(f)] || "application/octet-stream", "cache-control": "no-cache" }); a.end(body);
  } catch { a.writeHead(404); a.end("not found"); }
});
/** A small WebSocket: text messages only. */
server.on("upgrade", (q, s) => {
  const m = ROOM_PATH.exec(q.url), key = q.headers["sec-websocket-key"]; if (!m || !key) return s.destroy(); const code = m[1]; let room = rooms.get(code); if (!room) rooms.set(code, (room = new Room()));
  s.write(`HTTP/1.1 101 Switching Protocols\r\nUpgrade: websocket\r\nConnection: Upgrade\r\nSec-WebSocket-Accept: ${createHash("sha1").update(key + "258EAFA5-E914-47DA-95CA-C5AB0DC85B11").digest("base64")}\r\n\r\n`); s.setNoDelay(true);
  const frame = (op, b) => { const n = b.length, h = n < 126 ? Buffer.from([0x80 | op, n]) : n < 65536 ? Buffer.from([0x80 | op, 126, n >> 8, n & 255]) : Buffer.concat([Buffer.from([0x80 | op, 127]), (() => { const x = Buffer.alloc(8); x.writeBigUInt64BE(BigInt(n)); return x; })()]); if (s.writable) s.write(Buffer.concat([h, b])); };
  const me = { send: (t) => frame(1, Buffer.from(t)), close: () => { frame(8, Buffer.alloc(0)); s.end(); } }; let buf = Buffer.alloc(0), text = [], gone = false;
  const leave = () => { if (gone) return; gone = true; clearInterval(beat); room.leave(me); if (!room.size) rooms.delete(code); }, beat = setInterval(() => frame(9, Buffer.alloc(0)), 20000);
  s.on("data", (d) => {
    buf = Buffer.concat([buf, d]); for (;;) {
      if (buf.length < 2) return; const op = buf[0] & 15, fin = buf[0] & 128; let n = buf[1] & 127, at = 2; if (n === 126) { if (buf.length < 4) return; n = buf.readUInt16BE(2); at = 4; } else if (n === 127) { if (buf.length < 10) return; n = Number(buf.readBigUInt64BE(2)); at = 10; } if (n > 1e6) return s.destroy();
      if (buf.length < at + 4 + n) return; const mask = buf.subarray(at, at + 4), b = Buffer.from(buf.subarray(at + 4, at + 4 + n)); for (let i = 0; i < n; i++) b[i] ^= mask[i & 3]; buf = buf.subarray(at + 4 + n);
      if (op === 8) { leave(); return s.end(); } if (op === 9) frame(10, b); if (op === 1 || op === 0) { text.push(b); if (fin) { const t = Buffer.concat(text).toString(); text = []; room.message(me, t); } }
    }
  });
  s.on("close", leave); s.on("error", leave); room.join(me, m[2], +m[3] || 0);
});
server.listen(PORT, "0.0.0.0", () => console.log(`games on port ${PORT}`));
