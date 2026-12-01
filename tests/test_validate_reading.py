"""The AI reader's answer is refused whole when it breaks the data rule (issue 20a). Invented data only."""
import json
from copy import deepcopy
from pathlib import Path

import pytest

from ingest.validate_reading import as_reader_answer, on_page, validate

ROOT = Path(__file__).resolve().parents[1]
PAGES = {"SYN_sheet.pdf": ["Rated flow Q = 15 m3/h at head H = 50 mCA", ""]}


def answer():
    value = {"value": 15, "unit": "m3/h", "source": "SYN_sheet.pdf", "page": 1, "quote": "Q = 15 m3/h",
             "status": "extracted", "checked_by": None, "note": None}
    return {"documents": [{"file": "SYN_sheet.pdf", "pages": 2, "text_layer": True, "languages": ["en"],
                           "method": "text", "doc_type": "data_sheet", "covers": ["SYN-1"], "issuer": None,
                           "issue_date": None, "valid_until": None, "cites": [], "listed_as": None,
                           "status": "extracted", "notes": None}],
            "items": [{"id": "SYN-1", "name": "booster set", "family": "pump", "brand": None, "model": "SYN-1",
                       "range": None, "values": {"flow": value}}],
            "notes_for_reviewer": []}


def errors(a, **kw):
    return [p for p in validate(a, pages=kw.pop("pages", PAGES), **kw) if p["level"] == "error"]


def test_a_good_answer_passes():
    assert errors(answer()) == []


def test_whole_words_only():
    assert on_page("15 bar", "PN 15 bar")
    assert not on_page("5 bar", "PN 15 bar")
    assert on_page("Presiune", "presiune maximă")
    assert on_page("Ş", "ș")   # cedilla and comma below read alike


@pytest.mark.parametrize("change, message", [
    (lambda v: v.update(status="verified"), "status"),
    (lambda v: v.update(checked_by="someone"), "checked_by"),
    (lambda v: v.update(quote=" ".join(["word"] * 16)), "longer than 15"),
    (lambda v: v.update(quote="Q = 5 m3/h"), "not on the page"),
    (lambda v: v.update(page=3), "does not exist"),
    (lambda v: v.update(source="SYN_other.pdf"), "not a file"),
    (lambda v: v.update(value=None, status="unclear", note=None), "not found"),
    (lambda v: v.update(value=None), "not found"),
])
def test_a_broken_value_is_refused(change, message):
    a = answer()
    change(a["items"][0]["values"]["flow"])
    assert any(message in p["message"] for p in errors(a))


def test_a_page_with_no_text_is_a_warning_not_an_error():
    a = answer()
    a["items"][0]["values"]["flow"]["page"] = 2
    problems = validate(a, pages=PAGES)
    assert [p["level"] for p in problems] == ["warning"]


def test_a_name_from_the_list_refuses_the_answer_without_repeating_it():
    a = answer()
    a["notes_for_reviewer"].append("Sent by SYN Person")
    found = errors(a, names=["syn person"])
    assert found and all("syn person" not in json.dumps(p).lower() for p in found)


def test_unknown_types_and_repeated_ids_are_refused():
    a = answer()
    a["documents"][0]["doc_type"] = "brochure"
    a["items"][0]["family"] = "chiller"
    a["items"].append(deepcopy(a["items"][0]))
    messages = " ".join(p["message"] for p in errors(a))
    assert "doc_type" in messages and "family" in messages and "repeat" in messages


@pytest.mark.parametrize("package", ["P01", "P02"])
def test_the_committed_packages_pass_as_reader_answers(package):
    pkg = json.loads((ROOT / f"data/maf/extracted/{package}.json").read_text())
    assert errors(as_reader_answer(pkg), pages=None) == []
