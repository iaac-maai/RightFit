// One package's review online, in the laptop's three steps (app/review/views/review.js): the problems with what passed,
// what the AI read page by page, and the draft answer; the document opens beside them. Every result comes from the
// laptop's checks, run by the engine (web/engine/). A reviewer ticks readings and decides on findings and AI
// suggestions here; each change goes to the engine, which runs the checks again (spec/features/rightfit_online.md, 11).
import { AskedOffered, IdCards } from "./Sheets";
import { createContext, useContext, useEffect, useId, useState, type MouseEvent, type SyntheticEvent } from "react";
import { createPortal } from "react-dom";
import { api, go, navigate, post } from "../api";
import { day, plural } from "../format";
import {
  RULE_STATUS, STATUS_RULE, confirmedValues, groups, notAProblem, passed, placeOf, plainReason, quotesOf, readingPages, shown, why, type Place,
  formStatus, type Quote, type Row,
} from "../review";
import type { AiFinding, CheckResult, FormAnswer, Match, PackageData, PackageExtra, PackageFile, PackageReview, Reading, ReviewDoc } from "../types";
import type { Offer } from "../../worker/reuse";
import { AddPackage } from "./AddPackage";
import { fileUrl, useData } from "./ProjectData";
import { PackageTiming } from "./Timing";

export type Step = "problems" | "readings" | "answer";
const MAKER = "the manufacturer's copy";
const WIDE = "(min-width: 1180px)"; // the document opens beside the list only when both fit
const pad = (n: number) => String(n).padStart(2, "0");

// The open document, and how a page link opens one: beside the list on a wide screen, in a new tab otherwise
interface PaneApi {
  isDoc: (file: string) => boolean; url: (file: string, page?: number) => string;
  open: (place: Place) => void; show: (e: MouseEvent, place: Place) => void;
}
const Pane = createContext<PaneApi>({ isDoc: () => false, url: () => "", open: () => undefined, show: () => undefined });

function Linked({ text, name }: { text: string; name?: string }) {
  const parts = text.split(/(https?:\/\/[^\s)<]+)/g); // the links sit at the odd places
  return <>{parts.map((p, i) => (i % 2 ? <a key={i} href={p} target="_blank" rel="noreferrer">{name ?? p}</a> : p))}</>;
}

function PageLink({ file, page, quotes }: { file: string; page: number | string | null; quotes?: Quote[] }) {
  const pane = useContext(Pane);
  // a link the finding agent brought from the web opens in a new tab
  if (/^https:\/\//.test(file)) return <a className="goto" href={file} target="_blank" rel="noreferrer">{new URL(file).hostname}{page ? `, p. ${page}` : ""}</a>;
  if (!pane.isDoc(file)) return <span className="goto meta">form</span>;
  const n = Number(page) || 1;
  return <a className="goto" href={pane.url(file, n)} target="_blank" rel="noreferrer" onClick={(e) => pane.show(e, { file, page: n, quotes })}>p. {n}</a>;
}

// A value as the AI read it (violet, dashed) or as a person confirmed it (ink)
const Typed = ({ value, unit, ok }: { value: Reading["value"]; unit: string | null; ok: boolean }) =>
  value == null || value === "" ? <span className="typed none">not found</span>
    : <span className="typed"><span className={ok ? "co" : "un"}>{shown(value, unit)}</span></span>;

const Mark = ({ ok, by }: { ok: boolean; by?: string | null }) => (
  <span className={`mark${ok ? " y" : ""}`} title={ok ? `Confirmed${by ? ` by ${by}` : ""}` : "As the AI read it, not confirmed yet"}
    aria-label={ok ? "confirmed" : "not confirmed yet"}>{ok ? "✓" : ""}</span>
);

// What a reviewer may change, and how a change goes to the engine and comes back as the new review
interface EditApi { may: boolean; busy: boolean; change: (body: Record<string, unknown>) => Promise<boolean> }
const Edit = createContext<EditApi>({ may: false, busy: false, change: async () => false });
type Target = { kind: "value"; item: string; key: string } | { kind: "document"; file: string } | { kind: "match"; file: string; item: string | null };

// A reading's box: a tick a reviewer can set or clear; for anyone else, the mark of what was confirmed
function Tick({ target, ok, label, by }: { target: Target; ok: boolean; label: string; by?: string | null }) {
  const edit = useContext(Edit);
  if (!edit.may) return <Mark ok={ok} by={by} />;
  return (
    <input type="checkbox" className="tick-box" checked={ok} disabled={edit.busy} aria-label={label}
      title={ok ? `Confirmed${by ? ` by ${by}` : ""}` : "Tick it when it is correct"}
      onChange={(e) => void edit.change({ op: "confirm", targets: [{ ...target, verified: e.target.checked }] })} />
  );
}

export function PackageView({ projectId, code, step }: { projectId: string; code: string; step: Step }) {
  const { data, error } = useData<PackageData>(`/api/projects/${projectId}/packages/${code}`);
  const [place, setPlace] = useState<Place | null>(null);
  const [edited, setEdited] = useState<PackageReview | null>(null); // the review the last change brought back
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState("");
  const [adding, setAdding] = useState(false);
  const [recorded, setRecorded] = useState<FormAnswer | null | undefined>(undefined); // undefined: as loaded
  if (error) return <p className="err" role="alert">{error}</p>;
  if (!data) return <span className="spinner" aria-label="Loading" />;
  const { package: p, files, mayEdit } = data;
  const v = edited ?? data.review;
  const back = <a className="back" href={`/p/${projectId}/packages`} onClick={go(`/p/${projectId}/packages`)}>All packages</a>;
  const readIt = (again: boolean) => data.mayRead && (
    <p>
      <button type="button" className={again ? "btn" : "btn p"} disabled={busy} onClick={() => {
        setBusy(true);
        setProblem("");
        post(`/api/projects/${projectId}/packages/${code}/read`).then(() => window.location.reload(),
          (e: Error) => { setProblem(e.message); setBusy(false); });
      }}>{busy ? "Reading the package…" : again ? "Read again" : "Read with RightFit"}</button>{" "}
      <span className="sub" style={{ display: "inline" }}>{busy ? "A few minutes: keep this page open."
        : again ? "From the files as they are now; what you confirmed stays where the value is the same."
        : "The AI reads every value with its page; you confirm them after."}</span>
    </p>
  );
  const more = data.mayAdd && (
    <>
      <p><button type="button" className="btn" disabled={busy} onClick={() => setAdding(true)}>Add more files</button></p>
      <AddPackage projectId={projectId} code={code} open={adding} onClose={() => setAdding(false)}
        onDone={() => { setAdding(false); window.location.reload(); }} />
    </>
  );
  const remove = data.mayDelete && (
    <p>
      <button type="button" className="btn" disabled={busy} onClick={() => {
        if (!window.confirm(`Delete ${code} with its files and its reading? This cannot be undone.`)) return;
        setBusy(true);
        api(`/api/projects/${projectId}/packages/${code}`, { method: "DELETE" }).then(() => navigate(`/p/${projectId}/packages`),
          (e: Error) => { setProblem(e.message); setBusy(false); });
      }}>Delete package</button>
    </p>
  );
  if (!v || !v.results) {
    return (
      <>
        {back}
        <p className="band-note">{v ? "This draft is being updated from the laptop: open it again in a minute."
          : p.label === "Being read" ? "RightFit is reading this package: open it again in a few minutes."
          : "RightFit has not read this package yet: its files are here, the review comes once RightFit's reader has read it."}</p>
        {readIt(false)}
        {problem && <p className="err" role="alert">{problem}</p>}
        <PackageTiming projectId={projectId} code={code} />
        {more}
        {remove}
        <Files projectId={projectId} code={code} files={files} docs={[]} mayChange={Boolean(data.mayAdd)} />
      </>
    );
  }
  const docs = new Set(v.documents.map((d) => d.file));
  const url = (file: string, page?: number) => fileUrl(projectId, code, file, /\.pdf$/i.test(file) ? page : undefined);
  const pane: PaneApi = {
    isDoc: (file) => docs.has(file),
    url,
    open: setPlace, // the pane shows only on a wide screen (styles.css); on a narrow one the links open a tab
    show: (e, at) => {
      if (e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || !window.matchMedia(WIDE).matches) return;
      e.preventDefault();
      setPlace(at);
    },
  };
  const open = place ?? (v.documents[0] ? { file: v.documents[0].file, page: 1 } : null);
  const base = `/p/${projectId}/packages/${code}`;
  const c = v.counts;
  const ai = v.ai_findings.length;
  const steps: [Step, string, string][] = [
    ["problems", "1 Problems", `${plural(c.problems, "problem", "problems")}, ${plural(c.questions, "question", "questions")}${ai ? `, ${ai} AI` : ""}`],
    ["readings", "2 Readings", c.to_confirm ? `${c.to_confirm} of ${c.readings} to confirm` : "all confirmed"],
    ["answer", "3 Answer", `${plural(v.answer.lines.length, "comment", "comments")}`],
  ];
  const pages = v.documents.reduce((n, d) => n + d.pages, 0);
  const edit: EditApi = {
    may: Boolean(mayEdit),
    busy,
    change: async (body) => {
      setBusy(true);
      setProblem("");
      try {
        setEdited((await post<{ review: PackageReview }>(`/api/projects/${projectId}/packages/${code}/change`, body)).review);
        return true;
      } catch (err) {
        setProblem((err as Error).message);
        return false;
      } finally {
        setBusy(false);
      }
    },
  };

  return (
    <Pane.Provider value={pane}>
    <Edit.Provider value={edit}>
      {back}
      <header className="project-head">
        <div className="fld title"><span className="lab">Form</span><h2 className="typed big-title">MAF {v.form.form_no} rev {v.form.revision}</h2>
          {mayEdit && <FormFix formNo={v.form.form_no} revision={v.form.revision} edit={edit} />}</div>
        <div className="fld"><span className="lab">Package</span><span className="typed">{plural(v.items.length, "product", "products")}, {files.length} files, {pages} pages</span></div>
        <div className="fld"><span className="lab">Discipline</span><span className="typed">{p.discipline || "—"}</span></div>
      </header>

      <section className="sheet draft-sheet" aria-label="RightFit's draft answer">
        <div className="draft-answer">
          <i className={`letter ${v.status.letter}`}>{v.status.letter}</i>
          <div>
            <span className="lab">RightFit's draft answer, not an answer yet</span>
            <b>{v.status.label}</b>
            <span className="meta">
              RightFit's checks ran{p.reviewedAt && !edited ? ` on ${day(p.reviewedAt)}` : edited ? " again just now" : ""} for a review dated {day(v.review)}.
              {" "}Nobody has answered this form yet: the reviewers check the draft, change it and sign it.
            </span>
          </div>
        </div>
        <Answered projectId={projectId} code={code} answer={data.answer ?? null} may={Boolean(data.mayAnswer)} onChange={setRecorded} />
        {data.mayFind && (
          <p>
            <button type="button" className="btn" disabled={busy} onClick={() => {
              setBusy(true);
              setProblem("");
              post<{ review: PackageReview }>(`/api/projects/${projectId}/packages/${code}/find`).then((r) => { setEdited(r.review); setBusy(false); },
                (e: Error) => { setProblem(e.message); setBusy(false); });
            }}>{busy ? "Searching the makers' sites…" : "Find what's missing"}</button>{" "}
            <span className="sub" style={{ display: "inline" }}>The AI agent looks on the makers' sites for declarations, drinking water approvals, PED and ATEX papers. What it finds comes under Suggested by the AI reviewer, with its link, for you to accept or reject.</span>
          </p>
        )}
        <PackageTiming projectId={projectId} code={code} />
        <Since extra={data.extra ?? null} />
        <Carry projectId={projectId} previous={data.previous ?? null} />
        <details className="why-b">
          <summary>Why {v.status.letter}?</summary>
          <p>{STATUS_RULE[v.status.letter]}</p>
          <ul>{why(v).map((line) => <li key={line}><Linked text={line} name={MAKER} /></li>)}</ul>
        </details>
      </section>
      <p className="hold">
        {c.to_confirm ? `Nothing counts until a person confirms it: ${c.to_confirm} of ${c.readings} readings are still as the AI read them, so the results are what the checks would say. ` : "Every reading is confirmed. "}
        {mayEdit ? "Tick a reading when it is correct, beside a problem or page by page on the Readings step. Each tick and decision runs the checks again, as on the laptop."
          : "The reviewers confirm the readings and decide on the findings; you read the review."}
      </p>

      <nav className="steps" aria-label="Review steps">
        {steps.map(([key, label, sub]) => (
          <a key={key} href={`${base}/${key}`} onClick={go(`${base}/${key}`)} aria-current={step === key ? "page" : undefined}>
            {label}<small>{sub}</small>
          </a>
        ))}
        <span className="saving" role="status">{busy ? "Running the checks again…" : ""}</span>
      </nav>
      {problem && <p className="err" role="alert">{problem}</p>}

      <div className="review-work rv3">
        <div className="review-list">
          {step === "problems" && <Problems v={v} />}
          {step === "readings" && <Readings v={v} projectId={projectId} code={code} />}
          {step === "answer" && <Answer v={v} projectId={projectId} code={code} recorded={recorded === undefined ? data.answer ?? null : recorded} />}
        </div>
        {open && <Document v={v} step={step} place={open} url={url} extra={data.extra ?? null} onPlace={setPlace}
          image={(no, page) => `/api/projects/${projectId}/pages/${code}/${no}/${page}.png`} />}
      </div>

      <Files projectId={projectId} code={code} files={files} docs={v.documents} mayChange={Boolean(data.mayAdd)} />
      {problem && <p className="err" role="alert">{problem}</p>}
      {more}
      {readIt(true)}
      {remove}
    </Edit.Provider>
    </Pane.Provider>
  );
}

// The answer the form got, recorded by a reviewer once it is signed (MAF-36c): the BOQ register shows it on the lines
// the form covers. RightFit's draft letter above stays as it is.
const ANSWERS: [FormAnswer["answer"], string][] = [["A", "Approved"], ["B", "Approved with comments"], ["C", "Revise and resubmit"]];
function Answered({ projectId, code, answer, may, onChange }: { projectId: string; code: string; answer: FormAnswer | null; may: boolean; onChange: (a: FormAnswer | null) => void }) {
  const [now, setNow] = useState(answer);
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState("");
  const set = async (value: FormAnswer["answer"] | null) => {
    setBusy(true);
    setProblem("");
    try {
      const { answer: saved } = await post<{ answer: FormAnswer | null }>(`/api/projects/${projectId}/packages/${code}/answer`, { answer: value });
      setNow(saved);
      onChange(saved);
    } catch (err) {
      setProblem((err as Error).message);
    } finally {
      setBusy(false);
    }
  };
  if (!may && !now) return null;
  return (
    <div className="answered">
      <span className="lab">The answer the form got</span>
      {now ? (
        <span><i className={`letter sm ${now.answer}`}>{now.answer}</i> {ANSWERS.find(([a]) => a === now.answer)?.[1]}
          <span className="meta"> · recorded by {now.answeredBy ?? "a reviewer"}, {day(now.answeredAt)}</span></span>
      ) : <span className="meta">Not recorded yet: record it once the form is signed, and the BOQ shows it on the lines the form covers.</span>}
      {may && (
        <span className="answer-btns" role="group" aria-label="Record the answer">
          {ANSWERS.map(([a, label]) => (
            <button key={a} type="button" className={`btn small${now?.answer === a ? " on" : ""}`} disabled={busy} title={label}
              aria-pressed={now?.answer === a} onClick={() => void set(a)}>{a}</button>
          ))}
          {now && <button type="button" className="link" disabled={busy} onClick={() => void set(null)}>Clear</button>}
        </span>
      )}
      {problem && <p className="err" role="alert">{problem}</p>}
    </div>
  );
}

// ------------------------------------------------------------------ step 1, the problems
function Problems({ v }: { v: PackageReview }) {
  const list = groups(v);
  const ok = passed(v);
  const word = (r: CheckResult) => (r.verdict === "info" ? "Information" : r.confirmed ? "Passed" : "Would pass");
  const name = (id: string | null) => v.items.find((i) => i.id === id)?.name;
  return (
    <>
      <section className="sheet" aria-label="The products">
        <div className="sheet-head"><span className="lab">The products</span></div>
        <IdCards v={v} />
        {v.status.letter !== "A" && <AskedOffered v={v} />}
      </section>
      {list.map((g) => (
        <section key={g.id} className="sheet group" aria-label={g.name}>
          <div className="sheet-head">
            <span className="group-name">{g.name}{g.model && <span className="typed">{g.model}</span>}</span>
            <span className="count">{g.rows.length}</span>
          </div>
          {g.rows.map((row, i) => <Finding key={row.id} v={v} row={row} first={i === 0 && g === list[0]} />)}
        </section>
      ))}
      {!list.length && <p className="band-note">No problems. Every check passed or is only for information.</p>}
      <details className="sheet passed">
        <summary className="sheet-head"><span className="lab">What passed or is only for information</span><span className="count">{ok.length}</span></summary>
        <div className="table-wrap">
          <table className="table">
            <thead><tr><th>Check</th><th>About</th><th>Result</th><th>Why</th></tr></thead>
            <tbody>
              {ok.map((r) => (
                <tr key={r.key}>
                  <td className="nowrap">{r.check_name}</td>
                  <td>{name(r.item) || r.doc || "Package"}</td>
                  <td className="nowrap">{word(r)}</td>
                  <td className="wrap"><Linked text={plainReason(r.reason)} name={MAKER} /></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </details>
    </>
  );
}

function Finding({ v, row, first }: { v: PackageReview; row: Row; first: boolean }) {
  const pane = useContext(Pane);
  const at = placeOf(v, row);
  const opened = (e: SyntheticEvent<HTMLDetailsElement>) => {
    if (e.currentTarget.open && at) pane.open(at); // opening a problem shows its page beside it, as on the laptop
  };
  if (row.kind === "ai") {
    const f = row.f;
    const state = { suggested: "AI, not decided", accepted: "AI, in the answer", rejected: "AI, not relevant" }[f.status];
    return (
      <details className={`finding${f.status === "rejected" ? " off" : ""}`} onToggle={opened}>
        <summary><span className="tag ai">{state}</span><b>{f.title}</b></summary>
        <div className="finding-body">
          <p className="say">{f.finding}</p>
          {f.evidence.map((e, i) => (
            <div key={i} className="f"><span className="lab">Quoted by the AI</span><span className="typed"><span className="un">{e.quote}</span></span><PageLink file={e.source} page={e.page} quotes={quotesOf(f.evidence)} /></div>
          ))}
          <p className="ai-note">AI suggestion. No rule checks this and it changes no check result. It goes into the answer only if a reviewer adds it.</p>
          <p className="fine">Comment it would add: {f.suggested_comment}</p>
          <AiActions f={f} />
        </div>
      </details>
    );
  }
  const r = row.r;
  const d = r.doc ? v.documents.find((x) => x.file === r.doc) : undefined;
  const kept = v.decisions[r.key]?.decision === "kept";
  const tag = r.dismissed ? <span className="tag">Not a problem</span> : r.verdict === "unclear" ? <span className="tag q">Question</span>
    : <span className="tag p">Problem</span>;
  const sources = !r.evidence.length && !d ? r.sources : [];
  return (
    <details className={`finding${r.dismissed ? " off" : ""}`} open={first} onToggle={opened}>
      <summary>
        {tag}<b>{r.title}</b>
        {!r.confirmed && !r.dismissed && <span className="un-tag">on readings nobody has confirmed yet</span>}
        {kept && <span className="kept">✓ kept in the answer</span>}
      </summary>
      <div className="finding-body">
        <p className="say"><Linked text={r.comment || plainReason(r.reason)} name={MAKER} /></p>
        {d && (
          <div className="f"><span className="lab">Read as</span>
            <span className="typed"><span className={d.status === "verified" ? "co" : "un"}>{d.type}{d.covers.length ? `, covers ${d.covers.join("; ")}` : ""}</span></span>
            <PageLink file={d.file} page={1} /><Tick target={{ kind: "document", file: d.file }} ok={d.status === "verified"} label={`${d.file} is read correctly`} />
          </div>
        )}
        {r.evidence.map((e) => (
          <div key={`${e.item}|${e.key}`} className="f"><span className="lab">{e.what}</span><Typed value={e.value} unit={e.unit} ok={e.status === "verified"} />
            <PageLink file={e.source} page={e.page} quotes={quotesOf(r.evidence)} />
            <Tick target={{ kind: "value", item: e.item, key: e.key }} ok={e.status === "verified" || !!e.checked_by} by={e.checked_by} label={`${e.what} is correct`} /></div>
        ))}
        {sources.map((s) => {
          const m = /^(.*), p\. (\S+)$/.exec(s);
          return <div key={s} className="f"><span className="lab">Where</span><span className="typed small">{m ? m[1] : s}</span>{m && <PageLink file={m[1]} page={m[2]} />}</div>;
        })}
        {r.dismissed && <p className="gone">A reviewer marked this as not a problem: {r.dismissed}. It is left out of the answer.</p>}
        <ResultActions r={r} kept={kept} />
        <details className="why">
          <summary>Why this was raised</summary>
          <p><Linked text={plainReason(r.reason)} name={MAKER} /></p>
          {r.rules.length > 0 && (
            <dl>
              {r.rules.map((u) => (
                <div key={u.id}>
                  <dt>Rule {u.id}</dt>
                  <dd>{u.text}{u.source ? ` (${u.source})` : ""}; {RULE_STATUS[u.status] ?? u.status.replace(/_/g, " ")}.
                    {u.url && <> <a href={u.url} target="_blank" rel="noreferrer">Open the text</a></>}</dd>
                </div>
              ))}
            </dl>
          )}
        </details>
      </div>
    </details>
  );
}

// Keep a finding in the answer, mark it as not a problem with the reason, or put it back
function ResultActions({ r, kept }: { r: CheckResult; kept: boolean }) {
  const edit = useContext(Edit);
  const id = useId();
  const [asking, setAsking] = useState(false);
  const [reason, setReason] = useState("");
  if (!edit.may) return null;
  const decide = (decision: unknown) => edit.change({ op: "decisions", decisions: { [r.key]: decision } });
  if (r.dismissed) {
    return <div className="btns"><button type="button" className="btn" disabled={edit.busy} onClick={() => void decide(null)}>Put it back in the answer</button></div>;
  }
  if (asking) {
    return (
      <div className="reason-box">
        <label htmlFor={id}>Why is it not a problem? The reason stays with the decision; it does not go into the answer.</label>
        <textarea id={id} value={reason} maxLength={500} placeholder="For example: agreed with the client at the site meeting" onChange={(e) => setReason(e.target.value)} />
        <div className="btns">
          <button type="button" className="btn p" disabled={edit.busy}
            onClick={async () => { if (await decide({ decision: "dismissed", reason })) setAsking(false); }}>Mark as not a problem</button>
          <button type="button" className="link" onClick={() => setAsking(false)}>Cancel</button>
        </div>
      </div>
    );
  }
  return (
    <div className="btns">
      {kept ? <button type="button" className="link quiet" disabled={edit.busy} onClick={() => void decide(null)}>Open it again</button>
        : <button type="button" className="btn p" disabled={edit.busy} onClick={() => void decide({ decision: "kept" })}>Keep in the answer</button>}
      <button type="button" className="btn" disabled={edit.busy} onClick={() => setAsking(true)}>Not a problem</button>
    </div>
  );
}

// An AI suggestion goes into the answer only when a reviewer adds it
function AiActions({ f }: { f: AiFinding }) {
  const edit = useContext(Edit);
  const id = useId();
  const [note, setNote] = useState(f.note ?? "");
  if (!edit.may) return f.status === "rejected" && f.note ? <p className="fine">Why it is not relevant: {f.note}</p> : null;
  const set = (status: AiFinding["status"]) => edit.change({ op: "decide", id: f.id, status, note: status === "rejected" ? note : null });
  const options: [AiFinding["status"], string][] = [["accepted", "Add to the answer"], ["rejected", "Not relevant"], ["suggested", "Decide later"]];
  return (
    <>
      <div className="seg" role="radiogroup" aria-label="The reviewer's decision">
        {options.map(([status, text]) => (
          <button key={status} type="button" role="radio" aria-checked={f.status === status} disabled={edit.busy} onClick={() => void set(status)}>{text}</button>
        ))}
      </div>
      {f.status === "rejected" && (
        <div className="reason-box">
          <label htmlFor={id}>Why is it not relevant?</label>
          <textarea id={id} value={note} maxLength={500} onChange={(e) => setNote(e.target.value)} />
          <div className="btns"><button type="button" className="btn" disabled={edit.busy || note === (f.note ?? "")} onClick={() => void set("rejected")}>Save the reason</button></div>
        </div>
      )}
    </>
  );
}

// ------------------------------------------------------------------ step 2, what the AI read, page by page
function Readings({ v, projectId, code }: { v: PackageReview; projectId: string; code: string }) {
  const pane = useContext(Pane);
  const edit = useContext(Edit);
  const { docs, form, missing } = readingPages(v);
  const valueLine = (x: Reading) => (
    <div key={`${x.item}|${x.key}`} className="v">
      <Tick target={{ kind: "value", item: x.item, key: x.key }} ok={x.status === "verified" || !!x.checked_by} by={x.checked_by} label={`${x.what} is correct`} />
      <span>{x.what}<small>{x.product}</small></span>
      <span><Typed value={x.value} unit={x.unit} ok={x.status === "verified"} />
        {(x.status === "verified" || x.checked_by) && <span className="by">{x.checked_by || "reviewer"}{x.verified_on ? `, ${day(x.verified_on)}` : ""}</span>}
        {x.status === "verified" && x.confirmed_in && <span className="by">first in {x.confirmed_in}</span>}</span>
    </div>
  );
  const matchLine = (d: ReviewDoc, m: Match) => (
    <div key={`m|${d.file}|${m.item}`} className="v">
      <Tick target={{ kind: "match", file: d.file, item: m.item }} ok={m.status === "verified"} label={`This document covers ${m.product}`} />
      <span>Covers this product<small>{m.product}</small></span>
      <span className="typed"><span className={m.status === "verified" ? "co" : "un"}>{m.kind}</span></span>
    </div>
  );
  return (
    <section className="sheet readings" aria-label="What the AI read">
      <p className="hold">{edit.may ? "Check each line against the page and tick it. Unticked lines stay as the AI read them, and every check that rests on them stays a question."
        : "Each line is what the AI read, with the page it came from. Until a reviewer ticks it, every check that rests on it stays a question."}</p>
      <Reuse v={v} projectId={projectId} code={code} />
      {docs.map(({ d, pages, loose }) => (
        <div key={d.file}>
          <div className="dg"><b>{pad(d.no)} · {d.file}</b><span>{d.type} · {plural(d.pages, "page", "pages")}</span></div>
          <div className="v">
            <Tick target={{ kind: "document", file: d.file }} ok={d.status === "verified"} label={`${d.file} is what it says`} />
            <span>What this document is<small>Listed in the form as {d.listed_as || "not listed"}</small></span>
            <span className="typed"><span className={d.status === "verified" ? "co" : "un"}>{d.type}</span>
              {d.status === "verified" && d.confirmed_in && <span className="by">first in {d.confirmed_in}</span>}</span>
          </div>
          {loose.matches.map((m) => matchLine(d, m))}
          {loose.values.map(valueLine)}
          {pages.map((pg) => {
            const open: Target[] = [
              ...pg.values.filter((x) => x.status !== "verified").map((x): Target => ({ kind: "value", item: x.item, key: x.key })),
              ...pg.matches.filter((m) => m.status !== "verified").map((m): Target => ({ kind: "match", file: d.file, item: m.item })),
            ];
            return (
            <div key={pg.page}>
              <div className="pgh">
                <a href={pane.url(d.file, pg.page)} target="_blank" rel="noreferrer" onClick={(e) => pane.show(e, { file: d.file, page: pg.page })}>Page {pg.page}</a>
                {edit.may && open.length > 1 && (
                  <button type="button" className="link all" disabled={edit.busy}
                    onClick={() => void edit.change({ op: "confirm", targets: open.map((t) => ({ ...t, verified: true })) })}>Confirm all {open.length} on this page</button>
                )}
              </div>
              {pg.values.map(valueLine)}
              {pg.matches.map((m) => matchLine(d, m))}
            </div>
            );
          })}
        </div>
      ))}
      {form.length > 0 && (
        <>
          <div className="dg"><b>From the form</b><span>The MAF form is a spreadsheet, so it has no page to show</span></div>
          {form.map(valueLine)}
        </>
      )}
      {missing.length > 0 && (
        <>
          <div className="dg"><b>Not found in the documents</b><span>{edit.may ? "Tick it when you agree the package does not state it" : "A reviewer agrees, or finds it"}</span></div>
          {missing.map(valueLine)}
        </>
      )}
    </section>
  );
}

// The same file in another package (MAF-36b): what a person confirmed there, offered here for one click, and what was
// read differently, for a person to look at. Recognised by the file's fingerprint, whatever the file is called.
function Reuse({ v, projectId, code }: { v: PackageReview; projectId: string; code: string }) {
  const edit = useContext(Edit);
  const [list, setList] = useState<Offer[]>([]);
  useEffect(() => {
    if (edit.may) api<{ offers: Offer[] }>(`/api/projects/${projectId}/packages/${code}/reuse`).then((r) => setList(r.offers), () => setList([]));
  }, [projectId, code, v, edit.may]);
  if (!list.length) return null;
  const name = (item: string, key: string) => v.items.find((i) => i.id === item)?.values.find((x) => x.key === key)?.what ?? key;
  const what = (t: Offer["targets"][number]) => (t.kind === "document" ? "what this document is" : name(t.item, t.key));
  return (
    <div className="reuse" role="group" aria-label="The same file in another package">
      <span className="lab">The same file in another package</span>
      {list.map((o) => (
        <div key={`${o.file}|${o.where}|${o.code}`} className="reuse-one">
          <p><b>{o.file}</b> is the same file as {o.there === o.file ? "the one" : <b>{o.there}</b>} in {o.code}, {o.form}, {o.where}.</p>
          {o.targets.length > 0 && (
            <p>
              Confirmed there and read the same here: {o.targets.map(what).join("; ")}.{" "}
              <button type="button" className="btn" disabled={edit.busy}
                onClick={() => void edit.change({ op: "confirm", targets: o.targets.map((t) => ({ ...t, verified: true })) })}>
                Confirm {o.targets.length === 1 ? "it" : `these ${o.targets.length}`} here
              </button>
            </p>
          )}
          {o.differ.length > 0 && (
            <ul>{o.differ.map((d) => <li key={d.what}>{d.item && d.key ? `${name(d.item, d.key)}, ${v.items.find((i) => i.id === d.item)?.name}` : d.what}: read here as <span className="typed">{d.here}</span>, confirmed there as <span className="typed">{d.there}</span></li>)}</ul>
          )}
        </div>
      ))}
      <p className="fine">A reading confirmed on the same file holds here too; the checks still judge the documents' dates for this review and delivery.</p>
    </div>
  );
}

// ------------------------------------------------------------------ step 3, the draft answer and what was checked
function Answer({ v, projectId, code, recorded }: { v: PackageReview; projectId: string; code: string; recorded: FormAnswer | null }) {
  const [copied, setCopied] = useState("");
  const c = v.counts;
  const used = new Map(v.results.flatMap((r) => r.rules).map((u) => [u.id, u.status]));
  const legal = [...used.values()].filter((s) => ["verified_official", "verified_secondary", "to_confirm"].includes(s));
  const official = legal.filter((s) => s === "verified_official").length;
  const open = [...new Set(v.results.filter((r) => r.verdict === "unclear").map((r) => plainReason(r.reason)))];
  const copy = () => navigator.clipboard.writeText(v.answer.text).then(() => setCopied("Copied."), () => setCopied("The browser did not allow copying; select the text instead."));
  return (
    <>
      <article className="sheet letter-sheet" aria-label="The draft answer">
        <div className="lh">
          <h2>MAF {v.form.form_no} rev {v.form.revision}: {v.status.label} ({v.status.letter})</h2>
          <button type="button" className="btn" onClick={() => void copy()}>Copy the draft</button>
        </div>
        {copied && <p className="fine" role="status">{copied}</p>}
        {v.answer.lines.length ? <ol>{v.answer.lines.map((line, i) => <li key={i}><Linked text={line} /></li>)}</ol> : <p className="empty">No comments.</p>}
        <p className="sign">Drafted by RightFit from the checks and the reviewer's decisions. A person checks it and signs it; the tool certifies nothing.</p>
        <div className="btns">
          <button type="button" className="btn p" onClick={() => printForm(code)}>Download the form as PDF</button>
          <button type="button" className="btn" onClick={() => save(`${code}_answer.txt`, v.answer.text, "text/plain")}>Download the draft</button>
          <button type="button" className="btn" onClick={() => save(`${code}_confirmed_values.csv`, confirmedValues(v), "text/csv")}>The confirmed values</button>
          <button type="button" className="btn" onClick={() => save(`${code}_not_a_problem.csv`, notAProblem(v), "text/csv")}>What was marked not a problem</button>
        </div>
        <p className="fine">The PDF is the form filled in with {recorded ? "the answer recorded above" : "RightFit's draft status, marked as a draft until a reviewer records the answer"} and these comments; in the print window choose Save as PDF.</p>
      </article>
      {createPortal(<FormSheet v={v} code={code} recorded={recorded} />, document.body)}
      <section className="sheet checked" aria-label="What RightFit checked">
        <div className="sheet-head"><span className="lab">What RightFit checked</span></div>
        <div className="checked-body">
          <p>
            The documents, the values and the reviewers' checklist, against EU rules and the rules for {v.location === "ES" ? "Spain" : "Romania"}.
            {" "}{official} of the {legal.length} legal rules used here {official === 1 ? "was" : "were"} read in the official text, so this is not a statement of compliance.
            {" "}<a href={`/p/${projectId}/rules`} onClick={go(`/p/${projectId}/rules`)}>See the rules</a>
          </p>
          <Dates v={v} />
          <span className="lab">The result</span>
          <ul>
            <li>{c.passed} passed on values a person confirmed</li>
            <li>{c.would_pass} would pass once a person confirms the readings</li>
            <li>{plural(c.problems, "problem", "problems")}</li>
            <li>{plural(c.questions, "question", "questions")}</li>
          </ul>
          {open.length > 0 && (
            <>
              <span className="lab">What it could not check</span>
              <ul>{open.map((t) => <li key={t}><Linked text={t} name={MAKER} /></li>)}</ul>
            </>
          )}
          {v.notes.length > 0 && (
            <>
              <span className="lab">Notes the AI left while reading the package</span>
              <ul className="ai-notes">{v.notes.map((t) => <li key={t}>{t}</li>)}</ul>
            </>
          )}
        </div>
      </section>
    </>
  );
}

// The comments on the previous revision of the same form, each marked resolved or not on this one (no AI; worker/carry.ts)
function Carry({ projectId, previous }: { projectId: string; previous: PackageData["previous"] }) {
  if (!previous?.carried?.length) return null;
  const href = `/p/${projectId}/packages/${previous.code}`;
  const open = previous.carried.filter((c) => c.status !== "resolved").length;
  return (
    <details className="why-b" open={open > 0}>
      <summary>Comments from revision {previous.revision}: {previous.carried.length - open} resolved, {open} to see</summary>
      <p>The comments on <a href={href} onClick={go(href)}>revision {previous.revision}</a>, matched to the same check here. Resolved means the check passes on confirmed readings. No AI.</p>
      <ul>{previous.carried.map((c, i) => <li key={i}><b>{c.status === "resolved" ? "resolved" : c.status === "open" ? "not resolved" : "to check"}</b> {c.comment} <span className="sub" style={{ display: "inline" }}>({c.why}{c.now ? `; now: ${c.now}` : ""})</span></li>)}</ul>
    </details>
  );
}

// What changed since the previous revision of the same form, file by file (no AI; ingest/revisions.py on the laptop)
function Since({ extra }: { extra: PackageExtra | null }) {
  const r = extra?.revisions;
  if (!r?.previous || !r.attachments) return null;
  const line = (a: NonNullable<typeof r.attachments>[number]) => {
    if (a.status === "removed") return <><b>removed</b> {a.previous}</>;
    if (a.status === "new") return <><b>new</b> {a.file}</>;
    if (a.status === "unchanged") return <><b>unchanged</b> {a.file}{a.renamed ? `: the same file as ${a.previous}, renamed` : ""}</>;
    return <><b>changed</b> {a.file}: closest to {a.previous} ({a.how === "look" ? "by the look of its pages" : "by its text"}, similarity {Number(a.similarity).toFixed(2)}{a.pages ? `; ${a.same_pages} of ${a.pages} pages keep the same text` : ""})</>;
  };
  return (
    <details className="why-b">
      <summary>Since revision {r.revision}</summary>
      <p>Compared with revision {r.revision} of the same form, file by file: the same file, or the closest by text, or by the look of the pages for a scan. No AI. Open both files before relying on a pair.</p>
      <ul>{r.attachments.map((a, i) => <li key={i}>{line(a)}</li>)}</ul>
    </details>
  );
}

// The form filled in with the answer, for the reviewer to sign and send. It sits under <body>, hidden on screen;
// printing shows only it (styles.css), and the browser's Save as PDF makes the file.
function FormSheet({ v, code, recorded }: { v: PackageReview; code: string; recorded: FormAnswer | null }) {
  const s = formStatus(v, recorded);
  return (
    <article className="maf-print" aria-hidden="true">
      <header>
        <h1>Material approval form: answer</h1>
        <table>
          <tbody>
            <tr><th>Form</th><td>MAF {v.form.form_no}</td><th>Revision</th><td>{v.form.revision}</td></tr>
            <tr><th>Package</th><td>{code}</td><th>Review date</th><td>{day(recorded?.answeredAt ?? v.review)}</td></tr>
          </tbody>
        </table>
      </header>
      <h2>Products</h2>
      <ul>{v.items.map((i) => <li key={i.id}>{i.name}{i.model ? `, ${i.model}` : ""}</li>)}</ul>
      <h2>Status{s.draft ? " (draft, not recorded by a reviewer yet)" : ""}</h2>
      <div className="maf-boxes">
        {ANSWERS.map(([a, label]) => <span key={a} className={a === s.letter ? "on" : ""}><b>{a === s.letter ? "☒" : "☐"}</b> {a}, {label}</span>)}
      </div>
      <h2>Comments</h2>
      {v.answer.lines.length ? <ol>{v.answer.lines.map((line, i) => <li key={i}>{line}</li>)}</ol> : <p>No comments.</p>}
      <table className="maf-sign">
        <tbody><tr><th>Reviewer</th><td>{recorded?.answeredBy ?? ""}</td><th>Date</th><td>{recorded ? day(recorded.answeredAt) : ""}</td><th>Signature</th><td /></tr></tbody>
      </table>
      <p className="maf-fine">Drafted by RightFit from the checks and the reviewer's decisions. A person checks it and signs it; the tool certifies nothing.</p>
    </article>
  );
}
// The file name the browser offers for Save as PDF comes from the page title
function printForm(code: string) {
  const title = document.title;
  document.title = `${code}_answer`;
  window.print();
  document.title = title;
}

// A file the browser saves, made here from the review on the page
export function save(name: string, text: string, type: string) {
  const a = document.createElement("a");
  a.href = URL.createObjectURL(new Blob([text], { type: `${type};charset=utf-8` }));
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 2000);
}

// The dates the certificates are checked for; a reviewer changes them and the checks run again with them
function Dates({ v }: { v: PackageReview }) {
  const edit = useContext(Edit);
  const [review, setReview] = useState(v.review);
  const [delivery, setDelivery] = useState(v.delivery);
  return (
    <>
      <p>Certificates were checked for {day(v.review)}, the review date, and for {day(v.delivery)}, the expected delivery.</p>
      {edit.may && (
        <details className="dates">
          <summary>Change the dates</summary>
          <p className="fine">The dates decide whether a certificate is still valid at the review and at delivery.</p>
          <div className="date-row">
            <label>Review date<input type="date" value={review} onChange={(e) => setReview(e.target.value)} /></label>
            <label>Expected delivery<input type="date" value={delivery} onChange={(e) => setDelivery(e.target.value)} /></label>
          </div>
          <div className="btns">
            <button type="button" className="btn p" disabled={edit.busy || !review || !delivery}
              onClick={() => void edit.change({ op: "settings", review, delivery })}>Check again with these dates</button>
            <button type="button" className="link" disabled={edit.busy}
              onClick={() => void edit.change({ op: "settings", review: null, delivery: null })}>Back to the form's dates</button>
          </div>
        </details>
      )}
    </>
  );
}

// ------------------------------------------------------------------ the document beside the work, and the package's files
// The page beside the work: a PDF opens in the browser's own PDF viewer at the cited page (pages, zoom, rotate, search,
// download, print). Where the page was drawn at the import with the quoted lines marked (violet and dashed what the AI
// read, ink once a person confirmed it), that drawn page comes first and "Back to the PDF viewer" swaps it.
function Document({ v, step, place, url, extra, image, onPlace }: {
  v: PackageReview; step: Step; place: Place; url: (file: string, page?: number) => string; extra: PackageExtra | null;
  image: (no: number, page: number) => string; onPlace: (p: Place) => void;
}) {
  const [missing, setMissing] = useState<string | null>(null); // the image that did not load
  const [big, setBig] = useState(false);
  const [drawn, setDrawn] = useState(true); // on a page with marked lines, the drawn page first; the PDF viewer one click away
  const [beside, setBeside] = useState<string | null>(null); // a second document side by side, over the whole window
  const [copied, setCopied] = useState("");
  const [max, setMax] = useState(false); // the page over the whole window, Esc to come back
  useEffect(() => {
    if (!max) return;
    const esc = (e: KeyboardEvent) => { if (e.key === "Escape") { setMax(false); setBeside(null); } };
    window.addEventListener("keydown", esc);
    return () => window.removeEventListener("keydown", esc);
  }, [max]);
  const doc = v.documents.find((d) => d.file === place.file);
  const pdf = /\.pdf$/i.test(place.file);
  const src = doc && pdf ? image(doc.no, place.page) : null;
  const here = (q: { file?: string; source?: string; page: number | string | null }) => Number(q.page) === place.page;
  const wanted: { quote: string; ok: boolean }[] = step === "readings"
    ? [...v.items.flatMap((i) => i.values).filter((x) => x.source === place.file && here(x) && x.quote).map((x) => ({ quote: String(x.quote), ok: x.status === "verified" })),
      ...(doc?.matches ?? []).filter((m) => here(m) && m.quote).map((m) => ({ quote: String(m.quote), ok: m.status === "verified" }))]
    : (place.quotes ?? []).filter((q) => q.file === place.file && q.page === place.page);
  const onPage = extra?.marks[place.file]?.[String(place.page)] ?? {};
  const unmarked = wanted.filter((w) => !(onPage[w.quote] ?? []).length);
  const marked = wanted.length - unmarked.length;
  const drawnPage = Boolean(src && missing !== src && drawn && marked > 0);
  const quotes = [...new Set(wanted.map((w) => w.quote))]; // two products can cite the same line
  const second = beside === place.file ? null : beside; // never the same document twice
  const go = (page: number) => onPlace({ file: place.file, page, quotes: place.quotes });
  const pane = (
    <aside className={`doc-pane sheet${max ? " max" : ""}`} aria-label="The document">
      <div className="sheet-head doc-head">
        <select aria-label="Document" value={place.file} onChange={(e) => onPlace({ file: e.target.value, page: 1 })}>
          {v.documents.map((d) => <option key={d.file} value={d.file}>{pad(d.no)} · {d.file} ({d.type}{d.pages ? `, ${d.pages} p` : ""})</option>)}
        </select>
        {pdf && doc && (
          <span className="pg">
            <button type="button" className="mini" disabled={place.page <= 1} aria-label="Previous page" onClick={() => go(place.page - 1)}>‹</button>
            Page {place.page} of {doc.pages}
            <button type="button" className="mini" disabled={place.page >= doc.pages} aria-label="Next page" onClick={() => go(place.page + 1)}>›</button>
            {drawnPage && <button type="button" className="mini" aria-pressed={big} aria-label="Zoom the page" onClick={() => setBig(!big)}>{big ? "−" : "+"}</button>}
          </span>
        )}
        <select aria-label="A second document beside it" className="mini" value={second ?? ""}
          onChange={(e) => { setBeside(e.target.value || null); if (e.target.value) setMax(true); }}>
          <option value="">Side by side…</option>
          {v.documents.filter((d) => d.file !== place.file && /\.pdf$/i.test(d.file)).map((d) => <option key={d.file} value={d.file}>{pad(d.no)} · {d.file}</option>)}
        </select>
        <button type="button" className="mini" aria-pressed={max} title={max ? "Back beside the work (Esc, when the cursor is not inside a PDF)" : "The page over the whole window"} onClick={() => { setMax(!max); setBeside(null); }}>{max ? "Close ✕" : "Full screen"}</button>
        <a className="meta" href={url(place.file, place.page)} target="_blank" rel="noreferrer">Open the PDF</a>
      </div>
      {place.own === false && <p className="sheet-note band">No page in this package shows this, so the product's data sheet is open.</p>}
      {src && missing !== src && marked > 0 && (
        <p className="sheet-note band">
          {drawn ? "The page as drawn at the import, with the quoted lines marked." : `${plural(marked, "line is", "lines are")} marked on this page.`}{" "}
          <button type="button" className="link" onClick={() => setDrawn(!drawn)}>{drawn ? "Back to the PDF viewer" : "Show them marked"}</button>
        </p>
      )}
      {!drawnPage && pdf && quotes.length > 0 && (
        <p className="sheet-note band quotes">Look for:{" "}
          {quotes.map((q) => (
            <button key={q} type="button" className="link" title="Copy, then search for it in the PDF"
              onClick={() => void navigator.clipboard.writeText(q).then(() => setCopied(q), () => window.prompt("Copy this text:", q))}>
              "{q.length > 60 ? `${q.slice(0, 60)}…` : q}"{copied === q ? " ✓ copied" : ""}
            </button>
          ))}
          <span className="meta"> Click one to copy it, then Cmd+F (Ctrl+F on Windows) and paste.{marked === 0 && " On a scanned page the search finds nothing: look for it by eye."}</span>
        </p>
      )}
      {unmarked.length > 0 && drawnPage && (
        <p className="scan">Some lines could not be marked. Look for: {unmarked.map((w) => `"${w.quote}"`).join("; ")}</p>
      )}
      <div className={`doc-scroll${second ? " two" : ""}`}>
        {drawnPage ? (
          <div className="page-box"><div className={`page${big ? " big" : ""}`}>
            <img src={src ?? undefined} alt={`Page ${place.page} of ${place.file}`} onError={() => setMissing(src)} />
            {wanted.flatMap((w, i) => (onPage[w.quote] ?? []).map(([x, y, wd, h], j) => (
              <i key={`${i}-${j}`} className={`m${w.ok ? " ok" : ""}`} style={{ left: `${x}%`, top: `${y}%`, width: `${wd}%`, height: `${h}%` }} />
            )))}
          </div></div>
        ) : pdf ? <iframe key={`${place.file}#${place.page}`} src={`${url(place.file, place.page)}&view=FitH&navpanes=1`} title={`${place.file}, page ${place.page}`} />
          : <p className="empty">This file is not a PDF, so it opens in a new tab.</p>}
        {second && <iframe key={second} src={`${url(second, 1)}&view=FitH&navpanes=1`} title={`${second}, beside`} />}
      </div>
    </aside>
  );
  // full screen leaves the page's animated sheets, which would hold a fixed box inside them
  return max ? createPortal(pane, document.querySelector(".app") ?? document.body) : pane;
}

function Files({ projectId, code, files, docs, mayChange }: { projectId: string; code: string; files: PackageFile[]; docs: ReviewDoc[]; mayChange?: boolean }) {
  const [problem, setProblem] = useState("");
  // a file out of a package added on the site; a file added with the same name replaces the old one
  const removeFile = (name: string) => {
    if (!window.confirm(`Take ${name} out of the package?`)) return;
    api(`/api/projects/${projectId}/packages/${code}/upload/${encodeURIComponent(name)}`, { method: "DELETE" })
      .then(() => window.location.reload(), (e: Error) => setProblem(e.message));
  };
  return (
    <details className="sheet answer-text">
      <summary className="sheet-head"><span className="lab">The package's files</span><span className="count">{files.length}</span></summary>
      <div className="rows">
        {files.map((f) => {
          const listed = docs.find((d) => d.file === f.name);
          return (
            <div key={f.name} className="row file-row">
              <a className="typed grow" href={fileUrl(projectId, code, f.name)} target="_blank" rel="noreferrer">{f.name}</a>
              {listed && <span className="meta">{listed.type}</span>}
              <span className="meta">{f.pages ? plural(f.pages, "page", "pages") : `${Math.max(1, Math.round(f.size / 1024))} KB`}</span>
              {mayChange && <button type="button" className="btn" onClick={() => removeFile(f.name)} aria-label={`Remove ${f.name}`}>Remove</button>}
            </div>
          );
        })}
        {!files.length && <p className="empty">No file of this package is online.</p>}
        {problem && <p className="err" role="alert">{problem}</p>}
      </div>
    </details>
  );
}

// A reviewer corrects the form number or revision the reader took from the form; the checks run again with it
function FormFix({ formNo, revision, edit }: { formNo: string; revision: number; edit: EditApi }) {
  const [open, setOpen] = useState(false);
  if (!open) return <button type="button" className="link" onClick={() => setOpen(true)}>Correct</button>;
  return (
    <form className="actions" onSubmit={(e) => {
      e.preventDefault();
      const f = new FormData(e.currentTarget);
      void edit.change({ op: "form", form_no: f.get("form_no"), revision: f.get("revision") }).then((ok) => ok && setOpen(false));
    }}>
      <input name="form_no" defaultValue={formNo} maxLength={12} aria-label="Form number" size={10} />
      <input name="revision" type="number" min={0} max={99} defaultValue={revision} aria-label="Revision" style={{ width: "4em" }} />
      <button type="submit" className="btn small p" disabled={edit.busy}>Save</button>
      <button type="button" className="link" onClick={() => setOpen(false)}>Cancel</button>
    </form>
  );
}
