// A phone (or an iPad, which calls itself a Macintosh) has no Leonote browser tabs: links open in its browser.
// And iOS wants to hear why the microphone is asked for, or it closes the app.
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";

const read = (p) => fs.readFileSync(new URL(p, import.meta.url), "utf8");
const outside = async (userAgent, maxTouchPoints) => {
  Object.defineProperty(globalThis, "navigator", { value: { userAgent, maxTouchPoints }, configurable: true });
  return (await import("../util.js?" + encodeURIComponent(userAgent + maxTouchPoints))).WEB_OUTSIDE;
};

test("which devices open links outside", async () => {
  assert.equal(await outside("Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X)", 5), true);
  assert.equal(await outside("Mozilla/5.0 (Linux; Android 15)", 5), true);
  assert.equal(await outside("Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7)", 5), true, "an iPad");
  assert.equal(await outside("Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7)", 0), false, "a Mac");
  assert.equal(await outside("Mozilla/5.0 (Windows NT 10.0; Win64; x64)", 10), false, "a Windows touch screen");
});

test("both ways to a web tab ask first", () => {
  assert.match(read("../main.js"), /app\.newWebTab = \(.*?=> WEB_OUTSIDE && /);
  assert.match(read("../split.js"), /if \(WEB_OUTSIDE && text\) return app\.openUrl/);
});

test("iOS is told why the microphone is asked for", () => {
  assert.match(read("../../src-tauri/Info.ios.plist"), /<key>NSMicrophoneUsageDescription<\/key>\s*<string>[^<]{20,}<\/string>/);
});
