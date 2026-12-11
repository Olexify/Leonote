import { test } from "node:test";
import assert from "node:assert";
import { planBreak, workDayMinutes } from "../deskbreak.js";

test("an exercise for several times a day comes up spread over the working day, until done that often", () => {
  const own = [{ ex: "Chin tucks", need: "", reps: 10, perDay: 4 }];
  const base = [{ ex: "Squats", need: "", reps: 10 }];
  const data = { breaks: [], sets: [], ex: {} };
  const at = (hm) => `2026-11-28T${hm}:00.000`;
  const has = (items) => items.some((b) => b.name === "Chin tucks" && b.daily === 4);
  const first = planBreak({ kinds: ["move"], have: [], own, base, defs: {} }, data, at("09:00"));
  assert.ok(has(first), "first break of the day brings it");
  data.breaks.push(...first.map((b) => ({ ...b, done: b.name === "Chin tucks" })));
  assert.ok(!has(planBreak({ kinds: ["move"], have: [], own, base, defs: {} }, data, at("09:30"))), "not again half an hour later (8 h / 4)");
  assert.ok(has(planBreak({ kinds: ["move"], have: [], own, base, defs: {} }, data, at("11:00"))), "back after its share of the day");
  for (const t of ["11:00", "13:00", "15:00"]) data.breaks.push({ id: t, t: at(t), kind: "move", name: "Chin tucks", done: true });
  assert.ok(!has(planBreak({ kinds: ["move"], have: [], own, base, defs: {} }, data, at("17:30"))), "done 4 times: not again today");
  assert.equal(workDayMinutes([], "2026-11-28"), 480);
});
