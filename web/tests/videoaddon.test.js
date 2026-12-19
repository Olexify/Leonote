// The video editor is an add-on: out of the app's bundle, built as one file the app knows the SHA-256 of.
import test from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { mkdtempSync, readFileSync, readdirSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

const web = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");

test("the app is built without the editor, and knows the one file it takes", async () => {
  const dir = mkdtempSync(path.join(tmpdir(), "leo-addon-"));
  try {
    execFileSync(process.execPath, [path.join(web, "build.mjs")], { env: { ...process.env, LEONOTE_DIST: dir }, stdio: "pipe" });
    const [file, ...more] = readdirSync(path.join(dir, "addons"));
    assert.equal(more.length, 0);
    const bytes = readFileSync(path.join(dir, "addons", file)), sha = createHash("sha256").update(bytes).digest("hex");
    assert.equal(file, `video-editor-${sha.slice(0, 12)}.js`);
    const js = [...readdirSync(dir).filter((f) => f.endsWith(".js")).map((f) => path.join(dir, f)), ...readdirSync(path.join(dir, "chunks")).map((f) => path.join(dir, "chunks", f))].map((f) => readFileSync(f, "utf8")).join("\n");
    assert.ok(js.includes(sha), "the app names its SHA-256");
    for (const mark of ["Synthwave", "ve-tl-h"]) { assert.ok(bytes.includes(mark), mark); assert.ok(!js.includes(mark), `${mark} is still in the app`); }
    assert.ok(!readFileSync(path.join(dir, "style.css"), "utf8").includes(".ve-tl"), "its styles went with it");
    // it runs, given only the parts videoaddon.js hands it, and exports what the app calls
    const src = readFileSync(path.join(web, "videoaddon.js"), "utf8");
    const asked = new Set([...bytes.toString().matchAll(/__leonoteParts(?:\["([\w.]+)"\]|\.load\("([\w.]+)"\))/g)].map((m) => m[1] || m[2]));
    assert.ok(asked.size >= 6);
    for (const f of asked) assert.ok(src.includes(`"${f}": `), `videoaddon.js does not hand over ${f}`);
    globalThis.__leonoteParts = {};
    for (const f of ["util.js", "icons.js", "ui.js", "media.js", "treestyle.js", "emoji.js"]) globalThis.__leonoteParts[f] = await import(`../${f}`);
    const had = globalThis.document;
    globalThis.document = { createElement: () => ({}), head: { prepend() {} } };
    try {
      const mod = await import("data:text/javascript;base64," + bytes.toString("base64"));
      assert.equal(typeof mod.mountVideo, "function");
      assert.equal(typeof mod.newVideo, "function");
      assert.deepEqual(mod.parseVideo("{}").clips, []);
    } finally { globalThis.document = had; delete globalThis.__leonoteParts; }
  } finally { rmSync(dir, { recursive: true, force: true }); }
});
