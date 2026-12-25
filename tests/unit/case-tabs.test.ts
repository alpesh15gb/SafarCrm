import { test } from "node:test";
import assert from "node:assert/strict";
import { CASE_STATUSES } from "../../src/lib/constants.ts";
import { FOLLOW_UP_STAGES, shownStatus, tabOf } from "../../src/lib/case-tabs.ts";

test("the case list opens on follow-up, and paging does not change that", () => {
  assert.equal(shownStatus({}), "followup");
  assert.equal(shownStatus({ page: "2" }), "followup");
});

test("a search and the dashboard's own lists look through every case", () => {
  assert.equal(shownStatus({ q: "1213" }), "all");
  assert.equal(shownStatus({ quick: "active" }), "all");
  assert.equal(shownStatus({ box: "flight.ticketed" }), "all");
});

test("other links without a stage cover every open case; a chosen stage always wins", () => {
  assert.equal(shownStatus({ quick: "attention" }), "open");
  assert.equal(shownStatus({ staff: "x" }), "open");
  assert.equal(shownStatus({ q: "kenya", status: "booked" }), "booked");
});

test("booked cases are never under Follow-up, and every stage has a tab", () => {
  assert.deepEqual(CASE_STATUSES.filter((s) => tabOf(s) === "followup"), FOLLOW_UP_STAGES);
  assert.equal(tabOf("booked"), "booked");
  assert.equal(tabOf("completed"), "completed");
  assert.equal(tabOf("cancelled"), "all");
  assert.equal(tabOf("open"), "open");
});
