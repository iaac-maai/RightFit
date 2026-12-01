"""Checks an AI reader's answer against the data rule (spec maf_checker.md §4) before anything is stored.

Standard library only. `validate()` returns a list of problems; an answer with any problem of level "error" is
refused whole, never stored in part. A "warning" goes to the reviewer and does not refuse the answer.

    problems = validate(answer, pages={"file.pdf": ["page 1 text", ...]}, names=["..."])

`pages` holds the text of every page by file (text layer or OCR). When a page has no text at all, the quote can't
be checked by a script: that is a warning ("a person checks it"), never counted as right or wrong.
"""
import json
import re
import unicodedata

DOC_TYPES = {"data_sheet", "eu_declaration_of_conformity", "declaration_of_performance", "product_certificate",
             "other_certificate", "selection_report", "drinking_water_approval", "manual", "epd", "other"}
FAMILIES = {"pump", "ahu", "outdoor_unit", "dx_kit", "fire_damper", "radiator", "elastomeric_insulation",
            "fire_detection_panel", "visual_alarm_device", "voice_alarm_control", "voice_alarm_loudspeaker",
            "fire_alarm_power_supply", "cable"}
MAX_QUOTE_WORDS = 15


def plain(text):
    """No accents (ş and ș alike), lower case, single spaces."""
    text = "".join(c for c in unicodedata.normalize("NFKD", text) if not unicodedata.combining(c))
    return " ".join(text.lower().split())


def on_page(quote, page_text):
    """True when the quote is on the page as whole words: "5 bar" is not found inside "15 bar"."""
    pattern = r"(?<!\w)" + re.escape(plain(quote)) + r"(?!\w)"
    return re.search(pattern, plain(page_text)) is not None


def validate(answer, pages=None, names=()):
    problems = []

    def add(level, where, message):
        problems.append({"level": level, "where": where, "message": message})

    for key in ("documents", "items", "notes_for_reviewer"):
        if key not in answer:
            add("error", key, "missing")
    if any(p["level"] == "error" for p in problems):
        return problems

    for d in answer["documents"]:
        where = d.get("file", "?")
        if pages is not None and d.get("file") not in pages:
            add("error", where, "not a file of this package")
        if d.get("doc_type") not in DOC_TYPES:
            add("error", where, f"unknown doc_type {d.get('doc_type')!r}")
        if d.get("status") != "extracted":
            add("error", where, "the reader only writes extracted")

    ids = [i.get("id") for i in answer["items"]]
    if len(ids) != len(set(ids)):
        add("error", "items", "item ids repeat")
    for item in answer["items"]:
        if item.get("family") not in FAMILIES:
            add("error", item.get("id", "?"), f"unknown family {item.get('family')!r}")
        for key, v in item.get("values", {}).items():
            check_value(v, f"{item.get('id')}.{key}", pages, add)

    text = json.dumps(answer, ensure_ascii=False).lower()
    for name in names:
        if name.strip() and name.strip().lower() in text:
            add("error", "answer", "contains a name from the local names list")   # the name itself is not repeated
            break
    return problems


def check_value(v, where, pages, add):
    status = v.get("status")
    if status not in ("extracted", "unclear"):
        add("error", where, f"status {status!r}: the reader only writes extracted or unclear")
    if v.get("checked_by") is not None:
        add("error", where, "checked_by is set only by a person")
    if v.get("value") in (None, ""):
        if status != "unclear" or not v.get("note"):
            add("error", where, "a value not found is unclear, with a note on where it was looked for")
        return
    if status != "extracted":
        add("error", where, "a value found starts as extracted")
    quote, source, page = v.get("quote") or "", v.get("source"), v.get("page")
    if not source or not page or not quote:
        add("error", where, "a value found needs its file, page and quote")
        return
    if len(quote.split()) > MAX_QUOTE_WORDS:
        add("error", where, f"quote longer than {MAX_QUOTE_WORDS} words")
    if pages is None:
        return
    if source not in pages:
        add("error", where, "source is not a file of this package")
    elif not 1 <= page <= len(pages[source]):
        add("error", where, f"page {page} does not exist in {source}")
    elif not pages[source][page - 1].strip():
        add("warning", where, "page has no text: a person checks the quote")
    elif not on_page(quote, pages[source][page - 1]):
        add("error", where, "quote is not on the page given")


def as_reader_answer(pkg):
    """A committed package (P01, P02) turned back into what the reader would return: no person's marks."""
    def strip(v):
        v = {k: v.get(k) for k in ("value", "unit", "source", "page", "quote", "status", "checked_by", "note")}
        v["status"] = "unclear" if v["value"] in (None, "") else "extracted"
        v["checked_by"] = None
        return v
    docs = [{**{k: d.get(k) for k in ("file", "pages", "text_layer", "languages", "method", "doc_type", "covers",
                                      "issuer", "issue_date", "valid_until", "cites", "listed_as", "notes")},
             "status": "extracted"} for d in pkg["documents"]]
    items = [{**{k: i.get(k) for k in ("id", "name", "family", "brand", "model", "range")},
              "values": {k: strip(v) for k, v in i["values"].items()}} for i in pkg["items"]]
    return {"documents": docs, "items": items, "notes_for_reviewer": list(pkg.get("notes_for_reviewer", []))}
