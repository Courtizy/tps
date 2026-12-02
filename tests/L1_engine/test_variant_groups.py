"""Variant groups: a mixed fleet whose variants can't fly each other's lines [V-1] to [V-7]."""
import copy
import json
import random
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from helpers import ROOT  # noqa: E402
from tps.L0_inputs.schemas import load_scenario, plan_warnings, validate_config  # noqa: E402
from tps.L0_inputs.seasonality import month_config  # noqa: E402
from tps.L1_engine import engine, reference  # noqa: E402
from tps.L1_engine.engine import compile_plan, run_compiled_week, week_rng  # noqa: E402
from tps.L1_engine.replay import replay  # noqa: E402
from tps.L2_metrics.metrics import score_week  # noqa: E402
from tps.L3_levers.levers import build_levers  # noqa: E402
from tps.L3_levers.sweep import apply_patch  # noqa: E402
from tps.L4_evidence.runs import run_plan  # noqa: E402

MIXED = json.loads((ROOT / "configs" / "public" / "mixed_fleet.json").read_text())
DAYS = ("Mon", "Tue", "Wed", "Thu", "Fri")


def mixed(**groups):
    config = copy.deepcopy(MIXED)
    config.pop("seasonality", None)
    if groups:
        config["variant_groups"] = groups
        config["inventory"]["pai"] = sum(g["pai"] for g in groups.values())
    return config


def week(first, second=0):
    return {d: {"first_go": first, "second_go": second} for d in DAYS}


# [V-1]
def test_spares_and_adds_stay_inside_their_group():
    # Group B's one aircraft always aborts; Group A has idle aircraft all week. Pooled, A's
    # idle aircraft would cover every B line as 2407 adds. Split, none can.
    config = mixed(A={"pai": 8, "schedule": week(1)}, B={"pai": 2, "schedule": week(1), "rates": {"ground_abort_rate": 1.0, "mc_rate": 0.5}})
    config["options"]["allow_2407_adds"] = True
    config["rates"].update(ground_abort_rate=0.0, break_rate=0.0)
    sc = load_scenario(config)
    days, wk = run_compiled_week(compile_plan(sc), week_rng(1, 0))
    b = [d["groups"][1] for d in days if d["day"] in DAYS]
    assert all(d["lost_sorties"] == 1 and d["adds_2407"] == 0 for d in b)
    assert all(d["groups"][0]["lost_sorties"] == 0 for d in days)
    assert sum(d["lost_sorties"] for d in days) == 5
    assert not score_week(days, wk, DAYS)["succeeds"]
    # The same plan pooled loses almost nothing: idle aircraft cover the aborts as adds.
    pooled = copy.deepcopy(config)
    pooled.pop("variant_groups")
    pooled["schedule"] = week(2)
    pooled["rates"]["ground_abort_rate"] = 0.5
    m = run_plan(pooled, 200, 1)["metrics"]
    assert m["causes"]["mean_lost_per_week"] < 0.1
    # Commit is the unit's, checked on the unit's day.
    assert days[0]["commit_limit"] == int(10 * config["rules"]["commit_rate"])


# [V-1]
def test_grouped_fast_engine_matches_the_reference():
    r = random.Random(7)
    for trial in range(25):
        config = mixed(**{
            f"G{k}": {"pai": r.randint(1, 6),
                      "schedule": {d: {"first_go": (f := r.randint(0, 3)), "second_go": r.randint(0, f), "spares": r.choice([None, 0, 1])} for d in DAYS},
                      **({"rates": {"mc_rate": r.uniform(0.4, 1), "break_rate": r.random() * 0.5}} if r.random() < 0.5 else {})}
            for k in range(r.randint(1, 4))})
        config["options"]["allow_2407_adds"] = r.random() < 0.5
        config["options"]["event_mode"] = r.choice(["Spreadsheet", "Fixed Count Random Placement", "Fully Random"])
        config["rules"].pop("max_daily_sorties"); config["rules"].pop("max_second_go"); config["rules"].pop("max_day_to_day_delta")
        sc = load_scenario(config)
        plan = engine.compile_plan(sc)
        for w in range(5):
            assert engine.run_compiled_week(plan, week_rng(trial, w)) == reference.run_week(sc, week_rng(trial, w)), trial
    run = run_plan(MIXED, 300, 4)
    for key in ("typical", "worst"):
        assert replay(MIXED, 4, run["replay_weeks"][key])["matches_run"]


# [V-1]
def test_a_group_change_leaves_other_groups_luck_alone():
    base = mixed()
    changed = apply_patch(base, {"variant_groups": {"Variant B": {"schedule": {"Mon": {"spares": 1}}}}})
    a, b = compile_plan(load_scenario(base)), compile_plan(load_scenario(changed))
    for w in range(20):
        da, _ = run_compiled_week(a, week_rng(3, w))
        db, _ = run_compiled_week(b, week_rng(3, w))
        assert [d["groups"][0] for d in da] == [d["groups"][0] for d in db]   # Variant A unchanged
        assert [d["groups"][2] for d in da] == [d["groups"][2] for d in db]   # Variant C unchanged


def test_variant_groups_validate():
    assert validate_config(MIXED) == []
    bad = mixed()
    bad["inventory"]["pai"] = 13
    assert any("must equal the variant groups" in e for e in validate_config(bad))
    bad = mixed()
    bad["schedule"] = week(1)
    assert any("remove the top-level schedule" in e for e in validate_config(bad))
    bad = mixed(A={"pai": 0, "schedule": week(1), "color": "red", "rates": {"mc_rate": 2}})
    errors = validate_config(bad)
    assert any("pai must be" in e for e in errors) and any("Unknown field" in e for e in errors) and any("mc_rate" in e for e in errors)
    tight = mixed(A={"pai": 7, "schedule": week(2)}, B={"pai": 2, "schedule": week(2)})
    assert any(w.startswith("B, Mon") for w in plan_warnings(load_scenario(tight)))


# [V-2]
def test_group_rates_default_to_the_units():
    config = mixed(A={"pai": 4, "schedule": week(1)}, B={"pai": 4, "schedule": week(1), "rates": {"break_rate": 0.5, "fix_windows": [{"hours": 4, "rate": 0.9}]}})
    sc = load_scenario(config)
    a, b = (g.scenario.rates for g in sc.groups)
    assert a == sc.rates
    assert b.break_rate == 0.5 and b.mc_rate == sc.rates.mc_rate and b.fix_windows == ((4.0, 0.9),)
    config["seasonality"] = {"source": "Synthetic", "months": {"Jul": {"break_scale": 1.2}}}
    hot = load_scenario(month_config(config, "Jul"))
    assert abs(hot.groups[1].scenario.rates.break_rate - 0.6) < 1e-9
    assert abs(hot.groups[0].scenario.rates.break_rate - sc.rates.break_rate * 1.2) < 1e-9


# [V-3]
def test_each_group_meets_its_own_requirement_and_recovery():
    config = mixed(A={"pai": 6, "schedule": week(2), "required_sorties": 10},
                   B={"pai": 3, "schedule": week(1), "required_sorties": 6})
    config.pop("required_sorties")
    sc = load_scenario(config)
    assert sc.required_sorties == 16
    assert any("B: required sorties (6) exceed planned sorties (5)" in w for w in plan_warnings(sc))
    config["rates"].update(break_rate=0.0, ground_abort_rate=0.0, mc_rate=1.0)
    m = run_plan(config, 50, 1)["metrics"]
    # Every line flies, but B can never meet its own 6: the unit total (15 of 16) misses too.
    assert m["probability_success"] == 0 and m["failures"]["failure_mode_counts"]["Sortie Shortfall"] == 50
    config["variant_groups"]["B"]["required_sorties"] = 5
    config["required_sorties"] = 15
    assert run_plan(config, 50, 1)["metrics"]["probability_success"] == 1
    # Recovery is per group: B must have its own aircraft back for its own Monday.
    days, wk = run_compiled_week(compile_plan(load_scenario(config)), week_rng(1, 0))
    days[-1]["groups"][1]["available_eod"] = 0
    days[-1]["available_eod"] = 99
    s = score_week(days, wk, DAYS)
    assert not s["recovery"] and s["group_ok"] == [True, False]


# [V-4]
def test_unit_spare_cap_trims_the_group_asking_most():
    config = mixed(A={"pai": 8, "schedule": week(4), "spares_available": 3}, B={"pai": 4, "schedule": week(1)})
    config["rules"]["spare_rate"] = 0.5
    config["rules"]["commit_rate"] = 1.0
    sc = load_scenario(config)
    a, b = (g.scenario for g in sc.groups)
    from tps.L0_inputs.rules import day_spares
    assert day_spares(a.schedule["Mon"], a.rules) == 2 and day_spares(b.schedule["Mon"], b.rules) == 1
    config["rules"]["spares_available"] = 2
    a, b = (g.scenario for g in load_scenario(config).groups)
    assert day_spares(a.schedule["Mon"], a.rules) == 1 and day_spares(b.schedule["Mon"], b.rules) == 1
    unit = load_scenario(config)
    assert unit.schedule["Mon"].spares == 2 and unit.schedule["Mon"].first_go == 5


# [V-5]
def test_ready_aircraft_are_shared_by_largest_remainder():
    sc = load_scenario(MIXED)
    assert [g.scenario.inventory.ready_at_start(g.scenario.rates.mc_rate) for g in sc.groups] == [5, 2, 2]
    days, _ = run_compiled_week(compile_plan(sc), week_rng(1, 0))
    assert days[0]["total_mc_aircraft"] == 9 == int(12 * 0.75)


# [V-6]
def test_results_name_the_bottleneck_group():
    m = run_plan(MIXED, 1000, 2)["metrics"]
    vg = m["variant_groups"]
    assert [g["name"] for g in vg["groups"]] == ["Variant A", "Variant B", "Variant C"]
    worst = max(vg["groups"], key=lambda g: g["share_of_failed_weeks"])
    assert vg["bottleneck"] == worst["name"] and worst["name"] in m["summary_text"]
    assert all(g["probability_success"] >= m["probability_success"] for g in vg["groups"])
    pooled = copy.deepcopy(MIXED)
    pooled.pop("variant_groups")
    pooled["schedule"] = {d: dict(zip(("first_go", "second_go"), load_scenario(MIXED).schedule[d].goes[:2])) for d in DAYS}
    assert run_plan(pooled, 1000, 2)["metrics"]["probability_success"] > m["probability_success"]   # pooling overstates
    r = replay(MIXED, 2, run_plan(MIXED, 200, 2)["replay_weeks"]["typical_failure"])
    assert r["why"][0].startswith("The week failed in Variant")
    assert all(line["text"].startswith("Variant") for day in r["story"] for line in day["lines"])


# [V-7]
def test_group_changes_patch_only_their_group():
    record = run_plan(MIXED, 500, 1)
    levers = build_levers(MIXED, record["metrics"])
    grouped = [lv for lv in levers if lv.get("variant_group")]
    assert grouped and all(set(lv["patch"]) == {"variant_groups"} and list(lv["patch"]["variant_groups"]) == [lv["variant_group"]]
                           and lv["label"].startswith(lv["variant_group"] + ": ") for lv in grouped)
    assert len({lv["variant_group"] for lv in grouped}) <= 2
    assert {"Allow 2407 adds", "Weekend recovery, 8 h"} <= {lv["label"] for lv in levers}
    assert not any("schedule" in lv["patch"] for lv in levers)
    for lv in levers:
        assert validate_config(apply_patch(MIXED, lv["patch"])) == [], lv["label"]
