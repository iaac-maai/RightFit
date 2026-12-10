"""The engine of RightFit online (web/engine/): one request from the site, answered with the laptop's own code
(app/review_core.py, checks/maf). The site keeps the project's data and sends what one review needs: a package's
readings, the reviewer's decisions on its findings, the BOQ lines found for it, the project's rule tables and, when a
person changed something, that one change. The engine applies the change the way the laptop's app does, runs the
checks and sends everything back. It keeps nothing between requests and reads no file.

A change is one of:
  {"op": "confirm", "targets": [...]}                  ticks on readings, as on the laptop's Readings step
  {"op": "decide", "id": ..., "status": ..., "note"}   a decision on an AI suggestion
  {"op": "decisions", "decisions": {key: ...}}         findings kept in the answer, or marked not a problem
  {"op": "new_rule", "rule": {...}}                    a consultant's rule written by hand on the Rules page
  {"op": "rule_active", "rule_id": ..., "active": b}   a consultant's rule switched on or off
The review and delivery dates come with the request ("review", "delivery", as 2026-03-16); without them the review
is dated as the form, as on the laptop.

A request with "tool" instead runs one of the engineering tools that need no package: "booster_sets", the
catalogue's booster sets, and "booster" with "args" (flats, floors, submitted, mains_m), the booster set sizing.
Reading a package added on the site takes two: "read_prompt" (the package's .xls files in base64 and the text of
each page of its PDFs) reads the form and gives what to ask the AI reader; the site asks it, then "read_done" (the
form, the pages, the AI's answer and model) checks the answer with ingest/validate_reading.py and gives the reading.
"""
from datetime import date

from app.review_core import confirm, decide, decide_findings, new_consultant_rule, review

PACKAGE_CHANGES = {"confirm", "decide", "decisions"}
RULE_CHANGES = {"new_rule", "rule_active"}


def day(text):
    try:
        return date.fromisoformat(text) if text else None
    except ValueError:
        raise ValueError(f"a date is written like 2026-03-16, not {text!r}") from None


def tool(body):
    """The booster set sizing, the same as the laptop's Booster sizing screen."""
    from app.booster import booster_sets, booster_view   # only here, so a review never loads the pump catalogue
    if body["tool"] == "booster_sets":
        return {"sets": booster_sets()}
    if body["tool"] == "booster":
        a = body.get("args") or {}
        return booster_view(int(a["flats"]), int(a["floors"]), a.get("submitted") or None, float(a.get("mains_m") or 0))
    if body["tool"] in ("read_prompt", "read_done"):
        return read(body)
    if body["tool"] == "boq_lines":   # a BOQ added on the site: its lines, never its prices (ingest/boq.py)
        from base64 import b64decode
        from ingest.boq import read_boq
        data = b64decode(body["b64"]) if body.get("b64") else None
        return {"lines": read_boq(body["name"], data, body.get("sheets"))}
    raise ValueError(f"unknown tool {body['tool']!r}")


def read(body):
    """The laptop's reader (ingest/read_package.py) for a package added on the site; the AI is asked by the site."""
    from base64 import b64decode
    from ingest.read_package import DISCIPLINES, form_of, prompt_text, reading_of, system_prompt
    code = body["code"]
    if body["tool"] == "read_prompt":
        form = form_of(code, [(f["name"], b64decode(f["b64"])) for f in body["forms"]])
        return {"form": form, "system": system_prompt(), "text": prompt_text(form, body["pages"])}
    pkg = reading_of(code, body["form"], body["pages"], body["answer"], body["model"])
    f = pkg["form"]
    from ingest.boq import asks_online, links_online
    boq = links_online(pkg, body["boq"]) if body.get("boq") else None
    return {"pkg": pkg, "boq": boq, "asks": asks_online(pkg, boq), "row": {"form_no": f["form_no"], "revision": f["revision"],
                                "discipline": DISCIPLINES.get(f["form_no"].split()[0], "") if f["form_no"] else "",
                                "items": [i["name"] for i in pkg["items"]]}}


def handle(body):
    """Apply the change, if any, then review the package, if one was sent. Raises KeyError, ValueError or
    StopIteration on a request that does not fit, and the site shows the message."""
    if "tool" in body:
        return tool(body)
    data = body["tables"]
    who = " ".join(str(body.get("reviewer") or "").split())[:80] or "a reviewer"
    change = body.get("change") or {}
    op = change.get("op")
    if op is not None and op not in PACKAGE_CHANGES | RULE_CHANGES:
        raise ValueError(f"unknown change {op!r}")
    out = {}
    if op == "new_rule":
        data["consultant"].append(new_consultant_rule(change["rule"], data["consultant"]))
    elif op == "rule_active":
        rule = next(r for r in data["consultant"] if r["rule_id"] == change["rule_id"])
        rule["active"] = "yes" if change["active"] else "no"
    if op in RULE_CHANGES:
        out["consultant"] = data["consultant"]
    if "pkg" not in body:
        if op in PACKAGE_CHANGES:
            raise ValueError("a change to a package needs the package")
        return out
    pkg, decisions = body["pkg"], body.get("decisions") or {}
    if op == "confirm":
        confirm(pkg, change["targets"], who)
    elif op == "decide":
        decide(pkg, change["id"], change["status"], change.get("note"), who)
    elif op == "decisions":
        decide_findings(decisions, change["decisions"], who)
    dismissed = {k: d["reason"] for k, d in decisions.items() if d["decision"] == "dismissed"}
    view = review(pkg, body.get("location") or "RO", day(body.get("review")), day(body.get("delivery")), dismissed,
                  body.get("boq"), data)
    return {**out, "pkg": pkg, "decisions": decisions, "view": {**view, "decisions": decisions}}
