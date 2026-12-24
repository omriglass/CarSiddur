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
  if (!f || u.searchParams.has("h")) return;
  e.respondWith(
    (async () => {
      const h = (await kept()).get(f);
      const r = h && (await (await caches.open(BOX)).match(`${base()}${f}?h=${h}`));
      return r || fetch(e.request);
    })(),
  );
});
/** The page itself comes from the network, so that a new version is found; without one, or with a very slow one, from the box. */
async function page(q) {
  const box = await caches.open(BOX);
  const key = base() + "index.html?kept";
  const net = fetch(q).then((r) => {
    if (r.ok) box.put(key, r.clone());
    return r;
  });
  const old = await box.match(key);
  if (!old) return net;
  return Promise.race([net.catch(() => old), new Promise((ok) => setTimeout(() => ok(old), 3500))]);
}
