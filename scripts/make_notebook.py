"""Write notebooks/deep_dive.ipynb: the Results deeper dives in Python, for a personal computer.

Run: python scripts/make_notebook.py
The notebook only calls the engine; it holds no model math of its own.
"""
from __future__ import annotations

import json
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]

WARNING = """> **⚠ Personal computers only.** Python is usually not allowed on government computers. Run this notebook on a personal machine, with public or synthetic inputs only. Never load a unit's actual schedule, readiness figures or nonpublic TTPs. Everything here is also on the site, under each Results section's **Deeper dive**, with CSV and PNG downloads that open on any computer."""

CELLS: list[tuple[str, str]] = [
    ("markdown", "# Turn Pattern Sustainability: deeper dive\n\nThe same analyst tools as the site's Results deeper dives, run on the published synthetic example.\n\n" + WARNING),
    ("markdown", "## Setup\n\nFrom the repository root, once: `pip install -e \".[dev]\" matplotlib`."),
    ("code", """import json
from pathlib import Path

import matplotlib.pyplot as plt

from tps.L0_inputs.presets import scenario_config
from tps.L4_evidence.runs import run_plan
from tps.L3_levers.deeper import deeper_dive, lab, two_lever_grid
from tps.L3_levers.levers import build_levers
from tps.L3_levers.risk import assess
from tps.L3_levers.sweep import apply_patch

ROOT = Path.cwd() if (Path.cwd() / "configs").exists() else Path.cwd().parent
base = json.loads((ROOT / "configs/public/two_go_unit.json").read_text())
config = scenario_config(base, "baseline", "spares")   # synthetic 2-Go Unit, no spares scheduled
SEED, WEEKS = 20261004, 10_000
BAR = 0.85"""),
    ("markdown", "## 1 · The answer"),
    ("code", """run = run_plan(config, WEEKS, SEED, example_weeks=0)
m = run["metrics"]
print(f"{m['probability_success']:.1%} of {WEEKS:,} weeks meet every requirement "
      f"(95% range {m['ci95_low']:.1%} to {m['ci95_high']:.1%})")"""),
    ("code", """dd = deeper_dive(config, SEED, 2000, WEEKS)   # about 10 seconds
spread = dd["spread"]
fig, axes = plt.subplots(1, 3, figsize=(12, 3))
for ax, (key, title) in zip(axes, [("flown", "Sorties flown a week"), ("lost", "Lost sorties a week"), ("ready", "Ready next Monday")]):
    xs, ns = zip(*spread[key])
    ax.bar(xs, [n / spread["weeks"] for n in ns])
    ax.set_title(title)
axes[0].set_ylabel("Share of weeks")
plt.tight_layout()"""),
    ("markdown", "## 3 · What to change\n\nEach input a step worse and a step better [K-1], ground aborts across a range [K-2], and break rate against fix speed [K-3]. Every trial runs on the plan's seed, so two trials differ only by the input."),
    ("code", """s = dd["sensitivity"]
rows = s["rows"][::-1]
fig, ax = plt.subplots(figsize=(8, 3))
for i, r in enumerate(rows):
    lo, hi = min(r["at_lo"], r["at_hi"]), max(r["at_lo"], r["at_hi"])
    ax.barh(i, s["base"] - lo, left=lo, color="tab:orange")
    ax.barh(i, hi - s["base"], left=s["base"], color="tab:blue")
ax.axvline(s["base"], color="k"); ax.axvline(BAR, color="goldenrod", ls="--")
ax.set_yticks(range(len(rows)), [r["label"] for r in rows]); ax.set_xlabel("Share of weeks that hold")
ax.set_title("Rate sensitivity: orange a step worse, blue a step better")"""),
    ("code", """sw, g = dd["sweep"], two_lever_grid(config, SEED, 2000)
fig, (a, b) = plt.subplots(1, 2, figsize=(12, 4))
a.plot([x * 100 for x in sw["x"]], sw["y"]); a.axhline(BAR, color="goldenrod", ls="--"); a.axvline(sw["now"] * 100, color="k", ls=":")
a.set_xlabel("Ground abort rate (%)"); a.set_ylabel("Share of weeks that hold"); a.set_title("Sweep one input")
im = b.imshow(g["z"], cmap="Blues", vmin=0, vmax=1, aspect="auto")
b.set_xticks(range(len(g["fix"])), [f"{f:.0%}" for f in g["fix"]]); b.set_yticks(range(len(g["break"])), [f"{x:.0%}" for x in g["break"]])
b.set_xlabel("Fix speed, share of today"); b.set_ylabel("Break rate"); b.set_title("Two-lever map")
for i, row in enumerate(g["z"]):
    for j, v in enumerate(row):
        b.text(j, i, f"{v:.0%}", ha="center", va="center", color="white" if v > 0.55 else "black", fontsize=8)
plt.tight_layout()"""),
    ("markdown", "### Sensitivity lab [K-5]\n\nSet several rates at once. `fix_speed` is a share of today's fix rates."),
    ("code", """out = lab(config, {"fix_speed": 1.2, "ground_abort_rate": 0.05}, SEED, 2000, curve="fix_speed")
print(f"{out['success']:.1%} of weeks hold with these rates (plan as run {m['probability_success']:.1%})")
plt.plot(out["curve"]["x"], out["curve"]["y"], marker="o"); plt.axhline(BAR, color="goldenrod", ls="--")
plt.xlabel("Fix speed, share of today"); plt.ylabel("Share of weeks that hold")"""),
    ("markdown", "## 4 · Risk\n\nEach change the model tests, run on the same seed, then the Air Force risk matrix for the plan and each change (DAFI 90-802, DAFPAM 90-803). Severities are suggestions; the unit sets them."),
    ("code", """levers = build_levers(config, m)
changes = []
for lever in levers:
    if lever.get("kind") == "baseline":
        continue
    r = run_plan(apply_patch(config, lever["patch"]), 2000, SEED, example_weeks=0)
    changes.append({"label": lever["label"], "metrics": r["metrics"], "cost": lever.get("cost")})
risk = assess(m, changes)
print("Initial risk:", risk["initial_overall"], "| recommended:", risk["recommended"], "| residual:", risk["residual_overall"])
for c in sorted(risk["changes"], key=lambda c: -c["gain"]):
    print(f"{c['label']:45s} {c['probability_success']:6.1%}  {c['gain']:+6.1f} pts  risk {c['overall']}")"""),
]


def notebook() -> dict:
    cells = []
    for kind, text in CELLS:
        cell = {"cell_type": kind, "metadata": {}, "source": text.splitlines(keepends=True)}
        if kind == "code":
            cell.update(execution_count=None, outputs=[])
        cells.append(cell)
    return {"cells": cells, "metadata": {"kernelspec": {"display_name": "Python 3", "language": "python", "name": "python3"},
                                        "language_info": {"name": "python"}}, "nbformat": 4, "nbformat_minor": 5}


def code_cells() -> list[str]:
    return [text for kind, text in CELLS if kind == "code"]


if __name__ == "__main__":
    out = ROOT / "notebooks" / "deep_dive.ipynb"
    out.parent.mkdir(exist_ok=True)
    out.write_text(json.dumps(notebook(), indent=1, ensure_ascii=False) + "\n", encoding="utf-8")
    print(f"wrote {out.relative_to(ROOT)}")
