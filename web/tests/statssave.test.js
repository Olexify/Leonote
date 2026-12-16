import { test } from "node:test";
import assert from "node:assert/strict";
import { createStats } from "../stats.js";

test("a running timer writes every half minute, and at once when flushed", (t) => {
  t.mock.timers.enable({ apis: ["setTimeout"] });
  const saved = [];
  const S = createStats({ saveStats: async (d) => { saved.push(d.pomo_total_work_secs); } }, { xp: 0, pomo_total_work_secs: 0 });
  for (let i = 0; i < 50; i++) { S.addFocus("work", 1); t.mock.timers.tick(1000); }
  assert.deepEqual(saved, [30]);
  S.flush();
  assert.deepEqual(saved, [30, 50]);
  S.flush();
  t.mock.timers.tick(60000);
  assert.equal(saved.length, 2); // nothing left to write
});
