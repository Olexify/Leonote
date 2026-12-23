import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";

const read = (p) => readFileSync(new URL(p, import.meta.url), "utf8");

test("no real password box on a computer: one makes the browser engine offer saved passwords under other boxes", () => {
  assert.match(read("../util.js"), /tag === "input" && props && props\.type === "password" && !TOUCH/);
  for (const f of readdirSync(new URL("../", import.meta.url)).filter((x) => /\.(js|html)$/.test(x) && x !== "util.js")) {
    const src = read("../" + f);
    // made only through h(), which draws the dots itself; shown and hidden only through showSecret()
    assert.doesNotMatch(src, /<input[^>]*type=["']?password/i, f);
    assert.doesNotMatch(src, /\.type = [^;\n]*["']password["']|setAttribute\("type", "password"\)/, f);
  }
});

test("Leonote's own windows are made with form filling off", () => {
  assert.equal(JSON.parse(read("../../src-tauri/tauri.conf.json")).app.windows[0].generalAutofillEnabled, false);
  for (const f of ["webwin.rs", "script.rs", "viewer.rs"]) {
    for (const b of read("../../src-tauri/src/" + f).split("WebviewWindowBuilder::new(").slice(1).filter((x) => /^[^\n]*WebviewUrl::App/.test(x)))
      assert.match(b.slice(0, 400), /general_autofill_enabled\(false\)/, f);
  }
});
