// Tests for what a right click on a package offers. Run with `npm test`.
import assert from "node:assert/strict";
import { test } from "node:test";
import { boqOfForm, packageActions } from "./menu.ts";
import { NO_FILTERS, fromQuery, parseSearch, shows } from "./boq.ts";
import type { BoqLine, PackageRow } from "./types.ts";

const row = (over: Partial<PackageRow>): PackageRow => ({
  code: "P01", formNo: "IS 015", revision: 0, discipline: "Plumbing", items: [], files: 3, pages: 30, letter: "B", label: null,
  problems: 2, questions: 0, toConfirm: 0, readings: 10, reviewedAt: null, ...over,
});

test("a person who may not change anything only opens, copies and looks", () => {
  assert.deepEqual(packageActions(row({}), false), ["open", "newTab", "copyForm", "copyLink", "-", "boq", "answerForm"]);
  assert.ok(!packageActions(row({ letter: null }), false).includes("answerForm")); // no draft, no answer form
});

test("a reviewer records the answer and corrects the form only on a read package", () => {
  const a = packageActions(row({}), true);
  for (const x of ["answerA", "answerB", "answerC", "correct"] as const) assert.ok(a.includes(x));
  assert.ok(!a.includes("answerClear"));
  assert.ok(packageActions(row({ answer: "A" }), true).includes("answerClear"));
  assert.ok(!packageActions(row({ letter: null }), true).includes("answerA"));
});

test("read and delete come only where the server allows them", () => {
  assert.ok(!packageActions(row({}), true).includes("delete"));
  const a = packageActions(row({ mayRead: true, mayDelete: true }), false);
  assert.deepEqual(a.slice(-3), ["-", "read", "delete"]);
});

test("the BOQ link finds the lines the form covers", () => {
  const f = fromQuery(boqOfForm("x", "IS 015").split("?")[1]);
  const line = { file: "a.xls", sheet: "S", row: 1, nr: "1", text: "Grup pompare", unit: "buc", qty: 1, producer: null, standards: null, section: null } as BoqLine;
  assert.ok(shows(line, { status: "submitted", forms: [{ form: "IS 015" }] } as never, { ...NO_FILTERS, q: f.q }, parseSearch(f.q)));
  assert.ok(!shows(line, { status: "none", forms: [] }, { ...NO_FILTERS, q: f.q }, parseSearch(f.q)));
});
