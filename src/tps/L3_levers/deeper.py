"""Data behind the Results deeper dives: what moves the answer, and how bad the bad weeks are.

Every trial runs on the plan's own seed with per-week streams (A-6), so two trials
differ only by the input that changed, not by luck.

  rate_sensitivity  one input at a time, a step worse and a step better [K-1]
  sweep             one input across a range [K-2]
  two_lever_grid    break rate against fix speed [K-3]
  outcome_spread    how many weeks fly, lose and recover how much [K-4]
  lab               several inputs at once, and one of them across its range [K-5]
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


# [K-5] Slider ranges for the sensitivity lab: from no events to at least twice today's rate,
# MC from a quarter below today up to 100%, and fixes from half to one and a half times today's speed.
def lab_range(config: dict[str, Any], name: str) -> tuple[float, float]:
    now = current_value(config, name)
    if name == "ground_abort_rate":
        return 0.0, round(max(0.12, 2 * now), 4)
    if name == "break_rate":
        return 0.0, round(min(0.8, max(0.4, 2 * now)), 4)
    if name == "mc_rate":
        return round(max(0.2, now - 0.25), 4), 1.0
    return 0.5, 1.5


def with_values(config: dict[str, Any], values: dict[str, float]) -> dict[str, Any]:
    """The plan with each named input set, the rest as entered."""
    out = config
    for name in ("mc_rate", "break_rate", "ground_abort_rate", "fix_speed"):
        if name in values and values[name] is not None:
            out = _with_value(out, name, _clip(name, float(values[name])))
    return out if out is not config else copy.deepcopy(config)


# [K-5]
def lab(config: dict[str, Any], values: dict[str, float], seed: int, iterations: int = 2000,
        curve: str | None = None, points: int = 9) -> dict[str, Any]:
    """Success with several inputs changed at once; optionally one input across its range, the others held at the lab's values."""
    changed = with_values(config, values)
    p = success_share(changed, iterations, seed)
    half = 1.96 * (p * (1 - p) / iterations) ** 0.5
    out = {"success": p, "ci95": [max(0.0, p - half), min(1.0, p + half)], "iterations": iterations, "seed": seed,
           "values": {k: current_value(changed, k) if k != "fix_speed" else float(values.get(k, 1.0)) for k in STEPS | {"mc_rate": 0}},
           "config": changed,
           "today": {k: current_value(config, k) for k in ("mc_rate", "break_rate", "ground_abort_rate", "fix_speed")},
           "ranges": {k: list(lab_range(config, k)) for k in ("mc_rate", "break_rate", "ground_abort_rate", "fix_speed")}}
    if curve:
        lo, hi = lab_range(config, curve)
        xs = [round(lo + (hi - lo) * i / (points - 1), 4) for i in range(points)]
        n = max(500, iterations // 2)
        out["curve"] = {"input": curve, "x": xs, "iterations": n, "now": current_value(config, curve),
                        "at": float(values.get(curve, current_value(config, curve))),
                        "y": [success_share(with_values(config, {**values, curve: x}), n, seed) for x in xs]}
    return out


def deeper_dive(config: dict[str, Any], seed: int, iterations: int = 2000, spread_weeks: int = 10_000) -> dict[str, Any]:
    """Everything the deeper dives draw that a run record doesn't already hold."""
    return {
        "sensitivity": rate_sensitivity(config, seed, iterations),
        "sweep": sweep(config, "ground_abort_rate", default_sweep_values(config), seed, iterations),
        "grid": two_lever_grid(config, seed, iterations),
        "spread": outcome_spread(config, seed, spread_weeks),
    }
