// A compressed video takes its original's place - and the original goes only when nothing needs it any more.
import { test } from "node:test";
import assert from "node:assert/strict";
const el = () => ({ style: {}, dataset: {}, classList: { contains: () => false, add() {}, remove() {}, toggle() {} }, append() {}, setAttribute() {}, addEventListener() {} });
globalThis.document = { documentElement: el(), body: el(), head: el(), createElement: el, createElementNS: el, createTextNode: el, addEventListener() {}, getElementById: () => null };
globalThis.window = { addEventListener() {}, matchMedia: () => ({ matches: true }) };
const { swapIn, originalFate } = await import("../videoshrink.js");

function setup(paths, { used = [], project = "", trashFails = false } = {}) {
  const log = [];
  const files = new Map(paths.map((p) => [p, { path: p }]));
  globalThis.fetch = async () => ({ ok: true, text: async () => project });
  return { log, files, app: {
    settings: {}, host: { assetUrl: (p) => p }, flushAll: async () => log.push("flush"), fileChanged: (p) => log.push("changed " + p),
    vault: { files, usedIn: () => used,
      relinkFile: async (a, b) => log.push(`relink ${a} > ${b}`),
      renameFile: async (a, b) => { assert.ok(!files.has(b), "never onto a file that is there"); files.delete(a); files.set(b, {}); log.push(`rename ${a} > ${b}`); },
      trashFile: async (p, mode) => { if (trashFails) throw new Error("in use"); files.delete(p); log.push(`trash ${p} ${mode || ""}`.trim()); } } } };
}

test("same kind of file: the original goes, the copy takes its name", async () => {
  const s = setup(["v/a.mp4", "v/a (compressed).mp4"]);
  assert.deepEqual(await swapIn(s.app, "v/a.mp4", "v/a (compressed).mp4", "forever"), { path: "v/a.mp4" });
  assert.deepEqual(s.log, ["flush", "trash v/a.mp4 forever", "rename v/a (compressed).mp4 > v/a.mp4", "changed v/a.mp4"]);
});
test("another kind: links move first, then the original goes", async () => {
  const s = setup(["a.mov", "a (compressed).mp4"]);
  assert.equal((await swapIn(s.app, "a.mov", "a (compressed).mp4", "trash")).path, "a.mp4");
  assert.deepEqual(s.log, ["flush", "rename a (compressed).mp4 > a.mp4", "relink a.mov > a.mp4", "trash a.mov"]);
});
test("its name is taken: the copy keeps its own", async () => {
  const s = setup(["a.mov", "A.mp4", "a (compressed).mp4"]);
  assert.equal((await swapIn(s.app, "a.mov", "a (compressed).mp4", "trash")).path, "a (compressed).mp4");
});
test("the original stays: keep both, still in a note, in a video project, or held open", async () => {
  for (const [opt, fate] of [[{}, "keep"], [{ used: [{}] }, "forever"], [{ project: '{"src":"a.mov"}' }, "forever"], [{ trashFails: true }, "forever"]]) {
    const s = setup(["a.mov", "a (compressed).mp4", ...(opt.project ? ["p.leovideo"] : [])], opt);
    const r = await swapIn(s.app, "a.mov", "a (compressed).mp4", fate);
    assert.ok(s.files.has("a.mov"), JSON.stringify(opt));
    assert.equal(!!r.stays, fate !== "keep");
  }
});
test("for good only where the copy was checked", () => {
  const app = { settings: { videoOriginal: "forever" } };
  assert.equal(originalFate(app, true), "forever");
  assert.equal(originalFate(app, false), "trash");
  assert.equal(originalFate({ settings: {} }, true), "keep");
});
test("Disk space offers Compress on a video of the vault, and counts again after it", async () => {
  const s = (await import("node:fs")).readFileSync(new URL("../sizes.js", import.meta.url), "utf8");
  assert.match(s, /!dir && VIDEO\.test\(p\) && app\.vault\.files\.has\(relOf\(p\)\)[^\n]*onDone: recount/);
});
