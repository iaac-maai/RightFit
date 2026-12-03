// The pump passport on a record (spec/features/pump_passport.md): what people recorded about this pump. The Worker
// says what this person may enter or confirm (worker/passport.ts); nothing here comes from AI.
import { Fragment, useState, type FormEvent } from "react";
import "../passport.css";
import { post } from "../api";
import { day } from "../format";
import type { PassportView, Shown } from "../../worker/passport_rules";

type Section = PassportView["sections"][number];
const who = (name: string | null) => name ?? "a former member";
const shown = (value: string, type: "text" | "date") => (type === "date" ? day(value) : value);

export function Passport({ path, passport, approved }: { path: string; passport: PassportView; approved: boolean }) {
  const [now, setNow] = useState(passport);
  // identity has no entry yet: step 2 reads it from a nameplate photo
  const identity = (
    <section key="identity" className="sheet" aria-label="Identity">
      <div className="sheet-head"><span className="lab">Identity</span></div>
      {["Serial number", "Manufacturing date", "Made in"].map((label) => (
        <div key={label} className="ho-value"><span className="lab">{label}</span><span className="pp-none">not entered yet</span></div>
      ))}
      <p className="sheet-note ho-pad">To be read from a nameplate photo. Not built.</p>
    </section>
  );
  return (
    <>
      <h2 className="pp-title">Pump passport</h2>
      {!approved && <p className="ho-warn">This pump is not approved now. What was recorded stays; nothing new is taken.</p>}
      {now.productChanged && <p className="ho-warn">Something below was entered when this entry of the form named another product. Check it before relying on it.</p>}
      {now.sections.map((s) => (
        <Fragment key={s.id}>
          <One path={path} section={s} onSaved={setNow} />
          {s.id === "manufacturer" && identity}
        </Fragment>
      ))}
    </>
  );
}

function Value({ entry, type }: { entry: Shown | null; type: "text" | "date" }) {
  if (!entry) return <span className="pp-none">not entered yet</span>;
  return (
    <>
      <b className={`typed${entry.confirmedAt ? " ho-ink" : ""}`}>{shown(entry.value, type)}</b>
      <span className="meta">
        entered by {who(entry.recordedBy)}, {day(entry.recordedAt)}
        {entry.confirmedAt ? ` · confirmed by ${who(entry.confirmedBy)}, ${day(entry.confirmedAt)}` : " · not confirmed"}
      </span>
    </>
  );
}

function One({ path, section, onSaved }: { path: string; section: Section; onSaved: (p: PassportView) => void }) {
  const [editing, setEditing] = useState(false);
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState("");
  const send = async (url: string, body: unknown) => {
    setBusy(true);
    setProblem("");
    try {
      onSaved((await post<{ passport: PassportView }>(url, body)).passport);
      setEditing(false);
    } catch (err) {
      setProblem((err as Error).message);
    }
    setBusy(false);
  };
  const submit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const values = Object.fromEntries(new FormData(event.currentTarget)) as Record<string, string>;
    void send(`${path}/passport`, { section: section.id, values });
  };
  return (
    <section className="sheet" aria-label={section.title}>
      <div className="sheet-head"><span className="lab">{section.title}</span></div>
      {editing ? (
        <form className="pp-form" onSubmit={submit}>
          {section.fields.map((f) => (
            <label key={f.id}>
              <span className="lab">{f.label}</span>
              <input name={f.id} type={f.type} maxLength={f.max} defaultValue={f.entry?.value ?? ""} />
            </label>
          ))}
          {section.fields.some((f) => /company/i.test(f.label)) && <span className="meta">Company names only, no personal details.</span>}
          <div className="pp-actions">
            <button type="submit" className="btn p" disabled={busy}>Save</button>
            <button type="button" className="btn" disabled={busy} onClick={() => { setEditing(false); setProblem(""); }}>Cancel</button>
          </div>
        </form>
      ) : (
        <>
          {section.fields.map((f) => (
            <div key={f.id} className="ho-value"><span className="lab">{f.label}</span><Value entry={f.entry} type={f.type} /></div>
          ))}
          {(section.mayEdit || section.toConfirm.length > 0) && (
            <div className="pp-actions ho-pad">
              {section.mayEdit && <button type="button" className="btn" onClick={() => setEditing(true)}>{section.fields.some((f) => f.entry) ? "Edit" : "Enter"}</button>}
              {section.toConfirm.length > 0 && (
                <button type="button" className="btn p" disabled={busy}
                  onClick={() => void send(`${path}/passport/confirm`, { section: section.id, ids: section.toConfirm })}>Confirm these values</button>
              )}
            </div>
          )}
        </>
      )}
      {problem && <p className="err ho-pad" role="alert">{problem}</p>}
    </section>
  );
}
