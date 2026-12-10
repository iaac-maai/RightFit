// The reviewer's comments on the previous revision of a form, carried to the new revision, each marked resolved or not.
// No AI: a comment from a check is matched to the same check on the new revision; an accepted AI finding is left
// to the reviewer, since nothing fixed can tell whether it was answered.
type R = { key: string; check: string; item: string | null; rules: { id: string }[]; verdict: string; confirmed: boolean; comment: string | null };
type F = { title: string; suggested_comment: string; status: string };
export type View = { results: R[]; ai_findings: F[] };
export type Carried = { comment: string; status: "resolved" | "open" | "to check"; why: string; now?: string };

// shortcut: the item's number after the package code (P01-1 → 1) stands for the same product; a rev 1 that
// reorders its products would mismatch, upgrade to matching by model when that happens.
const same = (r: R) => [r.check, (r.item ?? "").split("-").pop(), r.rules.map((x) => x.id).join(","), r.key.split("|").pop()].join("|");

export function carry(before: View, now: View): Carried[] {
  const index = new Map(now.results.map((r) => [same(r), r]));
  const out: Carried[] = [];
  for (const r of before.results) {
    if (!r.comment || out.some((c) => c.comment === r.comment)) continue;
    const n = index.get(same(r));
    if (!n) out.push({ comment: r.comment, status: "to check", why: "this check did not run on the new revision" });
    else if (n.verdict === "pass" && n.confirmed) out.push({ comment: r.comment, status: "resolved", why: "the check passes on confirmed readings" });
    else if (n.verdict === "pass") out.push({ comment: r.comment, status: "open", why: "the check would pass once its readings are confirmed" });
    else out.push({ comment: r.comment, status: "open", why: `the check still gives ${n.verdict}`, now: n.comment ?? undefined });
  }
  for (const f of before.ai_findings.filter((f) => f.status === "accepted")) {
    out.push({ comment: f.suggested_comment, status: "to check", why: "an AI finding: read the new revision to decide" });
  }
  return out;
}
