"""The GWP of a refrigerant the documents name but don't rate (issue #35). No AI here.

Single substances take the value printed in Regulation (EU) 2024/573 (Annexes I, II and VI); a blend is the weighted
average of its components, as Annex VI says: the sum of each weight fraction times its GWP. Every row of
data/maf/refrigerant_gwp.csv records its source and status; only rows Luca verified count in a check (he verified all of them on 15 Dec 2026).
A GWP found here is always labelled "from the regulation table", never as read from the package.
"""
import re
from decimal import ROUND_HALF_UP, Decimal

from checks.maf.rules import load

SOURCE_LABEL = "from the regulation table (Regulation (EU) 2024/573), not from the package"


def key(name):
    """'R410A', 'R-410 A' and 'r-410a' are one refrigerant; HFC-32 and R-32 too (through the aliases)."""
    return re.sub(r"[^A-Z0-9()]", "", str(name).upper())


def table(rows=None):
    rows = rows if rows is not None else load("refrigerant_gwp.csv")
    out = {}
    for row in rows:
        for name in [row["name"], *filter(None, row["aliases"].split(";"))]:
            out[key(name)] = row
    return out


def round_gwp(x):
    """Whole numbers from 10 up, as the published tables print them (R-410A: 2 087.5 gives 2 088); two decimals below."""
    places = Decimal("1") if x >= 10 else Decimal("0.01")
    return float(Decimal(str(x)).quantize(places, rounding=ROUND_HALF_UP))


def components(row):
    return [(name, float(share)) for name, share in (part.split(":") for part in row["components"].split(";"))]


def gwp(name, rows=None, verified_only=True):
    """(GWP, row) for a refrigerant name, or (None, row or None) when it is unknown, unverified or a part is missing.

    verified_only=False gives the value a row would give once Luca confirms it, to show alongside, never to count."""
    t = table(rows)
    row = t.get(key(name))
    if row is None:
        return None, None
    usable = (lambda r: r["status"] == "verified") if verified_only else (lambda r: True)
    if not row["components"]:
        return (float(row["gwp"]), row) if usable(row) else (None, row)
    parts = [(t.get(key(n)), share) for n, share in components(row)]
    if not usable(row) or any(p is None or not usable(p) or p["components"] for p, _ in parts):
        return None, row
    return round_gwp(sum(share / 100 * float(p["gwp"]) for p, share in parts)), row
