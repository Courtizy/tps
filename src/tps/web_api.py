"""JSON-in, JSON-out functions the browser worker calls through Pyodide."""
from __future__ import annotations

import json

from tps import _build
from tps.L3_levers.levers import build_levers, sustainable_candidates
from tps.L3_levers.patterns import analyze as analyze_patterns, generate as generate_patterns
from tps.L1_engine.replay import replay as replay_week
from tps.L4_evidence.runs import run_plan, verify_record
from tps.L0_inputs.schemas import ConfigError, load_scenario, plan_warnings, validate_config
from tps.L3_levers.sweep import plan_sweep
from tps.version import __version__


def _optional_int(value) -> int | None:
    """A whole number, or None for missing. In Pyodide, a JavaScript null or undefined
    arrives as a JsNull / JsUndefined object rather than None, so treat those as missing too."""
    if value is None or type(value).__name__ in ("JsNull", "JsUndefined"):
        return None
    return int(value)


def build_info() -> str:
    return json.dumps({"model_version": __version__, "build_commit": _build.COMMIT, "built_at": _build.BUILT_AT})


def check(config_json: str) -> str:
    try:
        config = json.loads(config_json)
    except json.JSONDecodeError as error:
        return json.dumps({"errors": [f"Not valid JSON: {error}"], "warnings": []})
    errors = validate_config(config)
    warnings = [] if errors else plan_warnings(load_scenario(config))
    return json.dumps({"errors": errors, "warnings": warnings})


def run(config_json: str, iterations: int, seed) -> str:
    try:
        record = run_plan(json.loads(config_json), int(iterations), _optional_int(seed))
    except ConfigError as error:
        return json.dumps({"errors": error.errors})
    return json.dumps(record)


def verify(record_json: str) -> str:
    try:
        return json.dumps(verify_record(json.loads(record_json)))
    except (ConfigError, KeyError, TypeError, ValueError) as error:
        return json.dumps({"identical": False, "problems": [f"This file isn't a readable run record: {error}"]})


def sweep_jobs(config_json: str, variants_json: str, seed) -> str:
    return json.dumps(plan_sweep(json.loads(config_json), json.loads(variants_json), _optional_int(seed)))


def levers(config_json: str, metrics_json: str) -> str:
    return json.dumps(build_levers(json.loads(config_json), json.loads(metrics_json)))


def candidates(config_json: str) -> str:
    return json.dumps(sustainable_candidates(json.loads(config_json)))


def patterns_generate(config_json: str, options_json: str) -> str:
    options = json.loads(options_json)
    return json.dumps(generate_patterns(
        json.loads(config_json),
        mode=options.get("mode", "band"),
        custom=options.get("custom"),
        budget=int(options.get("budget", 180)),
        split_styles=tuple(options.get("splits", ["step", "even"])),
        seed=int(options.get("seed", 0)),
    ))


def patterns_analyze(config_json: str, results_json: str, success_target: float) -> str:
    return json.dumps(analyze_patterns(json.loads(config_json), json.loads(results_json), float(success_target)))


def replay(config_json: str, seed: int, week_index: int) -> str:
    try:
        return json.dumps(replay_week(json.loads(config_json), int(seed), int(week_index)))
    except (ConfigError, ValueError) as error:
        return json.dumps({"errors": getattr(error, "errors", [str(error)])})


def tempo(sute_json: str, pai: int, flying_days: int) -> str:
    """Live check for the form: what the deployed figures work out to [M-9]."""
    from tps.L0_inputs.tempo import home_requirements, solve_tempo
    result = solve_tempo(json.loads(sute_json))
    if result["sute"] and pai:
        result["requirements"] = home_requirements(result["sute"], int(pai), int(flying_days))
    return json.dumps(result)


def break_even(config_json: str, name: str, seed: int, iterations: int, bar: float) -> str:
    from tps.L3_levers.sensitivity import break_even as find, describe
    result = find(json.loads(config_json), str(name), int(seed), int(iterations), float(bar))
    result["sentence"] = describe(result)
    return json.dumps(result)


def backtest_prepare(csv_text: str, config_json: str, lookback: int, times=None) -> str:
    from tps.L4_evidence.backtest import prepare
    if times is None or type(times).__name__ in ("JsNull", "JsUndefined"):
        times = "planned"
    try:
        return json.dumps(prepare(str(csv_text), json.loads(config_json), int(lookback), times=str(times)))
    except (ValueError, KeyError) as error:
        return json.dumps({"errors": [str(error)]})


def backtest_summarize(prepared_json: str, metrics_json: str) -> str:
    from tps.L4_evidence.backtest import summarize
    return json.dumps(summarize(json.loads(prepared_json), json.loads(metrics_json)))


def backtest_synthetic(config_json: str, weeks: int, seed: int) -> str:
    from tps.L4_evidence.backtest import synthetic_history
    return json.dumps({"csv": synthetic_history(json.loads(config_json), int(weeks), int(seed))})


def backtest_template(config_json: str) -> str:
    from tps.L4_evidence.backtest import template
    return json.dumps({"csv": template(json.loads(config_json))})


def season(config_json: str, runs: int, seed: int, plan_json: str | None = None) -> str:
    """The seasonality analysis [R-8]; plan_json is {"patch": {...}, "label": "..."} for the change months are judged with."""
    from tps.L0_inputs.seasonality import has_seasonality
    from tps.L3_levers.seasons import season_analysis
    config = json.loads(config_json)
    if not has_seasonality(config):
        return json.dumps(None)
    plan = json.loads(plan_json) if isinstance(plan_json, str) and plan_json else {}   # Pyodide's JsNull is not None
    return json.dumps(season_analysis(config, int(runs), int(seed), plan_patch=plan.get("patch") or None,
                                      plan_label=plan.get("label") or None))


def monthly_profile(csv_text: str) -> str:
    from tps.L4_evidence.backtest import monthly_profile as profile
    try:
        return json.dumps(profile(str(csv_text)))
    except (ValueError, KeyError) as error:
        return json.dumps({"errors": [str(error)]})


def no_effect(base_metrics_json: str, fixes_json: str) -> str:
    """[L-7] Split tested changes into those that moved some week and those that moved none."""
    from tps.L3_levers.levers import split_no_effect
    kept, dropped = split_no_effect(json.loads(fixes_json), json.loads(base_metrics_json))
    return json.dumps({"kept": [f["label"] for f in kept], "dropped": dropped})


def add_refusal(config_json: str, patch_json: str, runs: int, seed: int) -> str:
    """[S-4] What the plan holds if 1 add in 4 is refused (null when it doesn't use adds)."""
    from tps.L3_levers.risk import add_refusal_check
    patch = json.loads(patch_json) if patch_json else None
    return json.dumps(add_refusal_check(json.loads(config_json), patch, int(runs), int(seed)))


def combine(levers_json: str, base_metrics_json: str, changes_json: str) -> str:
    """The two changes that help most on this run, made together [L-6], or null.

    changes: [{"label", "metrics"}] from running each lever on the run's seed."""
    from tps.L3_levers.levers import combined_lever
    p0 = json.loads(base_metrics_json)["probability_success"]
    gains = {c["label"]: 100 * (c["metrics"]["probability_success"] - p0) for c in json.loads(changes_json)}
    return json.dumps(combined_lever(json.loads(levers_json), gains))


def risk(base_metrics_json: str, changes_json: str, spares_available: int | None = None,
         risk_json: str | None = None) -> str:
    """Initial and residual risk for a plan and its tested changes [D-4], with the config's
    mission and the unit's own severities [D-6]."""
    from tps.L3_levers.risk import assess
    block = json.loads(risk_json) if risk_json else {}
    return json.dumps(assess(json.loads(base_metrics_json), json.loads(changes_json), spares_available=spares_available,
                             mission=block.get("mission"), severity=block.get("severity")))


def lab(config_json: str, values_json: str, seed: int, iterations: int, curve: str | None = None) -> str:
    """The sensitivity lab: success with the sliders' values, and the moved input across its range [K-5]."""
    from tps.L3_levers.deeper import lab as run_lab
    return json.dumps(run_lab(json.loads(config_json), json.loads(values_json), int(seed), int(iterations), curve or None))


def deeper(config_json: str, seed: int, iterations: int, spread_weeks: int) -> str:
    """The data behind the Results deeper dives for a live run [K-1] to [K-4]."""
    from tps.L3_levers.deeper import deeper_dive
    return json.dumps(deeper_dive(json.loads(config_json), int(seed), int(iterations), int(spread_weeks)))
