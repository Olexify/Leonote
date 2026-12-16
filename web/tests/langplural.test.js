import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import vm from "node:vm";

// loads lang.js as the window does, with a made-up dictionary, and returns its __trf
function trfFor(code, dict) {
  const src = readFileSync(new URL("../lang.js", import.meta.url), "utf8");
  const window = {};
  const ctx = {
    window, Intl, Date, navigator: { languages: [code] }, NodeFilter: { SHOW_TEXT: 4 },
    localStorage: { getItem: () => code },
    XMLHttpRequest: function () { this.open = () => {}; this.send = () => { this.status = 200; this.responseText = JSON.stringify(dict); }; },
    document: { documentElement: {}, body: { querySelectorAll: () => [], }, createTreeWalker: () => ({ nextNode: () => null }) },
  };
  vm.runInNewContext(src, ctx);
  return window.__trf;
}

test("a translation can pick the word by the number (Tag / Tage), not Tag(e)", () => {
  const trf = trfFor("de", { "{0} day{1} left": "noch {0} {0|one:Tag|other:Tage}" });
  assert.equal(trf("{0} day{1} left", [1, ""]), "noch 1 Tag");
  assert.equal(trf("{0} day{1} left", [5, "s"]), "noch 5 Tage");
});

test("languages with more forms get theirs (Ukrainian 1 / 3 / 5)", () => {
  const trf = trfFor("uk", { "{0} day{1}": "{0} {0|one:день|few:дні|many:днів|other:дня}" });
  assert.deepEqual([1, 3, 5, 21].map((n) => trf("{0} day{1}", [n, ""])), ["1 день", "3 дні", "5 днів", "21 день"]);
});

test("a text with only the English ending and no number in it picks by the ending", () => {
  const trf = trfFor("de", { "Delete the note{0}?": "{0|one:Die Notiz|other:Die Notizen} löschen?" });
  assert.equal(trf("Delete the note{0}?", [""]), "Die Notiz löschen?");
  assert.equal(trf("Delete the note{0}?", ["s"]), "Die Notizen löschen?");
});

test("a missing form falls back to other, and plain patterns are unchanged", () => {
  const trf = trfFor("de", { "{0} item{1}": "{0} {0|other:Elemente}", "{0} open": "{0} offen" });
  assert.equal(trf("{0} item{1}", [1, ""]), "1 Elemente");
  assert.equal(trf("{0} open", [3]), "3 offen");
});
