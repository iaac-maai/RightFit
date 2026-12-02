// More views of the right fit (spec/features/right_fit.md §5): the room as a clash model in 3D, the options board,
// a before/after slider on the plan, and the floor split into what takes it. Drawn from the same check Revit sends.
import { useRef, useState, type PointerEvent, type ReactElement } from "react";
import {
  CHECK_NAMES, RULE_NAMES, clashDepth, doorOf, dutyOf, extents, firstProblem, floorZones, iso, mm, pastWalls, short, sourceOf, tallerBy, toPlan,
  type Box, type Duty, type Pt, type RFCheck, type RFSet, type RightFit as RF,
} from "../rightfit";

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

interface Card {
  label: string; fits: boolean; served: boolean; body: Box; zones: [string, Box][]; clashes: Box[]; why: string; s5: string; fitWhy: string; tag: string;
  set: RFSet["set"]; checks?: RFCheck[];
}

export function OptionsBoard({ rf }: { rf: RF }) {
  const e = extents(rf.room.outline);
  const bounds: Box = [e.x0 - 250, e.y0 - 250, e.x1 + 250, e.y1 + 250];
  const reasons = (s: RFSet) => s.problems.filter((q) => /^S[1-4]$/.test(q.check)).map((q) => q.reason).join("; ");
  const cards: Card[] = [
    { label: rf.current.label, fits: rf.current.fits, served: rf.current.served, body: rf.current.body, zones: rf.current.zones.filter(([w]) => w !== "above the motors"), clashes: rf.current.problems.flatMap((q) => q.boxes), why: "in the model", s5: rf.current.s5 ?? "", fitWhy: reasons(rf.current), tag: "model", set: rf.current.set, checks: rf.current.checks },
    ...(rf.suggested ? [{ label: rf.suggested.label, fits: true, served: true, body: rf.suggested.body, zones: rf.suggested.zones.filter(([w]) => w !== "above the motors"), clashes: [] as Box[], why: "the right fit", s5: rf.suggested.s5 ?? "", fitWhy: "", tag: "fit", set: rf.suggested.set, checks: rf.suggested.checks }] : []),
    // a candidate left out says one reason: S5 when it does not serve the building, else what stops it fitting
    ...rf.others.filter((x) => x.body).map((x) => ({ label: x.label, fits: x.fits, served: x.served, body: x.body!, zones: x.zones ?? [], clashes: x.clashes ?? [], why: x.why, s5: x.served ? "" : x.why, fitWhy: x.served ? x.why : "", tag: "",
      set: x.set ?? { L: x.L, W: x.W, H: x.H }, checks: x.checks })),
  ];
  const [pinned, setPinned] = useState<number | null>(null);
  const [peek, setPeek] = useState<number | null>(null);
  const shown = peek ?? pinned;
  return (
    <>
      <div className="rf-board" onMouseLeave={() => setPeek(null)}>
        {cards.map((c, i) => {
          const p = toPlan(bounds, 180);
          const col = colourOf(c.fits, c.served);
          return (
            <figure key={i} className={`rf-opt ${c.tag}${shown === i ? " on" : ""}`} tabIndex={0} role="button" aria-pressed={pinned === i}
              aria-label={`${c.label}: show why`} onMouseEnter={() => setPeek(i)} onFocus={() => setPeek(i)} onBlur={() => setPeek(null)}
              onClick={() => setPinned(pinned === i ? null : i)} onKeyDown={(ev) => { if (ev.key === "Enter" || ev.key === " ") { ev.preventDefault(); setPinned(pinned === i ? null : i); } }}>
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
                <span className="o-size">{c.set.L && c.set.W && c.set.H ? `${mm(c.set.L)} × ${mm(c.set.W)} × ${mm(c.set.H)} mm` : "size not given"}</span>
                <span className="o-why" style={{ color: col }}>{c.tag === "model" ? (c.fits && c.served ? "in the model · fits" : "in the model") : c.tag === "fit" ? "right fit" : !c.served ? (c.why.startsWith("not known") ? "building need unknown" : "✕ building not served") : !c.fits ? "doesn't fit" : "fits, larger"}</span>
                {c.tag !== "fit" && (firstProblem(c.checks, c.served) ?? (c.tag === "" && c.why !== "also fits, but larger" ? c.why : null)) &&
                  <span className="o-first">{firstProblem(c.checks, c.served) ?? c.why}</span>}
              </figcaption>
            </figure>
          );
        })}
      </div>
      {shown === null
        ? <p className="why-hint">Point at a candidate to see why. Click to keep it open.</p>
        : <Why rf={rf} c={cards[shown]} no={shown + 1} />}
    </>
  );
}

// ---------------------------------------------------------------- 5b: why one candidate fails, drawn

// The two questions as an architect asks them, each answered with a drawing: the room with what is in the way and by
// how much, and a bar of what the building needs against what one pump gives
function Why({ rf, c, no }: { rf: RF; c: Card; no: number }) {
  const duty = dutyOf(c.s5);
  const unknownDuty = !c.served && !duty;
  return (
    <section className="rf-why" aria-live="polite">
      <header><span className="o-no">{String(no).padStart(2, "0")}</span><b>{c.label}</b></header>
      <div className="why-grid">
        <div>
          <h4><Mark ok={c.fits} />Fits the room</h4>
          <WhyPlan rf={rf} c={c} />
          <DoorBar text={c.fitWhy} />
          {!c.fits && !c.fitWhy && <p className="why-note">The red marks are what is in the way.</p>}
        </div>
        <div>
          <h4><Mark ok={unknownDuty ? null : c.served} />Serves the building</h4>
          {duty ? <DutyBars d={duty} /> : unknownDuty
            ? <p className="why-note">Not read on the pump curve yet: <i>?</i> until someone does.</p>
            : <p className="why-note">{c.served ? "One pump carries the building on its own." : "Not checked."}</p>}
          <p className="why-key">One pump works, the other waits as standby.</p>
        </div>
      </div>
      <Checks rf={rf} c={c} />
    </section>
  );
}

// Every check as it ran for this candidate: what it found, in its own words, what it read it from, the rule it rests on
function Checks({ rf, c }: { rf: RF; c: Card }) {
  if (!c.checks) {
    return <p className="why-note">This check was sent before RightFit kept every check per candidate: run Check Pump again in Revit to see each one with where it comes from.</p>;
  }
  return (
    <div className="why-checks">
      <h5>Check by check, and where each answer comes from</h5>
      {c.checks.some((k) => k.result !== k.would_be) && <p className="why-note">Some inputs are as read, not confirmed: those answers are marked "would be" until a person confirms them.</p>}
      <table>
        <thead><tr><th aria-label="Result" /><th>Check</th><th>What RightFit found</th><th>From</th><th>Rule</th></tr></thead>
        <tbody>
          {c.checks.map((k) => {
            const ok = k.would_be === "pass" ? true : k.would_be === "unclear" || k.would_be === "info" ? null : false;
            const pending = k.result !== k.would_be; // the inputs are not confirmed yet: what it would be
            return (
              <tr key={k.check} className={ok === false ? "bad" : ""}>
                <td><Mark ok={ok} /></td>
                <td><b>{k.check}</b> {CHECK_NAMES[k.check] ?? ""}</td>
                <td>{k.reason.charAt(0).toUpperCase() + k.reason.slice(1)}{pending && <em> · would be</em>}</td>
                <td className="from">{sourceOf(k.check, rf, c.set)}</td>
                <td className="rule">{k.rules.map((r) => RULE_NAMES[r] ?? r).join("; ")}</td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}

const Mark = ({ ok }: { ok: boolean | null }) => <span className={`rf-mark ${ok === null ? "q" : ok ? "ok" : "no"}`} aria-label={ok === null ? "not known" : ok ? "yes" : "no"}>{ok === null ? "?" : ok ? "✓" : "✕"}</span>;
const cm = (mm: number) => `${Math.round(mm / 10)} cm`;

function WhyPlan({ rf, c }: { rf: RF; c: Card }) {
  const e = extents(rf.room.outline);
  // the room, and whatever of the set and its clashes runs past it, with room for the labels
  const all = [[e.x0, e.y0, e.x1, e.y1], c.body, ...c.clashes];
  const bounds: Box = [Math.min(...all.map((b) => b[0])) - 500, Math.min(...all.map((b) => b[1])) - 400, Math.max(...all.map((b) => b[2])) + 500, Math.max(...all.map((b) => b[3])) + 400];
  const p = toPlan(bounds, 360);
  const col = colourOf(c.fits, c.served);
  const past = pastWalls(c.body, rf.room.outline);
  const taller = tallerBy(c.fitWhy);
  return (
    <svg viewBox={`0 0 ${p.width} ${p.height}`} className="why-plan" role="img" aria-label={c.fits ? "fits the room" : "what is in the way"}>
      <defs>
        <pattern id="why-hatch" width="4" height="4" patternUnits="userSpaceOnUse" patternTransform="rotate(-45)"><line x1="0" y1="0" x2="0" y2="4" stroke={RED} strokeWidth="1.4" /></pattern>
        <marker id="why-tick" viewBox="-4 -4 8 8" markerWidth="8" markerHeight="8" orient="auto"><line x1="-3" y1="3" x2="3" y2="-3" stroke={RED} strokeWidth="1.5" /></marker>
      </defs>
      <rect {...p.rect([e.x0, e.y0, e.x1, e.y1])} className="o-room" />
      {rf.room.doors.map((d, i) => d.swing && <rect key={i} {...p.rect(d.swing)} className="why-door" />)}
      {rf.room.things.map((t, i) => <rect key={i} {...p.rect(t.box)} className="o-thing" />)}
      {c.zones.map(([, z], i) => <rect key={i} {...p.rect(z)} className="o-zone" />)}
      <rect {...p.rect(c.body)} fill={col} fillOpacity="0.8" />
      {c.clashes.map((b, i) => {
        const r = p.rect(b);
        return (
          <g key={i}>
            <rect {...r} fill="url(#why-hatch)" stroke={RED} strokeWidth="1.5" />
            {/* the whole set marked (it runs past the walls) has no depth to give: the walls say it instead */}
            {b.slice(0, 4).join() !== c.body.slice(0, 4).join() && <text x={r.x + r.width / 2} y={r.y - 4} className="why-dim" textAnchor="middle">{cm(clashDepth(b))}</text>}
          </g>
        );
      })}
      {past.map(({ side, mm }) => {
        // a dimension line from the wall to the set's edge, outside the room
        const my = (c.body[1] + c.body[3]) / 2, mx = (c.body[0] + c.body[2]) / 2;
        const [a, b]: [Pt, Pt] = side === "west" ? [[e.x0, my], [c.body[0], my]] : side === "east" ? [[e.x1, my], [c.body[2], my]]
          : side === "south" ? [[mx, e.y0], [mx, c.body[1]]] : [[mx, e.y1], [mx, c.body[3]]];
        const flat = side === "west" || side === "east";
        return (
          <g key={side} className="why-past">
            <line x1={p.x(a[0])} y1={p.y(a[1])} x2={p.x(b[0])} y2={p.y(b[1])} markerStart="url(#why-tick)" markerEnd="url(#why-tick)" />
            <text x={(p.x(a[0]) + p.x(b[0])) / 2} y={(p.y(a[1]) + p.y(b[1])) / 2} dy={flat ? -6 : 0} dx={flat ? 0 : 6}
              className="why-dim" textAnchor={flat ? "middle" : "start"}>{cm(mm)}</text>
          </g>
        );
      })}
      {taller != null && <text x={p.width / 2} y={14} className="why-dim" textAnchor="middle">{`${cm(taller)} above the ceiling`}</text>}
    </svg>
  );
}

// S4: the set's narrow side against the widest door, as two bars on one scale
function DoorBar({ text }: { text: string }) {
  const d = doorOf(text);
  if (!d) return null;
  const max = Math.max(d.setW, d.doorW, d.setH, d.doorH);
  const row = (name: string, v: number, bad: boolean) => (
    <div className="why-bar"><span>{name}</span><i style={{ width: `${(v / max) * 100}%`, background: bad ? RED : GREY }} /><b>{cm(v)}</b></div>
  );
  return (
    <div className="why-bars">
      <h5>Through the door</h5>
      {row("set, narrow side", d.setW, d.setW > d.doorW)}{row("widest door", d.doorW, false)}
      {d.setH > d.doorH && <>{row("set, height", d.setH, true)}{row("door, height", d.doorH, false)}</>}
    </div>
  );
}

// S5: what the building needs against what one pump gives, on one scale; the gap in red
function DutyBars({ d }: { d: Duty }) {
  const bars: { name: string; need: number; got: number; unit: string }[] = [];
  if (d.h !== undefined) bars.push({ name: `Pressure at ${d.q} m³/h`, need: d.need, got: d.h, unit: "m" });
  if (d.maxQ !== undefined) bars.push({ name: "Flowrate", need: d.q, got: d.maxQ, unit: "m³/h" });
  if (!bars.length) bars.push({ name: "Pressure", need: d.need, got: 0, unit: "m" });
  return (
    <div className="why-bars">
      {bars.map((b) => {
        const max = Math.max(b.need, b.got) * 1.1;
        const short = b.need - b.got;
        return (
          <div key={b.name} className="why-duty">
            <h5>{b.name}</h5>
            <div className="duty-track">
              <i className="duty-got" style={{ width: `${(b.got / max) * 100}%`, background: short > 0 ? AMBER : GREEN }} />
              {short > 0 && <i className="duty-gap" style={{ left: `${(b.got / max) * 100}%`, width: `${(short / max) * 100}%` }} />}
              <span className="duty-need" style={{ left: `${(b.need / max) * 100}%` }} />
            </div>
            <div className="duty-legend">
              <span>one pump <b>{b.got ? `${b.got} ${b.unit}` : "–"}</b></span>
              <span>building needs <b>{b.need} {b.unit}</b></span>
              {short > 0 ? <span className="bad">short by <b>{+short.toFixed(1)} {b.unit}</b></span> : <span className="good">spare <b>{+(-short).toFixed(1)} {b.unit}</b></span>}
            </div>
          </div>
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
