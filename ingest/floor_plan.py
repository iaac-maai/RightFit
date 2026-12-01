"""Read the project's floor plan from a DXF and keep the architecture: walls, columns, glazing and doors. No AI here.

The drawing belongs to the client: the DXF and the plan this writes stay on the laptop (data/raw/, git-ignored) and go
online only into the locked project, through the Fit check page (spec/features/floor_plan.md).

    python -m ingest.floor_plan plan.dxf plan.json --room D-04 --size 4950x5630 [--level Basement] [--use "Pump room"]

How it works:
- Layers are sorted by their AIA names (A-WALL, S-COLS, A-GLAZ, A-DOOR ...), also inside an xref bound into the
  drawing ("xref$0$A-WALL-____-MCUT"). Cables, trays, sockets, bonding, hatches, text and dimensions are left out.
- The room is found from its size: the rectangle between wall lines whose inside is the size Revit gives for the room
  (within 25 mm). If several fit, the closest in size is taken, and between equals the one nearest the room's label;
  if none, the plan is not written, rather than guessed.
- Layer names, which carry the client's project name, are not written to the plan.
"""
import argparse
import json
import math
import re
from datetime import date

KEEP = {
    "A-WALL-____-MCUT": "wall", "A-WALL-____-OTLN": "wall", "I-WALL-____-MCUT": "wall", "I-WALL-____-OTLN": "wall",
    "S-COLS-____-MCUT": "wall", "S-COLS-____-OTLN": "wall", "A-GLAZ-____-MCUT": "wall", "A-GLAZ-CWMG-MCUT": "wall",
    "A-GLAZ-CURT-MCUT": "wall", "A-DOOR-____-OTLN": "door", "A-DOOR-OPNG-OTLN": "door", "A-DOOR-____-MCUT": "door",
}
LABEL = "A-AREA-____-IDEN"
TOLERANCE = 25  # mm: how far the room in the plan may differ from Revit's room


def kind_of(layer):
    """'wall', 'door' or None for a layer name, also when it sits inside a bound xref."""
    return KEEP.get(layer.split("$0$")[-1])


def segments(e):
    """The straight pieces of a line, polyline or arc, as (x1, y1, x2, y2); arcs in pieces of 11.25 degrees."""
    t = e.dxftype()
    if t == "LINE":
        a, b = e.dxf.start, e.dxf.end
        yield (a.x, a.y, b.x, b.y)
    elif t == "LWPOLYLINE":
        pts = [(p[0], p[1]) for p in e.get_points("xy")]
        if e.closed and pts:
            pts.append(pts[0])
        yield from ((x1, y1, x2, y2) for (x1, y1), (x2, y2) in zip(pts, pts[1:]))
    elif t == "POLYLINE":
        pts = [(v.dxf.location.x, v.dxf.location.y) for v in e.vertices]
        if e.is_closed and pts:
            pts.append(pts[0])
        yield from ((x1, y1, x2, y2) for (x1, y1), (x2, y2) in zip(pts, pts[1:]))
    elif t == "ARC":
        c, r = e.dxf.center, e.dxf.radius
        a0, a1 = math.radians(e.dxf.start_angle), math.radians(e.dxf.end_angle)
        if a1 < a0:
            a1 += 2 * math.pi
        n = max(2, int((a1 - a0) / (math.pi / 16)))
        pts = [(c.x + r * math.cos(a0 + (a1 - a0) * i / n), c.y + r * math.sin(a0 + (a1 - a0) * i / n)) for i in range(n + 1)]
        yield from ((x1, y1, x2, y2) for (x1, y1), (x2, y2) in zip(pts, pts[1:]))


def entities(space, depth=0):
    """Every entity, with blocks opened (an xref bound into the drawing is a block)."""
    for e in space:
        if e.dxftype() == "INSERT" and depth < 4:
            try:
                yield from entities(list(e.virtual_entities()), depth + 1)
            except Exception:  # a block ezdxf cannot open is left out, and counted
                yield None
        else:
            yield e


def read(path):
    """The walls, doors and room labels of a DXF, and how many blocks could not be opened."""
    import ezdxf
    doc = ezdxf.readfile(path)
    lines, labels, skipped = {"wall": [], "door": []}, [], 0
    for e in entities(doc.modelspace()):
        if e is None:
            skipped += 1
            continue
        layer = e.dxf.get("layer", "0")
        if e.dxftype() in ("TEXT", "MTEXT") and layer.split("$0$")[-1] == LABEL:
            p = e.dxf.insert
            if e.dxftype() == "TEXT" and (e.dxf.get("halign", 0) or e.dxf.get("valign", 0)) and e.dxf.hasattr("align_point"):
                p = e.dxf.align_point
            labels.append({"text": (e.plain_text() if e.dxftype() == "MTEXT" else e.dxf.text).strip(), "x": p.x, "y": p.y})
            continue
        k = kind_of(layer)
        if k:
            lines[k].extend(segments(e))
    return lines, labels, skipped


def find_room(walls, size, near=None):
    """The rectangle between wall lines whose inside is size (width, depth) in mm, as its four corners, or None.

    Width runs along x and depth along y, as in Revit's room. Near is the room label's point, used between rectangles
    of the same size.
    """
    w, d = size
    xs = sorted({round(a) for a, b, c, e in walls if abs(a - c) < 1})  # vertical wall lines
    ys = sorted({round(b) for a, b, c, e in walls if abs(b - e) < 1})  # horizontal wall lines
    vert = [(round(a), min(b, e), max(b, e)) for a, b, c, e in walls if abs(a - c) < 1]
    horiz = [(round(b), min(a, c), max(a, c)) for a, b, c, e in walls if abs(b - e) < 1]
    found = []
    for x0 in xs:
        for x1 in (x for x in xs if abs(x - x0 - w) <= TOLERANCE):
            for y0 in ys:
                for y1 in (y for y in ys if abs(y - y0 - d) <= TOLERANCE):
                    # each side must be a wall line that runs along most of it (a door may break it)
                    def covered(lines, at, lo, hi):
                        run = sum(min(h, hi) - max(l, lo) for p, l, h in lines if p == at and h > lo and l < hi)
                        return run >= 0.6 * (hi - lo)
                    if (covered(vert, x0, y0, y1) and covered(vert, x1, y0, y1)
                            and covered(horiz, y0, x0, x1) and covered(horiz, y1, x0, x1)):
                        found.append((x0, y0, x1, y1))
    if not found:
        return None
    # the closest size first; between rooms of the same size, the one nearest the label
    gap = lambda r: abs(r[2] - r[0] - w) + abs(r[3] - r[1] - d)
    far = lambda r: math.hypot((r[0] + r[2]) / 2 - near[0], (r[1] + r[3]) / 2 - near[1]) if near else 0
    found.sort(key=lambda r: (gap(r) // 10, far(r)))
    x0, y0, x1, y1 = found[0]
    return [[x0, y0], [x1, y0], [x1, y1], [x0, y1]]


def plan(path, room, size, level="Floor", use=None, margin=3000):
    """The plan the site draws, or raises ValueError when the room is not in the drawing."""
    lines, labels, skipped = read(path)
    label = next((t for t in labels if t["text"].replace(" ", "") == room.replace(" ", "")), None)
    outline = find_room(lines["wall"], size, (label["x"], label["y"]) if label else None)
    if not outline:
        raise ValueError(f"No room of {size[0]} x {size[1]} mm between the walls of {path}: check the size in Revit.")
    # the building is where most walls are: drop the drawing frame and far-away lines by keeping the middle 99%
    xs = sorted(v for s in lines["wall"] for v in (s[0], s[2]))
    ys = sorted(v for s in lines["wall"] for v in (s[1], s[3]))
    cut = lambda v: (v[int(len(v) * 0.005)], v[int(len(v) * 0.995) - 1])
    (bx0, bx1), (by0, by1) = cut(xs), cut(ys)
    bounds = [bx0 - margin, by0 - margin, bx1 + margin, by1 + margin]
    inside = lambda s: all(bounds[0] <= s[i] <= bounds[2] for i in (0, 2)) and all(bounds[1] <= s[i] <= bounds[3] for i in (1, 3))

    def clean(segs):
        seen, out = set(), []
        for s in segs:
            if not inside(s) or (abs(s[0] - s[2]) < 1 and abs(s[1] - s[3]) < 1):
                continue
            k = tuple(round(v / 5) for v in s)
            if k in seen or (k[2], k[3], k[0], k[1]) in seen:
                continue
            seen.add(k)
            out.append([round(v) for v in s])
        return out

    out = {"level": level, "bounds": [round(v) for v in bounds], "wall": clean(lines["wall"]), "door": clean(lines["door"]),
           "room": {"name": room, "outline": outline}, "source": f"{path.rsplit('/', 1)[-1].rsplit(chr(92), 1)[-1]}, read {date.today().isoformat()}"}
    if use:
        out["room"]["use"] = use
    return out, skipped


def main():
    ap = argparse.ArgumentParser(description=__doc__.split("\n")[0])
    ap.add_argument("dxf")
    ap.add_argument("out")
    ap.add_argument("--room", required=True, help="the room's name, as in Revit and the drawing (D-04)")
    ap.add_argument("--size", required=True, help="the room's inside size in Revit, width x depth in mm (4950x5630)")
    ap.add_argument("--level", default="Floor")
    ap.add_argument("--use", default=None, help="what the room is for, as the drawing says")
    a = ap.parse_args()
    size = tuple(int(v) for v in re.split(r"[x×*]", a.size.lower()))
    result, skipped = plan(a.dxf, a.room, size, a.level, a.use)
    with open(a.out, "w", encoding="utf-8") as f:
        json.dump(result, f, separators=(",", ":"))
    print(f"{a.room}: {result['room']['outline'][0]} to {result['room']['outline'][2]}; "
          f"{len(result['wall'])} wall and {len(result['door'])} door lines; {skipped} blocks could not be opened")


if __name__ == "__main__":
    main()
