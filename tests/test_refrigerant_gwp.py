"""The GWP of a refrigerant the documents name but don't rate (issue #35). Invented packages; the table is in Git."""
import json
from pathlib import Path

import pytest

from checks.maf import checks as c
from checks.maf.refrigerants import SOURCE_LABEL, components, gwp, key, round_gwp
from checks.maf.rules import load
from maf_cases import ctx, item, pkg, v

ROOT = Path(__file__).resolve().parents[1]
ROWS = load("refrigerant_gwp.csv")
VERIFIED = [{**r, "status": "verified", "checked_by": "Luca"} for r in ROWS]
WAITING = [{**r, "status": "to_confirm", "checked_by": ""} for r in ROWS]


@pytest.mark.parametrize("row", [r for r in ROWS if r["components"]], ids=lambda r: r["name"])
def test_each_blend_by_annex_vi_matches_the_published_value(row):
    assert gwp(row["name"], VERIFIED)[0] == float(row["published_gwp"])


def test_every_row_has_its_source_and_a_status():
    for row in ROWS:
        assert "2024/573" in row["source"] and row["status"] in ("to_confirm", "verified"), row["name"]
        assert bool(row["gwp"]) != bool(row["components"]), row["name"]   # a value or a composition, never both
        if row["components"]:
            assert abs(sum(share for _, share in components(row)) - 100) < 0.01, row["name"]


def test_names_are_matched_however_they_are_written():
    assert key("R410A") == key("R-410 A") == key("r-410a")
    for name in ("R32", "R-32", "HFC-32", "hfc32"):
        assert gwp(name, VERIFIED)[0] == 675
    assert gwp("R-1234ze(E)", VERIFIED)[0] == 1.37


def test_rounding_like_the_published_tables():
    assert round_gwp(2087.5) == 2088 and round_gwp(145.53) == 146 and round_gwp(0.015) == 0.02


def test_nothing_counts_until_luca_verifies_the_rows_behind_it():
    assert gwp("R-410A", WAITING)[0] is None and gwp("R-410A", WAITING, verified_only=False)[0] == 2088
    half = [{**r, "status": "verified"} if r["name"] in ("R-410A", "HFC-32") else r for r in WAITING]
    assert gwp("R-410A", half)[0] is None   # HFC-125 is still to confirm
    assert gwp("R-999X", VERIFIED) == (None, None)


def outdoor(**values):
    base = dict(refrigerant=v("R410A"), gwp=v(None), odp=v(0), refrigerant_charge=v(4.1, "kg"))
    return item("O1", "outdoor_unit", "SYN-OU", **{**base, **values})


def sus3(results):
    return next(r for r in results if r["rules"] == ["SUS-3"])


def test_g_uses_the_table_once_verified_and_says_where_the_value_comes_from():
    context = {**ctx(), "refrigerant_gwp": VERIFIED}
    r = sus3(c.g_sustainability(pkg([outdoor()], []), context))
    assert r["params"]["state"] == "not met" and "2088" in r["reason"] and SOURCE_LABEL in r["reason"]
    r = sus3(c.g_sustainability(pkg([outdoor(refrigerant=v("R-290"))], []), context))
    assert r["params"]["state"] == "met" and "0.02" in r["reason"]


def test_g_shows_the_value_but_keeps_it_missing_while_the_table_waits_for_luca():
    r = sus3(c.g_sustainability(pkg([outdoor()], []), {**ctx(), "refrigerant_gwp": WAITING}))
    assert r["params"]["state"] == "missing" and "gives 2088 once Luca confirms the table" in r["reason"]


def test_a_gwp_stated_in_the_package_wins_over_the_table():
    context = {**ctx(), "refrigerant_gwp": VERIFIED}
    r = sus3(c.g_sustainability(pkg([outdoor(gwp=v(2000))], []), context))
    assert "2000" in r["reason"] and SOURCE_LABEL not in r["reason"]


def test_an_unknown_refrigerant_stays_missing():
    context = {**ctx(), "refrigerant_gwp": VERIFIED}
    r = sus3(c.g_sustainability(pkg([outdoor(refrigerant=v("R-999X"))], []), context))
    assert r["params"]["state"] == "missing" and "regulation table" not in r["reason"]


def test_luca_verified_the_whole_table_on_15_dec_2026():
    assert all(r["status"] == "verified" and r["checked_by"] == "Luca" for r in ROWS)
    assert gwp("R-410A")[0] == 2088


def test_p02_outdoor_unit_gets_the_r410a_value_shown_alongside():
    p02 = json.loads((ROOT / "data/maf/extracted/P02.json").read_text())
    r = next(r for r in c.g_sustainability(p02, ctx()) if r["item"] == "P02-2" and r["rules"] == ["SUS-3"])
    assert "R410A" in r["reason"] and "2088" in r["reason"]
