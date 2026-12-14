// Drawings for architects across the site (Luca, 1 Dec 2026): the project's timeline as a band of coloured patches,
// each product's identity card, what the form asks against what the product gives, and where the water and its
// pressure go in the booster sizing. Words only label the drawings; the numbers are the checks' own.
import { useState } from "react";
import { go } from "../api";
import type { PackageReview, PackageRow } from "../types";
import { askedOffered, band, links, markOf, patches, shapeOf, sizeOf, type Node } from "../visuals";

const GREEN = "#2f7d4f", AMBER = "#c98a12", RED = "#c2402f", GREY = "#b9c2bd", INK = "#18231e";
const LETTER = { A: GREEN, B: AMBER, C: RED } as const;
const MARK = { ok: "✓", no: "✕", q: "?" } as const;

// ---------------------------------------------------------------- the project's timeline

export function Timeline({ projectId, rows }: { projectId: string; rows: PackageRow[] }) {
  const b = band(patches(rows));
  const [on, setOn] = useState<string | null>(null);
  if (!b.placed.length) return null;
  const W = 900, cell = Math.min(28, W / b.days), H = 22, gap = 4;
  const height = b.rows * (H + gap) + 26;
  const at = (col: number) => col * cell;
  const months = Array.from({ length: b.days }, (_, i) => new Date(Date.parse(`${b.first}T00:00:00Z`) + i * 864e5))
    .map((d, i) => ({ i, d })).filter(({ d, i }) => i === 0 || d.getUTCDay() === 1);
  const shown = b.placed.find((p) => p.code === on);
  return (
    <figure className="sh-time">
      <figcaption><span className="rf-tag">Timeline</span><b>every package, as it was answered</b></figcaption>
      <svg viewBox={`0 0 ${Math.max(W, at(b.days))} ${height}`} role="img" aria-label="The project's packages on a timeline">
        <defs>
          <pattern id="sh-draft" width="5" height="5" patternUnits="userSpaceOnUse" patternTransform="rotate(45)"><rect width="5" height="5" fill="#fff" /><line x1="0" y1="0" x2="0" y2="5" stroke="#000" strokeOpacity=".18" strokeWidth="2" /></pattern>
        </defs>
        <line x1="0" x2={at(b.days)} y1={height - 18} y2={height - 18} stroke={INK} />
        {months.map(({ i, d }) => (
          <g key={i}>
            <line x1={at(i)} x2={at(i)} y1={height - 18} y2={height - 13} stroke={INK} />
            <text x={at(i) + 2} y={height - 3} className="sh-tick">{d.toISOString().slice(5, 10).replace("-", ".")}</text>
          </g>
        ))}
        {b.placed.map((p) => {
          const path = `/p/${projectId}/packages/${p.code}`;
          return (
            <a key={p.code} href={path} onClick={go(path)} onMouseEnter={() => setOn(p.code)} onMouseLeave={() => setOn(null)} onFocus={() => setOn(p.code)} onBlur={() => setOn(null)}>
              <rect x={at(p.col) + 1} y={height - 22 - (p.row + 1) * (H + gap) + gap} width={Math.max(6, cell - 2)} height={H} rx="2"
                fill={p.letter ? LETTER[p.letter] : GREY} stroke={on === p.code ? INK : "none"} strokeWidth="2" />
              {p.draft && <rect x={at(p.col) + 1} y={height - 22 - (p.row + 1) * (H + gap) + gap} width={Math.max(6, cell - 2)} height={H} rx="2" fill="url(#sh-draft)" style={{ mixBlendMode: "multiply" }} />}
              <title>{`${p.formNo} · ${p.day} · ${p.letter ? `${p.letter}${p.draft ? " (RightFit's draft)" : ""}` : "not read yet"}`}</title>
            </a>
          );
        })}
      </svg>
      <ul className="sh-key">
        <li><i style={{ background: GREEN }} />A approved</li><li><i style={{ background: AMBER }} />B with comments</li>
        <li><i style={{ background: RED }} />C rejected</li><li><i style={{ background: GREY }} />not read</li>
        <li><i className="draft" />hatched: RightFit's draft, no answer yet</li>
        {shown && <li className="sh-on"><b>{shown.formNo}</b> {shown.day}</li>}
      </ul>
    </figure>
  );
}

// ---------------------------------------------------------------- identity cards

// Each product: its silhouette at one scale with the others of the package, its size and weight, one mark
export function IdCards({ v }: { v: PackageReview }) {
  const cards = v.items.map((it) => {
    const val = (k: string) => it.values.find((x) => x.key === k);
    const d = val("dimensions"), w = val("weight");
    return { it, size: d ? sizeOf(d.value, d.unit) : null, kg: typeof w?.value === "number" ? w.value : null,
      shape: shapeOf(it.values.map((x) => x.key)), mark: markOf(v, it.id) };
  });
  const max = Math.max(1, ...cards.flatMap((c) => (c.size ? [c.size.L, c.size.H] : [])));
  return (
    <div className="sh-ids">
      {cards.map(({ it, size, kg, shape, mark }) => (
        <figure key={it.id} className="sh-id">
          <span className={`rf-mark big ${mark}`} aria-label={mark === "ok" ? "every check passes" : mark === "no" ? "a check flags it" : "a check is unclear"}>{MARK[mark]}</span>
          <Silhouette shape={shape} size={size} max={max} />
          <figcaption>
            <b>{it.name}</b>
            <span className="sh-model">{it.model || "no model on the form"}</span>
            <span className="sh-dims">{size ? `${size.L} × ${size.W} × ${size.H} mm` : it.values.some((x) => x.key === "dimensions") ? "size not in the documents" : "size not read yet"}</span>
            <span className="sh-dims">{kg != null ? `${kg} kg` : it.values.some((x) => x.key === "weight") ? "weight not in the documents" : "weight not read yet"}</span>
          </figcaption>
        </figure>
      ))}
    </div>
  );
}

// A front elevation: its length and height at the package's scale, or a dashed outline when the size is not given
function Silhouette({ shape, size, max }: { shape: string; size: { L: number; H: number } | null; max: number }) {
  const S = 150, k = size ? S / max : 0;
  const w = size ? Math.max(8, size.L * k) : 90, h = size ? Math.max(8, size.H * k) : 70;
  const x = (S - w) / 2, y = S - h;
  return (
    <svg viewBox={`0 0 ${S} ${S + 4}`} className="sh-sil" aria-hidden="true">
      <line x1="0" x2={S} y1={S + 1} y2={S + 1} stroke={INK} strokeWidth="1.5" />
      <g className={size ? "" : "unknown"}>
        <rect x={x} y={y} width={w} height={h} className="sh-body" />
        {shape === "ahu" && [1, 2, 3].map((i) => <line key={i} x1={x + (w * i) / 4} x2={x + (w * i) / 4} y1={y} y2={y + h} className="sh-line" />)}
        {shape === "outdoor" && <circle cx={x + w / 2} cy={y + h * 0.45} r={Math.min(w, h) * 0.3} className="sh-line" />}
        {shape === "pump" && [0.3, 0.7].map((f) => <g key={f}><rect x={x + w * f - w * 0.1} y={y + h * 0.2} width={w * 0.2} height={h * 0.6} className="sh-line" /><circle cx={x + w * f} cy={y + h * 0.15} r={w * 0.07} className="sh-line" /></g>)}
      </g>
      {size && <text x={S / 2} y={y - 4} textAnchor="middle" className="sh-tick">{`${(size.L / 1000).toFixed(2)} m`}</text>}
    </svg>
  );
}

// ---------------------------------------------------------------- asked against offered

// For a form that is not approved as it stands: what the form asks and what the product gives, side by side at one
// scale for each value, the shortfall in red
export function AskedOffered({ v }: { v: PackageReview }) {
  const rows = askedOffered(v);
  if (!rows.length) return null;
  return (
    <div className="sh-ao">
      {rows.map((r) => (
        <figure key={r.product} className="sh-ao-one">
          <figcaption><span className={`rf-mark ${r.verdict === "pass" ? "ok" : r.verdict === "flag" ? "no" : "q"}`}>{r.verdict === "pass" ? "✓" : r.verdict === "flag" ? "✕" : "?"}</span><b>{r.product}</b></figcaption>
          <div className="sh-ao-pairs">
            {r.pairs.map((p) => {
              const top = Math.max(p.asked, p.got ?? 0) || 1, H = 110;
              const ha = (p.asked / top) * H, hg = ((p.got ?? 0) / top) * H, short = p.got != null && p.got < p.asked;
              return (
                <svg key={p.what} viewBox="0 0 160 170" className="sh-pair" role="img" aria-label={`${p.what}: asked ${p.asked} ${p.unit}, offered ${p.got ?? "not stated"}`}>
                  <rect x="34" y={H + 24 - ha} width="36" height={ha} className="sh-asked" />
                  {p.got != null
                    ? <rect x="88" y={H + 24 - hg} width="36" height={hg} fill={short ? AMBER : GREEN} />
                    : <rect x="88" y="24" width="36" height={H} className="sh-unknown" />}
                  {short && <rect x="88" y={H + 24 - ha} width="36" height={ha - hg} className="sh-gap" />}
                  <line x1="20" x2="140" y1={H + 24} y2={H + 24} stroke={INK} />
                  <text x="52" y={H + 24 - ha - 4} textAnchor="middle" className="sh-val">{p.asked}</text>
                  <text x="106" y={p.got != null ? H + 24 - Math.max(hg, ha * (short ? 1 : 0)) - 4 : 36} textAnchor="middle" className={`sh-val${short ? " bad" : ""}`}>{p.got ?? "?"}</text>
                  <text x="52" y={H + 38} textAnchor="middle" className="sh-tick">asked</text>
                  <text x="106" y={H + 38} textAnchor="middle" className="sh-tick">offered</text>
                  <text x="80" y={H + 54} textAnchor="middle" className="sh-what">{`${p.what}, ${p.unit}`}</text>
                </svg>
              );
            })}
          </div>
        </figure>
      ))}
    </div>
  );
}

// ---------------------------------------------------------------- the water Sankey

// The building's water: its flowrate from the supply through the one pump on duty (the other waits) to the flats,
// and where the pressure goes: what the mains and the pump give is spent lifting to the top floor, in the pipes, and
// left at the top tap. Widths are to scale within each band.
export function WaterSankey({ need, flats, floors, supply }: {
  need: { peak_flow_m3h: number; required_head_m: number; geometric_height_m: number; losses_m: number; residual_m: number; mains_subtracted_m: number };
  flats: number; floors: number; supply: string;
}) {
  const left: Node[] = [...(need.mains_subtracted_m > 0 ? [{ label: "mains", v: need.mains_subtracted_m }] : []), { label: "pump", v: need.required_head_m }];
  const right: Node[] = [{ label: "lift to the top floor", v: need.geometric_height_m }, { label: "pipe losses", v: need.losses_m }, { label: "left at the top tap", v: need.residual_m }];
  const total = right.reduce((a, n) => a + n.v, 0) || 1;
  const k = 200 / total, X0 = 120, X1 = 470, T = 70, g = 10;
  const ys = (ns: Node[]) => { let y = T; return ns.map((n) => { const a = y; y += n.v * k + g; return a; }); };
  const yl = ys(left), yr = ys(right);
  const col = (i: number) => ["#5fb3b0", "#2a9d9a", "#1f6f6d"][i % 3];
  const q = need.peak_flow_m3h, qW = 26;
  return (
    <figure className="sheet sh-sankey">
      <div className="sheet-head"><span className="lab">Where the water and its pressure go</span></div>
      <svg viewBox="0 0 700 340" role="img" aria-label={`Flowrate ${q} m³/h; pressure: ${left.map((n) => `${n.label} ${n.v} m`).join(", ")}`}>
        {/* the flowrate: supply, the pump on duty, the flats */}
        <text x="10" y="18" className="sh-what">Flowrate</text>
        <path d={`M 10 30 H 690`} stroke="#5fb3b0" strokeWidth={qW} />
        <rect x="250" y={30 - qW / 2 - 6} width="54" height={qW + 12} fill="#fff" stroke={INK} />
        <rect x="314" y={30 - qW / 2 - 6} width="54" height={qW + 12} fill="#fff" stroke={INK} strokeDasharray="3 2" />
        <text x="277" y="34" textAnchor="middle" className="sh-tick">duty</text>
        <text x="341" y="34" textAnchor="middle" className="sh-tick">standby</text>
        <text x="14" y="34" className="sh-val inv">{supply === "mains" ? "mains" : "tank"}</text>
        <text x="686" y="34" textAnchor="end" className="sh-val inv">{`${flats} flats · ${floors} floors`}</text>
        <text x="160" y="56" textAnchor="middle" className="sh-val">{`${q} m³/h`}</text>
        {/* the pressure, in metres of water */}
        <text x="10" y={T - 8} className="sh-what">Pressure, m</text>
        {links(left, right).map((l, i) => {
          const a = yl[l.from] + l.y0 * k - left.slice(0, l.from).reduce((s, n) => s + n.v * k, 0);
          const b = yr[l.to] + l.y1 * k - right.slice(0, l.to).reduce((s, n) => s + n.v * k, 0);
          const h = l.v * k, m = (X0 + X1) / 2;
          return <path key={i} d={`M ${X0} ${a} C ${m} ${a}, ${m} ${b}, ${X1} ${b} L ${X1} ${b + h} C ${m} ${b + h}, ${m} ${a + h}, ${X0} ${a + h} Z`} fill={col(l.from)} opacity=".55" />;
        })}
        {left.map((n, i) => <g key={n.label}><rect x={X0 - 10} y={yl[i]} width="10" height={n.v * k} fill={INK} /><text x={X0 - 16} y={yl[i] + (n.v * k) / 2 + 4} textAnchor="end" className="sh-val">{`${n.label} ${n.v} m`}</text></g>)}
        {right.map((n, i) => <g key={n.label}><rect x={X1} y={yr[i]} width="10" height={Math.max(1, n.v * k)} fill={INK} /><text x={X1 + 16} y={yr[i] + (n.v * k) / 2 + 4} className="sh-val">{`${n.label} ${n.v} m`}</text></g>)}
      </svg>
    </figure>
  );
}
