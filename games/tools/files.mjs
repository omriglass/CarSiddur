// The list of everything the race needs, each file with a mark of its content: kart/files.json. The page (index.html) fetches what is new and keeps it; sw.js then hands it out without the network.
// siteOf: the page itself, too. It names its styles and boot.js by their content (?h=…) and carries the mark of the whole version (data-build = the mark of build.txt), so that a page never meets
// the styles or the code of another version: a phone that kept the last one would otherwise show the new game with the old styles once after every update.
import { createHash } from "node:crypto";
import { readFileSync, readdirSync } from "node:fs";
import path from "node:path";
const SKIP =
  /\.test\.mjs$|^tools(\/|$)|^sw\.js$|^files\.json$|^index\.html$|^build\.txt$/;
const mark = (b) => createHash("sha1").update(b).digest("hex").slice(0, 10);
export function filesOf(dir) {
  const out = [];
  const walk = (at) => {
    for (const e of readdirSync(path.join(dir, at), { withFileTypes: true })) {
      const f = at ? `${at}/${e.name}` : e.name;
      if (SKIP.test(f)) continue;
      if (e.isDirectory()) walk(f);
      else {
        const b = readFileSync(path.join(dir, f));
        out.push([f, mark(b), b.length]);
      }
    }
  };
  walk("");
  return out.sort((a, b) => (a[0] < b[0] ? -1 : 1));
}
/** { list, page, build }: the list with the page in it, the page as it is handed out, and the text of build.txt. */
export function siteOf(dir) {
  const list = filesOf(dir);
  const build = JSON.stringify(list);
  const at = (f) => list.find((q) => q[0] === f)[1];
  let n = 0;
  const page = readFileSync(path.join(dir, "index.html"), "utf8")
    .replace(
      /(href|src)="\.\/(styles\/\w+\.css|boot\.js)"/g,
      (_, k, f) => (n++, `${k}="./${f}?h=${at(f)}"`),
    )
    .replace(
      '<html lang="he" dir="rtl">',
      () => (n++, `<html lang="he" dir="rtl" data-build="${mark(build)}">`),
    );
  if (n !== 6) throw new Error(`the page has other links than expected: ${n}`);
  const one = (f, text) => [f, mark(text), Buffer.byteLength(text)];
  return {
    list: [...list, one("build.txt", build), one("index.html", page)],
    page,
    build,
  };
}
