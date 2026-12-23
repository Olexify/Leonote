// The days inside one note (the yearly note, or the endless one): which heading is which day, and where a new day goes.

import { dayKey } from "./util.js";

export const DAY_HEADING = "# {DD}.{MM}.{YYYY}";
const CODE = { YYYY: "(\\d{4})", MM: "(\\d{2})", DD: "(\\d{2})", dddd: "[A-Za-z]+", ddd: "[A-Za-z]+" };

let made = null; // the heading's pattern, made once: it is asked for every line of a note
function pattern(tpl) {
  if (made && made.tpl === tpl) return made;
  const order = [];
  const src = tpl.trim().split(/(\{(?:YYYY|MM|DD|dddd|ddd)\})/).map((part) => {
    const c = /^\{(\w+)\}$/.exec(part);
    if (!c || !CODE[c[1]]) return part.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    if (c[1][0] !== "d") order.push(c[1][0]);
    return CODE[c[1]];
  }).join("");
  return (made = { tpl, order, re: new RegExp("^" + src + "$") });
}

/** The day a line is the heading of, or null. A heading without the year takes `year`. */
export function headKey(tpl, line, year) {
  const { re, order } = pattern(tpl || DAY_HEADING);
  const m = re.exec(String(line).trim());
  if (!m) return null;
  const v = {};
  order.forEach((o, i) => (v[o] = Number(m[i + 1])));
  const y = v.Y || year;
  if (!y || !v.M || !v.D) return null;
  const d = new Date(y, v.M - 1, v.D);
  return d.getMonth() === v.M - 1 ? dayKey(d) : null; // not 31.02
}

/** The line after a day's section: the next day, or the next heading of the same or a higher level. */
export function sectionEnd(lines, idx, isDay = () => false) {
  const level = (/^(#{1,6})\s/.exec(lines[idx]) || [0, "#"])[1].length;
  const stop = new RegExp(`^#{1,${level}}\\s`);
  let end = idx + 1;
  while (end < lines.length && !stop.test(lines[end]) && !isDay(lines[end])) end++;
  return end;
}

/** Find a day's heading in a note, adding it when it is not there: a new day goes at the top (after the note's own
 *  title) or at the bottom, and a day older than one already there goes between its neighbours. */
export function daySection(content, { heading, tpl, top, day }) {
  const year = Number(day.slice(0, 4));
  const dayOf = (l) => headKey(tpl, l, year);
  const lines = content.split("\n");
  let idx = lines.findIndex((l) => l.trim() === heading);
  if (idx >= 0) return { lines, idx, changed: false };
  const days = [];
  lines.forEach((l, i) => { const k = dayOf(l); if (k) days.push({ i, k }); });
  if (days.some((d) => d.k > day)) {
    const down = days.length > 1 ? days[0].k > days[days.length - 1].k : top; // newest first, as the note is written
    const before = days.filter((d) => d.k < day).sort((a, b) => (a.k < b.k ? 1 : -1))[0];
    const after = days.filter((d) => d.k > day).sort((a, b) => (a.k < b.k ? -1 : 1))[0];
    const under = down ? after : before, over = down ? before : after; // the day it comes under, or else over
    let at = under ? sectionEnd(lines, under.i, dayOf) : over.i;
    if (at >= lines.length) while (at > 0 && lines[at - 1].trim() === "") { lines.pop(); at--; }
    const gap = at > 0 && lines[at - 1].trim() !== "" ? [""] : [];
    lines.splice(at, 0, ...gap, heading, "", "");
    return { lines, idx: at + gap.length, changed: true };
  }
  if (top) {
    let at = 0;
    // after the front matter (a day put above the --- would break it), then after the note's own title
    // (a note saved with Windows line ends or a byte-order mark has its --- too)
    const fm = String(lines[0] || "").replace(/^\uFEFF/, "").trim() === "---" ? lines.findIndex((l, i) => i > 0 && l.trim() === "---") : -1;
    if (fm > 0) { at = fm + 1; while (at < lines.length && lines[at].trim() === "") at++; }
    // a title, not another day's heading: a note with none would get today between yesterday's heading and its text
    if (lines[at] && /^#{1,6}\s/.test(lines[at]) && !dayOf(lines[at])) {
      at++;
      while (at < lines.length && lines[at].trim() === "") at++;
    }
    lines.splice(at, 0, heading, "", "");
    idx = at;
  } else {
    while (lines.length && lines[lines.length - 1].trim() === "") lines.pop();
    if (lines.length) lines.push("");
    lines.push(heading, "", "");
    idx = lines.length - 3;
  }
  return { lines, idx, changed: true };
}
