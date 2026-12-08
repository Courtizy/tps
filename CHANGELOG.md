# Changelog

All notable changes to Turn Pattern Sustainability. Versions follow semantic versioning; dates are when each version was built.

## [Unreleased]

## [0.25.0] - 2026-12-08
- **The best week this unit can fly.** The pattern search has its own Results section, third, after Why weeks fail. It states the unit's capacity, meaning the most sorties a week whose best tested shape holds 85% with today's spares and 2407 setting. That shape is always rerun at full length before it is quoted. In a local export at 4,000 weeks, the 2-Go Unit with 2407 adds sustains 31 sorties a week (5x2-5x2-4x2-3x2-4x2, 91%), against 24 required. With no spares, no size from 18 to 35 holds 85%, and the section says shape alone can't close that gap. The section compares the best shape at today's total with today's plan and gives where each one fails. A trade-off table shows today and each size's best shape: sorties, share of weeks that hold, sorties flown, share of weeks short next Monday, and spares and adds a week, with a one-line meaning for each family. The explorer moves into this section's Deeper dive. What to change, Risk and How sure become sections 4 to 6. [P-8]
- **Limits on 2407 adds, and what a refused add costs.** Two optional settings, both off by default: the most adds a week, and the share of add requests refused (Planner step 4). When the recommended plan relies on adds, What to change and the brief show what it holds if 1 add in 4 is refused. In the same export, the 2-Go Unit with adds drops from 97% to 70% of weeks. [S-4]
- **Later goes can break more.** An optional "last go breaks" factor makes each day's last go break that many times as often as earlier goes. The week's expected breaks stay the same; only where they land moves. This follows LMI's finding that removals after the day's last sortie run about 3× earlier ones. At 1 (the default) every published number is unchanged. On the 2-Go Unit a factor of 3 raises the hold rate slightly (24.8% to 27.4%), because fewer first-go breaks cost fewer turns. [E-6]
- **Four drawers removed.** Week anatomy repeated the day strip. The two-lever map restated the one-rate break-even. Risk of each change repeated the matrix and the change list. Compare runs was analyst QA that the brief already summarizes. The two-lever map stays in the notebook.

## [0.24.0] - 2026-12-07
- **The headline shows sorties beside the week share.** Under "25.5% of simulated weeks meet every requirement" the answer now says how many of the planned sorties fly in an average week and how many are lost (2-Go Unit: 24.7 of 26, 1.3 lost). The 85% bar says where it comes from: a set target carried over from the original TPS, not a published Air Force standard.
- **The headline range is labeled as simulation noise.** It reads "Simulation noise only: 24 to 27% with these inputs exactly", in whole percents, and points to the sensitivity lab for the bigger uncertainty, the input rates. The Planner and the How sure section use the same label.
- **Changes that move no week aren't ranked.** Weekend recovery at 8, 12 and 24 hours showed 0.0 on every run of the 2-Go Unit, which read as "weekend shifts don't help". A change whose run gives the plan's result on every measure, on the same seed, is now set aside, kept out of the pairing, the combined change and the recommendation, and listed in one line with the reason. [L-7]
- **Method: where TPS comes from, and fuller limits.** A new "Where it comes from" section places TPS after RAND's LCOM, the Sortie Generation Rate model and the AFIT sortie-generation theses, separates it from spares models such as METRIC and LMI's similarly named Aircraft Sustainability Model, and says the backtest hasn't been run on real history in public. Limits now lists what the model leaves out and which way each gap leans: breaks at one rate for every go (LMI found late-go removals about 3× early ones), no week-to-week carryover, no parts pipeline, no manpower queue, no aircrew, weather or ops cancels, and phase only through the MC rate. `docs/REFERENCES.md` adds the related models from the 2026-12-01 review.
- **Why two changes can score below one.** When the two best changes together score below one of them alone (2-Go Unit: 1 spare a day plus adds below adds alone), What to change says why: the extra spare is one more aircraft committed each day, so it can't cover a loss as an add, and it can raise next Monday's recovery target. [L-6]
- **All the numbers reads top-down.** The answer leads as one line (share of weeks that meet every requirement, its 95% range and the weeks simulated). Requirements are sorted weakest first with a share bar, and the weakest is tagged. The 18 spread rows fold into one table (min, 10th, median, mean, 90th, max per measure). Lost sorties, how failed weeks fail and the first-fail day show each count with its share and a bar, and the failure codes read in plain words. The CSV still has one row per measure with its raw value; failure modes now use the same plain words. Display only; no model numbers change.

## [0.23.1] - 2026-12-02
- **The site builds inside its time limit again.** Through the year (0.22.0) ran on every published example and pushed the deploy past its 30-minute limit, so 0.22.0 and 0.23.0 never reached the live site. The seasons now run on the baseline week of each unit only; on the surge and short-staffed what-ifs the drawer has no Through the year tab, since those weeks would stack on each month's own surge and slow fixes. [R-8]

## [0.23.0] - 2026-12-02
- **The decision brief is built for sign-off on a turn pattern.** It now leads with the pattern itself: today's week and the proposed one side by side, day by day, with sorties by go, spares, jets committed and how often each day misses, and what the plan changes shaded. Below it, each gap as written sits beside how the plan closes it and the result (on the 2-Go Unit: Mon–Fri 1st go misses in 12.5–27.7% of weeks from ground aborts with no spare, closed by 1 spare a day to under 0.3%; 2407 adds, pre-coordinated, cover what spares can't in 12% of weeks). Then what is left, why this plan in plain words, what it costs, the risk matrix before and after, and how sure. The Option A/B/C boxes and the odds chart are gone. Still one Letter page.
- **The next-Monday hazard names both targets.** A change that commits one more jet a day raises next Monday's target, and its share was shown under the old target ("fewer than 5 ready: 2.5% → 9.9%" when the 9.9% was short of 6). The row now reads "Too few aircraft ready next Monday (5 as written, 6 with the change)".
- Fixed in the brief: the bottom line no longer reads "one more 1 spare each day", the Watch note no longer repeats the recommended plan as a warning, and the probability legend matches Results (D 0.0001–0.1%, E below).

## [0.22.0] - 2026-12-02
- **Through the year is a seasonality analysis.** It used to show each month's chance on the plan as written, which on the 2-Go Unit was 17% to 29% in every month: the base week's missing spares hid the seasons. Months are now judged with the change Results recommends (on the 2-Go Unit, 1 spare a day, then 2407 adds), so the chart shows what the seasons add on top. For each month the drawer gives its gap from the base week, what drives it (each condition switched off in turn, on the same simulated weeks), and the cheapest change that clears 85%, from the same changes Results tests plus a lighter start to the week, in escalation order. On the 2-Go Unit, 5 months fall below 85%; summer heat is the swing (July 52%, mostly slower fixes), a lighter Monday fixes June and the surge months, and nothing tested clears July or August, so those months need fewer sorties or more aircraft. [R-8]
- **Honest seasons.** The drawer names the profile's source and says weather enters only as rates; the cause list's Weather row says the same when a profile is loaded, instead of "not modeled yet". The synthetic profile's notes say "higher abort rate", not "weather".
- **A season profile editor in the Planner.** Step 3 has "Through the year (season profile)": per month, multipliers on MC, breaks, aborts and fix speed, a holiday week, a surge and a note, plus the profile's source. Monthly rates from the backtest are shown as multipliers on the plan's rates. After "Test the changes", the Planner reruns the months with the recommended change.

## [0.21.0] - 2026-12-02
- **Variant groups for mixed fleets.** A unit whose variants can't fly each other's lines can list them under `variant_groups`, each with its own aircraft, week, and (optionally) its own rates, weekly requirement and most spares a day. Each group flies as its own fleet: spares, turns and 2407 adds come only from the same group, and a week passes only if every group flies its own lines, has its own aircraft ready, and is ready for its own next Monday. Commit, the unit's plan limits and the unit's spare cap are checked on the whole unit. Results name the bottleneck group, the play-by-play names each line's group, and the tested changes are built inside the groups that hold least, in the same escalation order (schedule, spares, adds). Rules V-1 to V-7 in `docs/MODEL_LOGIC.md`.
- **New synthetic example: the Mixed-Variant Unit.** The 2-Go Unit's rates and week, split across made-up groups of 7, 3 and 2 aircraft. Split this way the week holds in 10.8% of 10,000 weeks, against 25.5% for the same week pooled; the 3-aircraft group falls short in 79% of the failed weeks. The Planner form still edits one pooled fleet, so this example opens on Results only.
- A unit with one variant runs exactly as before: every published number for the other examples is unchanged (golden outputs match).

## [0.20.0] - 2026-12-01
- **Risk severity follows the week's mission.** Missing the weekly sortie requirement was suggested as Critical on every plan, so any routine week that missed often rated Extremely high, the level that needs the highest acceptance authority. Severity now follows what a lost sortie costs that week, using the joint severity definitions: a **routine training week** (the default) rates a missed requirement Moderate and a single lost sortie Negligible, an **exercise, inspection or upgrade deadline** rates them Critical and Moderate, and a **tasked mission** rates them Catastrophic and Critical. Pick it in Planner step 4 ("What a lost sortie costs this week") or with `risk.mission` in a config; `risk.severity` sets any hazard's own severity. Results and the decision brief say which mission the severities assume and why. The recommendation order (schedule, then spares, then 2407 adds) is unchanged, because severity never changes which change is recommended.
- **"In a year" only for rare hazards.** The risk table shows the chance of happening at least once a year only for hazards rarer than 1 week in 100. For a more common one it said only that it happens most years.

## [0.19.1] - 2026-12-01
- **Today's dot in the pattern explorer answers hover anywhere on it.** The ring marking today's plan had no fill, so its tooltip showed only when the pointer sat on the ring's edge. Found by a scripted check of every Deeper dive tool (tabs, tooltips, CSV and PNG downloads, the lab, the pattern explorer's Planner run, and the Planner's computed deeper dive and risk) on desktop and phone.

## [0.19.0] - 2026-12-01
- **Recommendations follow the order units escalate in.** Every change now sits on one step: the schedule (move or drop a sortie, a different week shape), then spares and maintenance, then 2407 adds, which units keep as a last resort. The recommended change is the earliest step that clears the 85% bar; among adds, the one that leans on adds least, so spares carry what they can first. Results, the decision brief, the hub card and the profile card all say why it was picked. On the 2-Go Unit the brief now recommends +1 spare each day, then 2407 adds (89.8%, an add in 12% of weeks) instead of adds alone (96.8%, an add in 74% of weeks), with +1 spare each day as the option before it.
- **The brief's numbers add up.** Each option's gain is its percentage less today's (80.0% − 25.5% = +54.5), and a recommendation that uses 2407 adds says how often it needs one.
- **The pattern explorer runs on your own plans.** The Planner's What to change drawer has "Search week shapes": about 90 shapes screened at 1,000 weeks, then the leaders rerun at the run's full length on the same seed. It was unreachable after 0.18.3 removed the old Analyst tools.
- **The pattern explorer is on every example**, not only the baseline week with no spares. The two best shapes at today's weekly total, and the other leaders, are rerun at 10,000 weeks on the same weeks as today's plan, and the explorer says which spares and 2407 setting the shapes were tested with. It no longer names a diagnostic-only family (late-week pushes) as the better shape. On the 2-Go Unit, no shape at 26 sorties a week beats today's plan by a point (best: Recovery Valley 7-5-7-4-3, 25.5% against 25.5%). The shape named before, Back-Loaded Push 4-3-6-6-7, is a diagnostic-only family: it still shows as a dot for comparison but is never named as the better shape.
- **Spares available.** A plan can set the most spares the unit can generate on a flying day (Planner step 4, "Most spares a day"; `rules.spares_available` in a config), including 0. Spares never go above it, no tested change adds a spare past it, and when 2407 adds lead because of it, the recommendation says so. Left blank there is no limit, so every published example is unchanged.
- `deeper.js` is version-stamped like the other scripts, so a deploy can't pair it with an older `app.js`.

## [0.18.3] - 2026-11-30
- **One home for the analyst tools.** The old "Analyst tools" section at the bottom of Results is gone; everything it held now lives in the Deeper dive drawers. How sure gains "All the numbers" (components, distributions, causes, failure modes, first failure day and reported values, with a CSV). The Planner keeps "Backtest and run history" below its result, and fix testing runs only from the full result's "Test the changes" button.
- **The two-lever map shows a gradient on every plan.** Cells were shaded on a fixed 10% to 95% scale, so a plan that stays far below 85%, like the 2-Go Unit with no spares (9% to 29%), looked blank. Shading now runs from the map's own low to its high, and when no cell meets 85% the note says so and names the best cell.

## [0.18.2] - 2026-11-30
- **Overview, README and tours catch up with the redesign.** The Overview adds "Risk and the brief" and "Deeper dives" with new screenshots; all screenshots are retaken from this build. The README describes the five Results sections, the risk assessment, the decision brief and the deeper dives, and shows the 2-Go Unit. The Results tour gains a Risk stop and points to the Deeper dives.

## [0.18.1] - 2026-11-30
- **Printing the brief is light.** "Print decision brief" now prints from its own small frame holding only the brief and its styles, so the print preview in Chrome and Edge lays out one page instead of re-rendering the whole app from the live page on every setting change, which could stall the browser.

## [0.18.0] - 2026-11-30
- **Sensitivity lab (K-5).** The first tool under What to change. Sliders for MC rate, break rate, ground abort rate and fix speed rerun the plan in the browser (2,000 weeks, about a second and a half after the first start). Only the lab's headline and the chart beside it change: the chart runs the input you last moved across its range, with the other sliders as set. "Rerun Results with these rates" runs the changed plan in full in the Planner. On the 2-Go Unit with no spares, fixes 20% faster give 27.2% in the lab and 27.0% on the full 10,000-week rerun.
- **Pattern explorer.** Under What to change: every week shape the pattern search screened, by sorties a week and odds. Filter by family, show the best shape at each size, hover any dot, and click one to see its week beside today's. "Run this pattern in the Planner" loads that schedule and runs it in full against the real requirement.
- **A notebook for personal computers.** `notebooks/deep_dive.ipynb` (written by `scripts/make_notebook.py`) runs the same deeper dives in Python on the synthetic 2-Go Unit. It opens with the warning that Python is usually not allowed on government computers; the site's CSV downloads cover the same numbers for anyone who can't run it.
- **Printing Results gives the one-page brief.** The browser's own Print on Results or a planner result now prints the decision brief too, instead of the whole page (7 pages). The brief no longer depends on the browser's after-print event, which Safari on iPhone and iPad fires before the page is captured.

## [0.17.0] - 2026-11-30
- **Deeper dives.** Each Results section now opens a "Deeper dive" drawer with the analyst tools for that question: outcome spread and the year (the answer); week anatomy and watch a week (why weeks fail); rate sensitivity, an abort-rate sweep and a break-rate by fix-speed map (what to change); the risk of each change on the matrix (risk); six seeds side by side and downloads (how sure). There is no separate tools page.
- **What moves the answer (K-1 to K-4).** New engine functions run each rate a step worse and a step better, sweep the ground abort rate, map break rate against fix speed, and count how many weeks fly, lose and recover how much. All run on the plan's seed with per-week streams, so two trials differ only by the input. On the 2-Go Unit with no spares, the ground abort rate moves the answer most (19.6% to 35.8%); with 1 spare a day, fix speed does (62.9% to 89.3%).
- **Every chart is interactive.** Hover, tap or tab to any bar, cell or point for its numbers; the sweep compares this plan with the other ways of covering losses and each can be hidden; tapping a change places its hazards on the risk matrix. Each chart downloads as CSV or PNG.
- **Planner runs get the same drawers.** "Compute the deeper dive" runs the tools in the browser in about 10 seconds.

## [0.16.0] - 2026-11-30
- **Risk assessment (D-1 to D-5).** Each run is now assessed in the Air Force risk management format (DAFI 90-802, DAFPAM 90-803). Each way a week fails is a hazard, with its probability taken from the share of simulated weeks and placed in the pamphlet's percentage bands per week, and a suggested severity that the unit can change. The standard matrix gives a level for the plan as written (initial risk) and for the best change (residual risk), plus the chance of each hazard at least once a year. On the 2-Go Unit with 1 spare a day, allowing 2407 adds takes overall risk from High to Medium. Risk informs; changes are still ranked by gain.
- **The two best changes, together (L-6).** When two changes help, the model also tests them together. On the 2-Go Unit, 2407 adds plus another spare hold 87.6% of weeks against 89.8% for adds alone, because the extra spare ties up aircraft the adds would use.
- **Results adds a Risk section**, and every change shows its overall risk level beside its gain.
- **A one-page decision brief.** "Print decision brief" prints a single Letter page for a Group Commander: the bottom line, the plan and up to two changes side by side with their odds, cost and risk, one chart, why weeks fail, the risk matrix before and after, and how sure the numbers are. It replaces the old one-page summary, which printed only the run card.

## [0.15.0] - 2026-11-30
- **Each simulated week has its own random stream (A-6).** Before, one stream ran through the whole run, so a change that altered one week's draws put the plan and the changed plan out of step within 10 to 20 weeks, and "the same draws" stopped being true. Now week *i* on seed *s* always draws the same luck, whatever the change. On the 2-Go Unit, the plan and "+1 spare on Monday" now agree on 91% of weeks (93% is the most possible) instead of 60%, and the spread of a change across seeds falls by a third to a half. The six-seed intervals on Results are about half as wide.
- Published numbers shift within their old ranges: the 2-Go Unit example holds 25.5% of weeks (was 26.2%, six-seed range 24.9 to 26.2%); 1 spare a day 80.0% (was 80.3%). Golden outputs were re-captured for this change.
- Replaying week *k* runs that week alone instead of every week before it. Run records from earlier versions no longer verify or replay exactly, and verification says the model version differs.
- Spare changes stay within commit; the private front door copies every site file; the export runs in parallel and takes about 2 minutes; wording and layout fixes from the team review.

## [0.14.0] - 2026-11-30
- **New example, the 2-Go Unit,** built from the original TPS defaults (synthetic values): 12 aircraft, MC 75% (9 ready Monday), a 5/2, 4/2, 4/2, 3/2, 2/0 week with 24 sorties required and no spares scheduled. 95% of sorties fly, yet only about 26% of weeks fly every planned sortie. The site now opens on it, at 10,000 weeks.
- **Losses covered by** now offers 10% and 20% spares beside scheduled spares and 2407 adds. On this week both round up to 1 spare a day, so they give the same result.
- **How sure each change is.** On the example, every change runs on six seeds against the plan on the same draws. The site reports the mean gain, a 95% t interval, and a group: clearly helps, little or no effect, makes it worse, or needs more runs, with a 1-point margin (L-3, L-4).
- **Risk of each change**, in % of weeks: weeks that need a 2407 add, weeks with a spare flown, and weeks short next Monday (fewer aircraft ready than Monday's first go needs) (L-5).
- Weekend recovery is tested at 8, 12 and 24 hours a day (one 8-hour shift, one 12-hour shift, two 12-hour shifts), each where it adds hours.
- Simulation results for the existing examples are unchanged; their golden outputs match.

## [0.13.1] - 2026-11-22
- **No false precision in the evenly spread mode.** With breaks evenly spread and fixes matched exactly, no random draw is made, so every simulated week is the same week. The Results page still showed a Wilson "95% range" such as 99.96% to 100% from 10,000 weeks, claiming precision from weeks that don't exist. Those runs are now marked `deterministic`, report no range, and say why; the convergence chart and seed check give way to a note.
- **The headline range says what it is.** "95% range" now reads as simulation precision ("the true rate for these inputs is between ... (95%, from N weeks)"), so it isn't mistaken for how much one week varies from the next.
- New closed-form tests check the engine against answers worked by hand, such as (1 − 0.1)^8 when all eight sorties must hold, and 1 − 0.3² when one spare covers one abort.
- Simulation results for random runs are unchanged; their metrics and fingerprints are identical.

## [0.13.0] - 2026-10-21
- Private backtest: save your unit's history as `private/history.csv` and run `app/run_private.py`. It backtests every week on your own machine, prints the summary, saves the results week by week, and marks the backtest "Done locally" on the private Method page. Use `--times flown` to time weeks by when they actually flew.
- Synthetic history now works when only some days have fly windows set, and the backtest summary says "All 28 weeks were timed..." instead of "28 of 28 ...; the rest used...".

## [0.12.2] - 2026-10-21
- Fly-window boxes take a typed time or one picked from a list. A day left blank runs on the day before's window, shown in grey, so a plan with some days set always runs.
- Simulation results are unchanged.

## [0.12.1] - 2026-10-21
- Clock times use military time everywhere: fly windows are typed as 0700 and 2200, and warnings, the play-by-play, and history files show times the same way. Times with a colon, like 07:00, are still read.
- Simulation results are unchanged.

## [0.12.0] - 2026-10-21
- Fly windows: set each flying day's first launch and last land, for example 0700 to 2200, with a shorter Friday. A day that opens later gives overnight fixes more time before its first launch, and one that opens earlier gives them less.
- A go that lands after its day's window closes gets a warning. The plan still runs as entered.
- Windows can run past midnight, for example 1400 to 0200. Those sorties count to the day they launch on. Aircraft that land after midnight have less time for fixes before the next day's first launch, and an aircraft still flying can't make that launch.
- With fly windows set, the play-by-play shows clock times.
- Backtesting can time each past week by its own first launch and last land: history files take optional planned and flown time columns, and you choose which set to use. Planned times test the plan; flown times test the model. Files without them work as before.
- Plans without fly windows give the same results as before.

## [0.11.1] - 2026-10-16
- Clearer wording on every page and in the results summary: it now leads with how often the plan holds and why it fails.
- The pattern search labels its screening figures as estimates, so they aren't confused with the headline result.
- Simulation results are unchanged. The summary text is part of each run record, so records made with 0.11.0 re-verify as an earlier model version.

## [0.11.0] - 2026-10-04
- The public Results page now shows the same Leadership, Planner and Analyst views as the planner, for every synthetic unit and scenario.
- Seasonality: monthly rates, repair speed, holiday weeks and surges, shown as a month-by-month strip. Monthly rates can come from a history file in the planner.
- The availability chart shows median aircraft, the 10–90% range and a dashed requirement line.

## [0.10.0] - 2026-10-04
- New Overview, Results and Method pages, with the full planner behind Run ▸.
- Precomputed results for each synthetic unit (baseline, surge, short-staffed recovery) under scheduled spares and fleet flex.
- Code restructured with reference outputs captured first and checked on every deploy; simulation results unchanged.
- Saving runs in the browser is now opt-in, with one button to clear everything the site stores.
- Two guided tours: one walks through the results, the other edits and runs a plan using the engine's real numbers.

## [0.9.0] - 2026-10-03
- Backtesting: check the model's predictions against past weeks, in the browser.
- Decision Models brand applied; code reorganized into layers, from inputs to evidence.

## [0.8.0] - 2026-10-02
- Separate views for leadership, planners and analysts, plus how far each rate can slip before the plan fails.
- Efficient frontier of turn patterns, and checks that results are stable across run lengths and seeds.

## [0.7.0] - 2026-10-01
- Deployed tempo worked out from aircraft, O&M days and sorties; plan setup folds away after a run.

## [0.6.0] - 2026-10-01
- Deployed tempo from any combination of report figures; the home requirement can match SUTE or sorties per aircraft.

## [0.5.0] - 2026-09-30
- Replay any simulated week exactly: what each aircraft did, in order, and why the week failed.

## [0.4.0] - 2026-09-30
- Turn-pattern search across standard week shapes, checked against the weekly requirement.

## [0.3.0] - 2026-09-30
- Units flying 1 to 4 goes a day, configurable fix windows, SUTE, and results by go.

## [0.2.0] - 2026-09-30
- Causes of lost sorties, a fleet margin chart, fixes ranked by effect, and a leadership summary.

## [0.1.0] - 2026-09-30
- First release: the engine runs in the browser, and every run produces a record anyone can verify.
