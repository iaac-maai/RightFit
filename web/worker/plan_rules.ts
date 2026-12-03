// The project's floor plan (spec/features/floor_plan.md): what a plan sent to the site may hold, who adds it, who sees
// it, and how the plan and Revit's room line up. No imports, so plan_rules.test.ts runs it with Node's own test runner;
// worker/plan.ts uses it with the bucket, and the page draws with it.

export const MAX_PLAN_BYTES = 3 * 1024 * 1024; // a basement is about 200 KB once only walls and doors are kept
const MAX_LINES = 60000;

type Role = "consultant" | "designer" | "site_supervisor" | "client" | "contractor" | "subcontractor";
const REVIEWERS: readonly Role[] = ["consultant", "designer", "site_supervisor", "client"]; // as in roles.ts

// Who sees the plan: those who see the fit check (it is the client's drawing; subcontractors wait for their branch)
export const maySeePlan = (role: Role) => REVIEWERS.includes(role) || role === "contractor";
// Who adds or replaces it: the consultant and the designer, as for the project's pump sets
export const mayAddPlan = (role: Role) => role === "consultant" || role === "designer";

export type Seg = [number, number, number, number];
export interface FloorPlan {
  level: string; // "Basement"
  bounds: [number, number, number, number]; // x0, y0, x1, y1 in the plan's millimetres
  wall: Seg[];
  door: Seg[];
  room: { name: string; use?: string; outline: [number, number][] }; // the fit check's room, in the plan's frame
  source: string; // which drawing it was read from, and when
  route?: Route; // the way a set is brought in (ingest/delivery_route.py), when someone named the doors
}

// The way in: the doors passed, in order, each with its opening measured on the drawing's leaves, the walkable line
// through them and the narrowest passage between walls along it
export interface Route {
  doors: { name: string; at: [number, number]; opening: number; leaves: number }[];
  path: [number, number][];
  narrowest: { width: number; at: [number, number] } | null;
  how: string;
}

function checkRoute(v: unknown): Route | undefined {
  const r = v as Record<string, unknown> | null;
  if (!r || typeof r !== "object") return undefined;
  const pt = (q: unknown) => Array.isArray(q) && q.length === 2 && q.every(num);
  const doors = r.doors as unknown[], path = r.path as unknown[];
  if (!Array.isArray(doors) || !doors.length || doors.length > 20 || !Array.isArray(path) || path.length < 2 || path.length > 500 || !path.every(pt)) return undefined;
  const ok = doors.every((d) => {
    const o = d as Record<string, unknown>;
    return o && text(o.name, 20) && pt(o.at) && num(o.opening) && (o.opening as number) > 0 && (o.leaves === 1 || o.leaves === 2);
  });
  if (!ok) return undefined;
  const n = r.narrowest as Record<string, unknown> | null;
  return {
    doors: doors.map((d) => { const o = d as Record<string, unknown>; return { name: String(o.name), at: o.at as [number, number], opening: o.opening as number, leaves: o.leaves as number }; }),
    path: path as [number, number][],
    narrowest: n && num(n.width) && pt(n.at) ? { width: n.width as number, at: n.at as [number, number] } : null,
    how: text(r.how, 200) ? String(r.how) : "",
  };
}

const num = (v: unknown) => typeof v === "number" && Number.isFinite(v);
const segs = (v: unknown) => Array.isArray(v) && v.length <= MAX_LINES && v.every((s) => Array.isArray(s) && s.length === 4 && s.every(num));
const text = (v: unknown, max: number) => typeof v === "string" && v.trim().length > 0 && v.length <= max;

// A plan as the laptop's ingest/floor_plan.py writes it, or the reason it is refused. Only these fields are kept, so
// nothing else from the drawing (layer names, the title block) reaches the bucket.
export function checkPlan(body: unknown): { plan: FloorPlan } | { error: string } {
  const p = body as Record<string, unknown> | null;
  if (!p || typeof p !== "object") return { error: "Send the plan made by ingest/floor_plan.py." };
  const b = p.bounds as unknown[];
  if (!Array.isArray(b) || b.length !== 4 || !b.every(num) || (b[2] as number) <= (b[0] as number) || (b[3] as number) <= (b[1] as number)) {
    return { error: "The plan has no bounds." };
  }
  if (!segs(p.wall) || !(p.wall as unknown[]).length) return { error: "The plan has no walls." };
  if (!segs(p.door ?? [])) return { error: "The plan's doors are not lines." };
  const r = p.room as Record<string, unknown> | null;
  const outline = r?.outline as unknown[];
  if (!r || !text(r.name, 40) || !Array.isArray(outline) || outline.length < 3 || outline.length > 200
      || !outline.every((q) => Array.isArray(q) && q.length === 2 && q.every(num))) {
    return { error: "The plan does not say where the room is." };
  }
  return {
    plan: {
      level: text(p.level, 60) ? String(p.level).trim() : "Floor",
      bounds: b as FloorPlan["bounds"],
      wall: p.wall as Seg[],
      door: (p.door ?? []) as Seg[],
      room: { name: String(r.name).trim(), use: text(r.use, 80) ? String(r.use).trim() : undefined, outline: outline as [number, number][] },
      source: text(p.source, 200) ? String(p.source).trim() : "",
      route: checkRoute(p.route),
    },
  };
}

// The shift from Revit's room frame to the plan's: the two rooms' lower-left corners. Both are drawn north-up in their
// own frame, as the Revit test room and the basement plan are; a turned room would need its angle too.
export function planShift(planRoom: [number, number][], revitRoom: [number, number][]): [number, number] {
  const lo = (pts: [number, number][]) => [Math.min(...pts.map((p) => p[0])), Math.min(...pts.map((p) => p[1]))];
  const [a, b] = lo(planRoom), [c, d] = lo(revitRoom);
  return [a - c, b - d];
}

// How far the two rooms differ in size, in mm (width, depth): the page says when they don't match, rather than
// drawing a set in the wrong place
export function sizeGap(planRoom: [number, number][], revitRoom: [number, number][]): [number, number] {
  const size = (pts: [number, number][]) => [Math.max(...pts.map((p) => p[0])) - Math.min(...pts.map((p) => p[0])),
    Math.max(...pts.map((p) => p[1])) - Math.min(...pts.map((p) => p[1]))];
  const [w1, h1] = size(planRoom), [w2, h2] = size(revitRoom);
  return [Math.abs(w1 - w2), Math.abs(h1 - h2)];
}
