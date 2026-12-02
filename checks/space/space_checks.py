# -*- coding: utf-8 -*-
"""The fit check: does a pump set fit the room it stands in, and what changes when it is swapped
(spec/features/revit_fit_check.md, section 4). Plain geometry and arithmetic, no AI.

This file runs in two places: in our tests (Python 3) and inside Revit, where pyRevit runs Python 2.7
(IronPython). So it uses no f-strings and nothing outside the standard library.

Everything is in millimetres, in the pump's own frame, which the Revit add-in builds:
  x  along the set's length (its manifolds)
  y  towards the set's front (the side its controls face)
  z  height above the room's floor
  the origin is the middle of the set in plan.
A box is [x0, y0, x1, y1, z0, z1].

Each check returns results shaped like checks/maf/checks.py:
  check      S1-S6 (the set in its room) or K1-K3 (what a swap changes)
  result     pass, flag, unclear or info (what the reviewer sees)
  would_be   the verdict on the values as they are, before anyone verified them
  reason     plain-language reason
  rules      the rule ids behind it (data/space/rules.csv)
  blocking   True when a flag here means the set cannot go there as drawn
  boxes      where to draw it in the model (clashes, the part outside the room)
"""
from __future__ import division

import csv
import io
import math
import os

HERE = os.path.dirname(os.path.abspath(__file__))
RULES = os.path.join(HERE, "..", "..", "data", "space", "rules.csv")

# Values read from the Revit model are the design itself, so they count as confirmed (spec section 2).
CONFIRMED = ("verified", "model")
PIPE_REACH = 300  # mm: a pipe whose end is this close to the set is taken as connected to it (spec section 3)


def load_rules(path=None):
    """The fit check's rules by id, with their status (to_confirm until Luca approves them)."""
    with io.open(path or RULES, encoding="utf-8") as f:
        return dict((r["rule_id"], r) for r in csv.DictReader(f))


def result(check, verdict, reason, inputs=(), rules=(), blocking=False, boxes=()):
    """One result. AGENTS.md rule 3: pass or flag only when every input is confirmed, otherwise unclear."""
    r = {"check": check, "result": verdict, "would_be": verdict, "reason": reason, "rules": list(rules),
         "blocking": blocking, "boxes": [list(b) for b in boxes]}
    if verdict in ("pass", "flag") and any(s not in CONFIRMED for s in inputs):
        r["result"] = "unclear"
    return r


# ---------------------------------------------------------------- geometry

def overlap(a, b):
    """The box two boxes share, or None. Touching faces (under 1 mm) don't count."""
    r = [max(a[0], b[0]), max(a[1], b[1]), min(a[2], b[2]), min(a[3], b[3]), max(a[4], b[4]), min(a[5], b[5])]
    if r[2] - r[0] > 1 and r[3] - r[1] > 1 and r[5] - r[4] > 1:
        return r
    return None


def depth(box):
    """How far one thing goes into another: the thinnest side of the shared box."""
    return min(box[2] - box[0], box[3] - box[1], box[5] - box[4])


def point_in_outline(x, y, outline, tol=1.0):
    """True when the point is inside the room's outline or on its edge (ray casting)."""
    n = len(outline)
    for i in range(n):  # on an edge counts as inside
        (ax, ay), (bx, by) = outline[i], outline[(i + 1) % n]
        if _dist_to_segment(x, y, ax, ay, bx, by) <= tol:
            return True
    inside = False
    for i in range(n):
        (ax, ay), (bx, by) = outline[i], outline[(i + 1) % n]
        if (ay > y) != (by > y):
            cross = ax + (y - ay) * (bx - ax) / (by - ay)
            if x < cross:
                inside = not inside
    return inside


def _dist_to_segment(x, y, ax, ay, bx, by):
    dx, dy = bx - ax, by - ay
    t = 0.0 if dx == dy == 0 else max(0.0, min(1.0, ((x - ax) * dx + (y - ay) * dy) / (dx * dx + dy * dy)))
    return math.hypot(x - (ax + t * dx), y - (ay + t * dy))


def inside_outline(box, outline):
    """True when the box's plan stands inside the outline: its four corners are in, and no corner of the
    room (a column, a notch) pokes into it."""
    x0, y0, x1, y1 = box[0], box[1], box[2], box[3]
    if not all(point_in_outline(x, y, outline) for x, y in ((x0, y0), (x1, y0), (x1, y1), (x0, y1))):
        return False
    return not any(x0 + 1 < x < x1 - 1 and y0 + 1 < y < y1 - 1 for x, y in outline)


def body_and_zones(size, service, base_z):
    """The set's box and its service spaces, the set centred on the origin, standing at base_z."""
    L, W, H = float(size["L"]), float(size["W"]), float(size["H"])
    x0, x1, y0, y1 = -L / 2, L / 2, -W / 2, W / 2
    z0, z1 = base_z, base_z + H
    body = [x0, y0, x1, y1, z0, z1]
    zones = []
    if service.get("front"):
        zones.append(("front", [x0, y1, x1, y1 + service["front"], 0, z1]))
    if service.get("back"):
        zones.append(("back", [x0, y0 - service["back"], x1, y0, 0, z1]))
    if service.get("sides"):
        zones.append(("left side", [x0 - service["sides"], y0, x0, y1, 0, z1]))
        zones.append(("right side", [x1, y0, x1 + service["sides"], y1, 0, z1]))
    if service.get("top"):
        zones.append(("above the motors", [x0, y0, x1, y1, z1, z1 + service["top"]]))
    return body, zones


def box_gap(point, box):
    """Distance from a point to a box: 0 on or inside it."""
    dx = max(box[0] - point[0], 0, point[0] - box[2])
    dy = max(box[1] - point[1], 0, point[1] - box[3])
    dz = max(box[4] - point[2], 0, point[2] - box[5])
    return math.sqrt(dx * dx + dy * dy + dz * dz)


def box_inside_depth(point, box):
    """How far a point is inside a box (0 when outside)."""
    if box_gap(point, box) > 0:
        return 0.0
    return min(point[0] - box[0], box[2] - point[0], point[1] - box[1], box[3] - point[1],
               point[2] - box[4], box[5] - point[2])


def _mm(v):
    return int(round(v))


def _name(s):
    return u"{} {}".format(s.get("maker", ""), s.get("model", "")).strip()


# ---------------------------------------------------------------- S1-S6: the set in its room

def s1_inside_room(body, room, status):
    """S1: the set stands inside the room's outline and under its height."""
    rules = ["RO-I9-19-2"]
    if not inside_outline(body, room["outline"]):
        return result("S1", "flag", u"the set runs past the room's walls", [status, "model"], rules, True, [body])
    if body[5] > room["height"]:
        return result("S1", "flag", u"the set is {} mm taller than the room ({} mm)".format(
            _mm(body[5] - room["height"]), _mm(room["height"])), [status, "model"], rules, True, [body])
    return result("S1", "pass", u"inside the room, {} mm under its ceiling".format(_mm(room["height"] - body[5])),
                  [status, "model"], rules)


def s2_clashes(body, room, status):
    """S2: the set hits nothing in the model (equipment, pipes, ducts, columns, door leaves)."""
    hits = []
    for o in room.get("obstacles", []) + [dict(d, box=d["swing"], name=d["name"] + " (door swing)")
                                         for d in room.get("doors", []) if d.get("swing")]:
        r = overlap(body, o["box"])
        if r:
            hits.append((o["name"], r))
    if hits:
        text = u"; ".join(u"hits {} by {} mm".format(n, _mm(depth(r))) for n, r in hits)
        return result("S2", "flag", text, [status, "model"], ["RO-I9-19-2"], True, [r for _, r in hits])
    return result("S2", "pass", u"hits nothing in the model", [status, "model"], ["RO-I9-19-2"])


def s3_service_space(body, zones, room, status):
    """S3: the consultant's service space around the set is free and inside the room."""
    found, boxes = [], []
    things = room.get("obstacles", []) + [dict(d, box=d["swing"], name=d["name"] + " (door swing)")
                                          for d in room.get("doors", []) if d.get("swing")]
    for where, z in zones:
        if where == "above the motors":
            if z[5] > room["height"]:
                cut = [z[0], z[1], z[2], z[3], room["height"], z[5]]
                found.append(u"the ceiling cuts the space above the motors by {} mm".format(_mm(z[5] - room["height"])))
                boxes.append(cut)
        elif not inside_outline(z, room["outline"]):
            found.append(u"a wall is in the {} space".format(where))
            boxes.append(z)
        for o in things:
            r = overlap(z, o["box"])
            if r:
                found.append(u"{} is in the {} space by {} mm".format(o["name"], where, _mm(depth(r))))
                boxes.append(r)
    if not zones:
        return result("S3", "info", u"no service space set for this project", [], ["ANY-SPACE-SERVICE"])
    if found:
        return result("S3", "flag", u"; ".join(found), [status, "model"], ["ANY-SPACE-SERVICE"], False, boxes)
    return result("S3", "pass", u"the service space is free", [status, "model"], ["ANY-SPACE-SERVICE"])


def s4_through_a_door(size, room, status):
    """S4: the set can be brought in and taken out through at least one door of the room (I9 17.11).
    It goes through on its narrower side, standing up."""
    doors = room.get("doors", [])
    if not doors:
        return result("S4", "unclear", u"no door of this room found in the model", [], ["RO-I9-17-11"])
    narrow = min(size["L"], size["W"])
    fits = [d for d in doors if narrow <= d["width"] and size["H"] <= d["height"]]
    widest = max(doors, key=lambda d: d["width"])
    if fits:
        d = max(fits, key=lambda d: d["width"])
        return result("S4", "pass", u"goes through {} ({} x {} mm) on its {} mm side, {} mm high".format(
            d["name"], _mm(d["width"]), _mm(d["height"]), _mm(narrow), _mm(size["H"])), [status, "model"],
            ["RO-I9-17-11"])
    return result("S4", "flag", u"too big for every door: {} mm wide and {} mm high, the widest door is {} x {} mm"
                  .format(_mm(narrow), _mm(size["H"]), _mm(widest["width"]), _mm(widest["height"])),
                  [status, "model"], ["RO-I9-17-11"], True)


def s5_standby(s, status):
    """S5: the set caters for the building: one pump alone gives the building's flow at its head, the other on
    standby (BOQ: 1 active + 1 standby pump, each Q and H; I9-2022 art. 6.56). Read on the data sheet's curve with one
    pump running and stored with the set as one_pump: {q, h_need, h, max_q, reaches, page}."""
    o = s.get("one_pump") or {}
    q, need = o.get("q"), o.get("h_need")
    if o.get("reaches") is True and o.get("h") is not None and need is not None and o["h"] >= need:
        return result("S5", "pass", u"caters for the building: one pump gives {} m at {} m³/h, the building needs {} m"
                      .format(_num(o["h"]), _num(q), _num(need)), [status], ["RO-I9-6-56"])
    if o.get("reaches") is False or (o.get("h") is not None and need is not None and o["h"] < need):
        if o.get("h") is not None:
            short = u"one pump gives {} m at {} m³/h".format(_num(o["h"]), _num(q))
        elif o.get("max_q") is not None:
            short = u"one pump reaches at most {} m³/h".format(_num(o["max_q"]))
        else:
            short = u"one pump alone cannot give the duty: the data sheet needs {} pumps for it".format(o.get("pumps_for_duty") or "all")
        return result("S5", "flag", u"does not cater for the building: {}, the building needs {} m³/h at {} m with one "
                      u"pump while the other stands by".format(short, _num(q), _num(need)), [status], ["RO-I9-6-56"], True)
    return result("S5", "unclear", u"not known whether one pump gives the building's flow at its head: read it on the "
                  u"curve", [], ["RO-I9-6-56"])


def _num(v):
    """A number as people write it: 15, 51.5."""
    return (u"%g" % round(float(v), 1)) if v is not None else u"?"


def s6_drinking_water(s, status):
    """S6: an approval for contact with drinking water is in the package (as H1 in the MAF check)."""
    if s.get("dw_approval") is True:
        return result("S6", "pass", u"approved for drinking water", [status], ["RO-OMS275-DW"])
    if s.get("dw_approval") is False:
        return result("S6", "flag", u"no approval for contact with drinking water in the package", [status],
                      ["RO-OMS275-DW"])
    return result("S6", "unclear", u"not known whether the set is approved for drinking water", [],
                  ["RO-OMS275-DW"])


def fit(s, room, service, base_z=0.0):
    """All S checks for one set in the room. s holds the set's size, data and their status."""
    status = s.get("status", "extracted")
    body, zones = body_and_zones(s, service, base_z)
    rows = [s1_inside_room(body, room, status), s2_clashes(body, room, status),
            s3_service_space(body, zones, room, status), s4_through_a_door(s, room, status),
            s5_standby(s, status), s6_drinking_water(s, status)]
    return {"set": s, "body": body, "zones": zones, "results": rows, "verdict": verdict(rows)}


# ---------------------------------------------------------------- K1-K3: what a swap changes

def k1_pipes(new, old_body, new_body, pipes, status):
    """K1: the pipes that end at the set in the model still meet the new one, at a size it takes."""
    if not pipes:
        return [result("K1", "unclear", u"no pipe ends at the set in the model", [], [])]
    out = []
    for p in pipes:
        role = p.get("role")
        dns = [new.get("dn_in")] if role == "suction" else [new.get("dn_out")] if role == "discharge" \
            else [new.get("dn_in"), new.get("dn_out")]
        dns = [d for d in dns if d]
        notes, boxes, worst = [], [], "pass"
        if not dns:
            notes.append(u"the new set's connection size is not known")
            worst = "unclear"
        elif p.get("dn") and p["dn"] != min(dns, key=lambda d: abs(d - p["dn"])):
            near = min(dns, key=lambda d: abs(d - p["dn"]))
            notes.append(u"DN{} pipe on a DN{} connection: a reducer is needed".format(_mm(p["dn"]), _mm(near)))
            worst = "flag"
        inside = box_inside_depth(p["end"], new_body)
        before, after = box_gap(p["end"], old_body), box_gap(p["end"], new_body)
        if inside > 1:
            notes.append(u"its end is now {} mm inside the new set".format(_mm(inside)))
            boxes.append([p["end"][0] - 50, p["end"][1] - 50, p["end"][0] + 50, p["end"][1] + 50,
                          p["end"][2] - 50, p["end"][2] + 50])
            worst = "flag"
        elif after > before + 50:
            notes.append(u"its end is now {} mm short of the set ({} mm before)".format(_mm(after), _mm(before)))
            worst = "flag"
        text = u"{}: {}".format(p["name"], u"; ".join(notes) if notes else u"still meets the set, same size")
        out.append(result("K1", worst, text, [status, "model"], [], False, boxes))
    return out


def k2_circuit(new, old, circuit, status):
    """K2: the motor power on the pump's circuit. Never passes: the electrical engineer re-checks a circuit
    whose load grows (ENG-CIRCUIT-RECHECK, to confirm with Luca)."""
    rules = ["ENG-CIRCUIT-RECHECK"]
    try:
        new_kw = new["pumps"] * new["p2_each"]
        old_kw = old["pumps"] * old["p2_each"]
    except (KeyError, TypeError):
        return result("K2", "unclear", u"the motor power of the old or the new set is not known", [], rules)
    where = u"circuit {}".format(circuit["name"]) if circuit else u"the circuit (none found in the model)"
    if circuit and circuit.get("rating_a"):
        where += u", {} A".format(circuit["rating_a"])
    if new_kw > old_kw:
        return result("K2", "flag", u"motor power goes up from {:g} to {:g} kW on {}: the electrical engineer "
                      u"checks the cable and breaker again".format(old_kw, new_kw, where), [status], rules)
    return result("K2", "info", u"motor power {:g} kW, was {:g} kW, on {}: no more load than designed".format(
        new_kw, old_kw, where), [status], rules)


def k3_weight(new, old, status):
    """K3: the weight on the plinth and slab. Always unclear: the structure and the 25 cm gap of
    I9 18.7 are not in the model."""
    rules = ["RO-I9-18-7"]
    if new.get("kg") is None:
        return result("K3", "unclear", u"the new set's weight is not known: ask the supplier", [], rules)
    if old.get("kg") is None:
        return result("K3", "unclear", u"{:g} kg; the old set's weight is not known".format(new["kg"]), [], rules)
    change = new["kg"] - old["kg"]
    r = result("K3", "info", u"{:g} kg, {:g} kg {} than now: the plinth, its 25 cm gap to the building's foundations "
               u"and the slab are checked by the structural engineer".format(
                   new["kg"], abs(change), u"heavier" if change > 0 else u"lighter"), [status], rules)
    r["result"] = r["would_be"] = "unclear"
    return r


def swap(new, old, room, service, pipes=(), circuit=None, base_z=0.0, old_size=None):
    """Everything the swap of old for new changes: the new set's fit (S1-S6) and the knock-on checks (K1-K3).
    old_size is the size of the set now in the model, measured on its geometry."""
    status = new.get("status", "extracted")
    res = fit(new, room, service, base_z)
    old_body, _ = body_and_zones(old_size or old, {}, base_z)
    rows = k1_pipes(new, old_body, res["body"], list(pipes), status)
    rows += [k2_circuit(new, old, circuit, status), k3_weight(new, old, status)]
    res["results"] = res["results"] + rows
    res["verdict"] = verdict(res["results"])
    return res


# ---------------------------------------------------------------- verdict and table

def verdict(rows):
    """The worst of the results, on the values as they are: FAIL when a blocking flag, flag when anything to
    look at, would pass otherwise. 'confirmed' is False while some result waits for verified inputs."""
    would = [r["would_be"] for r in rows]
    if any(r["would_be"] == "flag" and r["blocking"] for r in rows):
        v = "FAIL"
    elif any(w in ("flag", "unclear") for w in would):
        v = "flag"
    else:
        v = "would pass"
    confirmed = all(r["result"] == r["would_be"] for r in rows)
    if v == "would pass" and confirmed:
        v = "pass"
    return {"verdict": v, "confirmed": confirmed,
            "fails": sum(1 for r in rows if r["would_be"] == "flag" and r["blocking"]),
            "flags": sum(1 for r in rows if r["would_be"] == "unclear" or (r["would_be"] == "flag" and not r["blocking"]))}


def table(sets, room, service, base_z=0.0):
    """One line per candidate: its verdict in this room (S checks only, nothing moved)."""
    out = []
    for i, s in enumerate(sets):
        v = fit(s, room, service, base_z)["verdict"]
        out.append([i + 1, v["verdict"], _name(s) + (u" (submitted)" if s.get("submitted") else u""),
                    u"{:.0f} x {:.0f} x {:.0f}".format(s["L"], s["W"], s["H"]), v["fails"], v["flags"]])
    return out


# ---------------------------------------------------------------- the right fit (spec/features/right_fit.md)

FITS = ("S1", "S2", "S3", "S4")  # inside the room, no clash, service space free, through a door
STEP = 50  # mm: how far a wall moves at a time when looking for the smallest room


def _area(outline):
    """The area of a plan outline, in mm2 (shoelace)."""
    n = len(outline)
    return abs(sum(outline[i][0] * outline[(i + 1) % n][1] - outline[(i + 1) % n][0] * outline[i][1]
                   for i in range(n))) / 2.0


def _m2(mm2):
    return round(mm2 / 1e6, 2)


def _envelope(res):
    """The floor the set and its service space take (mm2): its box grown by the service space in plan."""
    xs, ys = [res["body"][0], res["body"][2]], [res["body"][1], res["body"][3]]
    for where, z in res["zones"]:
        if where != "above the motors":
            xs += [z[0], z[2]]
            ys += [z[1], z[3]]
    return [min(xs), min(ys), max(xs), max(ys)]


def _served(res):
    """True when the set serves the building: one pump alone carries the duty (S5, RO-I9-6-56)."""
    return any(r["check"] == "S5" and r["would_be"] == "pass" for r in res["results"])


def _fits(res):
    """True when S1 to S4 would pass: inside the room, no clash, service space free, through a door."""
    return all(r["would_be"] == "pass" for r in res["results"] if r["check"] in FITS)


KEEP = ("id", "maker", "model", "submitted", "L", "W", "H", "kg", "pumps", "p2_each", "one_pump", "status")


def _checks(res):
    """Every S check as it ran, passes too, with its words and rules: the options board shows where each answer
    comes from (spec/features/right_fit.md section 5)."""
    return [{"check": r["check"], "result": r["result"], "would_be": r["would_be"], "reason": r["reason"],
             "rules": r["rules"]} for r in res["results"]]


def _summary(res, room):
    """One set as the drawings want it: its data, its box and service space, its verdict and its problems."""
    s = res["set"]
    env = _envelope(res)
    return {
        "set": dict((k, s.get(k)) for k in KEEP if s.get(k) is not None),
        "label": _name(s),
        "body": res["body"],
        "zones": [[w, z] for w, z in res["zones"]],
        "envelope": env,
        "footprint_m2": _m2((res["body"][2] - res["body"][0]) * (res["body"][3] - res["body"][1])),
        "envelope_m2": _m2((env[2] - env[0]) * (env[3] - env[1])),
        "verdict": res["verdict"]["verdict"],
        "confirmed": res["verdict"]["confirmed"],
        "served": _served(res),
        "fits": _fits(res),
        # what S5 says, also when it passes: the page shows the head one pump gives at the building's flow
        "s5": next((r["reason"] for r in res["results"] if r["check"] == "S5"), None),
        "problems": [{"check": r["check"], "result": r["result"], "would_be": r["would_be"], "reason": r["reason"],
                      "blocking": r["blocking"], "boxes": r["boxes"]}
                     for r in res["results"] if r["would_be"] != "pass"],
        "checks": _checks(res),
    }


def _why_not(res):
    """Why a candidate was not chosen, in a few words."""
    if not _served(res):
        s5 = [r for r in res["results"] if r["check"] == "S5"][0]
        return s5["reason"] if s5["would_be"] == "flag" else \
            u"not known whether one pump gives the building's flow at its head"
    bad = [r for r in res["results"] if r["check"] in FITS and r["would_be"] != "pass"]
    return u"; ".join(r["reason"] for r in bad)


def _same(a, b):
    """True when two fits give the same result on every check."""
    return [(r["check"], r["would_be"]) for r in a["results"]] == [(r["check"], r["would_be"]) for r in b["results"]]


def _rectangle(outline):
    """[x0, y0, x1, y1] when the outline is a rectangle along the pump's axes, else None."""
    xs = sorted(set(round(p[0]) for p in outline))
    ys = sorted(set(round(p[1]) for p in outline))
    if len(outline) != 4 or len(xs) != 2 or len(ys) != 2:
        return None
    return [xs[0], ys[0], xs[1], ys[1]]


def _room_in(room, rect, moved):
    """The room with its walls at rect; a door on a wall that moved moves with it."""
    x0, y0, x1, y1 = rect
    first = _rectangle(room["outline"])
    doors = []
    for d in room.get("doors", []):
        d = dict(d)
        sw = list(d.get("swing") or [])
        if sw:
            # its part inside the room as drawn (Revit's swing reaches into the wall), moved with it
            inner = _clip(sw, first) + sw[4:] if first else list(sw)
            for side, (i, j) in (("west", (0, 2)), ("east", (2, 0)), ("south", (1, 3)), ("north", (3, 1))):
                if moved.get(side) and _on_wall(d, room, side):
                    shift = moved[side] if side in ("west", "south") else -moved[side]
                    for box in (sw, inner):
                        box[i] += shift
                        box[j] += shift
            d["swing"] = sw
            d["inside"] = inner
        doors.append(d)
    return dict(room, outline=[[x0, y0], [x1, y0], [x1, y1], [x0, y1]], doors=doors)


def _on_wall(door, room, side, tol=300):
    """True when the door stands in that wall of the rectangular room: its swing touches the wall, or reaches into
    it (Revit measures the swing from the wall's far face, up to a wall's thickness away)."""
    r = _rectangle(room["outline"])
    sw = door.get("swing")
    if not r or not sw:
        return False
    return {"west": abs(sw[0] - r[0]) <= tol, "east": abs(sw[2] - r[2]) <= tol,
            "south": abs(sw[1] - r[1]) <= tol, "north": abs(sw[3] - r[3]) <= tol}[side]


def _clip(box, rect):
    """The part of a box's plan inside the rectangle [x0, y0, x1, y1] (a thing drawn a little past a wall)."""
    return [max(box[0], rect[0]), max(box[1], rect[1]), min(box[2], rect[2]), min(box[3], rect[3])]


def _still_works(room, s, service, base_z, before, first):
    """The set still gives the same results, every fixed thing (its part inside the room as drawn) still stands
    inside, and no door swing hits one of them."""
    res = fit(s, room, service, base_z)
    if not _same(res, before):
        return False
    for o in room.get("obstacles", []):
        if not inside_outline(_clip(o["box"], first), room["outline"]):
            return False
        for d in room.get("doors", []):
            if d.get("swing") and overlap(o["box"], d["swing"]):
                return False
    # a swing measured in Revit reaches into the wall itself; only its part inside the room as drawn counts
    return all(inside_outline(d.get("inside") or d["swing"], room["outline"]) for d in room.get("doors", []) if d.get("swing"))


def smallest_room(s, room, service, base_z=0.0):
    """The smallest room that still works with set s: each wall of a rectangular room moves in, 50 mm at a time,
    while every check gives the same result and every fixed thing and door swing still fit. A what-if for the
    architect, not a requirement. None when the room is not a rectangle."""
    rect = _rectangle(room["outline"])
    if rect is None:
        return None
    before = fit(s, room, service, base_z)
    moved = {"west": 0, "east": 0, "south": 0, "north": 0}
    sign = {"west": (0, 1), "east": (2, -1), "south": (1, 1), "north": (3, -1)}

    def at(m):
        r = list(rect)
        for side, (i, k) in sign.items():
            r[i] += k * m[side]
        return r

    for side in ("north", "south", "east", "west"):
        while True:
            m = dict(moved)
            m[side] += STEP
            r = at(m)
            if r[2] - r[0] < STEP or r[3] - r[1] < STEP or not _still_works(_room_in(room, r, m), s, service, base_z, before, rect):
                break
            moved = m
    r = at(moved)
    outline = [[r[0], r[1]], [r[2], r[1]], [r[2], r[3]], [r[0], r[3]]]
    was, now = _area(room["outline"]), _area(outline)
    return {"outline": outline, "moved": moved, "area_m2": _m2(now), "was_m2": _m2(was), "saved_m2": _m2(was - now),
            "length": r[2] - r[0], "width": r[3] - r[1], "doors": _room_in(room, r, moved)["doors"]}


def _plan(res):
    """The set's own footprint, in mm²."""
    b = res["body"]
    return (b[2] - b[0]) * (b[3] - b[1])


def right_fit(sets, room, service, current, base_z=0.0):
    """The right fit for the set in the model (spec/features/right_fit.md): among the candidates, those that serve
    the building (S5) and fit the room (S1 to S4), the smallest in plan, then the lightest. With what each choice
    does to the room. current is the set in the model, sized as drawn."""
    now = fit(current, room, service, base_z)
    cur_id = current.get("id")
    tried = []
    for s in sets:
        if cur_id is not None and s.get("id") == cur_id:
            continue
        res = fit(s, room, service, base_z)
        tried.append(res)
    good = [r for r in tried if _served(r) and _fits(r)]
    good.sort(key=lambda r: (r["verdict"]["verdict"] not in ("pass", "would pass"),
                             _plan(r), r["set"].get("kg") or 0))
    best = good[0] if good else None
    # when the set in the model already fits and serves the building, a suggestion must take less floor than it,
    # or there is nothing to suggest: the set in the model is the right fit
    if best and _fits(now) and _served(now) and _plan(best) >= _plan(now):
        best = None
    others = [{"label": _name(r["set"]), "id": r["set"].get("id"), "verdict": r["verdict"]["verdict"],
               "served": _served(r), "fits": _fits(r),
               "why": u"also fits, but larger" if r in good else _why_not(r),
               "L": r["set"].get("L"), "W": r["set"].get("W"), "H": r["set"].get("H"),
               # enough to draw it in the room too (the options board, spec/features/right_fit.md section 5)
               "body": r["body"], "envelope": _envelope(r),
               "zones": [[w, z] for w, z in r["zones"] if w != "above the motors"],
               "clashes": [b for q in r["results"] if q["would_be"] != "pass" and q["check"] in FITS for b in q["boxes"]],
               "set": dict((k, r["set"].get(k)) for k in KEEP if r["set"].get(k) is not None), "checks": _checks(r)}
              for r in tried if r is not best]
    cur = _summary(now, room)
    sug = _summary(best, room) if best else None
    keep = cur["fits"] and cur["served"]
    effect = {"current_m2": cur["envelope_m2"]}
    if sug:
        effect.update({"suggested_m2": sug["envelope_m2"], "given_back_m2": round(cur["envelope_m2"] - sug["envelope_m2"], 2),
                       "smallest_room": smallest_room(best["set"], room, service, base_z)})
    elif keep:  # the set in the model is the right fit: the smallest room is worked out for it
        effect["smallest_room"] = smallest_room(current, room, service, base_z)
    return {
        "current": cur, "suggested": sug, "others": others, "effect": effect,
        "current_ok": keep,
        "room": {"name": room.get("name"), "outline": room["outline"], "height": room.get("height"),
                 "area_m2": _m2(_area(room["outline"])),
                 "doors": [{"name": d.get("name"), "width": d.get("width"), "height": d.get("height"), "swing": d.get("swing")}
                           for d in room.get("doors", [])],
                 "things": [{"name": o.get("name"), "box": o.get("box")} for o in room.get("obstacles", [])]},
        "rules": ["RO-I9-19-2", "RO-I9-17-11", "RO-I9-6-56", "ANY-SPACE-SERVICE"],
        "service": dict(service),  # the consultant's service space, mm, as the checks used it
    }
