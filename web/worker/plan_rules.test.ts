// The floor plan's rules (plan_rules.ts). Run with `npm test`.
import assert from "node:assert/strict";
import { test } from "node:test";
import { checkPlan, mayAddPlan, maySeePlan, planShift, sizeGap } from "./plan_rules.ts";
import { ROLES } from "./roles.ts";

const room: [number, number][] = [[10005, 17735], [14955, 17735], [14955, 23355], [10005, 23355]];
const good = {
  level: "Basement", bounds: [0, 0, 20000, 30000], wall: [[0, 0, 20000, 0], [0, 0, 0, 30000]], door: [[1, 2, 3, 4]],
  room: { name: "D-04", use: "Pumps and drinking-water reserve", outline: room }, source: "IE03, 1 Dec 2026",
  layers: { "a layer named after the client": 3 },
};

test("a plan as the laptop writes it is kept, and only its known fields", () => {
  const res = checkPlan(good);
  assert.ok("plan" in res);
  assert.equal(res.plan.room.name, "D-04");
  assert.equal(res.plan.wall.length, 2);
  assert.ok(!("layers" in res.plan), "nothing else from the drawing is stored");
});

test("a plan's delivery route is kept when it is well formed, and dropped otherwise", () => {
  const route = {
    doors: [{ name: "35", at: [8833, -788], opening: 1930, leaves: 2 }, { name: "4", at: [14444, 21517], opening: 1070, leaves: 1 }],
    path: [[8858, -2263], [8858, 7537], [15208, 21537]], narrowest: { width: 950, at: [9508, 8187] }, how: "measured on the drawing", extra: "x",
  };
  const res = checkPlan({ ...good, route }) as { plan: { route?: { doors: unknown[]; narrowest: { width: number } | null } } };
  assert.equal(res.plan.route?.doors.length, 2);
  assert.equal(res.plan.route?.narrowest?.width, 950);
  assert.ok(!("extra" in (res.plan.route ?? {})), "only the route's known fields are kept");
  const bad = checkPlan({ ...good, route: { ...route, doors: [{ name: "35", at: [1], opening: 1930, leaves: 3 }] } }) as { plan: { route?: unknown } };
  assert.equal(bad.plan.route, undefined, "a door without a place or with three leaves drops the route, not the plan");
});

test("a plan without walls, bounds or a room is refused with the reason", () => {
  assert.match((checkPlan({ ...good, wall: [] }) as { error: string }).error, /no walls/);
  assert.match((checkPlan({ ...good, bounds: [0, 0, 0, 0] }) as { error: string }).error, /bounds/);
  assert.match((checkPlan({ ...good, room: { name: "D-04", outline: [[0, 0]] } }) as { error: string }).error, /where the room is/);
  assert.match((checkPlan({ ...good, wall: [[0, 0, "a", 1]] }) as { error: string }).error, /no walls/);
  assert.match((checkPlan(null) as { error: string }).error, /floor_plan\.py/);
});

test("those who see the fit check see the plan; the consultant and the designer add it", () => {
  for (const r of ROLES) {
    assert.equal(maySeePlan(r), r !== "subcontractor", r);
    assert.equal(mayAddPlan(r), r === "consultant" || r === "designer", r);
  }
});

test("the room in Revit lands on the room in the plan", () => {
  const revit: [number, number][] = [[-2383, -3929], [2567, -3929], [2567, 1701], [-2383, 1701]];
  assert.deepEqual(planShift(room, revit), [12388, 21664]);
  assert.deepEqual(sizeGap(room, revit), [0, 10]); // the plan's room is 10 mm shallower than the Revit room
});
