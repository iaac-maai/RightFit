// The handover addresses (spec/features/pump_passport.md §8): a pump's record address, the one its QR codes hold,
// opens the booklet; the detailed view has its own address; each links to the other.
import assert from "node:assert/strict";
import { test } from "node:test";
import { detailsPath, listPath, parseHandover, recordPath } from "./handover_paths.ts";

const pump = { id: "pr1", code: "P01", item: "P01-1" };

test("the record's address opens the booklet, the default view", () => {
  assert.deepEqual(parseHandover(recordPath("pr1", "P01", "P01-1")), { ...pump, details: false });
  assert.equal(recordPath("pr1", "P01", "P01-1"), "/p/pr1/handover/P01/P01-1"); // unchanged, so printed labels still work
});

test("an old link to the booklet still opens it", () => {
  assert.deepEqual(parseHandover("/p/pr1/handover/P01/P01-1/passport"), { ...pump, details: false });
});

test("links both ways: the detailed view has its own address, and drops back to the booklet's", () => {
  const details = detailsPath("pr1", "P01", "P01-1");
  assert.notEqual(details, recordPath("pr1", "P01", "P01-1"));
  assert.deepEqual(parseHandover(details), { ...pump, details: true });
});

test("the list, and addresses that are not the handover's", () => {
  assert.deepEqual(parseHandover(listPath("pr1")), { id: "pr1", code: undefined, item: undefined, details: false });
  for (const path of ["/p/pr1", "/p/pr1/handover/P01", "/p/pr1/handover/P01/P01-1/other"]) assert.equal(parseHandover(path), null);
});
