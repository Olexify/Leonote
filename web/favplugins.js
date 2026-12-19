// Favourite plugins and themes: a plain note in the vault, "Favourite plugins.md", one line each - a link, a name and
// a few words. It can be edited by hand, and a line taken out is a favourite taken out. A favourite is only a link:
// nothing is fetched, installed or allowed because of it, so a shared vault cannot slip a plugin in.

import { basename } from "./util.js";

export const FAV_NAME = "Favourite plugins";
const HEAD = `# ${FAV_NAME}\n\nMarked with the heart in Leonote's plugin store. Take a line out to remove it.\n`;
const LINE = /^\s*[-*+] \[([^\]]+)\]\((https:\/\/[^\s()]+)\)(?:\s+-\s+(.*))?\s*$/;

/** Words from a stranger's plugin, as plain text: no picture, link, tag or code of theirs lands in the note. */
const plain = (s, n) => String(s || "").replace(/https?:\/\//gi, "").replace(/[\[\]<>`#*_|~\\${}%^=!]/g, " ").replace(/::+/g, ":").replace(/\s+/g, " ").trim().slice(0, n);

/** The address a favourite is known by. One repository may hold many plugins, so a listed one carries its id. */
export function favUrl(x, kind = "plugin") {
  const safe = (u) => String(u).replace(/\(/g, "%28").replace(/\)/g, "%29").replace(/\s/g, "%20");
  if (kind === "theme") return safe(`${String(x.from || "https://github.com/Olexify/leonote-plugins").replace(/#.*$/, "")}#theme-${x.id}`);
  return `https://github.com/${x.repo}` + (x.community ? "" : `#${x.id}`);
}
const same = (a, b) => a.toLowerCase() === b.toLowerCase();

/** The favourites in the note's text, in its order. */
export function readFavs(text) {
  const out = [];
  for (const l of String(text || "").split(/\r?\n/)) {
    const m = LINE.exec(l);
    if (m && !out.some((x) => same(x.url, m[2]))) out.push({ id: m[2], url: m[2], name: m[1], description: m[3] || "" });
  }
  return out;
}
/** The text with this favourite added at the end, or taken out; every other line stays as it is. */
export function toggleFav(text, { url, name, description }) {
  const t = String(text || "");
  const keep = t.split("\n").filter((l) => { const m = LINE.exec(l.replace(/\r$/, "")); return !m || !same(m[2], url); });
  if (keep.length < t.split("\n").length) return keep.join("\n");
  const d = plain(description, 200);
  return `${(t.trim() ? t : HEAD).replace(/\s*$/, "")}\n${/^\s*[-*+] .*$/.test(t.trimEnd().split("\n").pop()) ? "" : "\n"}- [${plain(name, 80) || "Plugin"}](${url})${d ? ` - ${d}` : ""}\n`;
}

/** The note, wherever in the vault the user moved it. */
export const favNote = (app) => [...(app.vault ? app.vault.notes.values() : [])].find((n) => !/^(@guest\/|\.)/.test(n.path) && basename(n.path).replace(/\.md$/i, "").toLowerCase() === FAV_NAME.toLowerCase()) || null;
export const favs = (app) => { const n = favNote(app); return n ? readFavs(n.content) : []; };

let last = Promise.resolve();
/** Adds or takes out, one after another: two quick clicks do not write over each other. */
export function setFav(app, item) {
  const run = async () => {
    if (app.flushAll) await app.flushAll(); // what is typed in the note but not saved yet stays
    const n = favNote(app);
    if (!n) return app.vault.create("", FAV_NAME, toggleFav("", item));
    const { docText, writeDoc } = await import("./aipop.js"); // an open note is changed in its editor
    return writeDoc(app, n.path, toggleFav(docText(app, n.path), item));
  };
  return (last = last.catch(() => {}).then(run));
}
