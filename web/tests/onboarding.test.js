import test from "node:test";
import assert from "node:assert/strict";
import { USES, hiddenFor } from "../onboarding.js";

test("onboarding: unpicked uses hide their side buttons, other hidden buttons stay hidden", () => {
  const all = new Set(USES.map((u) => u[0]));
  assert.deepEqual(hiddenFor(all, ["graph"]), ["graph"]);
  const picked = new Set(all); picked.delete("draw"); picked.delete("focus");
  assert.deepEqual(hiddenFor(picked, ["graph", "video"]).sort(), ["fit", "focus", "graph", "sketch", "timer", "video"]);
  assert.deepEqual(hiddenFor(all, ["sketch", "timer"]), []);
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

test("onboarding: a phone's tour speaks of taps and the phone, not keys and a folder", async () => {
  const src = (await import("node:fs")).readFileSync(new URL("../onboarding.js", import.meta.url), "utf8");
  assert.match(src, /phone\(\) \?[^]*Three taps are enough to start[^]*: \[[^]*Three keys are enough to start/);
  assert.match(src, /phone\(\) \?[^]*On this phone, as plain Markdown files[^]*: \[[^]*Plain Markdown files in this folder/);
  assert.match(src, /if \(!phone\(\)\) Promise\.resolve\(app\.host\.vaultCandidates/, "no Obsidian vaults offered on a phone");
});

test("home first steps: a phone gets taps, a computer keeps its keys", async () => {
  const src = (await import("node:fs")).readFileSync(new URL("../home.js", import.meta.url), "utf8");
  for (const [tap, key] of [["Tap the search button at the top", "Ctrl+N - or press Ctrl+O"], ["Today, at the bottom", "Alt+D"], ["Every command Leonote has, by its name", "Ctrl+P lists everything"]])
    assert.match(src, new RegExp("phone \\? \"[^\"]*" + tap + "[^\"]*\" : \"[^\"]*" + key.replace(/[+]/g, "\\+")));
});

test("settings on a phone: no tray, login start, Recycle Bin, Explorer settings file or shortcut rows", async () => {
  const src = (await import("node:fs")).readFileSync(new URL("../settings.js", import.meta.url), "utf8");
  for (const label of ["Keep running when closed", "Settings file", "Delete moves things to", "Check a shortcut"])
    assert.match(src, new RegExp("phone \\? null : row\\(\"" + label + "\""), label);
  assert.match(src, /phone \? null : app\.packaged\s*\? row\("Launch at login"/);
  assert.match(src, /if \(phone && !count\) return null;/, "a group left empty on a phone is not shown");
});

test("settings on a phone: no tab strip, Explorer or hover rows, and its hints carry no Ctrl or Alt keys", async () => {
  const src = (await import("node:fs")).readFileSync(new URL("../settings.js", import.meta.url), "utf8");
  assert.match(src, /phone \? null : group\("Tabs"/);
  for (const label of ["Hovering a card starts its time over", "Also pictures, songs and videos", "Also code and data files"])
    assert.match(src, new RegExp("phone \\? null : row\\(\"" + label + "\""), label);
  for (const m of src.matchAll(/phone \? "([^"]*)" : "/g)) assert.doesNotMatch(m[1], /Ctrl|Alt\+|Shift\+|[Hh]over|Windows|Explorer/, m[1]);
});

test("commands on a phone: tray, window zoom, Explorer, tab pins and the script window are not offered", async () => {
  const src = (await import("node:fs")).readFileSync(new URL("../main.js", import.meta.url), "utf8");
  const m = src.match(/const COMPUTER_ONLY = new Set\(\[([^\]]*)\]\)/);
  assert.ok(m, "the phone's list of computer-only commands");
  for (const id of ["to-tray", "zoom-window-reset", "reveal", "pin-tab", "read-script"]) {
    assert.ok(m[1].includes(`"${id}"`), id);
    assert.ok(src.includes(`{ id: "${id}"`), `${id} is still a command`);
  }
});

test("outposts on a phone: the sidebar section and both Settings groups are left out", async () => {
  const fs = await import("node:fs");
  const css = fs.readFileSync(new URL("../styles/app.css", import.meta.url), "utf8");
  assert.match(css, /\.is-phone \.op-sec,[^{]*\{ display: none !important; \}/);
  const src = fs.readFileSync(new URL("../settings.js", import.meta.url), "utf8");
  assert.match(src, /phone \? null : group\("Outposts"/);
  assert.match(src, /phone \? null : group\("Search on this PC"/);
});

test("search on a phone: no Open tabs or This PC scope, and no key hint", async () => {
  const src = (await import("node:fs")).readFileSync(new URL("../searchview.js", import.meta.url), "utf8");
  assert.match(src, /phone \? SCOPES\.filter\(\(\[id\]\) => id !== "tabs" && id !== "pc"\) : SCOPES/);
  assert.match(src, /phone \? h\("p", \{ text: "Words match anywhere\." \}\)/);
});

test("toasts on a phone: key clauses are left off, a sentence built on a key stays", async () => {
  const { withoutKeys: w } = await import("../ui.js");
  assert.equal(w("Moved a.md to trash · Ctrl+Z in the file list brings it back"), "Moved a.md to trash");
  assert.equal(w("Removed from Mix - Ctrl+Z brings it back"), "Removed from Mix");
  assert.equal(w("Stroke colour #fff (Alt+click picks a fill)"), "Stroke colour #fff");
  assert.equal(w("Pictures went to the trash · Ctrl+Z brings them back · still in 2 other notes"), "Pictures went to the trash · still in 2 other notes");
  assert.equal(w("Frame 1 holds your drawing. Ctrl+D duplicates it"), "Frame 1 holds your drawing. Ctrl+D duplicates it");
  assert.equal(w("Saved - all good"), "Saved - all good");
  assert.equal(w("Ctrl+Z"), "Ctrl+Z");
});

test("passwords on a phone: the browser's own password rows (Windows only) are left out, the vault stays", async () => {
  const src = (await import("node:fs")).readFileSync(new URL("../settings.js", import.meta.url), "utf8");
  assert.match(src, /phone \? null : row\("Offer to save passwords"/);
  assert.match(src, /phone \? null : row\("Saved passwords"/);
  assert.match(src, /row\("Your password vault"/);
});

test("speech on a phone: no Windows recogniser or Whisper module - the first cloud model stands in", async () => {
  const { speechOf, missingKey } = await import("../speech.js");
  assert.equal(speechOf("local", false).id, "local");
  assert.equal(speechOf("windows", false).id, "windows");
  assert.equal(speechOf("local", true).id, "groq");
  assert.equal(speechOf("windows", true).id, "groq");
  assert.equal(speechOf("openai", true).id, "openai");
  const app = (have) => ({ settings: {}, host: { aiKeysHave: async () => have } });
  assert.equal(await missingKey(app([]), speechOf("local", false)), "");
  assert.match(await missingKey(app([]), speechOf("groq")), /^No Groq · Whisper key yet/);
  assert.equal(await missingKey(app(["speech-groq"]), speechOf("groq")), "");
});

test("password vault on a phone: no Copy button (the safe clipboard is Windows' own), Show stays", async () => {
  const src = (await import("node:fs")).readFileSync(new URL("../passwords.js", import.meta.url), "utf8");
  assert.match(src, /contains\("is-phone"\) \? null : h\("button", \{ class: "icon-btn", title: "Copy the password/);
  assert.match(src, /title: "Show for 15 seconds"/);
});

test("browser add-ons on a phone: the group is left out (installing one is Windows-only)", async () => {
  const src = (await import("node:fs")).readFileSync(new URL("../settings.js", import.meta.url), "utf8");
  assert.match(src, /phone \? null : group\("Browser add-ons"/);
});

test("optional modules on a phone: the group is left out (Whisper, ffmpeg and the others are computer programs)", async () => {
  const src = (await import("node:fs")).readFileSync(new URL("../settings.js", import.meta.url), "utf8");
  assert.match(src, /phone \? null : group\("Optional modules"/);
});

test("tools on a phone: a missing program is said plainly, no install is offered", async () => {
  const saved = globalThis.document;
  const said = [];
  globalThis.document = { documentElement: { classList: { contains: (c) => c === "is-phone" } } };
  try {
    const { ensureTool } = await import("../tools.js");
    const app = { toast: (t) => said.push(t), host: { onlineTools: async () => ({}), toolInstall: async () => { throw new Error("must not install"); } } };
    assert.equal(await ensureTool(app, "ffmpeg", "Saving a GIF"), null);
    assert.deepEqual(said, ["Saving a GIF needs ffmpeg, a computer program - it works in Leonote on a computer."]);
  } finally { globalThis.document = saved; }
});

test("speech setup on a phone: said plainly, nothing offered to download", async () => {
  const saved = globalThis.document, said = [];
  globalThis.document = { documentElement: { classList: { contains: (c) => c === "is-phone" } } };
  try {
    const { setupSpeech } = await import("../tools.js");
    const app = { toast: (t) => said.push(t), host: { onlineTools: async () => { throw new Error("must not look"); } } };
    assert.equal(await setupSpeech(app), false);
    assert.match(said[0], /^Hearing what is said in a video needs Whisper, a computer program/);
  } finally { globalThis.document = saved; }
  const src = (await import("node:fs")).readFileSync(new URL("../videoedit.js", import.meta.url), "utf8");
  assert.match(src, /contains\("is-phone"\) \? null : h\("button", \{ class: "btn btn-sm btn-primary", onclick: async \(\) => \{ const \{ setupSpeech \}/);
});

test("menus on a phone: Show in Explorer and Paste files here are left out, also in sub-menus; the phone view is computer-only", async () => {
  const { forPhone } = await import("../ui.js");
  const out = forPhone([{ label: "Open" }, null, "sep", { label: "Show in Explorer" }, { label: "More", sub: [{ label: "Paste files here" }, { label: "Rename" }] }]);
  assert.deepEqual(out.map((x) => x && x.label), ["Open", null, undefined, "More"]);
  assert.deepEqual(out[3].sub.map((x) => x.label), ["Rename"]);
  const fs = await import("node:fs");
  assert.match(fs.readFileSync(new URL("../main.js", import.meta.url), "utf8"), /"read-script", "phone", "split-web", "web-bookmarks", "web-history"\]\)/);
  assert.match(fs.readFileSync(new URL("../sidebar.js", import.meta.url), "utf8"), /phoneBtn\.hidden = onPhone \|\|/);
});

test("Show in Explorer buttons on a phone: the file view's and the picture viewer's are left out", async () => {
  const fs = await import("node:fs");
  assert.match(fs.readFileSync(new URL("../fileview.js", import.meta.url), "utf8"), /contains\("is-phone"\) \? null : h\("button", \{ class: "icon-btn", title: "Show in Explorer"/);
  assert.match(fs.readFileSync(new URL("../images.js", import.meta.url), "utf8"), /contains\("is-phone"\)\) actions = \{ \.\.\.actions, explorer: null \}/);
});

test("Home's counts: the label is the translated phrase without its number, so a translation's own form fits any count", async () => {
  const { statLabel } = await import("../home.js");
  assert.equal(statLabel(6, "6 notes"), "notes");
  assert.equal(statLabel(6, "Нотаток: 6"), "нотаток");
  assert.equal(statLabel(6, "6 Notizen"), "Notizen");
  assert.equal(statLabel("12k", "Слів: 12k"), "слів");
  assert.equal(statLabel(2, "2 зроблено цього тижня"), "зроблено цього тижня");
  assert.equal(statLabel(3, "notes"), "notes");
});

test("on a phone: no Laya install/start, no Claude Code import", async () => {
  const fs = await import("node:fs");
  const st = fs.readFileSync(new URL("../settings.js", import.meta.url), "utf8");
  assert.match(st, /phone \? null : group\("Claude Code"/);
  assert.equal((st.match(/phone \? null : h\("button", \{ class: "btn", onclick: \(\) => app\.host\.laya(Install|Start)/g) || []).length, 2);
});

test("on a phone, Settings and About speak of the phone and of a Laya server, not of 'this computer'", async () => {
  const fs = await import("node:fs");
  const st = fs.readFileSync(new URL("../settings.js", import.meta.url), "utf8");
  for (const s of ["Laya - your own server", "or your own Laya server.", "restore it on another device.", "never leaves your phone.", "Where your Laya server listens"]) assert.ok(st.includes(s), s);
  assert.match(fs.readFileSync(new URL("../support.js", import.meta.url), "utf8"), /leaves this phone unless/);
});

test("the tour's 'What will you use it for?' step on a phone points to More, not a right-click", async () => {
  const fs = await import("node:fs");
  const ob = fs.readFileSync(new URL("../onboarding.js", import.meta.url), "utf8");
  assert.match(ob, /phone\(\) \? "Notes are always there\. Pick the rest; the others hide from the side menu, and More at the bottom still has every one\."/);
});

test("Docs on a phone says 'Tap one to copy it'", async () => {
  const fs = await import("node:fs");
  assert.match(fs.readFileSync(new URL("../docsview.js", import.meta.url), "utf8"), /is-phone"\) \? "Your ready texts - letters, replies, prompts\. Tap one to copy it/);
});

test("the 'nothing to undo' message on a phone says tap, not click", async () => {
  const fs = await import("node:fs");
  assert.match(fs.readFileSync(new URL("../main.js", import.meta.url), "utf8"), /is-phone"\) \? "Nothing to undo here - tap into the note you mean first"/);
});

test("Tasks: friendlier Upcoming/Archive empty texts; the Trash note on a phone points to Undo, not Ctrl+Z", async () => {
  const fs = await import("node:fs");
  const tv = fs.readFileSync(new URL("../tasksview.js", import.meta.url), "utf8");
  assert.ok(tv.includes("A task added here starts tomorrow - or write ^fri in it for another day."));
  assert.ok(tv.includes("Tasks you completed more than a day ago move here, so Inbox stays short."));
  assert.match(tv, /is-phone"\) \? " Each task here .*Undo on the message brings back/);
});

test("the 'picture still used' dialog on a phone says undo and tap, not Ctrl+Z and click", async () => {
  const fs = await import("node:fs");
  assert.match(fs.readFileSync(new URL("../main.js", import.meta.url), "utf8"), /is-phone"\) \? "Its link left this note\..*until you undo\)\. Tap a place to go there\."/);
});
