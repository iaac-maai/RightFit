// What the handover pages list and show (spec/features/handover_record.md), on made-up data
import assert from "node:assert/strict";
import test from "node:test";
import { APPROVED_ANSWERS, approved, laterRevision, pumpIds, record } from "./handover_rules.ts";

const value = (key: string, status: string, verified_on: string | null = "2026-11-01") =>
  ({ key, what: key, value: `${key}-value`, unit: null, source: "sheet.pdf", page: 2, quote: null, status, checked_by: "R", verified_on });

const review = () => ({
  items: [
    { id: "P01-1", name: "Booster set", brand: "Maker", model: "BS", values: [value("flow", "verified"), value("head", "extracted"), value("power", "unclear")] },
    { id: "P01-2", name: "Air unit", brand: "Maker", model: "AU", values: [value("airflow", "verified")] },
  ],
  documents: [
    { file: "sheet.pdf", type: "Data sheet", pages: 3, status: "verified", matches: [{ item: "P01-1", kind: "exact model", status: "verified" }] },
    { file: "decl.pdf", type: "Declaration", pages: 1, status: "extracted", matches: [{ item: "P01-1", kind: "range only", status: "extracted" }] },
    { file: "air.pdf", type: "Data sheet", pages: 9, status: "verified", matches: [{ item: "P01-2", kind: "exact model", status: "verified" }] },
  ],
});
const FILES = ["air.pdf", "decl.pdf", "form.xls", "sheet.pdf"];
const MIXED = [{ id: "P01-1", family: "pump" }, { id: "P01-2", family: "ahu" }];
const PUMPS = [{ id: "P01-1", family: "pump" }, { id: "P01-2", family: "pump" }];

test("A and B count as approved; C and no answer do not", () => {
  assert.deepEqual([...APPROVED_ANSWERS], ["A", "B"]);
  assert.deepEqual(["A", "B", "C", null, undefined].map(approved), [true, true, false, false, false]);
});

test("only the family pump is a pump: no other family, and no missing one", () => {
  const items = ["pump", "ahu", "outdoor_unit", "dx_kit", "Pump", undefined].map((family, n) => ({ id: `i${n}`, family }));
  assert.deepEqual(pumpIds(items), ["i0"]);
});

test("only confirmed values are shown, and the others are counted", () => {
  const r = record(review(), PUMPS, "P01-1", FILES, "2026-11-20T10:00:00Z")!;
  assert.deepEqual(r.values.map((v) => v.what), ["flow"]);
  assert.equal(r.notShown, 2);
  assert.ok(!JSON.stringify(r).includes("head-value"));
});

test("a product that is not a pump, or does not exist, has no record", () => {
  assert.equal(record(review(), MIXED, "P01-2", FILES, "2026-11-20"), null);
  assert.equal(record(review(), MIXED, "P01-9", FILES, "2026-11-20"), null);
});

test("a mixed form shows only the documents matched to the pump", () => {
  const r = record(review(), MIXED, "P01-1", FILES, "2026-11-20")!;
  assert.deepEqual(r.documents.map((d) => d.file), ["sheet.pdf", "decl.pdf"]);
  assert.deepEqual(r.otherFiles, []);
});

test("a form of pumps only also lists its other files", () => {
  const r = record(review(), PUMPS, "P01-1", FILES, "2026-11-20")!;
  assert.deepEqual(r.otherFiles, ["air.pdf", "form.xls"]);
});

test("an unconfirmed match says so, and its document's kind is not named", () => {
  const [sheet, decl] = record(review(), MIXED, "P01-1", FILES, "2026-11-20")!.documents;
  assert.deepEqual([sheet.confirmed, sheet.type], [true, "Data sheet"]);
  assert.deepEqual([decl.confirmed, decl.type], [false, null]);
});

test("a matched document that is not among the package's files is not linked", () => {
  const r = record(review(), MIXED, "P01-1", ["sheet.pdf"], "2026-11-20")!;
  assert.deepEqual(r.documents.map((d) => d.file), ["sheet.pdf"]);
});

test("values confirmed on a later day than the answer are counted", () => {
  assert.equal(record(review(), PUMPS, "P01-1", FILES, "2026-11-01T18:00:00Z")!.confirmedAfter, 0);
  assert.equal(record(review(), PUMPS, "P01-1", FILES, "2026-10-31T18:00:00Z")!.confirmedAfter, 1);
});

test("a later revision of the same form is found", () => {
  const all = [{ code: "P01", formNo: "IS 1", revision: 0 }, { code: "P02", formNo: "IS 1", revision: 2 },
    { code: "P03", formNo: "IS 1", revision: 1 }, { code: "P04", formNo: "IS 2", revision: 5 }];
  assert.equal(laterRevision(all, all[0])?.code, "P02");
  assert.equal(laterRevision(all, all[1]), null);
});
