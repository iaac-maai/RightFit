// The MAF checks online (maf_checks.ts, maf_review.ts) must answer exactly as the Python they were ported from
// (checks/maf, app/review_core.py, app/engine.py), which the laptop runs and Luca approves. This test runs both on the
// same requests and fails on any difference: P01 and P02 as they are, then a few hundred made-up variants of them
// (readings left unconfirmed, values changed or gone, certificates with odd dates, BOQ lines, the consultant's rules,
// every kind of change a person makes). It needs python3, with nothing to install.
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import { run } from "./maf_review.ts";
import type { O } from "./py.ts";

const PARITY = fileURLToPath(new URL("../engine/parity.py", import.meta.url));
const python = (args: string[], input?: string) =>
  execFileSync(process.env.PYTHON ?? "python3", [PARITY, ...args], { input, encoding: "utf8", maxBuffer: 1 << 30, env: { ...process.env, TZ: "UTC" } });

// Made-up but repeatable: the same variants on every run
function random(seed: number) {
  return () => {
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const copy = <T>(x: T): T => JSON.parse(JSON.stringify(x));

const RULE = { rule_id: "", family: "pump", application: "", kind: "", field: "", operator: "", value: "", unit: "", effect: "B", text: "", source: "test", added_on: "2026-12-09", active: "yes" };
const RULES: O[] = [
  { ...RULE, rule_id: "CR-90", kind: "brand", value: "Grundfos;Wilo", text: "Grundfos or Wilo" },
  { ...RULE, rule_id: "CR-91", kind: "value", field: "max_pressure", operator: ">=", value: "10", unit: "bar", effect: "C", text: "PN 10 at least" },
  { ...RULE, rule_id: "CR-92", family: "all", kind: "value", field: "motor_efficiency_class", operator: "=", value: "IE5", effect: "info", text: "IE5 motors" },
  { ...RULE, rule_id: "CR-93", kind: "document", field: "drinking_water_approval", text: "drinking water approval" },
  { ...RULE, rule_id: "CR-94", family: "all", kind: "included", field: "bms_included", text: "BMS included" },
  { ...RULE, rule_id: "CR-95", family: "ahu", kind: "reminder", text: "check the access doors" },
  { ...RULE, rule_id: "CR-96", application: "booster;stormwater", kind: "value", field: "power", operator: "<=", value: "3.5", unit: "kW", text: "small motors" },
  { ...RULE, rule_id: "CR-97", family: "outdoor_unit;ahu", kind: "value", field: "seer", operator: ">=", value: "7", text: "SEER 7" },
  { ...RULE, rule_id: "CR-98", kind: "brand", value: "Wilo", active: "no", text: "switched off" },
  { ...RULE, rule_id: "CR-99", application: "booster;drainage", kind: "document", field: "epd", text: "an EPD for these pumps" },
];
const ASKS: O[] = [
  { kind: "value", field: "flow", operator: ">=", value: 15, unit: "m3/h", text: "flow at least 15 m3/h", quote: "Q=15 mc/h" },
  { kind: "value", field: "power", operator: "<=", value: "5", unit: "kW", text: "motor up to 5 kW", quote: "P=5 kW" },
  { kind: "value", field: "head", operator: "=", value: "50", unit: "m", text: "head 50 m", quote: "H=50 mCA" },
  { kind: "value", field: "voltage", operator: "=", value: "400", unit: "V", text: "supply voltage is 400 V", quote: "3x400V" },
  { kind: "value", field: "max_pressure", operator: ">=", value: "1000", unit: "kPa", text: "PN 10", quote: "PN10" },
  { kind: "value", field: "dimensions", operator: "<=", value: "1300", unit: "mm", text: "fits 1.3 m", quote: "max 1300 mm" },
  { kind: "value", field: "flow", operator: "=", value: "15", unit: "m3/h", text: "flow 15", quote: "Q=15" },
  { kind: "included", field: "controller_included", text: "control panel included", quote: "cu tablou de comanda" },
  { kind: "included", field: "pressure_sensor", text: "pressure sensor", quote: "senzor de presiune" },
  { kind: "brand", value: "Grundfos", text: "Grundfos", quote: "tip Grundfos" },
  { kind: "document", field: "epd", text: "an EPD", quote: "EPD" },
  { kind: "reminder", text: "anti-vibration mounts", quote: "suporti antivibratili" },
];
const ODD = [null, "", "abc", 0, 12.5, 0.00005, 1e-7, true, false, "15", 1234567.891, 2.675, ["BACnet", "Modbus"]];
const UNTIL = [null, "2026-01-01", "2027-12-31", "2026-06", "30.06.2026", 2026, "2026-02-30", "20261231", "2026-06-30"];
const TYPES = ["data_sheet", "eu_declaration_of_conformity", "epd", "drinking_water_approval", "other_certificate", "selection_report"];
const APPLICATIONS = ["booster", "dhw_circulation", "dhw_charging", "stormwater", "circulation", null];

function variant(rnd: () => number, base: { packages: O[]; tables: O }): O {
  const pick = <T>(xs: T[]): T => xs[Math.floor(rnd() * xs.length)];
  const pkg = copy(pick(base.packages)), tables = copy(base.tables);
  for (const item of pkg.items) {
    if (rnd() < 0.05) item.model = pick([null, "", item.model]);
    if (rnd() < 0.2) item.values.application = { value: pick(APPLICATIONS), unit: null, status: pick(["verified", "extracted"]), source: null, page: null };
    if (rnd() < 0.2 && item.family === "ahu") item.values.hrs_type.value = "run around coil";
    // The readings of the checks of 9 Dec (control panel, K1, K2, O1, O2), which P01 and P02 do not carry yet
    const reading = (value: unknown) => ({ value, unit: null, status: pick(["verified", "extracted"]), source: null, page: null });
    const odd = <T>(xs: T[]) => (rnd() < 0.5 ? reading(pick(xs)) : null);
    const set = (key: string, xs: unknown[]) => { const r = odd(xs); if (r) item.values[key] = r; };
    if (item.family === "ahu") {
      set("installed_outdoors", [true, false, null]);
      set("design_outdoor_temp_min", [-15, -20, null, "abc"]);
      set("component_min_ambient", [{ humidifier: 1, sensors: -10 }, { fan: -25 }, {}, null]);
      set("dx_control_signal", ["0-10 V", "4-20 mA", null]);
      set("casing_corrosion_class", ["C3L", "c4", "none", null, "C5-M"]);
      set("dx_refrigerant", ["R32", "R410A", null]);
    }
    if (item.family === "outdoor_unit") set("refrigerant", ["R410A", "R32", "r-32", null]);
    if (item.family === "dx_kit") {
      set("control", ["0-10 V; 4-20 mA", "Modbus", null]);
      set("compatible_outdoor_units", ["AVW-54HKFHH2", "AVW-38HKFHH2, AVW-54HKFHH2", "AVW-54", " ; ", null, 54]);
    }
    if (item.family === "pump") {
      set("controller_included", [true, false, null]);
      set("float_switch", [true, false]);
      set("motor_efficiency_class", ["IE3", "IE3 premium efficiency", "IE2", null]);
      set("liquid_temp_range", ["0 .. 40 °C", "-10...+110 °C", "5 .. 60", null]);
      set("dimensions", ["1200 x 650 x 1100", "1,2 x 0,65 x 1,1 m", "see drawing", null]);
      set("max_pressure", [10, "PN 10", "PN 6-16", "50 mCA", "16 bar", "1000 kPa", "see table", null]);
      set("flow", [15, "15 m³/h", "4.2 l/s", "10/12", null]);
      set("voltage", ["1x230", "3x400", 400, null, "3 x 380-415 V, 50 Hz", "230/400 V", "1 x 230 V"]);
    }
    for (const [k, v] of Object.entries(item.values as O)) {
      if (rnd() < 0.3) v.status = "extracted";
      if (rnd() < 0.04) v.value = pick(ODD);
      if (rnd() < 0.03) v.unit = pick(["l/s", null, "°C", "m3/h"]);
      if (rnd() < 0.04) delete item.values[k];
    }
  }
  for (const d of pkg.documents) {
    if (rnd() < 0.2) d.status = "extracted";
    if (rnd() < 0.15) d.valid_until = pick(UNTIL);
    if (rnd() < 0.1) delete d.matches;
    if (rnd() < 0.1) d.listed_as = null;
    if (rnd() < 0.06) d.doc_type = pick(TYPES);
    for (const m of d.matches ?? []) if (rnd() < 0.1) m.kind = pick(["range", "related", "exact model", "range table row"]);
  }
  for (const f of pkg.ai_findings) f.status = pick(["suggested", "accepted", "rejected"]);
  if (rnd() < 0.5) tables.consultant.push(...RULES.filter(() => rnd() < 0.5));
  if (rnd() < 0.5) for (const r of tables.refrigerant_gwp) r.status = "verified";
  if (rnd() < 0.3) {
    tables.library.documents.push({ brand: "Grundfos", doc_type: pick(["drinking_water_approval", "epd", "data_sheet"]), title: "Maker's own approval",
      covers: ["Hydro Multi-E", "UNILIFT"], url: "https://example.org/doc.pdf", page: 3, status: "extracted", notes: pick([null, "older edition"]) });
  }
  const body: O = { pkg, decisions: {}, tables, location: rnd() < 0.85 ? "RO" : pick(["ES", "FR", ""]), reviewer: pick(["Ana Test", "  Ion   Pop ", "", "x".repeat(90)]) };
  if (rnd() < 0.3) body.review = pick(["2026-03-16", "2026-07-01", "2027-01-15", null]);
  if (rnd() < 0.3) body.delivery = pick(["2026-05-01", "2026-12-31", null]);
  if (rnd() < 0.4) {
    body.boq = Object.fromEntries(pkg.items.filter(() => rnd() < 0.7).map((i: O) => [i.id, pick([
      null,
      { sheet: "IS06", row: 12, file: "BOQ.xls", requirements: null },
      { sheet: "IS06", row: 14, file: "BOQ.xls", how: pick(["code", "text"]), status: pick(["extracted", "verified"]), requirements: ASKS.filter(() => rnd() < 0.4) },
    ])]));
  }
  return body;
}

// A change a person makes, made up from the package and the keys of its findings
function change(rnd: () => number, body: O, keys: string[]): O | null {
  const pick = <T>(xs: T[]): T => xs[Math.floor(rnd() * xs.length)];
  const { pkg } = body;
  const item = pick(pkg.items as O[]), doc = pick(pkg.documents as O[]);
  switch (Math.floor(rnd() * 14)) { // 0 to 6 change something, the rest only review
    case 0: return { op: "confirm", targets: [
      { kind: "value", item: item.id, key: pick(Object.keys(item.values).concat(["no_such_key"])), verified: pick([true, false, 1, 0]) },
      { kind: "document", file: doc.file, verified: rnd() < 0.5, from: pick([undefined, "Clinic, P09 (MAF IS 015 rev 0)", "y".repeat(250)]) },
      ...(doc.matches?.length ? [{ kind: "match", file: doc.file, item: doc.matches[0].item, verified: rnd() < 0.5 }] : []),
      ...(rnd() < 0.1 ? [{ kind: "page", file: doc.file, verified: true }] : []),
    ] };
    case 1: return { op: "decide", id: pick([pkg.ai_findings[0]?.id, "no-such-finding"]), status: pick(["accepted", "rejected", "suggested", "maybe"]), note: pick([null, "", "seen on site"]) };
    case 2: return { op: "decisions", decisions: Object.fromEntries(keys.filter(() => rnd() < 0.2).map((k) => [k, pick([
      { decision: "kept" }, { decision: "dismissed", reason: pick(["  ok  by   phone", "", null]) }, null,
    ])]).concat(rnd() < 0.1 ? [[keys[0] ?? "x", { decision: "later" }]] : [])) };
    case 3: return { op: "new_rule", rule: pick([
      { family: "Pump", kind: "value", field: "max_pressure", operator: ">=", value: "16", unit: "bar", effect: "C", text: "PN16 for the booster sets", application: "booster" },
      { family: "pump", kind: "brand", value: "Grundfos; Wilo", effect: "B", text: "two makers", field: "ignored" },
      { family: "pump", kind: "value", field: "max_pressure", operator: ">=", value: "sixteen", unit: "bar", effect: "C", text: "PN16" },
      { family: "pump", kind: "colour", effect: "B", text: "red" },
      { family: "pump", kind: "reminder", effect: "D", text: "red" },
      { family: "pump pumps", kind: "reminder", effect: "B", text: "check" },
      { family: "ahu", kind: "reminder", effect: "info", text: "ab" },
      { family: "ahu", kind: "document", effect: "B", text: "an EPD", field: "" },
      { family: "ahu", kind: "brand", effect: "B", text: "any brand", value: "" },
      { family: "ahu", kind: "value", effect: "B", text: "SEER", field: "seer", operator: ">" },
      { family: "ahu", kind: "value", effect: "B", text: "IE5", field: "motor_efficiency_class", operator: "=", value: "IE5" },
    ]) };
    case 4: return { op: "rule_active", rule_id: pick(["CR-01", "CR-02", "CR-77"]), active: rnd() < 0.5 };
    case 5: return rnd() < 0.3 ? { op: pick(["rename", "settings"]) } : null;
    case 6: if (rnd() < 0.3) body.review = pick(["2026/03/16", "16.03.2026"]); return null;
    default: return null;
  }
}

test("the TypeScript checks answer every request exactly as the Python engine does", () => {
  const base = JSON.parse(python(["base"])) as { packages: O[]; tables: O };
  const rnd = random(20261209);
  const bodies: O[] = [];
  for (const pkg of base.packages) {
    const plain = { pkg, decisions: {}, tables: base.tables, location: "RO", reviewer: "Ana Test" };
    bodies.push(plain, { ...plain, location: "ES" }, { ...plain, review: "2026-12-01", delivery: "2027-01-01" }, { ...plain, review: "2026-06-01", delivery: "2026-08-01" });
  }
  for (let n = 0; n < 400; n++) bodies.push(variant(rnd, base));
  for (const body of bodies.slice(8)) {
    const first = run(copy(body));
    const keys = (first.view?.results ?? []).map((r: O) => r.key);
    if (rnd() < 0.3) body.decisions = Object.fromEntries(keys.filter(() => rnd() < 0.2).map((k: string) => [k, { decision: "dismissed", reason: rnd() < 0.5 ? "fine" : null }]));
    const c = change(rnd, body, keys);
    if (c) body.change = c;
  }
  bodies.push({ tables: base.tables, change: { op: "rule_active", rule_id: "CR-01", active: false } }, { tables: base.tables, change: { op: "confirm", targets: [] } }, { tables: base.tables });

  const sent = JSON.stringify(bodies);
  const expected = JSON.parse(python(["run"], sent)) as O[];
  const got = (JSON.parse(sent) as O[]).map((body) => copy(run(body)));
  let reviews = 0;
  expected.forEach((py, n) => {
    const ts = got[n];
    if (typeof py.error === "string") {
      assert.equal(typeof ts.error, "string", `request ${n}: Python answered ${py.error}, TypeScript did not`);
      // A request that does not fit fails in both; Python and JavaScript name the reason in their own words
      if (py.error.startsWith("The request did not fit")) assert.match(ts.error, /^The request did not fit/, `request ${n}`);
      else assert.equal(ts.error, py.error, `request ${n}`);
    } else {
      assert.deepEqual(ts, py, `request ${n}`);
      reviews += py.view ? 1 : 0;
    }
  });
  assert.ok(reviews > bodies.length * 0.6, `only ${reviews} of ${bodies.length} requests gave a review: the variants break too much`);
});
