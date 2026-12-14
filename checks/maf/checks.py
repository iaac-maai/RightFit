"""Deterministic MAF checks (spec/features/maf_checker.md, section 6). No AI here.

Each check returns result dicts:
  check     D1, D2, D3, D4, V1, V2, V3, E1, H1, C, P, Q, R or G (sustainability, info only)
  item/doc  what the result is about
  result    pass, flag, unclear or info (what the reviewer sees)
  would_be  the verdict on the values as they are, before anyone verified them
  reason    plain-language reason; rules: the rule or checklist ids behind it
  code, params   used by comments.py to write the draft comment
  blocking  True when a flag here makes the draft status C
"""
import re
from datetime import date

from checks.maf.refrigerants import SOURCE_LABEL, gwp as table_gwp
from checks.maf.rules import CHAINS, active_ids, documents_for, for_family, library, load, rules_for, tables

DECL = "eu_declaration_of_conformity"
MAF_STAGES = ("maf", "maf_and_delivery")
DOC_LABELS = {
    "data_sheet": "data sheet",
    DECL: "EU declaration of conformity",
    "declaration_of_performance": "declaration of performance",
    "product_certificate": "product certificate",
    "other_certificate": "other certificate",
    "selection_report": "selection report",
    "epd": "environmental product declaration (EPD)",
    "drinking_water_approval": "approval for contact with drinking water",
    "declaration_quality_certificate_guarantee": "declaration of performance or conformity, quality certificate "
                                                 "and guarantee",
    "reception_documents": "reception documents (supply documents, guarantee, conformity and CE marking)",
    "manufacturer_guarantee_and_conformity": "manufacturer's guarantee and conformity documents",
}


def context(location, review_date, delivery_date, requirements=None, data=None, lib=None, consultant=None,
            sustainability=None, refrigerant_gwp=None):
    """Everything a check needs besides the package. data = (rules, family_docs, checklist), lib and consultant
    (the consultant's rules) for tests; sustainability and refrigerant_gwp: the rows of those tables when they come
    from elsewhere."""
    rules, family_docs, checklist = data or tables()
    return {"location": location, "review_date": review_date, "delivery_date": delivery_date,
            "requirements": requirements or {}, "rules": rules, "family_docs": family_docs,
            "checklist": checklist, "library": lib if lib is not None else library(),
            "consultant": consultant if consultant is not None else load("consultant_rules.csv"),
            "sustainability": sustainability, "refrigerant_gwp": refrigerant_gwp}


def result(check, verdict, reason, inputs=(), item=None, doc=None, rules=(), code=None, params=None,
           blocking=False, close=False):
    r = {"check": check, "item": item, "doc": doc, "result": verdict, "would_be": verdict, "reason": reason,
         "rules": list(rules), "code": code, "params": params or {}, "blocking": blocking,
         # Where the reviewer can look: pages of the values used, or the documents when there are only a few.
         "sources": sorted({f"{i['source']}, p. {i['page']}" for i in inputs if i.get("source")}
                           | ({i["file"] for i in inputs if "file" in i} if len(inputs) <= 3 else set()))}
    # AGENTS.md rule 3: pass or flag only on verified inputs; otherwise unclear until someone verifies.
    if verdict in ("pass", "flag") and any(i.get("status") != "verified" for i in inputs):
        r["result"] = "unclear"
    # A value only read, short of its limit by less than READ_MARGIN: too close to decide from a reading, so a
    # question for the reviewer, not a rejection. Once a person confirms the value, the flag stands (no tolerance).
    if close and verdict == "flag" and r["result"] == "unclear":
        r["would_be"] = "unclear"
        r["reason"] += f"; less than {READ_MARGIN:.0%} short of the limit as read: too close to decide, check the data sheet"
        r["params"] = {**r["params"], "close": f"{READ_MARGIN:.0%}"}
    return r


# Luca, 14 Dec 2026: how far short of a limit a value read by the AI may be and still be a question, not a rejection
# (idea from Concrete Evidence, whose photo readings that miss a limit by less than their measured error go to an engineer).
READ_MARGIN = 0.05


def near(got, limit):
    """True when a value is off its limit by no more than READ_MARGIN of the limit."""
    return bool(limit) and abs(limit - got) <= READ_MARGIN * abs(limit) + 1e-9


# ---------------------------------------------------------------- helpers

def norm(text):
    return re.sub(r"[^A-Z0-9]", "", str(text).upper())


# How a document can cover a product (ingest/prompts/matching.md). "related" is not covering.
COVERING = ("exact model", "range table row", "range")
MARKED = ("exact model", "range table row")


def matches(doc, item):
    """How the document covers the item, as the AI matched it and the reviewer confirms it.

    Documents the AI hasn't matched yet (library entries, new packages) fall back to comparing text:
    one of the document's covers sits inside the item's model or range.
    """
    if "matches" in doc:
        return [m for m in doc["matches"] if m["item"] == item["id"] and m["kind"] in COVERING]
    names = [norm(n) for n in (item["model"], item.get("range")) if n]   # a missing model or range is not compared
    if any(c and any(c in n for n in names) for c in map(norm, doc.get("covers", []))):
        return [{"item": item["id"], "kind": "exact model", "status": doc.get("status", "extracted")}]
    return []


def label_of(item):
    """How a product is named in results and comments: its model, or its name when the form gives no model."""
    return item["model"] or item.get("name") or item["id"]


def covers(doc, item):
    return bool(matches(doc, item))


def with_matches(docs, item):
    """The documents plus their matches for the item: both must be confirmed before a check passes."""
    return docs + [m for d in docs for m in matches(d, item)]


def val(item, key):
    return item["values"].get(key) or {"value": None, "unit": None, "status": "unclear", "note": "not recorded"}


def has(v):
    return v["value"] not in (None, "")


def is_num(v):
    """A single number: "76/73" or "1x3.50; 1x4.30" read as text is not compared, so its check stays unclear."""
    return isinstance(v["value"], (int, float)) and not isinstance(v["value"], bool)


def fmt(v):
    text = f"{v['value']} {v['unit'] or ''}".strip()
    return f"{text} ({v['source']}, p. {v['page']})" if v.get("source") else text


def label(doc_type):
    return DOC_LABELS.get(doc_type, doc_type.replace("_", " "))


# ---------------------------------------------------------------- D: documents

def d1_required_documents(pkg, ctx):
    """Every document the family needs at MAF stage is present and names the item."""
    out = []
    for item in pkg["items"]:
        rows = documents_for(ctx["family_docs"], ctx["location"], item["family"], MAF_STAGES)
        if not rows:
            # A family the table does not list yet: say so, rather than let the item through unchecked.
            out.append(result("D1", "unclear", f"no documents are listed yet for the family {item['family']}; "
                              "check its documents by hand", item=item["id"]))
        for row in rows:
            ids = active_ids(row["rule_id"], ctx["rules"], ctx["review_date"])
            if not ids:
                continue
            found = [d for d in pkg["documents"] if d["doc_type"] == row["document"] and covers(d, item)]
            # A missing data sheet sends the MAF back (C); a missing declaration is a note (B), as in the register.
            blocking = row["document"] == "data_sheet"
            if found:
                out.append(result("D1", "pass", f"{label(row['document'])}: {', '.join(d['file'] for d in found)}",
                                  with_matches(found, item), item=item["id"], rules=ids, blocking=blocking))
            else:
                out.append(missing_document(pkg, ctx, item, row["document"], ids, blocking))
    return out


def same_brand(entry, item):
    return norm(entry["brand"]) == norm(item["brand"])


def missing_document(pkg, ctx, item, doc_type, ids, blocking):
    """A required document is not in the package. Say whether the manufacturer publishes it (MAF-11)."""
    reason = f"no {label(doc_type)} names {item['model']}"
    params = {"item": label_of(item), "doc_type": doc_type}
    published = [e for e in ctx["library"]["documents"]
                 if e["doc_type"] == doc_type and same_brand(e, item) and covers(e, item)]
    searched = [e for e in ctx["library"]["not_found"]
                if e["doc_type"] == doc_type and same_brand(e, item) and covers(e, item)]
    if published:
        e = published[0]
        reason += f"; the manufacturer publishes one, left out of the package: {e['title']}, p. {e['page']} ({e['url']})"
        if e.get("notes"):
            reason += f". Note: {e['notes']}"
        return result("D1", "flag", reason, pkg["documents"] + published, item=item["id"], rules=ids,
                      code="D1.published", params={**params, "where": e["title"], "page": e["page"], "url": e["url"]},
                      blocking=blocking)
    if searched:
        reason += f"; not found on the manufacturer's site either (searched {searched[0]['searched_on']})"
    return result("D1", "flag", reason, pkg["documents"], item=item["id"], rules=ids, code="D1.missing",
                  params=params, blocking=blocking)


def d2_declarations_match(pkg, ctx):
    """Each declaration names at least one submitted item; name the items left without one."""
    need = [i for i in pkg["items"] if any(r["document"] == DECL for r in
                                           documents_for(ctx["family_docs"], ctx["location"], i["family"], MAF_STAGES))]
    decls = [d for d in pkg["documents"] if d["doc_type"] == DECL]
    without = [label_of(i) for i in need if not any(covers(d, i) for d in decls)]
    ids = active_ids("EU-MACH-DOC;EU-MACH-REG;EU-LVD-DOC", ctx["rules"], ctx["review_date"])
    out = []
    for d in decls:
        named = [i for i in pkg["items"] if covers(d, i)]
        if named:
            inputs = [d] + [m for i in named for m in matches(d, i)]
            out.append(result("D2", "pass", f"{d['file']} names {', '.join(i['model'] for i in named)}", inputs,
                              doc=d["file"], rules=ids))
            continue
        reason = f"{d['file']} names {', '.join(d['covers'])}, none of the submitted items"
        if without:
            reason += f"; items without a declaration: {', '.join(without)}"
        out.append(result("D2", "flag", reason, [d], doc=d["file"], rules=ids,
                          code="D2.no_match" if without else "D2.extra",
                          params={"covers": ", ".join(d["covers"]), "items": ", ".join(without)}))
    return out


DATED_TYPES = {DECL, "declaration_of_performance", "product_certificate", "other_certificate"}


def d3_in_date(pkg, ctx):
    """Certificates are valid on the review date and at delivery."""
    review, delivery = ctx["review_date"], ctx["delivery_date"]
    out = []
    for d in pkg["documents"]:
        if not d["valid_until"]:
            if d["doc_type"] in DATED_TYPES:
                out.append(result("D3", "info", f"{d['file']}: no expiry date printed", doc=d["file"], rules=["CL-02"]))
            continue
        try:
            until = date.fromisoformat(d["valid_until"])
        except (ValueError, TypeError):   # left as printed ("2026-06", "30.06.2026", 2026): a person reads it
            out.append(result("D3", "unclear", f"{d['file']}: the expiry date {d['valid_until']!r} is not a full date; "
                              "read it on the document", doc=d["file"], rules=["CL-02"]))
            continue
        params = {"file": d["file"], "doc_type": d["doc_type"], "date": until.strftime("%d.%m.%Y")}
        if until < review:
            out.append(result("D3", "flag", f"{d['file']} expired on {until}, before the review date {review}",
                              [d], doc=d["file"], rules=["CL-02"], code="D3.expired", params=params))
        elif until < delivery:
            out.append(result("D3", "flag", f"{d['file']} is valid until {until}, before the delivery date "
                                            f"{delivery}: renew before delivery",
                              [d], doc=d["file"], rules=["CL-02"], code="D3.renew", params=params))
        else:
            out.append(result("D3", "pass", f"{d['file']} is valid until {until}", [d], doc=d["file"], rules=["CL-02"]))
    return out


# Words in the form's attachment labels and the document type they announce.
LABEL_TYPES = (("aviz sanitar", "drinking_water_approval"), (" ft ", "data_sheet"), ("fisa tehnica", "data_sheet"), ("declara", DECL),
               ("raport", "selection_report"), ("certificat", "product_certificate"),
               ("tuv", "product_certificate"), ("eurovent", "product_certificate"))


def expected_type(attachment_label):
    text = f" {attachment_label.lower()} "
    return next((t for word, t in LABEL_TYPES if word in text), None)


def d4_documents_as_listed(pkg, ctx):
    """Each listed attachment exists and is the kind of document its label says."""
    out = []
    for a in pkg["form"]["attachments_listed"]:
        docs = [d for d in pkg["documents"] if d["listed_as"] == a["label"]]
        if not docs:
            out.append(result("D4", "flag", f"'{a['label']}' is listed in the form but not in the package",
                              pkg["documents"], code="D4.not_found", params={"label": a["label"]}))
        expected = expected_type(a["label"])
        for d in docs:
            if expected is None:
                out.append(result("D4", "unclear", f"label '{a['label']}' not recognised; check {d['file']} by hand",
                                  doc=d["file"]))
            elif d["doc_type"] == expected:
                out.append(result("D4", "pass", f"{d['file']}: {label(d['doc_type'])}, as listed", [d],
                                  doc=d["file"]))
            else:
                out.append(result("D4", "flag", f"'{a['label']}' announces a {label(expected)}; {d['file']} "
                                                f"is in fact: {label(d['doc_type'])}", [d], doc=d["file"], code="D4.type",
                                  params={"label": a["label"], "file": d["file"], "doc_type": d["doc_type"]}))
    for d in pkg["documents"]:
        if not d["listed_as"]:
            out.append(result("D4", "info", f"{d['file']} is in the package but not listed in the form", doc=d["file"]))
    return out


# ---------------------------------------------------------------- V and E: values

# (what the form asks, what the data sheet gives)
DUTY_PAIRS = (("duty_flow", "flow"), ("duty_head", "head"),
              ("duty_airflow_supply", "airflow_supply"), ("duty_airflow_extract", "airflow_extract"))
# Every unit RightFit compares, as printed, with what it measures and its factor to that measure's base unit. Values
# in different spellings or units of the same measure compare after conversion; other measures never compare.
UNITS = {
    "flow": ({"m3/h": 1.0, "m³/h": 1.0, "mc/h": 1.0, "mch": 1.0, "m3/ora": 1.0, "mc/ora": 1.0, "mc/oră": 1.0,
              "l/s": 3.6, "l/sec": 3.6, "l/min": 0.06, "l/h": 0.001}),
    # a pump's head and a pressure are one measure: 1 bar = 10 mCA (Luca, 14 Dec 2026)
    "pressure": {"bar": 1.0, "mbar": 0.001, "kpa": 0.01, "mpa": 10.0, "pa": 0.00001,
                 "m": 0.1, "mca": 0.1, "mwc": 0.1, "mh2o": 0.1, "mcolapa": 0.1},
    "power": {"kw": 1.0, "w": 0.001},
    "voltage": {"v": 1.0, "kv": 1000.0},
    "current": {"a": 1.0},
    "frequency": {"hz": 1.0},
    "mass": {"kg": 1.0, "t": 1000.0},
    "temperature": {"°c": 1.0, "ºc": 1.0, "c": 1.0},
    "sound": {"db(a)": 1.0, "dba": 1.0, "db": 1.0},
    "percent": {"%": 1.0},
}
AMOUNT = re.compile(r"(?<![\d.,])([-+]?\d+(?:[.,]\d+)?)\s*(?:(\.\.+|-|\u2013|\u00f7|/)\s*([-+]?\d+(?:[.,]\d+)?))?"
                    r"\s*([a-wyzA-WYZ\u00b0\u00ba%][a-zA-Z0-9\u00b0\u00ba\u00b3\u0103/%().]*)?")
PN = re.compile(r"\bPN\s*(\d+(?:[.,]\d+)?)(?:\s*[-\u2013/]\s*(\d+(?:[.,]\d+)?))?", re.I)


def measure(unit):
    """(measure, factor to its base unit) for a unit as printed, or None."""
    u = str(unit or "").strip().lower().replace(" ", "").replace(".", "").rstrip(",;")
    u = u[:-1] if u.endswith(")") and "(" not in u else u   # "(400 V)": the bracket closes the text, not the unit
    return next(((name, units[u]) for name, units in UNITS.items() if u in units), None)


def amounts(value, unit=None):
    """The amounts a value gives, each (low, high, measure) in the measure's base unit: a number with its unit, or
    text as printed ("3 x 380-415 V", "15 m³/h", "PN 10", "230/400 V": two amounts, "5 .. 60 °C": a range). A number
    printed with no unit takes the reading's own unit. Text that names no known unit gives none."""
    if value is None or isinstance(value, bool) or value == "":
        return []
    if isinstance(value, (int, float)):
        m = measure(unit)
        return [(value * m[1], value * m[1], m[0])] if m else []
    text, out = str(value), []
    for lo, hi in PN.findall(text):
        a, b = float(lo.replace(",", ".")), float((hi or lo).replace(",", "."))
        out.append((min(a, b), max(a, b), "pressure"))
    for lo, sep, hi, u in AMOUNT.findall(PN.sub(" ", text)):
        m = measure(u) if u else measure(unit)
        if not m:
            continue
        a, b = float(lo.replace(",", ".")) * m[1], float((hi or lo).replace(",", ".")) * m[1]
        out += [(a, a, m[0]), (b, b, m[0])] if sep == "/" else [(min(a, b), max(a, b), m[0])]
    return out


def compare_amounts(got, asked, operator):
    """pass, missing or unclear: what the reading gives against one asked amount of the same measure (Luca, 14 Dec
    2026). "=" passes when a range or one of the values covers it; a flow or a pressure asked exactly passes when the
    data sheet gives at least as much. ">=" and "<=" pass when any part of the range reaches the limit."""
    got = [g for g in got if g[2] == asked[2]]
    if not got:
        return "unclear"
    a, eps = asked[0], 1e-9
    if operator == "=" and asked[2] in ("flow", "pressure"):
        operator = ">="
    if operator == "=":
        return "pass" if any(lo - eps <= a <= hi + eps for lo, hi, _ in got) else "missing"
    lo, hi = min(g[0] for g in got), max(g[1] for g in got)
    if operator == ">=":
        return "pass" if hi >= a - eps else "missing"
    return "pass" if lo <= a + eps else "missing"


def short_by(got, asked, operator):
    """True when a reading that misses a limit is within READ_MARGIN of it (see near).
    shortcut: only ">=" and "<=" (and a flow or pressure asked exactly); an exact "=" on other measures is never close."""
    got = [g for g in got if g[2] == asked[2]]
    if operator == "=" and asked[2] in ("flow", "pressure"):
        operator = ">="
    if not got or operator not in (">=", "<="):
        return False
    return near(max(g[1] for g in got) if operator == ">=" else min(g[0] for g in got), asked[0])


LENGTH_MM = {"mm": 1.0, "cm": 10.0, "m": 1000.0}


def sides(value, unit):
    """The sides of a size in mm, in the order printed ("7080 x 1080 x 2240", unit "mm (L x W x H)"), or []."""
    u = re.match(r"\s*(mm|cm|m)\b", str(unit or "")) or re.search(r"\d\s*(mm|cm|m)\b", str(value))
    if not u:
        return []
    return [float(n.replace(",", ".")) * LENGTH_MM[u.group(1)] for n in re.findall(r"\d+(?:[.,]\d+)?", str(value))]


def compare_sides(got, asked, operator):
    """Each side of the product against the limit asked (Luca, 14 Dec 2026): one limit for every side, or three limits
    side by side. "=" is an exact size."""
    if len(got) != 3 or len(asked) not in (1, 3):
        return "unclear"
    limits = asked * 3 if len(asked) == 1 else asked
    check = {">=": lambda g, a: g >= a - 1e-9, "<=": lambda g, a: g <= a + 1e-9, "=": lambda g, a: abs(g - a) <= 1e-9}
    return "pass" if all(check[operator](g, a) for g, a in zip(got, limits)) else "missing"


def single(v):
    """The one amount a reading gives, or None (none, several, or a range)."""
    got = amounts(v["value"], v.get("unit")) if has(v) else []
    return got[0] if len(got) == 1 and got[0][0] == got[0][1] else None


def tolerance(ctx):
    """ENG-DUTY-TOL in %, as a fraction. Empty until Luca sets it, so the comparison is exact."""
    rule = ctx["rules"].get("ENG-DUTY-TOL")
    return float(rule["value"]) / 100 if rule and rule["value"] else 0.0


def v1_duty_point(pkg, ctx):
    """The data sheet's duty point meets the form's duty."""
    tol, out = tolerance(ctx), []
    for item in pkg["items"]:
        ok, short, missing, inputs, wanted, gaps = [], [], [], [], [], []
        for need_key, got_key in DUTY_PAIRS:
            need, got = val(item, need_key), val(item, got_key)
            if not has(need):
                continue
            inputs += [need, got]
            g, n = single(got), single(need)
            if not g or not n or g[2] != n[2] or g[2] not in ("flow", "pressure"):
                missing.append(got_key)
                wanted.append(f"{got_key.replace('_', ' ')} {fmt({**need, 'source': None})}")   # what the contractor must show
                continue
            text = f"{got_key} {fmt(got)} for {fmt(need)}"
            enough = g[0] >= n[0] * (1 - tol)
            (ok if enough else short).append(text)
            if not enough:
                gaps.append(near(g[0], n[0] * (1 - tol)))
        if not inputs:
            continue
        params = {"item": label_of(item), "got": "; ".join(short), "req": "; ".join(wanted)}
        if missing:
            out.append(result("V1", "unclear", f"not found in the data sheet: {', '.join(missing)}", item=item["id"],
                              rules=["ENG-DUTY-TOL"], code="V1.missing", params=params))
        elif short:
            out.append(result("V1", "flag", f"below the form's duty: {'; '.join(short)}", inputs, item=item["id"],
                              rules=["ENG-DUTY-TOL"], code="V1.below", params=params,
                              close=all(gaps)))
        else:
            out.append(result("V1", "pass", f"meets the form's duty: {'; '.join(ok)}", inputs, item=item["id"],
                              rules=["ENG-DUTY-TOL"]))
    return out


def v2_pressure(pkg, ctx):
    """Maximum working pressure at least the required pressure (bar), when a requirement is given."""
    need, out = ctx["requirements"].get("pressure_bar"), []
    for item in pkg["items"]:
        if item["family"] != "pump":
            continue
        pn = val(item, "max_pressure")
        params = {"item": label_of(item), "got": fmt(pn), "req": f"{need} bar"}
        if need is None:
            seen = fmt(pn) if has(pn) else "not found"
            out.append(result("V2", "info", f"no requirement given; data sheet: {seen}", item=item["id"],
                              rules=["CL-05"]))
        elif not (single(pn) and single(pn)[2] == "pressure") and not is_num(pn):
            out.append(result("V2", "unclear", f"maximum working pressure not found as a number ({fmt(pn) if has(pn) else pn['note']})", item=item["id"],
                              rules=["CL-05"], code="V2.missing", params=params))
        else:
            got = single(pn)[0] if single(pn) and single(pn)[2] == "pressure" else pn["value"]   # a bare number is bar
            verdict = "pass" if got >= need else "flag"
            out.append(result("V2", verdict, f"{fmt(pn)} for {need} bar required", [pn], item=item["id"],
                              rules=["CL-05"], code="V2.below", params=params, close=near(got, need)))
    return out


# "5 .. 60" or "-10 .. +120", as the data sheets print the range.
TEMP_RANGE = re.compile(r"([-+]?\d+(?:[.,]\d+)?)\s*\.\.\s*([-+]?\d+(?:[.,]\d+)?)")


def temp_range(v):
    """(low, high) in °C from a reading like '5 .. 60', or None when it can't be read."""
    m = TEMP_RANGE.search(str(v["value"])) if has(v) and v["unit"] == "°C" else None
    if m:
        return tuple(float(x.replace(",", ".")) for x in m.groups())
    # as printed otherwise ("0 .. 40 °C", "-10...+110 °C" with no unit of its own): the one temperature range it gives
    spans = [(lo, hi) for lo, hi, what in (amounts(v["value"], v.get("unit")) if has(v) else []) if what == "temperature" and lo < hi]
    return spans[0] if len(spans) == 1 else None


# Pumps that move domestic hot water (Luca, 12 Nov 2026): the recirculation pump, and the pump between the hot water
# store and its heat exchanger. They carry drinking water, and the law sets the temperature they must take.
DHW = ("dhw_circulation", "dhw_charging")


def v3_liquid_temperature(pkg, ctx):
    """The pump's liquid temperature range covers the project's range for its application; for hot water pumps
    with no project range, at least the temperature the location's hot water rules ask for."""
    needs, out = ctx["requirements"].get("liquid_temp_c", {}), []
    for item in pkg["items"]:
        if item["family"] != "pump":
            continue
        got, application = val(item, "liquid_temp_range"), val(item, "application")
        need, have = needs.get(application["value"]), temp_range(got)
        rules = ["ANY-PRACTICE-LIQUID-TEMP"]
        if need is None and application["value"] in DHW:
            law = rules_for(ctx["rules"], ctx["location"], item["family"], "value.dhw_temp", ctx["review_date"])
            if law:
                need, rules = (None, max(float(r["value"]) for r in law)), [r["rule_id"] for r in law]
        req = "" if need is None else (f"at least {need[1]:g} °C" if need[0] is None else f"{need[0]} .. {need[1]} °C")
        params = {"item": label_of(item), "got": fmt(got), "req": req}
        if need is None:
            seen = fmt(got) if has(got) else "not found"
            out.append(result("V3", "info", f"no project temperature given; data sheet: {seen}", item=item["id"],
                              rules=rules))
        elif have is None:
            out.append(result("V3", "unclear", f"liquid temperature range not found ({got.get('note') or fmt(got)})",
                              item=item["id"], rules=rules, code="V3.missing", params=params))
        else:
            ok = (need[0] is None or have[0] <= need[0]) and have[1] >= need[1]
            out.append(result("V3", "pass" if ok else "flag", f"{fmt(got)} for {req} required", [got, application],
                              item=item["id"], rules=rules, code="V3.outside", params=params))
    return out


def no_rule(check, item, what):
    return result(check, "unclear", f"no rule for this location ({what})", item=item["id"])


def missing_value(check, item, what, v):
    seen = f"read as {fmt(v)}, not a single number" if has(v) else v.get("note") or "no note"
    return result(check, "unclear", f"{what} not found ({seen})", item=item["id"],
                  code=f"{check}.missing", params={"item": label_of(item), "what": what})


def e1_ecodesign(pkg, ctx):
    """Ecodesign of ventilation units, Regulation (EU) 1253/2014: heat recovery, SFPint, filter warning."""
    out = []
    for item in pkg["items"]:
        if item["family"] != "ahu":
            continue

        def rules(topic):
            return rules_for(ctx["rules"], ctx["location"], "ahu", topic, ctx["review_date"])

        kind, eff = val(item, "hrs_type"), val(item, "hrs_efficiency")
        run_around = has(kind) and "run around" in str(kind["value"]).lower()
        # Run around coils have their own, lower limit (rule ids ending in -RAC).
        hrs = [r for r in rules("ahu.hrs_efficiency") if r["rule_id"].endswith("-RAC") == run_around]
        if not hrs:
            out.append(no_rule("E1", item, "heat recovery"))
        elif not is_num(eff):
            out.append(missing_value("E1", item, "heat recovery efficiency", eff))
        else:
            limit = max(float(r["value"]) for r in hrs)  # the strictest value wins
            out.append(result("E1", "pass" if eff["value"] >= limit else "flag",
                              f"heat recovery {fmt(eff)}, at least {limit:g} % required", [eff, kind],
                              item=item["id"], rules=[r["rule_id"] for r in hrs], code="E1.hrs",
                              params={"item": label_of(item), "got": eff["value"], "req": f"{limit:g}"}))

        sfp, limit = val(item, "sfp_int"), val(item, "sfp_int_limit")
        sfp_rules = rules("ahu.sfp_int")
        if not sfp_rules:
            out.append(no_rule("E1", item, "SFPint"))
        elif not (is_num(sfp) and is_num(limit)):
            out.append(missing_value("E1", item, "SFPint and SFPint_limit", sfp if not is_num(sfp) else limit))
        else:
            out.append(result("E1", "pass" if sfp["value"] <= limit["value"] else "flag",
                              f"SFPint {fmt(sfp)}, limit {fmt(limit)}", [sfp, limit], item=item["id"],
                              rules=[r["rule_id"] for r in sfp_rules], code="E1.sfp",
                              params={"item": label_of(item), "got": sfp["value"], "req": limit["value"]}))

        warning, fw_rules = val(item, "filter_warning"), rules("ahu.filter_warning")
        if not fw_rules:
            out.append(no_rule("E1", item, "filter warning"))
        elif not has(warning):
            out.append(missing_value("E1", item, "filter warning", warning))
        else:
            out.append(result("E1", "pass" if warning["value"] is True else "flag",
                              f"filter warning: {fmt(warning)}", [warning], item=item["id"],
                              rules=[r["rule_id"] for r in fw_rules], code="E1.filter",
                              params={"item": label_of(item)}))
    return out


# ---------------------------------------------------------------- C: checklist

def _cl01(item, pkg, ctx):
    sheets = [d for d in pkg["documents"] if d["doc_type"] == "data_sheet" and covers(d, item)]
    marked = [(d, m) for d in sheets for m in matches(d, item) if m["kind"] in MARKED]
    if marked:
        d, m = marked[0]
        return "pass", f"{m['kind']} in {d['file']}", [d, m], {}
    if sheets:
        # The register returned a data sheet for a whole range with nothing marked (R01).
        return "missing", f"{sheets[0]['file']} covers only the range; the model is not marked", \
            with_matches(sheets, item), {}
    return "missing", "no data sheet names the model", pkg["documents"], {}


def _cl03(item, pkg, ctx):
    used = val(item, "used_for")
    return ("pass", used["value"], [used], {}) if has(used) else ("missing", "not filled in the form", [used], {})


def _cl04(item, pkg, ctx):
    if (pkg.get("boq") or {}).get(item["id"]):
        return "info", "what the BOQ line asks is checked under Q", [], {}
    if not ctx["requirements"].get("boq"):
        return "unclear", "no BOQ line given", [], {}
    return "unclear", "BOQ comparison not built yet; check by hand", [], {}


def needs_panel(item):
    """A pump with no controller of its own needs a separate control panel, and its BMS link and starting
    method come with that panel (Luca, 9 Dec 2026): no integrated controller, and not a single-phase pump
    with its own float switch."""
    if item["family"] != "pump" or val(item, "controller_included")["value"] is True:
        return False
    three_phase = str(val(item, "voltage")["value"] or "").strip().startswith("3")
    return not (val(item, "float_switch")["value"] is True and not three_phase)


PANEL = "no controller of its own, so it needs a separate control panel"


def _cl08(item, pkg, ctx):
    """Not stated as included is a question, not a problem (Luca, 14 Dec 2026)."""
    included, protocol = val(item, "bms_included"), val(item, "bms_protocol")
    if included["value"] is True:
        return "pass", f"included: {fmt(protocol)}", [included], {}
    if needs_panel(item):
        return "info", f"{PANEL}; BMS comes with the panel (see the control panel rule)", [included], {}
    seen = f"{protocol['value']}; " if has(protocol) else ""
    return "unclear", f"{seen}not stated as included ({included.get('note') or 'no note'})", [included], {}


def _cl12(item, pkg, ctx):
    keys = ("voltage", "power", "starting_method")
    panel = needs_panel(item)
    gaps = [k for k in keys if not has(val(item, k)) and not (k == "starting_method" and panel)]
    inputs = [val(item, k) for k in keys]
    if gaps:
        return "unclear", f"not stated: {', '.join(gaps)}", inputs, {"missing": ", ".join(gaps)}
    if not has(val(item, "starting_method")):
        return "info", f"{PANEL}; the starting method comes with the panel", inputs, {}
    return "pass", "; ".join(f"{k} {fmt(val(item, k))}" for k in keys), inputs, {}


CHECKLIST = {"CL-01": _cl01, "CL-02": lambda *a: ("info", "see D3", [], {}), "CL-03": _cl03, "CL-04": _cl04,
             "CL-08": _cl08, "CL-11": lambda *a: ("info", "see R", [], {}), "CL-12": _cl12}


def c_checklist(pkg, ctx):
    """Every checklist row for the item's family, with the register rows behind it as the reason."""
    out = []
    for item in pkg["items"]:
        for row in ctx["checklist"]:
            if not for_family(row["family"], item["family"]):
                continue
            check = CHECKLIST.get(row["id"], lambda *a: ("unclear", "no automatic check yet; check by hand", [], {}))
            verdict, reason, inputs, params = check(item, pkg, ctx)
            if verdict == "missing":
                verdict = row["if_missing"].lower()
            code = f"C.{row['id']}{params.pop('variant', '')}"
            out.append(result("C", verdict, f"{row['id']} {row['item']}: {reason} (register {row['source_rows']})",
                              inputs, item=item["id"], rules=[row["id"]], code=code,
                              params={"item": label_of(item), **params}, blocking=row["blocking"] == "yes"))
    return out


# Pumps that need an approval for drinking water (Luca, 12 Nov 2026): booster sets and the hot water pumps.
# For a booster set a missing approval is a question for the reviewer, not a problem (Luca, 14 Dec 2026).
# Heating and cooling circulation pumps do not.
DRINKING_WATER = ("booster",) + DHW


def h1_drinking_water(pkg, ctx):
    """A pump that carries drinking water has a document approving it for contact with drinking water."""
    out = []
    for item in pkg["items"]:
        application = val(item, "application")
        if application["value"] not in DRINKING_WATER:
            continue
        ids = [r["rule_id"] for r in rules_for(ctx["rules"], ctx["location"], item["family"], "doc.drinking_water",
                                               ctx["review_date"])]
        if not ids:
            out.append(no_rule("H1", item, "approval for contact with drinking water"))
            continue
        # shortcut: one document type for the national approval and the EU declaration; split it when a package
        # holds an EU one (from 31 Dec 2026), so the transition of Regulation (EU) 2024/370 art. 11 can be checked.
        found = [d for d in pkg["documents"] if d["doc_type"] == "drinking_water_approval" and covers(d, item)]
        if found:
            out.append(result("H1", "pass", f"approved for drinking water: {', '.join(d['file'] for d in found)}",
                              with_matches(found, item) + [application], item=item["id"], rules=ids))
        elif application["value"] == "booster":   # Luca, 14 Dec 2026: for a booster set a question, not a problem
            out.append(result("H1", "unclear", f"no approval for contact with drinking water names {item['model']} "
                              f"(it is used as a {application['value']}); ask whether one is needed", [application],
                              item=item["id"], rules=ids, code="H1.ask", params={"item": label_of(item)}))
        else:
            out.append(result("H1", "flag", f"no approval for contact with drinking water names {item['model']} "
                              f"(it is used as a {application['value']})", [application], item=item["id"], rules=ids,
                              code="H1.missing", params={"item": label_of(item)}))
    return out


# ---------------------------------------------------------------- P: the consultant's rules

OPERATORS = {">=": lambda a, b: a >= b, "<=": lambda a, b: a <= b}


def _brand(item, pkg, rule):
    allowed = [norm(b) for b in rule["value"].split(";") if b.strip()]
    ok = any(a in norm(item["brand"]) for a in allowed)
    return ("pass" if ok else "missing"), f"brand {item['brand']}; accepted: {rule['value'].replace(';', ', ')}", []


def same_word(text, asked):
    """A class or word asked, as printed or inside a longer text: "IE3" in "IE3 premium efficiency" (Luca, 14 Dec)."""
    words = [norm(w) for w in re.split(r"[\s,;/()]+", str(text))]
    return norm(text) == norm(asked) or norm(asked) in words


def _value(item, pkg, rule):
    v = val(item, rule["field"])
    if rule["field"] == "dimensions" and rule["operator"] in (">=", "<=", "="):
        verdict = compare_sides(sides(v["value"], v["unit"]) if has(v) else [], sides(rule["value"], rule["unit"]),
                                rule["operator"])
        return verdict, f"dimensions: {fmt(v) if has(v) else 'not found'}; asked: {rule['operator']} {rule['value']} {rule['unit']}".rstrip(), [v] if verdict != "unclear" else []
    asked = amounts(rule["value"], rule["unit"]) if rule["unit"] else []
    got = amounts(v["value"], v["unit"]) if has(v) and asked else []
    if asked and got:   # numbers with units, in any spelling or unit of the same measure, ranges included
        verdict = compare_amounts(got, asked[0], rule["operator"])
        if verdict == "missing" and short_by(got, asked[0], rule["operator"]):
            verdict = "close"   # missed by less than READ_MARGIN: the caller asks instead of flagging, while only read
        return verdict, f"{fmt(v)}; asked: {rule['operator']} {rule['value']} {rule['unit']}".rstrip(), [v] if verdict != "unclear" else []
    if not has(v) or (v["unit"] or "") != rule["unit"] or (rule["operator"] != "=" and not is_num(v)):
        return "unclear", f"{rule['field'].replace('_', ' ')}: {fmt(v) if has(v) else 'not found'}", []
    # "=" compares text too (a class such as IE3); ">=" and "<=" compare numbers in the rule's unit.
    ok = (same_word(v["value"], rule["value"]) if rule["operator"] == "=" else
          OPERATORS[rule["operator"]](v["value"], float(rule["value"])))
    close = not ok and rule["operator"] != "=" and near(v["value"], float(rule["value"]))
    return ("pass" if ok else "close" if close else "missing"), f"{fmt(v)}; asked: {rule['operator']} {rule['value']} {rule['unit']}".rstrip(), [v]


def _document(item, pkg, rule):
    found = [d for d in pkg["documents"] if d["doc_type"] == rule["field"] and covers(d, item)]
    if found:
        return "pass", f"{label(rule['field'])}: {', '.join(d['file'] for d in found)}", with_matches(found, item)
    return "missing", f"no {label(rule['field'])} names {item['model']}", pkg["documents"]


def _included(item, pkg, rule):
    if not any(k in item["values"] for k in rule["field"].split("|")):   # a reading the reader never records
        return "unclear", f"no reading of {rule['field'].replace('|', ' or ').replace('_', ' ')}; check by hand", []
    readings = [val(item, k) for k in rule["field"].split("|")]
    yes = [r for r in readings if r["value"] is True]
    if yes:
        return "pass", f"included: {fmt(yes[0])}", yes
    # Luca, 14 Dec 2026: red only when a document shows something wrong; a sheet that does not say is a question
    return "unclear", "not stated as included", readings


KINDS = {"brand": _brand, "value": _value, "document": _document, "included": _included,
         "reminder": lambda item, pkg, rule: ("info", "check by hand", [])}


def p_consultant_rules(pkg, ctx):
    """The consultant's own rules (data/maf/consultant_rules.csv): preferences on top of the law, never the law."""
    out = []
    for item in pkg["items"]:
        for rule in ctx["consultant"]:
            if rule["active"] != "yes" or not for_family(rule["family"], item["family"]):
                continue
            application = val(item, "application")
            if rule["application"] and application["value"] not in rule["application"].split(";"):
                continue
            verdict, reason, inputs = KINDS[rule["kind"]](item, pkg, rule)
            close = verdict == "close"
            verdict = "missing" if close else verdict
            if verdict in ("missing", "unclear") and rule["effect"] == "info":
                verdict = "info"   # an info rule only informs, whatever the reading
            elif verdict == "missing":
                verdict = "flag"
            # a new list: for a missing document, inputs is the package's own list of documents
            inputs = inputs + ([application] if rule["application"] else [])
            out.append(result("P", verdict, f"the consultant asks: {rule['text']}; {reason}", inputs, item=item["id"],
                              rules=[rule["rule_id"]], code="P.rule", params={"item": label_of(item), "text": rule["text"]},
                              blocking=rule["effect"] == "C", close=close))
    return out


# ---------------------------------------------------------------- Q: the BOQ line

# Values a BOQ gives as the designer's estimate, not a limit (Luca, 12 Nov 2026: the motor power).
ESTIMATES = ("power",)


def q_boq_lines(pkg, ctx):
    """What the item's BOQ line asks for, each checked like a consultant's rule. The server puts the line in
    pkg["boq"] (ingest/boq.py finds it, an AI lists what it asks); with no BOQ there is nothing to say."""
    links, out = pkg.get("boq"), []
    if links is None:
        return out
    for item in pkg["items"]:
        link = links.get(item["id"])
        if not link:
            out.append(result("Q", "unclear", "no line of the BOQ has this product's duty under the form's BOQ code",
                              item=item["id"], code="Q.none", params={"item": label_of(item)}))
            continue
        where = f"BOQ {link['sheet']}, row {link['row']}"
        if link.get("how") == "text":   # no position on the form and no duty: the weakest match, so it says so
            where += " (matched by text only; check it is the right line)"
        if link.get("requirements") is None:
            out.append(result("Q", "unclear", f"{where}: what the line asks has not been read yet", item=item["id"],
                              code="Q.unread", params={"item": label_of(item), "where": where}))
            continue
        for ask in link["requirements"]:
            # What the AI read in the BOQ line is an input like any reading: unconfirmed until the reviewer looks.
            line = {"value": ask["quote"], "status": link.get("status", "extracted"), "source": link["file"], "page": where}
            if ask["kind"] == "included" and not all(f.endswith(("_included", "_switch")) for f in ask["field"].split("|")):
                ask = {**ask, "kind": "reminder"}   # "included" only makes sense on a yes/no reading
            verdict, reason, inputs = KINDS[ask["kind"]](item, pkg, ask)
            close = verdict == "close"
            if verdict in ("missing", "close"):
                verdict = "flag"
            if ask["kind"] == "value" and ask["field"] in ESTIMATES:
                verdict, reason = "info", f"the designer's estimate, not a limit; {reason}"
            out.append(result("Q", verdict, f"{where} asks: {ask['text']} (\"{ask['quote']}\"); {reason}",
                              inputs + [line], item=item["id"], code="Q.rule",
                              params={"item": label_of(item), "text": ask["text"], "where": where}, close=close))
    return out


# ---------------------------------------------------------------- R: location reminders

def r_reminders(pkg, ctx):
    """Documents the location asks for at delivery, shown as info at MAF stage."""
    out = []
    for row in ctx["family_docs"]:
        if row["when"] != "delivery" or row["jurisdiction"] not in CHAINS[ctx["location"]]:
            continue
        models = [label_of(i) for i in pkg["items"] if for_family(row["family"], i["family"])]
        if models:
            out.append(result("R", "info", f"at delivery: {label(row['document'])} for {', '.join(models)}",
                              rules=active_ids(row["rule_id"], ctx["rules"], ctx["review_date"])))
    return out


# ---------------------------------------------------------------- G: sustainability (info only)
# What the package shows for the LEED, BREEAM and VERDE credits (docs/sustainability_values.md).
# Every result is info: it informs the reviewer and the LEED consultant and never changes the draft status.
# Project-level sums (LEED's weighted refrigerant formula, BREEAM's DELC) belong to the dossier (MAF-12).

EPM1 = re.compile(r"ePM1\s*(\d+)\s*%", re.I)
MERV = re.compile(r"MERV\s*(\d+)", re.I)


def number(v):
    try:
        return float(str(v["value"]).replace(",", "."))
    except (TypeError, ValueError):
        return None


def refrigerant_values(item):
    """(refrigerant, gwp, odp, charge) for a family that holds refrigerant, or None. An AHU only with a DX coil."""
    if item["family"] == "ahu":
        ref = val(item, "dx_refrigerant")
        return (ref, val(item, "dx_gwp"), val(item, "dx_odp"), None) if has(ref) else None
    if item["family"] == "outdoor_unit":
        return val(item, "refrigerant"), val(item, "gwp"), val(item, "odp"), val(item, "refrigerant_charge")
    return None


def _sus1(item, pkg, ctx):
    v = val(item, "filter_supply")
    if not has(v):
        return "missing", "supply filter class not stated", [v]
    text = str(v["value"])
    epm1, merv = [int(x) for x in EPM1.findall(text)], [int(x) for x in MERV.findall(text)]
    if not epm1 and not merv:
        return "unclear", f"{text}: not an ISO 16890 or MERV class, compare by hand", [v]
    met = (epm1 and max(epm1) >= 50) or (merv and max(merv) >= 13)
    return ("met" if met else "not met"), text, [v]


def _sus2(item, pkg, ctx):
    ref, _, odp, _ = refrigerant_values(item)
    if not has(odp):
        return "missing", f"{ref['value']}: ODP not stated", [ref, odp]
    return ("met" if number(odp) == 0 else "not met"), f"{ref['value']}: ODP {odp['value']}", [ref, odp]


def num_text(x):
    return f"{x:g}"


def looked_up_gwp(name, ctx):
    """(counted, would_be): the table's GWP for a refrigerant the package names, counted only once Luca verified
    the rows behind it (issue #35); would_be is shown alongside until then. (None, None) without the table."""
    rows = ctx.get("refrigerant_gwp")
    if rows is None:
        try:
            rows = load("refrigerant_gwp.csv")
        except OSError:
            return None, None   # online, a project imported before the table existed
    return table_gwp(name, rows)[0], table_gwp(name, rows, verified_only=False)[0]


def _sus3(item, pkg, ctx):
    ref, gwp, _, _ = refrigerant_values(item)
    if not has(gwp):
        counted, would_be = looked_up_gwp(ref["value"], ctx)
        if counted is not None:
            return ("met" if counted <= 10 else "not met"), \
                f"{ref['value']}: GWP {num_text(counted)} {SOURCE_LABEL}", [ref]
        if would_be is not None:
            return "missing", f"{ref['value']}: GWP not stated; the regulation table gives {num_text(would_be)} " \
                              f"once Luca confirms the table", [ref, gwp]
        return "missing", f"{ref['value']}: GWP not stated", [ref, gwp]
    g = number(gwp)
    if g is None:
        return "unclear", f"{ref['value']}: GWP '{gwp['value']}' is not a number", [ref, gwp]
    return ("met" if g <= 10 else "not met"), f"{ref['value']}: GWP {gwp['value']}" + \
        ("" if g <= 10 else ", so BREEAM's DELC calculation is needed"), [ref, gwp]


def _sus4(item, pkg, ctx):
    names = ("refrigerant", "GWP", "ODP", "charge")
    values = [v for v in refrigerant_values(item) if v is not None]
    gaps = [n for n, v in zip(names, refrigerant_values(item)) if v is not None and not has(v)]
    if gaps:
        return "missing", f"not stated: {', '.join(gaps)}", values
    return "met", "all stated", values


def _sus5(item, pkg, ctx):
    in_package = [d for d in pkg["documents"] if d["doc_type"] == "epd" and covers(d, item)]
    if in_package:
        return "met", f"EPD in the package: {in_package[0]['file']}", in_package
    published = [e for e in ctx["library"]["documents"]
                 if e["doc_type"] == "epd" and same_brand(e, item) and covers(e, item)]
    if published:
        return "met", f"the maker publishes an EPD: {published[0]['title']}", published
    return "missing", "no EPD in the package or the library", []


SUSTAINABILITY = {"SUS-1": _sus1, "SUS-2": _sus2, "SUS-3": _sus3, "SUS-4": _sus4, "SUS-5": _sus5}
REFRIGERANT_ROWS = ("SUS-2", "SUS-3", "SUS-4")


def g_sustainability(pkg, ctx):
    rows = ctx.get("sustainability")
    if rows is None:
        try:
            rows = load("sustainability.csv")
        except OSError:
            return []   # a project imported online before the table existed: no G results until it is imported again
    out = []
    for item in pkg["items"]:
        for row in rows:
            if not for_family(row["family"], item["family"]):
                continue
            if row["id"] in REFRIGERANT_ROWS and refrigerant_values(item) is None:
                continue   # an AHU without a DX coil holds no refrigerant
            state, detail, inputs = SUSTAINABILITY[row["id"]](item, pkg, ctx)
            out.append(result("G", "info", f"{row['id']} {row['item']} ({row['scheme']}): {state}, {detail}",
                              inputs, item=item["id"], rules=[row["id"]], code=f"G.{row['id']}",
                              params={"item": label_of(item), "state": state, "credit": row["credit"]}))
    return out


# ---------------------------------------------------------------- K and O: refrigerant and outdoor installation

def k1_refrigerant_match(pkg, ctx):
    """The AHU's DX coil and the outdoor units that feed it use the same refrigerant (Luca, 9 Dec 2026, F062 of
    the chatbot baseline: R32 coil on R410A outdoor units)."""
    units = [i for i in pkg["items"] if i["family"] == "outdoor_unit"]
    out = []
    for item in pkg["items"]:
        coil = val(item, "dx_refrigerant")
        if item["family"] != "ahu" or not units:
            continue
        for unit in units:
            got = val(unit, "refrigerant")
            params = {"item": label_of(item), "unit": label_of(unit), "coil": coil["value"], "got": got["value"]}
            if not (has(coil) and has(got)):
                out.append(result("K1", "unclear", "refrigerant of the DX coil or the outdoor unit not found",
                                  [coil, got], item=item["id"], code="K1.missing", params=params))
                continue
            same = norm(coil["value"]) == norm(got["value"])
            out.append(result("K1", "pass" if same else "flag", f"DX coil {fmt(coil)}, outdoor unit {fmt(got)}",
                              [coil, got], item=item["id"], code="K1.mismatch", params=params))
    return out


def o1_outdoor_components(pkg, ctx):
    """A unit installed outdoors: each of its parts works down to the project's lowest outdoor temperature (Luca,
    9 Dec 2026, F041, F066, F080: a humidifier for 1 .. 40 °C and sensors for -10 °C on an AHU outdoors at
    -15 °C). Readings: installed_outdoors, design_outdoor_temp_min and component_min_ambient
    ({part: lowest °C it works at}); the project's outdoor_temp_min_c wins over the item's own."""
    out = []
    for item in pkg["items"]:
        where, parts = val(item, "installed_outdoors"), val(item, "component_min_ambient")
        if item["family"] != "ahu":
            continue
        if where["value"] is False:
            out.append(result("O1", "info", "installed indoors; parts not checked against outdoor air",
                              [where], item=item["id"]))
            continue
        low = val(item, "design_outdoor_temp_min")
        need = ctx["requirements"].get("outdoor_temp_min_c")
        if need is not None:
            low = {"value": need, "status": "verified", "source": None}
        if where["value"] is not True or not has(low) or not has(parts):
            out.append(result("O1", "unclear", "where it stands, the lowest outdoor temperature or its parts' "
                              "limits not found", [where, low, parts], item=item["id"], code="O1.missing",
                              params={"item": label_of(item)}))
            continue
        for part, min_c in parts["value"].items():
            ok = float(min_c) <= float(low["value"])
            out.append(result("O1", "pass" if ok else "flag", f"{part} works from {min_c} °C; outdoors down to "
                              f"{low['value']} °C", [where, low, parts], item=item["id"], code="O1.cold",
                              params={"item": label_of(item), "part": part, "got": min_c, "req": low["value"]}))
    return out


def k2_control_signal(pkg, ctx):
    """The AHU controller's signal to the DX kit is one the kit accepts (Luca, 9 Dec 2026, F074: Fläkt asks to
    compare the external heat pump's signals with what its controller needs). Readings: the AHU's dx_control_signal
    and the kit's control, both as printed (0-10 V, 4-20 mA ...)."""
    kits = [i for i in pkg["items"] if i["family"] == "dx_kit"]
    out = []
    for item in pkg["items"]:
        if item["family"] != "ahu" or not kits:
            continue
        need = val(item, "dx_control_signal")
        for kit in kits:
            got = val(kit, "control")
            params = {"item": label_of(item), "unit": label_of(kit), "coil": need["value"], "got": got["value"]}
            if not (has(need) and has(got)):
                out.append(result("K2", "unclear", "the AHU's control signal or the kit's inputs not found",
                                  [need, got], item=item["id"], code="K2.missing", params=params))
                continue
            ok = norm(need["value"]) in norm(got["value"])
            out.append(result("K2", "pass" if ok else "flag", f"AHU sends {need['value']}; kit takes {got['value']}",
                              [need, got], item=item["id"], code="K2.signal", params=params))
    return out


def k3_kit_pairing(pkg, ctx):
    """The DX kit is listed as compatible with the outdoor unit submitted with it (Luca, issue #36). Reading: the
    kit's compatible_outdoor_units, the models the maker's table or selection report pairs it with; no list is
    unclear, never a fail."""
    units = [i for i in pkg["items"] if i["family"] == "outdoor_unit"]
    out = []
    for kit in pkg["items"]:
        if kit["family"] != "dx_kit":
            continue
        listed = val(kit, "compatible_outdoor_units")
        models = {norm(m) for m in re.split(r"[,;/]", str(listed["value"] or "")) if norm(m)}
        for unit in units:
            params = {"item": label_of(kit), "unit": label_of(unit), "got": listed["value"]}
            if not (models and unit["model"]):
                out.append(result("K3", "unclear", "the kit's compatible outdoor units or the unit's model not found",
                                  [listed], item=kit["id"], code="K3.missing", params=params))
                continue
            ok = norm(unit["model"]) in models
            out.append(result("K3", "pass" if ok else "flag", f"kit pairs with {fmt(listed)}; unit is {unit['model']}",
                              [listed], item=kit["id"], code="K3.pair", params=params))
    return out


CORROSION = ("C1", "C2", "C3", "C4", "C5", "CX")   # ISO 12944-2, mildest first


def o2_corrosion_class(pkg, ctx):
    """An AHU installed outdoors states the corrosion class of its outer casing (ISO 12944) and, when the project
    asks for one (corrosion_class_min), reaches it (Luca, 9 Dec 2026, F050: inner skin C3L, outer skin none)."""
    out = []
    for item in pkg["items"]:
        where, got = val(item, "installed_outdoors"), val(item, "casing_corrosion_class")
        if item["family"] != "ahu" or where["value"] is False:
            continue
        params = {"item": label_of(item), "got": got["value"], "req": ctx["requirements"].get("corrosion_class_min")}
        found = re.search(r"C[1-5X]", str(got["value"] or "").upper())
        if where["value"] is not True or not found:
            out.append(result("O2", "unclear" if where["value"] is not True else "flag",
                              "outer casing corrosion class not stated", [where, got], item=item["id"],
                              code="O2.missing", params=params))
        elif params["req"]:
            ok = CORROSION.index(found.group()) >= CORROSION.index(params["req"])
            out.append(result("O2", "pass" if ok else "flag", f"casing {got['value']}, project asks {params['req']}",
                              [where, got], item=item["id"], code="O2.low", params=params))
        else:
            out.append(result("O2", "info", f"casing {got['value']}; no project class given", [where, got],
                              item=item["id"]))
    return out


CHECKS = (d1_required_documents, d2_declarations_match, d3_in_date, d4_documents_as_listed, v1_duty_point,
          v2_pressure, v3_liquid_temperature, e1_ecodesign, h1_drinking_water, c_checklist, p_consultant_rules,
          q_boq_lines, r_reminders, g_sustainability, k1_refrigerant_match, o1_outdoor_components,
          k2_control_signal, o2_corrosion_class, k3_kit_pairing)


def run_all(pkg, ctx):
    results = [r for check in CHECKS for r in check(pkg, ctx)]
    for r in results:
        # The status of each rule travels with the verdict (verified_secondary, to_confirm, practice...).
        r["rule_status"] = {i: ctx["rules"][i]["status"] for i in r["rules"] if i in ctx["rules"]}
        r["rule_status"].update({i: "consultant" for i in r["rules"] if r["check"] == "P"})
    return results
