// The plain rules of the finding agent (find.ts), kept apart so they are tested without Cloudflare.
// The agent looks on the manufacturers' own sites for what a package leaves out (a declaration of conformity, an
// approval for drinking water, PED or ATEX papers) and says whether the law asks for it. What it brings back is an
// AI suggestion with its links: a reviewer opens the link, then accepts or rejects it (AGENTS.md rules 4 and 8).

export interface Item { id: string; name: string; family?: string; brand: string | null; model: string | null;
  values: { key: string; value: unknown }[] }
export interface Result { check: string; item: string | null; would_be: string; title: string; reason: string }
export interface Found {
  id: string; items: string[]; kind: "found"; title: string; finding: string; suggested_comment: string;
  status: "suggested"; note: string | null; evidence: { source: string; page: number | string | null; quote: string }[];
}

const KEYS = ["used_for", "application", "product_no", "max_pressure", "voltage", "installed_outdoors"];
// The checks whose gaps the agent can close by looking at the maker's site
const LOOKED_FOR = new Set(["D1", "D2", "H1"]);

export const SYSTEM = `You help a reviewer of material approval forms (MAFs) for MEP equipment on a building project in Romania.
For each product you get, search the manufacturer's own website and the official EU and Romanian sources for:
1. the EU declaration of conformity that names this exact product, when the package lacks one;
2. an approval for contact with drinking water (Romanian aviz sanitar, or ACS, KTW-W270, WRAS), when the product touches drinking water;
3. whether the Pressure Equipment Directive 2014/68/EU or ATEX 2014/34/EU applies to it, and why, from the directive's own scope;
Rules: never guess. Every finding needs a link you actually opened, the page in that document if it is a PDF, and a quote of at most 20 words copied exactly from it. If you find nothing, say so in a finding with no evidence. No client, project or person names.
Answer with one JSON object and nothing else: {"found": [{"items": ["<product id>"], "title": "<at most 10 words>", "finding": "<what you found and where, 1 to 3 sentences>", "suggested_comment": "<one sentence the reviewer could send>", "evidence": [{"source": "<https link>", "page": <number or null>, "quote": "<exact words>"}]}]}`;

// What the agent is told about the package: its products and the gaps RightFit's checks found
export function question(items: Item[], results: Result[]) {
  const products = items.map((i) => ({
    id: i.id, name: i.name, brand: i.brand, model: i.model,
    ...Object.fromEntries(i.values.filter((v) => KEYS.includes(v.key) && v.value != null).map((v) => [v.key, v.value])),
  }));
  const gaps = results.filter((r) => LOOKED_FOR.has(r.check) && r.would_be !== "pass")
    .map((r) => ({ product: r.item, check: r.title, reason: r.reason }));
  return `Products:\n${JSON.stringify(products, null, 1)}\n\nGaps RightFit's checks found:\n${JSON.stringify(gaps, null, 1)}`;
}

// The agent's answer as AI suggestions: only products of this package, only https links, numbered after the ones
// already there so a second search adds to the first
export function toFindings(answer: unknown, items: Item[], existing: { id: string }[], code: string): Found[] {
  const ids = new Set(items.map((i) => i.id));
  const list = (answer as { found?: unknown }).found;
  if (!Array.isArray(list)) throw new Error("The agent's answer has no list of findings.");
  let n = existing.filter((f) => f.id.startsWith(`${code}-FIND`)).length;
  return list.flatMap((f): Found[] => {
    const items_ = (Array.isArray(f?.items) ? f.items : []).map(String).filter((i: string) => ids.has(i));
    if (!items_.length || typeof f.title !== "string" || typeof f.finding !== "string") return [];
    const evidence = (Array.isArray(f.evidence) ? f.evidence : [])
      .filter((e: { source?: unknown }) => typeof e?.source === "string" && /^https:\/\//.test(e.source))
      .map((e: { source: string; page?: unknown; quote?: unknown }) => ({
        source: e.source, page: typeof e.page === "number" ? e.page : null, quote: String(e.quote ?? "").slice(0, 300) }));
    return [{ id: `${code}-FIND${++n}`, items: items_, kind: "found", title: f.title.slice(0, 120), finding: f.finding,
      suggested_comment: String(f.suggested_comment ?? ""), status: "suggested",
      note: "Found by the AI agent on the web; open the link before accepting it.", evidence }];
  });
}
