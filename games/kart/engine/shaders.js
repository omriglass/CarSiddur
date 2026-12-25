// The shaders. One pair for everything that is a mesh (M says what it is made of, see MAT in gl.js), the rest for the finished picture.
export const VS = `
attribute vec3 aPos; attribute vec3 aNrm; attribute vec3 aOff; attribute vec3 aCol; attribute vec2 aUV;
uniform mat4 uProj, uView; uniform vec3 uOff, uScale, uCam, uRight, uLight, uFogCol, uFogSun; uniform float uYaw, uRoll, uPitch, uFogF, uFlip, uGround; uniform vec2 uWave;
varying vec3 vN, vCol, vW, vFogC; varying float vFog, vDist, vUp, vHigh; varying vec2 vUV;
uniform highp sampler2D uLand; uniform vec4 uBox; uniform float uHigh; // ground heights of a real place: everything is built on flat ground and lifted here
uniform vec4 uRigid; uniform vec2 uSlope;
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
#if M == 12 // a car: dents pushed into it, and which way its picture runs over it (for the relief)
uniform vec4 uDent[5]; varying vec3 vT, vB, vObj; varying float vDent;
#endif
void main(){
  vec3 q = aPos; if (uWave.y > 0.0) { float k = clamp(-aPos.z / 0.44, 0.0, 1.0); q.x += sin(aPos.z * 15.0 + uWave.x) * uWave.y * k; q.y += sin(aPos.z * 9.0 + uWave.x * 0.7) * 0.02 * k - 0.05 * k * k; }
#if M == 12
  vDent = 0.0; for (int i = 0; i < 5; i++) { vec4 D = uDent[i]; if (D.w > 0.0) {
    float k = smoothstep(0.75, 0.0, distance(q, D.xyz)) * D.w; vec3 to = -normalize(vec3(D.x, 0.25 * (D.y - 0.6), D.z * 0.4));
    if (abs(D.x) < 0.45) to = vec3(0.0, 0.0, -sign(D.z)); // from the front or from behind
    float crumple = 0.72 + 0.28 * sin(q.x * 17.0 + q.y * 23.0 + D.x * 9.0) * sin(q.z * 19.0 + q.y * 11.0);
    q += to * k * 0.23 * crumple; vDent = max(vDent, k); } }
  vObj = aPos; float sx = aPos.x < 0.0 ? -1.0 : 1.0; bool atSide = aUV.y < 0.386, atTop = aUV.y < 0.588, wheel = !atTop && aUV.x > 0.58;
  vT = turn(wheel ? vec3(0.0) : atTop ? vec3(0.0, 0.0, -1.0) : vec3(sx, 0.0, 0.0)); vB = turn(wheel ? vec3(0.0) : atSide || !atTop ? vec3(0.0, -1.0, 0.0) : vec3(sx, 0.0, 0.0));
#endif
  vec3 w = turn(q * uScale) + uOff; vec2 foot = w.xz;
#if M == 5
  w += uRight * aOff.x + vec3(0.0, aOff.y, 0.0); // trees always face the camera
#endif
#if M == 10
vHigh = max(0.0, w.y - uGround); w.xz -= uLight.xz / uLight.y * vHigh; w.y = uGround + 0.05; foot = w.xz; // pressed flat along the sunlight = a shadow
#endif
#if M == 6 || M == 0
  foot += aOff.xz; // a house stands level: all of it is lifted by the ground under one point
#endif
  float g = ground(foot);
#if M != 10
  if (uRigid.w > 0.5) g = uRigid.z + dot(foot - uRigid.xy, uSlope); // a car is stiff: it lies on the ground as a board does, and is not bent by it
#endif
  vUp = w.y; vW = vec3(w.x, w.y + g, w.z); vec3 to = vW - uCam; vDist = length(to); gl_Position = uProj * uView * vec4(w.x, w.y * uFlip + g, w.z, 1.0);
#if M == 11
  // the ground of a real place is made of large pieces and roads of small ones: where a hollow or a crest lies between, the ground must not come up through the asphalt, so it
  // counts as if it lay a little further away than it does
  { vec4 behind = uProj * uView * vec4(vec3(w.x, w.y + g, w.z) + to / max(vDist, 0.1) * min(1.6, vDist * 0.12), 1.0); gl_Position.z = behind.z / behind.w * gl_Position.w; }
#endif
#if M == 10
  gl_Position.z -= 0.05 * min(1.0, 14.0 / vDist); // over kerbs and pavements, which stand a little higher than the road
#endif
  vN = turn(aNrm);
#if M == 3 || M == 11
  if (uHigh > 0.5) { vN = vec3(base(foot - vec2(9.0, 0.0)) - base(foot + vec2(9.0, 0.0)), 18.0, base(foot - vec2(0.0, 9.0)) - base(foot + vec2(0.0, 9.0)));
  #if M == 3
   vN.xz += 14.0 * vec2(bank(foot - vec2(1.2, 0.0)) - bank(foot + vec2(1.2, 0.0)), bank(foot - vec2(0.0, 1.2)) - bank(foot + vec2(0.0, 1.2)));
   if (bank(foot) > 1.0) vN.xz = 7.5 * vec2(ground(foot - vec2(1.2, 0.0)) - ground(foot + vec2(1.2, 0.0)), ground(foot - vec2(0.0, 1.2)) - ground(foot + vec2(0.0, 1.2))); // the deck of a bridge: only its own slope
  #endif
  vN = normalize(vN); }
#endif
  vCol = aCol * 4.0; vUV = aUV; float f = vDist / uFogF; vFog = 1.0 - exp(-f * f);
  vFogC = mix(uFogCol, uFogSun, pow(max(dot(to / vDist, normalize(vec3(uLight.x, 0.05, uLight.z))), 0.0), 4.0));
}`;
export const PRE = `
#ifdef GL_FRAGMENT_PRECISION_HIGH
precision highp float;
#else
precision mediump float;
#endif
`;
export const FS = `
varying vec3 vN, vCol, vW, vFogC; varying float vFog, vDist, vUp, vHigh; varying vec2 vUV;
uniform sampler2D uMap; uniform vec4 uMapBox; uniform float uHigh;
uniform vec3 uLight, uTint, uCam; uniform vec2 uLane; uniform float uGloss, uAlpha, uHalf, uTurn, uMirror, uDirt, uRoughA2C;
uniform sampler2D uStone; uniform float uStoneK;
uniform sampler2D uTex, uNoise, uAsph, uGrass, uGreen, uGravel, uSoil, uEnv;
#if M == 12
varying vec3 vT, vB, vObj; varying float vDent;
uniform sampler2D uMatl, uPart; uniform vec4 uGoneL, uGoneR, uGoneM, uGoneW; uniform float uPass, uOnly, uFinish; uniform vec4 uPane; uniform vec3 uCut; // uCut: only the part before (y = 1) or behind (-1) the place x along the car, z = how ragged the edge is
#endif
const vec3 SUNK = vec3(3.00, 2.52, 1.86), SKYK = vec3(0.55, 0.71, 0.98), EARTHK = vec3(0.36, 0.32, 0.26);
// Night, and the dark under the ground. uDay = how much there is of the sun, of the sky, of what shines in lacquer, and whether lamps burn; uDeep = below y = 0 no daylight comes in
uniform vec2 uWet; // rain: how wet everything is, and a clock for the rings in the puddles
uniform vec4 uDay, uLampP[8], uHeadP; uniform vec3 uLampC[8], uHeadD; uniform float uDeep; uniform float uDug; uniform vec4 uPit[8]; uniform vec2 uPitS[8];
float gSun, gSky;
#define SUNC (SUNK * gSun)
#define SKYC (SKYK * gSky)
#define EARTH (EARTHK * gSky)
/** What lamps near by, and the headlights of the car one drives, throw on a surface that faces n. */
vec3 lamps(vec3 n){
  vec3 c = vec3(0.0); if (uDay.w < 0.5) return c;
  for (int i = 0; i < 8; i++) { if (uLampP[i].w <= 0.0) continue; vec3 to = uLampP[i].xyz - vW; float d = length(to), k = max(0.0, 1.0 - d / uLampP[i].w); c += uLampC[i] * k * k * (0.25 + 0.75 * max(0.0, dot(n, to / max(d, 0.01)))) / (0.35 + d * 0.06); }
  if (uHeadP.w > 0.0) { vec3 to = vW - uHeadP.xyz; float d = length(to), k = smoothstep(0.80, 0.97, dot(to / max(d, 0.01), uHeadD)); c += vec3(1.0, 0.93, 0.78) * uHeadP.w * k * smoothstep(150.0, 6.0, d) * (0.3 + 0.7 * max(0.0, dot(n, -to / max(d, 0.01)))) / (1.0 + d * 0.035); }
  return c;
}
vec3 film(vec3 x){ x *= 0.82; return sqrt(clamp(x * (2.51 * x + 0.03) / (x * (2.43 * x + 0.59) + 0.14), 0.0, 1.0)); }
vec3 env(vec3 d){ return texture2D(uEnv, vec2(atan(d.z, d.x) / 6.2831853 + uTurn, clamp(0.5 - asin(clamp(d.y, -1.0, 1.0)) / 3.14159265, 0.01, 0.99))).rgb * uDay.z * mix(1.0, 0.12, 1.0 - gSky / max(uDay.y, 0.001)); }
/** A mirror whose colour depends on how one looks at it: violet, blue, turquoise, pink, silver. Blue is always strong, so it can never be yellow, not even under an evening sky: of what it mirrors only the
 *  brightness is taken. */
vec3 prism(vec3 n, vec3 v, vec3 e){
  float t = dot(n, v) * 5.2 + dot(n, vec3(1.9, 2.6, 1.3)); vec3 c = vec3(0.56 + 0.40 * cos(t), 0.52 + 0.34 * cos(t + 2.5), 0.93 + 0.07 * cos(t + 1.0));
  float l = dot(e, vec3(0.333)), m = smoothstep(0.05, 0.9, l); c = mix(c, vec3(0.84, 0.88, 1.0), 0.16 + 0.42 * m); // the brighter what it mirrors, the more it is a mirror
  return c * c * (0.05 + 0.10 * gSky + 1.9 * l) + vec3(0.8, 0.88, 1.0) * smoothstep(0.8, 1.6, l) * 0.6;
}
void out4(vec3 c, float a){ gl_FragColor = vec4(mix(c, vFogC, vFog), a); }
#if M == 3 || M == 11
/** The ground of a real place. The map picture says the colour and which way the rows run; photographs give it a surface. */
vec3 landAt(vec3 big, vec3 mid, vec3 dry, vec3 lush, out float rowed){
  vec2 p = vW.xz + (mid.rb - 0.5) * 3.0, uv = (p - uMapBox.xy) * uMapBox.zw; vec4 L = texture2D(uMap, uv); L.a = texture2D(uMap, (floor(uv * vec2(2048.0, 1024.0)) + 0.5) / vec2(2048.0, 1024.0)).a; // the direction of rows must not be blended between two fields
 
  vec2 q = floor(p / vec2(170.0, 120.0)); float h = fract(sin(dot(q, vec2(12.9898, 78.233))) * 43758.5453), out_ = smoothstep(0.0, 0.004, max(max(-uv.x, uv.x - 1.0), max(-uv.y, uv.y - 1.0))); // beyond the map: invented fields
  L = mix(L, vec4(mix(vec3(0.62, 0.55, 0.32), vec3(0.38, 0.42, 0.21), step(0.5, h)) * (0.85 + 0.3 * h), 0.0), out_);
  float top = max(L.r, max(L.g, L.b)), low = min(L.r, min(L.g, L.b)), grey = 1.0 - smoothstep(0.02, 0.06, top - low), far = 1.0 - smoothstep(12.0, 75.0, vDist), an = L.a * 3.14159; rowed = step(0.06, L.a);
  float row = sin(dot(p, vec2(cos(an), sin(an))) * 4.6 + (mid.r - 0.5) * 1.1); vec3 soil = texture2D(uSoil, vW.xz * 0.19).rgb, tone = L.rgb / max(0.2, dot(L.rgb, vec3(0.333)));
  vec3 crop = mix(dry, lush * vec3(0.9, 0.98, 0.8), smoothstep(-0.07, 0.06, L.g - L.r + (big.r - 0.5) * 0.22 + (mid.b - 0.5) * 0.12)); crop *= mix(vec3(1.0), tone, 0.35) * (0.6 + 0.75 * big.g) * (0.36 + 0.95 * dot(L.rgb, vec3(0.333)));
  vec3 c = mix(crop, mix(soil * tone, crop, smoothstep(-0.4, 0.3, row)), rowed * far * 0.8); return mix(c, vec3(0.2 + 0.75 * texture2D(uAsph, p * 0.24).r) * (0.75 + 0.4 * big.g) * (0.6 + top * 0.8), grey);
}
#endif
#if M == 12
// uPass: 0 = everything but the glass, 1 = only the glass, 2 = all of it, the windows dark (far away, and on slow phones)
void car(){
  if (uCut.y != 0.0) { float e = vObj.z - uCut.x + (texture2D(uNoise, vObj.xy * 1.7 + vObj.z * 0.6).r - 0.5) * uCut.z; if (e * uCut.y < 0.0) discard; }
  vec4 t = texture2D(uTex, vUV), m = texture2D(uMatl, vUV); bool glassy = m.r > 0.5, wheel = vUV.y > 0.588 && vUV.x > 0.58, side = vUV.y < 0.386;
  float id = floor(texture2D(uPart, vUV).r * 6.375 + 0.5), gone = 0.0; vec4 D = vObj.x > 0.0 ? uGoneL : uGoneR;
  if (side && id > 0.5 && id < 1.5) gone = D.x; else if (side && id > 1.5 && id < 2.5) gone = D.y; else if (id > 2.5 && id < 3.5) gone = uGoneM.x; else if (id > 3.5 && id < 4.5) gone = uGoneM.y; else if (id > 4.5) gone = uGoneM.z;
  if (uOnly > 0.5) { if (abs(id - uOnly) > 0.5) discard; } else if (gone > 0.5) discard;
  vec3 n = normalize(vN), v = normalize(uCam - vW);
  if (wheel && glassy) discard;
  if (glassy) {
    float w = side ? (id > 0.5 && id < 1.5 ? D.z : id > 1.5 && id < 2.5 ? D.w : vObj.x > 0.0 ? uGoneW.z : uGoneW.w) : vUV.y < 0.588 && vUV.x < 0.5 ? uGoneW.x : uGoneW.y;
    if (uPass < 0.5) discard;
    if (w > 0.9) { if (uPass < 1.5) discard; out4(vec3(0.03), 1.0); return; }
    float nv = max(dot(n, v), 0.0), fr = 0.09 + 0.9 * pow(1.0 - nv, 4.0); vec3 e = env(reflect(-v, n)); e *= e * 1.15; vec3 h = normalize(uLight + v);
    vec3 c = e * fr + SUNC * 1.5 * pow(max(dot(n, h), 0.0), 500.0) * step(0.0, dot(n, uLight)); float k = clamp(0.52 + fr, 0.0, 1.0);
    if (w > 0.3) { float r = abs(texture2D(uNoise, vUV * 6.0).r - 0.5), q = abs(texture2D(uNoise, vUV.yx * 9.0 + 0.3).b - 0.5), line = max(smoothstep(0.03, 0.0, r), smoothstep(0.035, 0.0, q)); c += vec3(0.75, 0.82, 0.85) * line * 0.6; k = max(k, line * 0.85 + 0.12); }
    if (uPane.w > 0.0) { float dark = step(max(uPane.r, max(uPane.g, uPane.b)), 0.05); c = mix(c + uPane.rgb * uPane.rgb * (0.25 + 1.6 * dot(e, vec3(0.333))), c * 0.75, dark); k = max(k, uPane.w); }
    if (uPass > 1.5) { out4(film(c + vec3(0.012, 0.016, 0.02)), 1.0); return; }
    out4(film(c / k + vec3(0.006, 0.008, 0.01)), k); return;
  }
  if (uPass > 0.5 && uPass < 1.5) discard;
  if (!gl_FrontFacing && uPass < 0.5) { out4(film(vec3(0.028, 0.03, 0.034) * (1.3 - 0.6 * n.y)), 1.0); return; } // the lining inside
  float shine = m.g, near = 1.0 - smoothstep(9.0, 34.0, vDist); vec3 base = t.rgb + uTint * (1.0 - t.a) * (wheel ? vec3(0.0) : vec3(1.0)); base *= vCol;
  float matte = 1.0 - smoothstep(0.1, 0.45, shine), lens = smoothstep(0.58, 0.72, shine) * (1.0 - smoothstep(0.8, 0.95, shine)), chrome = smoothstep(0.85, 0.98, shine), skin = wheel ? 0.0 : step(0.42, shine) * step(shine, 0.58);
  if (near > 0.0) { const float E = 1.0 / 1024.0; float hx = texture2D(uMatl, vUV + vec2(E, 0.0)).b - texture2D(uMatl, vUV - vec2(E, 0.0)).b, hy = texture2D(uMatl, vUV + vec2(0.0, E)).b - texture2D(uMatl, vUV - vec2(0.0, E)).b; n = normalize(n - (normalize(vT + 1e-5) * hx + normalize(vB + 1e-5) * hy) * 1.5 * near * (wheel ? 0.0 : 1.0)); }
  float scar = 0.0;
  if (vDent > 0.02 && !wheel) { vec3 z = texture2D(uNoise, vUV * 5.0).rgb - 0.5, y = texture2D(uNoise, vUV * vec2(3.0, 26.0)).rgb; n = normalize(n + (normalize(vT + 1e-5) * z.r + normalize(vB + 1e-5) * z.b) * vDent * 1.5);
    scar = smoothstep(0.62, 0.7, texture2D(uNoise, vUV * vec2(2.0, 17.0)).b * 0.42 + texture2D(uNoise, vUV * vec2(5.0, 9.0)).r * 0.24 + vDent * 0.36) * (1.0 - matte) * (1.0 - lens); base = mix(base, mix(vec3(0.46, 0.47, 0.49), vec3(0.27, 0.27, 0.28), smoothstep(0.35, 0.6, y.b)), scar * 0.85); }
  float gloss = 1.0 - scar * 0.8, flake = 0.0;
  if (uFinish > 0.5 && skin > 0.5) { // 1 matte, 2 metallic, 3 pearl, 4 chrome, 5 prism (below)
    float nv0 = max(dot(n, v), 0.0);
    if (uFinish < 1.5) { gloss *= 0.12; base *= 0.94; }
    else if (uFinish < 2.5) { vec3 q = floor(vObj * 260.0); flake = fract(sin(dot(q, vec3(12.9898, 78.233, 37.719))) * 43758.5453); base *= 0.78 + 0.34 * nv0 + 0.12 * flake; }
    else if (uFinish < 3.5) { vec3 other = base.brg * 0.75 + 0.22; base = mix(other, base, smoothstep(0.25, 0.85, nv0)); flake = 0.35; }
    else if (uFinish < 4.5) { chrome = 1.0; base = mix(base, vec3(0.92), 0.45); }
  }
  if (uDirt > 0.0) { float q = texture2D(uNoise, vUV * 5.0).r * 0.6 + texture2D(uNoise, vUV * 21.0).b * 0.4, k = smoothstep(0.62 - uDirt * 0.3, 0.66 - uDirt * 0.3, q); base = mix(base, vec3(0.50, 0.37, 0.23) * (0.6 + 0.6 * q), k); gloss *= 1.0 - k * 0.85; }
  float s = max(dot(n, uLight), 0.0), nv = max(dot(n, v), 0.0), ao = wheel ? 0.8 : mix(0.32, 1.0, smoothstep(0.1, 0.85, vObj.y + n.y * 0.4)); vec3 c = base * base, h = normalize(uLight + v);
  c *= (mix(EARTH * 0.5, SKYC * vec3(0.52, 0.49, 0.48), n.y * 0.5 + 0.5) + SUNC * vec3(0.37, 0.42, 0.52) * s) * ao; c += base * base * lamps(n);
  c += base * base * lens * (0.12 + 0.8 * (max(base.r, base.b) - min(base.g, base.b))); // lamps glow a little
  vec3 e = env(reflect(-v, n)); e *= e * 1.15; float p5 = pow(1.0 - nv, 4.5), nh = max(dot(n, h), 0.0), lit = step(0.001, s);
  float fr = mix(0.075 + 0.85 * p5, 0.015 + 0.13 * p5, matte); fr = mix(fr, 0.07 + 0.6 * p5, lens); fr *= gloss * mix(0.55, 1.0, ao);
  c += SUNC * lit * gloss * mix(1.7 * pow(nh, 520.0) + 0.13 * pow(nh, 34.0), 0.035 * pow(nh, 9.0), matte); // a sharp sun in the lacquer, a dull one on plastic
  c = mix(c, e, min(fr, 0.85)); c = mix(c, base * base * (0.12 + e * 1.15 + SUNC * pow(nh, 60.0) * lit * 0.4), chrome * gloss * 0.85);
  if (uFinish > 4.5) c = mix(c, prism(n, v, e) * ao + vec3(1.6, 1.7, 1.9) * gSun * lit * pow(nh, 260.0), skin * (1.0 - t.a) * gloss);
  if (flake > 0.0) c += SUNC * lit * pow(nh, 26.0) * 0.22 * flake * (0.4 + base);
  out4(film(c), uAlpha);
}
#endif
void main(){
  float deep = uDeep > 0.5 ? smoothstep(3.0, 15.0, -vW.y) : 0.0; gSun = uDay.x * (1.0 - deep); gSky = uDay.y * (1.0 - 0.94 * deep);
#if M == 4 || M == 6 || M == 0
#if M != 4
  if (uDug > 0.5)
#endif
  for (int i = 0; i < 8; i++) { vec2 q = vW.xz - uPit[i].xy; if (uPitS[i].x > 0.0 && abs(dot(q, uPit[i].zw)) < uPitS[i].x && abs(dot(q, vec2(uPit[i].w, -uPit[i].z))) < uPitS[i].y) discard; } // a trench dug into the ground, and into what is paved on it (uDug)
#endif
#if M == 12
  car(); return;
#else
  float a = uAlpha;
#if M == 8
  vec2 q = vUV * 2.0 - 1.0; gl_FragColor = vec4(mix(vCol * uTint, vFogC, vFog * 0.6), a * smoothstep(1.0, 0.0, dot(q, q))); // soft round sprite
#elif M == 7
  gl_FragColor = vec4(0.05, 0.055, 0.09, texture2D(uTex, vUV).a * a * vCol.r * (1.0 - vFog)); // shadow on the ground
#elif M == 10
  gl_FragColor = vec4(0.055, 0.06, 0.1, a * (1.0 - vFog) * (1.0 - 0.7 * smoothstep(0.2, 7.0, vHigh))); // far from what throws it a shadow is thinner
#elif M == 9
  vec3 v = normalize(uCam - vW), n = normalize(vN); float r = 1.0 - abs(dot(n, v)); gl_FragColor = vec4(uTint + 0.5 * pow(r, 6.0), a * (0.1 + 0.9 * r * r * r)); // energy bubble
#elif M == 5
  vec4 t = texture2D(uTex, vUV), b = texture2D(uTex, vUV + vec2(0.0, 0.25)); if (t.a < 0.3) discard; // lit from the front, lit from behind
  vec2 to = normalize(uCam.xz - vW.xz), l = normalize(uLight.xz); float k = dot(to, l) * 0.5 + 0.5;
  vec3 c = mix(b.rgb / max(b.a, 0.05) * vec3(1.18, 1.02, 0.78), t.rgb / t.a * vec3(1.12, 1.0, 0.82), k) * vCol; c = mix(c, c * vec3(0.97, 1.22, 0.64), smoothstep(0.0, 0.07, c.g - c.b)); c *= sqrt(max(vec3(0.0), vec3(gSun * 0.62 + gSky * 0.38) + lamps(vec3(0.0, 1.0, 0.0)) * 0.45));
  out4(c, uRoughA2C > 0.5 ? clamp((t.a - 0.3) * 2.2, 0.0, 1.0) : 1.0);
#else
  vec3 n = normalize(vN), v = normalize(uCam - vW), base = vCol * uTint;
 #if M == 3 || M == 4 || M == 11
  vec3 big = texture2D(uNoise, vW.xz * 0.011).rgb, mid = texture2D(uNoise, vW.xz * 0.083).rgb; float near = 1.0 - smoothstep(12.0, 80.0, vDist);
  vec3 dry = mix(texture2D(uGrass, vW.xz * 0.21).rgb, texture2D(uGrass, vW.zx * 0.047).rgb, 0.45), lush = mix(texture2D(uGreen, vW.xz * 0.24).rgb, texture2D(uGreen, vW.zx * 0.053).rgb, 0.4);
  dry *= vec3(1.12, 1.02, 0.62); lush *= vec3(0.80, 1.07, 0.50); // golden and green, as in a film
 #endif
 #if M == 4 // a field: rows of a crop with soil between them
  float row = sin(vUV.x * 5.5 + (mid.r - 0.5) * 1.3), far = 1.0 - smoothstep(25.0, 130.0, vDist); vec3 soil = texture2D(uSoil, vW.xz * 0.19).rgb;
  vec3 crop = mix(dry * vec3(1.12, 1.0, 0.74), lush * vec3(0.86, 1.02, 0.72), smoothstep(0.0, 0.16, vCol.g - vCol.r)) * (0.65 + 0.7 * big.r) * (0.5 + 0.8 * vCol.g);
  crop = mix(crop, crop * crop * 1.6, vUV.y * 0.35); base = mix(crop, mix(soil, crop, smoothstep(-0.35, 0.35, row)), vUV.y * far * 0.85);
  n = normalize(n + vec3((mid.r - 0.5) * 0.5, 0.0, (mid.b - 0.5) * 0.5) + vec3(0.25 * cos(vUV.x * 5.5) * vUV.y * far, 0.0, 0.0));
  vec3 c = base * base; float s = max(dot(n, uLight), 0.0); out4(film(c * (SKYC * 0.8 + SUNC * s * 0.95 + lamps(n))), 1.0);
 #elif M == 11
  float rowed; base = landAt(big, mid, dry, lush, rowed); n = normalize(vN + vec3((mid.r - 0.5) * 0.4, 0.0, (mid.b - 0.5) * 0.4)); vec3 c = base * base * (1.0 - 0.35 * uWet.x); float s = max(dot(n, uLight), 0.0); out4(film(c * (SKYC * 0.85 + SUNC * s * 0.95 + lamps(n))), 1.0);
 #elif M == 3 // the road across its whole width: asphalt, worn paint, gravel, grass. vUV = metres from the middle, metres along; vCol = how much paint: all, edge lines, middle line
  float d = vCol.r < -0.5 ? 0.0 : abs(vUV.x), s = vUV.y, // vCol.r = -1: nothing but asphalt
    soft = 0.03 + vDist * 0.0022; vec3 A = texture2D(uAsph, vUV * 0.24).rgb, A2 = texture2D(uAsph, vUV.yx * 0.051).rgb;
  float lum = mix(A.r, A2.r, 0.4); vec3 tar = vec3(0.93, 0.96, 1.05) * (0.25 + lum * 0.58) * (0.86 + 0.24 * big.g);
  float wheel = smoothstep(1.4, 0.2, abs(d - 2.6)); tar *= 1.0 - 0.14 * wheel; tar = mix(tar, tar * 0.92, smoothstep(0.66, 0.68, big.b)); if (vCol.r < -0.5) tar *= 0.9; if (vCol.r < -1.5) { vec3 k = texture2D(uGravel, vW.xz * 0.31).rgb; tar = vec3(0.86, 0.82, 0.73) * (0.34 + 0.95 * dot(k, vec3(0.333))) * (0.84 + 0.26 * mid.r) * (0.9 + 0.2 * big.g); if (vCol.r < -2.5) tar *= vec3(0.68, 0.58, 0.45) * (1.0 - 0.2 * wheel) * (0.8 + 0.4 * big.r); } // -2: kurkar, whitish gravel; -3: a field track of brown earth with two ruts // patches
  float edge = 1.0 - smoothstep(0.09, 0.09 + soft, abs(d - uHalf + uLane.x)), dash = (1.0 - smoothstep(0.08, 0.08 + soft, abs(d - uLane.y))) * step(fract(s / 9.0), 0.42), line = max(vCol.r, 0.0) * max(edge * vCol.g, dash * vCol.b) * smoothstep(0.1, 0.42, mid.b * 0.5 + A.r * 0.8);
  tar = mix(tar, vec3(0.84, 0.83, 0.78), line);
  float t = d - uHalf + (mid.b - 0.5) * 1.3, on = smoothstep(0.2, -0.12, t);
  vec3 grass = mix(dry, lush * vec3(0.84, 0.98, 0.74), smoothstep(0.30, 0.52, big.r * 0.6 + mid.b * 0.4)) * (0.8 + 0.4 * mid.r), gravel = texture2D(uGravel, vW.xz * 0.28).rgb;
  base = mix(gravel, tar, on); float g = smoothstep(0.7, 2.6, t + (big.b - 0.5) * 4.0 + max(dot(dry, vec3(1.0)) - 1.4, -0.45) * 2.0); if (uHigh > 0.5) { float rowed; grass = mix(grass, landAt(big, mid, dry, lush, rowed), smoothstep(1.5, 6.0, t + mid.r * 2.0)); } base = mix(base, grass, g);
  vec2 bump = (A.gb * 2.0 - 1.0) * on * near; n = normalize(vN + vec3(bump.x * 0.55, 0.0, bump.y * 0.55));
  float pool = big.r * 0.62 + mid.b * 0.38 + 0.05 * wheel - 0.14 * (lum - 0.35), wet = on * smoothstep(0.71, 0.79, pool); // a wet patch here and there, the rest is dry
  if (uWet.x > 0.0) { // rain: all of it shines, and the hollows are full
    float full = smoothstep(0.52, 0.6, pool); wet = max(wet, on * uWet.x * (0.42 + 0.58 * full)); base *= 1.0 - 0.3 * uWet.x * (1.0 - on * 0.4);
    vec2 cell = floor(vW.xz * 1.6), at = fract(vW.xz * 1.6) - 0.5; float h = fract(sin(dot(cell, vec2(12.9898, 78.233))) * 43758.5453), age = fract(uWet.y * (0.8 + 0.5 * h) + h * 7.0), q = length(at) - age * 0.45;
    n = normalize(mix(n, vN, 0.6 * full) + vec3(at.x, 0.0, at.y) * sin(q * 60.0) * smoothstep(0.09, 0.0, abs(q)) * (1.0 - age) * (0.4 + full) * near * uWet.x * 1.6); }
  base *= 1.0 - 0.42 * wet;
  vec3 c = base * base, h = normalize(uLight + v); float sun = max(dot(n, uLight), 0.0); c *= SKYC * 0.95 + SUNC * sun * 1.2 + lamps(n);
  c += SUNC * on * (0.10 * pow(max(dot(n, h), 0.0), 22.0) + wet * 0.4 * pow(max(dot(normalize(n + vec3(0.0, 0.6, 0.0)), h), 0.0), 260.0));
  float fr = 0.05 + 0.95 * pow(1.0 - max(dot(normalize(n + vec3(0.0, 2.0, 0.0)), v), 0.0), 5.0), mir = min(0.8, (wet * 1.35 + 0.035 * on) * fr + wet * 0.07); vec3 o = film(c);
  if (uMirror < 0.5) { o = mix(o, env(reflect(-v, normalize(n + vec3(0.0, 4.0, 0.0)))), mir); mir = 0.0; }
  out4(o, 1.0 - mir * (1.0 - vFog));
 #else
  float gloss = uGloss, glass = 0.0;
  #if M == 6
   vec4 t = texture2D(uTex, vUV); if (t.a < 0.5) discard; base *= t.rgb / t.a; float ledge = 1.0;
   if (uStoneK > 0.0) { // walls of stone (engine/stone.js): 0.8 opaque in the sheet = hewn, 0.66 = sawn, larger and flatter
    float sawn = smoothstep(0.76, 0.70, t.a), wall = smoothstep(0.93, 0.85, t.a) * step(abs(n.y), 0.5); vec2 T = normalize(vec2(n.z, -n.x) + 1e-5);
    vec4 k = texture2D(uStone, vec2(dot(vW.xz, T), -vUp) * uStoneK * mix(1.0, 0.56, sawn)); vec2 g = (k.rg * 2.0 - 1.0) * wall * mix(1.0, 0.34, sawn);
    n = normalize(n - vec3(T.x * g.x, -g.y, T.y * g.x) * 2.0); base *= mix(1.0, k.b * 2.0, wall * mix(1.0, 0.7, sawn)); ledge = 1.0 + g.y * 0.55; }
  #endif
  #if M == 2 // paint over the body colour
   vec4 t = texture2D(uTex, vUV); base = t.rgb + uTint * (1.0 - t.a) * vCol; glass = t.a * (1.0 - smoothstep(0.1, 0.3, dot(base, vec3(0.333)))) * step(0.5, gloss);
   if (uDirt > 0.0) { float m = texture2D(uNoise, vUV * 5.0).r * 0.6 + texture2D(uNoise, vUV * 21.0).b * 0.4, k = smoothstep(0.62 - uDirt * 0.3, 0.66 - uDirt * 0.3, m); base = mix(base, vec3(0.50, 0.37, 0.23) * (0.6 + 0.6 * m), k); gloss *= 1.0 - k * 0.85; }
  #endif
  float s = max(dot(n, uLight), 0.0), ao = 1.0; vec3 c = base * base * (1.0 - 0.28 * uWet.x);
  #if M == 2
   ao = mix(0.42, 1.0, smoothstep(-0.2, 0.9, vUp + n.y * 0.5)); c *= (mix(EARTH * 0.55, SKYC * vec3(0.50, 0.47, 0.46), n.y * 0.5 + 0.5) + SUNC * vec3(0.36, 0.42, 0.54) * s + lamps(n)) * ao * 0.95; c *= 1.0 - 0.55 * glass;
  #else
   #if M == 6
   c *= ledge; // what looks up gets more of the sky, also where no sun comes
   #endif
   float self = step(2.0, max(vCol.r, max(vCol.g, vCol.b))); c = mix(c * (mix(EARTH, SKYC, n.y * 0.5 + 0.5) + SUNC * s * 0.85 + lamps(n)), c * 0.4, self); // whatever is painted brighter than white shines by itself
  #endif
  if (gloss > 0.0) {
   vec3 h = normalize(uLight + v); float nh = max(dot(n, h), 0.0), nv = max(dot(n, v), 0.0);
  #if M == 2 // clear coat: sharp sun, the evening sky in the bonnet and the windows
   c += SUNC * gloss * (1.6 * pow(nh, 420.0) + 0.12 * pow(nh, 28.0)) * step(0.001, s); vec3 rf = reflect(-v, n), e = env(rf); e *= e * 1.1; float fr = (0.10 + 0.16 * glass + 0.85 * pow(1.0 - nv, 4.0)) * gloss * mix(0.55, 1.0, ao); if (uDirt < 0.0) { fr = (0.62 + 0.3 * pow(1.0 - nv, 3.0)) * (1.0 - t.a); e /= 1.0 + 1.5 * dot(e, vec3(0.333)); e = e * vec3(0.42, 0.72, 1.12) + vec3(0.004, 0.015, 0.035); } // a wall of mirrors: only its bars do not shine
  
   c = mix(c, e, min(fr, 0.85)); if (uGloss > 1.5) c = prism(n, v, e) * ao;
   if (uDirt < -1.5) c += t.rgb * t.rgb * step(0.3, t.r - t.b) * 1.1; // by night: the windows behind which somebody is // parts on a car of that paint
  #else
   c += SUNC * 0.25 * gloss * pow(nh, 36.0);
  #endif
  }
  out4(film(c), a);
 #endif
#endif
#endif
}`;
export const FULL = `attribute vec2 aP; varying vec2 vP; void main(){ vP = aP; gl_Position = vec4(aP, 0.9999, 1.0); }`;
export const SKY_FS =
  PRE +
  `
varying vec2 vP; uniform vec3 uR, uU, uF, uSun, uFogCol, uFogSun; uniform vec2 uTan; uniform sampler2D uSky; uniform float uTurn, uNight, uGrey, uClock;
void main(){ // below the horizon the same sky again, upside down: that is what a damp road mirrors
  vec3 d = normalize(uF + uR * vP.x * uTan.x + uU * vP.y * uTan.y); float y = abs(d.y);
  vec3 c = texture2D(uSky, vec2(atan(d.z, d.x) / 6.2831853 + uTurn, clamp(1.0 - asin(y) * 0.63661977, 0.004, 0.996))).rgb;
  float s = max(dot(vec3(d.x, y, d.z), uSun), 0.0); vec3 f = mix(uFogCol, uFogSun, pow(s, 4.0)); c = pow(c, vec3(1.22, 1.14, 1.04)) * mix(vec3(1.0), vec3(0.52, 0.79, 1.06), smoothstep(0.04, 0.62, y)); // the photograph is bright: deeper towards the top, so that clouds keep their shape
  float hi = max(c.r, max(c.g, c.b)), dull = 1.0 - smoothstep(0.06, 0.30, (hi - min(c.r, min(c.g, c.b))) / max(hi, 0.01)); c = mix(c, vec3(0.94, 0.965, 1.0) * (0.55 + 0.45 * hi), 0.55 * dull); // grey clouds are white ones
  c = mix(f, c, smoothstep(0.0, 0.16, y)); c += vec3(1.0, 0.66, 0.30) * (0.16 * pow(s, 10.0) + 0.8 * pow(s, 900.0));
  if (uNight > 0.0) { // the same clouds by moonlight, and stars where there are none
    float l = dot(c, vec3(0.3, 0.59, 0.11)); vec3 g = floor(d * 190.0); float h = fract(sin(dot(g, vec3(12.9898, 78.233, 37.719))) * 43758.5453);
    vec3 q = fract(d * 190.0) - 0.5; float star = step(0.9965, h) * smoothstep(0.45, 0.0, length(q)) * smoothstep(0.03, 0.25, y);
    vec3 m = normalize(vec3(-0.45, 0.42, 0.72)); float moon = max(dot(vec3(d.x, y, d.z), m), 0.0);
    vec3 nightly = mix(vec3(0.025, 0.035, 0.075), vec3(0.01, 0.014, 0.04), smoothstep(0.0, 0.6, y)) + vec3(0.05, 0.065, 0.11) * smoothstep(0.45, 1.0, l) + vec3(0.85, 0.9, 1.0) * star * (0.4 + 0.6 * h);
    nightly += vec3(0.95, 0.95, 0.86) * smoothstep(0.99955, 0.99965, moon) + vec3(0.16, 0.18, 0.26) * pow(moon, 220.0); c = mix(c, nightly, uNight); }
  if (uGrey > 0.0) { // rain clouds: heavy, low, slowly moving; the photograph lends them their shape
    vec2 q = d.xz / (y + 0.16) * 0.5 + vec2(uClock * 0.006, uClock * 0.002); float w = sin(q.x * 1.7 + sin(q.y * 2.3) * 1.4) * sin(q.y * 1.9 + sin(q.x * 1.3) * 1.7), l = dot(c, vec3(0.3, 0.59, 0.11));
    vec3 g = mix(vec3(0.60, 0.645, 0.69), vec3(0.33, 0.365, 0.415), smoothstep(-0.9, 0.9, w) * 0.65 + 0.35 * smoothstep(0.75, 0.3, l)); g = mix(uFogCol, g, smoothstep(0.0, 0.22, y)); c = mix(c, mix(g, uFogCol * (0.75 + 0.35 * w * smoothstep(0.02, 0.3, y)), uNight), uGrey); }
  gl_FragColor = vec4(c, 1.0);
}`;
/** Rain: a box of streaks that goes where the camera goes. Every drop has its own place in it and comes in again on the other side; it is drawn along the way it seems to fly, which for
 *  whoever drives fast is towards them. */
export const RAIN_VS = `
attribute vec3 aP; attribute vec2 aUV; uniform mat4 uProj, uView; uniform vec3 uCam, uFwd, uFall, uVel; uniform float uT; varying float vA; varying float vX;
void main(){
  vec3 box = vec3(30.0, 16.0, 30.0), mid = uCam + uFwd * 11.0; vec3 p = mid + mod(aP * box + uFall * uT - mid, box) - box * 0.5;
  vec3 way = (uFall - uVel) * 0.021; vec3 to = p - uCam; float d = length(to); vec3 side = normalize(cross(way, to)) * (0.004 + d * 0.0011);
  gl_Position = uProj * uView * vec4(p + way * (aUV.y - 0.5) + side * aUV.x, 1.0); vX = aUV.y; vA = smoothstep(1.2, 3.5, d) * smoothstep(21.0, 9.0, d);
}`;
export const RAIN_FS =
  PRE +
  `varying float vA; varying float vX; uniform vec4 uTone; void main(){ gl_FragColor = vec4(uTone.rgb, uTone.a * vA * sin(vX * 3.14159)); }`;
export const BRIGHT =
  PRE +
  `varying vec2 vP; uniform sampler2D uS; uniform vec2 uPx; void main(){ vec2 u = vP * 0.5 + 0.5; vec3 c = (texture2D(uS, u + uPx).rgb + texture2D(uS, u - uPx).rgb + texture2D(uS, u + vec2(uPx.x, -uPx.y)).rgb + texture2D(uS, u + vec2(-uPx.x, uPx.y)).rgb) * 0.25; float l = max(c.r, max(c.g, c.b)); gl_FragColor = vec4(c * smoothstep(0.9, 1.0, l), 1.0); }`;
export const BLUR =
  PRE +
  `varying vec2 vP; uniform sampler2D uS; uniform vec2 uPx; void main(){ vec2 u = vP * 0.5 + 0.5; vec3 c = texture2D(uS, u).rgb * 0.227; c += (texture2D(uS, u + uPx * 1.385).rgb + texture2D(uS, u - uPx * 1.385).rgb) * 0.316; c += (texture2D(uS, u + uPx * 3.231).rgb + texture2D(uS, u - uPx * 3.231).rgb) * 0.0703; gl_FragColor = vec4(c, 1.0); }`;
export const RAYS =
  PRE +
  `varying vec2 vP; uniform sampler2D uS; uniform vec2 uAt; void main(){ vec2 u = vP * 0.5 + 0.5, st = (uAt - u) / 20.0; vec3 c = vec3(0.0); float w = 1.0; for (int i = 0; i < 20; i++) { u += st * 0.94; c += texture2D(uS, u).rgb * w; w *= 0.93; } gl_FragColor = vec4(c / 11.0, 1.0); }`;
export const GRADE =
  PRE +
  `
varying vec2 vP; uniform sampler2D uS, uB, uL; uniform float uRush, uRay, uT, uAsp, uBloom, uCold, uLate; uniform vec3 uHole; uniform vec2 uTilt;
void main(){
  vec2 u = vP * 0.5 + 0.5; if (uHole.z > 0.0) { vec2 w = (u - uHole.xy) * vec2(uAsp, 1.0); float e = length(w) / uHole.z, k = smoothstep(5.0, 1.0, e) * 0.55 / max(e, 0.7), a = k * 1.1; w = mat2(cos(a), sin(a), -sin(a), cos(a)) * w * (1.0 - k); u = clamp(uHole.xy + w / vec2(uAsp, 1.0), 0.002, 0.998); } // a black hole bends the picture round it
  vec2 q = u - vec2(0.5, 0.46); float r = length(q * vec2(uAsp, 1.0)); vec3 c = texture2D(uS, u).rgb;
  if (uTilt.x > 0.0) { float far = abs(u.y - uTilt.y), k = smoothstep(0.13, 0.62, far) * uTilt.x; // tilt-shift: only a band across the picture is sharp, as when one looks at something tiny from close by
    if (k > 0.01) { vec3 m = c; float a = 0.0, w = 1.0; for (int i = 1; i < 14; i++) { a += 2.39996; float d = sqrt(float(i) / 13.0); vec3 t = texture2D(uS, clamp(u + vec2(cos(a) / uAsp, sin(a)) * d * k * 0.02, 0.001, 0.999)).rgb; float g = 1.0 + dot(t, vec3(1.2)); m += t * g; w += g; } c = mix(c, m / w, smoothstep(0.0, 0.12, k)); }
    c = mix(vec3(dot(c, vec3(0.3, 0.59, 0.11))), c, 1.0 + 0.2 * min(1.0, uTilt.x)); }
  if (uRush > 0.01) { float k = uRush * 0.75 * smoothstep(0.34, 1.0, r); vec3 m = c; float j = fract(sin(dot(u, vec2(12.9898, 78.233)) + uT) * 43758.5); for (int i = 0; i < 7; i++) m += texture2D(uS, u - q * k * 0.15 * (float(i) + j) / 7.0).rgb; c = mix(c, m / 8.0, smoothstep(0.0, 0.05, k)); }
  if (uBloom > 0.5) { c += texture2D(uB, u).rgb * 0.26; c += texture2D(uL, u).rgb * vec3(1.0, 0.78, 0.5) * uRay; }
  vec3 high = max(c - 0.78, 0.0); c = min(c, 0.78) + high / (1.0 + 2.6 * high); // bright places keep their colour instead of burning out
  float l = dot(c, vec3(0.3, 0.59, 0.11)); c = mix(vec3(l), c, 1.08); // a film of a race at the end of the day: full colours, deep shade, warm where the sun is, cool in the shade, and white stays white
  c *= mix(vec3(0.95, 1.0, 1.10), vec3(1.03, 1.0, 0.95), smoothstep(0.04, 0.62, l)); c = clamp(c, 0.0, 1.0); c = mix(c, c * c * (3.0 - 2.0 * c), mix(0.44, 0.16, uLate));
  if (uCold > 0.0) { float g = dot(c, vec3(0.3, 0.59, 0.11)), keep = smoothstep(0.5, 0.75, c.r - c.b); c = mix(c, vec3(0.62, 0.86, 1.12) * g * 0.92, uCold * (1.0 - keep)); c *= 1.0 - uCold * 0.5 * smoothstep(0.3, 1.0, r); } // slow motion: everything but gold loses its colour
  c *= 1.0 - mix(0.22, 0.1, uLate) * smoothstep(0.5, 1.3, r); c += (fract(sin(dot(u + uT, vec2(12.9898, 78.233))) * 43758.5) - 0.5) * 0.022; gl_FragColor = vec4(c, 1.0);
}`;

/** Sparks, smoke, lamps and flames: soft round pictures that face the camera, all drawn in one go. */
export const SPRITE_VS = `
attribute vec3 aPos; attribute vec2 aUV; attribute vec4 aCol; uniform mat4 uProj, uView; uniform vec3 uCam; uniform float uFogF; varying vec2 vUV; varying vec4 vCol; varying float vFog;
void main(){ gl_Position = uProj * uView * vec4(aPos, 1.0); vUV = aUV; vCol = aCol; float d = distance(aPos, uCam), f = d / uFogF; vFog = 1.0 - exp(-f * f); vCol.a *= smoothstep(1.2, 5.0, d); }`; // right at the eye they would only blind
export const SPRITE_FS =
  PRE +
  `
varying vec2 vUV; varying vec4 vCol; varying float vFog; uniform vec3 uFogCol; uniform float uAdd;
void main(){ float q = dot(vUV, vUV); gl_FragColor = vec4(mix(vCol.rgb, uFogCol, vFog * 0.6 * (1.0 - uAdd)), vCol.a * smoothstep(1.0, 0.0, q) * (1.0 - vFog * uAdd)); }`;
