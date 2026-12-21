import { test } from "node:test";
import assert from "node:assert/strict";
import { FRIENDLY, friendly, friendlyError } from "../../src/lib/friendly.ts";

test("every rule is reachable: no earlier, broader rule answers for it", () => {
  for (const [match, text] of FRIENDLY) {
    const msg = [match].flat().join(" ");
    assert.equal(friendly(msg), typeof text === "string" ? text : text(msg), msg);
  }
});

test("a refused task says so, instead of the general permission message", () => {
  const task = friendly('new row violates row-level security policy for table "tasks"');
  const other = friendly('new row violates row-level security policy for table "cases"');
  assert.notEqual(task, other);
  assert.match(task, /task/i);
});

test("a message nobody has worded is passed on; errors that are not Error objects work", () => {
  assert.equal(friendly("something new"), "something new");
  assert.equal(friendlyError({ message: "star_boss_only" }), "Only the boss can star a case.");
  assert.equal(friendlyError("plain text"), "plain text");
});
