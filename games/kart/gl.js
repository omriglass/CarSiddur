// Tiny WebGL renderer, grown from the runner's (games/runner/gl.js). Meshes and pictures are made in code; the road, the fields
// and the sky are computed per pixel from one noise picture, so that nothing repeats visibly. No dependencies.
export const rgb = (h) => [((h >> 16) & 255) / 255, ((h >> 8) & 255) / 255, (h & 255) / 255];

const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const norm = (a) => { const l = Math.hypot(a[0], a[1], a[2]) || 1; return [a[0] / l, a[1] / l, a[2] / l]; };

/** Mesh builder: every primitive is oriented automatically (faces point away from its centre). */
export class MB {
  constructor() { this.v = []; }
  // a,b,c: positions. ctr: shape centre (orient outwards). hint: forced normal (flat decals). nrm: [na,nb,nc] smooth.
  tri(a, b, c, col, ctr, hint, nrm) {
    let n = norm(cross(sub(b, a), sub(c, a)));
    let flip = false;
    if (hint) flip = dot(n, hint) < 0;
    else if (ctr) flip = dot(n, sub([(a[0] + b[0] + c[0]) / 3, (a[1] + b[1] + c[1]) / 3, (a[2] + b[2] + c[2]) / 3], ctr)) < 0;
    if (flip) { [b, c] = [c, b]; if (nrm) nrm = [nrm[0], nrm[2], nrm[1]]; n = [-n[0], -n[1], -n[2]]; }
    const nn = hint ? norm(hint) : n;
    const ns = nrm || [nn, nn, nn];
    this.v.push({ p: a, n: ns[0], c: col }, { p: b, n: ns[1], c: col }, { p: c, n: ns[2], c: col });
    return this;
  }
  quad(a, b, c, d, col, ctr, hint) { this.tri(a, b, c, col, ctr, hint); this.tri(a, c, d, col, ctr, hint); return this; }
  /** frustum/box: base at y0, height h, base half-extents (wb,db), top half-extents (wt,dt), top shifted by tz. */
  box(cx, y0, cz, wb, h, db, col, wt = wb, dt = db, tz = 0) {
    const c = (sx, sz, top) => top ? [cx + sx * wt, y0 + h, cz + tz + sz * dt] : [cx + sx * wb, y0, cz + sz * db];
    const ctr = [cx, y0 + h / 2, cz + tz / 2];
    const B = [c(-1, -1, 0), c(1, -1, 0), c(1, 1, 0), c(-1, 1, 0)], T = [c(-1, -1, 1), c(1, -1, 1), c(1, 1, 1), c(-1, 1, 1)];
    this.quad(B[0], B[1], B[2], B[3], col, ctr); this.quad(T[0], T[1], T[2], T[3], col, ctr);
    for (let i = 0; i < 4; i++) { const j = (i + 1) % 4; this.quad(B[i], B[j], T[j], T[i], col, ctr); }
    return this;
  }
  cyl(cx, cy, cz, r, len, col, axis = "y", rTop = r, seg = 8) {
    const P = (u, v, w) => axis === "y" ? [cx + u, cy + w, cz + v] : axis === "x" ? [cx + w, cy + u, cz + v] : [cx + u, cy + v, cz + w];
    const ctr = [cx, cy, cz];
    for (let i = 0; i < seg; i++) {
      const a0 = (i / seg) * Math.PI * 2, a1 = ((i + 1) / seg) * Math.PI * 2;
      const c0 = Math.cos(a0), s0 = Math.sin(a0), c1 = Math.cos(a1), s1 = Math.sin(a1);
      const p00 = P(c0 * r, s0 * r, -len / 2), p10 = P(c1 * r, s1 * r, -len / 2), p01 = P(c0 * rTop, s0 * rTop, len / 2), p11 = P(c1 * rTop, s1 * rTop, len / 2);
      const n0 = norm(sub(P(c0, s0, 0), ctr)), n1 = norm(sub(P(c1, s1, 0), ctr));
      const n0s = n0.map((x, k) => x), n1s = n1.map((x, k) => x);
      this.tri(p00, p10, p11, col, ctr, null, [n0s, n1s, n1s]); this.tri(p00, p11, p01, col, ctr, null, [n0s, n1s, n0s]);
      this.tri(P(0, 0, -len / 2), p00, p10, col, ctr); if (rTop > 0) this.tri(P(0, 0, len / 2), p01, p11, col, ctr);
    }
    return this;
  }
  sphere(cx, cy, cz, rx, ry, rz, col, lon = 8, lat = 5) {
    const ctr = [cx, cy, cz];
    const P = (i, j) => { const th = (j / lat) * Math.PI, ph = (i / lon) * Math.PI * 2; return [cx + Math.sin(th) * Math.cos(ph) * rx, cy + Math.cos(th) * ry, cz + Math.sin(th) * Math.sin(ph) * rz]; };
    const N = (p) => norm([(p[0] - cx) / rx, (p[1] - cy) / ry, (p[2] - cz) / rz]);
    for (let j = 0; j < lat; j++) for (let i = 0; i < lon; i++) {
      const a = P(i, j), b = P(i + 1, j), c = P(i + 1, j + 1), d = P(i, j + 1);
      if (j > 0) this.tri(a, b, c, col, ctr, null, [N(a), N(b), N(c)]);
      if (j < lat - 1) this.tri(a, c, d, col, ctr, null, [N(a), N(c), N(d)]);
    }
    return this;
  }
  /** flat horizontal decal (no outline use), y fixed, normal override ny */
  flat(cx, y, cz, w, d, col, ny = 1) { return this.quad([cx - w, y, cz - d], [cx + w, y, cz - d], [cx + w, y, cz + d], [cx - w, y, cz + d], col, null, [0, ny, 0]); }
  disc(cx, y, cz, rx, rz, col, seg = 10, ny = 1) {
    for (let i = 0; i < seg; i++) { const a = (i / seg) * 6.2832, b = ((i + 1) / seg) * 6.2832; this.tri([cx, y, cz], [cx + Math.cos(a) * rx, y, cz + Math.sin(a) * rz], [cx + Math.cos(b) * rx, y, cz + Math.sin(b) * rz], col, null, [0, 1, 0], ny < 0 ? [[0, -1, 0], [0, -1, 0], [0, -1, 0]] : null); }
    return this;
  }
  ring(cx, y, cz, r0, r1, col, seg = 16) {
    for (let i = 0; i < seg; i++) {
      const a = (i / seg) * 6.2832, b = ((i + 1) / seg) * 6.2832;
      this.quad([cx + Math.cos(a) * r0, y, cz + Math.sin(a) * r0], [cx + Math.cos(a) * r1, y, cz + Math.sin(a) * r1], [cx + Math.cos(b) * r1, y, cz + Math.sin(b) * r1], [cx + Math.cos(b) * r0, y, cz + Math.sin(b) * r0], col, null, [0, 1, 0]);
    }
    return this;
  }
  /** vertical textured/plain quad facing +z */
  wall(cx, cy, cz, w, h, col) { return this.quad([cx - w, cy - h, cz], [cx + w, cy - h, cz], [cx + w, cy + h, cz], [cx - w, cy + h, cz], col, null, [0, 0, 1]); }
}

/** What a mesh is made of; picks the branch in the shader. */
export const MAT = { plain: 0, paint: 2, road: 3, field: 4, leaf: 5, built: 6, shade: 7, glow: 8 };
export const SUN = norm([-0.55, 0.62, 0.5]);

const VS = `
attribute vec3 aPos; attribute vec3 aNrm; attribute vec3 aOff; attribute vec3 aCol; attribute vec2 aUV;
uniform mat4 uProj, uView; uniform vec3 uOff, uScale, uCam, uRight; uniform float uYaw, uRoll, uPitch, uMat, uFogF; uniform vec2 uWave;
varying vec3 vN, vCol, vW; varying float vFog, vDist; varying vec2 vUV;
vec3 turn(vec3 p){
  float cp = cos(uPitch), sp = sin(uPitch); p = vec3(p.x, p.y*cp - p.z*sp, p.y*sp + p.z*cp);
  float cr = cos(uRoll), sr = sin(uRoll); p = vec3(p.x*cr - p.y*sr, p.x*sr + p.y*cr, p.z);
  float c = cos(uYaw), s = sin(uYaw); return vec3(p.x*c + p.z*s, p.y, -p.x*s + p.z*c);
}
void main(){
  vec3 q = aPos; if (uWave.y > 0.0) { float k = clamp(-aPos.z / 0.44, 0.0, 1.0); q.x += sin(aPos.z * 15.0 + uWave.x) * uWave.y * k; q.y += sin(aPos.z * 9.0 + uWave.x * 0.7) * 0.02 * k - 0.05 * k * k; }
  vec3 w = turn(q * uScale) + uOff;
  if (uMat == 5.0) w += uRight * aOff.x + vec3(0.0, aOff.y, 0.0); // trees always face the camera
  vW = w; vDist = length(w - uCam); gl_Position = uProj * uView * vec4(w, 1.0);
  vN = turn(aNrm); vCol = aCol; vUV = aUV; float f = vDist / uFogF; vFog = 1.0 - exp(-f * f);
}`;
const FS = `
#ifdef GL_FRAGMENT_PRECISION_HIGH
precision highp float;
#else
precision mediump float;
#endif
varying vec3 vN, vCol, vW; varying float vFog, vDist; varying vec2 vUV;
uniform vec3 uLight, uFogCol, uTint, uCam; uniform float uGloss, uAlpha, uMat, uHalf; uniform sampler2D uTex, uNoise;
void main(){
  vec3 n = normalize(vN), base = vCol * uTint; float a = uAlpha;
  if (uMat > 7.5) { vec2 q = vUV * 2.0 - 1.0; gl_FragColor = vec4(mix(base, uFogCol, vFog), a * smoothstep(1.0, 0.0, dot(q, q))); return; } // soft round sprite
  if (uMat > 6.5) { gl_FragColor = vec4(0.05, 0.06, 0.08, texture2D(uTex, vUV).a * a * (1.0 - vFog)); return; } // shadow on the ground
  if (uMat > 5.5) { vec4 t = texture2D(uTex, vUV); if (t.a < 0.5) discard; base *= t.rgb / t.a; }
  else if (uMat > 4.5) { vec4 t = texture2D(uTex, vUV); if (t.a < 0.42) discard; gl_FragColor = vec4(mix(t.rgb / t.a * base, uFogCol, vFog), 1.0); return; }
  else if (uMat > 2.5) {
    vec3 big = texture2D(uNoise, vW.xz * 0.011).rgb, mid = texture2D(uNoise, vW.xz * 0.083).rgb, fine = texture2D(uNoise, vW.xz * 0.61).rgb;
    float near = 1.0 - smoothstep(10.0, 60.0, vDist);
    if (uMat > 3.5) { // field: rows of a crop
      float row = sin(vUV.x * 6.5 + (mid.r - 0.5) * 1.5), far = 1.0 - smoothstep(15.0, 90.0, vDist);
      base *= 0.72 + 0.34 * big.r + 0.3 * mid.b + (0.2 * row * vUV.y * far) + (fine.g - 0.5) * 0.7 * near;
      base = mix(base, base.gbr * vec3(1.05, 0.95, 0.6), (big.g - 0.5) * 0.25);
    } else { // the road across its whole width: asphalt, worn paint, gravel, grass. vUV = metres from the middle, metres along
      float d = abs(vUV.x), s = vUV.y, soft = 0.03 + vDist * 0.0022;
      vec3 tar = vec3(0.285, 0.285, 0.295) * (0.8 + 0.2 * big.g + 0.26 * mid.b + (fine.g - 0.5) * 0.55 * near);
      tar *= 1.0 - 0.16 * smoothstep(1.5, 0.2, abs(d - 2.6)) * (0.6 + 0.8 * mid.r); // where the tyres run
      tar = mix(tar, tar * 0.72, smoothstep(0.66, 0.69, big.b)); // patches
      float crack = smoothstep(0.012, 0.0, abs(mid.r - 0.5)) * near * smoothstep(0.45, 0.6, big.r); tar *= 1.0 - 0.45 * crack;
      float edge = 1.0 - smoothstep(0.09, 0.09 + soft, abs(d - uHalf + 0.5)), dash = (1.0 - smoothstep(0.08, 0.08 + soft, d)) * step(fract(s / 9.0), 0.42);
      tar = mix(tar, vec3(0.86, 0.85, 0.81), max(edge, dash) * (0.55 + 0.45 * smoothstep(0.3, 0.55, mid.b)));
      float t = d - uHalf + (mid.b - 0.5) * 1.3;
      vec3 gravel = vec3(0.56, 0.48, 0.37) * (0.78 + 0.3 * mid.b + (fine.g - 0.5) * 0.9 * near);
      vec3 grass = mix(vec3(0.30, 0.37, 0.14), vec3(0.57, 0.52, 0.27), smoothstep(0.3, 0.72, big.r * 0.6 + mid.b * 0.4)) * (0.68 + 0.4 * mid.r + (fine.g - 0.5) * 1.1 * near);
      base = mix(tar, gravel, smoothstep(-0.12, 0.2, t)); base = mix(base, grass, smoothstep(0.7, 3.2, t + (big.b - 0.5) * 4.0 + (fine.r - 0.5) * 2.0 * near));
    }
  }
  bool painted = uMat > 1.5 && uMat < 2.5; if (painted) { vec4 t = texture2D(uTex, vUV); base = t.rgb + uTint * (1.0 - t.a); } // paint over the body colour
  float sun = max(dot(n, uLight), 0.0);
  vec3 col = base * (mix(vec3(0.34, 0.33, 0.30), vec3(0.50, 0.56, 0.66), n.y * 0.5 + 0.5) + vec3(0.86, 0.78, 0.64) * sun);
  if (uGloss > 0.0) {
    vec3 v = normalize(uCam - vW), h = normalize(uLight + v); col += vec3(1.0, 0.93, 0.8) * 0.7 * pow(max(dot(n, h), 0.0), painted ? 90.0 : 30.0) * uGloss;
    if (painted) { // lacquer and glass mirror the field, the bright horizon and the sky
      vec3 rf = reflect(-v, n); float fr = 0.06 + 0.6 * pow(1.0 - max(dot(n, v), 0.0), 4.0), clouds = texture2D(uNoise, rf.xz * 0.35).b;
      vec3 sky = mix(vec3(0.92, 0.90, 0.84), vec3(0.36, 0.56, 0.82), smoothstep(0.03, 0.75, rf.y)) + 0.25 * smoothstep(0.5, 0.75, clouds);
      col = mix(col, mix(vec3(0.20, 0.21, 0.15), sky, smoothstep(-0.06, 0.05, rf.y)), fr * uGloss);
    }
  }
  gl_FragColor = vec4(mix(col, uFogCol, vFog), a);
}`;
const SKY_VS = `attribute vec2 aP; varying vec2 vP; void main(){ vP = aP; gl_Position = vec4(aP, 0.99, 1.0); }`;
const SKY_FS = `
precision mediump float;
varying vec2 vP; uniform vec3 uR, uU, uF, uSun, uFogCol; uniform vec2 uTan; uniform sampler2D uNoise; uniform float uT;
void main(){
  vec3 d = normalize(uF + uR * vP.x * uTan.x + uU * vP.y * uTan.y); float y = max(d.y, 0.0);
  vec3 c = mix(uFogCol, vec3(0.50, 0.69, 0.89), smoothstep(0.0, 0.22, y)); c = mix(c, vec3(0.20, 0.42, 0.74), smoothstep(0.15, 0.85, y));
  float s = max(dot(d, uSun), 0.0); c += vec3(1.0, 0.82, 0.55) * (0.22 * pow(s, 8.0) + 0.9 * pow(s, 900.0));
  vec2 p = d.xz / (y + 0.16); float q = texture2D(uNoise, p * 0.045 + uT * 0.0006).r * 0.62 + texture2D(uNoise, p * 0.16 + uT * 0.001).b * 0.38;
  float cl = smoothstep(0.52, 0.72, q) * smoothstep(0.03, 0.16, y); c = mix(c, mix(vec3(0.80, 0.83, 0.88), vec3(1.0, 0.98, 0.94), smoothstep(0.55, 0.8, q)), cl * 0.85);
  gl_FragColor = vec4(c, 1.0);
}`;

function compile(gl, vs, fs) {
  const mk = (t, s) => { const sh = gl.createShader(t); gl.shaderSource(sh, s); gl.compileShader(sh); if (!gl.getShaderParameter(sh, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(sh)); return sh; };
  const p = gl.createProgram(); gl.attachShader(p, mk(gl.VERTEX_SHADER, vs)); gl.attachShader(p, mk(gl.FRAGMENT_SHADER, fs)); gl.linkProgram(p);
  if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(p));
  const U = {}, n = gl.getProgramParameter(p, gl.ACTIVE_UNIFORMS); for (let i = 0; i < n; i++) { const u = gl.getActiveUniform(p, i).name; U[u] = gl.getUniformLocation(p, u); }
  return { p, U };
}
function persp(fovy, asp, n, f) { const t = 1 / Math.tan(fovy / 2); return new Float32Array([t / asp, 0, 0, 0, 0, t, 0, 0, 0, 0, (f + n) / (n - f), -1, 0, 0, (2 * f * n) / (n - f), 0]); }
/** Noise that tiles: r and g, b are three different mixes of coarse and fine. */
function noisePicture(S = 256) {
  const c = document.createElement("canvas"); c.width = c.height = S; const g = c.getContext("2d"), im = g.createImageData(S, S), sm = (t) => t * t * (3 - 2 * t);
  const layer = (n, seed) => { const v = new Float32Array(n * n); for (let i = 0; i < n * n; i++) { const s = Math.sin(i * 91.7 + seed * 47.3) * 43758.5453; v[i] = s - Math.floor(s); } return (x, y) => { const u = (x / S) * n, w = (y / S) * n, i = Math.floor(u), j = Math.floor(w), a = sm(u - i), b = sm(w - j), at = (p, q) => v[((q % n) * n) + (p % n)]; return (at(i, j) * (1 - a) + at(i + 1, j) * a) * (1 - b) + (at(i, j + 1) * (1 - a) + at(i + 1, j + 1) * a) * b; }; };
  const mix3 = (list) => { const L = list.map(([n, w], i) => [layer(n, n + i * 13), w]), sum = list.reduce((a, [, w]) => a + w, 0); return (x, y) => L.reduce((a, [f, w]) => a + f(x, y) * w, 0) / sum; };
  const ch = [mix3([[5, 1], [11, 0.5], [23, 0.28], [47, 0.14]]), mix3([[128, 1], [64, 0.5]]), mix3([[9, 1], [21, 0.8], [53, 0.6], [101, 0.4]])];
  for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) { const o = (y * S + x) * 4; for (let k = 0; k < 3; k++) im.data[o + k] = Math.max(0, Math.min(255, ((ch[k](x, y) - 0.5) * 1.5 + 0.5) * 255)); im.data[o + 3] = 255; }
  g.putImageData(im, 0, 0); return c;
}

export function createRenderer(canvas) {
  const gl = canvas.getContext("webgl", { antialias: true, alpha: false, powerPreference: "high-performance" });
  if (!gl) throw new Error("no webgl");
  const { p: prog, U } = compile(gl, VS, FS), { p: sky, U: SU } = compile(gl, SKY_VS, SKY_FS);
  const A = {}; for (const n of ["aPos", "aNrm", "aOff", "aCol", "aUV"]) A[n] = gl.getAttribLocation(prog, n);
  const skyBuf = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, skyBuf); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
  const skyA = gl.getAttribLocation(sky, "aP");
  const R = { gl, canvas, width: 1, height: 1, dpr: 1, camPos: [0, 3, 0], fwd: [0, 0, 1], lastMesh: null, calls: 0, tris: 0, time: 0 };

  R.resize = (w, h, scale) => {
    R.dpr = Math.min(2, (window.devicePixelRatio || 1)) * scale;
    R.width = Math.max(2, Math.round(w * R.dpr)); R.height = Math.max(2, Math.round(h * R.dpr));
    canvas.width = R.width; canvas.height = R.height; gl.viewport(0, 0, R.width, R.height);
  };
  R.upload = (mb) => {
    const data = new Float32Array(mb.v.length * 14);
    mb.v.forEach((q, i) => data.set([...q.p, ...q.n, ...(q.o || [0, 0, 0]), ...q.c, q.u ? q.u[0] : 0, q.u ? q.u[1] : 0], i * 14));
    const buf = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, buf); gl.bufferData(gl.ARRAY_BUFFER, data, gl.STATIC_DRAW);
    return { buf, count: mb.v.length };
  };
  R.texture = (canvas2d, pre = false, repeat = false) => { // width and height must be powers of two
    const t = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, t);
    gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, pre);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, canvas2d); gl.generateMipmap(gl.TEXTURE_2D);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    const w = repeat ? gl.REPEAT : gl.CLAMP_TO_EDGE; gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, w); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, w);
    return t;
  };
  /** textured quad mesh facing +z (uv 0..1) */
  R.quadMesh = (w, h) => {
    const mb = new MB(); const P = [[-w, -h, 0, 1], [w, -h, 1, 1], [w, h, 1, 0], [-w, h, 0, 0]];
    for (const i of [0, 1, 2, 0, 2, 3]) mb.v.push({ p: [P[i][0], P[i][1], 0], n: [0, 0, 1], c: [1, 1, 1], u: [P[i][2], P[i][3]] });
    return R.upload(mb);
  };
  const noise = R.texture(noisePicture(), false, true); gl.activeTexture(gl.TEXTURE1); gl.bindTexture(gl.TEXTURE_2D, noise); gl.activeTexture(gl.TEXTURE0);
  /** env: { fog: colour of the horizon, far: distance at which things fade into it, flat: draw no sky } */
  R.begin = (cam, env) => {
    const { pos, target, fov } = cam, asp = R.width / R.height, f = norm(sub(target, pos)), x = norm(cross(f, [0, 1, 0])), y = cross(x, f), z = [-f[0], -f[1], -f[2]];
    R.camPos = pos; R.fwd = f; R.right = x; R.up = y;
    const view = new Float32Array([x[0], y[0], z[0], 0, x[1], y[1], z[1], 0, x[2], y[2], z[2], 0, -dot(x, pos), -dot(y, pos), -dot(z, pos), 1]);
    gl.clearColor(env.fog[0], env.fog[1], env.fog[2], 1); gl.depthMask(true); gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
    for (let i = 0; i < 8; i++) gl.disableVertexAttribArray(i);
    if (!env.flat) {
      gl.disable(gl.DEPTH_TEST); gl.disable(gl.CULL_FACE); gl.disable(gl.BLEND); gl.useProgram(sky); gl.bindBuffer(gl.ARRAY_BUFFER, skyBuf);
      gl.enableVertexAttribArray(skyA); gl.vertexAttribPointer(skyA, 2, gl.FLOAT, false, 0, 0); const t = Math.tan(fov / 2);
      gl.uniform3fv(SU.uR, x); gl.uniform3fv(SU.uU, y); gl.uniform3fv(SU.uF, f); gl.uniform2f(SU.uTan, t * asp, t); gl.uniform3fv(SU.uSun, SUN); gl.uniform3fv(SU.uFogCol, env.fog); gl.uniform1i(SU.uNoise, 1); gl.uniform1f(SU.uT, R.time);
      gl.drawArrays(gl.TRIANGLES, 0, 3); gl.disableVertexAttribArray(skyA);
    }
    gl.useProgram(prog); gl.enable(gl.DEPTH_TEST); gl.depthFunc(gl.LEQUAL); gl.enable(gl.CULL_FACE); gl.enable(gl.BLEND); gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
    gl.uniformMatrix4fv(U.uProj, false, persp(fov, asp, 0.5, 1100)); gl.uniformMatrix4fv(U.uView, false, view);
    gl.uniform3fv(U.uCam, pos); gl.uniform3fv(U.uRight, x); gl.uniform3fv(U.uLight, SUN); gl.uniform3fv(U.uFogCol, env.fog); gl.uniform1f(U.uFogF, env.far); gl.uniform1f(U.uHalf, env.half || 8); gl.uniform1i(U.uTex, 0); gl.uniform1i(U.uNoise, 1);
    R.lastMesh = null; R.calls = R.tris = 0;
  };
  /** Is a ball in front of the camera at all? */
  R.sees = (x, z, r = 4) => (x - R.camPos[0]) * R.fwd[0] + (z - R.camPos[2]) * R.fwd[2] > -r;
  const ID = [1, 1, 1];
  /** o: x, y, z, yaw, roll, pitch, s or sx/sy/sz, tint, alpha, gloss, mat (from MAT), tex, wave. paint = short for a painted car body. */
  R.draw = (m, o = {}) => {
    if (R.lastMesh !== m) { R.lastMesh = m; gl.bindBuffer(gl.ARRAY_BUFFER, m.buf); for (const [n, size, off] of [["aPos", 3, 0], ["aNrm", 3, 12], ["aOff", 3, 24], ["aCol", 3, 36], ["aUV", 2, 48]]) if (A[n] >= 0) { gl.enableVertexAttribArray(A[n]); gl.vertexAttribPointer(A[n], size, gl.FLOAT, false, 56, off); } }
    const mat = o.paint ? MAT.paint : o.mat || 0, tex = o.paint || o.tex, t = o.tint || ID, flat = mat === MAT.shade || mat === MAT.glow;
    gl.uniform3f(U.uOff, o.x || 0, o.y || 0, o.z || 0); gl.uniform3f(U.uScale, o.sx ?? o.s ?? 1, o.sy ?? o.s ?? 1, o.sz ?? o.s ?? 1);
    gl.uniform1f(U.uYaw, o.yaw || 0); gl.uniform1f(U.uRoll, o.roll || 0); gl.uniform1f(U.uPitch, o.pitch || 0);
    gl.uniform1f(U.uMat, mat); gl.uniform1f(U.uGloss, o.gloss ?? 0.5); gl.uniform3f(U.uTint, t[0], t[1], t[2]); gl.uniform1f(U.uAlpha, o.alpha ?? 1);
    if (tex) gl.bindTexture(gl.TEXTURE_2D, tex); gl.uniform2f(U.uWave, o.wave ? o.wave[0] : 0, o.wave ? o.wave[1] : 0);
    if (flat) gl.depthMask(false); if (o.both || mat === MAT.leaf) gl.disable(gl.CULL_FACE);
    gl.drawArrays(gl.TRIANGLES, 0, m.count); R.calls++; R.tris += m.count / 3;
    if (flat) gl.depthMask(true); if (o.both || mat === MAT.leaf) gl.enable(gl.CULL_FACE);
  };
  return R;
}
