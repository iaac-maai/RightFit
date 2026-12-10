// What the passport booklet says (spec/features/pump_passport.md §8): entered, confirmed and not-entered values,
// the stamps, and no booklet for a pump that is not approved. All data made up.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { booklet, LOGO } from "./booklet.ts";

const field = (id: string, label: string, type: "text" | "date", entry: unknown = null) => ({ id, label, type, entry });
const entry = (value: string, confirmed?: string) => ({
  id: 1, value, recordedBy: "Sample contractor", recordedAt: "2026-12-03T10:00:00Z",
  confirmedAt: confirmed ?? null, confirmedBy: confirmed ? "Sample supervisor" : null,
});
const record = (over: Record<string, unknown> = {}) => ({
  project: "Sample", code: "P01", formNo: "MAF 000", revision: 0, later: null,
  approved: true, answer: "A", answeredAt: "2026-11-20T10:00:00Z", answeredBy: "Sample Person",
  product: { id: "P01-1", name: "Sample booster set", brand: "Maker X", model: "M-1" },
  values: [], notShown: 0, confirmedAfter: 0, documents: [], otherFiles: [],
  passport: {
    productChanged: false,
    sections: [
      { id: "manufacturer", title: "Manufacturer", mayEdit: true, toConfirm: [], fields: [
        field("manufacturer_name", "Company name", "text", entry("Maker X SRL", "2026-12-03T11:00:00Z")),
        field("manufacturer_address", "Address", "text", entry("1 Sample Street", "2026-12-04T11:00:00Z")),
      ] },
      { id: "delivery", title: "Delivery", mayEdit: true, toConfirm: [], fields: [
        field("delivered_on", "Delivered on", "date", entry("2026-12-01", "2026-12-03T11:00:00Z")),
        field("supplied_by", "Supplied by (company)", "text", entry("Sample Supplier")),
        field("delivery_note", "Delivery note number", "text"),
      ] },
      { id: "installation", title: "Installation", mayEdit: true, toConfirm: [], fields: [
        field("installed_on", "Installed on", "date"),
        field("location", "Location", "text", entry("Plant room")),
        field("installed_by", "Installed by (company)", "text"),
      ] },
      { id: "warranty", title: "Warranty", mayEdit: true, toConfirm: [], fields: [
        field("warranty_start", "Start", "date"), field("warranty_end", "End", "date"),
      ] },
    ],
  },
  ...over,
}) as any;
const page = (title: string, r = record()) => booklet(r)!.pages.find((p) => p.title === title)!;
const stamps = (title: string, r = record()) => page(title, r).stamps.map((s) => `${s.event} ${s.date}`);

test("no booklet for a pump that is not approved, or while the passport is not available", () => {
  assert.equal(booklet(record({ approved: false })), null);
  assert.equal(booklet(record({ passport: null })), null);
  assert.ok(booklet(record({ answer: "B" })));
});

test("six pages, in the record's order", () => {
  assert.deepEqual(booklet(record())!.pages.map((p) => p.title),
    ["Identity and approval", "Manufacturer", "Delivery", "Installation", "Warranty", "Maintenance: later"]);
});

test("not entered, entered and confirmed values are told apart", () => {
  const [on, by, note] = page("Delivery").fields;
  assert.deepEqual([on!.state, on!.value], ["confirmed", "1 Dec 2026"]);
  assert.match(on!.note!, /Entered by Sample contractor, 3 Dec 2026 · confirmed by Sample supervisor, 3 Dec 2026/);
  assert.deepEqual([by!.state, by!.value], ["entered", "Sample Supplier"]);
  assert.equal(by!.note, "Entered by Sample contractor, 3 Dec 2026 · not confirmed");
  assert.deepEqual([note!.state, note!.value, note!.note], ["none", null, null]);
});

test("the same note on every value of a page is written once", () => {
  const r = record();
  r.passport.sections[3].fields = [
    field("warranty_start", "Start", "date", entry("2026-12-01")), field("warranty_end", "End", "date", entry("2028-12-01")),
  ];
  const p = page("Warranty", r);
  assert.equal(p.note, "Entered by Sample contractor, 3 Dec 2026 · not confirmed");
  assert.deepEqual(p.fields.map((f) => f.note), [null, null]);
});

test("identity comes from nowhere yet, and the product's names are not shown as confirmed", () => {
  const f = Object.fromEntries(page("Identity and approval").fields.map((x) => [x.label, x]));
  for (const label of ["Serial number", "Manufacturing date", "Made in"]) assert.equal(f[label]!.state, "none");
  assert.deepEqual([f["Pump"]!.state, f["Maker"]!.value, f["Approved on"]!.value], ["form", "Maker X", "20 Nov 2026"]);
});

// confirms every value entered on a section, and fills the ones named
const confirmedAll = (r: any, n: number, fill: Record<string, string> = {}) => {
  for (const f of r.passport.sections[n].fields) {
    const value = fill[f.id] ?? f.entry?.value;
    if (value) f.entry = entry(value, "2026-12-05T11:00:00Z");
  }
  return r;
};
const awaiting = (title: string, r = record()) => page(title, r).awaiting;

test("a stamp means confirmed: full stamps only when nothing entered on the page waits", () => {
  assert.deepEqual(stamps("Identity and approval"), ["approved 20 Nov 2026"]); // the recorded answer
  assert.deepEqual(stamps("Manufacturer"), ["confirmed 4 Dec 2026"]); // the latest confirmation
  const all = confirmedAll(record(), 1, { delivery_note: "DN-7" });
  assert.deepEqual(stamps("Delivery", all), ["delivered 1 Dec 2026", "confirmed 5 Dec 2026"]);
  assert.equal(awaiting("Delivery", all), false);
});

test("entered and not confirmed: awaiting confirmation, and no stamp", () => {
  assert.deepEqual([stamps("Delivery"), awaiting("Delivery")], [[], true]); // the date is confirmed, a company is not
  assert.deepEqual([stamps("Installation"), awaiting("Installation")], [[], true]);
});

test("nothing entered: no stamp and nothing awaiting", () => {
  assert.deepEqual([stamps("Warranty"), awaiting("Warranty")], [[], false]);
  assert.equal(awaiting("Maintenance: later"), false);
  assert.equal(awaiting("Identity and approval"), false);
});

test("confirmed with a value still missing: the event is stamped, the page is not CONFIRMED", () => {
  const r = confirmedAll(record(), 1); // the delivery note is not entered
  assert.deepEqual([stamps("Delivery", r), awaiting("Delivery", r)], [["delivered 1 Dec 2026"], false]);
});

test("a field alone on its row runs the full width; the warranty's two dates share one", () => {
  for (const title of ["Manufacturer", "Delivery", "Installation"]) assert.ok(page(title).fields.every((f) => f.wide), title);
  assert.deepEqual(page("Warranty").fields.map((f) => f.wide), [false, false]);
});

test("the warnings of the record come along", () => {
  const r = record({ later: { code: "P03", formNo: "MAF 000", revision: 1, listed: null } });
  r.passport.productChanged = true;
  assert.equal(booklet(r)!.warnings.length, 2);
  assert.deepEqual(booklet(record())!.warnings, []);
});

test("the gold logo on the cover has the shapes of the favicon, nothing redrawn", () => {
  const svg = readFileSync(new URL("../public/favicon.svg", import.meta.url), "utf8");
  assert.ok(svg.includes(`d="${LOGO.letter}"`));
  assert.ok(svg.includes(`<rect width="32" height="32" rx="${LOGO.corner}"`));
  const c = LOGO.counter, d = LOGO.dot;
  assert.ok(svg.includes(`<rect x="${c.x}" y="${c.y}" width="${c.width}" height="${c.height}" rx="${c.rx}"`));
  assert.ok(svg.includes(`<circle cx="${d.cx}" cy="${d.cy}" r="${d.r}"`));
});

// what stands under the booklet: the server says what this person may do (mayEdit, toConfirm); nobody else is asked
const asked = (change: (sections: any[]) => void) => {
  const r = record();
  for (const s of r.passport.sections) { s.mayEdit = false; s.toConfirm = []; }
  change(r.passport.sections);
  return booklet(r)!.prompt;
};

test("no prompt for someone who may neither enter nor confirm", () => {
  assert.equal(asked(() => {}), null);
});

test("values awaiting this person's confirmation are counted over all sections", () => {
  assert.equal(asked((s) => { s[1].toConfirm = [2]; }), "1 value awaits your confirmation");
  assert.equal(asked((s) => { s[1].toConfirm = [2]; s[2].toConfirm = [3, 4]; s[3].mayEdit = true; }), "3 values await your confirmation");
});

test("otherwise the first section this person may enter that holds nothing", () => {
  assert.equal(asked((s) => { for (const x of s) x.mayEdit = true; }), "Nothing entered yet for Warranty");
  assert.equal(asked((s) => { s[1].mayEdit = true; s[2].mayEdit = true; }), null); // both hold something already
});
