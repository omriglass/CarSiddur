// Tiny WebGL renderer, grown from the runner's (games/runner/gl.js). Meshes are made in code; ground, trees and sky are public
// domain photographs (img/CREDITS.md), broken up with noise so that nothing repeats visibly. Evening light, a damp road that
// mirrors what stands beside it, then bloom, light shafts and colour grading over the finished picture. No dependencies.
export const rgb = (h) => [((h >> 16) & 255) / 255, ((h >> 8) & 255) / 255, (h & 255) / 255];

const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const norm = (a) => {
  const l = Math.hypot(a[0], a[1], a[2]) || 1;
  return [a[0] / l, a[1] / l, a[2] / l];
};

/** Mesh builder: every primitive is oriented automatically (faces point away from its centre). */
export class MB {
  constructor() {
    this.v = [];
  }
  // a,b,c: positions. ctr: shape centre (orient outwards). hint: forced normal (flat decals). nrm: [na,nb,nc] smooth.
  tri(a, b, c, col, ctr, hint, nrm) {
    let n = norm(cross(sub(b, a), sub(c, a)));
    let flip = false;
    if (hint) flip = dot(n, hint) < 0;
    else if (ctr)
      flip = dot(n, sub([(a[0] + b[0] + c[0]) / 3, (a[1] + b[1] + c[1]) / 3, (a[2] + b[2] + c[2]) / 3], ctr)) < 0;
    if (flip) {
      [b, c] = [c, b];
      if (nrm) nrm = [nrm[0], nrm[2], nrm[1]];
      n = [-n[0], -n[1], -n[2]];
    }
    const nn = hint ? norm(hint) : n;
    const ns = nrm || [nn, nn, nn];
    this.v.push({ p: a, n: ns[0], c: col }, { p: b, n: ns[1], c: col }, { p: c, n: ns[2], c: col });
    return this;
  }
  quad(a, b, c, d, col, ctr, hint) {
    this.tri(a, b, c, col, ctr, hint);
    this.tri(a, c, d, col, ctr, hint);
    return this;
  }
  /** frustum/box: base at y0, height h, base half-extents (wb,db), top half-extents (wt,dt), top shifted by tz. */
  box(cx, y0, cz, wb, h, db, col, wt = wb, dt = db, tz = 0) {
    const c = (sx, sz, top) => (top ? [cx + sx * wt, y0 + h, cz + tz + sz * dt] : [cx + sx * wb, y0, cz + sz * db]);
    const ctr = [cx, y0 + h / 2, cz + tz / 2];
    const B = [c(-1, -1, 0), c(1, -1, 0), c(1, 1, 0), c(-1, 1, 0)],
      T = [c(-1, -1, 1), c(1, -1, 1), c(1, 1, 1), c(-1, 1, 1)];
    this.quad(B[0], B[1], B[2], B[3], col, ctr);
    this.quad(T[0], T[1], T[2], T[3], col, ctr);
    for (let i = 0; i < 4; i++) {
      const j = (i + 1) % 4;
      this.quad(B[i], B[j], T[j], T[i], col, ctr);
    }
    return this;
  }
  cyl(cx, cy, cz, r, len, col, axis = "y", rTop = r, seg = 8) {
    const P = (u, v, w) =>
      axis === "y" ? [cx + u, cy + w, cz + v] : axis === "x" ? [cx + w, cy + u, cz + v] : [cx + u, cy + v, cz + w];
    const ctr = [cx, cy, cz];
    for (let i = 0; i < seg; i++) {
      const a0 = (i / seg) * Math.PI * 2,
        a1 = ((i + 1) / seg) * Math.PI * 2;
      const c0 = Math.cos(a0),
        s0 = Math.sin(a0),
        c1 = Math.cos(a1),
        s1 = Math.sin(a1);
      const p00 = P(c0 * r, s0 * r, -len / 2),
        p10 = P(c1 * r, s1 * r, -len / 2),
        p01 = P(c0 * rTop, s0 * rTop, len / 2),
        p11 = P(c1 * rTop, s1 * rTop, len / 2);
      const n0 = norm(sub(P(c0, s0, 0), ctr)),
        n1 = norm(sub(P(c1, s1, 0), ctr));
      const n0s = n0.map((x, k) => x),
        n1s = n1.map((x, k) => x);
      this.tri(p00, p10, p11, col, ctr, null, [n0s, n1s, n1s]);
      this.tri(p00, p11, p01, col, ctr, null, [n0s, n1s, n0s]);
      this.tri(P(0, 0, -len / 2), p00, p10, col, ctr);
      if (rTop > 0) this.tri(P(0, 0, len / 2), p01, p11, col, ctr);
    }
    return this;
  }
  sphere(cx, cy, cz, rx, ry, rz, col, lon = 8, lat = 5) {
    const ctr = [cx, cy, cz];
    const P = (i, j) => {
      const th = (j / lat) * Math.PI,
        ph = (i / lon) * Math.PI * 2;
      return [cx + Math.sin(th) * Math.cos(ph) * rx, cy + Math.cos(th) * ry, cz + Math.sin(th) * Math.sin(ph) * rz];
    };
    const N = (p) => norm([(p[0] - cx) / rx, (p[1] - cy) / ry, (p[2] - cz) / rz]);
    for (let j = 0; j < lat; j++)
      for (let i = 0; i < lon; i++) {
        const a = P(i, j),
          b = P(i + 1, j),
          c = P(i + 1, j + 1),
          d = P(i, j + 1);
        if (j > 0) this.tri(a, b, c, col, ctr, null, [N(a), N(b), N(c)]);
        if (j < lat - 1) this.tri(a, c, d, col, ctr, null, [N(a), N(c), N(d)]);
      }
    return this;
  }
  /** flat horizontal decal (no outline use), y fixed, normal override ny */
  flat(cx, y, cz, w, d, col, ny = 1) {
    return this.quad([cx - w, y, cz - d], [cx + w, y, cz - d], [cx + w, y, cz + d], [cx - w, y, cz + d], col, null, [
      0,
      ny,
      0,
    ]);
  }
  disc(cx, y, cz, rx, rz, col, seg = 10, ny = 1) {
    for (let i = 0; i < seg; i++) {
      const a = (i / seg) * 6.2832,
        b = ((i + 1) / seg) * 6.2832;
      this.tri(
        [cx, y, cz],
        [cx + Math.cos(a) * rx, y, cz + Math.sin(a) * rz],
        [cx + Math.cos(b) * rx, y, cz + Math.sin(b) * rz],
        col,
        null,
        [0, 1, 0],
        ny < 0
          ? [
              [0, -1, 0],
              [0, -1, 0],
              [0, -1, 0],
            ]
          : null,
      );
    }
    return this;
  }
  ring(cx, y, cz, r0, r1, col, seg = 16) {
    for (let i = 0; i < seg; i++) {
      const a = (i / seg) * 6.2832,
        b = ((i + 1) / seg) * 6.2832;
      this.quad(
        [cx + Math.cos(a) * r0, y, cz + Math.sin(a) * r0],
        [cx + Math.cos(a) * r1, y, cz + Math.sin(a) * r1],
        [cx + Math.cos(b) * r1, y, cz + Math.sin(b) * r1],
        [cx + Math.cos(b) * r0, y, cz + Math.sin(b) * r0],
        col,
        null,
        [0, 1, 0],
      );
    }
    return this;
  }
  /** vertical textured/plain quad facing +z */
  wall(cx, cy, cz, w, h, col) {
    return this.quad(
      [cx - w, cy - h, cz],
      [cx + w, cy - h, cz],
      [cx + w, cy + h, cz],
      [cx - w, cy + h, cz],
      col,
      null,
      [0, 0, 1],
    );
  }
}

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
};
export const SUN = norm([0.8, 0.375, 0.47]); // low, ahead of the start line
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

const VS = `
attribute vec3 aPos; attribute vec3 aNrm; attribute vec3 aOff; attribute vec3 aCol; attribute vec2 aUV;
uniform mat4 uProj, uView; uniform vec3 uOff, uScale, uCam, uRight, uLight, uFogCol, uFogSun; uniform float uYaw, uRoll, uPitch, uFogF, uFlip, uGround; uniform vec2 uWave;
varying vec3 vN, vCol, vW, vFogC; varying float vFog, vDist, vUp; varying vec2 vUV;
uniform highp sampler2D uLand; uniform vec4 uBox; uniform float uHigh; // ground heights of a real place: everything is built on flat ground and lifted here
uniform sampler2D uBank; uniform vec4 uBankBox; uniform float uBankH; // how much of the bank under the road there is at a place, 0 … 1 (a finer picture than the heights)
float bank(vec2 p){ return uHigh > 0.5 ? texture2D(uBank, (p - uBankBox.xy) * uBankBox.zw).r * uBankH : 0.0; }
float base(vec2 p){ return uHigh > 0.5 ? texture2D(uLand, (p - uBox.xy) * uBox.zw).r : 0.0; }
#if M == 11
#define ground base
#else
float ground(vec2 p){ return base(p) + bank(p); }
#endif
vec3 turn(vec3 p){
  float cp = cos(uPitch), sp = sin(uPitch); p = vec3(p.x, p.y*cp - p.z*sp, p.y*sp + p.z*cp);
  float cr = cos(uRoll), sr = sin(uRoll); p = vec3(p.x*cr - p.y*sr, p.x*sr + p.y*cr, p.z);
  float c = cos(uYaw), s = sin(uYaw); return vec3(p.x*c + p.z*s, p.y, -p.x*s + p.z*c);
}
void main(){
  vec3 q = aPos; if (uWave.y > 0.0) { float k = clamp(-aPos.z / 0.44, 0.0, 1.0); q.x += sin(aPos.z * 15.0 + uWave.x) * uWave.y * k; q.y += sin(aPos.z * 9.0 + uWave.x * 0.7) * 0.02 * k - 0.05 * k * k; }
  vec3 w = turn(q * uScale) + uOff; vec2 foot = w.xz;
#if M == 5
  w += uRight * aOff.x + vec3(0.0, aOff.y, 0.0); // trees always face the camera
#endif
#if M == 10
  w.xz -= uLight.xz / uLight.y * max(0.0, w.y - uGround); w.y = uGround + 0.04; foot = w.xz; // pressed flat along the sunlight = a shadow
#endif
#if M == 6 || M == 0
  foot += aOff.xz; // a house stands level: all of it is lifted by the ground under one point
#endif
  float g = ground(foot); vUp = w.y; vW = vec3(w.x, w.y + g, w.z); vec3 to = vW - uCam; vDist = length(to); gl_Position = uProj * uView * vec4(w.x, w.y * uFlip + g, w.z, 1.0);
  vN = turn(aNrm);
#if M == 3 || M == 11
  if (uHigh > 0.5) { vN = vec3(base(foot - vec2(9.0, 0.0)) - base(foot + vec2(9.0, 0.0)), 18.0, base(foot - vec2(0.0, 9.0)) - base(foot + vec2(0.0, 9.0)));
  #if M == 3
   vN.xz += 14.0 * vec2(bank(foot - vec2(1.2, 0.0)) - bank(foot + vec2(1.2, 0.0)), bank(foot - vec2(0.0, 1.2)) - bank(foot + vec2(0.0, 1.2)));
  #endif
  vN = normalize(vN); }
#endif
  vCol = aCol; vUV = aUV; float f = vDist / uFogF; vFog = 1.0 - exp(-f * f);
  vFogC = mix(uFogCol, uFogSun, pow(max(dot(to / vDist, normalize(vec3(uLight.x, 0.05, uLight.z))), 0.0), 4.0));
}`;
const PRE = `
#ifdef GL_FRAGMENT_PRECISION_HIGH
precision highp float;
#else
precision mediump float;
#endif
`;
const FS = `
varying vec3 vN, vCol, vW, vFogC; varying float vFog, vDist, vUp; varying vec2 vUV;
uniform sampler2D uMap; uniform vec4 uMapBox; uniform float uHigh;
uniform vec3 uLight, uTint, uCam; uniform float uGloss, uAlpha, uHalf, uTurn, uMirror, uDirt, uRoughA2C;
uniform sampler2D uTex, uNoise, uAsph, uGrass, uGreen, uGravel, uSoil, uEnv;
const vec3 SUNC = vec3(3.5, 2.55, 1.55), SKYC = vec3(0.50, 0.60, 0.80), EARTH = vec3(0.30, 0.25, 0.19);
vec3 film(vec3 x){ x *= 0.82; return sqrt(clamp(x * (2.51 * x + 0.03) / (x * (2.43 * x + 0.59) + 0.14), 0.0, 1.0)); }
vec3 env(vec3 d){ return texture2D(uEnv, vec2(atan(d.z, d.x) / 6.2831853 + uTurn, clamp(0.5 - asin(clamp(d.y, -1.0, 1.0)) / 3.14159265, 0.01, 0.99))).rgb; }
void out4(vec3 c, float a){ gl_FragColor = vec4(mix(c, vFogC, vFog), a); }
#if M == 3 || M == 11
/** The ground of a real place. The map picture says the colour and which way the rows run; photographs give it a surface. */
vec3 landAt(vec3 big, vec3 mid, vec3 dry, vec3 lush, out float rowed){
  vec2 p = vW.xz + (mid.rb - 0.5) * 3.0, uv = (p - uMapBox.xy) * uMapBox.zw; vec4 L = texture2D(uMap, uv); L.a = texture2D(uMap, (floor(uv * vec2(2048.0, 1024.0)) + 0.5) / vec2(2048.0, 1024.0)).a; // the direction of rows must not be blended between two fields
 
  vec2 q = floor(p / vec2(170.0, 120.0)); float h = fract(sin(dot(q, vec2(12.9898, 78.233))) * 43758.5453), out_ = smoothstep(0.0, 0.004, max(max(-uv.x, uv.x - 1.0), max(-uv.y, uv.y - 1.0))); // beyond the map: invented fields
  L = mix(L, vec4(mix(vec3(0.62, 0.55, 0.32), vec3(0.38, 0.42, 0.21), step(0.5, h)) * (0.85 + 0.3 * h), 0.0), out_);
  float top = max(L.r, max(L.g, L.b)), low = min(L.r, min(L.g, L.b)), grey = 1.0 - smoothstep(0.02, 0.06, top - low), far = 1.0 - smoothstep(12.0, 75.0, vDist), an = L.a * 3.14159; rowed = step(0.06, L.a);
  float row = sin(dot(p, vec2(cos(an), sin(an))) * 4.6 + (mid.r - 0.5) * 1.1); vec3 soil = texture2D(uSoil, vW.xz * 0.19).rgb, tone = L.rgb / max(0.2, dot(L.rgb, vec3(0.333)));
  vec3 crop = mix(dry, lush * vec3(0.9, 0.98, 0.8), smoothstep(-0.03, 0.1, L.g - L.r + (big.r - 0.5) * 0.22 + (mid.b - 0.5) * 0.12)); crop *= mix(vec3(1.0), tone, 0.35) * (0.6 + 0.75 * big.g) * (0.36 + 0.95 * dot(L.rgb, vec3(0.333)));
  vec3 c = mix(crop, mix(soil * tone, crop, smoothstep(-0.4, 0.3, row)), rowed * far * 0.8); return mix(c, vec3(0.2 + 0.75 * texture2D(uAsph, p * 0.24).r) * (0.75 + 0.4 * big.g) * (0.6 + top * 0.8), grey);
}
#endif
void main(){
  float a = uAlpha;
#if M == 8
  vec2 q = vUV * 2.0 - 1.0; gl_FragColor = vec4(mix(vCol * uTint, vFogC, vFog * 0.6), a * smoothstep(1.0, 0.0, dot(q, q))); // soft round sprite
#elif M == 7
  gl_FragColor = vec4(0.035, 0.035, 0.05, texture2D(uTex, vUV).a * a * vCol.r * (1.0 - vFog)); // shadow on the ground
#elif M == 10
  gl_FragColor = vec4(0.03, 0.03, 0.045, a * (1.0 - vFog));
#elif M == 9
  vec3 v = normalize(uCam - vW), n = normalize(vN); float r = 1.0 - abs(dot(n, v)); gl_FragColor = vec4(uTint + 0.5 * pow(r, 6.0), a * (0.1 + 0.9 * r * r * r)); // energy bubble
#elif M == 5
  vec4 t = texture2D(uTex, vUV), b = texture2D(uTex, vUV + vec2(0.0, 0.25)); if (t.a < 0.3) discard; // lit from the front, lit from behind
  vec2 to = normalize(uCam.xz - vW.xz), l = normalize(uLight.xz); float k = dot(to, l) * 0.5 + 0.5;
  vec3 c = mix(b.rgb / max(b.a, 0.05) * vec3(1.18, 1.02, 0.78), t.rgb / t.a * vec3(1.12, 1.0, 0.82), k) * vCol;
  out4(c, uRoughA2C > 0.5 ? clamp((t.a - 0.3) * 2.2, 0.0, 1.0) : 1.0);
#else
  vec3 n = normalize(vN), v = normalize(uCam - vW), base = vCol * uTint;
 #if M == 3 || M == 4 || M == 11
  vec3 big = texture2D(uNoise, vW.xz * 0.011).rgb, mid = texture2D(uNoise, vW.xz * 0.083).rgb; float near = 1.0 - smoothstep(12.0, 80.0, vDist);
  vec3 dry = mix(texture2D(uGrass, vW.xz * 0.21).rgb, texture2D(uGrass, vW.zx * 0.047).rgb, 0.45), lush = mix(texture2D(uGreen, vW.xz * 0.24).rgb, texture2D(uGreen, vW.zx * 0.053).rgb, 0.4);
 #endif
 #if M == 4 // a field: rows of a crop with soil between them
  float row = sin(vUV.x * 5.5 + (mid.r - 0.5) * 1.3), far = 1.0 - smoothstep(25.0, 130.0, vDist); vec3 soil = texture2D(uSoil, vW.xz * 0.19).rgb;
  vec3 crop = mix(dry * vec3(1.12, 1.0, 0.74), lush * vec3(0.86, 1.02, 0.72), smoothstep(0.0, 0.16, vCol.g - vCol.r)) * (0.65 + 0.7 * big.r) * (0.5 + 0.8 * vCol.g);
  crop = mix(crop, crop * crop * 1.6, vUV.y * 0.35); base = mix(crop, mix(soil, crop, smoothstep(-0.35, 0.35, row)), vUV.y * far * 0.85);
  n = normalize(n + vec3((mid.r - 0.5) * 0.5, 0.0, (mid.b - 0.5) * 0.5) + vec3(0.25 * cos(vUV.x * 5.5) * vUV.y * far, 0.0, 0.0));
  vec3 c = base * base; float s = max(dot(n, uLight), 0.0); out4(film(c * (SKYC * 0.8 + SUNC * s * 0.95)), 1.0);
 #elif M == 11
  float rowed; base = landAt(big, mid, dry, lush, rowed); n = normalize(vN + vec3((mid.r - 0.5) * 0.4, 0.0, (mid.b - 0.5) * 0.4)); vec3 c = base * base; float s = max(dot(n, uLight), 0.0); out4(film(c * (SKYC * 0.85 + SUNC * s * 0.95)), 1.0);
 #elif M == 3 // the road across its whole width: asphalt, worn paint, gravel, grass. vUV = metres from the middle, metres along; vCol = how much paint: all, edge lines, middle line
  float d = vCol.r < -0.5 ? 0.0 : abs(vUV.x), s = vUV.y, // vCol.r = -1: nothing but asphalt
    soft = 0.03 + vDist * 0.0022; vec3 A = texture2D(uAsph, vUV * 0.24).rgb, A2 = texture2D(uAsph, vUV.yx * 0.051).rgb;
  float lum = mix(A.r, A2.r, 0.4); vec3 tar = vec3(0.98, 0.98, 1.0) * (0.16 + lum * 0.72) * (0.82 + 0.3 * big.g);
  float wheel = smoothstep(1.4, 0.2, abs(d - 2.6)); tar *= 1.0 - 0.14 * wheel; tar = mix(tar, tar * 0.86, smoothstep(0.66, 0.68, big.b)); if (vCol.r < -0.5) tar *= 0.9; if (vCol.r < -1.5) { vec3 k = texture2D(uGravel, vW.xz * 0.31).rgb; tar = vec3(0.86, 0.82, 0.73) * (0.34 + 0.95 * dot(k, vec3(0.333))) * (0.84 + 0.26 * mid.r) * (0.9 + 0.2 * big.g); if (vCol.r < -2.5) tar *= vec3(0.68, 0.58, 0.45) * (1.0 - 0.2 * wheel) * (0.8 + 0.4 * big.r); } // -2: kurkar, whitish gravel; -3: a field track of brown earth with two ruts // patches
  float edge = 1.0 - smoothstep(0.09, 0.09 + soft, abs(d - uHalf + 0.5)), dash = (1.0 - smoothstep(0.08, 0.08 + soft, d)) * step(fract(s / 9.0), 0.42), line = max(vCol.r, 0.0) * max(edge * vCol.g, dash * vCol.b) * smoothstep(0.1, 0.42, mid.b * 0.5 + A.r * 0.8);
  tar = mix(tar, vec3(0.84, 0.83, 0.78), line);
  float t = d - uHalf + (mid.b - 0.5) * 1.3, on = smoothstep(0.2, -0.12, t);
  vec3 grass = mix(dry, lush * vec3(0.84, 0.98, 0.74), smoothstep(0.35, 0.6, big.r * 0.6 + mid.b * 0.4)) * (0.8 + 0.4 * mid.r), gravel = texture2D(uGravel, vW.xz * 0.28).rgb;
  base = mix(gravel, tar, on); float g = smoothstep(0.7, 2.6, t + (big.b - 0.5) * 4.0 + (dot(dry, vec3(1.0)) - 1.4) * 2.0); if (uHigh > 0.5) { float rowed; grass = mix(grass, landAt(big, mid, dry, lush, rowed), smoothstep(1.5, 6.0, t + mid.r * 2.0)); } base = mix(base, grass, g);
  vec2 bump = (A.gb * 2.0 - 1.0) * on * near; n = normalize(vN + vec3(bump.x * 0.55, 0.0, bump.y * 0.55));
  float wet = on * smoothstep(0.63, 0.74, big.r * 0.62 + mid.b * 0.38 + 0.05 * wheel - 0.14 * (lum - 0.35)); base *= 1.0 - 0.42 * wet; // a wet patch here and there, the rest is dry
  vec3 c = base * base, h = normalize(uLight + v); float sun = max(dot(n, uLight), 0.0); c *= SKYC * 0.95 + SUNC * sun * 1.2;
  c += SUNC * on * (0.10 * pow(max(dot(n, h), 0.0), 22.0) + wet * 0.4 * pow(max(dot(normalize(n + vec3(0.0, 0.6, 0.0)), h), 0.0), 260.0));
  float fr = 0.05 + 0.95 * pow(1.0 - max(dot(normalize(n + vec3(0.0, 2.0, 0.0)), v), 0.0), 5.0), mir = min(0.8, (wet * 1.35 + 0.035 * on) * fr + wet * 0.07); vec3 o = film(c);
  if (uMirror < 0.5) { o = mix(o, env(reflect(-v, normalize(n + vec3(0.0, 4.0, 0.0)))), mir); mir = 0.0; }
  out4(o, 1.0 - mir * (1.0 - vFog));
 #else
  float gloss = uGloss, glass = 0.0;
  #if M == 6
   vec4 t = texture2D(uTex, vUV); if (t.a < 0.5) discard; base *= t.rgb / t.a;
  #endif
  #if M == 2 // paint over the body colour
   vec4 t = texture2D(uTex, vUV); base = t.rgb + uTint * (1.0 - t.a); glass = t.a * (1.0 - smoothstep(0.1, 0.3, dot(base, vec3(0.333)))) * step(0.5, gloss);
   if (uDirt > 0.0) { float m = texture2D(uNoise, vUV * 5.0).r * 0.6 + texture2D(uNoise, vUV * 21.0).b * 0.4, k = smoothstep(0.62 - uDirt * 0.3, 0.66 - uDirt * 0.3, m); base = mix(base, vec3(0.50, 0.37, 0.23) * (0.6 + 0.6 * m), k); gloss *= 1.0 - k * 0.85; }
  #endif
  float s = max(dot(n, uLight), 0.0), ao = 1.0; vec3 c = base * base;
  #if M == 2
   ao = mix(0.42, 1.0, smoothstep(-0.2, 0.9, vUp + n.y * 0.5)); c *= (mix(EARTH * 0.55, SKYC * vec3(0.72, 0.66, 0.60), n.y * 0.5 + 0.5) + SUNC * vec3(0.40, 0.48, 0.66) * s) * ao * 0.9; c *= 1.0 - 0.55 * glass;
  #else
   c *= mix(EARTH, SKYC, n.y * 0.5 + 0.5) + SUNC * s * 0.85;
  #endif
  if (gloss > 0.0) {
   vec3 h = normalize(uLight + v); float nh = max(dot(n, h), 0.0), nv = max(dot(n, v), 0.0);
  #if M == 2 // clear coat: sharp sun, the evening sky in the bonnet and the windows
   c += SUNC * gloss * (1.6 * pow(nh, 420.0) + 0.12 * pow(nh, 28.0)) * step(0.001, s); vec3 rf = reflect(-v, n), e = env(rf); e *= e * 0.9; float fr = (0.05 + 0.07 * glass + 0.8 * pow(1.0 - nv, 5.0)) * gloss * mix(0.55, 1.0, ao);
   c = mix(c, e, min(fr, 0.85));
  #else
   c += SUNC * 0.25 * gloss * pow(nh, 36.0);
  #endif
  }
  out4(film(c), a);
 #endif
#endif
}`;
const FULL = `attribute vec2 aP; varying vec2 vP; void main(){ vP = aP; gl_Position = vec4(aP, 0.9999, 1.0); }`;
const SKY_FS =
  PRE +
  `
varying vec2 vP; uniform vec3 uR, uU, uF, uSun, uFogCol, uFogSun; uniform vec2 uTan; uniform sampler2D uSky; uniform float uTurn;
void main(){ // below the horizon the same sky again, upside down: that is what a damp road mirrors
  vec3 d = normalize(uF + uR * vP.x * uTan.x + uU * vP.y * uTan.y); float y = abs(d.y);
  vec3 c = texture2D(uSky, vec2(atan(d.z, d.x) / 6.2831853 + uTurn, clamp(1.0 - asin(y) * 0.63661977, 0.004, 0.996))).rgb;
  float s = max(dot(vec3(d.x, y, d.z), uSun), 0.0); vec3 f = mix(uFogCol, uFogSun, pow(s, 4.0)); c = mix(f, c, smoothstep(0.0, 0.13, y));
  c += vec3(1.0, 0.72, 0.36) * (0.14 * pow(s, 14.0) + 0.9 * pow(s, 700.0)); gl_FragColor = vec4(c, 1.0);
}`;
const BRIGHT =
  PRE +
  `varying vec2 vP; uniform sampler2D uS; uniform vec2 uPx; void main(){ vec2 u = vP * 0.5 + 0.5; vec3 c = (texture2D(uS, u + uPx).rgb + texture2D(uS, u - uPx).rgb + texture2D(uS, u + vec2(uPx.x, -uPx.y)).rgb + texture2D(uS, u + vec2(-uPx.x, uPx.y)).rgb) * 0.25; float l = max(c.r, max(c.g, c.b)); gl_FragColor = vec4(c * smoothstep(0.86, 1.0, l), 1.0); }`;
const BLUR =
  PRE +
  `varying vec2 vP; uniform sampler2D uS; uniform vec2 uPx; void main(){ vec2 u = vP * 0.5 + 0.5; vec3 c = texture2D(uS, u).rgb * 0.227; c += (texture2D(uS, u + uPx * 1.385).rgb + texture2D(uS, u - uPx * 1.385).rgb) * 0.316; c += (texture2D(uS, u + uPx * 3.231).rgb + texture2D(uS, u - uPx * 3.231).rgb) * 0.0703; gl_FragColor = vec4(c, 1.0); }`;
const RAYS =
  PRE +
  `varying vec2 vP; uniform sampler2D uS; uniform vec2 uAt; void main(){ vec2 u = vP * 0.5 + 0.5, st = (uAt - u) / 20.0; vec3 c = vec3(0.0); float w = 1.0; for (int i = 0; i < 20; i++) { u += st * 0.94; c += texture2D(uS, u).rgb * w; w *= 0.93; } gl_FragColor = vec4(c / 11.0, 1.0); }`;
const GRADE =
  PRE +
  `
varying vec2 vP; uniform sampler2D uS, uB, uL; uniform float uRush, uRay, uT, uAsp, uBloom, uCold; uniform vec3 uHole;
void main(){
  vec2 u = vP * 0.5 + 0.5; if (uHole.z > 0.0) { vec2 w = (u - uHole.xy) * vec2(uAsp, 1.0); float e = length(w) / uHole.z, k = smoothstep(5.0, 1.0, e) * 0.55 / max(e, 0.7), a = k * 1.1; w = mat2(cos(a), sin(a), -sin(a), cos(a)) * w * (1.0 - k); u = clamp(uHole.xy + w / vec2(uAsp, 1.0), 0.002, 0.998); } // a black hole bends the picture round it
  vec2 q = u - vec2(0.5, 0.46); float r = length(q * vec2(uAsp, 1.0)); vec3 c = texture2D(uS, u).rgb;
  if (uRush > 0.01) { float k = uRush * smoothstep(0.22, 0.95, r); vec3 m = c; float j = fract(sin(dot(u, vec2(12.9898, 78.233)) + uT) * 43758.5); for (int i = 0; i < 7; i++) m += texture2D(uS, u - q * k * 0.15 * (float(i) + j) / 7.0).rgb; c = mix(c, m / 8.0, smoothstep(0.0, 0.05, k)); }
  if (uBloom > 0.5) { c += texture2D(uB, u).rgb * 0.34; c += texture2D(uL, u).rgb * vec3(1.0, 0.8, 0.55) * uRay; }
  float l = dot(c, vec3(0.3, 0.59, 0.11)); c = mix(vec3(l), c, 0.86); // evening grading: bronze light, cool shadows, hard contrast
  c *= mix(vec3(0.86, 0.98, 1.06), vec3(1.07, 1.0, 0.86), smoothstep(0.05, 0.7, l)); c = clamp(c, 0.0, 1.0); c = mix(c, c * c * (3.0 - 2.0 * c), 0.55);
  if (uCold > 0.0) { float g = dot(c, vec3(0.3, 0.59, 0.11)), keep = smoothstep(0.5, 0.75, c.r - c.b); c = mix(c, vec3(0.62, 0.86, 1.12) * g * 0.92, uCold * (1.0 - keep)); c *= 1.0 - uCold * 0.5 * smoothstep(0.3, 1.0, r); } // slow motion: everything but gold loses its colour
  c *= 1.0 - 0.42 * smoothstep(0.45, 1.15, r); c += (fract(sin(dot(u + uT, vec2(12.9898, 78.233))) * 43758.5) - 0.5) * 0.022; gl_FragColor = vec4(c, 1.0);
}`;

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
  s.width = 64;
  s.height = 16;
  s.getContext("2d").drawImage(sky, 0, 0, 64, 16);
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
export function createRenderer(canvas, photos, post = true) {
  const opt = { antialias: !post, alpha: false, stencil: true, powerPreference: "high-performance" },
    gl2 = canvas.getContext("webgl2", opt),
    gl = gl2 || canvas.getContext("webgl", { ...opt, antialias: true });
  if (!gl) throw new Error("no webgl");
  if (!gl2) post = false;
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
    lastMesh: null,
    calls: 0,
    tris: 0,
    time: 0,
    fx: post ? 3 : 1,
    rush: 0,
    cold: 0,
    hole: null,
  };
  const full = (q, set) => {
    gl.useProgram(q.p);
    gl.bindBuffer(gl.ARRAY_BUFFER, tri);
    gl.enableVertexAttribArray(0);
    for (let i = 1; i < 5; i++) gl.disableVertexAttribArray(i);
    gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
    set(q.U);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    R.lastMesh = null;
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
  const pack = (v) => {
    const D = new Float32Array(v.length * 14);
    for (let i = 0, k = 0; i < v.length; i++, k += 14) {
      const { p, n, o, c, u } = v[i];
      D[k] = p[0];
      D[k + 1] = p[1];
      D[k + 2] = p[2];
      D[k + 3] = n[0];
      D[k + 4] = n[1];
      D[k + 5] = n[2];
      if (o) {
        D[k + 6] = o[0];
        D[k + 7] = o[1];
        D[k + 8] = o[2];
      }
      D[k + 9] = c[0];
      D[k + 10] = c[1];
      D[k + 11] = c[2];
      if (u) {
        D[k + 12] = u[0];
        D[k + 13] = u[1];
      }
    }
    return D;
  };
  R.upload = (mb) => {
    const buf = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, buf);
    gl.bufferData(gl.ARRAY_BUFFER, pack(mb.v), gl.STATIC_DRAW);
    R.lastMesh = null;
    return { buf, count: mb.v.length };
  };
  R.free = (m) => {
    if (m?.buf) gl.deleteBuffer(m.buf);
    R.lastMesh = null;
  };
  /** A mesh that is written while the game runs (tyre marks). */
  R.dynamic = (n) => {
    const buf = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, buf);
    gl.bufferData(gl.ARRAY_BUFFER, n * 56, gl.DYNAMIC_DRAW);
    R.lastMesh = null;
    return { buf, count: 0 };
  };
  R.write = (m, at, v) => {
    gl.bindBuffer(gl.ARRAY_BUFFER, m.buf);
    gl.bufferSubData(gl.ARRAY_BUFFER, at * 56, pack(v));
    R.lastMesh = null;
  };
  R.texture = (picture, pre = false, repeat = false, mips = true) => {
    // width and height must be powers of two
    const t = gl.createTexture();
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, t);
    gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, pre);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, picture);
    if (mips) gl.generateMipmap(gl.TEXTURE_2D);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, mips ? gl.LINEAR_MIPMAP_LINEAR : gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    const w = repeat ? gl.REPEAT : gl.CLAMP_TO_EDGE;
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, w);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, w);
    const an = gl.getExtension("EXT_texture_filter_anisotropic");
    if (an && mips && repeat)
      gl.texParameterf(
        gl.TEXTURE_2D,
        an.TEXTURE_MAX_ANISOTROPY_EXT,
        Math.min(8, gl.getParameter(an.MAX_TEXTURE_MAX_ANISOTROPY_EXT)),
      );
    return t;
  };
  /** The ground of a real place: { nx, nz, step, x0, z0, h: heights in metres }, and the picture of the map with the box it covers. null = flat again.
   *  bank = { nx, nz, box: [x0, x1, z0, z1], h: metres, v: bytes }: what lies higher, like the road on its bank. */
  let L = null;
  R.setLand = (g, picture, box, bank) => {
    if (L) {
      gl.deleteTexture(L.h);
      gl.deleteTexture(L.b);
      gl.deleteTexture(L.p);
      L = null;
    }
    if (!g || !gl2) return;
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
    L = {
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
  /** How high the ground is at a place, as the shader sees it. */
  R.groundAt = (x, z) => (L ? baseAt(x, z) + bankAt(x, z) : 0);
  const bankAt = (x, z) => {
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
  const baseAt = (x, z) => {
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
  const rise = (x, z) => (V.land ? R.groundAt(x, z) : 0);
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
  const UNIT = { uNoise: 1, uAsph: 2, uGrass: 3, uGreen: 4, uGravel: 5, uSoil: 6, uSky: 7, uEnv: 8 },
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
      pos = lift(cam.pos),
      target = lift(cam.target),
      asp = R.width / R.height,
      f = norm(sub(target, pos)),
      x = norm(cross(f, [0, 1, 0])),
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
    V.proj = persp(fov, asp, 0.5, 1100);
    V.frame++;
    V.flip = 1;
    cur = null;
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
        gl.uniform3fv(U.uSun, SUN);
        gl.uniform3fv(U.uFogCol, env.fog);
        gl.uniform3fv(U.uFogSun, env.fogSun);
        gl.uniform1i(U.uSky, 7);
        gl.uniform1f(U.uTurn, TURN);
      });
    }
    gl.enable(gl.DEPTH_TEST);
    gl.depthFunc(gl.LEQUAL);
    gl.enable(gl.CULL_FACE);
    gl.frontFace(gl.CCW);
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
    R.lastMesh = null;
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
  R.shadows = (on) => {
    if (on) {
      gl.enable(gl.STENCIL_TEST);
      gl.stencilFunc(gl.EQUAL, 0, 255);
      gl.stencilOp(gl.KEEP, gl.KEEP, gl.INCR);
    } else gl.disable(gl.STENCIL_TEST);
  };
  /** Effects over the finished picture. R.rush 0…1 = speed blur at the edges, R.cold = the look of slow motion, R.hole = [across, up, size] of a black hole. */
  R.end = () => {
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
      const s = dot(SUN, R.fwd),
        sx = dot(SUN, R.right) / s / (R.tan * R.asp),
        sy = (dot(SUN, R.up) - 0.28) / s / R.tan; // the sun of the photograph stands lower than the light
      if (s > 0.25 && Math.abs(sx) < 1.8) {
        ray = 0.42 * Math.min(1, (s - 0.25) * 3) * Math.min(1, (1.8 - Math.abs(sx)) * 2);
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
      gl.uniform3fv(U.uHole, R.hole || [0, 0, 0]);
    });
    gl.activeTexture(gl.TEXTURE9);
    gl.bindTexture(gl.TEXTURE_2D, null);
    gl.activeTexture(gl.TEXTURE10);
    gl.bindTexture(gl.TEXTURE_2D, null);
    gl.activeTexture(gl.TEXTURE0);
  };
  /** Is a ball in front of the camera at all? */
  R.sees = (x, z, r = 4) => (x - R.camPos[0]) * R.fwd[0] + (z - R.camPos[2]) * R.fwd[2] > -r;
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
      if (P.frame === V.frame) return U;
      P.frame = V.frame;
      gl.uniformMatrix4fv(U.uProj, false, V.proj);
      gl.uniformMatrix4fv(U.uView, false, V.view);
      gl.uniform3fv(U.uCam, R.camPos);
      gl.uniform3fv(U.uRight, R.right);
      gl.uniform3fv(U.uLight, SUN);
      gl.uniform3fv(U.uFogCol, env.fog);
      gl.uniform3fv(U.uFogSun, env.fogSun);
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
  R.draw = (m, o = {}) => {
    if (!m.count) return;
    const mat = o.mat || (o.paint ? MAT.paint : 0),
      tex = o.paint || o.tex,
      t = o.tint || ID,
      flat = mat === MAT.shade || mat === MAT.glow || mat === MAT.bubble || mat === MAT.cast,
      U = use(mat),
      leaf = mat === MAT.leaf;
    if (R.lastMesh !== m) {
      R.lastMesh = m;
      gl.bindBuffer(gl.ARRAY_BUFFER, m.buf);
      [
        [3, 0],
        [3, 12],
        [3, 24],
        [3, 36],
        [2, 48],
      ].forEach(([size, off], i) => {
        gl.enableVertexAttribArray(i);
        gl.vertexAttribPointer(i, size, gl.FLOAT, false, 56, off);
      });
    }
    gl.uniform3f(U.uOff, o.x || 0, o.y || 0, o.z || 0);
    gl.uniform3f(U.uScale, o.sx ?? o.s ?? 1, o.sy ?? o.s ?? 1, o.sz ?? o.s ?? 1);
    gl.uniform1f(U.uYaw, o.yaw || 0);
    gl.uniform1f(U.uRoll, o.roll || 0);
    gl.uniform1f(U.uPitch, o.pitch || 0);
    gl.uniform1f(U.uGloss, o.gloss ?? 0.5);
    gl.uniform3f(U.uTint, t[0], t[1], t[2]);
    gl.uniform1f(U.uAlpha, o.alpha ?? 1);
    gl.uniform1f(U.uDirt, o.dirt || 0);
    gl.uniform1f(U.uGround, o.ground || 0);
    gl.uniform1f(U.uFogF, o.haze || env.far);
    gl.uniform1f(U.uHalf, o.half || env.half || 8);
    gl.uniform1f(U.uHigh, V.land && !o.loose ? 1 : 0);
    if (tex) gl.bindTexture(gl.TEXTURE_2D, tex);
    gl.uniform2f(U.uWave, o.wave ? o.wave[0] : 0, o.wave ? o.wave[1] : 0);
    if (flat) gl.depthMask(false);
    if (o.both || leaf) gl.disable(gl.CULL_FACE);
    if (o.add) gl.blendFunc(gl.SRC_ALPHA, gl.ONE);
    if (leaf && post) {
      gl.enable(gl.SAMPLE_ALPHA_TO_COVERAGE);
      gl.disable(gl.BLEND);
    }
    gl.drawArrays(gl.TRIANGLES, 0, m.count);
    R.calls++;
    R.tris += m.count / 3;
    if (flat) gl.depthMask(true);
    if (o.both || leaf) gl.enable(gl.CULL_FACE);
    if (o.add) gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
    if (leaf && post) {
      gl.disable(gl.SAMPLE_ALPHA_TO_COVERAGE);
      gl.enable(gl.BLEND);
    }
  };
  return R;
}
