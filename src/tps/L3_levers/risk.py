"""Risk assessment of a plan and its changes, in the Air Force risk management format.

Hazards come from one run's metrics: each is a way a week can fail, with its
probability measured as the share of simulated weeks [D-1]. That probability is
placed in a category using the DAFPAM 90-803 percentage bands, read per week [D-2].
Severity is a judgment the unit makes; the model only suggests one. Probability
and severity give a risk level on the standard matrix [D-3]. The suggestion follows what a
lost sortie costs the mission that week, a routine training week unless the unit says otherwise [D-6]. The plan as written
gives the initial risk; the recommended change gives the residual risk [D-4].
The recommendation follows the order units escalate in: the schedule first, then
spares and maintenance, and 2407 adds last [D-4].
Exposure over a year says how likely a hazard is to happen at least once [D-5].

Risk is information: changes are listed by gain, never by risk level.
"""
from __future__ import annotations

from typing import Any

WEEKS_A_YEAR = 52
BAR = 0.85

# [D-4] The order units reach for changes in: reshape the schedule, then spares and
# maintenance, and 2407 adds only as a last resort.
ESCALATION = ("schedule", "maintenance", "adds")
ESCALATION_NAMES = {"schedule": "a schedule change", "maintenance": "spares or maintenance", "adds": "2407 adds"}


def escalation(change: dict[str, Any]) -> str:
    """A change's step in the escalation order; label-based for callers that don't say."""
    step = change.get("escalation")
    if step in ESCALATION:
        return step
    return "adds" if "2407" in change.get("label", "") else "maintenance"

# [D-2] DAFPAM 90-803 para 4.5.2.1: A above 10%, B above 1%, C above 0.1%, D above 0.0001%, else E.
PROBABILITY = (
    (0.10, "A", "Frequent"),
    (0.01, "B", "Likely"),
    (0.001, "C", "Occasional"),
    (1e-6, "D", "Seldom"),
)
SEVERITY = {"I": "Catastrophic", "II": "Critical", "III": "Moderate", "IV": "Negligible"}
LEVELS = ("L", "M", "H", "EH")
LEVEL_NAMES = {"L": "Low", "M": "Medium", "H": "High", "EH": "Extremely high"}
# [D-3] Rows: severity I-IV. Columns: probability A-E. The standard joint risk assessment matrix.
MATRIX = {
    "I": ("EH", "EH", "H", "H", "M"),
    "II": ("EH", "H", "H", "M", "L"),
    "III": ("H", "M", "M", "L", "L"),
    "IV": ("M", "L", "L", "L", "L"),
}
COLUMNS = "ABCDE"

# [D-6] Severity follows what a lost sortie costs the mission that week. The joint severity
# definitions read: I Catastrophic, loss of the ability to accomplish the mission; II Critical,
# significantly degraded mission capability or unit readiness; III Moderate, degraded mission
# capability or unit readiness; IV Negligible, little or no adverse impact on mission capability.
# The unit picks the mission, and can set any hazard's severity itself.
MISSIONS = {
    "training": {
        "name": "Routine training week",
        "basis": "A missed training sortie is rescheduled, so one lost sortie has little or no adverse impact "
                 "(IV), and missing the week's requirement degrades readiness without failing a mission (III).",
        "severity": {"sortie_lost": "IV", "under_required": "III", "short_next_monday": "III",
                     "short_aircraft": "IV", "over_commit": "III", "backlog": "III"},
    },
    "readiness": {
        "name": "Exercise, inspection or upgrade deadline",
        "basis": "Sorties count toward a graded event or a deadline, so one lost sortie degrades readiness (III) "
                 "and missing the week's requirement degrades it significantly (II).",
        "severity": {"sortie_lost": "III", "under_required": "II", "short_next_monday": "III",
                     "short_aircraft": "III", "over_commit": "III", "backlog": "III"},
    },
    "tasked": {
        "name": "Tasked mission",
        "basis": "Each sortie fills a tasking, so one lost sortie significantly degrades the mission (II) "
                 "and missing the week's requirement means the tasking is not met (I).",
        "severity": {"sortie_lost": "II", "under_required": "I", "short_next_monday": "II",
                     "short_aircraft": "II", "over_commit": "III", "backlog": "II"},
    },
}
DEFAULT_MISSION = "training"
# [D-1] Suggested severity for each hazard: the routine training week's. The unit sets its own.
DEFAULT_SEVERITY = MISSIONS[DEFAULT_MISSION]["severity"]


# [D-6]
def severity_for(mission: str | None = None, severity: dict[str, str] | None = None) -> dict[str, str]:
    """Each hazard's severity: the mission's suggestion, with the unit's own choices on top."""
    out = dict(MISSIONS[mission or DEFAULT_MISSION]["severity"])
    out.update({k: v for k, v in (severity or {}).items() if k in out and v in SEVERITY})
    return out


def validate_risk(block: Any) -> list[str]:
    """Problems in a config's optional "risk" block: {"mission": ..., "severity": {hazard: "I".."IV"}}."""
    if block is None:
        return []
    if not isinstance(block, dict) or set(block) - {"mission", "severity"}:
        return ['risk may hold only "mission" and "severity"']
    errors = []
    if block.get("mission") is not None and block["mission"] not in MISSIONS:
        errors.append(f"risk.mission must be one of {', '.join(MISSIONS)}")
    sev = block.get("severity")
    if sev is not None:
        if not isinstance(sev, dict):
            errors.append("risk.severity must map hazards to I, II, III or IV")
        else:
            errors += [f"Unknown hazard: risk.severity.{k}" for k in sev if k not in DEFAULT_SEVERITY]
            errors += [f"risk.severity.{k} must be I, II, III or IV" for k, v in sev.items()
                       if k in DEFAULT_SEVERITY and v not in SEVERITY]
    return errors


# [D-2]
def probability_category(share: float) -> str:
    """The DAFPAM 90-803 category for a share of weeks."""
    for floor, letter, _ in PROBABILITY:
        if share > floor:
            return letter
    return "E"


# [D-3]
def risk_level(severity: str, category: str) -> str:
    return MATRIX[severity][COLUMNS.index(category)]


# [D-5]
def exposure(share: float, weeks: int = WEEKS_A_YEAR) -> float:
    """Chance a weekly hazard happens at least once in `weeks` independent weeks."""
    return 1 - (1 - share) ** weeks


# [D-1]
def hazards(metrics: dict[str, Any]) -> list[dict[str, Any]]:
    """Each way a week can fail, with the share of simulated weeks it happened in."""
    c = metrics["components"]
    required = metrics["plan"]["required_sorties"]
    target = metrics["recovery"]["target"]
    rows = [
        ("sortie_lost", "A planned sortie is not flown", 1 - c["every_day_flown"], True),
        ("under_required", f"Fewer than {required} sorties fly in the week", 1 - c["meets_required_sorties"], True),
        ("short_next_monday", f"Fewer than {target} aircraft ready next Monday", metrics["recovery"]["share_short"], True),
        ("short_aircraft", "A day starts short of aircraft for lines and spares", 1 - c.get("aircraft_ready_every_day", 1.0), True),
        ("over_commit", "A day is planned above commit", 1 - c.get("plan_within_commit", 1.0), False),
        ("backlog", "Repair backlog over the limit", 1 - c.get("backlog_within_limit", 1.0), False),
    ]
    # rounded so 1 - 0.99 counts as exactly 1%, not just above it
    return [{"id": key, "label": label, "share": max(0.0, round(share, 12)), "always": always} for key, label, share, always in rows]


def _assess(metrics: dict[str, Any], severity: dict[str, str]) -> dict[str, Any]:
    out = {}
    for h in hazards(metrics):
        sev = severity[h["id"]]
        cat = probability_category(h["share"])
        out[h["id"]] = {**h, "severity": sev, "category": cat, "level": risk_level(sev, cat),
                        "year": exposure(h["share"])}
    return out


def overall(levels: list[str]) -> str:
    return max(levels, key=LEVELS.index) if levels else "L"


# [D-4]
def recommend(rows: list[dict[str, Any]], bar: float = BAR, spares_available: int | None = None) -> tuple[dict[str, Any] | None, str]:
    """The change to recommend, and why, following the escalation order.

    Among the changes that clearly help: the earliest step of the escalation order that has a
    change clearing the bar, and within it the largest gain. Within 2407 adds, the change that
    needs an add in the fewest weeks comes first, so spares carry what they can before adds do.
    When no change clears the bar, the largest gain at the earliest step that helps.
    """
    helping = [r for r in rows if r["helps"]]
    if not helping:
        return None, ""
    reaching = [r for r in helping if r["probability_success"] >= bar]
    pool = reaching or helping
    step = min(ESCALATION.index(r["escalation"]) for r in pool)
    pool = [r for r in pool if ESCALATION.index(r["escalation"]) == step]
    if ESCALATION[step] == "adds":
        rec = min(pool, key=lambda r: (round(r["adds_share"], 3), -r["gain"]))
    else:
        rec = max(pool, key=lambda r: r["gain"])
    bar_pct = f"{bar * 100:.0f}%"
    cap = "" if spares_available is None else (
        " The unit can't generate spares, so adds carry the losses." if spares_available == 0
        else f" Spares are capped at {spares_available} a day, the most the unit can generate.")
    name = ESCALATION_NAMES[rec["escalation"]]
    if reaching and step == 0:
        why = f"The best schedule change that clears the {bar_pct} bar, so no spares or 2407 adds are needed."
    elif reaching and ESCALATION[step] == "maintenance":
        why = f"It clears the {bar_pct} bar without 2407 adds, which units keep as a last resort."
    elif reaching:
        why = f"No change without 2407 adds clears the {bar_pct} bar. Of those that do, this one leans on adds least.{cap}"
    elif ESCALATION[step] == "adds":
        why = f"No tested change clears the {bar_pct} bar, and only 2407 adds help.{cap}"
    else:
        why = f"No tested change clears the {bar_pct} bar. This is the largest gain from {name}, before 2407 adds."
    return rec, why


# [D-4]
def assess(base: dict[str, Any], changes: list[dict[str, Any]], severity: dict[str, str] | None = None,
           min_gain: float = 1.0, bar: float = BAR, spares_available: int | None = None,
           mission: str | None = None) -> dict[str, Any]:
    """Initial risk (the plan), each change's risk, and residual risk under the recommended change.

    base: the plan's metrics. changes: [{"label", "metrics", "cost"?, "group"?, "escalation"?}], where
    group is the paired-seed verdict (L-4) when known, otherwise a gain of at least min_gain points
    counts as helping. The recommended change follows the escalation order (see recommend).
    mission and severity set each hazard's severity [D-6]; they never change the recommendation.
    """
    mission = mission or DEFAULT_MISSION
    unit = {k: v for k, v in (severity or {}).items() if k in DEFAULT_SEVERITY and v in SEVERITY}
    severity = severity_for(mission, unit)
    initial = _assess(base, severity)
    p0 = base["probability_success"]
    rows = []
    for ch in changes:
        gain = 100 * (ch["metrics"]["probability_success"] - p0)
        helps = ch.get("group") == "helps" if ch.get("group") else gain >= min_gain
        risk = _assess(ch["metrics"], severity)
        shown = [k for k, h in risk.items() if h["always"] or h["share"] > 0 or initial[k]["share"] > 0]
        reported = ch["metrics"].get("reported", {})
        rows.append({"label": ch["label"], "cost": ch.get("cost", ""), "gain": gain, "helps": helps,
                     "escalation": escalation(ch), "adds_share": reported.get("share_weeks_with_2407_adds", 0.0),
                     "recovery_target": ch["metrics"].get("recovery", {}).get("target"),
                     "probability_success": ch["metrics"]["probability_success"],
                     "overall": overall([risk[k]["level"] for k in shown]),
                     "hazards": {k: {f: risk[k][f] for f in ("share", "category", "level", "year")} for k in shown}})
    rec, why = recommend(rows, bar, spares_available)
    keys = [k for k, h in initial.items() if h["always"] or h["share"] > 0 or (rec and rec["hazards"].get(k, {}).get("share", 0) > 0)]
    table = []
    for k in keys:
        h = initial[k]
        row = {"id": k, "label": h["label"], "severity": h["severity"], "severity_name": SEVERITY[h["severity"]],
               "severity_set_by": "unit" if k in unit else "mission",
               "initial": {f: h[f] for f in ("share", "category", "level", "year")}}
        if rec:
            r = rec["hazards"].get(k) or {"share": 0.0, "category": "E", "level": risk_level(h["severity"], "E"), "year": 0.0}
            row["residual"] = r
            # [D-1] a change that adds committed aircraft raises next Monday's target, and its share is
            # measured against its own target, so the label names both
            t0, t1 = base.get("recovery", {}).get("target"), rec.get("recovery_target")
            if k == "short_next_monday" and t1 is not None and t0 is not None and t1 != t0:
                row["label"] = f"Too few aircraft ready next Monday ({t0} as written, {t1} with the change)"
        table.append(row)
    return {
        "matrix": {"rows": list(MATRIX), "columns": list(COLUMNS), "cells": MATRIX,
                   "severity": SEVERITY, "probability": [{"letter": l, "name": n, "above": f} for f, l, n in PROBABILITY]
                   + [{"letter": "E", "name": "Unlikely", "above": 0.0}]},
        "initial_overall": overall([r["initial"]["level"] for r in table]),
        "recommended": rec["label"] if rec else None,
        "recommended_reason": why,
        "escalation": list(ESCALATION),
        "residual_overall": overall([r["residual"]["level"] for r in table]) if rec else None,
        "hazards": table,
        "changes": rows,
        "weeks_a_year": WEEKS_A_YEAR,
        "mission": mission,
        "mission_name": MISSIONS[mission]["name"],
        "severity_basis": MISSIONS[mission]["basis"],
        "missions": {k: v["name"] for k, v in MISSIONS.items()},
    }


ADD_REFUSAL_SENSITIVITY = 0.25   # "if 1 add in 4 is refused"


# [S-4]
def add_refusal_check(config: dict[str, Any], plan_patch: dict[str, Any] | None, runs: int, seed: int) -> dict[str, Any] | None:
    """What the plan holds if 1 add in 4 is refused, when the plan relies on 2407 adds.

    plan_patch: the recommended change's patch, or None for the plan as written.
    Returns None when the plan doesn't allow adds.
    """
    from tps.L3_levers.sweep import apply_patch
    from tps.L4_evidence.runs import run_plan
    planned = apply_patch(config, plan_patch or {})
    if not planned.get("options", {}).get("allow_2407_adds"):
        return None
    with_adds = run_plan(planned, runs, seed, example_weeks=0)["metrics"]
    refused = apply_patch(planned, {"options": {"add_refusal_rate": ADD_REFUSAL_SENSITIVITY}})
    metrics = run_plan(refused, runs, seed, example_weeks=0)["metrics"]
    return {"refusal_rate": ADD_REFUSAL_SENSITIVITY, "runs": runs,
            "probability_success": with_adds["probability_success"],
            "probability_success_refused": metrics["probability_success"],
            "ci95_refused": [metrics["ci95_low"], metrics["ci95_high"]]}
