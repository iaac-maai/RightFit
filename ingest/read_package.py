"""Read one MAF package from its original files on this laptop into a reading the checks use (issue #20, 20b).

The form (.xls) is read by ingest/maf_form.py, with no AI. The attachments go to the AI reader (ingest/prompts/reader.md,
answer shaped by ingest/reader_schema.json) through the Claude command line, as app/ai.py does. Every page is given as
its text layer, or its OCR text when the page is a scan and Tesseract is installed. The answer is checked by
ingest/validate_reading.py; an answer with any error is refused whole and nothing is written. What is written is AI
output: every value `extracted` or `unclear`, `read_by` names the AI, and only a person confirms a value in the app.

Run from the repository root:
  python3 ingest/read_package.py P03 P04 ...          # into the packages folder of the project the app has open
  python3 ingest/read_package.py P03 --out <folder>   # somewhere else
A package already read in the output folder is left as it is. A test set package already read in
data/projects/test-set-*/packages is copied from there, not read again (Luca's choice of 2 Dec 2026, docs/decisions.md).
"""
import argparse
import json
import sys
from datetime import date
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))

DISCIPLINES = {"IS": "Plumbing", "IT": "Heating", "IV": "HVAC", "IE": "Electrical", "ICS": "Low current"}  # as app/review_server.py
READER_MODEL = "sonnet"   # long packages with tables; haiku is kept for the short answers in app/ai.py


def page_texts(path):
    """The text of each page of a PDF: its text layer, or OCR when the page is a scan and Tesseract is here."""
    import pymupdf
    out = []
    with pymupdf.open(path) as doc:
        for page in doc:
            text = page.get_text()
            if len(text.strip()) < 20:
                try:
                    import pytesseract
                    from PIL import Image
                    pix = page.get_pixmap(dpi=300)
                    text = pytesseract.image_to_string(Image.frombytes("RGB", (pix.width, pix.height), pix.samples))
                except Exception:   # no Tesseract on this laptop: the page stays without text, a person checks it
                    pass
            out.append(text)
    return out


def the_form(folder):
    """The form of the package: the first .xls in the folder that reads as a MAF."""
    return form_of(folder.name, [(f.name, f) for f in sorted(folder.glob("*.xls"))])


def form_of(code, files):
    """The first of (name, path or bytes) that reads as a MAF form; online the files come as bytes."""
    from ingest.maf_form import read_form
    for name, f in files:
        try:
            return {"source": name, **read_form(f)}
        except Exception:   # an .xls that is not the form (a selection table, a price list)
            continue
    raise ValueError(f"{code}: no MAF form (.xls) found")


def system_prompt():
    """The reader's instructions and the shape of its answer, for an AI asked without the command line (online)."""
    return ((ROOT / "ingest/prompts/reader.md").read_text() + "\n\nThe JSON schema of your answer:\n"
            + (ROOT / "ingest/reader_schema.json").read_text())


def with_form(form, pages):
    """The pages plus the form as one page of its own file: a value only the form states (used for, duty point) is
    quoted from the form's own lines, and the validator checks that quote like any other."""
    lines = form.get("used_for_raw", []) + [" ".join(filter(None, (i.get("name"), i.get("brand"), i.get("model"))))
                                            for i in form.get("items_raw", [])]
    return {**pages, form["source"]: ["\n".join(lines)]} if form.get("source") else pages


def prompt_text(form, pages):
    parts = ["THE FORM, ALREADY READ:", json.dumps(form, ensure_ascii=False, indent=1), "", "THE ATTACHMENTS:"]
    for name, texts in with_form(form, pages).items():
        parts.append(f"\n=== FILE: {name} ({len(texts)} pages) ===")
        for n, t in enumerate(texts, 1):
            parts.append(f"--- page {n} ---\n{t.strip() or '(no text on this page: a scan)'}")
    return "\n".join(parts)


def read_package(code, folder, names=(), ask=None):
    """The reading of one package, or ValueError with the validator's errors. `ask` is app.ai.ask (a stand-in in tests)."""
    if ask is None:
        from app.ai import ask
    form = the_form(folder)
    pages = {f.name: page_texts(f) for f in sorted(folder.iterdir()) if f.suffix.lower() == ".pdf"}
    if not pages:
        raise ValueError(f"{code}: no PDF attachment to read")
    schema = json.loads((ROOT / "ingest/reader_schema.json").read_text())
    schema.pop("$schema", None)
    answer, model = ask("reader.md", prompt_text(form, pages), schema, model=READER_MODEL, timeout=900)
    return reading_of(code, form, pages, answer, model, names)


def reading_of(code, form, pages, answer, model, names=()):
    """The AI's answer as a reading, or ValueError when the validator refuses it (nothing is kept then)."""
    from ingest.validate_reading import validate
    errors = [p for p in validate(answer, pages=with_form(form, pages), names=names) if p["level"] == "error"]
    if errors:
        raise ValueError(f"{code}: the AI's answer was refused, nothing written:\n"
                         + "\n".join(f"  {p['where']}: {p['message']}" for p in errors[:15]))
    return {"package": code, "read_by": f"AI reader ({model}), not confirmed by a person", "read_on": date.today().isoformat(),
            "form": form, **answer, "ai_findings": []}


def main():
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("codes", nargs="+", help="the packages to read: P03 P04 ...")
    ap.add_argument("--out", type=Path, help="where the readings go (default: the packages folder of the open project)")
    args = ap.parse_args()
    from app.review_server import RAW, current_project
    out = args.out or Path(current_project()["packages"])
    names_file = RAW / "NAMES.txt"
    names = [n.strip() for n in names_file.read_text().splitlines() if n.strip() and not n.startswith("#")] \
        if names_file.exists() else []
    test_set = {p.stem: p for p in (ROOT / "data/projects").glob("test-set-*/packages/P*.json")}
    for code in args.codes:
        target = out / f"{code}.json"
        if target.exists():
            print(f"{code}: already read, left as it is")
        elif code in test_set:
            target.write_text(test_set[code].read_text())
            print(f"{code}: copied from {test_set[code].parent.parent.name}")
        else:
            try:
                reading = read_package(code, RAW / code, names)
            except (ValueError, RuntimeError) as err:
                print(err)
                continue
            target.write_text(json.dumps(reading, ensure_ascii=False, indent=2) + "\n")
            values = [v for i in reading["items"] for v in i["values"].values()]
            print(f"{code}: read, {sum(v['status'] == 'extracted' for v in values)} values found, "
                  f"{sum(v['status'] == 'unclear' for v in values)} unclear")


if __name__ == "__main__":
    main()
