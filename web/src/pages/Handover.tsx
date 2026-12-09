// The handover record (spec/features/handover_record.md): the approved pumps with a QR code each, and one pump's
// record. For signed-in members of the project only; the Worker decides what is shown (worker/handover.ts).
import { lazy, Suspense, useCallback, useEffect, useState } from "react";
import "../handover.css";
import { ApiError, api, go } from "../api";
import { day, plural } from "../format";
import type { HandoverList, HandoverOne } from "../../worker/handover_rules";
import { Passport } from "./Passport";
import { fileUrl, TeamLock } from "./ProjectData";

const listPath = (projectId: string) => `/p/${projectId}/handover`;
const recordPath = (projectId: string, code: string, item: string) => `${listPath(projectId)}/${code}/${item}`;
const answerWord = (answer: string) => (answer === "B" ? "Approved with comments" : "Approved");

// the page-turning library loads only when a booklet is opened
const Booklet = lazy(() => import("./Booklet").then((m) => ({ default: m.Booklet })));

export function Handover({ id, code, item, booklet }: { id: string; code?: string; item?: string; booklet?: boolean }) {
  const path = `/api/projects/${id}/handover${code ? `/${code}/${item}` : ""}`;
  const [data, setData] = useState<HandoverList | HandoverOne | null>(null);
  const [error, setError] = useState("");
  const [locked, setLocked] = useState<string | null>(null);
  const load = useCallback(() => api<HandoverList | HandoverOne>(path).then(
    (found) => { setLocked(null); setData(found); },
    (err: Error) => {
      if (err instanceof ApiError && err.data.need === "team") setLocked(String(err.data.project ?? "This project"));
      else setError(err.message);
    },
  ), [path]);
  useEffect(() => { setData(null); setError(""); void load(); }, [load]);

  if (locked) return <TeamLock name={locked} onUnlocked={() => void load()} />;
  if (error) return <div className="screen narrow"><p className="err" role="alert">{error}</p></div>;
  // while the address has changed but its answer has not come, the old data has the wrong shape
  if (!data || Boolean(code) !== "code" in data) return <div className="screen"><span className="spinner" aria-label="Loading" /></div>;
  if (!("code" in data)) return <List projectId={id} list={data} />;
  if (booklet) return <Suspense fallback={null}><Booklet record={data} path={recordPath(id, data.code, data.product.id)} /></Suspense>;
  return <Record projectId={id} r={data} />;
}

function Qr({ path, label }: { path: string; label: string }) {
  const [src, setSrc] = useState("");
  useEffect(() => {
    // the code holds only the page's address; opening it still needs a signed-in member
    import("qrcode").then((q) => q.toDataURL(`${window.location.origin}${path}`, { margin: 1, width: 360, color: { dark: "#15191a", light: "#ffffff" } }))
      .then(setSrc, () => setSrc(""));
  }, [path]);
  return src ? <img className="ho-qr" src={src} alt={`QR code for the record of ${label}`} /> : <span className="ho-qr" aria-label="Making the code" />;
}

function List({ projectId, list }: { projectId: string; list: HandoverList }) {
  const count = list.forms.reduce((n, f) => n + f.pumps.length, 0);
  return (
    <div className="screen ho">
      <a className="back ho-screen" href={`/p/${projectId}`} onClick={go(`/p/${projectId}`)}>{list.project}</a>
      <header className="screen-head ho-screen">
        <h1>Approved pumps</h1>
        {count > 0 && <button type="button" className="btn p" onClick={() => window.print()}>Print QR labels ({count})</button>}
        <p>Pumps only. Each record opens for signed-in members of the project.</p>
      </header>
      {!count && <p className="sheet empty">No approved pump yet. A pump appears once the answer its form got is recorded on the package.</p>}
      {list.forms.map((f) => (
        <section key={f.code} className="sheet ho-form" aria-label={`${f.formNo} revision ${f.revision}`}>
          <div className="sheet-head ho-screen">
            <b className="typed">{f.formNo} rev {f.revision}</b>
            <i className={`letter sm ${f.answer}`}>{f.answer}</i>
            <span>{answerWord(f.answer)} · recorded {day(f.answeredAt)}</span>
            <span className="count">{plural(f.pumps.length, "pump", "pumps")}</span>
          </div>
          {f.pumps.map((p) => {
            const path = recordPath(projectId, f.code, p.id);
            return (
              <div key={p.id} className="ho-row">
                <Qr path={path} label={p.name} />
                <div className="ho-what">
                  <b className="typed">{p.name}</b>
                  <span>{[p.brand, p.model].filter(Boolean).join(" · ")}</span>
                  <span className="ho-print">{f.formNo} rev {f.revision}</span>
                  <span className="ho-print">Scan for the approval record. Sign in as a project member to open.</span>
                  <span className="meta ho-screen">{p.confirmed} of {p.confirmed + p.notShown} values confirmed · {plural(p.documents, "document", "documents")}</span>
                </div>
                <a className="ho-open ho-screen" href={path} onClick={go(path)}>Open record</a>
              </div>
            );
          })}
        </section>
      ))}
    </div>
  );
}

function Record({ projectId, r }: { projectId: string; r: HandoverOne }) {
  const back = listPath(projectId);
  const file = (name: string, page?: number) => fileUrl(projectId, r.code, name, page);
  return (
    <div className="screen narrow ho">
      <a className="back" href={back} onClick={go(back)}>All approved pumps</a>
      <header>
        <span className="lab">Handover record · {r.project}</span>
        <h1 className="typed">{r.approved ? r.product.name : `${r.formNo} rev ${r.revision}`}</h1>
        {r.approved && <p>{[r.product.brand, r.product.model].filter(Boolean).join(" · ")}</p>}
        {r.approved && r.passport && (
          <a className="btn ho-view" href={`${recordPath(projectId, r.code, r.product.id)}/passport`} onClick={go(`${recordPath(projectId, r.code, r.product.id)}/passport`)}>View as passport</a>
        )}
      </header>
      {r.later && (
        <p className="ho-warn">
          This record is for revision {r.revision}. The project holds revision {r.later.revision} of this form.{" "}
          {r.later.listed && <a href={recordPath(projectId, r.later.code, r.later.listed)} onClick={go(recordPath(projectId, r.later.code, r.later.listed))}>See its approved pumps</a>}
        </p>
      )}
      {!r.approved ? (
        <section className="sheet ho-pad">
          <b className="err">Not approved</b>
          <p>No answer that counts as approved is recorded on form {r.formNo} rev {r.revision}. No values or documents are shown.</p>
        </section>
      ) : (
        <>
          <section className="sheet ho-pad ho-answer">
            <i className={`letter ${r.answer}`}>{r.answer}</i>
            <div>
              <b>{answerWord(r.answer)}</b>
              <span>Form {r.formNo} rev {r.revision}</span>
              <span className="meta">Recorded {day(r.answeredAt)}{r.answeredBy ? ` by ${r.answeredBy}` : ""}</span>
              {r.answer === "B" && <span>See the signed form for the comments. RightFit does not hold them.</span>}
            </div>
          </section>
          {r.confirmedAfter > 0 && <p className="ho-warn">{plural(r.confirmedAfter, "value was", "values were")} confirmed after the answer was recorded.</p>}

          <section className="sheet" aria-label="Confirmed values">
            <div className="sheet-head"><span className="lab">Confirmed values</span></div>
            {r.values.map((v, n) => (
              <div key={n} className="ho-value">
                <span className="lab">{v.what}</span>
                <b className="typed ho-ink">{String(v.value)}{v.unit ? ` ${v.unit}` : ""}</b>
                <span className="meta">
                  <a href={file(v.source, typeof v.page === "number" ? v.page : undefined)} target="_blank" rel="noreferrer">{v.source}{v.page ? `, p. ${v.page}` : ""}</a>
                  {v.checkedBy ? `confirmed by ${v.checkedBy}` : ""}
                </span>
              </div>
            ))}
            <p className="sheet-note ho-pad">
              {r.values.length ? "" : "No value is confirmed yet. "}
              {r.notShown ? `${plural(r.notShown, "value is", "values are")} not confirmed and not shown.` : r.values.length ? "Every value read is confirmed." : ""}
            </p>
          </section>

          <section className="sheet" aria-label="Documents">
            <div className="sheet-head"><span className="lab">Documents for this pump</span></div>
            {r.documents.map((d) => (
              <a key={d.file} className="ho-doc" href={file(d.file)} target="_blank" rel="noreferrer">
                <b className="typed">{d.file}</b>
                <span className="meta">{[d.type, d.how, plural(d.pages, "page", "pages")].filter(Boolean).join(" · ")}</span>
                {!d.confirmed && <span className="ho-ai">matched by AI, not confirmed</span>}
              </a>
            ))}
            {!r.documents.length && <p className="sheet-note ho-pad">No document is matched to this pump.</p>}
            {r.otherFiles.length > 0 && <div className="sheet-head"><span className="lab">Other files of the form</span></div>}
            {r.otherFiles.map((name) => (
              <a key={name} className="ho-doc" href={file(name)} target="_blank" rel="noreferrer"><b className="typed">{name}</b></a>
            ))}
          </section>
        </>
      )}
      {r.passport && (r.approved || r.passport.sections.some((s) => s.fields.some((f) => f.entry))) && (
        <Passport path={`/api/projects/${projectId}/handover/${r.code}/${r.product.id}`} passport={r.passport} approved={r.approved} />
      )}
      {!r.passport && r.approved && (
        <section className="ho-soon" aria-label="Pump passport">
          <b>Passport not available yet</b>
          <span>Manufacturer, identity, delivery, installation and warranty cannot be shown or entered yet.</span>
        </section>
      )}
      <section className="ho-soon" aria-label="Maintenance, not built">
        <b>Maintenance: later</b>
        <span>Not built. RightFit holds no maintenance record of this pump.</span>
      </section>
      <p className="meta">This shows the project as it is today, not a frozen copy. RightFit records and does not certify.</p>
    </div>
  );
}
