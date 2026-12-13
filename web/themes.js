// Themes: colours only. A theme names some of the app's own colour variables, for dark, for light or both, and
// nothing else - no CSS, no fonts, no addresses - so a theme from any list cannot reach out or hide anything.
// They come with the plugin store's lists (plugins.json "themes") and are kept in settings once installed.

import { h } from "./util.js";
import { ACCENTS, ACCENT_NAMES, ACCENT_UNLOCKS } from "./settingsdata.js";

/** Every accent colour, named, as a grid of buttons; the ranks' colours locked until reached. Used by Settings and the store. */
export function accentGrid(app, repaint) {
  const S = app.settings, level = app.stats ? app.stats.level : 0;
  const wrap = h("div", { class: "accent-grid" });
  const btns = [];
  const paint = () => { for (const b of btns) b.classList.toggle("is-active", b.dataset.v === S.accent); };
  for (const [k, c] of Object.entries(ACCENTS)) {
    const lock = ACCENT_UNLOCKS[k];
    const shut = lock && level < lock[1];
    btns.push(h("button", { class: "accent-pick" + (shut ? " is-locked" : ""), dataset: { v: k }, style: { "--c": c }, disabled: !!shut,
      title: shut ? `Unlocked at ${lock[0]} (level ${lock[1]})` : lock ? `From reaching ${lock[0]}` : "",
      onclick: () => { app.setSetting("accent", k); paint(); if (repaint) repaint(); } },
      h("i"), h("span", { text: ACCENT_NAMES[k] || k }), lock ? h("small", { text: lock[0] }) : null));
  }
  wrap.append(...btns);
  paint();
  return wrap;
}

/** The colours a theme may set (the names of the CSS variables, without "--"). */
export const THEME_VARS = ["bg", "bg-2", "surface", "surface-2", "hover", "active", "line", "line-strong", "text", "text-2", "text-3", "text-4",
  "accent", "accent-fg", "danger", "ok", "toast-bg", "agent", "outside", "p-high", "p-medium", "p-low"];
const COLOUR = /^(#[0-9a-f]{3,4}|#[0-9a-f]{6}|#[0-9a-f]{8}|rgba?\(\s*\d{1,3}\s*,\s*\d{1,3}\s*,\s*\d{1,3}\s*(,\s*(0|1|0?\.\d+)\s*)?\))$/i;
const str = (v, max) => (typeof v === "string" && v.trim() && v.length <= max ? v.trim() : null);

/** One mode's colours: only known names and plain colours; null when none is left. */
function cleanMode(m) {
  if (!m || typeof m !== "object" || Array.isArray(m)) return null;
  const out = {};
  for (const k of THEME_VARS) if (typeof m[k] === "string" && COLOUR.test(m[k].trim())) out[k] = m[k].trim();
  return Object.keys(out).length ? out : null;
}

/** A theme as a list gives it, checked; null when it is not one. `from` is the list it came from (none: the official one). */
export function cleanTheme(t, from) {
  if (!t || typeof t !== "object") return null;
  const id = str(t.id, 64), name = str(t.name, 60);
  if (!id || !/^[a-z0-9][a-z0-9-]*$/.test(id) || !name) return null;
  const dark = cleanMode(t.dark), light = cleanMode(t.light);
  if (!dark && !light) return null;
  return { id, name, author: str(t.author, 60) || "", description: str(t.description, 300) || "", version: str(t.version, 40) || "", ...(dark ? { dark } : {}), ...(light ? { light } : {}), ...(from ? { from } : {}) };
}

/** Lays the theme's colours for this mode over the app's (`base` puts back what the settings set, like the accent). */
export function applyTheme(root, theme, mode, base = () => {}) {
  for (const k of THEME_VARS) root.style.removeProperty("--" + k);
  base();
  const m = theme && theme[mode];
  if (m) for (const [k, v] of Object.entries(m)) if (THEME_VARS.includes(k) && COLOUR.test(v)) root.style.setProperty("--" + k, v);
  root.dataset.themed = m ? theme.id : "";
}

/** The installed one in use, if any. */
export const themeInUse = (S) => (S.themeId && (S.themesInstalled || []).find((t) => t.id === S.themeId)) || null;
