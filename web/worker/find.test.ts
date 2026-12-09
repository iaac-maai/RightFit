// The finding agent's plain rules (find_rules.ts): what it is asked, and what of its answer is kept
import assert from "node:assert/strict";
import { test } from "node:test";
import { question, toFindings, type Item } from "./find_rules.ts";

const items: Item[] = [{ id: "P01-1", name: "Booster set", brand: "Grundfos", model: "Hydro Multi-E",
  values: [{ key: "application", value: "booster" }, { key: "power", value: 4 }] }];

test("the agent is told the products and only the gaps it can close", () => {
  const q = question(items, [
    { check: "H1", item: "P01-1", would_be: "flag", title: "No approval for drinking water", reason: "none names it" },
    { check: "V1", item: "P01-1", would_be: "flag", title: "Duty point not reached", reason: "x" },
    { check: "D1", item: "P01-1", would_be: "pass", title: "Declaration", reason: "ok" },
  ]);
  assert.match(q, /"application": "booster"/);
  assert.doesNotMatch(q, /"power"/);
  assert.match(q, /No approval for drinking water/);
  assert.doesNotMatch(q, /Duty point|Declaration"/);
});

test("only this package's products and https links are kept, numbered after earlier ones", () => {
  const found = toFindings({ found: [
    { items: ["P01-1", "P99-9"], title: "Aviz sanitar found", finding: "On the maker's site.", suggested_comment: "Attach it.",
      evidence: [{ source: "https://example.com/a.pdf", page: 3, quote: "aviz" }, { source: "http://x", page: 1, quote: "q" }] },
    { items: ["P99-9"], title: "Other", finding: "x" },
  ] }, items, [{ id: "P01-FIND1" }], "P01");
  assert.equal(found.length, 1);
  assert.equal(found[0].id, "P01-FIND2");
  assert.deepEqual(found[0].items, ["P01-1"]);
  assert.deepEqual(found[0].evidence, [{ source: "https://example.com/a.pdf", page: 3, quote: "aviz" }]);
  assert.equal(found[0].status, "suggested");
  assert.throws(() => toFindings({}, items, [], "P01"));
});
