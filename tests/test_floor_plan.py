"""The floor plan reader (ingest/floor_plan.py) on a small plan drawn here, not the client's drawing."""
import pytest

ezdxf = pytest.importorskip("ezdxf")
from ingest import floor_plan  # noqa: E402


def _drawing(tmp_path):
    doc = ezdxf.new()
    msp = doc.modelspace()
    for layer in ("A-WALL-____-MCUT", "A-DOOR-____-OTLN", "IE-PAT CABLURI", "A-AREA-____-IDEN"):
        doc.layers.add(layer)
    # an outer box 12 x 8 m with a wall at x = 5 m: two rooms, 5 x 8 and 7 x 8 (inside faces of 100 mm walls)
    for x0, y0, x1, y1 in ((0, 0, 12000, 8000), (100, 100, 4950, 7900), (5050, 100, 11900, 7900)):
        msp.add_lwpolyline([(x0, y0), (x1, y0), (x1, y1), (x0, y1)], close=True, dxfattribs={"layer": "A-WALL-____-MCUT"})
    msp.add_arc((4950, 3000), 900, 90, 180, dxfattribs={"layer": "A-DOOR-____-OTLN"})
    msp.add_line((0, 4000), (12000, 4000), dxfattribs={"layer": "IE-PAT CABLURI"})  # a cable tray: left out
    msp.add_text("D-04", dxfattribs={"layer": "A-AREA-____-IDEN", "insert": (8000, 4000)})
    # a block, as a bound xref is: its walls count too
    blk = doc.blocks.new("xref")
    blk.add_line((0, 0), (0, 1000), dxfattribs={"layer": "xref$0$S-COLS-____-OTLN"})
    msp.add_blockref("xref", (20000, 0))
    path = tmp_path / "plan.dxf"
    doc.saveas(path)
    return str(path)


def test_walls_and_doors_kept_cables_left_out(tmp_path):
    lines, labels, skipped = floor_plan.read(_drawing(tmp_path))
    assert len(lines["wall"]) == 13  # three boxes of four sides, and the column in the block
    assert len(lines["door"]) >= 2  # the door swing, in pieces
    assert skipped == 0
    assert labels[0]["text"] == "D-04"


def test_room_found_by_its_size_and_none_when_no_room_has_it(tmp_path):
    path = _drawing(tmp_path)
    out, _ = floor_plan.plan(path, "D-04", (6850, 7800), "Basement")
    assert out["room"]["outline"] == [[5050, 100], [11900, 100], [11900, 7900], [5050, 7900]]
    assert "layers" not in out and "IE-PAT" not in str(out)  # no layer names leave the laptop
    with pytest.raises(ValueError, match="No room of 3000 x 3000"):
        floor_plan.plan(path, "D-04", (3000, 3000))


def test_layers_inside_a_bound_xref_are_read_by_their_own_name():
    assert floor_plan.kind_of("IE_xref$0$A-WALL-____-MCUT") == "wall"
    assert floor_plan.kind_of("A-DOOR-____-OTLN") == "door"
    assert floor_plan.kind_of("E-CTN-PL-JG2-HATCH") is None
