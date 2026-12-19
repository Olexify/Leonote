import test from "node:test";
import assert from "node:assert/strict";
import { snippet, headingsOf } from "../findpanel.js";

test("a match's line is cut round the match", () => {
  assert.deepEqual(snippet("  a fox runs", 4, 7), { pre: "a ", hit: "fox", post: " runs" });
  assert.deepEqual(snippet("x".repeat(60) + "fox" + "y".repeat(200), 60, 63, 10, 20), { pre: "…" + "x".repeat(10), hit: "fox", post: "y".repeat(20) + "…" });
  assert.deepEqual(snippet("- [ ] Press **Ctrl+O** to go", 23, 25), { pre: "Press Ctrl+O ", hit: "to", post: " go" });
  assert.deepEqual(snippet("## fox", 0, 2), { pre: "", hit: "##", post: " fox" });
  assert.deepEqual(snippet("  fox", 0, 2), { pre: "", hit: "  ", post: "fox" });
});

test("headings, not the # of a code block", () => {
  assert.deepEqual(headingsOf(["# One", "text", "```", "# no", "```", "## **Two** ##"]), [{ at: 0, text: "One" }, { at: 24, text: "Two" }]);
});
