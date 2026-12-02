// The Fit check's second part, the simulators (2 Dec 2026): pick a pump set in the list, and both views follow it,
// the room in 3D (drag the set, turn it) and the building's supply at the peak hour. The first part of the Fit check,
// the checks from Revit, stays as it is; these views read the same check and the same data sheet readings.
import { lazy, Suspense, useEffect, useState } from "react";
import { api } from "../api";
import type { RightFit as RF } from "../rightfit";
import { CandidateList, picks } from "./FitWorkspace";
import { SupplySim } from "./SupplySim";

const Simulator = lazy(() => import("./Simulator")); // three.js loads only when the simulator opens

export function SimSection({ projectId, runId }: { projectId: string; runId?: string }) {
  const [rf, setRf] = useState<RF | null | undefined>(undefined);
  const [key, setKey] = useState("");
  useEffect(() => {
    if (!runId) { setRf(null); return; }
    api<{ rightfit?: RF }>(`/api/projects/${projectId}/fitcheck/runs/${runId}`).then((r) => setRf(r.rightfit ?? null), () => setRf(null));
  }, [projectId, runId]);
  if (rf === undefined) return <span className="spinner" aria-label="Loading" />;
  if (!rf) return <p className="sheet-note">Run Check Pump in Revit first: the simulators use the room and the sets that check sends.</p>;
  const list = picks(rf);
  const on = list.find((p) => p.key === key) ?? list[0];
  return (
    <section className="sim-sec" aria-label="Simulators">
      <header className="fw-head">
        <h2>Simulators · room {rf.room.name ?? ""}</h2>
        <span>pick a pump set: the room and the building follow it</span>
      </header>
      <div className="sim-grid">
        <CandidateList list={list} on={on.key} onPick={setKey} />
        <article className="fw-stage">
          <div className="fw-stage-bar"><b>The room in 3D</b><span className="fw-note">drag the set · R turns it · drag the room to look around</span></div>
          {on.drawn
            ? <Suspense fallback={<span className="spinner" aria-label="Loading" />}><Simulator key={on.key} rf={rf} s={on.s} /></Suspense>
            : <p className="fw-empty">The check did not send this candidate's position, so it cannot be put in the room.</p>}
        </article>
        <article className="fw-stage">
          <div className="fw-stage-bar"><b>The building's water</b><span className="fw-note">the peak hour, through an illustrative building</span></div>
          <SupplySim projectId={projectId} pickId={on.s.set.id} />
        </article>
      </div>
    </section>
  );
}
