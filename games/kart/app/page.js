// The page itself and the smallest helpers everybody needs.
export const $ = (id) => document.getElementById(id),
  stage = $("stage"),
  Q = new URLSearchParams(location.search);
export const clamp = (v, a, b) => Math.max(a, Math.min(b, v)),
  lerp = (a, b, t) => a + (b - a) * t;
export const store = {
  get(k, d) {
    try {
      return JSON.parse(localStorage.getItem("kart." + k)) ?? d;
    } catch {
      return d;
    }
  },
  set(k, v) {
    try {
      localStorage.setItem("kart." + k, JSON.stringify(v));
    } catch {
      /* private mode */
    }
  },
};
/** How much the pictures may cost: "auto", "light" (for old phones, on every track) or "full". LIGHT = what this page was loaded with; another choice loads it again.
 *  auto becomes light by itself on a phone that was too slow even with everything else given up (loop.js). */
export const GFX = Q.has("light") ? "light" : store.get("gfx", "auto");
export const LIGHT = GFX === "light" || (GFX === "auto" && store.get("weak", false));
export const touch = matchMedia("(pointer: coarse)").matches;
// ---------- the stage: always sideways ----------
export const S = { w: 0, h: 0, turned: false, q: 1 };
export const toStage = (e) => (S.turned ? { x: e.clientY, y: innerWidth - e.clientX } : { x: e.clientX, y: e.clientY });
export const fmt = (t) => `${Math.floor(t / 60)}:${(t % 60).toFixed(2).padStart(5, "0")}`;
/** One of the small pictures of index.html. */
export const pic = (name) => `<svg class="i" aria-hidden="true"><use href="#i-${name}"/></svg>`;
export const hex = (c) => "#" + c.toString(16).padStart(6, "0");
/** What the menu does for the other parts (menu.js fills it in), so that nobody has to wait for the menu to be there. */
export const ui = {};
