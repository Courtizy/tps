"""Public front door: run the engine on configs/public and write what the site displays.

    python scripts/export_site.py [--runs 2000] [--seed 20261004] [--commit SHA] [--stamp]

Writes into site/ (the generated parts are gitignored):
  site/data/presets.json + site/data/preset_<id>.json   precomputed results for every public preset
  site/data/changelog.json                                CHANGELOG.md, for the Method page
  site/brand/                                             the brand kit's css, icons and js
  site/tps.zip, site/examples/                            the engine and public configs, for Run ▸
  site/build.json                                         model version, commit, build time
With --stamp, the page's files are tagged ?v=<commit> so browsers never show a stale copy (CI only:
it edits site/index.html and site/app.js in place).

app/run_private.py reuses export() to build the same pages from private inputs, on your own machine.
"""
from __future__ import annotations

import argparse
import json
import os
import re
import shutil
import subprocess
import sys
import zipfile
from datetime import datetime, timezone
from pathlib import Path
from statistics import median

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT / "src"))

from tps import run_plan  # noqa: E402
from tps.L0_inputs.presets import RECOVERY, SCENARIOS, scenario_config  # noqa: E402
from tps.L0_inputs.rules import RISK_BANDS  # noqa: E402
from tps.L0_inputs.schemas import load_scenario, validate_config  # noqa: E402
from tps.version import __version__  # noqa: E402

FLYING_STATUS = ((0.98, "good", "On track"), (0.90, "warning", "At risk"), (0.0, "critical", "Shortfall"))


def current_commit() -> str:
    if os.environ.get("GITHUB_SHA"):
        return os.environ["GITHUB_SHA"]
    try:
        return subprocess.check_output(["git", "rev-parse", "HEAD"], cwd=ROOT, text=True, stderr=subprocess.DEVNULL).strip()
    except (OSError, subprocess.CalledProcessError):
        return "local"


def day_status(p_met: float) -> tuple[str, str]:
    for floor, level, label in FLYING_STATUS:
        if p_met >= floor:
            return level, label
    return "critical", "Shortfall"


DEFAULT_UNIT = "two_go_unit"


def risk_of(m: dict) -> dict:
    """What a plan costs the fleet, in % of weeks [L-5]."""
    r = m["reported"]
    return {"adds_2407_per_week": r["mean_2407_adds_per_week"], "share_weeks_with_2407_adds": r["share_weeks_with_2407_adds"],
            "spares_flown_per_week": r["mean_spare_sorties_per_week"], "share_weeks_with_spare_flown": r["share_weeks_with_spare_flown"],
            "first_go_need": r["first_go_need"], "share_next_monday_short": r["share_next_monday_below_first_go"],
            "recovery_target": m["recovery"]["target"], "share_below_recovery_target": m["recovery"]["share_short"],
            "next_monday_ready_mean": m["distributions"]["next_monday_ready"]["mean"]}


def paired_fixes(config: dict, levers: list[dict], runs: int, known: dict | None = None) -> dict:
    """Each change against the plan on the same draws, over six seeds [L-3] [L-4].

    known: {(label or None, seed): probability_success} already run at these weeks (None = the plan itself),
    so the main seed's runs are not repeated. success_share gives exactly run_plan's probability_success."""
    from tps.L3_levers.paired import MARGIN, SEEDS, group, paired_interval
    from tps.L3_levers.sweep import apply_patch
    from tps.L4_evidence.runs import success_share
    known = known or {}
    p = lambda label, cfg, s: known[(label, s)] if (label, s) in known else success_share(cfg, runs, s)  # noqa: E731
    base = {s: p(None, config, s) for s in SEEDS}
    out = {}
    for lever in levers:
        changed = apply_patch(config, lever["patch"])
        deltas = [100 * (p(lever["label"], changed, s) - base[s]) for s in SEEDS]
        iv = paired_interval(deltas)
        out[lever["label"]] = {**iv, "deltas": deltas, "group": group(iv)}
    return {"seeds": list(SEEDS), "runs": runs, "margin": MARGIN, "baseline": [100 * base[s] for s in SEEDS], "fixes": out}


def short_change_name(label: str) -> str:
    """A change's name short enough for the hub and profile cards; a pair reads in escalation order."""
    rules = ((r"^Allow 2407 adds$", "2407 adds"), (r"^One more spare every day$", "1 spare a day"),
             (r"^One more spare on (\w+)$", r"1 spare on \1"), (r"^One more spare where commit allows$", "spares where commit allows"),
             (r"^One fewer sortie on (\w+)'s last go$", r"1 fewer sortie on \1"),
             (r"^Move one sortie from (\w+) go \d to (\w+) go \d$", r"move a sortie \1 to \2"))
    parts = []
    for part in label.split(" + "):
        group, _, inner = part.rpartition(": ")   # [V-7] a variant group's change: "Variant B: one more spare on Thu"
        part = inner[0].upper() + inner[1:] if group else part
        for pattern, repl in rules:
            if re.match(pattern, part):
                part = re.sub(pattern, repl, part)
                break
        parts.append(f"{group}: {part}" if group else part)
    parts.sort(key=lambda x: "2407" in x)   # adds last
    return ", then ".join(parts)


def insights_for(config: dict, record: dict, runs: int, seed: int, with_search: bool, paired_runs: int = 0,
                 with_season: bool = True) -> dict:
    """Everything the shared results views show, precomputed by the engine so the public page only displays it."""
    from tps.L0_inputs.seasonality import has_seasonality
    from tps.L3_levers.seasons import season_analysis
    from tps.L1_engine.replay import replay
    from tps.L3_levers.levers import build_levers, combined_lever, split_no_effect
    from tps.L3_levers.risk import assess
    from tps.L3_levers.sensitivity import INPUTS, break_even, describe
    from tps.L3_levers.sweep import apply_patch
    slim = lambda r: {"metrics": r["metrics"], "seed": r["seed"]}  # noqa: E731
    fixes = []
    for lever in build_levers(config, record["metrics"]):
        result = run_plan(apply_patch(config, lever["patch"]), runs, seed, example_weeks=0)
        fixes.append({**{k: v for k, v in lever.items() if k != "patch"}, "record": slim(result),
                      "risk": risk_of(result["metrics"])})
    fixes, no_effect = split_no_effect(fixes, record["metrics"])   # [L-7] changes that moved no week aren't ranked
    dropped = {d["label"] for d in no_effect}
    margins = []
    for name in INPUTS:
        m = break_even(config, name, seed, min(1000, runs), 0.85)
        m["sentence"] = describe(m)
        margins.append(m)
    replays = {}
    for key, week in (record.get("replay_weeks") or {}).items():
        if week is not None and str(week) not in replays:
            r = replay(config, seed, week)
            r.pop("events", None)
            replays[str(week)] = r
    paired = None
    if paired_runs:
        levers = [lv for lv in build_levers(config, record["metrics"]) if lv["kind"] != "baseline" and lv["label"] not in dropped]
        known = {}
        if paired_runs == runs:   # the record and the fixes above already ran the main seed at these weeks
            known[(None, seed)] = record["metrics"]["probability_success"]
            known.update({(f["label"], seed): f["record"]["metrics"]["probability_success"] for f in fixes})
        paired = paired_fixes(config, levers, paired_runs, known)
        for fix in fixes:
            fix["paired"] = paired["fixes"].get(fix["label"])
    # [L-6] the two changes that help most, made together
    levers_all = [lv for lv in build_levers(config, record["metrics"]) if lv["label"] not in dropped]
    base_p = record["metrics"]["probability_success"]
    gains = {f["label"]: (f["paired"]["mean"] if f.get("paired") else 100 * (f["record"]["metrics"]["probability_success"] - base_p))
             for f in fixes if f["kind"] != "baseline"}
    combo = combined_lever(levers_all, gains)
    if combo:
        result = run_plan(apply_patch(config, combo["patch"]), runs, seed, example_weeks=0)
        entry = {**{k: v for k, v in combo.items() if k != "patch"}, "record": slim(result), "risk": risk_of(result["metrics"])}
        if paired:
            from tps.L3_levers.paired import SEEDS
            known = {(None, s): b / 100 for s, b in zip(SEEDS, paired["baseline"])}   # the plan already ran on each seed
            if paired_runs == runs:
                known[(combo["label"], seed)] = result["metrics"]["probability_success"]
            extra = paired_fixes(config, [combo], paired_runs, known)
            paired["fixes"].update(extra["fixes"])
            entry["paired"] = extra["fixes"].get(combo["label"])
        fixes.append(entry)
    # [D-4] initial and residual risk, and the recommendation in escalation order
    risk = assess(record["metrics"], [{"label": f["label"], "metrics": f["record"]["metrics"], "cost": f.get("cost", ""),
                                       "group": (f.get("paired") or {}).get("group"), "escalation": f.get("escalation")}
                                      for f in fixes if f["kind"] != "baseline"],
                  spares_available=config.get("rules", {}).get("spares_available"),
                  mission=config.get("risk", {}).get("mission"), severity=config.get("risk", {}).get("severity"))
    risk["recommended_name"] = short_change_name(risk["recommended"]) if risk["recommended"] else None
    from tps.L3_levers.risk import add_refusal_check
    rec_patch = {lv["label"]: lv["patch"] for lv in levers_all + ([combo] if combo else [])}.get(risk["recommended"])
    risk["add_refused"] = add_refusal_check(config, rec_patch, runs, seed)   # [S-4]
    from tps.L3_levers.deeper import deeper_dive
    deeper = deeper_dive(config, seed, min(2000, runs), runs)   # [K-1] to [K-4], for the Results deeper dives
    season = None
    if with_season and has_seasonality(config):   # [R-8] months judged with the recommended change, as Results recommends it
        patches = {lv["label"]: lv["patch"] for lv in levers_all + ([combo] if combo else [])}
        rec = risk.get("recommended")
        season = season_analysis(config, min(1000, runs), seed, plan_patch=patches.get(rec),
                                 plan_label=(risk.get("recommended_name") or rec) if rec in patches else None)
    out = {"fixes": fixes, "no_effect": no_effect, "margins": margins, "replays": replays, "paired": paired, "risk": risk, "deeper": deeper,
           "season": season, "search": None}
    if with_search and "variant_groups" not in config:   # the pattern search moves a pooled fleet's lines only
        from tps.L3_levers.patterns import analyze, generate
        from tps.L3_levers.sweep import plan_sweep
        gen = generate(config, budget=90, seed=seed)
        jobs = plan_sweep(config, gen["candidates"], seed)["jobs"]
        screen = min(500, runs)
        results = []
        for cand, job in zip(gen["candidates"], jobs):
            met = run_plan(job["config"], screen, seed, example_weeks=0)["metrics"]
            # the schedule alone, so the pattern explorer can load it into the Planner against the real requirement
            results.append({**{k: v for k, v in cand.items() if k != "patch"}, "schedule_patch": cand["patch"]["schedule"],
                            "index": job["index"], "metrics": met, "confirmed": False})
        # Today's plan is the full run itself, and the leaders are rerun at full length on the same seed,
        # so the shapes the explorer names are compared with today on the same weeks [P-5].
        for r in results:
            if r.get("is_current"):
                r.update(metrics=record["metrics"], confirmed=True)
        analysis = analyze(config, results, 0.85)
        for i in analysis["confirm"]:
            results[i].update(metrics=run_plan(jobs[i]["config"], runs, seed, example_weeks=0)["metrics"], confirmed=True)
        analysis = analyze(config, results, 0.85)
        # [P-8] the capacity the Results page states must rest on a full-length run, not the screen
        for _ in range(3):
            top = (analysis.get("max_sustained") or {}).get("best")
            if not top or top["confirmed"]:
                break
            i = top["index"]
            results[i].update(metrics=run_plan(jobs[i]["config"], runs, seed, example_weeks=0)["metrics"], confirmed=True)
            analysis = analyze(config, results, 0.85)
        out["search"] = {"analysis": analysis, "screenWeeks": screen, "confirmWeeks": runs,
                         "spares": config.get("rules", {}).get("spare_rate", 0) or 0,
                         "adds": bool(config.get("options", {}).get("allow_2407_adds")),
                         "results": [{**{k: v for k, v in r.items() if k != "metrics"}, "record": {"metrics": {
                             "probability_success": r["metrics"]["probability_success"]}}} for r in results]}
    return out


def preset_result(unit_id: str, base: dict, scenario: str, recovery: str, runs: int, seed: int, stamp: dict,
                  paired_runs: int = 0) -> dict:
    """One preset, run by the engine, in the JSON shape the Results page reads."""
    config = scenario_config(base, scenario, recovery)
    full = run_plan(config, runs, seed)
    record = full
    m = record["metrics"]
    sc = load_scenario(config)
    days = []
    for d in [d for d in sc.rules.flying_days if d in m["daily"]]:
        daily = m["daily"][d]
        p_met = 1 - daily["share_missing_schedule"]
        level, label = day_status(p_met)
        days.append({"day": d, "sorties_planned": sc.schedule[d].daily_sorties, "needed": daily["aircraft_needed"],
                     "p_day_met": p_met, "available_p10": daily["ready_p10"], "available_p50": daily["ready_p50"],
                     "available_p90": daily["ready_p90"], "status": level, "status_label": label})
    nm = m["distributions"]["next_monday_ready"]
    p_rec = 1 - m["recovery"]["share_short"]
    level, label = day_status(p_rec)
    days.append({"day": "Next Mon", "sorties_planned": 0, "needed": m["recovery"]["target"], "p_day_met": p_rec,
                 "available_p10": nm["p10"], "available_p50": nm["p50"], "available_p90": nm["p90"],
                 "status": level, "status_label": label})
    weakest = min(days, key=lambda r: r["p_day_met"])
    rates = config["rates"]
    windows = rates.get("fix_windows") or [{"hours": h, "rate": rates[k]} for k, h in
                                           (("fix_8hr_rate", 8), ("fix_12hr_rate", 12), ("fix_24hr_rate", 24)) if k in rates]
    return {
        "id": f"{unit_id}__{scenario}__{recovery}",
        "unit": unit_id, "unit_name": base.get("name", unit_id),
        "scenario": scenario, "scenario_label": SCENARIOS[scenario][0], "scenario_note": SCENARIOS[scenario][1],
        "recovery": recovery, "recovery_label": RECOVERY[recovery][0], "recovery_note": RECOVERY[recovery][1],
        "variant_groups": [{"name": g.name, "pai": g.scenario.inventory.pai, "required_sorties": g.required_sorties,
                            "weekly_sorties": sum(g.scenario.schedule[d].daily_sorties for d in sc.rules.flying_days)}
                           for g in sc.groups] or None,
        "simulation": {
            "runs": runs, "runs_used": m["iterations"], "seed": seed,
            "inputs": {
                "pai": sc.inventory.pai, "mc_rate": rates["mc_rate"], "break_rate": rates["break_rate"],
                "ground_abort_rate": rates["ground_abort_rate"], "fix_windows": windows,
                "commit_rate": sc.rules.commit_rate, "spare_rate": sc.rules.spare_rate,
                "goes_per_day": sc.goes_per_day, "weekly_sorties": m["plan"]["planned_sorties"],
                "required_sorties": m["plan"]["required_sorties"],
                "weekend_hours": config.get("options", {}).get("weekend_coverage_hours", {}),
                "fleet_flex": recovery == "flex",
            },
        },
        "kpis": {
            "weeks_meeting_every_requirement": m["probability_success"],
            "ci95": [m["ci95_low"], m["ci95_high"]],
            "sortie_compliance": m["goes"]["sortie_generation_effectiveness"],
            "available_median": median(r["available_p50"] for r in days[:-1]) if len(days) > 1 else None,
            "ready_next_monday_median": nm["p50"], "recovery_target": m["recovery"]["target"],
            "adds_2407_per_week": m["reported"]["mean_2407_adds_per_week"],
        },
        "risk": risk_of(m),
        "binding": {"day": weakest["day"], "p_day_met": weakest["p_day_met"],
                    "requirement": "recovery next Monday" if weakest["day"] == "Next Mon" else "every planned sortie"},
        "summary": m["summary_text"],
        "days": days,
        "record": full,
        # [R-8] the seasons on the baseline week only: surge and short-staffed weeks would stack on each month's
        # own surge and slow fixes, and the analysis on every preset doesn't fit the deploy's time limit
        "insights": insights_for(config, full, runs, seed, with_search=True,
                                 paired_runs=paired_runs, with_season=scenario == "baseline"),
        **stamp,
    }


def parse_changelog(text: str) -> list[dict]:
    """'## [0.10.0] - 2026-10-04' headings with '- ' bullets under each."""
    entries, current = [], None
    for line in text.splitlines():
        head = re.match(r"^## \[([^\]]+)\]\s*-\s*(\S+)", line)
        if head:
            current = {"version": head.group(1), "date": head.group(2), "changes": []}
            entries.append(current)
        elif current and line.startswith("- "):
            current["changes"].append(line[2:].strip())
    return entries


def export(configs: list[Path], out: Path, runs: int, seed: int, commit: str, include_engine: bool = True,
           example_runs: int = 0, paired_runs: int = 0) -> dict:
    """example_runs and paired_runs: weeks for the default unit's baseline presets (the example the site opens
    on), and for the six-seed paired test of each change on them. 0 uses runs, and skips the paired test."""
    built_at = datetime.now(timezone.utc).isoformat(timespec="seconds")
    stamp = {"generated_at": built_at, "model_version": __version__, "commit": commit}
    out.mkdir(parents=True, exist_ok=True)
    for part in ("css", "icons", "js"):
        if (ROOT / "brand" / part).exists():
            shutil.rmtree(out / "brand" / part, ignore_errors=True)
            shutil.copytree(ROOT / "brand" / part, out / "brand" / part)
    (out / ".nojekyll").write_text("")

    units = []
    for path in configs:
        config = json.loads(path.read_text(encoding="utf-8"))
        errors = validate_config(config)
        if errors:
            raise SystemExit(f"{path.name} is not a valid config:\n  " + "\n  ".join(errors))
        units.append((path.stem, config))

    data = out / "data"
    shutil.rmtree(data, ignore_errors=True)
    data.mkdir()
    index = {"units": [{"id": u, "name": c.get("name", u)} for u, c in units],
             "scenarios": [{"id": k, "label": v[0], "note": v[1]} for k, v in SCENARIOS.items()],
             "recovery": [{"id": k, "label": v[0], "note": v[1]} for k, v in RECOVERY.items()],
             "risk_bands": [{"floor": floor, "name": name} for floor, name in RISK_BANDS],
             "default": None, "presets": [], **stamp}
    tasks = []
    for unit_id, config in units:
        for scenario in SCENARIOS:
            for recovery in RECOVERY:
                lead = unit_id == DEFAULT_UNIT and scenario == "baseline"
                tasks.append((unit_id, config, scenario, recovery, (example_runs or runs) if lead else runs, seed,
                              stamp, paired_runs if lead else 0))
    # Presets are independent and seeded, so running them in parallel writes the same files. Longest first.
    from concurrent.futures import ProcessPoolExecutor
    order = sorted(range(len(tasks)), key=lambda i: -(tasks[i][4] * (1 + 6 * bool(tasks[i][7]))))
    with ProcessPoolExecutor(max_workers=int(os.environ.get("TPS_EXPORT_JOBS", os.cpu_count() or 1))) as pool:
        futures = {i: pool.submit(preset_result, *tasks[i][:7], paired_runs=tasks[i][7]) for i in order}
        for i, task in enumerate(tasks):   # collected in the original order, so presets.json is unchanged
            result = futures[i].result()
            unit_id, _, scenario, recovery = task[:4]
            (data / f"preset_{result['id']}.json").write_text(json.dumps(result, separators=(",", ":")) + "\n")
            index["presets"].append({"id": result["id"], "unit": unit_id, "scenario": scenario, "recovery": recovery,
                                     "weeks_meeting_every_requirement": result["kpis"]["weeks_meeting_every_requirement"]})
    preferred = [p for p in index["presets"] if p["scenario"] == "baseline" and p["recovery"] == "spares"]
    index["default"] = next((p["id"] for p in preferred if p["unit"] == DEFAULT_UNIT), preferred[0]["id"] if preferred else None)
    (data / "presets.json").write_text(json.dumps(index, indent=1) + "\n")
    changelog = ROOT / "CHANGELOG.md"
    entries = parse_changelog(changelog.read_text(encoding="utf-8")) if changelog.exists() else []
    (data / "changelog.json").write_text(json.dumps(entries, indent=1) + "\n")
    (data / "backtest.json").write_text("null\n")   # the public site has no backtest [B-6]; the private door overwrites this

    if include_engine:   # what Run ▸ needs: the engine for Pyodide and the public configs
        bundle_stamp = f'"""Build stamp written by scripts/export_site.py."""\nCOMMIT = {commit!r}\nBUILT_AT = {built_at!r}\n'
        with zipfile.ZipFile(out / "tps.zip", "w", zipfile.ZIP_DEFLATED) as bundle:
            package = ROOT / "src" / "tps"
            for path in sorted(package.rglob("*.py")):
                arcname = "tps/" + path.relative_to(package).as_posix()
                bundle.writestr(arcname, bundle_stamp if arcname == "tps/_build.py" else path.read_text(encoding="utf-8"))
        examples = out / "examples"
        shutil.rmtree(examples, ignore_errors=True)
        examples.mkdir()
        for unit_id, config in units:
            (examples / f"{unit_id}.json").write_text(json.dumps(config, indent=2) + "\n")
        # The Planner's form edits one pooled fleet, so a config with variant groups isn't offered there yet.
        (examples / "index.json").write_text(json.dumps([{"file": f"{u}.json", "name": c.get("name", u)} for u, c in units
                                                         if "variant_groups" not in c], indent=2) + "\n")
        template = ROOT / "configs" / "public" / "history_template.csv"
        if template.exists():
            shutil.copy(template, examples / "history_template.csv")
    (out / "build.json").write_text(json.dumps({"model_version": __version__, "build_commit": commit, "built_at": built_at}, indent=2) + "\n")
    return index


def stamp_files(out: Path, commit: str) -> None:
    """Tag what the page loads with the commit, so a new deploy is never hidden by the browser cache."""
    tag = "".join(ch for ch in commit if ch.isalnum())[:12] or "dev"
    index = out / "index.html"
    html = index.read_text(encoding="utf-8")
    for ref in ('href="brand/css/brand.css"', 'href="styles.css"', 'src="app.js"', 'src="deeper.js"', 'src="results.js"', 'src="planner.js"', 'src="site.js"', 'src="tour.js"'):
        html = html.replace(ref, ref[:-1] + f'?v={tag}"')
    index.write_text(html, encoding="utf-8")
    app = out / "app.js"
    app.write_text(app.read_text(encoding="utf-8").replace('new Worker("worker.js")', f'new Worker("worker.js?v={tag}")'), encoding="utf-8")


def main() -> int:
    parser = argparse.ArgumentParser()
    parser.add_argument("--runs", type=int, default=2000)
    parser.add_argument("--seed", type=int, default=20261004)
    parser.add_argument("--example-runs", type=int, default=10000, help="weeks for the example the site opens on")
    parser.add_argument("--paired-runs", type=int, default=10000, help="weeks per seed in the six-seed test of each change")
    parser.add_argument("--commit", default=None)
    parser.add_argument("--stamp", action="store_true", help="tag page files with ?v=<commit> (CI)")
    args = parser.parse_args()
    commit = args.commit or current_commit()
    configs = sorted(p for p in (ROOT / "configs" / "public").glob("*.json"))
    index = export(configs, ROOT / "site", args.runs, args.seed, commit,
                   example_runs=args.example_runs, paired_runs=args.paired_runs)
    if args.stamp:
        stamp_files(ROOT / "site", commit)
    print(f"Exported {len(index['presets'])} presets to site/data (model {__version__}, commit {commit[:7]})")
    return 0


if __name__ == "__main__":
    sys.exit(main())
