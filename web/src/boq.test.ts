// Tests for the search and filters of the BOQ page. Run with `npm test`.
import assert from "node:assert/strict";
import { test } from "node:test";
import { NO_FILTERS, fromQuery, marked, parseSearch, plain, shows, toQuery } from "./boq.ts";
import type { BoqLine } from "./types.ts";
import type { Entry } from "../worker/register.ts";

const line = (over: Partial<BoqLine>): BoqLine => ({
  file: "a.xls", sheet: "4.2 Apa", row: 9, nr: "D.S.1.2", text: "Țeavă PP-R pentru apă rece, PN 10 / Dimensiuni: Φ 25x3,5mm (DN 20)",
  unit: "m", qty: 125, producer: "X", standards: null, section: "D.S.1 Alimentare cu apa", ...over,
});
const none: Entry = { status: "none", forms: [] };
const find = (q: string, l = line({}), e = none) => shows(l, e, { ...NO_FILTERS, q }, parseSearch(q));

test("the search reads the BOQ however it was written", () => {
  assert.equal(plain("Țeavă  Ø 25 DN 20, 2,5"), "teava ø25 dn20, 2.5");
  assert.ok(find("teava apa rece"));            // no diacritics, every word
  assert.ok(find("ø25x3.5"));                    // Φ typed as Ø, 3,5 typed as 3.5
  assert.ok(find("dn20 pn10"));                  // with or without the space
  assert.ok(find('"apa rece"'));                 // words kept together
  assert.ok(!find('"rece apa"'));
  assert.ok(!find("teava -pp-r"));               // a word left out
  assert.ok(find("alimentare"));                 // the section counts
  assert.ok(find("p07", line({}), { status: "submitted", forms: [{ form: "P07 rev 0", how: "read", answer: null }] }));
});

test("the filters, and a quantity of 0 hidden unless asked for", () => {
  const zero = line({ qty: 0 });
  assert.ok(!shows(zero, none, NO_FILTERS, parseSearch("")));
  assert.ok(shows(zero, none, { ...NO_FILTERS, zero: true }, parseSearch("")));
  assert.ok(shows(line({ qty: null }), none, NO_FILTERS, parseSearch("")));   // no quantity column is not 0
  assert.ok(!shows(line({}), none, { ...NO_FILTERS, sheet: "T03" }, parseSearch("")));
  assert.ok(!shows(line({}), none, { ...NO_FILTERS, status: "approved" }, parseSearch("")));
  assert.ok(shows(line({}), none, { ...NO_FILTERS, section: "D.S.1 Alimentare cu apa" }, parseSearch("")));
});

test("the filters go into the address and back", () => {
  const f = { ...NO_FILTERS, q: "robinet dn50", sheet: "IS06 Echipamente", status: "none" as const, zero: true };
  assert.deepEqual(fromQuery(toQuery(f)), f);
  assert.equal(toQuery(NO_FILTERS), "");
});

test("the searched words are marked in the text", () => {
  assert.deepEqual(marked("Țeavă PP-R", ["teava"]), [{ part: "Țeavă", hit: true }, { part: " PP-R", hit: false }]);
  assert.deepEqual(marked("abc", []), [{ part: "abc", hit: false }]);
});
