// Checkbox lines of notes, and the ids written into them: node --test web/tests/
import { test } from "node:test";
import assert from "node:assert/strict";
import { taskLines, tickLine, parseNote } from "../mdparse.js";
import { inFolders, plainTask } from "../notetasks.js";
import { madeHere, newId, withoutId, answerOf } from "../noteids.js";
import { setFrontField } from "../projects.js";

const NOTE = "---\ntitle: x\n- [ ] not this\n---\n# Day\r\n- [ ] call [[People/Anna|Anna]]\r\n  1. [x] done\n```\n- [ ] code\n```\n- [ ] same\n- [ ] same\n";

test("taskLines: the lines parseNote counts, front matter and code left out", () => {
  const t = taskLines(NOTE), n = parseNote(NOTE);
  assert.deepEqual(t.map((x) => [x.line, x.done]), [[5, false], [6, true], [10, false], [11, false]]);
  assert.equal(t.length, n.tasks);
  assert.equal(t.filter((x) => x.done).length, n.done);
});

test("tickLine: only that mark changes, line endings kept", () => {
  const [a, b] = taskLines(NOTE);
  const r = tickLine(NOTE, a, true);
  assert.equal(r.content, NOTE.replace("- [ ] call", "- [x] call"));
  assert.equal(tickLine(r.content, { ...a, raw: r.raw }, false).content, NOTE);
  assert.equal(tickLine(NOTE, b, false).content, NOTE.replace("[x] done", "[ ] done"));
});

test("tickLine: a moved line is found again; changed or ambiguous, nothing is written", () => {
  const [a, , c] = taskLines(NOTE);
  assert.ok(tickLine("new first line\n\n" + NOTE.slice(NOTE.indexOf("# Day")), a, true).content.includes("- [x] call"));
  assert.equal(tickLine(NOTE.replace("call", "write to"), a, true), null);
  assert.equal(tickLine("x\n" + NOTE.slice(NOTE.indexOf("# Day")), c, true), null);
});

test("folders and the words shown", () => {
  assert.ok(inFolders("Work/a/b.md", ["work"]) && inFolders("b.md", [""]));
  assert.ok(!inFolders("Workshop/b.md", ["Work"]) && !inFolders("b.md", []));
  assert.equal(plainTask("call [[People/Anna|Anna]] about **the** [plan](http://x)"), "call Anna about the plan");
});

test("ids: only Leonote's own are taken out, the note comes back as it was", () => {
  assert.ok(madeHere(newId()));
  for (const own of ["202612171200", "20261217120000", "my-note", "42", "", null, "zzzzzzzzzzzz", "projectplan"]) assert.ok(!madeHere(own), String(own));
  for (const was of ["Body\n", "---\ntags: [a]\n---\nBody\n"]) assert.equal(withoutId(setFrontField(was, "id", newId())), was);
  assert.equal(withoutId("no header"), "no header");
});

test("the answer: asked once, the old switch and ids already given count", () => {
  assert.equal(answerOf({}, true), null);
  assert.equal(answerOf(null, undefined), null);
  assert.equal(answerOf({ told: true }, true), true);
  assert.equal(answerOf({ told: true }, false), false);
  assert.equal(answerOf({ ok: false, told: true }, true), false);
});
