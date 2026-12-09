"""G: what a package shows for the LEED, BREEAM and VERDE credits (docs/sustainability_values.md). Invented data."""
import json
from pathlib import Path

from checks.maf import checks as c
from checks.maf.status import draft_status
from maf_cases import PUMP, ctx, doc, item, pkg, v

ROOT = Path(__file__).resolve().parents[1]


def states(results):
    return {(r["item"], r["rules"][0]): r["params"]["state"] for r in results}


def outdoor(**values):
    base = dict(refrigerant=v("R32"), gwp=v(675), odp=v(0), refrigerant_charge=v(2.4, "kg"))
    return item("O1", "outdoor_unit", "SYN-OU-12", **{**base, **values})


def test_every_result_is_info_so_the_draft_status_never_changes():
    results = c.g_sustainability(pkg([outdoor(odp=v(0.05)), item("A1", "ahu", "SYN-AHU", filter_supply=v("F5"))],
                                     []), ctx())
    assert results and {r["result"] for r in results} == {"info"}
    assert draft_status(results)[0] == "A"


def test_filter_class_reads_epm1_and_merv():
    for text, state in (("ePM1 60 %", "met"), ("ISO Coarse + ePM1 55 %", "met"), ("ePM10 50 %", "unclear"),
                        ("ePM1 40 %", "not met"), ("MERV 13", "met"), ("MERV 11", "not met"), ("F7", "unclear")):
        ahu = item("A1", "ahu", "SYN-AHU", filter_supply=v(text))
        assert states(c.g_sustainability(pkg([ahu], []), ctx()))[("A1", "SUS-1")] == state, text


def test_refrigerant_rows_only_for_equipment_that_holds_refrigerant():
    plain_ahu = item("A1", "ahu", "SYN-AHU", filter_supply=v("ePM1 60 %"))
    dx_ahu = item("A2", "ahu", "SYN-AHU-DX", filter_supply=v("ePM1 60 %"), dx_refrigerant=v("R32"))
    got = states(c.g_sustainability(pkg([plain_ahu, dx_ahu, PUMP], []), ctx()))
    assert ("A1", "SUS-2") not in got and ("A2", "SUS-2") in got
    assert not any(k[0] == PUMP["id"] and k[1] in ("SUS-2", "SUS-3", "SUS-4") for k in got)


def test_odp_gwp_and_the_four_refrigerant_values():
    got = states(c.g_sustainability(pkg([outdoor()], []), ctx()))
    assert got[("O1", "SUS-2")] == "met" and got[("O1", "SUS-3")] == "not met" and got[("O1", "SUS-4")] == "met"
    got = states(c.g_sustainability(pkg([outdoor(refrigerant=v("R744"), gwp=v(1))], []), ctx()))
    assert got[("O1", "SUS-3")] == "met"
    gaps = c.g_sustainability(pkg([outdoor(gwp=v(None), odp=v(None))], []), ctx())
    four = next(r for r in gaps if r["rules"] == ["SUS-4"])
    assert four["params"]["state"] == "missing" and "GWP, ODP" in four["reason"]


def test_a_gwp_that_is_not_a_number_is_unclear_not_an_error():
    got = states(c.g_sustainability(pkg([outdoor(gwp=v("see table"))], []), ctx()))
    assert got[("O1", "SUS-3")] == "unclear"


def test_epd_in_the_package_or_the_library():
    epd = doc("epd.pdf", "epd", ["SYN-OU-12"])
    assert states(c.g_sustainability(pkg([outdoor()], [epd]), ctx()))[("O1", "SUS-5")] == "met"
    assert states(c.g_sustainability(pkg([outdoor()], []), ctx()))[("O1", "SUS-5")] == "missing"
    lib = {"documents": [{"brand": "x", "doc_type": "epd", "covers": ["SYN-OU"], "title": "EPD SYN outdoor units"}],
           "not_found": []}
    context = c.context("RO", None, None, lib=lib)
    assert states(c.g_sustainability(pkg([outdoor()], []), context))[("O1", "SUS-5")] == "met"


def test_tables_given_online_are_used_and_an_old_import_without_them_gives_no_results(monkeypatch):
    context = ctx()
    context["sustainability"] = [r for r in c.load("sustainability.csv") if r["id"] == "SUS-5"]
    assert {r["rules"][0] for r in c.g_sustainability(pkg([outdoor()], []), context)} == {"SUS-5"}

    old_import = {**ctx(), "sustainability": None}

    def gone(name):
        raise FileNotFoundError(name)
    monkeypatch.setattr(c, "load", gone)
    assert c.g_sustainability(pkg([outdoor()], []), old_import) == []


def test_the_p02_ahu_meets_the_filter_row_and_its_dx_coil_lacks_gwp_and_odp():
    p02 = json.loads((ROOT / "data/maf/extracted/P02.json").read_text())
    got = states(c.g_sustainability(p02, ctx()))
    assert got[("P02-1", "SUS-1")] == "met"
    assert got[("P02-1", "SUS-4")] == "missing" and got[("P02-2", "SUS-4")] == "missing"


def test_every_row_has_a_check_a_scheme_and_a_source():
    for row in c.load("sustainability.csv"):
        assert row["id"] in c.SUSTAINABILITY and row["scheme"] and row["source"].startswith("https://")
