// How long each package took, step by step, read from the activity log (spec/features/package_timing.md): nothing is
// typed in and nobody presses a stopwatch. The numbers are for the comparison with the review done by hand (#13, #18).
//   upload  from "Add the package" to the last file stored (package.added → package.uploaded)
//   reading the AI reading, timed on the server from start to end (package.read, detail.ms)
//   review  the reviewers' ticks and decisions after the reading, up to the answer the form got
// The review's "active" time adds up the gaps between one action and the next and leaves out every gap over BREAK_MS:
// a person who stops for lunch or for the night is not counted as reviewing. It is a lower bound, and is labelled so.
import type { Activity } from "./score_rules";

export const BREAK_MS = 15 * 60_000;
const REVIEW = new Set(["review.confirmed", "review.decided", "review.ai_decided", "review.dated"]);

export interface Timing {
  code: string;
  addedAt: string | null;
  uploadMs: number | null;
  readAt: string | null;
  readMs: number | null;
  changes: number;          // ticks and decisions made after the reading
  confirmed: number;        // of which: readings confirmed
  reviewActiveMs: number | null;
  reviewElapsedMs: number | null; // from the end of the reading (or the first change) to the answer, breaks included
  answer: string | null;
  answeredAt: string | null;
}

const ms = (a: string, b: string) => Date.parse(b) - Date.parse(a);

// log: one project's events, any order; only the package.* and review.* ones are read
export function timings(log: Pick<Activity, "action" | "at" | "detail">[]): Timing[] {
  const by = new Map<string, Pick<Activity, "action" | "at" | "detail">[]>();
  for (const e of [...log].sort((a, b) => a.at.localeCompare(b.at))) {
    const code = typeof e.detail.code === "string" ? e.detail.code : "";
    if (code && (e.action.startsWith("package.") || REVIEW.has(e.action))) by.set(code, [...(by.get(code) ?? []), e]);
  }
  return [...by.entries()].sort(([a], [b]) => a.localeCompare(b)).map(([code, events]) => one(code, events));
}

function one(code: string, events: Pick<Activity, "action" | "at" | "detail">[]): Timing {
  const added = events.find((e) => e.action === "package.added");
  const uploaded = events.find((e) => e.action === "package.uploaded"); // the first batch of files; files added later are a fix
  // the answer that stands: the last one recorded, unless it was cleared after
  const lastAnswer = events.filter((e) => e.action === "package.answered").at(-1);
  const answered = lastAnswer && ["A", "B", "C"].includes(String(lastAnswer.detail.answer)) ? lastAnswer : undefined;
  // the reading the answer was given on: a package read again after its answer keeps the reading before it
  const reads = events.filter((e) => e.action === "package.read");
  const read = answered ? reads.filter((e) => e.at <= answered.at).at(-1) : reads[0];
  const changes = events.filter((e) => REVIEW.has(e.action) && (!read || e.at >= read.at) && (!answered || e.at <= answered.at));
  // the review's moments: the end of the reading, each change, the answer
  const moments = [read?.at, ...changes.map((e) => e.at), answered?.at].filter((t): t is string => Boolean(t));
  let active = 0;
  for (let i = 1; i < moments.length; i++) {
    const gap = ms(moments[i - 1], moments[i]);
    if (gap <= BREAK_MS) active += gap;
  }
  const readMs = Number(read?.detail.ms);
  return {
    code,
    addedAt: added?.at ?? null,
    uploadMs: added && uploaded ? ms(added.at, uploaded.at) : null,
    readAt: read?.at ?? null,
    readMs: read && Number.isFinite(readMs) ? readMs : null, // readings made before the timing started have no ms
    changes: changes.length,
    confirmed: changes.filter((e) => e.action === "review.confirmed").length,
    reviewActiveMs: moments.length > 1 ? active : null,
    reviewElapsedMs: moments.length > 1 ? ms(moments[0], moments.at(-1)!) : null,
    answer: answered ? String(answered.detail.answer) : null,
    answeredAt: answered?.at ?? null,
  };
}

// A duration as people say it: 7 s, 1:22, 1 h 05
export function clock(msValue: number | null): string {
  if (msValue === null) return "—";
  const s = Math.round(msValue / 1000);
  if (s < 60) return `${s} s`;
  if (s < 3600) return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
  return `${Math.floor(s / 3600)} h ${String(Math.floor((s % 3600) / 60)).padStart(2, "0")}`;
}

// The middle value of the packages that have one, for the project's summary
export function median(values: (number | null)[]): number | null {
  const v = values.filter((x): x is number => x !== null).sort((a, b) => a - b);
  if (!v.length) return null;
  const mid = Math.floor(v.length / 2);
  return v.length % 2 ? v[mid] : Math.round((v[mid - 1] + v[mid]) / 2);
}

// The CSV a reviewer downloads for the comparison: one line per package, seconds
export function timingCsv(rows: (Timing & { formNo?: string })[]): string {
  const sec = (v: number | null) => (v === null ? "" : String(Math.round(v / 1000)));
  const head = "package,form,added_at,upload_s,read_s,review_active_s,review_elapsed_s,changes,readings_confirmed,answer,answered_at";
  const quote = (s: string) => (/[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s);
  return [head, ...rows.map((r) => [r.code, quote(r.formNo ?? ""), r.addedAt ?? "", sec(r.uploadMs), sec(r.readMs), sec(r.reviewActiveMs),
    sec(r.reviewElapsedMs), r.changes, r.confirmed, r.answer ?? "", r.answeredAt ?? ""].join(","))].join("\n") + "\n";
}
