// Plain geometry for the project's drawings outside the fit check: the timeline band of packages, the equipment's
// identity card and the water Sankey. No React here, so visuals.test.ts checks it.
import type { PackageReview, PackageRow } from "./types";

// ---------------------------------------------------------------- the project's timeline

// One patch per package on the band: its day, and its colour from the answer a reviewer recorded, else RightFit's
// draft letter (marked as a draft), else not read yet
export interface Patch { code: string; formNo: string; day: string; letter: "A" | "B" | "C" | null; draft: boolean }
export function patches(rows: PackageRow[]): Patch[] {
  return rows.map((p) => ({
    code: p.code, formNo: p.formNo,
    day: (p.answeredAt ?? p.reviewedAt ?? p.uploadedAt ?? p.importedAt ?? "").slice(0, 10),
    letter: p.answer ?? p.letter, draft: !p.answer && Boolean(p.letter),
  })).filter((p) => p.day).sort((a, b) => a.day.localeCompare(b.day) || a.code.localeCompare(b.code));
}

// The band's days, from the first patch to the last (at least a week), and where each patch sits: its day's column
// and its place in that day's stack
export function band(ps: Patch[]) {
  const t = (d: string) => Date.parse(`${d}T00:00:00Z`) / 864e5;
  if (!ps.length) return { days: 0, first: "", placed: [] as (Patch & { col: number; row: number })[], rows: 0 };
  const first = ps[0].day, last = ps[ps.length - 1].day;
  const days = Math.max(7, t(last) - t(first) + 1);
  const seen: Record<string, number> = {};
  const placed = ps.map((p) => ({ ...p, col: t(p.day) - t(first), row: (seen[p.day] = (seen[p.day] ?? -1) + 1) }));
  return { days, first, placed, rows: Math.max(...placed.map((p) => p.row)) + 1 };
}

// ---------------------------------------------------------------- the water Sankey

// Links between two stacks of the same total, filled in order (the first source feeds the first targets): each link
// with its value and where it starts on the left stack and ends on the right one, both measured from the top
export interface Node { label: string; v: number }
export function links(left: Node[], right: Node[]) {
  const out: { from: number; to: number; v: number; y0: number; y1: number }[] = [];
  const l = left.map((n) => Math.max(0, n.v)), r = right.map((n) => Math.max(0, n.v));
  let i = 0, j = 0, yl = 0, yr = 0;
  while (i < l.length && j < r.length) {
    const v = Math.min(l[i], r[j]);
    if (v > 1e-9) out.push({ from: i, to: j, v, y0: yl, y1: yr });
    yl += v; yr += v; l[i] -= v; r[j] -= v;
    if (l[i] <= 1e-9) i++;
    if (r[j] <= 1e-9) j++;
  }
  return out;
}

// ---------------------------------------------------------------- asked against offered


// For each product with a duty point (check V1), what the form asks and what the product gives, pair by pair:
// duty_flow with flow, duty_head with head, duty_airflow_supply with airflow_supply ...
export function askedOffered(v: PackageReview) {
  return v.results.filter((r) => r.check === "V1").map((r) => {
    const val = (k: string) => r.evidence.find((e) => e.key === k);
    const pairs = r.evidence.filter((e) => e.key.startsWith("duty_") && typeof e.value === "number").map((a) => {
      const g = val(a.key.slice(5));
      return { what: a.what.replace(/^Required /, "").replace(/ \(form\)$/, ""), asked: a.value as number,
        got: typeof g?.value === "number" ? g.value : null, unit: a.unit ?? "" };
    });
    return { product: r.product ?? r.item ?? "", verdict: r.verdict, pairs };
  }).filter((x) => x.pairs.length);
}

// ---------------------------------------------------------------- the equipment's identity card

// A product's size as the documents give it: "7080 x 1080 x 2240" with "mm (L x W x H)" or "mm (H x W x D)"
export function sizeOf(value: unknown, unit: string | null | undefined) {
  const n = String(value ?? "").match(/\d+(?:\.\d+)?/g)?.map(Number);
  const order = String(unit ?? "").match(/\(([A-Z])\s*x\s*([A-Z])\s*x\s*([A-Z])\)/);
  if (!n || n.length !== 3 || !order || !/^mm/.test(String(unit))) return null;
  const by = Object.fromEntries(order.slice(1).map((k, i) => [k, n[i]]));
  const L = by.L ?? by.W, H = by.H, D = by.W && by.L ? by.W : by.D;
  return L && H && D ? { L, W: D, H } : null;
}

// What kind of thing it is, from the values the reader found, for its silhouette
export function shapeOf(keys: string[]): "pump" | "ahu" | "outdoor" | "box" {
  if (keys.includes("airflow_supply")) return "ahu";
  if (keys.includes("refrigerant") && keys.includes("cooling_capacity")) return "outdoor";
  if (keys.includes("head") || keys.includes("duty_head")) return "pump";
  return "box";
}

// One mark for a product: ✕ when a check flags it, ? when one is unclear, ✓ when every check passes
export function markOf(v: PackageReview, itemId: string): "ok" | "no" | "q" {
  const mine = v.results.filter((r) => r.item === itemId && !r.dismissed);
  return mine.some((r) => r.verdict === "flag") ? "no" : mine.some((r) => r.verdict === "unclear") ? "q" : "ok";
}
