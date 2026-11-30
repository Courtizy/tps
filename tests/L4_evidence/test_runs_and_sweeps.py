import json
import sys
from pathlib import Path

import pytest

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from helpers import example  # noqa: E402
from tps import web_api  # noqa: E402
from tps.L2_metrics.metrics import wilson_interval  # noqa: E402
from tps.L4_evidence.runs import run_plan, verify_record  # noqa: E402
from tps.L3_levers.sweep import apply_patch, derive_seed, plan_sweep, run_sweep  # noqa: E402


def test_same_seed_same_record_metrics():
    a, b = run_plan(example(), 500, 7), run_plan(example(), 500, 7)
    assert a["metrics_fingerprint"] == b["metrics_fingerprint"]
    assert run_plan(example(), 500, 8)["metrics_fingerprint"] != a["metrics_fingerprint"]


def test_record_survives_json_and_verifies():
    record = json.loads(json.dumps(run_plan(example(), 400, 11)))
    result = verify_record(record)
    assert result["identical"] and not result["problems"]


# [A-1]
@pytest.mark.parametrize("tamper, words", [
    (lambda r: r["metrics"].update(probability_success=0.999), "stored metrics were changed"),
    (lambda r: r["config"]["rates"].update(break_rate=0.1), "config was changed"),
    (lambda r: r.update(seed=r["seed"] + 1), "different metrics"),
])
def test_tampering_is_detected(tamper, words):
    record = run_plan(example(), 300, 5)
    tamper(record)
    result = verify_record(record)
    assert not result["identical"]
    assert any(words in p for p in result["problems"]), result["problems"]


# [M-4]
def test_wilson_interval():
    low, high = wilson_interval(0, 100)
    assert low < 1e-12 and 0 < high < 0.05
    low, high = wilson_interval(92, 100)
    assert low < 0.92 < high


# [M-4]
def test_deterministic_mode_reports_no_range():
    """Evenly spread events with fixes matched exactly make no random draw: 2,000 weeks are
    one week repeated, so a Wilson range would claim precision that isn't there."""
    m = run_plan(example(options={"event_mode": "Spreadsheet", "fix_mode": "Expected"}), 2000, 1)["metrics"]
    assert m["deterministic"] is True and m["ci95_low"] == m["ci95_high"] == m["probability_success"]
    assert m["distributions"]["sorties_flown"]["min"] == m["distributions"]["sorties_flown"]["max"]
    assert all(lo == hi for _, _, lo, hi in m["convergence"])
    random = run_plan(example(), 500, 1)["metrics"]
    assert "deterministic" not in random and random["ci95_low"] < random["ci95_high"]


def test_summary_text_is_plain():
    text = run_plan(example(), 1000, 3)["metrics"]["summary_text"]
    assert text.startswith("Holds") or text.startswith("Fails")


# [A-2]
def test_derived_seeds_are_stable_and_distinct():
    assert derive_seed(42, 0) == derive_seed(42, 0)
    assert len({derive_seed(42, i) for i in range(1000)}) == 1000
    assert derive_seed(42, 0) != derive_seed(43, 0)


def test_apply_patch_merges_deeply():
    patched = apply_patch(example(), {"rules": {"spare_rate": 0.0}, "options": {"allow_2407_adds": True}})
    assert patched["rules"]["spare_rate"] == 0.0 and patched["rules"]["commit_rate"] == 0.55
    assert patched["options"]["allow_2407_adds"] is True


def test_sweep_matches_individual_runs():
    variants = [{"label": "As planned"}, {"label": "No spares", "patch": {"rules": {"spare_rate": 0.0}}}]
    sweep = run_sweep(example(), variants, 300, seed=99)
    jobs = plan_sweep(example(), variants, seed=99)["jobs"]
    for result, job in zip(sweep["results"], jobs):
        alone = run_plan(job["config"], 300, job["seed"], example_weeks=0)
        assert result["record"]["metrics_fingerprint"] == alone["metrics_fingerprint"]


def test_web_api_round_trip():
    config_json = json.dumps(example())
    assert json.loads(web_api.check(config_json)) == {"errors": [], "warnings": []}
    record_json = web_api.run(config_json, 200, 4)
    assert json.loads(web_api.verify(record_json))["identical"]
    assert json.loads(web_api.check("{not json"))["errors"]
    assert json.loads(web_api.run(json.dumps(example(inventory={"pai": 0})), 10, 1))["errors"]


def test_record_verifies_after_a_browser_round_trip():
    """[A-1] JavaScript writes 1.0 as 1; a downloaded record must still verify."""
    import json, re
    from tps.L4_evidence.runs import verify_record
    record = run_plan(example(), 300, 5)
    text = re.sub(r"(?<=[\[:,])(-?\d+)\.0(?=[,\]}])", r"\1", json.dumps(record))
    result = verify_record(json.loads(text))
    assert result["identical"], result["problems"]


def test_success_share_matches_the_full_run():
    """The fast path the export uses gives exactly run_plan's success share."""
    from tps.L4_evidence.runs import success_share
    for seed in (1, 7):
        assert success_share(example(), 400, seed) == run_plan(example(), 400, seed)["metrics"]["probability_success"]


# [A-6]
def test_a_change_leaves_other_weeks_draws_alone():
    from tps.L1_engine.engine import compile_plan, run_compiled_week, week_rng
    from tps.L0_inputs.schemas import load_scenario
    from tps.L3_levers.sweep import apply_patch
    from tps.L4_evidence.runs import simulate
    config = example()
    # Each week of a run is exactly that week's own stream, whatever came before it.
    weeks, _ = simulate(config, 40, 7)
    plan = compile_plan(load_scenario(config))
    assert all(weeks[i] == run_compiled_week(plan, week_rng(7, i)) for i in (0, 17, 39))
    # A small change moves only the weeks it really changes: the share of weeks whose outcome
    # differs stays close to the net change, instead of the ~40% two unrelated runs would give.
    from tps.L2_metrics.metrics import score_week
    changed = apply_patch(config, {"schedule": {"Mon": {"spares": 2}}})

    def outcome(cfg):
        weeks, scenario = simulate(cfg, 2000, 7)
        return [score_week(d, w, scenario.rules.flying_days)["succeeds"] for d, w in weeks]
    base, other = outcome(config), outcome(changed)
    differ = sum(x != y for x, y in zip(base, other)) / 2000
    net = abs(sum(other) - sum(base)) / 2000
    assert differ <= net + 0.05, (differ, net)
    assert week_rng(7, 1).random() != week_rng(8, 1).random() and week_rng(7, 1).random() != week_rng(7, 2).random()
