// The right fit's drawings (spec/features/right_fit.md §6): the scale, the door and the pumps
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { CHECK_NAMES, RULE_NAMES, firstProblem, sourceOf, chain, clashDepth, doorOf, dutyOf, pastWalls, tallerBy, doorDrawing, floorZones, iso, isoBox, planBounds, pumpsInPlan, schedule, setParts, short, toPlan, type RFSet, type RightFit } from "./rightfit.ts";

const set = (body: number[], envelope: number[]): RFSet => ({
  set: { L: body[2] - body[0], W: body[3] - body[1], pumps: 2 }, label: "Maker Set", body, zones: [], envelope,
  footprint_m2: 0, envelope_m2: 0, verdict: "pass", confirmed: true, served: true, fits: true, problems: [],
});
const rf: RightFit = {
  current: set([-600, -350, 600, 350], [-1200, -350, 1200, 1150]),
  suggested: set([-450, -300, 450, 300], [-1050, -300, 1050, 1100]),
  current_ok: false, others: [], effect: { current_m2: 3.6 }, rules: [],
  room: { outline: [[-2000, -1500], [3000, -1500], [3000, 2500], [-2000, 2500]], area_m2: 20, doors: [], things: [{ box: [-2000, -1500, -1500, 0] }] },
};

test("both plans share one frame: the room and both sets, with a margin", () => {
  assert.deepEqual(planBounds(rf, 500), [-2500, -2000, 3500, 3000]);
});

test("the plan turns millimetres into the drawing, y up", () => {
  const p = toPlan([-2500, -2000, 3500, 3000], 600); // 6 m across 600 units: 0.1 a millimetre
  assert.equal(p.k, 0.1);
  assert.equal(p.height, 500);
  assert.equal(p.x(0), 250);
  assert.equal(p.y(3000), 0);
  assert.deepEqual(p.rect([0, 0, 1000, 500]), { x: 250, y: 250, width: 100, height: 50 });
});

test("a door is drawn in the wall its swing touches", () => {
  const d = doorDrawing([1467, -696, 2567, 390], rf.room.outline.map(([x, y]) => [x === 3000 ? 2567 : x, y]));
  assert.equal(d.side, "east");
  assert.equal(d.r, 1086);
  assert.equal(doorDrawing([1500, 1600, 2400, 2500], rf.room.outline).side, "north");
});

test("pumps stand in a row along the set, inside it", () => {
  const p = pumpsInPlan([-600, -350, 600, 350], 3);
  assert.equal(p.length, 3);
  assert.deepEqual(p.map((c) => c.cx), [-400, 0, 400]);
  for (const c of p) assert.ok(c.cx - c.r >= -600 && c.cx + c.r <= 600 && c.cy - c.r >= -350 && c.cy + c.r <= 350);
});

test("the isometric view: up is up, and a box shows three faces", () => {
  assert.deepEqual(iso(0, 0, 100), [0, -100]);
  const f = isoBox(0, 0, 0, 100, 100, 100);
  assert.equal(f.top.split(" ").length, 4);
  const parts = setParts(1200, 700, 900, 2);
  assert.equal(parts.pumps.length, 2);
  assert.ok(parts.pumps.every((q) => q.z1 <= 900 && q.z0 >= 0));
});

test("long Grundfos names are shortened for the labels", () => {
  assert.equal(short("Grundfos Hydro Multi-E 2 CME 15-2 U2 A-A-A-A-A"), "Hydro Multi-E 2 CME 15-2");
});

test("a dimension chain runs wall, set and service space, wall", () => {
  assert.deepEqual(chain(-2000, 3000, -1200, 1200), [{ from: -2000, to: -1200 }, { from: -1200, to: 1200 }, { from: 1200, to: 3000 }]);
  assert.deepEqual(chain(0, 100, 0, 100), [{ from: 0, to: 100 }]); // no zero-length pieces
});

test("the area schedule: the room's floor, the fixed equipment, the set with its service space and what is left", () => {
  const s = schedule(rf);
  assert.equal(s.room, 20);
  assert.equal(s.fixed, 0.75); // the 500 x 1500 tank
  assert.equal(s.current!.env, 3.6);
  assert.equal(Math.round(s.current!.free * 100) / 100, 20 - 0.75 - 3.6);
  assert.ok(s.suggested!.free > s.current!.free);
});

test("the floor split: every 50 mm square counted once, the shares add up to the whole room", () => {
  const z = floorZones(rf, rf.suggested!);
  const sum = z.reduce((a, b) => a + b.share, 0);
  assert.ok(Math.abs(sum - 1) < 1e-9);
  assert.equal(Math.round(z.find((k) => k.key === "set")!.m2 * 100) / 100, 0.54); // 900 x 600
  assert.equal(Math.round(z.find((k) => k.key === "fixed")!.m2 * 100) / 100, 0.75);
});

test("why a candidate fails is read back from the check's own words", () => {
  assert.deepEqual(dutyOf("does not cater for the building: one pump gives 38 m at 12 m³/h, the building needs 12 m³/h at 51.5 m with one pump while the other stands by"),
    { h: 38, q: 12, need: 51.5, ok: false });
  assert.deepEqual(dutyOf("does not cater for the building: one pump reaches at most 8 m³/h, the building needs 12 m³/h at 50 m with one pump"),
    { maxQ: 8, q: 12, need: 50, ok: false });
  assert.deepEqual(dutyOf("caters for the building: one pump gives 55 m at 12 m³/h, the building needs 50 m"), { h: 55, q: 12, need: 50, ok: true });
  assert.equal(dutyOf("not known whether one pump gives the building's flow at its head"), null);
  assert.deepEqual(doorOf("too big for every door: 900 mm wide and 1400 mm high, the widest door is 800 x 2100 mm"), { setW: 900, setH: 1400, doorW: 800, doorH: 2100 });
  assert.equal(tallerBy("the set is 120 mm taller than the room (2800 mm)"), 120);
  assert.equal(tallerBy("the ceiling cuts the space above the motors by 100 mm; too big for every door"), 100);
  assert.equal(clashDepth([0, 0, 450, 120]), 120);
  assert.deepEqual(pastWalls([-100, 0, 500, 300], [[0, 0], [1000, 0], [1000, 1000], [0, 1000]]), [{ side: "west", mm: 100 }]);
});

// The options board says where each answer comes from (spec/features/right_fit.md §5)
test("each check names what it read: the room, the doors, the service space, the curve page and the BOQ duty", () => {
  const r: RightFit = { ...rf, room: { ...rf.room, name: "B.01", height: 2800, doors: [{ name: "door 1", width: 900, height: 2100 }], things: [{ name: "tank", box: [0, 0, 1, 1] }] },
    service: { front: 800, sides: 600, top: 500 } };
  const s = { L: 1200, W: 700, H: 900, status: "extracted", one_pump: { q: 15, h_need: 50, page: 3 } };
  assert.match(sourceOf("S1", r, s), /room B\.01, 20\.0 m², 2,800 mm high; the set 1,200 × 700 × 900 mm \(data sheet, as read, not confirmed\)/);
  assert.match(sourceOf("S2", r, s), /\(tank, door 1 swing\)/);
  assert.equal(sourceOf("S3", r, s), "The consultant's service space for this project: front 800, sides 600, above 500 mm");
  assert.match(sourceOf("S4", r, s), /door 1 900 × 2,100 mm/);
  assert.equal(sourceOf("S5", r, s), "The building's duty from the BOQ: 15 m³/h at 50 m. One pump read on the data sheet's curve, page 3 (as read, not confirmed)");
});

test("a card's reason is S5 when the set does not serve the building, else the first check that fails", () => {
  const k = (check: string, would_be: string) => ({ check, result: would_be, would_be, reason: `${check} words`, rules: [] });
  const checks = [k("S1", "pass"), k("S3", "flag"), k("S5", "flag")];
  assert.equal(firstProblem(checks, false), "S5: S5 words");
  assert.equal(firstProblem(checks, true), "S3: S3 words");
  assert.equal(firstProblem([k("S1", "pass"), k("S3", "info")]), null);
  assert.equal(firstProblem(undefined), null);
});

test("every rule the board names is in the rules tables, and every S check has a name", () => {
  const tables = ["../data/space/rules.csv", "../data/maf/rules.csv"].map((f) => readFileSync(new URL(f, new URL("../", import.meta.url)), "utf8")).join("\n");
  for (const id of Object.keys(RULE_NAMES)) assert.match(tables, new RegExp(`^${id},`, "m"), id);
  assert.deepEqual(Object.keys(CHECK_NAMES), ["S1", "S2", "S3", "S4", "S5", "S6"]);
});
