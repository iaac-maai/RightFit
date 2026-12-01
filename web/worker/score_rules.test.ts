// The scoreboard's rules. Run with `npm test`.
import assert from "node:assert/strict";
import { test } from "node:test";
import { scores, secondLooks, streaks } from "./score_rules.ts";

test("a streak counts active days up to today or yesterday; the longest run is kept", () => {
  assert.deepEqual(streaks(["2026-11-20", "2026-11-21", "2026-11-22", "2026-11-29", "2026-11-30"], "2026-12-01"), { streak: 2, longest: 3 });
  assert.deepEqual(streaks(["2026-11-29"], "2026-12-01"), { streak: 0, longest: 1 });
  assert.deepEqual(streaks([], "2026-12-01"), { streak: 0, longest: 0 });
});

test("a second reviewer's decision agrees with or overturns the first, never their own", () => {
  const before = { a: { decision: "kept", decided_by: "Reviewer A" }, b: { decision: "kept", decided_by: "Reviewer A" }, c: { decision: "dismissed", decided_by: "Reviewer B" } };
  assert.deepEqual(secondLooks(before, { a: { decision: "kept" }, b: { decision: "dismissed" }, c: { decision: "kept" }, d: { decision: "kept" } }, "Reviewer B"),
    { "Reviewer A": { agreed: 1, overturned: 1 } });
  assert.deepEqual(secondLooks(before, { a: null }, "Reviewer B"), {});
});

test("scores: problems caught, reviews, uploads, floor freed, accuracy and badges", () => {
  const people = [{ id: "u1", name: "Reviewer A", role: "consultant" }, { id: "u2", name: "Reviewer B", role: "designer" }];
  const log = [
    ...Array.from({ length: 10 }, (_, i) => ({ actor: "u1", action: "package.answered", at: `2026-11-${10 + i}T09:00:00Z`, detail: { code: `P0${i}` } })),
    { actor: "u1", action: "package.answered", at: "2026-11-30T09:00:00Z", detail: { code: "P00" } }, // the same package again
    { actor: "u2", action: "fitcheck.run", at: "2026-11-30T10:00:00Z", detail: { verdict: "FAIL", floor_m2: 3.6 } },
    { actor: "u2", action: "fitcheck.run", at: "2026-12-01T10:00:00Z", detail: { verdict: "pass", freed_m2: 0.66 } },
    { actor: "u2", action: "review.second_look", at: "2026-12-01T11:00:00Z", detail: { of: "u1", agreed: 3, overturned: 1 } },
  ];
  const [ana, bo] = scores(people, log, { u1: 2 }, { "Reviewer A": 5 }, "2026-12-01");
  assert.equal(ana.reviews, 10);
  assert.equal(ana.caught, 5);
  assert.equal(ana.uploads, 2);
  assert.equal(ana.accuracy, 0.75);
  assert.deepEqual(ana.badges, ["first_maf", "ten_reviews"]);
  assert.equal(bo.freedM2, 0.66);
  assert.equal(bo.accuracy, null);
  assert.deepEqual(bo.badges, ["first_clash"]);
  assert.equal(bo.streak, 2);
});
