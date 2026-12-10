// Tests for carrying a revision's comments to the next one (carry.ts). Made-up checks.
import assert from "node:assert/strict";
import { test } from "node:test";
import { carry, type View } from "./carry.ts";

const r = (item: string, verdict: string, confirmed: boolean, comment: string | null, check = "C") =>
  ({ key: `${check}|${item}|doc.pdf|R1|code`, check, item, rules: [{ id: "R1" }], verdict, confirmed, comment });

test("each rev 0 comment is resolved, open or left to the reviewer on rev 1", () => {
  const rev0: View = { results: [r("P01-1", "flag", true, "Flow too low."), r("P01-2", "unclear", false, "Head not stated."),
    r("P01-3", "flag", true, "No CE mark.", "D"), r("P01-4", "pass", true, null)],
    ai_findings: [{ title: "x", suggested_comment: "Ask for the curve.", status: "accepted" }, { title: "y", suggested_comment: "No.", status: "rejected" }] };
  const rev1: View = { results: [r("P56-1", "pass", true, null), r("P56-2", "unclear", false, "Head still not stated.")], ai_findings: [] };
  assert.deepEqual(carry(rev0, rev1).map((c) => [c.comment, c.status, c.now]), [
    ["Flow too low.", "resolved", undefined],
    ["Head not stated.", "open", "Head still not stated."],
    ["No CE mark.", "to check", undefined],
    ["Ask for the curve.", "to check", undefined],
  ]);
});

test("a pass on readings not yet confirmed does not resolve the comment", () => {
  const [c] = carry({ results: [r("P01-1", "flag", true, "Flow too low.")], ai_findings: [] }, { results: [r("P56-1", "pass", false, null)], ai_findings: [] });
  assert.equal(c.status, "open");
});
