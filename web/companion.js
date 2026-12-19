// Telling Leonote what you did: "3x10 push-ups and ran 5 km", "ate 2 eggs", "remind me to call mum tomorrow",
// "note: the tap drips again". A line becomes entries in the workout log, the food log, the tasks, the habits or
// today's note. readLog is pure and needs no model; a line it cannot read goes to the model in use (the Assistant's
// Home, "Log"), whose answer passes the same checks. Everything logged comes back with its own undo.

import { uuid, localIso, dayKey } from "./util.js";
import { keyOf, wordsToDigits, exerciseName, parseSet, parseFood, setLabel, onDay, foodTotals } from "./fit.js";
import { exerciseInfo, programOn, finishPlanned, reopenPlanned, doneWords } from "./fitprograms.js";
import { parseQuickAdd, parseDateWord } from "./taskstore.js";
import { XP } from "./stats.js";

const QUESTION = /\?\s*$|^(what|how|why|when|who|where|which|can|could|should|would|will|do|does|is|are|am|was|were|show|find|list|explain|tell|give|write|make|create|help|summari[sz]e|translate|plan)\b/i;
const NOTE = /^(?:please\s+)?(?:(?:note|write)\s+(?:that|down)(?:\s+that)?|write (?:this|it) down|remember that|(?:note|diary|journal)\s*:)[\s:,-]*(?=\S)/i;
const TASK = /^(?:please\s+)?(?:remind me (?:to|about)|remember to|don['’]?t let me forget (?:to|about)|i (?:need|have) to|add (?:a )?task(?:\s+to)?|(?:todo|to-do|task)\s*:)[\s:,-]*(?=\S)/i;
const ATE = /\b(ate|eaten|eat|drank|drunk|drink|breakfast|lunch|dinner|snack|supper)\b|\b\d+\s*(kcal|cals?|calories)\b/i;
const PAST = { ran: "run", jogged: "jog", walked: "walk", swam: "swim", cycled: "cycling", biked: "cycling", benched: "bench press", squatted: "squats", deadlifted: "deadlift", planked: "plank", rowed: "rows", curled: "curls", skipped: "jump rope" };
const NOISE = /\b(i|i['’]ve|we|just|have|had|today|yesterday|this|last|morning|afternoon|evening|night|in|about|around|some|then|also|finished|completed|managed)\b/gi;
const WEEKDAY = "(?:mon|tues|wednes|thurs|fri|satur|sun)day";

const clean = (s) => String(s).replace(/\s+/g, " ").replace(/^[\s,.;:–-]+|[\s,;:–-]+$/g, "").trim();
const known = (name, ex) => !!exerciseInfo(name) || !!(ex || {})[keyOf(name)];

/** "call mum tomorrow" -> "call mum @tomorrow", the quick-add's own way of saying a day. */
export const withDay = (s) => s.replace(new RegExp(`\\s+(?:on\\s+|by\\s+)?(today|tomorrow|${WEEKDAY})[.!]?$`, "i"), (w, d) => (parseDateWord(d) ? ` @${d.toLowerCase()}` : w));

function readSet(piece, ctx, any) {
  let s = piece.replace(/(\d+)\s*sets?\s*(?:of|x|×)\s*(\d+)/i, "$1x$2").replace(/(\d+)\s*(?:reps?\s*)?(?:for|in)?\s*(\d+)\s*sets\b/i, "$2x$1");
  s = s.replace(/[\p{L}]+/gu, (w) => PAST[w.toLowerCase()] || w).replace(NOISE, " ");
  const p = /\d/.test(s) ? parseSet(s, ctx.ex, ctx.unit) : null;
  if (!p || p.sets > 50 || p.reps > 10000) return null;
  return any || known(p.ex, ctx.ex) ? { kind: "set", ...p } : null;
}
function readFood(piece, ctx) {
  const s = clean(piece.replace(/^(?:(?:i\s+)?(?:had|ate)\s+)?(?:for\s+)?(?:breakfast|lunch|dinner|supper|(?:a\s+)?snack)\s*(?:was|:)?\s*/i, "").replace(/\b(i|i['’]ve|we|just|also|then|today|yesterday|this (?:morning|afternoon|evening)|last night|ate|eaten|eat|drank|drunk|had|have)\b/gi, " ").replace(/\b(for|at)\s+(breakfast|lunch|dinner|supper)\b/gi, " "))
    .replace(/^(?:an?|some|and)\s+/i, "");
  const p = s && parseFood(s, ctx.foods);
  return p ? { kind: "food", ...p } : null;
}
const readTask = (s) => ({ kind: "task", text: withDay(clean(s)) });
const readHabit = (piece, ctx) => {
  const k = keyOf(clean(piece.replace(/\b(i|i['’]ve|just|did|done|my|today|finished|completed)\b/gi, " ")));
  const hit = k && (ctx.habits || []).find((x) => keyOf(x.name) === k);
  return hit ? { kind: "habit", id: hit.id, name: hit.name } : null;
};

/**
 * What a line says was done. `ctx`: { ex, foods, habits, unit } - the exercises and foods seen before, and the habits.
 * `kind` (set | food | task | note) reads the whole line as that, in any language; without it only a line that is
 * plainly a log is one - a question, or a piece that is not understood, gives nothing.
 * -> [{ kind: "set" | "food" | "habit" | "task" | "note", ..., ago }]
 */
export function readLog(text, ctx = {}, kind = "") {
  const t = clean(text);
  if (!t) return [];
  if (kind === "note") return [{ kind, text: t }];
  if (kind === "task") return [readTask(t)];
  if (!kind) {
    const task = TASK.exec(t);
    if (task && !/\?\s*$/.test(t)) return [readTask(t.slice(task[0].length))];
    const note = NOTE.exec(t);
    if (note) return [{ kind: "note", text: clean(t.slice(note[0].length)) }];
    if (QUESTION.test(t)) return [];
  }
  const ago = /\b(yesterday|last night)\b/i.test(t) ? 1 : 0;
  // pieces: at commas and full stops, and at an "and" with a new count, food or verb after it
  const verbs = [...Object.keys(PAST), "ate", "drank", "did", "had", "i", "an?", "some"].join("|");
  const pieces = wordsToDigits(t).split(new RegExp(`\\s*(?:[,;]|\\.(?!\\d)|\\b(?:and then|then|and|plus)\\b(?=\\s+(?:\\d|(?:${verbs})\\b)))\\s*`, "i")).map(clean).filter(Boolean);
  const out = [];
  let last = "";
  for (const p of pieces) {
    const a = kind === "set" ? readSet(p, ctx, true) : kind === "food" ? readFood(p, ctx)
      : ATE.test(p) ? readFood(p, ctx)
      : readHabit(p, ctx) || readSet(p, ctx) || (last === "food" ? readFood(p, ctx) : null);
    if (!a) return [];
    last = a.kind;
    out.push(ago && (a.kind === "set" || a.kind === "food" || a.kind === "habit") ? { ...a, ago } : a);
  }
  return out;
}

const LOG_SYSTEM = `You turn what a person says about their day into entries of their own log. Answer with one JSON object and nothing else:
{"entries":[...],"reply":"..."}
Entries:
{"kind":"set","ex":"exercise name in English","sets":1,"reps":0,"w":0,"unit":"kg|lb","dist":0,"dunit":"km|m|mi","dur":0} - an exercise done; dur in seconds; leave out what was not said
{"kind":"food","text":"what was eaten or drunk, in their words","kcal":0,"prot":0} - kcal and prot only if they said the number
{"kind":"habit","name":"exactly one of their habits"}
{"kind":"task","text":"something to do later, in their own words","day":"today|tomorrow|YYYY-MM-DD or empty"}
{"kind":"note","text":"anything else worth keeping, in their own words"}
Add "ago":1 to a set, food or habit from yesterday. Never invent a number, an exercise or a food. reply is one short friendly sentence in their language; if something is unclear, ask there and leave it out of entries.`;

const pos = (v, max) => { const n = Number(v); return Number.isFinite(n) && n > 0 ? Math.min(n, max) : 0; };
const words = (s, max) => (typeof s === "string" ? clean(s).slice(0, max) : "");
const plain = (s) => String(s || "").toLowerCase().replace(/[^\p{L}\p{N}]+/gu, " ").trim();
/** Are these the person's own words? Most letter triples of `text` must be in what they said (any language; a
 *  changed ending is fine), and a link or markup only exactly as said - so a note the model read cannot write itself in. */
export function wasSaid(text, said) {
  if (/:\/\/|\]\(|<[a-z!/]|\[\[/i.test(text) && !String(said).includes(text)) return false;
  const t = plain(text), s = plain(said);
  if (t.length < 4) return !!t && s.includes(t);
  let hit = 0;
  for (let i = 0; i + 3 <= t.length; i++) if (s.includes(t.slice(i, i + 3))) hit++;
  return hit / (t.length - 2) >= 0.6;
}
/** A model's entries made safe: known kinds, numbers in range, food, tasks and notes only in the person's words,
 *  calories only when a number was said. */
export function checkEntries(list, said, ctx = {}) {
  const digits = new Set((wordsToDigits(said).match(/\d+(?:[.,]\d+)?/g) || []).map((x) => String(parseFloat(x.replace(",", ".")))));
  const saidNumber = (v) => { const n = pos(v, 20000); return n && digits.has(String(n)) ? Math.round(n) : 0; };
  const out = [];
  for (const e of (Array.isArray(list) ? list : []).slice(0, 12)) {
    if (!e || typeof e !== "object") continue;
    const ago = Number(e.ago) === 1 ? { ago: 1 } : {};
    if (e.kind === "set") {
      const ex = exerciseName(words(e.ex, 60), ctx.ex);
      const s = { kind: "set", ex, sets: Math.round(pos(e.sets, 50)) || 1, reps: Math.round(pos(e.reps, 10000)), w: pos(e.w, 2000), unit: e.unit === "lb" ? "lb" : e.unit === "kg" ? "kg" : ctx.unit || "kg", dist: pos(e.dist, 100000), dunit: ["km", "m", "mi"].includes(e.dunit) ? e.dunit : "km", dur: Math.round(pos(e.dur, 172800)), ...ago };
      if (ex && (s.reps || s.dist || s.dur || s.w)) out.push(s);
    } else if (e.kind === "food") {
      const f = wasSaid(words(e.text, 120), said) && parseFood(words(e.text, 120), ctx.foods);
      if (f) out.push({ kind: "food", text: f.text, kcal: saidNumber(e.kcal) || f.kcal, prot: saidNumber(e.prot) || f.prot, ...ago });
    } else if (e.kind === "habit") {
      const hit = (ctx.habits || []).find((x) => keyOf(x.name) === keyOf(words(e.name, 80)));
      if (hit) out.push({ kind: "habit", id: hit.id, name: hit.name, ...ago });
    } else if (e.kind === "task") {
      const text = words(e.text, 300), day = /^(today|tomorrow|\d{4}-\d{2}-\d{2})$/.test(e.day) && parseDateWord(e.day) ? ` @${e.day}` : "";
      if (wasSaid(text, said)) out.push({ kind: "task", text: text + day });
    } else if (e.kind === "note") { const text = words(e.text, 4000); if (wasSaid(text, said)) out.push({ kind: "note", text }); }
  }
  return out;
}

/** The line read by the model in use. -> { acts, reply } */
export async function askLog(app, said, ctx) {
  const { askOnce } = await import("./aiview.js");
  const habits = (ctx.habits || []).map((x) => x.name);
  const { text } = await askOnce(app, { system: LOG_SYSTEM, prompt: `Today is ${dayKey()}.${habits.length ? ` Their habits: ${habits.join(", ")}.` : ""}\nThey said:\n${said}` });
  const m = /\{[\s\S]*\}/.exec(text);
  let o = null;
  try { o = m && JSON.parse(m[0]); } catch {}
  if (!o || typeof o !== "object") throw new Error("The model's answer could not be read");
  return { acts: checkEntries(o.entries, said, ctx), reply: words(o.reply, 300) };
}

/* ── writing it down ── */

/** What readLog needs to know, from the app. */
export async function logContext(app) {
  const fit = (await app.host.fitLoad().catch(() => null)) || {};
  return { ex: fit.ex || {}, foods: fit.foods || {}, habits: ((app.habits || {}).habits || []).filter((x) => x && x.name && !x.archived), unit: app.settings.fitUnit === "lb" ? "lb" : "kg" };
}

// one change to the workout file at a time; a log that cannot be read is not written over
let chain = Promise.resolve();
const changeFit = (app, fn) => (chain = chain.catch(() => {}).then(async () => {
  const d = (await app.host.fitLoad()) || {};
  for (const k of ["sets", "food", "fasts"]) if (!Array.isArray(d[k])) d[k] = [];
  for (const k of ["ex", "foods"]) if (!d[k] || typeof d[k] !== "object") d[k] = {};
  fn(d);
  await app.host.fitSave(d);
  app.bus.emit("fit", d);
  return d;
}));
const dayOf = (a) => { const d = new Date(); d.setDate(d.getDate() - (a.ago || 0)); return dayKey(d); };
const timeOf = (a) => (a.ago ? dayOf(a) + "T12:00:00" : localIso().slice(0, 19));

/** How an entry reads: { icon, label, sub }. */
export function actText(a) {
  const when = a.ago ? "yesterday" : "";
  const join = (...x) => x.filter(Boolean).join(" · ");
  if (a.kind === "set") return { icon: "dumbbell", label: a.ex, sub: join((a.sets > 1 ? `${a.sets} × ` : "") + setLabel(a), when) };
  if (a.kind === "food") return { icon: "apple", label: a.text, sub: join(a.kcal ? `${a.kcal} kcal` : "", a.prot ? `${a.prot} g protein` : "", when) };
  if (a.kind === "habit") return { icon: "flame", label: a.name, sub: join("Habit done", when) };
  if (a.kind === "task") { const p = parseQuickAdd(a.text); return { icon: "checkSquare", label: p.text, sub: join("Task", p.due_date ? new Date(p.due_date + "T00:00").toLocaleDateString(undefined, { weekday: "short", day: "numeric", month: "short" }) : "") }; }
  return { icon: "today", label: a.text, sub: "Today's note" };
}

async function logOne(app, a) {
  if (a.kind === "set") {
    const ids = Array.from({ length: a.sets }, uuid), k = keyOf(a.ex);
    const one = { ex: a.ex, reps: a.reps, w: a.w, unit: a.unit, dist: a.dist, dunit: a.dunit, dur: a.dur };
    let done = [];
    await changeFit(app, (d) => {
      for (const id of ids) d.sets.push({ id, t: timeOf(a), ...one });
      const { ex, ...last } = one;
      d.ex[k] = { name: ex, last, n: ((d.ex[k] || {}).n || 0) + ids.length, at: timeOf(a) };
      const p = programOn(d);
      done = finishPlanned(d, dayOf(a), p).map((s) => doneWords(p, s));
    });
    app.stats.award(XP.workoutSet * ids.length + XP.sessionDone * done.length);
    for (const words of done) app.toast(words, { ms: 3500 });
    return async () => {
      let n = 0, open = 0;
      await changeFit(app, (d) => { const was = d.sets.length; d.sets = d.sets.filter((s) => !ids.includes(s.id)); n = was - d.sets.length; if (d.ex[k]) d.ex[k].n = Math.max(0, (d.ex[k].n || 0) - n); if (done.length) open = reopenPlanned(d, dayOf(a), a.ex); });
      if (n) app.stats.award(-XP.workoutSet * n - XP.sessionDone * open);
    };
  }
  if (a.kind === "food") {
    const id = uuid(), food = { text: a.text, kcal: a.kcal, prot: a.prot };
    await changeFit(app, (d) => { d.food.push({ id, t: timeOf(a), ...food }); d.foods[keyOf(a.text)] = { ...food, at: timeOf(a) }; });
    return () => changeFit(app, (d) => { d.food = d.food.filter((f) => f.id !== id); });
  }
  if (a.kind === "habit") {
    const day = dayOf(a);
    const done = () => (((app.habits || {}).log || {})[day] || []).includes(a.id);
    if (done()) return null; // ticked already: nothing to undo
    app.toggleHabit(a.id, day);
    return () => { if (done()) app.toggleHabit(a.id, day); };
  }
  if (a.kind === "task") {
    const p = parseQuickAdd(a.text, new Date(), (s) => app.areas.find(s));
    const id = app.tasks.create(p.text, { priority: p.priority || "none", due_date: p.due_date, start_date: p.start_date, ...(p.focus_id ? { focus_id: p.focus_id } : {}) });
    return () => app.tasks.trash(id);
  }
  return app.appendToDaily(a.text.replace(/\s*\n\s*/g, " "));
}
const PLACE = { set: (app) => app.openView("fit"), food: (app) => app.openView("fit"), habit: (app) => app.openView("habits"), task: (app) => app.openView("tasks"), note: (app) => app.openDaily() };

/** The entries written. -> [{ act, undo, open }] - one that failed has `error` in place of its undo. */
export async function logActs(app, acts) {
  const out = [];
  for (const act of acts) {
    const open = () => PLACE[act.kind](app);
    try { out.push({ act, undo: await logOne(app, act), open }); } catch (e) { out.push({ act, undo: null, open, error: String((e && e.message) || e) }); }
  }
  if (out.some((x) => !x.error)) app.sound("done");
  return out;
}

/** "Today: 4 sets · 620 kcal" - what the day adds up to, when sets or food were logged. */
export async function dayLine(app, acts) {
  const set = acts.some((a) => a.kind === "set" && !a.ago), food = acts.some((a) => a.kind === "food" && !a.ago);
  if (!set && !food) return "";
  const d = (await app.host.fitLoad().catch(() => null)) || {};
  const n = onDay(d.sets, dayKey()).length, f = foodTotals(onDay(d.food, dayKey()));
  return [set ? `${n} set${n === 1 ? "" : "s"} today` : "", food && f.kcal ? `${f.kcal} kcal today` : ""].filter(Boolean).join(" · ");
}
