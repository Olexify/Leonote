// Puts translated parts together into web/locales/<lang>.json and checks them against the catalogue:
//   node scripts/i18n-merge.mjs <lang> <part files...>
// An entry whose placeholders do not match the English (one lost, one made up) is left out - the English shows instead.
import { readFileSync, writeFileSync, existsSync } from "node:fs";
import path from "node:path";

const web = path.join(path.dirname(new URL(import.meta.url).pathname.replace(/^\/([A-Z]:)/, "$1")), "..", "web");
const [lang, ...parts] = process.argv.slice(2);
if (!/^[a-z]{2}$/.test(lang || "")) { console.error("usage: node scripts/i18n-merge.mjs <lang> <parts...>"); process.exit(1); }
const cat = new Set(JSON.parse(readFileSync(path.join(web, "locales", "_catalogue.json"), "utf8")));
const file = path.join(web, "locales", lang + ".json");
const out = existsSync(file) ? JSON.parse(readFileSync(file, "utf8")) : {};
const holes = (s) => [...s.matchAll(/\{(\d+)\}/g)].map((m) => m[1]);
/** A translation may drop an English plural ending ({k} filled with "" or "s"), never add a placeholder. */
function fits(en, tr) {
  const a = new Set(holes(en)), b = holes(tr);
  // forms by number, "{0|one:..|other:..}": of a placeholder the English has, with an "other" to fall back on
  if ([...tr.matchAll(/\{(\d+)\|([^{}]*)\}/g)].some((m) => !a.has(m[1]) || !/(^|\|)other:/.test(m[2])) || /\{\d+\|[^}]*\{/.test(tr)) return false;
  return b.every((k) => a.has(k)) && [...a].filter((k) => !b.includes(k)).every((k) => new RegExp(`[a-z]\{${k}\}`).test(en));
}
let bad = 0, n = 0;
for (const p of parts) {
  for (const [en, tr] of Object.entries(JSON.parse(readFileSync(p, "utf8")))) {
    if (!cat.has(en) || typeof tr !== "string" || !tr) continue;
    if (!fits(en, tr)) { bad++; console.log("placeholders differ:", JSON.stringify(en), "->", JSON.stringify(tr)); continue; }
    if (tr !== en) { out[en] = tr; n++; }
  }
}
const sorted = Object.fromEntries(Object.keys(out).filter((k) => cat.has(k)).sort().map((k) => [k, out[k]]));
writeFileSync(file, JSON.stringify(sorted, null, 1) + "\n");
console.log(`${lang}: ${n} merged, ${bad} left out, ${Object.keys(sorted).length} in the file, ${[...cat].filter((k) => !(k in sorted)).length} of ${cat.size} still English`);
