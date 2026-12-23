// The build wraps the words the code shows for translation (scripts/i18n-ast.mjs) and must leave alone what the code
// works with: a key binding, a class, a default folder, a font, a lookup list.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { displayStrings, wrapDisplay } from "../../scripts/i18n-ast.mjs";
import { isWords } from "../../scripts/i18n-words.mjs";

test("i18n: shown words are wrapped, names the code uses are not", () => {
  const src = [
    `h("button", { class: "btn " + (on ? " is-on" : ""), title: "Delete the clip", onclick }, "Save");`,
    `keymap.of([{ key: "Enter", run }]);`,
    `const root = settings.templateFolder || "Templates";`,
    `const FONTS = ["Segoe UI", "Georgia"];`,
    `if (["Shift", "Control"].includes(e.key)) stop();`,
    "toast(`${n} notes moved`);",
    `el.className = at ? "w now" : "w";`,
    `stat(n, "words");`,
    `const P = { lookArgs: ' --tools "Read,Grep,Glob"', hint: "claude mcp add leonote -- x" };`,
    `el.style.background = "linear-gradient(90deg, transparent 1px, var(--a) 2px)";`,
  ].join("\n");
  const out = wrapDisplay(src);
  assert.match(out, /title: __tr\("Delete the clip"\)/);
  assert.match(out, /__tr\("Save"\)/);
  assert.match(out, /__trf\("\{0\} notes moved", \[n\]\)/);
  assert.match(out, /stat\(n, __tr\("words"\)\)/);
  // a template inside another's ${} is translated as well, not left in English
  assert.match(wrapDisplay("toast(`${n} words${m ? ` · ${m} min read` : \"\"}`);"), /__trf\("\{0\} words\{1\}", \[n, m \? __trf\(" · \{0\} min read", \[m\]\) : ""\]\)/);
  for (const kept of [`"btn "`, `" is-on"`, `key: "Enter"`, `|| "Templates"`, `["Segoe UI", "Georgia"]`, `["Shift", "Control"]`, `"w now"`, `' --tools "Read,Grep,Glob"'`, `"claude mcp add leonote -- x"`, `"linear-gradient(90deg, transparent 1px, var(--a) 2px)"`])
    assert.ok(out.includes(kept), kept + " was wrapped");
});

test("i18n: every dictionary keeps the placeholders of the English", () => {
  for (const lang of ["uk", "de", "es", "pl", "pt", "ja"]) {
    const d = JSON.parse(readFileSync(new URL(`../locales/${lang}.json`, import.meta.url), "utf8"));
    for (const [en, tr] of Object.entries(d)) {
      const a = new Set(en.match(/\{\d+\}/g) || []);
      for (const k of tr.match(/\{\d+\}/g) || []) assert.ok(a.has(k), `${lang}: ${en} -> ${tr} has ${k}`);
    }
  }
});

test("i18n: sentences with ';' or ':' are words; CSS, an iframe allow list and a command are not", () => {
  for (const s of ["Pick the rest; the others hide", "Move it; P pins it where it is", "Select mode: a click adds a file, another click takes it back; a box picks them all", "This folder is not a git repository yet.", "Unpin all ({0})", "Jump to a note, type a new name, or > for commands…", "Type a site, or an address with {q} where the words go.", "Repeat: off (R)", "Your task - you do it.\nClick to give it to AI.", "{0}\nClick to copy the path"]) assert.ok(isWords(s), s);
  for (const s of ["color: red; margin: 0 4px;", "autoplay; encrypted-media; fullscreen", "git commit -m", "a;b", "tags: [a, b]", "status: done", "# Title\nSome text here", "---\ntype: skill\n---", "One line\n\nAnother line"]) assert.ok(!isWords(s), s);
});

test("i18n: the command box's prompt and key hints reach the catalogue (they stayed English)", () => {
  const cat = new Set(JSON.parse(readFileSync(new URL("../locales/_catalogue.json", import.meta.url), "utf8")));
  for (const s of ["Run a command…", "open", "navigate", "open as a page", "save", "commands"]) assert.ok(cat.has(s), s);
});

test("i18n: accent colours are shown by name, not by their settings key (the grid showed 'amber', 'leaf' in English)", async () => {
  const { ACCENTS, ACCENT_NAMES } = await import("../settingsdata.js");
  const cat = new Set(JSON.parse(readFileSync(new URL("../locales/_catalogue.json", import.meta.url), "utf8")));
  for (const k of Object.keys(ACCENTS)) assert.ok(cat.has(ACCENT_NAMES[k]), k);
  const set = readFileSync(new URL("../settings.js", import.meta.url), "utf8"), ob = readFileSync(new URL("../onboarding.js", import.meta.url), "utf8");
  assert.ok(!/title: k,|text: k \}/.test(set) && !/"aria-label": k,/.test(ob));
});

test("i18n: 'Free' is free-form (graph layout, drawing guide, crop shape), never 'free of charge'", () => {
  const price = /kostenlos|gratis|無料|darmow|безкоштов/i;
  for (const l of ["de", "es", "ja", "pl", "pt", "uk"]) {
    const t = JSON.parse(readFileSync(new URL(`../locales/${l}.json`, import.meta.url), "utf8")).Free;
    assert.ok(t && !price.test(t), `${l}: ${t}`);
  }
});

test("a small word chosen by ?: is translated where it is shown: stat(n, n === 1 ? \"note\" : \"notes\")", () => {
  const out = wrapDisplay(`stat(n, n === 1 ? "note" : "notes"); h("span", { text: on ? "away" : "missing" }); x = a ? "on" : "off";`);
  assert.match(out, /__tr\("note"\) : __tr\("notes"\)/);
  assert.match(out, /__tr\("away"\) : __tr\("missing"\)/);
  assert.match(out, /x = a \? "on" : "off"/);
});

test("lang.js on a phone prefers the long-press translation of a right-click text, and falls back to the right-click one", async () => {
  const fs = await import("node:fs");
  const vm = await import("node:vm");
  const src = fs.readFileSync(new URL("../lang.js", import.meta.url), "utf8");
  const dict = { "Right-click a note": "RC", "Long-press a note": "LP", "Right-click only": "RC2", "Ctrl+right-click it": "CRC" };
  const run = (ua) => {
    const win = {};
    const ctx = { window: win, navigator: { userAgent: ua, languages: ["uk"] }, location: { search: "" }, URLSearchParams,
      localStorage: { getItem: () => "uk", setItem() {} }, document: { documentElement: {}, querySelectorAll: () => [], addEventListener() {} },
      XMLHttpRequest: function () { this.open = () => {}; this.send = () => { this.status = 200; this.responseText = JSON.stringify(dict); }; },
      Date, Intl, String, JSON, Object, Array };
    try { vm.runInNewContext(src, ctx); } catch {}
    return win.__tr;
  };
  const phone = run("Mozilla/5.0 (Linux; Android 14)"), pc = run("Mozilla/5.0 (Windows NT 10.0)");
  assert.equal(phone("Right-click a note"), "LP");
  assert.equal(phone("Right-click only"), "RC2");
  assert.equal(phone("Ctrl+right-click it"), "CRC");
  assert.equal(pc("Right-click a note"), "RC");
  const cat = JSON.parse(fs.readFileSync(new URL("../locales/_catalogue.json", import.meta.url), "utf8"));
  assert.ok(cat.filter((s) => /ong-press/.test(s)).length > 50);
});

test("a default folder keeps its name, the words shown in its place are translated", () => {
  const texts = (src) => displayStrings(src).map((d) => d.text);
  assert.deepEqual(texts('open(s.docsFolder || "Docs"); const d = `${s.docsFolder || "Docs"}/a.md`;'), []);
  assert.deepEqual(texts('h("span", { class: "x", text: dir || "Vault root" })'), ["Vault root"]);
  assert.ok(texts('toast(`Moved to ${dir || "the vault root"}`)').includes("the vault root"));
});
