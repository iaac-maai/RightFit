// The drawings of the right fit (spec/features/right_fit.md §5): plain geometry for the plans and the 3D view, with no
// React in it, so rightfit.test.ts checks it. Every size is in millimetres, in the pump's own frame, as Revit sends it:
// x along the set's length, y towards its front, z up, the set's middle at the origin.

export type Box = number[]; // [x0, y0, x1, y1] in plan, or [x0, y0, x1, y1, z0, z1]
export type Pt = [number, number];

export interface RFSet {
  set: { id?: string; maker?: string; model?: string; L?: number; W?: number; H?: number; kg?: number; pumps?: number; p2_each?: number; one_pump?: { q?: number; h_need?: number; h?: number | null; max_q?: number | null; reaches?: boolean | null; page?: number }; status?: string; submitted?: boolean };
  label: string;
  body: Box;
  zones: [string, Box][];
  envelope: Box;
  footprint_m2: number;
  envelope_m2: number;
  verdict: string;
  confirmed: boolean;
  served: boolean;
  fits: boolean;
  s5?: string | null; // what S5 says about the set, pass or not
  problems: { check: string; result: string; would_be: string; reason: string; blocking: boolean; boxes: Box[] }[];
}
export interface RFRoom {
  name?: string; outline: Pt[]; height?: number; area_m2: number;
  doors: { name?: string; width?: number; swing?: Box }[];
  things: { name?: string; box: Box }[];
}
export interface SmallestRoom { outline: Pt[]; moved: Record<"west" | "east" | "south" | "north", number>; area_m2: number; was_m2: number; saved_m2: number; length: number; width: number; doors: { name?: string; width?: number; swing?: Box }[] }
export interface RightFit {
  current: RFSet; suggested: RFSet | null; current_ok: boolean; room: RFRoom;
  previewing?: boolean; // Check Pump on an option shown with Next Option: not in the model
  others: { label: string; id?: string; verdict: string; served: boolean; fits: boolean; why: string; L?: number; W?: number; H?: number;
    body?: Box; envelope?: Box; zones?: [string, Box][]; clashes?: Box[] }[];
  effect: { current_m2: number; suggested_m2?: number; given_back_m2?: number; smallest_room?: SmallestRoom | null };
  rules: string[];
}

// The plan's frame: everything that must show, with a margin, so both plans share one scale
export function planBounds(rf: RightFit, margin = 600): Box {
  const xs: number[] = [], ys: number[] = [];
  const add = (b: Box) => { xs.push(b[0], b[2]); ys.push(b[1], b[3]); };
  for (const [x, y] of rf.room.outline) { xs.push(x); ys.push(y); }
  for (const t of rf.room.things) add(t.box);
  for (const s of [rf.current, rf.suggested]) if (s) { add(s.body); add(s.envelope); }
  return [Math.min(...xs) - margin, Math.min(...ys) - margin, Math.max(...xs) + margin, Math.max(...ys) + margin];
}

// Millimetres to the drawing's units: x to the right, y up (the SVG's y runs down, so it flips)
export function toPlan(bounds: Box, width: number) {
  const k = width / (bounds[2] - bounds[0]);
  const height = (bounds[3] - bounds[1]) * k;
  return {
    k, width, height,
    x: (mm: number) => (mm - bounds[0]) * k,
    y: (mm: number) => (bounds[3] - mm) * k,
    rect: (b: Box) => ({ x: (b[0] - bounds[0]) * k, y: (bounds[3] - b[3]) * k, width: (b[2] - b[0]) * k, height: (b[3] - b[1]) * k }),
  };
}

// The wall a door stands in, from its swing box, and its leaf and arc: the hinge on the wall, the leaf open into the room
export function doorDrawing(swing: Box, outline: Pt[]) {
  const xs = outline.map((p) => p[0]), ys = outline.map((p) => p[1]);
  const walls = { west: Math.min(...xs), east: Math.max(...xs), south: Math.min(...ys), north: Math.max(...ys) };
  const gaps: [keyof typeof walls, number][] = [
    ["west", Math.abs(swing[0] - walls.west)], ["east", Math.abs(swing[2] - walls.east)],
    ["south", Math.abs(swing[1] - walls.south)], ["north", Math.abs(swing[3] - walls.north)],
  ];
  const side = gaps.sort((a, b) => a[1] - b[1])[0][0];
  const [x0, y0, x1, y1] = swing;
  // opening along the wall, hinge at its first end, leaf standing into the room
  if (side === "east") return { side, opening: [[x1, y0], [x1, y1]] as Pt[], hinge: [x1, y0] as Pt, leaf: [x0, y0] as Pt, r: y1 - y0 };
  if (side === "west") return { side, opening: [[x0, y0], [x0, y1]] as Pt[], hinge: [x0, y0] as Pt, leaf: [x1, y0] as Pt, r: y1 - y0 };
  if (side === "south") return { side, opening: [[x0, y0], [x1, y0]] as Pt[], hinge: [x0, y0] as Pt, leaf: [x0, y1] as Pt, r: x1 - x0 };
  return { side, opening: [[x0, y1], [x1, y1]] as Pt[], hinge: [x0, y1] as Pt, leaf: [x0, y0] as Pt, r: x1 - x0 };
}

// Where the pumps of a set stand in plan: in a row along its length, each a circle (a schematic, not the maker's model)
export function pumpsInPlan(body: Box, pumps = 2) {
  const n = Math.max(1, Math.min(8, Math.round(pumps)));
  const L = body[2] - body[0], W = body[3] - body[1];
  const r = Math.min(L / n / 2.6, W / 3.2);
  const cy = body[1] + W * 0.42;
  return Array.from({ length: n }, (_, i) => ({ cx: body[0] + (L * (i + 0.5)) / n, cy, r }));
}

// The isometric view: x along the set's length, y across it, z up; 30 degrees each way
const C30 = Math.cos(Math.PI / 6), S30 = 0.5;
export const iso = (x: number, y: number, z: number): Pt => [(x - y) * C30, (x + y) * S30 - z];

// The faces of a box the viewer sees (the top, the x1 side and the y1 side), as SVG point lists
export function isoBox(x0: number, y0: number, z0: number, x1: number, y1: number, z1: number) {
  const p = (x: number, y: number, z: number) => iso(x, y, z).map((v) => v.toFixed(1)).join(",");
  return {
    top: [p(x0, y0, z1), p(x1, y0, z1), p(x1, y1, z1), p(x0, y1, z1)].join(" "),
    left: [p(x1, y0, z0), p(x1, y1, z0), p(x1, y1, z1), p(x1, y0, z1)].join(" "),
    right: [p(x0, y1, z0), p(x1, y1, z0), p(x1, y1, z1), p(x0, y1, z1)].join(" "),
  };
}

// The 3D frame of a set: its pumps standing on a base, a manifold across them, a control box, at its real size
export function setParts(L: number, W: number, H: number, pumps = 2) {
  const n = Math.max(1, Math.min(8, Math.round(pumps)));
  const base = Math.min(140, H * 0.12);
  const pump = (i: number) => {
    const cx = (L * (i + 0.5)) / n, cy = W * 0.42, r = Math.min(L / n / 2.6, W / 3.2);
    return { cx, cy, r, z0: base, z1: H * 0.86 };
  };
  return {
    base: [0, 0, 0, L, W, base],
    pumps: Array.from({ length: n }, (_, i) => pump(i)),
    manifold: { y: W * 0.9, z: H * 0.38, r: Math.min(W * 0.06, 60) },
    control: [L * 0.36, W * 0.02, H * 0.55, L * 0.64, W * 0.16, H],
  };
}

// The frame that holds both sets in 3D at one scale
export function isoBounds(sets: { L: number; W: number; H: number }[], gap: number) {
  let off = 0;
  const pts: Pt[] = [];
  for (const s of sets) {
    for (const x of [0, s.L]) for (const y of [0, s.W]) for (const z of [0, s.H]) pts.push(iso(x + off, y, z));
    off += s.L + gap;
  }
  const xs = pts.map((p) => p[0]), ys = pts.map((p) => p[1]);
  return [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)];
}

export const m2 = (v: number | undefined | null) => (v == null ? "–" : `${v.toFixed(2)} m²`);
export const mm = (v: number | undefined | null) => (v == null ? "–" : `${Math.round(v).toLocaleString("en-GB")}`);
export const kw = (s: RFSet["set"]) => (s.pumps && s.p2_each ? `${s.pumps} × ${s.p2_each} kW` : "–");
export const short = (label: string) => label.replace(/\s+U2 A-A-A-[A-Z]-[A-Z]$/, "").replace(/^Grundfos Hydro Multi-E /, "Hydro Multi-E ");

// The room's rectangle in plan, from its outline: west, south, east, north
export function extents(outline: Pt[]) {
  const xs = outline.map((p) => p[0]), ys = outline.map((p) => p[1]);
  return { x0: Math.min(...xs), y0: Math.min(...ys), x1: Math.max(...xs), y1: Math.max(...ys) };
}

// A dimension chain along one axis: the wall, the set with its service space, the other wall
export function chain(lo: number, hi: number, a: number, b: number): { from: number; to: number }[] {
  const stops = [lo, Math.max(lo, Math.min(a, hi)), Math.max(lo, Math.min(b, hi)), hi];
  const out: { from: number; to: number }[] = [];
  for (let i = 0; i < 3; i++) if (stops[i + 1] - stops[i] >= 1) out.push({ from: stops[i], to: stops[i + 1] });
  return out;
}

// The area schedule: what the room holds with each set, in m2, and the share of the floor left free
export function schedule(rf: RightFit) {
  const e = extents(rf.room.outline);
  const clip = (b: Box) => Math.max(0, Math.min(b[2], e.x1) - Math.max(b[0], e.x0)) * Math.max(0, Math.min(b[3], e.y1) - Math.max(b[1], e.y0)) / 1e6;
  const fixed = rf.room.things.reduce((s, t) => s + clip(t.box), 0);
  const row = (s: RFSet | null) => {
    if (!s) return null;
    const env = clip(s.envelope), foot = clip(s.body);
    const free = Math.max(0, rf.room.area_m2 - fixed - env);
    const L = s.set.L ?? s.body[2] - s.body[0], W = s.set.W ?? s.body[3] - s.body[1], H = s.set.H ?? 0;
    return { foot, env, service: env - foot, free, share: free / rf.room.area_m2, volume: (L * W * H) / 1e9 };
  };
  return { room: rf.room.area_m2, fixed, current: row(rf.current), suggested: row(rf.suggested) };
}

// The floor of the room split into what takes it: fixed equipment, the set, its service space, the door's swing, and
// what is left. Overlaps count once, in that order (a 50 mm grid over the room).
export function floorZones(rf: RightFit, s: RFSet) {
  const e = extents(rf.room.outline);
  const step = 50;
  const inside = (b: Box, x: number, y: number) => x >= b[0] && x < b[2] && y >= b[1] && y < b[3];
  const zones = s.zones.filter(([w]) => w !== "above the motors").map(([, z]) => z);
  const swings = rf.room.doors.map((d) => d.swing).filter(Boolean) as Box[];
  const n = { fixed: 0, set: 0, service: 0, door: 0, free: 0 };
  for (let x = e.x0 + step / 2; x < e.x1; x += step) {
    for (let y = e.y0 + step / 2; y < e.y1; y += step) {
      if (rf.room.things.some((t) => inside(t.box, x, y))) n.fixed++;
      else if (inside(s.body, x, y)) n.set++;
      else if (zones.some((z) => inside(z, x, y))) n.service++;
      else if (swings.some((z) => inside(z, x, y))) n.door++;
      else n.free++;
    }
  }
  const cell = (step * step) / 1e6;
  const total = Object.values(n).reduce((a, b) => a + b, 0);
  return (Object.keys(n) as (keyof typeof n)[]).map((k) => ({ key: k, m2: n[k] * cell, share: total ? n[k] / total : 0 }));
}
