// A project's own data: its MAF packages and the BOQ lines (a package's review is in Review.tsx, the rules in Rules.tsx).
// Imported from the laptop (web/scripts/import_project.py); a locked project opens with the team password.
import { Timeline } from "./Sheets";
import { Fragment, useEffect, useMemo, useRef, useState, type FormEvent } from "react";
import { api, go, navigate, post } from "../api";
import { Modal, useContextMenu, type MenuEntry } from "../ui";
import { boqOfForm, packageActions, type PackageAction } from "../menu";
import { AddPackage } from "./AddPackage";
import { TimingSummary } from "./Timing";
import { plural } from "../format";
import type { BoqLine, PackageRow } from "../types";
import { key, type Entry, type Status } from "../../worker/register";
import { DEFAULT_DEADLINE, MAX_DAYS, wait, type Deadline, type Wait } from "../../worker/deadline_rules";
import { NO_FILTERS, fromQuery, haystack, isZero, marked, parseSearch, shows as lineShows, toQuery, type Filters } from "../boq";

export const fileUrl = (projectId: string, code: string, name: string, page?: number) =>
  `/api/projects/${projectId}/files/${code}/${encodeURIComponent(name)}${page ? `#page=${page}` : ""}`;

// version: a new number loads the data again, after a change made on the page
export function useData<T>(path: string, version = 0) {
  const [data, setData] = useState<T | null>(null);
  const [error, setError] = useState("");
  useEffect(() => {
    setData(null);
    api<T>(path).then(setData, (err: Error) => setError(err.message));
  }, [path, version]);
  return { data, error };
}

const Letter = ({ letter }: { letter: string | null }) =>
  letter ? <i className={`letter sm ${letter}`} aria-label={`Draft answer ${letter}`}>{letter}</i> : <span className="meta">not read yet</span>;

export function TeamLock({ name, onUnlocked }: { name: string; onUnlocked: () => void }) {
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const submit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const password = String(new FormData(event.currentTarget).get("password") ?? "");
    setBusy(true);
    setError("");
    try {
      await post("/api/team/unlock", { password });
      onUnlocked();
    } catch (err) {
      setError((err as Error).message);
      setBusy(false);
    }
  };
  return (
    <div className="screen narrow">
      <form className="sheet lock" onSubmit={(e) => void submit(e)}>
        <span className="lab">Locked project</span>
        <h1 className="typed">{name}</h1>
        <p className="sheet-note">This project holds real packages and its BOQ. Besides your account, it opens with the team password, for 7 days on this browser.</p>
        <label className="field">
          <span className="lab">Team password</span>
          <input name="password" type="password" autoComplete="off" required autoFocus />
        </label>
        {error && <p className="err" role="alert">{error}</p>}
        <div className="actions"><button className="btn p" disabled={busy}>Open the project</button></div>
      </form>
    </div>
  );
}

type Show = "all" | "waiting" | "overdue" | "unread" | "answered";
const SHOW: [Show, string][] = [["all", "All"], ["waiting", "Waiting for an answer"], ["overdue", "Overdue"], ["unread", "Not read"], ["answered", "Answered"]];
const shows = (p: PackageRow, s: Show, w: Wait | null) => s === "all" || (s === "waiting" ? Boolean(p.letter && !p.answer)
  : s === "overdue" ? Boolean(!p.answer && w?.overdue) : s === "unread" ? !p.letter : Boolean(p.answer));
const termText = (d: Deadline) => `${d.days} ${d.working ? "working days" : "days"}`;

// The days a form has waited for its answer, against the project's answer time (idea from Second Look)
function Waited({ w, answered }: { w: Wait | null; answered: boolean }) {
  if (!w) return <span className="meta">—</span>;
  if (answered) return <span className={w.overdue ? "pk-late" : "meta"}>answered in {w.waited} d{w.overdue ? ", late" : ""}</span>;
  return w.overdue ? <span className="pk-pill late">{w.waited} d · {-(w.left ?? 0)} d overdue</span>
    : <span>{w.waited} d · <span className="meta">{w.left} left</span></span>;
}

export function Packages({ projectId }: { projectId: string }) {
  const [version, setVersion] = useState(0);
  const { data, error } = useData<{ packages: PackageRow[]; note?: string; mayAdd?: boolean; mayAnswer?: boolean; deadline?: Deadline; mayDeadline?: boolean }>(`/api/projects/${projectId}/packages`, version);
  const [term, setTerm] = useState(false);
  const [adding, setAdding] = useState(false);
  const [ticked, setTicked] = useState<Set<string>>(new Set());
  const [busy, setBusy] = useState("");    // what a change is doing now, or ""
  const [said, setSaid] = useState("");    // what the last change did, or why it failed
  const [fixing, setFixing] = useState<PackageRow | null>(null);
  const { open: openMenu, menu } = useContextMenu();
  const [discipline, setDiscipline] = useState("");
  const [show, setShow] = useState<Show>("all");
  const [find, setFind] = useState("");
  const [picked, setPicked] = useState("");
  const all = data?.packages ?? [];
  const deadline = data?.deadline ?? DEFAULT_DEADLINE;
  const today = new Date().toISOString().slice(0, 10);
  const waits = new Map(all.map((p) => [p.code, wait(p.uploadedAt ?? p.importedAt, p.answeredAt, today, deadline)]));
  const overdue = all.filter((p) => shows(p, "overdue", waits.get(p.code) ?? null)).length;
  const disciplines = useMemo(() => {
    const n = new Map<string, number>();
    for (const p of all) if (p.discipline) n.set(p.discipline, (n.get(p.discipline) ?? 0) + 1);
    return [...n.entries()].sort((a, b) => a[0].localeCompare(b[0]));
  }, [all]);
  const shown = all.filter((p) => shows(p, show, waits.get(p.code) ?? null) && (!discipline || p.discipline === discipline)
    && (!find || `${p.formNo} ${p.code} ${p.items.join(" ")}`.toLowerCase().includes(find.toLowerCase())));
  if (error) return <p className="err" role="alert">{error}</p>;
  if (!data) return <span className="spinner" aria-label="Loading" />;
  if (data.note) return <p className="sheet-note">{data.note}</p>;
  const read = all.filter((p) => p.letter);
  const on = all.find((p) => p.code === picked) ?? shown.find((p) => p.letter) ?? shown[0];
  const tickable = (p: PackageRow) => Boolean(p.mayRead || p.mayDelete);
  const ticks = all.some(tickable);
  const chosen = all.filter((p) => ticked.has(p.code));
  const tick = (code: string, yes: boolean) => setTicked((old) => { const s = new Set(old); if (yes) s.add(code); else s.delete(code); return s; });
  const copy = (text: string, what: string) => navigator.clipboard.writeText(text).then(() => setSaid(`Copied ${what}.`), () => setSaid("The browser did not let the page copy."));
  // One change on several packages, one after the other; what failed is said, the rest is done
  const each = async (rows: PackageRow[], doing: string, act: (p: PackageRow) => Promise<unknown>) => {
    const failed: string[] = [];
    for (const [i, p] of rows.entries()) {
      setBusy(`${doing} ${p.formNo}${rows.length > 1 ? ` (${i + 1} of ${rows.length})` : ""}…`);
      await act(p).catch((e: Error) => failed.push(`${p.formNo}: ${e.message}`));
    }
    setBusy("");
    setSaid(failed.length ? `Not done for ${failed.join("; ")}` : `Done: ${rows.map((p) => p.formNo).join(", ")}.`);
    setTicked(new Set());
    setVersion((v) => v + 1);
  };
  const remove = (rows: PackageRow[]) => {
    if (!window.confirm(`Delete ${rows.map((p) => p.formNo).join(", ")} with ${rows.length > 1 ? "their" : "its"} files and reading? This cannot be undone.`)) return;
    void each(rows, "Deleting", (p) => api(`/api/projects/${projectId}/packages/${p.code}`, { method: "DELETE" }));
  };
  const readAll = (rows: PackageRow[]) => void each(rows, "Reading", (p) => post(`/api/projects/${projectId}/packages/${p.code}/read`));
  const answer = (p: PackageRow, value: "A" | "B" | "C" | null) => void each([p], value ? `Recording ${value} for` : "Clearing the answer of",
    () => post(`/api/projects/${projectId}/packages/${p.code}/answer`, { answer: value }));
  const LABEL: Record<PackageAction, [string, (p: PackageRow, path: string) => void, boolean?]> = {
    open: [ "Open", (_, path) => navigate(path)],
    newTab: ["Open in a new tab", (_, path) => window.open(path, "_blank", "noopener")],
    copyForm: ["Copy the form number", (p) => void copy(p.formNo, p.formNo)],
    copyLink: ["Copy the link", (p, path) => void copy(window.location.origin + path, `the link to ${p.formNo}`)],
    boq: ["Show the BOQ lines it covers", (p) => navigate(boqOfForm(projectId, p.formNo))],
    answerForm: ["The answer form, to save as PDF", (_, path) => navigate(`${path}/answer`)],
    answerA: ["Record the answer A, approved", (p) => answer(p, "A")],
    answerB: ["Record the answer B, approved with comments", (p) => answer(p, "B")],
    answerC: ["Record the answer C, revise and resubmit", (p) => answer(p, "C")],
    answerClear: ["Clear the recorded answer", (p) => answer(p, null)],
    correct: ["Correct the form number or revision…", (p) => setFixing(p)],
    read: ["Read again with RightFit", (p) => readAll([p])],
    delete: ["Delete the package…", (p) => remove([p]), true],
  };
  const menuOf = (p: PackageRow): MenuEntry[] => {
    const path = `/p/${projectId}/packages/${p.code}`;
    return packageActions(p, Boolean(data.mayAnswer)).map((a) => a === "-" ? a
      : { label: a === "read" && !p.letter ? "Read with RightFit" : LABEL[a][0], pick: () => LABEL[a][1](p, path), danger: LABEL[a][2] });
  };
  return (
    <>
      <div className="pk-bar">
        <span className="pk-seg" role="tablist" aria-label="Which packages">
          {SHOW.map(([k, label]) => (
            <button key={k} type="button" role="tab" aria-selected={show === k} onClick={() => setShow(k)}>{label} · {all.filter((p) => shows(p, k, waits.get(p.code) ?? null)).length}</button>
          ))}
        </span>
        <span className="pk-chips" aria-label="Discipline">
          {disciplines.map(([d, n]) => (
            <button key={d} type="button" aria-pressed={discipline === d} onClick={() => setDiscipline(discipline === d ? "" : d)}>{d} {n}</button>
          ))}
        </span>
        <input type="search" className="pk-find" aria-label="Find a form or a product" placeholder="Find a form or a product" value={find} onChange={(e) => setFind(e.target.value)} />
        {data.mayAdd && <button type="button" className="btn p" onClick={() => setAdding(true)}>+ Add a package</button>}
        {(busy || said) && <span className="pk-said" role="status">{busy || said}</span>}
      </div>
      {menu}
      <FormFix row={fixing} projectId={projectId} onClose={() => setFixing(null)} onDone={(text) => { setFixing(null); setSaid(text); setVersion((v) => v + 1); }} />
      <AddPackage projectId={projectId} open={adding} onClose={() => setAdding(false)}
        onDone={(code) => { setAdding(false); navigate(`/p/${projectId}/packages/${code}`); }} />

      <div className="pk-main">
        <section className="sheet" aria-label="Packages">
          <div className="sheet-head">
            <span className="lab">The project's packages</span>
            <span className="count">{plural(all.length, "package", "packages")}, {read.length} read by RightFit</span>
          </div>
          <p className="pk-term">
            {overdue > 0 && <b className="pk-pill late">{plural(overdue, "form", "forms")} past the answer time</b>}
            <span>A form is answered within {termText(deadline)} of reaching RightFit.</span>
            {data.mayDeadline && <button type="button" className="link" onClick={() => setTerm(true)}>Change</button>}
          </p>
          <TermFix open={term} projectId={projectId} deadline={deadline} onClose={() => setTerm(false)}
            onDone={(d) => { setTerm(false); setSaid(`The answer time is now ${termText(d)}.`); setVersion((v) => v + 1); }} />
          {all.some((p) => !p.letter) && (
            <p className="sheet-note band">A package waits to be read until RightFit's reader has been through it: the AI reads every value with its page, then the checks run and the review appears here. A package added on the site is read from its own page (Read with RightFit); the others are read on the team's laptop.</p>
          )}
          {chosen.length > 0 && (
            <div className="pk-bulk" role="group" aria-label="The ticked packages">
              <b>{plural(chosen.length, "package", "packages")} ticked</b>
              {chosen.some((p) => p.mayRead) && <button type="button" className="btn small" disabled={Boolean(busy)}
                onClick={() => readAll(chosen.filter((p) => p.mayRead))}>Read with RightFit ({chosen.filter((p) => p.mayRead).length})</button>}
              {chosen.some((p) => p.mayDelete) && <button type="button" className="btn small" disabled={Boolean(busy)}
                onClick={() => remove(chosen.filter((p) => p.mayDelete))}>Delete ({chosen.filter((p) => p.mayDelete).length})</button>}
              <button type="button" className="link" onClick={() => setTicked(new Set())}>Untick all</button>
              <span className="meta">Reading takes a few minutes a package: keep this page open.</span>
            </div>
          )}
          <p className="pk-hint">Right-click a package for what you can do with it.{ticks ? " Tick the packages added on the site to read or delete several at once." : ""}</p>
          <div className="table-wrap">
            <table className="table pk-table">
              <thead><tr>{ticks && <th className="pk-tick"><input type="checkbox" aria-label="Tick every package shown that can be ticked"
                checked={shown.some(tickable) && shown.filter(tickable).every((p) => ticked.has(p.code))}
                onChange={(e) => setTicked(e.target.checked ? new Set(shown.filter(tickable).map((p) => p.code)) : new Set())} /></th>}<th>Form</th><th>Rev</th><th>Products</th><th>Discipline</th><th>Pages</th><th title={`Days since the package reached RightFit; the answer time is ${termText(deadline)}`}>Waiting</th><th>RightFit's draft</th></tr></thead>
              <tbody>
                {shown.map((p) => {
                  const path = `/p/${projectId}/packages/${p.code}`;
                  return (
                    <tr key={p.code} aria-selected={on?.code === p.code} onClick={() => setPicked(p.code)}
                      onContextMenu={(e) => { setPicked(p.code); openMenu(e, menuOf(p)); }}>
                      {ticks && <td className="pk-tick" onClick={(e) => e.stopPropagation()}>{tickable(p) &&
                        <input type="checkbox" aria-label={`Tick ${p.formNo}`} checked={ticked.has(p.code)} onChange={(e) => tick(p.code, e.target.checked)} />}</td>}
                      <td><a className="typed" href={path} onClick={go(path)}>{p.formNo}</a></td>
                      <td>{p.revision}</td>
                      <td className="wrap">{p.items.join(", ")}</td>
                      <td>{p.discipline || "—"}</td>
                      <td>{p.pages ?? "—"}</td>
                      <td><Waited w={waits.get(p.code) ?? null} answered={Boolean(p.answer)} /></td>
                      <td>{p.answer ? <span className={`pk-pill ans-${p.answer}`}>Answered {p.answer}</span>
                        : p.letter ? <span className={`pk-pill draft-${p.letter}`}>Draft {p.letter}</span>
                        : <span className="pk-pill none">Not read yet</span>}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
          {!shown.length && <p className="empty">No package matches.</p>}
        </section>
        {on && <PackagePanel projectId={projectId} p={on} />}
      </div>
      <TimingSummary projectId={projectId} />
      <Timeline projectId={projectId} rows={all} />
    </>
  );
}

// The project's answer time: how many days, and whether they are working days; only the consultant changes it
function TermFix({ open, projectId, deadline, onClose, onDone }: { open: boolean; projectId: string; deadline: Deadline; onClose: () => void; onDone: (d: Deadline) => void }) {
  const [problem, setProblem] = useState("");
  const [busy, setBusy] = useState(false);
  return (
    <Modal open={open} onClose={() => { setProblem(""); onClose(); }} title="Time to answer a form">
      <form className="pk-fix" onSubmit={(e) => {
        e.preventDefault();
        const f = new FormData(e.currentTarget);
        setBusy(true);
        setProblem("");
        post<{ deadline: Deadline }>(`/api/projects/${projectId}/deadline`, { days: Number(f.get("days")), working: f.get("working") === "yes" })
          .then((r) => onDone(r.deadline), (err: Error) => setProblem(err.message))
          .finally(() => setBusy(false));
      }}>
        <p className="sheet-note">As the contract says. A form not answered in this time is shown as overdue on the Packages page.</p>
        <label className="field"><span className="lab">Days</span><input name="days" type="number" min={1} max={MAX_DAYS} defaultValue={deadline.days} required autoFocus /></label>
        <label className="field"><span className="lab">Counted as</span>
          <select name="working" defaultValue={deadline.working ? "yes" : "no"}>
            <option value="no">calendar days</option><option value="yes">working days, Monday to Friday</option>
          </select></label>
        {problem && <p className="err" role="alert">{problem}</p>}
        <div className="actions"><button className="btn p" disabled={busy}>Save</button></div>
      </form>
    </Modal>
  );
}

// The form number and revision, corrected from the list as on the review's page (Review.tsx, FormFix); the checks run again
function FormFix({ row, projectId, onClose, onDone }: { row: PackageRow | null; projectId: string; onClose: () => void; onDone: (said: string) => void }) {
  const [problem, setProblem] = useState("");
  const [busy, setBusy] = useState(false);
  return (
    <Modal open={Boolean(row)} onClose={() => { setProblem(""); onClose(); }} title={`Correct ${row?.formNo ?? ""}`}>
      {row && (
        <form className="pk-fix" onSubmit={(e) => {
          e.preventDefault();
          const f = new FormData(e.currentTarget);
          setBusy(true);
          setProblem("");
          post(`/api/projects/${projectId}/packages/${row.code}/change`, { op: "form", form_no: f.get("form_no"), revision: f.get("revision") })
            .then(() => onDone(`${row.formNo} corrected; its checks ran again.`), (err: Error) => setProblem(err.message))
            .finally(() => setBusy(false));
        }}>
          <label className="field"><span className="lab">Form number</span><input name="form_no" defaultValue={row.formNo} maxLength={12} required autoFocus /></label>
          <label className="field"><span className="lab">Revision</span><input name="revision" type="number" min={0} max={99} defaultValue={row.revision} required /></label>
          {problem && <p className="err" role="alert">{problem}</p>}
          <div className="actions"><button className="btn p" disabled={busy}>Save</button></div>
        </form>
      )}
    </Modal>
  );
}

// The package picked in the table: its size, where it stands, and the way into its review
function PackagePanel({ projectId, p }: { projectId: string; p: PackageRow }) {
  const path = `/p/${projectId}/packages/${p.code}`;
  const steps: [string, boolean][] = [
    ["Added to the project", true],
    [p.letter ? `Read by RightFit · draft ${p.letter}${p.label ? `, ${p.label}` : ""}` : "Waiting to be read by RightFit", Boolean(p.letter)],
    [p.answer ? `Reviewer's answer · ${p.answer}` : "Reviewer's answer · waiting", Boolean(p.answer)],
  ];
  return (
    <aside className="pk-panel" aria-label={`Package ${p.formNo}`}>
      <header>
        {p.letter ? <i className={`letter sm ${p.answer ?? p.letter}`}>{p.answer ?? p.letter}</i> : <i className="pk-dash">–</i>}
        <div><b>{p.formNo}</b> <span>rev {p.revision}{p.discipline ? ` · ${p.discipline}` : ""}</span><p>{p.items.join(", ")}</p></div>
      </header>
      <div className="pk-nums">
        <span><b>{p.pages ?? "—"}</b>pages</span>
        <span><b>{p.files}</b>files</span>
        <span><b>{p.letter ? p.problems ?? 0 : "—"}</b>problems</span>
      </div>
      <ol className="pk-steps">{steps.map(([t, done]) => <li key={t} className={done ? "done" : ""}>{t}</li>)}</ol>
      <a className="btn p wide" href={path} onClick={go(path)}>{p.letter ? "Open the review" : "Open the package"}</a>
    </aside>
  );
}

// Where a BOQ line stands (MAF-36c), from the forms that reach it; the order is the order of the filters
const STATUS: [Status, string, string][] = [
  ["approved", "Approved", "a form of this project covers it and got A or B"],
  ["submitted", "Submitted", "a form of this project covers it and waits for its answer"],
  ["returned", "Returned", "the forms that cover it got C"],
  ["approved_before", "Approved before", "not submitted here; the same product line got A or B in your earlier project"],
  ["might", "Perhaps covered", "a form might cover it, a part is not given on one side: you decide"],
  ["none", "No form", "RightFit reads this kind of line and found no form for it"],
  ["unread", "Not matched yet", "RightFit does not match this kind of line to forms yet"],
];

export function Boq({ projectId }: { projectId: string }) {
  const { data, error } = useData<{ lines: BoqLine[]; note?: string; register?: Record<string, Entry>; graph?: boolean; earlier?: boolean; mayUpload?: boolean }>(`/api/projects/${projectId}/boq`);
  const [f, setF] = useState<Filters>(() => fromQuery(window.location.search));
  const set = (change: Partial<Filters>) => setF((old) => ({ ...old, ...change }));
  const { open: openMenu, menu } = useContextMenu();
  const [said, setSaid] = useState("");
  useEffect(() => {   // the filters stay in the address: a reload keeps them and a link sends them
    window.history.replaceState(window.history.state, "", window.location.pathname + toQuery(f));
  }, [f]);
  const lines = data?.lines ?? [];
  const entry = (l: BoqLine): Entry => data?.register?.[key(l)] ?? { status: "unread", forms: [] };
  const hay = useMemo(() => new Map(lines.map((l) => [l, haystack(l, data?.register?.[key(l)] ?? { status: "unread", forms: [] })])), [data]);
  const words = useMemo(() => parseSearch(f.q), [f.q]);
  if (error) return <p className="err" role="alert">{error}</p>;
  if (!data) return <span className="spinner" aria-label="Loading" />;
  if (data.note) return <p className="sheet-note">{data.note}</p>;
  // Each choice lists only what the choices before it leave: file, then chapter, then section
  const tally = (pick: (l: BoqLine) => string, pool: BoqLine[]) => {
    const n = new Map<string, number>();
    for (const l of pool) n.set(pick(l), (n.get(pick(l)) ?? 0) + 1);
    return [...n.entries()].filter(([k]) => k);
  };
  const files = tally((l) => l.file, lines);
  const inFile = lines.filter((l) => !f.file || l.file === f.file);
  const sheets = tally((l) => l.sheet, inFile);
  const sections = f.sheet ? tally((l) => l.section ?? "", inFile.filter((l) => l.sheet === f.sheet)) : [];
  // the status counts follow every filter but the status itself, so a click shows what it will give
  const beforeStatus = lines.filter((l) => lineShows(l, entry(l), { ...f, status: "" }, words, hay.get(l)));
  const counts = new Map<Status, number>();
  for (const l of beforeStatus) counts.set(entry(l).status, (counts.get(entry(l).status) ?? 0) + 1);
  const shown = beforeStatus.filter((l) => !f.status || entry(l).status === f.status);
  const zeros = lines.filter(isZero).length;
  const filtered = toQuery({ ...f, zero: false }) !== "";
  const statuses = STATUS.filter(([s]) => s !== "approved_before" || data.earlier);
  const mark = (text: string) => marked(text, words.all).map((m, i) => m.hit ? <mark key={i}>{m.part}</mark> : m.part);
  // What a right click on a line offers: copy it, narrow the list to what it belongs to, open the forms that reach it
  const menuOf = (l: BoqLine, e: Entry): MenuEntry[] => {
    const label = STATUS.find(([s]) => s === e.status)![1];
    const forms = e.forms.filter((fm) => fm.code);
    const text = [l.nr, l.text, l.qty !== null && l.qty !== "" ? `${l.qty} ${l.unit ?? ""}`.trim() : ""].filter(Boolean).join(" · ");
    return [
      { label: "Copy the line", pick: () => void navigator.clipboard.writeText(text).then(() => setSaid(`Copied line ${l.row} of ${l.sheet}.`), () => setSaid("The browser did not let the page copy.")) },
      "-",
      { label: `Show only the chapter ${l.sheet}`, pick: () => set({ file: l.file, sheet: l.sheet, section: "" }) },
      ...(l.section ? [{ label: `Show only the section ${l.section}`, pick: () => set({ file: l.file, sheet: l.sheet, section: l.section! }) }] : []),
      { label: `Show only the lines: ${label}`, pick: () => set({ status: e.status }) },
      ...(l.producer ? [{ label: `Find ${l.producer} in the BOQ`, pick: () => set({ q: `"${l.producer}"`, file: "", sheet: "", section: "", status: "" }) }] : []),
      ...(forms.length ? ["-" as const] : []),
      ...forms.flatMap((fm): MenuEntry[] => {
        const path = `/p/${projectId}/packages/${fm.code}`;
        return [{ label: `Open the form ${fm.form}`, pick: () => navigate(path) },
          { label: `Open the form ${fm.form} in a new tab`, pick: () => void window.open(path, "_blank", "noopener") }];
      }),
    ];
  };
  return (
    <section className="sheet" aria-label="The BOQ">
      <div className="sheet-head">
        <span className="lab">The bill of quantities</span>
        <span className="count">{plural(lines.length, "line", "lines")} in {plural(tally((l) => `${l.file}|${l.sheet}`, lines).length, "chapter", "chapters")}; prices are never kept online</span>
      </div>
      {data.mayUpload && <BoqUpload projectId={projectId} />}
      <p className="sheet-note band">
        Each line shows whether a form covers it, and the answer that form got. RightFit finds the forms with fixed rules, no AI:
        cables, pipes, valves and boilers by their product line, and the products of the packages it has read by their BOQ line.
        A reviewer records a form's answer on its package; until then the line shows as submitted.
        {!data.graph && " This project's product lines come with the next import from the laptop."}
      </p>
      <div className="filters boq-filters">
        <input type="search" aria-label="Find a line" placeholder='Find: robinet dn50, "apa rece", -pvc' value={f.q} onChange={(e) => set({ q: e.target.value })} />
        {files.length > 1 && (
          <select aria-label="File" value={f.file} onChange={(e) => set({ file: e.target.value, sheet: "", section: "" })}>
            <option value="">Every file</option>
            {files.map(([k, n]) => <option key={k} value={k}>{k.replace(/\.xlsx?$/i, "")} ({n})</option>)}
          </select>
        )}
        <select aria-label="Chapter" value={f.sheet} onChange={(e) => set({ sheet: e.target.value, section: "" })}>
          <option value="">Every chapter</option>
          {sheets.map(([k, n]) => <option key={k} value={k}>{k} ({n})</option>)}
        </select>
        {sections.length > 1 && (
          <select aria-label="Section" value={f.section} onChange={(e) => set({ section: e.target.value })}>
            <option value="">Every section</option>
            {sections.map(([k, n]) => <option key={k} value={k}>{k} ({n})</option>)}
          </select>
        )}
        {zeros > 0 && (
          <label className="check" title="Lines with a quantity of 0: the execution design dropped them">
            <input type="checkbox" checked={f.zero} onChange={(e) => set({ zero: e.target.checked })} /> Show lines with quantity 0 ({zeros})
          </label>
        )}
      </div>
      <div className="chapters reg-filters" role="group" aria-label="Where the lines stand">
        <button type="button" className={`chapter${f.status ? "" : " on"}`} onClick={() => set({ status: "" })}>Every line<span>{beforeStatus.length}</span></button>
        {statuses.map(([s, label, hint]) => (
          <button key={s} type="button" className={`chapter reg-${s}${f.status === s ? " on" : ""}`} title={hint} aria-pressed={f.status === s}
            onClick={() => set({ status: f.status === s ? "" : s })}><i className="reg-dot" aria-hidden="true" />{label}<span>{counts.get(s) ?? 0}</span></button>
        ))}
      </div>
      {menu}
      <p className="boq-shown" aria-live="polite">
        {shown.length === lines.length ? `All ${lines.length} lines` : `${shown.length} of ${lines.length} lines`}
        {said && <span className="meta"> · {said}</span>}
        <span className="meta"> · right-click a line for more</span>
        {(filtered || f.zero) && <button type="button" className="link" onClick={() => setF(NO_FILTERS)}>Clear the filters</button>}
      </p>
      <div className="table-wrap">
        <table className="table reg-table">
          <thead><tr><th>Where it stands</th><th>Chapter</th><th>Row</th><th>No.</th><th>What the line asks</th><th>Unit</th><th>Quantity</th><th>Producer</th><th>Forms</th></tr></thead>
          <tbody>
            {shown.map((l, i) => {
              const e = entry(l);
              const [, label, hint] = STATUS.find(([s]) => s === e.status)!;
              const prev = shown[i - 1];
              const heading = l.section && (!prev || prev.section !== l.section || prev.sheet !== l.sheet || prev.file !== l.file);
              return (
                <Fragment key={`${l.file}-${l.sheet}-${l.row}`}>
                  {heading && <tr className="boq-section"><td colSpan={9}>{mark(l.section!)}</td></tr>}
                  <tr className={`reg-${e.status}`} onContextMenu={(ev) => openMenu(ev, menuOf(l, e))}>
                    <td className="nowrap"><span className="reg-chip" title={hint}><i className="reg-dot" aria-hidden="true" />{label}</span></td>
                    <td className="nowrap">{l.sheet}</td>
                    <td>{l.row}</td>
                    <td className="typed small">{mark(String(l.nr ?? ""))}</td>
                    <td className="wrap">{mark(l.text)}</td>
                    <td>{l.unit ?? ""}</td>
                    <td className="typed small">{l.qty ?? ""}</td>
                    <td>{mark(l.producer ?? "")}</td>
                    <td className="reg-forms">
                      {e.forms.map((fm) => {
                        const name = <>{fm.form}{fm.answer ? <i className={`letter sm ${fm.answer}`} aria-label={`answered ${fm.answer}`}>{fm.answer}</i> : <em> waiting</em>}</>;
                        const path = fm.code ? `/p/${projectId}/packages/${fm.code}` : "";
                        return (
                          <span key={`${fm.form}|${fm.how}`} className={`reg-form${fm.how === "might" ? " might" : ""}`}
                            title={fm.earlier ? "earlier project" : fm.how === "might" ? "might cover it" : fm.how === "read" ? "matched on the read package" : "covers it"}>
                            {path ? <a href={path} onClick={go(path)}>{name}</a> : name}{fm.earlier && <em> earlier project</em>}
                          </span>
                        );
                      })}
                    </td>
                  </tr>
                </Fragment>
              );
            })}
          </tbody>
        </table>
      </div>
      {!shown.length && <p className="empty">No line matches. {(filtered || f.zero) && <button type="button" className="link" onClick={() => setF(NO_FILTERS)}>Clear the filters</button>}</p>}
    </section>
  );
}

// A BOQ file added on the site: its lines replace those of the file with the same name; the prices are not kept
function BoqUpload({ projectId }: { projectId: string }) {
  const [state, setState] = useState("");
  const pick = useRef<HTMLInputElement>(null);
  const send = async (file: File) => {
    setState(`Reading ${file.name}…`);
    const res = await fetch(`/api/projects/${projectId}/boq/${encodeURIComponent(file.name)}`, { method: "PUT", body: file, credentials: "same-origin" });
    const answer = (await res.json().catch(() => ({}))) as { error?: string };
    if (!res.ok) return setState(answer.error ?? `The server answered ${res.status}.`);
    window.location.reload();
  };
  return (
    <p className="sheet-note">
      <button type="button" className="btn" onClick={() => pick.current?.click()}>Add or replace a BOQ file (.xls, .xlsx)</button>
      <input ref={pick} type="file" accept=".xls,.xlsx" hidden onChange={(e) => { const f = e.target.files?.[0]; if (f) void send(f); }} />{" "}
      <span className="sub" style={{ display: "inline" }}>{state || "A file with the same name replaces its old lines."}</span>
    </p>
  );
}
