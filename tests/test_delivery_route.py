"""The way in (ingest/delivery_route.py): doors read from their drawn leaves, a route through the named doors, and the
narrowest passage between walls along it, on a small drawn plan."""
import math

from ingest.delivery_route import doors, route


def swing(cx, cy, r, up=True):
    """A single door drawn as the plan draws it: the open leaf and its quarter-circle swing, hinged at (cx, cy)."""
    s = 1 if up else -1
    lines = [[cx, cy, cx, cy + s * r]]
    for k in range(8):
        a, b = math.pi / 2 * k / 8, math.pi / 2 * (k + 1) / 8
        lines.append([cx + r * math.sin(a), cy + s * r * math.cos(a), cx + r * math.sin(b), cy + s * r * math.cos(b)])
    return lines


def plan():
    # a corridor 2000 mm wide, from a door in its south wall to a room at its north end, through a door in a cross wall
    wall = [[0, 0, 4000, 0], [6000, 0, 10000, 0],          # south wall, with a 2000 mm gap for the double door
            [0, 0, 0, 20000], [10000, 0, 10000, 20000],
            [0, 9000, 4000, 9000], [6000, 9000, 10000, 9000],  # the cross wall, a gap for the second door
            [0, 20000, 10000, 20000],
            [0, 12000, 4000, 12000], [6000, 12000, 10000, 12000]]  # the room's wall, its door gap
    door = swing(4000, 0, 950, up=False) + [[8000 - a, b, 8000 - c, d] for a, b, c, d in swing(4000, 0, 950, up=False)]
    door += swing(4000, 9000, 900) + swing(4000, 12000, 900)
    return {"bounds": [-2000, -3000, 12000, 22000], "wall": wall, "door": door,
            "room": {"name": "R", "outline": [[0, 12000], [10000, 12000], [10000, 20000], [0, 20000]]}}


def test_doors_are_read_from_their_leaves_and_numbered_from_the_top():
    found = doors(plan())
    assert [d["leaves"] for d in found] == [1, 1, 2]  # the room's door, the cross wall's, the double door at the bottom
    assert found[2]["opening"] == 1900
    assert found[0]["opening"] == 900


def test_the_route_goes_through_the_named_doors_and_measures_the_corridor():
    r = route(plan(), ["3", "2", "1"])
    assert [d["name"] for d in r["doors"]] == ["3", "2", "1"]
    assert r["path"][0][1] < 0, "it starts outside the first door"
    assert 12000 < r["path"][-1][1] < 20000, "and ends in the room"
    assert r["narrowest"] is not None, "the passage between the doors is measured"
    assert 2000 <= r["narrowest"]["width"] <= 10000, "no narrower than the gaps in its walls, no wider than its walls are apart"
