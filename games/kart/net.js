// The line to a room, which comes back by itself when it breaks. Rooms live beside the games: …/room/<code> on the same server.
export function connect(code, role, on) {
  const url = new URL(`../room/${code}?${role}`, location.href); url.protocol = url.protocol === "https:" ? "wss:" : "ws:"; let ws, off = false, wait = 500;
  const open = () => {
    ws = new WebSocket(url); ws.onopen = () => (wait = 500); ws.onmessage = (e) => { let m; try { m = JSON.parse(e.data); } catch { return; } if (m.k === "replaced" || m.k === "full") off = true; on(m); };
    ws.onclose = () => { on({ k: "peers", tv: 0, phone: 0, lost: true }); if (!off) setTimeout(open, (wait = Math.min(5000, wait * 1.6))); };
  }; open();
  return { send(m) { if (ws.readyState === 1 && ws.bufferedAmount < 60000) ws.send(typeof m === "string" ? m : JSON.stringify(m, round)); }, close() { off = true; ws.close(); } };
}
const round = (k, v) => (k === "seen" || k === "mem" || /^q\d$/.test(k) ? undefined : typeof v === "number" ? Math.round(v * 1000) / 1000 : v);
