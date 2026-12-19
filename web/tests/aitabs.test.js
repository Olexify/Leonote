import { test } from "node:test";
import assert from "node:assert/strict";
import { chatHit } from "../aitabs.js";
import { byLikeliest, boxMode } from "../aiquick.js";

test("chatHit: title, words said, nothing", () => {
  const t = { title: "Osaka trip", msgs: [{ role: "user", content: "plan it" }, { role: "assistant", content: [{ type: "text", text: "Day one: walk around Dotonbori at night" }] }] };
  assert.equal(chatHit(t, ""), "");
  assert.equal(chatHit(t, "osaka"), "");
  assert.match(chatHit(t, "dotonbori"), /Dotonbori at night/);
  assert.equal(chatHit(t, "kyoto"), null);
});

test("the quick box: a skill never allowed here does not sort above asking the chat", () => {
  const out = [{ id: "ask", p: 0.2 }, { id: "skill:new", p: 0.7 }, { id: "skill:ok", p: 0.5 }];
  const order = out.sort(byLikeliest(0.2, new Set(["skill:new"]))).map((x) => x.id);
  assert.deepEqual(order, ["skill:ok", "ask", "skill:new"]);
});

test("the composer's picks: / only at the very start, @ after a space, and an address is not one", async () => {
  const { pickToken, tasksIn } = await import("../aiview.js");
  assert.deepEqual(pickToken("/sum"), { kind: "/", q: "sum", from: 0 });
  assert.equal(pickToken("a /sum"), null);
  assert.deepEqual(pickToken("see @My No"), { kind: "@", q: "my no", from: 4 });
  assert.deepEqual(pickToken("@"), { kind: "@", q: "", from: 0 });
  assert.equal(pickToken("me@mail.com"), null);
  assert.deepEqual(tasksIn("- [ ] **Call** Ann\n- [x] done\n  * [ ] buy milk\ntext"), ["Call Ann", "buy milk"]);
});

test("the AI box: + a task, / a command, @ a note to add at the caret, else anything", () => {
  assert.deepEqual(boxMode("+ buy milk @fri"), { kind: "task", q: "buy milk @fri" });
  assert.equal(boxMode("+1 for this").kind, "any");
  assert.deepEqual(boxMode("/sum"), { kind: "command", q: "sum", from: 0 });
  assert.deepEqual(boxMode("compare @tri with it", 12), { kind: "add", q: "tri", from: 8 });
  assert.equal(boxMode("  ").kind, "empty");
});

test("archiving: a chat leaves the settings only once its file is written, and comes back as it was", async () => {
  const { putAway, tidyClosed, fromFile, overdue } = await import("../aichats.js");
  const wrote = [];
  const chat = (id) => ({ id, title: id, msgs: [{ role: "user", content: id }], group: "g1", at: 1 });
  const app = { settings: { aiThreadGroups: [{ id: "g1", name: "Trip", color: "blue" }], aiThreadsClosed: Array.from({ length: 32 }, (_, i) => chat("c" + i)) },
    setSetting(k, v) { this.settings[k] = v; }, host: { chatWrite: async (c) => { if (c.id === "c31") throw new Error("disk full"); wrote.push(c); } } };
  const warn = console.warn; console.warn = () => {};
  await tidyClosed(app);
  console.warn = warn;
  assert.deepEqual(wrote.map((c) => c.id), ["c30"]);
  assert.equal(app.settings.aiThreadsClosed.length, 31); // c31 could not be written: still here
  assert.ok(app.settings.aiThreadsClosed.some((t) => t.id === "c31"));
  assert.equal(wrote[0].groupInfo.name, "Trip");
  assert.deepEqual(fromFile({ ...wrote[0], size: 9 }), chat("c30"));
  await putAway(app, [chat("c0")], { deletedAt: 5 });
  assert.equal(wrote[1].deletedAt, 5);
  const day = 86400000;
  assert.deepEqual(overdue([{ id: "a", deletedAt: 1 }, { id: "b", deletedAt: 31 * day }, { id: "c", archivedAt: 1 }], 30, 32 * day).map((x) => x.id), ["a"]);
  assert.deepEqual(overdue([{ id: "a", deletedAt: 1 }], 0, 99 * day), []);
});
