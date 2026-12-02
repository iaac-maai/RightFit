// The project's floor plan (spec/features/floor_plan.md): the whole floor from the project's own drawing, the fit
// check's room lit up in it, and the set from the latest check drawn in its place. It is drawn on the project page, as a
// map whose room opens the Fit check; on the Fit check page the consultant or the designer adds or replaces it.
import { zoomInto } from "../motion";
import { useEffect, useState, type ChangeEvent } from "react";
import { api, navigate } from "../api";
import { day } from "../format";
import { short, type Box, type RFSet, type RightFit as RF } from "../rightfit";
import { planShift, sizeGap, type FloorPlan } from "../../worker/plan_rules";

const GREEN = "#2f7d4f", RED = "#c2402f", AMBER = "#c98a12";
const verdictOf = (s: RFSet) => (!s.fits ? "doesn't fit" : !s.served ? "fits, but doesn't cater for the building" : "fits and caters for the building");
const colourOf = (s: RFSet) => (!s.fits ? RED : !s.served ? AMBER : GREEN);

// The room's inside size in Revit, as the laptop's reader asks for it ("4950x5630")
const roomSize = (rf: RF | null) => {
  if (!rf) return "4950x5630";
  const xs = rf.room.outline.map((p) => p[0]), ys = rf.room.outline.map((p) => p[1]);
  return `${Math.round(Math.max(...xs) - Math.min(...xs))}x${Math.round(Math.max(...ys) - Math.min(...ys))}`;
};

// The plan and the latest check's right fit, for one project
function usePlan(projectId: string, runId?: string) {
  const [state, setState] = useState<{ plan: FloorPlan | null; mayAdd: boolean; addedAt?: string | null } | null>(null);
  const [rf, setRf] = useState<RF | null>(null);
  const [n, setN] = useState(0);
  useEffect(() => {
    api<{ plan: FloorPlan | null; mayAdd: boolean; addedAt?: string | null }>(`/api/projects/${projectId}/plan`).then(setState, () => setState(null));
  }, [projectId, n]);
  useEffect(() => {
    if (!runId) return;
    api<{ rightfit?: RF }>(`/api/projects/${projectId}/fitcheck/runs/${runId}`).then((r) => setRf(r.rightfit ?? null), () => setRf(null));
  }, [projectId, runId]);
  return { state, rf, reload: () => setN((x) => x + 1) };
}

// On the project page: the plan as a map of the project, the room linking to its Fit check
export function ProjectMap({ projectId }: { projectId: string }) {
  const [runId, setRunId] = useState<string | undefined>();
  useEffect(() => {
    api<{ runs: { id: string; action: string }[] }>(`/api/projects/${projectId}/fitcheck`)
      .then((d) => setRunId(d.runs.find((r) => r.action === "check" || r.action === "swap")?.id), () => undefined);
  }, [projectId]);
  const { state, rf } = usePlan(projectId, runId);
  if (!state?.plan) return null;
  return (
    <section className="sheet floor-map" aria-label={`${state.plan.level} plan`}>
      <div className="sheet-head">
        <span className="lab">{state.plan.level} plan</span>
        <span className="count">from the project's drawing · click room {state.plan.room.name} to open its fit check</span>
      </div>
      <FloorDrawing plan={state.plan} rf={rf} compact href={`/p/${projectId}/fitcheck`} />
    </section>
  );
}

// On the Fit check page: the box to add the plan, or to replace it
export function FloorPlanCard({ projectId, runId }: { projectId: string; runId?: string }) {
  const { state, rf, reload } = usePlan(projectId, runId);
  const [busy, setBusy] = useState("");
  if (!state) return null;
  const send = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    setBusy("Sending the plan…");
    try {
      await api(`/api/projects/${projectId}/plan`, { method: "PUT", headers: { "Content-Type": "application/json" }, body: await file.text() });
      setBusy("");
      reload();
    } catch (err) { setBusy((err as Error).message); }
  };
  const add = state.mayAdd && (
    <label className="btn small floor-add">
      {state.plan ? "Replace the plan" : "Add the plan"}
      <input type="file" accept=".json,application/json" onChange={(e) => void send(e)} hidden />
    </label>
  );
  if (!state.plan) {
    if (!state.mayAdd) return null;
    return (
      <section className="sheet" aria-label="The floor plan">
        <div className="sheet-head"><span className="lab">The floor plan</span>{add}</div>
        <p className="sheet-note band">
          Add the floor the room is on, to see the room in its building. On the laptop, save the project's drawing as DXF and run
          <code> python -m ingest.floor_plan plan.dxf plan.json --room {(rf?.room.name ?? "D-04").split(" ").pop()} --size {roomSize(rf)}</code>, with the room's size in Revit;
          then add <code>plan.json</code> here. Only walls, columns, glazing and doors are kept, and the plan stays in this project.
        </p>
        {busy && <p className="sheet-note" role="status">{busy}</p>}
      </section>
    );
  }
  // the plan itself is drawn on the project page; here only the box to replace it
  return (
    <section className="sheet" aria-label="The floor plan">
      <div className="sheet-head">
        <span className="lab">The floor plan</span>
        <span className="count">{state.plan.level}, room {state.plan.room.name}{state.addedAt ? `, added ${day(state.addedAt)}` : ""} · shown on the project page</span>
        {add}
      </div>
      {busy && <p className="sheet-note" role="status">{busy}</p>}
    </section>
  );
}

export function FloorDrawing({ plan, rf, compact = false, href }: { plan: FloorPlan; rf: RF | null; compact?: boolean; href?: string }) {
  const [x0, , x1, y1] = plan.bounds;
  const W = x1 - x0, H = plan.bounds[3] - plan.bounds[1] + 2200; // room under the plan for the scale bar
  const X = (x: number) => x - x0, Y = (y: number) => y1 - y;
  const path = (segs: number[][]) => segs.map(([a, b, c, d]) => `M${X(a)} ${Y(b)}L${X(c)} ${Y(d)}`).join("");
  const room = plan.room.outline;
  const rX = Math.max(...room.map((p) => p[0])), rY = Math.max(...room.map((p) => p[1]));
  // the set goes in only when Revit's room and the plan's room are the same size
  const revitRoom = rf?.room.outline as [number, number][] | undefined;
  const gap = revitRoom ? sizeGap(room, revitRoom) : null;
  const fits = gap !== null && gap[0] <= 50 && gap[1] <= 50;
  const [ox, oy] = fits ? planShift(room, revitRoom!) : [0, 0];
  const s = rf?.current;
  const box = (b: Box) => ({ x: X(b[0] + ox), y: Y(b[3] + oy), width: b[2] - b[0], height: b[3] - b[1] });
  const k = W / (compact ? 760 : 940); // plan millimetres per screen pixel
  const tag = { x: X(rX) + (compact ? 2000 : 2600), y: Y(rY) - (compact ? 1400 : 2600) };
  const line2 = s ? `${rf!.room.area_m2.toFixed(2)} m² · ${short(s.label)} · ${verdictOf(s)}` : `${plan.room.use ?? ""}`;
  const pts = room.map(([a, b]) => `${X(a)},${Y(b)}`).join(" ");
  // the box the plan zooms into when the room is clicked: the room with a margin of half its size
  const rx = room.map(([a]) => X(a)), ry = room.map(([, b]) => Y(b));
  const [bx0, bx1, by0, by1] = [Math.min(...rx), Math.max(...rx), Math.min(...ry), Math.max(...ry)];
  const pad = Math.max(bx1 - bx0, by1 - by0) * 0.5;
  const roomBox: [number, number, number, number] = [bx0 - pad, by0 - pad, bx1 - bx0 + 2 * pad, by1 - by0 + 2 * pad];
  const roomShape = (
    <>
      <polygon points={pts} className="fl-room" />
      <polygon points={pts} fill="url(#rf-room-hatch)" />
    </>
  );
  return (
    <svg viewBox={`0 0 ${W} ${H}`} className={`rf-svg rf-floor${compact ? " compact" : ""}`} role="img" aria-label={`${plan.level} plan, with room ${plan.room.name}`}>
      <defs>
        <pattern id="rf-room-hatch" width={300} height={300} patternUnits="userSpaceOnUse" patternTransform="rotate(45)"><line x1="0" y1="0" x2="0" y2="300" stroke="#2a9d9a" strokeWidth={60} opacity=".35" /></pattern>
      </defs>
      <path d={path(plan.door)} className="fl-door" />
      {href ? <a href={href} onClick={(e) => { if (e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return; e.preventDefault(); zoomInto(e.currentTarget.closest("svg"), roomBox, () => navigate(href)); }} className="fl-link"><title>Open the Fit check</title>{roomShape}</a> : roomShape}
      {s && fits && s.zones.filter(([w]) => w !== "above the motors").map(([w, z], i) => <rect key={i} {...box(z)} className="fl-zone"><title>{w}</title></rect>)}
      {s && fits && <rect {...box(s.body)} fill={colourOf(s)} />}
      <path d={path(plan.wall)} className="fl-wall" />
      <g className="fl-tag" style={{ fontSize: 13 * k }}>
        <line x1={X(rX)} y1={Y(rY) + 600} x2={tag.x} y2={tag.y} strokeWidth={1.2 * k} />
        <circle cx={X(rX)} cy={Y(rY) + 600} r={3 * k} />
        <rect x={tag.x} y={tag.y - 30 * k} width={390 * k} height={(line2 ? 54 : 32) * k} rx={2 * k} />
        <text x={tag.x + 10 * k} y={tag.y - 10 * k} className="b">{plan.room.name}{plan.room.use ? ` · ${plan.room.use.toLowerCase()}` : ""}</text>
        {line2 && <text x={tag.x + 10 * k} y={tag.y + 12 * k}>{line2}</text>}
      </g>
      {gap && !fits && (
        <text x={10 * k} y={20 * k} className="fl-warn" style={{ fontSize: 12 * k }}>
          Revit's room {rf!.room.name} is {Math.max(...gap)} mm off this room's size, so the set is not drawn here.
        </text>
      )}
      {(
        <g className="fl-scale" transform={`translate(${30 * k} ${H - 14 * k})`} style={{ fontSize: 11 * k }}>
          {[0, 1, 2, 3, 4].map((i) => <rect key={i} x={i * 2500} y={-6 * k} width={2500} height={6 * k} className={i % 2 ? "w" : "b"} />)}
          <text x={0} y={-12 * k}>0</text><text x={5000} y={-12 * k}>5</text><text x={10000} y={-12 * k}>10 m</text>
        </g>
      )}
    </svg>
  );
}
