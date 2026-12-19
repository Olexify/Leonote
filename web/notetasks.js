// Checkbox lines (`- [ ] …`) of the notes in folders the user picks, gathered in Tasks › From notes. Nothing is
// copied: the list is read from the notes, and a tick rewrites that one line where it stands.

import { h, basename, dirname, debounce } from "./util.js";
import { icon } from "./icons.js";
import { taskLines, tickLine } from "./mdparse.js";
import { notUtf8 } from "./vault.js";

const PAGE = 200; // rows drawn at once; the rest behind a button

/** Whether a note is in one of the picked folders ("" is the whole vault), subfolders included. */
export const inFolders = (path, folders) => folders.some((f) => !f || path.toLowerCase().startsWith(f.toLowerCase() + "/"));

/** The line as it reads: links by their words, no marks around. */
export const plainTask = (s) => s.replace(/!?\[\[(?:[^\]|]*\|)?([^\]]+)\]\]/g, "$1").replace(/\[([^\]]+)\]\([^)]*\)/g, "$1").replace(/(\*\*|__|==|~~|`)(.+?)\1/g, "$2").trim();

export function noteTasks(app, { pushUndo, onCount }) {
  const vault = app.vault;
  const folders = () => (Array.isArray(app.settings.taskFolders) ? app.settings.taskFolders : []);
  const notes = () => (folders().length ? [...vault.notes.values()].filter((n) => n.tasks && inFolders(n.path, folders())) : []);
  const ticked = new Set(); // ticked here just now: the line stays in sight, so a wrong tick is easy to take back
  let showDone = false, limit = PAGE, drawn = false;
  const bar = h("div", { class: "nt-bar" });
  const body = h("div", { class: "nt-list" });
  const el = h("div", { class: "note-tasks", hidden: true }, bar, body);
  const key = (path, raw) => path + "\n" + raw;

  async function add(anchor) {
    const { pickFolder } = await import("./newtab.js");
    const f = await pickFolder(app, anchor, { title: "Show checkboxes from" });
    if (f == null || folders().includes(f)) return;
    // the whole vault holds every folder; a folder holds its own
    app.setSetting("taskFolders", f ? [...folders().filter((x) => x && !inFolders(x + "/", [f])), f] : [""]);
    paint();
  }
  const drop = (f) => { app.setSetting("taskFolders", folders().filter((x) => x !== f)); paint(); };

  async function tick(path, t, done, quiet = false) {
    // words typed and not saved yet are in the text the tick is made on
    if (app.isDirty(path)) await app.flushAll();
    const n = vault.get(path);
    const why = notUtf8(n, path);
    if (why) return app.toast(why, { kind: "error" });
    const next = n && tickLine(n.content, t, done);
    if (!next) { app.toast("That line has changed in the note, so it was left alone", { kind: "error" }); return paint(); }
    const now = { ...t, raw: next.raw };
    ticked.delete(key(path, t.raw));
    if (done) ticked.add(key(path, now.raw));
    try { await vault.write(path, next.content, { expected: true }); }
    catch (e) { return app.toast(`Could not save “${basename(path)}”: ${e}`, { kind: "error" }); }
    if (!quiet) pushUndo(done ? `finished “${plainTask(t.text)}”` : `reopened “${plainTask(t.text)}”`, () => tick(path, now, !done, true));
  }

  function paint() {
    drawn = true;
    onCount();
    if (el.hidden) return;
    // a redraw while a box has the keyboard gives it back to the same line
    const at = document.activeElement && body.contains(document.activeElement) ? [...body.querySelectorAll("button")].indexOf(document.activeElement) : -1;
    const top = folders();
    const groups = notes().sort((a, b) => a.path.localeCompare(b.path))
      .map((n) => ({ n, all: taskLines(n.content) }))
      .map((g) => ({ ...g, rows: g.all.filter((t) => showDone || !t.done || ticked.has(key(g.n.path, t.raw))) }));
    const done = groups.reduce((a, g) => a + g.all.filter((t) => t.done).length, 0);
    bar.hidden = !top.length;
    bar.replaceChildren(
      ...top.map((f) => h("span", { class: "chip", title: f || app.vault.root }, icon(f ? "folder" : "home"), f ? basename(f) : "Whole vault",
        h("button", { class: "icon-btn", title: "Stop showing this folder", onclick: () => drop(f) }, icon("x")))),
      top.includes("") ? "" : h("button", { class: "chip-btn", onclick: (e) => add(e.currentTarget) }, "Add folder…"),
      done ? h("button", { class: "chip-btn nt-done" + (showDone ? " is-on" : ""), "aria-pressed": String(showDone), onclick: () => { showDone = !showDone; paint(); } }, showDone ? "Hide ticked" : `Show ticked (${done})`) : "");
    const total = groups.reduce((a, g) => a + g.rows.length, 0);
    let left = limit;
    const out = [];
    for (const g of groups) {
      if (left <= 0) break;
      const rows = g.rows.slice(0, left);
      left -= rows.length;
      if (!rows.length) continue;
      const path = g.n.path, dir = dirname(path);
      out.push(h("button", { class: "nt-note", title: "Open the note", onclick: () => app.openNote(path) }, icon("fileText"), h("b", { text: basename(path).replace(/\.md$/i, "") }), dir ? h("span", { text: dir }) : null));
      for (const t of rows) out.push(h("div", { class: "task" + (t.done ? " is-done" : "") },
        h("button", { class: "task-check", role: "checkbox", "aria-checked": String(t.done), "aria-label": plainTask(t.text), title: t.done ? "Untick it in the note" : "Tick it in the note", onclick: () => tick(path, t, !t.done) }, icon("check")),
        h("button", { class: "nt-text task-text", title: "Open the note at this line", onclick: () => app.openNote(path, { line: t.line }) }, plainTask(t.text) || "…")));
    }
    if (total > limit) out.push(h("button", { class: "btn nt-more", onclick: () => { limit += PAGE; paint(); } }, `Show more (${total - limit})`));
    if (!total) out.push(h("div", { class: "empty-state" }, icon("fileText"),
      h("h3", { text: top.length ? "No open checkboxes here" : "Checkboxes from your notes" }),
      h("p", { text: top.length ? "Lines like “- [ ] call Anna” in these folders show up here." : "Pick the folders, and every “- [ ] …” line in their notes is listed here. Ticking one ticks it in the note; nothing is copied." }),
      top.length ? null : h("button", { class: "btn btn-primary", onclick: (e) => add(e.currentTarget) }, icon("folderPlus"), "Choose a folder…")));
    body.replaceChildren(...out);
    if (at >= 0) { const b = [...body.querySelectorAll("button")]; if (b.length) b[Math.min(at, b.length - 1)].focus({ preventScroll: true }); }
  }
  const visible = () => !el.hidden && el.offsetParent !== null;
  const soon = debounce(() => (visible() ? paint() : onCount()), 150);
  const changed = () => { drawn = false; if (folders().length) soon(); };
  for (const ev of ["changed", "structure", "renamed", "removed"]) vault.bus.on(ev, changed);

  return {
    el,
    /** How many boxes are open in the picked folders, from the counts each note already carries. */
    count: () => notes().reduce((a, n) => a + n.tasks - n.done, 0),
    show(on) {
      const was = el.hidden;
      el.hidden = !on;
      if (!on) return void ticked.clear();
      if (was || !drawn) { if (was) limit = PAGE; paint(); }
    },
  };
}
