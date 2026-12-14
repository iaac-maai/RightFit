// The days a form waited for its answer, against the project's answer time. Run with `npm test`.
import assert from "node:assert/strict";
import { test } from "node:test";
import { daysBetween, validDeadline, wait } from "./deadline_rules.ts";

test("calendar days count every day, working days skip the weekend", () => {
  assert.equal(daysBetween("2026-12-04T15:00:00Z", "2026-12-14", false), 10); // Friday to the Monday after next
  assert.equal(daysBetween("2026-12-04T15:00:00Z", "2026-12-14", true), 6);
  assert.equal(daysBetween("2026-12-14", "2026-12-14", true), 0);
});

test("an open form has days left until the deadline, then it is overdue", () => {
  const d = { days: 14, working: false };
  assert.deepEqual(wait("2026-12-01", null, "2026-12-10", d), { waited: 9, left: 5, overdue: false });
  assert.deepEqual(wait("2026-12-01", null, "2026-12-15", d), { waited: 14, left: 0, overdue: false });
  assert.deepEqual(wait("2026-12-01", null, "2026-12-16", d), { waited: 15, left: -1, overdue: true });
});

test("an answered form keeps how long it took and whether it was late", () => {
  const d = { days: 10, working: true };
  assert.deepEqual(wait("2026-12-01", "2026-12-08", "2026-12-20", d), { waited: 5, left: null, overdue: false });
  assert.equal(wait("2026-11-02", "2026-11-20", "2026-12-20", d)?.overdue, true);
  assert.equal(wait(null, null, "2026-12-20", d), null);
});

test("the answer time is a whole number of days, 1 to 120", () => {
  assert.deepEqual(validDeadline(21, true), { days: 21, working: true });
  for (const bad of [0, 121, 7.5, "14"]) assert.equal(validDeadline(bad, false), null);
  assert.equal(validDeadline(14, "no"), null);
});
