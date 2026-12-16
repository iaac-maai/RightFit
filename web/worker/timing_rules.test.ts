// The timing of each package, from the activity log. Run with `npm test`.
import assert from "node:assert/strict";
import { test } from "node:test";
import { clock, median, timingCsv, timings } from "./timing_rules.ts";

const e = (action: string, at: string, detail: Record<string, unknown> = {}) => ({ action, at: `2026-12-09T${at}Z`, detail: { code: "P52", ...detail } });

test("each step of a package is timed from the log", () => {
  const [t] = timings([
    e("package.answered", "10:40:00", { answer: "B" }),
    e("package.added", "10:00:00"),
    e("package.uploaded", "10:00:07", { files: 9 }),
    e("package.read", "10:01:40", { ms: 82_000 }),
    e("review.confirmed", "10:05:00", { readings: 3 }),
    e("review.decided", "10:10:00"),
    e("review.confirmed", "10:30:00"), // after a 20 minute break: the gap is left out of the active time
  ]);
  assert.equal(t.code, "P52");
  assert.equal(t.uploadMs, 7_000);
  assert.equal(t.readMs, 82_000);
  assert.equal(t.changes, 3);
  assert.equal(t.confirmed, 2);
  assert.equal(t.reviewActiveMs, (3 * 60 + 20 + 5 * 60 + 10 * 60) * 1000);
  assert.equal(t.reviewElapsedMs, (38 * 60 + 20) * 1000);
  assert.equal(t.answer, "B");
});

test("a package from the laptop, an old reading or a cleared answer gives no time rather than a guess", () => {
  const [t] = timings([e("package.read", "09:00:00"), e("package.answered", "09:05:00", { answer: "A" }), e("package.answered", "09:06:00", { answer: null })]);
  assert.equal(t.uploadMs, null);
  assert.equal(t.readMs, null);
  assert.equal(t.answer, null);
  assert.equal(timings([e("project.opened", "09:00:00")]).length, 0);
});

test("durations read as people say them; the median and the CSV", () => {
  assert.equal(clock(7_000), "7 s");
  assert.equal(clock(82_000), "1:22");
  assert.equal(clock(3_900_000), "1 h 05");
  assert.equal(clock(null), "—");
  assert.equal(median([3, null, 1, 2]), 2);
  assert.equal(median([1, 4]), 3);
  assert.equal(median([null]), null);
  const [t] = timings([e("package.added", "10:00:00"), e("package.uploaded", "10:00:07")]);
  assert.equal(timingCsv([{ ...t, formNo: "IS 016, pumps" }]).split("\n")[1], 'P52,"IS 016, pumps",2026-12-09T10:00:00Z,7,,,,0,0,,');
});

test("a package read again after its answer keeps the review of the answer, never a negative time", () => {
  const [t] = timings([
    e("package.read", "09:00:00", { ms: 60_000 }),
    e("review.confirmed", "09:02:00"),
    e("package.answered", "09:05:00", { answer: "A" }),
    e("package.read", "13:00:00", { ms: 99_000 }), // Read again, days or hours after the answer
  ]);
  assert.equal(t.readMs, 60_000);
  assert.equal(t.reviewActiveMs, 5 * 60_000);
  const [only] = timings([e("review.confirmed", "09:02:00"), e("package.answered", "09:05:00", { answer: "A" }), e("package.read", "13:00:00", { ms: 99_000 })]);
  assert.equal(only.reviewActiveMs, 3 * 60_000);
});

test("a package read again in the middle of its review keeps the ticks made before", () => {
  const [t] = timings([
    e("package.read", "09:00:00", { ms: 60_000 }),
    e("review.confirmed", "09:10:00"),
    e("package.read", "09:15:00", { ms: 99_000 }),
    e("package.answered", "09:20:00", { answer: "A" }),
  ]);
  assert.equal(t.confirmed, 1);
  assert.equal(t.reviewActiveMs, 20 * 60_000);
});
