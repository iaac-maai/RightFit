"""The package reader keeps only answers the validator accepts (invented data, no AI called)."""
import pytest

from ingest import read_package as rp

PAGES = {"sheet.pdf": ["Pump data. Rated flow 15 m3/h at 50 mCA."]}


def value(v, quote, status="extracted"):
    return {"value": v, "unit": "m3/h", "source": "sheet.pdf", "page": 1, "quote": quote, "status": status,
            "checked_by": None, "note": None}


def answer(quote):
    return {"documents": [{"file": "sheet.pdf", "pages": 1, "text_layer": True, "languages": ["en"], "method": "text",
                           "doc_type": "data_sheet", "covers": ["X1"], "issuer": None, "issue_date": None,
                           "valid_until": None, "cites": [], "listed_as": None, "status": "extracted", "notes": None}],
            "items": [{"id": "pump-1", "name": "Pump", "family": "pump", "brand": None, "model": "X1", "range": None,
                       "values": {"flow": value(15, quote)}}],
            "notes_for_reviewer": []}


@pytest.fixture
def package(tmp_path, monkeypatch):
    (tmp_path / "sheet.pdf").write_bytes(b"")
    monkeypatch.setattr(rp, "the_form", lambda folder: {"form_no": "IS 001", "revision": 0})
    monkeypatch.setattr(rp, "page_texts", lambda path: PAGES[path.name])
    return tmp_path


def test_an_answer_with_quotes_on_their_pages_is_kept_as_ai_output(package):
    reading = rp.read_package("P09", package, ask=lambda *a, **k: (answer("Rated flow 15 m3/h"), "sonnet"))
    assert reading["package"] == "P09" and "AI reader" in reading["read_by"]
    assert reading["items"][0]["values"]["flow"]["status"] == "extracted"


def test_an_answer_with_a_quote_not_on_its_page_is_refused_whole(package):
    with pytest.raises(ValueError, match="refused"):
        rp.read_package("P09", package, ask=lambda *a, **k: (answer("Rated flow 25 m3/h"), "sonnet"))


def test_the_prompt_gives_every_page_and_marks_a_scan():
    text = rp.prompt_text({"form_no": "IS 001"}, {"a.pdf": ["one", " "]})
    assert "=== FILE: a.pdf (2 pages) ===" in text and "--- page 2 ---\n(no text on this page: a scan)" in text


def test_revision_and_date_as_other_forms_write_them():
    from ingest.maf_form import _date, _revision
    assert [_revision(t) for t in ("0", "00", "REV00", "REV 02")] == [0, 0, 0, 2]
    assert _date("20/5/2026") == _date("20.05.2026") == "2026-05-20"


def test_a_duty_point_only_the_form_states_is_quoted_from_the_form():
    from ingest.validate_reading import validate
    form = {"source": "MAF_IT_008.xls", "items_raw": [{"name": "Pompe circulatie", "brand": "Grundfos", "model": "MAGNA3"}],
            "used_for_raw": ["Electropompă circulaţie\n Q = 10,8 mc/h; H = 3 mCA"]}
    pages = rp.with_form(form, {"a.pdf": ["MAGNA3 40-60 F"]})
    flow = {"value": 10.8, "unit": "mc/h", "source": "MAF_IT_008.xls", "page": 1, "quote": "Q = 10,8 mc/h",
            "status": "extracted", "checked_by": None, "note": None}
    answer = {"documents": [], "notes_for_reviewer": [],
              "items": [{"id": "P53-1", "family": "pump", "values": {"duty_flow": flow}}]}
    assert not [p for p in validate(answer, pages=pages) if p["level"] == "error"]
    flow["quote"] = "Q = 11 mc/h"   # not on the form: refused
    assert [p for p in validate(answer, pages=pages) if p["level"] == "error"]


def test_the_reader_is_told_a_primary_circuit_pump_is_not_drinking_water():
    # Luca on P55: a pump on the primary of the DHW exchanger carries heating water, not drinking water (H1)
    from pathlib import Path
    text = Path(__file__).parent.parent.joinpath("ingest/prompts/reader.md").read_text()
    assert "the primary side of a heat exchanger or DHW tank included" in text
