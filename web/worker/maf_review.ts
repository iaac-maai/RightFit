// The review of one package and the changes a person makes to it, as RightFit online runs them: a line-by-line port of
// app/review_core.py and app/engine.py (see maf_checks.ts for why, and maf_engine.test.ts for the test that keeps
// the two the same). run() answers what the Python engine (web/engine/) answered, errors included.
import { atQuote } from "./rule_link.ts";
import { DOC_LABELS, KINDS, LABELS, comment, draftStatus, runAll, title, type Ctx } from "./maf_checks.ts";
import {
  type O, PyError, addWeeks, at, capitalize, cut, float, get, has, isoDate, length, repr, stopIteration, str, today, truthy, typeName, valueError, words,
} from "./py.ts";

const CHECK_NAMES: O = {
  D1: "Required documents", D2: "Declaration matches the products", D3: "Certificate in date", D4: "Attachment is what the form says",
  V1: "Duty point", V2: "Pressure rating", V3: "Liquid temperature", E1: "Ecodesign", H1: "Drinking water approval",
  K1: "Refrigerant match", K2: "Control signal", K3: "DX kit pairing", O1: "Outdoor installation", O2: "Casing corrosion",
  C: "Reviewers' checklist", P: "Consultant's rules", Q: "BOQ line", R: "Delivery reminder", G: "Sustainability credits",
};

const VALUE_NAMES: O = {
  used_for: "Used for (form)", duty_flow: "Required flow (form)", duty_head: "Required head (form)",
  duty_airflow_supply: "Required supply airflow (form)", duty_airflow_extract: "Required extract airflow (form)",
  flow: "Flow at the duty point", head: "Head at the duty point", power: "Motor power", max_pressure: "Max working pressure",
  controller_included: "Controller or panel included", bms_included: "BMS module included", bms_protocol: "BMS protocols",
  hrs_type: "Heat recovery type", hrs_efficiency: "Heat recovery efficiency", sfp_int: "SFPint", sfp_int_limit: "SFPint limit",
  gwp: "GWP", seer: "SEER", scop: "SCOP", dx_refrigerant: "DX coil refrigerant", odp: "ODP", dx_gwp: "DX coil refrigerant GWP",
  dx_odp: "DX coil refrigerant ODP", leak_detection: "Refrigerant leak detection",
};

const DECISIONS = ["suggested", "accepted", "rejected"];
const FINDINGS = ["kept", "dismissed"];
const CONSULTANT_FIELDS = ["rule_id", "family", "application", "kind", "field", "operator", "value", "unit", "effect", "text", "source", "added_on", "active"];
const WORDS = /^[a-z0-9_]+(?:[;|][a-z0-9_]+)*$/;

const valueName = (key: string) => get(VALUE_NAMES, key, capitalize(key.replaceAll("_", " ")));

function keyOf(r: O) {
  const key = [r.check, r.item, r.doc, r.rules.join(","), r.code].map(str).join("|");
  return r.code === "Q.rule" ? `${key}|${str(r.params.text)}` : key;
}

function ruleInfo(ruleId: string, status: string, rules: Map<string, O>, checklist: Map<string, O>, consultant: Map<string, O>) {
  if (consultant.size && consultant.has(ruleId)) {
    return { id: ruleId, status: "consultant", text: consultant.get(ruleId)!.text, source: "The consultant's own rule, not a legal requirement", url: "" };
  }
  if (rules.has(ruleId)) {
    const r = rules.get(ruleId)!;
    return { id: ruleId, status, text: r.requirement, source: [r.code, r.clause].filter(truthy).join(" "), url: atQuote(r.source_url, r.quote) };
  }
  const item = checklist.get(ruleId) ?? {};
  return { id: ruleId, status, text: get(item, "item", ""), source: "Past reviewers' comments", url: "" };
}

function newConsultantRule(body: O, rows: O[]) {
  const clean: O = Object.fromEntries(CONSULTANT_FIELDS.map((k) => [k, words(str(truthy(get(body, k)) ? body[k] : "")).join(" ")]));
  const kind = clean.kind, family = clean.family.toLowerCase() || "all";
  if (!has(KINDS, kind)) throw valueError(`kind must be one of ${Object.keys(KINDS).join(", ")}`);
  if (!["B", "C", "info"].includes(clean.effect)) throw valueError("effect must be B, C or info");
  if (!WORDS.test(family) || (clean.application && !WORDS.test(clean.application.toLowerCase()))) {
    throw valueError("family and application are words like pump or circulation;stormwater");
  }
  if (!(length(clean.text) >= 3 && length(clean.text) <= 200)) throw valueError("say in a few words what the rule asks (3 to 200 characters)");
  if (["value", "document", "included"].includes(kind) && !WORDS.test(clean.field)) throw valueError("say which reading or document the rule looks at");
  if (kind === "brand" && !clean.value) throw valueError("give the accepted brands, separated by ;");
  if (kind === "value") {
    if (![">=", "<=", "="].includes(clean.operator)) throw valueError("operator must be >=, <= or =");
    if (clean.operator !== "=") {
      try {
        float(clean.value);
      } catch {
        throw valueError("the limit must be a number, for example 16");
      }
    }
  }
  // Only the fields the kind uses are kept, so a rule reads the way it works.
  const used: string[] = ({ brand: ["value"], value: ["field", "operator", "value", "unit"], document: ["field"], included: ["field"], reminder: [] } as O)[kind];
  for (const k of ["field", "operator", "value", "unit"]) if (!used.includes(k)) clean[k] = "";
  const numbers = rows.map((r) => r.rule_id.slice(3)).filter((n: string) => /^\d+$/.test(n)).map(Number);
  return {
    ...clean, family, application: clean.application.toLowerCase(),
    rule_id: `CR-${String(Math.max(0, ...numbers) + 1).padStart(2, "0")}`,
    source: clean.source || "added on the Rules screen", added_on: today(), active: "yes",
  };
}

// Everything the page shows for one package (review_core.review, with the tables always sent by the site)
export function review(pkg: O, location: string, reviewDate: string | null, deliveryDate: string | null, dismissed: O, boq: unknown, data: O) {
  const form = pkg.form;
  const reviewOn = reviewDate ?? isoDate(form.date);
  const deliveryOn = deliveryDate ?? addWeeks(reviewOn, truthy(form.delivery_weeks) ? form.delivery_weeks : 0);
  const rules = new Map<string, O>(data.rules.map((r: O) => [r.rule_id, r]));
  const ctx: Ctx = {
    location, review_date: reviewOn, delivery_date: deliveryOn, requirements: {}, rules, family_docs: data.family_documents,
    checklist: data.checklist, library: at(data, "library"), consultant: at(data, "consultant"),
    sustainability: get(data, "sustainability"), refrigerant_gwp: get(data, "refrigerant_gwp"),
  };
  const results = runAll(boq === null ? pkg : { ...pkg, boq }, ctx);
  for (const r of results) {
    r.key = keyOf(r);
    r.title = title(r) ?? at(CHECK_NAMES, r.check); // before a dismissal turns the result into a pass
    if (has(dismissed, r.key)) {
      // A finding the reviewer marked "not a problem" counts as OK from here on, with the reason kept.
      r.result = r.would_be = "pass";
      r.dismissed = truthy(dismissed[r.key]) ? dismissed[r.key] : "no reason given";
    }
  }

  const ai: O[] = get(pkg, "ai_findings", []);
  const accepted = ai.filter((f) => f.status === "accepted");
  const [letter, reasons] = draftStatus(results, "would_be", accepted.map((f) => f.title));
  const comments = results.map(comment);
  const rank = (v: string) => (v === "flag" ? 0 : v === "unclear" ? 1 : 2);
  const ordered = results.map((r, i) => [r, comments[i]] as const).sort((a, b) => rank(a[0].would_be) - rank(b[0].would_be));
  const lines = [...new Set([...ordered.map(([, c]) => c).filter(truthy), ...accepted.map((f) => f.suggested_comment)])];
  const number = new Map(lines.map((line, n) => [line, n + 1])); // the comment number in the answer, shown as a delta
  const items = new Map<unknown, O>(pkg.items.map((i: O) => [i.id, i]));
  const itemLabel = new Map<unknown, string>(pkg.items.map((i: O) => [i.id, `${str(i.name)} (${truthy(i.model) ? str(i.model) : "no model on the form"})`]));
  const checklist = new Map<string, O>(data.checklist.map((row: O) => [row.id, row]));
  const consultant = new Map<string, O>(data.consultant.map((row: O) => [row.rule_id, row]));

  // What the AI read on the pages a result points to, for its product
  const evidence = (r: O) => {
    const out: O[] = [];
    for (const i of pkg.items) {
      if (r.item !== null && r.item !== i.id) continue;
      for (const [k, x] of Object.entries(i.values as O)) {
        if (r.sources.includes(`${str(x.source)}, p. ${str(x.page)}`)) {
          out.push({ item: i.id, key: k, what: valueName(k), value: x.value, unit: x.unit, source: x.source, page: x.page, quote: x.quote, status: x.status });
        }
      }
    }
    return out;
  };

  const docs = pkg.documents.map((d: O, n: number) => ({
    no: n + 1, file: d.file, type: get(DOC_LABELS, d.doc_type, d.doc_type), listed_as: d.listed_as, covers: d.covers, issuer: d.issuer,
    issue_date: d.issue_date, valid_until: d.valid_until, pages: d.pages, method: d.method, languages: d.languages, status: d.status, notes: d.notes,
    checked_by: get(d, "checked_by"), confirmed_in: get(d, "confirmed_in"),
    matches: get(d, "matches", []).map((m: O) => ({
      item: m.item, product: itemLabel.has(m.item) ? itemLabel.get(m.item) : m.item, kind: m.kind, page: m.page, quote: m.quote, status: m.status,
    })),
  }));
  const docNo = new Map<unknown, number>(docs.map((d: O) => [d.file, d.no]));

  const outResults = results.map((r, i) => ({
    key: r.key, check: r.check, check_name: CHECK_NAMES[r.check], title: r.title, item: r.item,
    product: itemLabel.get(r.item) ?? null, doc: r.doc, doc_no: docNo.get(r.doc) ?? null,
    verdict: r.would_be, confirmed: r.result === r.would_be, reason: r.reason, sources: r.sources,
    rules: r.rules.map((id: string) => ruleInfo(id, get(r.rule_status, id, "checklist"), rules, checklist, consultant)),
    blocking: r.blocking, comment: comments[i], delta: comments[i] === null ? null : number.get(comments[i]!) ?? null,
    dismissed: get(r, "dismissed"), evidence: evidence(r),
  }));

  const readings = [...pkg.items.flatMap((i: O) => Object.values(i.values)), ...pkg.documents, ...pkg.documents.flatMap((d: O) => get(d, "matches", []))];
  return {
    package: pkg.package, location, review: reviewOn, delivery: deliveryOn,
    form: Object.fromEntries(["form_no", "revision", "date", "delivery_raw", "boq_ref"].map((k) => [k, get(form, k)])),
    status: { letter, label: LABELS[letter], reasons },
    counts: {
      problems: outResults.filter((r) => r.verdict === "flag").length,
      questions: outResults.filter((r) => r.verdict === "unclear").length,
      passed: results.filter((r) => r.result === "pass" && !truthy(get(r, "dismissed"))).length,
      would_pass: results.filter((r) => r.would_be === "pass" && r.result !== "pass" && !truthy(get(r, "dismissed"))).length,
      dismissed: results.filter((r) => truthy(get(r, "dismissed"))).length,
      to_confirm: readings.filter((x: O) => !confirmed(x)).length, readings: readings.length,
      ai_to_decide: ai.filter((f) => f.status === "suggested").length,
    },
    items: [...items.values()].map((i) => ({
      id: i.id, name: i.name, brand: i.brand, model: i.model,
      values: Object.entries(i.values as O).map(([k, x]) => ({ key: k, what: valueName(k), ...x })),
    })),
    documents: docs,
    results: outResults,
    ai_findings: ai.map((f) => ({
      ...f, products: f.items.map((i: unknown) => (itemLabel.has(i) ? itemLabel.get(i) : i)),
      delta: f.status === "accepted" ? number.get(f.suggested_comment) ?? null : null,
    })),
    notes: get(pkg, "notes_for_reviewer", []),
    answer: {
      lines,
      text: `MAF ${str(form.form_no)} rev ${str(form.revision)}: ${LABELS[letter]} (${letter})\n\n`
        + (lines.map((line, n) => `${n + 1}. ${str(line)}`).join("\n") || "No comments."),
    },
  };
}

// ---------------------------------------------------------------- a person's changes

// A person confirmed the reading: as read, or that the documents do not state it (unclear, with checked_by)
const confirmed = (entry: O) => entry.status === "verified" || truthy(get(entry, "checked_by"));

function setVerified(entry: O, verified: boolean, reviewer: string) {
  if (verified === confirmed(entry)) return;
  const hasValue = has(entry, "value") ? ![null, ""].includes(entry.value) : true;
  // a value confirmed as not stated stays unclear (AGENTS.md rule 3), with who confirmed it
  entry.status = verified && hasValue ? "verified" : hasValue ? "extracted" : "unclear";
  entry.checked_by = verified ? reviewer : null;
  entry.verified_on = verified ? today() : null;
  delete entry.confirmed_in;
}

const find = <T>(xs: T[], test: (x: T) => boolean): T => {
  const x = xs.find(test);
  if (x === undefined) throw stopIteration();
  return x;
};

function confirm(pkg: O, targets: O[], reviewer: string) {
  const docs = new Map<unknown, O>(pkg.documents.map((d: O) => [d.file, d]));
  const items = new Map<unknown, O>(pkg.items.map((i: O) => [i.id, i]));
  const of = <K, V>(m: Map<K, V>, k: K) => {
    if (!m.has(k)) throw new PyError("KeyError", repr(k));
    return m.get(k)!;
  };
  for (const t of targets) {
    let entry: O;
    const kind = at(t, "kind");
    if (kind === "value") entry = at(of(items, at(t, "item")).values, at(t, "key"));
    else if (kind === "document") entry = of(docs, at(t, "file"));
    else if (kind === "match") entry = find(get(of(docs, at(t, "file")), "matches", []), (m: O) => m.item === at(t, "item"));
    else throw valueError(`unknown kind ${repr(kind)}`);
    setVerified(entry, truthy(at(t, "verified")), reviewer);
    if (truthy(get(t, "from")) && entry.status === "verified") entry.confirmed_in = cut(str(t.from), 200);
  }
}

function decide(pkg: O, findingId: unknown, status: unknown, note: unknown, reviewer: string) {
  if (!DECISIONS.includes(status as string)) throw valueError(`unknown decision ${repr(status)}`);
  const finding = find(at(pkg, "ai_findings") as O[], (f) => f.id === findingId);
  finding.status = status;
  finding.decided_by = status === "suggested" ? null : reviewer;
  finding.note = truthy(note) ? note : null;
}

function decideFindings(decisions: O, changes: unknown, reviewer: string) {
  if (changes === null || typeof changes !== "object" || Array.isArray(changes)) throw valueError("decisions map a finding's key to the decision");
  for (const [key, change] of Object.entries(changes as O)) {
    if (change === null) delete decisions[key];
    else if (typeof change === "object" && !Array.isArray(change) && FINDINGS.includes(get(change, "decision") as string)) {
      const reason = cut(words(str(truthy(get(change, "reason")) ? change.reason : "")).join(" "), 500) || null;
      decisions[key] = { decision: change.decision, reason, decided_by: reviewer, decided_on: today() };
    } else throw valueError(`unknown decision ${repr(change)}`);
  }
}

const PACKAGE_CHANGES = ["confirm", "decide", "decisions"];
const RULE_CHANGES = ["new_rule", "rule_active"];

function day(text: unknown): string | null {
  if (!truthy(text)) return null;
  try {
    return isoDate(text);
  } catch (e) {
    if (e instanceof PyError && e.name === "ValueError") throw valueError(`a date is written like 2026-03-16, not ${repr(text)}`);
    throw e;
  }
}

// app/engine.py handle(), less the booster tools, which stay with the Python engine
export function handle(body: O): O {
  const data = at(body, "tables");
  const who = cut(words(str(truthy(get(body, "reviewer")) ? body.reviewer : "")).join(" "), 80) || "a reviewer";
  const change: O = truthy(get(body, "change")) ? body.change : {};
  if (typeof change !== "object" || Array.isArray(change)) throw new PyError("AttributeError", `'${typeName(change)}' object has no attribute 'get'`);
  const op = get(change, "op");
  if (op !== null && !PACKAGE_CHANGES.includes(op) && !RULE_CHANGES.includes(op)) throw valueError(`unknown change ${repr(op)}`);
  const out: O = {};
  if (op === "new_rule") {
    const rule = at(change, "rule");
    if (rule === null || typeof rule !== "object" || Array.isArray(rule)) throw new PyError("AttributeError", `'${typeName(rule)}' object has no attribute 'get'`);
    data.consultant.push(newConsultantRule(rule, at(data, "consultant")));
  } else if (op === "rule_active") {
    const rule = find(at(data, "consultant") as O[], (r) => r.rule_id === at(change, "rule_id"));
    rule.active = truthy(at(change, "active")) ? "yes" : "no";
  }
  if (RULE_CHANGES.includes(op)) out.consultant = data.consultant;
  if (!has(body, "pkg")) {
    if (PACKAGE_CHANGES.includes(op)) throw valueError("a change to a package needs the package");
    return out;
  }
  const pkg = body.pkg;
  const decisions: O = truthy(get(body, "decisions")) ? body.decisions : {};
  if (op === "confirm") confirm(pkg, at(change, "targets"), who);
  else if (op === "decide") decide(pkg, at(change, "id"), at(change, "status"), get(change, "note"), who);
  else if (op === "decisions") decideFindings(decisions, at(change, "decisions"), who);
  const dismissed = Object.fromEntries(Object.entries(decisions).filter(([, d]) => at(d, "decision") === "dismissed").map(([k, d]) => [k, at(d, "reason")]));
  const location = truthy(get(body, "location")) ? body.location : "RO";
  const view = review(pkg, location, day(get(body, "review")), day(get(body, "delivery")), dismissed, get(body, "boq"), data);
  return { ...out, pkg, decisions, view: { ...view, decisions } };
}

// What web/engine/entry.py answered: the review, or {error} with the words the site shows
export function run(body: O): O {
  try {
    return handle(body);
  } catch (e) {
    if (e instanceof PyError && e.name === "ValueError") return { error: e.message };
    const name = e instanceof Error ? e.name : "Error";
    return { error: `The request did not fit (${name}: ${e instanceof Error ? e.message : String(e)}).` };
  }
}
