"""The way a pump set is brought in, through the plan's doors (3 Dec 2026).

Reads a plan made by floor_plan.py, finds its doors from their drawn leaves and swings, and, for the doors a person names
in order (the way a delivery would come), finds a walkable route through them on the plan: a grid over the drawing, the
walls blocked, the route kept as far from the walls as the corridors allow. It writes the route into the plan: each
door's opening, measured on the drawing's leaves, and the narrowest passage between walls along the way. The fit of a
set through them is judged on the website, for the set picked in the Fit check.

Everything is read from the drawing; nothing is assumed about a door that is not drawn. A drawn leaf is the leaf's
width, not the clear opening, which is a little smaller (the frame and the open leaf's thickness): the website says so.

    python ingest/delivery_route.py plan.json plan.json --doors 35,31,20,4
    python ingest/delivery_route.py plan.json --list        # the doors, numbered as on the numbered plan
"""
import argparse
import heapq
import json
import math

CELL = 50  # mm: the grid's step
NEAR = 40  # mm: door lines closer than this belong to the same door


def doors(plan):
    """The plan's doors, numbered from the top of the plan down and left to right, each with its centre, the opening
    measured on its leaves (both leaves of a double door) and which way its wall runs."""
    segs = plan.get("door", [])
    parent = list(range(len(segs)))

    def root(i):
        while parent[i] != i:
            parent[i] = parent[parent[i]]
            i = parent[i]
        return i

    grid = {}
    for i, (x1, y1, x2, y2) in enumerate(segs):
        for x, y in ((x1, y1), (x2, y2)):
            k = (round(x / NEAR), round(y / NEAR))
            for dx in (-1, 0, 1):
                for dy in (-1, 0, 1):
                    for j in grid.get((k[0] + dx, k[1] + dy), []):
                        parent[root(i)] = root(j)
            grid.setdefault(k, []).append(i)
    groups = {}
    for i in range(len(segs)):
        groups.setdefault(root(i), []).append(segs[i])
    found = []
    for g in groups.values():
        xs = [v for s in g for v in (s[0], s[2])]
        ys = [v for s in g for v in (s[1], s[3])]
        w, h = max(xs) - min(xs), max(ys) - min(ys)
        if not 500 <= max(w, h) <= 3000:
            continue
        leaf = max(math.hypot(s[2] - s[0], s[3] - s[1]) for s in g)  # the longest straight line: a leaf, open
        span = max(w, h)
        leaves = 2 if span >= 1.6 * leaf else 1
        found.append({"at": [round((min(xs) + max(xs)) / 2), round((min(ys) + max(ys)) / 2)],
                      "opening": round(leaves * leaf / 10) * 10, "leaves": leaves})
    found.sort(key=lambda d: (-d["at"][1], d["at"][0]))
    for n, d in enumerate(found, 1):
        d["name"] = str(n)
    return found


def _extent(plan, door):
    """How wide and how deep a door's drawn lines spread: wider than deep for a door in a wall running across the plan."""
    near = [q for q in plan.get("door", []) if math.hypot((q[0] + q[2]) / 2 - door["at"][0], (q[1] + q[3]) / 2 - door["at"][1]) < door["opening"]]
    xs = [v for q in near for v in (q[0], q[2])] or [0]
    ys = [v for q in near for v in (q[1], q[3])] or [0]
    return max(xs) - min(xs), max(ys) - min(ys)


def _blocked(plan, box):
    """The grid cells a wall passes through, inside box (x0, y0, x1, y1)."""
    x0, y0, x1, y1 = box
    nx, ny = int((x1 - x0) / CELL) + 1, int((y1 - y0) / CELL) + 1
    wall = bytearray(nx * ny)
    for a, b, c, d in plan["wall"]:
        n = max(1, int(math.hypot(c - a, d - b) / (CELL / 2)))
        for k in range(n + 1):
            x, y = a + (c - a) * k / n, b + (d - b) * k / n
            i, j = int((x - x0) / CELL), int((y - y0) / CELL)
            if 0 <= i < nx and 0 <= j < ny:
                wall[j * nx + i] = 1
    return wall, nx, ny


def _clearance(wall, nx, ny):
    """Each cell's distance to the nearest wall, in cells (8 neighbours, diagonal √2)."""
    far = [math.inf] * (nx * ny)
    q = []
    for c in range(nx * ny):
        if wall[c]:
            far[c] = 0
            q.append((0, c))
    heapq.heapify(q)
    steps = [(-1, 0, 1), (1, 0, 1), (0, -1, 1), (0, 1, 1), (-1, -1, 1.414), (1, -1, 1.414), (-1, 1, 1.414), (1, 1, 1.414)]
    while q:
        d, c = heapq.heappop(q)
        if d > far[c]:
            continue
        i, j = c % nx, c // nx
        for di, dj, w in steps:
            a, b = i + di, j + dj
            if 0 <= a < nx and 0 <= b < ny and d + w < far[b * nx + a]:
                far[b * nx + a] = d + w
                heapq.heappush(q, (d + w, b * nx + a))
    return far


def _walk(far, nx, ny, start, goal, need, free=0):
    """The cheapest walk from start to goal on cells at least `need` cells from a wall, cheaper far from the walls.
    Within `free` cells of either end (a door, measured on its own), any cell off a wall will do."""
    steps = [(-1, 0, 1), (1, 0, 1), (0, -1, 1), (0, 1, 1), (-1, -1, 1.414), (1, -1, 1.414), (-1, 1, 1.414), (1, 1, 1.414)]
    gi, gj = goal
    best = {start[1] * nx + start[0]: 0.0}
    came = {}
    q = [(0.0, start[1] * nx + start[0])]
    while q:
        _, c = heapq.heappop(q)
        i, j = c % nx, c // nx
        if (i, j) == (gi, gj):
            path = [c]
            while c in came:
                c = came[c]
                path.append(c)
            return [(p % nx, p // nx) for p in reversed(path)]
        for di, dj, w in steps:
            a, b = i + di, j + dj
            if not (0 <= a < nx and 0 <= b < ny):
                continue
            n = b * nx + a
            if far[n] < need and not (far[n] >= 1 and free and (math.hypot(a - start[0], b - start[1]) <= free or math.hypot(a - gi, b - gj) <= free)):
                continue
            cost = best[c] + w * (1 + 6 / (1 + far[n]))  # stay towards the middle of a corridor
            if cost < best.get(n, math.inf):
                best[n] = cost
                came[n] = c
                heapq.heappush(q, (cost + math.hypot(gi - a, gj - b), n))
    return None


def _simplify(pts, tol):
    """Fewer points along the same line (Douglas-Peucker), so the route draws as a few straight runs."""
    if len(pts) < 3:
        return pts
    (x1, y1), (x2, y2) = pts[0], pts[-1]
    den = math.hypot(x2 - x1, y2 - y1) or 1
    far_i, far_d = 0, 0
    for k in range(1, len(pts) - 1):
        x, y = pts[k]
        d = abs((y2 - y1) * x - (x2 - x1) * y + x2 * y1 - y2 * x1) / den
        if d > far_d:
            far_i, far_d = k, d
    if far_d <= tol:
        return [pts[0], pts[-1]]
    return _simplify(pts[: far_i + 1], tol)[:-1] + _simplify(pts[far_i:], tol)


def route(plan, names, outside=1500):
    """The route through the named doors, in order: from outside the first, to the middle of the plan's room."""
    by = {d["name"]: d for d in doors(plan)}
    chosen = [by[n] for n in names]
    room = plan["room"]["outline"]
    centre = [sum(p[0] for p in room) / len(room), sum(p[1] for p in room) / len(room)]
    first = chosen[0]["at"]
    # outside the first door: across its wall, on the side away from where the delivery goes next
    nxt = chosen[1]["at"] if len(chosen) > 1 else centre
    w, h = _extent(plan, chosen[0])
    if w >= h:  # the door is in a wall that runs across the plan: outside is above or below it
        start = [first[0], first[1] - math.copysign(outside, nxt[1] - first[1])]
    else:
        start = [first[0] - math.copysign(outside, nxt[0] - first[0]), first[1]]
    stops = [start] + [d["at"] for d in chosen] + [centre]
    xs, ys = [p[0] for p in stops], [p[1] for p in stops]
    box = (min(xs) - 3000, min(ys) - 3000, max(xs) + 3000, max(ys) + 3000)
    wall, nx, ny = _blocked(plan, box)
    # the drawing often runs a line across a doorway (the threshold, the wall's edge): open each named door's way
    for d in chosen:
        r = d["opening"] / d["leaves"]  # a leaf's width: the swing reaches this far from the door's middle
        ci, cj = int((d["at"][0] - box[0]) / CELL), int((d["at"][1] - box[1]) / CELL)
        k = int(r / CELL)
        for j in range(cj - k, cj + k + 1):
            for i in range(ci - k, ci + k + 1):
                if 0 <= i < nx and 0 <= j < ny and math.hypot(i - ci, j - cj) <= k:
                    wall[j * nx + i] = 0
    far = _clearance(wall, nx, ny)
    cell = lambda p: (int((p[0] - box[0]) / CELL), int((p[1] - box[1]) / CELL))
    path = []
    narrow, at = math.inf, None
    for a, b in zip(stops, stops[1:]):
        leg = None
        for need in (6, 4, 2):  # keep 300 mm off the walls if the plan allows, 100 mm at least
            leg = _walk(far, nx, ny, cell(a), cell(b), need)
            if leg:
                break
        if not leg:
            raise SystemExit(f"no way found between {a} and {b} on the plan")
        path += leg if not path else leg[1:]
        # the leg's narrowest passage: the widest a thing can be and still get through, found by asking for ever more
        # room off the walls until no way is left; where that way runs closest to a wall is the pinch
        lo, hi, best = 1, 60, None
        free = int(1.4 * max(d["opening"] / d["leaves"] for d in chosen) / CELL)  # the doors are measured on their own
        while lo <= hi:
            mid = (lo + hi) // 2
            w = _walk(far, nx, ny, cell(a), cell(b), mid, free)
            if w:
                lo, best = mid + 1, w
            else:
                hi = mid - 1
        if best:
            inner = [c for c in best if math.hypot(c[0] - cell(a)[0], c[1] - cell(a)[1]) > free and math.hypot(c[0] - cell(b)[0], c[1] - cell(b)[1]) > free]
            if not inner:  # a leg that is all doorway: its doors are its measure
                continue
            pinch = min(inner, key=lambda c: far[c[1] * nx + c[0]])
            width = 2 * far[pinch[1] * nx + pinch[0]] * CELL
            if width < narrow:
                narrow, at = width, (box[0] + (pinch[0] + .5) * CELL, box[1] + (pinch[1] + .5) * CELL)
    line = _simplify([(box[0] + (i + .5) * CELL, box[1] + (j + .5) * CELL) for i, j in path], CELL * 2)
    return {
        "doors": [{"name": d["name"], "at": d["at"], "opening": d["opening"], "leaves": d["leaves"]} for d in chosen],
        "path": [[round(x), round(y)] for x, y in line],
        "narrowest": {"width": round(narrow / 10) * 10, "at": [round(at[0]), round(at[1])]} if at else None,
        "how": "door openings measured on the drawing's leaves; passages measured between walls on the plan",
    }


def main():
    ap = argparse.ArgumentParser(description=__doc__.split("\n")[0])
    ap.add_argument("plan")
    ap.add_argument("out", nargs="?")
    ap.add_argument("--doors", help="the doors a delivery passes, in order, by their numbers (35,31,20,4)")
    ap.add_argument("--list", action="store_true", help="list the plan's doors with their numbers and openings")
    a = ap.parse_args()
    plan = json.load(open(a.plan, encoding="utf-8"))
    if a.list or not a.doors:
        for d in doors(plan):
            print(f'{d["name"]:>3}  at {d["at"]}  opening {d["opening"]} mm  ({d["leaves"]} leaf{"s" if d["leaves"] > 1 else ""})')
        return
    plan["route"] = route(plan, [n.strip() for n in a.doors.split(",")])
    out = a.out or a.plan
    json.dump(plan, open(out, "w", encoding="utf-8"))
    r = plan["route"]
    print("route through", ", ".join(f'{d["name"]} ({d["opening"]} mm)' for d in r["doors"]),
          f'· narrowest passage {r["narrowest"]["width"] if r["narrowest"] else "?"} mm · {len(r["path"])} points →', out)


if __name__ == "__main__":
    main()
