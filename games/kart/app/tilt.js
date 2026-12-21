// Steering by tilting the phone like a steering wheel. The sensor says how the phone lies in the world; from that follows how far
// its lower edge is turned away from level, whichever way round it is held and however far it leans back.
import { clamp, S } from "./page.js";

const FULL = 26; // degrees for full steering
const DEAD = 1.5; // degrees that do nothing
const RAD = Math.PI / 180;

/** angle = degrees, + = right side down; at = when the sensor last spoke; level = what the player holds as straight ahead. */
export const tilt = { on: false, angle: 0, level: 0, at: 0 };

/** Which way is right on the picture, and which way is up, in the phone's own axes (x to its right edge, y to its upper edge). */
function axes() {
  const turned = S.turned ? 90 : (screen.orientation?.angle ?? window.orientation ?? 0);
  switch (((turned % 360) + 360) % 360) {
    case 90:
      return { right: [0, -1], up: [1, 0] };
    case 270:
      return { right: [0, 1], up: [-1, 0] };
    case 180:
      return { right: [-1, 0], up: [0, -1] };
    default:
      return { right: [1, 0], up: [0, 1] };
  }
}

function hear(e) {
  if (e.beta === null || e.gamma === null) return;
  const b = e.beta * RAD;
  const g = e.gamma * RAD;
  const sky = [-Math.cos(b) * Math.sin(g), Math.sin(b), Math.cos(b) * Math.cos(g)]; // straight up, in the phone's axes
  const { right, up } = axes();
  const side = sky[0] * right[0] + sky[1] * right[1];
  const stand = sky[0] * up[0] + sky[1] * up[1];
  const angle = Math.atan2(-side, Math.hypot(stand, sky[2])) / RAD;
  tilt.angle += (angle - tilt.angle) * (tilt.at ? 0.45 : 1);
  tilt.at = performance.now();
}

/** Must be called from a touch: an iPhone asks its owner first. Answers whether the sensor really works. */
export async function startTilt() {
  if (typeof DeviceOrientationEvent === "undefined") return false;
  try {
    const ask = DeviceOrientationEvent.requestPermission;
    if (ask && (await ask.call(DeviceOrientationEvent)) !== "granted") return false;
  } catch {
    return false;
  }
  if (!tilt.on) addEventListener("deviceorientation", hear);
  tilt.on = true;
  for (let i = 0; i < 12 && !tilt.at; i++) await new Promise((r) => setTimeout(r, 100));
  if (!tilt.at) stopTilt();
  return tilt.on;
}
export function stopTilt() {
  removeEventListener("deviceorientation", hear);
  Object.assign(tilt, { on: false, at: 0, angle: 0, level: 0 });
}
/** How the phone is held at the start is straight ahead, within reason. */
export const levelTilt = () => (tilt.level = clamp(tilt.angle, -14, 14));
/** −1 … 1 */
export function tiltSteer() {
  const a = tilt.angle - tilt.level;
  const u = clamp((Math.abs(a) - DEAD) / (FULL - DEAD), 0, 1);
  return Math.sign(a) * u ** 1.15;
}
