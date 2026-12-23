// The Assistant's Home: one box that starts a chat or finds one, and every chat there is in one long list -
// with how much room it takes, where it is kept, and what can be done with it.
//
// Where a chat is kept: open ones and the last 30 closed are in the settings (aiThreads, aiThreadsClosed);
// an archived or deleted one is a file of its own in <data folder>/chats (archivedAt / deletedAt say which);
// the AI box's answers are notes in the vault (aipop.js). A deleted chat can be put back until the trash's
// own time is up (Settings › Trash), like a note.

import { h, debounce, dayKey } from "./util.js";
import { icon } from "./icons.js";
import { menu, confirmDialog, askDialog } from "./ui.js";
import { makeGroup, colorVar } from "./tabgroups.js";
import { fmtBytes } from "./noteversions.js";
import { agoText, timeLeft } from "./trash.js";
import { chatsDir } from "./aipop.js";
import { chatHit, textOf } from "./aitabs.js";
import { voiceButton } from "./voice.js";
import { askLog, logContext, logActs, actText, dayLine, linesOf, MAX_LINES } from "./companion.js";
import { sorter, KINDS } from "./sorter.js";

const CLOSED = 30; // closed chats kept at hand, in the settings; older ones go to the archive
const PAGE = 100;
const FIRST = 8; // chats on the Home before "Show more" when the panel lists them too
const enc = new TextEncoder();
const sizes = new WeakMap(); // by its messages: a chat is copied at every save, they are not
const sizeOf = (t) => {
  if (!Array.isArray(t.msgs)) return 0;
  let n = sizes.get(t.msgs);
  if (n === undefined) sizes.set(t.msgs, (n = enc.encode(JSON.stringify(t)).length));
  return n;
};
const said = (t) => (t.msgs || []).length > 0;

/** Which deleted chats have been in the trash longer than `days` (0: kept until you delete them). */
export const overdue = (chats, days, now = Date.now()) => (days ? chats.filter((c) => c.deletedAt && c.deletedAt + days * 86400000 < now) : []);

/** A chat without the marks and extras its file had. */
export function fromFile(c) {
  const { archivedAt, deletedAt, groupInfo, size, ...t } = c;
  void archivedAt; void deletedAt; void groupInfo; void size;
  return t;
}

/** Chats into files of their own (`mark`: { archivedAt } or { deletedAt }); out of the settings only once written. */
export async function putAway(app, chats, mark) {
  const S = app.settings;
  const done = new Set();
  try {
    for (const c of chats) {
      const g = (S.aiThreadGroups || []).find((x) => x.id === c.group);
      const groupInfo = g ? { id: g.id, name: g.name, color: g.color, project: g.project, notes: g.notes } : c.groupInfo;
      const { pinned, ...t } = fromFile(c);
      void pinned;
      await app.host.chatWrite({ ...t, ...(groupInfo ? { groupInfo } : {}), ...mark });
      done.add(c.id);
    }
  } finally {
    if (done.size) app.setSetting("aiThreadsClosed", (S.aiThreadsClosed || []).filter((t) => !done.has(t.id)));
  }
}

/** Closed chats past the ones kept at hand go to the archive - until it is written, they stay where they are. */
export async function tidyClosed(app) {
  const past = (app.settings.aiThreadsClosed || []).slice(CLOSED);
  if (past.length) await putAway(app, past, { archivedAt: Date.now() }).catch((e) => console.warn("chat archive", e));
}

// what the box does with a line: ask it, or write it down (companion.js) - as whatever it is, or as one thing
const MODES = [
  ["", "Ask", "chat", "Ask anything, or say what you did…"],
  ["log", "Tell my day", "sparkles", "Ran 2 km, ate 3 pancakes… or paste a list"],
  ...KINDS.map(([k, label, ic]) => [k, label, ic, { set: "3x10 push-ups, run 5 km 28 min", food: "2 eggs 150 kcal, a banana", habit: "Go for a walk", task: "Call mum @tomorrow !high", list: "Shopping: milk, bread", note: "A line for today's note" }[k]]),
];

/** `project()`: "*" (every chat), "" (without a project) or a project's id. */
export function mountChats(app, pane, { tabs, openSetup, toChat, project = () => "*" }) {
  const S = app.settings;
  let files = [], dir = "";   // the kept ones, and their folder
  let show = "chats";         // chats | archived | trash
  let useNote = true;
  let limit = FIRST;
  let mode = "", reading = false;
  let ctx = { ex: {}, foods: {}, habits: [], unit: "kg" }; // what a line is read with: exercises, foods and habits there are
  let logged = [], reply = ""; // written down from here since the app started, newest first
  const picked = new Set();

  const input = h("textarea", { class: "ai-input", rows: 1, spellcheck: true });
  const chips = h("div", { class: "ai-tools" });
  const send = h("button", { class: "btn btn-primary ai-send", onclick: () => submit() });
  // said, not typed: it goes as soon as you stop talking
  const mic = voiceButton({ title: "Say it - it goes as soon as you stop talking", onText: (said) => { if (reading) return; input.value = said; submit(); } });
  const modes = h("div", { class: "aich-modes", role: "group", "aria-label": "What to do with it" });
  const preview = h("div", { class: "aich-preview", hidden: true });
  const sort = sorter(app, () => { paintBox(); input.focus(); });
  let model = false; // a provider is set up: it reads what no rule knows
  let batch = 0;     // how many the last Enter wrote
  const feed = h("div", { class: "aich-feed", "aria-live": "polite" });
  const head = h("div", { class: "aich-head" });
  const list = h("div", { class: "aich-list" });
  const store = h("details", { class: "aich-store" });
  pane.append(
    h("div", { class: "aich-hero" }, h("h2", { text: "What's on your mind?" }), h("p", { text: "Ask anything, or just say what you did, ate or need to remember." })),
    h("div", { class: "ai-composer aich-box", onclick: (e) => { if (!e.target.closest("button")) input.focus(); } }, input, h("div", { class: "ai-bar" }, chips, h("span", { class: "fit-fill" }), mic, send)),
    sort.el, preview, modes, feed, head, list, store);

  const nameOf = (p) => p.slice(p.lastIndexOf("/") + 1).replace(/\.md$/i, "");
  const days = () => { const n = Number(S.trashKeepDays); return Number.isFinite(n) && n >= 0 ? Math.round(n) : 30; };
  const fail = (e) => app.toast(String((e && e.message) || e), { kind: "error", ms: 6000 });

  /* ── the box ── */
  const noteHere = () => {
    const p = app.lastNotePath && app.lastNotePath();
    return p && app.vault.notes.has(p) && !(app.proposals && app.proposals.noteAccess(p) === "private") ? p : null;
  };
  function paintBox() {
    const p = noteHere();
    chips.replaceChildren(...(p ? [h("button", { class: "ai-chip" + (useNote ? " is-on" : ""), "aria-pressed": String(useNote), title: useNote ? "This note goes along - click to leave it out" : "Click to send this note along", onclick: () => { useNote = !useNote; paintBox(); } }, icon("fileText"), h("span", { text: nameOf(p) }))] : []));
    const [, , , hint] = MODES.find(([k]) => k === mode);
    input.placeholder = hint;
    input.setAttribute("aria-label", hint);
    input.style.height = "auto";
    input.style.height = Math.min(input.scrollHeight, 220) + "px";
    const rows = found();
    const logs = mode || rows.length;
    send.disabled = !input.value.trim() || reading;
    send.title = logs ? "Write it down (Enter)" : "Ask in a new chat (Enter)";
    send.setAttribute("aria-label", send.title);
    send.replaceChildren(icon(logs ? "check" : "arrowUp"));
    chips.hidden = !!mode;
    for (const b of modes.children) { const on = b.dataset.mode === mode; b.classList.toggle("is-on", on); b.setAttribute("aria-pressed", String(on)); }
    // what Enter would write down, before it does
    sort.paint(reading ? [] : rows);
    const lines = !mode && !rows.length ? linesOf(input.value).length : 0;
    const say = reading ? h("span", { class: "aich-reading", text: "Reading it…" })
      : rows.length ? h("span", { text: model && rows.some((r) => r.unsure) ? "Enter writes it down. The model in use reads the rows with a dotted edge first." : "Enter writes it down" })
      : lines > 1 && lines <= MAX_LINES ? h("button", { class: "link-btn", onclick: () => { mode = "log"; paintBox(); input.focus(); } }, `Sort these ${lines} lines into tasks, food, notes…`) : null;
    preview.hidden = !say;
    preview.replaceChildren(...[say, rows.length && !mode && !reading ? h("button", { class: "link-btn aich-instead", onclick: () => ask() }, "Ask it instead") : null].filter(Boolean));
    paintCounts();
  }
  /** What today has of each kind, in the corner of its button. */
  function paintCounts() {
    const t = ctx.today || {}, open = app.tasks.all.filter((x) => !x.done && !x.deleted && x.due_date && x.due_date <= dayKey()).length;
    const n = { set: t.sets ? `${t.sets} set${t.sets === 1 ? "" : "s"}` : "", food: t.kcal ? `${t.kcal} kcal` : t.foods ? `${t.foods} logged` : "", habit: app.habitsBadge ? app.habitsBadge() : "", task: open ? `${open} due` : "" };
    for (const b of modes.children) b.querySelector(".aich-count").textContent = n[b.dataset.mode] || "";
  }
  modes.replaceChildren(...MODES.map(([k, label, ic]) => h("button", { class: "aich-mode", dataset: { mode: k }, onclick: () => { mode = k; paintBox(); paint(); input.focus(); } }, icon(ic), h("span", { class: "aich-count" }), h("span", { class: "aich-name", text: label }))));
  const found = () => sort.read(input.value, ctx, { kind: mode === "log" ? "" : mode, loose: mode === "log" });

  async function ask() {
    const q = input.value.trim();
    if (!q) return;
    const chat = await tabs.ready;
    if (!chat.providers().length) { app.toast("Set up a provider first - what you wrote stays here"); return openSetup(); }
    input.value = "";
    paintBox();
    tabs.blank(project() === "*" ? null : project());
    toChat();
    chat.ask({ prompt: q, note: useNote && !!noteHere() });
  }
  /** Enter, the button or the end of a sentence said: written down if it is something done, asked if not. */
  async function submit() {
    const said = input.value.trim();
    if (!said || reading) return;
    const rows = found();
    let acts = rows.filter((r) => !r.unsure).map((r) => r.act), note = "";
    const unsure = rows.filter((r) => r.unsure);
    if (!rows.length && !mode) return ask();
    if (!rows.length) {
      reply = linesOf(said).length > MAX_LINES ? `That is a lot at once - up to ${MAX_LINES} lines at a time.` : "Nothing to write down there yet - try it like the example in the box.";
      batch = 0; paintFeed(); return;
    }
    if (unsure.length) {
      // what no rule knows: the model in use reads it; without one, or when it finds nothing, it is a line in today's note
      let got = [];
      const chat = await tabs.ready;
      if (chat.providers().length) {
        reading = true; paintBox();
        try { ({ acts: got, reply: note } = await askLog(app, unsure.map((r) => r.raw).join("\n"), ctx)); }
        catch (e) { fail(e); reading = false; paintBox(); return; }
        reading = false;
      }
      acts = got.length ? [...acts, ...got] : rows.map((r) => r.act);
    }
    input.value = "";
    const done = await logActs(app, acts);
    sort.done(acts);
    batch = done.length;
    logged = [...done, ...logged].slice(0, Math.max(30, batch));
    reply = [note, [batch > 1 ? `${batch} things written down` : "", await dayLine(app, acts)].filter(Boolean).join(" · ")].filter(Boolean).join(" ");
    ctx = await logContext(app);
    paintBox(); paintFeed(); paint();
    input.focus();
  }
  const takeBack = async (list) => { try { for (const x of [...list].reverse()) if (x.undo && !x.gone) { await x.undo(); x.gone = true; } } catch (e) { fail(e); } reply = ""; batch = 0; ctx = await logContext(app); paintBox(); paintFeed(); };
  function paintFeed() {
    const last = logged.slice(0, batch);
    feed.replaceChildren(...[
      reply ? h("div", { class: "aich-reply" }, icon("sparkles"), h("span", { text: reply }), last.filter((x) => x.undo && !x.gone).length > 1 ? h("button", { class: "link-btn", onclick: () => takeBack(last) }, "Undo all") : null) : null,
      ...logged.slice(0, Math.max(6, batch)).map((x) => {
        const t = actText(x.act);
        return h("div", { class: "aich-log" + (x.gone ? " is-gone" : "") + (x.error ? " is-error" : "") },
          h("button", { class: "aich-log-open", title: "Show it", onclick: () => x.open() }, icon(t.icon), h("b", { text: t.label }), h("span", { text: x.error || (x.gone ? "Taken back" : t.sub) })),
          x.undo && !x.gone ? h("button", { class: "btn btn-sm", onclick: () => takeBack([x]) }, icon("undo"), "Undo") : null);
      })].filter(Boolean));
  }
  input.addEventListener("input", () => { limit = firstPage(); paintBox(); paint(); });
  input.addEventListener("keydown", (e) => {
    if (e.key === "Enter" && !e.shiftKey && !e.isComposing) { e.preventDefault(); if (e.ctrlKey || e.metaKey) ask(); else submit(); }
    else if (e.key === "ArrowDown" && input.selectionEnd === input.value.length) { const r = list.querySelector(".aich-open"); if (r) { e.preventDefault(); r.focus(); } }
    else if (e.key === "Escape" && input.value) { e.preventDefault(); e.stopPropagation(); input.value = ""; paintBox(); paint(); }
  });
  list.addEventListener("keydown", (e) => {
    if (e.key !== "ArrowDown" && e.key !== "ArrowUp") return;
    const all = [...list.querySelectorAll(".aich-open")];
    const i = all.indexOf(e.target.closest(".aich-row")?.querySelector(".aich-open"));
    if (i < 0) return;
    e.preventDefault();
    (all[i + (e.key === "ArrowDown" ? 1 : -1)] || input).focus();
  });

  /* ── what there is ── */
  const inSettings = () => [...(S.aiThreads || []).map((t) => ({ t, kind: "open" })), ...(S.aiThreadsClosed || []).map((t) => ({ t, kind: "closed" }))]
    .filter(({ t }) => said(t)).map((x) => ({ ...x, id: x.t.id, size: sizeOf(x.t), at: x.t.at || x.t.closedAt }));
  const inFiles = () => files.map((t) => ({ t, id: t.id, kind: t.deletedAt ? "trash" : "archived", size: t.size || 0, at: t.deletedAt || t.at }));
  // the AI box's answers; the same shape, its text as one message
  function inNotes() {
    const d = chatsDir(app) + "/";
    const out = [];
    for (const n of app.vault.notes.values()) if (n.path.startsWith(d)) {
      const text = String(n.content || "");
      out.push({ t: { title: nameOf(n.path), msgs: [{ role: "assistant", content: text.replace(/^---\n[\s\S]*?\n---\n/, "") }] }, id: "note:" + n.path, path: n.path, kind: "note", size: enc.encode(text).length, at: n.mtime });
    }
    return out;
  }
  const groups = () => S.aiThreadGroups || [];
  const beside = () => S.aiLayout !== "tabs"; // the panel lists the chats as well: the Home shows the newest few
  const firstPage = () => (beside() && show === "chats" && !input.value.trim() ? FIRST : PAGE);
  const inProject = (r) => { const p = beside() ? project() : "*"; return p === "*" || (r.kind !== "note" && (groups().some((g) => g.id === r.t.group) ? r.t.group : "") === p); };
  const projectOf = (t) => groups().find((g) => g.id === t.group) || t.groupInfo || null;

  async function load() {
    try {
      const r = await app.host.chatsList();
      dir = r.dir;
      // a chat that is in use again (an undo, a restored backup) is not a kept one too
      const used = new Set(inSettings().map((x) => x.id));
      files = r.chats.filter((c) => !used.has(c.id));
      // ponytail: the trash's time is checked when this list opens, not on a timer
      const late = overdue(files, days());
      for (const c of late) await app.host.chatRemove(c.id);
      if (late.length) files = files.filter((c) => !late.includes(c));
    } catch (e) { fail(e); }
    paint();
  }

  /* ── what can be done ── */
  // an open chat is closed first: its tab goes, and the chat beside it is shown there
  function settle(rows) {
    for (const r of rows) if (r.kind === "open") tabs.close(r.id);
    const now = new Map([...(S.aiThreadsClosed || []), ...files].map((t) => [t.id, t]));
    return rows.map((r) => now.get(r.id)).filter(Boolean);
  }
  async function run(fn) { try { await fn(); } catch (e) { fail(e); } picked.clear(); await load(); }
  const archive = (rows) => run(async () => {
    const chats = settle(rows.filter((r) => r.kind !== "note"));
    await putAway(app, chats, { archivedAt: Date.now() });
    if (chats.length) app.toast(chats.length === 1 ? "Chat archived" : `${chats.length} chats archived`, { ms: 6000, action: { label: "Undo", run: () => restore(chats) } });
  });
  const trash = (rows) => run(async () => {
    const notes = rows.filter((r) => r.kind === "note");
    if (notes.length) await app.trashItems(notes.map((r) => [r.path, "note"]));
    const chats = settle(rows.filter((r) => r.kind !== "note"));
    await putAway(app, chats, { deletedAt: Date.now() });
    if (chats.length) app.toast(chats.length === 1 ? "Chat moved to the trash" : `${chats.length} chats moved to the trash`, { ms: 6000, action: { label: "Undo", run: () => restore(chats) } });
  });
  /** Back among the closed chats, with its project if that is gone. */
  async function bringBack(ids) {
    const back = (await app.host.chatsList()).chats.filter((c) => ids.has(c.id));
    const gone = back.map((c) => c.groupInfo).filter((g, i, a) => g && !groups().some((x) => x.id === g.id) && a.findIndex((x) => x && x.id === g.id) === i);
    if (gone.length) app.setSetting("aiThreadGroups", [...groups(), ...gone]);
    app.setSetting("aiThreadsClosed", [...back.map((c) => ({ ...fromFile(c), closedAt: c.closedAt || Date.now() })), ...(S.aiThreadsClosed || []).filter((t) => !ids.has(t.id))]);
    // the settings have it (written now, not at the next pause), only then the file goes
    const { youtubeLibrary, ...rest } = S; // the online library goes along only when it changed (main.js)
    void youtubeLibrary;
    await app.host.saveSettings(rest);
    for (const c of back) await app.host.chatRemove(c.id);
    return back.length;
  }
  const restore = (rows) => run(async () => { const k = await bringBack(new Set(rows.map((r) => r.id))); if (k) app.toast(k === 1 ? "Chat restored" : `${k} chats restored`); });
  async function forGood(rows) {
    if (!(await confirmDialog(rows.length === 1 ? "Delete this chat for good?" : `Delete ${rows.length} chats for good?`, "This cannot be undone.", { ok: "Delete for good", safe: true }))) return;
    run(async () => { for (const r of rows) await app.host.chatRemove(r.id); });
  }
  async function open(r) {
    if (r.kind === "note") return app.openNote(r.path, { newTab: true });
    if (r.kind === "trash") return;
    if (r.kind === "archived") { try { await bringBack(new Set([r.id])); } catch (e) { return fail(e); } }
    toChat();
    tabs.openChat(r.id);
  }
  async function rename(r) {
    const v = await askDialog("Rename the chat", [{ key: "name", label: "Name", value: r.t.title || "" }], { ok: "Rename" });
    if (!v || !v.name) return;
    const o = { title: v.name, named: true };
    if (r.kind === "archived") return run(() => app.host.chatWrite({ ...r.t, ...o }));
    const k = r.kind === "open" ? "aiThreads" : "aiThreadsClosed";
    app.setSetting(k, S[k].map((t) => (t.id === r.id ? { ...t, ...o } : t)));
    paint();
  }
  const moveTo = (rows, g) => run(async () => {
    if (g && !groups().some((x) => x.id === g.id)) app.setSetting("aiThreadGroups", [...groups(), g]);
    for (const r of rows) {
      if (r.kind === "open" || r.kind === "closed") tabs.moveTo(r.id, g ? g.id : null);
      else if (r.kind === "archived") await app.host.chatWrite({ ...r.t, group: g ? g.id : undefined, groupInfo: g ? { id: g.id, name: g.name, color: g.color, project: g.project, notes: g.notes } : undefined });
    }
  });
  const projectMenu = (rows) => [
    ...groups().map((g) => ({ label: g.name || "Unnamed group", checked: rows.length === 1 && rows[0].t.group === g.id, run: () => moveTo(rows, g) })),
    groups().length ? "sep" : null,
    { label: "New project…", icon: "plus", run: async () => { const v = await askDialog("New project", [{ key: "name", label: "Name", value: "" }], { ok: "Create" }); if (v && v.name) moveTo(rows, makeGroup(groups(), { name: v.name })); } },
    rows.some((r) => r.t.group) ? { label: "No project", icon: "x", run: () => moveTo(rows, null) } : null,
  ].filter(Boolean);
  // always private to AI: what a chat was told may come from a private note
  async function asNote(r) {
    const body = r.t.msgs.filter((m) => m.role !== "tool" && textOf(m.content)).map((m) => (m.role === "user" ? `**You:** ${textOf(m.content)}` : textOf(m.content))).join("\n\n---\n\n");
    const title = (r.t.title || "Conversation").replace(/[\\/:*?"<>|#^[\]]+/g, " ").trim() || "Conversation";
    try { const p = await app.vault.create(chatsDir(app), title, `---\nai: private\n---\n# ${title}\n\n${body}\n`); app.openNote(p, { newTab: true }); } catch (e) { fail(e); }
  }
  const reveal = (kind) => Promise.resolve(kind === "note" ? app.host.reveal(chatsDir(app)) : kind === "open" || kind === "closed" ? app.host.revealSettings() : app.host.chatsReveal()).catch(fail);
  function rowMenu(r, x, y) {
    const one = [r];
    menu(x, y, (r.kind === "note" ? [
      { label: "Open", icon: "fileText", run: () => open(r) },
      { label: "Show in Explorer", icon: "reveal", run: () => app.reveal(r.path) },
      "sep", { label: "Move to trash", icon: "trash", danger: true, run: () => trash(one) },
    ] : r.kind === "trash" ? [
      { label: "Restore", icon: "undo", run: () => restore(one) },
      "sep", { label: "Delete for good…", icon: "trash", danger: true, run: () => forGood(one) },
    ] : [
      { label: "Open", icon: "chat", run: () => open(r) },
      { label: "Rename…", icon: "edit", run: () => rename(r) },
      { label: "Move to a project", icon: "layers", sub: projectMenu(one) },
      { label: "Save as a note", icon: "filePlus", run: () => asNote(r) },
      document.documentElement.classList.contains("is-phone") ? null : { label: "Show where it is kept", icon: "reveal", run: () => reveal(r.kind) },
      "sep",
      r.kind === "archived" ? { label: "Restore", icon: "undo", run: () => restore(one) } : { label: "Archive", icon: "archive", run: () => archive(one) },
      { label: "Move to trash", icon: "trash", danger: true, run: () => trash(one) },
    ]).filter(Boolean));
  }

  /* ── drawing ── */
  const KIND = { open: "In a tab", closed: "", note: "Note", archived: "Archived", trash: "" };
  function rowEl(r, hit) {
    const last = [...r.t.msgs].reverse().find((m) => m.role === "assistant" && textOf(m.content));
    const g = projectOf(r.t);
    const on = picked.has(r.id);
    const title = r.t.title || "New chat";
    const sub = hit || (last ? textOf(last.content).slice(0, 400).replace(/[#*_`>]+/g, "").replace(/\s+/g, " ").trim().slice(0, 160) : "");
    return h("div", { class: "aich-row" + (on ? " is-picked" : ""), dataset: { id: r.id }, oncontextmenu: (e) => { e.preventDefault(); rowMenu(r, e.clientX, e.clientY); } },
      h("button", { class: "aich-pick", role: "checkbox", "aria-checked": String(on), title: "Select", "aria-label": `Select ${title}`, onclick: () => { if (on) picked.delete(r.id); else picked.add(r.id); paint(); list.querySelector(`[data-id="${CSS.escape(r.id)}"] .aich-pick`)?.focus(); } }, icon(on ? "check" : r.kind === "note" ? "fileText" : "chat")),
      h(r.kind === "trash" ? "div" : "button", { class: "aich-open", tabIndex: 0, onclick: r.kind === "trash" ? null : () => open(r) },
        h("span", { class: "aich-title" }, h("b", { text: title }), g ? h("span", { class: "aich-proj", style: `--gc:${colorVar(g.color)}` }, h("i"), h("span", { text: g.name || "Unnamed group" })) : null, KIND[r.kind] ? h("span", { class: "aich-kind", text: KIND[r.kind] }) : null),
        h("span", { class: "aich-sub", text: sub })),
      h("span", { class: "aich-meta" }, h("span", { text: r.kind === "trash" ? timeLeft(r.at, days()) : agoText(r.at) }), h("span", { text: fmtBytes(r.size) })),
      r.kind === "trash" ? h("button", { class: "btn btn-sm", onclick: () => restore([r]) }, "Restore") : null,
      h("button", { class: "icon-btn", title: "More", "aria-label": `More for ${title}`, onclick: (e) => { const b = e.currentTarget.getBoundingClientRect(); rowMenu(r, b.right, b.bottom + 4); } }, icon("more")));
  }
  function paint() {
    if (!pane.isConnected || pane.hidden) return;
    const live = [...inSettings(), ...inNotes()], kept = inFiles();
    const by = { chats: live, archived: kept.filter((r) => r.kind === "archived"), trash: kept.filter((r) => r.kind === "trash") };
    for (const k in by) by[k] = by[k].filter(inProject);
    const q = mode || found().length ? "" : input.value.trim(); // a line to write down looks for nothing
    // a search looks through the archive too, whichever list is open
    const from = q && show !== "trash" ? [...by.chats, ...by.archived] : by[show];
    const rows = from.map((r) => [r, chatHit(r.t, q)]).filter(([, hit]) => hit !== null).sort((a, b) => (b[0].at || 0) - (a[0].at || 0));
    const sel = rows.map(([r]) => r).filter((r) => picked.has(r.id));
    const act = (label, ic, fn, cls = "btn btn-sm") => h("button", { class: cls, onclick: fn }, icon(ic), label);
    head.replaceChildren(...(sel.length ? [
      h("b", { text: `${sel.length} selected · ${fmtBytes(sel.reduce((a, r) => a + r.size, 0))}` }), h("span", { class: "fit-fill" }),
      ...(show === "trash" ? [act("Restore", "undo", () => restore(sel)), act("Delete for good…", "trash", () => forGood(sel), "btn btn-sm btn-danger")] : [
        sel.some((r) => r.kind !== "note") ? act("Move to a project", "layers", (e) => { const b = e.currentTarget.getBoundingClientRect(); menu(b.left, b.bottom + 4, projectMenu(sel.filter((r) => r.kind !== "note"))); }) : null,
        sel.some((r) => r.kind === "open" || r.kind === "closed") ? act("Archive", "archive", () => archive(sel.filter((r) => r.kind === "open" || r.kind === "closed"))) : null,
        sel.some((r) => r.kind === "archived") ? act("Restore", "undo", () => restore(sel.filter((r) => r.kind === "archived"))) : null,
        act("Move to trash", "trash", () => trash(sel))]),
      h("button", { class: "icon-btn", title: "Clear selection", "aria-label": "Clear selection", onclick: () => { picked.clear(); paint(); } }, icon("x")),
    ] : [
      h("div", { class: "segmented is-small" }, ...[["chats", "Chats"], ["archived", "Archived"], ["trash", "Trash"]].map(([k, label]) => h("button", { class: "seg" + (k === show ? " is-active" : ""), "aria-pressed": String(k === show), onclick: () => { show = k; limit = firstPage(); picked.clear(); paint(); } }, label, by[k].length ? h("span", { class: "seg-count", text: String(by[k].length) }) : null))),
      h("span", { class: "fit-fill" }),
      show === "trash" && by.trash.length ? act("Empty trash", "trash", () => forGood(by.trash)) : null,
    ]).filter(Boolean));
    list.replaceChildren(...rows.slice(0, limit).map(([r, hit]) => rowEl(r, hit)),
      ...(rows.length > limit ? [h("button", { class: "btn aich-more", onclick: () => { limit += PAGE; paint(); } }, `Show more (${rows.length - limit})`)] : []),
      ...(rows.length ? [] : [h("div", { class: "aih-empty", text: q ? "No chat says that. Press Enter to ask it in a new one." : show === "trash" ? "Nothing in the trash." : show === "archived" ? "Nothing archived. An archived chat is out of the way, and a search still finds it." : "No chats yet. Write above to start one." })]));
    // where it all is, and how much
    const sum = (a) => a.reduce((x, r) => x + r.size, 0);
    const phone = document.documentElement.classList.contains("is-phone"); // no Explorer to show a folder in
    const place = (label, set, kind, title) => h(phone ? "div" : "button", { class: "aih-row", title, onclick: phone ? null : () => reveal(kind) }, icon(kind === "note" ? "folder" : kind === "open" ? "settings" : "archive"),
      h("span", { class: "aih-row-text", text: label }), h("span", { class: "aih-row-sub", text: `${set.length} · ${fmtBytes(sum(set))}` }));
    const notes = live.filter((r) => r.kind === "note");
    store.replaceChildren(...[h("summary", {}, icon("chevronDown"), h("span", { text: "Where your chats are kept" }), h("span", { class: "fit-fill" }), h("span", { class: "aih-row-sub", text: `${fmtBytes(sum([...live, ...kept]))} in all` })),
      place("Open and recently closed: the app's settings", live.filter((r) => r.kind !== "note"), "open", "Show in Explorer"),
      place("Archive and trash: the chats folder", kept, "archived", !dir ? "Show in Explorer" : dir),
      notes.length ? place("Answers kept as notes: your vault", notes, "note", chatsDir(app)) : null].filter(Boolean));
  }
  const later = debounce(paint, 200);
  app.bus.on("settings", (k) => { if (k === "aiThreads" || k === "aiThreadsClosed" || k === "aiThreadGroups") later(); });
  app.bus.on("fit", () => { logContext(app).then((c) => { ctx = c; paintCounts(); }); });
  app.bus.on("habits", () => { logContext(app).then((c) => { ctx = c; paintCounts(); }); });
  return {
    /** The box with this in it, to be sorted: from Home, a command. */
    tell(text) { mode = "log"; if (text) input.value = text; paintBox(); paint(); requestAnimationFrame(() => input.focus()); },
    /** The chats in the settings, as rows; and what the panel does with one of them. */
    rows: inSettings, menu: rowMenu, open, trash: (r) => trash([r]), repaint: () => { limit = firstPage(); paint(); },
    /** The Home on one of its lists: chats, archived or trash. */
    list(k) { show = k; limit = firstPage(); picked.clear(); paint(); },
    show() { tabs.save(); limit = firstPage(); paintBox(); paintFeed(); paint(); load(); logContext(app).then((c) => { ctx = c; paintBox(); }); tabs.ready.then((c) => { model = c.providers().length > 0; }); requestAnimationFrame(() => { if (!document.documentElement.classList.contains("is-phone")) input.focus(); }); },
  };
}
