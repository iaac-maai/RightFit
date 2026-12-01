// More views of the right fit (spec/features/right_fit.md §5): the room as a clash model in 3D, the options board,
// a before/after slider on the plan, and the floor split into what takes it. Drawn from the same check Revit sends.
import { useRef, useState, type PointerEvent, type ReactElement } from "react";
import { extents, floorZones, iso, short, toPlan, type Box, type Pt, type RFSet, type RightFit as RF } from "../rightfit";

const GREEN = "#2f7d4f", RED = "#c2402f", AMBER = "#c98a12", GREY = "#7a857f";
const colourOf = (fits: boolean, served: boolean) => (!fits ? RED : !served ? AMBER : GREEN);

// ---------------------------------------------------------------- 3: the room as a clash model

interface Solid { box: Box; kind: "wall" | "cut" | "thing" | "set" | "zone" | "clash" | "door"; label?: string }

// The faces of a box the viewer sees, as SVG points, already scaled
function faces(b: Box, k: number, o: Pt) {
  const [x0, y0, x1, y1, z0, z1] = b;
  const P = (x: number, y: number, z: number) => { const [a, c] = iso(x, y, z); return `${((a - o[0]) * k).toFixed(1)},${((c - o[1]) * k).toFixed(1)}`; };
  return {
    top: [P(x0, y0, z1), P(x1, y0, z1), P(x1, y1, z1), P(x0, y1, z1)].join(" "),
    east: [P(x1, y0, z0), P(x1, y1, z0), P(x1, y1, z1), P(x1, y0, z1)].join(" "),
    north: [P(x0, y1, z0), P(x1, y1, z0), P(x1, y1, z1), P(x0, y1, z1)].join(" "),
  };
}

export function ClashModel({ rf, s }: { rf: RF; s: RFSet }) {
  const e = extents(rf.room.outline);
  const H = rf.room.height ?? 2800, T = 200, CUT = 1100, LOW = 250; // walls cut at 1.1 m at the back, 0.25 m at the front
  const doorBox = rf.room.doors.map((d) => d.swing).find(Boolean);
  const eastWall = (): Solid[] => {
    if (!doorBox) return [{ box: [e.x1, e.y0 - T, e.x1 + T, e.y1 + T, 0, LOW], kind: "cut" }];
    return [
      { box: [e.x1, e.y0 - T, e.x1 + T, doorBox[1], 0, LOW], kind: "cut" },
      { box: [e.x1, doorBox[3], e.x1 + T, e.y1 + T, 0, LOW], kind: "cut" },
    ];
  };
  const doorOnEast = doorBox && Math.abs(doorBox[2] - e.x1) < 400;
  const solids: Solid[] = [
    { box: [e.x0 - T, e.y0 - T, e.x0, e.y1 + T, 0, CUT], kind: "wall" },
    { box: [e.x0, e.y0 - T, e.x1 + T, e.y0, 0, CUT], kind: "wall" },
    ...(doorOnEast ? eastWall() : [{ box: [e.x1, e.y0 - T, e.x1 + T, e.y1 + T, 0, LOW] as Box, kind: "cut" as const }]),
    { box: [e.x0 - T, e.y1, e.x1, e.y1 + T, 0, LOW], kind: "cut" },
    ...rf.room.things.filter((t) => t.box.length >= 6).map((t) => ({ box: t.box, kind: "thing" as const, label: t.name })),
    { box: s.body, kind: "set" },
    ...s.zones.map(([w, z]) => ({ box: z, kind: "zone" as const, label: w })),
    ...s.problems.flatMap((q) => q.boxes.filter((b) => b.length >= 6).map((b) => ({ box: b, kind: "clash" as const, label: q.reason }))),
  ];
  if (doorBox) solids.push({ box: [doorBox[0], doorBox[1], doorBox[2], doorBox[3], 0, 30], kind: "door" });
  // the far ones first: by the corner nearest the viewer
  solids.sort((a, b) => (a.box[2] + a.box[3] + a.box[4] * 0.01) - (b.box[2] + b.box[3] + b.box[4] * 0.01));
  const pts: Pt[] = [];
  for (const x of [e.x0 - T, e.x1 + T]) for (const y of [e.y0 - T, e.y1 + T]) for (const z of [0, H * 0.5]) pts.push(iso(x, y, z));
  const xs = pts.map((p) => p[0]), ys = pts.map((p) => p[1]);
  const width = 940, pad = 30;
  const k = (width - pad * 2) / (Math.max(...xs) - Math.min(...xs));
  const o: Pt = [Math.min(...xs) - pad / k, Math.min(...ys) - pad / k];
  const height = (Math.max(...ys) - Math.min(...ys)) * k + pad * 2;
  const clashes = s.problems.filter((q) => q.boxes.some((b) => b.length >= 6));
  return (
    <svg viewBox={`0 0 ${width} ${height}`} className="rf-svg rf-clash" role="img" aria-label="The room as a clash model in 3D">
      <defs>
        <pattern id="rf-floor-grid" width={500 * k} height={500 * k} patternUnits="userSpaceOnUse"><path d={`M ${500 * k} 0 L 0 0 0 ${500 * k}`} fill="none" stroke="#dfe6e2" strokeWidth="0.6" /></pattern>
      </defs>
      <polygon points={faces([e.x0, e.y0, e.x1, e.y1, 0, 0], k, o).top} className="cm-floor" />
      {solids.map((sd, i) => {
        const f = faces(sd.box, k, o);
        return (
          <g key={i} className={`cm-${sd.kind}`}>
            <polygon points={f.east} className="e" /><polygon points={f.north} className="n" /><polygon points={f.top} className="t" />
            {sd.label && <title>{sd.label}</title>}
          </g>
        );
      })}
      {clashes.map((q, i) => {
        const b = q.boxes.find((x) => x.length >= 6)!;
        const [ax, ay] = iso((b[0] + b[2]) / 2, (b[1] + b[3]) / 2, b[5]);
        const X = (ax - o[0]) * k, Y = (ay - o[1]) * k;
        return (
          <g key={i} className="cm-flag">
            <line x1={X} y1={Y} x2={X + 40} y2={Y - 46} /><circle cx={X} cy={Y} r="3" />
            <rect x={X + 40} y={Y - 62} width="200" height="22" rx="2" /><text x={X + 48} y={Y - 47}>{q.check}: clash, {clean(q.reason).replace(/^.* by /, "")}</text>
          </g>
        );
      })}
    </svg>
  );
}

const clean = (t = "") => t.replace(/\bRFT\s+/g, "").replace(/\s*\([A-Za-z ]+\)/g, "");

// ---------------------------------------------------------------- 5: the options board

export function OptionsBoard({ rf }: { rf: RF }) {
  const e = extents(rf.room.outline);
  const bounds: Box = [e.x0 - 250, e.y0 - 250, e.x1 + 250, e.y1 + 250];
  const cards = [
    { label: rf.current.label, fits: rf.current.fits, served: rf.current.served, body: rf.current.body, zones: rf.current.zones.filter(([w]) => w !== "above the motors"), clashes: rf.current.problems.flatMap((q) => q.boxes), why: "in the model", tag: "model" },
    ...(rf.suggested ? [{ label: rf.suggested.label, fits: true, served: true, body: rf.suggested.body, zones: rf.suggested.zones.filter(([w]) => w !== "above the motors"), clashes: [] as Box[], why: "the right fit", tag: "fit" }] : []),
    ...rf.others.filter((x) => x.body).map((x) => ({ label: x.label, fits: x.fits, served: x.served, body: x.body!, zones: x.zones ?? [], clashes: x.clashes ?? [], why: x.why, tag: "" })),
  ];
  return (
    <div className="rf-board">
      {cards.map((c, i) => {
        const p = toPlan(bounds, 180);
        const col = colourOf(c.fits, c.served);
        return (
          <figure key={i} className={`rf-opt ${c.tag}`} title={clean(c.why)}>
            <svg viewBox={`0 0 ${p.width} ${p.height}`} aria-hidden="true">
              <rect {...p.rect([e.x0, e.y0, e.x1, e.y1])} className="o-room" />
              {rf.room.things.map((t, j) => <rect key={j} {...p.rect(t.box)} className="o-thing" />)}
              {c.zones.map(([, z], j) => <rect key={j} {...p.rect(z)} className="o-zone" />)}
              <rect {...p.rect(c.body)} fill={col} fillOpacity="0.85" />
              {c.clashes.map((b, j) => <rect key={j} {...p.rect(b)} className="o-clash" />)}
            </svg>
            <figcaption>
              <span className="o-no">{String(i + 1).padStart(2, "0")}</span>
              <b>{short(c.label)}</b>
              <span className="o-why" style={{ color: col }}>{c.tag === "model" ? (c.fits && c.served ? "in the model · fits" : "in the model") : c.tag === "fit" ? "right fit" : !c.served ? (c.why.startsWith("not known") ? "building need unknown" : "✕ building not served") : !c.fits ? "doesn't fit" : "fits, larger"}</span>
            </figcaption>
          </figure>
        );
      })}
    </div>
  );
}

// ---------------------------------------------------------------- 7: before / after on the plan

export function BeforeAfter({ rf, before, after, draw }: { rf: RF; before: RFSet; after: RFSet; draw: (s: RFSet, ghost?: RFSet) => ReactElement }) {
  const [at, setAt] = useState(50);
  const box = useRef<HTMLDivElement>(null);
  const move = (ev: PointerEvent) => {
    if (!box.current || (ev.buttons !== 1 && ev.type !== "pointerdown")) return;
    const r = box.current.getBoundingClientRect();
    setAt(Math.max(0, Math.min(100, ((ev.clientX - r.left) / r.width) * 100)));
  };
  void rf;
  return (
    <div className="rf-ba" ref={box} onPointerDown={(e) => { (e.target as Element).setPointerCapture?.(e.pointerId); move(e); }} onPointerMove={move}>
      <div className="ba-layer">{draw(before)}</div>
      <div className="ba-layer top" style={{ clipPath: `inset(0 0 0 ${at}%)` }}>{draw(after, before)}</div>
      <div className="ba-handle" style={{ left: `${at}%` }} aria-hidden="true"><span>◀ ▶</span></div>
      <span className="ba-tag l">{short(before.label)}</span>
      <span className="ba-tag r">{short(after.label)}</span>
      <input type="range" min="0" max="100" value={at} onChange={(e) => setAt(Number(e.target.value))} aria-label="Compare the set in the model and the right fit" className="ba-range" />
    </div>
  );
}

// ---------------------------------------------------------------- 8: the floor split

const ZONE: Record<string, { name: string; col: string }> = {
  fixed: { name: "fixed equipment", col: "#9aa5a0" },
  set: { name: "pump set", col: GREEN },
  service: { name: "service space", col: "#5fb3b0" },
  door: { name: "door swing", col: "#e0b84c" },
  free: { name: "free floor", col: "#dcefe2" },
};

export function FloorSplit({ rf, s, title }: { rf: RF; s: RFSet; title: string }) {
  const parts = floorZones(rf, s);
  const e = extents(rf.room.outline);
  const p = toPlan([e.x0 - 150, e.y0 - 150, e.x1 + 150, e.y1 + 150], 300);
  return (
    <figure className="rf-split">
      <figcaption><span className="rf-tag">{title}</span><b>{short(s.label)}</b></figcaption>
      <div className="split-row">
        <svg viewBox={`0 0 ${p.width} ${p.height}`} className="split-plan" aria-hidden="true">
          <rect {...p.rect([e.x0, e.y0, e.x1, e.y1])} fill={ZONE.free.col} stroke="#1f2a25" strokeWidth="2" />
          {rf.room.doors.map((d, i) => d.swing && <rect key={i} {...p.rect(d.swing)} fill={ZONE.door.col} opacity="0.8" />)}
          {s.zones.filter(([w]) => w !== "above the motors").map(([, z], i) => <rect key={i} {...p.rect(z)} fill={ZONE.service.col} opacity="0.85" />)}
          <rect {...p.rect(s.body)} fill={ZONE.set.col} />
          {rf.room.things.map((t, i) => <rect key={i} {...p.rect(t.box)} fill={ZONE.fixed.col} />)}
        </svg>
        <ul className="split-key">
          {parts.map((z) => (
            <li key={z.key}>
              <i style={{ background: ZONE[z.key].col }} />
              <span>{ZONE[z.key].name}</span>
              <b>{z.m2.toFixed(2)} m²</b>
              <em>{Math.round(z.share * 100)}%</em>
            </li>
          ))}
        </ul>
      </div>
      <div className="split-bar" aria-hidden="true">
        {parts.map((z) => <span key={z.key} style={{ width: `${z.share * 100}%`, background: ZONE[z.key].col }} />)}
      </div>
    </figure>
  );
}
