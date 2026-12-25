// What makes a painted body a car: what each spot of it is made of and how high it lies, which part it belongs to, the cabin behind
// the glass, wheels with depth, mirrors, and what comes to light when a part is gone. All of it is worked out from the paintings and
// the measured curves of a car (carkit.js), so that the car specs stay what they are.
import { MB, rgb } from "./mesh.js";

/** Parts that can come off. The number is what stands in the picture of parts. */
export const PART = { doorF: 1, doorR: 2, bumperF: 3, bumperR: 4, bonnet: 5 };
const STEP = 40; // a part's number × this = its grey in the picture

// ---------- which part of the body a spot belongs to ----------
// In centimetres behind the nose and over the ground: the joints before, between and behind the doors (from the top down), the sill,
// where the bumpers end above, and how far the bonnet goes.
const DOORS = {
  mazda2: { a: [[141, 100], [134, 92], [132, 70], [134, 34], [137, 24]], b: [[249, 140], [249, 100], [240, 86], [237, 60], [235, 38], [237, 26]], c: [[338, 118], [338, 110], [336, 92], [327, 73], [312, 62], [302, 50], [293, 33], [282, 28]], front: 56, rear: 60, bonnet: 102 }, // prettier-ignore
  p2008: { a: [[146, 110], [134, 106], [132, 90], [132, 60], [136, 37]], b: [[245, 150], [239, 111], [234, 98], [232, 70], [233, 38]], c: [[344, 134], [340, 124], [336, 110], [324, 88], [310, 62], [306, 41]], front: 60, rear: 62, bonnet: 98 }, // prettier-ignore
  megane: { a: [[148, 97], [142, 92], [138, 73], [139, 46], [143, 27]], b: [[250, 145], [244, 96], [241, 61], [242, 27]], c: [[356, 115], [355, 102], [349, 85], [337, 69], [321, 40], [306, 28]], front: 55, rear: 60, bonnet: 105 }, // prettier-ignore
  focus: { a: [[146, 101], [140, 100], [134, 92], [131, 70], [133, 34], [140, 25]], b: [[251, 144], [251, 101], [248, 88], [246, 60], [248, 25]], c: [[347, 138], [347, 108], [341, 94], [325, 70], [312, 45], [302, 25]], front: 56, rear: 62, bonnet: 99 }, // prettier-ignore
  arkana: { a: [[146, 112], [139, 109], [132, 90], [131, 60], [134, 43]], b: [[248, 151], [248, 111], [246, 90], [247, 43]], c: [[346, 137], [345, 118], [343, 95], [330, 72], [318, 52], [302, 43]], front: 62, rear: 64, bonnet: 100 }, // prettier-ignore
  combo: { a: [[140, 138], [138, 136], [138, 100], [140, 60], [142, 28]], b: [[256, 178], [256, 100], [252, 60], [245, 28]], c: [[348, 178], [349, 110], [345, 72], [332, 42], [318, 30]], front: 58, rear: 44, bonnet: 80 }, // prettier-ignore
  tiggo8: { a: [[152, 121], [146, 118], [139, 106], [137, 80], [141, 43]], b: [[252, 162], [252, 122], [247, 106], [245, 70], [245, 43]], c: [[354, 159], [354, 131], [350, 108], [338, 88], [322, 62], [318, 43]], front: 60, rear: 66, bonnet: 102 }, // prettier-ignore
  susita: { a: [[118, 118], [106, 92], [104, 60], [104, 40], [106, 26]], b: [[188, 146], [188, 94], [188, 60], [188, 40], [188, 25]], c: [[326, 136], [332, 95], [334, 70], [312, 48], [300, 27]], front: 46, rear: 48, bonnet: 98 }, // prettier-ignore
};
export const doorsOf = (spec) => DOORS[spec.id];
/** Centimetres of the side view → the pixels a spec is painted in. */
const sidePixels = (spec) => {
  const V = spec.views.side;
  return ([x, y]) => [V.x0 + (x / 100) * V.k, V.up ? y : V.ground - (y / 100) * V.k];
};

/** The painter's ctx, but every colour goes through `turn` first (a gradient is glass). Everything drawn is remembered in `seen`. */
function recolour(g, turn, seen) {
  let path = [];
  return new Proxy(g, {
    get(o, k) {
      if (k === "createLinearGradient") return () => ({ glass: true, addColorStop() {} });
      const f = o[k];
      if (typeof f !== "function") return f;
      return (...a) => {
        if (k === "beginPath") path = [];
        if (k === "lineTo" || k === "moveTo") path.push(a);
        if (k === "quadraticCurveTo") path.push(a.slice(0, 2), a.slice(2));
        if (k === "fill" && o.isGlass) seen?.(path);
        return f.apply(o, a);
      };
    },
    set(o, k, v) {
      if (k === "fillStyle") o.isGlass = !!v?.glass;
      o[k] = k === "fillStyle" || k === "strokeStyle" ? turn(v, k === "strokeStyle") : v;
      return true;
    },
  });
}
const NONE = "rgba(0,0,0,0)";
const parse = (c) => {
  if (c?.glass) return { glass: true };
  if (c[0] === "#") {
    const h = c.length === 4 ? [...c.slice(1)].map((q) => q + q).join("") : c.slice(1);
    const [r, g, b] = rgb(parseInt(h, 16));
    return { r, g, b, a: 1, lum: r * 0.3 + g * 0.59 + b * 0.11 };
  }
  const [r, g, b, a = 1] = c.match(/[\d.]+/g).map(Number);
  return { r: r / 255, g: g / 255, b: b / 255, a, lum: (r + g + b) / 765 };
};
/** Red = glass; green = how it shines: 0 rubber and rough plastic, 0.5 lacquer, 0.75 a lamp behind its lens, 1 chrome. */
const substance = (style) => {
  const c = parse(style);
  if (c.glass) return "rgb(255,128,0)";
  if (c.a < 0.8) return NONE;
  const red = c.r > 0.25 && c.r > c.g * 2.2;
  const blue = c.b - c.r > 0.055;
  const shine = red || (blue && c.lum < 0.32 && c.lum > 0.15) || (blue && c.lum > 0.8) ? 0.75 : c.lum > 0.62 ? 1 : c.lum > 0.25 ? 0.3 : 0; // prettier-ignore
  return `rgb(0,${Math.round(shine * 255)},0)`;
};
/** How high a spot lies: grey 128 is the sheet metal itself. Joints are deep, glass and lamps lie a little behind it. */
const relief = (style, stroke) => {
  const c = parse(style);
  const grey = (v, a = 1) => `rgba(${v},${v},${v},${a})`;
  if (c.glass) return grey(84);
  if (c.a < 0.95) {
    if (c.a > 0.5 && c.r < 0.1) return grey(10); // a joint between two panels
    return c.lum < 0.3 ? grey(70, Math.min(1, c.a * 2.4)) : grey(196, Math.min(1, c.a * 1.6));
  }
  if (c.r > 0.25 && c.r > c.g * 2.2) return grey(104);
  if (stroke) return grey(c.lum > 0.25 ? 168 : 72);
  return c.lum > 0.62 ? grey(170) : c.lum < 0.2 ? grey(100) : grey(112);
};

/**
 * Three pictures beside the painted one, laid out like it: what it is made of (red glass, green shine, blue height), and parts.
 * paint = paintCar of carkit.js, which draws all views through the ctx it is given.
 */
export function describeCar(spec, paint, BOX, SZ) {
  const mats = paint(spec, (g) => recolour(g, substance), "rgb(0,128,0)");
  const glass = [];
  const high = paint(
    spec,
    (g, view) => recolour(g, relief, view === "side" ? (p) => glass.push(...p) : null),
    "rgb(128,128,128)",
  );
  const g = mats.getContext("2d", { willReadFrequently: true });
  // softened by shrinking and stretching: older phones know no blur
  const small = document.createElement("canvas");
  small.width = small.height = SZ * 0.6;
  const s = small.getContext("2d");
  s.drawImage(high, 0, 0, small.width, small.height);
  const h = high.getContext("2d", { willReadFrequently: true });
  h.drawImage(small, 0, 0, SZ, SZ);
  const A = g.getImageData(0, 0, SZ, SZ);
  const B = h.getImageData(0, 0, SZ, SZ).data;
  for (let i = 0; i < A.data.length; i += 4) {
    A.data[i + 2] = B[i];
    A.data[i + 3] = 255;
  }
  // the holes between the spokes of a wheel are what is dark in its picture
  const [wx, wy, ww, wh] = BOX.wheel;
  const face = paint(spec, null, null).getContext("2d", { willReadFrequently: true }).getImageData(wx, wy, ww, wh).data;
  for (let y = 0; y < wh; y++)
    for (let x = 0; x < ww; x++) {
      const o = ((wy + y) * SZ + wx + x) * 4;
      const r = Math.hypot((x / ww) * 2 - 1, (y / wh) * 2 - 1);
      const k = (y * ww + x) * 4;
      const lum = (face[k] + face[k + 1] + face[k + 2]) / 765;
      const hole = r > 0.17 && r < 0.735 && lum < 0.17;
      A.data[o] = hole ? 255 : 0;
      A.data[o + 1] = r > 0.785 ? 0 : lum > 0.5 ? 128 : 60;
      A.data[o + 2] = 128;
    }
  // the corners round the wheel's picture: bare metal, red, rubber, mirror
  for (const [cx, cy, shine] of [
    [0, 0, 90],
    [1, 0, 60],
    [0, 1, 0],
    [1, 1, 255],
  ])
    for (let y = 0; y < 12; y++)
      for (let x = 0; x < 12; x++) {
        const o = ((wy + (cy ? wh - 1 - y : y)) * SZ + wx + (cx ? ww - 1 - x : x)) * 4;
        A.data[o + 1] = shine;
      }
  g.putImageData(A, 0, 0);
  return { mats, matter: A.data, parts: paintParts(spec, glass, paint, BOX, SZ) };
}

/** Painted after the drawing of a car: colours for things that have no picture of their own (see `swatch`). */
export function paintSwatches(g, [x, y, w, h]) {
  for (const [cx, cy, c] of [
    [0, 0, "#8b8f94"],
    [1, 0, "#a5151d"],
    [0, 1, "#141517"],
    [1, 1, "#c9d3da"],
  ]) {
    g.fillStyle = c;
    g.fillRect(x + cx * (w - 12), y + cy * (h - 12), 12, 12);
  }
}
/** Where in the picture that colour lies: metal, red, rubber, mirror. */
export const swatch = (BOX, SZ) => {
  const [x, y, w, h] = BOX.wheel;
  const at = (a, b) => [(x + a) / SZ, (y + b) / SZ];
  return { metal: at(5, 5), red: at(w - 5, 5), rubber: at(5, h - 5), mirror: at(w - 5, h - 5), lacquer: [0.5775, 0.7] };
};

function paintParts(spec, glass, paint, BOX, SZ) {
  const D = DOORS[spec.id];
  const V = spec.views;
  const px = sidePixels(spec);
  const [K, up] = [V.side.k, V.side.up];
  const arch = spec.arch.r * 100 + 1;
  const [ax0, ax1] = spec.axles.map((x) => ((x - V.side.x0) / K) * 100);
  const length = (V.side.w / K) * 100;
  const grey = (id) => `rgb(${id * STEP},0,0)`;
  // the upper edge of the doors runs a little over the windows
  const edge = glass.map(([x, y]) => [((x - V.side.x0) / K) * 100, up ? y : ((V.side.ground - y) / K) * 100]);
  const topAt = (x) => {
    let best = 0;
    for (let i = 0; i < edge.length; i++) {
      const [a, b] = [edge[i], edge[(i + 1) % edge.length]];
      if (Math.min(a[0], b[0]) > x || Math.max(a[0], b[0]) < x || a[0] === b[0] || Math.abs(a[0] - b[0]) > 90) continue;
      best = Math.max(best, a[1] + ((b[1] - a[1]) * (x - a[0])) / (b[0] - a[0]));
    }
    return best ? best + 3 : 0;
  };
  const over = (x0, x1) => {
    const L = [];
    for (let i = 0; i <= 14; i++) {
      const x = x0 + ((x1 - x0) * i) / 14;
      const y = topAt(x);
      if (y) L.push([x, y]);
    }
    return L;
  };
  const shape = (g, P, id) => {
    g.fillStyle = grey(id);
    g.beginPath();
    P.forEach((p, i) => g[i ? "lineTo" : "moveTo"](...px(p)));
    g.fill();
  };
  const draw = {
    side(g) {
      const flat = ([x, y]) => [x, y];
      shape(g, [...D.a, ...D.b.slice().reverse(), ...over(D.b[0][0], D.a[0][0])].map(flat), PART.doorF);
      shape(g, [...D.b, ...D.c.slice().reverse(), ...over(D.c[0][0], D.b[0][0])].map(flat), PART.doorR);
      shape(g, [[-5, 0], [ax0 - arch * 0.8, 0], [ax0 - arch, 30], [ax0 - arch * 0.98, D.front], [-5, D.front]], PART.bumperF); // prettier-ignore
      shape(g, [[length + 5, 0], [ax1 + arch * 0.8, 0], [ax1 + arch, 30], [ax1 + arch * 0.98, D.rear], [length + 5, D.rear]], PART.bumperR); // prettier-ignore
    },
    top(g) {
      g.fillStyle = grey(PART.bonnet);
      const [a, b] = [px([13, 0])[0], px([D.bonnet, 0])[0]];
      g.fillRect(a, 0, b - a, spec.halfW * V.side.k * 0.8);
    },
    front(g) {
      const F = V.front;
      g.fillStyle = grey(PART.bumperF);
      const y = F.up ? 0 : F.ground - (D.front / 100) * F.k;
      g.fillRect(F.cx - 9999, y, 19998, (D.front / 100) * F.k + 5);
    },
    rear(g) {
      const F = V.rear;
      g.fillStyle = grey(PART.bumperR);
      const y = F.up ? 0 : F.ground - (D.rear / 100) * F.k;
      g.fillRect(F.cx - 9999, y, 19998, (D.rear / 100) * F.k + 5);
    },
    wheel() {},
  };
  const c = paint({ ...spec, paint: draw }, null, "#000");
  // every pixel belongs to exactly one part: no soft edges
  const g = c.getContext("2d", { willReadFrequently: true });
  const I = g.getImageData(0, 0, SZ, SZ);
  const d = I.data;
  for (let i = 0; i < d.length; i += 4) {
    // where two parts meet, the canvas mixes their numbers into a third one: such a pixel takes the number beside it
    const mixed = d[i] % STEP !== 0 || (d[i] && d[i] !== d[i + 4] && d[i] !== d[i - 4]);
    if (mixed) d[i] = i ? d[i - 4] : 0;
    d[i + 3] = 255;
  }
  g.putImageData(I, 0, 0);
  c.data = I.data;
  return c;
}

// ---------- solid things ----------
const quadStrip = (mb, A, B, col, nA, nB, uA, uB) => {
  for (let i = 0; i < A.length - 1; i++) {
    const v = [
      { p: A[i], n: nA[i], c: col, u: uA?.[i] },
      { p: A[i + 1], n: nA[i + 1], c: col, u: uA?.[i + 1] },
      { p: B[i + 1], n: nB[i + 1], c: col, u: uB?.[i + 1] },
      { p: B[i], n: nB[i], c: col, u: uB?.[i] },
    ];
    for (const k of [0, 1, 2, 0, 2, 3]) mb.v.push(v[k]);
  }
};
/** A pillow: a box with round edges. e = how square it is (1 = a ball, small = a box). */
function pillow(mb, [x, y, z], [a, b, c], col, e = 0.45, u, lean = 0, n = 12, m = 8) {
  const pw = (v) => Math.sign(v) * Math.abs(v) ** e;
  const at = (i, j) => {
    const [t, f] = [(i / n) * 6.28319, (j / m - 0.5) * 3.14159];
    const [cx, cy, cz] = [pw(Math.cos(f)) * pw(Math.cos(t)), pw(Math.sin(f)), pw(Math.cos(f)) * pw(Math.sin(t))];
    const q = 2 / e - 1;
    const N = [Math.sign(cx) * Math.abs(cx) ** q / a, Math.sign(cy) * Math.abs(cy) ** q / b, Math.sign(cz) * Math.abs(cz) ** q / c]; // prettier-ignore
    const l = Math.hypot(...N) || 1;
    return { p: [x + cx * a, y + cy * b, z + cz * c + lean * cy * b], n: N.map((v) => v / l), c: col, u };
  };
  for (let i = 0; i < n; i++)
    for (let j = 0; j < m; j++) {
      const [p, q, r, s] = [at(i, j), at(i, j + 1), at(i + 1, j + 1), at(i + 1, j)];
      mb.v.push(p, q, r, p, r, s);
    }
}

/** What one sees through the windows: seats, dashboard, wheel, somebody who drives. */
export function buildCabin(spec, zOf, F) {
  const mb = new MB();
  const V = spec.views.side;
  const D = DOORS[spec.id];
  const X = (cm) => V.x0 + (cm / 100) * V.k; // the position the curves are asked for
  const z = (cm) => zOf(X(cm));
  const W = spec.halfW;
  const cloth = rgb(0x2c3037);
  const dark = rgb(0x17191d);
  const belt = D.b[1][1] / 100;
  const floor = F.bottom(X(200)) + 0.06;
  const b = D.b[2][0];
  const tail = Math.min(D.c[0][0] + 45, (V.w / V.k) * 100 - 30);
  mb.box(0, floor - 0.04, (z(105) + z(tail)) / 2, W * 0.86, 0.04, (z(105) - z(tail)) / 2, dark);
  mb.box(0, floor, z(112), W * 0.84, belt - floor - 0.12, 0.1, dark); // the wall before the pedals
  mb.box(0, belt - 0.24, z(126), W * 0.84, 0.13, 0.17, dark);
  // dashboard, with two bright dials
  pillow(mb, [0, belt - 0.1, z(143)], [W * 0.8, 0.12, 0.2], dark, 0.5);
  mb.box(0, floor, z(170), 0.1, 0.32, 0.38, dark);
  pillow(mb, [0.02, belt + 0.02, z(148)], [0.13, 0.07, 0.015], rgb(0x31506e), 0.3);
  const seat = (x, at, wide, high) => {
    const s = floor + 0.24;
    pillow(mb, [x, s, z(at)], [wide, 0.09, 0.25], cloth, 0.5);
    pillow(mb, [x, s + 0.36, z(at + 27)], [wide * 0.94, 0.34, 0.075], cloth, 0.5, null, -0.22);
    for (const e of wide > 0.4 ? [-1, 0, 1] : [0])
      pillow(mb, [x + e * wide * 0.62, high, z(at + 36)], [0.13, 0.085, 0.05], cloth, 0.55);
  };
  const roof = (cm) => F.top(X(cm));
  const side = W * 0.4;
  const head = Math.min(floor + 0.93, roof(b - 5) - 0.17);
  for (const e of [-1, 1]) seat(e * side, b - 32, 0.25, head - 0.02);
  seat(0, D.c[1][0] - 38, W * 0.74, Math.min(head - 0.04, roof(D.c[1][0]) - 0.2));
  if (spec.id === "tiggo8") seat(0, D.c[1][0] + 42, W * 0.68, Math.min(head, roof(D.c[1][0] + 60) - 0.2));
  // empty child seats on the back seat of some of the cars: [side, colour of the padding, a baby shell that looks backwards]
  const KIDS = { p2008: [[-1, 0xd8504a]], focus: [[-1, 0x4a90c8], [1, 0x7bb661, true]], combo: [[-1, 0xe0a030], [1, 0x9a6cc0]], tiggo8: [[1, 0x3fa7a0]], megane: [[-1, 0xc86a98]] }; // prettier-ignore
  for (const [e, paint, baby] of KIDS[spec.id] || []) {
    const [x, s, at] = [e * W * 0.44, floor + 0.33, D.c[1][0] - 34];
    const [shell, pad] = [rgb(0x3a3d43), rgb(paint)];
    const way = baby ? -1 : 1; // 1: it looks forwards
    const back = z(at) - way * 0.13;
    pillow(mb, [x, s + 0.05, z(at)], [0.19, 0.07, 0.2], shell, 0.5);
    pillow(mb, [x, s + 0.12, z(at) + way * 0.02], [0.13, 0.035, 0.16], pad, 0.6);
    pillow(mb, [x, s + 0.34, back], [0.19, 0.27, 0.055], shell, 0.5, null, way * -0.22);
    pillow(mb, [x, s + 0.32, back + way * 0.045], [0.125, 0.22, 0.03], pad, 0.6, null, way * -0.22);
    for (const w of [-1, 1]) {
      pillow(mb, [x + w * 0.165, s + 0.46, back + way * 0.05], [0.028, 0.11, 0.1], shell, 0.6, null, way * -0.22);
      pillow(mb, [x + w * 0.175, s + 0.17, z(at)], [0.022, 0.05, 0.14], shell, 0.6);
      mb.box(x + w * 0.045, s + 0.16, back + way * 0.085, 0.014, 0.28, 0.006, dark, 0.014, 0.006, way * -0.06);
    }
    mb.box(x, s + 0.17, back + way * 0.1, 0.024, 0.035, 0.01, rgb(0xc8302c)); // the buckle
    if (baby)
      for (const w of [-1, 1]) pillow(mb, [x + w * 0.185, s + 0.36, z(at) + 0.02], [0.012, 0.03, 0.17], shell, 0.7);
  }
  // the driver, on the left
  const [dx, dz] = [side, z(b - 14)];
  const shirt = rgb({ mazda2: 0x3d6fb4, p2008: 0x4a9a55, megane: 0xc9a02c, focus: 0xb5423a, arkana: 0x7c55a8, combo: 0xd87b2d, tiggo8: 0x2f9c98, susita: 0xe8e2d0 }[spec.id]); // prettier-ignore
  const skin = rgb(0xc98f68);
  pillow(mb, [dx, head - 0.42, dz], [0.2, 0.27, 0.12], shirt, 0.65, null, -0.2);
  pillow(mb, [dx, head - 0.14, dz], [0.05, 0.07, 0.05], skin, 0.8);
  pillow(mb, [dx, head, dz + 0.01], [0.078, 0.112, 0.092], skin, 0.9);
  pillow(mb, [dx, head + 0.05, dz - 0.012], [0.09, 0.078, 0.1], rgb(0x33261d), 0.9);
  const wheel = [dx, belt - 0.02, z(158)];
  for (const e of [-1, 1]) {
    // arms to the wheel
    const [a, c] = [
      [dx + e * 0.19, head - 0.32, dz],
      [dx + e * 0.15, wheel[1] + 0.05, wheel[2] - 0.02],
    ];
    for (let i = 0; i <= 9; i++) {
      const t = i / 9;
      const s = Math.sin(t * 3.14) * 0.09;
      pillow(mb, [a[0] + (c[0] - a[0]) * t + e * s * 0.5, a[1] + (c[1] - a[1]) * t - s, a[2] + (c[2] - a[2]) * t], [0.045, 0.05, 0.06], i < 5 ? shirt : skin, 0.9, null, 0, 6, 4); // prettier-ignore
    }
  }
  const ring = (r) => {
    const L = [];
    for (let i = 0; i <= 18; i++) {
      const a = (i / 18) * 6.28319;
      const y = Math.sin(a) * r;
      L.push([wheel[0] + Math.cos(a) * r, wheel[1] + y * 0.93, wheel[2] + y * 0.36]);
    }
    return L;
  };
  const n = Array(19).fill([0, 0.36, -0.93]);
  quadStrip(mb, ring(0.19), ring(0.155), rgb(0x0f1012), n, n);
  quadStrip(mb, ring(0.155), ring(0.19), rgb(0x0f1012), n, n);
  return mb;
}

/** A wheel: round tyre, two layers of the painted face with holes between the spokes, and a brake disc behind them. */
export function buildWheel(spec, BOX, SZ) {
  const mb = new MB();
  const w = spec.wheel;
  const seg = 28;
  const W = [1, 1, 1];
  const S = swatch(BOX, SZ);
  const face = (a, r) => [
    (BOX.wheel[0] + (Math.cos(a) * r * 0.5 + 0.5) * BOX.wheel[2]) / SZ,
    (BOX.wheel[1] + (Math.sin(a) * r * 0.5 + 0.5) * BOX.wheel[3]) / SZ,
  ];
  const ring = (x, r) =>
    Array.from({ length: seg + 1 }, (_, i) => {
      const a = (i / seg) * 6.28319;
      return [x, Math.sin(a) * w.r * r, Math.cos(a) * w.r * r];
    });
  const lean = (x, r) => {
    const l = Math.hypot(x, r) || 1;
    return Array.from({ length: seg + 1 }, (_, i) => {
      const a = (i / seg) * 6.28319;
      return [x / l, (Math.sin(a) * r) / l, (Math.cos(a) * r) / l];
    });
  };
  const uv = (r) => Array.from({ length: seg + 1 }, (_, i) => face((i / seg) * 6.28319, r));
  const one = (u) => Array(seg + 1).fill(u);
  const h = w.w / 2;
  for (const s of [-1, 1]) {
    const strip = (x0, r0, n0, u0, x1, r1, n1, u1) =>
      s < 0
        ? quadStrip(mb, ring(s * x0, r0), ring(s * x1, r1), W, lean(s * n0[0], n0[1]), lean(s * n1[0], n1[1]), u0, u1)
        : quadStrip(mb, ring(s * x1, r1), ring(s * x0, r0), W, lean(s * n1[0], n1[1]), lean(s * n0[0], n0[1]), u1, u0);
    const T = one(S.rubber);
    // the tyre, from the rim out over the shoulder to the tread
    const P = [
      [h * 0.86, 0.765, [1, -0.6]],
      [h * 0.99, 0.82, [1, -0.1]],
      [h, 0.9, [1, 0.25]],
      [h * 0.93, 0.965, [0.75, 0.75]],
      [h * 0.76, 1, [0.12, 1]],
      [0, 1.005, [0, 1]],
    ];
    for (let i = 0; i < P.length - 1; i++) strip(P[i][0], P[i][1], P[i][2], i < 1 ? T : T, P[i + 1][0], P[i + 1][1], P[i + 1][2], T); // prettier-ignore
    // the rim's edge, then the face, a little behind it, twice
    strip(h * 0.8, 0.725, [1, -0.2], uv(0.75), h * 0.88, 0.775, [1, 0.2], uv(0.76));
    for (const [x, tone] of [
      [h * 0.78, 1],
      [h * 0.66, 0.6],
      [h * 0.54, 0.35],
    ]) {
      const n = [1, 0];
      const R = [0, 0.16, 0.45, 0.74];
      for (let i = 0; i < 3; i++) {
        const k = mb.v.length;
        const dish = (r) => x - 0.028 * (1 - r) * (r < 0.17 ? 0.4 : 1);
        strip(dish(R[i]), R[i], n, uv(R[i]), dish(R[i + 1]), R[i + 1], n, uv(R[i + 1]));
        for (let q = k; q < mb.v.length; q++) mb.v[q].c = [tone, tone, tone];
      }
    }
    // the barrel and the disc
    strip(h * 0.2, 0.72, [0.2, -1], T, h * 0.8, 0.74, [0.2, -1], T);
    strip(h * 0.2, 0, [1, 0], T, h * 0.2, 0.72, [1, 0], T);
    strip(h * 0.3, 0.12, [1, 0], one(S.metal), h * 0.3, 0.55, [1, 0], one(S.metal));
    strip(h * 0.2, 0.55, [0, 1], one(S.metal), h * 0.3, 0.55, [0.3, 1], one(S.metal));
  }
  return mb;
}

/** One outside mirror, for the left side (positive x), with its place on the door as the origin. */
export function buildMirror(spec, BOX, SZ) {
  const mb = new MB();
  const S = swatch(BOX, SZ);
  const W = [1, 1, 1];
  const shell = spec.mirrorColor ? S.rubber : S.lacquer;
  pillow(mb, [0.11, 0.02, 0.01], [0.125, 0.08, 0.065], W, 0.62, shell, 0.12, 14, 10);
  pillow(mb, [0.11, -0.045, 0.012], [0.115, 0.03, 0.06], W, 0.6, S.rubber);
  pillow(mb, [0, -0.06, 0.02], [0.05, 0.022, 0.035], W, 0.5, S.rubber);
  pillow(mb, [0.115, 0.02, -0.052], [0.1, 0.06, 0.008], W, 0.4, S.mirror);
  return mb;
}

/** Everything dark round the wheels and under the car: linings of the arches, so that one never looks through the car. */
export function buildArches(spec, zOf, under) {
  const k = rgb(0x0e0f11);
  const { r, y } = spec.arch;
  const [out, inn] = [spec.halfW * 0.955, spec.track / 2 - spec.wheel.w / 2 - 0.05];
  for (const a of spec.axles)
    for (const s of [-1, 1]) {
      const z = zOf(a);
      const L = [];
      const N = [];
      for (let i = -2; i <= 14; i++) {
        const t = (Math.max(0, Math.min(12, i)) / 12) * Math.PI;
        L.push([Math.cos(t) * (r + 0.012), i < 0 || i > 12 ? 0.25 : y + Math.sin(t) * (r + 0.012)]);
        N.push([0, -Math.sin(t), -Math.cos(t)]);
      }
      const at = (x) => L.map(([dz, h]) => [s * x, h, z + dz]);
      quadStrip(under, at(s > 0 ? out : inn), at(s > 0 ? inn : out), k, N, N);
      const wall = L.map(([dz, h]) => [s * inn, h, z + dz]);
      for (let i = 0; i < wall.length - 1; i++) under.tri(wall[i], wall[i + 1], [s * inn, 0.16, z], k, null, [s, 0, 0]);
    }
}

/** What a missing bumper or bonnet lets one see: cross beams, radiator, engine. */
export function buildBones(spec, zOf, F) {
  const mb = new MB();
  const V = spec.views.side;
  const D = DOORS[spec.id];
  const z = (cm) => zOf(V.x0 + (cm / 100) * V.k);
  const top = (cm) => F.top(V.x0 + (cm / 100) * V.k);
  const W = spec.halfW;
  const L = (V.w / V.k) * 100;
  const [steel, dark, black] = [rgb(0x8d9297), rgb(0x24272b), rgb(0x121315)];
  mb.box(0, 0.4, z(32), W * 0.6, 0.11, 0.04, steel);
  mb.box(0, 0.24, z(44), W * 0.56, D.front / 100 - 0.22, 0.05, dark);
  for (let i = 0; i < 6; i++) mb.box(0, 0.26 + i * 0.045, z(38.5), W * 0.5, 0.012, 0.01, steel);
  for (const e of [-1, 1]) {
    mb.box(e * W * 0.52, 0.3, z(50), 0.06, 0.2, 0.14, black);
    mb.box(e * W * 0.52, 0.38, z(L - 34), 0.07, 0.12, 0.12, black);
  }
  mb.box(0, 0.38, z(L - 25), W * 0.6, 0.12, 0.04, steel);
  mb.box(0, 0.26, z(L - 40), W * 0.66, D.rear / 100 - 0.24, 0.06, dark);
  mb.cyl(-W * 0.4, 0.27, z(L - 22), 0.055, 0.5, steel, "x", 0.055, 10); // the silencer
  // under the bonnet
  const e = z((spec.axles[0] - V.x0) / V.k * 100 - 8); // prettier-ignore
  const y = top(60) - 0.2;
  mb.box(0, 0.3, z(76), W * 0.6, y - 0.33, 0.24, black);
  mb.box(-0.05, y - 0.08, e, 0.32, 0.1, 0.2, dark, 0.28, 0.17);
  mb.box(-0.05, y + 0.02, e, 0.22, 0.03, 0.11, rgb(0x5a6067));
  mb.box(0.5, y - 0.1, z(58), 0.11, 0.13, 0.09, rgb(0x2f3f66));
  mb.cyl(-0.5, y - 0.02, z(52), 0.07, 0.12, rgb(0xd8dde0), "y", 0.07, 10);
  mb.cyl(-0.5, y + 0.05, z(52), 0.03, 0.03, rgb(0xd0a020), "y", 0.03, 8);
  mb.cyl(0.2, y - 0.02, z(38), 0.035, 0.7, rgb(0x33363a), "x", 0.035, 8);
  return mb;
}
