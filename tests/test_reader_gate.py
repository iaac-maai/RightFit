"""The AI reader gate (eval/reader_gate/gate.py): a changed reader is kept only if it reads P01 and P02 no worse."""
import json

from eval.reader_gate.gate import CONFIRMED, HERE, fingerprint, not_worse, same, score, total


def test_the_reader_on_main_is_the_one_the_gate_scored():
    # Fails when the prompt, the schema or a model changed without a kept gate run: run
    # python3 -m eval.reader_gate.gate on the laptop; it rewrites baseline.json only if the new reader is no worse.
    base = json.loads((HERE / "baseline.json").read_text())
    assert {k: base[k] for k in ("files", "laptop_model", "online_model")} == fingerprint()


def test_the_gate_counts_the_95_confirmed_values():
    # Luca's confirmed readings scored against themselves: every confirmed value right, nothing else
    t = total([score(*[json.loads((CONFIRMED / f"{c}.json").read_text())] * 2) for c in ("P01", "P02")])
    assert t["right"] == 95 and t["wrong"] == t["missed"] == 0
    assert t["invented"] == 0   # the confirmed readings leave the 21 values not stated empty


def test_values_are_compared_by_value_unit_and_plain_text():
    assert same({"value": 15, "unit": "m3/h"}, {"value": 15.0, "unit": "m3/h"})
    assert not same({"value": 15, "unit": "m3/h"}, {"value": 15, "unit": "l/s"})
    assert same({"value": 15, "unit": "m3/h"}, {"value": "15 m³/h", "unit": None})
    assert same({"value": "3 x 380-415 V, 50 Hz"}, {"value": "3x380-415V 50Hz"})
    assert not same({"value": "R32"}, {"value": "R410A"})


def test_right_wrong_missed_and_invented():
    confirmed = {"items": [{"id": "P01-1", "values": {
        "flow": {"value": 15, "unit": "m3/h", "status": "verified"},
        "head": {"value": 50, "unit": "m", "status": "verified"},
        "power": {"value": 4, "unit": "kW", "status": "verified"},
        "weight": {"value": None, "unit": None, "status": "unclear"}}}]}
    read = {"items": [{"id": "P01-1", "values": {
        "flow": {"value": 15, "unit": "m3/h"}, "head": {"value": 45, "unit": "m"},
        "weight": {"value": 80, "unit": "kg"}}}]}
    s = score(confirmed, read)
    assert (s["right"], s["wrong"], s["missed"], s["invented"]) == (1, 1, 1, 1)
    assert s["errors"] == ["P01-1.head wrong", "P01-1.weight invented"]


def test_a_reader_is_kept_only_if_not_worse():
    old = {"right": 80, "wrong": 5, "missed": 10, "invented": 2}
    assert not_worse(old, None)
    assert not_worse({**old, "right": 81, "missed": 9}, old)
    assert not not_worse({**old, "right": 79, "missed": 11}, old)
    assert not not_worse({**old, "wrong": 4, "invented": 4}, old)


def test_items_named_by_the_reader_are_matched_in_form_order():
    confirmed = {"items": [{"id": "P01-1", "values": {"flow": {"value": 15, "unit": "m3/h", "status": "verified"}}},
                           {"id": "P01-2", "values": {"flow": {"value": 8, "unit": "m3/h", "status": "verified"}}}]}
    read = {"items": [{"id": "hydro_multi_e", "values": {"flow": {"value": 15, "unit": "m3/h"}}},
                      {"id": "dpk_stormwater", "values": {"flow": {"value": 9, "unit": "m3/h"}}}]}
    s = score(confirmed, read)
    assert (s["right"], s["wrong"], s["missed"]) == (1, 1, 0)
