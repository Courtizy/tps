"""Seasonality analysis: what each month needs to clear the bar, and what drives it [R-8]."""
import json
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from helpers import ROOT, example  # noqa: E402
from tps import web_api  # noqa: E402
from tps.L0_inputs.schemas import load_scenario  # noqa: E402
from tps.L0_inputs.seasonality import MONTHS  # noqa: E402
from tps.L3_levers.seasons import _lighter_start, season_analysis  # noqa: E402
from tps.L3_levers.sweep import apply_patch  # noqa: E402

RUNS, SEED = 300, 11


def seasonal():
    base = example()
    base["seasonality"] = {"source": "Synthetic test profile",
                           "months": {"Jan": {"abort_scale": 1.6, "note": "more aborts"},
                                      "Jul": {"break_scale": 1.4, "fix_scale": 0.8},
                                      "Nov": {"holiday": True}}}
    return base


# [R-8]
def test_every_month_reports_against_the_same_base_week():
    a = season_analysis(seasonal(), RUNS, SEED)
    assert [r["month"] for r in a["months"]] == list(MONTHS)
    assert a["synthetic"] and a["plan"] == "As planned"
    for r in a["months"]:
        if not r["changed"]:   # a month with no conditions is the base week, on the same simulated weeks
            assert r["vs_base"] == 0 and r["drivers"] == []
    assert a["tightest"] in MONTHS and a["swing"] >= 0


def test_drivers_name_what_moved_each_month():
    a = season_analysis(seasonal(), RUNS, SEED)
    by = {r["month"]: r for r in a["months"]}
    assert [d["driver"] for d in by["Jan"]["drivers"]] == ["aborts"] and by["Jan"]["drivers"][0]["effect"] < 0
    assert {d["driver"] for d in by["Jul"]["drivers"]} == {"breaks", "fixes"}
    assert all(d["effect"] < 0 for d in by["Jul"]["drivers"])
    assert [d["driver"] for d in by["Nov"]["drivers"]] == ["holiday"] and by["Nov"]["flags"] == ["holiday"]


def test_months_below_the_bar_get_the_cheapest_change_that_clears_it():
    a = season_analysis(seasonal(), RUNS, SEED)
    for r in a["months"]:
        if r["success"] >= a["bar"]:
            assert r["fix"] is None
            continue
        fix = r["fix"]
        assert fix["tested"] > 0
        if fix["cleared"]:
            assert fix["success"] >= a["bar"] and fix["steps"]
        assert (r["month"] in a["unfixed"]) == (not fix["cleared"])
    # escalation order: when a schedule change clears the bar alone, it is chosen over spares or adds
    single = [r["fix"] for r in a["months"] if r["fix"] and r["fix"]["cleared"] and len(r["fix"]["steps"]) == 1]
    for fix in single:
        assert fix["steps"][0]["escalation"] in ("schedule", "maintenance", "adds")


def test_months_are_judged_with_the_recommended_change():
    base = seasonal()
    adds = {"options": {"allow_2407_adds": True}}
    plain = season_analysis(base, RUNS, SEED)
    judged = season_analysis(base, RUNS, SEED, plan_patch=adds, plan_label="Allow 2407 adds")
    assert judged["plan"] == "Allow 2407 adds" and judged["plan_patch"] == adds
    assert judged["base_week"]["success"] >= plain["base_week"]["success"]
    assert sum(r["success"] for r in judged["months"]) >= sum(r["success"] for r in plain["months"])


def test_lighter_start_drops_one_sortie_from_the_day_that_sets_the_recovery_target():
    config = json.loads((ROOT / "configs" / "public" / "two_go_unit.json").read_text())
    [lever] = _lighter_start(config)
    assert lever["escalation"] == "schedule" and lever["patch"] == {"schedule": {"Mon": {"first_go": 4}}}
    lighter = load_scenario(apply_patch(config, lever["patch"]))
    assert lighter.schedule["Mon"].goes[0] == load_scenario(config).schedule["Mon"].goes[0] - 1


def test_web_api_runs_the_analysis_only_with_a_profile():
    assert json.loads(web_api.season(json.dumps(example(seasonality=None)), 100, 1)) is None
    out = json.loads(web_api.season(json.dumps(seasonal()), 100, 1, json.dumps({"patch": {}, "label": "As planned"})))
    assert len(out["months"]) == 12
    assert json.loads(web_api.season(json.dumps(seasonal()), 100, 1, ""))["plan"] == "As planned"


def test_lighter_start_leaves_a_split_fleet_to_its_group_changes():
    config = json.loads((ROOT / "configs" / "public" / "mixed_fleet.json").read_text())
    assert _lighter_start(config) == []
