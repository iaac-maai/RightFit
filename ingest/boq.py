"""Read a bill of quantities (BOQ) from Excel and find the line a MAF item answers. No AI here.

A BOQ holds prices, so the files stay in data/raw/boq/ (git-ignored) and prices are never read: only the
description, unit, quantity, producer and standards columns.
"""
import re
from pathlib import Path

HEADS = {"nr": r"^nr\b", "text": r"denumire|descriere|description", "unit": r"^u\.?\s?m\.?|^unit|^um\b",
         "producer": r"producator|supplier|manufacturer", "standards": r"standard"}
QTY = r"cant|qty|quantity"
PLACE = r"parter|etaj|subsol|chirias|floor"   # a quantity per floor or per tenant, not the line's total
PRICE = r"pret|price"
FLOW_TO_M3H = {"mc/h": 1.0, "m3/h": 1.0, "m³/h": 1.0, "l/s": 3.6}
# "Q=15 mc/h; H=50 mCA" and the HVAC lists' "-debit 9.4 m3/h; / -presiune 6.5 mH2O"
DUTY = re.compile(r"(?:Q\s*=|debit(?:ul)?\s*(?:de\s*apa\s*)?[:=]?)\s*([\d.,]+)\s*(mc/h|m3/h|m³/h|l/s)[^H]{0,40}?"
                  r"(?:H\s*=|presiune\s*[:=]?|inaltime(?:\s*de\s*pompare)?\s*[:=]?)\s*([\d.,]+)", re.I)


def _rows(path, data=None):
    """(sheet name, rows as lists) for every sheet of an .xlsx or .xls file (data: an .xls file's bytes, online)."""
    if Path(path).suffix.lower() == ".xls":
        import xlrd
        book = xlrd.open_workbook(file_contents=data) if data else xlrd.open_workbook(path)
        return [(s.name, [[c.value for c in s.row(r)] for r in range(s.nrows)]) for s in book.sheets()]
    import openpyxl
    book = openpyxl.load_workbook(path, read_only=True, data_only=True)
    return [(ws.title, [list(r) for r in ws.iter_rows(values_only=True)]) for ws in book.worksheets]


def _flat(cell):
    return " ".join(str(cell or "").split())


def _qty_column(row):
    """The column of the quantity the contractor builds. Several BOQs give the tender quantity (PTH) and the execution
    quantity (DE) side by side: DE wins, named or, when two quantity columns share one heading before the prices,
    the second (the PTH then DE order of the consultant's template). Quantities per floor or tenant are left out."""
    found = []
    for i, cell in enumerate(row):
        head = _flat(cell)
        if re.search(PRICE, head, re.I) and found:
            break
        if re.search(QTY, head, re.I) and not re.search(PLACE, head, re.I):
            found.append((i, head))
    named = [i for i, head in found if re.search(r"\bDE\b", head) or re.search(r"execu", head, re.I)]
    if named:
        return named[0]
    if len(found) >= 2 and found[0][1].lower() == found[1][1].lower():
        return found[1][0]
    return found[0][0] if found else None


def _header(rows):
    """Row number and column of each heading, from the first row in the top 40 that names a description and a unit."""
    for n, row in enumerate(rows[:40]):
        cols = {}
        for i, cell in enumerate(row):
            for key, pattern in HEADS.items():
                if key not in cols and re.search(pattern, _flat(cell), re.I):
                    cols[key] = i
                    break
        qty = _qty_column(row)
        if qty is not None:
            cols["qty"] = qty
        if "text" in cols and ("unit" in cols or "qty" in cols):
            # every quantity column, per floor too: a row with a number in any of them is a line, not a heading
            cols["qtys"] = [i for i, cell in enumerate(row) if re.search(QTY, _flat(cell), re.I)]
            return n, cols
    return None, {}


# Rows that are not lines: notes, the "material / manopera" sub-heading, totals and the signatures under the table
NOT_A_LINE = r"(?i)(nota|note|obs|atentie|attention)\b.*|material|manopera|total\b.*|(proiectant|contractor|intocmit|verificat|sef proiect)\b.*"
# What a line repeating the one above ("IDEM, Ø125") changes: diameters, sizes like 600x400 mm, powers, volumes
NUM = r"\d+(?:[.,]\d+)?(?:\s*\d*/\d+)?\s*[\"”″]?"   # 25, 2,5, 1 1/4", 3/4”
SIZES = [   # each group is one kind of size; Ø, Φ and DN name the same diameter
    [rf"[ØøΦφ]\s*{NUM}(?:\s*x\s*{NUM})?\s*(?:mm)?", r"\bDN\s*\d+"],
    [r"\b\d{2,4}\s*x\s*\d{2,4}(?:\s*x\s*\d{2,4})?\s*(?:mm|cm|m)?\b"],
    [r"\b\d+(?:[.,]\d+)?\s*k?W\b"], [r"\b\d+(?:[.,]\d+)?\s*(?:l|litri)\b"]]


def _idem(text, base):
    """A line written "IDEM" plus what changes, as a whole line: the line it repeats, without the sizes the IDEM line
    gives anew, then the new sizes. "IDEM / Dimensiuni: Φ 25x3,5mm" under a PP-R pipe of Φ 20 reads as a PP-R pipe of Φ 25."""
    change = re.sub(r"(?i)^idem\b[\s,.:;/-]*", "", text).strip()
    if not base:
        return text
    kept = base
    for group in SIZES:
        if any(re.search(rx, change, re.I) for rx in group):
            for rx in group:
                kept = re.sub(rx, " ", kept, flags=re.I)
    kept = re.sub(r"\(\s*\)", " ", kept)
    kept = " ".join(kept.split()).rstrip(" ,.;:/-")
    label = re.match(r"([^\W\d]+(?: [^\W\d]+)?)\s*:", change)   # "Dimensiuni:" given again by the IDEM line
    if label and kept.lower().endswith(label.group(1).lower()):
        kept = kept[:-len(label.group(1))].rstrip(" ,.;:/-")
    return f"{kept} / {change}" if change else kept


def _nr(value):
    """The line's number as written: 7 rather than 7.0, None when empty."""
    if isinstance(value, float) and value.is_integer():
        return int(value)
    if isinstance(value, str):
        return value.strip() or None
    return value


def read_boq(path, data=None, sheets=None):
    """Every line of work: file, sheet, row (as in Excel), its number, text, unit, quantity, producer, standards and the
    section heading it sits under. A row with neither unit nor quantity is a heading, not a line; a line written
    "IDEM" is read whole, with the words of the line it repeats. Online, an .xls comes as its bytes (data) and an
    .xlsx as its sheets, read by the site (web/worker/xlsx.ts)."""
    out = []
    for sheet, rows in sheets if sheets is not None else _rows(path, data):
        start, cols = _header(rows)
        if start is None:
            continue
        get = lambda row, key: row[cols[key]] if key in cols and cols[key] < len(row) else None  # noqa: E731
        section, base, last = None, None, None
        for n, row in enumerate(rows[start + 1:], start + 2):
            text = " / ".join(" ".join(part.split()) for part in str(get(row, "text") or "").splitlines() if part.strip())
            nr = _nr(get(row, "nr"))
            # Column numbers (1 2 3 ...), notes, totals and signatures are not lines
            if len(text) < 6 or re.fullmatch(NOT_A_LINE, text) or re.fullmatch(NOT_A_LINE, str(nr or "")):
                continue
            unit, qty = get(row, "unit"), get(row, "qty")
            idem = re.match(r"(?i)idem\b", text)
            # No unit and no quantity: a heading, unless an IDEM line or numbered as a sibling of the line above
            # (D1.3.86 after D1.3.60 is a line this phase does not quantify; D.S.2 after D.S.1.8 is a heading)
            sibling = "." in str(nr or "") and str(nr).rpartition(".")[0] == str(last or "").rpartition(".")[0]
            if not idem and not sibling and _flat(unit) == "" and all(_flat(row[i]) == "" for i in cols["qtys"] if i < len(row)):
                section, base = " ".join(x for x in (str(nr or ""), text) if x), None
                continue
            last = nr
            if idem:
                text = _idem(text, base)
            else:
                base = text
            out.append({"file": Path(path).name, "sheet": sheet, "row": n, "nr": nr, "text": text, "unit": unit,
                        "qty": qty, "producer": get(row, "producer"), "standards": get(row, "standards"), "section": section})
    return out


def duties(text):
    """The (flow in m3/h, head in m) pairs a line names, like 'Q=15 mc/h; H=50 mCA'."""
    num = lambda s: float(s.replace(",", "."))  # noqa: E731
    return [(num(q) * FLOW_TO_M3H[u.lower()], num(h)) for q, u, h in DUTY.findall(text)]


def sheets_for(lines, boq_ref):
    """The lines in the sheets named by the form's BOQ code (P01: IS06); none when the BOQ has no such sheet."""
    code = re.match(r"[A-Za-z]+\d+", boq_ref or "")
    return [ln for ln in lines if code and ln["sheet"].replace(" ", "").upper().startswith(code.group(0).upper())]


def _num(x):
    try:
        return int(float(str(x).strip()))
    except ValueError:
        return None


def positions(lines, boq_ref):
    """The lines at the positions a form names: `E02.ICS01.01` (sheet, section, number) or `T03 pozitia 2 si 4`,
    `IS01 ... pozitiile 08-11` (sheet code, then numbers or ranges)."""
    ref = boq_ref or ""
    named = [(s, sec, int(n)) for s, sec, n in re.findall(r"\b([A-Z]{1,2}\d{2})\.([A-Z]{2,4}\d{2})\.(\d{1,3})\b", ref)]
    # a number written whole, like D.S.2.3: the line that carries exactly that number
    whole = [ln for ln in lines if re.search(r"\.", str(ln["nr"] or "")) and re.search(r"[A-Z]", str(ln["nr"]))
             and re.search(rf"(?<![\w.]){re.escape(str(ln['nr']))}(?![\w.])", ref)]
    if not named and whole:
        return whole
    if not named:
        code = re.match(r"\s*([A-Za-z]{1,2}\d{2})", ref)
        if not code:
            return []
        rest = ref[code.end():]
        nums = [n for a, b in re.findall(r"(\d+)\s*-\s*(\d+)", rest) for n in range(int(a), int(b) + 1)]
        nums += [int(n) for n in re.findall(r"\b(\d{1,3})\b", re.sub(r"\d+\s*-\s*\d+", " ", rest))]
        named = [(code.group(1).upper(), None, n) for n in nums]
    out = []
    for sheet, sec, n in named:
        for ln in lines:
            if not ln["sheet"].replace(" ", "").upper().startswith(sheet.upper()):
                continue
            head, _, tail = str(ln["nr"] or "").strip().partition(".")
            if (sec is None and _num(ln["nr"]) == n) or (sec is not None and head == sec and _num(tail) == n):
                out.append(ln)
    return out


_vectors = {}


def most_similar(lines, query, pool):
    """The line of pool whose text is closest to the query (TF-IDF on character n-grams, cosine), with the score.
    eval/boq_matching/results_2026-11-13.md: alone it confuses close products, after the form's positions it is right."""
    from sklearn.feature_extraction.text import TfidfVectorizer
    from sklearn.metrics.pairwise import cosine_similarity
    key = hash(tuple(ln["text"] for ln in lines))
    if key not in _vectors:
        vec = TfidfVectorizer(analyzer="char_wb", ngram_range=(3, 5)).fit([ln["text"] for ln in lines])
        _vectors[key] = vec
    vec = _vectors[key]
    scores = cosine_similarity(vec.transform([query]), vec.transform([ln["text"] for ln in pool])).ravel()
    best = int(scores.argmax())
    return pool[best], round(float(scores[best]), 2)


def _code(text):
    return re.sub(r"[^A-Z0-9]", "", str(text).upper())


# What the AI answers for one BOQ line (prompts/boq_requirements.md): the laptop's app/ai.py and the site both ask it
TEXT = {"type": "string"}
ASKS = {"type": "object", "required": ["requirements"], "properties": {"requirements": {"type": "array", "items": {
    "type": "object", "required": ["text", "kind", "field", "operator", "value", "unit", "quote"],
    "properties": {"text": TEXT, "field": TEXT, "value": TEXT, "unit": TEXT, "quote": TEXT,
                   "kind": {"enum": ["brand", "value", "included", "reminder"]}, "operator": {"enum": ["", ">=", "<=", "="]}}}}}}


def asks_online(pkg, links):
    """What the site asks the AI for the BOQ lines found online: the prompt with the package's readings, the
    answer's schema and each line's text once. The site fills in each line's requirements from the answers."""
    from pathlib import Path
    readings = sorted({k for i in pkg["items"] for k in i["values"]})
    system = (Path(__file__).parent / "prompts/boq_requirements.md").read_text() + f"\n\nReadings: {', '.join(readings)}."
    return {"system": system, "schema": ASKS, "texts": sorted({ln["text"] for ln in (links or {}).values()})}


def links_online(pkg, lines):
    """The BOQ line of each item of a package read on the site; what each line asks is read after, by the site
    (asks_online). shortcut: the Python Worker has no scikit-learn, so an item that only the closeness of text
    would place gets no line online; bring the text match online after 17 Dec."""
    out = {}
    for item in pkg["items"]:
        try:
            ln = find_line(lines, pkg["form"].get("boq_ref"), item, pkg["form"])
        except ImportError:
            ln = None
        if ln:
            out[item["id"]] = {**ln, "requirements": None, "status": "extracted"}
    return out


def form_words(item, form):
    """The form's own words for an item: the row of the form's product list whose model holds the item's model.
    They are in the BOQ's language; the item's name may have been translated when the package was read."""
    rows = (form or {}).get("items_raw") or []
    models = [_code(m) for m in re.split(r"[/;,]", str(item.get("model") or "")) if len(_code(m)) >= 4]
    row = next((r for r in rows if any(m in _code(r.get("model")) for m in models)), None)
    return " ".join(str(row.get(k) or "") for k in ("name", "brand", "model")) if row else None


def find_line(lines, boq_ref, item, form=None):
    """The BOQ line an item answers, and how it was found: the position the form names; several positions, then the
    one whose text is closest to the item; the item's duty in the form's sheet; else the closest text in that sheet.
    Text alone is the weakest way, so its line says so (`how` is "text")."""
    found = positions(lines, boq_ref)
    # The item's own duty point, written in a line, is the surest match: the form's position, then its sheet, then
    # anywhere (P53: the form names T01 pos. 5 for four pumps, two of which sit in IS06)
    flow, head = (item["values"].get(k) or {} for k in ("duty_flow", "duty_head"))
    if flow.get("value") is not None and head.get("value") is not None and flow.get("unit") in FLOW_TO_M3H:
        want = (flow["value"] * FLOW_TO_M3H[flow["unit"]], head["value"])
        close = lambda a, b: abs(a - b) <= 0.01 * max(abs(b), 1e-9)  # noqa: E731
        hits = [ln for ln in lines if any(close(q, want[0]) and close(h, want[1]) for q, h in duties(ln["text"]))]
        pool = sheets_for(lines, boq_ref)
        best = [ln for ln in hits if ln in found] or [ln for ln in hits if ln in pool] or hits
        if best:
            return {**best[0], "how": "duty"}
    used_for = item["values"].get("used_for") or {}
    query = form_words(item, form) or " ".join(str(x) for x in (
        item.get("name"), item.get("brand"), item.get("model"), used_for.get("value"), used_for.get("quote")) if x)
    if len(found) == 1:
        return {**found[0], "how": "position"}
    if found and query:
        ln, score = most_similar(lines, query, found)
        return {**ln, "how": "position and text", "score": score}
    pool = sheets_for(lines, boq_ref) or lines
    if not query:
        return None
    ln, score = most_similar(lines, query, pool)
    return {**ln, "how": "text", "score": score}
