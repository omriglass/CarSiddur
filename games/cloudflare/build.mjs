// What goes on the internet: the race and the TV's short address, without tests and tools.
import { cpSync, rmSync, writeFileSync } from "node:fs"; import { fileURLToPath } from "node:url"; import path from "node:path"; import { filesOf } from "../tools/files.mjs";
const here = fileURLToPath(new URL(".", import.meta.url)), site = path.join(here, "site"); rmSync(site, { recursive: true, force: true });
for (const d of ["kart", "tv"]) cpSync(path.join(here, "..", d), path.join(site, d), { recursive: true, filter: (f) => !/\.test\.mjs$|\/tools(\/|$)/.test(f) });
writeFileSync(path.join(site, "kart/files.json"), JSON.stringify(filesOf(path.join(site, "kart")))); // what the page fetches once and keeps
writeFileSync(path.join(site, "_headers"), "/*\n  X-Content-Type-Options: nosniff\n  Referrer-Policy: no-referrer\n  X-Robots-Tag: noindex\n/kart/files.json\n  Cache-Control: no-store\n/kart/sw.js\n  Cache-Control: no-cache\n");
