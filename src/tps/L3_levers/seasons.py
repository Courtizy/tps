"""Seasonality analysis: what each month needs, and what drives it [R-8].

The season view [R-7] answers "how likely is the plan to hold in each month". This module turns that into
the answers a planner can act on:

  fix       for each month below the bar, the cheapest change that clears it, from the same changes
            Results tests plus a lighter start to the week, in escalation order (schedule, then
            maintenance, then 2407 adds).
  drivers   for each month, how far each of its conditions (aborts, breaks, MC, fix speed, holiday,
            surge) moves it from the base week, found by switching that condition off and rerunning
            on the same simulated weeks. The effects are one at a time and need not add up.

Every run uses the same seed, so month-to-month and with-and-without differences come from the
conditions, not from different random weeks. `plan_patch` applies a change (for example the
recommended change from Results) to the plan before each month's conditions are laid on top.
"""
from __future__ import annotations

import copy
from typing import Any

from tps.L0_inputs.rules import aircraft_required
from tps.L0_inputs.schemas import load_scenario
from tps.L0_inputs.seasonality import MONTHS, month_config
from tps.L3_levers.levers import GO_NAMES, build_levers
from tps.L3_levers.sweep import apply_patch

BAR = 0.85

# Each driver and the month keys that make it up.
DRIVERS = {
    "aborts": ("ground_abort_rate", "abort_scale"),
    "breaks": ("break_rate", "break_scale"),
    "mc": ("mc_rate", "mc_scale"),
    "fixes": ("fix_windows", "fix_scale"),
    "holiday": ("holiday",),
    "surge": ("surge",),
}
DRIVER_LABEL = {"aborts": "Ground aborts", "breaks": "Breaks", "mc": "Mission capable rate", "fixes": "Fix speed",
                "holiday": "Holiday week", "surge": "Surge"}


def _run(config: dict[str, Any], runs: int, seed: int) -> dict[str, Any]:
    from tps.L4_evidence.runs import run_plan
    return run_plan(config, runs, seed, example_weeks=0)["metrics"]


def _brief(m: dict[str, Any]) -> dict[str, Any]:
    reported = m.get("reported") or {}
    return {"success": m["probability_success"], "ci95": [m["ci95_low"], m["ci95_high"]],
            "flown": ((m.get("distributions") or {}).get("sorties_flown") or {}).get("mean"),
            "main_cause": (m.get("causes") or {}).get("main_cause"),
            "adds": reported.get("mean_2407_adds_per_week")}


def _entry(base: dict[str, Any], month: str) -> dict[str, Any]:
    return ((base.get("seasonality") or {}).get("months") or {}).get(month, {})


SCREEN_RUNS = 250   # weeks each candidate change is screened at before the pick is rerun in full
MIN_GAIN = 0.01   # a stacked change must add at least a point
ESCALATION = {"schedule": 0, "maintenance": 1, "adds": 2}


def _lighter_start(config: dict[str, Any]) -> list[dict[str, Any]]:
    """One fewer sortie on the go 1 of the day that sets next Monday's recovery target [R-8].

    The target is the most aircraft any flying day needs. When breaks rise and fixes slow, the week
    can fly but the fleet can't be ready for that day again by next Monday; lightening the day
    that sets the target is the scheduling answer the standard changes don't test.
    """
    if "variant_groups" in config:   # each group sets its own target; the group levers cover a split fleet
        return []
    scenario = load_scenario(config)
    rules = scenario.rules
    flying = [d for d in rules.flying_days if scenario.schedule[d].first_go]
    if not flying:
        return []
    need = {d: aircraft_required(scenario.schedule[d], rules) for d in flying}
    day = max(flying, key=lambda d: need[d])
    goes = list(scenario.schedule[day].goes)
    if goes[0] <= 1 or goes[0] - 1 < goes[1]:
        return []
    return [{"label": f"Lighter {day}: one fewer sortie on go 1", "group": "scheduling", "escalation": "schedule",
             "kind": "lever", "patch": {"schedule": {day: {GO_NAMES[0]: goes[0] - 1}}},
             "cost": f"1 fewer sortie planned; {day} needs {need[day] - 1} aircraft, so next Monday's recovery target drops by 1"}]


def _candidates(config: dict[str, Any], metrics: dict[str, Any]) -> list[dict[str, Any]]:
    levers = [lv for lv in build_levers(config, metrics) if lv.get("kind") == "lever"]
    return levers + _lighter_start(config)


def _cheapest(config: dict[str, Any], metrics: dict[str, Any], runs: int, seed: int, bar: float,
              max_steps: int = 3) -> dict[str, Any]:
    """The change that clears the bar this month, cheapest first in escalation order [R-8].

    Every change Results tests, plus a lighter start to the week, is screened on the month's
    conditions. If one clears the bar alone, the pick is the earliest escalation step that does
    (schedule, then maintenance, then 2407 adds), then the highest chance. If none does, changes are
    stacked greedily, the one that helps most each time, up to max_steps. The pick is rerun at the
    full run count; when nothing clears, the best stack tried is returned with cleared False.
    """
    screen = min(runs, SCREEN_RUNS)
    tried = 0

    def screen_all(cfg: dict[str, Any], m: dict[str, Any]) -> list[tuple[dict[str, Any], float]]:
        nonlocal tried
        out = []
        for lv in _candidates(cfg, m):
            out.append((lv, _run(apply_patch(cfg, lv["patch"]), screen, seed)["probability_success"]))
        tried += len(out)
        return out

    first = screen_all(config, metrics)
    if not first:
        return {"steps": [], "cleared": False, "tested": 0}
    clears = [t for t in first if t[1] >= bar]
    if clears:
        steps = [min(clears, key=lambda t: (ESCALATION.get(t[0].get("escalation"), 3), -t[1]))[0]]
    else:
        steps, cfg, results, now = [], config, first, metrics["probability_success"]
        while True:
            lv, p = max(results, key=lambda t: t[1])
            if p - now < MIN_GAIN:   # nothing left helps by a practical amount
                break
            steps.append(lv)
            now = p
            cfg = apply_patch(cfg, lv["patch"])
            if p >= bar or len(steps) >= max_steps:
                break
            results = screen_all(cfg, _run(cfg, screen, seed))
            if not results:
                break
    if not steps:
        return {"steps": [], "label": "", "success": metrics["probability_success"], "cleared": False, "tested": tried}
    final = config
    for lv in steps:
        final = apply_patch(final, lv["patch"])
    m = _brief(_run(final, runs, seed))
    return {"steps": [{"label": lv["label"], "escalation": lv.get("escalation"), "cost": lv.get("cost", ""),
                       "patch": lv["patch"]} for lv in steps],
            "label": " + ".join(lv["label"] for lv in steps), "success": m["success"], "ci95": m["ci95"],
            "adds": m["adds"], "cleared": m["success"] >= bar, "tested": tried}


def _planned(config: dict[str, Any]) -> int:
    scenario = load_scenario(config)
    return sum(scenario.schedule[d].daily_sorties for d in scenario.rules.flying_days)


def season_analysis(base: dict[str, Any], runs: int = 1000, seed: int = 20261004, bar: float = BAR,
                    plan_patch: dict[str, Any] | None = None, plan_label: str | None = None) -> dict[str, Any]:
    """Each month's chance, the cheapest change that clears the bar, and what drives it [R-8].

    plan_patch: the change the months are judged with (Results passes its recommended change), so the
    view shows what the seasons add on top of fixing the base week rather than restating its gap.
    """
    plan = apply_patch(base, plan_patch) if plan_patch else copy.deepcopy(base)
    flat = copy.deepcopy(plan)
    flat.pop("seasonality", None)
    base_week = _brief(_run(flat, runs, seed))
    base_week["planned"] = _planned(flat)
    months = []
    for month in MONTHS:
        entry = _entry(plan, month)
        cfg = month_config(plan, month)
        metrics = _run(cfg, runs, seed)
        here = _brief(metrics)
        row: dict[str, Any] = {"month": month, **here, "planned": _planned(cfg),
                               "required": cfg.get("required_sorties"),
                               "flags": [f for f in ("holiday", "surge") if entry.get(f)],
                               "note": entry.get("note", ""), "changed": bool({k for k in entry if k != "note"})}
        row["vs_base"] = here["success"] - base_week["success"]
        # The cheapest change that clears the bar this month
        row["fix"] = _cheapest(cfg, metrics, runs, seed, bar) if here["success"] < bar else None
        # What drives the month: switch each of its conditions off, one at a time
        drivers = []
        for name, keys in DRIVERS.items():
            if not any(k in entry for k in keys):
                continue
            stripped = copy.deepcopy(plan)
            stripped["seasonality"]["months"][month] = {k: v for k, v in entry.items() if k not in keys}
            without = _run(month_config(stripped, month), runs, seed)["probability_success"]
            drivers.append({"driver": name, "label": DRIVER_LABEL[name], "effect": here["success"] - without})
        row["drivers"] = sorted(drivers, key=lambda d: d["effect"])
        months.append(row)
    ordered = sorted(months, key=lambda r: r["success"])
    return {
        "bar": bar, "runs": runs, "seed": seed,
        "plan": plan_label or "As planned", "plan_patch": plan_patch or {},
        "source": (base.get("seasonality") or {}).get("source", ""),
        "synthetic": "synthetic" in ((base.get("seasonality") or {}).get("source", "").lower()),
        "base_week": base_week, "months": months,
        "tightest": ordered[0]["month"], "loosest": ordered[-1]["month"],
        "swing": ordered[-1]["success"] - ordered[0]["success"],
        "below_bar": [r["month"] for r in months if r["success"] < bar],
        "unfixed": [r["month"] for r in months if r["fix"] and not r["fix"]["cleared"]],
    }
