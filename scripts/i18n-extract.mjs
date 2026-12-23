// The catalogue of words to translate: every string in web/*.js that reads as words a person sees, written to
// web/locales/_catalogue.json (sorted, one entry each). A template literal becomes its pattern ("${n} open" -> "{0} open"),
// which is how util.js tr() finds a text with numbers in it.
//   node scripts/i18n-extract.mjs          writes the catalogue and says how many entries each language still lacks
import { readFileSync, writeFileSync, readdirSync, existsSync } from "node:fs";
import path from "node:path";

const web = path.join(path.dirname(new URL(import.meta.url).pathname.replace(/^\/([A-Z]:)/, "$1")), "..", "web");
const SKIP_FILES = new Set(["mock.js", "build.mjs", "i18n.js", "fences.js"]);

import { isWords } from "./i18n-words.mjs";
import { displayStrings } from "./i18n-ast.mjs";

if (process.argv[1] && process.argv[1].endsWith("i18n-extract.mjs")) {
  const all = new Set();
  for (const f of readdirSync(web)) {
    if (!/\.js$/.test(f) || SKIP_FILES.has(f)) continue;
    // parsed (comments are not strings, so their words are left out by themselves)
    const src = readFileSync(path.join(web, f), "utf8");
    for (const s of displayStrings(src)) all.add(s.text);
  }
  // the window's own markup: what lang.js translates in it
  const html = readFileSync(path.join(web, "index.html"), "utf8");
  for (const m of html.matchAll(/(?:title|aria-label|placeholder)="([^"]+)"|>([^<>]+)</g)) {
    const s = (m[1] ?? m[2]).trim();
    if (isWords(s)) all.add(s);
  }
  // the app's Rust side: its fixed error messages reach toasts through plainError(), which looks them up
  const rs = path.join(web, "..", "src-tauri", "src");
  for (const f of readdirSync(rs)) {
    if (!/\.rs$/.test(f) || /_tests?\.rs$/.test(f)) continue;
    for (const m of readFileSync(path.join(rs, f), "utf8").matchAll(/Err\("((?:[^"\\{}]|\\.)*)"\.into\(\)\)/g)) {
      const s = m[1].replace(/\\(.)/g, "$1");
      if (isWords(s)) all.add(s);
    }
  }
  // a phone reads "long-press" where a computer reads "right-click" (lang.js looks that wording up first there)
  for (const s of [...all]) if (s.includes("ight-click")) { const p = s.replace(/(?<!Ctrl[+ ])(R|r)ight-click/g, (_, r) => (r === "R" ? "L" : "l") + "ong-press"); if (p !== s) all.add(p); }
  const list = [...all].sort();
  writeFileSync(path.join(web, "locales", "_catalogue.json"), JSON.stringify(list, null, 1) + "\n");
  console.log(`${list.length} entries`);
  for (const f of readdirSync(path.join(web, "locales"))) {
    if (!/^[a-z]{2}\.json$/.test(f)) continue;
    const d = JSON.parse(readFileSync(path.join(web, "locales", f), "utf8"));
    console.log(`${f}: ${list.filter((s) => !(s in d)).length} missing`);
  }
}
