// LED dot-matrix display, Egged-sign style: the game draws on a small 2D canvas (one pixel = one LED) and a
// WebGL shader turns every pixel into a round amber dot with a soft glow; unlit LEDs stay faintly visible.

const VERT = `attribute vec2 p; varying vec2 uv; void main(){ uv = vec2(p.x * .5 + .5, .5 - p.y * .5); gl_Position = vec4(p, 0., 1.); }`;
const FRAG = `precision mediump float;
uniform sampler2D tex; uniform vec2 res; varying vec2 uv;
void main(){
  vec2 q = uv * res; vec2 cell = floor(q); vec2 f = fract(q) - .5;
  vec3 c = texture2D(tex, (cell + .5) / res).rgb;
  float d = length(f);
  float led = smoothstep(.47, .30, d);
  // a halo spilling over the neighbours: four linear samples around this point
  vec2 o = 1.4 / res;
  vec3 halo = (texture2D(tex, uv + vec2(o.x, 0.)).rgb + texture2D(tex, uv - vec2(o.x, 0.)).rgb
             + texture2D(tex, uv + vec2(0., o.y)).rgb + texture2D(tex, uv - vec2(0., o.y)).rgb) * .25;
  vec3 unlit = vec3(.075, .045, .018);
  vec3 lit = c * 1.25 + c * c * .6;
  vec3 col = mix(unlit * led, lit * led, step(.002, c.r + c.g + c.b)) + halo * .42 + lit * led * smoothstep(.2, .0, d) * .35;
  gl_FragColor = vec4(col, 1.);
}`;

let S = 1; // LEDs per game unit: the game draws in W×H units, text is rendered at the full LED resolution
export function createLed(canvas, W, H, scale = 1) {
  S = scale;
  const lo = document.createElement("canvas");
  lo.width = W * S; lo.height = H * S;
  const ctx = lo.getContext("2d", { willReadFrequently: false });
  ctx.scale(S, S); ctx.imageSmoothingEnabled = false;
  const gl = canvas.getContext("webgl", { antialias: false, premultipliedAlpha: false });
  const sh = (type, src) => { const s = gl.createShader(type); gl.shaderSource(s, src); gl.compileShader(s); if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(s)); return s; };
  const prog = gl.createProgram();
  gl.attachShader(prog, sh(gl.VERTEX_SHADER, VERT)); gl.attachShader(prog, sh(gl.FRAGMENT_SHADER, FRAG)); gl.linkProgram(prog); gl.useProgram(prog);
  const buf = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, buf);
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW);
  const loc = gl.getAttribLocation(prog, "p"); gl.enableVertexAttribArray(loc); gl.vertexAttribPointer(loc, 2, gl.FLOAT, false, 0, 0);
  const tex = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, tex);
  for (const [k, v] of [[gl.TEXTURE_MIN_FILTER, gl.LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]]) gl.texParameteri(gl.TEXTURE_2D, k, v);
  gl.uniform2f(gl.getUniformLocation(prog, "res"), W * S, H * S);

  function resize() {
    const dpr = Math.min(2, devicePixelRatio || 1);
    canvas.width = Math.round(canvas.clientWidth * dpr); canvas.height = Math.round(canvas.clientHeight * dpr);
    gl.viewport(0, 0, canvas.width, canvas.height);
  }
  resize();
  addEventListener("resize", resize);
  return {
    W, H, ctx, lo,
    clear() { ctx.fillStyle = "#000"; ctx.fillRect(0, 0, W, H); },
    present() {
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGB, gl.RGB, gl.UNSIGNED_BYTE, lo);
      gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
    },
    /** screen point → LED cell */
    toCell(clientX, clientY) {
      const r = canvas.getBoundingClientRect();
      return { x: ((clientX - r.left) / r.width) * W, y: ((clientY - r.top) / r.height) * H };
    },
  };
}

// ---- drawing helpers on the low-res canvas (colours are LED colours)
export const AMBER = "#ffae1a", DIM = "#7a4e0c", FAINT = "#3a2405", HOT = "#fff1c9", RED = "#ff3b1f", GREEN = "#7dff4a";

// text is rendered once to a scratch canvas, thresholded (every LED is either on or off — no grey fringe) and cached
const glyphCache = new Map();
const FONT = (size, bold) => `${bold ? "700 " : ""}${size}px "Noto Sans Hebrew", "Arial Hebrew", "Arial", system-ui, sans-serif`;
function glyphs(str, size, color, bold) {
  size = size * S;
  const key = `${str}|${size}|${color}|${bold}`;
  let g = glyphCache.get(key);
  if (g) return g;
  const m = document.createElement("canvas").getContext("2d");
  m.font = FONT(size, bold);
  const w = Math.ceil(m.measureText(str).width) + 2, h = Math.ceil(size * 1.5);
  const c = document.createElement("canvas"); c.width = Math.max(1, w); c.height = h;
  const x = c.getContext("2d");
  x.font = FONT(size, bold); x.direction = "rtl"; x.textAlign = "right"; x.textBaseline = "alphabetic";
  x.fillStyle = "#fff"; x.fillText(str, w - 1, Math.round(size * 1.1));
  const img = x.getImageData(0, 0, w, h);
  const [r, gg, b] = [1, 3, 5].map((i) => parseInt(color.slice(i, i + 2), 16));
  for (let i = 0; i < img.data.length; i += 4) {
    const on = img.data[i + 3] > 110;
    img.data[i] = r; img.data[i + 1] = gg; img.data[i + 2] = b; img.data[i + 3] = on ? 255 : 0;
  }
  x.clearRect(0, 0, w, h); x.putImageData(img, 0, 0);
  g = { c, w, base: Math.round(size * 1.1) };
  if (glyphCache.size > 600) glyphCache.clear();
  glyphCache.set(key, g);
  return g;
}

/** y is the baseline; align is the anchor of x: right (default, Hebrew), left or center */
export function text(ctx, str, x, y, { size = 8, color = AMBER, align = "right", bold = true } = {}) {
  if (!str) return 0;
  const g = glyphs(String(str), size, color, bold);
  const w = g.w / S;
  const left = align === "right" ? x - w : align === "center" ? x - w / 2 : x;
  ctx.drawImage(g.c, Math.round(left * S) / S, Math.round((y - g.base / S) * S) / S, w, g.c.height / S);
  return w;
}
export function textWidth(ctx, str, size = 8, bold = true) { return glyphs(String(str), size, "#ffffff", bold).w / S; }
export function rect(ctx, x, y, w, h, color) { ctx.fillStyle = color; ctx.fillRect(Math.round(x), Math.round(y), Math.max(1, Math.round(w)), Math.max(1, Math.round(h))); }

// a 3×5 pixel font for digits and a few signs: numbers on a sign must be crisp, a Hebrew font at 8 px is not
const DIG = {
  "0": "111101101101111", "1": "010110010010111", "2": "111001111100111", "3": "111001111001111", "4": "101101111001001",
  "5": "111100111001111", "6": "111100111101111", "7": "111001010010010", "8": "111101111101111", "9": "111101111001111",
  ":": "000010000010000", ".": "000000000000010", "+": "000010111010000", "-": "000000111000000", "×": "000101010101000", " ": "000000000000000",
};
/** digits at scale k (each font pixel = k LEDs); y is the top; returns the width */
export function digits(ctx, str, x, y, { k = 1, color = AMBER, align = "left" } = {}) {
  str = String(str);
  const w = str.length * 4 * k - k;
  let cx = align === "right" ? x - w : align === "center" ? x - Math.round(w / 2) : x;
  ctx.fillStyle = color;
  for (const ch of str) {
    const g = DIG[ch] ?? DIG[" "];
    for (let i = 0; i < 15; i++) if (g[i] === "1") ctx.fillRect(Math.round(cx + (i % 3) * k), Math.round(y + Math.floor(i / 3) * k), k, k);
    cx += 4 * k;
  }
  return w;
}

const STAR = ["0001000", "0001000", "0011100", "1111111", "0111110", "0110110", "1100011"];
export function star(ctx, x, y, k, color) { ctx.fillStyle = color; STAR.forEach((r, j) => [...r].forEach((c, i) => c === "1" && ctx.fillRect(x + i * k, y + j * k, k, k))); }
/** an outlined button: lit when selected */
export function button(ctx, x, y, w, h, label, on, textFn) {
  const c = on ? "#ffae1a" : "#3a2405";
  ctx.fillStyle = c; ctx.fillRect(x, y, w, 1); ctx.fillRect(x, y + h - 1, w, 1); ctx.fillRect(x, y, 1, h); ctx.fillRect(x + w - 1, y, 1, h);
  if (on) { ctx.fillStyle = "#3a2405"; ctx.fillRect(x + 1, y + 1, w - 2, h - 2); }
  textFn(label, x + w / 2, y + Math.round(h / 2) + 3, on ? "#fff1c9" : "#7a4e0c");
}
