// Tiny WebGL renderer: low-poly meshes built in code, cel (3-tone) shading with halftone dots in the shadows,
// inverted-hull ink outlines, fog, a vertex-shader road bend. No dependencies.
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

const VS = `
attribute vec3 aPos; attribute vec3 aNrm; attribute vec3 aHull; attribute vec3 aCol; attribute vec2 aUV;
uniform mat4 uProj, uView; uniform vec3 uOff; uniform vec3 uScale; uniform float uYaw, uRoll, uHull, uCarZ, uDir; uniform vec2 uBend; uniform vec3 uCam;
uniform float uFogN, uFogF;
varying vec3 vN; varying vec3 vCol; varying float vFog; varying vec2 vUV;
vec3 xf(vec3 p){
  p *= uScale;
  float cr = cos(uRoll), sr = sin(uRoll); p = vec3(p.x*cr - p.y*sr, p.x*sr + p.y*cr, p.z);
  float c = cos(uYaw), s = sin(uYaw); return vec3(p.x*c + p.z*s, p.y, -p.x*s + p.z*c) + uOff;
}
vec3 nx(vec3 n){
  float cr = cos(uRoll), sr = sin(uRoll); n = vec3(n.x*cr - n.y*sr, n.x*sr + n.y*cr, n.z);
  float c = cos(uYaw), s = sin(uYaw); return vec3(n.x*c + n.z*s, n.y, -n.x*s + n.z*c);
}
void main(){
  vec3 w = xf(aPos);
  float dist = length(w - uCam);
  if (uHull > 0.0) w += nx(aHull) * uHull * (0.55 + dist * 0.07);
  float d = max(0.0, (w.z - uCarZ) * uDir);
  w.x += uBend.x * d * d; w.y -= uBend.y * d * d;
  vec4 v = uView * vec4(w, 1.0);
  gl_Position = uProj * v;
  vN = nx(aNrm); vCol = aCol; vUV = aUV;
  vFog = clamp((dist - uFogN) / (uFogF - uFogN), 0.0, 1.0);
}`;
const FS = `
#ifdef GL_FRAGMENT_PRECISION_HIGH
precision highp float;
#else
precision mediump float;
#endif
varying vec3 vN; varying vec3 vCol; varying float vFog; varying vec2 vUV;
uniform vec3 uLight, uFogCol, uTint, uShadeTone; uniform float uDot, uPass, uAlpha, uFlash; uniform sampler2D uTex; uniform float uUseTex;
void main(){
  if (uPass > 0.5) { gl_FragColor = vec4(mix(vec3(0.075,0.045,0.05), uFogCol, vFog * 0.85), 1.0); return; }
  vec3 base = vCol * uTint;
  if (uUseTex > 0.5) { vec4 t = texture2D(uTex, vUV); base = t.rgb; gl_FragColor = vec4(mix(base, uFogCol, vFog * 0.9), 1.0); return; }
  float nd = dot(normalize(vN), uLight);
  vec3 col;
  float r = 0.0;
  if (nd > 0.28) col = base * 1.1 + vec3(0.06, 0.035, 0.0);
  else if (nd > -0.2) { col = base * 0.84; r = 0.0; }
  else { col = base * 0.55 * uShadeTone; r = 0.42; }
  if (nd <= 0.28 && nd > -0.2) r = 0.2;
  if (r > 0.0) {
    vec2 g = gl_FragCoord.xy / uDot; g = vec2(g.x + g.y, g.x - g.y) * 0.7071;
    vec2 f = fract(g) - 0.5;
    if (length(f) < r * (1.0 - vFog)) col *= 0.62;
  }
  col = mix(col, vec3(1.0, 0.95, 0.8), uFlash);
  col = mix(col, uFogCol, vFog * 0.92);
  gl_FragColor = vec4(col, uAlpha);
}`;
const SKY_VS = `attribute vec2 aP; varying vec2 vP; void main(){ vP = aP; gl_Position = vec4(aP, 0.99, 1.0); }`;
const SKY_FS = `
precision highp float;
varying vec2 vP;
uniform float uHorizon, uAspect, uSunX, uSunY; uniform vec3 uTop, uMid, uLow, uSun; uniform float uDot;
void main(){
  float y = (vP.y * 0.5 + 0.5);
  float h = uHorizon;
  float t = clamp((y - h) / (1.0 - h), 0.0, 1.0);
  vec3 col = t < 0.14 ? uLow : (t < 0.38 ? uMid : uTop);
  // halftone band edge
  vec2 g = gl_FragCoord.xy / uDot; g = vec2(g.x + g.y, g.x - g.y) * 0.7071;
  float e1 = abs(t - 0.14), e2 = abs(t - 0.38);
  float edge = min(e1, e2);
  if (edge < 0.035 && length(fract(g) - 0.5) < (0.035 - edge) * 11.0) col = (t < 0.14 || (t > 0.14 && t < 0.38 && e2 > e1)) ? uMid : uTop;
  vec2 d = vec2((vP.x * 0.5 * uAspect) - uSunX, y - uSunY);
  float sd = length(d);
  if (sd < 0.105) col = vec3(0.07,0.045,0.05);
  if (sd < 0.092) col = uSun;
  gl_FragColor = vec4(col, 1.0);
}`;

function compile(gl, vs, fs) {
  const mk = (t, s) => { const sh = gl.createShader(t); gl.shaderSource(sh, s); gl.compileShader(sh); if (!gl.getShaderParameter(sh, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(sh)); return sh; };
  const p = gl.createProgram(); gl.attachShader(p, mk(gl.VERTEX_SHADER, vs)); gl.attachShader(p, mk(gl.FRAGMENT_SHADER, fs)); gl.linkProgram(p);
  if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(p));
  return p;
}
function persp(fovy, asp, n, f) { const t = 1 / Math.tan(fovy / 2); return new Float32Array([t / asp, 0, 0, 0, 0, t, 0, 0, 0, 0, (f + n) / (n - f), -1, 0, 0, (2 * f * n) / (n - f), 0]); }
function lookAt(e, c) {
  const z = norm(sub(e, c)), x = norm(cross([0, 1, 0], z)), y = cross(z, x);
  return new Float32Array([x[0], y[0], z[0], 0, x[1], y[1], z[1], 0, x[2], y[2], z[2], 0, -dot(x, e), -dot(y, e), -dot(z, e), 1]);
}

export function createRenderer(canvas) {
  const gl = canvas.getContext("webgl", { antialias: true, alpha: false, powerPreference: "high-performance" });
  if (!gl) throw new Error("no webgl");
  const prog = compile(gl, VS, FS), sky = compile(gl, SKY_VS, SKY_FS);
  const A = { pos: gl.getAttribLocation(prog, "aPos"), nrm: gl.getAttribLocation(prog, "aNrm"), hull: gl.getAttribLocation(prog, "aHull"), col: gl.getAttribLocation(prog, "aCol"), uv: gl.getAttribLocation(prog, "aUV") };
  const U = {}; for (const n of ["uProj", "uView", "uOff", "uScale", "uYaw", "uRoll", "uHull", "uCarZ", "uDir", "uBend", "uCam", "uFogN", "uFogF", "uLight", "uFogCol", "uTint", "uShadeTone", "uDot", "uPass", "uAlpha", "uFlash", "uTex", "uUseTex"]) U[n] = gl.getUniformLocation(prog, n);
  const SU = {}; for (const n of ["uHorizon", "uAspect", "uSunX", "uSunY", "uTop", "uMid", "uLow", "uSun", "uDot"]) SU[n] = gl.getUniformLocation(sky, n);
  const skyBuf = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, skyBuf); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
  const skyA = gl.getAttribLocation(sky, "aP");
  const R = { gl, canvas, width: 1, height: 1, dpr: 1, view: null, camPos: [0, 3, 0], lastMesh: null, calls: 0 };
  const frame = { light: norm([-0.6, 0.65, 0.4]), fogCol: [0.93, 0.74, 0.62], shade: [1, 0.92, 1.05] };

  R.resize = (w, h, scale) => {
    R.dpr = Math.min(2, (window.devicePixelRatio || 1)) * scale;
    R.width = Math.max(2, Math.round(w * R.dpr)); R.height = Math.max(2, Math.round(h * R.dpr));
    canvas.width = R.width; canvas.height = R.height; gl.viewport(0, 0, R.width, R.height);
  };
  R.upload = (mb, opts = {}) => {
    const v = mb.v, key = (p) => Math.round(p[0] * 200) + "," + Math.round(p[1] * 200) + "," + Math.round(p[2] * 200);
    const acc = new Map();
    for (const q of v) { const k = key(q.p); const a = acc.get(k) || [0, 0, 0]; a[0] += q.n[0]; a[1] += q.n[1]; a[2] += q.n[2]; acc.set(k, a); }
    const data = new Float32Array(v.length * 14);
    v.forEach((q, i) => { const h = norm(acc.get(key(q.p))); data.set([...q.p, ...q.n, ...h, ...q.c, q.u ? q.u[0] : 0, q.u ? q.u[1] : 0], i * 14); });
    const buf = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, buf); gl.bufferData(gl.ARRAY_BUFFER, data, gl.STATIC_DRAW);
    return { buf, count: v.length };
  };
  R.texture = (canvas2d) => {
    const t = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, t);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, canvas2d);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    return t;
  };
  /** textured quad mesh facing +z (uv 0..1) */
  R.quadMesh = (w, h) => {
    const mb = new MB(); const P = [[-w, -h, 0, 0, 1], [w, -h, 0, 1, 1], [w, h, 0, 1, 0], [-w, h, 0, 0, 0]];
    const mk = (i) => ({ p: [P[i][0], P[i][1], 0], n: [0, 0, 1], c: [1, 1, 1], u: [P[i][3], P[i][4]] });
    mb.v.push(mk(0), mk(1), mk(2), mk(0), mk(2), mk(3));
    return R.upload(mb);
  };
  R.begin = (cam, env) => {
    const { pos, target, fov, bend, carZ } = cam; const dir = cam.dir ?? -1;
    R.camPos = pos;
    gl.clearColor(env.fog[0], env.fog[1], env.fog[2], 1); gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
    const asp = R.width / R.height;
    const proj = persp(fov, asp, 0.5, 220), view = lookAt(pos, target);
    // sky
    const fwd = norm(sub(target, pos));
    const horizonY = 0.5 - Math.tan(Math.asin(fwd[1])) / (2 * Math.tan(fov / 2));
    gl.disable(gl.DEPTH_TEST); gl.disable(gl.CULL_FACE); gl.disable(gl.BLEND);
    gl.useProgram(sky);
    gl.bindBuffer(gl.ARRAY_BUFFER, skyBuf);
    for (let i = 0; i < 8; i++) gl.disableVertexAttribArray(i);
    gl.enableVertexAttribArray(skyA); gl.vertexAttribPointer(skyA, 2, gl.FLOAT, false, 0, 0);
    gl.uniform1f(SU.uHorizon, Math.max(0.05, Math.min(0.95, horizonY))); gl.uniform1f(SU.uAspect, asp);
    gl.uniform1f(SU.uSunX, env.sunX - (cam.pos[0]) * 0.004); gl.uniform1f(SU.uSunY, env.sunY);
    gl.uniform3fv(SU.uTop, env.skyTop); gl.uniform3fv(SU.uMid, env.skyMid); gl.uniform3fv(SU.uLow, env.skyLow); gl.uniform3fv(SU.uSun, env.sun);
    gl.uniform1f(SU.uDot, 5 * R.dpr);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    gl.disableVertexAttribArray(skyA);
    // scene
    gl.useProgram(prog);
    gl.enable(gl.DEPTH_TEST); gl.enable(gl.CULL_FACE); gl.enable(gl.BLEND); gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
    gl.uniformMatrix4fv(U.uProj, false, proj); gl.uniformMatrix4fv(U.uView, false, view);
    gl.uniform3fv(U.uCam, pos); gl.uniform1f(U.uCarZ, carZ); gl.uniform1f(U.uDir, dir); R.proj = proj; R.viewM = view; R.bend = bend; R.carZ = carZ; R.dir = dir; gl.uniform2fv(U.uBend, bend);
    gl.uniform3fv(U.uLight, frame.light); gl.uniform3fv(U.uFogCol, env.fog); gl.uniform3fv(U.uShadeTone, env.shade);
    gl.uniform1f(U.uFogN, env.fogN); gl.uniform1f(U.uFogF, env.fogF); gl.uniform1f(U.uDot, 5.5 * R.dpr); gl.uniform1i(U.uTex, 0);
    R.lastMesh = null; R.calls = 0;
  };
  /** world point -> CSS pixels (same road bend as the shader); null if behind the camera */
  R.project = (p) => {
    let [x, y, z] = p; const d = Math.max(0, (z - R.carZ) * R.dir); x += R.bend[0] * d * d; y -= R.bend[1] * d * d;
    const v = R.viewM, q = R.proj, c = [0, 0, 0, 0];
    const vx = v[0] * x + v[4] * y + v[8] * z + v[12], vy = v[1] * x + v[5] * y + v[9] * z + v[13], vz = v[2] * x + v[6] * y + v[10] * z + v[14], vw = 1;
    const cx = q[0] * vx, cy = q[5] * vy, cw = -vz; if (cw <= 0.1) return null;
    const k = R.canvas.clientWidth / R.width * R.dpr;
    return { x: (cx / cw * 0.5 + 0.5) * R.canvas.clientWidth, y: (1 - (cy / cw * 0.5 + 0.5)) * R.canvas.clientHeight };
  };
  const bindMesh = (m) => {
    if (R.lastMesh === m) return; R.lastMesh = m;
    gl.bindBuffer(gl.ARRAY_BUFFER, m.buf);
    for (const [a, size, off] of [[A.pos, 3, 0], [A.nrm, 3, 12], [A.hull, 3, 24], [A.col, 3, 36], [A.uv, 2, 48]]) { gl.enableVertexAttribArray(a); gl.vertexAttribPointer(a, size, gl.FLOAT, false, 56, off); }
  };
  const ID = [1, 1, 1];
  R.draw = (m, o = {}) => {
    bindMesh(m);
    gl.uniform3f(U.uOff, o.x || 0, o.y || 0, o.z || 0);
    gl.uniform3f(U.uScale, o.sx ?? o.s ?? 1, o.sy ?? o.s ?? 1, o.sz ?? o.s ?? 1);
    gl.uniform1f(U.uYaw, o.yaw || 0); gl.uniform1f(U.uRoll, o.roll || 0);
    const t = o.tint || ID; gl.uniform3f(U.uTint, t[0], t[1], t[2]);
    gl.uniform1f(U.uAlpha, o.alpha ?? 1); gl.uniform1f(U.uFlash, o.flash || 0); gl.uniform1f(U.uUseTex, 0);
    const dz = Math.hypot((o.x || 0) - R.camPos[0], (o.z || 0) - R.camPos[2]);
    if (o.outline !== false && dz < (o.outlineFar || 60)) {
      gl.cullFace(gl.FRONT); gl.uniform1f(U.uPass, 1); gl.uniform1f(U.uHull, o.hull || 0.055);
      gl.drawArrays(gl.TRIANGLES, 0, m.count); gl.cullFace(gl.BACK); R.calls++;
    }
    gl.uniform1f(U.uPass, 0); gl.uniform1f(U.uHull, 0);
    gl.drawArrays(gl.TRIANGLES, 0, m.count); R.calls++;
  };
  R.drawTex = (m, tex, o = {}) => {
    bindMesh(m); gl.bindTexture(gl.TEXTURE_2D, tex);
    gl.uniform3f(U.uOff, o.x || 0, o.y || 0, o.z || 0); gl.uniform3f(U.uScale, o.s || 1, o.s || 1, o.s || 1);
    gl.uniform1f(U.uYaw, o.yaw || 0); gl.uniform1f(U.uRoll, 0); gl.uniform3f(U.uTint, 1, 1, 1);
    gl.uniform1f(U.uAlpha, 1); gl.uniform1f(U.uFlash, 0); gl.uniform1f(U.uUseTex, 1); gl.uniform1f(U.uPass, 0); gl.uniform1f(U.uHull, 0);
    gl.drawArrays(gl.TRIANGLES, 0, m.count); gl.uniform1f(U.uUseTex, 0); R.calls++;
  };
  return R;
}
