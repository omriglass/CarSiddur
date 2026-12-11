// The parking-lot diorama in plasticine: an isometric slab with clay cars, a guard booth and trees, drawn at
// 12 frames a second with a tiny "boil" (every shape shivers a little, like stop-motion clay). Tilt-shift blur is
// CSS on the container.

export const CAR_COLORS = {
  "ברונו": "#d9653b", "חושי": "#2f9c95", "טוסיה": "#e8b23a", "מישל": "#9b7bc7",
  "מריסה": "#e77a8f", "סילביה": "#5b9bd5", "ריטה": "#7cc49a", "שרק": "#8a9a3c",
};
const FALLBACK = ["#d9653b", "#2f9c95", "#e8b23a", "#9b7bc7", "#e77a8f", "#5b9bd5", "#7cc49a", "#8a9a3c"];
export const carColor = (name, i = 0) => CAR_COLORS[name] ?? FALLBACK[i % FALLBACK.length];
const PEOPLE = ["#c0507a", "#3f7cc2", "#d08a1f", "#4b9a6a", "#8a5cc7", "#c4553a", "#2f8f9c", "#7a6a3a"];
export const personColor = (i) => PEOPLE[i % PEOPLE.length];

const shade = (hex, f) => {
  const n = parseInt(hex.slice(1), 16);
  const c = [n >> 16, (n >> 8) & 255, n & 255].map((v) => Math.max(0, Math.min(255, Math.round(f > 0 ? v + (255 - v) * f : v * (1 + f)))));
  return `rgb(${c[0]},${c[1]},${c[2]})`;
};

export function createDiorama(canvas) {
  const ctx = canvas.getContext("2d");
  let W = 0, H = 0, dpr = 1, scale = 30, ox = 0, oy = 0;
  let cars = [], people = [], selected = null, marked = new Set(), boil = 0, departing = null;
  const hit = [];
  // a fingerprint-y clay texture, tiled
  const tex = document.createElement("canvas"); tex.width = tex.height = 96;
  { const t = tex.getContext("2d"); const img = t.createImageData(96, 96); for (let i = 0; i < img.data.length; i += 4) { const v = Math.random() * 40; img.data[i] = img.data[i + 1] = img.data[i + 2] = 128 + v - 20; img.data[i + 3] = 22; } t.putImageData(img, 0, 0);
    t.strokeStyle = "rgba(0,0,0,.05)"; for (let k = 0; k < 14; k++) { t.beginPath(); t.arc(Math.random() * 96, Math.random() * 96, 6 + Math.random() * 18, 0, Math.PI * (0.6 + Math.random())); t.stroke(); } }
  const pattern = ctx.createPattern(tex, "repeat");

  function resize() {
    dpr = Math.min(2, devicePixelRatio || 1);
    W = canvas.clientWidth; H = canvas.clientHeight;
    canvas.width = Math.round(W * dpr); canvas.height = Math.round(H * dpr);
  }
  const iso = (x, y, z = 0) => [ox + (x - y) * 0.866 * scale, oy + (x + y) * 0.5 * scale - z * scale];
  const j = () => (Math.sin(boil * 12.9898 + j.k++ * 78.233) * 43758.5453 % 1) * 0.6; j.k = 0;
  const poly = (pts, fill, stroke = null, lw = 0) => {
    ctx.beginPath(); pts.forEach(([x, y], i) => (i ? ctx.lineTo(x + j(), y + j()) : ctx.moveTo(x + j(), y + j()))); ctx.closePath();
    ctx.fillStyle = fill; ctx.fill();
    if (stroke) { ctx.lineJoin = "round"; ctx.lineWidth = lw; ctx.strokeStyle = stroke; ctx.stroke(); }
    ctx.save(); ctx.clip(); ctx.fillStyle = pattern; ctx.fillRect(-9999, -9999, 1e5, 1e5); ctx.restore();
  };
  /** a rounded clay box: top, front-left and front-right faces (round joins fake the soft edges) */
  function box(x, y, z, w, d, h, color, r = 5) {
    const top = [iso(x, y, z + h), iso(x + w, y, z + h), iso(x + w, y + d, z + h), iso(x, y + d, z + h)];
    const left = [iso(x, y + d, z + h), iso(x + w, y + d, z + h), iso(x + w, y + d, z), iso(x, y + d, z)];
    const right = [iso(x + w, y, z + h), iso(x + w, y + d, z + h), iso(x + w, y + d, z), iso(x + w, y, z)];
    poly(left, shade(color, -0.28), shade(color, -0.28), r);
    poly(right, shade(color, -0.12), shade(color, -0.12), r);
    poly(top, shade(color, 0.08), shade(color, 0.08), r);
    return top;
  }
  function blob(x, y, z, rad, color) {
    const [sx, sy] = iso(x, y, z);
    const g = ctx.createRadialGradient(sx - rad * scale * 0.35, sy - rad * scale * 0.4, rad * scale * 0.1, sx, sy, rad * scale * 1.1);
    g.addColorStop(0, shade(color, 0.35)); g.addColorStop(0.6, color); g.addColorStop(1, shade(color, -0.35));
    ctx.beginPath(); ctx.ellipse(sx + j(), sy + j(), rad * scale, rad * scale * 0.92, 0, 0, Math.PI * 2); ctx.fillStyle = g; ctx.fill();
  }
  function shadow(x, y, w, d, alpha = 0.22) {
    const [cx, cy] = iso(x + w / 2, y + d / 2, 0);
    ctx.beginPath(); ctx.ellipse(cx, cy + 2, (w + d) * 0.5 * scale, (w + d) * 0.27 * scale, 0, 0, Math.PI * 2);
    ctx.fillStyle = `rgba(40,25,15,${alpha})`; ctx.fill();
  }
  // a car parked nose-out: its length runs along y (into the spot), width along x
  function car(c, x, y, lift) {
    const col = c.color, z = lift, L = 1.55, Wd = 0.82;
    shadow(x - 0.05, y - 0.05, Wd + 0.1, L + 0.1, lift ? 0.12 : 0.25);
    for (const [wx, wy] of [[0.02, 0.3], [Wd - 0.02, 0.3], [0.02, L - 0.3], [Wd - 0.02, L - 0.3]]) blob(x + wx, y + wy, z + 0.16, 0.15, "#3b3430");
    box(x, y, z + 0.12, Wd, L, 0.3, col, 6);
    box(x + 0.08, y + 0.35, z + 0.42, Wd - 0.16, 0.8, 0.26, col, 5);
    // windscreen (front, +y) and the side window facing the viewer (+x)
    poly([iso(x + 0.1, y + 1.15, z + 0.66), iso(x + Wd - 0.1, y + 1.15, z + 0.66), iso(x + Wd - 0.1, y + 1.17, z + 0.47), iso(x + 0.1, y + 1.17, z + 0.47)], "#cfe6ef", "#cfe6ef", 2);
    poly([iso(x + Wd - 0.07, y + 0.42, z + 0.66), iso(x + Wd - 0.07, y + 1.08, z + 0.66), iso(x + Wd - 0.07, y + 1.08, z + 0.48), iso(x + Wd - 0.07, y + 0.42, z + 0.48)], "#b9d6e2", "#b9d6e2", 2);
    blob(x + 0.18, y + L + 0.01, z + 0.3, 0.06, "#fff6c8"); blob(x + Wd - 0.18, y + L + 0.01, z + 0.3, 0.06, "#fff6c8");
    x += Wd / 2 - 0.8; y += L / 2 - 0.45; // the plaque is centred above the car
    // the name plaque on a little clay flag
    const [px, py] = iso(x + 0.8, y + 0.45, z + 1.25);
    ctx.font = `700 ${Math.round(scale * 0.42)}px system-ui, "Noto Sans Hebrew", Arial, sans-serif`;
    ctx.textAlign = "center"; ctx.textBaseline = "middle"; ctx.direction = "rtl";
    const tw = ctx.measureText(c.name).width + 14;
    ctx.fillStyle = "rgba(40,25,15,.18)"; roundRect(px - tw / 2 + 2, py - scale * 0.32 + 3, tw, scale * 0.64, 8); ctx.fill();
    ctx.fillStyle = c.id === selected ? "#2b2118" : "#fff8ec"; roundRect(px - tw / 2, py - scale * 0.32, tw, scale * 0.64, 8); ctx.fill();
    ctx.fillStyle = c.id === selected ? "#fff8ec" : "#2b2118"; ctx.fillText(c.name, px + j(), py + 1 + j());
    if (marked.has(c.id)) { ctx.fillStyle = "#e8b23a"; ctx.beginPath(); ctx.arc(px + tw / 2, py - scale * 0.3, scale * 0.16, 0, 7); ctx.fill(); }
    // stick
    const [sx0, sy0] = iso(x + 0.8, y + 0.45, z + 0.7);
    ctx.strokeStyle = "#7a5a40"; ctx.lineWidth = 2; ctx.beginPath(); ctx.moveTo(sx0, sy0); ctx.lineTo(px, py + scale * 0.32); ctx.stroke();
    hit.push({ id: c.id, kind: "car", x: px - tw / 2 - 10, y: py - scale * 0.5, w: tw + 20, h: (sy0 - py) + scale * 1.6 });
  }
  // a plasticine person: a rounded body, a head, a name tag
  function person(pp, x, y, lift) {
    const col = pp.color, z = lift;
    shadow(x - 0.25, y - 0.25, 0.5, 0.5, 0.25);
    box(x - 0.17, y - 0.12, z, 0.34, 0.24, 0.55, col, 8);
    blob(x, y, z + 0.78, 0.2, "#f1c9a5");
    const [px, py] = iso(x, y, z + 1.32);
    ctx.font = `700 ${Math.round(scale * 0.38)}px system-ui, "Noto Sans Hebrew", Arial, sans-serif`;
    ctx.textAlign = "center"; ctx.textBaseline = "middle"; ctx.direction = "rtl";
    const tw = ctx.measureText(pp.name).width + 12, th = scale * 0.56;
    const on = pp.id === selected;
    ctx.fillStyle = on ? "#2b2118" : "#fff8ec"; roundRect(px - tw / 2, py - th / 2, tw, th, th / 2); ctx.fill();
    ctx.lineWidth = 2; ctx.strokeStyle = col; ctx.stroke();
    ctx.fillStyle = on ? "#fff8ec" : "#2b2118"; ctx.fillText(pp.name, px + j(), py + 1 + j());
    if (marked.has(pp.id)) { ctx.fillStyle = "#e8b23a"; ctx.beginPath(); ctx.arc(px + tw / 2, py - th / 2, scale * 0.14, 0, 7); ctx.fill(); }
    const [fx, fy] = iso(x, y, z);
    hit.push({ id: pp.id, kind: "person", x: px - tw / 2 - 8, y: py - th, w: tw + 16, h: fy - py + th + 6 });
  }
  function roundRect(x, y, w, h, r) { ctx.beginPath(); ctx.moveTo(x + r, y); ctx.arcTo(x + w, y, x + w, y + h, r); ctx.arcTo(x + w, y + h, x, y + h, r); ctx.arcTo(x, y + h, x, y, r); ctx.arcTo(x, y, x + w, y, r); ctx.closePath(); }

  function draw(t) {
    boil = Math.floor(t * 12); j.k = 0; hit.length = 0;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, W, H);
    // backdrop: a soft paper-sky gradient, like a set wall
    const bg = ctx.createLinearGradient(0, 0, 0, H); bg.addColorStop(0, "#f3dcc0"); bg.addColorStop(1, "#e9c9a6");
    ctx.fillStyle = bg; ctx.fillRect(0, 0, W, H);
    const n = Math.max(3, cars.length);
    const lotW = n * 1.3 + 2.4, lotD = 5.2;
    scale = Math.min(W / ((lotW + lotD) * 0.9), H / ((lotW + lotD) * 0.5 + 2.2));
    ox = W / 2 - (lotW - lotD) * 0.866 * scale / 2; oy = H / 2 - (lotW + lotD) * 0.25 * scale + scale * 0.6;
    // the slab
    box(-0.4, -0.4, -0.6, lotW + 0.8, lotD + 0.8, 0.6, "#a8b59a", 10);
    box(0, 0.2, 0, lotW, 3.0, 0.02, "#8f8d88", 6); // asphalt
    // parking lines
    ctx.strokeStyle = "rgba(255,250,240,.85)"; ctx.lineWidth = Math.max(1.5, scale * 0.06); ctx.lineCap = "round";
    for (let i = 0; i <= n; i++) { const [a1, b1] = iso(1.2 + i * 1.3 - 0.12, 0.3, 0.03), [a2, b2] = iso(1.2 + i * 1.3 - 0.12, 2.3, 0.03); ctx.beginPath(); ctx.moveTo(a1, b1); ctx.lineTo(a2, b2); ctx.stroke(); }
    // guard booth + barrier at the gate (left end)
    shadow(-0.1, 3.5, 1.1, 1.1);
    box(-0.1, 3.5, 0, 1.0, 1.0, 1.0, "#e9e1d0", 6);
    box(-0.2, 3.4, 1.0, 1.2, 1.2, 0.14, "#c4553a", 6);
    const lift0 = departing ? Math.min(1, Math.max(0, (t - departing.t0) / 0.5)) : 0, ang = lift0 * 1.35;
    const [bx1, by1] = iso(1.0, 3.6, 0.55), [bx2, by2] = iso(1.0 + 2.4 * Math.cos(ang), 3.6, 0.55 + 2.4 * Math.sin(ang));
    ctx.strokeStyle = "#f4efe4"; ctx.lineWidth = scale * 0.14; ctx.beginPath(); ctx.moveTo(bx1, by1); ctx.lineTo(bx2, by2); ctx.stroke();
    ctx.strokeStyle = "#c4553a"; ctx.setLineDash([scale * 0.22, scale * 0.22]); ctx.beginPath(); ctx.moveTo(bx1, by1); ctx.lineTo(bx2, by2); ctx.stroke(); ctx.setLineDash([]);
    // trees
    for (const [tx, ty] of [[lotW - 0.2, 3.9], [lotW - 1.4, 4.6], [4.5, 4.8]]) {
      shadow(tx - 0.4, ty - 0.4, 0.8, 0.8);
      box(tx - 0.08, ty - 0.08, 0, 0.16, 0.16, 0.7, "#8a5a3a", 3);
      blob(tx, ty, 1.15, 0.5, "#5f9a55"); blob(tx + 0.25, ty - 0.1, 1.45, 0.33, "#71ad62");
    }
    // cars: parked, or (solved) driving out one after the other — forward into the lane, along it, out the gate
    const pos = cars.map((c, i) => {
      let x = 1.28 + i * 1.3, y = 0.5, lift = c.id === selected ? 0.35 + Math.abs(Math.sin(t * 4)) * 0.12 : 0, gone = false;
      if (departing && departing.has(c.id)) {
        lift = 0;
        const p = (t - departing.t0 - 0.5 - (cars.length - 1 - i) * 0.45) / 1.8;
        const e = (u) => u * u * (3 - 2 * u);
        if (p > 0) {
          const gx = 1.6;
          if (p < 0.3) y = 0.5 + e(p / 0.3) * 2.1;
          else if (p < 0.6) { y = 2.6; x = x + (gx - x) * e((p - 0.3) / 0.3); }
          else { x = gx; y = 2.6 + ((p - 0.6) / 0.4) ** 2 * 9; gone = p > 1; }
        }
      }
      return { c, x, y, lift, gone };
    });
    const items = pos.filter((q) => !q.gone).map((q) => ({ d: q.x + q.y, draw: () => car(q.c, q.x, q.y, q.lift) }));
    // people stand in the lane in front of the cars; when the case is solved they hop
    people.forEach((pp, i) => {
      const x = 1.6 + i * ((n * 1.3 - 0.6) / Math.max(1, people.length - 1 || 1)), y = 3.05;
      let lift = pp.id === selected ? 0.3 + Math.abs(Math.sin(t * 4)) * 0.1 : 0;
      if (departing) lift = Math.abs(Math.sin((t - departing.t0) * 6 + i)) * 0.35 * Math.max(0, 1 - (t - departing.t0) / 4);
      items.push({ d: x + y, draw: () => person(pp, x, y, lift) });
    });
    items.sort((a, b) => a.d - b.d).forEach((it) => it.draw());
  }
  function frame(t) { draw(t / 1000); requestAnimationFrame(frame); }
  resize(); new ResizeObserver(resize).observe(canvas); requestAnimationFrame(frame);
  return {
    setCars(list) { cars = list.map((name, i) => ({ id: name, name, color: carColor(name, i) })); departing = null; },
    setPeople(list) { people = list.map((name, i) => ({ id: name, name, color: personColor(i) })); },
    select(id) { selected = id; },
    mark(ids) { marked = new Set(ids); },
    depart(ids) { departing = new Set(ids); departing.t0 = performance.now() / 1000; },
    carAt(clientX, clientY) { const r = canvas.getBoundingClientRect(); const x = clientX - r.left, y = clientY - r.top; for (let i = hit.length - 1; i >= 0; i--) { const h = hit[i]; if (x >= h.x && x <= h.x + h.w && y >= h.y && y <= h.y + h.h) return h; } return null; },
    resize,
  };
}
