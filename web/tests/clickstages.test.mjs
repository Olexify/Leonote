import { test } from "node:test";
import assert from "node:assert";
import { EditorState } from "@codemirror/state";
import { clickStages } from "../editor.js";

const stagesAt = (text, i) => { const s = EditorState.create({ doc: text }); return clickStages(s, i).map(([a, b]) => text.slice(a, b)); };

test("clicks in one place go round caret, word, between spaces, line - repeats left out", () => {
  // a mail address in a sentence: all four
  assert.deepEqual(stagesAt("mail me@ex.com now", 8), ["", "ex", "me@ex.com", "mail me@ex.com now"]);
  // a plain word: between spaces is the word, so the third click is the line
  assert.deepEqual(stagesAt("plain word here", 7), ["", "word", "plain word here"]);
  // one solid run: the double click takes the line, the third lets go
  assert.deepEqual(stagesAt("AAAAAAAAA", 3), ["", "AAAAAAAAA"]);
});
