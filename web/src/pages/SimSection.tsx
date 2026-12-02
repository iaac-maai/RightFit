// The Fit check's second part, the simulators (2 Dec 2026): pick a pump set in the list, and both views follow it,
// the room in 3D (drag the set, turn it) and the building's supply at the peak hour. The first part of the Fit check,
// the checks from Revit, stays as it is; these views read the same check and the same data sheet readings.
import { lazy, Suspense, useEffect, useState } from "react";
import { api } from "../api";
import { CandidateList, picks } from "./FitWorkspace";
import { SupplySim } from "./SupplySim";
import { arLink, type ArSet } from "../ar";
import { Modal } from "../ui";
import { short, type RFSet, type RightFit as RF } from "../rightfit";

const Simulator = lazy(() => import("./Simulator")); // three.js loads only when the simulator opens

export function SimSection({ projectId, runId }: { projectId: string; runId?: string }) {
  const [rf, setRf] = useState<RF | null | undefined>(undefined);
  const [key, setKey] = useState("");
  const [ar, setAr] = useState<ArSet | null>(null);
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
          <div className="fw-stage-bar"><b>The room in 3D</b><span className="fw-note">drag the set · R turns it · drag the room to look around</span>
            {on.drawn && <button type="button" className="btn small" onClick={() => setAr(arOf(on.s))}>View in AR</button>}</div>
          {on.drawn
            ? <Suspense fallback={<span className="spinner" aria-label="Loading" />}><Simulator key={on.key} rf={rf} s={on.s} /></Suspense>
            : <p className="fw-empty">The check did not send this candidate's position, so it cannot be put in the room.</p>}
        </article>
        <article className="fw-stage">
          <div className="fw-stage-bar"><b>The building's water</b><span className="fw-note">the peak hour, through an illustrative building</span></div>
          <SupplySim projectId={projectId} pickId={on.s.set.id} />
        </article>
      </div>
      <ArShare a={ar} onClose={() => setAr(null)} />
    </section>
  );
}

// The set for the AR page: its size and its service space, read back from the check's own boxes around it
function arOf(s: RFSet): ArSet {
  const b = s.body, z = (name: RegExp) => s.zones.find(([w]) => name.test(w))?.[1];
  const f = z(/front/), side = z(/side/), back = z(/back/), top = z(/above|top/);
  return {
    n: `${s.set.maker ? `${s.set.maker} ` : ""}${short(s.label)}`.trim(),
    L: s.set.L ?? b[2] - b[0], W: s.set.W ?? b[3] - b[1], H: s.set.H ?? (b[5] ?? 0) - (b[4] ?? 0), p: s.set.pumps ?? 2,
    f: f ? f[3] - f[1] : 0, s: side ? side[2] - side[0] : 0, b: back ? back[3] - back[1] : 0, t: top ? (top[5] ?? 0) - (top[4] ?? 0) : 0,
  };
}

// A QR code and a link to the set in AR: scanned with a phone, it opens the set at real size on the floor
function ArShare({ a, onClose }: { a: ArSet | null; onClose: () => void }) {
  const [qr, setQr] = useState("");
  const url = a ? `${window.location.origin}${arLink(a)}` : "";
  useEffect(() => {
    setQr("");
    if (!url) return;
    import("qrcode").then((q) => q.toDataURL(url, { margin: 1, width: 360, color: { dark: "#15191a", light: "#ffffff" } })).then(setQr, () => setQr(""));
  }, [url]);
  return (
    <Modal open={Boolean(a)} onClose={onClose} title="View it in your room">
      {a && (
        <div className="ar-share">
          <p>Scan with a phone camera: <b>{a.n}</b> stands on the floor at its real size, {a.L} × {a.W} × {a.H} mm, with its service space around it. The link holds only the set's size; anyone with it can open it, without an account.</p>
          {qr ? <img src={qr} alt={`QR code to see ${a.n} in AR`} width={240} height={240} /> : <span className="spinner" aria-label="Making the code" />}
          <a className="btn p" href={arLink(a)} target="_blank" rel="noreferrer">Open on this device</a>
        </div>
      )}
    </Modal>
  );
}
