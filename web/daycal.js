// The calendar at the top of a day's note, in the style chosen in Settings › Daily notes:
// week (a strip of this week), month (the date torn off beside the month), slim (yesterday · day · tomorrow),
// year (every day of the year, brighter where more was written), or off.

import { h, dayKey, parseDay, addDays } from "./util.js";

const WD = (i, weekday) => new Date(2024, 0, 7 + i).toLocaleDateString(undefined, { weekday }); // 0 = Sunday, in the app's language
const long = (d) => d.toLocaleDateString(undefined, { weekday: "long", day: "numeric", month: "long" });

export function mountDayCal(app, where, ed) {
  const el = h("div", { class: "daycal", hidden: true });
  where.append(el);
  let last = "";
  let shown = null; // the week or month the arrows went to: looking around opens (and makes) nothing
  const ws = () => (app.settings.calWeekStart === 0 ? 0 : 1); // as the Calendar's own setting
  const weekOf = (d) => addDays(d, -((d.getDay() - ws() + 7) % 7));
  const look = (d) => { shown = d; paint(true); };
  const go = (k) => app.openDaily(k);
  const style = () => app.settings.dailyCal || "week";

  function paint(force) {
    const e = ed();
    const k = style() !== "off" && e && e.path ? app.dayAt(e.path, app.cursorLine) : null;
    const sig = k ? `${k}|${style()}|${e.path}` : "";
    const moved = sig !== last;
    if (moved) shown = null;
    else if (!force) return;
    last = sig;
    el.hidden = !k;
    if (!k) return el.replaceChildren();
    const d = parseDay(k), today = dayKey(), at = shown || d;
    const years = new Map(), year = (y) => years.get(y) || years.set(y, app.dailyWritten(y)).get(y); // a week can lie in two
    const has = (x) => (year(Number(x.slice(0, 4))).get(x) || 0) > 0;
    const wd = Array.from({ length: 7 }, (_, i) => (i + ws()) % 7);
    const s = style();
    el.className = "daycal is-" + s;
    if (s === "week") {
      const m = weekOf(at);
      el.replaceChildren(
        h("button", { class: "dc-arrow", title: "The week before", onclick: () => look(addDays(at, -7)) }, "‹"),
        ...wd.map((w, i) => {
          const xd = addDays(m, i), x = dayKey(xd);
          // away from the note's own week, and where a month begins, the month is named
          const mon = (shown && i === 0) || xd.getDate() === 1 ? xd.toLocaleDateString(undefined, { month: "short" }) : "";
          return h("button", { class: "dc-day" + (x === k ? " is-on" : "") + (x === today ? " is-today" : ""), title: long(xd), onclick: () => go(x) },
            h("span", { class: "dc-wd", text: WD(w, "short") }), h("b", {}, String(xd.getDate()), mon ? h("small", { text: mon }) : null), h("i", { class: has(x) ? "dc-dot" : "dc-dot is-none" }));
        }),
        h("button", { class: "dc-arrow", title: "The week after", onclick: () => look(addDays(at, 7)) }, "›"));
    } else if (s === "month") {
      const first = new Date(at.getFullYear(), at.getMonth(), 1), lead = (first.getDay() - ws() + 7) % 7;
      const n = new Date(at.getFullYear(), at.getMonth() + 1, 0).getDate();
      const cells = [...wd.map((w) => h("span", { class: "dc-wd", text: WD(w, "narrow"), title: WD(w, "long") })), ...Array.from({ length: lead }, () => h("span"))];
      for (let i = 1; i <= n; i++) {
        const xd = new Date(at.getFullYear(), at.getMonth(), i), x = dayKey(xd);
        cells.push(h("button", { class: "dc-cell" + (x === k ? " is-on" : "") + (has(x) ? " is-written" : "") + (x === today ? " is-today" : ""), title: long(xd), onclick: () => go(x) }, String(i)));
      }
      const doy = Math.round((d - new Date(d.getFullYear(), 0, 1)) / 864e5) + 1;
      el.replaceChildren(
        h("div", { class: "dc-tear" }, h("span", { text: d.toLocaleDateString(undefined, { month: "short" }).toUpperCase() }), h("b", { text: String(d.getDate()) })),
        h("div", { class: "dc-what" }, h("b", { text: d.toLocaleDateString(undefined, { weekday: "long" }) }), h("span", { text: `Day ${doy}` })),
        h("div", { class: "dc-grid" },
          h("button", { class: "dc-arrow", title: "The month before", onclick: () => look(new Date(at.getFullYear(), at.getMonth() - 1, 1)) }, "‹"),
          h("div", {}, h("div", { class: "dc-month", text: first.toLocaleDateString(undefined, { month: "long", year: "numeric" }) }), h("div", { class: "dc-cells" }, ...cells)),
          h("button", { class: "dc-arrow", title: "The month after", onclick: () => look(new Date(at.getFullYear(), at.getMonth() + 1, 1)) }, "›")));
    } else if (s === "slim") {
      const prev = addDays(d, -1), next = addDays(d, 1), short = (x) => x.toLocaleDateString(undefined, { weekday: "short", day: "numeric" });
      const pick = h("input", { type: "date", class: "dc-pick", value: k, onchange: (ev) => ev.target.value && go(ev.target.value),
        onclick: (ev) => { try { ev.currentTarget.showPicker(); } catch { /* it opens by its own arrow */ } } });
      el.replaceChildren(
        h("button", { class: "dc-step", onclick: () => go(dayKey(prev)) }, "‹ " + short(prev)),
        h("label", { class: "dc-date", title: "Pick a day" }, long(d), pick),
        h("button", { class: "dc-step", onclick: () => go(dayKey(next)) }, short(next) + " ›"));
    } else {
      const y = d.getFullYear(), written = year(y), max = Math.max(1, ...written.values());
      const start = weekOf(new Date(y, 0, 1)), cells = [];
      for (let x = start; x.getFullYear() <= y; x = addDays(x, 1)) {
        const xk = dayKey(x);
        if (x.getFullYear() < y) { cells.push(h("span", { class: "dc-sq is-out" })); continue; }
        const v = written.get(xk) || 0;
        cells.push(h("button", { class: "dc-sq" + (xk === k ? " is-on" : "") + (xk === today ? " is-today" : ""), style: v ? `--lv:${(0.3 + 0.7 * Math.sqrt(v / max)).toFixed(2)}` : "", title: long(x), onclick: () => go(xk) }));
      }
      const old = el.querySelector(".dc-year"), left = old ? old.scrollLeft : 0;
      const n = [...written.values()].filter((v) => v > 0).length;
      el.replaceChildren(h("div", { class: "dc-yhead", text: `${n} day${n === 1 ? "" : "s"} written in ${y}` }), h("div", { class: "dc-year" }, ...cells));
      // a narrow window shows a part of the year: the part with this day
      const box = el.lastChild, on = box.querySelector(".is-on");
      box.scrollLeft = moved && on ? on.offsetLeft - box.clientWidth / 2 : left;
    }
  }

  let raf = 0;
  let must = false;
  const soon = (force) => { must = must || !!force; if (!raf) raf = requestAnimationFrame(() => { raf = 0; const f = must; must = false; paint(f); }); };
  app.bus.on("cursor", () => soon());
  app.bus.on("settings", (k) => { if (/^(dailyCal|dailyMode|dailyHeading|yearlyPath|onePath|dailyFolder|calWeekStart)$/.test(k)) soon(true); });
  app.vault.bus.on("changed", () => soon(true));
  app.vault.bus.on("structure", () => soon(true));
  return { paint: () => soon(true) };
}
