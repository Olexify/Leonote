// The interface's language: which ones there are and which is chosen. The dictionary itself is read by lang.js before the
// app starts, and the build wraps every word the code shows (scripts/i18n-ast.mjs). The dictionaries are
// web/locales/<code>.json, written from the catalogue scripts/i18n-extract.mjs makes. Bundled: nothing is downloaded.

import { host } from "./host.js";

/** The languages Leonote speaks, each named in itself. */
export const LANGS = [
  ["en", "English"],
  ["uk", "Українська"],
  ["de", "Deutsch"],
  ["es", "Español"],
  ["pl", "Polski"],
  ["pt", "Português (Brasil)"],
  ["ja", "日本語"],
];
const KEY = "leonote.lang";

/** Windows' (or the browser's) language, as one of ours; English when it is none of them. */
export function systemLang() {
  for (const l of navigator.languages || [navigator.language || "en"]) {
    const code = String(l).toLowerCase().split("-")[0];
    if (LANGS.some(([c]) => c === code)) return code;
  }
  return "en";
}

/** The language chosen ("" until someone chooses: then Windows' own). Kept where it can be read before the settings load. */
export function chosenLang() {
  try { return localStorage.getItem(KEY) || ""; } catch { return ""; }
}
export const currentLang = () => chosenLang() || systemLang();

/** The language the window is drawn in (lang.js read its dictionary before the app started). */
export const shownLang = () => window.__leoLang || "en";

/** The language in use kept as chosen, without drawing anything again (it is the one already shown). */
export function rememberLang(code) { try { localStorage.setItem(KEY, code); } catch {} }

/** A language picked: kept, and the window drawn again in it - everything saved first as on a quit, then only the
 *  page reloads (app.redraw); a restart of the whole app only where there is no app to save through. */
export function setLang(code, app) {
  try { localStorage.setItem(KEY, code); } catch {}
  if (app && app.redraw) app.redraw(); else host.restart();
}
