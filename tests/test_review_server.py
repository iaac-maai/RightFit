"""The PoC review page's server: the view it builds from the checks, and the reviewer's changes."""
import copy
import json
from pathlib import Path

import pymupdf

from app.review_server import confirm, decide, decide_findings, find_marks, original, package_list, page_png, review
from checks.maf.comments import comment, title

P02 = json.loads((Path(__file__).resolve().parents[1] / "data/maf/extracted/P02.json").read_text())


def fresh():
    return copy.deepcopy(P02)


def test_every_comment_in_the_answer_has_its_delta_on_a_result():
    v = review(fresh())
    assert v["status"]["letter"] == "B"
    assert v["answer"]["text"].startswith("MAF IV 004 rev 4: Approved as noted (B)")
    deltas = {r["delta"] for r in v["results"] if r["delta"]}
    assert deltas == set(range(1, len(v["answer"]["lines"]) + 1))


def test_a_dismissed_problem_counts_as_ok_and_leaves_the_answer():
    v = review(fresh())
    problem = next(r for r in v["results"] if r["verdict"] == "flag")
    v2 = review(fresh(), dismissed={problem["key"]: "accepted by the client"})
    after = next(r for r in v2["results"] if r["key"] == problem["key"])
    assert after["verdict"] == "pass" and after["dismissed"] == "accepted by the client" and after["delta"] is None
    assert v2["counts"]["problems"] == v["counts"]["problems"] - 1
    assert problem["comment"] not in v2["answer"]["lines"]


def test_confirming_and_deciding_change_the_package():
    pkg = fresh()
    item = pkg["items"][0]
    key = next(iter(item["values"]))
    confirm(pkg, [{"kind": "value", "item": item["id"], "key": key, "verified": True}])
    assert item["values"][key]["status"] == "verified" and item["values"][key]["checked_by"] == "Luca"
    decide(pkg, "P02-AI1", "accepted")
    v = review(pkg)
    assert v["answer"]["lines"][-1].startswith("The DX coil is selected for R32")
    assert next(f for f in v["ai_findings"] if f["id"] == "P02-AI1")["delta"] == len(v["answer"]["lines"])


def test_unknown_decisions_and_targets_are_refused():
    pkg = fresh()
    for bad in (lambda: decide(pkg, "P02-AI1", "maybe"), lambda: confirm(pkg, [{"kind": "price"}]),
                lambda: decide_findings({}, {"key": {"decision": "approved"}}), lambda: decide_findings({}, ["key"])):
        try:
            bad()
        except ValueError:
            continue
        raise AssertionError("accepted a bad input")


def test_passes_count_only_on_confirmed_readings():
    def unconfirmed():
        # P02 as the AI left it: every reading put back to extracted, so no check may pass
        pkg = fresh()
        for e in [v for i in pkg["items"] for v in i["values"].values()] + pkg["documents"]:
            if e["status"] == "verified":
                e.update(status="extracted", checked_by=None, verified_on=None)
        return pkg
    confirmed, v = review(fresh()), review(unconfirmed())
    assert v["counts"]["passed"] < confirmed["counts"]["passed"]
    problem = next(r for r in v["results"] if r["verdict"] == "flag")
    v2 = review(unconfirmed(), dismissed={problem["key"]: "ok"})
    assert v2["counts"]["passed"] == v["counts"]["passed"] and v2["counts"]["dismissed"] == 1


def test_the_answer_lists_problems_before_questions():
    v = review(fresh())
    problems = [r["delta"] for r in v["results"] if r["verdict"] == "flag" and r["delta"]]
    questions = [r["delta"] for r in v["results"] if r["verdict"] == "unclear" and r["delta"]]
    assert max(problems) < min(questions)


def test_originals_are_served_only_from_the_package_folder(tmp_path):
    pkg = {"documents": [{"file": "sheet.pdf"}, {"file": "../outside.pdf"}, {"file": "missing.pdf"}]}
    (tmp_path / "P09").mkdir()
    (tmp_path / "P09" / "sheet.pdf").write_bytes(b"%PDF-1.4")
    (tmp_path / "outside.pdf").write_bytes(b"%PDF-1.4")
    assert original("P09", pkg, 1, raw=tmp_path) == (tmp_path / "P09" / "sheet.pdf").resolve()
    assert original("P09", pkg, 2, raw=tmp_path) is None
    assert original("P09", pkg, 3, raw=tmp_path) is None
    assert original("P09", pkg, 0, raw=tmp_path) is None and original("P09", pkg, 4, raw=tmp_path) is None


def sheet(tmp_path):
    """A one-page PDF where a label and its value are two separate pieces of text, as on the data sheets."""
    doc = pymupdf.open()
    page = doc.new_page()
    page.insert_text((60, 100), "Rated power - P2:")
    page.insert_text((300, 100), "1.2 kW")
    page.insert_text((60, 140), "Rated power - P1:")
    page.insert_text((300, 140), "1.9 kW")
    path = tmp_path / "sheet.pdf"
    doc.save(path)
    return path


def test_a_label_and_its_value_are_marked_as_one_line(tmp_path):
    marks = find_marks(sheet(tmp_path), 1, ["Rated power - P2: 1.2 kW", "Rated power - P1: 1.9 kW", "Motor speed: 2785 rpm"])
    (x, y, w, _), = marks[0]
    assert x < 15 and w > 40 and y < 15   # from the label across to the value, on the first line only
    assert marks[1][0][1] > y   # the second quote is on the second line
    assert marks[2] == []   # a quote that is not on the page gets no mark


def test_a_page_is_an_image_and_a_missing_page_is_nothing(tmp_path):
    path = sheet(tmp_path)
    assert page_png(path, 1).startswith(b"\x89PNG")
    assert page_png(path, 2) is None and page_png(b"not a pdf", 1) is None


def test_the_package_list_never_carries_the_zip_name(tmp_path):
    (tmp_path / "batch2_inventory.csv").write_text(
        "package,code,revision,discipline,product,files,pdf_pages,pdfs_without_text,zip\n"
        "P02,IV 004,4,HVAC,air handling unit,0,0,0,secret.zip\nP03,IS 013,0,plumbing,pipe insulation,3,17,0,secret.zip\n")
    data = Path(__file__).resolve().parents[1] / "data/maf/extracted"
    listing = package_list(data, tmp_path)
    assert "secret" not in json.dumps(listing)
    assert [p["id"] for p in listing] == ["P01", "P02", "P03"]   # P02 is read, so its inventory row does not repeat it
    assert listing[1]["letter"] == "B" and listing[2]["letter"] is None and listing[2]["discipline"] == "Plumbing"


def test_findings_have_a_short_title_and_plain_words():
    r = {"code": "C.CL-12", "params": {"item": "UNILIFT", "missing": "starting_method"}, "result": "flag", "would_be": "flag"}
    assert title(r) == "Starting method not stated"
    assert comment(r) == ("The electrical data for UNILIFT is incomplete: starting method. "
                          "To close: send the data sheet page that states the starting method.")
    assert all(x["title"] for x in review(fresh())["results"])


def test_each_thing_a_boq_line_asks_has_its_own_key():
    asks = [{"kind": "reminder", "field": "", "quote": t, "text": t} for t in ("weight not above 1916 kg", "dimensions not above 6430 mm")]
    boq = {"P02-1": {"sheet": "T03", "row": 17, "file": "boq.xlsx", "requirements": asks}}
    keys = [r["key"] for r in review(fresh(), boq=boq)["results"]]
    assert len(keys) == len(set(keys))   # so "not a problem" on one never closes the others


def test_a_dismissed_problem_keeps_its_title():
    p = next(r for r in review(fresh())["results"] if r["verdict"] == "flag" and r["title"] != r["check_name"])
    after = next(r for r in review(fresh(), dismissed={p["key"]: "ok"})["results"] if r["key"] == p["key"])
    assert after["title"] == p["title"]


def test_a_consultant_rule_from_the_rules_screen_is_checked_before_it_is_written():
    from datetime import date
    from app.review_server import new_consultant_rule
    rows = [{"rule_id": "CR-01"}, {"rule_id": "CR-07"}]
    r = new_consultant_rule({"family": "pump", "kind": "brand", "value": "Grundfos", "effect": "B",
                             "text": "pumps only from Grundfos"}, rows, date(2026, 11, 12))
    assert (r["rule_id"], r["active"], r["added_on"]) == ("CR-08", "yes", "2026-11-12")
    odd = new_consultant_rule({"family": "pump", "kind": "brand", "field": "used_for", "operator": ">=", "value": "Wilo",
                               "effect": "B", "text": "pumps only from Wilo"}, rows)
    assert (odd["field"], odd["operator"], odd["value"]) == ("", "", "Wilo")
    for bad in ({"kind": "anything"}, {"kind": "brand", "effect": "B", "text": "x"},
                {"kind": "value", "field": "max_pressure", "operator": ">=", "value": "ten", "effect": "B", "text": "PN"},
                {"kind": "brand", "value": "IMI", "effect": "B", "text": "only IMI", "family": "../x"}):
        try:
            new_consultant_rule(bad, rows)
        except ValueError:
            continue
        raise AssertionError(f"accepted {bad}")


def test_projects_are_folders_and_keep_what_is_saved_into_them(tmp_path, monkeypatch):
    import json
    import app.review_server as s
    monkeypatch.setattr(s, "PROJECTS", tmp_path)
    assert s.current_project()["id"] == ""   # no project yet: the examples
    assert s.current_project()["folder"] == tmp_path   # their decisions stay out of the tracked folder of P01 and P02
    slug = s.new_project("  Sports   hall A ", "RO")
    assert slug == "sports-hall-a" and s.new_project("Sports hall A", "ES") == "sports-hall-a-2"
    for bad in (("", "RO"), ("Hall", "FR")):
        try:
            s.new_project(*bad)
        except ValueError:
            continue
        raise AssertionError(bad)
    (tmp_path / ".current").write_text("sports-hall-a-2")
    here = s.current_project()
    assert (here["name"], here["location"], here["boq"]) == ("Sports hall A", "ES", (tmp_path / "sports-hall-a-2" / "boq").resolve())
    name = s.save_package([("form.xls", b"x"), ("../sheet.pdf", b"y")], here["originals"], here["packages"])
    assert name == "P01" and sorted(p.name for p in (here["originals"] / "P01").iterdir()) == ["form.xls", "sheet.pdf"]
    assert [p["id"] for p in s.package_list(here["packages"], here["originals"])] == ["P01"]
    # a project can point at folders elsewhere, like the one of P01 and P02
    (tmp_path / "old").mkdir()
    (tmp_path / "old" / "project.json").write_text(json.dumps({"name": "Old", "packages": "../elsewhere"}))
    assert next(p for p in s.projects() if p["id"] == "old")["packages"] == (tmp_path / "elsewhere").resolve()


def test_a_decision_on_a_finding_is_kept_in_the_project_folder_for_every_browser(tmp_path, monkeypatch):
    import http.client
    import threading
    import app.review_server as s
    monkeypatch.setattr(s, "PROJECTS", tmp_path)
    slug = s.new_project("Hall", "RO")
    package = tmp_path / slug / "packages" / "P02.json"
    package.write_text(json.dumps(P02))
    server = s.ThreadingHTTPServer(("127.0.0.1", 0), s.Handler)
    threading.Thread(target=server.serve_forever, daemon=True).start()

    def post(path, body):   # one browser asking the server; nothing is kept on the browser's side
        c = http.client.HTTPConnection("127.0.0.1", server.server_port)
        c.request("POST", path, json.dumps(body), {"Content-Type": "application/json"})
        return json.loads(c.getresponse().read())

    try:
        problem = next(r for r in post("/api/review", {"package": "P02"})["results"] if r["verdict"] == "flag")
        key = problem["key"]
        post("/api/decisions", {"package": "P02", "decisions": {key: {"decision": "dismissed", "reason": " agreed  on site "}}})
        other = post("/api/review", {"package": "P02"})   # another browser, after a reload
        saved = json.loads((tmp_path / slug / "decisions" / "P02.json").read_text())
        reopened = post("/api/decisions", {"package": "P02", "decisions": {key: None}})
    finally:
        server.shutdown()
        server.server_close()
    assert next(r for r in other["results"] if r["key"] == key)["dismissed"] == "agreed on site"
    assert (saved[key]["decision"], saved[key]["decided_by"]) == ("dismissed", "Luca") and other["decisions"] == saved
    assert next(r for r in reopened["results"] if r["key"] == key)["dismissed"] is None and reopened["decisions"] == {}
    assert json.loads(package.read_text()) == P02   # the package file is never written


def test_a_change_from_another_site_is_refused_and_the_app_s_own_page_goes_on(tmp_path, monkeypatch):
    import http.client
    import threading
    import app.review_server as s
    monkeypatch.setattr(s, "PROJECTS", tmp_path)
    slug = s.new_project("Hall", "RO")
    (tmp_path / slug / "packages" / "P02.json").write_text(json.dumps(P02))
    server = s.ThreadingHTTPServer(("127.0.0.1", 0), s.Handler)
    threading.Thread(target=server.serve_forever, daemon=True).start()
    own = f"127.0.0.1:{server.server_port}"

    def post(headers):   # sent as plain text, the way a page of another site can send it without asking first
        c = http.client.HTTPConnection("127.0.0.1", server.server_port)
        c.request("POST", "/api/review", json.dumps({"package": "P02"}), {"Content-Type": "text/plain", **headers})
        return c.getresponse().status

    def get(headers):   # a read: the list of packages
        c = http.client.HTTPConnection("127.0.0.1", server.server_port)
        c.request("GET", "/api/packages", headers=headers)
        return c.getresponse().status

    try:
        reads = [get({}), get({"Host": "another-site.example"})]   # the app's own page, a web name pointed here
        codes = [post({"Origin": "https://another-site.example"}),   # a page of another site
                 post({"Origin": f"http://{own}"}),   # RightFit's own page
                 post({}),   # a script on this laptop
                 post({"Host": "another-site.example", "Origin": "http://another-site.example"})]   # a web name pointed here
    finally:
        server.shutdown()
        server.server_close()
    assert codes == [403, 200, 200, 403] and reads == [200, 403]


def test_a_write_cut_halfway_leaves_the_old_file_as_it_was(tmp_path, monkeypatch):
    import pytest
    import app.review_server as s
    path = tmp_path / "P02.json"
    path.write_text('{"old": true}\n')
    real = Path.write_text

    def half(self, text, *args, **kwargs):   # the disk fills up halfway through
        real(self, text[: len(text) // 2], *args, **kwargs)
        raise OSError("No space left on device")
    monkeypatch.setattr(Path, "write_text", half)
    with pytest.raises(OSError):
        s.save(path, {"new": True, "readings": list(range(50))})
    monkeypatch.undo()
    assert json.loads(path.read_text()) == {"old": True}


def test_the_reviewer_named_at_start_is_kept_with_each_confirmation(monkeypatch):
    import app.review_server as s
    monkeypatch.setattr(s, "REVIEWER", "Jeff")
    entry = {"value": 15, "unit": "m³/h", "status": "extracted"}
    s.set_verified(entry, True)
    assert (entry["status"], entry["checked_by"]) == ("verified", "Jeff")


def test_an_ai_that_does_not_answer_in_time_gives_the_usual_error(monkeypatch):
    import subprocess
    import sys
    import pytest
    from app import ai
    monkeypatch.setattr(ai.shutil, "which", lambda name: sys.executable)

    def hangs(*args, **kwargs):
        raise subprocess.TimeoutExpired(cmd="claude", timeout=120)
    monkeypatch.setattr(ai.subprocess, "run", hangs)
    with pytest.raises(RuntimeError):
        ai.ask("rule_from_words.md", "pumps only from one maker", ai.RULE)
