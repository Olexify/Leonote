// The rows under a box you tell your day to (the Assistant's Home, and Home): every piece of what is typed with
// the kind it will be written down as. Nothing is written until Enter; a row's kind can be changed, or the row
// left out. The reading itself is companion.js.

import { h } from "./util.js";
import { icon } from "./icons.js";
import { menu, askDialog } from "./ui.js";
import { readAs, sortLog, actText } from "./companion.js";

export const KINDS = [
  ["set", "Workout", "dumbbell"], ["food", "Food", "apple"], ["habit", "Habit", "flame"],
  ["task", "Task", "checkSquare"], ["list", "List", "list"], ["note", "Note", "today"],
];
const LISTS = 4; // notes offered by name, last used first

/** `changed()`: a row was changed, the box is read and painted again. */
export function sorter(app, changed) {
  const picks = new Map(); // raw piece -> { kind, list } | { act } | { drop: true }
  const el = h("div", { class: "sort-rows", hidden: true, "aria-live": "polite" });
  let ctx = {};
  const pick = (raw, p) => { picks.set(raw, p); changed(); };

  async function another(raw) {
    const v = await askDialog("Which note?", [{ key: "name", label: "Note", value: (app.settings.sortLists || [])[0] || "Shopping" }], { ok: "Put it there", text: "It becomes a checkbox at the end of that note. A name no note has makes a new one." });
    if (v && v.name) pick(raw, { kind: "list", list: v.name });
  }
  function kindMenu(r, b) {
    const can = (k) => readAs(r.raw, k, ctx).length > 0;
    const lists = (app.settings.sortLists || []).filter((n) => ctx.noteAt && ctx.noteAt(n));
    const [named] = readAs(r.raw, "list", ctx); // "Gifts: teapot": the note it names, there or not
    const items = KINDS.filter(([k]) => k !== "list" && (k === r.act.kind || can(k))).map(([k, label, ic]) => ({ label, icon: ic, checked: k === r.act.kind, run: () => pick(r.raw, { kind: k }) }));
    items.push({ header: "A checkbox in a note" },
      named && !lists.includes(named.name) ? { label: named.path ? named.name : `${named.name} · New note`, icon: "list", checked: r.act.kind === "list" && r.act.name === named.name, run: () => pick(r.raw, { kind: "list" }) } : null,
      ...lists.map((n) => ({ label: n, icon: "list", checked: r.act.kind === "list" && r.act.name === n, run: () => pick(r.raw, { kind: "list", list: n }) })),
      { label: "Another note…", icon: "list", run: () => another(r.raw) });
    if (r.act.kind === "task") {
      const text = r.act.text, day = (d) => pick(r.raw, { act: { kind: "task", text: text.replace(/\s@\S+$/, "") + (d ? " @" + d : "") } });
      const high = /(^|\s)!(h|high|1)(?=\s|$)/i;
      items.push({ header: "When" }, { label: "Today", icon: "sun", run: () => day("today") }, { label: "Tomorrow", icon: "calendar", run: () => day("tomorrow") }, { label: "No day", icon: "x", run: () => day("") },
        "sep", { label: "High priority", icon: "flag", checked: high.test(text), run: () => pick(r.raw, { act: { kind: "task", text: high.test(text) ? text.replace(high, "").trim() : "!h " + text } }) });
    }
    menu(0, 0, items, { anchor: b });
  }

  return {
    el,
    /** The rows for what is in the box now. */
    read: (text, c, o) => { ctx = c; return sortLog(text, c, { ...o, picks }); },
    paint(rows) {
      el.hidden = !rows.length;
      el.replaceChildren(...rows.map((r) => {
        const t = actText(r.act), [, label] = KINDS.find(([k]) => k === r.act.kind);
        const b = h("button", { class: "sort-kind", "aria-haspopup": "menu", title: "Write it down as something else", onclick: () => kindMenu(r, b) }, icon(t.icon), h("span", { text: label }), icon("chevronDown", "sort-more"));
        return h("div", { class: "sort-row" + (r.unsure ? " is-unsure" : "") }, b,
          h("span", { class: "sort-text" }, h("b", { text: t.label }), t.sub && t.sub !== label ? h("span", { text: t.sub.replace(label + " · ", "") }) : null, r.times > 1 ? h("span", { text: `said ${r.times} times` }) : null),
          h("button", { class: "icon-btn", title: "Leave it out", "aria-label": "Leave it out", onclick: () => pick(r.raw, { drop: true }) }, icon("x")));
      }));
    },
    /** Written down: the changes made by hand are over, and the notes used come first the next time. */
    done(acts = []) {
      picks.clear();
      const used = [...new Set(acts.filter((a) => a.kind === "list").map((a) => a.name))];
      if (used.length) app.setSetting("sortLists", [...used, ...(app.settings.sortLists || []).filter((n) => !used.includes(n))].slice(0, LISTS));
    },
    changed: () => picks.size > 0,
  };
}
