"""Fix candidates and the sustainable-plan search.

build_levers() turns a finished run into a short list of changes a planner can
make, each with its cost, so a sweep can rank them by how much they help.
sustainable_candidates() lists same-every-day patterns (first go x turns) that
fit the rules, so a sweep can find the most sorties that still meet a target.
Both return sweep variants: {"label", "patch", "kind", "cost", ...}.
"""
from __future__ import annotations

from typing import Any

from tps.L0_inputs.rules import aircraft_required, commit_aircraft, day_spares
from tps.L0_inputs.schemas import DayPlan, load_scenario
from tps.L3_levers.risk import ESCALATION


# [L-1]
def build_levers(config: dict[str, Any], metrics: dict[str, Any]) -> list[dict[str, Any]]:
    scenario = load_scenario(config)
    rules = scenario.rules
    commit = commit_aircraft(scenario.inventory.pai, rules)
    days = rules.flying_days
    weakest = metrics.get("weakest_day")
    variants = [{"label": "As planned", "patch": {}, "kind": "baseline", "group": "baseline", "cost": "None"}]
    if scenario.groups:
        return variants + _group_levers(scenario, metrics, commit) + _adds_lever(scenario) + _weekend_levers(scenario)

    def over_commit(plan: DayPlan, extra: int) -> bool:
        return aircraft_required(plan, rules) + extra > commit

    def at_spare_cap(plan: DayPlan) -> bool:   # [R-3] the unit can't generate another spare that day
        return rules.spares_available is not None and day_spares(plan, rules) >= rules.spares_available

    target = max((aircraft_required(scenario.schedule[d], rules) for d in days), default=0)
    fixed_target = scenario.minimum_monday_aircraft is not None

    def raises_target(changed: list[DayPlan]) -> str:
        if fixed_target or not any(aircraft_required(p, rules) + 1 > target for p in changed):
            return ""
        return "; raises next Monday's recovery target by 1"

    if weakest:
        plan = scenario.schedule[weakest]
        if plan.first_go and not over_commit(plan, 1) and not at_spare_cap(plan):   # a day above commit fails every week [L-1]
            variants.append({
                "label": f"One more spare on {weakest}",
                "group": "maintenance",
                "escalation": "maintenance",
                "patch": {"schedule": {weakest: {"spares": day_spares(plan, rules) + 1}}},
                "kind": "lever",
                "cost": f"1 more committed aircraft on {weakest} (lines + spares)" + raises_target([plan]),
            })
        goes = [g for g in plan.goes if g]
        if len(goes) > 1:
            fewer = list(plan.goes)
            fewer[len(goes) - 1] -= 1   # drop one sortie from the day's last go
            names = ("first_go", "second_go", "third_go", "fourth_go")
            variants.append({
                "label": f"One fewer sortie on {weakest}'s last go",
                "group": "scheduling",
                "escalation": "schedule",
                "patch": {"schedule": {weakest: {names[i]: fewer[i] for i in range(4) if fewer[i] != plan.goes[i]}}},
                "kind": "lever",
                "cost": "1 fewer sortie planned" + (
                    " (below the weekly requirement)"
                    if sum(p.daily_sorties for p in scenario.schedule.values()) - 1 < scenario.required_sorties else ""),
            })
    flying_plans = {d: scenario.schedule[d] for d in days if scenario.schedule[d].first_go}
    room = {d: p for d, p in flying_plans.items() if not over_commit(p, 1) and not at_spare_cap(p)}   # only where commit and spares allow [L-1]
    if room:
        every = len(room) == len(flying_plans)
        skipped = [d for d in flying_plans if d not in room]
        variants.append({
            "label": "One more spare every day" if every else
                     "One more spare where commit allows" if rules.spares_available is None else "One more spare where commit and spares allow",
            "group": "maintenance",
            "escalation": "maintenance",
            "patch": {"schedule": {d: {"spares": day_spares(p, rules) + 1} for d, p in room.items()}},
            "kind": "lever",
            "cost": ("1 more committed aircraft every day (lines + spares)" if every else
                     f"1 more committed aircraft on {len(room)} of {len(flying_plans)} days; {', '.join(skipped)} already at commit"
                     + ("" if rules.spares_available is None else f" or at {rules.spares_available} spares"))
            + raises_target(list(room.values())),
        })
    variants += _adds_lever(scenario)
    if weakest:
        variants.extend(_moves(scenario, metrics, weakest, commit))
    return variants + _weekend_levers(scenario)


def _adds_lever(scenario) -> list[dict[str, Any]]:
    """Allow 2407 adds, for the whole unit (with variant groups, each add comes from the same group)."""
    variants = []
    if not scenario.options.allow_2407_adds:
        variants.append({
            "label": "Allow 2407 adds",
            "group": "maintenance",
            "escalation": "adds",
            "patch": {"options": {"allow_2407_adds": True}},
            "kind": "lever",
            "cost": "Unplanned aircraft each need approval and count against commit afterward",
        })
    return variants


def _weekend_levers(scenario) -> list[dict[str, Any]]:
    """More weekend repair hours, for the whole unit."""
    variants = []
    weekend = dict(scenario.options.weekend_coverage_hours)
    sat, sun = weekend.get("Sat", 24), weekend.get("Sun", 24)
    for hours, shifts in ((8, "one 8-hour shift"), (12, "one 12-hour shift"), (24, "two 12-hour shifts")):
        if sat < hours or sun < hours:   # each tier, where it adds coverage on at least one weekend day
            new = {"Sat": max(sat, hours), "Sun": max(sun, hours)}
            added = new["Sat"] - sat + new["Sun"] - sun
            variants.append({
                "label": f"Weekend recovery, {hours} h",
                "group": "maintenance",
                "escalation": "maintenance",
                "patch": {"options": {"weekend_coverage_hours": new}},
                "kind": "lever",
                "cost": f"{shifts.capitalize()} Saturday and Sunday: {added} more repair hours a weekend",
            })
    return variants


# The parts of a run's metrics that describe what happened in the weeks (not labels or timings).
_OUTCOME_KEYS = ("successes", "components", "daily", "goes", "distributions", "recovery", "reported", "causes", "failures")


# [L-7]
def no_effect(base_metrics: dict[str, Any], metrics: dict[str, Any]) -> bool:
    """True when a change ran on the same seed and changed nothing in any simulated week.

    With common random numbers (A-6) the two runs meet the same draws week by week, so
    identical outcome measures mean the change never altered a week. That is how weekend
    recovery hours show up when every fix that can finish already does so before next
    Monday's first go: more hours cannot move any result.
    """
    if base_metrics.get("iterations") != metrics.get("iterations"):
        return False
    return all(base_metrics.get(k) == metrics.get(k) for k in _OUTCOME_KEYS)


def no_effect_reason(label: str) -> str:
    """One plain-language reason a change could not move any week."""
    if label.startswith("Weekend recovery"):
        return ("A fix either finishes inside its fix window or the aircraft is down for the week. "
                "With today's weekend hours, every fix that can finish already does before next Monday's "
                "first go, so more weekend hours change no week. Longer weekend shifts would only matter "
                "for repairs the model counts as down for the week, such as parts waits.")
    return "It changed no simulated week on the same seed."


def split_no_effect(fixes: list[dict[str, Any]], base_metrics: dict[str, Any]) -> tuple[list[dict[str, Any]], list[dict[str, Any]]]:
    """Split tested changes into those that moved some week and those that moved none [L-7].

    fixes: [{"label", "kind", "record": {"metrics": ...}, ...}]. The baseline row is kept.
    Returns (kept, dropped); each dropped entry is {"label", "cost", "reason"}.
    """
    kept, dropped = [], []
    for fix in fixes:
        if fix.get("kind") == "lever" and no_effect(base_metrics, fix["record"]["metrics"]):
            dropped.append({"label": fix["label"], "cost": fix.get("cost", ""), "reason": no_effect_reason(fix["label"])})
        else:
            kept.append(fix)
    return kept, dropped


GROUPS_TO_FIX = 2   # the weakest groups get their own changes; the rest hold well enough


# [V-7]
def _group_levers(scenario, metrics: dict[str, Any], commit: int) -> list[dict[str, Any]]:
    """The same day changes as a pooled unit, made inside the groups that hold least.

    A spare or a moved sortie only helps the group it belongs to, so each change names its
    group and patches that group's schedule. Commit and the unit's spare cap are checked on
    the whole unit's day, with the change in it.
    """
    by_name = {g["name"]: g for g in (metrics.get("variant_groups") or {}).get("groups", [])}
    weak = sorted((g for g in scenario.groups if by_name.get(g.name, {}).get("probability_success", 1.0) < 0.995),
                  key=lambda g: by_name[g.name]["probability_success"])[:GROUPS_TO_FIX]
    unit_cap = scenario.rules.spares_available
    days = scenario.rules.flying_days
    out = []

    def wrap(group, schedule_patch):
        return {"variant_groups": {group.name: {"schedule": schedule_patch}}}

    def room(group, day) -> bool:
        """One more spare for this group on this day fits commit and both spare caps."""
        plan, rules = group.scenario.schedule[day], group.scenario.rules
        unit_day = scenario.schedule[day]
        return (plan.first_go > 0
                and aircraft_required(unit_day, scenario.rules) + 1 <= commit
                and aircraft_required(plan, rules) + 1 <= group.scenario.inventory.pai
                and (rules.spares_available is None or day_spares(plan, rules) < rules.spares_available)
                and (unit_cap is None or (unit_day.spares or 0) < unit_cap))

    for group in weak:
        g_metrics = by_name[group.name]
        sched, rules = group.scenario.schedule, group.scenario.rules
        name = group.name
        weakest = g_metrics.get("weakest_day")
        if weakest and room(group, weakest):
            out.append({
                "label": f"{name}: one more spare on {weakest}",
                "group": "maintenance", "escalation": "maintenance", "kind": "lever", "variant_group": name,
                "patch": wrap(group, {weakest: {"spares": day_spares(sched[weakest], rules) + 1}}),
                "cost": f"1 more committed {name} aircraft on {weakest} (lines + spares)",
            })
        if weakest:
            plan = sched[weakest]
            goes = [g for g in plan.goes if g]
            if len(goes) > 1:
                fewer = list(plan.goes)
                fewer[len(goes) - 1] -= 1
                total = sum(p.daily_sorties for p in scenario.schedule.values()) - 1
                out.append({
                    "label": f"{name}: one fewer sortie on {weakest}'s last go",
                    "group": "scheduling", "escalation": "schedule", "kind": "lever", "variant_group": name,
                    "patch": wrap(group, {weakest: {GO_NAMES[i]: fewer[i] for i in range(4) if fewer[i] != plan.goes[i]}}),
                    "cost": "1 fewer sortie planned" + (" (below the weekly requirement)" if total < scenario.required_sorties
                                                        or (group.required_sorties or 0) > sum(p.daily_sorties for p in sched.values()) - 1 else ""),
                })
        open_days = [d for d in days if sched[d].first_go]
        fits = [d for d in open_days if room(group, d)]
        if fits and fits != [weakest]:
            out.append({
                "label": f"{name}: one more spare every day" if len(fits) == len(open_days) else f"{name}: one more spare where commit allows",
                "group": "maintenance", "escalation": "maintenance", "kind": "lever", "variant_group": name,
                "patch": wrap(group, {d: {"spares": day_spares(sched[d], rules) + 1} for d in fits}),
                "cost": f"1 more committed {name} aircraft on {len(fits)} of {len(open_days)} days",
            })
        if weakest:
            # [L-2] move a sortie within the group: its own aircraft, with the unit's commit checked
            for move in _moves(group.scenario, g_metrics, weakest, group.scenario.inventory.pai):
                unit_ok = all(
                    aircraft_required(DayPlan(**{**{GO_NAMES[i]: scenario.schedule[d].goes[i] - sched[d].goes[i] + v.get(GO_NAMES[i], sched[d].goes[i])
                                                   for i in range(4)}, "spares": scenario.schedule[d].spares}), scenario.rules) <= commit
                    for d, v in move["patch"]["schedule"].items())
                if unit_ok:
                    out.append({**move, "label": f"{name}: {move['label'][0].lower()}{move['label'][1:]}", "variant_group": name,
                                "patch": wrap(group, move["patch"]["schedule"])})
    return out


def _pattern_fits(pattern: tuple[int, ...], rules, commit: int) -> bool:
    plan = DayPlan(*pattern)
    if aircraft_required(plan, rules) > commit:
        return False
    limits = (None, rules.max_second_go, rules.max_third_go, rules.max_fourth_go)
    if any(limit is not None and count > limit for count, limit in zip(pattern, limits)):
        return False
    return rules.max_daily_sorties is None or sum(pattern) <= rules.max_daily_sorties


def _shapes(goes: int, commit: int) -> list[tuple[int, ...]]:
    """Patterns to try when no standard patterns are published.

    Two goes: every first go and turn count. More goes: step-down shapes
    (the same number each go, or 1, 2, or 3 fewer each go), which keeps the
    search small while covering how multi-go days are usually built.
    """
    shapes = set()
    for first in range(1, commit + 1):
        if goes == 1:
            shapes.add((first,))
        elif goes == 2:
            shapes.update((first, turn) for turn in range(first + 1))
        else:
            for step in range(4):
                pattern = tuple(max(first - step * k, 0) for k in range(goes))
                shapes.add(pattern)
                shapes.add(pattern[:-1] + (0,))   # also try leaving the last go empty
    return sorted(shapes)


def pattern_label(pattern: tuple[int, ...]) -> str:
    flown = [str(g) for g in pattern if g]
    return "-".join(flown) + " every day"


def sustainable_candidates(config: dict[str, Any], max_candidates: int = 60) -> list[dict[str, Any]]:
    """Same-every-day patterns that fit the rules, most sorties first.

    Uses the rule set's standard turn patterns when it has them.
    """
    scenario = load_scenario(config)
    rules = scenario.rules
    commit = commit_aircraft(scenario.inventory.pai, rules)
    days = rules.flying_days
    goes = scenario.goes_per_day
    if rules.standard_patterns:
        pool = [tuple(p) + (0,) * (4 - len(p)) for p in rules.standard_patterns if len(p) <= goes]
    else:
        pool = [p + (0,) * (4 - len(p)) for p in _shapes(goes, commit)]
    names = ("first_go", "second_go", "third_go", "fourth_go")
    candidates = []
    per_day = scenario.inventory.pai * len(days)
    for pattern in dict.fromkeys(pool):
        if not _pattern_fits(pattern, rules, commit):
            continue
        weekly = sum(pattern) * len(days)
        candidates.append({
            "label": pattern_label(pattern),
            "patch": {"schedule": {d: {**{names[i]: pattern[i] for i in range(4)}, "spares": None} for d in days}},
            "kind": "candidate",
            "pattern": [g for g in pattern if g],
            "weekly_sorties": weekly,
            "sute": weekly / per_day,
            "standard": bool(rules.standard_patterns),
            "cost": f"{weekly} sorties a week",
        })
    candidates.sort(key=lambda c: (-c["weekly_sorties"], -c["pattern"][0]))
    return candidates[:max_candidates]


GO_NAMES = ("first_go", "second_go", "third_go", "fourth_go")


def _fits(goes: list[int], rules, commit: int) -> bool:
    if any(goes[i + 1] > goes[i] for i in range(3)):
        return False
    plan = DayPlan(*goes)
    if aircraft_required(plan, rules) > commit:
        return False
    limits = (None, rules.max_second_go, rules.max_third_go, rules.max_fourth_go)
    if any(limit is not None and c > limit for c, limit in zip(goes, limits)):
        return False
    return rules.max_daily_sorties is None or sum(goes) <= rules.max_daily_sorties


# [L-2]
def _moves(scenario, metrics, weakest: str, commit: int, how_many: int = 2) -> list[dict[str, Any]]:
    """Move one sortie off the weakest day's last go onto the steadiest days: same weekly flying."""
    rules = scenario.rules
    source = scenario.schedule[weakest]
    flown = [g for g in source.goes if g]
    if not flown:
        return []
    from_go = len(flown) - 1
    src = list(source.goes)
    src[from_go] -= 1
    if not _fits(src, rules, commit) and sum(src) > 0:
        return []
    daily = metrics.get("daily", {})
    others = [d for d in rules.flying_days if d != weakest and scenario.schedule[d].daily_sorties]
    others.sort(key=lambda d: (daily.get(d, {}).get("share_missing_schedule", 1),
                               -(daily.get(d, {}).get("ready_p10", 0) - daily.get(d, {}).get("aircraft_needed", 0))))
    moves = []
    max_go = scenario.goes_per_day
    for day in others:
        dst_plan = scenario.schedule[day]
        for go in [from_go] + [g for g in range(max_go - 1, -1, -1) if g != from_go]:
            dst = list(dst_plan.goes)
            dst[go] += 1
            if go < max_go and _fits(dst, rules, commit):
                moves.append({
                    "label": f"Move one sortie from {weakest} go {from_go + 1} to {day} go {go + 1}",
                    "group": "scheduling",
                    "escalation": "schedule",
                    "patch": {"schedule": {
                        weakest: {GO_NAMES[i]: src[i] for i in range(4) if src[i] != source.goes[i]},
                        day: {GO_NAMES[i]: dst[i] for i in range(4) if dst[i] != dst_plan.goes[i]},
                    }},
                    "kind": "lever",
                    "cost": f"Same weekly sorties; {weakest} flies {sum(src)}, {day} flies {sum(dst)}",
                })
                break
        if len(moves) >= how_many:
            break
    return moves


# [L-6]
def combined_lever(levers: list[dict[str, Any]], gains: dict[str, float], min_gain: float = 1.0) -> dict[str, Any] | None:
    """The two changes that help most, made together, or None when fewer than two help.

    gains: each lever's gain in points (label -> gain). Weekend tiers are alternatives to each
    other, so only the best of them can be one of the two. Patches merge; on a shared key the
    better change wins.
    """
    def family(lever: dict[str, Any]) -> str:
        return "weekend" if lever["label"].startswith("Weekend recovery") else lever["label"]

    best: dict[str, dict[str, Any]] = {}
    for lever in levers:
        if lever.get("kind") != "lever" or gains.get(lever["label"], 0.0) < min_gain:
            continue
        fam = family(lever)
        if fam not in best or gains[lever["label"]] > gains[best[fam]["label"]]:
            best[fam] = lever
    top = sorted(best.values(), key=lambda lv: -gains[lv["label"]])[:2]
    if len(top) < 2:
        return None
    second, first = top[1], top[0]
    from tps.L3_levers.sweep import apply_patch
    patch = apply_patch(second["patch"], first["patch"])
    return {
        "label": f"{first['label']} + {second['label']}",
        "group": "combined",
        # [D-4] a pair is as far up the escalation order as its higher part
        "escalation": max((first.get("escalation", "maintenance"), second.get("escalation", "maintenance")), key=ESCALATION.index),
        "patch": patch,
        "kind": "combined",
        "parts": [first["label"], second["label"]],
        "cost": f"{first.get('cost', '')}; {second.get('cost', '')}",
    }
