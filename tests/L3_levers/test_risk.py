"""Risk assessment: hazards, probability bands, the matrix, initial vs residual, exposure."""
import pytest

from helpers import example
from tps.L3_levers.levers import build_levers, combined_lever
from tps.L0_inputs.schemas import validate_config
from tps.L3_levers.risk import (DEFAULT_SEVERITY, MATRIX, MISSIONS, assess, exposure, hazards,
                                probability_category, risk_level)
from tps.L4_evidence.runs import run_plan


def metrics(p, lost=0.0, under=0.0, monday=0.0, short=0.0, required=24, target=6):
    return {"probability_success": p, "plan": {"required_sorties": required, "planned_sorties": 26},
            "recovery": {"target": target, "share_short": monday},
            "components": {"every_day_flown": 1 - lost, "meets_required_sorties": 1 - under,
                           "aircraft_ready_every_day": 1 - short, "plan_within_commit": 1.0, "backlog_within_limit": 1.0}}


def test_hazards_read_the_run_as_shares_of_weeks():
    # [D-1] every hazard is a share of the run's simulated weeks
    record = run_plan(example(), 400, 7, example_weeks=0)
    m = record["metrics"]
    rows = {h["id"]: h for h in hazards(m)}
    assert rows["sortie_lost"]["share"] == pytest.approx(1 - m["components"]["every_day_flown"])
    assert rows["under_required"]["share"] == pytest.approx(1 - m["components"]["meets_required_sorties"])
    assert rows["short_next_monday"]["share"] == pytest.approx(m["recovery"]["share_short"])
    assert all(0 <= h["share"] <= 1 for h in rows.values())
    assert str(m["plan"]["required_sorties"]) in rows["under_required"]["label"]


def test_probability_bands_follow_dafpam_percentages():
    # [D-2] above 10% A, above 1% B, above 0.1% C, above 0.0001% D, else E
    assert [probability_category(x) for x in (0.5, 0.11, 0.10, 0.05, 0.01, 0.005, 0.001, 0.0005, 0.0)] == \
        ["A", "A", "B", "B", "C", "C", "D", "D", "E"]


def test_matrix_is_the_standard_grid():
    # [D-3] severity rows I-IV, probability columns A-E
    assert risk_level("I", "A") == "EH" and risk_level("IV", "E") == "L"
    assert risk_level("III", "A") == "H" and risk_level("III", "B") == "M" and risk_level("II", "C") == "H"
    order = ["L", "M", "H", "EH"]
    for row in MATRIX.values():   # risk never rises as probability falls
        assert all(order.index(a) >= order.index(b) for a, b in zip(row, row[1:]))
    for col in range(5):          # nor as severity falls
        levels = [order.index(MATRIX[r][col]) for r in ("I", "II", "III", "IV")]
        assert levels == sorted(levels, reverse=True)


def test_residual_risk_uses_the_best_helping_change():
    # [D-4] the change with the largest gain among those that clearly help sets the residual risk
    base = metrics(0.80, lost=0.12, under=0.002, monday=0.097, short=0.012)
    changes = [
        {"label": "Spare", "metrics": metrics(0.846, lost=0.046, under=0.0013, monday=0.098, short=0.058), "group": "helps"},
        {"label": "Adds", "metrics": metrics(0.898, lost=0.006, under=0.0006, monday=0.099, short=0.013), "group": "helps"},
        {"label": "Weekend", "metrics": metrics(0.80, lost=0.12, under=0.002, monday=0.097, short=0.012), "group": "little"},
    ]
    out = assess(base, changes, mission="readiness")
    assert out["recommended"] == "Adds"
    assert out["initial_overall"] == "H" and out["residual_overall"] == "M"
    row = {h["id"]: h for h in out["hazards"]}
    assert row["sortie_lost"]["initial"]["level"] == "H" and row["sortie_lost"]["residual"]["level"] == "M"
    assert row["under_required"]["initial"]["category"] == "C" and row["under_required"]["residual"]["category"] == "D"
    by = {c["label"]: c for c in out["changes"]}
    assert by["Spare"]["overall"] == "H" and not by["Weekend"]["helps"]
    # without paired verdicts, a gain of at least one point counts as helping
    plain = assess(base, [{k: v for k, v in c.items() if k != "group"} for c in changes])
    assert plain["recommended"] == "Adds"
    assert assess(base, changes[2:])["recommended"] is None


def with_adds(m, share):
    return {**m, "reported": {"share_weeks_with_2407_adds": share}}


def test_recommendation_follows_the_escalation_order():
    # [D-4] the schedule first, then spares and maintenance, and 2407 adds last
    base = metrics(0.26, lost=0.74, under=0.14)
    spare = {"label": "One more spare every day", "escalation": "maintenance", "group": "helps",
             "metrics": metrics(0.80, lost=0.18)}
    adds = {"label": "Allow 2407 adds", "escalation": "adds", "group": "helps",
            "metrics": with_adds(metrics(0.97, lost=0.006), 0.74)}
    both = {"label": "Allow 2407 adds + One more spare every day", "escalation": "adds", "group": "helps",
            "metrics": with_adds(metrics(0.90, lost=0.01), 0.12)}
    # spares fall short of the bar, so adds are needed; the pair leans on adds least
    out = assess(base, [spare, adds, both])
    assert out["recommended"] == both["label"]
    assert "leans on adds least" in out["recommended_reason"]
    # a spare that clears the bar beats adds with a larger gain
    enough = {**spare, "metrics": metrics(0.88, lost=0.1)}
    out = assess(base, [enough, adds, both])
    assert out["recommended"] == spare["label"] and "without 2407 adds" in out["recommended_reason"]
    # a schedule change that clears the bar comes before spares
    move = {"label": "Move one sortie", "escalation": "schedule", "group": "helps", "metrics": metrics(0.86, lost=0.1)}
    assert assess(base, [enough, adds, move])["recommended"] == "Move one sortie"
    # nothing clears the bar: the largest gain before adds
    out = assess(base, [spare, {**adds, "metrics": with_adds(metrics(0.84), 0.7)}])
    assert out["recommended"] == spare["label"] and "before 2407 adds" in out["recommended_reason"]
    # when the unit can't generate spares, the reason says so
    capped = assess(base, [adds], spares_available=0)
    assert capped["recommended"] == adds["label"] and "can't generate spares" in capped["recommended_reason"]
    # callers that don't name the step: a label with 2407 counts as adds
    plain = assess(base, [{k: v for k, v in c.items() if k != "escalation"} for c in (spare, adds, both)])
    assert plain["recommended"] == both["label"]


def test_next_monday_label_names_both_targets_when_the_change_raises_it():
    # [D-1] the residual share is against the change's own target
    base = metrics(0.26, lost=0.74, monday=0.025, target=5)
    spare = {"label": "One more spare every day", "escalation": "maintenance", "group": "helps",
             "metrics": metrics(0.90, lost=0.01, monday=0.099, target=6)}
    row = {h["id"]: h for h in assess(base, [spare])["hazards"]}["short_next_monday"]
    assert row["label"] == "Too few aircraft ready next Monday (5 as written, 6 with the change)"
    same = {h["id"]: h for h in assess(base, [{**spare, "metrics": metrics(0.9, monday=0.03, target=5)}])["hazards"]}
    assert same["short_next_monday"]["label"] == "Fewer than 5 aircraft ready next Monday"


def test_combined_change_takes_its_higher_step():
    # [D-4] a pair with 2407 adds is an adds change
    levers = [{"label": "Spare", "kind": "lever", "escalation": "maintenance", "patch": {"a": 1}},
              {"label": "Adds", "kind": "lever", "escalation": "adds", "patch": {"b": 1}}]
    combo = combined_lever(levers, {"Spare": 50.0, "Adds": 70.0})
    assert combo["escalation"] == "adds"


def test_unit_severity_overrides_the_suggestion():
    # [D-3] severity is the unit's call
    base = metrics(0.9, monday=0.05)
    row = {h["id"]: h for h in assess(base, [], severity={"short_next_monday": "I"})["hazards"]}
    assert row["short_next_monday"]["severity"] == "I" and row["short_next_monday"]["initial"]["level"] == "EH"


def test_severity_follows_the_mission():
    # [D-6] a routine training week is the default; a missed week is Moderate, not Critical
    base = metrics(0.26, lost=0.74, under=0.26, monday=0.05)
    out = assess(base, [])
    row = {h["id"]: h for h in out["hazards"]}
    assert out["mission"] == "training" and out["severity_basis"]
    assert row["sortie_lost"]["severity"] == "IV" and row["under_required"]["severity"] == "III"
    # a routine week that misses often is High at most, never Extremely high
    assert out["initial_overall"] == "H"
    assert all(h["severity_set_by"] == "mission" for h in out["hazards"])
    # the same week as a tasked mission: missing it fails the tasking
    tasked = assess(base, [], mission="tasked")
    assert {h["id"]: h for h in tasked["hazards"]}["under_required"]["severity"] == "I"
    assert tasked["initial_overall"] == "EH"
    # severity never rises as the mission gets less demanding
    order = ["IV", "III", "II", "I"]
    for k in DEFAULT_SEVERITY:
        ranks = [order.index(MISSIONS[m]["severity"][k]) for m in ("training", "readiness", "tasked")]
        assert ranks == sorted(ranks)
    # the unit's own severity wins over the mission's, and is marked as the unit's
    own = {h["id"]: h for h in assess(base, [], mission="tasked", severity={"under_required": "IV"})["hazards"]}
    assert own["under_required"]["severity"] == "IV" and own["under_required"]["severity_set_by"] == "unit"
    assert own["sortie_lost"]["severity"] == "II"


def test_severity_does_not_change_the_recommendation():
    # [D-6] risk is information: the recommendation is the same under any mission
    base = metrics(0.26, lost=0.74, under=0.14)
    changes = [{"label": "One more spare every day", "escalation": "maintenance", "group": "helps", "metrics": metrics(0.88, lost=0.1)},
               {"label": "Allow 2407 adds", "escalation": "adds", "group": "helps", "metrics": with_adds(metrics(0.97, lost=0.006), 0.74)}]
    picks = {assess(base, changes, mission=m)["recommended"] for m in MISSIONS}
    assert picks == {"One more spare every day"}


def test_config_risk_block_is_checked():
    # [D-6] the config's risk block: a known mission, and I to IV for known hazards
    config = example()
    assert validate_config({**config, "risk": {"mission": "tasked", "severity": {"backlog": "IV"}}}) == []
    errors = validate_config({**config, "risk": {"mission": "war", "severity": {"backlog": "V", "weather": "I"}}})
    assert any("risk.mission" in e for e in errors)
    assert any("risk.severity.backlog" in e for e in errors) and any("weather" in e for e in errors)
    assert validate_config({**config, "risk": {"owner": "x"}})


def test_exposure_over_a_year():
    # [D-5] at least once in 52 independent weeks
    assert exposure(0.0) == 0.0
    assert exposure(0.002) == pytest.approx(1 - 0.998 ** 52)
    assert exposure(1.0) == 1.0


def test_two_best_changes_combine():
    # [L-6] the two changes that help most, together; weekend tiers count as one family
    levers = [
        {"label": "As planned", "kind": "baseline", "patch": {}},
        {"label": "Allow 2407 adds", "kind": "lever", "patch": {"options": {"allow_2407_adds": True}}, "cost": "a"},
        {"label": "One more spare every day", "kind": "lever", "patch": {"schedule": {"Mon": {"spares": 2}}}, "cost": "b"},
        {"label": "Weekend recovery, 8 h", "kind": "lever", "patch": {"options": {"weekend_coverage_hours": {"Sat": 8, "Sun": 8}}}},
        {"label": "Weekend recovery, 24 h", "kind": "lever", "patch": {"options": {"weekend_coverage_hours": {"Sat": 24, "Sun": 24}}}},
    ]
    combo = combined_lever(levers, {"Allow 2407 adds": 9.6, "One more spare every day": 4.3,
                                    "Weekend recovery, 8 h": 3.0, "Weekend recovery, 24 h": 3.5})
    assert combo["parts"] == ["Allow 2407 adds", "One more spare every day"]
    assert combo["patch"] == {"options": {"allow_2407_adds": True}, "schedule": {"Mon": {"spares": 2}}}
    weekend = combined_lever(levers, {"Weekend recovery, 8 h": 3.0, "Weekend recovery, 24 h": 3.5, "Allow 2407 adds": 2.0})
    assert weekend["parts"] == ["Weekend recovery, 24 h", "Allow 2407 adds"]
    assert combined_lever(levers, {"Allow 2407 adds": 9.6, "One more spare every day": 0.4}) is None


def test_combined_lever_runs_on_a_real_plan():
    # [L-6] the merged patch is a valid config
    config = example()
    record = run_plan(config, 200, 3, example_weeks=0)
    levers = build_levers(config, record["metrics"])
    gains = {lv["label"]: 2.0 + i for i, lv in enumerate(levers) if lv["kind"] == "lever"}
    combo = combined_lever(levers, gains)
    assert combo is not None
    from tps.L3_levers.sweep import apply_patch
    run_plan(apply_patch(config, combo["patch"]), 50, 3, example_weeks=0)


def test_changes_that_move_no_week_are_set_aside():
    # [L-7] weekend hours past what any fix can use change no week on the same seed
    from tps.L3_levers.levers import no_effect, split_no_effect
    from tps.L3_levers.sweep import apply_patch
    import json
    from pathlib import Path
    config = json.loads((Path(__file__).resolve().parents[2] / "configs" / "public" / "two_go_unit.json").read_text())
    config.pop("seasonality", None)
    record = run_plan(config, 300, 5, example_weeks=0)
    more = run_plan(apply_patch(config, {"options": {"weekend_coverage_hours": {"Sat": 24, "Sun": 24}}}), 300, 5, example_weeks=0)
    assert no_effect(record["metrics"], more["metrics"])
    spare = run_plan(apply_patch(config, {"rules": {"spare_rate": 0.2}}), 300, 5, example_weeks=0)
    assert not no_effect(record["metrics"], spare["metrics"])
    fixes = [{"label": "As planned", "kind": "baseline", "record": record},
             {"label": "Weekend recovery, 24 h", "kind": "lever", "cost": "x", "record": more},
             {"label": "More spares", "kind": "lever", "record": spare}]
    kept, dropped = split_no_effect(fixes, record["metrics"])
    assert [f["label"] for f in kept] == ["As planned", "More spares"]
    assert dropped[0]["label"] == "Weekend recovery, 24 h" and "down for the week" in dropped[0]["reason"]
