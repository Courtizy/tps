/* Overview, Results and Method: these pages only display JSON written by scripts/export_site.py.
   No model math here. The Planner (#planner, or #run) loads the model, which runs the engine itself. */
(() => {
  const REPO = "https://github.com/Courtizy/tps";
  const pct = (v, d = 0) => (v === null || v === undefined ? "—" : `${(v * 100).toFixed(d)}%`);

  function h(tag, attrs = {}, ...kids) {
    const node = document.createElement(tag);
    for (const [k, v] of Object.entries(attrs)) {
      if (v === null || v === undefined || v === false) continue;
      if (k === "text") node.textContent = v;
      else if (k.startsWith("on")) node.addEventListener(k.slice(2), v);
      else node.setAttribute(k, v === true ? "" : String(v));
    }
    for (const kid of kids.flat(Infinity)) if (kid !== null && kid !== undefined && kid !== false) node.append(kid);
    return node;
  }


  const state = { index: null, preset: null, changelog: [], pick: { unit: null, scenario: "baseline", recovery: "spares" } };

  async function getJSON(path) {
    const response = await fetch(path, { cache: "no-cache" });
    if (!response.ok) throw new Error(`${path}: ${response.status}`);
    return response.json();
  }

  async function loadPreset() {
    const { unit, scenario, recovery } = state.pick;
    state.preset = await getJSON(`data/preset_${unit}__${scenario}__${recovery}.json`);
  }

  /* ---------------------------------------------------------------- Overview */
  // The Overview and the worked case always describe the example the site opens on, whatever Results shows.
  function caseNumbers() {
    const home = state.home, m = home.record.metrics, k = home.kpis;
    const fixes = ((home.insights || {}).fixes || []);
    const fix = (label) => fixes.find((f) => f.label === label);
    const gain = (f) => (f ? (f.paired ? f.paired.mean : (f.record.metrics.probability_success - m.probability_success) * 100) : null);
    const s10 = state.spares10 && state.spares10.kpis.weeks_meeting_every_requirement;
    const s20 = state.spares20 && state.spares20.kpis.weeks_meeting_every_requirement;
    const both = state.spares10 && ((state.spares10.insights || {}).fixes || []).find((f) => f.label === "Allow 2407 adds");
    return {
      home, m, k, share: k.weeks_meeting_every_requirement, flown: k.sortie_compliance,
      meetsRequired: m.components.meets_required_sorties, required: m.plan.required_sorties,
      abortShare: ((m.causes.all_weeks || {}).shares || {}).lost_abort_uncovered || 0,
      adds: gain(fix("Allow 2407 adds")), s10, s20,
      bothShare: both ? both.record.metrics.probability_success : null,
      mon: m.daily.Mon, monMissYear: Math.round(52 * m.daily.Mon.share_missing_schedule),
    };
  }
  const inN = (share) => Math.round(share * 100);
  const frame = (url, img, alt, cls = "") => h("figure", { class: `lp-frame ${cls}` },
    h("div", { class: "lp-frame__bar", "aria-hidden": "true" }, h("i"), h("i"), h("i"), h("span", { class: "num", text: url })),
    h("img", { src: img, alt, loading: "lazy", width: 1280, height: 800 }));
  const phone = (img, alt, step, line) => h("figure", { class: "lp-phone" },
    h("img", { src: img, alt, loading: "lazy", width: 390, height: 844 }),
    h("figcaption", {}, h("strong", { text: step }), h("span", { text: line })));

  function tryExample() { const h0 = state.home; window.tpsPendingConfig = { config: h0.record.config, result: h0.kpis.weeks_meeting_every_requirement, seed: h0.simulation.seed, weeks: h0.simulation.runs_used }; }

  function renderOverview() {
    const c = caseNumbers(), p = c.home;
    const weeksIn = Math.max(1, Math.round(1 / Math.max(c.share, 0.01)));
    $page("overview").replaceChildren(h("div", { class: "lp" },
      h("section", { class: "lp-hero" },
        h("div", { class: "lp-hero__copy" },
          h("p", { class: "lp-eyebrow", text: "01 · Operations" }),
          h("h2", { class: "lp-title" }, "Will the schedule hold?", h("br"), "Check it before you publish."),
          h("p", { class: "lp-lead", text: "Enter a unit’s weekly turn pattern and its break, abort and fix rates. TPS plays the week out thousands of times, launch by launch, and shows how often every requirement holds, which day slips, and which changes reliably help." })),
        h("div", { class: "lp-hero__shot" },
          h("a", { href: "#results", "aria-label": "Open the Results screen" },
            frame("courtizy.github.io/tps/#results", "img/results.webp", `The Results screen for the ${p.unit_name}: ${pct(c.share, 1)} of simulated weeks meet every requirement.`)),
          h("span", { class: "lp-cap", text: "The Results screen, example data" })),
        h("div", { class: "lp-hero__cards" },
          h("div", { class: "card" }, h("strong", { text: "One answer per plan" }), h("p", { text: "The share of weeks that fly every requirement, with its range." })),
          h("div", { class: "card" }, h("strong", { text: "Every number shows its work" }), h("p", { text: "Each failed week traced to its day and its cause." })),
          h("div", { class: "card" }, h("strong", { text: "Changes tested, not guessed" }), h("p", { text: "Spares, 2407 adds and schedule moves, each run on the same weeks, with its risk." })))),

      h("section", { class: "lp-found card" },
        h("span", { class: "rx-step", text: "WHAT IT FOUND · EXAMPLE DATA" }),
        h("h3", { class: "lp-h", text: `${pct(c.flown)} of sorties fly. Only 1 week in ${weeksIn} flies as published.` }),
        h("p", { class: "lp-muted", text: `The ${p.unit_name} flies its ${c.required} required sorties in ${inN(c.meetsRequired)} weeks of 100, but with no spares scheduled, one ground abort costs a sortie.` +
          (c.s10 ? ` 1 spare a day lifts it to ${inN(c.s10)}${c.s20 !== null && Math.abs(c.s20 - c.s10) < 0.0005 ? "; 10% and 20% spares turn out identical" : ""}` : "") +
          (c.adds !== null && c.share + c.adds / 100 >= 0.85 ? "; only 2407 adds clear the bar." : ".") }),
        h("p", { class: "lp-links" }, h("a", { href: "#results", text: "See the result →" }), h("a", { href: "#case", text: "Read the case (4 min) →" }))),

      h("section", { class: "lp-feature" },
        h("div", { class: "lp-copy" },
          h("span", { class: "rx-step", text: "WHY WEEKS FAIL" }),
          h("h3", { class: "lp-h", text: "See the day that slips, and why." }),
          h("p", { class: "lp-muted", text: `Each day shows the jets it starts with against what it needs. Monday starts with ${c.mon.ready_p50} jets to fly ${c.mon.aircraft_needed}, yet misses ${c.monMissYear} weeks a year. Every lost sortie gets a cause from the same list on every run, each pointing to the changes that act on it, plus how often spares were used.` })),
        frame("courtizy.github.io/tps/#results", "img/why.webp", "Why weeks fail: jets ready each day against what the day needs, and lost sorties by cause.")),

      h("section", { class: "lp-feature lp-feature--flip" },
        h("div", { class: "lp-copy" },
          h("span", { class: "rx-step", text: "WHAT TO CHANGE" }),
          h("h3", { class: "lp-h", text: "Know which fixes help every time." }),
          h("p", { class: "lp-muted", text: "Each change is tested on six seeds against the plan. See how far it moves the plan toward 85%, how sure that is, and what it risks." })),
        frame("courtizy.github.io/tps/#results", "img/change.webp", "What to change: each change as a dot against today’s rate and the 85% bar, grouped by whether it clearly helps.")),

      h("section", { class: "lp-feature" },
        h("div", { class: "lp-copy" },
          h("span", { class: "rx-step", text: "RISK AND THE BRIEF" }),
          h("h3", { class: "lp-h", text: "Risk on the Air Force matrix, and a one-page brief." }),
          h("p", { class: "lp-muted", text: "Each way a week fails becomes a hazard, placed on the DAFI 90-802 risk matrix for the plan as written and with the best change. One button prints a single page a Group Commander can decide from: the bottom line, the options side by side, and the risk before and after." })),
        frame("courtizy.github.io/tps/#results", "img/risk.webp", "Risk: each hazard on the risk matrix for the plan as written and with the best change, and the one-page decision brief.")),

      h("section", { class: "lp-feature lp-feature--flip" },
        h("div", { class: "lp-copy" },
          h("span", { class: "rx-step", text: "DEEPER DIVES" }),
          h("h3", { class: "lp-h", text: "Move a rate and watch the answer move." }),
          h("p", { class: "lp-muted", text: "Under every Results section, a Deeper dive holds the analyst tools for that question: a sensitivity lab whose sliders rerun the plan in the browser, sweeps, a two-lever map, the pattern explorer and more. Every chart reads out on hover or tap and downloads as CSV or PNG." })),
        frame("courtizy.github.io/tps/#results", "img/deeper.webp", "The sensitivity lab: sliders for MC, break, abort and fix rates, with the moved rate drawn across its range.")),

      h("section", { class: "lp-feature" },
        h("div", { class: "lp-copy" },
          h("span", { class: "rx-step", text: "PLAN IT YOURSELF" }),
          h("h3", { class: "lp-h", text: "Four steps. Run on the last one." }),
          h("p", { class: "lp-muted", text: "Unit, week, rates and fixes, covering losses. The model loads while you type, runs 10,000 weeks in seconds, and nothing you enter leaves the browser." })),
        frame("courtizy.github.io/tps/#planner", "img/planner.webp", "The Planner on step 2, the week: sorties per go for each day.")),

      h("section", { class: "lp-feature lp-feature--flip" },
        h("div", { class: "lp-copy" },
          h("span", { class: "rx-step", text: "EDIT AND RERUN" }),
          h("h3", { class: "lp-h", text: "Your plan on the left, the answer on the right." }),
          h("p", { class: "lp-muted", text: c.s10 ? `Add 1 spare a day and rerun the same week: ${pct(c.share, 1)} becomes ${pct(c.s10, 1)}. Change any step and the old result is marked out of date until you rerun.` : "Change any step and the old result is marked out of date until you rerun." })),
        frame("courtizy.github.io/tps/#planner", "img/run.webp", "The Planner with a run beside the plan.")),

      h("section", { class: "lp-also" },
        h("h3", { class: "lp-h", text: "Also in the app" }),
        h("div", { class: "lp-cards" },
          h("div", { class: "card" }, h("strong", { text: "Watch any week" }), h("p", { class: "lp-muted", text: "Replay one simulated week launch by launch, with why it failed." })),
          h("div", { class: "card" }, h("strong", { text: "Find a better pattern" }), h("p", { class: "lp-muted", text: "Compare every screened week shape with today's, then run the one you pick." })),
          h("div", { class: "card" }, h("strong", { text: "A record of every run" }), h("p", { class: "lp-muted", text: "Seed, build and inputs on every result, and a run file you can download." }))),
        h("p", { class: "lp-muted lp-small", text: "These live in the Deeper dive under each Results section, on example results and your own runs." })),

      h("section", { class: "lp-phone-row" },
        h("div", { class: "lp-copy" },
          h("span", { class: "rx-step", text: "ON YOUR PHONE" }),
          h("h3", { class: "lp-h", text: "The same app, in your phone’s browser." }),
          h("p", { class: "lp-muted", text: "Open the same address on a phone. Nothing to install. All four steps are sized for touch, and your inputs stay on the phone." })),
        h("div", { class: "lp-phones" },
          phone("img/p-read.webp", "Phone: the example result.", "1 · Read", `the example: ${pct(c.share, 1)}`),
          phone("img/p-plan.webp", "Phone: the Planner, covering losses with spares.", "2 · Plan", "add 1 spare a day"),
          phone("img/p-run.webp", "Phone: the run beside the plan.", "3 · Run", c.s10 ? `same week: ${pct(c.s10, 1)}` : "same week"))),

      h("section", { class: "lp-three" },
        h("div", { class: "card" }, h("h3", { text: "How it works" }),
          h("ol", { class: "lp-list" },
            h("li", { text: "Set the week and the unit’s rates." }),
            h("li", { text: "Play it thousands of times, every launch able to abort, break and wait for a fix." }),
            h("li", { text: "A week passes only if the weekly total, every day’s schedule and next Monday’s aircraft all hold." }))),
        h("div", { class: "card" }, h("h3", { text: "What it can’t tell you" }),
          h("p", { text: "Any real unit’s readiness: the inputs are example values and it hasn’t been checked against real weeks. Breaks are drawn independently. Parts and manpower sit inside the fix rates." })),
        h("div", { class: "card" }, h("h3", { text: "Built on" }),
          h("p", { text: "Standard-library Python, run in your browser with Pyodide; every rule traced to code and a test. Your inputs never leave the browser." }),
          h("a", { href: "#method", text: "How the numbers are built →" }))),
      h("p", { class: "lp-muted lp-small lp-build num", text: `build ${String(p.commit).slice(0, 7)} · model ${p.model_version}` })));
  }

  function workedCase() {
    const c = caseNumbers(), p = c.home, inp = p.simulation.inputs;
    const daily = p.record.metrics.daily, goes = inp.goes_per_day || 2;
    const week = (p.record.config.rules.flying_days || Object.keys(daily)).filter((d) => daily[d])
      .map((d) => daily[d].planned_by_go.slice(0, goes).join("/")).join(", ");
    const sh = (v) => `${inN(v)} weeks in 100`;
    return [
      h("p", { class: "rx-step", text: "WORKED CASE · 4 MINUTE READ" }),
      h("h3", { class: "lp-h", text: `${inN(c.flown)} of every 100 sorties fly. The published schedule holds 1 week in ${Math.max(1, Math.round(1 / Math.max(c.share, 0.01)))}.` }),
      h("p", { class: "lp-muted lp-small num", text: `Example data · ${p.unit_name} · no spares scheduled · ${p.simulation.runs_used.toLocaleString("en-US")} weeks · seed ${p.simulation.seed} · build ${String(p.commit).slice(0, 7)}` }),
      h("h4", { text: "1 · The question" }),
      h("p", { text: `Can ${inp.pai} aircraft (PAI), ${c.mon.ready_p50} of them ready on Monday at a ${pct(inp.mc_rate)} MC rate, fly ${inp.weekly_sorties} sorties across a ${week} week against a requirement of ${inp.required_sorties}, and be ready to do it again next Monday? (5/2 means 5 sorties on the first go and 2 on the second.)` }),
      h("p", {}, h("strong", { text: "Approach. " }), `One simulated week launches every scheduled sortie, draws breaks (${pct(inp.break_rate, 1)}), ground aborts (${pct(inp.ground_abort_rate, 1)}, a prepared jet that can’t take off) and repair times, covers losses where the plan allows, then checks every requirement. TPS ran that week ${p.simulation.runs_used.toLocaleString("en-US")} times. The seed is the starting number for the random draws, so anyone can rerun the same weeks.`),
      h("div", { class: "lp-stats" },
        h("div", {}, h("strong", { class: "num", text: pct(c.flown) }), h("span", { text: "of planned sorties fly, on average" })),
        h("div", {}, h("strong", { class: "num", text: pct(c.meetsRequired) }), h("span", { text: `of weeks meet the ${c.required}-sortie requirement` })),
        h("div", {}, h("strong", { class: "num", text: pct(c.share) }), h("span", { text: "of weeks fly the schedule as published and recover by next Monday" }))),
      h("h4", { text: "2 · What the numbers showed" }),
      h("p", { text: `By the usual yardsticks this unit looks fine: ${inN(c.flown)} of every 100 sorties fly, and it flies its ${c.required} required sorties in ${sh(c.meetsRequired)}. But in ${sh(1 - p.record.metrics.components.every_day_flown)}, at least one day comes up short of the schedule it published. The jets are there: Monday starts with ${c.mon.ready_p50} ready to fly ${c.mon.aircraft_needed}. The plan schedules no spares, so when a prepared jet ground aborts, nothing covers it and the sortie is lost. Ground aborts with no spare cause ${pct(c.abortShare)} of lost sorties.` }),
      h("h4", { text: "3 · The comparison" }),
      h("p", { text: "Three ways to cover a lost sortie, each run with the same seeds:" }),
      h("ul", {},
        c.adds !== null ? h("li", {}, h("strong", { text: "Allow 2407 adds: " }), `${inN(c.share + c.adds / 100)} weeks in 100 (${c.adds >= 0 ? "+" : ""}${c.adds.toFixed(1)} points, averaged over 6 seeds). An unplanned jet is added when one is lost; it needs ops and maintenance approval and counts as a deviation.`) : null,
        c.s10 ? h("li", {}, h("strong", { text: "Spares at 10%: " }), `${sh(c.s10)}, still below the bar.`) : null,
        c.s20 ? h("li", {}, h("strong", { text: "Spares at 20%: " }), Math.abs(c.s20 - c.s10) < 0.0005 ? `exactly the same, ${sh(c.s20)}.` : `${sh(c.s20)}.`) : null),
      c.s10 && c.s20 && Math.abs(c.s20 - c.s10) < 0.0005 ? [
        h("h4", { text: "4 · The surprise" }),
        h("p", { text: "10% and 20% spares gave identical results. Spares round up from each day’s first go, and on this week both work out to exactly 1 spare a day. If spares are capped at 20%, the most a unit could schedule here is the same 1 spare a day that 10% already gives. Planners set spares as a percentage; the fleet gets whole jets." })] : null,
      h("h4", { text: "5 · The assumption that matters most" }),
      h("p", { text: "Breaks and aborts here vary from week to week, as real ones do, so some weeks have no aborts at all. If they came in fixed weekly counts instead, almost every week would have an abort and the rate would fall to about 5%; part of that drop comes from rounding 1.7 aborts a week up to 2. With 1 spare a day it holds near 80% either way. That gap is far larger than the simulation’s own uncertainty: more runs wouldn’t change the answer, better inputs would. The model counts maintenance losses only; weather, ops and supply cancels would push the real sortie rate lower." }),
      h("h4", { text: "6 · What the evidence supports" }),
      h("p", { text: "The method and its sensitivities, on example inputs. The readable and fast engines agree exactly, and every rule is traced to a test. It has not been checked against a real unit’s history." }),
      h("h4", { text: "7 · What I’d tell the scheduler" }),
      h("ul", {},
        c.s10 ? h("li", { text: `Now: schedule 1 spare a day. It lifts the plan from ${inN(c.share)} to ${inN(c.s10)} weeks in 100, and 10% is enough.` }) : null,
        h("li", { text: `To clear the bar: pre-coordinate 2407 adds with Ops and the MOC for an abort with no spare to cover it; each add is a schedule deviation.${c.adds !== null ? ` Adds alone reach ${inN(c.share + c.adds / 100)} weeks in 100.` : ""}${c.bothShare ? ` On top of 1 spare a day they reach ${inN(c.bothShare)}, because next Monday then needs one more aircraft ready.` : ""}` }),
        c.s20 && c.s10 && Math.abs(c.s20 - c.s10) < 0.0005 ? h("li", { text: "Don’t raise spares from 10% to 20% expecting more. On this week they give the same 1 a day." }) : null,
        h("li", { text: `Report schedule effectiveness by day, not just the weekly total. The weekly total hides ${inN(1 - c.share)} failed weeks in 100.` })),
      h("div", { class: "button-row" },
        h("a", { class: "button primary", href: "#results", text: "See the result" }),
        h("a", { class: "button secondary", href: "#planner", onclick: tryExample, text: `Try it with the ${p.unit_name}` }))];
  }

  /* ---------------------------------------------------------------- Results */
  // The Results page uses the planner's own results view, fed the preset the engine precomputed.
  const resultHome = { node: null, parent: null, next: null };
  function mountResult(target) {
    const node = resultHome.node || document.getElementById("result");
    if (!node) return;
    if (!resultHome.node) { resultHome.node = node; resultHome.parent = node.parentNode; resultHome.next = node.nextSibling; }
    if (target) target.append(node); else resultHome.parent.insertBefore(node, resultHome.next);
  }

  function renderResults() {
    const p = state.preset;
    $page("results").replaceChildren(h("div", { id: "rx-mount" }));
    window.TPSResults.render(document.getElementById("rx-mount"), p, state.index, state.pick,
      async (changes) => { Object.assign(state.pick, changes); await loadPreset(); renderResults(); });
  }

  // The older full view is gone from Results: every analyst tool now lives in the section drawers.
  function showPreset() {}

  /* ---------------------------------------------------------------- Method */
  function renderMethod() {
    const p = state.home, inp = p.simulation.inputs;
    const sections = [
      ["problem", "Problem", [h("p", { text: "Turn patterns are usually checked against average rates, and averages hide how often a week fails. This model answers one question: for a given weekly pattern, how likely is it to hold?" })]],
      ["inputs", "Inputs and sources", [
        h("div", { class: "table-wrap" }, h("table", { class: "data-table stack-table" },
          h("thead", {}, h("tr", {}, ["Input", "Value", "Source", "Status"].map((t) => h("th", { text: t })))),
          h("tbody", {}, [
            ["Weekly turn pattern", "per preset", "Synthetic example units", "Set"],
            ["Maintenance event rates", `MC ${pct(inp.mc_rate)}, break ${pct(inp.break_rate)}, abort ${pct(inp.ground_abort_rate)}`, "Synthetic", "Synthetic"],
            ["Planning constraints", `Commit ${pct(inp.commit_rate)}, spares ${pct(inp.spare_rate)}`, "Synthetic", "Synthetic"],
            ["Fix windows", inp.fix_windows.map((w) => w.hours).join(" · ") + " h", "Model setting", "Set"],
            state.index.risk_bands ? ["Success targets", state.index.risk_bands.map((b, i, all) => (b.floor > 0 ? `${b.name} ${pct(b.floor)}+` : `${b.name} below ${pct(all[i - 1].floor)}`)).join(", "),
              "Set targets carried over from the original TPS; not a published Air Force standard", "Set"] : null,
          ].filter(Boolean).map((r) => h("tr", {}, r.map((c, i) => h("td", { text: c, "data-label": ["Input", "Value", "Source", "Status"][i] })))))) ),
        h("p", { class: "note", text: "Values tied to policy appear here only after the public-release review." })]],
      ["model", "The model", [
        h("ol", { class: "steps" },
          h("li", {}, h("strong", { text: "Simulate" }), h("p", { text: "Each run draws breaks, aborts and fix times for every aircraft and sortie, on a timeline of goes." })),
          h("li", {}, h("strong", { text: "Recover" }), h("p", { text: "Scheduled spares cover losses. When 2407 adds are allowed, idle mission-capable aircraft can also step in. Repairs finish within each fix window." })),
          h("li", {}, h("strong", { text: "Score" }), h("p", { text: "A week passes only if sorties, the schedule, availability, commit, recovery and backlog all hold." }))),
        h("p", {}, "Full detail, rule by rule: ", h("a", { href: `${REPO}/blob/main/docs/MODEL_LOGIC.md`, text: "MODEL_LOGIC.md" }))]],
      ["case", "Worked case", workedCase()],
      ["validation", "Validation", [
        h("ul", { class: "checklist" }, [
          ["Same seed reproduces the same results, and run records can be re-verified", "Done"],
          ["The fast engine matches the readable reference engine on randomized scenarios", "Done"],
          ["Reference outputs unchanged through the code restructure", "Done"],
          ["Simple cases match hand-worked examples (for example, a 2-hour fix makes a 3-hour turn)", "Done"],
          ["Every rule documented and tied to its code and a test", "Done"],
          ["Sensitivity: how far each rate can slip before the plan fails (in the Planner)", "Done"],
          ["Backtest against real past weeks", state.backtest && state.backtest.weeks ? "Done locally" : "Planned"],
        ].map(([t, st]) => h("li", {}, h("span", { class: `check-status check-${st.toLowerCase().replace(" ", "-")}`, text: st }), h("span", { text: t })))),
        state.backtest && state.backtest.weeks ? h("div", { class: "card" },
          h("h3", { text: `Backtest: ${state.backtest.history_file || "your history"}, ${state.backtest.times} times` }),
          h("ul", {}, state.backtest.sentences.map((line) => h("li", { text: line }))),
          h("p", { class: "note", text: `${state.backtest.runs.toLocaleString("en-US")} simulated weeks per prediction, seed ${state.backtest.seed}, rates from the ${state.backtest.lookback} weeks before each. Week by week: data/backtest_weeks.csv.` })) : null,
        h("p", { class: "note", text: "Done means covered by tests that run on every deploy. Done locally means run on this machine's own data, which never leaves it." })]],
      ["lineage", "Where it comes from", [
        h("p", { text: "TPS is a light, planner-facing descendant of the Air Force's sortie-generation simulations: RAND's Logistics Composite Model (LCOM, 1968), the Air Force Studies and Analyses Agency's Sortie Generation Rate model (2002), and a run of AFIT theses on F-16 and F-35 sortie generation. Those ask how many sorties a wing can produce over months or in a surge. TPS asks the scheduler's question: will this week's turn pattern hold, and which change fixes it?" }),
        h("p", { text: "Spares models such as RAND's METRIC family and LMI's Aircraft Sustainability Model answer a different question: which parts to stock. TPS takes the unit's fix rates as given and asks what schedule to fly. Despite the similar name, TPS is not related to LMI's tool." }),
        h("p", { text: "Few published sortie models are checked against real history; CNA's 1997 Nimitz surge study is the clearest public example. TPS's backtest is built for that check, but it hasn't been run on real history in public." }),
        h("p", {}, "Sources: ", h("a", { href: `${REPO}/blob/main/docs/REFERENCES.md`, text: "REFERENCES.md" }))]],
      ["limits", "Limits", [
        h("p", { text: "Public or synthetic inputs only, so results show the method, not any unit's readiness. What the model leaves out, and which way each gap leans:" }),
        h("ul", {},
          h("li", { text: "Breaks are independent draws at one rate for every sortie. Real failures cluster, and LMI found removals after the last sortie of the day run about three times higher than after early ones (Sherbrooke 1997), so late-go breaks may hurt next morning more than shown." }),
          h("li", { text: "Each week starts fresh from the MC rate. A bad week's backlog doesn't carry into the next one, so a run of bad weeks looks better than it is." }),
          h("li", { text: "Parts supply is not modeled. A fix either finishes inside its fix window or the aircraft is down for the week; that tail is where parts waits live. This is also why longer weekend shifts can show no effect." }),
          h("li", { text: "Maintenance manpower is not a queue: two breaks in one shop can both get the 8-hour fix." }),
          h("li", { text: "Aircrew, weather, range and ops cancellations are not modeled, so sortie losses here are maintenance losses only and the real rate would be lower." }),
          h("li", { text: "Phase and scheduled inspections enter only through the starting MC rate." }))]],
      ["changelog", "Changelog", [
        h("ul", { class: "changelog" }, state.changelog.slice(0, 4).map((c) => h("li", {},
          h("span", { class: "num", text: c.version }), ` · ${c.date} · `, c.changes[0] || ""))),
        h("p", {}, h("a", { href: `${REPO}/blob/main/CHANGELOG.md`, text: "Full changelog" }))]],
    ];
    const phone = window.matchMedia("(max-width: 720px)").matches;
    $page("method").replaceChildren(h("div", { class: "method-grid" },
      h("nav", { class: "method-nav", "aria-label": "On this page" },
        h("p", { class: "eyebrow", text: "On this page" }),
        sections.map(([id, title]) => h("button", { type: "button", class: "link-button", text: title,
          onclick: () => { const d = $(`#m-${id}`); d.open = true; d.scrollIntoView({ behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth", block: "start" }); } }))),
      h("div", { class: "method-body" }, sections.map(([id, title, body], i) => h("details", { id: `m-${id}`, class: "card method-section", open: !phone || i === 0 },
        h("summary", {}, h("h3", { text: title })), body)))));
  }

  /* ---------------------------------------------------------------- routing */
  const PAGES = ["overview", "results", "method", "run"];
  const ALIASES = { planner: "run", case: "method" };   // #planner is the Planner tab; #run still works for old links
  const TAB_OF = { results: "run" };     // Results sits under Planner in the tab bar
  const $ = (sel) => document.querySelector(sel);
  const $page = (name) => document.getElementById(`page-${name}`);

  function route() {
    const hash = location.hash.slice(1);
    const page = PAGES.includes(ALIASES[hash] || hash) ? (ALIASES[hash] || hash) : "overview";
    const tab = TAB_OF[page] || page;
    PAGES.forEach((name) => { $page(name).hidden = name !== page; });
    document.querySelectorAll(".app-tabs a[data-page]").forEach((a) => {
      if (a.dataset.page === tab) a.setAttribute("aria-current", "page"); else a.removeAttribute("aria-current");
    });
    if (page === "results" && state.preset) showPreset();
    if (page === "run") { mountResult(null); if (window.startPlanner) window.startPlanner(); if (window.showLive) window.showLive(); }
    window.scrollTo(0, 0);
    if (hash === "case") { const d = document.getElementById("m-case"); if (d) { d.open = true; requestAnimationFrame(() => d.scrollIntoView({ block: "start" })); } }
  }

  // For the guided tour: switch presets exactly as clicking the chips does.
  window.tpsSite = {
    preset: () => state.preset,
    pick: async (changes) => { Object.assign(state.pick, changes); await loadPreset(); renderResults(); return state.preset; },
    defaultPick: () => { const [unit, scenario, recovery] = state.index.default.split("__"); return { unit, scenario, recovery }; },
    ready: () => Boolean(state.preset),
  };

  async function init() {
    try {
      state.index = await getJSON("data/presets.json");
      state.changelog = await getJSON("data/changelog.json").catch(() => []);
      // Only the private front door writes a backtest of real history [B-6]; the public site has none.
      state.backtest = await getJSON("data/backtest.json").catch(() => null);
      const [unit, scenario, recovery] = state.index.default.split("__");
      state.pick = { unit, scenario, recovery };
      await loadPreset();
      state.home = state.preset;
      // The worked case compares 10% and 20% spares on the same week.
      const extra = (rec) => (state.index.presets.some((x) => x.id === `${unit}__${scenario}__${rec}`) ? getJSON(`data/preset_${unit}__${scenario}__${rec}.json`).catch(() => null) : null);
      [state.spares10, state.spares20] = await Promise.all([extra("spares_10"), extra("spares_20")]);
      renderOverview(); renderResults(); renderMethod();
    } catch (error) {
      $page("overview").replaceChildren(h("p", { class: "message message-error", text: `The results didn't load (${error.message}). Run scripts/export_site.py to build them.` }));
    }
    window.addEventListener("hashchange", route);
    route();
  }
  init();
})();
