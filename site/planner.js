/* The Planner around app.js: four steps, the run beside the plan, and the full result.
   app.js still owns the form, the engine and the run; this file only arranges and reports. */
(() => {
  const $ = (id) => document.getElementById(id);
  const STEPS = 4;
  let step = 1;
  let runConfig = null;       // the config the result on screen was run with
  let reference = null;       // { label, share } to compare the run against
  let previous = null;        // the share of the run before this one
  let full = false;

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
  const pct = (v, d = 1) => `${(v * 100).toFixed(d)}%`;
  const inHundred = (v) => `about ${Math.round(v * 100)} in 100`;
  const DAY = { Mon: "Monday", Tue: "Tuesday", Wed: "Wednesday", Thu: "Thursday", Fri: "Friday", Sat: "Saturday", Sun: "Sunday" };
  const CAUSE = { lost_abort_uncovered: "Ground abort, no spare left", lost_first_go_short: "MND, 1st go: not ready in time",
    lost_turn_short: "MND, later go: not fixed in time" };

  /* ------------------------------------------------------------ steps */
  function goStep(n, focus = true) {
    step = Math.min(STEPS, Math.max(1, n));
    document.querySelectorAll(".plan .step").forEach((s) => { s.hidden = Number(s.dataset.step) !== step; });
    document.querySelectorAll("#stepper button").forEach((b) => {
      const k = Number(b.dataset.goto);
      b.classList.toggle("is-done", k < step);
      if (k === step) b.setAttribute("aria-current", "step"); else b.removeAttribute("aria-current");
    });
    $("step-prev").hidden = step === 1;
    $("step-next").hidden = step === STEPS;
    $("step-next").textContent = step < STEPS ? `${["Unit", "Week", "Rates and fixes", "Covering losses"][step]} →` : "";
    $("step-prev").textContent = `← ${["", "Unit", "Week", "Rates and fixes"][step - 1]}`;
    if (focus) {
      const title = document.querySelector(`.plan .step[data-step="${step}"] .step-title`);
      if (title) { title.setAttribute("tabindex", "-1"); title.focus({ preventScroll: true }); }
      const top = $("stepper").getBoundingClientRect().top;
      if (top < 0) $("stepper").scrollIntoView({ behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth", block: "start" });
    }
  }

  function summaries() {
    const v = (id) => ($(id) ? $(id).value : "");
    let planned = 0;
    $("grid-body").querySelectorAll("input").forEach((i) => { if (i.dataset.field !== "spares") planned += Number(i.value || 0); });
    const set = (id, text) => { if ($(id)) $(id).textContent = text; };
    set("sum-s1", `${v("pai")} PAI · MC ${v("mc_rate")}%`);
    set("sum-s2", `${planned} planned · ${v("required") || "—"} required`);
    set("sum-s3", `Break ${v("break_rate")}% · abort ${v("ground_abort_rate")}%`);
    const spare = Number(v("spare_rate") || 0);
    const cap = $("spares_available").value.trim();
    set("sum-s4", [spare ? `${spare}% spares` : "No spares", cap !== "" ? `at most ${cap} a day` : null, $("allow_2407_adds").checked ? "2407 adds" : null].filter(Boolean).join(" · "));
    const note = $("spare-note");
    if (note) {
      note.textContent = spare > 20
        ? `${spare}% is above the 20% most units schedule. The model will run it, but treat the result as a stretch.`
        : spare ? "Spares per day are worked out from the rate and rounded up; the week grid on step 2 shows them." : "";
      note.classList.toggle("message-warn", spare > 20);
    }
  }

  /* ------------------------------------------------------------ the run beside the plan */
  function stale() {
    if (!runConfig || typeof formToConfig !== "function") return false;
    try { return JSON.stringify(formToConfig()) !== runConfig; } catch { return false; }
  }

  function side() {
    const box = $("run-side");
    if (!box) return;
    const record = typeof liveRecord !== "undefined" ? liveRecord : null;
    if (!record) {
      box.replaceChildren(
        h("span", { class: "rx-step", text: "YOUR RUN" }),
        h("p", { class: "run-side__empty", text: "No run yet. Set the plan, then run it on step 4." }),
        reference ? h("p", { class: "rx-small rx-muted", text: `${reference.label}: ${pct(reference.share)} of weeks.` }) : null,
        h("p", { class: "rx-small" }, h("a", { href: "#results", text: "See the example result →" })),
        step < STEPS ? h("button", { type: "button", class: "secondary", onclick: () => goStep(STEPS), text: "Go to step 4 →" }) : null);
      return;
    }
    const m = record.metrics, share = m.probability_success, old = stale();
    const days = Object.entries(m.daily).filter(([, d]) => d.share_missing_schedule !== undefined);
    const worst = days.reduce((a, b) => (b[1].share_missing_schedule > a[1].share_missing_schedule ? b : a), days[0]);
    const spares = days.reduce((t, [, d]) => t + (d.spares_planned || 0), 0);
    const ref = reference || (previous !== null ? { label: "last run", share: previous } : null);
    const delta = ref ? (share - ref.share) * 100 : null;
    const at = record.created_at ? new Date(record.created_at).toLocaleTimeString([], { hour: "numeric", minute: "2-digit" }) : "";
    box.classList.toggle("is-stale", old);
    box.replaceChildren(
      old ? h("div", { class: "run-side__stale", role: "status" },
        h("strong", { text: "⚠ Out of date" }),
        h("span", { text: "The plan changed after this run. These numbers are for the old plan." }),
        h("button", { type: "button", class: "primary", "data-needs-idle": "", onclick: () => runPlan(), text: "Run again" })) : null,
      h("div", { class: "run-side__top" },
        h("span", { class: "rx-step", text: "YOUR RUN" }),
        h("span", { class: "rx-small rx-muted num", text: `${m.iterations.toLocaleString("en-US")} weeks · seed ${record.seed}${at ? ` · ${at}` : ""}` })),
      h("div", { class: "run-side__big" },
        h("span", { class: "run-side__pct num", text: pct(share) }),
        h("span", { class: "run-side__of", text: "of simulated weeks meet every requirement" })),
      h("p", { class: "rx-small rx-muted", text: `Simulation noise only: ${Math.floor(m.ci95_low * 100)} to ${Math.ceil(m.ci95_high * 100)}% with these inputs exactly; the input rates themselves add more doubt` }),
      h("div", { class: "run-side__pills" },
        delta !== null ? h("span", { class: `pill num ${delta >= 0 ? "is-up" : "is-down"}`, text: `${delta >= 0 ? "+" : "−"}${Math.abs(delta).toFixed(1)} pts vs. ${ref.label}` }) : null,
        h("span", { class: `pill rx-bar-pill ${share >= 0.85 ? "is-above" : "is-below"}`, text: share >= 0.85 ? "✓ Meets the 85% bar" : "▲ Below the 85% bar" })),
      h("div", { class: "rx-rows run-side__rows" },
        h("strong", { class: "rx-small", text: "Ways a week fails" }),
        h("div", { class: "rx-row" }, h("span", { text: `A day falls short (${DAY[worst[0]] || worst[0]} most)` }), h("span", { class: "num", text: inHundred(1 - m.components.every_day_flown) })),
        h("div", { class: "rx-row" }, h("span", { text: `Short next Monday (needs ${m.recovery.target})` }), h("span", { class: "num", text: inHundred(m.recovery.share_short) })),
        h("div", { class: "rx-row" }, h("span", { text: "Spares used" }), h("span", { class: "num", text: spares ? `${m.reported.mean_spare_sorties_per_week.toFixed(1)} of ${spares} a week` : "none scheduled" })),
        m.reported.mean_2407_adds_per_week ? h("div", { class: "rx-row" }, h("span", { text: "2407 adds used" }), h("span", { class: "num", text: `${m.reported.mean_2407_adds_per_week.toFixed(1)} a week` })) : null,
        h("div", { class: "rx-row" }, h("span", { text: "Main cause" }), h("span", { text: CAUSE[m.causes.main_cause] || "—" }))),
      h("button", { type: "button", class: "secondary run-side__open", onclick: () => openFull(true), text: "Open the full result →" }));
  }

  /* ------------------------------------------------------------ the full result */
  function fullView() {
    const box = $("run-full");
    if (!box || !full || typeof liveRecord === "undefined" || !liveRecord) return;
    const fixes = insight && insight.key === liveRecord.metrics_fingerprint + liveRecord.seed ? insight.fixes : null;
    const margins = fixes ? insight.margins : null;
    const risk = fixes ? insight.risk : null;
    const same = insight && insight.key === liveRecord.metrics_fingerprint + liveRecord.seed;
    const p = window.TPSResults.fromRecord(liveRecord, { fixes, no_effect: fixes ? insight.noEffect : null, margins, risk, deeper: same ? insight.deeper : null, season: same ? insight.season : null, search: same ? insight.search : null });
    window.TPSResults.renderLive(box, p, async () => {
      await testFixes(liveRecord);
      if (typeof runMargins === "function" && !insight.margins) await runMargins(liveRecord);
      fullView();
    }, { onDeeper: async () => { if (typeof runDeeper === "function") await runDeeper(liveRecord); fullView(); },
      onSearch: async () => { if (typeof searchPatterns === "function") await searchPatterns(liveRecord); fullView(); } });
    if (stale()) box.prepend(h("div", { class: "card run-side__stale", role: "status" },
      h("strong", { text: "⚠ Out of date" }), h("span", { text: "The plan changed after this run." }),
      h("button", { type: "button", class: "primary", "data-needs-idle": "", onclick: () => runPlan(), text: "Run again" })));
  }

  function openFull(on) {
    full = on;
    document.body.classList.toggle("planner-full", on);
    if (typeof setPlanCollapsed === "function") document.body.classList.toggle("plan-collapsed", on);
    $("run-full").hidden = !on;
    if (on) { fullView(); $("run-full").scrollIntoView({ behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth", block: "start" }); }
    else $("run-full").replaceChildren();
  }

  /* ------------------------------------------------------------ hooks from app.js */
  function onRun(record) {
    // runConfig was taken in beforeRun, so edits made while the run was going still mark it out of date.
    side();
    if (full) fullView();
    else if (window.matchMedia("(max-width: 920px)").matches) $("run-side").scrollIntoView({ behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth", block: "start" });
  }
  function beforeRun() {
    runConfig = JSON.stringify(formToConfig());
    if (typeof liveRecord !== "undefined" && liveRecord) { previous = liveRecord.metrics.probability_success; if (reference && reference.label === "example") reference = null; }
  }
  function onChange() { summaries(); if ($("run-side")) side(); }
  function onLoad(fromExample) {
    // A run started from the Results page compares against that example.
    if (fromExample) reference = { label: "example", share: fromExample };
    goStep(1, false);
    summaries();
    side();
  }

  function wire() {
    document.querySelectorAll("#stepper button").forEach((b) => b.addEventListener("click", () => goStep(Number(b.dataset.goto))));
    $("step-prev").addEventListener("click", () => goStep(step - 1));
    $("step-next").addEventListener("click", () => goStep(step + 1));
    $("edit-plan").addEventListener("click", () => openFull(false));
    goStep(1, false);
  }
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", wire); else wire();

  window.TPSPlanner = { goStep, onRun, beforeRun, onChange, onLoad, render: side, openFull };
})();
