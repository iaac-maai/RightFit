// The project's drawings outside the fit check. Run with `npm test`.
import { test } from "node:test";
import assert from "node:assert/strict";
import { askedOffered, band, links, patches, shapeOf, sizeOf } from "./visuals.ts";
import type { PackageRow } from "./types.ts";

const row = (code: string, x: Partial<PackageRow>): PackageRow => ({ code, formNo: `F-${code}`, revision: 0, discipline: "", items: [], files: 1, pages: 1,
  letter: null, label: null, problems: null, questions: null, toConfirm: null, readings: null, reviewedAt: null, ...x });

test("a package's patch takes the reviewer's answer first, then RightFit's draft, on its latest day", () => {
  const ps = patches([
    row("P02", { letter: "B", reviewedAt: "2026-11-20T10:00:00Z", answer: "C", answeredAt: "2026-11-25T09:00:00Z" }),
    row("P01", { letter: "A", reviewedAt: "2026-11-20T10:00:00Z" }),
    row("P03", { importedAt: "2026-11-21T08:00:00Z" }),
  ]);
  assert.deepEqual(ps.map((p) => [p.code, p.day, p.letter, p.draft]), [
    ["P01", "2026-11-20", "A", true], ["P03", "2026-11-21", null, false], ["P02", "2026-11-25", "C", false]]);
});

test("the band runs from the first day to the last, packages of one day stacked", () => {
  const b = band(patches([row("P01", { importedAt: "2026-11-20" }), row("P02", { importedAt: "2026-11-20" }), row("P03", { importedAt: "2026-12-01" })]));
  assert.equal(b.days, 12);
  assert.deepEqual(b.placed.map((p) => [p.col, p.row]), [[0, 0], [0, 1], [11, 0]]);
  assert.equal(b.rows, 2);
});

test("the Sankey's links fill the right stack in order and keep the total", () => {
  const ls = links([{ label: "mains", v: 20 }, { label: "pump", v: 30 }], [{ label: "height", v: 31.5 }, { label: "losses", v: 4.5 }, { label: "tap", v: 14 }]);
  assert.deepEqual(ls.map((l) => [l.from, l.to, l.v]), [[0, 0, 20], [1, 0, 11.5], [1, 1, 4.5], [1, 2, 14]]);
  assert.equal(ls[1].y0, 20); assert.equal(ls[1].y1, 20);
});

test("a product's size is read in the order its unit gives", () => {
  assert.deepEqual(sizeOf("7080 x 1080 x 2240", "mm (L x W x H)"), { L: 7080, W: 1080, H: 2240 });
  assert.deepEqual(sizeOf("1380 x 950 x 370", "mm (H x W x D)"), { L: 950, W: 370, H: 1380 });
  assert.equal(sizeOf("1380 x 950", "mm (H x W)"), null);
  assert.equal(shapeOf(["airflow_supply", "weight"]), "ahu");
  assert.equal(shapeOf(["duty_flow", "duty_head"]), "pump");
});

test("asked against offered pairs each duty with what the product gives", () => {
  const ev = (key: string, what: string, value: number, unit = "m3/h") => ({ key, what, value, unit, source: "", page: 1, quote: null, status: "verified", item: "I1" });
  const v = { results: [{ check: "V1", product: "Set", item: "I1", verdict: "flag", evidence: [ev("duty_flow", "Required flow (form)", 15), ev("flow", "Flow", 12), ev("duty_head", "Required head (form)", 50, "m")] }] } as never;
  assert.deepEqual(askedOffered(v), [{ product: "Set", verdict: "flag", pairs: [{ what: "flow", asked: 15, got: 12, unit: "m3/h" }, { what: "head", asked: 50, got: null, unit: "m" }] }]);
});
