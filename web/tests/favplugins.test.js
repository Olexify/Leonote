import test from "node:test";
import assert from "node:assert/strict";
const { readFavs, toggleFav, favUrl, favNote, favs, setFav, FAV_NAME } = await import("../favplugins.js");

test("a favourite goes into the note and out of it, and every other line stays", () => {
  const a = { url: "https://github.com/a/tags", name: "Tags", description: "Shows tags." };
  const b = { url: favUrl({ repo: "o/all", id: "clock" }), name: "Clock", description: "" };
  const one = toggleFav("", a), two = toggleFav(one, b);
  assert.deepEqual(readFavs(two).map((f) => [f.name, f.url, f.description]), [["Tags", a.url, "Shows tags."], ["Clock", "https://github.com/o/all#clock", ""]]);
  assert.equal(toggleFav(two, b), one);
  const own = "my words\r\n\r\n* [Tags](https://github.com/A/Tags) - mine\r\nmore\r\n";
  assert.equal(toggleFav(own, a), "my words\r\n\r\nmore\r\n", "a hand-written line counts, whatever its case");
  assert.ok(toggleFav("my words", a).startsWith("my words\n\n- [Tags]"));
});

test("a stranger's name and description land as plain words, on one line", () => {
  const t = toggleFav("", { url: "https://github.com/a/x", name: "Nice](https://evil.example) [", description: "![p](https://evil.example/p.png)\n# big #tag [[Note]] <img src=x> `code`" });
  assert.equal(readFavs(t).length, 1);
  assert.equal(readFavs(t)[0].url, "https://github.com/a/x");
  const line = t.trimEnd().split("\n").pop();
  assert.ok(!/https:\/\/evil|!\[|\[\[|<img|#tag|`/.test(line), line);
});

test("plugins of one repository, themes and community ones do not stand for each other", () => {
  const all = [favUrl({ repo: "o/all", id: "a" }), favUrl({ repo: "o/all", id: "b" }), favUrl({ repo: "o/all", id: "o/all", community: true }), favUrl({ id: "sea" }, "theme"), favUrl({ id: "sea", from: "https://x.example/l(1).json" }, "theme")];
  assert.equal(new Set(all).size, 5);
  for (const url of all) assert.equal(readFavs(toggleFav("", { url, name: "x" }))[0].url, url);
});

test("the note is made once, found where it was moved to, and never a file from outside the vault", async () => {
  const notes = new Map([["@guest/1/Favourite plugins.md", { path: "@guest/1/Favourite plugins.md", content: "- [X](https://github.com/x/x)" }]]);
  const app = { vault: { notes, get: (p) => notes.get(p), create: async (d, n, c) => { notes.set("Lists/" + n + ".md", { path: "Lists/" + n + ".md", content: c }); } } };
  assert.equal(favNote(app), null);
  assert.deepEqual(favs(app), []);
  await setFav(app, { url: "https://github.com/a/x", name: "X" });
  assert.equal(favNote(app).path, `Lists/${FAV_NAME}.md`);
  assert.equal(favs(app).length, 1);
});
