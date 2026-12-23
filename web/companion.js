// Telling Leonote what you did: "3x10 push-ups and ran 5 km", "ate 2 eggs", "remind me to call mum tomorrow",
// "note: the tap drips again". A line becomes entries in the workout log, the food log, the tasks, the habits, a
// note's checkboxes or today's note. sortLog and readLog are pure and needs no model; a line they cannot read goes to the model in use (the Assistant's
// Home, "Log"), whose answer passes the same checks. Everything logged comes back with its own undo.

import { uuid, localIso, dayKey } from "./util.js";
import { keyOf, wordsToDigits, exerciseName, parseSet, parseFood, setLabel, onDay, foodTotals } from "./fit.js";
import { exerciseInfo, programOn, finishPlanned, reopenPlanned, doneWords } from "./fitprograms.js";
import { parseQuickAdd, parseDateWord } from "./taskstore.js";
import { XP } from "./stats.js";

const QUESTION = /\?\s*$|^(what|how|why|when|who|where|which|can|could|should|would|will|do|does|is|are|am|was|were|show|find|list|explain|tell|give|write|make|create|help|summari[sz]e|translate|plan)\b/i;
const NOTE = /^(?:please\s+)?(?:(?:note|write)\s+(?:that|down)(?:\s+that)?|write (?:this|it) down|remember that|(?:note|diary|journal)\s*:)[\s:,-]*(?=\S)/i;
const TASK = /^(?:please\s+)?(?:remind me (?:to|about)|remember to|don['’]?t (?:let me )?forget(?: (?:to|about))?|(?:i )?(?:need|have) to|add (?:a )?task(?:\s+to)?|(?:todo|to-do|task)\s*:)[\s:,-]*(?=\S)/i;
const ATE = /\b(ate|eaten|eat|drank|drunk|drink|breakfast|lunch|dinner|snack|supper)\b|\b\d+\s*(kcal|cals?|calories)\b/i;
const PAST = { ran: "run", jogged: "jog", walked: "walk", swam: "swim", cycled: "cycling", biked: "cycling", benched: "bench press", squatted: "squats", deadlifted: "deadlift", planked: "plank", rowed: "rows", curled: "curls", skipped: "jump rope", hiked: "hike", danced: "dance", meditated: "meditation", stretched: "stretching", boxed: "boxing", climbed: "climbing" };
// done for a time, but not in the exercise library: counts with a time or distance, or when the words say it was done
const ACTIVITY = { yoga: "Yoga", pilate: "Pilates", meditation: "Meditation", hike: "Hiking", hiking: "Hiking", dance: "Dancing", dancing: "Dancing", boxing: "Boxing", climbing: "Climbing", football: "Football", soccer: "Soccer", basketball: "Basketball", volleyball: "Volleyball", tenni: "Tennis", badminton: "Badminton", skiing: "Skiing", skating: "Skating", surfing: "Surfing", hiit: "HIIT", crossfit: "CrossFit", gym: "Gym" };
const DID = /\b(?:went|did|played|rode|ran|jogged|walked|swam|cycled|biked|hiked|danced|meditated|stretched|boxed|climbed)\b/i;
const NOT = /\b(?:no|not|never|nothing|(?:did|have|had|was)n['’]?t)\b/i;
const PLAN = /\b(?:tomorrow|next week|(?:had|have|want|need|going|trying) to|gonna|should)\b|\b(?:eat|drink)\s+(?:less|more|better|health\w+)\b/i;
// "had ..." is a meal only when what was had is one of these: "had cake", not "had a meeting"
const FOOD = /(?:^|[\s-])(?:\p{L}*(?:cake|berry|berries|bread|burger|melon|wich|wiche)|milkshake|shake|smoothie|coffee|espresso|latte|cappuccino|tea|matcha|cocoa|juice|water|milk|kefir|beer|wine|cider|cocktail|soda|cola|coke|lemonade|egg|omelette|omelet|toast|bagel|croissant|bun|pancake|waffle|crepe|porridge|oatmeal|oat|cereal|granola|muesli|yogurt|yoghurt|cheese|butter|rice|pasta|spaghetti|noodle|ramen|sushi|pizza|kebab|taco|burrito|wrap|salad|soup|borscht|stew|curry|dumpling|pierogi|varenyky|potato|fries|chip|crisp|chicken|beef|pork|steak|ham|bacon|sausage|turkey|fish|salmon|tuna|shrimp|tofu|bean|lentil|hummus|avocado|tomato|cucumber|carrot|broccoli|corn|apple|banana|orange|grape|pear|peach|plum|mango|pineapple|kiwi|cherry|cherries|lemon|fruit|vegetable|veggie|nut|almond|peanut|walnut|chocolate|candy|candies|sweet|cookie|biscuit|donut|doughnut|muffin|brownie|pie|pudding|ice cream|gelato|honey|jam|popcorn)(?:e?s)?$/iu;
const BODY = /^(?:(?:i\s+)?(?:only\s+|just\s+)?slept\s+(?:(?:for|about|around|only)\s+)*\d+(?:[.,]\d+)?\s*(?:h|hrs?|hours?)(?:\s*\d+\s*(?:m|mins?|minutes?))?(?:\s+(?:last night|today|well|badly))*|(?:(?:my\s+)?(?:body\s?)?weight(?:\s+(?:is|was))?|i\s+weigh(?:ed)?|weighed(?:\s+in(?:\s+at)?)?)\s*:?\s*\d+(?:[.,]\d+)?\s*(?:kgs?|kilos?|lbs?|pounds?)(?:\s+(?:today|now|this morning|yesterday))?)$/i;
// something to do, said without "remind me": only with a day or an hour at its end
const TODO = /^(?:please\s+)?(?:(?:i['’]ll|i will|i['’]m going to|i am going to|i must|i should|gonna)\s+\p{L}|(?:buy|call|phone|ring|text|email|send|pay|book|order|return|renew|cancel|submit|post|pick|drop|collect|bring|take|clean|wash|fix|repair|water|feed|cook|visit|meet|go|finish|start|prepare|pack|study|practi[cs]e)\s+\p{L})/iu;
const EVENT = /^(?:(?:an?|the|my)\s+)?(?:\p{L}+\s+)?(?:dentist|doctor|meeting|appointment|interview|exam|haircut|flight|party|breakfast|lunch|dinner)(?:\s+(?:with|at|in|to|for|about)\s.*)?$/iu;
const NOISE = /\b(i|i['’]ve|we|just|have|had|today|yesterday|this|last|morning|afternoon|evening|night|in|about|around|some|then|also|finished|completed|managed)\b/gi;
const WEEKDAY = "(?:mon|tues|wednes|thurs|fri|satur|sun)day";

const clean = (s) => String(s).replace(/\s+/g, " ").replace(/^[\s,.;:–-]+|[\s,;:–-]+$/g, "").trim();
const known = (name, ex) => !!exerciseInfo(name) || !!(ex || {})[keyOf(name)];

const DAY_END = new RegExp(`\\s+(?:(?:on|by|for|this)\\s+)?(today|tonight|tomorrow|next week|${WEEKDAY})(?:\\s+(morning|afternoon|evening|night))?[.!]?$`, "i");
const TIME_END = /\s+at\s+(\d{1,2})(?::(\d{2}))?\s*(am|pm)?[.!]?$/i;
/** The day and hour a line ends with: "call mum tomorrow at 5pm" -> { text: "call mum at 5pm", day: "tomorrow" }.
 *  An hour alone is the next time the clock shows it. "before friday", "next friday" stay as they are. */
function splitWhen(s, now) {
  let rest = s, day = "", part = "", at = "", hour = -1;
  for (let i = 0; i < 2; i++) {
    let m = TIME_END.exec(rest);
    if (m && !at && (m[2] || m[3]) && +m[1] < 24 && +(m[2] || 0) < 60) {
      at = m[0].replace(/[.!]$/, ""); rest = rest.slice(0, m.index);
      hour = (m[3] ? (+m[1] % 12) + (/pm/i.test(m[3]) ? 12 : 0) : +m[1]) + +(m[2] || 0) / 60;
    }
    m = DAY_END.exec(rest);
    if (m && !day && !/\b(?:next|last|every|each|until|till|before|after|since|from|of|about|and|or)$/i.test(rest.slice(0, m.index))) {
      day = m[1].toLowerCase(); part = m[2] ? (/night/i.test(m[2]) ? " at night" : " in the " + m[2].toLowerCase()) : day === "tonight" ? " tonight" : "";
      rest = rest.slice(0, m.index);
    }
  }
  if (!day && at) day = hour > now.getHours() + now.getMinutes() / 60 ? "today" : "tomorrow";
  return { text: rest + part + at, day: day === "tonight" ? "today" : day.replace(" ", "") };
}
/** "call mum tomorrow" -> "call mum @tomorrow", the quick-add's own way of saying a day. */
export const withDay = (s, now = new Date()) => { const w = splitWhen(s, now); return w.day ? `${w.text} @${w.day}` : s; };

function readSet(piece, ctx, any) {
  let s = piece.replace(/(\d+)\s*sets?\s*(?:of|x|×)\s*(\d+)/i, "$1x$2").replace(/(\d+)\s*(?:reps?\s*)?(?:for|in)?\s*(\d+)\s*sets\b/i, "$2x$1");
  s = s.replace(/\b(?:an? hour and a half|1 and a half hours?)\b/gi, "90 min").replace(/\bhalf an hour\b/gi, "30 min").replace(/\ban hour\b/gi, "1 hour")
    .replace(/(\d+)\s*(?:h|hrs?|hours?)\s*(\d+)\s*(?:m|mins?|minutes?)\b/gi, (w, h, m) => `${h * 60 + +m} min`)
    .replace(/\bwent\s+(?:out\s+)?(?:(?:for|on)\s+an?\s+(?:(?:long|short|quick|nice|little|morning|evening)\s+)?|to\s+the\s+(?=gym\b))?/gi, " ").replace(/\bplayed\b/gi, " ")
    .replace(/\brode\s+(?:(?:my|the|a)\s+)?bike\b|\bbike ride\b/gi, "cycling").replace(/\b(walk(?:ed)?)\s+(?:the|my|our)\s+dogs?\b/gi, "$1");
  s = s.replace(/[\p{L}]+/gu, (w) => PAST[w.toLowerCase()] || w);
  const did = DID.test(piece);
  const read = (line) => {
    const p = parseSet(line.replace(NOISE, " "), ctx.ex, ctx.unit);
    if (!p || p.sets > 50 || p.reps > 10000) return null;
    if (any) return /\d/.test(line) ? { kind: "set", ...p } : null;
    const act = !known(p.ex, ctx.ex) && ACTIVITY[keyOf(p.ex)];
    if (act) return p.dur || p.dist || did ? { kind: "set", ...p, ex: act } : null;
    // without a number only what is told by its time or distance: "went for a run", not "did squats"
    return known(p.ex, ctx.ex) && (/\d/.test(line) || (did && ["cardio", "time"].includes((exerciseInfo(p.ex) || {}).kind))) ? { kind: "set", ...p } : null;
  };
  // "ran 5 km with Anna", "in the park": read again without the end that holds no number
  return read(s) || (any ? null : read(s.replace(/\s+(?:with|at|in|to|on|before|after|around|through|along)\s+\D*$/i, "")));
}
function readFood(piece, ctx) {
  const s = clean(piece.replace(/^(?:(?:i\s+)?(?:had|ate)\s+)?(?:for\s+)?(?:breakfast|lunch|dinner|supper|(?:a\s+)?snack)\s*(?:was|:)?\s*/i, "").replace(/\b(i|i['’]ve|we|just|also|then|today|yesterday|this (?:morning|afternoon|evening)|last night|ate|eaten|eat|drank|drunk|had|have)\b/gi, " ").replace(/\b(for|at)\s+(breakfast|lunch|dinner|supper)\b/gi, " "))
    .replace(/^(?:an?|some|and)\s+/i, "");
  const p = s && parseFood(s, ctx.foods);
  return p ? { kind: "food", ...p } : null;
}
/** "had cake", "I had 2 coffees with Anna" - when what was had is a food, by its name or eaten before. */
function readHad(piece, ctx) {
  const f = /^(?:(?:i|we|and|just|also|then|today|yesterday)\s+)*had\s/i.test(piece) && readFood(piece, ctx);
  return f && ((ctx.foods || {})[keyOf(f.text)] || FOOD.test(f.text.split(/\s+(?:with|and|for|on|in|at|from|about)\s/i)[0])) ? f : null;
}
const readTask = (s, now) => ({ kind: "task", text: withDay(clean(s), now) });
/** "buy milk tomorrow", "dentist on friday at 3pm" -> a task; without a day or an hour nothing. */
function readPlan(s, now) {
  const w = splitWhen(s, now);
  return w.day && (TODO.test(w.text) || (w.day !== "today" || TIME_END.test(w.text)) && EVENT.test(w.text)) ? readTask(s, now) : null;
}
const readHabit = (piece, ctx, loose) => {
  let s = piece.replace(/\b(i|i['’]ve|just|did|done|my|today|yesterday|finished|completed)\b/gi, " ");
  let key = keyOf;
  if (loose) { // "meditated 10 min" ticks Meditate, "read 20 pages" ticks Read
    if (!/\d|ed\b|\bdid\b/i.test(piece)) return null;
    s = s.replace(/\b(?:for\s+)?\d+(?:[.,]\d+)?\s*(?:h|hrs?|hours?|m|mins?|minutes?|pages?|chapters?|times?)\b/gi, " ");
    key = (x) => keyOf(x).replace(/(?:ion|ing|ed|e)$/, "");
  }
  const k = key(clean(s));
  const hit = k && (ctx.habits || []).find((x) => key(x.name) === k);
  return hit ? { kind: "habit", id: hit.id, name: hit.name } : null;
};

/** One piece of a line, only if it is plain what it is. `last`: what the piece before it was. */
function readOne(p, ctx, now, last) {
  const task = TASK.exec(p), note = !task && NOTE.exec(p);
  if (task) return readTask(p.slice(task[0].length), now);
  if (note) return { kind: "note", text: clean(p.slice(note[0].length)) };
  const plan = readPlan(p, now);
  if (plan) return plan;
  if (NOT.test(p) || PLAN.test(p)) return null;
  if (BODY.test(p)) return { kind: "note", text: p }; // no log of its own for sleep and weight: the day's note keeps it
  if (ATE.test(p)) return readFood(p, ctx);
  const habit = readHabit(p, ctx), set = !habit && readSet(p, ctx);
  if (habit || (set && known(set.ex, ctx.ex))) return habit || set;
  return readHabit(p, ctx, true) || set || readHad(p, ctx) || (last === "food" ? readFood(p, ctx) : null);
}

export const MAX_LINES = 100; // sorted at once: more is a document, not a list of things said
// what a chat puts around a message when it is copied out: "[22/12/2026, 10:15] Me: ", "22.12.2026, 10:15 - Me: ",
// and a line of its own, "Me, [22.12.2026 10:15]"
const STAMP = /^\u200e?(?:\[\d{1,4}[./-]\d{1,2}[./-]\d{2,4},?\s+\d{1,2}[:.]\d{2}(?:[:.]\d{2})?(?:\s*[ap]\.?m\.?)?\]|\d{1,4}[./-]\d{1,2}[./-]\d{2,4},?\s+\d{1,2}:\d{2}(?::\d{2})?(?:\s*[ap]\.?m\.?)?\s+-)\s+[^:]{1,40}:\s+/iu;
const STAMP_LINE = /^[^,]{1,40},\s*\[\d{1,2}\.\d{1,2}\.\d{2,4},?\s+\d{1,2}:\d{2}(?::\d{2})?\]$/;
/** The things said in a text of several lines: without a chat's time stamps, bullets and empty lines. */
export const linesOf = (text) => String(text).split(/\r?\n/).map((l) => l.trim().replace(STAMP, "").replace(/^(?:[-*•]\s+)?\[ \]\s+/, "task: ").replace(/^[-*•]\s+/, "")).filter((l) => clean(l) && !STAMP_LINE.test(l));

const HABIT = /^(?:new\s+)?habit\s*:\s*(?=\S)/i;
const title = (s) => s.charAt(0).toUpperCase() + s.slice(1);
/** A habit by its name: the one there is, done today - or a new one. */
const asHabit = (s, ctx) => { const name = clean(s.replace(HABIT, "")); return readHabit(name, ctx) || (name ? { kind: "habit", name: title(name).slice(0, 80), isNew: true } : null); };
/** "Shopping: milk, bread" -> a checkbox for each in the note Shopping. `any`: the note may be a new one. */
function readList(s, ctx, any) {
  const m = /^([^:\n]{1,60}):\s+(\S.*)$/.exec(s);
  const name = m && clean(m[1]), path = name && ctx.noteAt ? ctx.noteAt(name) : null;
  return name && (path || any) ? listOf(m[2], name, path) : [];
}
const listOf = (s, name, path) => s.split(/\s*,\s+/).map(clean).filter(Boolean).map((x) => ({ kind: "list", text: title(x), name, path: path || null }));
/** "add eggs to my shopping list" - only for a note that is there. */
function readAdd(s, ctx, any) {
  const m = /^(?:please\s+)?(?:add|put)\s+(.+?)\s+(?:to|on|in|into)\s+(?:my\s+|the\s+|our\s+)?(.{1,60}?)(\s+list)?[.!]?$/i.exec(s);
  if (!m || !ctx.noteAt || !(m[3] || any)) return [];
  const name = [m[2] + (m[3] || ""), m[2]].find((n) => ctx.noteAt(n));
  return name ? listOf(m[1], title(name), ctx.noteAt(name)) : [];
}

/**
 * What a text says was done. `ctx`: { ex, foods, habits, unit, now, noteAt } - the exercises and foods seen before, the
 * habits, and which note has a name.
 * `kind` (set | food | habit | task | list | note) reads all of it as that, in any language; without it only what is
 * plainly a log is one - a question, or a piece that is not understood, gives nothing.
 * -> [{ kind: "set" | "food" | "habit" | "task" | "list" | "note", ..., ago }]
 */
export function readLog(text, ctx = {}, kind = "") {
  const rows = readRows(text, ctx, kind);
  return rows.every((r) => r.act) ? rows.map((r) => r.act) : [];
}
/** The same, piece by piece: [{ raw, act }], act null where a piece is not understood. */
function readRows(text, ctx, kind) {
  const lines = linesOf(text);
  if (lines.length > 1 && kind !== "note" && (kind || !(TASK.test(lines[0]) || NOTE.test(lines[0])))) {
    if (lines.length > MAX_LINES) return [];
    const all = lines.map((l) => readLine(l, ctx, kind));
    return all.some((x) => !x.length) ? [] : all.flat();
  }
  return readLine(lines.length === 1 ? lines[0] : text, ctx, kind);
}
function readLine(text, ctx, kind) {
  const t = clean(text), whole = (acts) => acts.filter(Boolean).map((act) => ({ raw: t, act }));
  if (!t) return [];
  if (kind === "note") return whole([{ kind, text: t }]);
  if (kind === "habit") return whole([asHabit(t, ctx)]);
  if (kind === "list") return whole(readList(t, ctx, true));
  const now = ctx.now || new Date();
  if (kind === "task") return whole([readTask(t, now)]);
  if (!kind) {
    const task = TASK.exec(t);
    if (task && !/\?\s*$/.test(t)) return whole([readTask(t.slice(task[0].length), now)]);
    const note = NOTE.exec(t);
    if (note) return whole([{ kind: "note", text: clean(t.slice(note[0].length)) }]);
    if (HABIT.test(t)) return whole([asHabit(t, ctx)]);
    if (QUESTION.test(t)) return [];
    const plan = readPlan(t, now);
    if (plan) return whole([plan]);
    if (t.length > 1000) return []; // a pasted page is no log, and this runs at every key
    const add = readAdd(t, ctx);
    if (add.length) return whole(add);
  }
  const ago = /\b(yesterday|last night)\b/i.test(t) ? 1 : 0;
  // pieces: at commas and full stops, and at an "and" with a new count, food or verb after it
  const verbs = [...Object.keys(PAST), "ate", "drank", "did", "had", "went", "played", "rode", "slept", "weighed", "i", "an?", "some", "remind me", "need to", "note:?", "buy", "call", "pay", "book", "send"].join("|");
  const pieces = wordsToDigits(t).replace(/(\d\s*(?:h|hrs?|hours?))\s+and\s+(?=\d+\s*m)/gi, "$1 ").split(new RegExp(`\\s*(?:;|(?<!\\d),|,(?!\\d{1,2}\\s*(?:kgs?|km|k|lbs?|h|hrs?|hours?)\\b)|\\.(?!\\d)|\\b(?:and then|then|and|plus)\\b(?=\\s+(?:\\d|(?:${verbs})\\b)))\\s*`, "i")).map(clean).filter(Boolean);
  let last = "";
  return pieces.map((p) => {
    const a = kind === "set" ? readSet(p, ctx, true) : kind === "food" ? readFood(p, ctx)
      : readOne(p, ctx, now, last);
    last = a ? a.kind : "";
    return { raw: pieces.length > 1 ? p : t, act: a && ago && (a.kind === "set" || a.kind === "food" || a.kind === "habit") ? { ...a, ago } : a };
  });
}

/** A piece read as the kind picked for it by hand. `kind`: set | food | habit | task | list | note; `list`: a note's name. */
export function readAs(raw, kind, ctx = {}, list = "") {
  const s = clean(raw.replace(TASK, "").replace(NOTE, "").replace(HABIT, ""));
  if (kind !== "list") return readLog(s, ctx, kind);
  const own = readList(s, ctx, !list);
  return own.length ? own : list ? [{ kind, text: title(s), name: list, path: (ctx.noteAt && ctx.noteAt(list)) || null }] : [];
}

/**
 * A text sorted into rows, for showing before anything is written: [{ raw, act, unsure, times }].
 * `loose`: nothing is left out - what no rule knows is a line for today's note (`unsure`), a thing to do needs no
 * day, and something said three times is a habit. Not loose: the same as readLog. `picks`: Map(raw -> { kind, list,
 * drop }), what was changed by hand.
 */
export function sortLog(text, ctx = {}, { kind = "", loose = false, picks = new Map() } = {}) {
  let rows = [];
  if (!loose) { rows = readRows(text, ctx, kind); if (!rows.every((r) => r.act)) return []; }
  else {
    const lines = linesOf(text);
    if (lines.length > MAX_LINES) return [];
    for (const l of lines) {
      const list = [...readList(l, ctx), ...readAdd(l, ctx, true)];
      const parts = list.length ? list.map((act) => ({ raw: clean(l), act })) : readLine(l, ctx, "");
      if (!parts.some((p) => p.act)) { rows.push({ raw: clean(l), act: null }); continue; }
      // pieces side by side that were not understood are one: "the blue one, NOT the green one"
      let open = null;
      for (const p of parts) {
        if (p.act) { rows.push(p); open = null; }
        else if (open) open.raw += ", " + p.raw;
        else rows.push((open = { ...p }));
      }
    }
    const seen = new Map();
    rows = rows.filter((r) => {
      if (r.act && r.act.kind !== "task" && r.act.kind !== "note") return true; // two sets of ten are two sets
      const k = r.raw.toLowerCase().replace(/[.!]+$/, ""), first = seen.get(k);
      if (first) { first.times++; return false; }
      r.times = 1;
      seen.set(k, r);
      return true;
    });
    const now = ctx.now || new Date();
    for (const r of rows) {
      if (r.times > 2 && !(r.act && /@/.test(r.act.text))) r.act = asHabit(r.raw.replace(TASK, "").toLowerCase(), ctx);
      if (r.act) continue;
      if (TODO.test(r.raw) && !/\?\s*$/.test(r.raw)) r.act = readTask(r.raw, now);
      else { r.act = { kind: "note", text: r.raw }; r.unsure = true; }
    }
  }
  if (!picks.size) return rows;
  return rows.flatMap((r) => {
    const p = picks.get(r.raw);
    if (!p) return [r];
    if (p.drop) return [];
    const acts = p.act ? [p.act] : readAs(r.raw, p.kind, ctx, p.list);
    return acts.length ? acts.map((act) => ({ raw: r.raw, act })) : [r];
  });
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
  return { ex: fit.ex || {}, foods: fit.foods || {}, habits: ((app.habits || {}).habits || []).filter((x) => x && x.name && !x.archived), unit: app.settings.fitUnit === "lb" ? "lb" : "kg",
    noteAt: (name) => app.vault.resolve(name), today: { sets: onDay(fit.sets, dayKey()).length, foods: onDay(fit.food, dayKey()).length, kcal: foodTotals(onDay(fit.food, dayKey())).kcal } };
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
  const when = a.ago ? "Yesterday" : "";
  const join = (...x) => x.filter(Boolean).join(" · ");
  // "went for a run" is kept as one; "1 reps" would say nothing
  if (a.kind === "set") return { icon: "dumbbell", label: a.ex, sub: join(a.sets === 1 && a.reps === 1 && !a.w && !a.dist && !a.dur ? "" : (a.sets > 1 ? `${a.sets} × ` : "") + setLabel(a), when) };
  if (a.kind === "food") return { icon: "apple", label: a.text, sub: join(a.kcal ? `${a.kcal} kcal` : "", a.prot ? `${a.prot} g protein` : "", when) };
  if (a.kind === "habit") return { icon: "flame", label: a.name, sub: join(a.isNew ? "New habit" : "Habit done", when) };
  if (a.kind === "list") return { icon: "list", label: a.text, sub: a.path ? a.name : `${a.name} · New note` };
  if (a.kind === "task") { const p = parseQuickAdd(a.text); return { icon: "checkSquare", label: p.text, sub: join("Task", p.priority ? { high: "High", medium: "Medium", low: "Low" }[p.priority] : "", p.due_date ? new Date(p.due_date + "T00:00").toLocaleDateString(undefined, { weekday: "short", day: "numeric", month: "short" }) : "") }; }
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
  if (a.kind === "habit" && a.isNew) {
    const id = app.addHabit(a.name);
    return () => app.dropHabit(id);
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
  if (a.kind === "list") return app.appendToNote(a.path || a.name, `- [ ] ${a.text}`);
  return app.appendToDaily(a.text.replace(/\s*\n\s*/g, " "));
}
const PLACE = { set: (app) => app.openView("fit"), food: (app) => app.openView("fit"), habit: (app) => app.openView("habits"), task: (app) => app.openView("tasks"), note: (app) => app.openDaily(), list: (app, a) => { const p = app.vault.resolve(a.path || a.name); if (p) app.openNote(p); } };

/** The entries written. -> [{ act, undo, open }] - one that failed has `error` in place of its undo. */
export async function logActs(app, acts) {
  const out = [];
  for (const act of acts) {
    const open = () => PLACE[act.kind](app, act);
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
