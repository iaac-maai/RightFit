// The top of a project's Overview (the mockup of 1 Dec 2026): four numbers, the plan, what waits for an answer and what
// happened lately. Everything is counted from the project's own packages and fit checks; nothing is estimated.
import { useEffect, useState } from "react";
import { api, go } from "../api";

const dm = (iso: string) => new Date(iso).toLocaleDateString("en-GB", { day: "numeric", month: "short" });
import { short } from "../rightfit";
import type { PackageRow } from "../types";
import { ProjectMap } from "./FloorPlan";

interface Run { id: string; at: string; action: "check" | "preview" | "swap"; setLabel: string; verdict: string; room: string; ranBy: string | null }
const DOING: Record<Run["action"], string> = { check: "checked", preview: "previewed", swap: "swapped in" };

export function OverviewTop({ projectId, boqLines, seesAll }: { projectId: string; boqLines: number; seesAll: boolean }) {
  const [packages, setPackages] = useState<PackageRow[] | null>(null);
  const [runs, setRuns] = useState<Run[]>([]);
  useEffect(() => {
    api<{ packages: PackageRow[] }>(`/api/projects/${projectId}/packages`).then((d) => setPackages(d.packages ?? []), () => setPackages([]));
    if (seesAll) api<{ runs: Run[] }>(`/api/projects/${projectId}/fitcheck`).then((d) => setRuns(d.runs ?? []), () => undefined);
  }, [projectId, seesAll]);
  if (!packages) return <span className="spinner" aria-label="Loading" />;

  const read = packages.filter((p) => p.letter);
  const waiting = read.filter((p) => !p.answer);
  const answered = packages.filter((p) => p.answer);
  const lastCheck = runs.find((r) => r.action === "check" || r.action === "swap");
  const pkg = (p: PackageRow) => `/p/${projectId}/packages/${p.code}`;
  const fit = `/p/${projectId}/fitcheck`;

  // what happened lately: packages added, drafted and answered, and the fit checks run from Revit
  const events: { at: string; text: string; href: string }[] = [];
  for (const p of packages) {
    const added = p.uploadedAt ?? p.importedAt;
    if (added) events.push({ at: added, text: `${p.formNo} added`, href: pkg(p) });
    if (p.reviewedAt && p.letter) events.push({ at: p.reviewedAt, text: `RightFit drafted ${p.formNo}: ${p.letter}`, href: pkg(p) });
    if (p.answeredAt && p.answer) events.push({ at: p.answeredAt, text: `${p.formNo} answered ${p.answer}`, href: pkg(p) });
  }
  for (const r of runs.slice(0, 8)) events.push({ at: r.at, text: `${r.ranBy ?? "Revit"} ${DOING[r.action]} ${short(r.setLabel)}`, href: fit });
  events.sort((a, b) => b.at.localeCompare(a.at));

  return (
    <>
      <div className="ov-kpis">
        <a className="ov-kpi" href={`/p/${projectId}/packages`} onClick={go(`/p/${projectId}/packages`)}>
          <span>Packages</span><b>{packages.length}</b>
          <i className="ov-bar"><i style={{ width: `${packages.length ? (read.length / packages.length) * 100 : 0}%` }} /></i>
          <small>{read.length} read · {packages.length - read.length} not read yet</small>
        </a>
        <a className="ov-kpi" href={`/p/${projectId}/packages`} onClick={go(`/p/${projectId}/packages`)}>
          <span>Waiting for an answer</span><b>{waiting.length}</b>
          <small>{waiting.length ? `drafted ${[...new Set(waiting.map((p) => p.letter))].join(", ")} by RightFit` : "nothing drafted waits"}</small>
        </a>
        <a className="ov-kpi" href={`/p/${projectId}/boq`} onClick={go(`/p/${projectId}/boq`)}>
          <span>BOQ lines</span><b>{boqLines}</b><small>{answered.length} {answered.length === 1 ? "form" : "forms"} answered so far</small>
        </a>
        {seesAll && (
          <a className="ov-kpi" href={fit} onClick={go(fit)}>
            <span>Fit checks</span><b>{runs.length}</b>
            <small>{lastCheck ? `last: ${short(lastCheck.setLabel)} in ${lastCheck.room}, ${dm(lastCheck.at)}` : "none run from Revit yet"}</small>
          </a>
        )}
      </div>

      <div className="ov-main">
        <div className="ov-plan">{seesAll && <ProjectMap projectId={projectId} />}</div>
        <div className="ov-side">
          <section className="ov-card" aria-label="Waiting for you">
            <header><b>Waiting for you</b><span>{waiting.length + (lastCheck ? 1 : 0)}</span></header>
            {waiting.slice(0, 5).map((p) => (
              <a key={p.code} className="ov-row" href={pkg(p)} onClick={go(pkg(p))}>
                <i className={`letter sm ${p.letter}`}>{p.letter}</i>
                <span><b>{p.formNo}</b> · {p.items[0] ?? ""}{p.items.length > 1 ? ` +${p.items.length - 1}` : ""}<small>{p.problems ?? 0} problems · {p.questions ?? 0} questions</small></span>
                <em>Review</em>
              </a>
            ))}
            {lastCheck && (
              <a className="ov-row" href={fit} onClick={go(fit)}>
                <i className="ov-ico" aria-hidden="true">▣</i>
                <span><b>{lastCheck.room}</b> · fit check<small>{short(lastCheck.setLabel)}</small></span>
                <em>Open</em>
              </a>
            )}
            {!waiting.length && !lastCheck && <p className="ov-none">Nothing waits for you.</p>}
          </section>
          <section className="ov-card" aria-label="Activity">
            <header><b>Activity</b></header>
            {events.slice(0, 6).map((e, i) => (
              <a key={i} className="ov-event" href={e.href} onClick={go(e.href)}><time>{dm(e.at)}</time><span>{e.text}</span></a>
            ))}
            {!events.length && <p className="ov-none">Nothing yet.</p>}
          </section>
        </div>
      </div>
    </>
  );
}
