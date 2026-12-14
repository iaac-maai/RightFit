from eval.reference_answers.compare import compare, reference_letter


def test_reference_letter_reads_the_status_line():
    assert reference_letter("- Status Luca would give: Approved (A).") == "A"
    assert reference_letter("no status here") is None


def test_compare_runs_on_both_reference_packages():
    for package in ("P01", "P02"):
        row = compare(package)
        assert row["reference"] in "ABC" and row["draft"] in "ABC"
        assert row["values"]["verified"] > 0


def test_outcome_keeps_misses_apart_from_false_alarms():
    from eval.reference_answers.compare import outcome
    assert outcome("B", "A") == "miss" and outcome("C", "B") == "miss"
    assert outcome("A", "B") == "false alarm" and outcome("B", "C") == "false alarm"
    assert outcome("A", "A") == "same" and outcome(None, "A") is None


def test_tally_counts_misses_first():
    from eval.reference_answers.compare import tally
    rows = [{"outcome": "miss", "reference": "C", "problems": []},
            {"outcome": "false alarm", "reference": "A", "problems": ["D1", "D2"]}]
    t = tally(rows)
    assert list(t)[0] == "miss" and t["miss"] == 1 and t["false alarm"] == 1
    assert t["problems on forms Luca approved"] == 2
