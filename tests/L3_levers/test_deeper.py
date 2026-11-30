"""Deeper-dive data: sensitivity bars, sweeps, the two-lever grid, and the outcome spread."""
import pytest

from helpers import example
from tps.L3_levers.deeper import default_sweep_values, lab, lab_range, outcome_spread, rate_sensitivity, sweep, two_lever_grid, with_values
from tps.L4_evidence.runs import run_plan, success_share


def test_sensitivity_moves_one_input_a_step_each_way():
    # [K-1] a quarter worse and better for event rates, 15% for fix speed, one aircraft for MC
    config = example()
    out = rate_sensitivity(config, 5, 300)
    rows = {r["input"]: r for r in out["rows"]}
    assert out["base"] == success_share(config, 300, 5)
    br = rows["break_rate"]
    assert br["lo"] == pytest.approx(br["now"] * 0.75) and br["hi"] == pytest.approx(br["now"] * 1.25)
    assert rows["fix_speed"]["lo"] == pytest.approx(0.85) and rows["fix_speed"]["hi"] == pytest.approx(1.15)
    pai = config["inventory"]["pai"]
    assert rows["mc_rate"]["hi"] - rows["mc_rate"]["now"] == pytest.approx(min(1 / pai, 1 - rows["mc_rate"]["now"]))
    assert [r["swing"] for r in out["rows"]] == sorted((r["swing"] for r in out["rows"]), reverse=True)
    assert rows["fix_speed"]["at_hi"] >= rows["fix_speed"]["at_lo"]


def test_sweep_runs_each_value_on_the_same_seed():
    # [K-2] each point is the plan with only that input changed
    config = example()
    values = default_sweep_values(config, points=5)
    assert values[0] == 0 and values[-1] >= 0.12 and len(values) == 5
    out = sweep(config, "ground_abort_rate", values, 9, 200)
    now = config["rates"]["ground_abort_rate"]
    assert out["now"] == now and len(out["y"]) == 5
    same = sweep(config, "ground_abort_rate", [now], 9, 200)["y"][0]
    assert same == success_share(config, 200, 9)


def test_two_lever_grid_centres_on_today():
    # [K-3] break rates around today's, fix speeds 70% to 130%
    config = example()
    out = two_lever_grid(config, 3, 100)
    assert len(out["z"]) == len(out["break"]) and all(len(r) == len(out["fix"]) for r in out["z"])
    i, j = out["break"].index(round(config["rates"]["break_rate"], 4)), out["fix"].index(1.0)
    assert out["z"][i][j] == success_share(config, 100, 3)


def test_outcome_spread_counts_every_week():
    # [K-4] three histograms over the same weeks, matching the run's own summary
    config = example()
    out = outcome_spread(config, 4, 400)
    for key in ("flown", "lost", "ready"):
        assert sum(n for _, n in out[key]) == 400
    m = run_plan(config, 400, 4, example_weeks=0)["metrics"]
    mean_flown = sum(k * n for k, n in out["flown"]) / 400
    assert mean_flown == pytest.approx(m["distributions"]["sorties_flown"]["mean"])


def test_lab_sets_inputs_together_and_sweeps_one():
    # [K-5] several inputs at once on the plan's seed; the moved one across its range, others held
    config = example()
    values = {"break_rate": 0.1, "ground_abort_rate": 0.02, "fix_speed": 1.2}
    out = lab(config, values, 3, 300, curve="break_rate", points=3)
    assert out["success"] == success_share(with_values(config, values), 300, 3)
    assert out["config"]["rates"]["break_rate"] == 0.1 and out["config"]["rates"]["ground_abort_rate"] == 0.02
    assert out["ci95"][0] <= out["success"] <= out["ci95"][1]
    lo, hi = lab_range(config, "break_rate")
    c = out["curve"]
    assert c["x"][0] == lo and c["x"][-1] == hi and len(c["y"]) == 3 and c["iterations"] == 500
    assert c["y"][0] == success_share(with_values(config, {**values, "break_rate": lo}), 500, 3)
    assert lab(config, {}, 3, 300)["success"] == success_share(config, 300, 3)
    assert lab_range(config, "fix_speed") == (0.5, 1.5) and lab_range(config, "mc_rate")[1] == 1.0
