"""Data behind the Results deeper dives: what moves the answer, and how bad the bad weeks are.

Every trial runs on the plan's own seed with per-week streams (A-6), so two trials
differ only by the input that changed, not by luck.

  rate_sensitivity  one input at a time, a step worse and a step better [K-1]
  sweep             one input across a range [K-2]
  two_lever_grid    break rate against fix speed [K-3]
  outcome_spread    how many weeks fly, lose and recover how much [K-4]
"""
from __future__ import annotations

import copy
from collections import Counter
from typing import Any

from tps.L2_metrics.metrics import score_week
from tps.L3_levers.sensitivity import _with_value, current_value
from tps.L4_evidence.runs import simulate, success_share

# [K-1] How far each input moves for the sensitivity bars: a quarter worse and better for the
# event rates, 15% slower and faster fixes, and one aircraft fewer and more for the MC rate.
STEPS = {"ground_abort_rate": 0.25, "break_rate": 0.25, "fix_speed": 0.15}
LABELS = {"ground_abort_rate": "Ground abort rate", "break_rate": "Break rate", "mc_rate": "MC rate",
          "fix_speed": "Fix speed (share of today)"}


def _clip(name: str, value: float) -> float:
    return min(1.0, max(0.0, value)) if name != "fix_speed" else max(0.05, value)


# [K-1]
def rate_sensitivity(config: dict[str, Any], seed: int, iterations: int = 2000) -> dict[str, Any]:
    """The plan's success with each input a step worse and a step better, others as entered."""
    base = success_share(config, iterations, seed)
    pai = int(config["inventory"]["pai"])
    rows = []
    for name in ("fix_speed", "mc_rate", "break_rate", "ground_abort_rate"):
        now = current_value(config, name)
        if name == "mc_rate":
            lo, hi = _clip(name, now - 1 / pai), _clip(name, now + 1 / pai)
        else:
            k = STEPS[name]
            lo, hi = _clip(name, now * (1 - k)), _clip(name, now * (1 + k))
        at_lo = success_share(_with_value(config, name, lo), iterations, seed)
        at_hi = success_share(_with_value(config, name, hi), iterations, seed)
        rows.append({"input": name, "label": LABELS[name], "now": now, "lo": lo, "hi": hi, "at_lo": at_lo, "at_hi": at_hi,
                     "swing": abs(at_hi - at_lo)})
    rows.sort(key=lambda r: -r["swing"])
    return {"base": base, "iterations": iterations, "seed": seed, "rows": rows}


# [K-2]
def sweep(config: dict[str, Any], name: str, values: list[float], seed: int, iterations: int = 2000) -> dict[str, Any]:
    """Success across a range of one input."""
    return {"input": name, "now": current_value(config, name), "iterations": iterations, "seed": seed,
            "x": list(values), "y": [success_share(_with_value(config, name, v), iterations, seed) for v in values]}


def default_sweep_values(config: dict[str, Any], name: str = "ground_abort_rate", points: int = 25) -> list[float]:
    """0 to twice today's value (at least 12%), in even steps."""
    top = max(0.12, 2 * current_value(config, name))
    return [round(top * i / (points - 1), 4) for i in range(points)]


# [K-3]
def two_lever_grid(config: dict[str, Any], seed: int, iterations: int = 2000,
                   breaks: list[float] | None = None, fixes: list[float] | None = None) -> dict[str, Any]:
    """Success for each pair of break rate and fix speed."""
    now = current_value(config, "break_rate")
    breaks = breaks or sorted({round(max(0.0, now + d), 4) for d in (-0.10, -0.05, 0.0, 0.05, 0.10, 0.15)})
    fixes = fixes or [0.7, 0.8, 0.9, 1.0, 1.1, 1.2, 1.3]
    z = [[success_share(_with_value(_with_value(config, "break_rate", b), "fix_speed", f), iterations, seed) for f in fixes]
         for b in breaks]
    return {"break": breaks, "fix": fixes, "z": z, "now": {"break": now, "fix": 1.0}, "iterations": iterations, "seed": seed}


# [K-4]
def outcome_spread(config: dict[str, Any], seed: int, iterations: int) -> dict[str, Any]:
    """How many weeks fly each number of sorties, lose each number, and have each number ready next Monday."""
    weeks, scenario = simulate(copy.deepcopy(config), int(iterations), int(seed))
    flying = scenario.rules.flying_days
    flown, lost, ready = Counter(), Counter(), Counter()
    for days, week in weeks:
        s = score_week(days, week, flying)
        flown[s["total_sorties"]] += 1
        ready[s["next_monday_ready"]] += 1
        lost[sum(d["planned_sorties"] - d["sorties_flown"] for d in days if d["day"] in flying)] += 1
    as_rows = lambda c: [[k, c[k]] for k in sorted(c)]  # noqa: E731
    return {"weeks": len(weeks), "flown": as_rows(flown), "lost": as_rows(lost), "ready": as_rows(ready)}


def deeper_dive(config: dict[str, Any], seed: int, iterations: int = 2000, spread_weeks: int = 10_000) -> dict[str, Any]:
    """Everything the deeper dives draw that a run record doesn't already hold."""
    return {
        "sensitivity": rate_sensitivity(config, seed, iterations),
        "sweep": sweep(config, "ground_abort_rate", default_sweep_values(config), seed, iterations),
        "grid": two_lever_grid(config, seed, iterations),
        "spread": outcome_spread(config, seed, spread_weeks),
    }
