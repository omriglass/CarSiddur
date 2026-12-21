// The line to a room, which comes back by itself when it breaks, as the same phone. Rooms live beside the games: …/room/<code> on the same server.
export function connect(code, role, on) {
  let ws,
    off = false,
    wait = 400,
    id = 0;
  const base = new URL(`../room/${code}`, location.href);
  base.protocol = base.protocol === "https:" ? "wss:" : "ws:";
  const open = () => {
    ws = new WebSocket(`${base.href}?${role}${id ? "=" + id : ""}`);
    const mine = ws;
    ws.onopen = () => (wait = 400);
    ws.onmessage = (e) => {
      if (mine !== ws) return;
      let m;
      try {
        m = JSON.parse(e.data);
      } catch {
        return;
      }
      if (m.k === "peers") id = m.you;
      if (m.k === "full") off = true;
      on(m);
    };
    ws.onclose = () => {
      if (mine !== ws) return;
      if (!off) {
        on({ k: "lost" });
        setTimeout(open, (wait = Math.min(5000, wait * 1.6)));
      }
    };
  };
  open();
  return {
    /** to: "P" = the other phones, "T" = the screens. skip = better nothing than late. */
    send(m, to = "", skip = false) {
      if (ws.readyState === 1 && ws.bufferedAmount < (skip ? 6000 : 200000)) ws.send(to + JSON.stringify(m, round));
    },
    close() {
      off = true;
      ws.close();
    },
    get up() {
      return ws.readyState === 1;
    },
  };
}
const round = (k, v) =>
  k === "seen" || k === "mem" || /^q\d$/.test(k)
    ? undefined
    : typeof v === "number" && !Number.isInteger(v)
      ? Math.round(v * 1000) / 1000
      : v;
