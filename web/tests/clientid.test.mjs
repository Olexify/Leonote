import { test } from "node:test";
import assert from "node:assert";
import { clientIdProblem } from "../ytaccount.js";

test("a Google Client ID is checked before the browser opens", () => {
  const ok = "123456789012-abcdefghijklmnop0123456789abcdef.apps.googleusercontent.com";
  assert.equal(clientIdProblem(ok), "");
  assert.match(clientIdProblem("GOCSPX-xyz"), /Client secret/);
  assert.ok(clientIdProblem("my-project-123"));
  assert.ok(clientIdProblem(""));
  assert.ok(clientIdProblem(ok.slice(0, -5)));
});
