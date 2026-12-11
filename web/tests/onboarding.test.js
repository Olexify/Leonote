import test from "node:test";
import assert from "node:assert/strict";
import { USES, hiddenFor } from "../onboarding.js";

test("onboarding: unpicked uses hide their side buttons, other hidden buttons stay hidden", () => {
  const all = new Set(USES.map((u) => u[0]));
  assert.deepEqual(hiddenFor(all, ["graph"]), ["graph"]);
  const picked = new Set(all); picked.delete("video"); picked.delete("focus");
  assert.deepEqual(hiddenFor(picked, ["graph", "video"]).sort(), ["fit", "focus", "graph", "timer", "video"]);
  assert.deepEqual(hiddenFor(all, ["video", "timer"]), []);
});

test("minutesFor: none for no words, at least one once there is a word", async () => {
  const { minutesFor } = await import("../util.js");
  assert.equal(minutesFor(0), 0);
  assert.equal(minutesFor(5), 1);
  assert.equal(minutesFor(460), 2);
  assert.equal(minutesFor(300, 150), 2);
});

test("settings search: everyday words find the settings' own words", async () => {
  const { searchWords, wordsHit } = await import("../settings.js");
  assert.deepEqual(searchWords("dark mode"), ["dark"]);
  assert.deepEqual(searchWords("mode"), ["mode"]); // nothing but filler: kept
  assert.ok(wordsHit(searchWords("start with Windows"), "Launch at login Starts hidden in the tray"));
  assert.ok(wordsHit(searchWords("colour"), "Accent"));
  assert.ok(!wordsHit(searchWords("dark mode"), "Editor font"));
});

test("fuzzy: a match as written is marked exact, a scattered one is not", async () => {
  const { fuzzy } = await import("../search.js");
  assert.equal(fuzzy("phone", "Phone - photos")?.exact, true);
  const s = fuzzy("phone", "Set up the Zettelkasten folders and templates");
  assert.ok(s && !s.exact);
});
