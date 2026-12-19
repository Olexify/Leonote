// The AI box (Ctrl+Shift+A, from anywhere): one field for anything you want done.
// On top, the same strip as on the chat card: your chats as tabs, and every project
// (or a temporary chat) a click away. Empty, it offers what fits where you are - the
// note or the text you picked, skills. As you type: ask (the answer shows right here), a task, a
// note, and the notes, chats and skills that match. "/" lists commands, "@" adds a
// note to what is sent, "+ " makes a task. With a Jev key, Jev reads what you typed
// and the likeliest goes on top as Best match.

import { h, debounce, basename } from "./util.js";
import { icon } from "./icons.js";
import { kbd, menu } from "./ui.js";
import { voiceButton } from "./voice.js";
import { rankNotes } from "./boardmodel.js";
import { parseQuickAdd } from "./taskstore.js";
import { readLog, logContext, logActs, actText, dayLine } from "./companion.js";
import { chatHit } from "./aitabs.js";
import { QUICK, myCommands, pickToken, activeProvider, whoOf } from "./aiview.js";
import { askInline, openInCard, cardChats, chatStrip, veilCard, placeNow, placeLook, placeMark, nextPlace } from "./aipop.js";

const ROUTES = {
  ask: "a question, or something to think through, write, explain or summarize",
  task: "something to do later - a to-do or a reminder",
  note: "a thought, idea or piece of information to keep",
  search: "looking for something already written in the notes",
};

/** Likeliest first, but a skill never allowed here stays under "Ask": Enter must not land on it. */
export const byLikeliest = (askP, held) => {
  const key = (x) => (held.has(x.id) ? Math.min(x.p || 0, askP) : x.p || 0);
  return (a, b) => key(b) - key(a);
};

/** What the box is being used for: "+ milk" a task, "/sum" a command, "... @trip" a note to add, else anything. */
export function boxMode(value, caret = value.length) {
  const task = /^\+\s+([\s\S]*)$/.exec(value);
  if (task) return { kind: "task", q: task[1].trim() };
  const t = pickToken(value.slice(0, caret));
  if (t) return { kind: t.kind === "/" ? "command" : "add", q: t.q, from: t.from };
  return { kind: value.trim() ? "any" : "empty", q: value.trim() };
}

const nameOf = (p) => basename(p).replace(/\.md$/i, "");
const folderOf = (p) => (p.includes("/") ? p.slice(0, p.lastIndexOf("/")) : "");
let kept = ""; // typed and closed with Esc: there again the next time

export function openQuick(app) {
  const up = document.querySelector(".aq-pop .aq-in");
  if (up) { up.focus(); return; }
  const S = app.settings;
  const before = document.activeElement;
  const veil = veilCard(); // a chat card on screen makes room, and is back when this closes

  // where you are, read before the box takes the keys: the note on screen and what is picked in it.
  // A private note is offered, never added by itself.
  const here = app.currentPath ? app.currentPath() : null;
  const note = here && app.vault.notes.has(here) ? here : null;
  const range = note && app.editor && app.editor.path === note ? app.editor.range() : null;
  const sel = range && range.text && range.text.trim() ? range : null;
  const isPrivate = (p) => !!(app.proposals && app.proposals.noteAccess(p) === "private");
  let useNote = S.aiQuickNote !== false && !!note && !isPrivate(note);
  let extra = []; // notes added with @
  const about = () => [...(useNote && !sel ? [note] : []), ...extra].filter((p) => app.vault.notes.has(p));
  const hasContext = () => (useNote && !!sel) || about().length > 0;

  const input = h("textarea", { class: "aq-in", rows: 1, placeholder: "Ask, do, find…", spellcheck: "false", role: "combobox", "aria-expanded": "true", "aria-controls": "aq-list", "aria-label": "Ask, do, find…" });
  const list = h("div", { class: "aq-list", id: "aq-list", role: "listbox", "aria-label": "What to do" });
  const chips = h("div", { class: "aq-chips" });
  const badge = h("span", { class: "aq-jev", hidden: true });
  const mic = voiceButton({ title: "Say it", onText: (said) => { input.value = said; typed(); input.focus(); } });
  let items = [];
  let at = -1;
  let ranked = null; // what Jev said for the text now: { text, order: Map(id -> p), held }

  /* ── what can be done ── */
  const openSetup = () => { app.setSetting("aiHomeTab", "setup"); app.openView("assistant"); };
  // the answer takes the box's place, with follow-ups under it
  let place = { left: 0, top: 0 };
  const askHere = (prompt) => askInline(app, {
    prompt, wide: true, place: placeNow(app), x: place.left, y: place.top - 12, about: about(), path: useNote ? note : null,
    ...(sel && useNote ? { selection: sel.text, from: sel.from, to: sel.to } : {}),
  });
  // there a private note goes along only when added by name, so one switched on here is added
  const askThere = (prompt) => app.askAssistant({ prompt, selection: sel && useNote ? sel.text : "", note: useNote, notes: useNote && note && !sel && isPrivate(note) ? [note, ...extra] : extra });
  const skillRun = async (s, t) => {
    if (!(await app.skills.confirmOnce(s))) return;
    if (!s.inputs.length) return app.skills.run(s, { text: t }, { trigger: "asked" });
    if (s.inputs.length === 1) return app.skills.run(s, { [s.inputs[0]]: t, text: t }, { trigger: "asked" });
    return app.skills.runAsking(s);
  };
  const skills = () => (app.skills ? app.skills.all().filter((s) => !s.errors.length) : []);
  const commands = () => [...QUICK.map(([label, prompt]) => ({ label, prompt })), ...myCommands(app)];
  const chats = () => cardChats(app);
  // opened right here, in the card; from there the Assistant tab is one click away
  const chatRow = (t, sub) => ({ id: "chat:" + t.id, icon: "chat", label: t.title, sub, place: t.place, run: () => openInCard(app, t.id, { x: place.left, y: place.top - 12 }) });
  const skillRow = (s, run) => ({ id: "skill:" + s.path, icon: "bolt", label: s.name, sub: s.description || "", run });
  const commandRow = (c) => ({ id: "cmd:" + c.label, icon: "sparkles", label: c.label, sub: c.prompt, run: () => askHere(c.prompt) });
  function taskRow(text) {
    const p = parseQuickAdd(text, new Date(), (s) => app.areas.find(s));
    const day = p.due_date && new Date(p.due_date + "T00:00").toLocaleDateString(undefined, { weekday: "short", day: "numeric", month: "short" });
    return { id: "task", icon: "checkSquare", label: "Add a task", sub: p.text === text ? "" : p.text, off: !p.text,
      tags: [day, p.priority && { high: "High", medium: "Medium", low: "Low" }[p.priority], p.area].filter(Boolean),
      run: () => {
        const id = app.tasks.create(p.text, { priority: p.priority || "none", due_date: p.due_date, start_date: p.start_date, ...(p.focus_id ? { focus_id: p.focus_id } : {}) });
        app.toast("Task added", { ms: 4000, action: { label: "Undo", run: () => app.tasks.trash(id) } });
      } };
  }
  // "did 3x10 push-ups": the companion's reading (companion.js), offered first when it is sure
  let ctx = null;
  logContext(app).then((c) => { ctx = c; if (input.value) paint(); });
  function logRow(text) {
    const acts = ctx ? readLog(text, ctx) : [];
    return { id: "log", icon: "check", label: "Write it down", off: !acts.length, tags: acts.map((x) => { const t = actText(x); return [t.label, t.sub].filter(Boolean).join(" · "); }),
      run: async () => {
        const done = await logActs(app, acts), bad = done.find((x) => x.error);
        app.toast(bad ? bad.error : ["Written down.", await dayLine(app, acts)].filter(Boolean).join(" "), { ms: 8000, action: { label: "Undo", run: async () => { for (const x of done) if (x.undo) await x.undo(); } } });
      } };
  }
  const askRow = (t) => (activeProvider(app)
    ? { id: "ask", icon: "sparkles", label: "Ask", sub: "The answer shows right here", run: () => askHere(t) }
    : { id: "ask", icon: "sparkles", label: "Set up a provider", sub: "To ask questions here", keep: true, run: openSetup });

  /** The sections under the box: [[heading, rows]]. */
  function sections() {
    const raw = input.value;
    const m = boxMode(raw, input.selectionStart);
    const ai = !!activeProvider(app);
    const has = (s) => s.toLowerCase().includes(m.q.toLowerCase());
    if (m.kind === "task") return [["", [taskRow(m.q)].filter((x) => !x.off)]];
    if (m.kind === "command") return [
      ["Commands", ai && hasContext() ? commands().filter((c) => has(c.label)).map(commandRow) : []],
      ["Skills", skills().filter((s) => has(s.name)).map((s) => skillRow(s, () => app.skills.runAsking(s)))],
    ];
    if (m.kind === "add") {
      const taken = new Set([...extra, ...(useNote && !sel ? [note] : [])]);
      const found = m.q ? rankNotes(app.vault.notes.values(), m.q, { limit: 8, exclude: taken }).map((n) => n.path)
        : (app.recentPaths ? app.recentPaths() : []).filter((p) => app.vault.notes.has(p) && !taken.has(p)).slice(0, 8);
      return [["Add a note to the question", found.map((p) => ({ id: "add:" + p, icon: isPrivate(p) ? "lock" : "fileText", label: nameOf(p), sub: folderOf(p), stay: () => {
        const end = input.selectionStart;
        extra = [...extra, p];
        input.value = raw.slice(0, m.from) + raw.slice(end);
        input.selectionStart = input.selectionEnd = m.from;
      } }))]];
    }
    if (m.kind === "empty") {
      const n = app.proposals ? app.proposals.count() : 0;
      return [
        ["", n ? [{ id: "review", icon: "edit", label: `${n} edit${n === 1 ? "" : "s"} waiting for you`, tags: ["Review"], run: () => app.proposals.review() }] : []],
        ["", ai ? [] : [askRow("")]],
        [sel && useNote ? "With the text you picked" : "With this note", ai && hasContext() ? commands().map((c) => ({ ...commandRow(c), chip: true })) : []],
        ["Skills", skills().slice(0, 4).map((s) => skillRow(s, () => app.skills.runAsking(s)))],
      ];
    }
    const t = m.q;
    const words = t.toLowerCase().split(/\s+/).filter((w) => w.length > 2);
    const hit = (s) => words.some((w) => (s.name + " " + s.description).toLowerCase().includes(w));
    const out = [
      ["", [logRow(t)].filter((x) => !x.off)],
      ["", [askRow(t), ...(ai ? [{ id: "chat", icon: "chat", label: "Ask in the Assistant", keys: "Ctrl Enter", run: () => askThere(t) }] : [])]],
      ["Add", [
        taskRow(t),
        { id: "note", icon: "filePlus", label: "New note", run: () => app.newNote({ name: t.slice(0, 80).replace(/[\\/:*?"<>|\n]+/g, " ").trim(), newTab: true }) },
        { id: "daily", icon: "today", label: "Add to today's note", run: () => { app.appendToDaily(t); app.toast("Added to today's note", { action: { label: "Open", run: () => app.openDaily() } }); } },
      ].filter((x) => !x.off)],
      ["Notes", [
        ...(t.length > 1 ? rankNotes(app.vault.notes.values(), t, { limit: 4 }) : []).map((n) => ({ id: "open:" + n.path, icon: "fileText", label: n.title, sub: folderOf(n.path), run: () => app.openNote(n.path, { newTab: true }) })),
        { id: "search", icon: "search", label: "Search the notes", run: () => app.openSearch({ query: t }) },
      ]],
      ["Chats", t.length > 1 ? chats().map((c) => [c, chatHit(c, t)]).filter(([, s]) => s != null).slice(0, 3).map(([c, s]) => chatRow(c, s)) : []],
      ["Skills", skills().map((s) => ({ ...skillRow(s, () => skillRun(s, t)), hidden: !hit(s) }))],
    ];
    // Jev's reading: the likeliest on top, the rest where it was - a skill it picks shows even when no word matched
    let top = null;
    if (ranked && ranked.text === t) {
      const all = out.flatMap(([, rows]) => rows);
      for (const it of all) { it.p = ranked.order.get(it.id) || 0; if (it.p >= 0.3) it.hidden = false; }
      top = all.filter((x) => x.p).sort(byLikeliest(ranked.order.get("ask") || 0, ranked.held))[0] || null;
    }
    return [["Best match", top ? [top] : []], ...out.map(([name, rows]) => [name, rows.filter((x) => x !== top && !x.hidden)])];
  }

  /* ── drawing ── */
  function mark(scroll) {
    items.forEach((it, i) => { it.el.classList.toggle("is-on", i === at); it.el.setAttribute("aria-selected", String(i === at)); });
    if (!items[at]) return input.removeAttribute("aria-activedescendant");
    input.setAttribute("aria-activedescendant", items[at].el.id);
    if (scroll) items[at].el.scrollIntoView({ block: "nearest" });
  }
  function paint() {
    const secs = sections().filter(([, rows]) => rows.length);
    const kind = boxMode(input.value, input.selectionStart).kind;
    items = secs.flatMap(([, rows]) => rows);
    // an empty box: nothing is picked, so a stray Enter sends nothing
    at = kind === "empty" ? -1 : 0;
    items.forEach((it, i) => {
      it.el = h("button", { class: it.chip ? "chip-btn aq-chip" : "aq-item", id: "aq-" + i, role: "option", tabindex: "-1",
        onmousedown: (e) => e.preventDefault(), onmousemove: () => { if (at !== i) { at = i; mark(); } }, onclick: () => go(i) },
        ...(it.chip ? [it.label] : [icon(it.icon), h("span", { class: "aq-label", text: it.label }), h("span", { class: "aq-sub", text: it.sub || "" }),
          ...(it.tags || []).map((x) => h("span", { class: "aq-tag", text: x })),
          it.place ? h("span", { class: "aq-place" }, placeMark(placeLook(app, it.place)), h("span", { text: placeLook(app, it.place).label })) : null,
          i === 0 && it.p ? h("span", { class: "aq-p", text: Math.round(it.p * 100) + "%" }) : null,
          it.keys ? kbd(it.keys) : h("span", { class: "aq-enter" }, kbd("Enter"))]));
      if (it.chip) it.el.title = it.sub;
    });
    list.replaceChildren(...secs.map(([name, rows]) => h("div", { class: "aq-sec", role: "group", "aria-label": name || "What to do" },
      name ? h("div", { class: "aq-head", text: name }) : null,
      ...(rows[0].chip ? [h("div", { class: "aq-cmds" }, ...rows.map((x) => x.el))] : rows.map((x) => x.el)))));
    if (!items.length) list.replaceChildren(h("div", { class: "aq-none", text: kind === "task" ? "What needs doing?   !h  @tomorrow  ^fri" : kind === "empty" ? "Type a question, a task, or a few words to find" : "Nothing found" }));
    list.scrollTop = 0;
    mark();
    paintChips();
  }
  function paintChips() {
    const p = activeProvider(app);
    const chip = (ic, label, on, flip) => h("button", { class: "ai-chip" + (on ? " is-on" : ""), title: on ? "Goes along with the question - click to leave it out" : "Not sent - click to send it along", "aria-pressed": String(on), onclick: () => { flip(); paint(); input.focus(); } }, icon(ic), h("span", { text: label }), on ? icon("x") : null);
    chips.replaceChildren(...[
      note ? chip(isPrivate(note) ? "lock" : "fileText", sel ? "Selection" : nameOf(note), useNote, () => { useNote = !useNote; }) : null,
      ...extra.map((x) => chip(isPrivate(x) ? "lock" : "fileText", nameOf(x), true, () => { extra = extra.filter((q) => q !== x); })),
      h("span", { class: "fit-fill" }), badge,
      p ? h("button", { class: "ai-tool ai-prov", title: "Provider and model", onclick: (e) => provMenu(e.currentTarget) }, h("span", { text: whoOf(p) }), icon("chevronDown")) : null,
    ].filter(Boolean));
  }
  // where a chat asked from here is kept: remembered for the next one
  const setPlace = (to) => { app.setSetting("aiQuickTo", to); strip.paint(); input.focus(); };
  const openChat = (id) => { place = { left: pop.offsetLeft, top: pop.offsetTop }; close(true); openInCard(app, id, { x: place.left, y: place.top - 12 }); };
  const newest = (q) => chats().find((c) => c.place === q);
  const strip = chatStrip(app, { now: () => ({ place: placeNow(app), id: null }), onChat: openChat, onNew: () => input.focus(),
    // a chat beside a note begins at its text, not here: the newest one opens
    onPlace: (q) => (q === "note" ? openChat(newest(q).id) : setPlace(q)) });
  const flip = (key, label) => ({ label, checked: S[key] !== false, keep: true, run: () => app.setSetting(key, S[key] === false) });
  function settingsMenu(b) {
    menu(0, 0, [
      { header: "AI box" },
      { ...flip("aiQuickNote", "Send the open note along"), run: () => { app.setSetting("aiQuickNote", S.aiQuickNote === false); useNote = S.aiQuickNote !== false && !!note && !isPrivate(note); paint(); } },
      flip("aiTools", "Can look through the vault"),
      flip("aiKeepChats", "Chats beside a note are kept as notes"),
      "sep",
      { label: "Providers and keys", icon: "settings", run: () => { close(true); openSetup(); } },
    ], { anchor: b });
  }
  function provMenu(b) {
    const all = (S.aiProviders || []).filter((p) => p.kind === "cli" || p.model);
    const now = activeProvider(app), r = b.getBoundingClientRect();
    menu(r.left, r.bottom + 4, [...all.map((p) => ({ label: whoOf(p), checked: p === now, run: () => { app.setSetting("aiProvider", p.id); paint(); input.focus(); } })), { label: "Providers and keys", icon: "settings", run: () => { close(true); openSetup(); } }]);
  }
  // a hint pressed: its sign typed for you
  function token(t) {
    if (t === "@") {
      const i = input.selectionStart, v = input.value;
      const put = i && !/\s/.test(v[i - 1]) ? " @" : "@";
      input.value = v.slice(0, i) + put + v.slice(i);
      input.selectionStart = input.selectionEnd = i + put.length;
    } else input.value = t + input.value.replace(/^(\/|\+\s+)/, "");
    input.focus();
    typed();
  }

  function go(i) {
    const it = items[i];
    if (!it) return;
    if (it.stay) { it.stay(); typed(); input.focus(); return; }
    if (it.p && app.jev) app.jev.log(`read “${input.value.trim().slice(0, 60)}” as ${it.label.toLowerCase()} (${Math.round(it.p * 100)}%)`);
    place = { left: pop.offsetLeft, top: pop.offsetTop };
    close(!!it.keep);
    it.run();
  }
  // Jev reads the text while you pause typing: one quick question, the routes and every skill as answers
  const rank = debounce(async () => {
    const t = input.value.trim();
    if (!back.isConnected || !app.jev || !app.jev.ready() || t.split(/\s+/).length < 2 || boxMode(input.value, input.selectionStart).kind !== "any") return;
    const crit = { ...ROUTES };
    skills().slice(0, 40).forEach((s) => { crit["skill:" + s.path] = s.description ? { what: s.name, does: s.description } : s.name; });
    try {
      const res = await app.host.jevAsk({ state: t, questions: { route: { type: "choice", instructions: "What does the person want done with what they typed?", criteria: crit } } });
      const held = new Set();
      for (const s of skills()) if (!(await app.skills.allowed(s))) held.add("skill:" + s.path);
      // typed on, closed, or already moving through the list: the rows stay where they are
      if (!back.isConnected || input.value.trim() !== t || at > 0) return;
      ranked = { text: t, order: new Map(Object.entries(res.answers.route.probabilities || {})), held };
      badge.hidden = false;
      badge.textContent = `Jev · ${res.latency_ms ?? "?"} ms`;
      paint();
    } catch { /* no Jev now: the list stays as typed */ }
  }, 350);
  const grow = () => { input.style.height = "auto"; input.style.height = Math.min(140, input.scrollHeight) + "px"; };
  function typed() { ranked = null; badge.hidden = true; grow(); paint(); rank(); }

  input.addEventListener("input", typed);
  input.addEventListener("keydown", (e) => {
    if (e.isComposing) return;
    if (e.altKey && !e.ctrlKey && (e.key === "ArrowLeft" || e.key === "ArrowRight")) { e.preventDefault(); e.stopPropagation(); setPlace(nextPlace(app, placeNow(app), e.key === "ArrowLeft" ? -1 : 1)); return; }
    if (e.altKey && !e.ctrlKey && (e.key === "ArrowDown" || e.key === "ArrowUp")) { e.preventDefault(); e.stopPropagation(); const c = e.key === "ArrowDown" && newest(placeNow(app)); if (c) openChat(c.id); return; }
    const step = (d) => { e.preventDefault(); if (items.length) { at = at < 0 ? (d > 0 ? 0 : items.length - 1) : (at + d + items.length) % items.length; mark(true); } };
    const many = input.value.includes("\n"); // several lines: the arrows move in the text
    if (e.key === "ArrowDown" && !many) step(1);
    else if (e.key === "ArrowUp" && !many) step(-1);
    else if ((e.key === "ArrowRight" || e.key === "ArrowLeft") && !input.value && items[at] && items[at].chip) step(e.key === "ArrowRight" ? 1 : -1);
    else if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); go(e.ctrlKey || e.metaKey ? items.findIndex((x) => x.id === "chat") : at); }
  });

  /* ── the frame ── */
  const hint = (key, label, t) => h("button", { class: "aq-hint", onclick: () => token(t) }, h("kbd", { text: key }), h("span", { text: label }));
  const gear = h("button", { class: "icon-btn", title: "Settings of this box", "aria-label": "Settings of this box", onclick: () => settingsMenu(gear) }, icon("settings"));
  const pop = h("div", { class: "aq-pop", role: "dialog", "aria-modal": "true", "aria-label": "Ask, do, find…" },
    h("div", { class: "aip-head" }, icon("sparkles"), strip.tabs, strip.all), strip.rail,
    h("div", { class: "aq-field" }, h("div", { class: "aq-line" }, input, mic), chips),
    list,
    h("div", { class: "aq-foot" }, hint("/", "Commands", "/"), hint("@", "Add a note", "@"), hint("+", "Task", "+ "), h("span", { class: "fit-fill" }),
      h("button", { class: "aq-hint", onclick: () => { close(true); app.openView("assistant"); } }, h("span", { text: "Open the Assistant" }), kbd("Alt 0")),
      gear));
  const back = h("div", { class: "aq-pop-back" }, pop);
  if (veil) { const top = Math.min(veil.top, innerHeight * 0.3); Object.assign(pop.style, { position: "absolute", left: veil.left + "px", top: top + "px", maxHeight: innerHeight - top - 8 + "px", animation: "none" }); }
  function close(keepText) {
    kept = keepText ? input.value : "";
    back.remove();
    document.removeEventListener("keydown", onKey, true);
    if (veil) veil.lift();
    // the caret goes back where it was
    if (before && before.isConnected && before !== document.body) before.focus({ preventScroll: true });
  }
  const onKey = (e) => {
    if (document.querySelector(".menu, .dlg-back")) return; // a menu or a question over the box has the keys first
    if (e.key === "Escape") { e.preventDefault(); e.stopPropagation(); close(true); }
    else if (e.key === "Tab") {
      const all = [...pop.querySelectorAll("textarea, button:not([tabindex='-1'])")];
      const i = all.indexOf(document.activeElement);
      if (i < 0 || i === (e.shiftKey ? 0 : all.length - 1)) { e.preventDefault(); all[e.shiftKey ? all.length - 1 : 0].focus(); }
    }
  };
  back.addEventListener("mousedown", (e) => { if (e.target === back) { e.preventDefault(); close(true); } });
  document.addEventListener("keydown", onKey, true);
  document.getElementById("overlay-root").append(back);
  input.value = kept;
  grow();
  paint();
  strip.paint();
  if (kept) rank();
  input.focus(); // now, so nothing typed at once is lost, and again after whatever closed before this
  requestAnimationFrame(() => { input.focus(); input.select(); });
}
