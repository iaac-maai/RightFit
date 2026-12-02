// The Fit check as a workspace (the mockup of 1 Dec 2026): the candidates on the left, best first; the room in the
// middle, as a plan or as the head one pump gives at the building's flow; the chosen candidate on the right with its two
// answers and what can be done with it. Every number comes from the check that ran in Revit; nothing is worked out here.
import { useState } from "react";
import { building, PlanDrawing } from "./RightFit";
import { planBounds, short, type Box, type RFSet, type RightFit as RF } from "../rightfit";

type Ask = (setId: string, label: string) => void;
export type Pick = { key: string; s: RFSet; tag: string; sub: string; drawn: boolean; why?: string };

const GREEN = "#2f7d4f", AMBER = "#c98a12", RED = "#c2402f", GREY = "#7a857f";
const dot = (s: RFSet) => (!s.fits ? RED : !s.served ? AMBER : GREEN);
const tidy = (t = "") => t.replace(/\bRFT\s+/g, "").replace(/\s*\([A-Za-z ]+\)/g, "");
const cap = (t: string) => t.charAt(0).toUpperCase() + t.slice(1);

// A candidate that was not chosen, in the shape of a checked set, so it can be drawn the same way. Its clashes are the
// check's own boxes; what it does not have (its one-pump reading, its papers) stays empty, not guessed.
function asSet(o: RF["others"][number]): RFSet | null {
  if (!o.body) return null;
  return {
    set: { id: o.id, L: o.L, W: o.W, H: o.H }, label: o.label, body: o.body, zones: o.zones ?? [], envelope: o.envelope ?? o.body,
    footprint_m2: 0, envelope_m2: 0, verdict: o.verdict, confirmed: false, served: o.served, fits: o.fits,
    problems: o.clashes?.length ? [{ check: "S2", result: "FAIL", would_be: "FAIL", reason: "in the way of the room's walls or equipment", blocking: true, boxes: o.clashes }] : [],
  };
}

export function picks(rf: RF): Pick[] {
  const list: Pick[] = [];
  const sug = rf.suggested, cur = rf.current, back = rf.effect.given_back_m2;
  if (sug) list.push({ key: "sug", s: sug, tag: "right fit", sub: `right fit${back != null && back > 0 ? ` · ${back.toFixed(2)} m² back` : ""}`, drawn: true });
  list.push({
    key: "cur", s: cur, tag: rf.previewing ? "previewed" : "in the model", drawn: true,
    sub: `${rf.previewing ? "previewed" : "in the model"} · ${!cur.fits ? "doesn't fit" : !cur.served ? "doesn't cater" : "fits and caters"}`,
  });
  rf.others.forEach((o, i) => {
    const s = asSet(o);
    const sub = o.served && o.fits ? "fits, larger" : !o.served ? (o.why.startsWith("not known") ? "building need unknown" : o.fits ? "fits · doesn't cater" : "doesn't cater") : "doesn't fit";
    list.push({ key: `o${i}`, s: s ?? { ...cur, label: o.label, fits: o.fits, served: o.served, verdict: o.verdict, set: { id: o.id }, problems: [] }, tag: "candidate", sub, drawn: Boolean(s), why: o.why });
  });
  return list;
}

// The frame of the plan: the room and everything drawn in it, also the candidate on show
function frame(rf: RF, s: RFSet): Box {
  const b = planBounds(rf, 900);
  return [Math.min(b[0], s.envelope[0] - 600), Math.min(b[1], s.envelope[1] - 600), Math.max(b[2], s.envelope[2] + 600), Math.max(b[3], s.envelope[3] + 600)];
}

export function FitWorkspace({ rf, onPreview, onPlace, busy }: { rf: RF; onPreview?: Ask; onPlace?: Ask; busy?: boolean }) {
  const list = picks(rf);
  const [key, setKey] = useState(list[0].key);
  const [view, setView] = useState<"plan" | "head">("plan");
  const on = list.find((p) => p.key === key) ?? list[0];
  const duty = (rf.suggested ?? rf.current).set.one_pump;
  return (
    <section className="fw" aria-label="Fit check workspace">
      <header className="fw-head">
        <h2>Room {rf.room.name ?? ""}</h2>
        <span>{rf.room.area_m2.toFixed(2)} m²{duty?.q != null && duty?.h_need != null ? ` · needs ${duty.q} m³/h at ${duty.h_need} m with one pump` : ""}</span>
      </header>
      <div className="fw-grid">
        <CandidateList list={list} on={on.key} onPick={setKey} />

        <div className="fw-stage">
          <div className="fw-stage-bar">
            <span className="fw-seg" role="tablist">
              <button type="button" role="tab" aria-selected={view === "plan"} onClick={() => setView("plan")}>Plan</button>
              <button type="button" role="tab" aria-selected={view === "head"} onClick={() => setView("head")}>Head at the flow</button>
            </span>
            <span className="fw-note">{view === "plan" ? "plan · service space dashed · clashes hatched red" : "one pump, the other on standby"}</span>
          </div>
          {view === "plan"
            ? on.drawn
              ? <PlanDrawing key={on.key} s={on.s} rf={rf} bounds={frame(rf, on.s)} id={`fw-${on.key}`} />
              : <p className="fw-empty">The check did not send this candidate's position, so it is not drawn.</p>
            : <HeadChart list={list} on={on.key} onPick={setKey} />}
        </div>

        <aside className="fw-inspect" aria-label="The chosen candidate">
          <Inspector p={on} rf={rf} onPlace={onPlace} onPreview={onPreview} busy={busy} />
        </aside>
      </div>
    </section>
  );
}

function Inspector({ p, rf, onPlace, onPreview, busy }: { p: Pick; rf: RF; onPlace?: Ask; onPreview?: Ask; busy?: boolean }) {
  const s = p.s, set = s.set, room = rf.room.name ?? "";
  const size = set.L && set.W && set.H ? `${set.L} × ${set.W} × ${set.H} mm${set.kg ? ` · ${set.kg} kg` : ""}` : "";
  const b = p.why == null ? building(s) : s.served ? { mark: "ok" as const, text: "Caters for the building" } : { mark: p.why.startsWith("not known") ? "q" as const : "no" as const, text: cap(tidy(p.why)) };
  const fitText = s.fits ? `Clear of walls, door and equipment with its service space, in room ${room}.`
    : p.why == null ? s.problems.filter((q) => /^S[1-4]$/.test(q.check) && q.would_be !== "pass").map((q) => tidy(q.reason)).slice(0, 2).join("; ") || "See the drawings below."
    : cap(tidy(p.why));
  const one = set.one_pump;
  const may = set.id && p.key !== "cur";
  return (
    <>
      <span className="fw-cap">{[set.maker, p.tag, set.submitted ? "submitted" : ""].filter(Boolean).join(" · ")}</span>
      <h3>{tidy(s.label)}</h3>
      {size && <p className="fw-size">{size}</p>}
      <ul className="fw-answers">
        <li><span className={`rf-mark ${s.fits ? "ok" : "no"}`} aria-hidden="true">{s.fits ? "✓" : "✕"}</span><div><b>{s.fits ? "Fits the room" : "Doesn't fit the room"}</b><p>{fitText}</p></div></li>
        <li><span className={`rf-mark ${b.mark}`} aria-hidden="true">{b.mark === "ok" ? "✓" : b.mark === "no" ? "✕" : "?"}</span><div><b>{b.mark === "ok" ? "Caters for the building" : b.mark === "no" ? "Doesn't cater for the building" : "Not known for the building"}</b><p>{b.text}</p></div></li>
      </ul>
      {one?.h != null && one.h_need != null && (
        <div className="fw-meter">
          <span>One pump at {one.q} m³/h<b>{one.h} m · needs {one.h_need} m</b></span>
          <div><i style={{ width: `${Math.min(100, (one.h / (Math.max(one.h, one.h_need) * 1.15)) * 100)}%`, background: one.h >= one.h_need ? GREEN : RED }} />
            <em style={{ left: `${(one.h_need / (Math.max(one.h, one.h_need) * 1.15)) * 100}%` }} /></div>
        </div>
      )}
      {p.key === "sug" && <p className="fw-good">The right fit: the smallest set that fits the room and caters for the building.</p>}
      {p.key === "cur" && rf.current_ok && !rf.suggested && <p className="fw-good">The set in the model fits and caters for the building; no smaller candidate does both.</p>}
      {may && (onPlace || onPreview) && (
        <div className="fw-actions">
          {onPlace && <button type="button" className="btn p wide" disabled={busy} onClick={() => onPlace(set.id!, s.label)}>Place in Revit</button>}
          {onPreview && <button type="button" className="btn wide" disabled={busy} onClick={() => onPreview(set.id!, s.label)}>Preview in Revit</button>}
        </div>
      )}
    </>
  );
}

// The head one pump gives at the building's flow, against the head the building needs; for the other candidates the
// check only kept its words, so those are written, not drawn
function HeadChart({ list, on, onPick }: { list: Pick[]; on: string; onPick: (k: string) => void }) {
  const read = list.filter((p) => p.s.set.one_pump?.h != null || p.s.set.one_pump?.max_q != null);
  const need = read.find((p) => p.s.set.one_pump?.h_need != null)?.s.set.one_pump;
  const top = Math.max(need?.h_need ?? 0, ...read.map((p) => p.s.set.one_pump?.h ?? 0)) * 1.15 || 1;
  return (
    <div className="fw-head-chart">
      {need?.h_need != null && <p className="fw-cap">The building needs {need.q} m³/h at {need.h_need} m from one pump</p>}
      {list.map((p) => {
        const one = p.s.set.one_pump;
        const text = one?.h != null ? `${one.h} m at ${one.q} m³/h` : one?.max_q != null ? `reaches at most ${one.max_q} m³/h` : p.s.served ? "caters for the building (its head was not kept with this check)" : p.why ? cap(tidy(p.why)) : "not read";
        return (
          <button key={p.key} type="button" className="fw-bar" aria-pressed={p.key === on} onClick={() => onPick(p.key)}>
            <span>{short(p.s.label)}</span>
            {one?.h != null ? (
              <span className="fw-track">
                <i style={{ width: `${(one.h / top) * 100}%`, background: one.h >= (one.h_need ?? 0) ? GREEN : RED }} />
                {need?.h_need != null && <em style={{ left: `${(need.h_need / top) * 100}%` }} />}
              </span>
            ) : <span className="fw-track none" style={{ color: one?.max_q != null || (!p.s.served && !p.why?.startsWith("not known")) ? RED : GREY }} title={text}>{text}</span>}
            {one?.h != null && <small>{text}</small>}
          </button>
        );
      })}
    </div>
  );
}

export function CandidateList({ list, on, onPick }: { list: Pick[]; on: string; onPick: (key: string) => void }) {
  return (
    <nav className="fw-list" aria-label="Candidates">
      <span className="fw-cap">{list.length} candidates · best first</span>
      {list.map((p) => (
        <button key={p.key} type="button" className="fw-item" aria-pressed={p.key === on} onClick={() => onPick(p.key)}>
          <i style={{ background: dot(p.s) }} />
          <span><b>{short(p.s.label)}</b><small>{p.sub}</small></span>
        </button>
      ))}
    </nav>
  );
}
