// Inside RightFit: the process drawn as columns joined by lines, like the knowledge graph below it, each from the
// project's own data: the path of one package, from a finding to its rule and its page, a form's revisions, where the BOQ
// lines stand, and the fit check between Revit and the site. Nothing here is computed again: every box is a value the
// site already holds (the review, the previous revision, the BOQ register, the fit check runs).
import { type CSSProperties, useEffect, useState } from "react";
import { api } from "../api";
import { plural } from "../format";
import type { CheckResult, PackageData, PackageReview, PackageRow, BoqLine } from "../types";
import { key, type Entry, type Status } from "../../worker/register";
import { clock, median, type Timing } from "../../worker/timing_rules";

// ------------------------------------------------------------------ the drawing every diagram shares
export interface FNode { id: string; col: number; label: string; cls?: string; note?: string }
export interface FEdge { from: string; to: string; cls?: string }
const ROW = 24;
const curve = (x1: number, y1: number, x2: number, y2: number) =>
  `M${x1} ${y1} C${(x1 + x2) / 2} ${y1}, ${(x1 + x2) / 2} ${y2}, ${x2} ${y2}`;

export function Flow({ heads, nodes, edges, label, head, onHead }: {
  heads: string[]; nodes: FNode[]; edges: FEdge[]; label: string; head?: number; onHead?: (i: number) => void;
}) {
  const [picked, setPicked] = useState<string | null>(null);
  const n = heads.length;
  const step = 1000 / n;
  const wide = Math.min(260, step - 28);
  const fits = Math.floor(wide / 6.3);
  const x = (col: number) => step / 2 + col * step;
  const cols = heads.map((_, i) => nodes.filter((d) => d.col === i));
  const most = Math.max(1, ...cols.map((c) => c.length));
  const y = new Map<string, number>();
  cols.forEach((c) => c.forEach((d, i) => y.set(d.id, 44 + ((most - c.length) * ROW) / 2 + i * ROW))); // short columns sit in the middle
  const byId = new Map(nodes.map((d) => [d.id, d]));
  const drawn = edges.filter((e) => y.has(e.from) && y.has(e.to));
  const linked = new Set(drawn.filter((e) => e.from === picked || e.to === picked).flatMap((e) => [e.from, e.to]));
  const lit = (id: string) => !picked || linked.has(id) || id === picked;
  const shown = picked ? byId.get(picked) : undefined;
  const cut = (s: string) => (s.length > fits ? `${s.slice(0, fits - 1)}…` : s);
  return (
    <>
      <div className="graph-wrap">
        <svg viewBox={`0 0 1000 ${44 + most * ROW}`} className="graph" role="img" aria-label={label}>
          {heads.map((h, i) => onHead ? (
            <text key={h} x={x(i)} y="20" textAnchor="middle" className={`g-head click${head === i ? " on" : ""}`} role="button" tabIndex={0}
              onClick={() => onHead(i)} onKeyDown={(e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); onHead(i); } }}>{h}</text>
          ) : <text key={h} x={x(i)} y="20" textAnchor="middle" className="g-head">{h}</text>)}
          {drawn.map((e, i) => {
            const [a, b] = [byId.get(e.from)!, byId.get(e.to)!];
            const back = a.col > b.col; // a line that goes back, from the site to Revit
            const x1 = x(a.col) + (back ? -wide / 2 : wide / 2), x2 = x(b.col) + (back ? wide / 2 : -wide / 2);
            const on = !picked || e.from === picked || e.to === picked;
            const d = curve(x1, y.get(a.id)!, x2, y.get(b.id)!);
            return (
              <g key={i} className="g-in" style={{ "--c": Math.min(a.col, b.col) } as CSSProperties}>
                <path d={d} className={`g-edge ${e.cls ?? ""}${on ? "" : " dim"}`} />
                {on && <circle r="2.6" className={`g-dot ${e.cls ?? ""}`}>
                  <animateMotion dur="2.4s" begin={`-${((i * 0.37) % 2.4).toFixed(2)}s`} repeatCount="indefinite" path={d} />
                </circle>}
              </g>
            );
          })}
          {nodes.map((d) => (
            <g key={d.id} style={{ "--c": d.col } as CSSProperties} className={`g-in g-node f ${d.cls ?? ""}${lit(d.id) ? "" : " dim"}${picked === d.id ? " picked" : ""}`}
              transform={`translate(${x(d.col)} ${y.get(d.id)})`} onClick={() => setPicked(picked === d.id ? null : d.id)}
              role="button" tabIndex={0} aria-label={d.label} aria-pressed={picked === d.id}
              onKeyDown={(e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); setPicked(picked === d.id ? null : d.id); } }}>
              <title>{d.label}</title>
              <rect x={-wide / 2} y="-9" width={wide} height="18" rx="2" />
              <text textAnchor="middle" y="4">{cut(d.label)}</text>
            </g>
          ))}
        </svg>
      </div>
      {shown && (
        <div className="g-details">
          <span className="lab">{heads[shown.col]}</span>
          <h3>{shown.label}</h3>
          {shown.note && <p className="fine">{shown.note}</p>}
        </div>
      )}
    </>
  );
}

// where a check result stands, in the words of the review page
type Verdict = "flag" | "unclear" | "wait" | "pass" | "dismissed" | "info";
const verdict = (r: CheckResult): Verdict =>
  r.dismissed ? "dismissed" : r.verdict === "pass" ? (r.confirmed ? "pass" : "wait") : r.verdict;
const WORST: Verdict[] = ["flag", "unclear", "wait", "pass", "dismissed", "info"];
const worst = (vs: Verdict[]) => WORST.find((w) => vs.includes(w)) ?? "info";
const SAYS: Record<Verdict, string> = { flag: "problem", unclear: "question", wait: "passes once confirmed", pass: "passed", dismissed: "dismissed by the reviewer", info: "for information" };
const ruleKind = (source: string) => source.startsWith("The consultant") ? "consultant" : source === "Past reviewers' comments" ? "checklist" : "law";
const tally = (vs: Verdict[]) => WORST.map((w) => [w, vs.filter((v) => v === w).length] as const).filter(([, c]) => c)
  .map(([w, c]) => `${c} ${SAYS[w]}`).join(", ");

// ------------------------------------------------------------------ 1. the path of one package
export const PATH_HEADS = ["The package", "The readings", "The checks", "The rules", "The draft", "The reviewer", "The answer"];

export function PackageFlow({ d, head, onHead }: { d: PackageData; head: number; onHead: (i: number) => void }) {
  const v = d.review!;
  const nodes: FNode[] = [], edges: FEdge[] = [];
  const ok = (s: string) => s === "verified";
  v.documents.forEach((doc) => nodes.push({ id: `d${doc.no}`, col: 0, label: `${doc.no} · ${doc.type}`, cls: ok(doc.status) ? "pass" : "ai",
    note: `${doc.file}, ${plural(doc.pages, "page", "pages")}. ${ok(doc.status) ? "Confirmed by a person." : "Read by the AI, not confirmed yet."}` }));
  if (!v.documents.length) nodes.push({ id: "d0", col: 0, label: `${d.package.formNo} rev ${d.package.revision}`, note: "The form, with no attachment read." });
  for (const it of v.items) {
    const done = it.values.filter((x) => ok(x.status)).length;
    nodes.push({ id: `i${it.id}`, col: 1, label: `${it.model || it.name} · ${done} of ${it.values.length}`, cls: done === it.values.length ? "pass" : "ai",
      note: `${it.name}: ${plural(it.values.length, "value", "values")} read with its page and quote, ${done} confirmed by a person. A check passes only on confirmed values.` });
  }
  for (const doc of v.documents)
    for (const item of new Set(doc.matches.map((m) => m.item).filter(Boolean)))
      edges.push({ from: `d${doc.no}`, to: `i${item}`, cls: ok(doc.status) ? "pass" : "unclear" });
  const byCheck = new Map<string, CheckResult[]>();
  v.results.forEach((r) => byCheck.set(r.check, [...(byCheck.get(r.check) ?? []), r]));
  const rules = new Map<string, { text: string; source: string; vs: Verdict[] }>();
  for (const [check, rs] of byCheck) {
    const vs = rs.map(verdict);
    nodes.push({ id: `c${check}`, col: 2, label: `${check} ${rs[0].check_name ?? ""}`.trim(), cls: worst(vs), note: `${plural(rs.length, "result", "results")}: ${tally(vs)}.` });
    const items = new Set(rs.map((r) => r.item).filter(Boolean));
    items.forEach((i) => edges.push({ from: `i${i}`, to: `c${check}`, cls: worst(rs.filter((r) => r.item === i).map(verdict)) }));
    if (!items.size) new Set(rs.map((r) => r.doc).filter(Boolean)).forEach((file) => {
      const doc = v.documents.find((x) => x.file === file);
      if (doc) edges.push({ from: `d${doc.no}`, to: `c${check}`, cls: worst(vs) });
    });
    for (const r of rs) for (const u of r.rules) {
      const e = rules.get(u.id) ?? { text: u.text, source: u.source, vs: [] };
      e.vs.push(verdict(r));
      rules.set(u.id, e);
      if (!edges.some((x) => x.from === `c${check}` && x.to === `r${u.id}`)) edges.push({ from: `c${check}`, to: `r${u.id}`, cls: worst(rs.map(verdict)) });
    }
  }
  for (const [id, r] of rules) {
    nodes.push({ id: `r${id}`, col: 3, label: id, cls: ruleKind(r.source), note: `${r.text} (${r.source}). Used in: ${tally(r.vs)}.` });
    edges.push({ from: `r${id}`, to: "draft", cls: worst(r.vs) });
  }
  nodes.push({ id: "draft", col: 4, label: `Draft ${v.status.letter} · ${v.status.label}`, cls: `letter-${v.status.letter}`,
    note: `${v.status.reasons.join(" ") || "No open problem or question."} ${plural(v.answer.lines.length, "comment", "comments")} drafted from the results.` });
  const dec = Object.values(v.decisions ?? {});
  const ai = v.ai_findings ?? [];
  // [id, how many, colour, the box's words, the sentence under the drawing]
  const steps: [string, number, string, string, string][] = [
    ["kept", dec.filter((x) => x.decision === "kept").length, "flag", "kept", "findings the reviewer kept"],
    ["dismissed", dec.filter((x) => x.decision === "dismissed").length, "dismissed", "dismissed", "findings the reviewer dismissed, each with a reason"],
    ["ai-yes", ai.filter((f) => f.status === "accepted").length, "ai", "AI ideas accepted", "AI suggestions the reviewer accepted"],
    ["ai-no", ai.filter((f) => f.status === "rejected").length, "dismissed", "AI ideas turned down", "AI suggestions the reviewer turned down"],
    ["ai-open", ai.filter((f) => f.status === "suggested").length, "unclear", "AI ideas to decide", "AI suggestions still waiting for the reviewer"],
  ];
  const made = steps.filter(([, c]) => c > 0);
  (made.length ? made : [["none", 0, "", "", ""] as [string, number, string, string, string]]).forEach(([id, c, cls, words, what]) => {
    nodes.push({ id: `v${id}`, col: 5, label: c ? `${c} ${words}` : "No decision yet", cls, note: c ? `${c} ${what}. Each change runs the checks again.` : "The reviewer has not decided anything on this package yet." });
    edges.push({ from: "draft", to: `v${id}`, cls }, { from: `v${id}`, to: "answer", cls });
  });
  const a = d.answer;
  nodes.push({ id: "answer", col: 6, label: a ? `Answered ${a.answer}` : "Not answered yet", cls: a ? `letter-${a.answer}` : "",
    note: a ? `The reviewer recorded ${a.answer}${a.answeredBy ? `, ${a.answeredBy}` : ""}. RightFit drafts; the reviewer decides and signs.` : "The answer and the signature are the reviewer's, never RightFit's." });
  return <Flow heads={PATH_HEADS} nodes={nodes} edges={edges} head={head} onHead={onHead} label="The path of the package, from its files to the answer" />;
}

// ------------------------------------------------------------------ 2. from a finding to its rule and its page
const SHOWS: [string, string, Verdict[]][] = [["open", "Problems and questions", ["flag", "unclear"]], ["wait", "Pass once confirmed", ["wait"]],
  ["pass", "Passed", ["pass"]], ["dismissed", "Dismissed", ["dismissed"]]];

export function FindingFlow({ v }: { v: PackageReview }) {
  const [show, setShow] = useState("open");
  const want = SHOWS.find(([k]) => k === show)![2];
  const rs = v.results.filter((r) => want.includes(verdict(r)));
  const nodes: FNode[] = [], edges: FEdge[] = [];
  const add = (n: FNode) => { if (!nodes.some((x) => x.id === n.id)) nodes.push(n); };
  for (const r of rs) {
    const vd = verdict(r);
    add({ id: `f${r.key}`, col: 0, label: `${r.check} · ${r.title}`, cls: vd, note: `${SAYS[vd]}${r.product ? `, ${r.product}` : ""}. ${r.reason}${r.comment ? ` Comment: “${r.comment}”` : ""}` });
    for (const u of r.rules) {
      add({ id: `r${u.id}`, col: 1, label: `${u.id} · ${u.source}`, cls: ruleKind(u.source), note: `${u.text} (${u.source})` });
      edges.push({ from: `f${r.key}`, to: `r${u.id}`, cls: vd });
    }
    const pages = r.evidence.length ? r.evidence.map((e) => [e.source, e.page] as const) : r.doc ? [[r.doc, null] as const] : [];
    for (const [file, page] of pages) {
      const id = `p${file}|${page ?? ""}`;
      add({ id, col: 2, label: `${file}${page != null ? ` · p. ${page}` : ""}`, note: page != null ? `Page ${page} of ${file}.` : file });
      for (const u of r.rules.length ? r.rules.map((x) => `r${x.id}`) : [`f${r.key}`])
        if (!edges.some((e) => e.from === u && e.to === id)) edges.push({ from: u, to: id, cls: vd });
    }
  }
  return (
    <>
      <div className="chapters" role="group" aria-label="Which results">
        {SHOWS.map(([k, label, vs]) => (
          <button key={k} type="button" className={`chapter${show === k ? " on" : ""}`} onClick={() => setShow(k)}>
            {label}<span>{v.results.filter((r) => vs.includes(verdict(r))).length}</span>
          </button>
        ))}
      </div>
      {rs.length ? <Flow heads={["The finding", "The rule behind it", "Where it is in the package"]} nodes={nodes} edges={edges}
        label="Each finding of the package with its rule and its page" /> : <p className="empty">No result of this kind on this package.</p>}
    </>
  );
}

// ------------------------------------------------------------------ 3. a form's revisions
export function RevisionFlow({ projectId, packages }: { projectId: string; packages: PackageRow[] }) {
  const later = packages.filter((p) => packages.some((q) => q.formNo === p.formNo && q.revision < p.revision));
  const [data, setData] = useState<PackageData[] | null>(null);
  useEffect(() => {
    Promise.all(later.map((p) => api<PackageData>(`/api/projects/${projectId}/packages/${p.code}`).catch(() => null)))
      .then((r) => setData(r.filter((x): x is PackageData => Boolean(x))));
  }, [projectId, later.map((p) => p.code).join()]);
  if (!later.length) return <p className="empty">No form of this project has a second revision yet.</p>;
  if (!data) return <span className="spinner" aria-label="Loading" />;
  const nodes: FNode[] = [], edges: FEdge[] = [];
  const label = (p: PackageRow) => `${p.formNo} rev ${p.revision}`;
  const CLS = { resolved: "pass", open: "flag", "to check": "unclear" } as const;
  for (const d of data) {
    const p = d.package;
    const prev = packages.find((q) => q.code === d.previous?.code) ?? packages.filter((q) => q.formNo === p.formNo && q.revision < p.revision).sort((a, b) => b.revision - a.revision)[0];
    if (!nodes.some((n) => n.id === prev.code)) nodes.push({ id: prev.code, col: 0, label: `${label(prev)} · ${prev.answer ? `answered ${prev.answer}` : "no answer"}`,
      cls: prev.answer ? `letter-${prev.answer}` : "", note: `The earlier revision: draft ${prev.letter ?? "none"}, answer ${prev.answer ?? "not recorded"}.` });
    const files = d.extra?.revisions?.attachments ?? [];
    const count = (s: string) => files.filter((f) => f.status === s).length;
    nodes.push({ id: p.code, col: 2, label: `${label(p)} · ${p.letter ? `draft ${p.letter}` : "not read"}`, cls: p.letter ? `letter-${p.letter}` : "",
      note: files.length ? `Files since the earlier revision: ${count("changed")} changed, ${count("unchanged")} the same, ${count("new")} new, ${count("removed")} removed.` : "The file comparison comes with the import from the laptop." });
    const carried = d.previous?.carried ?? [];
    carried.forEach((c, i) => {
      const id = `${p.code}-c${i}`;
      nodes.push({ id, col: 1, label: `${c.status} · ${c.comment}`, cls: CLS[c.status], note: `“${c.comment}” ${c.why}${c.now ? ` Now: ${c.now}` : ""}` });
      edges.push({ from: prev.code, to: id, cls: CLS[c.status] }, { from: id, to: p.code, cls: CLS[c.status] });
    });
    if (!carried.length) edges.push({ from: prev.code, to: p.code });
  }
  return <Flow heads={["The earlier revision", "Its comments, carried", "The new revision"]} nodes={nodes} edges={edges}
    label="Each form's earlier revision, its comments and the new revision" />;
}

// ------------------------------------------------------------------ 4. where the BOQ lines stand
const STATUS_WORDS: Record<Status, string> = { approved: "Approved", submitted: "Submitted, waiting", returned: "Returned", approved_before: "Approved in an earlier project",
  might: "Perhaps covered", none: "No form", unread: "Not matched yet" };
const STATUS_CLS: Record<Status, string> = { approved: "pass", submitted: "wait", returned: "flag", approved_before: "pass", might: "unclear", none: "flag", unread: "" };

export function BoqFlow({ projectId }: { projectId: string }) {
  const [data, setData] = useState<{ lines: BoqLine[]; register?: Record<string, Entry> } | null | "none">(null);
  useEffect(() => { api<{ lines: BoqLine[]; register?: Record<string, Entry> }>(`/api/projects/${projectId}/boq`).then(setData, () => setData("none")); }, [projectId]);
  if (data === "none") return <p className="empty">This project has no BOQ online yet.</p>;
  if (!data) return <span className="spinner" aria-label="Loading" />;
  const lines = data.lines.filter((l) => l.qty !== 0 && l.qty !== "0");
  if (!lines.length) return <p className="empty">This project has no BOQ online yet.</p>;
  const nodes: FNode[] = [], edges: FEdge[] = [];
  const chapter = new Map<string, Map<Status, number>>();
  for (const l of lines) {
    const e = data.register?.[key(l)] ?? { status: "unread" as Status, forms: [] };
    const c = chapter.get(l.sheet) ?? new Map<Status, number>();
    c.set(e.status, (c.get(e.status) ?? 0) + 1);
    chapter.set(l.sheet, c);
    for (const f of e.forms) {
      if (f.earlier || !f.code) continue;
      const cls = f.answer === "A" || f.answer === "B" ? "pass" : f.answer === "C" ? "flag" : f.how === "might" ? "unclear" : "wait";
      if (!nodes.some((n) => n.id === `f${f.code}`)) nodes.push({ id: `f${f.code}`, col: 0, label: `${f.form} · ${f.answer ? `answered ${f.answer}` : "waiting"}`, cls,
        note: f.answer ? `The reviewer answered ${f.answer}.` : "No answer recorded yet." });
      if (!edges.some((x) => x.from === `f${f.code}` && x.to === `s${l.sheet}`)) edges.push({ from: `f${f.code}`, to: `s${l.sheet}`, cls });
    }
  }
  const total = new Map<Status, number>();
  for (const [sheet, c] of chapter) {
    const n = [...c.values()].reduce((a, b) => a + b, 0);
    nodes.push({ id: `s${sheet}`, col: 1, label: `${sheet} · ${plural(n, "line", "lines")}`, note: [...c].map(([s, k]) => `${k} ${STATUS_WORDS[s].toLowerCase()}`).join(", ") });
    for (const [s, k] of c) { total.set(s, (total.get(s) ?? 0) + k); edges.push({ from: `s${sheet}`, to: `t${s}`, cls: STATUS_CLS[s] }); }
  }
  (Object.keys(STATUS_WORDS) as Status[]).filter((s) => total.get(s)).forEach((s) =>
    nodes.push({ id: `t${s}`, col: 2, label: `${STATUS_WORDS[s]} · ${total.get(s)}`, cls: STATUS_CLS[s], note: `${plural(total.get(s)!, "BOQ line", "BOQ lines")}: ${STATUS_WORDS[s].toLowerCase()}.` }));
  nodes.sort((a, b) => a.col - b.col || a.label.localeCompare(b.label, undefined, { numeric: true }));
  return (
    <>
      <BoqRing total={(Object.keys(STATUS_WORDS) as Status[]).filter((s) => total.get(s)).map((s) => [s, total.get(s)!])} />
      <Flow heads={["Forms of this project", "BOQ chapters", "Where the lines stand"]} nodes={nodes} edges={edges}
        label="The forms, the BOQ chapters they reach and where the BOQ lines stand" />
    </>
  );
}

// ------------------------------------------------------------------ 5. the fit check, between Revit and the site
interface FitData {
  sets: { id: string; maker: string; model: string; submitted: boolean; status: string }[];
  runs: { id: string; action: "check" | "preview" | "swap"; setId: string; setLabel: string; verdict: string; confirmed: boolean; room: string; computer: string }[];
  chosen: { setId: string; setLabel: string } | null;
}
const FIT_CLS: Record<string, string> = { pass: "pass", "would pass": "wait", flag: "unclear", FAIL: "flag", unclear: "unclear" };

export function FitFlow({ projectId }: { projectId: string }) {
  const [data, setData] = useState<FitData | null | "none">(null);
  useEffect(() => { api<FitData>(`/api/projects/${projectId}/fitcheck`).then(setData, () => setData("none")); }, [projectId]);
  if (data === "none") return <p className="empty">This project has no fit check yet.</p>;
  if (!data) return <span className="spinner" aria-label="Loading" />;
  if (!data.sets.length && !data.runs.length) return <p className="empty">No pump set has been sent to Revit for this project yet.</p>;
  const nodes: FNode[] = [], edges: FEdge[] = [];
  data.sets.forEach((s) => nodes.push({ id: `s${s.id}`, col: 0, label: `${s.maker} ${s.model}${s.submitted ? " · submitted" : ""}`, cls: s.submitted ? "wait" : "",
    note: `${s.submitted ? "The set the form submitted." : "A candidate from the catalogue."} Its values: ${s.status}.` }));
  const computers = [...new Set(data.runs.map((r) => r.computer || "a linked computer"))];
  computers.forEach((c) => {
    nodes.push({ id: `c${c}`, col: 1, label: `Revit · ${c}`, note: "Revit on a computer linked to the site by a code. It gets the project's pump sets from the site and sends each check back." });
    new Set(data.runs.filter((r) => (r.computer || "a linked computer") === c).map((r) => r.setId)).forEach((id) => edges.push({ from: `s${id}`, to: `c${c}` }));
  });
  const groups = new Map<string, FitData["runs"]>();
  data.runs.forEach((r) => { const k = `${r.action}|${r.setId}|${r.verdict}`; groups.set(k, [...(groups.get(k) ?? []), r]); });
  const WORD = { check: "Checked", preview: "Previewed", swap: "Swapped in" };
  for (const [k, rs] of groups) {
    const r = rs[0];
    const cls = FIT_CLS[r.verdict] ?? "";
    nodes.push({ id: `r${k}`, col: 2, label: `${WORD[r.action]} ${r.setLabel} · ${r.verdict}${rs.length > 1 ? ` ×${rs.length}` : ""}`, cls,
      note: `${plural(rs.length, "run", "runs")} in ${[...new Set(rs.map((x) => x.room))].join(", ") || "the room"}. ${r.action === "check" ? "Check Pump in Revit, its result sent to the site." : "Asked from the site's Preview in Revit, drawn in the open model."}` });
    new Set(rs.map((x) => x.computer || "a linked computer")).forEach((c) => edges.push({ from: `c${c}`, to: `r${k}`, cls }));
    if (data.chosen?.setId === r.setId) edges.push({ from: `r${k}`, to: "chosen", cls });
  }
  nodes.push({ id: "chosen", col: 3, label: data.chosen ? `Chosen · ${data.chosen.setLabel}` : "Not chosen yet", cls: data.chosen ? "pass" : "",
    note: data.chosen ? "The set a person chose on the Fit check page." : "No one has chosen a set on the Fit check page yet." });
  return <Flow heads={["Pump sets on the site", "Revit", "Checks back on the site", "The choice"]} nodes={nodes} edges={edges}
    label="The pump sets, the Revit checks and the choice" />;
}

// ------------------------------------------------------------------ 6. every package at a glance
// One bar per read package: its readings, confirmed in green and still to confirm in violet, then its open findings, its draft
// letter and the reviewer's answer. The bars grow in from the left; nothing is computed that the packages list does not hold.
export function PackageBars({ packages }: { packages: PackageRow[] }) {
  const read = packages.filter((p) => p.letter).sort((a, b) => a.formNo.localeCompare(b.formNo, undefined, { numeric: true }) || a.revision - b.revision);
  if (!read.length) return <p className="empty">No package of this project has been read yet.</p>;
  const most = Math.max(1, ...read.map((p) => p.readings ?? 0));
  return (
    <div className="bars" role="table" aria-label="Every read package: readings, findings, draft and answer">
      <div className="bars-row bars-head" role="row">
        <span role="columnheader">Form</span><span role="columnheader">Readings: confirmed, to confirm</span>
        <span role="columnheader">Open findings</span><span role="columnheader">Draft · answer</span>
      </div>
      {read.map((p, i) => {
        const all = p.readings ?? 0, open = p.toConfirm ?? 0;
        return (
          <div key={p.code} className="bars-row" role="row" style={{ animationDelay: `${i * 0.05}s` }}>
            <span role="cell" className="typed">{p.formNo} rev {p.revision}</span>
            <span role="cell" className="bar" title={`${all - open} confirmed, ${open} to confirm`}>
              <span className="bar-fill" style={{ width: `${(all / most) * 100}%`, animationDelay: `${i * 0.05}s` }}>
                <i className="ok" style={{ flex: all - open }} /><i className="ai" style={{ flex: open }} />
              </span>
              <b>{all - open}/{all}</b>
            </span>
            <span role="cell">
              {Array.from({ length: p.problems ?? 0 }, (_, k) => <i key={`p${k}`} className="pip flag" title="problem" />)}
              {Array.from({ length: p.questions ?? 0 }, (_, k) => <i key={`q${k}`} className="pip unclear" title="question" />)}
              {!p.problems && !p.questions && <span className="fine">none</span>}
            </span>
            <span role="cell"><span className={`letter ${p.letter}`}>{p.letter}</span> · {p.answer ? <span className={`letter ${p.answer}`}>{p.answer}</span> : <span className="fine">not answered</span>}</span>
          </div>
        );
      })}
    </div>
  );
}

// ------------------------------------------------------------------ 7. the BOQ as a ring
const RING_CLS: Record<string, string> = { pass: "var(--green)", flag: "var(--red)", unclear: "var(--carbon)", wait: "var(--ink-2)", "": "var(--rule)" };
export function BoqRing({ total }: { total: [Status, number][] }) {
  const sum = total.reduce((a, [, n]) => a + n, 0);
  const R = 52, C = 2 * Math.PI * R;
  let at = 0;
  return (
    <div className="ring-wrap">
      <svg viewBox="0 0 140 140" className="ring" role="img" aria-label={total.map(([s, n]) => `${n} ${STATUS_WORDS[s].toLowerCase()}`).join(", ")}>
        {total.map(([s, n], i) => {
          const len = (n / sum) * C;
          const arc = <circle key={s} cx="70" cy="70" r={R} stroke={RING_CLS[STATUS_CLS[s]]} strokeDasharray={`${len} ${C - len}`}
            strokeDashoffset={-at} style={{ animationDelay: `${i * 0.15}s` }} />;
          at += len;
          return arc;
        })}
        <text x="70" y="68" textAnchor="middle" className="ring-n">{sum}</text>
        <text x="70" y="84" textAnchor="middle" className="ring-l">BOQ lines</text>
      </svg>
      <ul className="ring-key">
        {total.map(([s, n]) => <li key={s}><i style={{ background: RING_CLS[STATUS_CLS[s]] }} />{STATUS_WORDS[s]} <b>{n}</b> <span className="fine">{Math.round((n / sum) * 100)} %</span></li>)}
      </ul>
    </div>
  );
}

// ------------------------------------------------------------------ the same flows as bands: the wider the band, the more
// packages take that way
export interface SLink { from: string; to: string; value: number; cls?: string }

export function Sankey({ heads, nodes, links, label }: { heads: string[]; nodes: FNode[]; links: SLink[]; label: string }) {
  const [H, W, BAR, GAP, TOP] = [300, 1000, 14, 12, 34];
  const n = heads.length;
  const x = (col: number) => 40 + (col * (W - 260)) / Math.max(1, n - 1); // the last column keeps room for its labels
  const value = (id: string) => Math.max(links.filter((l) => l.to === id).reduce((a, l) => a + l.value, 0), links.filter((l) => l.from === id).reduce((a, l) => a + l.value, 0));
  const cols = heads.map((_, i) => nodes.filter((d) => d.col === i && value(d.id) > 0));
  const k = Math.min(...cols.map((c) => (H - GAP * (c.length - 1)) / Math.max(1, c.reduce((a, d) => a + value(d.id), 0))));
  const top = new Map<string, number>();
  cols.forEach((c) => c.reduce((at, d) => { top.set(d.id, at); return at + value(d.id) * k + GAP; }, TOP));
  const out = new Map<string, number>(), into = new Map<string, number>();
  const bands = links.filter((l) => l.value > 0 && top.has(l.from) && top.has(l.to)).map((l) => {
    const [a, b] = [nodes.find((d) => d.id === l.from)!, nodes.find((d) => d.id === l.to)!];
    const h = l.value * k;
    const y1 = top.get(a.id)! + (out.get(a.id) ?? 0), y2 = top.get(b.id)! + (into.get(b.id) ?? 0);
    out.set(a.id, (out.get(a.id) ?? 0) + h); into.set(b.id, (into.get(b.id) ?? 0) + h);
    const [x1, x2] = [x(a.col) + BAR, x(b.col)], m = (x1 + x2) / 2;
    return { l, a, d: `M${x1} ${y1} C${m} ${y1}, ${m} ${y2}, ${x2} ${y2} L${x2} ${y2 + h} C${m} ${y2 + h}, ${m} ${y1 + h}, ${x1} ${y1 + h} Z` };
  });
  return (
    <div className="graph-wrap">
      <svg viewBox={`0 0 ${W} ${TOP + H + 20}`} className="graph sankey" role="img" aria-label={label}>
        {heads.map((h, i) => <text key={h} x={x(i) + BAR / 2} y="16" textAnchor={i === n - 1 ? "start" : "middle"} className="g-head">{h}</text>)}
        {bands.map(({ l, a, d }, i) => (
          <path key={i} d={d} className={`s-band g-in ${l.cls ?? ""}`} style={{ "--c": a.col } as CSSProperties}>
            <title>{`${nodes.find((z) => z.id === l.from)!.label} → ${nodes.find((z) => z.id === l.to)!.label}: ${l.value}`}</title>
          </path>
        ))}
        {cols.flat().map((d) => (
          <g key={d.id} className={`g-in s-node ${d.cls ?? ""}`} style={{ "--c": d.col } as CSSProperties}>
            <rect x={x(d.col)} y={top.get(d.id)} width={BAR} height={Math.max(2, value(d.id) * k)} />
            <text x={x(d.col) + BAR + 6} y={top.get(d.id)! + Math.max(2, value(d.id) * k) / 2 + 4}>{d.label} · {value(d.id)}</text>
          </g>
        ))}
      </svg>
    </div>
  );
}

const LETTER_CLS: Record<string, string> = { A: "pass", B: "unclear", C: "flag" };

export function ProjectSankey({ packages }: { packages: PackageRow[] }) {
  const nodes: FNode[] = [], links: SLink[] = [];
  const node = (n: FNode) => { if (!nodes.some((d) => d.id === n.id)) nodes.push(n); };
  const link = (from: string, to: string, cls?: string) => {
    const l = links.find((x) => x.from === from && x.to === to);
    if (l) l.value += 1; else links.push({ from, to, value: 1, cls });
  };
  for (const p of packages) {
    const disc = `d${p.discipline || "?"}`, draft = `l${p.letter ?? "-"}`, answer = `a${p.answer ?? "-"}`;
    node({ id: disc, col: 0, label: p.discipline || "No discipline" });
    node({ id: draft, col: 1, label: p.letter ? `Draft ${p.letter}` : "Not read yet", cls: LETTER_CLS[p.letter ?? ""] });
    node({ id: answer, col: 2, label: p.answer ? `Answered ${p.answer}` : "No answer yet", cls: LETTER_CLS[p.answer ?? ""] });
    link(disc, draft, LETTER_CLS[p.letter ?? ""]);
    link(draft, answer, LETTER_CLS[p.answer ?? ""]);
  }
  nodes.sort((a, b) => a.col - b.col || a.label.localeCompare(b.label));
  return <Sankey heads={["Discipline", "RightFit's draft", "The reviewer's answer"]} nodes={nodes} links={links}
    label="The project's packages, from their discipline to RightFit's draft and the reviewer's answer" />;
}

// ------------------------------------------------------------------ where the time goes, per package: each step on its own
// scale, since an upload takes seconds and a review hours
const STEPS: [keyof Timing, string, string][] = [["uploadMs", "Upload", "person"], ["readMs", "AI reading", "ai"], ["reviewActiveMs", "Review, active", "person"]];

export function TimeBars({ projectId }: { projectId: string }) {
  const [rows, setRows] = useState<(Timing & { formNo?: string })[] | null>(null);
  useEffect(() => { api<{ packages: (Timing & { formNo?: string })[] }>(`/api/projects/${projectId}/timing`).then((r) => setRows(r.packages), () => setRows([])); }, [projectId]);
  if (!rows) return <span className="spinner" aria-label="Loading" />;
  const timed = rows.filter((t) => STEPS.some(([k]) => t[k] !== null)).slice(0, 30);
  if (!timed.length) return <p className="empty">No package of this project has been timed yet: the times start with packages added on the site since 10 Dec.</p>;
  const most = STEPS.map(([k]) => Math.max(1, ...timed.map((t) => (t[k] as number | null) ?? 0)));
  return (
    <div className="tbars" role="table" aria-label="Time per package">
      <div className="tbars-row head" role="row">
        <span role="columnheader">Form</span>
        {STEPS.map(([k, name]) => <span key={k} role="columnheader">{name} <em>median {clock(median(timed.map((t) => t[k] as number | null)))}</em></span>)}
        <span role="columnheader">Answer</span>
      </div>
      {timed.map((t, r) => (
        <div key={t.code} className="tbars-row" role="row" style={{ "--r": r } as CSSProperties}>
          <span role="cell" className="typed">{t.formNo ?? t.code}</span>
          {STEPS.map(([k, , who], i) => {
            const v = t[k] as number | null;
            return (
              <span key={k} role="cell" className={`tbar ${who}`}>
                {v !== null && <i style={{ width: `${Math.max(2, (v / most[i]) * 100)}%` }} />}
                <b>{clock(v)}</b>
              </span>
            );
          })}
          <span role="cell">{t.answer ? <i className={`letter sm ${t.answer}`}>{t.answer}</i> : "—"}</span>
        </div>
      ))}
    </div>
  );
}
