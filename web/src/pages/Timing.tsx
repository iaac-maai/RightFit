// How long each package took, step by step, measured by RightFit from its own log (worker/timing_rules.ts,
// spec/features/package_timing.md): the package page shows its own line, the Packages page the project's summary.
import { BREAK_MS, clock, median, timingCsv, type Timing } from "../../worker/timing_rules";
import { useData } from "./ProjectData";
import { save } from "./Review";

type Row = Timing & { formNo?: string };
const ACTIVE_NOTE = `Review: the time between one tick or decision and the next, from the end of the reading to the answer; a gap over ${BREAK_MS / 60_000} minutes counts as a break and is left out, so it is the least the review took.`;

// One package: upload, reading, review, answer
export function PackageTiming({ projectId, code }: { projectId: string; code: string }) {
  const { data } = useData<{ packages: Row[] }>(`/api/projects/${projectId}/timing`);
  const t = data?.packages.find((p) => p.code === code);
  if (!t) return null;
  return (
    <p className="meta timing" title={ACTIVE_NOTE}>
      Timed by RightFit: upload {clock(t.uploadMs)} · AI reading {clock(t.readMs)} · review {clock(t.reviewActiveMs)}
      {t.changes ? ` (${t.changes} ticks and decisions)` : ""}{t.answer ? ` · answered ${t.answer}` : " · not answered yet"}
    </p>
  );
}

// The project: every timed package, the median of each step, and the CSV for the comparison with the review by hand
export function TimingSummary({ projectId }: { projectId: string }) {
  const { data } = useData<{ packages: Row[] }>(`/api/projects/${projectId}/timing`);
  const rows = (data?.packages ?? []).filter((t) => t.uploadMs !== null || t.readMs !== null || t.reviewActiveMs !== null);
  if (!rows.length) return null;
  const steps: [string, (t: Row) => number | null][] = [
    ["Upload", (t) => t.uploadMs], ["AI reading", (t) => t.readMs], ["Review", (t) => t.reviewActiveMs], ["Review, breaks included", (t) => t.reviewElapsedMs],
  ];
  return (
    <section className="sheet" aria-label="Time per package">
      <div className="sheet-head">
        <span className="lab">Time per package, measured by RightFit</span>
        <span className="count">{rows.length} timed</span>
        <button type="button" className="btn small" onClick={() => save("rightfit_time_per_package.csv", timingCsv(rows), "text/csv")}>Export CSV</button>
      </div>
      <p className="sheet-note">Median of the timed packages: {steps.map(([name, of]) => `${name.toLowerCase()} ${clock(median(rows.map(of)))}`).join(" · ")}. {ACTIVE_NOTE}</p>
      <div className="table-wrap">
        <table className="table">
          <thead><tr><th>Form</th>{steps.map(([name]) => <th key={name}>{name}</th>)}<th>Ticks and decisions</th><th>Answer</th></tr></thead>
          <tbody>
            {rows.map((t) => (
              <tr key={t.code}>
                <td className="typed">{t.formNo ?? t.code}</td>
                {steps.map(([name, of]) => <td key={name}>{clock(of(t))}</td>)}
                <td>{t.changes}</td>
                <td>{t.answer ?? "—"}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  );
}
