import { test } from "node:test";
import assert from "node:assert/strict";
import { createVault } from "../vault.js";
import { isAnimated } from "../images.js";

async function vaultWith(content, files) {
  const v = createVault({ writeNote: async () => 2 });
  v.load({ notes: [{ path: "B.md", content, mtime: 1 }] });
  v.setFiles(files.map((path) => ({ path, size: 1, mtime: 1, kind: "image" })));
  return v;
}

test("a picture is found and followed in every way a note can show it", async () => {
  for (const [from, was, now] of [
    ["pics/my pic.png", "![](my%20pic.png)", "![](new.webp)"],
    ["pics/my pic.png", "![](<pics/my pic.png>)", "![](<pics/new.webp>)"],
    ["pics/a.png", '![](pics/a.png "Title")', '![](pics/new.webp "Title")'],
    ["pics/a.png", "![](a.png)", "![](new.webp)"],
    ["pics/кіт.png", "![](%D0%BA%D1%96%D1%82.png)", "![](new.webp)"],
    ["pics/a.png", "![[a.png|300]]", "![[new.webp|300]]"],
  ]) {
    const v = await vaultWith(was, [from, "pics/new.webp"]);
    assert.equal(v.usedIn(from).length, 1, was);
    await v.relinkFile(from, "pics/new.webp");
    assert.equal(v.get("B.md").content.trim(), now);
    assert.equal(v.usedIn(from).length, 0, "nothing shows the old one: " + now);
  }
});

test("a web picture is never a vault file of the same name", async () => {
  const web = "![](https://site.com/logo.png)";
  const v = await vaultWith(web, ["logo.png"]);
  assert.equal(v.resolveFile("https://site.com/logo.png", "B.md"), null);
  assert.equal(v.usedIn("logo.png").length, 0);
  await v.relinkFile("logo.png", "new.webp");
  assert.equal(v.get("B.md").content.trim(), web);
});

test("moving pictures are told from still ones", () => {
  const b = (s) => Uint8Array.from(s, (c) => c.charCodeAt(0));
  const webp = (flags) => b("RIFF\0\0\0\0WEBPVP8X\x0a\0\0\0" + String.fromCharCode(flags) + "\0\0\0");
  assert.equal(isAnimated(webp(2)), true);
  assert.equal(isAnimated(webp(16)), false);
  const png = (next) => b("\x89PNG\r\n\x1a\n\0\0\0\x0dIHDR" + "\0".repeat(17) + "\0\0\0\x08" + next + "\0".repeat(12));
  assert.equal(isAnimated(png("acTL")), true);
  assert.equal(isAnimated(png("IDAT")), false);
  assert.equal(isAnimated(b("hi")), false);
});
