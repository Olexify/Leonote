import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

test("Back/Forward steps outlive a restart without naming old tabs or page webviews", () => {
  const js = readFileSync(new URL("../main.js", import.meta.url), "utf8");
  assert.match(js, /const TRAIL_KEY = "leonote\.trail-1"/);
  // every way the trail moves saves it
  assert.equal((js.match(/saveTrail\(\);/g) || []).length, 3);
  // restored steps reopen their place: no tab number from the last run, no page step (its webview is gone)
  assert.match(js, /trail\.list = ok\.map\(\(\[l\]\) => \(\{ \.\.\.l, tab: null \}\)\)/);
  assert.match(js, /l\.kind !== "web"/);
});
