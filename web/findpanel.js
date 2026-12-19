// Find and replace inside a note: Leonote's own panel over CodeMirror's search state. One large field with where you are
// in the count, the options and tools named under it, and - when wanted - the replace row and a list of every match.
import { SearchQuery, setSearchQuery, getSearchQuery, findNext, findPrevious, replaceNext, replaceAll, selectMatches, closeSearchPanel } from "@codemirror/search";
import { StateEffect, StateField } from "@codemirror/state";
import { Decoration, EditorView } from "@codemirror/view";
import { h, keyOf } from "./util.js";
import { icon } from "./icons.js";

const MAX_COUNT = 5000; // past this the count reads "5000+": a note that long is not worth the wait
const MAX_ROWS = 200; // rows drawn in the list, around the match you are on
const MAX_SELECT = 999; // CodeMirror selects no more than this at once
const LIST_KEY = "leonote.findList";
// the panel of each editor, so Ctrl+H from the text can unfold its replace row
const PANELS = new WeakMap();
let wantReplace = false;
const recent = []; // what was looked for lately, until Leonote closes: written nowhere

/* Only in the selection: the part searched is kept in the editor's state, so it moves with the text as you replace. */
const setScope = StateEffect.define();
const scopeField = StateField.define({
  create: () => null,
  update(v, tr) {
    if (v && tr.docChanged) v = { from: tr.changes.mapPos(v.from, -1), to: tr.changes.mapPos(v.to, 1) };
    for (const e of tr.effects) if (e.is(setScope)) v = e.value;
    return v && v.from < v.to ? v : null;
  },
  provide: (f) => EditorView.decorations.from(f, (v) => (v ? Decoration.set([Decoration.mark({ class: "cm-find-scope" }).range(v.from, v.to)]) : Decoration.none)),
});
export const findScope = scopeField;
const inScope = (_m, state, from, to) => { const s = state.field(scopeField, false); return !s || (from >= s.from && to <= s.to); };

// Markdown's own signs left out of a row: what starts the line, and the marks round words
const START = /^\s*(?:(?:#{1,6}|>|[-*+](?: \[.\])?|\d+[.)])\s+)*/;
const plain = (s) => s.replace(/\*\*|~~|==|`|\[\[|\]\]/g, "");

/** A match's line, cut to what is round it: { pre, hit, post }. */
export function snippet(line, from, to, before = 40, after = 140) {
  const lead = START.exec(line)[0].length;
  const start = from - before > lead ? from - before : Math.min(lead, from);
  const end = Math.min(line.length, to + after);
  return { pre: (start > lead ? "…" : "") + plain(line.slice(start, from)), hit: line.slice(from, to), post: plain(line.slice(to, end)) + (end < line.length ? "…" : "") };
}

/** The headings of a text, each with where it starts; a # inside a code block is not one. */
export function headingsOf(lines) {
  const out = [];
  let at = 0, fence = "";
  for (const l of lines) {
    const f = /^\s*(```|~~~)/.exec(l);
    if (f) fence = fence ? (f[1] === fence ? "" : fence) : f[1];
    const m = !fence && /^#{1,6}\s+(.+?)\s*#*\s*$/.exec(l);
    if (m) out.push({ at, text: m[1].replace(/[*_`]|\[\[|\]\]/g, "") });
    at += l.length + 1;
  }
  return out;
}

export function findPanel(view, { searchAll } = {}) {
  let replaceOpen = wantReplace;
  wantReplace = false;
  let listOpen = false;
  try { listOpen = localStorage.getItem(LIST_KEY) === "1"; } catch {}
  let lastSel = null; // the last stretch of text selected by hand: what "In selection" searches
  let matches = [], cur = -1;
  const keep = (e) => e.preventDefault(); // a click on a button leaves the caret in its field
  const input = h("input", { class: "fp-input", type: "text", placeholder: "Find in this note", "aria-label": "Find in this note", spellcheck: "false", "main-field": "true" });
  const count = h("span", { class: "fp-count", "aria-live": "polite" });
  const rep = h("input", { class: "fp-input", type: "text", placeholder: "Replace with", "aria-label": "Replace with", spellcheck: "false" });
  const opts = { caseSensitive: false, wholeWord: false, regexp: false };
  const tool = (lead, label, title, run, name) => h("button", { class: "fp-tool", type: "button", title, "aria-label": label, dataset: name ? { opt: name } : {}, onmousedown: keep, onclick: run },
    typeof lead === "string" ? h("b", {}, lead) : lead, h("span", {}, label));
  const opt = (name, lead, label, title) => tool(lead, label, title, () => { opts[name] = !opts[name]; commit(); jump(); }, name);
  const optEls = [
    opt("caseSensitive", "Aa", "Match case", "Capital and small letters count as different"),
    opt("wholeWord", "W", "Whole words", "Not inside longer words"),
    opt("regexp", ".*", "Regex", "A pattern (regular expression)"),
  ];
  const scopeBtn = tool(icon("textBox"), "In selection", "", () => {
    const on = !view.state.field(scopeField, false) && lastSel;
    if (on) origin = lastSel.from;
    commit(setScope.of(on || null));
    jump();
  });
  const listBtn = tool(icon("list"), "List", "Every match with its line and heading", () => {
    listOpen = !listOpen;
    try { localStorage.setItem(LIST_KEY, listOpen ? "1" : "0"); } catch {}
    paint(); drawList();
  });
  const pickBtn = tool(icon("cursor"), "Select all", "A cursor on every match: type to change them all at once (Alt+Enter)", () => pickAll());
  const repBtn = tool(icon("swap"), "Replace", "Find and replace (Ctrl+H)", () => { replaceOpen = !replaceOpen; paint(); (replaceOpen ? rep : input).focus(); });
  const allBtn = searchAll ? tool(icon("search"), "All notes", "Look for this in all notes", () => { remember(); searchAll(input.value); }) : null;
  const btn = (ic, title, run) => h("button", { class: "fp-btn", type: "button", title, "aria-label": title, onmousedown: keep, onclick: run }, icon(ic));
  const prev = btn("arrowUp", "Previous (Shift+Enter)", () => step(findPrevious));
  const next = btn("arrowDown", "Next (Enter)", () => step(findNext));
  const repOne = h("button", { class: "fp-text", type: "button", title: "Replace this one (Enter)", onmousedown: keep, onclick: () => replaceNext(view) }, "Replace");
  const repAll = h("button", { class: "fp-text", type: "button", title: "Replace every one (Ctrl+Enter)", onmousedown: keep, onclick: () => replaceAll(view) }, "Replace all");
  const repRow = h("div", { class: "fp-row fp-rep" }, h("div", { class: "fp-field" }, icon("pen", "fp-lead"), rep), repOne, repAll);
  const listEl = h("div", { class: "fp-list" });
  const dom = h("div", { class: "fp", role: "search" },
    h("div", { class: "fp-row" },
      h("div", { class: "fp-field" }, icon("search", "fp-lead"), input, count, h("span", { class: "fp-steps" }, prev, next)),
      btn("x", "Close (Esc)", () => { closeSearchPanel(view); view.focus(); })),
    repRow,
    h("div", { class: "fp-tools" }, ...optEls, scopeBtn, h("span", { class: "fp-gap" }), listBtn, pickBtn, repBtn, allBtn),
    listEl);

  function remember() {
    const t = input.value;
    if (t.trim().length < 2) return;
    const i = recent.indexOf(t);
    if (i >= 0) recent.splice(i, 1);
    recent.unshift(t);
    recent.length = Math.min(recent.length, 8);
  }
  function step(go) { remember(); go(view); }
  function pickAll() {
    // none, or more than it selects at once: CodeMirror says no
    if (selectMatches(view)) { closeSearchPanel(view); view.focus(); }
  }
  function commit(scope) {
    const on = scope ? !!scope.value : !!view.state.field(scopeField, false);
    const q = new SearchQuery({ search: input.value, replace: rep.value, ...opts, test: on ? inScope : undefined });
    view.dispatch({ effects: scope ? [scope, setSearchQuery.of(q)] : setSearchQuery.of(q) });
  }
  const goTo = (m) => view.dispatch({ selection: { anchor: m.from, head: m.to }, effects: EditorView.scrollIntoView(m.from, { y: "center" }) });
  // typing or pasting goes to the first match from where the search began (round to the top when there is none after it)
  let origin = null;
  function jump() {
    const q = getSearchQuery(view.state);
    if (!q.search || !q.valid) return;
    if (origin == null) origin = view.state.selection.main.from;
    let first = null, hit = null;
    const c = q.getCursor(view.state);
    for (let m = c.next(), n = 0; !m.done && n < MAX_COUNT; m = c.next(), n++) { first ||= m.value; if (m.value.from >= origin) { hit = m.value; break; } }
    hit ||= first;
    if (hit) goTo(hit);
  }
  const press = (el, on) => { el.classList.toggle("is-on", on); el.setAttribute("aria-pressed", String(on)); };
  function paint() {
    const ro = view.state.readOnly, scoped = !!view.state.field(scopeField, false);
    repBtn.hidden = ro;
    repRow.hidden = ro || !replaceOpen;
    press(repBtn, replaceOpen);
    press(listBtn, listOpen);
    press(scopeBtn, scoped);
    scopeBtn.disabled = !scoped && !lastSel;
    scopeBtn.title = scopeBtn.disabled ? "Select some text in the note first, then search only in it" : "Search only in the text you selected";
    for (const el of optEls) press(el, !!opts[el.dataset.opt]);
  }
  function paintCount(state) {
    const q = getSearchQuery(state), bad = !!q.search && !q.valid;
    const at = state.selection.main;
    matches = []; cur = -1;
    if (q.search && q.valid) {
      const c = q.getCursor(state);
      for (let m = c.next(); !m.done && matches.length < MAX_COUNT; m = c.next()) {
        if (m.value.from === at.from && m.value.to === at.to) cur = matches.length;
        matches.push({ from: m.value.from, to: m.value.to });
      }
    }
    const n = matches.length;
    count.textContent = bad ? "Not a valid pattern" : !q.search ? "" : !n ? "No matches" : `${cur < 0 ? "–" : cur + 1} / ${n >= MAX_COUNT ? MAX_COUNT + "+" : n}`;
    dom.classList.toggle("is-none", !!q.search && !n);
    prev.disabled = next.disabled = repOne.disabled = repAll.disabled = !n;
    pickBtn.disabled = !n || n > MAX_SELECT;
    drawList();
  }

  let heads = null, headsOf = null, drawn = null; // the list as drawn: redrawn only when the text, the search or its window changes
  function drawList() {
    const { doc } = view.state, q = getSearchQuery(view.state);
    if (!q.search && recent.length) {
      listEl.hidden = false; drawn = null;
      listEl.className = "fp-list is-recent";
      listEl.replaceChildren(h("span", { class: "fp-hint" }, "Recent"), ...recent.map((t) => {
        const b = h("button", { class: "fp-recent", type: "button", onmousedown: keep, onclick: () => { input.value = t; commit(); jump(); } });
        b.textContent = t;
        return b;
      }));
      return;
    }
    listEl.hidden = !listOpen || !matches.length;
    if (listEl.hidden) { drawn = null; return; }
    listEl.className = "fp-list";
    const start = Math.max(0, Math.min((cur < 0 ? 0 : cur) - MAX_ROWS / 2, matches.length - MAX_ROWS));
    if (!drawn || drawn.doc !== doc || drawn.q !== q || drawn.start !== start) {
      if (headsOf !== doc) { heads = headingsOf(doc.iterLines()); headsOf = doc; }
      let k = -1;
      const rows = matches.slice(start, start + MAX_ROWS).map((m) => {
        const line = doc.lineAt(m.from);
        while (k + 1 < heads.length && heads[k + 1].at <= m.from) k++;
        const s = snippet(line.text, m.from - line.from, Math.min(m.to, line.to) - line.from);
        const hit = document.createElement("mark");
        hit.textContent = s.hit;
        const text = h("span", { class: "fp-line" }), under = h("span", { class: "fp-under" });
        text.append(s.pre, hit, s.post);
        under.textContent = k >= 0 && heads[k].at !== line.from ? heads[k].text : "";
        return h("button", { class: "fp-hit", type: "button", onmousedown: keep, onclick: () => { remember(); goTo(m); } }, text, under);
      });
      listEl.replaceChildren(...rows);
      drawn = { doc, q, start, on: null };
    }
    if (drawn.on) drawn.on.classList.remove("is-on");
    const on = (drawn.on = cur < 0 ? null : listEl.children[cur - start] || null);
    if (!on) return;
    on.classList.add("is-on");
    // the list alone scrolls to it, not the note
    const top = on.offsetTop - listEl.offsetTop;
    if (top < listEl.scrollTop) listEl.scrollTop = top - 4;
    else if (top + on.offsetHeight > listEl.scrollTop + listEl.clientHeight) listEl.scrollTop = top + on.offsetHeight - listEl.clientHeight + 4;
  }

  // typing or moving the caret recounts the whole note: once a frame, not once a keystroke
  let countFrame = 0;
  const countSoon = () => { cancelAnimationFrame(countFrame); countFrame = requestAnimationFrame(() => paintCount(view.state)); };
  function sync(state) {
    const q = getSearchQuery(state);
    if (document.activeElement !== input || input.value !== q.search) input.value = q.search;
    if (document.activeElement !== rep) rep.value = q.replace;
    opts.caseSensitive = q.caseSensitive; opts.wholeWord = q.wholeWord; opts.regexp = q.regexp;
    paint();
    countSoon();
  }

  input.addEventListener("input", () => { commit(); jump(); });
  rep.addEventListener("input", () => commit());
  dom.addEventListener("keydown", (e) => {
    const mod = e.ctrlKey || e.metaKey;
    if (e.key === "Escape") { e.preventDefault(); closeSearchPanel(view); view.focus(); }
    else if (e.key === "Enter" && e.altKey) { e.preventDefault(); pickAll(); }
    else if (e.key === "Enter" && e.target === input) { e.preventDefault(); step(e.shiftKey ? findPrevious : findNext); }
    else if (e.key === "Enter" && e.target === rep) { e.preventDefault(); (mod ? replaceAll : replaceNext)(view); }
    else if (mod && (keyOf(e) === "h" || keyOf(e) === "H")) { e.preventDefault(); replaceOpen = true; paint(); rep.focus(); }
    else if (mod && (keyOf(e) === "f" || keyOf(e) === "F")) { e.preventDefault(); input.focus(); input.select(); }
    else return;
    e.stopPropagation();
  });

  sync(view.state);
  PANELS.set(view, { replace() { replaceOpen = true; paint(); rep.focus(); rep.select(); } });
  return {
    dom,
    top: true,
    mount() {
      const { main } = view.state.selection;
      origin = main.from;
      // a selection that did not become the words looked for is a place to look in
      if (!main.empty && view.state.sliceDoc(main.from, main.to) !== getSearchQuery(view.state).search) { lastSel = { from: main.from, to: main.to }; paint(); }
      if (replaceOpen) { rep.focus(); rep.select(); } else { input.focus(); input.select(); }
    },
    destroy() {
      remember();
      PANELS.delete(view);
      cancelAnimationFrame(countFrame);
      // however it was closed, the next search is in the whole note again
      queueMicrotask(() => {
        if (!view.dom.isConnected || !view.state.field(scopeField, false)) return;
        const { search, replace, caseSensitive, wholeWord, regexp } = getSearchQuery(view.state);
        view.dispatch({ effects: [setScope.of(null), setSearchQuery.of(new SearchQuery({ search, replace, caseSensitive, wholeWord, regexp }))] });
      });
    },
    update(u) {
      const had = !!lastSel;
      for (const tr of u.transactions) {
        if (lastSel && tr.docChanged) { lastSel = { from: tr.changes.mapPos(lastSel.from, -1), to: tr.changes.mapPos(lastSel.to, 1) }; if (lastSel.from >= lastSel.to) lastSel = null; }
        const sel = tr.selection && tr.isUserEvent("select") && !tr.isUserEvent("select.search") && tr.newSelection.main;
        if (sel && !sel.empty) lastSel = { from: sel.from, to: sel.to };
      }
      if (had !== !!lastSel) paint();
      if (u.transactions.some((tr) => tr.effects.some((ef) => ef.is(setSearchQuery)))) sync(u.state);
      else if (u.docChanged || u.selectionSet) countSoon();
    },
  };
}

/** Open the panel on `text` and stand on its first match in the note. */
export function findFirst(view, text, open) {
  const q = new SearchQuery({ search: text });
  view.dispatch({ effects: setSearchQuery.of(q) });
  open(view);
  const m = q.getCursor(view.state).next();
  if (!m.done) view.dispatch({ selection: { anchor: m.value.from, head: m.value.to }, effects: EditorView.scrollIntoView(m.value.from, { y: "center" }) });
}

/** Find and replace at once: the panel open with its replace row out (Ctrl+H). */
export function openReplace(view, open) {
  const p = PANELS.get(view);
  if (p) { p.replace(); return true; }
  wantReplace = true;
  return open(view);
}
