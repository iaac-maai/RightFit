// The right fit on the Fit check page (spec/features/right_fit.md §5): the set in the model and the one RightFit
// suggests, drawn as plans at one scale, the room it could become, and the two sets in 3D. The numbers come from the
// check that ran in Revit; this page only draws them.
import { useEffect, useState } from "react";
import { api } from "../api";
import {
  doorDrawing, iso, isoBounds, isoBox, kw, m2, mm, planBounds, pumpsInPlan, setParts, short, toPlan,
  type Box, type Pt, type RFRoom, type RFSet, type RightFit as RF,
} from "../rightfit";

const COL: Record<string, string> = { FAIL: "#c2402f", flag: "#c98a12", "would pass": "#2f7d4f", pass: "#2f7d4f", unclear: "#7a857f" };
const WALL = 200; // mm drawn around the room as its walls
// A set's colour on the drawings: red when it doesn't fit the room, amber when it fits but one pump may not carry the
// duty, green when it does both (its own verdict also counts papers like the drinking-water approval)
const colour = (s: RFSet) => (!s.fits ? COL.FAIL : !s.served ? COL.flag : COL.pass);

export function RightFitPanel({ projectId, runId, onPreview }: { projectId: string; runId: string; onPreview?: (setId: string, label: string) => void }) {
  const [rf, setRf] = useState<RF | null>(null);
  const [at, setAt] = useState("");
  useEffect(() => {
    api<{ rightfit?: RF; ran_at?: string }>(`/api/projects/${projectId}/fitcheck/runs/${runId}`)
      .then((r) => { setRf(r.rightfit ?? null); setAt(r.ran_at ?? ""); }, () => setRf(null));
  }, [projectId, runId]);
  if (!rf) return null;
  return <RightFitView rf={rf} at={at} onPreview={onPreview} />;
}

export function RightFitView({ rf, at, onPreview }: { rf: RF; at?: string; onPreview?: (setId: string, label: string) => void }) {
  const bounds = planBounds(rf);
  const cur = rf.current, sug = rf.suggested;
  const room = rf.effect.smallest_room;
  return (
    <section className="rf" aria-label="The right fit">
      <header className="rf-head">
        <div>
          <span className="rf-eyebrow">Right fit · room {rf.room.name ?? ""}</span>
          <h2>{sug ? (rf.current_ok ? "A smaller set also fits" : "RightFit suggests a set that fits") : "No candidate fits this room"}</h2>
        </div>
        <ul className="rf-legend" aria-label="Legend">
          <li><i className="lg-set" />pump set</li>
          <li><i className="lg-zone" />service space</li>
          <li><i className="lg-clash" />clash</li>
          <li><i className="lg-thing" />fixed equipment</li>
          <li><i className="lg-free" />floor given back</li>
        </ul>
      </header>

      <div className="rf-duo">
        <PlanCard title="In the model" s={cur} rf={rf} bounds={bounds} mark={cur.fits && cur.served ? "ok" : "no"} />
        <div className="rf-arrow" aria-hidden="true">
          <svg viewBox="0 0 60 24"><path d="M2 12h50M44 4l10 8-10 8" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" /></svg>
          {rf.effect.given_back_m2 != null && <b>{rf.effect.given_back_m2 >= 0 ? "−" : "+"}{Math.abs(rf.effect.given_back_m2).toFixed(2)} m²</b>}
        </div>
        {sug ? <PlanCard title="RightFit suggests" s={sug} rf={rf} bounds={bounds} mark="ok" ghost={cur} />
          : <div className="rf-card rf-none"><p>No candidate both carries the duty with one pump and fits this room with its service space.</p></div>}
      </div>

      {sug && (
        <div className="rf-row">
          <article className="rf-card">
            <div className="rf-card-head"><span className="rf-tag">The room</span><b>{room && room.saved_m2 > 0 ? `${room.area_m2.toFixed(1)} m² instead of ${room.was_m2.toFixed(1)}` : "No wall can move"}</b></div>
            {room ? <RoomPlan rf={rf} room={room} s={sug} /> : <p className="meta">The room is not a rectangle: the smallest room is not drawn.</p>}
            {room && room.saved_m2 > 0 && <p className="rf-big"><span>−{room.saved_m2.toFixed(2)}</span> m² of room</p>}
          </article>
          <article className="rf-card">
            <div className="rf-card-head"><span className="rf-tag">3D, same scale</span><b>{short(cur.label)} → {short(sug.label)}</b></div>
            <Iso a={cur} b={sug} />
          </article>
        </div>
      )}

      <div className="rf-others">
        <span className="rf-tag">Other candidates</span>
        <ul>
          {rf.others.map((o, i) => (
            <li key={i} title={o.why}>
              <i style={{ background: o.served && o.fits ? COL.pass : !o.served && o.why.startsWith("not known") ? COL.unclear : !o.served ? COL.FAIL : COL.flag }} />
              {short(o.label)}
              <span className="rf-why">{whyShort(o)}</span>
            </li>
          ))}
        </ul>
      </div>
      <footer className="rf-foot">
        {sug && onPreview && sug.set.id && (
          <button type="button" className="btn small" onClick={() => onPreview(sug.set.id!, sug.label)}>Preview {short(sug.label)} in Revit</button>
        )}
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
  o.served && o.fits ? "fits, larger" : !o.served ? (o.why.startsWith("not known") ? "standby unknown" : "no standby") : "doesn't fit";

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
  const end = d.opening[1];
  const sweep = d.side === "east" || d.side === "north" ? 0 : 1;
  return (
    <g className="rf-door">
      <rect {...gap} className="rf-door-gap" />
      <line x1={p.x(d.hinge[0])} y1={p.y(d.hinge[1])} x2={p.x(d.leaf[0])} y2={p.y(d.leaf[1])} />
      <path d={`M${p.x(d.leaf[0])},${p.y(d.leaf[1])} A${d.r * p.k},${d.r * p.k} 0 0 ${sweep} ${p.x(end[0])},${p.y(end[1])}`} className="rf-arc" />
    </g>
  );
}

function Things({ p, room, id }: { p: Plan; room: RFRoom; id: string }) {
  return (
    <g className="rf-things">
      {room.things.map((t, i) => {
        const r = p.rect(t.box);
        const name = (t.name ?? "").replace(/\s*\(.*\)$/, "").replace(/\s+\d.*$/, "");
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

function PlanCard({ title, s, rf, bounds, mark, ghost }: { title: string; s: RFSet; rf: RF; bounds: Box; mark: "ok" | "no"; ghost?: RFSet }) {
  const p = toPlan(bounds, 460);
  const id = `rf-${title.replace(/\W/g, "")}`;
  return (
    <article className="rf-card rf-plan">
      <div className="rf-card-head">
        <span className={`rf-mark ${mark}`} aria-label={mark === "ok" ? "fits" : "does not fit"}>{mark === "ok" ? "✓" : "✕"}</span>
        <span className="rf-tag">{title}</span>
        <b title={s.label}>{short(s.label)}</b>
      </div>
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
        <North x={p.width - 18} y={22} />
        <ScaleBar p={p} x={12} y={p.height - 10} />
      </svg>
      <ul className="rf-stats">
        <li><Glyph d="M3 3h14v14H3z M3 9h14" /><b>{m2(s.envelope_m2)}</b><span>with service</span></li>
        <li><Glyph d="M6 4h8l2 12H4z M8 4a2 2 0 1 1 4 0" /><b>{s.set.kg ? `${s.set.kg} kg` : "–"}</b><span>weight</span></li>
        <li><Glyph d="M11 2 4 11h5l-1 7 7-9h-5z" /><b>{kw(s.set)}</b><span>motors</span></li>
      </ul>
    </article>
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

function Iso({ a, b }: { a: RFSet; b: RFSet }) {
  const size = (s: RFSet) => ({ L: s.set.L ?? s.body[2] - s.body[0], W: s.set.W ?? s.body[3] - s.body[1], H: s.set.H ?? 1000 });
  const A = size(a), B = size(b);
  const gap = 1500;
  const bb = isoBounds([A, B], gap);
  const width = 460, pad = 34;
  const k = (width - pad * 2) / (bb[2] - bb[0]);
  const height = (bb[3] - bb[1]) * k + pad * 2 + 30;
  const o: Pt = [bb[0] - pad / k, bb[1] - pad / k];
  const labelAt = (L: number, off: number) => { const [x] = iso(off + L / 2, 0, 0); return (x - o[0]) * k; };
  return (
    <svg viewBox={`0 0 ${width} ${height}`} className="rf-svg rf-iso-svg" role="img" aria-label={`${a.label} and ${b.label} in 3D at the same scale`}>
      <IsoSet s={a} off={0} k={k} o={o} col={colour(a)} />
      <IsoSet s={b} off={A.L + gap} k={k} o={o} col={colour(b)} />
      <g className="rf-iso-labels">
        <text x={labelAt(A.L, 0)} y={height - 22}>{a.set.kg ? `${a.set.kg} kg` : ""}</text>
        <text x={labelAt(B.L, A.L + gap)} y={height - 22}>{b.set.kg ? `${b.set.kg} kg` : ""}</text>
        <text x={labelAt(A.L, 0)} y={height - 8} className="sub">{kw(a.set)}</text>
        <text x={labelAt(B.L, A.L + gap)} y={height - 8} className="sub">{kw(b.set)}</text>
      </g>
    </svg>
  );
}
