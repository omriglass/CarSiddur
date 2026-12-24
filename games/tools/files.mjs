// The list of everything the race needs, each file with a mark of its content: kart/files.json. The page (index.html) fetches what is new and keeps it; sw.js then hands it out without the network.
import { createHash } from "node:crypto";
import { readFileSync, readdirSync } from "node:fs";
import path from "node:path";
const SKIP = /\.test\.mjs$|^tools(\/|$)|^sw\.js$|^files\.json$|^index\.html$/;
export function filesOf(dir) {
  const out = [];
  const walk = (at) => {
    for (const e of readdirSync(path.join(dir, at), { withFileTypes: true })) {
      const f = at ? `${at}/${e.name}` : e.name;
      if (SKIP.test(f)) continue;
      if (e.isDirectory()) walk(f);
      else {
        const b = readFileSync(path.join(dir, f));
        out.push([
          f,
          createHash("sha1").update(b).digest("hex").slice(0, 10),
          b.length,
        ]);
      }
    }
  };
  walk("");
  return out.sort((a, b) => (a[0] < b[0] ? -1 : 1));
}
