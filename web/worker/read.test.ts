// Reading a package online (read_rules.ts): which files the reader takes, and the AI's answer as the JSON object alone
import assert from "node:assert/strict";
import { test } from "node:test";
import { answerOf, fillMissing, keepConfirmed, sortFiles } from "./read_rules.ts";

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

test("an .xlsx BOQ opens as its sheets' rows, cells at their columns", async () => {
  const { zipSync, strToU8 } = await import("fflate");
  const { xlsxSheets } = await import("./xlsx.ts");
  const bytes = zipSync({
    "xl/workbook.xml": strToU8('<workbook><sheets><sheet name="IS06 &amp; T01" sheetId="1" r:id="rId1"/></sheets></workbook>'),
    "xl/_rels/workbook.xml.rels": strToU8('<Relationships><Relationship Id="rId1" Target="worksheets/sheet1.xml"/></Relationships>'),
    "xl/sharedStrings.xml": strToU8('<sst><si><t>Pompa</t></si><si><r><t>Q=11 </t></r><r><t xml:space="preserve">mc/h</t></r></si></sst>'),
    "xl/worksheets/sheet1.xml": strToU8('<worksheet><sheetData><row r="1"><c r="A1" t="s"><v>0</v></c><c r="C1"><v>2.5</v></c></row>'
      + '<row r="3"><c r="B3" t="s"><v>1</v></c><c r="D3" t="inlineStr"><is><t>buc</t></is></c></row></sheetData></worksheet>'),
  });
  assert.deepEqual(xlsxSheets(bytes), [["IS06 & T01", [["Pompa", null, 2.5], [], [null, "Q=11 mc/h", null, "buc"]]]]);
});

test("a package with its answer, read again, keeps what it had and only takes the values it never had", () => {
  const old = { items: [{ id: "P01-1", family: "pump", model: "CME", values: {
    flow: { value: 15, unit: "m3/h", status: "verified" }, weight: { value: null, status: "unclear" } } }], documents: [] };
  const now = { items: [{ id: "X", family: "pump", model: "CME", values: {
    flow: { value: 16, unit: "m3/h", status: "extracted" }, weight: { value: 180, unit: "kg", status: "extracted" },
    dimensions: { value: "1200 x 650 x 1100", unit: "mm (L x W x H)", status: "extracted" } } }], documents: [] };
  const got = fillMissing(old, now).items[0].values;
  assert.deepEqual(got.flow, { value: 15, unit: "m3/h", status: "verified" });
  assert.equal(got.weight.value, 180);
  assert.equal(got.dimensions.status, "extracted");
});
