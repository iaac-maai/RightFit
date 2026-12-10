// A project's own data: its MAF packages and the BOQ lines (a package's review is in Review.tsx, the rules in Rules.tsx).
// Imported from the laptop (web/scripts/import_project.py); a locked project opens with the team password.
import { Timeline } from "./Sheets";
import { Fragment, useEffect, useMemo, useRef, useState, type FormEvent } from "react";
import { api, go, navigate, post } from "../api";
import { AddPackage } from "./AddPackage";
import { TimingSummary } from "./Timing";
import { plural } from "../format";
import type { BoqLine, PackageRow } from "../types";
import { key, type Entry, type Status } from "../../worker/register";
import { NO_FILTERS, fromQuery, haystack, isZero, marked, parseSearch, shows as lineShows, toQuery, type Filters } from "../boq";

export const fileUrl = (projectId: string, code: string, name: string, page?: number) =>
  `/api/projects/${projectId}/files/${code}/${encodeURIComponent(name)}${page ? `#page=${page}` : ""}`;

export function useData<T>(path: string) {
  const [data, setData] = useState<T | null>(null);
  const [error, setError] = useState("");
  useEffect(() => {
    setData(null);
    api<T>(path).then(setData, (err: Error) => setError(err.message));
  }, [path]);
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

type Show = "all" | "waiting" | "unread" | "answered";
const SHOW: [Show, string][] = [["all", "All"], ["waiting", "Waiting for an answer"], ["unread", "Not read"], ["answered", "Answered"]];
const shows = (p: PackageRow, s: Show) => s === "all" || (s === "waiting" ? Boolean(p.letter && !p.answer) : s === "unread" ? !p.letter : Boolean(p.answer));

export function Packages({ projectId }: { projectId: string }) {
  const { data, error } = useData<{ packages: PackageRow[]; note?: string; mayAdd?: boolean }>(`/api/projects/${projectId}/packages`);
  const [adding, setAdding] = useState(false);
  const [discipline, setDiscipline] = useState("");
  const [show, setShow] = useState<Show>("all");
  const [find, setFind] = useState("");
  const [picked, setPicked] = useState("");
  const all = data?.packages ?? [];
  const disciplines = useMemo(() => {
    const n = new Map<string, number>();
    for (const p of all) if (p.discipline) n.set(p.discipline, (n.get(p.discipline) ?? 0) + 1);
    return [...n.entries()].sort((a, b) => a[0].localeCompare(b[0]));
  }, [all]);
  const shown = all.filter((p) => shows(p, show) && (!discipline || p.discipline === discipline)
    && (!find || `${p.formNo} ${p.code} ${p.items.join(" ")}`.toLowerCase().includes(find.toLowerCase())));
  if (error) return <p className="err" role="alert">{error}</p>;
  if (!data) return <span className="spinner" aria-label="Loading" />;
  if (data.note) return <p className="sheet-note">{data.note}</p>;
  const read = all.filter((p) => p.letter);
  const on = all.find((p) => p.code === picked) ?? shown.find((p) => p.letter) ?? shown[0];
  return (
    <>
      <div className="pk-bar">
        <span className="pk-seg" role="tablist" aria-label="Which packages">
          {SHOW.map(([k, label]) => (
            <button key={k} type="button" role="tab" aria-selected={show === k} onClick={() => setShow(k)}>{label} · {all.filter((p) => shows(p, k)).length}</button>
          ))}
        </span>
        <span className="pk-chips" aria-label="Discipline">
          {disciplines.map(([d, n]) => (
            <button key={d} type="button" aria-pressed={discipline === d} onClick={() => setDiscipline(discipline === d ? "" : d)}>{d} {n}</button>
          ))}
        </span>
        <input type="search" className="pk-find" aria-label="Find a form or a product" placeholder="Find a form or a product" value={find} onChange={(e) => setFind(e.target.value)} />
        {data.mayAdd && <button type="button" className="btn p" onClick={() => setAdding(true)}>+ Add a package</button>}
      </div>
      <AddPackage projectId={projectId} open={adding} onClose={() => setAdding(false)}
        onDone={(code) => { setAdding(false); navigate(`/p/${projectId}/packages/${code}`); }} />

      <div className="pk-main">
        <section className="sheet" aria-label="Packages">
          <div className="sheet-head">
            <span className="lab">The project's packages</span>
            <span className="count">{plural(all.length, "package", "packages")}, {read.length} read by RightFit</span>
          </div>
          {all.some((p) => !p.letter) && (
            <p className="sheet-note band">A package waits to be read until RightFit's reader has been through it: the AI reads every value with its page, then the checks run and the review appears here. A package added on the site is read from its own page (Read with RightFit); the others are read on the team's laptop.</p>
          )}
          <div className="table-wrap">
            <table className="table pk-table">
              <thead><tr><th>Form</th><th>Rev</th><th>Products</th><th>Discipline</th><th>Pages</th><th>RightFit's draft</th></tr></thead>
              <tbody>
                {shown.map((p) => {
                  const path = `/p/${projectId}/packages/${p.code}`;
                  return (
                    <tr key={p.code} aria-selected={on?.code === p.code} onClick={() => setPicked(p.code)}>
                      <td><a className="typed" href={path} onClick={go(path)}>{p.formNo}</a></td>
                      <td>{p.revision}</td>
                      <td className="wrap">{p.items.join(", ")}</td>
                      <td>{p.discipline || "—"}</td>
                      <td>{p.pages ?? "—"}</td>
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
      <p className="boq-shown" aria-live="polite">
        {shown.length === lines.length ? `All ${lines.length} lines` : `${shown.length} of ${lines.length} lines`}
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
                  <tr className={`reg-${e.status}`}>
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
