// Hands out the files of the race from the phone itself, so that it starts at once and without a network. What is kept, and when it is new, is decided by the page
// (boot in index.html): it fills the box "kart" with files named by their content (maps/hadar.js?h=1a2b…) and, only when all of them are there, puts the new list beside them.
const BOX = "kart";
const LIST = "files.json?kept";
let list = null;
const base = () => new URL("./", self.location).href;
async function kept() {
  if (list) return list;
  const r = await (await caches.open(BOX)).match(base() + LIST);
  list = r ? new Map((await r.json()).map(([f, h]) => [f, h])) : new Map();
  return list;
}
self.addEventListener("install", () => self.skipWaiting());
self.addEventListener("activate", (e) => e.waitUntil(self.clients.claim()));
self.addEventListener("message", (e) => {
  if (e.data !== "new list") return;
  list = null;
  e.waitUntil(kept().then(() => e.ports[0]?.postMessage("ok")));
});
self.addEventListener("fetch", (e) => {
  const u = new URL(e.request.url);
  if (e.request.method !== "GET" || !u.href.startsWith(base()) || e.request.cache === "no-store") return;
  const f = u.pathname.slice(new URL(base()).pathname.length);
  if (e.request.mode === "navigate" && (f === "" || f === "index.html")) return e.respondWith(page(e.request));
  if (!f) return;
  // asked for by its content (the styles of the page): from the box if exactly that is there
  if (u.searchParams.has("h")) return e.respondWith(caches.open(BOX).then((b) => b.match(e.request.url)).then((r) => r || fetch(e.request))); // prettier-ignore
  e.respondWith(
    (async () => {
      const h = (await kept()).get(f);
      const r = h && (await (await caches.open(BOX)).match(`${base()}${f}?h=${h}`));
      return r || fetch(e.request);
    })(),
  );
});
/** The page itself comes from the network, so that a new version is found; without one, or with a very slow one, from the box: the page that belongs to the files that are kept. ?kept = that one in any case. */
async function page(q) {
  const box = await caches.open(BOX);
  const h = (await kept()).get("index.html");
  const mine = h && (await box.match(`${base()}index.html?h=${h}`));
  const r = mine || (await box.match(base() + "index.html?kept")); // the second: kept by an earlier version of this file
  if (mine) box.delete(base() + "index.html?kept");
  const old = r && new Response(await r.text(), { headers: { "content-type": "text/html; charset=utf-8" } }); // a page that came by a detour may not be handed out as it is
  if (old && new URL(q.url).searchParams.has("kept")) return old;
  const net = fetch(q);
  if (!old) return net;
  return Promise.race([net.then((n) => (n.ok || n.type === "opaqueredirect" ? n : old)).catch(() => old), new Promise((ok) => setTimeout(() => ok(old), 3500))]); // prettier-ignore
}
