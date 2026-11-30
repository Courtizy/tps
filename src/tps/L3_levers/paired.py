"""Paired comparison of a change against the plan it changes, over several seeds.

Each seed runs the plan and the changed plan on the same random draws, so the
difference per seed removes most of the noise both runs share. The mean of those
differences, with a t interval (n - 1 degrees of freedom), says how much the change
moves the share of weeks that pass and how sure that is.

Groups use a margin of 1 point, so a change too small to matter on a schedule is
not reported as helping or hurting just because enough runs make it detectable:
  helps:  interval above 0 and mean gain of at least the margin
  worse:  interval below 0 and mean loss of at least the margin
  little: interval within the margin either side of 0
  more:   anything else (needs more runs to say)
"""
from __future__ import annotations

from math import sqrt
from statistics import mean, stdev

# two-sided 95% t quantiles by degrees of freedom
_T95 = {1: 12.706, 2: 4.303, 3: 3.182, 4: 2.776, 5: 2.571, 6: 2.447, 7: 2.365, 8: 2.306, 9: 2.262,
        10: 2.228, 12: 2.179, 15: 2.131, 20: 2.086, 30: 2.042}
SEEDS = (20261004, 11, 22, 33, 44, 55)
MARGIN = 1.0


def t95(df: int) -> float:
    if df in _T95:
        return _T95[df]
    below = [k for k in _T95 if k <= df]
    return _T95[max(below)] if below else _T95[1]


# [L-3]
def paired_interval(deltas: list[float]) -> dict:
    """Mean and 95% t interval of per-seed differences, in points."""
    n = len(deltas)
    m = mean(deltas)
    if n < 2:
        return {"n": n, "mean": m, "low": m, "high": m}
    half = t95(n - 1) * stdev(deltas) / sqrt(n)
    return {"n": n, "mean": m, "low": m - half, "high": m + half}


# [L-4]
def group(interval: dict, margin: float = MARGIN) -> str:
    low, high, m = interval["low"], interval["high"], interval["mean"]
    if low > 0 and m >= margin:
        return "helps"
    if high < 0 and m <= -margin:
        return "worse"
    if low >= -margin and high <= margin:
        return "little"
    return "more"
