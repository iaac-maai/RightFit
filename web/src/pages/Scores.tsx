// The project's scoreboard (spec/features/scoreboard.md): real problems caught first, then reviews and uploads, the
// floor freed in the fit check, how often a second reviewer agreed, badges and active days. All counted by the Worker
// (worker/scores.ts) from what RightFit already keeps.
import { useEffect, useState } from "react";
import { api } from "../api";
import type { Score } from "../../worker/score_rules";

interface ScoresData { me: string; badges: Record<string, string>; scores: Score[] }

const WEEKS = 17;
const pts = (m2: number) => Math.round(m2 * 10); // 1 point for each 0.1 m² of floor given back

export function Scores({ projectId }: { projectId: string }) {
  const [data, setData] = useState<ScoresData | null>(null);
  const [error, setError] = useState("");
  const [who, setWho] = useState("");
  useEffect(() => { api<ScoresData>(`/api/projects/${projectId}/scores`).then((d) => { setData(d); setWho(d.me); }, (e: Error) => setError(e.message)); }, [projectId]);
  if (error) return <p className="err" role="alert">{error}</p>;
  if (!data) return <span className="spinner" aria-label="Loading" />;
  const s = data.scores;
  const person = s.find((p) => p.id === who) ?? s[0];
  return (
    <div className="sb">
      <article className="rf-card sb-main">
        <div className="rf-card-head"><span className="rf-tag">Problems caught</span><b>real non-compliances kept in an answer, against the BOQ or a rule</b></div>
        <Board rows={s} value={(p) => p.caught} unit="" big />
      </article>
      <div className="sb-row">
        <article className="rf-card">
          <div className="rf-card-head"><span className="rf-tag">Reviews</span><b>packages answered</b></div>
          <Board rows={s} value={(p) => p.reviews} unit="" />
        </article>
        <article className="rf-card">
          <div className="rf-card-head"><span className="rf-tag">Uploads</span><b>packages added</b></div>
          <Board rows={s} value={(p) => p.uploads} unit="" />
        </article>
        <article className="rf-card">
          <div className="rf-card-head"><span className="rf-tag">Floor freed</span><b>a smaller set swapped in, in Revit</b></div>
          <Board rows={s} value={(p) => pts(p.freedM2)} unit=" pts" note={(p) => `${p.freedM2.toFixed(2)} m²`} />
        </article>
      </div>
      <article className="rf-card">
        <div className="rf-card-head"><span className="rf-tag">Accuracy</span><b>how often a second reviewer agreed</b></div>
        <ul className="sb-acc">
          {s.filter((p) => p.accuracy !== null).sort((a, b) => b.accuracy! - a.accuracy!).map((p) => (
            <li key={p.id}>
              <span className="sb-name">{p.name}</span>
              <span className="sb-ring" style={{ ["--a" as string]: `${p.accuracy! * 360}deg` }}><b>{Math.round(p.accuracy! * 100)}%</b></span>
              <span className="sb-mute">{p.agreed} agreed · {p.overturned} overturned</span>
            </li>
          ))}
          {!s.some((p) => p.accuracy !== null) && <li className="sb-mute">Fills in once a second reviewer decides on a finding someone else decided.</li>}
        </ul>
      </article>
      <article className="rf-card">
        <div className="rf-card-head"><span className="rf-tag">Activity</span><b>active days</b></div>
        <div className="sb-who" role="group" aria-label="Whose activity">
          {s.map((p) => <button key={p.id} type="button" aria-pressed={p.id === person?.id} onClick={() => setWho(p.id)}>{p.name}</button>)}
        </div>
        {person && <>
          <Heatmap days={person.days} />
          <p className="sb-streak"><b>{person.streak}</b> days in a row now · longest <b>{person.longest}</b></p>
          <ul className="sb-badges">
            {Object.entries(data.badges).map(([k, label]) => (
              <li key={k} className={person.badges.includes(k) ? "on" : ""} title={person.badges.includes(k) ? "earned" : "not yet"}>
                <span aria-hidden="true">{k === "first_maf" ? "✓" : k === "ten_reviews" ? "10" : "◩"}</span>{label}
              </li>
            ))}
          </ul>
        </>}
      </article>
    </div>
  );
}

// A ranked list with a bar each, longest first; nobody with nothing is left out
function Board({ rows, value, unit, note, big }: { rows: Score[]; value: (p: Score) => number; unit: string; note?: (p: Score) => string; big?: boolean }) {
  const ranked = rows.filter((p) => value(p) > 0).sort((a, b) => value(b) - value(a));
  const max = Math.max(1, ...ranked.map(value));
  if (!ranked.length) return <p className="sb-mute">Nothing yet.</p>;
  return (
    <ol className={`sb-board${big ? " big" : ""}`}>
      {ranked.map((p, i) => (
        <li key={p.id}>
          <span className="sb-rank">{String(i + 1).padStart(2, "0")}</span>
          <span className="sb-name">{p.name}</span>
          <span className="sb-bar"><i style={{ width: `${(value(p) / max) * 100}%` }} /></span>
          <b>{value(p)}{unit}</b>
          {note && <span className="sb-mute">{note(p)}</span>}
        </li>
      ))}
    </ol>
  );
}

// The last 17 weeks, a column a week, Monday on top, as on GitHub
function Heatmap({ days }: { days: Record<string, number> }) {
  const today = new Date();
  const monday = new Date(Date.UTC(today.getUTCFullYear(), today.getUTCMonth(), today.getUTCDate() - ((today.getUTCDay() + 6) % 7) - (WEEKS - 1) * 7));
  const cells = Array.from({ length: WEEKS * 7 }, (_, i) => {
    const d = new Date(monday.getTime() + i * 864e5).toISOString().slice(0, 10);
    return { d, n: days[d] ?? 0, future: d > today.toISOString().slice(0, 10) };
  });
  const level = (n: number) => (n === 0 ? 0 : n < 3 ? 1 : n < 6 ? 2 : n < 10 ? 3 : 4);
  return (
    <svg className="sb-heat" viewBox={`0 0 ${WEEKS * 14} ${7 * 14}`} role="img" aria-label={`${Object.keys(days).length} active days`}>
      {cells.map((c, i) => !c.future && (
        <rect key={c.d} x={Math.floor(i / 7) * 14} y={(i % 7) * 14} width="11" height="11" rx="2" className={`h${level(c.n)}`}>
          <title>{`${c.d}: ${c.n} ${c.n === 1 ? "action" : "actions"}`}</title>
        </rect>
      ))}
    </svg>
  );
}
