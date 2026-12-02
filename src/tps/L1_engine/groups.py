"""Variant groups: each group flies as its own fleet, and the unit's day is the groups' days added up.

Aircraft of one variant can't stand in for another's lines, so spares, 2407 adds and
turns are only ever drawn from the same group [V-1]. Each group gets its own random
stream, split off the week's stream before any draw, so a change to one group leaves
every other group's luck untouched (common random numbers, as [A-6] does for weeks).
"""
from __future__ import annotations

from random import Random
from typing import Any


# [V-1]
def group_streams(rng: Random, count: int) -> list[Random]:
    """One random stream per group, taken off the week's stream in a fixed number of draws."""
    return [Random(rng.getrandbits(64)) for _ in range(count)]


# [V-1]
def merge_week(names: tuple[str, ...], results: list[tuple[list[dict[str, Any]], dict[str, Any]]],
               commit_limit: int, week_base: dict[str, Any]) -> tuple[list[dict[str, Any]], dict[str, Any]]:
    """The unit's week from each group's week: counts add up, a day has its aircraft only if every
    group has, and commit is checked on the whole unit. Each row keeps its groups' rows under "groups"."""
    rows = []
    for index in range(len(results[0][0])):
        parts = [days[index] for days, _ in results]
        keys = list(dict.fromkeys(k for part in parts for k in part))
        row: dict[str, Any] = {}
        for key in keys:
            first = parts[0].get(key)
            if key == "day":
                row[key] = first
            elif key == "meets_aircraft_required":
                row[key] = all(p[key] for p in parts)
            elif key in ("within_ttp_commit", "actual_exceeds_commit", "commit_limit"):
                row[key] = None   # set below, on the unit's totals
            elif isinstance(first, list):
                row[key] = [sum(values) for values in zip(*(p[key] for p in parts))]
            else:
                row[key] = sum(p.get(key, 0) for p in parts)
        row["commit_limit"] = commit_limit
        row["within_ttp_commit"] = row["aircraft_required"] <= commit_limit
        row["actual_exceeds_commit"] = row["actual_front_line"] > commit_limit
        row["groups"] = parts
        rows.append(row)
    week = dict(week_base)
    week["repair_backlog"] = sum(w["repair_backlog"] for _, w in results)
    week["groups"] = [{**w, "group": name} for name, (_, w) in zip(names, results)]
    return rows, week


def week_base(scenario) -> dict[str, Any]:
    return {
        "required_sorties": scenario.required_sorties,
        "backlog_threshold": scenario.backlog_threshold,
        "minimum_required_monday_aircraft": scenario.minimum_monday_aircraft,
        "suppressed_events_count": 0,
    }
