"""The AI reader may change only if it does not read P01 and P02 worse than before (idea from Rooftops).

The reader is its prompt (ingest/prompts/reader.md), the shape of its answer (ingest/reader_schema.json) and the model
on the laptop (ingest/read_package.py) and online (web/worker/read.ts). baseline.json keeps their fingerprint and the
score of the last kept version on the 95 values Luca confirmed in P01 and P02 (data/maf/extracted/). A test on each
side (tests/test_reader_gate.py, web/worker/reader_gate.test.ts) fails while the reader differs from that fingerprint,
so a changed reader reaches main only after this gate has scored it.

This is a regression gate, not tuning: P01 and P02 are the demonstration packages, not the test set (AGENTS.md rule 7),
and the gate only says keep or refuse. Every run, kept or refused, is written in run_log.md.

On the laptop, from the repository root (reads P01 and P02 from data/raw with the current reader, two AI calls):
  python3 -m eval.reader_gate.gate
  python3 -m eval.reader_gate.gate --readings <folder>   # score P01.json and P02.json already read (e.g. online)
"""
import argparse
import hashlib
import json
import re
import sys
from datetime import date
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
HERE = Path(__file__).parent
CONFIRMED = ROOT / "data/maf/extracted"
PACKAGES = ("P01", "P02")
READER_FILES = ("ingest/prompts/reader.md", "ingest/reader_schema.json")


def files_fingerprint():
    """sha256 of each file that makes the reader, as baseline.json keeps them."""
    return {f: hashlib.sha256((ROOT / f).read_bytes()).hexdigest() for f in READER_FILES}


def laptop_model():
    from ingest.read_package import READER_MODEL
    return READER_MODEL


def online_model():
    m = re.search(r'READER_MODEL\s*=\s*"([^"]+)"', (ROOT / "web/worker/read.ts").read_text())
    return m.group(1) if m else None


def fingerprint():
    return {"files": files_fingerprint(), "laptop_model": laptop_model(), "online_model": online_model()}


def plain(text):
    """Text compared without case, spaces or punctuation: '3 x 380-415 V, 50 Hz' is '3x380415v50hz'."""
    return re.sub(r"[^0-9a-z]", "", str(text).casefold())


def plain_words(text):
    """The words of a text in any order and spacing: "speed controlled (EC fans)" is "EC fans, speed controlled"."""
    return sorted(re.findall(r"[0-9a-z]+", str(text).casefold()))


def spans(value, unit):
    """Each measure a value gives, as its lowest and highest amount. A unit is given to bare numbers only when the
    value is a number: in text, "3 x 400 V" with unit V would make the 3 phases a voltage. "380~415" is a range."""
    from checks.maf.checks import amounts
    if isinstance(value, str):
        value, unit = re.sub(r"(\d)~(\d)", r"\1-\2", value), None
    out = {}
    for lo, hi, m in amounts(value, unit):
        a, b = out.get(m, (lo, hi))
        out[m] = (round(min(a, lo), 3), round(max(b, hi), 3))
    return out


def same(confirmed, read):
    """Is the value read the value Luca confirmed? Amounts by measure, as the checks compare them ("15 m3/h" is
    "4.17 l/s"), on the measures both give ("3 x 400 V" is "3 x 400 V, 50 Hz"), or the same words in any order."""
    texts = isinstance(confirmed["value"], str) and isinstance(read.get("value"), str)
    if texts and plain_words(confirmed["value"]) == plain_words(read.get("value")):
        return True
    a = spans(confirmed["value"], confirmed.get("unit"))
    b = spans(read.get("value"), read.get("unit"))
    common = a.keys() & b.keys()
    if common:
        return all(a[m] == b[m] for m in common)
    return plain(confirmed["value"]) == plain(read.get("value"))   # a yes/no, a code, a number with no unit


def score(confirmed_pkg, read_pkg):
    """right / wrong / missed on the confirmed values, invented where Luca found the value not stated."""
    read_list = read_pkg.get("items", [])
    read_items = {i["id"]: i["values"] for i in read_list}
    out = {"right": 0, "wrong": 0, "missed": 0, "invented": 0, "errors": []}
    for n, item in enumerate(confirmed_pkg["items"]):
        # The reader names items its own way ("hydro_multi_e"), the confirmed files "P01-1": then the n-th item read
        # is the n-th confirmed, both in the order of the form.
        got = read_items.get(item["id"]) or (read_list[n]["values"] if n < len(read_list) else {})
        for key, c in item["values"].items():
            r = got.get(key) or {}
            has = r.get("value") is not None
            where = f"{item['id']}.{key}"
            if c["status"] == "verified":
                kind = "missed" if not has else "right" if same(c, r) else "wrong"
            elif c["status"] == "unclear" and c["value"] is None:
                kind = "invented" if has else None
            else:
                kind = None
            if kind:
                out[kind] += 1
                if kind in ("wrong", "invented"):
                    out["errors"].append(f"{where} {kind}")
    return out


def total(scores):
    t = {k: sum(s[k] for s in scores) for k in ("right", "wrong", "missed", "invented")}
    t["errors"] = [e for s in scores for e in s["errors"]]
    return t


def not_worse(new, old):
    """Kept only if it gets at least as many values right and makes no more errors (wrong + invented)."""
    if old is None:
        return True   # the first score is the starting point
    return new["right"] >= old["right"] and new["wrong"] + new["invented"] <= old["wrong"] + old["invented"]


def read_now(out):
    """P01 and P02 read again from their original files with the current reader (laptop only)."""
    from app.review_server import RAW
    from ingest.read_package import read_package
    out.mkdir(parents=True, exist_ok=True)
    for code in PACKAGES:
        (out / f"{code}.json").write_text(json.dumps(read_package(code, RAW / code), ensure_ascii=False, indent=2))
    return out


def main():
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("--readings", type=Path, help="a folder with P01.json and P02.json already read")
    args = ap.parse_args()
    folder = args.readings or read_now(ROOT / "data/raw/reader_gate" / date.today().isoformat())
    new = total([score(json.loads((CONFIRMED / f"{c}.json").read_text()), json.loads((folder / f"{c}.json").read_text()))
                 for c in PACKAGES])
    base_file = HERE / "baseline.json"
    base = json.loads(base_file.read_text())
    kept = not_worse(new, base.get("score"))
    line = (f"| {date.today().isoformat()} | {laptop_model()} / {online_model()} | "
            f"{files_fingerprint()['ingest/prompts/reader.md'][:8]} | {new['right']} | {new['wrong']} | {new['missed']} | "
            f"{new['invented']} | {'kept' if kept else 'refused'} | {', '.join(new['errors']) or '-'} |\n")
    with open(HERE / "run_log.md", "a") as f:
        f.write(line)
    print(line.strip())
    if not kept:
        old = base["score"]
        print(f"Refused: {new['right']} right against {old['right']}, {new['wrong'] + new['invented']} errors against "
              f"{old['wrong'] + old['invented']}. Keep the old reader (git checkout the reader files).")
        sys.exit(1)
    base_file.write_text(json.dumps({**fingerprint(), "scored_on": date.today().isoformat(),
                                     "score": {k: new[k] for k in ("right", "wrong", "missed", "invented")}}, indent=2) + "\n")
    print("Kept: baseline.json now names this reader.")


if __name__ == "__main__":
    sys.path.insert(0, str(ROOT))
    main()
