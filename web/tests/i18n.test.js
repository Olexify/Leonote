// The build wraps the words the code shows for translation (scripts/i18n-ast.mjs) and must leave alone what the code
// works with: a key binding, a class, a default folder, a font, a lookup list.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { wrapDisplay } from "../../scripts/i18n-ast.mjs";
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
