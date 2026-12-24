// Flying over a track to look at it without driving: along the road on its own, or freely by hand. Nothing of the race runs meanwhile.
// Keys: arrows or WASD move, Q / E lower and higher, Shift faster, space = go on along the road. Finger or mouse: drag to look, two fingers to move, pinch or wheel for height.
import { planTraffic } from "../race/traffic.js";
import { dealScenes } from "../race/scenes.js";
import { CARS } from "../race/sim.js";
const clamp = (v, a, b) => Math.max(a, Math.min(b, v)),
  SPEEDS = [20, 45, 110];
export function makeFly({ T, R, $, keys, toStage, S }) {
  const V = {
      on: false,
      auto: true,
      s: 0,
      speed: 1,
      pos: [0, 30, 0],
      yaw: 0,
      pitch: -0.35,
      high: 26,
      look: 0,
      stick: null,
    },
    box = $("fly"),
    bar = $("flyBar"),
    touch = new Map();
  let pinch = null;
  const ui = () => {
    $("flyGo").textContent = V.auto ? "עצירה" : "המשך לאורך הכביש";
    $("flySpeed").textContent = ["לאט", "רגיל", "מהר"][V.speed];
    $("flyHigh").textContent = V.high < 10 ? "גובה עיניים" : V.high < 40 ? "נמוך" : "גבוה";
    $("flyHigh").style.display = V.auto ? "" : "none";
  };
  V.start = () => {
    Object.assign(V, { on: true, auto: true, s: T.open ? T.start : 0, look: 0, pitch: -0.35, fresh: true });
    touch.clear();
    ui();
  };
  V.free = () => {
    if (!V.auto) return;
    V.auto = false;
    ui();
  };
  V.follow = () => {
    const q = T.locate(V.pos[0], V.pos[2]);
    Object.assign(V, { auto: true, s: q.s, look: 0 });
    ui();
  };
  $("flyGo").onclick = () => (V.auto ? V.free() : V.follow());
  $("flySpeed").onclick = () => {
    V.speed = (V.speed + 1) % 3;
    ui();
  };
  $("flyHigh").onclick = () => {
    V.high = V.high < 10 ? 26 : V.high < 40 ? 75 : 3;
    V.pitch = V.high < 10 ? -0.06 : V.high < 40 ? -0.35 : -0.75;
    ui();
  };
  bar.oninput = () => {
    V.s = (+bar.value / 1000) * T.len;
    V.auto = true;
    V.fresh = true;
    ui();
  };
  bar.onkeydown = (e) => e.preventDefault();
  const cv = R.canvas;
  cv.addEventListener("pointerdown", (e) => {
    if (!V.on) return;
    touch.set(e.pointerId, toStage(e));
    pinch = null;
    cv.setPointerCapture?.(e.pointerId);
  });
  addEventListener("pointermove", (e) => {
    if (!V.on || !touch.has(e.pointerId)) return;
    const p = toStage(e),
      o = touch.get(e.pointerId),
      dx = p.x - o.x,
      dy = p.y - o.y,
      f = 2.2 / S.h;
    touch.set(e.pointerId, p);
    if (touch.size === 1) {
      if (V.auto) V.look += dx * f;
      else V.yaw += dx * f;
      V.pitch = clamp(V.pitch + dy * f, -1.45, 0.5);
      return;
    } // the world follows the finger
    const [a, b] = [...touch.values()],
      d = Math.hypot(a.x - b.x, a.y - b.y),
      k = (Math.max(6, V.pos[1]) * 1.6) / S.h;
    V.free();
    move(-dx * k * 0.5, dy * k * 0.5);
    if (pinch) V.pos[1] = clamp(V.pos[1] * (pinch / d), 1.5, 260);
    pinch = d;
  });
  const off = (e) => {
    touch.delete(e.pointerId);
    pinch = null;
  };
  addEventListener("pointerup", off);
  addEventListener("pointercancel", off);
  cv.addEventListener(
    "wheel",
    (e) => {
      if (!V.on) return;
      e.preventDefault();
      const k = Math.exp(clamp(e.deltaY, -120, 120) * 0.002);
      if (V.auto) {
        V.high = clamp(V.high * k, 1.5, 200);
        ui();
      } else V.pos[1] = clamp(V.pos[1] * k, 1.5, 260);
    },
    { passive: false },
  );
  /** right and forward as one looks */
  const move = (r, f) => {
    const s = Math.sin(V.yaw),
      c = Math.cos(V.yaw);
    V.pos[0] += s * f - c * r;
    V.pos[2] += c * f + s * r;
  };
  V.camera = (dt) => {
    const key = (...l) => l.some((k) => keys.has(k)),
      r = (key("ArrowRight", "KeyD") ? 1 : 0) - (key("ArrowLeft", "KeyA") ? 1 : 0),
      f = (key("ArrowUp", "KeyW") ? 1 : 0) - (key("ArrowDown", "KeyS") ? 1 : 0),
      u = (key("KeyE", "PageUp") ? 1 : 0) - (key("KeyQ", "PageDown") ? 1 : 0);
    if (r || f || u) V.free();
    if (V.auto) {
      if (!bar.matches(":active")) V.s += SPEEDS[V.speed] * dt;
      if (V.s >= T.len - 4) V.s = T.open ? 0 : V.s - T.len;
      const q = T.on(V.s),
        far = T.on(V.s + 12 + V.high * 0.6),
        th = Math.atan2(far.x - q.x, far.z - q.z) || q.th,
        e = V.fresh ? 1 : 1 - Math.exp(-dt * 2.2),
        turn = Math.atan2(Math.sin(th + V.look - V.yaw), Math.cos(th + V.look - V.yaw)),
        back = V.high * 0.9;
      V.yaw += turn * e;
      V.fresh = false;
      const to = [q.x - Math.sin(V.yaw) * back, V.high, q.z - Math.cos(V.yaw) * back],
        g = Math.min(1, dt * 6);
      V.pos = V.pos.map((v, i) =>
        e === 1 || Math.abs(v - to[i]) > 150 ? to[i] : v + (to[i] - v) * (i === 1 ? Math.min(1, dt * 3) : g),
      );
    } else {
      const v = (14 + V.pos[1] * 1.1) * (key("ShiftLeft", "ShiftRight") ? 3 : 1) * dt;
      move(r * v, f * v);
      V.pos[1] = clamp(V.pos[1] * Math.exp(u * dt * 1.4) + u * dt * 2, 1.5, 260);
      const own = T.cuts.filter((C) => C.name).flatMap((C) => C.pts);
      const by = (p) => Math.hypot(V.pos[0] - p.x, V.pos[2] - p.z);
      const n = T.locate(V.pos[0], V.pos[2]),
        lane = own.some((p) => by(p) < 300),
        d = lane ? 0 : Math.hypot(V.pos[0] - n.p.x, V.pos[2] - n.p.z);
      if (d > 380) {
        V.pos[0] = n.p.x + ((V.pos[0] - n.p.x) / d) * 380;
        V.pos[2] = n.p.z + ((V.pos[2] - n.p.z) / d) * 380;
      }
      V.s = n.s;
    }
    if (!bar.matches(":active")) bar.value = (V.s / T.len) * 1000;
    const at = T.open ? clamp(V.s - T.start, 0, T.run) : V.s;
    $("flyAt").textContent = `${(at / 1000).toFixed(2)} ק״מ`;
    const p = clamp(V.pitch, -1.45, 0.5),
      c = Math.cos(p);
    return {
      pos: [...V.pos],
      target: [V.pos[0] + Math.sin(V.yaw) * c * 10, V.pos[1] + Math.sin(p) * 10, V.pos[2] + Math.cos(V.yaw) * c * 10],
      fov: 1,
    };
  };
  /** Traffic and roadworks as in a race, only without one. */
  V.road = () =>
    V.plan?.T === T && V.plan.id === T.def.id
      ? V.plan
      : (V.plan = {
          T,
          id: T.def.id,
          seed: "fly" + T.def.id,
          cars: [],
          ...(({ list, works }) => ({ traffic: list, works }))(planTraffic(T, 20)),
          ...dealScenes(T, 20),
          leader: { spec: CARS[0], v: 0 },
        });
  V.stop = () => {
    V.on = false;
    touch.clear();
  };
  return V;
}
