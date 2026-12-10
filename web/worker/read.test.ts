// Reading a package online (read_rules.ts): which files the reader takes, and the AI's answer as the JSON object alone
import assert from "node:assert/strict";
import { test } from "node:test";
import { answerOf, keepConfirmed, sortFiles } from "./read_rules.ts";

test("the reader takes the PDFs page by page and the .xls files as the form", () => {
  assert.deepEqual(sortFiles(["b.pdf", "Form.XLS", "a.PDF", "photo.jpg", "list.xlsx"]),
    { pdfs: ["a.PDF", "b.pdf"], forms: ["Form.XLS"] });
});

test("an answer in a code fence gives the same object, anything else is refused", () => {
  assert.deepEqual(answerOf('```json\n{"items": []}\n```'), { items: [] });
  assert.deepEqual(answerOf(' {"items": []} '), { items: [] });
  assert.throws(() => answerOf("Here is the reading: {}"));
});

test("Read again keeps a confirmation only where the new reading says the same", () => {
  const ok = { status: "verified", checked_by: "a reviewer", verified_on: "2026-12-10" };
  const old = {
    items: [{ id: "i1", family: "pump", model: "MAGNA3 40-60 F", values: { head: { value: 5, unit: "mCA", ...ok }, flow: { value: 11, unit: "m³/h", ...ok } } }],
    documents: [{ file: "a.pdf", doc_type: "data_sheet", ...ok }, { file: "b.pdf", doc_type: "manual", ...ok }],
  };
  const now = {
    items: [{ id: "i2", family: "pump", model: "MAGNA3 40-60 F", values: { head: { value: 5, unit: "mCA", status: "extracted" }, flow: { value: 10.8, unit: "m³/h", status: "extracted" } } }],
    documents: [{ file: "a.pdf", doc_type: "data_sheet", status: "extracted" }, { file: "b.pdf", doc_type: "other", status: "extracted" }],
  };
  keepConfirmed(old, now);
  assert.equal(now.items[0].values.head.status, "verified");
  assert.equal((now.items[0].values.head as Record<string, unknown>).checked_by, "a reviewer");
  assert.equal(now.items[0].values.flow.status, "extracted");
  assert.equal(now.documents[0].status, "verified");
  assert.equal(now.documents[1].status, "extracted");
});
