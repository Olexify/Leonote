// Themes are colours only: whatever a list says, only known colour names with plain colours get through.
import { test } from "node:test";
import assert from "node:assert/strict";
import { cleanTheme, applyTheme, THEME_VARS, themeInUse } from "../themes.js";

test("a theme keeps only known colours, nothing that could reach out or hide things", () => {
  const t = cleanTheme({ id: "forest", name: "Forest", author: "Olexify", dark: { bg: "#101510", accent: "rgba(120, 200, 140, 0.9)", text: "url(https://evil.example/x)", "font": "#fff", "bg-2": "red", surface: "#12345", "surface-2": "#1a201a" }, light: { bg: "expression(alert(1))" } }, null);
  assert.deepEqual(t.dark, { bg: "#101510", "surface-2": "#1a201a", accent: "rgba(120, 200, 140, 0.9)" });
  assert.equal(t.light, undefined, "a mode with nothing usable is left out");
  assert.equal(t.from, undefined);
  assert.equal(cleanTheme({ id: "x", name: "X", dark: { text: "var(--a)" } }), null, "no colours, no theme");
  assert.equal(cleanTheme({ id: "Bad Id", name: "X", dark: { bg: "#000" } }), null);
  assert.equal(cleanTheme({ id: "a", name: "A", light: { bg: "#fff" } }, "https://github.com/a/b").from, "https://github.com/a/b");
  assert.ok(THEME_VARS.every((k) => /^[a-z0-9-]+$/.test(k)));
});

test("using a theme sets its colours for the mode and clears them again", () => {
  const props = new Map();
  const root = { dataset: {}, style: { setProperty: (k, v) => props.set(k, v), removeProperty: (k) => props.delete(k) } };
  const t = cleanTheme({ id: "sea", name: "Sea", dark: { bg: "#001020", accent: "#30a0ff" } });
  let based = 0;
  applyTheme(root, t, "dark", () => { based++; });
  assert.equal(props.get("--bg"), "#001020");
  assert.equal(props.get("--accent"), "#30a0ff");
  assert.equal(root.dataset.themed, "sea");
  applyTheme(root, t, "light", () => { based++; });
  assert.equal(props.size, 0, "no light colours: Leonote's own");
  assert.equal(based, 2, "the settings' own colours are put back each time");
  assert.equal(themeInUse({ themeId: "sea", themesInstalled: [t] }), t);
  assert.equal(themeInUse({ themeId: "", themesInstalled: [t] }), null);
});

test("a view that keeps its colours reads them again when a store theme changes, not only on dark/light", async () => {
  const { readdirSync, readFileSync } = await import("node:fs");
  const dir = new URL("../", import.meta.url);
  for (const f of readdirSync(dir).filter((f) => f.endsWith(".js"))) {
    for (const m of readFileSync(new URL(f, dir), "utf8").matchAll(/attributeFilter: \[([^\]]*"data-theme"[^\]]*)\]/g))
      assert.match(m[1], /"data-themed"|"style"/, `${f} watches data-theme only: a theme's colours would not reach it`);
  }
});
