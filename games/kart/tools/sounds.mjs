// node games/kart/tools/sounds.mjs : makes kart/sound/sounds.wav and kart/sound/sounds.js (what lies where) from public-domain recordings.
// Sources (all CC0, opengameart.org), unpacked in .debug/snd: w = car-sound-effects-pack-low-quality, a = 100-cc0-sfx, b = 100-cc0-metal-and-wood-sfx, c = swishes-sound-pack.
import { chromium } from "playwright";
import fs from "node:fs";
import { fileURLToPath } from "node:url";
import path from "node:path";
const kart = fileURLToPath(new URL("..", import.meta.url)),
  SRC = path.join(kart, "../../.debug/snd"),
  RATE = 22050;
const LIST = {
  // name: [file, longest seconds, loop?]
  engine: ["w/car_engine_loop_1.ogg", 2.9, true],
  horn: ["w/car_horn_0.ogg", 0.5],
  start: ["w/car_engine_start_up_0.ogg", 1.9],
  bump: ["a/slam_03.ogg", 0.5],
  knock: ["b/metal_sheet_05.ogg", 0.3],
  crash: ["b/metal_sheet_03.ogg", 0.6],
  crash2: ["a/metal_12.ogg", 1.1],
  glass: ["a/glass_01.ogg", 0.7],
  thud: ["a/slam_02.ogg", 0.5],
  boom: ["a/explosion.ogg", 0.56],
  wood: ["b/wood_breaking_01.ogg", 0.7],
  splash: ["a/splash_01.ogg", 0.7],
  plop: ["a/plop_02.ogg", 0.3],
  can: ["a/metal_05.ogg", 0.6],
  spring: ["a/spring_02.ogg", 0.6],
  swish: ["c/swish-3.wav", 0.5],
  swish2: ["c/swish-9.wav", 0.6],
  click: ["a/switch_01.ogg", 0.2],
  bell: ["a/bell_01.ogg", 1.2],
};
const find = (f) => {
  const [d, n] = f.split("/"),
    all = fs.readdirSync(path.join(SRC, d), { recursive: true }).filter((q) => path.basename(q) === n);
  return path.join(SRC, d, all[0]);
};
const b = await chromium.launch(),
  p = await b.newPage(),
  out = [],
  at = {};
let n = 0;
for (const [name, [file, most, loop]] of Object.entries(LIST)) {
  const d = await p.evaluate(
    async ([d, RATE, most, loop]) => {
      const raw = Uint8Array.from(atob(d), (c) => c.charCodeAt(0)),
        q = await new OfflineAudioContext(1, RATE, RATE).decodeAudioData(raw.buffer),
        x = new Float32Array(q.length);
      for (let c = 0; c < q.numberOfChannels; c++)
        q.getChannelData(c).forEach((v, i) => (x[i] += v / q.numberOfChannels));
      let pk = 0;
      for (const v of x) pk = Math.max(pk, Math.abs(v));
      let a = 0;
      if (!loop) while (Math.abs(x[a]) < pk * 0.03) a++;
      let y = x.slice(Math.max(0, a - 60), a + Math.round(most * RATE));
      if (loop) {
        const f = Math.round(0.25 * RATE),
          z = y.slice(f);
        for (let i = 0; i < f; i++) {
          const u = i / f;
          z[z.length - f + i] = z[z.length - f + i] * Math.cos((u * Math.PI) / 2) + y[i] * Math.sin((u * Math.PI) / 2);
        }
        y = z;
      } // its end flows into its beginning
      else {
        const f = Math.round(0.06 * RATE);
        for (let i = 0; i < f; i++) y[y.length - 1 - i] *= i / f;
        let e = y.length;
        while (e > 400 && Math.abs(y[e - 1]) < pk * 0.004) e--;
        y = y.slice(0, e);
      }
      return Array.from(y, (v) => Math.round((v / pk) * 29000));
    },
    [fs.readFileSync(find(file)).toString("base64"), RATE, most, !!loop],
  );
  at[name] = [+(n / RATE).toFixed(5), +(d.length / RATE).toFixed(5)];
  out.push(...d, ...new Array(600).fill(0));
  n += d.length + 600;
}
await b.close();
const h = Buffer.alloc(44);
h.write("RIFF", 0);
h.writeUInt32LE(36 + n * 2, 4);
h.write("WAVEfmt ", 8);
h.writeUInt32LE(16, 16);
h.writeUInt16LE(1, 20);
h.writeUInt16LE(1, 22);
h.writeUInt32LE(RATE, 24);
h.writeUInt32LE(RATE * 2, 28);
h.writeUInt16LE(2, 32);
h.writeUInt16LE(16, 34);
h.write("data", 36);
h.writeUInt32LE(n * 2, 40);
fs.writeFileSync(path.join(kart, "sound", "sounds.wav"), Buffer.concat([h, Buffer.from(Int16Array.from(out).buffer)]));
fs.writeFileSync(
  path.join(kart, "sound", "sounds.js"),
  `// Made by tools/sounds.mjs: where each sound lies in sounds.wav, [from, how long] in seconds.\nexport const SOUNDS = ${JSON.stringify(at)};\n`,
);
console.log(at, ((n * 2) / 1024).toFixed(0) + " KB");
