"""The BOQ reader on a small hand-made workbook (real BOQs hold prices and stay out of Git)."""
import openpyxl

from ingest.boq import duties, find_line, positions, read_boq


def make(path):
    book = openpyxl.Workbook()
    ws = book.active
    ws.title = "IS06 Echipamente"
    ws.append(["Project title"])
    ws.append([])
    ws.append(["Nr. crt.", "DESCRIERE", "UM", "CANTITATE", "Pret unitar", "Total (EUR)"])
    ws.append([None, "material", None, None, "material", "manopera"])
    ws.append([1, "Grup de pompare apa potabila\nQ=15 mc/h; H=50 mCA; 3~400 V\n*tablou electric", "buc.", 1, 9999, 9999])
    ws.append([2, "Electropompa submersibila\n- Q=3 l/s; H=10 mCA", "buc.", 1, 500, 500])
    other = book.create_sheet("T01")
    other.append(["Nr.", "DENUMIRE MATERIAL", "U.M.", "Cant."])
    other.append([1, "Electropompa circulatie Q = 10,8 mc/h; H = 3 mCA", "buc.", 2])
    other.append([2, "02.CTA-Centrala de tratare aer 100% aer proaspat", "buc.", 1])
    other.append([4, "Unitate exterioara pentru baterie in detenta directa CTA", "buc.", 3])
    fire = book.create_sheet("E02")
    fire.append(["Nr.", "DENUMIRE MATERIAL", "U.M.", "Cant."])
    fire.append(["ICS01", "INSTALATIE DETECTIE INCENDIU", None, None])
    fire.append(["ICS01.01", "Centrala detectie incendiu adresabila cu 2 bucle", "buc.", 1])
    fire.append(["ICS01.02", "Detector optic de fum adresabil, soclu", "buc.", 41])
    book.save(path)


def item(name="", model="", **values):
    return {"name": name, "brand": "", "model": model, "values": values}


def test_reads_lines_without_prices(tmp_path):
    make(tmp_path / "boq.xlsx")
    lines = read_boq(tmp_path / "boq.xlsx")
    assert [(ln["sheet"], ln["row"]) for ln in lines][:3] == [("IS06 Echipamente", 5), ("IS06 Echipamente", 6), ("T01", 2)]
    assert lines[0]["text"].startswith("Grup de pompare apa potabila / Q=15") and lines[0]["qty"] == 1
    assert "9999" not in str(lines)   # prices are never read
    assert duties(lines[2]["text"]) == [(10.8, 3.0)]


def test_finds_the_line_by_position_then_text_then_duty(tmp_path):
    make(tmp_path / "boq.xlsx")
    lines = read_boq(tmp_path / "boq.xlsx")
    # one position named: that line
    hit = find_line(lines, "E02.ICS01.01", item("Centrala de detectie incendiu"))
    assert (hit["nr"], hit["how"]) == ("ICS01.01", "position")
    assert [ln["nr"] for ln in positions(lines, "T01 pozitia 2 si 4")] == [2, 4]
    # two positions named: the closer text chooses
    ahu = find_line(lines, "T01 pozitia 2 si 4", item("Centrala tratare aer", "Z096096GBVA"))
    unit = find_line(lines, "T01 pozitia 2 si 4", item("Unitate exterioara pentru baterie in detenta"))
    assert (ahu["nr"], ahu["how"], unit["nr"]) == (2, "position and text", 4)
    # the form's own words win over a translated name
    form = {"items_raw": [{"name": "Centrala Tratare Aer", "brand": "FLAKT", "model": "Z096096GBVA 9000"}]}
    assert find_line(lines, "T01 pozitia 2 si 4", item("Air handling unit", "Z096096GBVA / A096096GBVA"), form)["nr"] == 2
    # no position: the duty, in the sheet the form names
    drainage = item(duty_flow={"value": 3, "unit": "l/s"}, duty_head={"value": 10, "unit": "m"})
    assert (find_line(lines, "IS06-Echipamente", drainage)["row"], find_line(lines, "IS06", drainage)["how"]) == (6, "duty")
    # nothing else: the closest text, marked as such; with no words at all, no line
    assert find_line(lines, "IS06", item("Grup de pompare apa potabila"))["how"] == "text"
    assert find_line(lines, "IS06", item()) is None


def make_de(path):
    """The layout of the consultant's DE lists: quantities per floor, then tender (PTH) and execution (DE) quantities,
    numbered headings, IDEM lines, notes under the table."""
    book = openpyxl.Workbook()
    ws = book.active
    ws.title = "4.2 Apa Potabila"
    ws.append(["Nr.crt.", "DENUMIRE MATERIAL", "U.M.", "Cantitate parter", "Cant. PTH", "Cant. DE", "Producator", "Pret unitar"])
    ws.append([None, "I. INSTALATII SANITARE", None, None, None, None, None, None])
    ws.append(["D.S.1", "Alimentare cu apa potabila", None, None, None, None, None, 9999])
    ws.append(["D.S.1.1", "Teava PP-R pentru apa rece, PN10 / Dimensiuni: Φ 20x2,8mm (DN15)", "m", 40, 120, 125, "X", 9999])
    ws.append(["D.S.1.2", "IDEM / Dimensiuni: Φ 25x3,5mm (DN20)", "m", 35, 90, 0, None, 9999])
    ws.append(["D.S.1.3", "idem, Ø 1 1/4\"", None, None, None, None, None, None])
    ws.append(["D.S.1.4", "Suport pentru conducte, fara cantitate in aceasta faza", None, None, None, None, None, None])
    ws.append(["D.S.2", "Canalizare menajera", None, None, None, None, None, None])
    ws.append(["D.S.2.1", "Robinet de trecere cu sfera, Pn16, DN25", "buc", 1, 3, 4, None, 9999])
    ws.append(["Nota 1", "Cantitatile nu includ pierderile tehnologice.", None, None, None, None, None, None])
    ws.append([None, "Totalizator energie termica, M-Bus", "buc", None, 1, 1, None, 9999])
    other = book.create_sheet("HVAC")
    other.append(["Nr.crt.", "Denumire", "U.M.", "Cant. Qty", "Cant. Qty", "Pret unitar", "Cantitate"])
    other.append([1, "Convector electric de perete, 1000 W", "buc", 11, 12, 9999, 77])
    other.append([2, "idem 500 W", "buc", 3, 4, 9999, 77])
    book.save(path)


def test_reads_the_execution_quantity_headings_and_idem_lines(tmp_path):
    make_de(tmp_path / "de.xlsx")
    lines = read_boq(tmp_path / "de.xlsx")
    rows = {ln["row"]: ln for ln in lines if ln["sheet"] == "4.2 Apa Potabila"}
    # headings and notes are not lines; a numbered sibling without quantity is
    assert sorted(rows) == [4, 5, 6, 7, 9, 11]
    # the DE quantity, not the floor's nor the tender's
    assert (rows[4]["qty"], rows[5]["qty"], rows[9]["qty"]) == (125, 0, 4)
    # each line knows its section
    assert (rows[4]["section"], rows[9]["section"]) == ("D.S.1 Alimentare cu apa potabila", "D.S.2 Canalizare menajera")
    # IDEM reads as the line it repeats, with the new size only
    assert rows[5]["text"] == "Teava PP-R pentru apa rece, PN10 / Dimensiuni: Φ 25x3,5mm (DN20)"
    assert rows[6]["text"] == "Teava PP-R pentru apa rece, PN10 / Dimensiuni / Ø 1 1/4\""
    assert rows[11]["text"].startswith("Totalizator")   # a word starting with "total" is not a total
    hvac = [ln for ln in lines if ln["sheet"] == "HVAC"]
    # two quantity columns with one heading before the prices: PTH then DE, so the second; the offers after it never
    assert [(ln["nr"], ln["qty"]) for ln in hvac] == [(1, 12), (2, 4)]
    assert hvac[1]["text"] == "Convector electric de perete / 500 W"
    assert "9999" not in str(lines)


def test_finds_a_line_by_its_whole_number(tmp_path):
    make_de(tmp_path / "de.xlsx")
    lines = read_boq(tmp_path / "de.xlsx")
    assert [ln["row"] for ln in positions(lines, "Lista HVAC, poz. D.S.2.1")] == [9]
    assert positions(lines, "D.S.2.11") == []


def test_duties_read_the_hvac_lists_way_of_writing_them():
    from ingest.boq import duties
    assert duties("Pompa circulatie / -debit 9.4 m3/h; / -presiune 6.5 mH2O; / -Pn 10") == [(9.4, 6.5)]
    assert duties("Q=3 l/s; H=10 mCA") == [(10.8, 10.0)]


def test_the_duty_point_finds_its_line_before_the_forms_position():
    from ingest.boq import links_online
    lines = [
        {"file": "b.xls", "sheet": "T01", "row": 22, "nr": 5, "text": "Pompa agent termic, debit de apa 11 mc/h, inaltime de pompare 5 mCA"},
        {"file": "b.xls", "sheet": "T01", "row": 23, "nr": None, "text": "Pompa agent termic, debit de apa 3.5 mc/h, inaltime de pompare 8 mCA"},
        {"file": "b.xls", "sheet": "IS06 Echipamente", "row": 29, "nr": None, "text": "Electropompa circulatie / Q = 10,8 mc/h; H = 3 mCA"},
    ]
    pump = lambda q, h: item(duty_flow={"value": q, "unit": "mc/h"}, duty_head={"value": h, "unit": "mCA"})  # noqa: E731
    pkg = {"form": {"boq_ref": "T01 - 05- Instalatii termice;Echipamente"},
           "items": [{**pump(11, 5), "id": "a"}, {**pump(3.5, 8), "id": "b"}, {**pump(10.8, 3), "id": "c"}]}
    got = links_online(pkg, lines)
    assert {k: (v["sheet"], v["row"], v["how"]) for k, v in got.items()} == {
        "a": ("T01", 22, "duty"), "b": ("T01", 23, "duty"), "c": ("IS06 Echipamente", 29, "duty")}


def test_the_site_asks_each_found_line_once_with_the_packages_readings():
    from ingest.boq import ASKS, asks_online
    pkg = {"items": [{"id": "a", "values": {"head": {}, "flow": {}}}, {"id": "b", "values": {"power": {}}}]}
    asks = asks_online(pkg, {"a": {"text": "Pompa 1"}, "b": {"text": "Pompa 1"}})
    assert asks["texts"] == ["Pompa 1"] and asks["schema"] is ASKS
    assert asks["system"].endswith("Readings: flow, head, power.")
    assert asks_online(pkg, None)["texts"] == []


def test_a_boq_added_on_the_site_reads_from_its_sheets_as_from_the_file():
    from ingest.boq import read_boq
    sheets = [["IS06", [["Nr", "Denumire", "UM", "Cant"], [1, "Pompa circulatie Q=11 mc/h H=5 mCA", "buc", 2]]]]
    (line,) = read_boq("BOQ.xlsx", sheets=sheets)
    assert (line["file"], line["sheet"], line["row"], line["qty"]) == ("BOQ.xlsx", "IS06", 2, 2)
