"""RightFit's draft answer next to Luca's reference answer, for every package that has one (MAF-08).

The reference answers in data/maf/reference/ are only read here, never changed, and never used to tune a check
(AGENTS.md rule 7). Run from the repository root: python3 -m eval.reference_answers.compare

Misses and false alarms are counted apart, misses first (idea from Concrete Evidence and Second Look, two studio
teams): a miss lets a bad form through, a false alarm only costs the reviewer time, so one total would hide the
dangerous kind behind the harmless one.
"""
import json
import re
from pathlib import Path

from app.review_core import review

ROOT = Path(__file__).resolve().parents[2]
REFERENCE = ROOT / "data" / "maf" / "reference"
EXTRACTED = ROOT / "data" / "maf" / "extracted"


def reference_letter(text):
    """The letter in the line 'Status Luca would give: Approved (A).'; None if the line is missing."""
    m = re.search(r"Status Luca would give:.*\(([ABC])\)", text)
    return m.group(1) if m else None


STRICTNESS = {"A": 0, "B": 1, "C": 2}  # A approved, B approved with comments, C rejected


def outcome(reference, draft):
    """'miss' when RightFit is softer than Luca (a bad form looks better than it is), 'false alarm' when stricter,
    'same' when both give the same letter; None if a letter is missing."""
    if reference not in STRICTNESS or draft not in STRICTNESS:
        return None
    gap = STRICTNESS[draft] - STRICTNESS[reference]
    return "same" if gap == 0 else "miss" if gap < 0 else "false alarm"


def tally(rows):
    """How many packages fall in each outcome, misses first; and the problems the draft raised on forms Luca
    approved (A), which stay possible false alarms until he marks each one."""
    counts = {k: sum(r["outcome"] == k for r in rows) for k in ("miss", "false alarm", "same")}
    counts["problems on forms Luca approved"] = sum(len(r["problems"]) for r in rows if r["reference"] == "A")
    return counts


def compare(package, location="RO"):
    """One row of the comparison: both answers, the findings behind the draft and how many readings are confirmed."""
    pkg = json.loads((EXTRACTED / f"{package}.json").read_text())
    v = review(pkg, location)
    readings = [x for i in pkg["items"] for x in i["values"].values()]
    flags = [r for r in v["results"] if r["verdict"] == "flag"]
    reference, draft = reference_letter((REFERENCE / f"{package}.md").read_text()), v["status"]["letter"]
    return {
        "package": package,
        "reference": reference,
        "draft": draft,
        "outcome": outcome(reference, draft),
        "problems": [f"{r['check']} {r['title']}" + (f" ({r['product']})" if r["product"] else "") for r in flags],
        "questions": v["counts"]["questions"],
        "passed": v["counts"]["passed"],
        "values": {s: sum(x["status"] == s for x in readings) for s in ("verified", "extracted", "unclear")},
        "documents_confirmed": f"{sum(d['status'] == 'verified' for d in pkg['documents'])} of {len(pkg['documents'])}",
        "ai_findings_undecided": v["counts"]["ai_to_decide"],
    }


def main():
    rows = [compare(path.stem) for path in sorted(REFERENCE.glob("P*.md"))]
    t = tally(rows)
    print(f"Misses (RightFit softer than Luca): {t['miss']}; false alarms (stricter): {t['false alarm']}; "
          f"same letter: {t['same']}; problems raised on forms Luca approved: {t['problems on forms Luca approved']}")
    for row in rows:
        print(f"{row['package']}: Luca {row['reference']}, RightFit {row['draft']} ({row['outcome']}); "
              f"{len(row['problems'])} problems, {row['questions']} questions, {row['passed']} passed; "
              f"values {row['values']}, documents confirmed {row['documents_confirmed']}")
        for p in row["problems"]:
            print("   ", p)


if __name__ == "__main__":
    main()
