"""One or more hand-written cases per MAF check (spec section 6). Cases to be approved by Luca."""
from datetime import date

from checks.maf import checks as c
from checks.maf.comments import comment
from checks.maf.rules import CHAINS, active_ids, tables
from maf_cases import DECL, PUMP, SHEET, ctx, doc, item, pkg, v


def only(results, check=None):
    results = [r for r in results if check is None or r["check"] == check]
    assert len(results) == 1, results
    return results[0]


# ---------------------------------------------------------------- shared rules

def test_covers_matches_model_or_range_and_ignores_other_products():
    assert c.covers(SHEET, PUMP)
    assert c.covers(DECL, PUMP)  # "Unilift AP" is the range
    assert not c.covers(doc("x", "eu_declaration_of_conformity", ["SL1", "SLV"]), PUMP)


def test_pass_on_extracted_values_is_unclear_until_verified():
    r = c.result("V1", "pass", "ok", [v(1, status="extracted")])
    assert (r["result"], r["would_be"]) == ("unclear", "pass")
    assert c.result("V1", "pass", "ok", [v(1)])["result"] == "pass"


def test_location_chain_and_rule_dates():
    rules, _, _ = tables()
    assert CHAINS["ES"] == ["EU", "ES", "ANY"]
    # Machinery Directive until 19 Jan 2027, Machinery Regulation from 20 Jan 2027.
    assert active_ids("EU-MACH-DOC;EU-MACH-REG", rules, date(2027, 1, 19)) == ["EU-MACH-DOC"]
    assert active_ids("EU-MACH-DOC;EU-MACH-REG", rules, date(2027, 1, 20)) == ["EU-MACH-REG"]
    # Romania: Law 10/1995 until 24 Aug 2026, the construction Code (Law 169/2026) from 25 Aug 2026.
    assert active_ids("RO-L10-11-3;RO-L169-378-3", rules, date(2026, 8, 24)) == ["RO-L10-11-3"]
    assert active_ids("RO-L10-25-F;RO-L169-452-3-G", rules, date(2026, 8, 25)) == ["RO-L169-452-3-G"]


# ---------------------------------------------------------------- D

def test_d1_missing_data_sheet_blocks_and_missing_declaration_does_not():
    results = c.d1_required_documents(pkg([PUMP], [DECL]), ctx())
    sheet = next(r for r in results if r["params"].get("doc_type") == "data_sheet")
    assert (sheet["result"], sheet["blocking"]) == ("flag", True)
    results = c.d1_required_documents(pkg([PUMP], [SHEET]), ctx())
    decl = next(r for r in results if r["params"].get("doc_type") == "eu_declaration_of_conformity")
    assert (decl["result"], decl["blocking"]) == ("flag", False)


def test_d1_passes_when_both_documents_name_the_item():
    assert {r["result"] for r in c.d1_required_documents(pkg([PUMP], [SHEET, DECL]), ctx())} == {"pass"}


def test_d2_flags_a_declaration_for_other_products_and_names_items_without_one():
    booster = item("I2", "pump", "Hydro Multi-E 2 CME 15-2", "Hydro Multi-E")
    wrong = doc("slv.pdf", "eu_declaration_of_conformity", ["SL1", "SLV"])
    results = c.d2_declarations_match(pkg([PUMP, booster], [wrong, DECL]), ctx())
    flagged = next(r for r in results if r["doc"] == "slv.pdf")
    assert flagged["result"] == "flag" and flagged["params"]["items"] == "Hydro Multi-E 2 CME 15-2"
    assert next(r for r in results if r["doc"] == "doc.pdf")["result"] == "pass"


def test_d3_expired_renew_before_delivery_valid_and_no_date():
    docs = [doc("old.pdf", "product_certificate", [], valid_until="2026-03-01"),
            doc("soon.pdf", "product_certificate", [], valid_until="2026-03-31"),
            doc("ok.pdf", "product_certificate", [], valid_until="2026-09-30"),
            doc("decl.pdf", "eu_declaration_of_conformity", [])]
    by_doc = {r["doc"]: r for r in c.d3_in_date(pkg([], docs), ctx())}
    assert by_doc["old.pdf"]["code"] == "D3.expired" and by_doc["old.pdf"]["result"] == "flag"
    assert by_doc["soon.pdf"]["code"] == "D3.renew" and by_doc["soon.pdf"]["result"] == "flag"
    assert by_doc["ok.pdf"]["result"] == "pass"
    assert by_doc["decl.pdf"]["result"] == "info"



def test_d3_a_date_that_is_not_a_full_date_is_unclear_not_an_error():
    docs = [doc("month.pdf", "product_certificate", [], valid_until="2026-06"),
            doc("dotted.pdf", "product_certificate", [], valid_until="30.06.2026"),
            doc("year.pdf", "product_certificate", [], valid_until=2026)]
    by_doc = {r["doc"]: r for r in c.d3_in_date(pkg([], docs), ctx())}
    assert by_doc["month.pdf"]["result"] == by_doc["dotted.pdf"]["result"] == by_doc["year.pdf"]["result"] == "unclear"

def test_d4_label_types():
    assert c.expected_type("FT DPK15803050D") == "data_sheet"
    assert c.expected_type("FISA TEHNICA CTA") == "data_sheet"
    assert c.expected_type("Declaratie conformitate HISENSE") == "eu_declaration_of_conformity"
    assert c.expected_type("TUV CTA") == "product_certificate"
    assert c.expected_type("RAPORT DE SIMULARE -15grC") == "selection_report"
    assert c.expected_type("Software") is None


def test_d4_missing_attachment_wrong_type_and_unlisted_document():
    tuv = doc("tuv.pdf", "other_certificate", [], listed_as="TUV CTA")
    extra = doc("extra.pdf", "eu_declaration_of_conformity", [])
    results = c.d4_documents_as_listed(pkg([], [SHEET, tuv, extra], ["FT UNILIFT_AP1250113", "TUV CTA", "Raport"]),
                                       ctx())
    codes = {r["code"]: r["result"] for r in results if r["code"]}
    assert codes == {"D4.type": "flag", "D4.not_found": "flag"}
    assert next(r for r in results if r["doc"] == "extra.pdf")["result"] == "info"
    assert next(r for r in results if r["doc"] == "ft.pdf")["result"] == "pass"


# ---------------------------------------------------------------- V and E

def test_v1_converts_units_and_compares_exactly():
    assert only(c.v1_duty_point(pkg([PUMP], []), ctx()))["result"] == "pass"
    pump = item("I3", "pump", "P", duty_flow=v(38, "m3/h"), duty_head=v(15, "m"),
                flow=v(10.4, "l/s"), head=v(14.9, "m"))  # 10.4 l/s = 37.44 m3/h
    r = only(c.v1_duty_point(pkg([pump], []), ctx()))
    assert (r["result"], r["code"]) == ("flag", "V1.below") and "flow" in r["reason"] and "head" in r["reason"]


def test_v1_reads_units_as_printed_on_forms_and_data_sheets():
    pump = item("I6", "pump", "P", duty_flow=v(11, "mc/h"), duty_head=v(5, "mCA"),
                flow=v(11, "m³/h"), head=v(5, "m"))
    assert only(c.v1_duty_point(pkg([pump], []), ctx()))["result"] == "pass"


def test_v1_uses_the_engineer_tolerance_once_set():
    rules, family_docs, checklist = tables()
    rules["ENG-DUTY-TOL"] = {**rules["ENG-DUTY-TOL"], "value": "5"}
    pump = item("I4", "pump", "P", duty_flow=v(10, "m3/h"), flow=v(9.6, "m3/h"))
    context = c.context("RO", date(2026, 3, 16), date(2026, 4, 6), data=(rules, family_docs, checklist))
    assert only(c.v1_duty_point(pkg([pump], []), context))["result"] == "pass"


def test_v1_missing_duty_point_is_unclear():
    pump = item("I5", "pump", "P", duty_flow=v(10, "m3/h"))
    assert only(c.v1_duty_point(pkg([pump], []), ctx()))["result"] == "unclear"


def test_v2_info_without_requirement_and_flag_below_it():
    pump = item("I6", "pump", "P", max_pressure=v(5.7, "bar"))
    assert only(c.v2_pressure(pkg([pump], []), ctx()))["result"] == "info"
    assert only(c.v2_pressure(pkg([pump], []), ctx(pressure_bar=6)))["result"] == "flag"


def test_a_reading_just_short_of_the_limit_is_a_question_until_confirmed():
    # Luca, 14 Dec 2026 (READ_MARGIN 5%): 11.5 for 12 m3/h read by the AI asks; confirmed, it is a flag as before
    def duty(flow, status):
        return item("I8", "pump", "P", duty_flow=v(12, "m3/h"), flow=v(flow, "m3/h", status=status))
    r = only(c.v1_duty_point(pkg([duty(11.5, "extracted")], []), ctx()))
    assert (r["result"], r["would_be"], r["params"]["close"]) == ("unclear", "unclear", "5%")
    assert "too close" in r["reason"] and "please confirm" in comment(r)
    assert only(c.v1_duty_point(pkg([duty(11.5, "verified")], []), ctx()))["result"] == "flag"
    assert only(c.v1_duty_point(pkg([duty(11.3, "extracted")], []), ctx()))["would_be"] == "flag"
    pn = item("I9", "pump", "P", max_pressure=v(9.6, "bar", status="extracted"))
    assert only(c.v2_pressure(pkg([pn], []), ctx(pressure_bar=10)))["would_be"] == "unclear"
    # a consultant's rule (and so a BOQ line) on a value just short of it
    rule = {"rule_id": "CR-1", "family": "pump", "application": "", "kind": "value", "field": "max_pressure",
            "operator": ">=", "value": "10", "unit": "bar", "effect": "B", "text": "PN 10", "active": "yes"}
    context = {**ctx(), "consultant": [rule]}
    assert only(c.p_consultant_rules(pkg([pn], []), context))["would_be"] == "unclear"
    low = item("I9", "pump", "P", max_pressure=v("PN 6", status="extracted"))
    assert only(c.p_consultant_rules(pkg([low], []), context))["would_be"] == "flag"


def test_v3_info_without_project_temperature_then_pass_or_flag():
    pump = item("I7", "pump", "P", application=v("booster"), liquid_temp_range=v("5 .. 60", "°C"))
    assert only(c.v3_liquid_temperature(pkg([pump], []), ctx()))["result"] == "info"
    assert only(c.v3_liquid_temperature(pkg([pump], []), ctx(liquid_temp_c={"booster": (10, 25)})))["result"] == "pass"
    r = only(c.v3_liquid_temperature(pkg([pump], []), ctx(liquid_temp_c={"booster": (10, 70)})))
    assert (r["result"], r["code"]) == ("flag", "V3.outside")


def test_v3_reads_signs_and_says_unclear_when_the_range_cannot_be_read():
    assert c.temp_range(v("-10 .. +120", "°C")) == (-10.0, 120.0)
    pump = item("I8", "pump", "P", application=v("booster"), liquid_temp_range=v("see the manual", "°C"))
    r = only(c.v3_liquid_temperature(pkg([pump], []), ctx(liquid_temp_c={"booster": (10, 25)})))
    assert (r["result"], r["code"]) == ("unclear", "V3.missing")


def test_h1_asks_booster_sets_only_for_a_drinking_water_approval():
    booster = item("I9", "pump", "CME 15-2", application=v("booster"))
    drainage = item("I10", "pump", "AP12", application=v("drainage"))
    r = only(c.h1_drinking_water(pkg([booster, drainage], []), ctx()))
    assert (r["result"], r["code"], r["item"], r["rules"]) == ("unclear", "H1.ask", "I9", ["RO-OMS275-DW"])
    dhw = item("I12", "pump", "TP 32", application=v("dhw_circulation"))
    assert only(c.h1_drinking_water(pkg([dhw], []), ctx()))["code"] == "H1.missing"
    approval = doc("aviz.pdf", "drinking_water_approval", ["CME 15-2"])
    assert only(c.h1_drinking_water(pkg([booster], [approval]), ctx()))["result"] == "pass"


def test_h1_adds_the_eu_declaration_from_31_dec_2026_and_has_no_rule_for_spain_before():
    booster = item("I11", "pump", "CME 15-2", application=v("booster"))
    r = only(c.h1_drinking_water(pkg([booster], []), ctx(review=date(2026, 12, 31))))
    assert set(r["rules"]) == {"RO-OMS275-DW", "EU-DW-DOC"}
    # Spain: the manufacturer's responsible declaration until 30 Dec 2026, then the EU declaration.
    assert only(c.h1_drinking_water(pkg([booster], []), ctx("ES")))["rules"] == ["ES-RD3-DTU-DW"]
    assert only(c.h1_drinking_water(pkg([booster], []), ctx("ES", review=date(2026, 12, 31))))["rules"] == ["EU-DW-DOC"]


def test_h1_asks_hot_water_pumps_but_not_heating_circulation_pumps():
    hot = item("I12", "pump", "COMFORT", application=v("dhw_circulation"))
    heating = item("I13", "pump", "MAGNA", application=v("circulation"))
    assert [r["item"] for r in c.h1_drinking_water(pkg([hot, heating], []), ctx())] == ["I12"]


def test_v3_hot_water_pumps_must_take_the_temperature_the_law_sets():
    pump = item("I14", "pump", "P", application=v("dhw_circulation"), liquid_temp_range=v("2 .. 55", "°C"))
    r = only(c.v3_liquid_temperature(pkg([pump], []), ctx()))  # Romania, I9-2022 art. 23.7: 60 °C
    assert (r["result"], r["rules"]) == ("flag", ["RO-I9-23-7"])
    pump["values"]["liquid_temp_range"] = v("2 .. 95", "°C")
    assert only(c.v3_liquid_temperature(pkg([pump], []), ctx("ES")))["result"] == "pass"  # Spain asks 70 °C


def ahu(**values):
    base = dict(hrs_type=v("rotary heat exchanger"), hrs_efficiency=v(76, "%"), sfp_int=v(868, "W/(m3/s)"),
                sfp_int_limit=v(890, "W/(m3/s)"), filter_warning=v(True))
    return item("A1", "ahu", "Z096096GBVA", "CAIRplus", **{**base, **values})


def test_e1_passes_the_p02_values():
    assert [r["result"] for r in c.e1_ecodesign(pkg([ahu()], []), ctx())] == ["pass", "pass", "pass"]


def test_e1_heat_recovery_limit_depends_on_the_type():
    assert c.e1_ecodesign(pkg([ahu(hrs_efficiency=v(70, "%"))], []), ctx())[0]["result"] == "flag"
    run_around = ahu(hrs_type=v("run around coil"), hrs_efficiency=v(70, "%"))
    assert c.e1_ecodesign(pkg([run_around], []), ctx())[0]["result"] == "pass"  # 68 % for run around coils


def test_e1_a_value_read_as_text_is_unclear_not_an_error():
    results = c.e1_ecodesign(pkg([ahu(hrs_efficiency=v("76/73", "%"), sfp_int=v("868/900", "W/(m3/s)"))], []), ctx())
    assert [r["result"] for r in results][:2] == ["unclear", "unclear"]
    assert "76/73" in results[0]["reason"]


def test_v1_two_values_are_unclear_and_v2_reads_pn_as_printed():
    pump = item("I8", "pump", "P", duty_flow=v(10, "m3/h"), flow=v("10/12", "m3/h"), max_pressure=v("PN 10", "bar"))
    assert only(c.v1_duty_point(pkg([pump], []), ctx()))["result"] == "unclear"
    assert only(c.v2_pressure(pkg([pump], []), ctx(pressure_bar=6)))["result"] == "pass"   # Luca, 14 Dec 2026
    unread = item("I8", "pump", "P", max_pressure=v("see table", None))
    assert only(c.v2_pressure(pkg([unread], []), ctx(pressure_bar=6)))["result"] == "unclear"


def test_values_compare_across_spellings_units_and_ranges():
    # Luca, 14 Dec 2026: a value in the data sheet is never reported missing because of how it is written
    assert c.amounts("3 x 380-415 V, 50 Hz") == [(380.0, 415.0, "voltage"), (50.0, 50.0, "frequency")]
    assert c.amounts("3x400V") == [(400.0, 400.0, "voltage")]
    assert c.amounts("230/400 V") == [(230.0, 230.0, "voltage"), (400.0, 400.0, "voltage")]
    assert c.amounts("15 m³/h") == [(15.0, 15.0, "flow")]
    assert c.amounts(4.2, "l/s")[0][0] == 4.2 * 3.6
    assert c.amounts("PN 16") == [(16.0, 16.0, "pressure")]
    assert c.amounts("-10 .. +120", "°C") == [(-10.0, 120.0, "temperature")]
    assert c.amounts("1600 kPa") == [(16.0, 16.0, "pressure")]
    assert c.amounts("(400 V)") == [(400.0, 400.0, "voltage")] and c.amounts("62 dB(A)")[0][2] == "sound"
    assert c.temp_range({"value": "0 .. 40 °C", "unit": None}) == (0.0, 40.0)
    assert c.amounts("IE3") == [] and c.amounts("see page 3") == []
    asked = (400.0, 400.0, "voltage")
    assert c.compare_amounts(c.amounts("3 x 380-415 V"), asked, "=") == "pass"
    assert c.compare_amounts(c.amounts("1 x 230 V"), asked, "=") == "missing"
    assert c.compare_amounts(c.amounts("380-415 V"), asked, ">=") == "pass"   # Luca: the range reaches it
    assert c.compare_amounts(c.amounts("PN 6-16"), (10.0, 10.0, "pressure"), ">=") == "pass"
    assert c.compare_amounts(c.amounts("PN 6"), (10.0, 10.0, "pressure"), ">=") == "missing"
    # a flow or a pressure asked exactly: more is fine, less is not; 1 bar = 10 mCA
    assert c.compare_amounts(c.amounts("16 m3/h"), (15.0, 15.0, "flow"), "=") == "pass"
    assert c.compare_amounts(c.amounts("14.8 m3/h"), (15.0, 15.0, "flow"), "=") == "missing"
    assert c.compare_amounts(c.amounts("50 mCA"), c.amounts("5 bar")[0], ">=") == "pass"
    # each side of a size against the limit
    big = item("B5", "pump", "CME", dimensions=v("1200 x 650 x 1100", "mm (L x W x H)"))
    assert only(consultant([rule("value", "dimensions", "1300", operator="<=", unit="mm")], [big]))["result"] == "pass"
    assert only(consultant([rule("value", "dimensions", "1.15", operator="<=", unit="m")], [big]))["result"] == "flag"
    assert only(consultant([rule("value", "dimensions", "1300 x 700 x 1000", operator="<=", unit="mm")], [big]))["result"] == "flag"
    assert only(consultant([rule("value", "dimensions", "1300", operator="<=", unit="mm")], [item("B6", "pump", "CME")]))["result"] == "unclear"
    assert c.compare_amounts(c.amounts("15 m3/h"), asked, "=") == "unclear"      # another measure
    pump = item("B4", "pump", "CME", power=v("4 kW"), max_pressure=v("16 bar"), weight=v(149, "kg"))
    assert only(consultant([rule("value", "max_pressure", "10", operator=">=", unit="bar")], [pump]))["result"] == "pass"
    assert only(consultant([rule("value", "max_pressure", "1000", operator=">=", unit="kPa")], [pump]))["result"] == "pass"
    assert only(consultant([rule("value", "power", "4000", operator="<=", unit="W")], [pump]))["result"] == "pass"
    assert only(consultant([rule("value", "weight", "150", operator="<=", unit="kg")], [pump]))["result"] == "pass"


def test_e1_flags_sfp_over_limit_and_no_filter_warning():
    results = c.e1_ecodesign(pkg([ahu(sfp_int=v(900, "W/(m3/s)"), filter_warning=v(False))], []), ctx())
    assert [r["result"] for r in results] == ["pass", "flag", "flag"]


def test_e1_without_a_rule_for_the_location_is_unclear():
    rules, family_docs, checklist = tables()
    rules = {k: r for k, r in rules.items() if not k.startswith("EU-ECO")}
    context = c.context("ES", date(2026, 3, 16), date(2026, 4, 6), data=(rules, family_docs, checklist))
    results = c.e1_ecodesign(pkg([ahu()], []), context)
    assert {r["result"] for r in results} == {"unclear"} and "no rule" in results[0]["reason"]


def test_d1_asks_a_fire_damper_for_a_declaration_of_performance():
    damper = item("I1", "fire_damper", "FD-200")
    sheet = doc("ft.pdf", "data_sheet", ["FD-200"])
    flagged = [r for r in c.d1_required_documents(pkg([damper], [sheet]), ctx()) if r["result"] == "flag"]
    assert [r["rules"] for r in flagged] == [["EU-CPR-DOP", "EU-HEN-15650"]]
    assert "declaration of performance" in flagged[0]["reason"] and not flagged[0]["blocking"]
    dop = doc("dop.pdf", "declaration_of_performance", ["FD-200"])
    assert {r["result"] for r in c.d1_required_documents(pkg([damper], [sheet, dop]), ctx())} == {"pass"}


def test_d1_says_so_when_a_family_has_no_documents_listed():
    results = c.d1_required_documents(pkg([item("I1", "door_closer", "X1")], []), ctx())
    assert [r["result"] for r in results] == ["unclear"] and "door_closer" in results[0]["reason"]


def test_every_rule_named_for_a_family_exists_and_covers_it():
    rules, family_docs, _ = tables()
    for r in family_docs:
        for rule_id in r["rule_id"].split(";"):
            assert rule_id in rules, f"{r['family']}: {rule_id} is not in rules.csv"
            if rules[rule_id]["applies_to"] != "all":
                assert set(r["family"].split(";")) <= set(rules[rule_id]["applies_to"].split(";")), (r["family"], rule_id)


# ---------------------------------------------------------------- C and R

def checklist_row(results, cl_id):
    return next(r for r in results if r["rules"] == [cl_id])


def test_checklist_bms_not_included_asks():
    pump = item("I7", "pump", "P", bms_included=v(False), controller_included=v(True))
    assert checklist_row(c.c_checklist(pkg([pump], []), ctx()), "CL-08")["result"] == "unclear"   # a question since 14 Dec


def test_pump_without_its_own_controller_leaves_bms_and_starting_to_the_panel():
    # three-phase drainage pump, no controller: the panel brings BMS and the starting method (Luca, 9 Dec)
    pump = item("I9", "pump", "P", voltage=v("3 x 400 V"), power=v(1.2, "kW"), starting_method=v(None),
                bms_included=v(False), controller_included=v(None), float_switch=v(None))
    results = c.c_checklist(pkg([pump], []), ctx())
    assert checklist_row(results, "CL-08")["result"] == "info"
    assert checklist_row(results, "CL-12")["result"] == "info"


def test_single_phase_pump_with_float_switch_needs_no_panel():
    pump = item("I9", "pump", "P", voltage=v("1 x 230 V"), float_switch=v(True), controller_included=v(None))
    assert not c.needs_panel(pump)


def panel_result(application, **values):
    pump = item("P", "pump", "P", application=v(application), controller_included=v(None), **values)
    panel_rules = [r for r in c.load("consultant_rules.csv") if r["rule_id"] in ("CR-01", "CR-02", "CR-03")]
    context = c.context("RO", date(2026, 3, 16), date(2026, 4, 6), consultant=panel_rules)
    return c.p_consultant_rules(pkg([pump], []), context)


def test_control_panel_is_a_consultant_rule_by_pump_application():
    # Luca: a preference, not a requirement (12 Nov 2026); his rule of 28 Oct is now CR-01 to CR-03.
    assert [(r["result"], r["rules"]) for r in panel_result("stormwater")] == [("unclear", ["CR-01"])]
    assert panel_result("circulation")[0]["result"] == "unclear"
    assert panel_result("booster")[0]["result"] == "info"
    assert panel_result("drainage", float_switch=v(None))[0]["result"] == "unclear"
    assert panel_result("drainage", float_switch=v(True))[0]["result"] == "pass"
    assert panel_result("dhw_circulation") == []   # no consultant rule for it


def rule(kind, field="", value="", effect="B", operator="", unit="", family="all", application="", active="yes"):
    return {"rule_id": "CR-T", "family": family, "application": application, "kind": kind, "field": field,
            "operator": operator, "value": value, "unit": unit, "effect": effect, "text": "t", "source": "",
            "added_on": "", "active": active}


def consultant(rules, items, docs=()):
    context = c.context("RO", date(2026, 3, 16), date(2026, 4, 6), consultant=rules)
    return c.p_consultant_rules(pkg(items, list(docs)), context)


def test_consultant_brand_rule_and_its_effect():
    pump = item("B1", "pump", "CME", brand="Wilo")
    pump["brand"] = "Wilo"
    assert only(consultant([rule("brand", value="Grundfos", effect="C")], [pump]))["blocking"] is True
    assert only(consultant([rule("brand", value="Grundfos;Wilo")], [pump]))["result"] == "pass"
    assert consultant([rule("brand", value="Grundfos", active="no")], [pump]) == []
    assert consultant([rule("brand", value="Grundfos", family="ahu")], [pump]) == []


def test_consultant_value_document_and_reminder_rules():
    pump = item("B2", "pump", "CME", max_pressure=v(10, "bar"), motor_efficiency_class=v("IE3"))
    assert only(consultant([rule("value", "max_pressure", "16", operator=">=", unit="bar")], [pump]))["result"] == "flag"
    assert only(consultant([rule("value", "max_pressure", "10", operator=">=", unit="bar")], [pump]))["result"] == "pass"
    assert only(consultant([rule("value", "max_pressure", "10", operator=">=", unit="MPa")], [pump]))["result"] == "flag"   # 10 bar < 100 bar
    assert only(consultant([rule("value", "max_pressure", "10", operator=">=", unit="l/s")], [pump]))["result"] == "unclear"
    assert only(consultant([rule("value", "motor_efficiency_class", "ie3", operator="=")], [pump]))["result"] == "pass"
    premium = item("B2", "pump", "CME", motor_efficiency_class=v("IE3 premium efficiency"))
    assert only(consultant([rule("value", "motor_efficiency_class", "IE3", operator="=")], [premium]))["result"] == "pass"
    assert only(consultant([rule("value", "motor_efficiency_class", "IE4", operator="=")], [premium]))["result"] == "flag"
    warranty = doc("w.pdf", "warranty", ["CME"])
    assert only(consultant([rule("document", "warranty")], [pump], [warranty]))["result"] == "pass"
    assert only(consultant([rule("document", "warranty")], [pump]))["result"] == "flag"
    assert only(consultant([rule("reminder")], [pump]))["result"] == "info"


def test_a_document_rule_for_one_application_leaves_the_packages_documents_alone():
    pump = item("B3", "pump", "CME", application=v("booster"))
    docs = [doc("ft.pdf", "data_sheet", ["CME"])]
    package = pkg([pump], docs)
    context = c.context("RO", date(2026, 3, 16), date(2026, 4, 6), consultant=[rule("document", "epd", application="booster")])
    assert only(c.p_consultant_rules(package, context))["result"] == "flag"
    assert package["documents"] == docs and len(docs) == 1


def test_no_tolerance_on_the_duty_point():
    rules, _, _ = tables()
    assert c.tolerance({"rules": rules}) == 0.0
    pump = item("I11", "pump", "P", duty_flow=v(15, "m3/h"), flow=v(14.99, "m3/h"))
    assert only(c.v1_duty_point(pkg([pump], []), ctx()))["result"] == "flag"


def test_checklist_value_not_found_stays_unclear_until_verified_as_absent():
    r = checklist_row(c.c_checklist(pkg([item("I10", "pump", "P")], []), ctx()), "CL-03")
    assert (r["result"], r["would_be"]) == ("unclear", "flag")


def test_checklist_electrical_data_names_what_is_missing():
    # starting_method verified as absent (Luca confirmed the sheet does not give it)
    pump = item("I8", "pump", "P", voltage=v("3 x 400 V"), power=v(1.2, "kW"), starting_method=v(None),
                controller_included=v(True))
    r = checklist_row(c.c_checklist(pkg([pump], []), ctx()), "CL-12")
    assert r["result"] == "unclear" and r["params"]["missing"] == "starting_method"


def test_checklist_blocking_rows_are_marked_blocking():
    rules, family_docs, checklist = tables()
    checklist = [{**row, "blocking": "yes"} if row["id"] == "CL-03" else row for row in checklist]
    context = c.context("RO", date(2026, 3, 16), date(2026, 4, 6), data=(rules, family_docs, checklist))
    r = checklist_row(c.c_checklist(pkg([item("I9", "pump", "P", used_for=v(None))], []), context), "CL-03")
    assert (r["result"], r["blocking"]) == ("flag", True)


def test_a_product_the_form_gives_no_model_for_is_named_by_its_name():
    tray = {**item("I9", "other", ""), "name": "Cable tray"}   # the readings keep an empty model
    reason = c.r_reminders(pkg([PUMP, tray], []), ctx("RO"))[0]["reason"]
    assert "Cable tray" in reason and "UNILIFT_AP1250113" in reason   # a product with a model keeps its model
    every = c.run_all(pkg([tray], [doc("x.pdf", "data_sheet", ["E"])]), ctx("RO"))
    assert all(r["params"].get("item") != "" for r in every)   # no comment with a blank for the product
    assert not c.covers(doc("x.pdf", "data_sheet", ["E"]), tray)   # an empty model matches no document


def test_reminders_change_with_the_location():
    items = [PUMP, ahu()]
    ro = c.r_reminders(pkg(items, []), ctx("RO"))
    es = c.r_reminders(pkg(items, []), ctx("ES"))
    assert [r["rules"] for r in ro] == [["RO-L10-11-3", "RO-PRACTICE-DELIVERY"]]
    later = c.r_reminders(pkg(items, []), c.context("RO", date(2026, 12, 17), date(2027, 1, 7)))
    assert [r["rules"] for r in later] == [["RO-L169-378-3", "RO-PRACTICE-DELIVERY"]]  # the Code replaced Law 10/1995
    assert [r["rules"] for r in es] == [["ES-CTE-7-2"], ["ES-RITE-20"]]
    assert "Unilift" not in es[1]["reason"]  # RITE is for thermal installations only


def test_run_all_attaches_the_rule_status():
    results = c.run_all(pkg([PUMP], [SHEET, DECL]), ctx())
    d1 = next(r for r in results if r["check"] == "D1" and "EU-LVD-DOC" in r["rules"])
    assert d1["rule_status"]["EU-LVD-DOC"] == tables()[0]["EU-LVD-DOC"]["status"]   # whatever the rules table says today


# ---------------------------------------------------------------- MAF-11: manufacturer documents library

LIB = {"documents": [{"brand": "Grundfos", "doc_type": "eu_declaration_of_conformity", "title": "DPK safety instructions",
                      "covers": ["DPK"], "url": "https://example.org/dpk.pdf", "page": 11, "status": "extracted",
                      "notes": None}],
       "not_found": [{"brand": "FläktGroup", "doc_type": "eu_declaration_of_conformity", "covers": ["CAIRplus"],
                      "searched_on": "2026-10-29"}]}


def d1_declaration(item_):
    context = c.context("RO", date(2026, 3, 16), date(2026, 4, 6), lib=LIB)
    return next(r for r in c.d1_required_documents(pkg([item_], []), context)
                if r["params"].get("doc_type") == "eu_declaration_of_conformity")


def test_d1_says_when_the_manufacturer_publishes_the_missing_document():
    dpk = item("I12", "pump", "DPK15803050D", "DPK")
    dpk["brand"] = "Grundfos"
    r = d1_declaration(dpk)
    assert (r["would_be"], r["code"]) == ("flag", "D1.published")  # still a problem until it is attached
    assert "https://example.org/dpk.pdf" in r["reason"]


def test_d1_library_needs_the_same_brand():
    other = item("I13", "pump", "DPK-1000", "DPK")
    other["brand"] = "Wilo"
    assert d1_declaration(other)["code"] == "D1.missing"


def test_d1_says_when_the_manufacturer_site_was_searched_without_result():
    ahu = item("I14", "ahu", "Z096096GBVA", "CAIRplus")
    ahu["brand"] = "FläktGroup"
    r = d1_declaration(ahu)
    assert r["code"] == "D1.missing" and "searched 2026-10-29" in r["reason"]


# ---------------------------------------------------------------- AI matching of documents to products

def matched(doc_, item_id, kind, status="verified"):
    return {**doc_, "matches": [{"item": item_id, "kind": kind, "page": 1, "quote": "", "status": status}]}


def test_ai_matches_replace_text_matching():
    # The text would match ("Unilift AP" is the range), but the AI says it is only related.
    assert not c.covers(matched(DECL, "I1", "related"), PUMP)
    assert c.covers(matched(doc("x.pdf", "eu_declaration_of_conformity", []), "I1", "range"), PUMP)
    assert c.covers(SHEET, PUMP)  # no AI matches yet: falls back to the text


def test_a_data_sheet_for_the_range_only_is_flagged_by_the_checklist():
    range_sheet = matched(SHEET, "I1", "range")
    r = checklist_row(c.c_checklist(pkg([PUMP], [range_sheet]), ctx()), "CL-01")
    assert r["result"] == "flag" and "covers only the range" in r["reason"]
    table_sheet = matched(SHEET, "I1", "range table row")
    assert checklist_row(c.c_checklist(pkg([PUMP], [table_sheet]), ctx()), "CL-01")["result"] == "pass"


def test_a_match_waits_for_the_reviewer_like_any_value():
    unconfirmed = matched(SHEET, "I1", "exact model", status="extracted")
    d1 = c.d1_required_documents(pkg([PUMP], [unconfirmed, DECL]), ctx())
    sheet = next(r for r in d1 if "data sheet" in r["reason"])
    assert (sheet["result"], sheet["would_be"]) == ("unclear", "pass")


def test_q_checks_what_the_boq_line_asks_and_stays_silent_without_a_boq():
    pump = item("Q1", "pump", "CME", controller_included=v(True), bms_included=v(None))
    asks = [{"text": "a control panel is included", "kind": "included", "field": "controller_included", "operator": "",
             "value": "", "unit": "", "quote": "tablou electric"},
            {"text": "BMS interface", "kind": "included", "field": "bms_included", "operator": "", "value": "", "unit": "",
             "quote": "interfata BMS"},
            {"text": "reference model Grundfos", "kind": "reminder", "field": "", "operator": "", "value": "", "unit": "",
             "quote": "model de referinta: Grundfos"}]
    link = {"file": "b.xlsx", "sheet": "IS06", "row": 22, "requirements": asks, "status": "verified"}
    results = c.q_boq_lines({**pkg([pump], []), "boq": {"Q1": link}}, ctx())
    assert [r["would_be"] for r in results] == ["pass", "unclear", "info"]
    assert c.q_boq_lines(pkg([pump], []), ctx()) == []
    assert only(c.q_boq_lines({**pkg([pump], []), "boq": {}}, ctx()))["code"] == "Q.none"
    unread = only(c.q_boq_lines({**pkg([pump], []), "boq": {"Q1": {**link, "requirements": None}}}, ctx()))
    assert unread["code"] == "Q.unread"
    # what the AI read in the line is unconfirmed by default, so a pass waits for the reviewer
    assert c.q_boq_lines({**pkg([pump], []), "boq": {"Q1": {**link, "status": "extracted"}}}, ctx())[0]["result"] == "unclear"


def test_q_shows_the_boq_motor_power_as_an_estimate():
    pump = item("Q2", "pump", "AP12", power=v(1.2, "kW"))
    ask = {"text": "power is 1.5 kW", "kind": "value", "field": "power", "operator": "=", "value": "1.5", "unit": "kW",
           "quote": "P=1.5 kW"}
    link = {"file": "b.xlsx", "sheet": "IS06", "row": 31, "requirements": [ask], "status": "verified"}
    r = only(c.q_boq_lines({**pkg([pump], []), "boq": {"Q2": link}}, ctx()))
    assert r["result"] == "info" and "estimate" in r["reason"]


def test_q_a_rated_voltage_range_covers_the_boq_voltage():
    ask = {"text": "supply voltage is 400 V", "kind": "value", "field": "voltage", "operator": "=", "value": "400",
           "unit": "V", "quote": "3x400V"}
    link = {"file": "b.xlsx", "sheet": "IS06", "row": 22, "requirements": [ask], "status": "verified"}
    def verdict(text):
        pump = item("Q4", "pump", "CME", voltage=v(text))
        return only(c.q_boq_lines({**pkg([pump], []), "boq": {"Q4": link}}, ctx()))["result"]
    assert verdict("3 x 380-415 V, 50 Hz") == "pass"
    assert verdict("3 x 400 V, 50 Hz") == "pass"
    assert verdict("230/400 V") == "pass"
    assert verdict("1 x 230 V") == "flag"
    assert verdict("see page 3") == "unclear"


def test_q_checks_included_only_on_yes_no_readings():
    ahu = item("Q3", "ahu", "Z096", hrs_type=v("rotary heat exchanger"))
    ask = {"text": "plate heat recovery is included", "kind": "included", "field": "hrs_type", "operator": "", "value": "",
           "unit": "", "quote": "recuperator de caldura in placi"}
    link = {"file": "b.xlsx", "sheet": "T03", "row": 17, "requirements": [ask], "status": "verified"}
    assert only(c.q_boq_lines({**pkg([ahu], []), "boq": {"Q3": link}}, ctx()))["result"] == "info"


# ---------------------------------------------------------------- K1 and O1 (Luca, 9 Dec 2026)

def test_refrigerant_of_coil_and_outdoor_unit_must_match():
    ahu = item("A", "ahu", "AHU", dx_refrigerant=v("R32"))
    unit = item("U", "outdoor_unit", "ODU", refrigerant=v("R410A"))
    assert [r["result"] for r in c.k1_refrigerant_match(pkg([ahu, unit], []), ctx())] == ["flag"]
    same = item("U", "outdoor_unit", "ODU", refrigerant=v("R-32"))
    assert [r["result"] for r in c.k1_refrigerant_match(pkg([ahu, same], []), ctx())] == ["pass"]


def test_parts_of_an_outdoor_ahu_must_stand_the_cold():
    ahu = item("A", "ahu", "AHU", installed_outdoors=v(True), design_outdoor_temp_min=v(-15),
               component_min_ambient=v({"humidifier": 1, "casing": -20}))
    results = {r["params"]["part"]: r["result"] for r in c.o1_outdoor_components(pkg([ahu], []), ctx())}
    assert results == {"humidifier": "flag", "casing": "pass"}
    inside = item("A", "ahu", "AHU", installed_outdoors=v(False))
    assert c.o1_outdoor_components(pkg([inside], []), ctx())[0]["result"] == "info"


def test_control_signal_must_be_one_the_kit_takes():
    ahu = item("A", "ahu", "AHU", dx_control_signal=v("0-10 V"))
    kit = item("K", "dx_kit", "KIT", control=v("inlet air, outlet air or duty signal (0-10 V, 0-5 V, 4-20 mA)"))
    assert [r["result"] for r in c.k2_control_signal(pkg([ahu, kit], []), ctx())] == ["pass"]
    other = item("A", "ahu", "AHU", dx_control_signal=v("Modbus RTU"))
    assert [r["result"] for r in c.k2_control_signal(pkg([other, kit], []), ctx())] == ["flag"]


def test_dx_kit_must_be_listed_for_the_outdoor_unit():
    unit = item("U", "outdoor_unit", "AVW-54HKFHH2")
    kit = item("K", "dx_kit", "HZX-6BEJ", compatible_outdoor_units=v("AVW-38HKFHH2, AVW-54HKFHH2"))
    assert [r["result"] for r in c.k3_kit_pairing(pkg([unit, kit], []), ctx())] == ["pass"]
    other = item("U", "outdoor_unit", "AVW-54")   # a shorter model is another unit, not a match
    assert [r["result"] for r in c.k3_kit_pairing(pkg([other, kit], []), ctx())] == ["flag"]
    no_table = item("K", "dx_kit", "HZX-6BEJ")
    assert [r["result"] for r in c.k3_kit_pairing(pkg([unit, no_table], []), ctx())] == ["unclear"]


def test_outdoor_casing_states_its_corrosion_class():
    none = item("A", "ahu", "AHU", installed_outdoors=v(True), casing_corrosion_class=v(None))
    assert c.o2_corrosion_class(pkg([none], []), ctx())[0]["result"] == "flag"
    c3 = item("A", "ahu", "AHU", installed_outdoors=v(True), casing_corrosion_class=v("C3L"))
    context = ctx()
    context["requirements"] = {"corrosion_class_min": "C4"}
    assert c.o2_corrosion_class(pkg([c3], []), context)[0]["result"] == "flag"
