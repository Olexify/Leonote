import { test } from "node:test";
import assert from "node:assert/strict";
import { headKey, daySection } from "../dailynote.js";
import { fenceOf, closeWith } from "../fences.js";
import { EditorState } from "@codemirror/state";
import { markdownLanguage } from "@codemirror/lang-markdown";

const T = "# {DD}.{MM}.{YYYY}";
const put = (content, day, top = false, tpl = T) => {
  const [y, m, d] = day.split("-");
  const r = daySection(content, { heading: tpl.replace("{DD}", d).replace("{MM}", m).replace("{YYYY}", y), tpl, top, day });
  assert.equal(headKey(tpl, r.lines[r.idx], Number(y)), day);
  return r.lines.join("\n");
};

test("a day's heading is read back, and a date that is none is not", () => {
  assert.equal(headKey(T, "# 21.12.2026"), "2026-12-21");
  assert.equal(headKey("## {dddd} {DD}/{MM}", "## Monday 21/12", 2026), "2026-12-21");
  assert.equal(headKey(T, "# 31.02.2026"), null);
  assert.equal(headKey(T, "# 2026"), null);
});

test("a new day goes to the end, or under the title at the top", () => {
  assert.equal(put("# 2026\n\n# 20.12.2026\nx\n", "2026-12-21"), "# 2026\n\n# 20.12.2026\nx\n\n# 21.12.2026\n\n");
  assert.equal(put("# 2026\n\n# 20.12.2026\nx\n", "2026-12-21", true), "# 2026\n\n# 21.12.2026\n\n\n# 20.12.2026\nx\n");
  assert.equal(put("---\na: 1\n---\n# 20.12.2026\nx", "2026-12-21", true), "---\na: 1\n---\n# 21.12.2026\n\n\n# 20.12.2026\nx");
});

test("an older day goes between its neighbours, whichever way the note runs", () => {
  assert.equal(put("# 2026\n\n# 18.12.2026\na\n\n# 20.12.2026\nb\n", "2026-12-19"), "# 2026\n\n# 18.12.2026\na\n\n# 19.12.2026\n\n\n# 20.12.2026\nb\n");
  assert.equal(put("# 20.12.2026\nb\n\n# 18.12.2026\na", "2026-12-19", true), "# 20.12.2026\nb\n\n# 19.12.2026\n\n\n# 18.12.2026\na");
  assert.equal(put("# 20.12.2026\nb\n\n# 18.12.2026\na", "2026-12-17"), "# 20.12.2026\nb\n\n# 18.12.2026\na\n\n# 17.12.2026\n\n"); // the note's own order wins
  assert.equal(put("# 2026\n\n# 20.12.2026\nb", "2026-12-19"), "# 2026\n\n# 19.12.2026\n\n\n# 20.12.2026\nb");
});

test("a day already there is found, not added", () => {
  const r = daySection("# 20.12.2026\nb", { heading: "# 20.12.2026", tpl: T, top: false, day: "2026-12-20" });
  assert.deepEqual([r.idx, r.changed], [0, false]);
});

const fence = (text) => {
  const doc = EditorState.create({ doc: text }).doc;
  let node = null;
  markdownLanguage.parser.parse(text).iterate({ enter: (n) => { if (n.name === "FencedCode") node = n.node; } });
  return fenceOf(node, doc);
};

test("a code block: long fences, ~~~ and quotes are closed with their own marks", () => {
  assert.ok(fence("```js\na\n```").close);
  assert.ok(fence("````md\n```\na\n```\n````").close);
  assert.equal(fence("````md\n```\na\n```").close, null);
  assert.ok(fence("> ```\n> a\n> ```").close);
  assert.equal(fence("> ```\n> a\n>\n>   b\n> ```").code(), "a\n\n  b");
  assert.equal(closeWith(fence("~~~\na")), "\n~~~\n");
  assert.equal(closeWith(fence("````\na")), "\n````\n");
  assert.equal(closeWith(fence("> ```\n> a")), "\n> ```\n");
  assert.equal(closeWith(fence("- ```\n  a")), "\n  ```\n");
});
