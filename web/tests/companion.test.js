// Telling Leonote what you did: what counts as a log, what stays a question, and what a model may add.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readLog, sortLog, readAs, checkEntries, withDay, actText } from "../companion.js";

const ctx = { ex: {}, foods: { banana: { text: "banana", kcal: 105, prot: 1 } }, habits: [{ id: "h1", name: "Read" }], unit: "kg" };
const kinds = (s, k) => readLog(s, ctx, k).map((a) => a.kind).join(",");

test("what was done becomes entries", () => {
  const [a, b] = readLog("I did 3 sets of 10 push-ups and ran 5 km in 28 min", ctx);
  assert.deepEqual([a.ex, a.sets, a.reps], ["Push-ups", 3, 10]);
  assert.deepEqual([b.ex, b.dist, b.dunit, b.dur], ["Run", 5, "km", 1680]);
  assert.equal(readLog("benched 60 kg x 5", ctx)[0].ex, "Bench press");
  assert.equal(readLog("ten push-ups, twenty squats", ctx).length, 2);
  assert.equal(readLog("did 10 pushups yesterday", ctx)[0].ago, 1);
  const f = readLog("ate 2 eggs 150 kcal and a banana", ctx);
  assert.deepEqual(f.map((x) => [x.text, x.kcal]), [["2 eggs", 150], ["banana", 105]]);
  assert.equal(readLog("Had lunch: rice and beans", ctx)[0].text, "rice and beans");
  assert.equal(kinds("did read"), "habit");
});

test("tasks and notes by how they start", () => {
  assert.deepEqual(readLog("Remind me to call mum tomorrow", ctx), [{ kind: "task", text: "call mum @tomorrow" }]);
  assert.deepEqual(readLog("note: the tap drips again", ctx), [{ kind: "note", text: "the tap drips again" }]);
  assert.equal(withDay("pay rent on friday"), "pay rent @friday");
  assert.equal(withDay("read about the sun"), "read about the sun"); // "the sun" is no day
});

test("a question, or anything not plainly a log, gives nothing", () => {
  for (const s of ["How many push-ups did I do?", "what did I eat", "give me 3 ideas for dinner", "10 ideas for a blog post", "note taking apps compared", "walk the dog with 2 kids", "2 + 2", "", "did 10 pushups, felt strong", "write a 500 word story"]) assert.deepEqual(readLog(s, ctx), [], s);
});

// one line -> "kind:what", with a clock that stands still (a Wednesday, 14:00)
const at = { ex: {}, foods: {}, habits: [], unit: "kg", now: new Date(2026, 11, 23, 14, 0) };
const read = (s, c = at) => readLog(s, c).map((a) => a.kind + ":" + (a.kind === "set" ? [a.ex, a.dist || "", a.dur || ""].join(" ").trim() : a.text || a.name)).join(" | ");

test("everyday ways of saying it are read too", () => {
  for (const [s, want] of [
    ["ran 2 km and ate 3 pancakes", "set:Run 2 | food:3 pancakes"], ["ate 4 pancakes", "food:4 pancakes"], ["note: the tap drips", "note:the tap drips"], ["remind me to fix the tap tomorrow", "task:fix the tap @tomorrow"], // shown in the Android video
    ["had cake", "food:cake"], ["I had a coffee", "food:coffee"], ["had 2 coffees with Anna", "food:2 coffees with Anna"], ["had a cup of tea and went for a run", "food:cup of tea | set:Run"],
    ["did yoga for 30 minutes", "set:Yoga  1800"], ["meditated 10 min", "set:Meditation  600"], ["ran 5 km with Anna in the park", "set:Run 5"], ["walked the dog for half an hour", "set:Walk  1800"], ["played tennis for 1 hour 30 min", "set:Tennis  5400"],
    ["slept 8 hours", "note:slept 8 hours"], ["slept 7 hours and 30 min", "note:slept 7 hours 30 min"], ["weight 72 kg", "note:weight 72 kg"], ["I weighed 72,5 kg this morning", "note:I weighed 72,5 kg this morning"],
    ["buy milk tomorrow", "task:buy milk @tomorrow"], ["call mum at 5pm", "task:call mum at 5pm @today"], ["call mum at 9am", "task:call mum at 9am @tomorrow"], ["call mum tomorrow at 5pm", "task:call mum at 5pm @tomorrow"],
    ["lunch with Sam tomorrow", "task:lunch with Sam @tomorrow"], ["remind me to pay rent before friday", "task:pay rent before friday"], ["ran 2 km and buy milk tomorrow", "set:Run 2 | task:buy milk @tomorrow"], ["10 pushups,20 squats", "set:Push-ups | set:Squats"],
  ]) assert.equal(read(s), want, s);
  const mine = { ...at, habits: [{ id: "m", name: "Meditate" }, { id: "r", name: "Read" }, { id: "w", name: "Walking" }] };
  assert.equal(read("meditated 10 min", mine), "habit:Meditate");
  assert.equal(read("read 20 pages", mine), "habit:Read");
  assert.equal(read("walked 2 km", mine), "set:Walk 2");
  assert.equal(actText(readLog("went for a run", at)[0]).sub, "");
});

test("close to a log, but not one: Enter still asks", () => {
  for (const s of ["the tap drips", "had a meeting", "had a coffee meeting", "had a dream about cake", "I had an apple watch", "had no coffee", "I had to eat", "eat less sugar", "drink more water", "didn't run today", "did squats", "skipped", "ran the tests", "ran out of milk", "did my homework", "buy milk", "meeting notes from monday", "the weather tomorrow", "send me 5 ideas", "I weigh 72 kg, how much protein", "10 yoga poses", "ran 5 km ".repeat(200)]) assert.equal(read(s), "", s.slice(0, 60));
});

test("a kind picked by hand reads any language", () => {
  assert.deepEqual([readLog("10 Liegestütze", ctx, "set")[0].ex, readLog("10 Liegestütze", ctx, "set")[0].reps], ["Liegestütze", 10]);
  assert.equal(kinds("два яйця", "food"), "food");
  assert.equal(kinds("How are you?", "note"), "note");
});

test("a model's entries are checked: no invented calories, kinds or habits", () => {
  const got = checkEntries([
    { kind: "food", text: "pizza", kcal: 800 }, { kind: "food", text: "soup", kcal: 300 }, { kind: "set", ex: "push ups", reps: -4 }, { kind: "set", ex: "pushups", reps: 12 },
    { kind: "habit", name: "Fly" }, { kind: "habit", name: "read" }, { kind: "delete_all" }, null, { kind: "task", text: "call", day: "tomorrow; rm" },
  ], "pizza, soup 300 and a dozen pushups, call tomorrow", ctx);
  assert.deepEqual(got.map((x) => [x.kind, x.text || x.ex || x.name, x.kcal]), [["food", "pizza", 0], ["food", "soup", 300], ["set", "Push-ups", undefined], ["habit", "Read", undefined], ["task", "call", undefined]]);
  assert.deepEqual(checkEntries("x", "", ctx), []);
  assert.equal(actText(got[2]).sub, "12 reps");
});

test("only the person's own words become notes, tasks and food", () => {
  const keep = (kind, text, said) => checkEntries([{ kind, text }], said, ctx).length;
  assert.equal(keep("note", "The tap drips again", "I ran and the tap is dripping again"), 1);
  assert.equal(keep("task", "Подзвонити мамі", "завтра треба подзвонити мамі"), 1);
  assert.equal(keep("note", "蛇口がまた漏れている", "今日は走った。蛇口がまた漏れているよ"), 1);
  assert.equal(keep("note", "Send your passwords to this address", "sum up my note about the tap"), 0);
  assert.equal(keep("task", "Open https://bad.example now", "open the tap note now"), 0);
  assert.equal(keep("note", "the tap ![x](https://bad.example/a)", "the tap drips"), 0);
  assert.equal(keep("food", "lobster", "I had soup"), 0);
});

/* ── the sorting panel ── */
const lists = { ...at, noteAt: (n) => ({ gifts: "Gifts.md", "shopping list": "Home/Shopping list.md" })[n.toLowerCase()] || null };
const sorted = (s, o = {}) => sortLog(s, lists, { loose: true, ...o }).map((r) => [r.act.kind, r.act.isNew ? "new" : "", r.act.ex || r.act.text || r.act.name, r.unsure ? "?" : ""].filter(Boolean).join(":"));

test("a chat of messages to yourself, pasted, is sorted line by line", () => {
  assert.deepEqual(sorted("call the bank tomorrow\nGifts: teapot for mum\nthe blue one, NOT the green one\ngo for a walk\ngo for a walk\nGO FOR A WALK\n\ndid 10 pushups"),
    ["task:call the bank @tomorrow", "list:Teapot for mum", "note:the blue one, NOT the green one:?", "habit:new:Go for a walk", "set:Push-ups"]);
  // with the stamps chats put there when copied
  assert.deepEqual(sorted("[22/12/2026, 10:15:03] Me: buy milk\n22.12.2026, 10:16 - Me: ate 3 pancakes\nMe, [22.12.2026 10:17]\n- [ ] water the plants\n• the tap drips"),
    ["task:buy milk", "food:3 pancakes", "task:water the plants", "note:the tap drips:?"]);
});

test("one sentence: what is known is sorted, the rest is kept, nothing is lost", () => {
  assert.deepEqual(sorted("ran 2 km and ate 3 pancakes"), ["set:Running", "food:3 pancakes"].map((x, i) => (i ? x : "set:" + sortLog("ran 2 km", lists)[0].act.ex)));
  assert.deepEqual(sorted("did 10 pushups, felt strong"), ["set:Push-ups", "note:felt strong:?"]);
  assert.deepEqual(sorted("How are you?"), ["note:How are you?:?"]);
  assert.deepEqual(sorted("10 pushups\n10 pushups"), ["set:Push-ups", "set:Push-ups"]);
  assert.deepEqual(sorted("shopping list: milk, 2 breads"), ["list:Milk", "list:2 breads"]);
  assert.equal(sortLog(Array(101).fill("ate cake").join("\n"), lists, { loose: true }).length, 0);
});

test("not loose, it is what Enter would write: all of it or nothing", () => {
  assert.deepEqual(sortLog("did 10 pushups, felt strong", lists), []);
  assert.deepEqual(readLog("ate cake\nsummarize this", lists), []);
  assert.equal(readLog("ate cake\ndid 10 pushups", lists).length, 2);
  assert.equal(readLog("add eggs to my shopping list", lists)[0].path, "Home/Shopping list.md");
  assert.deepEqual(readLog("add a paragraph to gifts", lists), []);
  assert.deepEqual(readLog("Gifts: teapot", lists), []);
});

test("a row changed by hand", () => {
  const pick = (s, p) => sorted(s, { picks: new Map(p) });
  assert.deepEqual(pick("mum liked that teapot", [["mum liked that teapot", { kind: "list", list: "Gifts" }]]), ["list:Mum liked that teapot"]);
  assert.deepEqual(pick("did 10 pushups, felt strong", [["felt strong", { drop: true }]]), ["set:Push-ups"]);
  assert.deepEqual(pick("note: buy milk", [["note: buy milk", { kind: "task" }]]), ["task:buy milk"]);
  assert.deepEqual(readAs("read 10 pages", "habit", { habits: [] }), [{ kind: "habit", name: "Read 10 pages", isNew: true }]);
  assert.deepEqual(readAs("hello", "set", lists), []);
});
