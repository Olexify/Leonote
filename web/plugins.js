// Plugins (plugins.rs keeps the folders and the user's yes). Each runs in a sandboxed frame of its own - scripts
// only, no same origin, no fetch - and reaches Leonote only by messages. Every message is judged here: it must come
// from that very frame's window, and ask only for what the plugin was given. Private notes are never given, and
// writes go through the folders' AI access as agents' do (proposals.js), never the full access given to AI. The
// engine still lets a frame look up names (DNS), so what a plugin reads it may be able to send out: the dialog says so.
// Docs: docs/plugins/PLUGINS.md.

import { h, dirname } from "./util.js";
import { icon } from "./icons.js";
import { themeVars, isDark } from "./dataview.js";
import { noteIn } from "./proposals.js";
import { cleanTheme, accentGrid, themeInUse } from "./themes.js";
import { ACCENTS } from "./settingsdata.js";
import { favs, favUrl, favNote, setFav, FAV_NAME } from "./favplugins.js";
import { VIDEO_CARD, videoState, videoEditor, installVideo, removeVideo, sizeWords } from "./videoaddon.js";

/** The frame's policy: its own script and blob: scripts, nothing from anywhere else. Edge 156 ignores the webrtc line (pluginframe.js makes it harder, not impossible - see the install dialog's warning). */
export const frameCsp = (src) => `default-src 'none'; script-src ${src} blob:; style-src 'unsafe-inline'; img-src data: blob:; font-src data:; media-src data: blob:; connect-src 'none'; frame-src 'none'; child-src 'none'; worker-src 'none'; object-src 'none'; base-uri 'none'; form-action 'none'; webrtc 'block'`;

function frameDoc() {
  const src = new URL("pluginframe.js", location.href).href;
  return `<!doctype html><html><head><meta charset="utf-8">
<meta http-equiv="Content-Security-Policy" content="${frameCsp(src)}">
<style>:root { ${themeVars()} color-scheme: ${isDark() ? "dark" : "light"}; } html, body { margin: 0; background: transparent; color: var(--text-normal); font: 13px/1.5 var(--font-text); } button, input, select, textarea { font: inherit; color: inherit; }</style>
</head><body><script src="${src}"></script></body></html>`;
}

const GUEST = /^(@guest\/|\.)/;
/** A plain path of a note in the vault: no way out of it, no second spelling Windows would read as another file. */
export function safeNotePath(path) {
  if (typeof path !== "string" || path.length > 1000 || !/\.md$/i.test(path) || GUEST.test(path)) return false;
  return path.split("/").every((seg) => seg && !seg.startsWith(".") && !/[.\s]$/.test(seg) && !/[\\:<>"|?*\u0000-\u001f]/.test(seg));
}

const NEED = { "commands.add": "commands", "panel.show": "panel", "panel.hide": "panel", "notes.list": "notes.read", "notes.read": "notes.read", "notes.write": "notes.write", "notes.append": "notes.write" };
const MAX_TEXT = 5 << 20;
const MAX_COMMANDS = 20;

/** Anything in a text that could be read as a web address, however it is spelled (a browser drops tabs in one). */
const webWords = (text) => new Set(String(text).replace(/\t/g, "").split(/\s+/).filter((w) => /https?:|[\\/]{2}|www\.|&#?\w+;/i.test(w)));
/**
 * Does this change add a web address? A note can load one by itself (a picture, a link card) or on a click, and the
 * address can carry what the plugin read to a host the user never allowed. So such a change waits for the user, even in an open note.
 */
export function addsWebAddress(old, next) {
  const had = webWords(old);
  return [...webWords(next)].some((w) => !had.has(w));
}
const string = (v, max, what) => { if (typeof v !== "string" || !v.trim() || v.length > max) throw new Error(`${what} must be text`); return v; };

/** Who a plugin's proposals are from: its name to read, its id to tell two of one name apart (ids are unique). */
export const pluginAgent = (row) => `Plugin: ${row.name} (${row.id})`;

/** How often a plugin may write and download: enough for any real use, too little to fill the disk, the notes'
 * version history or the review with edits, or to flood a server. */
export const LIMITS = { write: [30, 60000], fetch: [60, 60000], bytes: [20e6, 60000], proposal: [20, 3600000] };
function spend(p, kind, size = 0) {
  const now = Date.now();
  p.spent = p.spent || {};
  const recent = (k) => (p.spent[k] || []).filter(([t]) => now - t < LIMITS[k][1]);
  const calls = recent(kind);
  if (calls.length >= LIMITS[kind][0]) throw new Error(`This plugin is doing that too often - ${LIMITS[kind][0]} a minute at most`);
  // a write also counts its size: 30 writes of 5 MB would still be 150 MB a minute of notes or proposals
  const bytes = kind === "write" ? recent("bytes") : null;
  if (bytes && bytes.reduce((a, [, n]) => a + n, 0) + size > LIMITS.bytes[0]) throw new Error("This plugin is writing too much - 20 MB a minute at most");
  p.spent[kind] = [...calls, [now, 1]];
  if (bytes) p.spent.bytes = [...bytes, [now, size]];
}

/**
 * One call from a plugin's frame. `p`: { row: { id, name, permissions }, alive, addCommand, showPanel, hidePanel }.
 * Everything a plugin can do is in here; anything else, or anything it was not given, is refused.
 */
export async function callPlugin(app, p, method, args) {
  const given = p.row.permissions;
  if (method === "net.fetch") {
    let host = null;
    try { const u = new URL(args[0]); if (u.protocol === "https:" && !u.port && !u.username && !u.password) host = u.hostname; } catch {}
    if (!host || !given.includes("net:" + host)) throw new Error("This plugin was not allowed to connect there");
    spend(p, "fetch");
    if ((p.fetching || 0) >= 4) throw new Error("This plugin has 4 downloads going already - wait for one");
    p.fetching = (p.fetching || 0) + 1;
    try { return await app.host.pluginFetch(p.row.id, args[0]); } finally { p.fetching--; }
  }
  if (!Object.hasOwn(NEED, method)) throw new Error("Leonote has no such call");
  if (!given.includes(NEED[method])) throw new Error(`This plugin was not allowed to use ${method}`);
  switch (method) {
    case "commands.add": return p.addCommand(string(args[0], 64, "A command's id"), string(args[1], 80, "A command's name"));
    case "panel.show": return p.showPanel();
    case "panel.hide": return p.hidePanel();
  }
  // AI access may still be loading, and the plugin may have been turned off meanwhile
  await app.proposals.ready;
  if (p.alive === false) throw new Error("This plugin is off");
  const access = app.proposals;
  const notes = app.vault.notes;
  if (method === "notes.list") return [...notes.values()].filter((n) => safeNotePath(n.path) && access.noteAccess(n.path, undefined, true) !== "private").map((n) => ({ path: n.path, mtime: n.mtime || 0 }));
  const path = args[0];
  if (!safeNotePath(path)) throw new Error("That is not the path of a note");
  if (method === "notes.read") {
    // a private note looks like no note at all
    const n = noteIn(notes, path);
    if (!n || access.noteAccess(n.path, undefined, true) === "private") throw new Error("No such note");
    return n.content;
  }
  const text = args[1];
  if (typeof text !== "string" || text.length > MAX_TEXT) throw new Error("The text must be text, 5 MB at most");
  const why = typeof args[2] === "string" ? args[2].slice(0, 300) : "";
  // a private note, under any spelling, takes nothing and is built on nothing, and the answer is what a note that is
  // not there would get: a refusal would tell the plugin a guessed name is right
  const hidden = access.noteAccess(path, undefined, true) === "private";
  const n = hidden ? null : noteIn(notes, path);
  const old = n ? n.content || "" : "";
  const sep = !old || old.endsWith("\n\n") ? "" : old.endsWith("\n") ? "\n" : "\n\n";
  const next = method === "notes.write" ? text : `${old}${sep}${text.trimEnd()}\n`;
  // what is charged is what would be stored (an append in review keeps the whole note), in UTF-8 bytes
  // (a plugin that may not read notes is charged its own text: the whole note's size would tell it how big the note is.
  // What a proposal stores - the whole note, twice - is bounded by the count of proposals below instead, which says
  // nothing about any note)
  spend(p, "write", new TextEncoder().encode(given.includes("notes.read") ? next : text).length);
  const review = addsWebAddress(old, next);
  const asIfMissing = () => (!review && access.accessOf(dirname(path), true) === "open" ? "written" : "proposed");
  // charged for whatever answers "proposed", a private note's pretend answer too, so the count tells nothing
  if (hidden ? asIfMissing() === "proposed" : review || access.noteAccess(path, undefined, true) === "review") spend(p, "proposal");
  if (hidden) return asIfMissing();
  const done = await access.writeFor(path, next, method === "notes.write" ? "write" : "append", pluginAgent(p.row), why, { review, plugin: true });
  return done === "private" ? asIfMissing() : done;
}

/** A message reaching the page: only a running plugin's own frame gets any answer, and only that frame hears it. */
export function onPluginMessage(app, frames, e) {
  const p = frames.get(e.source);
  const m = e.data;
  if (!p || p.alive === false || !m || typeof m !== "object") return;
  if (m.type === "plugin-ready") p.start();
  else if (m.type === "plugin-error") p.error = String(m.text).slice(0, 300);
  else if (m.type === "plugin-call" && Number.isSafeInteger(m.id)) {
    const reply = (r) => { if (p.alive !== false) e.source.postMessage({ type: "plugin-reply", id: m.id, ...r }, "*"); };
    callPlugin(app, p, String(m.method), Array.isArray(m.args) ? m.args : []).then((value) => reply({ ok: true, value }), (err) => reply({ ok: false, error: String((err && err.message) || err) }));
  }
}

/** Starts and stops the frames; commands and the side panel are theirs while they run. */
export function mountPlugins(app) {
  const frames = new Map(); // frame window -> plugin
  const running = new Map(); // id -> plugin
  let rows = [];
  let failed = null;
  let shown = null;
  let held = false; // the last start did not get past the plugins: none starts until the user says (main.js)

  const pane = document.getElementById("plugin-pane");
  const paneName = h("span", { class: "plugin-pane-name" });
  const paneBody = h("div", { class: "plugin-pane-body", tabindex: "0", "aria-label": "Plugin panel. Press Enter to use it." });
  const paneHint = h("span", { class: "plugin-pane-hint", text: "Click the panel to use it" });
  // A frame, shown or not, can take the keyboard by itself, with what the user meant for a note or a password box, and
  // inert does not stop its own script (Edge and WebView2 156). What inert does is keep clicks and Tab out, so the app
  // knows when the user went there: a frame that has the focus while inert took it, and is turned off.
  let lastFocus = null;
  let watching = 0;
  const sleep = () => {
    paneHint.hidden = false;
    if (!shown) return;
    shown.iframe.inert = true;
    if (document.activeElement === shown.iframe) shown.iframe.blur();
  };
  const wake = () => { if (!shown) return; shown.iframe.inert = false; paneHint.hidden = true; shown.iframe.focus(); };
  // (kept quick: keys typed before it looks would reach the plugin; a hidden window gets no keys, so it rests then)
  function watch() {
    if (document.hidden) return;
    const a = document.activeElement;
    const p = a && a.inert && [...running.values()].find((x) => x.iframe === a);
    if (!p) return;
    const { row } = p;
    const back = lastFocus;
    stop(row.id);
    if (back) back.focus();
    app.toast(`The plugin ${row.name} took the keyboard without a click, so it was turned off`, { kind: "error", ms: 8000 });
    app.host.pluginDisable(row.id).catch(() => {}).then(refresh);
  }
  paneBody.addEventListener("click", wake); // an inert frame lets the click through to here
  paneBody.addEventListener("keydown", (e) => { if (e.key === "Enter" && e.target === paneBody) wake(); });
  document.addEventListener("pointerdown", (e) => { if (!paneBody.contains(e.target)) sleep(); }, true);
  document.addEventListener("focusin", (e) => { if (!paneBody.contains(e.target)) { lastFocus = e.target; sleep(); } }, true);
  addEventListener("blur", () => setTimeout(watch));
  const hidePane = () => { sleep(); if (shown) shown.iframe.classList.remove("is-on"); shown = null; pane.hidden = true; };
  // frames stay where they are, in a pane that may be hidden: moving one would load it anew. The pane sits beside
  // the main view, never over it.
  pane.append(h("div", { class: "plugin-pane-head" }, icon("puzzle"), paneName, paneHint, h("button", { class: "icon-btn", title: "Close the panel", onclick: hidePane }, icon("x"))), paneBody);

  function stop(id) {
    const p = running.get(id);
    if (!p) return;
    p.alive = false;
    running.delete(id);
    if (shown === p) hidePane();
    for (const [w, x] of frames) if (x === p) frames.delete(w);
    p.iframe.remove();
    if (!running.size) { clearInterval(watching); watching = 0; }
    for (let i = app.commands.length - 1; i >= 0; i--) if (app.commands[i].plugin === id) app.commands.splice(i, 1);
  }

  function start(row) {
    // the name is how the app (lib.rs) knows this frame and keeps it from navigating anywhere
    const iframe = h("iframe", { class: "plugin-frame", sandbox: "allow-scripts", title: `Plugin: ${row.name}`, name: "leonote-plugin" });
    iframe.inert = true;
    iframe.style.colorScheme = isDark() ? "dark" : "light";
    iframe.srcdoc = frameDoc();
    const p = {
      row, iframe, alive: true, begun: false, error: null,
      async start() {
        if (p.begun) return;
        p.begun = true;
        try {
          const code = await app.host.pluginMain(row.id);
          if (p.alive) iframe.contentWindow.postMessage({ type: "plugin-run", code }, "*");
        } catch (e) { p.error = String(e); }
      },
      addCommand(id, name) {
        const full = `plugin:${row.id}:${id}`;
        if (app.commands.some((c) => c.id === full)) return;
        if (app.commands.filter((c) => c.plugin === row.id).length >= MAX_COMMANDS) throw new Error("A plugin may add 20 commands at most");
        app.commands.push({ id: full, plugin: row.id, name: `Plugin ${row.name}: ${name}`, icon: "puzzle", run: () => { if (p.alive) iframe.contentWindow.postMessage({ type: "plugin-command", id }, "*"); } });
      },
      showPanel() {
        if (shown && shown !== p) { sleep(); shown.iframe.classList.remove("is-on"); }
        shown = p;
        iframe.classList.add("is-on");
        paneName.textContent = `Plugin: ${row.name}`;
        pane.hidden = false;
      },
      hidePanel() { if (shown === p) hidePane(); },
    };
    running.set(row.id, p);
    // while any plugin runs: a blur is not heard when focus was in another frame
    if (!watching) watching = setInterval(watch, 200);
    paneBody.append(iframe);
    const add = () => { if (p.alive && iframe.contentWindow) frames.set(iframe.contentWindow, p); };
    add();
    iframe.addEventListener("load", add);
  }

  /** Reads the list again, and makes what runs match it: what is off stops at once. */
  async function refresh() {
    try { rows = await app.host.pluginList(); failed = null; } catch (e) { rows = []; failed = String(e); }
    for (const id of [...running.keys()]) if (!rows.some((r) => r.id === id && r.on && r.version === running.get(id).row.version)) stop(id);
    if (!held) for (const r of rows) if (r.on && !running.has(r.id)) start(r);
    return rows;
  }

  addEventListener("message", (e) => onPluginMessage(app, frames, e));
  return { refresh, stop, hold: (v) => { held = !!v; }, held: () => held, rows: () => rows, failed: () => failed, errorOf: (id) => (running.get(id) || {}).error || null };
}

/* ── the plugin store (its own view) and Settings › Plugins ── */

const DOCS = "https://github.com/Olexify/leonote-plugins/blob/main/";
/** What the Verified tag means, word for word as LIST-RULES.md says it. */
export const VERIFIED = "Verified: the list's maintainer read the code of this exact version and file for network use it does not declare, and nothing else. Not a security audit, and no guarantee.";

/** Where an installed plugin came from, said plainly. */
export function sourceWords(s) {
  if (!s) return "Found in the plugins folder, not installed through Leonote";
  return s.kind === "github" ? `From GitHub: ${s.repo}${s.verified ? " (a verified version)" : ""}` : `From a folder on this computer: ${s.path}`;
}
/** Is version a newer than version b? Numbers with dots. */
export function newer(a, b) {
  const x = String(a).split(".").map(Number), y = String(b).split(".").map(Number);
  for (let i = 0; i < Math.max(x.length, y.length); i++) if ((x[i] || 0) !== (y[i] || 0)) return (x[i] || 0) > (y[i] || 0);
  return false;
}
/** A row of the opened search against what is installed. */
export function listState(entry, rows) {
  const have = rows.find((r) => r.id === entry.id && !r.bad);
  if (!have) return "install";
  // one by that id from another repo or a folder is not replaced by this one (plugins.rs finish)
  const same = have.source && have.source.kind === "github" && String(have.source.repo || "").toLowerCase() === String(entry.repo || "").toLowerCase();
  return !same ? "elsewhere" : newer(entry.version, have.version) ? "update" : "installed";
}

/** Which mark a row of the search has: verified (this version), trusted (an earlier one), or unchecked. */
export const markOf = (e) => (e.verified ? "verified" : e.trusted ? "trusted" : "unchecked");

/** Settings › Plugins: what is installed, in one line, and the way to the store. */
export function pluginsPanel(app) {
  const line = h("div", { class: "set-note" });
  const paint = () => { const r = app.plugins.rows(); line.textContent = r.length ? `${r.length} installed, ${r.filter((x) => x.on).length} on.` : "No plugins yet."; };
  app.plugins.refresh().then(paint);
  return h("div", { class: "plugin-panel" }, line,
    h("button", { class: "btn btn-primary", onclick: () => app.openView("plugins") }, icon("puzzle"), "Open the plugin store"));
}

/** The plugin store: its own view, the whole width. The lists load when it is opened (a click) and on Refresh. */
export function mountPluginStore(app, el) {
  const S = app.settings;
  let results = null, themes = [], failedLists = [], loading = false, tab = "browse";
  // Community: public GitHub repositories with the topic leonote-plugin, asked for when its tab is opened
  let comm = null, commErr = "", commLoading = false, commSort = "stars";
  const opened = new Map(); // repo -> { row } | { error } | { } while it is read
  const fail = (e) => app.toast(String(e), { kind: "error", ms: 8000 });
  const again = async (id) => { if (id) app.plugins.stop(id); await app.plugins.refresh(); paint(); };
  const act = (run, id) => async () => { try { await run(); } catch (e) { fail(e); } await again(id); };
  const unchecked = () => !!S.pluginsUnchecked;

  // what a removed plugin proposed would stay in the review, from something no longer there
  async function dropProposals(row) {
    const mine = (await app.host.proposalsList().catch(() => [])).filter((p) => p.agent === pluginAgent(row));
    for (const p of mine) await app.host.proposalReject(p.id).catch(() => {});
    if (mine.length) app.toast(`${mine.length} edit${mine.length === 1 ? "" : "s"} it proposed dropped`, { ms: 3000 });
  }

  /** Two yeses: the switch is for people who write their own plugins or like to try new ones. */
  async function allowUnchecked() {
    const { confirmDialog } = await import("./ui.js");
    if (!(await confirmDialog("Allow unchecked plugins?", "These are plugins nobody looked at for the list: from the Community tab, from lists you add, from a folder, or versions not checked yet. They can do anything their permissions allow, and some may be made to harm you.", { ok: "Continue", danger: false }))) return;
    if (!(await confirmDialog("Allow them - sure?", "For people who write their own plugins or like to try new ones. They get a different look, and by default Leonote asks once more before each download. You can turn this off again here.", { ok: "Allow unchecked plugins", safe: true }))) return;
    app.setSetting("pluginsUnchecked", true);
    if (sources().length && results) load(); else paint(); // the lists added earlier are read now
  }
  function storeMenu(e) {
    const r = e.currentTarget.getBoundingClientRect();
    app.menu(r.right, r.bottom + 4, [
      { header: "Plugin store" },
      { label: "Allow unchecked plugins", checked: unchecked(), run: () => (unchecked() ? (app.setSetting("pluginsUnchecked", false), paint()) : allowUnchecked()) },
      unchecked() ? { label: "Ask once more before an unchecked download", checked: S.pluginsAskUnchecked !== false, run: () => { app.setSetting("pluginsAskUnchecked", S.pluginsAskUnchecked === false); paint(); } } : null,
      { label: "Show pictures (from GitHub)", checked: S.pluginPictures !== false, run: () => { app.setSetting("pluginPictures", S.pluginPictures === false); paint(); } },
      "sep",
      { label: "Refresh the lists", icon: "rotateRight", run: () => { load(); if (comm || commErr) loadCommunity(); } },
    ], { anchor: e.currentTarget });
  }

  async function installListed(entry) {
    if (markOf(entry) === "unchecked") {
      if (!unchecked()) return allowUnchecked();
      if (S.pluginsAskUnchecked !== false) {
        const { confirmDialog } = await import("./ui.js");
        if (!(await confirmDialog(`Download ${entry.name}?`, `Nobody looked at ${entry.name} ${entry.version} for the list. It comes from ${entry.community ? "the Community tab" : entry.from || "the official list"} and github.com/${entry.repo}. Leonote still shows what it asks for before it is installed.`, { ok: "Download", danger: false }))) return;
      }
    }
    app.toast(`Downloading ${entry.name} from GitHub…`, { ms: 3000 });
    try {
      const id = await (entry.community ? app.host.pluginInstallCommunity(entry.repo) : app.host.pluginInstallListed(entry.id));
      await again(id);
      // an update leaves a plugin that was off, off
      if (id) app.toast(app.plugins.rows().some((r) => r.id === id && r.on) ? `${entry.name} is on` : `${entry.name} is updated - still off`, { ms: 3000 });
    } catch (e) { fail(e); }
  }

  const tag = (text, cls = "", title) => h("span", { class: "plugin-tag " + cls, text, title });
  const words = (x) => (x.words && x.words.length ? h("ul", { class: "plugin-words" }, x.words.map((w) => h("li", { text: w }))) : h("div", { class: "plugin-sub", text: "Asks for nothing" }));
  // made by Leonote's own maker: only from the official list (and for a plugin, from Olexify's own repository)
  const maker = (author, official) => (official && author === "Olexify" ? h("span", { class: "ps-maker", title: "Made by the maker of Leonote", text: "Leonote's maker" }) : null);
  const MARK = {
    verified: () => tag("Verified", "is-good", VERIFIED),
    trusted: (e) => tag("Verified before", "is-trusted", `Version ${e.trusted} was verified; this version not yet. Its author has a checked version on the list.`),
    unchecked: (e) => tag("Unchecked", "is-warn", e.community ? "From GitHub, where anyone can add a plugin. Nobody looked at it." : e.from ? `From a list you added: ${e.from}. Nobody looked at it.` : "Nobody looked at this version for the list"),
  };

  // the heart: kept as a line of a note in the vault (favplugins.js)
  function heart(x, kind) {
    const url = x.url || favUrl(x, kind), on = favs(app).some((f) => f.url.toLowerCase() === url.toLowerCase());
    const label = on ? "Remove from favourites" : `Add to favourites, kept in the note “${FAV_NAME}”`;
    return h("button", { class: "icon-btn ps-fav" + (on ? " is-on" : ""), title: label, "aria-label": label, "aria-pressed": String(on), onclick: async () => {
      try { await setFav(app, { url, name: x.name, description: x.description }); } catch (e) { fail(e); }
      paint();
    } }, icon("heart"));
  }

  const facts = (rows) => h("dl", { class: "ps-facts" }, ...rows.filter((r) => r[1]).flatMap(([k, v]) => [h("dt", { text: k }), h("dd", { text: v })]));

  /* ── a card opens big, in Leonote: every detail, and ‹ › or the arrow keys step through the cards beside it ── */
  let detail = null; // { key, list, i, render, back, prev, onKey }
  function cards(key, list, render) {
    seen.add(key);
    if (detail && detail.key === key) { // the page changed under an open card (installed, turned on...): it follows
      const id = detail.list[detail.i] && detail.list[detail.i].id, j = list.findIndex((x) => x.id === id);
      if (j < 0) closeDetail(); else { detail.list = list; detail.i = j; detail.render = render; fillDetail(); }
    }
    return list.map((x, i) => {
      const card = render(x, false), open = () => openDetail(key, list, i, render);
      card.classList.add("is-openable");
      card.tabIndex = 0;
      card.setAttribute("aria-label", `${x.name} - open for every detail`);
      card.addEventListener("click", (e) => { if (!e.target.closest("button, a, input, img") && !String(getSelection())) open(); });
      card.addEventListener("keydown", (e) => { if ((e.key === "Enter" || e.key === " ") && e.target === card) { e.preventDefault(); open(); } });
      return card;
    });
  }
  function openDetail(key, list, i, render) {
    closeDetail();
    const box = h("div", { class: "dlg ps-detail", role: "dialog", "aria-modal": "true", tabindex: "-1" });
    const back = h("div", { class: "dlg-back", onmousedown: (e) => { if (e.target === back) closeDetail(); } }, box);
    const onKey = (e) => {
      if (e.key === "Escape") { e.preventDefault(); closeDetail(); }
      else if ((e.key === "ArrowLeft" || e.key === "ArrowRight") && !e.altKey && !e.ctrlKey && !/INPUT|TEXTAREA|SELECT/.test(e.target.tagName)) { e.preventDefault(); step(e.key === "ArrowLeft" ? -1 : 1); }
      if (e.key !== "Tab") e.stopPropagation();
    };
    detail = { key, list, i, render, back, prev: document.activeElement, onKey };
    document.addEventListener("keydown", onKey, true);
    document.getElementById("overlay-root").append(back);
    fillDetail();
    box.focus();
    requestAnimationFrame(() => back.classList.add("is-in"));
  }
  function step(d) {
    if (!detail || detail.list.length < 2) return;
    detail.i = (detail.i + d + detail.list.length) % detail.list.length;
    fillDetail();
  }
  function fillDetail() {
    const { list, i, render, back } = detail, box = back.firstChild, x = list[i], n = list.length;
    const arrow = (d, label) => h("button", { class: "icon-btn" + (d < 0 ? " ps-back" : ""), title: d < 0 ? "Previous (Left arrow)" : "Next (Right arrow)", "aria-label": label, onclick: () => step(d) }, icon("chevron"));
    box.replaceChildren(
      h("div", { class: "ps-detail-top" },
        n > 1 ? h("div", { class: "ps-detail-nav" }, arrow(-1, "Previous"), h("span", { class: "plugin-sub", text: `${i + 1} of ${n}` }), arrow(1, "Next")) : h("span"),
        h("button", { class: "icon-btn", title: "Close (Esc)", "aria-label": "Close", onclick: closeDetail }, icon("x"))),
      render(x, true));
    box.setAttribute("aria-label", x.name);
    box.scrollTop = 0;
  }
  function closeDetail() {
    if (!detail) return;
    const d = detail;
    detail = null;
    d.back.remove();
    document.removeEventListener("keydown", d.onKey, true);
    if (d.prev && d.prev.isConnected) d.prev.focus();
  }

  function installedCard(x, full) {
    // offered only for the repo it came from: another one with the same id would be refused (plugins.rs finish)
    const update = results && !x.bad ? results.find((e) => e.id === x.id && newer(e.version, x.version) && x.source && x.source.kind === "github" && String(x.source.repo || "").toLowerCase() === String(e.repo || "").toLowerCase()) : null;
    const err = app.plugins.errorOf(x.id);
    const fromFolder = !x.source || x.source.kind !== "github";
    const listed = !fromFolder && (results || []).find((e) => e.id === x.id && String(e.repo).toLowerCase() === String(x.source.repo).toLowerCase());
    return h("div", { class: "ps-card" + (x.on ? "" : " is-off") + (fromFolder || !x.source.verified ? " is-unchecked" : "") },
      listed ? shots(listed, full) : null,
      h("div", { class: "ps-card-head" }, h("span", { class: "ps-name", text: x.name }), x.version ? h("span", { class: "set-addon-ver", text: x.version }) : null,
        tag(x.on ? ((app.plugins.held && app.plugins.held()) ? "Held off this start" : "On") : "Off", x.on ? "is-on" : "")),
      x.author ? h("div", { class: "plugin-sub", text: `by ${x.author}` }) : null,
      x.description ? h("div", { class: "ps-desc", text: x.description }) : null,
      full && listed ? aboutOf(listed) : null,
      h("div", { class: "plugin-sub", text: sourceWords(x.source) }),
      x.bad ? h("div", { class: "plugin-sub is-warn", text: `It cannot run: ${x.bad}` }) : words(x),
      x.more && x.more.length ? h("div", { class: "plugin-sub is-warn", text: `Off because it now asks for more: ${x.more.join("; ")}` }) : null,
      full ? facts([["Plugin id", x.id], ["Version", x.version], ["From", sourceWords(x.source)], ["Repository", x.source && x.source.repo ? `github.com/${x.source.repo}` : ""]]) : null,
      err ? h("div", { class: "plugin-sub is-warn", text: `Last error: ${err}` }) : null,
      h("div", { class: "ps-acts" },
        update ? h("button", { class: "btn btn-sm btn-primary", title: "Downloads it from GitHub, then asks you", onclick: () => installListed(update) }, `Update to ${update.version}`) : null,
        // one no list names: from Community, its repository is asked on this click only
        !x.bad && !fromFolder && results && !results.some((e) => e.id === x.id && String(e.repo).toLowerCase() === String(x.source.repo).toLowerCase())
          ? h("button", { class: "btn btn-sm", title: "Asks its repository on GitHub for the latest release", onclick: () => { opened.delete(x.source.repo); openRepo({ repo: x.source.repo, name: x.name, description: x.description }); } }, "Check for an update") : null,
        x.on ? h("button", { class: "btn btn-sm", onclick: act(() => app.host.pluginDisable(x.id), x.id) }, "Turn off")
          : x.known && !x.bad ? h("button", { class: "btn btn-sm", onclick: act(async () => { if (!(await app.host.pluginEnable(x.id))) app.toast(`${x.name} stays off`, { ms: 2500 }); }) }, x.more && x.more.length ? "Review and allow…" : "Turn on") : null,
        // its folder is deleted from this computer: asked first (Turn off keeps it)
        h("button", { class: "btn btn-sm", onclick: async () => { const { confirmDialog } = await import("./ui.js"); if (await confirmDialog(`Remove ${x.name}?`, "Its folder is deleted from this computer, and the edits it proposed and you have not looked at go with it. Turn off keeps it instead.", { ok: "Remove" })) act(async () => { await app.host.pluginRemove(x.id); await dropProposals(x); }, x.id)(); } }, "Remove")));
  }

  // a plugin's pictures, from its own repository on GitHub: the small one on its card as the card comes into view, the
  // rest on the card opened big. Store settings › Show pictures turns them off; a big card then asks with a button.
  const RAW = /^https:\/\/raw\.githubusercontent\.com\//;
  function pic(u, cls, gone) {
    const img = h("img", { class: cls, referrerpolicy: "no-referrer", loading: "lazy", decoding: "async", alt: "", src: u });
    img.addEventListener("load", () => img.classList.add("is-in"));
    img.addEventListener("error", () => gone(img));
    return img;
  }
  function shots(e, full) {
    const pics = Array.isArray(e.pictures) ? e.pictures.filter((u) => RAW.test(u)).slice(0, 3) : [];
    const small = RAW.test(e.preview || "") ? e.preview : pics[0];
    if (!full) return small && S.pluginPictures !== false ? h("div", { class: "ps-cover" }, pic(small, "", (img) => img.parentNode && img.parentNode.remove())) : null;
    if (!pics.length) return null;
    const box = h("div", { class: "ps-shots" });
    const show = (at) => {
      const drop = (img) => { pics.splice(pics.indexOf(img.src), 1); if (pics.length) show(0); else box.remove(); };
      box.replaceChildren(h("div", { class: "ps-shot" }, pic(pics[at], "", drop)), ...(pics.length > 1 ? [h("div", { class: "ps-thumbs" }, ...pics.map((u, k) =>
        h("button", { class: "ps-thumb" + (k === at ? " is-on" : ""), "aria-label": `Picture ${k + 1}`, "aria-pressed": String(k === at), onclick: () => show(k) }, pic(u, "", drop))))] : []));
    };
    if (S.pluginPictures !== false) show(0);
    else box.append(h("button", { class: "btn btn-sm", title: "Loads them from GitHub", onclick: () => show(0) }, icon("image"), pics.length === 1 ? "Show picture" : `Show ${pics.length} pictures`));
    return box;
  }
  // the longer text its author gave, a line each
  const aboutOf = (e) => (e.about ? h("div", { class: "ps-about" }, h("div", { class: "ps-h", text: "What is in it" }), h("ul", {}, ...[e.about].flat().join("\n").split("\n").map((l) => h("li", { text: l.replace(/^[-*•]\s*/, "") })))) : null);

  /** The video editor: Leonote's own add-on (videoaddon.js), not a sandboxed plugin, and says so. */
  function videoCard(e, full) {
    const st = videoState();
    const get = h("button", { class: "btn btn-sm btn-primary", title: "Downloads it from GitHub", onclick: async () => { get.disabled = true; get.textContent = "Getting it…"; if (await installVideo(app)) app.toast("The video editor is ready: Video in the sidebar, or Ctrl+P › New video project", { ms: 6000 }); paint(); } }, st === "old" ? "Update" : "Install");
    return h("div", { class: "ps-card is-verified" },
      shots(e, full),
      h("div", { class: "ps-card-head" }, h("span", { class: "ps-name", text: e.name }), tag("Leonote add-on", "is-good", "Part of Leonote, kept out of the download for those who do not need it"), st === "ready" ? tag("On", "is-on") : null),
      h("div", { class: "plugin-sub" }, `by ${e.author}`, maker(e.author, true), ` · ${sizeWords()}`),
      h("div", { class: "ps-desc", text: e.description }),
      full ? aboutOf(e) : null,
      full ? h("div", { class: "plugin-sub", text: "It runs as part of Leonote, not in a plugin's locked box, so it can open and save your projects. Leonote takes only the one file this version was made with. Exact export and captions use FFmpeg and Whisper, each downloaded only when you ask." }) : null,
      h("div", { class: "ps-acts" },
        st === "ready" ? null : get,
        st === "ready" ? h("button", { class: "btn btn-sm", onclick: async () => { closeDetail(); const m = await videoEditor(app); if (m) m.newVideo(app); } }, "New video") : null,
        st === "none" ? null : h("button", { class: "btn btn-sm", onclick: async () => { const { confirmDialog } = await import("./ui.js"); if (!(await confirmDialog("Remove the video editor?", "Your video projects stay in your vault. Get it again any time to open them.", { ok: "Remove" }))) return; try { await removeVideo(app); } catch (err) { fail(err); } paint(); } }, "Remove")));
  }
  const reportBtn = (e) => h("button", { class: "btn btn-sm", title: "Tells Leonote's maker about it, on the list's issue page on GitHub", dataset: { url: e.report }, onclick: () => app.host.openUrl(e.report).catch(fail) }, "Report");
  function foundCard(e, full) {
    const state = listState(e, app.plugins.rows());
    const mark = markOf(e);
    const stars = e.stars > 0 ? ` · ${e.stars} GitHub star${e.stars === 1 ? "" : "s"}${e.updated ? ` as of ${e.updated}` : ""}` : "";
    return h("div", { class: "ps-card is-" + mark },
      shots(e, full),
      h("div", { class: "ps-card-head" }, h("span", { class: "ps-name", text: e.name }), h("span", { class: "set-addon-ver", text: e.version }), MARK[mark](e), heart(e)),
      h("div", { class: "plugin-sub" }, e.community ? `by ${e.author} · github.com/${e.repo}` : `by ${e.author}`, maker(e.author, !e.from && !e.community && /^Olexify\//.test(e.repo || "")), stars),
      h("div", { class: "ps-desc", text: e.description }),
      full ? aboutOf(e) : null,
      full ? h("div", { class: "ps-h", text: "What it asks for" }) : null,
      words(e),
      full ? facts([["Check", mark === "verified" ? VERIFIED : MARK[mark](e).title], ["Plugin id", e.id], ["Version", e.version], ["Repository", `github.com/${e.repo}`], ["From", e.community ? "The Community tab (GitHub)" : e.from || "Leonote's plugin list"],
        ["GitHub stars", e.stars > 0 ? `${e.stars}${e.updated ? `, as of ${e.updated}` : ""}` : ""]]) : null,
      h("div", { class: "ps-acts" },
        state === "installed" ? h("span", { class: "plugin-sub", text: "Installed" })
          : state === "elsewhere" ? h("span", { class: "plugin-sub", text: "One by this name is installed from elsewhere - remove it first" })
          : h("button", { class: "btn btn-sm" + (mark === "unchecked" ? "" : " btn-primary"), title: "Downloads it from GitHub, then asks you", onclick: () => installListed(e) }, state === "update" ? "Update" : "Install"),
        h("button", { class: "btn btn-sm", title: "Opens its repository on GitHub", dataset: { url: `https://github.com/${e.repo}` }, onclick: () => app.host.openUrl(`https://github.com/${e.repo}`).catch(fail) }, "GitHub"),
        e.from ? null : reportBtn(e)));
  }

  /* ── community ── */
  /** One plugin's card by its repository, over whatever tab is open. */
  const openRepo = (x) => openDetail("one", [{ id: x.repo, stars: 0, day: "", community: true, ...x }], 0, communityCard);
  function readRepo(repo) {
    opened.set(repo, {});
    app.host.pluginCommunityOpen(repo).then((row) => opened.set(repo, { row }), (e) => opened.set(repo, { error: String(e) })).then(() => { if (detail) paint(); });
  }
  function communityCard(x, full) {
    const o = opened.get(x.repo);
    if (full && o && o.row) return foundCard({ ...o.row, stars: x.stars }, true);
    // read only once the card has stayed open a moment: stepping through the cards asks GitHub nothing
    if (full && !o) setTimeout(() => { if (detail && detail.list[detail.i] === x && !opened.has(x.repo)) readRepo(x.repo); }, 350);
    const sub = [`github.com/${x.repo}`, x.stars ? `${x.stars} GitHub star${x.stars === 1 ? "" : "s"}` : "", x.day ? `changed ${x.day}` : ""].filter(Boolean).join(" · ");
    return h("div", { class: "ps-card is-unchecked" },
      h("div", { class: "ps-card-head" }, h("span", { class: "ps-name", text: x.name }), MARK.unchecked(x), heart(x)),
      h("div", { class: "plugin-sub", text: sub }),
      h("div", { class: "ps-desc", text: x.description || "Its author gave no description." }),
      full ? (o && o.error ? h("div", { class: "plugin-sub is-warn", text: o.error }) : h("div", { class: "plugin-sub", text: "Reading what it asks for from GitHub…" })) : null,
      h("div", { class: "ps-acts" },
        full ? (o && o.error ? h("button", { class: "btn btn-sm", onclick: () => { opened.delete(x.repo); fillDetail(); } }, "Try again") : null)
          : h("button", { class: "btn btn-sm", title: "Reads what it asks for from GitHub; nothing is installed yet", onclick: () => openRepo(x) }, "See what it asks for"),
        h("button", { class: "btn btn-sm", title: "Opens its repository on GitHub", dataset: { url: `https://github.com/${x.repo}` }, onclick: () => app.host.openUrl(`https://github.com/${x.repo}`).catch(fail) }, "GitHub"),
        x.report ? reportBtn(x) : null));
  }
  async function loadCommunity(page = 1) {
    if (commLoading) return;
    commLoading = true; commErr = "";
    if (page === 1) { comm = null; opened.clear(); }
    paint();
    try {
      const r = await app.host.pluginCommunity(page);
      const had = comm ? comm.rows : [];
      comm = { rows: [...had, ...r.rows.filter((x) => !had.some((y) => y.repo === x.repo))], more: r.more, page };
    } catch (e) { commErr = String(e); }
    commLoading = false;
    paint();
  }
  function communityPage() {
    const intro = h("div", { class: "ps-foot-sub", text: "Plugins anyone has put on GitHub with the topic leonote-plugin. Nobody looked at them for you: look at who made one and what it asks for before you install it." });
    const head = h("div", { class: "ps-h", text: "Community" });
    const doc = (label, file) => h("button", { class: "btn btn-sm", title: "Opens it on GitHub", dataset: { url: DOCS + file }, onclick: () => app.host.openUrl(DOCS + file).catch(fail) }, label);
    const docs = h("div", { class: "ps-acts ps-docs" }, doc("Rules", "LIST-RULES.md"), doc("How to make a plugin", "MAKE-A-PLUGIN.md"));
    if (!unchecked()) return [head, intro, docs, h("div", { class: "ps-hidden" }, icon("lock"), h("span", { text: "Community plugins are unchecked, so they are shown only once you allow unchecked plugins." }), h("button", { class: "btn btn-sm", onclick: async () => { await allowUnchecked(); paint(); } }, "Allow unchecked plugins…"))];
    const again = h("button", { class: "btn btn-sm", onclick: () => loadCommunity(comm ? comm.page + 1 : 1) }, "Try again");
    if (!comm && !commErr) { if (!commLoading) queueMicrotask(() => loadCommunity()); return [head, intro, docs, h("div", { class: "ps-empty", text: "Asking GitHub…" })]; }
    if (!comm) return [head, intro, docs, h("div", { class: "ps-empty" }, commErr, " ", again)];
    const by = { stars: (a, b) => b.stars - a.stars, day: (a, b) => b.day.localeCompare(a.day), name: (a, b) => a.name.localeCompare(b.name) }[commSort];
    const list = comm.rows.filter((x) => match({ ...x, author: x.repo })).sort(by);
    const sort = (id, label) => h("button", { class: "ps-tab" + (commSort === id ? " is-on" : ""), "aria-pressed": String(commSort === id), onclick: () => { commSort = id; paint(); } }, label);
    return [head, intro, docs,
      comm.rows.length > 1 ? h("div", { class: "ps-tabs" }, sort("stars", "Most stars"), sort("day", "Last changed"), sort("name", "Name")) : null,
      list.length ? h("div", { class: "ps-grid" }, ...cards("community", list, communityCard)) : h("div", { class: "ps-empty", text: comm.rows.length ? "Nothing matches" : "No community plugins yet. The first one could be yours." }),
      commErr ? h("div", { class: "ps-empty" }, commErr, " ", again)
        : comm.more ? h("div", { class: "ps-empty" }, h("button", { class: "btn btn-sm", disabled: commLoading, onclick: () => loadCommunity(comm.page + 1) }, commLoading ? "Asking GitHub…" : "Show more")) : null];
  }

  /* ── favourites: what the note in the vault says, shown as the store's own cards when a list has them ── */
  function favCard(f, full) {
    const u = f.url.toLowerCase();
    const theme = themes.find((t) => favUrl(t, "theme").toLowerCase() === u);
    if (theme) return themeCard(theme, false, full);
    const row = (results || []).find((e) => favUrl(e).toLowerCase() === u);
    if (row) return foundCard(row, full);
    const repo = (/^https:\/\/github\.com\/([\w.-]+\/[\w.-]+)$/.exec(f.url) || [])[1];
    return h("div", { class: "ps-card" },
      h("div", { class: "ps-card-head" }, h("span", { class: "ps-name", text: f.name }), heart(f)),
      h("div", { class: "plugin-sub", text: f.url.replace(/^https:\/\//, "") }),
      f.description ? h("div", { class: "ps-desc", text: f.description }) : null,
      h("div", { class: "ps-acts" },
        repo && unchecked() ? h("button", { class: "btn btn-sm", title: "Reads what it asks for from GitHub; nothing is installed yet", onclick: () => openRepo({ repo, name: f.name, description: f.description }) }, "See what it asks for") : null,
        h("button", { class: "btn btn-sm", title: f.url, dataset: { url: f.url }, onclick: () => app.host.openUrl(f.url).catch(fail) }, "Open its page")));
  }
  function favPage() {
    const mine = favs(app), list = mine.filter(match), note = favNote(app);
    return [h("div", { class: "ps-h", text: "Favourites" }),
      h("div", { class: "ps-foot-sub", text: `The plugins and themes you marked with the heart. They are kept in your vault, in the note “${FAV_NAME}”, as plain links.` }),
      note ? h("button", { class: "btn btn-sm ps-fav-note", onclick: () => app.openNote(note.path) }, icon("note"), "Open the note") : null,
      list.length ? h("div", { class: "ps-grid" }, ...cards("favs", list, favCard)) : h("div", { class: "ps-empty", text: mine.length ? "Nothing matches" : "No favourites yet. Click the heart on a plugin or a theme." })];
  }

  /* ── the lists the user added (only with unchecked plugins allowed: what they list is unchecked) ── */
  const sources = () => (Array.isArray(S.pluginSources) ? S.pluginSources : []);
  async function addList() {
    const { askDialog } = await import("./ui.js");
    const r = await askDialog("Add a plugin list", [{ key: "url", label: "A GitHub repository, or the https address of a list", placeholder: "https://github.com/someone/their-plugins" }], { ok: "Add", text: "A repository is read from its plugins.json. Plugins on it show as Unchecked; its themes can be used at once." });
    const url = r && r.url.trim();
    if (!url) return;
    if (!/^https:\/\//i.test(url)) return app.toast("Only an https address", { kind: "error" });
    if (!sources().includes(url)) app.setSetting("pluginSources", [...sources(), url]);
    load();
  }
  function listsBox() {
    return h("div", { class: "ps-lists" },
      h("div", { class: "ps-h", text: "Your own lists" }),
      h("div", { class: "ps-foot-sub", text: "Plugins from a GitHub repository or list you add. Nobody checks them for you, so they show as unchecked." }),
      ...sources().map((u) => h("div", { class: "ps-list-row" + (failedLists.includes(u) ? " is-bad" : "") },
        icon("link"), h("span", { class: "ps-list-url", text: u }), failedLists.includes(u) ? tag("Could not be read", "is-warn") : null,
        h("button", { class: "icon-btn", title: "Remove this list", "aria-label": "Remove this list", onclick: () => { app.setSetting("pluginSources", sources().filter((x) => x !== u)); load(); } }, icon("x")))),
      h("button", { class: "btn btn-sm", onclick: addList }, icon("plus"), "Add a list…"));
  }

  /* ── themes: colours only (themes.js), kept in settings once used ── */
  // Leonote's own colours (styles/app.css :root and light), for the previews: the live variables may be a theme's
  const OWN = { dark: { bg: "#121214", "surface-2": "#202024", line: "rgba(255,255,255,0.065)", text: "#ececef", "text-3": "#86868f" },
    light: { bg: "#ffffff", "surface-2": "#f3f3f5", line: "rgba(0,0,0,0.075)", text: "#18181b", "text-3": "#6b6b74" } };
  const LEONOTE_THEME = { id: "", name: "Leonote", author: "Olexify", description: "Leonote's own colours, dark and light, with the accent you chose in Settings." };
  const installedThemes = () => (Array.isArray(S.themesInstalled) ? S.themesInstalled : []);
  const mode = () => (document.documentElement.dataset.theme === "light" ? "light" : "dark");
  // a little window of the theme: its page, a card on it, text and the accent
  function swatch(t, m) {
    const c = (k) => (t[m] && t[m][k]) || (k === "accent" ? ACCENTS[S.accent] || ACCENTS.amber : OWN[m][k]);
    const own = !t[m] && t.id;
    return h("div", { class: "ps-swatch" + (own ? " is-own" : ""), style: { background: c("bg"), color: c("text"), borderColor: c("line") }, title: own ? `No ${m} colours: Leonote's own are kept` : `${m === "dark" ? "Dark" : "Light"}` },
      h("div", { class: "ps-sw-card", style: { background: c("surface-2"), borderColor: c("line") } },
        h("div", { class: "ps-sw-line", style: { background: c("text") } }), h("div", { class: "ps-sw-line is-short", style: { background: c("text-3") } }),
        h("div", { class: "ps-sw-btn", style: { background: c("accent") } })),
      h("span", { class: "ps-sw-mode", text: own ? (m === "dark" ? "Leonote's dark" : "Leonote's light") : m === "dark" ? "Dark" : "Light" }));
  }
  function useTheme(t) {
    if (t.id && !installedThemes().some((x) => x.id === t.id)) app.setSetting("themesInstalled", [...installedThemes(), t]);
    else if (t.id) app.setSetting("themesInstalled", installedThemes().map((x) => (x.id === t.id ? t : x))); // the list's newer colours
    app.setSetting("themeId", t.id);
    if (t.id && !t[mode()]) app.toast(mode() === "dark" ? `${t.name} has no dark colours - switch to light to see it` : `${t.name} has no light colours - switch to dark to see it`, { ms: 5000 });
    paint();
  }
  function themeCard(t, installed, full) {
    const using = (S.themeId || "") === t.id;
    return h("div", { class: "ps-card ps-theme" + (using ? " is-using" : "") },
      h("div", { class: "ps-swatches" }, swatch(t, "dark"), swatch(t, "light")),
      h("div", { class: "ps-card-head" }, h("span", { class: "ps-name", text: t.name }), t.version ? h("span", { class: "set-addon-ver", text: t.version }) : null,
        using ? tag("In use", "is-on") : null, t.from ? tag("From your list", "", t.from) : null, t.id ? heart(t, "theme") : null),
      t.author ? h("div", { class: "plugin-sub" }, `by ${t.author}`, maker(t.author, !t.from)) : null,
      t.description ? h("div", { class: "ps-desc", text: t.description }) : null,
      full ? facts([["Colours for", !t.id || (t.dark && t.light) ? "dark and light" : t.dark ? "dark only" : "light only"], ["Version", t.version], ["From", t.from || (t.id ? "Leonote's plugin list" : "Leonote itself")]]) : null,
      h("div", { class: "ps-acts" },
        using ? null : h("button", { class: "btn btn-sm btn-primary", onclick: () => useTheme(t) }, "Use"),
        using && installed ? h("button", { class: "btn btn-sm", title: "Back to Leonote's own colours; this set stays installed", onclick: () => { app.setSetting("themeId", ""); paint(); } }, "Stop using") : null,
        installed ? h("button", { class: "btn btn-sm", onclick: () => { app.setSetting("themesInstalled", installedThemes().filter((x) => x.id !== t.id)); if (using) app.setSetting("themeId", ""); paint(); } }, "Remove") : null));
  }

  // the accent alone, at the bottom of Themes: the same colours as Settings › Appearance
  function accentsBox() {
    const t = themeInUse(S), m = mode();
    return h("div", { class: "ps-accents" },
      h("div", { class: "ps-h ps-h-gap", text: "Accent colours" }),
      h("div", { class: "ps-foot-sub", text: t && t[m] && t[m].accent ? `Only the colour of buttons, links and highlights. ${t.name} sets its own accent while it is on; your pick shows again when you stop using it.` : "Only the colour of buttons, links and highlights; the rest of the window stays as it is. Some colours open as you reach new ranks." }),
      accentGrid(app));
  }

  /* ── the page ── */
  const filter = h("input", { class: "qa-input", placeholder: "Search plugins and theme colours by name, author or what they do", spellcheck: "false", oninput: () => paint(), onkeydown: (e) => { e.stopPropagation(); if (e.key === "Escape") { filter.value = ""; paint(); } } });
  const tabs = h("div", { class: "ps-tabs" });
  const body = h("div", { class: "ps-body" });
  const folderBtn = h("button", { class: "btn", title: "For plugins you write or got as a folder: unchecked", onclick: async () => { if (!unchecked()) return allowUnchecked(); try { const id = await app.host.pluginInstallFolder(); if (id) await again(id); } catch (e) { fail(e); } } }, icon("folder"), "Install from a folder…");
  el.replaceChildren(h("div", { class: "view-inner ps-view" },
    h("header", { class: "vh" },
      h("div", {}, h("h1", { class: "vh-title", text: "Plugins and themes" }), h("div", { class: "vh-sub", text: "Plugins and themes, free, from GitHub. A plugin runs in its own locked box and gets only what you allow it; theme colours change colours only." })),
      h("div", { class: "ps-head-acts" }, folderBtn, h("button", { class: "icon-btn", title: "Store settings", "aria-label": "Store settings", onclick: storeMenu }, icon("settings")))),
    h("div", { class: "qa ps-search" }, icon("search"), filter),
    tabs, body));

  const match = (x) => { const q = filter.value.trim().toLowerCase(); return !q || `${x.name} ${x.author || ""} ${x.description || ""}`.toLowerCase().includes(q); };
  // an open card whose list is no longer on the page (its last one removed, the list reloading) closes
  const seen = new Set();
  function paint() {
    seen.clear();
    paintPage();
    if (detail && detail.key === "one") fillDetail(); // opened by its repository, not from the page under it
    else if (detail && !seen.has(detail.key)) closeDetail();
  }
  function paintPage() {
    const rows = app.plugins.rows();
    const tabBtn = (id, label, n) => h("button", { class: "ps-tab" + (tab === id ? " is-on" : ""), "aria-pressed": String(tab === id), onclick: () => { tab = id; paint(); } }, label, n != null ? h("span", { class: "dx-n", text: String(n) }) : null);
    const all = results || [];
    const shown = all.filter((e) => unchecked() || markOf(e) !== "unchecked");
    const hidden = all.length - shown.length;
    const mineThemes = installedThemes();
    tabs.replaceChildren(tabBtn("browse", "Plugins", results ? shown.length + 1 : null), tabBtn("themes", "Themes", results ? themes.length : null), tabBtn("community", "Community", comm ? comm.rows.length : null), tabBtn("favs", "Favourites", favs(app).length), tabBtn("installed", "Installed", rows.length + mineThemes.length + (videoState() === "none" ? 0 : 1)));
    if (tab === "community") return body.replaceChildren(...communityPage().filter(Boolean));
    if (tab === "favs") return body.replaceChildren(...favPage().filter(Boolean));
    if (tab === "themes") {
      if (loading && !results) return body.replaceChildren(h("div", { class: "ps-empty", text: "Loading the lists from GitHub…" }));
      if (!results) return body.replaceChildren(h("div", { class: "ps-empty" }, "The lists could not be loaded. You may be offline.", " ", h("button", { class: "btn btn-sm", onclick: () => load() }, "Try again")));
      const list = [LEONOTE_THEME, ...themes.filter((t) => !t.from), ...themes.filter((t) => t.from)].filter(match);
      body.replaceChildren(...[
        h("div", { class: "ps-h", text: "Theme colours" }),
        h("div", { class: "ps-foot-sub", text: "A set of colours for the whole window: backgrounds, panels, text and accent. They change colours and nothing else, so any set is safe to try. A set may have dark, light or both; the other mode keeps Leonote's colours." }),
        list.length ? h("div", { class: "ps-grid" }, ...cards("themes", list, (t, full) => themeCard(t, false, full))) : h("div", { class: "ps-empty", text: "Nothing matches" }),
        accentsBox(),
        listsBox()].filter(Boolean));
      return;
    }
    if (tab === "installed") {
      const failed = app.plugins.failed();
      const held = (app.plugins.held && app.plugins.held()) && rows.some((r) => r.on)
        ? h("div", { class: "set-note" }, "Held off this start: the last one did not get past the plugins. Turn off the one at fault, then ",
            h("button", { class: "btn btn-sm", onclick: async () => { app.startPlugins(); paint(); } }, "start the rest"))
        : null;
      const ours = videoState() === "none" ? [] : [VIDEO_CARD].filter(match);
      const mine = rows.filter(match), myThemes = mineThemes.filter(match);
      body.replaceChildren(...(held ? [held] : []), ...(failed ? [h("div", { class: "set-note", text: failed })] : []),
        mine.length || ours.length ? h("div", { class: "ps-grid" }, ...cards("leonote", ours, videoCard), ...cards("installed", mine, installedCard)) : h("div", { class: "ps-empty", text: rows.length ? "Nothing matches" : "No plugins yet. The Plugins tab finds some." }),
        ...(myThemes.length ? [h("div", { class: "ps-h ps-h-gap", text: "Theme colours" }), h("div", { class: "ps-grid" }, ...cards("mythemes", myThemes, (t, full) => themeCard(t, true, full)))] : []));
      return;
    }
    const own = cards("leonote", [VIDEO_CARD].filter(match), videoCard); // Leonote's own add-on: there without the list too
    const alone = own.length ? [h("div", { class: "ps-grid" }, ...own)] : [];
    if (loading && !results) return body.replaceChildren(...alone, h("div", { class: "ps-empty", text: "Loading the lists from GitHub…" }));
    if (!results) return body.replaceChildren(...alone, h("div", { class: "ps-empty" }, "The plugin list could not be loaded. You may be offline, or the list may not be up yet. ", h("button", { class: "btn btn-sm", onclick: () => load() }, "Try again")));
    const list = shown.filter(match);
    const order = { verified: 0, trusted: 1, unchecked: 2 };
    list.sort((a, b) => order[markOf(a)] - order[markOf(b)] || (b.stars || 0) - (a.stars || 0));
    body.replaceChildren(...[ // (replaceChildren would show a null as the word "null")
      list.length || own.length ? h("div", { class: "ps-grid" }, ...own, ...cards("found", list, foundCard)) : h("div", { class: "ps-empty", text: all.length ? "Nothing matches" : "The list is empty." }),
      hidden ? h("div", { class: "ps-hidden" }, icon("lock"), h("span", { text: hidden === 1 ? "1 unchecked plugin is hidden: nobody looked at it for the list." : `${hidden} unchecked plugins are hidden: nobody looked at them for the list.` }), h("button", { class: "btn btn-sm", onclick: allowUnchecked }, "Allow unchecked plugins…")) : null,
      h("div", { class: "ps-foot" },
        h("div", { class: "ps-legend" }, h("div", { class: "ps-h", text: "What the marks mean" }),
          ...[[tag("Verified", "is-good"), "This exact version and file were looked at for the list. A check, not a guarantee."],
            [tag("Verified before", "is-trusted"), "An earlier version was verified; this one not yet."],
            [tag("Unchecked", "is-warn"), "Nobody looked at it. Hidden unless you allow unchecked plugins."]].map(([t, text]) => h("div", { class: "ps-legend-row" }, h("span", { class: "ps-legend-mark" }, t), h("span", { text })))),
        listsBox())].filter(Boolean));
  }

  /** The lists, on the click that opened the store (or Refresh): this and only this loads them. */
  async function load() {
    loading = true; paint();
    // a theme id already listed keeps its first: the official list wins, as for plugins
    try { const r = await app.host.pluginSearch(sources()); results = r.rows; themes = (r.themes || []).map((t) => cleanTheme(t, t.from)).filter((t, i, all) => t && all.findIndex((x) => x && x.id === t.id) === i); failedLists = r.failed || []; }
    catch { results = null; themes = []; failedLists = []; }
    loading = false;
    await app.plugins.refresh().catch(() => {});
    paint();
  }
  // the switch can change in another window or by Ctrl+Z: the page follows it
  if (app.bus) app.bus.on("settings", (k) => { if (/^plugin/.test(k || "")) paint(); });
  if (app.bus) app.bus.on("video-addon", () => paint());
  let loaded = false;
  return { show: () => { if (app.storeTab) { tab = app.storeTab; app.storeTab = null; } // Ctrl+P › Themes, Settings › More themes
    if (!loaded) { loaded = true; load(); } else paint(); } };
}
