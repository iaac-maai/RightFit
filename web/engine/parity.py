"""For web/worker/maf_engine.test.ts, which checks that the TypeScript port of the MAF checks answers as this Python
does. "base" prints the example packages and the rule tables as the site keeps them; "run" reads a list of requests
and prints, for each, what the Python engine answers (entry.py's errors included). Standard library only."""
import json
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT))

from app.engine import handle  # noqa: E402
from checks.maf.rules import library, load  # noqa: E402


def answer(body):
    try:
        return handle(body)
    except ValueError as e:
        return {"error": str(e)}
    except (KeyError, TypeError, StopIteration, IndexError, AttributeError) as e:
        return {"error": f"The request did not fit ({type(e).__name__}: {e})."}


if sys.argv[1] == "base":
    packages = [json.loads((ROOT / f"data/maf/extracted/{p}.json").read_text()) for p in ("P01", "P02")]
    tables = {"rules": load("rules.csv"), "family_documents": load("family_documents.csv"), "checklist": load("checklist.csv"),
              "sustainability": load("sustainability.csv"), "refrigerant_gwp": load("refrigerant_gwp.csv"),
              "library": library(), "consultant": load("consultant_rules.csv")}
    print(json.dumps({"packages": packages, "tables": tables}, ensure_ascii=False))
else:
    print(json.dumps([answer(body) for body in json.load(sys.stdin)], ensure_ascii=False))
