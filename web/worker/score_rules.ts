// The scoreboard's rules (spec/features/scoreboard.md), plain functions with no database, so score_rules.test.ts checks them.

export interface Activity { actor: string; action: string; at: string; detail: Record<string, unknown> }
export interface Person { id: string; name: string; role: string }
export interface Score {
  id: string; name: string; role: string;
  caught: number;            // findings this person kept in the answer: a real problem against the BOQ or a rule
  reviews: number;           // packages this person answered (A, B or C)
  uploads: number;           // packages this person added
  freedM2: number;           // floor given back by a smaller set this person swapped in, in Revit
  agreed: number; overturned: number; // a second reviewer's later decision on this person's findings
  accuracy: number | null;   // agreed / (agreed + overturned), once there is at least one second look
  clashes: number;           // fit checks this person ran that found the set does not fit
  days: Record<string, number>; // actions per day (YYYY-MM-DD)
  streak: number; longest: number;
  badges: string[];
}

export const BADGES: Record<string, string> = {
  first_maf: "First MAF checked",
  ten_reviews: "10 reviews",
  first_clash: "First clash found in Revit",
};

const day = (at: string) => at.slice(0, 10);
const addDays = (d: string, n: number) => new Date(Date.parse(`${d}T00:00:00Z`) + n * 864e5).toISOString().slice(0, 10);

// Consecutive active days ending today (or yesterday: today is not over yet), and the longest run
export function streaks(days: string[], today: string) {
  const set = new Set(days);
  let longest = 0;
  for (const d of set) {
    if (set.has(addDays(d, -1))) continue; // count each run once, from its first day
    let n = 1;
    while (set.has(addDays(d, n))) n++;
    longest = Math.max(longest, n);
  }
  let end = set.has(today) ? today : addDays(today, -1), streak = 0;
  while (set.has(end)) { streak++; end = addDays(end, -1); }
  return { streak, longest };
}

// Everything above for each member, from the log, the packages' uploaders and the decisions kept per reviewer name
export function scores(people: Person[], log: Activity[], uploads: Record<string, number>, kept: Record<string, number>, today: string): Score[] {
  return people.map((p) => {
    const mine = log.filter((e) => e.actor === p.id);
    const days: Record<string, number> = {};
    for (const e of mine) days[day(e.at)] = (days[day(e.at)] ?? 0) + 1;
    const answered = new Set(mine.filter((e) => e.action === "package.answered").map((e) => String(e.detail.code)));
    const decided = mine.some((e) => e.action === "review.decided" || e.action === "review.confirmed");
    const looks = log.filter((e) => e.action === "review.second_look" && e.detail.of === p.id);
    const agreed = looks.reduce((a, e) => a + Number(e.detail.agreed ?? 0), 0);
    const overturned = looks.reduce((a, e) => a + Number(e.detail.overturned ?? 0), 0);
    const clashes = mine.filter((e) => e.action === "fitcheck.run" && e.detail.verdict === "FAIL").length;
    // the most floor one swap gave back, not the sum: swapping back and forth would add up otherwise
    const freedM2 = Math.max(0, ...mine.filter((e) => e.action === "fitcheck.run").map((e) => Number(e.detail.freed_m2) || 0));
    const reviews = answered.size;
    const badges = [
      (reviews > 0 || decided) && "first_maf",
      reviews >= 10 && "ten_reviews",
      clashes > 0 && "first_clash",
    ].filter(Boolean) as string[];
    return {
      id: p.id, name: p.name, role: p.role, caught: kept[p.name] ?? 0, reviews, uploads: uploads[p.id] ?? 0, freedM2,
      agreed, overturned, accuracy: agreed + overturned ? agreed / (agreed + overturned) : null, clashes, days,
      ...streaks(Object.keys(days), today), badges,
    };
  });
}

// What a second reviewer's decisions say about the first: for each finding already decided by someone else, the same
// decision agrees with them and the other one overturns them. Grouped by the first reviewer's name.
export function secondLooks(before: Record<string, { decision?: string; decided_by?: string } | undefined>,
                            changes: Record<string, { decision?: string } | null>, me: string) {
  const out: Record<string, { agreed: number; overturned: number }> = {};
  for (const [key, change] of Object.entries(changes)) {
    const prev = before[key];
    if (!change || !prev?.decided_by || prev.decided_by === me) continue;
    const o = (out[prev.decided_by] ??= { agreed: 0, overturned: 0 });
    if (prev.decision === change.decision) o.agreed++; else o.overturned++;
  }
  return out;
}

