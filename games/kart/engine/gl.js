// Tiny WebGL 2 renderer. Meshes are made in code (mesh.js); ground, trees and sky are public domain photographs (img/CREDITS.md),
// broken up with noise so that nothing repeats visibly. Evening light, a road that mirrors a little of what stands beside it where
// it is damp, then bloom, light shafts and colour grading over the finished picture (shaders.js). No dependencies.
import { MB, rgb, sub, cross, dot, norm } from "./mesh.js";
import {
  VS,
  PRE,
  FS,
  FULL,
  SKY_FS,
  BRIGHT,
  BLUR,
  RAYS,
  GRADE,
  SPRITE_VS,
  SPRITE_FS,
  RAIN_VS,
  RAIN_FS,
} from "./shaders.js";
export { MB, rgb };

/** What a mesh is made of; every one has a shader of its own. */
export const MAT = {
  plain: 0,
  paint: 2,
  road: 3,
  field: 4,
  leaf: 5,
  built: 6,
  shade: 7,
  glow: 8,
  bubble: 9,
  cast: 10,
  land: 11,
  car: 12,
};
export const SUN = norm([0.8, 0.5, 0.47]); // what lights things: a little higher than the sun one sees, so that shadows are not endless
const LOW_SUN = norm([0.8, 0.1, 0.47]); // where the sun of the photograph stands
const SUN_U = 0.613,
  TURN = SUN_U - Math.atan2(SUN[2], SUN[0]) / 6.28318531; // where the sun stands in the sky photograph

/** The photographs; call once, before createRenderer. */
export async function loadPhotos(base = new URL("../img/", import.meta.url)) {
  const names = ["sky", "trees", "asphalt", "grass", "green", "gravel", "soil", "roof", "plaster"];
  return Object.fromEntries(
    await Promise.all(
      names.map(async (n) => {
        const i = new Image();
        i.src = new URL(n + ".webp", base).href;
        await i.decode();
        return [n, i];
      }),
    ),
  );
}

const ATTR = ["aPos", "aNrm", "aOff", "aCol", "aUV"];
function compile(gl, vs, fs) {
  const mk = (t, s) => {
    const sh = gl.createShader(t);
    gl.shaderSource(sh, s);
    gl.compileShader(sh);
    if (!gl.getShaderParameter(sh, gl.COMPILE_STATUS) && !gl.isContextLost()) throw new Error(gl.getShaderInfoLog(sh));
    return sh;
  };
  const p = gl.createProgram();
  gl.attachShader(p, mk(gl.VERTEX_SHADER, vs));
  gl.attachShader(p, mk(gl.FRAGMENT_SHADER, fs));
  ATTR.forEach((n, i) => gl.bindAttribLocation(p, i, n));
  gl.bindAttribLocation(p, 0, "aP");
  gl.linkProgram(p);
  if (!gl.getProgramParameter(p, gl.LINK_STATUS) && !gl.isContextLost()) throw new Error(gl.getProgramInfoLog(p));
  const U = {},
    n = gl.getProgramParameter(p, gl.ACTIVE_UNIFORMS);
  for (let i = 0; i < n; i++) {
    const u = gl.getActiveUniform(p, i).name;
    U[u] = gl.getUniformLocation(p, u);
  }
  return { p, U, frame: -1 };
}
function persp(fovy, asp, n, f) {
  const t = 1 / Math.tan(fovy / 2);
  return new Float32Array([t / asp, 0, 0, 0, 0, t, 0, 0, 0, 0, (f + n) / (n - f), -1, 0, 0, (2 * f * n) / (n - f), 0]);
}
/** A number as 16-bit float bits. */
const F1 = new Float32Array(1);
const I1 = new Uint32Array(F1.buffer);
function halfFloat(x) {
  F1[0] = x;
  const b = I1[0];
  const e = ((b >> 23) & 255) - 112;
  const sign = (b >> 16) & 0x8000;
  if (e <= 0) return sign;
  return e > 30 ? sign | 0x7bff : sign | (e << 10) | ((b >> 13) & 1023);
}
/** Noise that tiles: r and g, b are three different mixes of coarse and fine. */
function noisePicture(S = 256) {
  const c = document.createElement("canvas");
  c.width = c.height = S;
  const g = c.getContext("2d"),
    im = g.createImageData(S, S),
    sm = (t) => t * t * (3 - 2 * t);
  const layer = (n, seed) => {
    const v = new Float32Array(n * n);
    for (let i = 0; i < n * n; i++) {
      const s = Math.sin(i * 91.7 + seed * 47.3) * 43758.5453;
      v[i] = s - Math.floor(s);
    }
    return (x, y) => {
      const u = (x / S) * n,
        w = (y / S) * n,
        i = Math.floor(u),
        j = Math.floor(w),
        a = sm(u - i),
        b = sm(w - j),
        at = (p, q) => v[(q % n) * n + (p % n)];
      return (at(i, j) * (1 - a) + at(i + 1, j) * a) * (1 - b) + (at(i, j + 1) * (1 - a) + at(i + 1, j + 1) * a) * b;
    };
  };
  const mix3 = (list) => {
    const L = list.map(([n, w], i) => [layer(n, n + i * 13), w]),
      sum = list.reduce((a, [, w]) => a + w, 0);
    return (x, y) => L.reduce((a, [f, w]) => a + f(x, y) * w, 0) / sum;
  };
  const ch = [
    mix3([
      [5, 1],
      [11, 0.5],
      [23, 0.28],
      [47, 0.14],
    ]),
    mix3([
      [128, 1],
      [64, 0.5],
    ]),
    mix3([
      [9, 1],
      [21, 0.8],
      [53, 0.6],
      [101, 0.4],
    ]),
  ];
  for (let y = 0; y < S; y++)
    for (let x = 0; x < S; x++) {
      const o = (y * S + x) * 4;
      for (let k = 0; k < 3; k++) im.data[o + k] = Math.max(0, Math.min(255, ((ch[k](x, y) - 0.5) * 1.5 + 0.5) * 255));
      im.data[o + 3] = 255;
    }
  g.putImageData(im, 0, 0);
  return c;
}

/** What lacquer mirrors: the sky photograph, small and soft, over dark ground and a line of trees. */
function envPicture(sky) {
  const c = document.createElement("canvas");
  c.width = 256;
  c.height = 128;
  const g = c.getContext("2d"),
    s = document.createElement("canvas");
  s.width = 256;
  s.height = 64;
  s.getContext("2d").drawImage(sky, 0, 0, 256, 64);
  g.imageSmoothingEnabled = true;
  g.drawImage(s, 0, 0, 256, 65);
  const q = g.createLinearGradient(0, 64, 0, 128);
  q.addColorStop(0, "#55503f");
  q.addColorStop(0.2, "#3c3a36");
  q.addColorStop(1, "#191a1d");
  g.fillStyle = q;
  g.fillRect(0, 64, 256, 64);
  for (let x = 0; x < 256; x++) {
    const h = 2 + 2.6 * Math.abs(Math.sin(x * 0.19) * Math.cos(x * 0.083)) + 1.8 * Math.abs(Math.sin(x * 0.61));
    g.fillStyle = "rgba(34,36,26,.85)";
    g.fillRect(x, 64 - h, 1, h + 2);
  }
  return c;
}

/** photos: from loadPhotos(). post: bloom, light shafts and grading over the finished picture (off in the workbench). */
export function createRenderer(canvas, photos, post = true, frugal = false) {
  const opt = { antialias: !post && !frugal, alpha: false, stencil: true, powerPreference: "high-performance" },
    gl = canvas.getContext("webgl2", opt);
  if (!gl) throw new Error("no webgl 2");
  const progs = {},
    prog = (m) => (progs[m] ||= compile(gl, `#define M ${m}\n` + VS, PRE + `#define M ${m}\n` + FS)),
    sky = compile(gl, FULL, SKY_FS),
    fx = post
      ? {
          bright: compile(gl, FULL, BRIGHT),
          blur: compile(gl, FULL, BLUR),
          rays: compile(gl, FULL, RAYS),
          grade: compile(gl, FULL, GRADE),
        }
      : null;
  for (const m of Object.values(MAT)) prog(m);
  const tri = gl.createBuffer();
  gl.bindBuffer(gl.ARRAY_BUFFER, tri);
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
  /** fx: 3 = everything, 2 = no mirrored scenery, 1 = colour grading only */
  const R = {
    gl,
    canvas,
    width: 1,
    height: 1,
    dpr: 1,
    camPos: [0, 3, 0],
    fwd: [0, 0, 1],
    calls: 0,
    tris: 0,
    time: 0,
    fx: post ? 3 : 1,
    frugal, // for old phones: whoever draws something asks how much of it
    rush: 0,
    cold: 0,
    hole: null,
  };
  // every mesh knows by itself how its corners lie in memory (a vertex array): one word to the graphics card instead of eleven
  let bound = null;
  const leave = () => {
    if (bound) gl.bindVertexArray((bound = null));
  };
  const full = (q, set) => {
    leave();
    gl.useProgram(q.p);
    gl.bindBuffer(gl.ARRAY_BUFFER, tri);
    gl.enableVertexAttribArray(0);
    for (let i = 1; i < 5; i++) gl.disableVertexAttribArray(i);
    gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
    set(q.U);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    leave();
  };

  // the picture is drawn into a smooth-edged buffer first, then copied through the effects
  let T = null;
  const tex2 = (w, h) => {
    const t = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, t);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, w, h, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
    for (const [k, v] of [
      [gl.TEXTURE_MIN_FILTER, gl.LINEAR],
      [gl.TEXTURE_MAG_FILTER, gl.LINEAR],
      [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE],
      [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE],
    ])
      gl.texParameteri(gl.TEXTURE_2D, k, v);
    const f = gl.createFramebuffer();
    gl.bindFramebuffer(gl.FRAMEBUFFER, f);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, t, 0);
    return { t, f, w, h };
  };
  const targets = () => {
    if (T) {
      for (const q of [T.A, T.B, T.C, T.L]) {
        gl.deleteTexture(q.t);
        gl.deleteFramebuffer(q.f);
      }
      gl.deleteFramebuffer(T.f);
      gl.deleteRenderbuffer(T.c);
      gl.deleteRenderbuffer(T.d);
    }
    const w = R.width,
      h = R.height,
      n = Math.min(4, gl.getParameter(gl.MAX_SAMPLES)),
      qw = Math.max(1, w >> 2),
      qh = Math.max(1, h >> 2);
    gl.activeTexture(gl.TEXTURE0);
    T = {
      A: tex2(w, h),
      B: tex2(qw, qh),
      C: tex2(qw, qh),
      L: tex2(qw, qh),
      f: gl.createFramebuffer(),
      c: gl.createRenderbuffer(),
      d: gl.createRenderbuffer(),
    };
    gl.bindFramebuffer(gl.FRAMEBUFFER, T.f);
    gl.bindRenderbuffer(gl.RENDERBUFFER, T.c);
    gl.renderbufferStorageMultisample(gl.RENDERBUFFER, n, gl.RGBA8, w, h);
    gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.RENDERBUFFER, T.c);
    gl.bindRenderbuffer(gl.RENDERBUFFER, T.d);
    gl.renderbufferStorageMultisample(gl.RENDERBUFFER, n, gl.DEPTH24_STENCIL8, w, h);
    gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.DEPTH_STENCIL_ATTACHMENT, gl.RENDERBUFFER, T.d);
  };
  R.resize = (w, h, scale) => {
    R.dpr = Math.min(2, window.devicePixelRatio || 1) * scale;
    R.width = Math.max(2, Math.round(w * R.dpr));
    R.height = Math.max(2, Math.round(h * R.dpr));
    canvas.width = R.width;
    canvas.height = R.height;
    gl.viewport(0, 0, R.width, R.height);
    if (post) targets();
  };
  /** A second picture, w × h, for the TV: what is drawn from here to aside() lands in the lower left corner of the canvas, to be copied before the game's own picture covers it. */
  let main = null,
    side = null;
  let film = null;
  let reel = 0;
  /** What the players saw a moment ago, small, as a picture to hang up in the world; upside down like every picture that was drawn. */
  R.film = () => {
    R.filming = true;
    if (film) return film.t;
    gl.activeTexture(gl.TEXTURE0);
    film = tex2(256, 128);
    gl.bindFramebuffer(gl.FRAMEBUFFER, post ? T.f : null);
    return film.t;
  };
  R.aside = (w, h) => {
    if (!w) {
      if (post) side = { T, w: R.width, h: R.height };
      T = main.T;
      R.width = main.w;
      R.height = main.h;
      return;
    }
    main = { T, w: R.width, h: R.height };
    R.width = w;
    R.height = h;
    if (post) {
      T = side?.T || null;
      if (side?.w !== w || side.h !== h) targets();
    }
  };
  /** 40 bytes a corner: place 3 × float, normal 4 × byte, offset 4 × half float, colour 4 × short (−4 … 4), picture 2 × float.
   * Always four small numbers, never three: drivers have to convert those for every draw, which made a picture five times slower. */
  const BYTES = 40;
  const ATTRIBUTES = [
    [3, gl.FLOAT, false, 0],
    [4, gl.BYTE, true, 12],
    [4, gl.HALF_FLOAT, false, 16],
    [4, gl.SHORT, true, 24],
    [2, gl.FLOAT, false, 32],
  ];
  const pack = (v) => {
    const raw = new ArrayBuffer(v.length * BYTES);
    const f32 = new Float32Array(raw);
    const i8 = new Int8Array(raw);
    const u16 = new Uint16Array(raw);
    const i16 = new Int16Array(raw);
    for (let i = 0; i < v.length; i++) {
      const { p, n, o, c, u } = v[i];
      const at = i * BYTES;
      f32.set(p, at / 4);
      for (let k = 0; k < 3; k++) {
        i8[at + 12 + k] = Math.round(Math.max(-1, Math.min(1, n[k])) * 127);
        if (o) u16[at / 2 + 8 + k] = halfFloat(o[k]);
        i16[at / 2 + 12 + k] = Math.round((Math.max(-4, Math.min(4, c[k])) / 4) * 32767);
      }
      if (u) f32.set(u, at / 4 + 8);
    }
    return raw;
  };
  const store = (raw, count, how = gl.STATIC_DRAW) => {
    const buf = gl.createBuffer();
    const vao = gl.createVertexArray();
    gl.bindVertexArray((bound = vao));
    gl.bindBuffer(gl.ARRAY_BUFFER, buf);
    gl.bufferData(gl.ARRAY_BUFFER, raw, how);
    ATTRIBUTES.forEach(([size, type, normalized, offset], i) => {
      gl.enableVertexAttribArray(i);
      gl.vertexAttribPointer(i, size, type, normalized, BYTES, offset);
    });
    leave();
    return { buf, vao, count };
  };
  R.upload = (mb) => store(pack(mb.v), mb.v.length);
  /** A mesh, and a way to make others out of some of its triangles without packing them again: share.part(list of triangles). */
  R.share = (mb) => {
    const raw = pack(mb.v);
    const all = new Uint8Array(raw);
    const T3 = BYTES * 3;
    return {
      whole: store(raw, mb.v.length),
      part(list) {
        const out = new Uint8Array(list.length * T3);
        list.forEach((i, k) => out.set(all.subarray(i * T3, (i + 1) * T3), k * T3));
        return store(out, list.length * 3);
      },
    };
  };
  R.free = (m) => {
    if (m?.buf) gl.deleteBuffer(m.buf);
    if (m?.vao) gl.deleteVertexArray(m.vao);
    leave();
  };
  /** A mesh that is written while the game runs (tyre marks). */
  R.dynamic = (n) => ({ ...store(n * BYTES, 0, gl.DYNAMIC_DRAW) });
  R.write = (m, at, v) => {
    gl.bindBuffer(gl.ARRAY_BUFFER, m.buf);
    gl.bufferSubData(gl.ARRAY_BUFFER, at * BYTES, pack(v));
    leave();
  };
  const an = gl.getExtension("EXT_texture_filter_anisotropic"); // asked once: every question makes the graphics card wait
  const SHARP = an && {
    name: an.TEXTURE_MAX_ANISOTROPY_EXT,
    most: Math.min(8, gl.getParameter(an.MAX_TEXTURE_MAX_ANISOTROPY_EXT)),
  };
  /** exact: no colour between two pixels (numbers, not a picture) */
  R.texture = (picture, pre = false, repeat = false, mips = true, exact = false) => {
    const t = gl.createTexture();
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, t);
    gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, pre);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, picture);
    if (mips) gl.generateMipmap(gl.TEXTURE_2D);
    gl.texParameteri(
      gl.TEXTURE_2D,
      gl.TEXTURE_MIN_FILTER,
      exact ? gl.NEAREST : mips ? gl.LINEAR_MIPMAP_LINEAR : gl.LINEAR,
    );
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, exact ? gl.NEAREST : gl.LINEAR);
    const w = repeat ? gl.REPEAT : gl.CLAMP_TO_EDGE;
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, w);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, w);
    if (mips && SHARP) gl.texParameterf(gl.TEXTURE_2D, SHARP.name, SHARP.most);
    return t;
  };
  /** The ground of a real place: { nx, nz, step, x0, z0, h: heights in metres }, and the picture of the map with the box it covers. null = flat again.
   *  bank = { nx, nz, box: [x0, x1, z0, z1], h: metres, v: bytes }: what lies higher, like the road on its bank. */
  const makeLand = (g, picture, box, bank) => {
    gl.activeTexture(gl.TEXTURE11);
    const t = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, t);
    gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
    gl.pixelStorei(gl.UNPACK_ALIGNMENT, 4);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.R16F, g.nx, g.nz, 0, gl.RED, gl.FLOAT, g.h);
    for (const [k, v] of [
      [gl.TEXTURE_MIN_FILTER, gl.LINEAR],
      [gl.TEXTURE_MAG_FILTER, gl.LINEAR],
      [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE],
      [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE],
    ])
      gl.texParameteri(gl.TEXTURE_2D, k, v);
    const p = gl.createTexture(),
      [x0, x1, z0, z1] = box;
    gl.activeTexture(gl.TEXTURE12);
    gl.bindTexture(gl.TEXTURE_2D, p);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, picture.width, picture.height, 0, gl.RGBA, gl.UNSIGNED_BYTE, picture.data);
    gl.generateMipmap(gl.TEXTURE_2D);
    for (const [k, v] of [
      [gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR],
      [gl.TEXTURE_MAG_FILTER, gl.LINEAR],
      [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE],
      [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE],
    ])
      gl.texParameteri(gl.TEXTURE_2D, k, v);
    gl.activeTexture(gl.TEXTURE12);
    gl.bindTexture(gl.TEXTURE_2D, p);
    const an = gl.getExtension("EXT_texture_filter_anisotropic");
    if (an) gl.texParameterf(gl.TEXTURE_2D, an.TEXTURE_MAX_ANISOTROPY_EXT, 4);
    gl.activeTexture(gl.TEXTURE0);
    const b = gl.createTexture(),
      [bx0, bx1, bz0, bz1] = bank.box;
    gl.activeTexture(gl.TEXTURE13);
    gl.bindTexture(gl.TEXTURE_2D, b);
    gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.R8, bank.nx, bank.nz, 0, gl.RED, gl.UNSIGNED_BYTE, bank.v);
    gl.pixelStorei(gl.UNPACK_ALIGNMENT, 4);
    for (const [k, v] of [
      [gl.TEXTURE_MIN_FILTER, gl.LINEAR],
      [gl.TEXTURE_MAG_FILTER, gl.LINEAR],
      [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE],
      [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE],
    ])
      gl.texParameteri(gl.TEXTURE_2D, k, v);
    gl.activeTexture(gl.TEXTURE0);
    return {
      g,
      b,
      bank,
      bankBox: [bx0, bz0, 1 / (bx1 - bx0), 1 / (bz1 - bz0)],
      h: t,
      p,
      box: [g.x0 - g.step / 2, g.z0 - g.step / 2, 1 / (g.nx * g.step), 1 / (g.nz * g.step)],
      map: [x0, z0, 1 / (x1 - x0), 1 / (z1 - z0)],
    };
  };
  let L = null; // the ground that is stood on now
  /** Its heights, its picture and its banks lie in places of their own on the graphics card. Whatever else is built meanwhile uses the same places: so they are put back after it. */
  const lay = () => {
    for (const [unit, t] of [
      [11, L?.h],
      [12, L?.p],
      [13, L?.b],
    ]) {
      gl.activeTexture(gl.TEXTURE0 + unit);
      gl.bindTexture(gl.TEXTURE_2D, t || null);
    }
    gl.activeTexture(gl.TEXTURE0);
  };
  const dropLand = (l) => l && [l.h, l.b, l.p].forEach((t) => gl.deleteTexture(t));
  /** A second desk for building a world while another one is on the screen: the same renderer, but with a ground of its own, and it remembers what was made on it.
   *  use() = this world is the one that is drawn from now on; clear() = all of it goes. What a world sets while it is drawn (the hour, the rain, the lamps) reaches the real one. */
  R.bench = () => {
    const B = Object.create(R);
    let mine = null;
    const made = new Set();
    const pictures = new Set();
    B.bytes = 0;
    B.lift = null;
    B.stone = null;
    const pits = [];
    for (const k of ["day", "wet", "dark", "head", "lampCount", "lights", "pits"])
      Object.defineProperty(B, k, { get: () => R[k], set: (v) => (R[k] = v) });
    B.setLand = (...a) => {
      mine = makeLand(...a);
      lay();
    };
    B.groundAt = (x, z) => (B.lift ? B.lift(x, z) : mine ? baseAt(x, z, mine) + bankAt(x, z, mine) : 0);
    const note = (m) => {
      made.add(m);
      B.bytes += m.count * BYTES;
      return m;
    };
    B.upload = (mb) => note(R.upload(mb));
    B.free = (m) => {
      made.delete(m);
      R.free(m);
    };
    B.texture = (picture, ...a) => {
      const t = R.texture(picture, ...a);
      pictures.add(t);
      B.bytes += (picture.width || 256) * (picture.height || 256) * 5.3;
      return t;
    };
    B.use = () => {
      L = mine;
      lay();
      Object.assign(R, { stone: B.stone, lift: B.lift, pits, day: [1, 1, 1], wet: 0, dark: null, head: null, lampCount: 0 }); // prettier-ignore
    };
    B.clear = () => {
      for (const m of made) R.free(m);
      for (const t of pictures) gl.deleteTexture(t);
      if (L === mine) L = null;
      dropLand(mine);
      mine = null;
      made.clear();
      pictures.clear();
    };
    return B;
  };
  /** No world at all: flat ground by day. */
  R.plain = () => {
    L = null;
    Object.assign(R, { stone: null, lift: null, pits: [], day: [1, 1, 1], wet: 0, dark: null, head: null, lampCount: 0 }); // prettier-ignore
  };
  /** What is drawn from now on is stiff and stands at x, z: all of it is lifted by one even slope, that of the ground there. No place = everything follows the ground again. */
  R.stiff = (x, z) => {
    R.rigid = null;
    if (x === undefined || !V.land || R.lift) return;
    const [a, b, c, d] = [
      R.groundAt(x + 1.5, z),
      R.groundAt(x - 1.5, z),
      R.groundAt(x, z + 1.5),
      R.groundAt(x, z - 1.5),
    ];
    R.rigid = [x, z, (a + b + c + d) / 4, 1, (a - b) / 3, (c - d) / 3];
  };
  /** How high the ground is at a place, as the shader sees it. */
  R.groundAt = (x, z) => (R.lift ? R.lift(x, z) : L ? baseAt(x, z, L) + bankAt(x, z, L) : 0);
  R.lift = null; // on a toy track: the height of the road at a place, asked for everything that has a place of its own
  const bankAt = (x, z, L) => {
    const { bank: k, bankBox: q } = L,
      u = (x - q[0]) * q[2] * k.nx - 0.5,
      v = (z - q[1]) * q[3] * k.nz - 0.5;
    if (!(u >= 0 && v >= 0 && u < k.nx - 1 && v < k.nz - 1)) return 0;
    const i = u | 0,
      j = v | 0,
      a = u - i,
      b = v - j,
      o = j * k.nx + i;
    return (
      (((k.v[o] * (1 - a) + k.v[o + 1] * a) * (1 - b) + (k.v[o + k.nx] * (1 - a) + k.v[o + k.nx + 1] * a) * b) / 255) *
      k.h
    );
  };
  const baseAt = (x, z, L) => {
    const { g } = L,
      u = Math.max(0, Math.min(g.nx - 1.001, (x - g.x0) / g.step)),
      v = Math.max(0, Math.min(g.nz - 1.001, (z - g.z0) / g.step)),
      i = u | 0,
      j = v | 0,
      a = u - i,
      b = v - j,
      o = j * g.nx + i;
    return (g.h[o] * (1 - a) + g.h[o + 1] * a) * (1 - b) + (g.h[o + g.nx] * (1 - a) + g.h[o + g.nx + 1] * a) * b;
  };
  const rise = (x, z) => (V.land || R.lift ? R.groundAt(x, z) : 0);
  /** textured quad mesh facing +z (uv 0..1) */
  R.quadMesh = (w, h) => {
    const mb = new MB();
    const P = [
      [-w, -h, 0, 1],
      [w, -h, 1, 1],
      [w, h, 1, 0],
      [-w, h, 0, 0],
    ];
    for (const i of [0, 1, 2, 0, 2, 3])
      mb.v.push({ p: [P[i][0], P[i][1], 0], n: [0, 0, 1], c: [1, 1, 1], u: [P[i][2], P[i][3]] });
    return R.upload(mb);
  };
  // what never changes stays bound: unit 0 is for the mesh's own picture
  const UNIT = {
      uNoise: 1,
      uAsph: 2,
      uGrass: 3,
      uGreen: 4,
      uGravel: 5,
      uSoil: 6,
      uSky: 7,
      uEnv: 8,
      uMatl: 14,
      uPart: 15,
    },
    made = { uNoise: R.texture(noisePicture(), false, true) };
  for (const [u, p] of [
    ["uAsph", "asphalt"],
    ["uGrass", "grass"],
    ["uGreen", "green"],
    ["uGravel", "gravel"],
    ["uSoil", "soil"],
  ])
    made[u] = R.texture(photos[p], false, true);
  made.uSky = R.texture(photos.sky, false, true, false);
  made.uEnv = R.texture(envPicture(photos.sky), false, true, false);
  gl.activeTexture(gl.TEXTURE7);
  for (const [u, i] of Object.entries(UNIT)) {
    if (!made[u]) continue; // of each car its own
    gl.activeTexture(gl.TEXTURE0 + i);
    gl.bindTexture(gl.TEXTURE_2D, made[u]);
  }
  gl.bindTexture(gl.TEXTURE_2D, made.uEnv);
  gl.activeTexture(gl.TEXTURE7);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
  gl.activeTexture(gl.TEXTURE0);

  const V = { frame: 0, flip: 1 };
  let cur = null,
    env = null;
  /** env: { land: stand on the ground of setLand, fog: colour of the horizon, fogSun: the same towards the sun, far: distance at which things fade into it, flat: draw no sky } */
  R.begin = (cam, e) => {
    V.land = !!(L && e.land);
    const { fov } = cam,
      lift = (p) => [p[0], p[1] + rise(p[0], p[2]), p[2]],
      pos = cam.free ? cam.pos : lift(cam.pos), // free: its height is already the height above everything
      target = cam.free ? cam.target : lift(cam.target),
      asp = R.width / R.height,
      f = norm(sub(target, pos)),
      side = cam.roll || 0, // the head laid on one side
      x0 = norm(cross(f, [0, 1, 0])),
      y0 = cross(x0, f),
      x = x0.map((v, i) => v * Math.cos(side) + y0[i] * Math.sin(side)),
      y = cross(x, f),
      z = [-f[0], -f[1], -f[2]];
    env = { fogSun: e.fog, ...e };
    R.camPos = pos;
    R.fwd = f;
    R.right = x;
    R.up = y;
    R.tan = Math.tan(fov / 2);
    R.asp = asp;
    V.view = new Float32Array([
      x[0],
      y[0],
      z[0],
      0,
      x[1],
      y[1],
      z[1],
      0,
      x[2],
      y[2],
      z[2],
      0,
      -dot(x, pos),
      -dot(y, pos),
      -dot(z, pos),
      1,
    ]);
    V.proj = persp(fov, asp, 0.5, e.deep || 1100);
    V.frame++;
    V.flip = 1;
    cur = null;
    gl.activeTexture(gl.TEXTURE9); // the effects over the finished picture use this place too
    gl.bindTexture(gl.TEXTURE_2D, R.stone?.t || null);
    gl.activeTexture(gl.TEXTURE0);
    if (post) gl.bindFramebuffer(gl.FRAMEBUFFER, T.f);
    gl.viewport(0, 0, R.width, R.height);
    gl.clearColor(e.fog[0], e.fog[1], e.fog[2], 1);
    gl.depthMask(true);
    gl.stencilMask(255);
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT | gl.STENCIL_BUFFER_BIT);
    if (!e.flat) {
      gl.disable(gl.DEPTH_TEST);
      gl.disable(gl.CULL_FACE);
      gl.disable(gl.BLEND);
      full(sky, (U) => {
        gl.uniform3fv(U.uR, x);
        gl.uniform3fv(U.uU, y);
        gl.uniform3fv(U.uF, f);
        gl.uniform2f(U.uTan, R.tan * asp, R.tan);
        gl.uniform3fv(U.uSun, LOW_SUN);
        gl.uniform3fv(U.uFogCol, env.fog);
        gl.uniform3fv(U.uFogSun, env.fogSun);
        gl.uniform1i(U.uSky, 7);
        gl.uniform1f(U.uTurn, TURN);
        gl.uniform1f(U.uNight, R.dark ?? 1 - R.day[0]);
        gl.uniform1f(U.uGrey, R.wet);
        gl.uniform1f(U.uClock, R.time || 0);
      });
    }
    gl.enable(gl.DEPTH_TEST);
    gl.depthFunc(gl.LEQUAL);
    gl.enable(gl.CULL_FACE);
    gl.frontFace(gl.CCW);
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
    leave();
    R.calls = R.tris = 0;
  };
  /** on: what is drawn now appears upside down, under the road. off: forget its depth, so that the road can be laid over it. */
  R.mirror = (on) => {
    V.flip = on ? -1 : 1;
    V.frame++;
    cur = null;
    gl.frontFace(on ? gl.CW : gl.CCW);
    if (!on) gl.clear(gl.DEPTH_BUFFER_BIT);
  };
  /** Flat shadows drawn between the two calls never darken the same spot twice. */
  R.day = [1, 1, 1]; // how much there is of the sun, of the light of the sky, and of what lacquer mirrors
  R.stone = null; // the relief of stone walls: { t: texture, wide: metres it covers }
  R.wet = 0; // rain, 0 … 1
  R.dark = null; // how much of the night there is in the sky, where the light alone does not say it (a rainy day)
  R.pits = []; // trenches in the ground: [x, z, their way x, z, half their length, half their width]; with them everything below y = 0 is dark
  R.lampP = new Float32Array(32);
  R.lampC = new Float32Array(24);
  R.lampCount = 0;
  R.head = null; // the headlights: [x, y, z, way x, y, z, how strong]
  /** The lamps that matter now: of all = [{ x, y, z, r, c }] the eight nearest to a place. */
  R.light = (all, x, z) => {
    const near = [];
    for (const o of all) {
      const d = Math.hypot(o.x - x, o.z - z) - o.r - (o.pull || 0); // pull: it counts from so much further away (the lights on a landmark)
      if (d > 90) continue;
      let i = near.length;
      while (i > 0 && near[i - 1][0] > d) i--;
      if (i < 8) near.splice(i, 0, [d, o]);
      if (near.length > 8) near.pop();
    }
    R.lampCount = near.length;
    R.lampP.fill(0);
    near.forEach(([d, o], i) => {
      const k = Math.min(1, (90 - d) / 40) * (o.k ?? 1); // it does not jump on when it comes into the list
      R.lampP.set([o.x, o.y, o.z, o.r], i * 4);
      R.lampC.set([o.c[0] * k, o.c[1] * k, o.c[2] * k], i * 3);
    });
  };
  R.tilt = 0; // how strongly everything above and below R.focus (0 = bottom … 1) goes out of focus: the look of a miniature
  R.focus = 0.4;
  R.shadows = (on) => {
    if (on) {
      gl.enable(gl.STENCIL_TEST);
      gl.stencilFunc(gl.EQUAL, 0, 255);
      gl.stencilOp(gl.KEEP, gl.KEEP, gl.INCR);
    } else gl.disable(gl.STENCIL_TEST);
  };
  /** Effects over the finished picture. R.rush 0…1 = speed blur at the edges, R.cold = the look of slow motion, R.hole = [across, up, size] of a black hole. */
  R.end = () => {
    flushSprites();
    if (!post) return;
    const { A, B, C, L } = T,
      w = R.width,
      h = R.height,
      big = R.fx >= 2;
    gl.disable(gl.DEPTH_TEST);
    gl.disable(gl.CULL_FACE);
    gl.disable(gl.BLEND);
    gl.activeTexture(gl.TEXTURE0);
    gl.bindFramebuffer(gl.READ_FRAMEBUFFER, T.f);
    gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER, A.f);
    gl.blitFramebuffer(0, 0, w, h, 0, 0, w, h, gl.COLOR_BUFFER_BIT, gl.NEAREST);
    gl.invalidateFramebuffer(gl.READ_FRAMEBUFFER, [gl.COLOR_ATTACHMENT0, gl.DEPTH_STENCIL_ATTACHMENT]);
    if (R.filming && reel++ % 2 === 0) {
      gl.bindFramebuffer(gl.READ_FRAMEBUFFER, A.f);
      gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER, film.f);
      gl.blitFramebuffer(0, 0, w, h, 0, 0, film.w, film.h, gl.COLOR_BUFFER_BIT, gl.LINEAR);
    }
    R.filming = false;
    const pass = (q, from, to, set) => {
      gl.bindFramebuffer(gl.FRAMEBUFFER, to ? to.f : null);
      gl.viewport(0, 0, to ? to.w : w, to ? to.h : h);
      gl.bindTexture(gl.TEXTURE_2D, from.t);
      full(q, (U) => {
        gl.uniform1i(U.uS, 0);
        set(U);
      });
    };
    let ray = 0;
    if (big) {
      pass(fx.bright, A, B, (U) => gl.uniform2f(U.uPx, 1 / w, 1 / h));
      const s = dot(LOW_SUN, R.fwd),
        sx = dot(LOW_SUN, R.right) / s / (R.tan * R.asp),
        sy = dot(LOW_SUN, R.up) / s / R.tan;
      if (s > 0.25 && Math.abs(sx) < 1.8) {
        ray = 0.24 * R.day[0] * Math.min(1, (s - 0.25) * 3) * Math.min(1, (1.8 - Math.abs(sx)) * 2);
        pass(fx.rays, B, L, (U) => gl.uniform2f(U.uAt, sx * 0.5 + 0.5, sy * 0.5 + 0.5));
      }
      for (const k of [1, 2.2]) {
        pass(fx.blur, B, C, (U) => gl.uniform2f(U.uPx, k / B.w, 0));
        pass(fx.blur, C, B, (U) => gl.uniform2f(U.uPx, 0, k / B.h));
      }
    }
    gl.activeTexture(gl.TEXTURE9);
    gl.bindTexture(gl.TEXTURE_2D, B.t);
    gl.activeTexture(gl.TEXTURE10);
    gl.bindTexture(gl.TEXTURE_2D, L.t);
    gl.activeTexture(gl.TEXTURE0);
    pass(fx.grade, A, null, (U) => {
      gl.uniform1i(U.uB, 9);
      gl.uniform1i(U.uL, 10);
      gl.uniform1f(U.uRush, big ? R.rush : 0);
      gl.uniform1f(U.uRay, ray);
      gl.uniform1f(U.uBloom, big ? 1 : 0);
      gl.uniform1f(U.uT, R.time % 7);
      gl.uniform1f(U.uAsp, R.asp);
      gl.uniform1f(U.uCold, R.cold);
      gl.uniform1f(U.uLate, env?.flat ? 0 : (R.dark ?? 1 - R.day[0])); // by night the shade is deep enough
      gl.uniform3fv(U.uHole, R.hole || [0, 0, 0]);
      gl.uniform2f(U.uTilt, big ? R.tilt : 0, R.focus);
    });
    gl.activeTexture(gl.TEXTURE9);
    gl.bindTexture(gl.TEXTURE_2D, null);
    gl.activeTexture(gl.TEXTURE10);
    gl.bindTexture(gl.TEXTURE_2D, null);
    gl.activeTexture(gl.TEXTURE0);
  };
  /** Can a ball on the ground be in the picture? In front of the camera, and between its two sides. */
  R.sees = (x, z, r = 4) => {
    const dx = x - R.camPos[0];
    const dz = z - R.camPos[2];
    const front = dx * R.fwd[0] + dz * R.fwd[2];
    if (front < -r) return false;
    const wide = R.tan * R.asp * 1.12;
    return Math.abs(dx * R.right[0] + dz * R.right[2]) < Math.max(0, front) * wide + r * Math.hypot(1, wide);
  };

  // ---------- sprites: collected while the picture is drawn, then drawn in two goes: smoke first, light on top ----------
  const SPRITES = 1400;
  const FLOATS = 9; // place 3, corner 2, colour 4
  const piles = [0, 1].map(() => ({ v: new Float32Array(SPRITES * 6 * FLOATS), n: 0 }));
  const spriteBuffer = gl.createBuffer();
  const spriteShader = compile(gl, SPRITE_VS, SPRITE_FS);
  gl.bindBuffer(gl.ARRAY_BUFFER, spriteBuffer);
  gl.bufferData(gl.ARRAY_BUFFER, SPRITES * 6 * FLOATS * 4, gl.DYNAMIC_DRAW);
  const CORNERS = [-1, -1, 1, -1, 1, 1, -1, -1, 1, 1, -1, 1];
  /** A soft round picture that faces the camera. w, h = half sizes; roll turns it; light = it is added to what is behind it. */
  R.sprite = (x, y, z, w, h, roll, tint, alpha, light) => {
    const pile = piles[light ? 1 : 0];
    if (pile.n >= SPRITES || alpha <= 0.004) return;
    const yy = y + rise(x, z);
    const c = Math.cos(roll);
    const n = Math.sin(roll);
    const { right: X, up: Y } = R;
    let o = pile.n++ * 6 * FLOATS;
    for (let i = 0; i < 12; i += 2) {
      const u = CORNERS[i] * w;
      const v = CORNERS[i + 1] * h;
      const a = u * c - v * n;
      const b = u * n + v * c;
      const D = pile.v;
      D[o++] = x + X[0] * a + Y[0] * b;
      D[o++] = yy + X[1] * a + Y[1] * b;
      D[o++] = z + X[2] * a + Y[2] * b;
      D[o++] = CORNERS[i];
      D[o++] = CORNERS[i + 1];
      D[o++] = tint[0];
      D[o++] = tint[1];
      D[o++] = tint[2];
      D[o++] = alpha;
    }
  };
  function flushSprites() {
    if (!piles[0].n && !piles[1].n) return;
    const U = spriteShader.U;
    gl.useProgram(spriteShader.p);
    cur = null;
    leave();
    gl.bindBuffer(gl.ARRAY_BUFFER, spriteBuffer);
    for (let i = 0; i < 5; i++) gl.disableVertexAttribArray(i);
    const place = (name, size, offset) => {
      const at = gl.getAttribLocation(spriteShader.p, name);
      gl.enableVertexAttribArray(at);
      gl.vertexAttribPointer(at, size, gl.FLOAT, false, FLOATS * 4, offset * 4);
    };
    place("aPos", 3, 0);
    place("aUV", 2, 3);
    place("aCol", 4, 5);
    gl.uniformMatrix4fv(U.uProj, false, V.proj);
    gl.uniformMatrix4fv(U.uView, false, V.view);
    gl.uniform3fv(U.uCam, R.camPos);
    gl.uniform3fv(U.uFogCol, env.fog);
    gl.uniform1f(U.uFogF, env.far);
    gl.disable(gl.CULL_FACE);
    gl.depthMask(false);
    gl.enable(gl.BLEND);
    piles.forEach((pile, light) => {
      if (!pile.n) return;
      gl.blendFunc(gl.SRC_ALPHA, light ? gl.ONE : gl.ONE_MINUS_SRC_ALPHA);
      gl.uniform1f(U.uAdd, light);
      gl.bufferSubData(gl.ARRAY_BUFFER, 0, pile.v.subarray(0, pile.n * 6 * FLOATS));
      gl.drawArrays(gl.TRIANGLES, 0, pile.n * 6);
      R.calls++;
      pile.n = 0;
    });
    gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
    gl.depthMask(true);
    gl.enable(gl.CULL_FACE);
  }
  // ---------- rain ----------
  const DROPS = 1500;
  let rain = null;
  let lastEye = null;
  const vel = [0, 0, 0];
  /** After everything that stands: the drops between the eye and the world. dt = since the last picture, much = 0 … 1; aside: another camera than the driver's. */
  R.pour = (dt, much, tone, aside = false) => {
    if (!rain) {
      const v = new Float32Array(DROPS * 6 * 5);
      const C = [[-1, 0], [1, 0], [1, 1], [-1, 0], [1, 1], [-1, 1]]; // prettier-ignore
      for (let i = 0; i < DROPS; i++) {
        const at = [Math.random(), Math.random(), Math.random()];
        C.forEach((c, k) => v.set([...at, ...c], (i * 6 + k) * 5));
      }
      rain = { buf: gl.createBuffer(), q: compile(gl, RAIN_VS, RAIN_FS) };
      gl.bindBuffer(gl.ARRAY_BUFFER, rain.buf);
      gl.bufferData(gl.ARRAY_BUFFER, v, gl.STATIC_DRAW);
    }
    const eye = R.camPos;
    if (lastEye && dt > 0 && !aside) {
      const far = Math.hypot(...sub(eye, lastEye)) / dt;
      if (far < 90) for (let k = 0; k < 3; k++) vel[k] += ((eye[k] - lastEye[k]) / dt - vel[k]) * Math.min(1, dt * 6);
    }
    if (!aside) lastEye = eye;
    const { p, U } = rain.q;
    gl.useProgram(p);
    cur = null;
    leave();
    gl.bindBuffer(gl.ARRAY_BUFFER, rain.buf);
    for (let i = 0; i < 5; i++) gl.disableVertexAttribArray(i);
    for (const [name, size, offset] of [["aP", 3, 0], ["aUV", 2, 12]]) {
      const at = gl.getAttribLocation(p, name);
      gl.enableVertexAttribArray(at);
      gl.vertexAttribPointer(at, size, gl.FLOAT, false, 20, offset);
    } // prettier-ignore
    gl.uniformMatrix4fv(U.uProj, false, V.proj);
    gl.uniformMatrix4fv(U.uView, false, V.view);
    gl.uniform3fv(U.uCam, eye);
    gl.uniform3fv(U.uFwd, R.fwd);
    gl.uniform3f(U.uFall, 2.2, -17, 1.2);
    gl.uniform3fv(U.uVel, vel);
    gl.uniform1f(U.uT, (R.time || 0) % 600);
    gl.uniform4fv(U.uTone, tone);
    gl.disable(gl.CULL_FACE);
    gl.depthMask(false);
    gl.drawArrays(gl.TRIANGLES, 0, Math.round(DROPS * much) * 6);
    R.calls++;
    gl.depthMask(true);
    gl.enable(gl.CULL_FACE);
  };
  /** Where a point appears: [across 0…1, down 0…1, distance], or null when it is behind the camera. */
  R.project = (x, y, z) => {
    const q = [x - R.camPos[0], y + rise(x, z) - R.camPos[1], z - R.camPos[2]],
      d = dot(q, R.fwd);
    return d < 1 ? null : [0.5 + dot(q, R.right) / d / (R.tan * R.asp) / 2, 0.5 - dot(q, R.up) / d / R.tan / 2, d];
  };
  const ID = [1, 1, 1],
    use = (m) => {
      const P = prog(m),
        U = P.U;
      if (cur !== P) {
        gl.useProgram(P.p);
        cur = P;
      }
      if (!P.one)
        Object.assign(P, {
          one: new Float64Array(SLOTS.length).fill(NaN),
          three: new Float64Array(TRIPLES.length * 3).fill(NaN),
          at1: SLOTS.map((n) => U[n]),
          at3: TRIPLES.map((n) => U[n]),
        });
      if (P.frame === V.frame) return U;
      P.frame = V.frame;
      gl.uniformMatrix4fv(U.uProj, false, V.proj);
      gl.uniformMatrix4fv(U.uView, false, V.view);
      gl.uniform3fv(U.uCam, R.camPos);
      gl.uniform3fv(U.uRight, R.right);
      gl.uniform3fv(U.uLight, SUN);
      gl.uniform3fv(U.uFogCol, env.fog);
      gl.uniform3fv(U.uFogSun, env.fogSun);
      gl.uniform4f(U.uDay, R.day[0], R.day[1], R.day[2], R.lampCount || R.head ? 1 : 0);
      gl.uniform1f(U.uDeep, R.pits.length ? 1 : 0);
      gl.uniform1i(U.uStone, 9);
      gl.uniform1f(U.uStoneK, R.stone ? 1 / R.stone.wide : 0);
      gl.uniform2f(U.uWet, R.wet, (R.time || 0) % 500);
      if (R.lampCount || R.head) {
        gl.uniform4fv(U["uLampP[0]"], R.lampP);
        gl.uniform3fv(U["uLampC[0]"], R.lampC);
        const q = R.head;
        gl.uniform4f(U.uHeadP, q ? q[0] : 0, q ? q[1] : 0, q ? q[2] : 0, q ? q[6] : 0);
        if (q) gl.uniform3f(U.uHeadD, q[3], q[4], q[5]);
      }
      if (U["uPit[0]"]) {
        const [at, size] = [new Float32Array(32), new Float32Array(16)];
        R.pits.slice(0, 8).forEach((o, i) => {
          at.set(o.slice(0, 4), i * 4);
          size.set(o.slice(4, 6), i * 2);
        });
        gl.uniform4fv(U["uPit[0]"], at);
        gl.uniform2fv(U["uPitS[0]"], size);
      }
      if (L) {
        gl.uniform4fv(U.uBox, L.box);
        gl.uniform4fv(U.uMapBox, L.map);
        gl.uniform1i(U.uMap, 12);
        gl.uniform4fv(U.uBankBox, L.bankBox);
        gl.uniform1f(U.uBankH, L.bank.h);
      }
      gl.uniform1i(U.uBank, 13);
      gl.uniform1i(U.uLand, 11);
      gl.uniform1f(U.uFlip, V.flip);
      gl.uniform1f(U.uTurn, TURN);
      gl.uniform1f(U.uMirror, R.fx >= 3 && !env.flat ? 1 : 0);
      gl.uniform1f(U.uRoughA2C, post ? 1 : 0);
      gl.uniform1i(U.uTex, 0);
      for (const [n, i] of Object.entries(UNIT)) if (U[n]) gl.uniform1i(U[n], i);
      return U;
    };
  /** o: x, y, z, yaw, roll, pitch, s or sx/sy/sz, tint, alpha, gloss, mat (from MAT), tex, wave, dirt, add (glows: light is added), half (of a road), haze (its own distance of mist), loose (not lifted by the ground). paint = short for a painted car body. */
  const WHOLE = [0, 0, 0, 0];
  const NOWHERE = [0, 0, 0];
  const NO_DENTS = new Float32Array(20);
  /** The numbers of a program that change from thing to thing, each in a place of its own: what is there already is not said again. That is half of all the words to the graphics card. */
  const SLOTS = ["uYaw", "uRoll", "uPitch", "uGloss", "uAlpha", "uDirt", "uDug", "uGround", "uFogF", "uHalf", "uHigh", "uPass", "uOnly", "uFinish"]; // prettier-ignore
  const TRIPLES = ["uOff", "uScale", "uTint"];
  const say1 = (P, i, v) => {
    if (P.one[i] === v) return;
    P.one[i] = v;
    if (P.at1[i]) gl.uniform1f(P.at1[i], v);
  };
  const say3 = (P, i, x, y, z) => {
    const t = P.three;
    const k = i * 3;
    if (t[k] === x && t[k + 1] === y && t[k + 2] === z) return;
    t[k] = x;
    t[k + 1] = y;
    t[k + 2] = z;
    if (P.at3[i]) gl.uniform3f(P.at3[i], x, y, z);
  };
  /** What a car wears: its pictures (skin = { matl, part }), pass (see the shader), only (one part), and dmg = { L, R, M, W, dents } of what is broken. */
  const wear = (P, skin, o) => {
    const U = P.U;
    if (R.skin !== skin) {
      R.skin = skin;
      gl.activeTexture(gl.TEXTURE14);
      gl.bindTexture(gl.TEXTURE_2D, skin.matl);
      gl.activeTexture(gl.TEXTURE15);
      gl.bindTexture(gl.TEXTURE_2D, skin.part);
      gl.activeTexture(gl.TEXTURE0);
    }
    const d = o.dmg;
    say1(P, 11, o.pass || 0);
    say1(P, 12, o.only || 0);
    say1(P, 13, o.finish || 0);
    const pane = o.pane || WHOLE;
    if (P.pane !== pane) gl.uniform4fv(U.uPane, (P.pane = pane));
    const cut = o.cut || NOWHERE;
    if (P.cut !== cut || cut !== NOWHERE) gl.uniform3fv(U.uCut, (P.cut = cut));
    if (!d && P.whole) return; // most cars are in one piece
    P.whole = !d;
    gl.uniform4fv(U.uGoneL, d?.L || WHOLE);
    gl.uniform4fv(U.uGoneR, d?.R || WHOLE);
    gl.uniform4fv(U.uGoneM, d?.M || WHOLE);
    gl.uniform4fv(U.uGoneW, d?.W || WHOLE);
    gl.uniform4fv(U["uDent[0]"], d?.dents || NO_DENTS);
  };
  R.draw = (m, o = {}) => {
    if (!m.count) return;
    const mat = o.mat || (o.paint ? MAT.paint : 0),
      tex = o.paint || o.tex,
      t = o.tint || ID,
      flat = mat === MAT.shade || mat === MAT.glow || mat === MAT.bubble || mat === MAT.cast,
      U = use(mat),
      leaf = mat === MAT.leaf;
    if (bound !== m.vao) gl.bindVertexArray((bound = m.vao));
    // ref = the place whose height counts, for a thing made of several parts
    const up = R.lift && !o.loose && o.x !== undefined ? (o.ref ? R.lift(o.ref[0], o.ref[1]) : R.lift(o.x, o.z)) : 0;
    const P = cur;
    say3(P, 0, o.x || 0, (o.y || 0) + up, o.z || 0);
    say3(P, 1, o.sx ?? o.s ?? 1, o.sy ?? o.s ?? 1, o.sz ?? o.s ?? 1);
    say3(P, 2, t[0], t[1], t[2]);
    say1(P, 0, o.yaw || 0);
    say1(P, 1, o.roll || 0);
    say1(P, 2, o.pitch || 0);
    say1(P, 3, o.gloss ?? 0.5);
    say1(P, 4, (o.alpha ?? 1) * (mat === MAT.cast || mat === MAT.shade ? 0.25 + 0.75 * R.day[0] : 1));
    say1(P, 5, o.dirt || 0);
    say1(P, 6, o.dug && R.pits.length ? 1 : 0);
    say1(P, 7, (o.ground || 0) + up);
    say1(P, 8, o.haze || env.far);
    say1(P, 9, o.half || env.half || 8);
    // where the edge line and the broken lines lie: two lanes, or three between wide shoulders
    if (mat === MAT.road)
      gl.uniform2f(U.uLane, env.lanes === 3 && !o.half ? 2 : 0.5, env.lanes === 3 && !o.half ? (env.half - 2) / 3 : 0);
    say1(P, 10, V.land && !o.loose ? 1 : 0);
    const rigid = (!o.loose && R.rigid) || null;
    if (P.rigid !== rigid) {
      if (rigid) {
        gl.uniform4f(U.uRigid, rigid[0], rigid[1], rigid[2], 1);
        gl.uniform2f(U.uSlope, rigid[4], rigid[5]);
      } else gl.uniform4f(U.uRigid, 0, 0, 0, 0);
      P.rigid = rigid;
    }
    if (tex) gl.bindTexture(gl.TEXTURE_2D, tex);
    if (mat === MAT.car) wear(P, o.skin, o);
    if (o.wave || P.wave) {
      P.wave = !!o.wave;
      gl.uniform2f(U.uWave, o.wave ? o.wave[0] : 0, o.wave ? o.wave[1] : 0);
    }
    if (flat || o.clear) gl.depthMask(false);
    if (o.both || leaf) gl.disable(gl.CULL_FACE);
    if (o.add) gl.blendFunc(gl.SRC_ALPHA, gl.ONE);
    if (leaf && post) {
      gl.enable(gl.SAMPLE_ALPHA_TO_COVERAGE);
      gl.disable(gl.BLEND);
    }
    gl.drawArrays(gl.TRIANGLES, 0, m.count);
    R.calls++;
    R.tris += m.count / 3;
    if (flat || o.clear) gl.depthMask(true);
    if (o.both || leaf) gl.enable(gl.CULL_FACE);
    if (o.add) gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
    if (leaf && post) {
      gl.disable(gl.SAMPLE_ALPHA_TO_COVERAGE);
      gl.enable(gl.BLEND);
    }
  };
  return R;
}
