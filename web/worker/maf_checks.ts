// The MAF checks of RightFit online: a line-by-line port of checks/maf (checks.py, comments.py, refrigerants.py,
// rules.py, status.py), so a review online loads at once instead of starting Python. The Python stays the original:
// the laptop runs it, Luca approves every change to it, and maf_engine.test.ts runs both on the same packages and
// fails on any difference. A change to a check is made in checks/maf first, then here, never only here.
import {
  type O, PyError, at, capitalize, compare, dotted, float, format, g, get, has, isoDate, join, keyError, repr, str, sum, times, truthy, typeError, typeName, valueError,
} from "./py.ts";

// ---------------------------------------------------------------- rules.py

export type Rules = Map<string, O>;
export const CHAINS: O = { RO: ["EU", "RO", "ANY"], ES: ["EU", "ES", "ANY"] };

export const forFamily = (cell: string, family: unknown) => {
  const names = cell.split(";");
  return names.includes("all") || names.includes(family as string);
};

function inForce(rule: O, on: string) {
  if (truthy(rule.valid_from) && isoDate(rule.valid_from) > on) return false;
  return !(truthy(rule.valid_to) && isoDate(rule.valid_to) < on);
}

const activeIds = (ids: string, rules: Rules, on: string) => ids.split(";").filter((i) => rules.has(i) && inForce(rules.get(i)!, on));

function rulesFor(rules: Rules, location: string, family: unknown, topic: string, on: string) {
  const chain: string[] = at(CHAINS, location);
  return [...rules.values()].filter((r) => r.topic === topic && chain.includes(r.jurisdiction) && forFamily(r.applies_to, family) && inForce(r, on));
}

function documentsFor(familyDocs: O[], location: string, family: unknown, when: string[]) {
  const chain: string[] = at(CHAINS, location);
  return familyDocs.filter((d) => chain.includes(d.jurisdiction) && when.includes(d.when) && forFamily(d.family, family));
}

// ---------------------------------------------------------------- refrigerants.py

export const SOURCE_LABEL = "from the regulation table (Regulation (EU) 2024/573), not from the package";
const refKey = (name: unknown) => str(name).toUpperCase().replace(/[^A-Z0-9()]/g, "");

function gwpTable(rows: O[]) {
  const out = new Map<string, O>();
  for (const row of rows) for (const name of [row.name, ...row.aliases.split(";").filter(Boolean)]) out.set(refKey(name), row);
  return out;
}

// Whole numbers from 10 up, two decimals below, rounding half up on the number as written (Decimal(str(x)))
function roundGwp(x: number) {
  const places = x >= 10 ? 0 : 2;
  if (String(x).includes("e")) return Math.round(x * 10 ** places) / 10 ** places; // too small or large to matter
  const r = Math.round(Number(`${Math.abs(x)}e${places}`));
  return Math.sign(x) * Number(`${r}e-${places}`);
}

function components(row: O): [string, number][] {
  return row.components.split(";").map((part: string) => {
    const bits = part.split(":");
    if (bits.length !== 2) throw valueError(`${bits.length > 2 ? "too many" : "not enough"} values to unpack (expected 2, got ${bits.length})`);
    return [bits[0], float(bits[1])];
  });
}

function gwp(name: unknown, rows: O[], verifiedOnly = true): number | null {
  const t = gwpTable(rows);
  const row = t.get(refKey(name));
  if (!row) return null;
  const usable = (r: O) => !verifiedOnly || r.status === "verified";
  if (!truthy(row.components)) return usable(row) ? float(row.gwp) : null;
  const parts = components(row).map(([n, share]) => [t.get(refKey(n)), share] as const);
  if (!usable(row) || parts.some(([p]) => !p || !usable(p) || truthy(p.components))) return null;
  return roundGwp(sum(parts.map(([p, share]) => (share / 100) * float(p!.gwp))));
}

// ---------------------------------------------------------------- status.py

export const LABELS: O = { A: "Approved", B: "Approved as noted", C: "Revise and resubmit" };

export function draftStatus(results: O[], key = "result", accepted: string[] = []): [string, string[]] {
  const blocking = results.filter((r) => r.blocking && r[key] === "flag");
  if (blocking.length) return ["C", blocking.map((r) => `${r.check}: ${r.reason}`)];
  const open = results.filter((r) => r[key] === "flag" || r[key] === "unclear").map((r) => `${r.check}: ${r.reason}`);
  open.push(...accepted.map((title) => `AI suggestion added to the answer: ${title}`));
  if (open.length) return ["B", open];
  return ["A", ["every check is pass or info"]];
}

// ---------------------------------------------------------------- comments.py

const DOC_NAMES: O = {
  data_sheet: "data sheet", eu_declaration_of_conformity: "EU declaration of conformity",
  declaration_of_performance: "declaration of performance", product_certificate: "product certificate",
  other_certificate: "another certificate", selection_report: "selection report", epd: "environmental product declaration",
  drinking_water_approval: "approval for contact with drinking water",
};

// What is wrong; FIXES says what the contractor sends to close it (checks/maf/comments.py).
const TEMPLATES: O = {
  "D1.missing": "The {doc} for {item} is not in the package.",
  "D1.published": "The {doc} for {item} is not in the package; the manufacturer publishes it.",
  "D2.no_match": "The declaration of conformity attached for {covers} matches no product in the MAF.",
  "D2.extra": "The declaration of conformity attached for {covers} matches no product in the MAF.",
  "D3.expired": "{file} expired on {date}.",
  "D3.renew": "{file} is valid until {date}, before delivery.",
  "D4.not_found": "The attachment '{label}' listed in the form is not in the package.",
  "D4.type": "The attachment '{label}' ({file}) is in fact {doc}.",
  "V1.below": "The duty point in the data sheet for {item} does not reach the MAF requirement: {got}.",
  "V1.missing": "The data sheet for {item} does not show the duty point the MAF asks for.",
  "V2.below": "The maximum working pressure of {item} ({got}) is below the required {req}.",
  "V2.missing": "The maximum working pressure of {item} is not stated.",
  "V3.outside": "The liquid temperature range of {item} ({got}) does not reach the {req} required.",
  "V3.missing": "The liquid temperature range of {item} is not stated.",
  "H1.missing": "No document approves {item} for contact with drinking water.",
  "H1.ask": "No approval for contact with drinking water (aviz sanitar) names {item}.",
  "E1.hrs": "The heat recovery efficiency of {item} ({got} %) is below the {req} % minimum of Regulation (EU) 1253/2014.",
  "E1.sfp": "SFPint of {item} ({got}) exceeds SFPint_limit ({req}).",
  "E1.filter": "The filter warning for {item} is not confirmed.",
  "E1.missing": "The {what} of {item} is not stated.",
  "C.CL-01": "The data sheet for {item} does not show the exact model.",
  "C.CL-03": "The MAF does not say where {item} is used.",
  "C.CL-04": "Nothing shows that every component of the BOQ line for {item} is submitted, accessories included.",
  "C.CL-08": "The documents for {item} do not show BMS communication as included in the supply.",
  "C.CL-12": "The electrical data for {item} is incomplete: {missing}.",
  "K1.mismatch": "The DX coil of {item} is selected for {coil}, but {unit} uses {got}.",
  "K1.missing": "The refrigerant of the DX coil of {item} or of {unit} is not stated.",
  "O1.cold": "{item} stands outdoors down to {req} °C, but its {part} works only from {got} °C.",
  "O1.missing": "Where {item} is installed, or the lowest outdoor temperature its parts are rated for, is not stated.",
  "K2.signal": "The controller of {item} sends {coil}, but {unit} takes {got}.",
  "K2.missing": "The control signal between {item} and {unit} is not stated.",
  "K3.pair": "{item} is listed for {got}, not for {unit}.",
  "K3.missing": "Nothing shows that the maker pairs {item} with {unit}.",
  "O2.missing": "The corrosion class (ISO 12944) of the outer casing of {item}, installed outdoors, is not stated.",
  "O2.low": "The outer casing of {item} is {got}; the project asks for at least {req}.",
  "P.rule": "The consultant asks for {item}: {text}.",
  "Q.rule": "The {where} asks for {item}: {text}.",
  "Q.none": "No BOQ position is given for {item}.",
};

// Idea from Concrete Evidence (iaac-maai/AAD_Research_Studio_03, fixes.py), the idea only: their code is AGPL.
const FIXES: O = {
  "D1.missing": "attach the {doc} that names {item}.",
  "D1.published": "attach {where}, p. {page} ({url}).",
  "D2.no_match": "attach the declarations for {items}.",
  "D2.extra": "check the attachment, or remove it.",
  "D3.expired": "send the current version.",
  "D3.renew": "send the renewed version at delivery.",
  "D4.not_found": "attach '{label}'.",
  "D4.type": "attach the document the form announces.",
  "V1.below": "send a selection whose duty point reaches the MAF requirement.",
  "V1.missing": "send the pump curve or selection with the duty point marked: {req}.",
  "V2.below": "send a model rated for at least {req}, or the page that shows it.",
  "V2.missing": "send the data sheet page that states it; the project asks for at least {req}.",
  "V3.outside": "send a model rated for {req}, or the page that shows it.",
  "V3.missing": "send the data sheet page that states it; the project needs {req}.",
  "H1.missing": "attach the approval (aviz sanitar) that names {item}.",
  "H1.ask": "confirm whether it needs one and, if so, attach it.",
  "E1.hrs": "send a selection with at least {req} % heat recovery.",
  "E1.sfp": "send a selection with SFPint at most {req}.",
  "E1.filter": "send the data sheet page that shows the filter warning.",
  "E1.missing": "send the data sheet page that states it.",
  "C.CL-01": "mark the model offered on the data sheet and send it again.",
  "C.CL-03": "write on the form where it is used.",
  "C.CL-04": "list on the form the BOQ position and each of its components, with their data sheets.",
  "C.CL-08": "send the offer or the order code that shows the communication module for the project's protocol in the supply.",
  "C.CL-12": "send the data sheet page that states the {missing}.",
  "K1.mismatch": "send the coil selection for {got}, or an outdoor unit on {coil}, so that both use the same refrigerant.",
  "K1.missing": "send the pages that state the refrigerant of both.",
  "O1.cold": "show how the {part} is protected or housed, or send one rated for {req} °C.",
  "O1.missing": "state on the form where it stands and send the pages with the temperature limits of its parts.",
  "K2.signal": "send the interface that joins the two, or a kit that takes {coil}.",
  "K2.missing": "send the pages that state the signal each side sends and takes.",
  "K3.pair": "send a kit the maker pairs with {unit}, with the maker's table that shows it.",
  "K3.missing": "send the maker's table that pairs them.",
  "O2.missing": "send the page that states it.",
  "O2.low": "send a casing of at least {req}, or the page that shows it.",
  "P.rule": "send the page or the offer that shows it.",
  "Q.rule": "show it in the submittal, with its page.",
  "Q.none": "write on the form the BOQ position it answers.",
};

const TITLES: O = {
  "D1.missing": "No {doc}", "D1.published": "No {doc}",
  "D2.no_match": "Declaration names other products", "D2.extra": "Declaration names other products",
  "D3.expired": "Certificate has expired", "D3.renew": "Certificate runs out before delivery",
  "D4.not_found": "Listed attachment is missing", "D4.type": "Attachment is not what the form says",
  "V1.below": "Duty point not reached", "V1.missing": "Duty point not shown",
  "V2.below": "Working pressure too low", "V2.missing": "Working pressure not stated",
  "V3.outside": "Liquid temperature outside the project range", "V3.missing": "Liquid temperature range not stated",
  "H1.missing": "No approval for drinking water", "H1.ask": "Drinking water approval: needed?",
  "E1.hrs": "Heat recovery below the minimum", "E1.sfp": "SFPint above the limit",
  "E1.filter": "Filter warning not confirmed", "E1.missing": "{What} not stated",
  "C.CL-01": "Exact model not marked on the data sheet", "C.CL-03": "Where it is used is not stated",
  "C.CL-04": "BOQ components not confirmed", "C.CL-08": "BMS not shown as included",
  "K1.mismatch": "Refrigerant differs: {coil} coil, {got} outdoor unit", "K1.missing": "Refrigerant not stated",
  "O1.cold": "{Part} not rated for the outdoor cold", "O1.missing": "Outdoor installation not stated",
  "K2.signal": "Control signal not accepted by the kit", "K2.missing": "Control signal not stated",
  "K3.pair": "DX kit not listed for the outdoor unit", "K3.missing": "Kit and outdoor unit pairing not shown",
  "O2.missing": "Casing corrosion class not stated", "O2.low": "Casing corrosion class too low",
  "P.rule": "Consultant's rule: {text}",
  "Q.rule": "BOQ asks: {text}", "Q.none": "No BOQ line found", "Q.unread": "BOQ line not read yet",
  "C.CL-12": "{Missing} not stated",
};

function readable(params: O): O {
  const out = { ...params };
  if (has(out, "doc_type")) out.doc = get(DOC_NAMES, out.doc_type, out.doc_type);
  if (has(out, "missing")) {
    out.missing = out.missing.replaceAll("_", " ");
    out.Missing = capitalize(out.missing);
  }
  if (has(out, "part")) out.Part = capitalize(str(out.part));
  if (has(out, "what")) out.What = capitalize(str(out.what));
  return out;
}

const openVerdict = (r: O) => ["flag", "unclear"].includes(r.result === "unclear" ? r.would_be : r.result);

export function title(r: O): string | null {
  const template = typeof r.code === "string" ? get(TITLES, r.code) : null;
  if (!template || !openVerdict(r)) return null;
  const text = format(template, readable(r.params));
  return get(r.params, "close") ? `${text} (to confirm: close to the limit)` : text;
}

export function comment(r: O): string | null {
  const template = typeof r.code === "string" ? get(TEMPLATES, r.code) : null;
  if (!openVerdict(r) || !template) return null;
  const params = readable(r.params);
  let text = format(template, params);
  // READ_MARGIN: a reading too close to the limit to decide
  if (get(r.params, "close")) text += ` The value as read is less than ${str(r.params.close)} short of the limit; please confirm it on the data sheet.`;
  const pages = (r.sources ?? []).filter((s: string) => s.includes(", p. "));   // a page to open, not only a file name
  if (pages.length) text += ` See ${pages.join("; ")}.`;
  return `${text} To close: ${format(get(FIXES, r.code), params)}`;
}

// ---------------------------------------------------------------- checks.py

const DECL = "eu_declaration_of_conformity";
const MAF_STAGES = ["maf", "maf_and_delivery"];
export const DOC_LABELS: O = {
  data_sheet: "data sheet", [DECL]: "EU declaration of conformity", declaration_of_performance: "declaration of performance",
  product_certificate: "product certificate", other_certificate: "other certificate", selection_report: "selection report",
  epd: "environmental product declaration (EPD)", drinking_water_approval: "approval for contact with drinking water",
  declaration_quality_certificate_guarantee: "declaration of performance or conformity, quality certificate and guarantee",
  reception_documents: "reception documents (supply documents, guarantee, conformity and CE marking)",
  manufacturer_guarantee_and_conformity: "manufacturer's guarantee and conformity documents",
};

export interface Ctx {
  location: string; review_date: string; delivery_date: string; requirements: O; rules: Rules; family_docs: O[];
  checklist: O[]; library: O; consultant: O[]; sustainability: O[] | null; refrigerant_gwp: O[] | null;
}

interface ResultArgs { item?: unknown; doc?: unknown; rules?: string[]; code?: string | null; params?: O; blocking?: boolean; close?: boolean }

function result(check: string, verdict: string, reason: string, inputs: O[] = [], a: ResultArgs = {}): O {
  const sources = new Set(inputs.filter((i) => truthy(get(i, "source"))).map((i) => `${str(i.source)}, p. ${str(i.page)}`));
  if (inputs.length <= 3) for (const i of inputs) if (has(i, "file")) sources.add(i.file);
  const r: O = {
    check, item: a.item ?? null, doc: a.doc ?? null, result: verdict, would_be: verdict, reason, rules: [...(a.rules ?? [])],
    code: a.code ?? null, params: a.params ?? {}, blocking: a.blocking ?? false, sources: [...sources].sort(),
  };
  // AGENTS.md rule 3: pass or flag only on verified inputs; otherwise unclear until someone verifies.
  if ((verdict === "pass" || verdict === "flag") && inputs.some((i) => get(i, "status") !== "verified")) r.result = "unclear";
  // A value only read, short of its limit by less than READ_MARGIN: too close to decide from a reading, so a question
  // for the reviewer, not a rejection. Once a person confirms the value, the flag stands (checks.py result).
  if (a.close && verdict === "flag" && r.result === "unclear") {
    r.would_be = "unclear";
    r.reason += `; less than ${pct(READ_MARGIN)} short of the limit as read: too close to decide, check the data sheet`;
    r.params = { ...r.params, close: pct(READ_MARGIN) };
  }
  return r;
}

// Luca, 14 Dec 2026: how far short of a limit a value read by the AI may be and still be a question, not a rejection
// (idea from Concrete Evidence, whose photo readings that miss a limit by less than their measured error go to an engineer)
export const READ_MARGIN = 0.05;
const pct = (f: number) => `${Math.round(f * 100)}%`;

// True when a value is off its limit by no more than READ_MARGIN of the limit (checks.py near)
const near = (got: number, limit: number) => limit !== 0 && Math.abs(limit - got) <= READ_MARGIN * Math.abs(limit) + 1e-9;

const norm = (text: unknown) => str(text).toUpperCase().replace(/[^A-Z0-9]/g, "");

const COVERING = ["exact model", "range table row", "range"];
const MARKED = ["exact model", "range table row"];

function matches(doc: O, item: O): O[] {
  if (has(doc, "matches")) return doc.matches.filter((m: O) => m.item === item.id && COVERING.includes(m.kind));
  const names = [item.model, get(item, "range")].filter(truthy).map(norm);
  if (get(doc, "covers", []).map(norm).some((c: string) => c && names.some((n) => n.includes(c)))) {
    return [{ item: item.id, kind: "exact model", status: get(doc, "status", "extracted") }];
  }
  return [];
}

const labelOf = (item: O) => (truthy(item.model) ? item.model : truthy(get(item, "name")) ? item.name : item.id);
const covers = (doc: O, item: O) => matches(doc, item).length > 0;
const withMatches = (docs: O[], item: O) => [...docs, ...docs.flatMap((d) => matches(d, item))];
const NOT_RECORDED = () => ({ value: null, unit: null, status: "unclear", note: "not recorded" });
const val = (item: O, key: string): O => (truthy(get(item.values, key)) ? item.values[key] : NOT_RECORDED());
const hasValue = (v: O) => v.value !== null && v.value !== undefined && v.value !== "";
// A single number: "76/73" or "1x3.50; 1x4.30" read as text is not compared, so its check stays unclear
const isNum = (v: O) => typeof v.value === "number";

function fmt(v: O) {
  const text = `${str(v.value)} ${truthy(v.unit) ? str(v.unit) : ""}`.trim();
  return truthy(get(v, "source")) ? `${text} (${str(v.source)}, p. ${str(v.page)})` : text;
}

const label = (docType: string) => get(DOC_LABELS, docType, typeof docType === "string" ? docType.replaceAll("_", " ") : docType);

// ---------------------------------------------------------------- D: documents

function d1(pkg: O, ctx: Ctx) {
  const out: O[] = [];
  for (const item of pkg.items) {
    const rows = documentsFor(ctx.family_docs, ctx.location, item.family, MAF_STAGES);
    if (!rows.length) {
      out.push(result("D1", "unclear", `no documents are listed yet for the family ${str(item.family)}; check its documents by hand`, [], { item: item.id }));
    }
    for (const row of rows) {
      const ids = activeIds(row.rule_id, ctx.rules, ctx.review_date);
      if (!ids.length) continue;
      const found = pkg.documents.filter((d: O) => d.doc_type === row.document && covers(d, item));
      const blocking = row.document === "data_sheet";
      if (found.length) {
        out.push(result("D1", "pass", `${label(row.document)}: ${join(", ", found.map((d: O) => d.file))}`, withMatches(found, item),
          { item: item.id, rules: ids, blocking }));
      } else out.push(missingDocument(pkg, ctx, item, row.document, ids, blocking));
    }
  }
  return out;
}

const sameBrand = (entry: O, item: O) => norm(entry.brand) === norm(item.brand);

function missingDocument(pkg: O, ctx: Ctx, item: O, docType: string, ids: string[], blocking: boolean) {
  let reason = `no ${label(docType)} names ${str(item.model)}`;
  const params = { item: labelOf(item), doc_type: docType };
  const published = ctx.library.documents.filter((e: O) => e.doc_type === docType && sameBrand(e, item) && covers(e, item));
  const searched = ctx.library.not_found.filter((e: O) => e.doc_type === docType && sameBrand(e, item) && covers(e, item));
  if (published.length) {
    const e = published[0];
    reason += `; the manufacturer publishes one, left out of the package: ${str(e.title)}, p. ${str(e.page)} (${str(e.url)})`;
    if (truthy(get(e, "notes"))) reason += `. Note: ${str(e.notes)}`;
    return result("D1", "flag", reason, [...pkg.documents, ...published], {
      item: item.id, rules: ids, code: "D1.published", params: { ...params, where: e.title, page: e.page, url: e.url }, blocking,
    });
  }
  if (searched.length) reason += `; not found on the manufacturer's site either (searched ${str(searched[0].searched_on)})`;
  return result("D1", "flag", reason, pkg.documents, { item: item.id, rules: ids, code: "D1.missing", params, blocking });
}

function d2(pkg: O, ctx: Ctx) {
  const need = pkg.items.filter((i: O) => documentsFor(ctx.family_docs, ctx.location, i.family, MAF_STAGES).some((r) => r.document === DECL));
  const decls = pkg.documents.filter((d: O) => d.doc_type === DECL);
  const without = need.filter((i: O) => !decls.some((d: O) => covers(d, i))).map(labelOf);
  const ids = activeIds("EU-MACH-DOC;EU-MACH-REG;EU-LVD-DOC", ctx.rules, ctx.review_date);
  const out: O[] = [];
  for (const d of decls) {
    const named = pkg.items.filter((i: O) => covers(d, i));
    if (named.length) {
      const inputs = [d, ...named.flatMap((i: O) => matches(d, i))];
      out.push(result("D2", "pass", `${str(d.file)} names ${join(", ", named.map((i: O) => i.model))}`, inputs, { doc: d.file, rules: ids }));
      continue;
    }
    let reason = `${str(d.file)} names ${join(", ", d.covers)}, none of the submitted items`;
    if (without.length) reason += `; items without a declaration: ${join(", ", without)}`;
    out.push(result("D2", "flag", reason, [d], {
      doc: d.file, rules: ids, code: without.length ? "D2.no_match" : "D2.extra",
      params: { covers: join(", ", d.covers), items: join(", ", without) },
    }));
  }
  return out;
}

const DATED_TYPES = [DECL, "declaration_of_performance", "product_certificate", "other_certificate"];

function d3(pkg: O, ctx: Ctx) {
  const review = ctx.review_date, delivery = ctx.delivery_date;
  const out: O[] = [];
  for (const d of pkg.documents) {
    if (!truthy(d.valid_until)) {
      if (DATED_TYPES.includes(d.doc_type)) out.push(result("D3", "info", `${str(d.file)}: no expiry date printed`, [], { doc: d.file, rules: ["CL-02"] }));
      continue;
    }
    let until: string;
    try {
      until = isoDate(d.valid_until);
    } catch { // left as printed ("2026-06", "30.06.2026", 2026): a person reads it
      out.push(result("D3", "unclear", `${str(d.file)}: the expiry date ${repr(d.valid_until)} is not a full date; read it on the document`,
        [], { doc: d.file, rules: ["CL-02"] }));
      continue;
    }
    const params = { file: d.file, doc_type: d.doc_type, date: dotted(until) };
    const a = { doc: d.file, rules: ["CL-02"] };
    if (until < review) {
      out.push(result("D3", "flag", `${str(d.file)} expired on ${until}, before the review date ${review}`, [d], { ...a, code: "D3.expired", params }));
    } else if (until < delivery) {
      out.push(result("D3", "flag", `${str(d.file)} is valid until ${until}, before the delivery date ${delivery}: renew before delivery`,
        [d], { ...a, code: "D3.renew", params }));
    } else out.push(result("D3", "pass", `${str(d.file)} is valid until ${until}`, [d], a));
  }
  return out;
}

const LABEL_TYPES = [["aviz sanitar", "drinking_water_approval"], [" ft ", "data_sheet"], ["fisa tehnica", "data_sheet"], ["declara", DECL],
  ["raport", "selection_report"], ["certificat", "product_certificate"], ["tuv", "product_certificate"], ["eurovent", "product_certificate"]];

function expectedType(attachmentLabel: string) {
  const text = ` ${attachmentLabel.toLowerCase()} `;
  return LABEL_TYPES.find(([word]) => text.includes(word))?.[1] ?? null;
}

function d4(pkg: O) {
  const out: O[] = [];
  for (const a of pkg.form.attachments_listed) {
    const docs = pkg.documents.filter((d: O) => d.listed_as === a.label);
    if (!docs.length) {
      out.push(result("D4", "flag", `'${str(a.label)}' is listed in the form but not in the package`, pkg.documents,
        { code: "D4.not_found", params: { label: a.label } }));
    }
    const expected = expectedType(a.label);
    for (const d of docs) {
      if (expected === null) {
        out.push(result("D4", "unclear", `label '${str(a.label)}' not recognised; check ${str(d.file)} by hand`, [], { doc: d.file }));
      } else if (d.doc_type === expected) {
        out.push(result("D4", "pass", `${str(d.file)}: ${label(d.doc_type)}, as listed`, [d], { doc: d.file }));
      } else {
        out.push(result("D4", "flag", `'${str(a.label)}' announces a ${label(expected)}; ${str(d.file)} is in fact: ${label(d.doc_type)}`, [d],
          { doc: d.file, code: "D4.type", params: { label: a.label, file: d.file, doc_type: d.doc_type } }));
      }
    }
  }
  for (const d of pkg.documents) {
    if (!truthy(d.listed_as)) out.push(result("D4", "info", `${str(d.file)} is in the package but not listed in the form`, [], { doc: d.file }));
  }
  return out;
}

// ---------------------------------------------------------------- V and E: values

const DUTY_PAIRS = [["duty_flow", "flow"], ["duty_head", "head"], ["duty_airflow_supply", "airflow_supply"], ["duty_airflow_extract", "airflow_extract"]];
// Every unit RightFit compares, as printed, with what it measures and its factor to that measure's base unit
// (checks.py UNITS): values in different spellings or units of the same measure compare after conversion.
const UNITS: [string, Record<string, number>][] = [
  ["flow", { "m3/h": 1.0, "m³/h": 1.0, "mc/h": 1.0, mch: 1.0, "m3/ora": 1.0, "mc/ora": 1.0, "mc/oră": 1.0, "l/s": 3.6, "l/sec": 3.6, "l/min": 0.06, "l/h": 0.001 }],
  // a pump's head and a pressure are one measure: 1 bar = 10 mCA (Luca, 14 Dec 2026)
  ["pressure", { bar: 1.0, mbar: 0.001, kpa: 0.01, mpa: 10.0, pa: 0.00001, m: 0.1, mca: 0.1, mwc: 0.1, mh2o: 0.1, mcolapa: 0.1 }],
  ["power", { kw: 1.0, w: 0.001 }],
  ["voltage", { v: 1.0, kv: 1000.0 }],
  ["current", { a: 1.0 }],
  ["frequency", { hz: 1.0 }],
  ["mass", { kg: 1.0, t: 1000.0 }],
  ["temperature", { "°c": 1.0, "ºc": 1.0, c: 1.0 }],
  ["sound", { "db(a)": 1.0, dba: 1.0, db: 1.0 }],
  ["percent", { "%": 1.0 }],
];
const AMOUNT = /(?<![\d.,])([-+]?\d+(?:[.,]\d+)?)\s*(?:(\.\.+|-|\u2013|\u00f7|\/)\s*([-+]?\d+(?:[.,]\d+)?))?\s*([a-wyzA-WYZ\u00b0\u00ba%][a-zA-Z0-9\u00b0\u00ba\u00b3\u0103\/%().]*)?/g;
const PN = /\bPN\s*(\d+(?:[.,]\d+)?)(?:\s*[-\u2013/]\s*(\d+(?:[.,]\d+)?))?/gi;
type Amount = [number, number, string];

function measure(unit: unknown): [string, number] | null {
  let u = String(unit ?? "").trim().toLowerCase().replace(/ /g, "").replace(/\./g, "").replace(/[,;]+$/, "");
  if (u.endsWith(")") && !u.includes("(")) u = u.slice(0, -1); // "(400 V)": the bracket closes the text, not the unit
  for (const [name, units] of UNITS) if (Object.hasOwn(units, u)) return [name, units[u]];
  return null;
}

const toNumber = (n: string) => Number(n.replace(",", "."));

// The amounts a value gives, each [low, high, measure] in the measure's base unit (checks.py amounts)
export function amounts(value: unknown, unit?: unknown): Amount[] {
  if (value === null || value === undefined || typeof value === "boolean" || value === "") return [];
  if (typeof value === "number") {
    const m = measure(unit);
    return m ? [[value * m[1], value * m[1], m[0]]] : [];
  }
  const text = String(value), out: Amount[] = [];
  for (const [, lo, hi] of text.matchAll(PN)) {
    const a = toNumber(lo), b = toNumber(hi ?? lo);
    out.push([Math.min(a, b), Math.max(a, b), "pressure"]);
  }
  for (const [, lo, sep, hi, u] of text.replace(PN, " ").matchAll(AMOUNT)) {
    const m = u ? measure(u) : measure(unit);
    if (!m) continue;
    const a = toNumber(lo) * m[1], b = toNumber(hi ?? lo) * m[1];
    if (sep === "/") out.push([a, a, m[0]], [b, b, m[0]]);
    else out.push([Math.min(a, b), Math.max(a, b), m[0]]);
  }
  return out;
}

// pass, missing or unclear (checks.py compare_amounts, Luca 14 Dec 2026): "=" passes when a range or one of the
// values covers it; a flow or a pressure asked exactly passes when the data sheet gives at least as much; ">=" and
// "<=" pass when any part of the range reaches the limit
export function compareAmounts(all: Amount[], asked: Amount, operator: string): string {
  const got = all.filter((g) => g[2] === asked[2]);
  if (!got.length) return "unclear";
  const a = asked[0], eps = 1e-9;
  if (operator === "=" && (asked[2] === "flow" || asked[2] === "pressure")) operator = ">=";
  if (operator === "=") return got.some(([lo, hi]) => lo - eps <= a && a <= hi + eps) ? "pass" : "missing";
  const lo = Math.min(...got.map((g) => g[0])), hi = Math.max(...got.map((g) => g[1]));
  if (operator === ">=") return hi >= a - eps ? "pass" : "missing";
  return lo <= a + eps ? "pass" : "missing";
}

// True when a reading that misses a limit is within READ_MARGIN of it (checks.py short_by).
// shortcut: only ">=" and "<=" (and a flow or pressure asked exactly); an exact "=" on other measures is never close.
function shortBy(all: Amount[], asked: Amount, operator: string): boolean {
  const got = all.filter((g) => g[2] === asked[2]);
  if (operator === "=" && (asked[2] === "flow" || asked[2] === "pressure")) operator = ">=";
  if (!got.length || (operator !== ">=" && operator !== "<=")) return false;
  return near(operator === ">=" ? Math.max(...got.map((g) => g[1])) : Math.min(...got.map((g) => g[0])), asked[0]);
}

const LENGTH_MM: Record<string, number> = { mm: 1.0, cm: 10.0, m: 1000.0 };

// The sides of a size in mm, in the order printed ("7080 x 1080 x 2240", unit "mm (L x W x H)") (checks.py sides)
function sides(value: unknown, unit: unknown): number[] {
  const u = str(unit ?? "").match(/^\s*(mm|cm|m)\b/) ?? str(value).match(/\d\s*(mm|cm|m)\b/);
  if (!u) return [];
  return [...str(value).matchAll(/\d+(?:[.,]\d+)?/g)].map(([n]) => toNumber(n) * LENGTH_MM[u[1]]);
}

// Each side of the product against the limit asked: one limit for every side, or three side by side (checks.py compare_sides)
function compareSides(got: number[], asked: number[], operator: string): string {
  if (got.length !== 3 || (asked.length !== 1 && asked.length !== 3)) return "unclear";
  const limits = asked.length === 1 ? [asked[0], asked[0], asked[0]] : asked;
  const ok = (g: number, a: number) => (operator === ">=" ? g >= a - 1e-9 : operator === "<=" ? g <= a + 1e-9 : Math.abs(g - a) <= 1e-9);
  return got.every((g, i) => ok(g, limits[i])) ? "pass" : "missing";
}

// The one amount a reading gives, or null (none, several, or a range)
function single(v: O): Amount | null {
  const got = hasValue(v) ? amounts(v.value, v.unit) : [];
  return got.length === 1 && got[0][0] === got[0][1] ? got[0] : null;
}

function tolerance(ctx: Ctx) {
  const rule = ctx.rules.get("ENG-DUTY-TOL");
  return rule && truthy(rule.value) ? float(rule.value) / 100 : 0.0;
}

function v1(pkg: O, ctx: Ctx) {
  const tol = tolerance(ctx), out: O[] = [];
  for (const item of pkg.items) {
    const ok: string[] = [], short: string[] = [], missing: string[] = [], inputs: O[] = [], wanted: string[] = [], gaps: boolean[] = [];
    for (const [needKey, gotKey] of DUTY_PAIRS) {
      const need = val(item, needKey), got = val(item, gotKey);
      if (!hasValue(need)) continue;
      inputs.push(need, got);
      const g = single(got), n = single(need);
      if (!g || !n || g[2] !== n[2] || !["flow", "pressure"].includes(g[2])) {
        missing.push(gotKey);
        wanted.push(`${gotKey.replaceAll("_", " ")} ${fmt({ ...need, source: null })}`);
        continue;
      }
      const text = `${gotKey} ${fmt(got)} for ${fmt(need)}`;
      const enough = g[0] >= n[0] * (1 - tol);
      (enough ? ok : short).push(text);
      if (!enough) gaps.push(near(g[0], n[0] * (1 - tol)));
    }
    if (!inputs.length) continue;
    const params = { item: labelOf(item), got: short.join("; "), req: wanted.join("; ") };
    const a = { item: item.id, rules: ["ENG-DUTY-TOL"] };
    if (missing.length) out.push(result("V1", "unclear", `not found in the data sheet: ${missing.join(", ")}`, [], { ...a, code: "V1.missing", params }));
    else if (short.length) out.push(result("V1", "flag", `below the form's duty: ${short.join("; ")}`, inputs, { ...a, code: "V1.below", params, close: gaps.every(Boolean) }));
    else out.push(result("V1", "pass", `meets the form's duty: ${ok.join("; ")}`, inputs, a));
  }
  return out;
}

function v2(pkg: O, ctx: Ctx) {
  const need = get(ctx.requirements, "pressure_bar"), out: O[] = [];
  for (const item of pkg.items) {
    if (item.family !== "pump") continue;
    const pn = val(item, "max_pressure");
    const params = { item: labelOf(item), got: fmt(pn), req: `${str(need)} bar` };
    const a = { item: item.id, rules: ["CL-05"] };
    if (need === null) {
      out.push(result("V2", "info", `no requirement given; data sheet: ${hasValue(pn) ? fmt(pn) : "not found"}`, [], a));
    } else if (!(single(pn)?.[2] === "pressure") && !isNum(pn)) {
      out.push(result("V2", "unclear", `maximum working pressure not found as a number (${hasValue(pn) ? fmt(pn) : str(at(pn, "note"))})`, [], { ...a, code: "V2.missing", params }));
    } else {
      const got = single(pn)?.[2] === "pressure" ? single(pn)![0] : pn.value; // a bare number is bar
      out.push(result("V2", compare(got, ">=", need) ? "pass" : "flag", `${fmt(pn)} for ${str(need)} bar required`, [pn],
        { ...a, code: "V2.below", params, close: near(got, need) }));
    }
  }
  return out;
}

const TEMP_RANGE = /([-+]?\d+(?:[.,]\d+)?)\s*\.\.\s*([-+]?\d+(?:[.,]\d+)?)/;

function tempRange(v: O): [number, number] | null {
  const m = hasValue(v) && v.unit === "°C" ? str(v.value).match(TEMP_RANGE) : null;
  if (m) return [float(m[1].replace(",", ".")), float(m[2].replace(",", "."))];
  // as printed otherwise ("0 .. 40 °C" with no unit of its own): the one temperature range it gives
  const spans = (hasValue(v) ? amounts(v.value, v.unit) : []).filter(([lo, hi, what]) => what === "temperature" && lo < hi);
  return spans.length === 1 ? [spans[0][0], spans[0][1]] : null;
}

const DHW = ["dhw_circulation", "dhw_charging"];

function v3(pkg: O, ctx: Ctx) {
  const needs = get(ctx.requirements, "liquid_temp_c", {}), out: O[] = [];
  for (const item of pkg.items) {
    if (item.family !== "pump") continue;
    const got = val(item, "liquid_temp_range"), application = val(item, "application");
    if (application.value !== null && typeof application.value === "object") throw typeError(`unhashable type: '${typeName(application.value)}'`);
    let need: [number | null, number] | null = typeof application.value === "string" ? get(needs, application.value) : null;
    const have = tempRange(got);
    let rules = ["ANY-PRACTICE-LIQUID-TEMP"];
    if (need === null && DHW.includes(application.value)) {
      const law = rulesFor(ctx.rules, ctx.location, item.family, "value.dhw_temp", ctx.review_date);
      if (law.length) [need, rules] = [[null, Math.max(...law.map((r) => float(r.value)))], law.map((r) => r.rule_id)];
    }
    const req = need === null ? "" : need[0] === null ? `at least ${g(need[1])} °C` : `${str(need[0])} .. ${str(need[1])} °C`;
    const params = { item: labelOf(item), got: fmt(got), req };
    if (need === null) {
      out.push(result("V3", "info", `no project temperature given; data sheet: ${hasValue(got) ? fmt(got) : "not found"}`, [], { item: item.id, rules }));
    } else if (have === null) {
      out.push(result("V3", "unclear", `liquid temperature range not found (${truthy(get(got, "note")) ? str(got.note) : fmt(got)})`, [],
        { item: item.id, rules, code: "V3.missing", params }));
    } else {
      const ok = (need[0] === null || have[0] <= need[0]) && have[1] >= need[1];
      out.push(result("V3", ok ? "pass" : "flag", `${fmt(got)} for ${req} required`, [got, application],
        { item: item.id, rules, code: "V3.outside", params }));
    }
  }
  return out;
}

const noRule = (check: string, item: O, what: string) => result(check, "unclear", `no rule for this location (${what})`, [], { item: item.id });

const missingValue = (check: string, item: O, what: string, v: O) =>
  result(check, "unclear", `${what} not found (${hasValue(v) ? `read as ${fmt(v)}, not a single number` : truthy(get(v, "note")) ? str(v.note) : "no note"})`, [],
    { item: item.id, code: `${check}.missing`, params: { item: labelOf(item), what } });

function e1(pkg: O, ctx: Ctx) {
  const out: O[] = [];
  for (const item of pkg.items) {
    if (item.family !== "ahu") continue;
    const rules = (topic: string) => rulesFor(ctx.rules, ctx.location, "ahu", topic, ctx.review_date);
    const kind = val(item, "hrs_type"), eff = val(item, "hrs_efficiency");
    const runAround = hasValue(kind) && str(kind.value).toLowerCase().includes("run around");
    const hrs = rules("ahu.hrs_efficiency").filter((r) => r.rule_id.endsWith("-RAC") === runAround);
    if (!hrs.length) out.push(noRule("E1", item, "heat recovery"));
    else if (!isNum(eff)) out.push(missingValue("E1", item, "heat recovery efficiency", eff));
    else {
      const limit = Math.max(...hrs.map((r) => float(r.value)));
      out.push(result("E1", compare(eff.value, ">=", limit) ? "pass" : "flag", `heat recovery ${fmt(eff)}, at least ${g(limit)} % required`,
        [eff, kind], { item: item.id, rules: hrs.map((r) => r.rule_id), code: "E1.hrs", params: { item: labelOf(item), got: eff.value, req: g(limit) } }));
    }

    const sfp = val(item, "sfp_int"), limit = val(item, "sfp_int_limit");
    const sfpRules = rules("ahu.sfp_int");
    if (!sfpRules.length) out.push(noRule("E1", item, "SFPint"));
    else if (!(isNum(sfp) && isNum(limit))) out.push(missingValue("E1", item, "SFPint and SFPint_limit", !isNum(sfp) ? sfp : limit));
    else {
      out.push(result("E1", compare(sfp.value, "<=", limit.value) ? "pass" : "flag", `SFPint ${fmt(sfp)}, limit ${fmt(limit)}`, [sfp, limit],
        { item: item.id, rules: sfpRules.map((r) => r.rule_id), code: "E1.sfp", params: { item: labelOf(item), got: sfp.value, req: limit.value } }));
    }

    const warning = val(item, "filter_warning"), fwRules = rules("ahu.filter_warning");
    if (!fwRules.length) out.push(noRule("E1", item, "filter warning"));
    else if (!hasValue(warning)) out.push(missingValue("E1", item, "filter warning", warning));
    else {
      out.push(result("E1", warning.value === true ? "pass" : "flag", `filter warning: ${fmt(warning)}`, [warning],
        { item: item.id, rules: fwRules.map((r) => r.rule_id), code: "E1.filter", params: { item: labelOf(item) } }));
    }
  }
  return out;
}

// ---------------------------------------------------------------- C: checklist

type Verdict = [string, string, O[], O];

function cl01(item: O, pkg: O): Verdict {
  const sheets = pkg.documents.filter((d: O) => d.doc_type === "data_sheet" && covers(d, item));
  const marked = sheets.flatMap((d: O) => matches(d, item).filter((m) => MARKED.includes(m.kind)).map((m) => [d, m]));
  if (marked.length) {
    const [d, m] = marked[0];
    return ["pass", `${str(m.kind)} in ${str(d.file)}`, [d, m], {}];
  }
  if (sheets.length) return ["missing", `${str(sheets[0].file)} covers only the range; the model is not marked`, withMatches(sheets, item), {}];
  return ["missing", "no data sheet names the model", pkg.documents, {}];
}

function cl03(item: O): Verdict {
  const used = val(item, "used_for");
  return hasValue(used) ? ["pass", used.value, [used], {}] : ["missing", "not filled in the form", [used], {}];
}

function cl04(item: O, pkg: O, ctx: Ctx): Verdict {
  const boq = truthy(get(pkg, "boq")) ? pkg.boq : {};
  if (truthy(get(boq, item.id))) return ["info", "what the BOQ line asks is checked under Q", [], {}];
  if (!truthy(get(ctx.requirements, "boq"))) return ["unclear", "no BOQ line given", [], {}];
  return ["unclear", "BOQ comparison not built yet; check by hand", [], {}];
}

// A pump with no controller of its own needs a separate control panel, and its BMS link and starting method come
// with that panel (Luca, 9 Dec 2026): no integrated controller, and not a single-phase pump with its own float switch.
function needsPanel(item: O) {
  if (item.family !== "pump" || val(item, "controller_included").value === true) return false;
  const voltage = val(item, "voltage").value;
  const threePhase = str(truthy(voltage) ? voltage : "").trim().startsWith("3");
  return !(val(item, "float_switch").value === true && !threePhase);
}

const PANEL = "no controller of its own, so it needs a separate control panel";

function cl08(item: O): Verdict {
  const included = val(item, "bms_included"), protocol = val(item, "bms_protocol");
  if (included.value === true) return ["pass", `included: ${fmt(protocol)}`, [included], {}];
  if (needsPanel(item)) return ["info", `${PANEL}; BMS comes with the panel (see the control panel rule)`, [included], {}];
  const seen = hasValue(protocol) ? `${str(protocol.value)}; ` : "";
  return ["unclear", `${seen}not stated as included (${truthy(get(included, "note")) ? str(included.note) : "no note"})`, [included], {}];
}

function cl12(item: O): Verdict {
  const keys = ["voltage", "power", "starting_method"];
  const panel = needsPanel(item);
  const gaps = keys.filter((k) => !hasValue(val(item, k)) && !(k === "starting_method" && panel));
  const inputs = keys.map((k) => val(item, k));
  if (gaps.length) return ["unclear", `not stated: ${gaps.join(", ")}`, inputs, { missing: gaps.join(", ") }];
  if (!hasValue(val(item, "starting_method"))) return ["info", `${PANEL}; the starting method comes with the panel`, inputs, {}];
  return ["pass", keys.map((k) => `${k} ${fmt(val(item, k))}`).join("; "), inputs, {}];
}

const CHECKLIST: Record<string, (item: O, pkg: O, ctx: Ctx) => Verdict> = {
  "CL-01": cl01, "CL-02": () => ["info", "see D3", [], {}], "CL-03": cl03, "CL-04": cl04, "CL-08": cl08,
  "CL-11": () => ["info", "see R", [], {}], "CL-12": cl12,
};

function cChecklist(pkg: O, ctx: Ctx) {
  const out: O[] = [];
  for (const item of pkg.items) {
    for (const row of ctx.checklist) {
      if (!forFamily(row.family, item.family)) continue;
      const check = get(CHECKLIST, row.id, (): Verdict => ["unclear", "no automatic check yet; check by hand", [], {}]);
      let [verdict, reason, inputs, params] = check(item, pkg, ctx) as Verdict; // eslint-disable-line prefer-const
      if (verdict === "missing") verdict = row.if_missing.toLowerCase();
      const variant = get(params, "variant", "");
      params = { ...params };
      delete params.variant;
      out.push(result("C", verdict, `${str(row.id)} ${str(row.item)}: ${str(reason)} (register ${str(row.source_rows)})`, inputs, {
        item: item.id, rules: [row.id], code: `C.${str(row.id)}${str(variant)}`, params: { item: labelOf(item), ...params }, blocking: row.blocking === "yes",
      }));
    }
  }
  return out;
}

const DRINKING_WATER = ["booster", ...DHW];

function h1(pkg: O, ctx: Ctx) {
  const out: O[] = [];
  for (const item of pkg.items) {
    const application = val(item, "application");
    if (!DRINKING_WATER.includes(application.value)) continue;
    const ids = rulesFor(ctx.rules, ctx.location, item.family, "doc.drinking_water", ctx.review_date).map((r) => r.rule_id);
    if (!ids.length) {
      out.push(noRule("H1", item, "approval for contact with drinking water"));
      continue;
    }
    const found = pkg.documents.filter((d: O) => d.doc_type === "drinking_water_approval" && covers(d, item));
    if (found.length) {
      out.push(result("H1", "pass", `approved for drinking water: ${join(", ", found.map((d: O) => d.file))}`,
        [...withMatches(found, item), application], { item: item.id, rules: ids }));
    } else if (application.value === "booster") { // Luca, 14 Dec 2026: for a booster set a question, not a problem
      out.push(result("H1", "unclear", `no approval for contact with drinking water names ${str(item.model)} (it is used as a ${str(application.value)}); ask whether one is needed`,
        [application], { item: item.id, rules: ids, code: "H1.ask", params: { item: labelOf(item) } }));
    } else {
      out.push(result("H1", "flag", `no approval for contact with drinking water names ${str(item.model)} (it is used as a ${str(application.value)})`,
        [application], { item: item.id, rules: ids, code: "H1.missing", params: { item: labelOf(item) } }));
    }
  }
  return out;
}

// ---------------------------------------------------------------- P: the consultant's rules

type Kind = (item: O, pkg: O, rule: O) => [string, string, O[]];

const brand: Kind = (item, _pkg, rule) => {
  const allowed = rule.value.split(";").filter((b: string) => b.trim()).map(norm);
  const ok = allowed.some((a: string) => norm(item.brand).includes(a));
  return [ok ? "pass" : "missing", `brand ${str(item.brand)}; accepted: ${rule.value.replaceAll(";", ", ")}`, []];
};

// A class or word asked, as printed or inside a longer text: "IE3" in "IE3 premium efficiency" (checks.py same_word)
const sameWord = (text: unknown, asked: unknown) => norm(text) === norm(asked) || str(text).split(/[\s,;/()]+/).map(norm).includes(norm(asked));

const value: Kind = (item, _pkg, rule) => {
  const v = val(item, rule.field);
  if (rule.field === "dimensions" && [">=", "<=", "="].includes(rule.operator)) {
    const verdict = compareSides(hasValue(v) ? sides(v.value, v.unit) : [], sides(rule.value, rule.unit), rule.operator);
    return [verdict, `dimensions: ${hasValue(v) ? fmt(v) : "not found"}; asked: ${str(rule.operator)} ${str(rule.value)} ${str(rule.unit)}`.trimEnd(), verdict !== "unclear" ? [v] : []];
  }
  const asked = truthy(rule.unit) ? amounts(rule.value, rule.unit) : [];
  const got = hasValue(v) && asked.length ? amounts(v.value, v.unit) : [];
  if (asked.length && got.length) { // numbers with units, in any spelling or unit of the same measure, ranges included
    let verdict = compareAmounts(got, asked[0], rule.operator);
    if (verdict === "missing" && shortBy(got, asked[0], rule.operator)) verdict = "close"; // the caller asks instead of flagging, while only read
    return [verdict, `${fmt(v)}; asked: ${str(rule.operator)} ${str(rule.value)} ${str(rule.unit)}`.trimEnd(), verdict !== "unclear" ? [v] : []];
  }
  const isNumber = typeof v.value === "number";
  if (!hasValue(v) || (truthy(v.unit) ? v.unit : "") !== rule.unit || (rule.operator !== "=" && !isNumber)) {
    return ["unclear", `${rule.field.replaceAll("_", " ")}: ${hasValue(v) ? fmt(v) : "not found"}`, []];
  }
  let ok: boolean;
  if (rule.operator === "=") ok = sameWord(v.value, rule.value);
  else if (rule.operator === ">=" || rule.operator === "<=") ok = compare(v.value, rule.operator, float(rule.value));
  else throw keyError(rule.operator);
  const close = !ok && rule.operator !== "=" && near(v.value, float(rule.value));
  return [ok ? "pass" : close ? "close" : "missing", `${fmt(v)}; asked: ${str(rule.operator)} ${str(rule.value)} ${str(rule.unit)}`.trimEnd(), [v]];
};

const document: Kind = (item, pkg, rule) => {
  const found = pkg.documents.filter((d: O) => d.doc_type === rule.field && covers(d, item));
  if (found.length) return ["pass", `${label(rule.field)}: ${join(", ", found.map((d: O) => d.file))}`, withMatches(found, item)];
  return ["missing", `no ${label(rule.field)} names ${str(item.model)}`, pkg.documents];
};

const included: Kind = (item, _pkg, rule) => {
  const fields: string[] = rule.field.split("|");
  if (!fields.some((k) => has(item.values, k))) {
    return ["unclear", `no reading of ${rule.field.replaceAll("|", " or ").replaceAll("_", " ")}; check by hand`, []];
  }
  const readings = fields.map((k) => val(item, k));
  const yes = readings.filter((r) => r.value === true);
  if (yes.length) return ["pass", `included: ${fmt(yes[0])}`, yes];
  // red only when a document shows something wrong; a sheet that does not say is a question (checks.py _included)
  return ["unclear", "not stated as included", readings];
};

export const KINDS: Record<string, Kind> = { brand, value, document, included, reminder: () => ["info", "check by hand", []] };

function pConsultant(pkg: O, ctx: Ctx) {
  const out: O[] = [];
  for (const item of pkg.items) {
    for (const rule of ctx.consultant) {
      if (rule.active !== "yes" || !forFamily(rule.family, item.family)) continue;
      const application = val(item, "application");
      if (truthy(rule.application) && !rule.application.split(";").includes(application.value)) continue;
      let [verdict, reason, inputs] = at(KINDS, rule.kind)(item, pkg, rule) as [string, string, O[]];
      const close = verdict === "close";
      if (close) verdict = "missing";
      if ((verdict === "missing" || verdict === "unclear") && rule.effect === "info") verdict = "info"; // an info rule only informs
      else if (verdict === "missing") verdict = "flag";
      // a new list: for a missing document, inputs is the package's own list of documents
      if (truthy(rule.application)) inputs = [...inputs, application];
      out.push(result("P", verdict, `the consultant asks: ${str(rule.text)}; ${reason}`, inputs, {
        item: item.id, rules: [rule.rule_id], code: "P.rule", params: { item: labelOf(item), text: rule.text }, blocking: rule.effect === "C", close,
      }));
    }
  }
  return out;
}

// ---------------------------------------------------------------- Q: the BOQ line

const ESTIMATES = ["power"];

function qBoq(pkg: O) {
  const links = get(pkg, "boq"), out: O[] = [];
  if (links === null) return out;
  for (const item of pkg.items) {
    const link = get(links, item.id);
    if (!truthy(link)) {
      out.push(result("Q", "unclear", "no line of the BOQ has this product's duty under the form's BOQ code", [],
        { item: item.id, code: "Q.none", params: { item: labelOf(item) } }));
      continue;
    }
    let where = `BOQ ${str(link.sheet)}, row ${str(link.row)}`;
    if (get(link, "how") === "text") where += " (matched by text only; check it is the right line)";
    if (get(link, "requirements") === null) {
      out.push(result("Q", "unclear", `${where}: what the line asks has not been read yet`, [],
        { item: item.id, code: "Q.unread", params: { item: labelOf(item), where } }));
      continue;
    }
    for (let ask of link.requirements) {
      const line = { value: ask.quote, status: get(link, "status", "extracted"), source: link.file, page: where };
      if (ask.kind === "included" && !ask.field.split("|").every((f: string) => f.endsWith("_included") || f.endsWith("_switch"))) {
        ask = { ...ask, kind: "reminder" };
      }
      let [verdict, reason, inputs] = at(KINDS, ask.kind)(item, pkg, ask) as [string, string, O[]];
      const close = verdict === "close";
      if (verdict === "missing" || close) verdict = "flag";
      if (ask.kind === "value" && ESTIMATES.includes(ask.field)) [verdict, reason] = ["info", `the designer's estimate, not a limit; ${reason}`];
      out.push(result("Q", verdict, `${where} asks: ${str(ask.text)} ("${str(ask.quote)}"); ${reason}`, [...inputs, line], {
        item: item.id, code: "Q.rule", params: { item: labelOf(item), text: ask.text, where }, close,
      }));
    }
  }
  return out;
}

// ---------------------------------------------------------------- R: location reminders

function rReminders(pkg: O, ctx: Ctx) {
  const out: O[] = [];
  for (const row of ctx.family_docs) {
    if (row.when !== "delivery" || !(at(CHAINS, ctx.location) as string[]).includes(row.jurisdiction)) continue;
    const models = pkg.items.filter((i: O) => forFamily(row.family, i.family)).map(labelOf);
    if (models.length) {
      out.push(result("R", "info", `at delivery: ${label(row.document)} for ${join(", ", models)}`, [],
        { rules: activeIds(row.rule_id, ctx.rules, ctx.review_date) }));
    }
  }
  return out;
}

// ---------------------------------------------------------------- G: sustainability (info only)

const EPM1 = /ePM1\s*(\d+)\s*%/gi;
const MERV = /MERV\s*(\d+)/gi;

function asNumber(v: O): number | null {
  try {
    return float(str(v.value).replaceAll(",", "."));
  } catch {
    return null;
  }
}

function refrigerantValues(item: O): (O | null)[] | null {
  if (item.family === "ahu") {
    const ref = val(item, "dx_refrigerant");
    return hasValue(ref) ? [ref, val(item, "dx_gwp"), val(item, "dx_odp"), null] : null;
  }
  if (item.family === "outdoor_unit") return [val(item, "refrigerant"), val(item, "gwp"), val(item, "odp"), val(item, "refrigerant_charge")];
  return null;
}

type Sus = (item: O, pkg: O, ctx: Ctx) => [string, string, O[]];

const sus1: Sus = (item) => {
  const v = val(item, "filter_supply");
  if (!hasValue(v)) return ["missing", "supply filter class not stated", [v]];
  const text = str(v.value);
  const epm1 = [...text.matchAll(EPM1)].map((m) => Number(m[1])), merv = [...text.matchAll(MERV)].map((m) => Number(m[1]));
  if (!epm1.length && !merv.length) return ["unclear", `${text}: not an ISO 16890 or MERV class, compare by hand`, [v]];
  const met = (epm1.length && Math.max(...epm1) >= 50) || (merv.length && Math.max(...merv) >= 13);
  return [met ? "met" : "not met", text, [v]];
};

const sus2: Sus = (item) => {
  const [ref, , odp] = refrigerantValues(item) as O[];
  if (!hasValue(odp)) return ["missing", `${str(ref.value)}: ODP not stated`, [ref, odp]];
  return [asNumber(odp) === 0 ? "met" : "not met", `${str(ref.value)}: ODP ${str(odp.value)}`, [ref, odp]];
};

function lookedUpGwp(name: unknown, ctx: Ctx): [number | null, number | null] {
  const rows = ctx.refrigerant_gwp;
  if (rows === null) return [null, null]; // online, a project imported before the table existed
  return [gwp(name, rows), gwp(name, rows, false)];
}

const sus3: Sus = (item, _pkg, ctx) => {
  const [ref, gwpValue] = refrigerantValues(item) as O[];
  if (!hasValue(gwpValue)) {
    const [counted, wouldBe] = lookedUpGwp(ref.value, ctx);
    if (counted !== null) return [counted <= 10 ? "met" : "not met", `${str(ref.value)}: GWP ${g(counted)} ${SOURCE_LABEL}`, [ref]];
    if (wouldBe !== null) {
      return ["missing", `${str(ref.value)}: GWP not stated; the regulation table gives ${g(wouldBe)} once Luca confirms the table`, [ref, gwpValue]];
    }
    return ["missing", `${str(ref.value)}: GWP not stated`, [ref, gwpValue]];
  }
  const n = asNumber(gwpValue);
  if (n === null) return ["unclear", `${str(ref.value)}: GWP '${str(gwpValue.value)}' is not a number`, [ref, gwpValue]];
  return [n <= 10 ? "met" : "not met", `${str(ref.value)}: GWP ${str(gwpValue.value)}${n <= 10 ? "" : ", so BREEAM's DELC calculation is needed"}`, [ref, gwpValue]];
};

const sus4: Sus = (item) => {
  const names = ["refrigerant", "GWP", "ODP", "charge"];
  const values = refrigerantValues(item)!;
  const gaps = names.filter((_, i) => values[i] !== null && !hasValue(values[i]!));
  const present = values.filter((v): v is O => v !== null);
  if (gaps.length) return ["missing", `not stated: ${gaps.join(", ")}`, present];
  return ["met", "all stated", present];
};

const sus5: Sus = (item, pkg, ctx) => {
  const inPackage = pkg.documents.filter((d: O) => d.doc_type === "epd" && covers(d, item));
  if (inPackage.length) return ["met", `EPD in the package: ${str(inPackage[0].file)}`, inPackage];
  const published = ctx.library.documents.filter((e: O) => e.doc_type === "epd" && sameBrand(e, item) && covers(e, item));
  if (published.length) return ["met", `the maker publishes an EPD: ${str(published[0].title)}`, published];
  return ["missing", "no EPD in the package or the library", []];
};

const SUSTAINABILITY: Record<string, Sus> = { "SUS-1": sus1, "SUS-2": sus2, "SUS-3": sus3, "SUS-4": sus4, "SUS-5": sus5 };
const REFRIGERANT_ROWS = ["SUS-2", "SUS-3", "SUS-4"];

function gSustainability(pkg: O, ctx: Ctx) {
  const rows = ctx.sustainability;
  if (rows === null) return []; // a project imported online before the table existed
  const out: O[] = [];
  for (const item of pkg.items) {
    for (const row of rows) {
      if (!forFamily(row.family, item.family)) continue;
      if (REFRIGERANT_ROWS.includes(row.id) && refrigerantValues(item) === null) continue;
      const [state, detail, inputs] = at(SUSTAINABILITY, row.id)(item, pkg, ctx);
      out.push(result("G", "info", `${str(row.id)} ${str(row.item)} (${str(row.scheme)}): ${state}, ${detail}`, inputs, {
        item: item.id, rules: [row.id], code: `G.${str(row.id)}`, params: { item: labelOf(item), state, credit: row.credit },
      }));
    }
  }
  return out;
}

// ---------------------------------------------------------------- K and O: refrigerant and outdoor installation

// The AHU's DX coil and the outdoor units that feed it use the same refrigerant (Luca, 9 Dec 2026, F062)
function k1(pkg: O, _ctx: Ctx) {
  const units = pkg.items.filter((i: O) => i.family === "outdoor_unit"), out: O[] = [];
  for (const item of pkg.items) {
    const coil = val(item, "dx_refrigerant");
    if (item.family !== "ahu" || !units.length) continue;
    for (const unit of units) {
      const got = val(unit, "refrigerant");
      const params = { item: labelOf(item), unit: labelOf(unit), coil: coil.value, got: got.value };
      if (!(hasValue(coil) && hasValue(got))) {
        out.push(result("K1", "unclear", "refrigerant of the DX coil or the outdoor unit not found", [coil, got],
          { item: item.id, code: "K1.missing", params }));
        continue;
      }
      out.push(result("K1", norm(coil.value) === norm(got.value) ? "pass" : "flag", `DX coil ${fmt(coil)}, outdoor unit ${fmt(got)}`,
        [coil, got], { item: item.id, code: "K1.mismatch", params }));
    }
  }
  return out;
}

// A unit installed outdoors: each of its parts works down to the project's lowest outdoor temperature (Luca, 9 Dec 2026,
// F041, F066, F080); the project's outdoor_temp_min_c wins over the item's own design_outdoor_temp_min.
function o1(pkg: O, ctx: Ctx) {
  const out: O[] = [];
  for (const item of pkg.items) {
    const where = val(item, "installed_outdoors"), parts = val(item, "component_min_ambient");
    if (item.family !== "ahu") continue;
    if (where.value === false) {
      out.push(result("O1", "info", "installed indoors; parts not checked against outdoor air", [where], { item: item.id }));
      continue;
    }
    let low = val(item, "design_outdoor_temp_min");
    const need = get(ctx.requirements, "outdoor_temp_min_c");
    if (need !== null && need !== undefined) low = { value: need, status: "verified", source: null };
    if (where.value !== true || !hasValue(low) || !hasValue(parts)) {
      out.push(result("O1", "unclear", "where it stands, the lowest outdoor temperature or its parts' limits not found",
        [where, low, parts], { item: item.id, code: "O1.missing", params: { item: labelOf(item) } }));
      continue;
    }
    if (typeof parts.value !== "object") throw new PyError("AttributeError", `'${typeName(parts.value)}' object has no attribute 'items'`);
    for (const [part, minC] of Object.entries(parts.value as O)) {
      const ok = float(minC) <= float(low.value);
      out.push(result("O1", ok ? "pass" : "flag", `${part} works from ${str(minC)} °C; outdoors down to ${str(low.value)} °C`,
        [where, low, parts], { item: item.id, code: "O1.cold", params: { item: labelOf(item), part, got: minC, req: low.value } }));
    }
  }
  return out;
}

// The AHU controller's signal to the DX kit is one the kit accepts (Luca, 9 Dec 2026, F074)
function k2(pkg: O, _ctx: Ctx) {
  const kits = pkg.items.filter((i: O) => i.family === "dx_kit"), out: O[] = [];
  for (const item of pkg.items) {
    if (item.family !== "ahu" || !kits.length) continue;
    const need = val(item, "dx_control_signal");
    for (const kit of kits) {
      const got = val(kit, "control");
      const params = { item: labelOf(item), unit: labelOf(kit), coil: need.value, got: got.value };
      if (!(hasValue(need) && hasValue(got))) {
        out.push(result("K2", "unclear", "the AHU's control signal or the kit's inputs not found", [need, got],
          { item: item.id, code: "K2.missing", params }));
        continue;
      }
      out.push(result("K2", norm(got.value).includes(norm(need.value)) ? "pass" : "flag", `AHU sends ${str(need.value)}; kit takes ${str(got.value)}`,
        [need, got], { item: item.id, code: "K2.signal", params }));
    }
  }
  return out;
}

// The DX kit is listed as compatible with the outdoor unit submitted with it (Luca, issue #36)
function k3(pkg: O, _ctx: Ctx) {
  const units = pkg.items.filter((i: O) => i.family === "outdoor_unit"), out: O[] = [];
  for (const kit of pkg.items) {
    if (kit.family !== "dx_kit") continue;
    const listed = val(kit, "compatible_outdoor_units");
    const models = new Set(str(listed.value || "").split(/[,;/]/).map(norm).filter(Boolean));
    for (const unit of units) {
      const params = { item: labelOf(kit), unit: labelOf(unit), got: listed.value };
      if (!(models.size && unit.model)) {
        out.push(result("K3", "unclear", "the kit's compatible outdoor units or the unit's model not found", [listed],
          { item: kit.id, code: "K3.missing", params }));
        continue;
      }
      out.push(result("K3", models.has(norm(unit.model)) ? "pass" : "flag", `kit pairs with ${fmt(listed)}; unit is ${str(unit.model)}`,
        [listed], { item: kit.id, code: "K3.pair", params }));
    }
  }
  return out;
}

const CORROSION = ["C1", "C2", "C3", "C4", "C5", "CX"]; // ISO 12944-2, mildest first

function corrosionIndex(c: unknown) {
  const n = CORROSION.indexOf(c as string);
  if (n < 0) throw valueError("tuple.index(x): x not in tuple");
  return n;
}

// An AHU installed outdoors states the corrosion class of its outer casing (ISO 12944) and reaches the project's
// corrosion_class_min when one is given (Luca, 9 Dec 2026, F050)
function o2(pkg: O, ctx: Ctx) {
  const out: O[] = [];
  for (const item of pkg.items) {
    const where = val(item, "installed_outdoors"), got = val(item, "casing_corrosion_class");
    if (item.family !== "ahu" || where.value === false) continue;
    const params = { item: labelOf(item), got: got.value, req: get(ctx.requirements, "corrosion_class_min") };
    const found = str(truthy(got.value) ? got.value : "").toUpperCase().match(/C[1-5X]/);
    if (where.value !== true || !found) {
      out.push(result("O2", where.value !== true ? "unclear" : "flag", "outer casing corrosion class not stated", [where, got],
        { item: item.id, code: "O2.missing", params }));
    } else if (truthy(params.req)) {
      const ok = corrosionIndex(found[0]) >= corrosionIndex(params.req);
      out.push(result("O2", ok ? "pass" : "flag", `casing ${str(got.value)}, project asks ${str(params.req)}`, [where, got],
        { item: item.id, code: "O2.low", params }));
    } else {
      out.push(result("O2", "info", `casing ${str(got.value)}; no project class given`, [where, got], { item: item.id }));
    }
  }
  return out;
}

const CHECKS = [d1, d2, d3, d4, v1, v2, v3, e1, h1, cChecklist, pConsultant, qBoq, rReminders, gSustainability, k1, o1, k2, o2, k3];

export function runAll(pkg: O, ctx: Ctx): O[] {
  const results = CHECKS.flatMap((check) => check(pkg, ctx));
  for (const r of results) {
    r.rule_status = Object.fromEntries(r.rules.filter((i: string) => ctx.rules.has(i)).map((i: string) => [i, ctx.rules.get(i)!.status]));
    if (r.check === "P") for (const i of r.rules) r.rule_status[i] = "consultant";
  }
  return results;
}
