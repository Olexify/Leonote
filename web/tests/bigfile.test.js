// A file of any size goes to Rust in pieces, never held whole (host.js sendFile, clip.rs land).
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { sendFile } from "../host.js";

const run = async (size, failAt = -1) => {
  const calls = [], heard = [];
  const invoke = async (cmd, bytes, { headers }) => {
    calls.push({ n: bytes.length, at: headers["x-at"], part: headers["x-part"], total: headers["x-total"], path: headers["x-path"], bytes: [...bytes] });
    if (calls.length - 1 === failAt) throw new Error("disk");
    return calls.length;
  };
  const data = Uint8Array.from({ length: size }, (_, i) => i);
  let got, err;
  try { got = await sendFile("file_import", new Blob([data]), { "x-path": "a" }, (p) => heard.push(p), invoke, 4); } catch (e) { err = e; }
  return { calls, heard, got, err, data: [...data] };
};

test("a big file goes in order, in pieces that add up to it", async () => {
  for (const size of [5, 8, 10]) {
    const r = await run(size);
    assert.deepEqual(r.calls.flatMap((c) => c.bytes), r.data);
    assert.deepEqual(r.calls.map((c) => Number(c.at)), r.calls.map((_, i) => i * 4));
    assert.equal(new Set(r.calls.map((c) => c.part)).size, 1);
    assert.ok(r.calls.every((c) => c.total === String(size) && c.path === "a" && c.n <= 4));
    assert.equal(r.got, r.calls.length);
    assert.equal(r.heard.at(-1), 1);
  }
});

test("a small or empty file goes whole, without piece headers", async () => {
  for (const size of [0, 4]) {
    const r = await run(size);
    assert.equal(r.calls.length, 1);
    assert.equal(r.calls[0].part, undefined);
  }
});

test("a copy that fails throws its pieces away and says why", async () => {
  const r = await run(10, 1);
  assert.equal(r.err.message, "disk");
  assert.equal(r.calls.at(-1).at, "stop");
  assert.equal(r.calls.length, 3);
});

test("no place that takes a dropped file reads it whole or refuses it by size", () => {
  for (const f of ["main.js", "sidebar.js", "outposts.js", "videoedit.js"]) {
    const s = readFileSync(new URL("../" + f, import.meta.url), "utf8");
    assert.ok(!/(over|larger than) 1 GB/.test(s), f);
    assert.ok(!/(importFile|outpostImport|stageExternal)\([^\n]*arrayBuffer/.test(s), f);
  }
});
