"""Preset scenarios for the public Results page [R-6].

Each public unit config is run under three scenarios and two recovery models:

  baseline        the week as configured
  surge           one more sortie on every go each day, where commit and the go limits allow
  short_staffed   no weekend repair hours, and every fix window's rate cut by 15%

  spares          losses are covered by scheduled spares only (no 2407 adds)
  flex            fleet flex: idle MC aircraft can also cover losses (2407 adds allowed)

These are synthetic what-ifs on synthetic units, there to show the method.
"""
from __future__ import annotations

import copy
from typing import Any

from tps.L0_inputs.rules import aircraft_required, commit_aircraft
from tps.L0_inputs.schemas import DayPlan, load_scenario

GO_NAMES = ("first_go", "second_go", "third_go", "fourth_go")
SCENARIOS = {
    "baseline": ("Baseline week", "The week as configured."),
    "surge": ("Surge week", "One more sortie on every go each day, where commit and the go limits allow."),
    "short_staffed": ("Short-staffed recovery", "No weekend repair hours, and every fix rate 15% lower."),
}
RECOVERY = {
    "spares": ("Scheduled spares", "Losses are covered by scheduled spares only."),
    "spares_10": ("10% spares", "Spares at 10% of each first go, rounded up. Losses are covered by spares only."),
    "spares_20": ("20% spares", "Spares at 20% of each first go, rounded up; 20% is the usual cap."),
    "flex": ("2407 adds", "Idle mission-capable aircraft can also cover losses (2407 adds)."),
}
SPARE_RATES = {"spares_10": 0.10, "spares_20": 0.20}


def _fits(goes: list[int], rules, commit: int) -> bool:
    if any(goes[i + 1] > goes[i] for i in range(3)):
        return False
    if aircraft_required(DayPlan(*goes), rules) > commit:
        return False
    limits = (None, rules.max_second_go, rules.max_third_go, rules.max_fourth_go)
    if any(limit is not None and c > limit for c, limit in zip(goes, limits)):
        return False
    return rules.max_daily_sorties is None or sum(goes) <= rules.max_daily_sorties


def schedules(config: dict[str, Any]) -> list[dict[str, Any]]:
    """The config's schedules: the unit's, or each variant group's [V-1]."""
    if "variant_groups" in config:
        return [g.setdefault("schedule", {}) for g in config["variant_groups"].values()]
    return [config.setdefault("schedule", {})]


def _surge_groups(config: dict[str, Any], sc, spare_rate: float | None) -> None:
    """Surge for variant groups: one more sortie on every go of every group, in group order,
    where the group has the aircraft and the unit's commit and go limits still allow. Spares
    count at the recovery model's rate, since each group rounds its own up [V-1] [V-4]."""
    import dataclasses
    commit = commit_aircraft(sc.inventory.pai, sc.rules)
    no_cap = dataclasses.replace(sc.rules, spares_available=None)
    for day in sc.rules.flying_days:
        plans, rules = [], []
        for group in sc.groups:
            plan, r = group.scenario.schedule[day], group.scenario.rules
            if spare_rate is not None:
                plan, r = DayPlan(*plan.goes), dataclasses.replace(r, spare_rate=spare_rate)
            plans.append(plan)
            rules.append(r)

        def unit_ok(trial_plans) -> bool:
            goes = [sum(p.goes[i] for p in trial_plans) for i in range(4)]
            need = sum(aircraft_required(p, r) for p, r in zip(trial_plans, rules))
            return need <= commit and _fits(goes, no_cap, commit + 99)

        for k, group in enumerate(sc.groups):
            for g in range(sc.goes_per_day):
                goes = list(plans[k].goes)
                if goes[g] == 0 and g > 0:
                    continue
                goes[g] += 1
                trial = DayPlan(*goes, spares=plans[k].spares)
                if (_fits(goes, rules[k], group.scenario.inventory.pai - (trial.spares or 0))
                        and unit_ok(plans[:k] + [trial] + plans[k + 1:])):
                    plans[k] = trial
            entry = config["variant_groups"][group.name]["schedule"].setdefault(day, {})
            entry.update({GO_NAMES[i]: plans[k].goes[i] for i in range(4) if plans[k].goes[i] or GO_NAMES[i] in entry})


def scenario_config(base: dict[str, Any], scenario: str, recovery: str) -> dict[str, Any]:
    config = copy.deepcopy(base)
    sc = load_scenario(base)
    if scenario == "surge" and sc.groups:
        _surge_groups(config, sc, SPARE_RATES.get(recovery))
    elif scenario == "surge":
        commit = commit_aircraft(sc.inventory.pai, sc.rules)
        for day in sc.rules.flying_days:
            plan = sc.schedule[day]
            goes = list(plan.goes)
            for g in range(sc.goes_per_day):
                if goes[g] == 0 and g > 0:
                    continue
                trial = goes[:]
                trial[g] += 1
                if _fits(trial, sc.rules, commit):
                    goes = trial
            config["schedule"][day].update({GO_NAMES[i]: goes[i] for i in range(4) if goes[i] or GO_NAMES[i] in config["schedule"][day]})
    elif scenario == "short_staffed":
        config.setdefault("options", {})["weekend_coverage_hours"] = {"Sat": 0, "Sun": 0}
        own = [g["rates"] for g in config.get("variant_groups", {}).values() if "fix_windows" in g.get("rates", {})]
        for rates in [config["rates"]] + own:
            if "fix_windows" in rates:
                rates["fix_windows"] = [{"hours": w["hours"], "rate": round(w["rate"] * 0.85, 6)} for w in rates["fix_windows"]]
            else:
                for key in ("fix_8hr_rate", "fix_12hr_rate", "fix_24hr_rate"):
                    if key in rates:
                        rates[key] = round(rates[key] * 0.85, 6)
    elif scenario != "baseline":
        raise ValueError(f"unknown scenario {scenario}")
    if recovery not in RECOVERY:
        raise ValueError(f"unknown recovery model {recovery}")
    config.setdefault("options", {})["allow_2407_adds"] = recovery == "flex"
    if recovery in SPARE_RATES:
        config.setdefault("rules", {})["spare_rate"] = SPARE_RATES[recovery]
        for day in (d for s in schedules(config) for d in s.values()):
            day.pop("spares", None)   # typed spare counts would override the rate
    covered = RECOVERY[recovery][0].lower()
    if recovery == "spares" and not config.get("rules", {}).get("spare_rate") \
            and not any(day.get("spares") for s in schedules(config) for day in s.values()):
        covered = "no spares scheduled"
    config["name"] = f"{base.get('name', 'Unit')}: {SCENARIOS[scenario][0]}, {covered}"
    return config
