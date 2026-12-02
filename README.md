# Turn Pattern Sustainability

*How often can the fleet fly the weekly schedule?* Part of **[Decision Models](https://courtizy.github.io/)** by Jason C. Courtoy.

[![Test and publish](https://github.com/Courtizy/tps/actions/workflows/pages.yml/badge.svg)](https://github.com/Courtizy/tps/actions/workflows/pages.yml)
![Status: Live](https://img.shields.io/badge/status-live-2160B0)

**[Open the model](https://courtizy.github.io/tps/)** · [How the model works](docs/MODEL_LOGIC.md) · [Changelog](CHANGELOG.md)

A flying schedule that works on average can still fail most weeks. Turn Pattern Sustainability plays one unit's weekly flying schedule out thousands of times, with aircraft breaking, aborting and getting fixed at the unit's own rates. It reports how often the plan holds, which day runs tight, why sorties are lost, which change would fix it, and the risk before and after on the Air Force risk matrix, with a one-page decision brief to print. Everything runs in the browser, so no plan or result is sent to a server.

![Results: the share of simulated weeks that meet every requirement, the ways a week fails, and the 100-week grid](site/img/results.webp)

## At a glance

| | |
|---|---|
| **Answer it gives** | The share of simulated weeks that meet every requirement, the day most likely to fall short, the cause of each lost sortie, fixes ranked by effect with their trade-offs, and the risk of the plan and of each fix (DAFI 90-802 matrix) |
| **Method** | Monte Carlo at the level of each launch: breaks, ground aborts and fix times are drawn for every sortie, 10,000 seeded weeks per published example, and each suggested change tested on six paired seeds |
| **Data** | Synthetic units only on the public site: the 2-Go Unit (the site opens on it), plus 2-go, 3-go and 4-go examples. Real inputs stay on the user's own machine |
| **Engine** | Python, standard library only, seeded and reproducible. The same engine runs in the browser through Pyodide |
| **Tests** | Over 160 tests, including golden outputs with fixed seeds, a check that every rule in the model logic document is tagged in the code and covered by a test, and a proof that the fast engine matches a readable reference exactly |
| **Site** | Overview, Results and Method pages on GitHub Pages, plus a four-step Planner that runs the engine live in the browser, with guided tours and a phone layout. Each Results section has a Deeper dive with the analyst tools, and one button prints the decision brief |

<table>
<tr>
<td width="50%"><img src="site/img/change.webp" alt="What to change: each change tested on six seeds against the plan, with where it lands against the 85% bar and what it costs"></td>
<td width="50%"><img src="site/img/risk.webp" alt="Risk: each hazard on the Air Force risk matrix for the plan as written and with the best change"></td>
</tr>
<tr>
<td><sub>What to change: each fix runs on the same six seeds as the plan, grouped by whether it clearly helps, and listed with its trade-off.</sub></td>
<td><sub>Risk: each way a week fails as a hazard on the DAFI 90-802 matrix, before and with the best change. The same page prints as a one-page decision brief.</sub></td>
</tr>
<tr>
<td colspan="2"><img src="site/img/deeper.webp" alt="The sensitivity lab: sliders for MC, break, abort and fix rates rerun the plan in the browser"></td>
</tr>
<tr>
<td colspan="2"><sub>Deeper dive: the sensitivity lab reruns the plan as you move a rate, and draws that rate across its range.</sub></td>
</tr>
</table>

### Terms used below

- **Sortie:** one aircraft flight. A **go** is one wave of launches in a day; a 2-go unit launches twice a day.
- **Turn pattern:** how many sorties each go flies, day by day, Monday to Friday.
- **Spare:** an extra aircraft prepared to replace one that aborts on the ground.
- **2407 add:** an unplanned aircraft added to the schedule with approval (named after the form).
- **SUTE:** sorties per aircraft per day, the usual measure of flying tempo.

Personal project · public or synthetic data only · not endorsed by DoD or the U.S. Air Force.

## How the repo is built (two front doors)

| Folder | Door | Purpose |
| --- | --- | --- |
| `src/tps/` | both | The engine, standard library only, seeded. Layers: `L0_inputs/` (config, rules, tempo, presets), `L1_engine/` (simulation, replay), `L2_metrics/`, `L3_levers/` (fixes, pattern search, margins, sweeps), `L4_evidence/` (run records, backtesting). |
| `configs/public/` | public | Synthetic unit configs and the history template. |
| `scripts/export_site.py` | public | Runs the engine on every public preset, writes `site/data/*.json`, copies `brand/` into `site/brand/`, bundles the engine for the Planner. |
| `site/` | public | Overview · Results · Method (display the JSON only) and the Planner. |
| `.github/workflows/pages.yml` | public | test → export → publish, on every push to `main`. |
| `app/run_private.py` | private | The same engine and pages on your own inputs, on your own machine. |
| `private/` | private | Gitignored except its README and example. Personal-time data only. **Work data goes through official channels, never a repo.** |
| `brand/` | both | The Decision Models brand kit (identical across repos). |
| `docs/` | | `MODEL_LOGIC.md` (start here) and `REFERENCES.md`. |
| `tests/` | | One folder per layer, plus the golden outputs and the docs sync test. |

```bash
pip install -e ".[dev]"
pytest -q                                   # includes the golden outputs
python scripts/export_site.py               # build site/data
python -m http.server -d site 8000          # view at http://localhost:8000
python app/run_private.py --config private/inputs.json   # also backtests private/history.csv if present
```

**One results page, two data sources.** The Results tab and the Planner's full result read the same way, in five sections: the answer, why weeks fail, what to change, risk, and how sure. Each section ends in a **Deeper dive** with the analyst tools for that question (the sensitivity lab, sweeps, the two-lever map, the pattern explorer, watch a week, the outcome spread, seeds side by side). The Planner's run gets the same drawers, plus a Backtest and run history section. Public results are precomputed by `scripts/export_site.py` for every synthetic preset, so the public pages never run the engine; the Planner and the private door compute the same views live.

**Variant groups.** A unit that flies variants which can't stand in for each other lists them under `variant_groups`, each with its own aircraft and week; spares and 2407 adds stay inside each group, and Results name the bottleneck group. The synthetic Mixed-Variant Unit shows it. Rules V-1 to V-7 in `docs/MODEL_LOGIC.md`.

**Seasonality.** A config's optional `seasonality` block sets each month's rates, fix speed, holiday weeks and surges; the season strip shows how often the same weekly pattern holds in each month. In the planner, load your history in the backtest and use **Use these monthly rates as the season profile**. The public profile is synthetic. Rule R-7 in `docs/MODEL_LOGIC.md`.

Two guided tours show the engine's real numbers: the Results tour walks the sections and switches examples; the Planner tour runs the plan, adds a spare a day, shows the out-of-date state and opens the full result, then puts the plan back. ← → move, Esc closes.

The **Planner** runs the full engine (fixes, turn-pattern search, watch a week, backtesting) in the visitor's browser. Nothing is sent to a server, but it's a personal public site: use public or synthetic values only. Saving runs in the browser is opt-in, and one button clears everything the site stores.

## Describing your unit

Each config describes one unit's pattern. The synthetic examples are the 2-Go Unit (`configs/public/two_go_unit.json`, built from the original TPS defaults) and a 2-go, 3-go and 4-go week.

| Config field | What it sets |
| --- | --- |
| `options.go_profile` | `goes_per_day` (1–4), `sortie_hours`, and `turn_hours`. Launch and landing times follow from these, with the first launch at hour 0. |
| `options.fly_windows` | Optional. Each flying day's first launch and last land as clock times, like `{"Mon": ["0700", "2200"], "Fri": ["0700", "1600"]}`; a day left out takes the day before's window. A day that opens later gives overnight fixes more time. A window may close after midnight (`["1400", "0200"]`); those sorties count to the day they launch. A go landing after its window closes is a warning. Rules T-4 and T-5. |
| `rates.fix_windows` | Cumulative fix rates as `[{"hours": 4, "rate": 0.45}, ...]`. Any hours, rising. Not fixed within the longest window means down for the week. The older `fix_8hr_rate`/`fix_12hr_rate`/`fix_24hr_rate` fields still work. |
| `rules.first_day_fix_hours` | On the first flying day, fixes longer than this wait for the next day (8 by default). |
| `rules.standard_patterns` | Optional MAJCOM standard turn patterns, like `[[8, 6, 4], [6, 4]]`. When set, plans are checked against them and the sustainable-plan search tries only these. |
| `sute` | Deployed tempo from any figures you have: `possessed_aircraft`, `om_days`, `sorties`, `possessed_aircraft_days`, `sorties_per_om_day`, `avg_sorties_per_aircraft` (or `monthly_sorties_per_aircraft`), or `sute` itself. Any set that pins down the SUTE works; three independent figures recover aircraft, days, and sorties too. `surge_ceiling` is optional. Leave out `required_sorties` to set the weekly requirement from the tempo; `requirement_basis` chooses matching SUTE (`"sute"`, the default) or sorties per aircraft (`"per_aircraft"`). Results show both side by side. |

Every sortie launches and lands at home. With fly windows, a late go can land after midnight; it still counts to the day it launched. Off-station flying (mobility, bomber) is handled outside TPS by changing the aircraft available.

## Branding

The page uses the Decision Models brand kit in `brand/` (TPS is app 01: Air Force blue, "How often can the fleet fly the weekly schedule?"). `<html data-app="tps">` picks the app; the build copies `brand/css`, `icons` and `js` into the site. Dark is the default and light follows the device, with the Auto/Light/Dark switch forcing either. Page colors are aliases for the brand tokens (`site/styles.css`, top). Chart marks use the series colors, good and bad meanings use the status colors with a label, and the disclaimer footer appears on every page and printout. To change colors, edit `brand/palette.py` and follow `brand/README.md`.

## Page layout

Setup sections (weekly plan, how your unit flies, deployed tempo, rates, rules, how the week plays out) are collapsible; each shows a one-line summary when closed, and the weekly plan starts open. After a run, the setup folds into a single line with an **Edit plan** button so the results use the full width.

Deployed tempo takes three inputs: deployed aircraft (PAA), O&M days, and sorties. SUTE, aircraft days, sorties per O&M day, and average sorties per aircraft are calculated and shown. Configs that recorded other figures still load; their worked-out aircraft, days, and sorties appear greyed in the inputs.

## Backtesting against past weeks

The **Check the model against past weeks** section loads a history file (one row per flying day; see `configs/public/history_template.csv` or use **Download the template**). Each week is predicted from its planned schedule and the rates of the weeks before it, then compared with what happened: calibration by prediction band, a Brier accuracy score against always guessing the overall rate, sorties coverage, and day-level agreement. **Try with synthetic history** shows the whole flow on 60 weeks the model generates itself. Optional `planned_first_launch`, `planned_last_land`, `flown_first_launch` and `flown_last_land` columns time each week by its own fly windows; choose planned (tests the plan) or flown (tests the model) when you run it. The file is read in the browser and never uploaded. To backtest real history without it leaving your machine, save it as `private/history.csv` and run `app/run_private.py` (add `--times flown` for flown times); the private Method page then shows the backtest as Done locally. Rules B-1 to B-6 in `docs/MODEL_LOGIC.md`.

## Deeper dives: the analyst tools

The Results page and the Planner's full result lead with five sections. Each ends in a **Deeper dive** drawer with the tools for that question. Every chart reads out on hover, tap or keyboard and downloads as CSV or PNG.

| Section | Tools in its Deeper dive |
| --- | --- |
| 1 · The answer | Outcome spread (sorties flown, lost and ready next Monday, week by week); through the year (which months fall below the bar, why, and the cheapest change that clears it), when the config has seasons |
| 2 · Why weeks fail | Week anatomy (each day and go's miss share, spares used); watch a week, aircraft by aircraft |
| 3 · What to change | Sensitivity lab (sliders rerun the plan in the browser); rate sensitivity; an abort-rate sweep across the ways of covering losses; a break-rate by fix-speed map; the pattern explorer (every screened week shape, run any in the Planner) |
| 4 · Risk | Risk of each change on the DAFI 90-802 matrix |
| 5 · How sure | Six seeds side by side for each option; all the numbers; downloads and the notebook |

The same tools run in Python in `notebooks/deep_dive.ipynb`, on personal computers only: Python is usually not allowed on government computers. The Planner also has **Backtest and run history** below its result.

## Reading the results

| Section | Answers |
| --- | --- |
| Summary (printable on one page) | Will the plan hold up? Weakest day, weekly requirement, next-Monday readiness, and the best fix and sustainable pattern once tested. |
| Where the plan runs tight | Aircraft ready at each day's first go (middle 80% of weeks) against aircraft needed, each day's chance of missing its plan, sorties flown by go with turn success and sortie generation effectiveness, and daily SUTE (planned and flown) against the deployed target and surge ceiling. |
| Why sorties are lost | Each lost sortie traced to one cause: ground aborts used up the spares, no aircraft back in time for a turn, or the day started short. |
| What would fix it | Changes a planner can make, ranked by effect, each with its trade-off and overall risk level. All use the same seed as the run shown, so differences come from the change. When two changes help, they are also tested together. |
| Risk | The Air Force risk management view (DAFI 90-802, DAFPAM 90-803): each way a week fails as a hazard, its probability from the simulation, a suggested severity, and its level on the risk matrix for the plan as written and with the best change, plus how likely each is at least once a year. |
| Decision brief (one printed page) | For a Group Commander: the bottom line, the plan and up to two changes with their odds, cost and risk, one chart, why weeks fail, the risk matrix before and after, and how sure the numbers are. |
| Deeper dives | Under each Results section, the analyst tools, starting with a sensitivity lab whose sliders rerun the plan in the browser: outcome spread and the year (answer); week anatomy and watch a week (why); rate sensitivity, an abort-rate sweep against the other ways of covering losses, a break-rate by fix-speed map and the pattern explorer (change); risk of each change on the matrix (risk); six seeds side by side and downloads (how sure). Every chart reads on hover, tap or keyboard and downloads as CSV or PNG. The same tools run in Python in `notebooks/deep_dive.ipynb`, on personal computers only (Python is usually not allowed on government computers). |
| Watch a week | Replays any simulated week exactly: a board of what every MC aircraft did all week (zoom to any day), the week step by step, and the chain of events behind a failure. Offers a typical week, a typical failure, the worst week, and a recovery-only failure, or any week number. |
| Test turn patterns | Permutes Monday–Friday weeks in recognizable families (Flat Turns, Waterfall, Step-Down, Front-Loaded Push, Balanced Push, Recovery Valley, Midweek Spike, Multi-Spike, Sawtooth, Step-Up; Reverse Waterfall, Back-Loaded Push, and Compressed Surge are tested but diagnostic only), at the requirement or a band of weekly targets, with go splits stepped down or even. Every week runs on the same seed and the leaders are re-run at full length. The requirement check names the best pattern for the requirement and where it fails, or says none reaches the bar and gives the most the fleet sustains. |

## How results stay trustworthy

- Every run record stores the full config, its fingerprint, the model version, the build commit, and the seed.
- **Verify a run record** re-runs it in the browser and confirms the results are identical, or explains what differs.
- Comparisons derive each variation's seed from one main seed, so the whole comparison re-runs identically.
- `tests/L1_engine/test_engine_equivalence.py` proves the fast engine matches the readable reference exactly.

## Data

The page never sends plans or results to a server; everything runs in the browser, and history is kept in that browser only. The site is public, so the repo holds synthetic examples only. Enter real unit data only where your unit's rules allow it.
