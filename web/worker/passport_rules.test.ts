// The pump passport's fields, validation and who may do what (spec/features/pump_passport.md)
import assert from "node:assert/strict";
import test from "node:test";
import { opensHandover } from "./handover_rules.ts";
import { check, mayConfirm, mayEnter, SECTIONS, view, type Entry } from "./passport_rules.ts";
import { ROLES } from "./roles.ts";

const who = (may: (role: (typeof ROLES)[number]) => boolean) => ROLES.filter(may);

test("who enters and who confirms each section", () => {
  assert.deepEqual(who((r) => mayEnter(r, "delivery")), ["consultant", "site_supervisor", "contractor"]);
  assert.deepEqual(who((r) => mayEnter(r, "installation")), ["consultant", "site_supervisor", "contractor"]);
  assert.deepEqual(who((r) => mayEnter(r, "manufacturer")), ["consultant", "contractor"]);
  assert.deepEqual(who((r) => mayEnter(r, "warranty")), ["consultant", "contractor"]);
  assert.deepEqual(who(mayConfirm), ["consultant", "designer", "site_supervisor", "client"]);
});

test("the menu opens the handover pages for the contractor and the reviewers, so everyone who enters reaches them", () => {
  assert.deepEqual(who(opensHandover), ["consultant", "designer", "site_supervisor", "client", "contractor"]);
  for (const s of SECTIONS) for (const r of who((r) => mayEnter(r, s.id))) assert.ok(opensHandover(r), r);
});

test("the fields: no identity yet, and the warranty is two dates", () => {
  assert.deepEqual(SECTIONS.map((s) => s.id), ["manufacturer", "delivery", "installation", "warranty"]);
  assert.deepEqual(SECTIONS.find((s) => s.id === "warranty")!.fields.map((f) => [f.id, f.type]), [["warranty_start", "date"], ["warranty_end", "date"]]);
});

test("values are trimmed and checked", () => {
  assert.deepEqual(check("delivery", { delivered_on: "2026-12-01", supplied_by: "  Maker \n SRL " }, {}),
    { values: { delivered_on: "2026-12-01", supplied_by: "Maker SRL" } });
  assert.deepEqual(check("delivery", { delivered_on: "" }, {}), { values: { delivered_on: "" } });
  for (const [section, values] of [
    ["delivery", { delivered_on: "1 Dec" }], ["delivery", { delivered_on: "2026-02-30" }], ["delivery", { serial: "1" }],
    ["delivery", { location: "x" }], ["delivery", { supplied_by: "x".repeat(201) }], ["delivery", { supplied_by: 5 }],
    ["identity", { serial_number: "1" }], ["delivery", null], ["delivery", {}],
  ] as const) assert.ok("error" in check(section, values, {}), JSON.stringify(values));
});

test("a warranty does not end before it starts, also against the date already recorded", () => {
  assert.ok("error" in check("warranty", { warranty_start: "2026-12-02", warranty_end: "2026-12-01" }, {}));
  assert.ok("error" in check("warranty", { warranty_end: "2026-01-01" }, { warranty_start: "2026-12-01" }));
  assert.ok("values" in check("warranty", { warranty_end: "2028-12-01" }, { warranty_start: "2026-12-01" }));
});

const row = (id: number, field: string, value: string, more: Partial<Entry> = {}): Entry =>
  ({ id, unit: 1, field, value, product: "P · M", recordedById: "u1", recordedBy: "One", recordedAt: "2026-12-03", confirmedAt: null, confirmedBy: null, ...more });

test("the newest row is the value; an emptied one is not entered", () => {
  const v = view([row(1, "supplied_by", "Old"), row(2, "supplied_by", "New"), row(3, "delivery_note", "7"), row(4, "delivery_note", "")],
    "contractor", "u2", true, "P · M");
  const delivery = v.sections.find((s) => s.id === "delivery")!;
  assert.deepEqual(delivery.fields.map((f) => f.entry?.value ?? null), [null, "New", null]);
  assert.equal(v.productChanged, false);
});

test("what may be done: nothing new once not approved, and nobody confirms their own value", () => {
  const rows = [row(1, "supplied_by", "X"), row(2, "delivery_note", "7", { recordedById: "u2" })];
  const of = (role: "consultant" | "client", userId: string, approved: boolean) =>
    view(rows, role, userId, approved, "P · M").sections.find((s) => s.id === "delivery")!;
  assert.deepEqual([of("consultant", "u1", true).mayEdit, of("consultant", "u1", true).toConfirm], [true, [2]]);
  assert.deepEqual([of("client", "u3", true).mayEdit, of("client", "u3", true).toConfirm], [false, [1, 2]]);
  assert.deepEqual([of("consultant", "u3", false).mayEdit, of("consultant", "u3", false).toConfirm], [false, []]);
  assert.equal(view(rows, "client", "u3", true, "Another · Z").productChanged, true);
});
