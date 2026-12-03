// The right fit on the Fit check page (spec/features/right_fit.md §5): the set in the model and the one RightFit
// suggests, drawn as plans at one scale, the room it could become, and the two sets in 3D. The numbers come from the
// check that ran in Revit; this page only draws them.
import { useEffect, useState } from "react";
import { api } from "../api";
import { FitWorkspace } from "./FitWorkspace";
import { BeforeAfter, ClashModel, FloorSplit, OptionsBoard } from "./RightFitViews";
import {
  chain, doorDrawing, extents, iso, isoBounds, isoBox, kw, m2, mm, planBounds, pumpsInPlan, schedule, setParts, short, toPlan,
  type Box, type Pt, type RFRoom, type RFSet, type RightFit as RF,
} from "../rightfit";

const COL: Record<string, string> = { FAIL: "#c2402f", flag: "#c98a12", "would pass": "#2f7d4f", pass: "#2f7d4f", unclear: "#7a857f" };
const WALL = 200; // mm drawn around the room as its walls
// A name as Revit gives it, without RightFit's test-room prefix and the category in brackets
const clean = (t = "") => t.replace(/\bRFT\s+/g, "").replace(/\s*\((Mechanical Equipment|Plumbing Fixtures|Generic Models|MechanicalEquipment|PlumbingFixtures|GenericModel)\)/g, "");
// A set's colour on the drawings: red when it doesn't fit the room, amber when it fits but one pump may not carry the
// duty, green when it does both (its own verdict also counts papers like the drinking-water approval)
const colour = (s: RFSet) => (!s.fits ? COL.FAIL : !s.served ? COL.flag : COL.pass);

type Ask = (setId: string, label: string) => void;

// Does the set cater for the building? S5: one pump alone gives the building's flow at its head (BOQ: 1 active + 1
// standby), read on the data sheet's curve with one pump running. A set can fit the room and still not cater for it.
export function building(s: RFSet): { mark: "ok" | "no" | "q"; text: string } {
  const p = s.problems.find((q) => q.check === "S5");
  const cap = (t: string) => t.charAt(0).toUpperCase() + t.slice(1);
  if (s.served) return { mark: "ok", text: s.s5 ? cap(s.s5) : "Caters for the building: one pump alone gives the building's flow at its head" };
  if (p && p.would_be === "unclear") return { mark: "q", text: "Not known whether it caters for the building: one pump's head at the building's flow is not read yet" };
  return { mark: "no", text: p ? cap(p.reason) : "Does not cater for the building" };
}
const fitsText = (s: RFSet, room: string) => s.fits ? `Fits room ${room} with its service space` : `Doesn't fit room ${room}: ${s.problems.filter((q) => /^S[1-4]$/.test(q.check) && q.would_be !== "pass").map((q) => clean(q.reason)).slice(0, 2).join("; ") || "see the drawings"}`;

function headline(rf: RF) {
  const cur = rf.current;
  const who = rf.previewing ? "This option" : "The set in the model";
  if (cur.fits && !cur.served) return `${who} fits the room, but doesn't cater for the building`;
  if (rf.suggested && rf.current_ok) {
    const saved = rf.effect.given_back_m2;
    return `${who} fits and caters for the building; a smaller set does the same${saved != null && saved > 0 ? ` and saves ${saved.toFixed(2)} m²` : ""}`;
  }
  if (rf.suggested) return "RightFit suggests a set that fits and caters for the building";
  if (rf.current_ok) return `${who} fits and caters for the building`;
  return "No candidate fits this room and caters for the building";
}

// The two answers a reviewer looks for, for the set in the model and the suggestion: does it fit, does it serve
function Verdicts({ rf }: { rf: RF }) {
  const rows = [{ title: rf.previewing ? "Previewed" : "In the model", s: rf.current }, ...(rf.suggested ? [{ title: "RightFit suggests", s: rf.suggested }] : [])];
  const room = rf.room.name ?? "";
  return (
    <div className="rf-verdicts">
      {rows.map(({ title, s }) => {
        const b = building(s);
        return (
          <div key={title} className="rf-verdict">
            <span className="rf-eyebrow">{title} · {short(s.label)}</span>
            <p><span className={`rf-mark ${s.fits ? "ok" : "no"}`} aria-hidden="true">{s.fits ? "✓" : "✕"}</span>{fitsText(s, room)}</p>
            <p><span className={`rf-mark ${b.mark}`} aria-hidden="true">{b.mark === "ok" ? "✓" : b.mark === "no" ? "✕" : "?"}</span>{b.text}</p>
          </div>
        );
      })}
    </div>
  );
}
interface RevitState { label: string; text: string; final: boolean }

export function RightFitPanel({ projectId, runId, onPreview, onPlace, revit, onRevitOk }: {
  projectId: string; runId: string; onPreview?: Ask; onPlace?: Ask; revit?: RevitState | null; onRevitOk?: () => void;
}) {
  const [rf, setRf] = useState<RF | null>(null);
  const [at, setAt] = useState("");
  useEffect(() => {
    api<{ rightfit?: RF; ran_at?: string }>(`/api/projects/${projectId}/fitcheck/runs/${runId}`)
      .then((r) => { setRf(r.rightfit ?? null); setAt(r.ran_at ?? ""); }, () => setRf(null));
  }, [projectId, runId]);
  if (!rf) return null;
  return <RightFitView rf={rf} at={at} onPreview={onPreview} onPlace={onPlace} revit={revit} onRevitOk={onRevitOk} />;
}

export function RightFitView({ rf, at, onPreview, onPlace, revit, onRevitOk }: {
  rf: RF; at?: string; onPreview?: Ask; onPlace?: Ask; revit?: RevitState | null; onRevitOk?: () => void;
}) {
  const bounds = planBounds(rf, 1250);
  const date = (at ?? "").slice(0, 10);
  const cur = rf.current, sug = rf.suggested;
  const stand = sug ?? (rf.current_ok ? cur : null); // the set the room is worked out for
  const room = rf.effect.smallest_room;
  return (
    <section className="rf" aria-label="The right fit">
      <header className="rf-head">
        <div>
          <span className="rf-eyebrow">Right fit · room {rf.room.name ?? ""}</span>
          <h2>{headline(rf)}</h2>
        </div>
        <ul className="rf-legend" aria-label="Legend">
          <li><i className="lg-set" />pump set</li>
          <li><i className="lg-zone" />service space</li>
          <li><i className="lg-clash" />clash</li>
          <li><i className="lg-thing" />fixed equipment</li>
          <li><i className="lg-free" />floor given back</li>
        </ul>
      </header>

      <FitWorkspace rf={rf} onPreview={onPreview} onPlace={onPlace} busy={Boolean(revit && !revit.final)} />

      <Verdicts rf={rf} />

      <div className="rf-duo">
        <PlanCard title={rf.previewing ? "Previewed in Revit" : "In the model"} no="RF-01" s={cur} rf={rf} bounds={bounds} mark={cur.fits && cur.served ? "ok" : "no"} date={date} />
        <div className="rf-arrow" aria-hidden="true">
          <svg viewBox="0 0 60 24"><path d="M2 12h50M44 4l10 8-10 8" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" /></svg>
          {rf.effect.given_back_m2 != null && <b>{rf.effect.given_back_m2 >= 0 ? "−" : "+"}<span data-count={Math.abs(rf.effect.given_back_m2)}>{Math.abs(rf.effect.given_back_m2).toFixed(2)}</span> m²</b>}
        </div>
        {sug ? <PlanCard title="RightFit suggests" no="RF-02" s={sug} rf={rf} bounds={bounds} mark="ok" ghost={cur} date={date} />
          : rf.current_ok
            ? <div className="rf-card rf-none ok"><span className="rf-mark ok big">✓</span><p><b>It fits and serves the building.</b><br />No smaller candidate does both.</p></div>
            : <div className="rf-card rf-none"><span className="rf-mark no big">✕</span><p>No candidate both caters for the building (one pump carries the duty) and fits this room with its service space.</p></div>}
      </div>

      <article className="rf-card">
        <div className="rf-card-head"><span className="rf-tag">Clash model</span><b>{short(cur.label)} in room {rf.room.name}, walls cut away</b></div>
        <ClashModel rf={rf} s={cur} />
        <TitleBlock no="RF-06" name="Clash model, 3D" room={rf.room.name} date={date} />
      </article>

      {sug && (
        <article className="rf-card">
          <div className="rf-card-head"><span className="rf-tag">Before / after</span><b>drag across the plan</b></div>
          <BeforeAfter rf={rf} before={cur} after={sug} draw={(s, ghost) => <PlanDrawing s={s} rf={rf} bounds={bounds} ghost={ghost} id={ghost ? "ba-a" : "ba-b"} />} />
          <TitleBlock no="RF-07" name="Plan, before and after" room={rf.room.name} date={date} />
        </article>
      )}

      <article className="rf-card">
        <div className="rf-card-head"><span className="rf-tag">How the floor is used</span><b>{rf.room.area_m2.toFixed(2)} m² room</b></div>
        <div className="rf-row">
          <FloorSplit rf={rf} s={cur} title={rf.previewing ? "Previewed" : "In the model"} />
          {sug && <FloorSplit rf={rf} s={sug} title="Right fit" />}
        </div>
        <TitleBlock no="RF-08" name="Area diagram" room={rf.room.name} date={date} />
      </article>

      <article className="rf-card">
        <div className="rf-card-head"><span className="rf-tag">Options board</span><b>every candidate in this room</b></div>
        <OptionsBoard rf={rf} />
        <TitleBlock no="RF-09" name="Options board" room={rf.room.name} date={date} />
      </article>

      <article className="rf-card">
        <div className="rf-card-head"><span className="rf-tag">Section A–A</span><b>through the set, looking to the back wall</b></div>
        <Section rf={rf} />
        <TitleBlock no="RF-03" name="Section A–A" room={rf.room.name} date={date} />
      </article>

      {stand && (
        <div className="rf-row">
          <article className="rf-card">
            <div className="rf-card-head"><span className="rf-tag">The room</span><b>{room && room.saved_m2 > 0 ? `${room.area_m2.toFixed(1)} m² instead of ${room.was_m2.toFixed(1)}` : "No wall can move"}</b></div>
            {room ? <RoomPlan rf={rf} room={room} s={stand} /> : <p className="meta">The room is not a rectangle: the smallest room is not drawn.</p>}
            {room && room.saved_m2 > 0 && <p className="rf-big"><span>−<span data-count={room.saved_m2}>{room.saved_m2.toFixed(2)}</span></span> m² of room</p>}
            <TitleBlock no="RF-04" name="Smallest room that works" room={rf.room.name} date={date} />
          </article>
          <article className="rf-card">
            <div className="rf-card-head"><span className="rf-tag">3D, same scale</span><b>{sug ? `${short(cur.label)} → ${short(sug.label)}` : short(cur.label)}</b></div>
            <Iso a={cur} b={sug} />
            <TitleBlock no="RF-05" name="Axonometric, same scale" room={rf.room.name} date={date} />
          </article>
        </div>
      )}

      <Schedule rf={rf} />

      <div className="rf-others">
        <span className="rf-tag">Other candidates</span>
        <ul>
          {rf.others.map((o, i) => (
            <li key={i} title={clean(o.why)}>
              <i style={{ background: o.served && o.fits ? COL.pass : !o.served && o.why.startsWith("not known") ? COL.unclear : !o.served ? COL.FAIL : COL.flag }} />
              {short(o.label)}
              <span className={`rf-why ${o.served && o.fits ? "larger" : !o.served ? (o.why.startsWith("not known") ? "unknown" : "cater") : "fit"}`}>{whyShort(o)}</span>
            </li>
          ))}
        </ul>
      </div>
      {sug && sug.set.id && (onPlace || onPreview) && (
        <div className="rf-actions">
          {onPlace && (
            <button type="button" className="btn rf-place" disabled={Boolean(revit && !revit.final)} onClick={() => onPlace(sug.set.id!, sug.label)}>
              <svg viewBox="0 0 20 20" aria-hidden="true"><path d="M3 10h11M10 5l5 5-5 5" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" /></svg>
              Place {short(sug.label)} in Revit
            </button>
          )}
          {onPreview && (
            <button type="button" className="btn small" disabled={Boolean(revit && !revit.final)} onClick={() => onPreview(sug.set.id!, sug.label)}>Preview only</button>
          )}
          <span className="meta">Place swaps it into your open Revit model after you confirm there; Ctrl+Z in Revit puts the old set back.</span>
        </div>
      )}
      {revit && (
        <p className={`rf-revit${revit.final ? " final" : ""}`} role="status">
          <b>{revit.label}:</b> {revit.text}
          {revit.final && onRevitOk && <button type="button" className="btn small" onClick={onRevitOk}>OK</button>}
        </p>
      )}
      <footer className="rf-foot">
        <span>
          Fits = inside the room, no clash, service space free, through the door (S1–S4); serves the building = one pump carries the duty (S5).
          Pumps drawn as a schematic at the set's real size. The smallest room is a what-if; the architect decides.{at ? ` Checked in Revit ${at.slice(0, 10)}.` : ""}
        </span>
      </footer>
    </section>
  );
}

// A few words on why a candidate was not chosen; the full reason is in the chip's hover
const whyShort = (o: RF["others"][number]) =>
  o.served && o.fits ? "fits, larger" : !o.served ? (o.why.startsWith("not known") ? "building need unknown" : "doesn't cater for the building") : "doesn't fit";

// ---------------------------------------------------------------- plans

function Defs({ id }: { id: string }) {
  return (
    <defs>
      <pattern id={`${id}-hatch`} width="5" height="5" patternUnits="userSpaceOnUse" patternTransform="rotate(45)">
        <line x1="0" y1="0" x2="0" y2="5" stroke="#9aa5a0" strokeWidth="1" />
      </pattern>
      <pattern id={`${id}-clash`} width="4" height="4" patternUnits="userSpaceOnUse" patternTransform="rotate(-45)">
        <line x1="0" y1="0" x2="0" y2="4" stroke="#c2402f" strokeWidth="1.4" />
      </pattern>
      <pattern id={`${id}-free`} width="6" height="6" patternUnits="userSpaceOnUse" patternTransform="rotate(45)">
        <rect width="6" height="6" fill="#e3f3e7" /><line x1="0" y1="0" x2="0" y2="6" stroke="#3a9a5e" strokeWidth="1.2" />
      </pattern>
    </defs>
  );
}

type Plan = ReturnType<typeof toPlan>;

function Walls({ p, outline, doors, id, faint }: { p: Plan; outline: Pt[]; doors: RFRoom["doors"]; id: string; faint?: boolean }) {
  const xs = outline.map((q) => q[0]), ys = outline.map((q) => q[1]);
  const rect = outline.length === 4 && new Set(xs).size === 2 && new Set(ys).size === 2;
  const inner = [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)];
  const outer = [inner[0] - WALL, inner[1] - WALL, inner[2] + WALL, inner[3] + WALL];
  return (
    <g className={faint ? "rf-walls faint" : "rf-walls"}>
      {rect ? (
        <path fillRule="evenodd" d={`${box(p, outer)} ${box(p, inner)}`} />
      ) : (
        <polygon points={outline.map(([x, y]) => `${p.x(x)},${p.y(y)}`).join(" ")} fill="none" strokeWidth={WALL * p.k} />
      )}
      {doors.map((d, i) => d.swing && <Door key={`${id}-d${i}`} p={p} swing={d.swing} outline={outline} />)}
    </g>
  );
}

const box = (p: Plan, b: number[]) => {
  const r = p.rect(b);
  return `M${r.x},${r.y}h${r.width}v${r.height}h${-r.width}z`;
};

function Door({ p, swing, outline }: { p: Plan; swing: Box; outline: Pt[] }) {
  const d = doorDrawing(swing, outline);
  const [a, b] = d.opening;
  const horiz = d.side === "north" || d.side === "south";
  const gap = horiz
    ? { x: p.x(Math.min(a[0], b[0])), y: p.y(a[1]) - (d.side === "north" ? WALL * p.k : 0), width: Math.abs(b[0] - a[0]) * p.k, height: WALL * p.k }
    : { x: p.x(a[0]) - (d.side === "west" ? WALL * p.k : 0), y: p.y(Math.max(a[1], b[1])), width: WALL * p.k, height: Math.abs(b[1] - a[1]) * p.k };
  // the swing: a quarter circle around the hinge, from the open leaf to the far side of the opening
  const ang = (q: Pt) => Math.atan2(q[1] - d.hinge[1], q[0] - d.hinge[0]);
  const from = ang(d.leaf);
  let to = ang(d.opening[1]);
  while (to - from > Math.PI) to -= 2 * Math.PI;
  while (from - to > Math.PI) to += 2 * Math.PI;
  const arc = Array.from({ length: 25 }, (_, i) => {
    const t = from + ((to - from) * i) / 24;
    return `${i ? "L" : "M"}${p.x(d.hinge[0] + d.r * Math.cos(t)).toFixed(1)},${p.y(d.hinge[1] + d.r * Math.sin(t)).toFixed(1)}`;
  }).join("");
  return (
    <g className="rf-door">
      <rect {...gap} className="rf-door-gap" />
      <line x1={p.x(d.hinge[0])} y1={p.y(d.hinge[1])} x2={p.x(d.leaf[0])} y2={p.y(d.leaf[1])} />
      <path d={arc} className="rf-arc" />
    </g>
  );
}

function Things({ p, room, id }: { p: Plan; room: RFRoom; id: string }) {
  return (
    <g className="rf-things">
      {room.things.map((t, i) => {
        const r = p.rect(t.box);
        const name = clean(t.name).replace(/\s*\(.*\)$/, "").replace(/\s+\d.*$/, "");
        return (
          <g key={i}>
            <rect {...r} fill={`url(#${id}-hatch)`} />
            {r.width > 34 && <text x={r.x + r.width / 2} y={r.y + r.height / 2} className="rf-thing-label">{name}</text>}
          </g>
        );
      })}
    </g>
  );
}

function SetInPlan({ p, s, id, dims = true }: { p: Plan; s: RFSet; id: string; dims?: boolean }) {
  const col = colour(s);
  const b = s.body;
  const r = p.rect(b);
  return (
    <g>
      {s.zones.filter(([w]) => w !== "above the motors").map(([w, z], i) => <rect key={i} {...p.rect(z)} className="rf-zone"><title>service space, {w}</title></rect>)}
      <rect {...r} fill={col} fillOpacity="0.16" stroke={col} strokeWidth="1.6" />
      {pumpsInPlan(b, s.set.pumps).map((c, i) => (
        <circle key={i} cx={p.x(c.cx)} cy={p.y(c.cy)} r={c.r * p.k} fill="#fff" stroke={col} strokeWidth="1.1" />
      ))}
      <line x1={p.x(b[0] + 60)} x2={p.x(b[2] - 60)} y1={p.y(b[1] + (b[3] - b[1]) * 0.86)} y2={p.y(b[1] + (b[3] - b[1]) * 0.86)} stroke={col} strokeWidth="2.2" strokeLinecap="round" />
      {s.problems.flatMap((q) => q.boxes.map((c, i) => <rect key={`${q.check}${i}`} {...p.rect(c)} fill={`url(#${id}-clash)`} stroke="#c2402f" strokeWidth="1"><title>{q.reason}</title></rect>))}
      {dims && (
        <>
          <Dim p={p} a={[b[0], b[1] - 260]} b={[b[2], b[1] - 260]} label={mm(b[2] - b[0])} />
          <Dim p={p} a={[b[2] + 260, b[1]]} b={[b[2] + 260, b[3]]} label={mm(b[3] - b[1])} vertical />
        </>
      )}
    </g>
  );
}

// A dimension line, as on a drawing: slash ends, the size written on it
function Dim({ p, a, b, label, vertical }: { p: Plan; a: Pt; b: Pt; label: string; vertical?: boolean }) {
  const x1 = p.x(a[0]), y1 = p.y(a[1]), x2 = p.x(b[0]), y2 = p.y(b[1]);
  const t = 4;
  return (
    <g className="rf-dim">
      <line x1={x1} y1={y1} x2={x2} y2={y2} />
      <line x1={x1 - t} y1={y1 + t} x2={x1 + t} y2={y1 - t} />
      <line x1={x2 - t} y1={y2 + t} x2={x2 + t} y2={y2 - t} />
      <text x={(x1 + x2) / 2 + (vertical ? 4 : 0)} y={(y1 + y2) / 2 - (vertical ? 0 : 3)} transform={vertical ? `rotate(-90 ${(x1 + x2) / 2 + 4} ${(y1 + y2) / 2})` : undefined}>{label}</text>
    </g>
  );
}

function North({ x, y }: { x: number; y: number }) {
  return (
    <g className="rf-north" transform={`translate(${x} ${y})`}>
      <circle r="9" /><path d="M0 -7 L4 5 L0 2 L-4 5 Z" /><text y="-12">front</text>
    </g>
  );
}

function ScaleBar({ p, x, y }: { p: Plan; x: number; y: number }) {
  const one = 1000 * p.k;
  return (
    <g className="rf-scale" transform={`translate(${x} ${y})`}>
      <rect width={one} height="4" /><rect x={one} width={one} height="4" className="w" />
      <text y="-3">0</text><text x={one} y="-3">1</text><text x={one * 2} y="-3">2 m</text>
    </g>
  );
}

function PlanCard({ title, no, s, rf, bounds, mark, ghost, date }: { title: string; no: string; s: RFSet; rf: RF; bounds: Box; mark: "ok" | "no"; ghost?: RFSet; date: string }) {
  const p = toPlan(bounds, 460);
  const id = `rf-${title.replace(/\W/g, "")}`;
  const notes = planNotes(s, rf, ghost);
  return (
    <article className="rf-card rf-plan">
      <div className="rf-card-head">
        <span className={`rf-mark ${mark}`} aria-label={mark === "ok" ? "fits" : "does not fit"}>{mark === "ok" ? "✓" : "✕"}</span>
        <span className="rf-tag">{title}</span>
        <b title={s.label}>{short(s.label)}</b>
      </div>
      <PlanDrawing s={s} rf={rf} bounds={bounds} ghost={ghost} id={id} notes={notes} />
      <Keys notes={notes} />
      <TitleBlock no={no} name={`Plan · ${title.toLowerCase()}`} room={rf.room.name} date={date} />
      <ul className="rf-stats">
        <li><Glyph d="M3 3h14v14H3z M3 9h14" /><b>{m2(s.envelope_m2)}</b><span>with service</span></li>
        <li><Glyph d="M6 4h8l2 12H4z M8 4a2 2 0 1 1 4 0" /><b>{s.set.kg ? `${s.set.kg} kg` : "–"}</b><span>weight</span></li>
        <li><Glyph d="M11 2 4 11h5l-1 7 7-9h-5z" /><b>{kw(s.set)}</b><span>motors</span></li>
      </ul>
    </article>
  );
}


// The plan itself: walls, door, fixed equipment, the set with its service space and clashes, the grid, the dimension
// chains, the cut line, keynotes; with ghost, the floor given back
export function PlanDrawing({ s, rf, bounds, ghost, id, notes = [] }: { s: RFSet; rf: RF; bounds: Box; ghost?: RFSet; id: string; notes?: Note[] }) {
  const p = toPlan(bounds, 460);
  return (
    <svg viewBox={`0 0 ${p.width} ${p.height}`} className="rf-svg" role="img" aria-label={`Plan of the room with ${s.label}`}>
      <Defs id={id} />
      <Walls p={p} outline={rf.room.outline} doors={rf.room.doors} id={id} />
      <Things p={p} room={rf.room} id={id} />
      {ghost && (
        <g>
          <rect {...p.rect(ghost.envelope)} fill={`url(#${id}-free)`} />
          <rect {...p.rect(s.envelope)} fill="#fff" />
          <rect {...p.rect(ghost.body)} className="rf-ghost" />
        </g>
      )}
      <SetInPlan p={p} s={s} id={id} />
      <Grid p={p} outline={rf.room.outline} />
      <Chains p={p} outline={rf.room.outline} env={s.envelope} />
      <SectionMark p={p} outline={rf.room.outline} y={(s.body[1] + s.body[3]) / 2} />
      {notes.map((n) => <Keynote key={n.n} n={n.n} at={[p.x(n.at[0]), p.y(n.at[1])]} off={n.off} warn={n.warn} />)}
      <North x={p.width - 18} y={22} />
      <ScaleBar p={p} x={12} y={p.height - 10} />
    </svg>
  );
}

const Glyph = ({ d }: { d: string }) => (
  <svg viewBox="0 0 20 20" className="rf-glyph" aria-hidden="true"><path d={d} fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinejoin="round" strokeLinecap="round" /></svg>
);

// The room as drawn, thin, and the smallest room that still works, bold, with how far each wall moves
function RoomPlan({ rf, room, s }: { rf: RF; room: NonNullable<RF["effect"]["smallest_room"]>; s: RFSet }) {
  const p = toPlan(planBounds(rf), 460);
  const id = "rf-room";
  const was = rf.room.outline, now = room.outline;
  const W = { x0: Math.min(...was.map((q) => q[0])), x1: Math.max(...was.map((q) => q[0])), y0: Math.min(...was.map((q) => q[1])), y1: Math.max(...was.map((q) => q[1])) };
  const N = { x0: Math.min(...now.map((q) => q[0])), x1: Math.max(...now.map((q) => q[0])), y0: Math.min(...now.map((q) => q[1])), y1: Math.max(...now.map((q) => q[1])) };
  const arrows: { a: Pt; b: Pt; v: number }[] = [];
  const mx = (N.x0 + N.x1) / 2, my = (N.y0 + N.y1) / 2;
  if (room.moved.east) arrows.push({ a: [W.x1, my], b: [N.x1, my], v: room.moved.east });
  if (room.moved.west) arrows.push({ a: [W.x0, my], b: [N.x0, my], v: room.moved.west });
  if (room.moved.north) arrows.push({ a: [mx, W.y1], b: [mx, N.y1], v: room.moved.north });
  if (room.moved.south) arrows.push({ a: [mx, W.y0], b: [mx, N.y0], v: room.moved.south });
  return (
    <svg viewBox={`0 0 ${p.width} ${p.height}`} className="rf-svg" role="img" aria-label="The room as drawn and the smallest room that still works">
      <Defs id={id} />
      <defs>
        <marker id="rf-arrowhead" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse">
          <path d="M0 0 10 5 0 10z" fill="#2f7d4f" />
        </marker>
      </defs>
      <rect {...p.rect([W.x0, W.y0, W.x1, W.y1])} fill={`url(#${id}-free)`} />
      <rect {...p.rect([N.x0, N.y0, N.x1, N.y1])} fill="#fff" />
      <Walls p={p} outline={was} doors={[]} id={`${id}-was`} faint />
      <Walls p={p} outline={now} doors={room.doors} id={id} />
      <Things p={p} room={rf.room} id={id} />
      <SetInPlan p={p} s={s} id={id} dims={false} />
      {arrows.map((r, i) => (
        <g key={i} className="rf-move">
          <line x1={p.x(r.a[0])} y1={p.y(r.a[1])} x2={p.x(r.b[0])} y2={p.y(r.b[1])} markerEnd="url(#rf-arrowhead)" />
          <text x={(p.x(r.a[0]) + p.x(r.b[0])) / 2} y={(p.y(r.a[1]) + p.y(r.b[1])) / 2 - 6}>{mm(r.v)}</text>
        </g>
      ))}
      <Dim p={p} a={[N.x0, N.y0 - 450]} b={[N.x1, N.y0 - 450]} label={mm(room.length)} />
      <Dim p={p} a={[N.x0 - 450, N.y0]} b={[N.x0 - 450, N.y1]} label={mm(room.width)} vertical />
    </svg>
  );
}

// ---------------------------------------------------------------- 3D

function IsoSet({ s, off, k, o, col, faint }: { s: RFSet; off: number; k: number; o: Pt; col: string; faint?: boolean }) {
  const L = s.set.L ?? s.body[2] - s.body[0], W = s.set.W ?? s.body[3] - s.body[1], H = s.set.H ?? 1000;
  const parts = setParts(L, W, H, s.set.pumps);
  const tr = (x: number, y: number, z: number) => { const [a, b] = iso(x + off, y, z); return [(a - o[0]) * k, (b - o[1]) * k] as Pt; };
  const face = (b: number[]) => {
    const f = isoBox(b[0] + off, b[1], b[2], b[3] + off, b[4], b[5]);
    const map = (pts: string) => pts.split(" ").map((q) => { const [a, c] = q.split(",").map(Number); return `${((a - o[0]) * k).toFixed(1)},${((c - o[1]) * k).toFixed(1)}`; }).join(" ");
    return { top: map(f.top), left: map(f.left), right: map(f.right) };
  };
  const base = face(parts.base), ctrl = face(parts.control);
  const rx = 1.2247, ry = 0.7071;
  const pumps = [...parts.pumps].sort((a, b) => (a.cx + a.cy) - (b.cx + b.cy));
  const man = parts.manifold;
  const m0 = tr(0, man.y, man.z), m1 = tr(L, man.y, man.z);
  const corner = (x: number, y: number, z: number) => tr(x, y, z);
  const dl = [corner(0, W, 0), corner(L, W, 0)], dw = [corner(L, W, 0), corner(L, 0, 0)], dh = [corner(0, W, 0), corner(0, W, H)];
  return (
    <g className={faint ? "rf-iso faint" : "rf-iso"} style={{ ["--c" as string]: col }}>
      <g className="rf-iso-grid">
        {Array.from({ length: Math.floor((L + 500) / 250) + 1 }, (_, i) => -250 + i * 250).map((x) => {
          const a = tr(x, -250, 0), b = tr(x, W + 250, 0);
          return <line key={`gx${x}`} x1={a[0]} y1={a[1]} x2={b[0]} y2={b[1]} />;
        })}
        {Array.from({ length: Math.floor((W + 500) / 250) + 1 }, (_, i) => -250 + i * 250).map((y) => {
          const a = tr(-250, y, 0), b = tr(L + 250, y, 0);
          return <line key={`gy${y}`} x1={a[0]} y1={a[1]} x2={b[0]} y2={b[1]} />;
        })}
      </g>
      <polygon points={base.left} className="f-left" /><polygon points={base.right} className="f-right" /><polygon points={base.top} className="f-top" />
      <polygon points={ctrl.left} className="f-left ctrl" /><polygon points={ctrl.right} className="f-right ctrl" /><polygon points={ctrl.top} className="f-top ctrl" />
      {pumps.map((q, i) => {
        const t = tr(q.cx, q.cy, q.z1), b = tr(q.cx, q.cy, q.z0), R = q.r * k;
        return (
          <g key={i} className="rf-pump">
            <path d={`M${t[0] - R * rx},${t[1]} L${b[0] - R * rx},${b[1]} A${R * rx},${R * ry} 0 0 0 ${b[0] + R * rx},${b[1]} L${t[0] + R * rx},${t[1]} Z`} />
            <ellipse cx={t[0]} cy={t[1]} rx={R * rx} ry={R * ry} className="cap" />
            <ellipse cx={t[0]} cy={t[1] - R * 0.25} rx={R * rx * 0.55} ry={R * ry * 0.55} className="motor" />
          </g>
        );
      })}
      <line x1={m0[0]} y1={m0[1]} x2={m1[0]} y2={m1[1]} className="rf-manifold" strokeWidth={Math.max(2.5, man.r * k * 1.2)} />
      {!faint && (
        <g className="rf-isodim">
          <IsoDim a={dl[0]} b={dl[1]} off={[10, 12]} label={mm(L)} />
          <IsoDim a={dw[0]} b={dw[1]} off={[14, 4]} label={mm(W)} />
          <IsoDim a={dh[0]} b={dh[1]} off={[-14, 0]} label={mm(H)} />
        </g>
      )}
    </g>
  );
}

function IsoDim({ a, b, off, label }: { a: Pt; b: Pt; off: Pt; label: string }) {
  const A: Pt = [a[0] + off[0], a[1] + off[1]], B: Pt = [b[0] + off[0], b[1] + off[1]];
  return (
    <g>
      <line x1={a[0]} y1={a[1]} x2={A[0]} y2={A[1]} className="ext" /><line x1={b[0]} y1={b[1]} x2={B[0]} y2={B[1]} className="ext" />
      <line x1={A[0]} y1={A[1]} x2={B[0]} y2={B[1]} />
      <circle cx={A[0]} cy={A[1]} r="1.8" /><circle cx={B[0]} cy={B[1]} r="1.8" />
      <text x={(A[0] + B[0]) / 2 + off[0] * 0.6} y={(A[1] + B[1]) / 2 + off[1] * 0.6 + 3}>{label}</text>
    </g>
  );
}

function Iso({ a, b }: { a: RFSet; b: RFSet | null }) {
  const size = (s: RFSet) => ({ L: s.set.L ?? s.body[2] - s.body[0], W: s.set.W ?? s.body[3] - s.body[1], H: s.set.H ?? 1000 });
  const A = size(a), B = b ? size(b) : null;
  const gap = 1500;
  const bb = isoBounds(B ? [A, B] : [A], gap);
  const width = 460, pad = 34;
  const k = (width - pad * 2) / (bb[2] - bb[0]);
  const height = (bb[3] - bb[1]) * k + pad * 2 + 30;
  const o: Pt = [bb[0] - pad / k, bb[1] - pad / k];
  const labelAt = (L: number, off: number) => { const [x] = iso(off + L / 2, 0, 0); return (x - o[0]) * k; };
  return (
    <svg viewBox={`0 0 ${width} ${height}`} className="rf-svg rf-iso-svg" role="img" aria-label={b ? `${a.label} and ${b.label} in 3D at the same scale` : `${a.label} in 3D`}>
      <IsoSet s={a} off={0} k={k} o={o} col={colour(a)} />
      {b && <IsoSet s={b} off={A.L + gap} k={k} o={o} col={colour(b)} />}
      <g className="rf-iso-labels">
        <text x={labelAt(A.L, 0)} y={height - 22}>{a.set.kg ? `${a.set.kg} kg` : ""}</text>
        {b && B && <text x={labelAt(B.L, A.L + gap)} y={height - 22}>{b.set.kg ? `${b.set.kg} kg` : ""}</text>}
        <text x={labelAt(A.L, 0)} y={height - 8} className="sub">{kw(a.set)} · {((A.L * A.W * A.H) / 1e9).toFixed(2)} m³</text>
        {b && B && <text x={labelAt(B.L, A.L + gap)} y={height - 8} className="sub">{kw(b.set)} · {((B.L * B.W * B.H) / 1e9).toFixed(2)} m³</text>}
      </g>
    </svg>
  );
}

// ---------------------------------------------------------------- drawing furniture: grid, chains, section mark, title block

// Grid axes, as on a general arrangement: lettered across, numbered up, on the room's wall lines
function Grid({ p, outline }: { p: Plan; outline: Pt[] }) {
  const e = extents(outline);
  const xs = [e.x0, e.x1], ys = [e.y0, e.y1];
  const top = p.y(e.y1 + 1000), left = p.x(e.x0 - 1000);
  return (
    <g className="rf-grid">
      {xs.map((x, i) => (
        <g key={`x${i}`}>
          <line x1={p.x(x)} x2={p.x(x)} y1={top + 9} y2={p.y(e.y0 - 300)} />
          <circle cx={p.x(x)} cy={top} r="8" /><text x={p.x(x)} y={top + 0.5}>{String.fromCharCode(65 + i)}</text>
        </g>
      ))}
      {ys.map((y, i) => (
        <g key={`y${i}`}>
          <line y1={p.y(y)} y2={p.y(y)} x1={left + 9} x2={p.x(e.x1 + 300)} />
          <circle cx={left} cy={p.y(y)} r="8" /><text x={left} y={p.y(y) + 0.5}>{i + 1}</text>
        </g>
      ))}
    </g>
  );
}

// Dimension chains outside the walls: wall to the set's service space, the service space, to the other wall
function Chains({ p, outline, env }: { p: Plan; outline: Pt[]; env: Box }) {
  const e = extents(outline);
  const yh = e.y0 - WALL - 380, xv = e.x1 + WALL + 380;
  return (
    <g>
      {chain(e.x0, e.x1, env[0], env[2]).map((c, i) => <Dim key={`h${i}`} p={p} a={[c.from, yh]} b={[c.to, yh]} label={mm(c.to - c.from)} />)}
      <Dim p={p} a={[e.x0, yh - 330]} b={[e.x1, yh - 330]} label={mm(e.x1 - e.x0)} />
      {chain(e.y0, e.y1, env[1], env[3]).map((c, i) => <Dim key={`v${i}`} p={p} a={[xv, c.from]} b={[xv, c.to]} label={mm(c.to - c.from)} vertical />)}
      <Dim p={p} a={[xv + 330, e.y0]} b={[xv + 330, e.y1]} label={mm(e.y1 - e.y0)} vertical />
    </g>
  );
}

// Where Section A-A cuts the plan: a dash-dot line across the room with its arrows and letters
function SectionMark({ p, outline, y }: { p: Plan; outline: Pt[]; y: number }) {
  const e = extents(outline);
  const x0 = p.x(e.x0 - WALL - 150), x1 = p.x(e.x1 + WALL + 150), Y = p.y(y);
  return (
    <g className="rf-cut">
      <line x1={x0} x2={x1} y1={Y} y2={Y} />
      {[x0, x1].map((x, i) => (
        <g key={i} transform={`translate(${x} ${Y})`}>
          <path d="M0 0 v-9 l-5 6 z" transform={i ? "scale(-1 1)" : undefined} />
          <text y="12">A</text>
        </g>
      ))}
    </g>
  );
}

function TitleBlock({ no, name, room, date }: { no: string; name: string; room?: string; date: string }) {
  return (
    <dl className="rf-title">
      <div><dt>Drawing</dt><dd>{no}</dd></div>
      <div className="wide"><dt>Title</dt><dd>{name}</dd></div>
      <div><dt>Room</dt><dd>{room ?? "–"}</dd></div>
      <div><dt>Source</dt><dd>Revit · {date || "–"}</dd></div>
    </dl>
  );
}

// ---------------------------------------------------------------- section A-A

// Section through the set along its length, looking to its back: floor and ceiling slabs, the walls cut, the door in
// a wall it cuts, the fixed equipment in elevation behind, both sets (the one in the model as a dashed outline) with
// the service space above the motors and the clearance to the ceiling
function Section({ rf }: { rf: RF }) {
  const e = extents(rf.room.outline);
  const H = rf.room.height ?? 2800;
  const pad = 900;
  const x0 = e.x0 - WALL - pad, x1 = e.x1 + WALL + pad, z0 = -WALL - 500, z1 = H + WALL + 450;
  const width = 940, k = width / (x1 - x0), height = (z1 - z0) * k;
  const X = (x: number) => (x - x0) * k, Z = (z: number) => (z1 - z) * k;
  const R = (a: number, b: number, c: number, d: number) => ({ x: X(Math.min(a, c)), y: Z(Math.max(b, d)), width: Math.abs(c - a) * k, height: Math.abs(d - b) * k });
  const sug = rf.suggested ?? rf.current, cur = rf.current;
  const top = (s: RFSet) => s.zones.find(([w]) => w === "above the motors")?.[1];
  const doorAt = rf.room.doors.map((d) => d.swing && doorDrawing(d.swing, rf.room.outline)).find((d) => d && (d.side === "east" || d.side === "west"));
  const elev = (s: RFSet, cls: string) => {
    const b = s.body, hgt = b[5] - b[4], n = Math.max(1, Math.min(8, s.set.pumps ?? 2)), L = b[2] - b[0];
    const base = Math.min(140, hgt * 0.12);
    return (
      <g className={cls} style={{ ["--c" as string]: colour(s) }}>
        <rect {...R(b[0], b[4], b[2], b[4] + base)} className="frame" />
        {Array.from({ length: n }, (_, i) => {
          const cx = b[0] + (L * (i + 0.5)) / n, r = Math.min(L / n / 2.6, (b[3] - b[1]) / 3.2);
          return (
            <g key={i}>
              <rect {...R(cx - r, b[4] + base, cx + r, b[4] + hgt * 0.62)} className="pump" />
              <rect {...R(cx - r * 0.7, b[4] + hgt * 0.62, cx + r * 0.7, b[4] + hgt * 0.86)} className="motor" />
            </g>
          );
        })}
        <rect {...R(b[0] + 40, b[4] + hgt * 0.3, b[2] - 40, b[4] + hgt * 0.38)} className="manifold" />
        <rect {...R(b[2] - Math.min(220, L * 0.16), b[4] + base, b[2] - 20, b[5])} className="panel" />
      </g>
    );
  };
  const t = top(sug);
  const sb = sug.body, sh = sb[5] - sb[4], sL = sb[2] - sb[0];
  const secNotes: Note[] = [
    { n: 1, at: [X(sb[0] + sL * 0.25), Z(sb[4] + sh * 0.74)], off: [-60, -40], text: `Motors, ${kw(sug.set)}` },
    { n: 2, at: [X(sb[0] + sL * 0.5), Z(sb[4] + sh * 0.34)], off: [70, -30], text: "Manifold (schematic)" },
    { n: 3, at: [X(sb[2] - 60), Z(sb[4] + sh * 0.8)], off: [60, -40], text: "Control panel" },
    { n: 4, at: [X(sb[0] + sL * 0.2), Z(sb[4] + 40)], off: [-90, -6], text: "Base frame" },
    ...(t ? [{ n: 5, at: [X(t[0] + 80), Z((t[4] + t[5]) / 2)] as Pt, off: [-70, -10] as Pt, text: `Service space above the motors, ${mm(t[5] - t[4])} mm` }] : []),
    { n: t ? 6 : 5, at: [X(sb[0] - 300), Z((sb[5] + H) / 2)], off: [-60, 0], text: `Clear to the soffit: ${mm(H - sb[5])} mm` },
    ...(rf.suggested && cur !== sug ? [{ n: t ? 7 : 6, at: [X(cur.body[2]), Z(cur.body[5] - 60)] as Pt, off: [60, -26] as Pt, text: `${short(cur.label)} as in the model, ${mm(cur.body[5] - cur.body[4])} mm high`, warn: true }] : []),
  ];
  return (
    <>
    <svg viewBox={`0 0 ${width} ${height}`} className="rf-svg" role="img" aria-label="Section A-A through the pump set">
      <defs>
        <pattern id="rf-sec-hatch" width="5" height="5" patternUnits="userSpaceOnUse" patternTransform="rotate(45)"><line x1="0" y1="0" x2="0" y2="5" stroke="#9aa5a0" strokeWidth="1" /></pattern>
        <pattern id="rf-earth" width="8" height="8" patternUnits="userSpaceOnUse" patternTransform="rotate(45)"><line x1="0" y1="0" x2="0" y2="8" stroke="#1f2a25" strokeWidth="0.7" /></pattern>
      </defs>
      <rect {...R(e.x0 - WALL, -WALL, e.x1 + WALL, 0)} className="rf-slab" />
      <rect {...R(e.x0 - WALL, -WALL - 260, e.x1 + WALL, -WALL)} fill="url(#rf-earth)" />
      <rect {...R(e.x0 - WALL, H, e.x1 + WALL, H + WALL)} className="rf-slab" />
      <rect {...R(e.x0 - WALL, 0, e.x0, H)} className="rf-slab" />
      <rect {...R(e.x1, 0, e.x1 + WALL, H)} className="rf-slab" />
      {doorAt && (() => {
        const h = rf.room.doors[0]?.swing?.[5] ?? 2100;
        const wx = doorAt.side === "east" ? e.x1 : e.x0 - WALL;
        return <rect {...R(wx, 0, wx + WALL, h)} className="rf-sec-door"><title>door, {mm(h)} high</title></rect>;
      })()}
      {rf.room.things.filter((th) => th.box.length >= 6).map((th, i) => (
        <rect key={i} {...R(th.box[0], th.box[4], th.box[2], th.box[5])} fill="url(#rf-sec-hatch)" className="rf-sec-thing"><title>{clean(th.name)}</title></rect>
      ))}
      {t && <rect {...R(t[0], t[4], t[2], t[5])} className="rf-zone" />}
      {elev(sug, "rf-elev")}
      {rf.suggested && cur !== sug && <rect {...R(cur.body[0], cur.body[4], cur.body[2], cur.body[5])} className="rf-ghost" />}
      <line x1={X(e.x0)} x2={X(e.x1)} y1={Z(0)} y2={Z(0)} className="rf-ffl" />
      <g className="rf-level">
        {[[0, "FFL ±0.00"], [H, `soffit +${(H / 1000).toFixed(2)}`], [sug.body[5], `set +${(sug.body[5] / 1000).toFixed(2)}`]].map(([z, label], i) => (
          <g key={i} transform={`translate(${X(e.x1 + WALL + 120)} ${Z(z as number)})`}>
            <path d="M0 0 l7 -7 h-14 z" /><line x1="0" x2="60" y1="0" y2="0" /><text x="10" y="-4">{label as string}</text>
          </g>
        ))}
      </g>
      <SecDim X={X} Z={Z} x={sug.body[0] - 300} a={sug.body[4]} b={sug.body[5]} label={mm(sug.body[5] - sug.body[4])} />
      <SecDim X={X} Z={Z} x={sug.body[0] - 300} a={sug.body[5]} b={H} label={mm(H - sug.body[5])} accent />
      <SecDim X={X} Z={Z} x={e.x0 + 250} a={0} b={H} label={mm(H)} />
      <g className="rf-dim">
        <line x1={X(sug.body[0])} x2={X(sug.body[2])} y1={Z(-WALL - 380)} y2={Z(-WALL - 380)} />
        <text x={(X(sug.body[0]) + X(sug.body[2])) / 2} y={Z(-WALL - 380) - 3}>{mm(sug.body[2] - sug.body[0])}</text>
      </g>
      {secNotes.map((n) => <Keynote key={n.n} n={n.n} at={n.at} off={n.off} warn={n.warn} />)}
    </svg>
    <Keys notes={secNotes} />
    </>
  );
}

function SecDim({ X, Z, x, a, b, label, accent }: { X: (v: number) => number; Z: (v: number) => number; x: number; a: number; b: number; label: string; accent?: boolean }) {
  const xx = X(x), y1 = Z(a), y2 = Z(b), t = 4;
  return (
    <g className={accent ? "rf-dim accent" : "rf-dim"}>
      <line x1={xx} x2={xx} y1={y1} y2={y2} />
      <line x1={xx - t} y1={y1 + t} x2={xx + t} y2={y1 - t} /><line x1={xx - t} y1={y2 + t} x2={xx + t} y2={y2 - t} />
      <text x={xx - 5} y={(y1 + y2) / 2} transform={`rotate(-90 ${xx - 5} ${(y1 + y2) / 2})`}>{label}</text>
    </g>
  );
}

// ---------------------------------------------------------------- area schedule

function Schedule({ rf }: { rf: RF }) {
  const s = schedule(rf);
  const rows: [string, (r: NonNullable<typeof s.current>) => string][] = [
    ["Set footprint", (r) => `${r.foot.toFixed(2)} m²`],
    ["Service space", (r) => `${r.service.toFixed(2)} m²`],
    ["Set volume", (r) => `${r.volume.toFixed(2)} m³`],
    ["Free floor", (r) => `${r.free.toFixed(2)} m²`],
    ["Floor left free", (r) => `${Math.round(r.share * 100)} %`],
  ];
  return (
    <article className="rf-card rf-schedule">
      <div className="rf-card-head"><span className="rf-tag">Area schedule</span><b>room {rf.room.name}: {s.room.toFixed(2)} m², fixed equipment {s.fixed.toFixed(2)} m²</b></div>
      <table>
        <thead><tr><th /><th>{rf.previewing ? "Previewed" : "In the model"}</th>{s.suggested && <th>Right fit</th>}{s.suggested && <th>Δ</th>}</tr></thead>
        <tbody>
          {rows.map(([name, f]) => {
            const a = s.current ? f(s.current) : "–", b = s.suggested ? f(s.suggested) : null;
            const delta = s.current && s.suggested ? diff(name, s.current, s.suggested) : null;
            return <tr key={name}><th>{name}</th><td>{a}</td>{b && <td>{b}</td>}{delta !== null && <td className={delta.good ? "good" : "bad"}>{delta.text}</td>}</tr>;
          })}
        </tbody>
      </table>
    </article>
  );
}

function diff(name: string, a: NonNullable<ReturnType<typeof schedule>["current"]>, b: NonNullable<ReturnType<typeof schedule>["current"]>) {
  const pick: Record<string, [number, number, string, boolean]> = {
    "Set footprint": [a.foot, b.foot, " m²", false], "Service space": [a.service, b.service, " m²", false],
    "Set volume": [a.volume, b.volume, " m³", false], "Free floor": [a.free, b.free, " m²", true],
    "Floor left free": [a.share * 100, b.share * 100, " pts", true],
  };
  const [x, y, unit, up] = pick[name];
  const d = y - x;
  return { text: `${d >= 0 ? "+" : "−"}${Math.abs(d).toFixed(unit === " pts" ? 0 : 2)}${unit}`, good: up ? d >= 0 : d <= 0 };
}

// ---------------------------------------------------------------- annotations: numbered keynotes with leaders

interface Note { n: number; at: Pt; off: Pt; text: string; warn?: boolean }

// A keynote: a numbered bubble with a leader to the point it describes, as on a construction drawing
function Keynote({ n, at, off, warn }: { n: number; at: Pt; off: Pt; warn?: boolean }) {
  const bx = at[0] + off[0], by = at[1] + off[1];
  const elbow: Pt = [at[0] + off[0] * 0.55, by];
  return (
    <g className={warn ? "rf-key warn" : "rf-key"}>
      <polyline points={`${at[0]},${at[1]} ${elbow[0]},${elbow[1]} ${bx},${by}`} />
      <circle cx={at[0]} cy={at[1]} r="1.8" className="dot" />
      <circle cx={bx} cy={by} r="7.5" /><text x={bx} y={by + 0.5}>{n}</text>
    </g>
  );
}

function Keys({ notes }: { notes: Note[] }) {
  return (
    <ol className="rf-keys">
      {notes.map((n) => <li key={n.n} className={n.warn ? "warn" : undefined}><span>{n.n}</span>{n.text}</li>)}
    </ol>
  );
}

const depth = (z: Box, axis: "x" | "y") => Math.round(axis === "x" ? z[2] - z[0] : z[3] - z[1]);

// What the plan's keynotes point at: the set, its front and side service space, each problem, the door, and on the
// right fit the floor it gives back
function planNotes(s: RFSet, rf: RF, ghost?: RFSet): Note[] {
  const b = s.body, out: Note[] = [];
  const add = (at: Pt, off: Pt, text: string, warn?: boolean) => out.push({ n: out.length + 1, at, off, text, warn });
  add([b[0] + (b[2] - b[0]) * 0.15, b[1] + (b[3] - b[1]) * 0.15], [-46, 26], `${short(s.label)}: ${mm(s.set.L)} × ${mm(s.set.W)} × ${mm(s.set.H)} mm, ${s.set.pumps ?? "?"} pumps`);
  const front = s.zones.find(([w]) => w === "front")?.[1], side = s.zones.find(([w]) => w === "right side")?.[1];
  if (front) add([front[0] + (front[2] - front[0]) * 0.2, (front[1] + front[3]) / 2], [-44, -18], `Service space in front, ${mm(depth(front, "y"))} mm deep`);
  if (side) add([(side[0] + side[2]) / 2, side[1] + 80], [34, 30], `Service space at the sides, ${mm(depth(side, "x"))} mm`);
  for (const q of s.problems.filter((q) => q.boxes.length && ["S1", "S2", "S3"].includes(q.check)).slice(0, 2)) {
    const c = q.boxes[0];
    add([(c[0] + c[2]) / 2, (c[1] + c[3]) / 2], [38, -22], `${q.check}: ${clean(q.reason)}`, true);
  }
  const d = rf.room.doors.find((x) => x.swing);
  if (d?.swing) add([(d.swing[0] + d.swing[2]) / 2, (d.swing[1] + d.swing[3]) / 2], [-30, 34], `${d.name ?? "Door"}, ${mm(d.width)} mm wide: the way in and out (S4)`);
  if (ghost) {
    const g = ghost.envelope;
    add([(g[0] + g[2]) / 2 + (g[2] - g[0]) * 0.3, (s.envelope[3] + g[3]) / 2], [44, -20], `Floor given back: ${Math.max(0, ghost.envelope_m2 - s.envelope_m2).toFixed(2)} m², and the set in the model (dashed)`);
  }
  return out;
}
