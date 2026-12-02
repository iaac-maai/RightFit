// Building supply (2 Dec 2026): how a pump set feeds the building at the peak hour, drawn as a section through an
// illustrative building, with the water rising from the pump room to every flat. The pump readings are each set's own
// (S5: one pump's head at the building's flow, read on its data sheet). The building is NOT the project's: there are no
// plans of it, so it is a building of 11 floors at 3 m, chosen because RightFit's booster formula (checks/pumps,
// booster_check.need: lifting height + 25 % for the pipes' losses + 10 m at the tap) gives the BOQ's 50 m for it.
// How the pressure falls floor by floor (losses growing evenly with height) is that same simple assumption.
import { useEffect, useState } from "react";
import { api } from "../api";
import { short } from "../rightfit";

const FLOORS = 11, FLATS = 4, FLOOR_H = 3.0, LOSS = 0.25, AT_TAP = 10; // booster_check.py: FLOOR_H, LOSS_FACTOR, HS4-PMIN
const tapHeight = (k: number) => k * FLOOR_H + 1.5; // a tap 1.5 m above floor k (ground = 0), as booster_check counts it

interface One { q: number | null; h_need: number | null; h: number | null; max_q: number | null; reaches: boolean | null; pumps_for_duty: number | null }
interface Set { id: string; maker: string; model: string; pumps: number | null; one_pump?: One | null }
type Floor = "ok" | "low" | "unknown";

// what each floor gets, for one set, with all its pumps running or with one of them stopped (the standby case)
// When one pump cannot pass the peak flow, the pressure collapses and the highest floors run dry first: the share of the
// flow it passes is taken as the share of the floors it keeps, counted from the ground (an approximation, drawn as one)
const reach = (share: number) => { const served = Math.max(0, Math.min(FLOORS, Math.floor(share * FLOORS))); return Array.from({ length: FLOORS }, (_, k) => (k < served ? "ok" : "low") as Floor); };

function supply(s: Set, standby: boolean): { floors: Floor[]; text: string; head: number | null; fails?: boolean; approx?: boolean } {
  const o = s.one_pump, n = s.pumps ?? 2;
  const q = o?.q ?? null;
  const byHead = (H: number) => Array.from({ length: FLOORS }, (_, k) => (H - tapHeight(k) * (1 + LOSS) >= AT_TAP ? "ok" : "low") as Floor);
  if (!o || q == null) return { floors: Array(FLOORS).fill("unknown"), text: "No reading of this set's curve has been sent from Revit yet.", head: null };
  if (!standby) {
    // the data sheet's duty point is met with all the set's pumps: the building is served at the head it needs
    const H = o.h ?? o.h_need ?? 0;
    return { floors: byHead(H), head: H, text: `All ${n} pumps running: the set gives ${q} m³/h at ${H} m${o.h == null ? " (its duty point, with every pump)" : ""}.` };
  }
  if (o.h != null) return { floors: byHead(o.h), head: o.h, text: `One pump on duty, as the BOQ asks: it gives ${o.h} m at ${q} m³/h; the building needs ${o.h_need} m.` };
  if (o.max_q != null) {
    // one pump cannot pass the peak flow: the pressure collapses and the highest floors run dry first
    return { floors: reach(o.max_q / q), head: null, approx: true,
      text: `One pump on duty, as the BOQ asks: it reaches at most ${o.max_q} m³/h, but the peak needs ${q} m³/h, so the upper floors lose their water.` };
  }
  const k = o.pumps_for_duty ?? n;
  if (o.reaches === false && k > 1) {
    // no curve for one pump: at the duty point each of the k pumps carries about 1/k of the flow, so one pump alone
    // passes about q/k before the pressure falls; an estimate, said as one
    const about = Math.round((q / k) * 10) / 10;
    return { floors: reach(about / q), head: null, approx: true, fails: true,
      text: `One pump on duty, as the BOQ asks: the data sheet reaches ${q} m³/h only with all ${k} pumps, so one pump passes about ${about} m³/h (a ${k}th of the duty; no one-pump curve is given) and the upper floors lose their water.` };
  }
  return { floors: Array(FLOORS).fill("unknown"), head: null, text: "One pump on duty: the data sheet gives no reading for one pump, so how far the water rises is not known." };
}

export function SupplySim({ projectId, pickId }: { projectId: string; pickId?: string }) {
  const [sets, setSets] = useState<Set[] | null>(null);
  const [standby, setStandby] = useState(true);
  useEffect(() => { api<{ sets: Set[] }>(`/api/projects/${projectId}/fitcheck`).then((d) => setSets(d.sets ?? []), () => setSets([])); }, [projectId]);
  if (!sets) return <span className="spinner" aria-label="Loading" />;
  // the set picked in the candidate list: the drawing follows every change of pump
  const s = sets.find((x) => x.id === pickId);
  if (!s) return <p className="fw-empty">This set's data sheet readings have not been sent from Revit, so its supply cannot be drawn.</p>;
  const r = supply(s, standby);
  const good = r.floors.every((f) => f === "ok");
  const unknown = !good && !r.fails && r.floors.some((f) => f === "unknown");
  const lastOk = r.floors.lastIndexOf("ok");
  const n = s.pumps ?? 2;

  // the drawing: a section through the building, the pump room under it, one riser and a branch to each flat
  const W = 660, FH = 34, top = 20, ground = top + FLOORS * FH, bx = 300, bw = 280, fw = bw / FLATS;
  const riser = bx - 22;
  return (
    <div className="sup">
      <div className="sup-bar">
        <b className="sup-name">{s.maker} {short(s.model)}</b>
        <span className="fw-seg" role="tablist" aria-label="Peak hour">
          <button type="button" role="tab" aria-selected={!standby} onClick={() => setStandby(false)}>All pumps running</button>
          <button type="button" role="tab" aria-selected={standby} onClick={() => setStandby(true)}>One pump on duty</button>
        </span>
      </div>
      <svg viewBox={`0 0 ${W} ${ground + 92}`} className={`sup-svg${good ? " pass" : " fail"}`} role="img" aria-label={r.text}>
        {/* the ground and the basement */}
        <rect x={20} y={ground} width={W - 40} height={92} className="sup-earth" />
        <line x1={10} x2={W - 10} y1={ground} y2={ground} className="sup-ground" />
        <rect x={40} y={ground + 14} width={220} height={66} className="sup-plant" rx={4} />
        <text x={48} y={ground + 74} className="sup-cap">pump room · {standby ? `1 on duty, ${n - 1} on standby` : `${n} pumps running`}</text>
        {Array.from({ length: n }, (_, i) => {
          const off = standby && i > 0;
          const cx = 66 + i * 34, cy = ground + 46;
          return (
            <g key={i} className={off ? "sup-pump off" : "sup-pump on"}>
              <circle cx={cx} cy={cy} r={13} />
              {off ? <path d={`M${cx - 3} ${cy - 6}v12M${cx + 3} ${cy - 6}v12`} /> : <path d={`M${cx} ${cy}v-8M${cx} ${cy}l7 4M${cx} ${cy}l-7 4`} className="spin" style={{ transformOrigin: `${cx}px ${cy}px` }} />}
            </g>
          );
        })}
        {/* from each running pump up to the header, then the riser */}
        <path d={`M66 ${ground + 33}V${ground + 24}H${riser}V${ground - FLOORS * FH + FH / 2}`} className="sup-pipe" />
        <path d={`M66 ${ground + 33}V${ground + 24}H${riser}V${r.floors.lastIndexOf("ok") >= 0 ? ground - (r.floors.lastIndexOf("ok") + 1) * FH + FH / 2 : ground}`} className="sup-water sup-riser" key={`${s.id}-${standby}-riser`} />
        {Array.from({ length: n - 1 }, (_, i) => <path key={i} d={`M${100 + i * 34} ${ground + 33}V${ground + 24}`} className={standby ? "sup-pipe" : "sup-water"} />)}

        {/* the floors, the flats and the branches; keyed on the set and the case, so the water rises again on each change */}
        <g key={`${s.id}-${standby}`} className="sup-run">
        {r.floors.map((f, k) => {
          const y = ground - (k + 1) * FH;
          const p = r.head != null ? r.head - tapHeight(k) * (1 + LOSS) : null;
          return (
            <g key={k} style={{ ["--d" as string]: `${0.15 + k * 0.12}s` }}>
              <path d={`M${riser} ${y + FH / 2}H${bx + bw - 8}`} className={f === "ok" ? "sup-water thin" : "sup-pipe thin"} />
              {Array.from({ length: FLATS }, (_, j) => (
                <rect key={j} x={bx + j * fw + 3} y={y + 4} width={fw - 6} height={FH - 8} rx={3} className={`sup-flat ${f}`} />
              ))}
              <line x1={bx} x2={bx + bw} y1={y + FH} y2={y + FH} className="sup-slab" />
              <text x={bx - 34} y={y + FH / 2 + 4} className="sup-lvl" textAnchor="end">{k === 0 ? "G" : `+${k}`}</text>
              <text x={bx + bw + 10} y={y + FH / 2 + 4} className={`sup-p ${f}`}>{p != null ? `${p.toFixed(1)} m` : f === "low" ? "dry" : f === "unknown" ? "?" : ""}</text>
            </g>
          );
        })}
        {lastOk < FLOORS - 1 && !unknown && (
          <g className="sup-reach" style={{ animationDelay: `${0.15 + (lastOk + 1) * 0.12}s` }}>
            <line x1={riser - 30} x2={bx + bw + 4} y1={ground - (lastOk + 1) * FH} y2={ground - (lastOk + 1) * FH} />
            <text x={riser - 34} y={ground - (lastOk + 1) * FH + 4} textAnchor="end">{r.approx ? "≈ " : ""}{lastOk < 0 ? "water does not reach G" : `water reaches ${lastOk === 0 ? "G" : `+${lastOk}`}`}</text>
          </g>
        )}
        </g>
        <rect x={bx} y={top} width={bw} height={FLOORS * FH} className="sup-shell" />
        <text x={W - 6} y={top - 6} className="sup-cap" textAnchor="end">at the tap · needs {AT_TAP} m</text>
      </svg>
      <div className="sup-read">
        <span className={`rf-mark ${unknown ? "q" : good ? "ok" : "no"}`} aria-hidden="true">{good ? "✓" : unknown ? "?" : "✕"}</span>
        <p><b>{good ? "Every flat keeps its water" : unknown ? "Not known" : `${r.approx ? "About " : ""}${r.floors.filter((f) => f !== "ok").length} of ${FLOORS} floors lose their water`}</b>{r.text}</p>
      </div>
      <p className="sup-note">An illustrative building, not the project's: {FLOORS} floors at {FLOOR_H} m, so that RightFit's booster formula (lifting height + {LOSS * 100} % for the pipes + {AT_TAP} m at the tap) gives the BOQ's 50 m. Each set's numbers are its own data sheet's; the pressure is taken to fall evenly with height.</p>
    </div>
  );
}
