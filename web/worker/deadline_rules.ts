// How long a form has waited for its answer, against the project's contractual answer time (spec/features/answer_deadline.md).
// Idea from Second Look (their counters on the wall). The days count from the day the package reached RightFit.

export interface Deadline { days: number; working: boolean } // working: Monday to Friday only
export const DEFAULT_DEADLINE: Deadline = { days: 14, working: false };
export const MAX_DAYS = 120;

export const validDeadline = (days: unknown, working: unknown): Deadline | null =>
  Number.isInteger(days) && (days as number) >= 1 && (days as number) <= MAX_DAYS && typeof working === "boolean"
    ? { days: days as number, working } : null;

const day = (iso: string) => Math.floor(Date.parse(`${iso.slice(0, 10)}T00:00:00Z`) / 864e5);

// shortcut: working days skip only weekends, not public holidays; add a holiday list if a contract counts them
export function daysBetween(from: string, to: string, working: boolean): number {
  const a = day(from), b = day(to);
  if (!working) return Math.max(0, b - a);
  let n = 0;
  for (let d = a + 1; d <= b; d++) { const w = new Date(d * 864e5).getUTCDay(); if (w !== 0 && w !== 6) n++; }
  return n;
}

export interface Wait { waited: number; left: number | null; overdue: boolean } // left: null once answered
// sent: when the package came in; answered: when a reviewer recorded A, B or C; today: the date to count to
export function wait(sent: string | null | undefined, answered: string | null | undefined, today: string, d: Deadline): Wait | null {
  if (!sent) return null;
  const waited = daysBetween(sent, answered ?? today, d.working);
  if (answered) return { waited, left: null, overdue: waited > d.days };
  return { waited, left: d.days - waited, overdue: waited > d.days };
}
