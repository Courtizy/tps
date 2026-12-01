/* Guided tours. The results tour switches presets; the planner tour edits the plan and runs the engine.
   Every number in the text is read from the page at that moment, never typed in.
   ← → move, Esc closes. Each tour puts back what it changed. */
(() => {
  const pct = (v) => `${(v * 100).toFixed(1)}%`;
  const pts = (a, b) => { const d = Math.round((b - a) * 100); return d === 0 ? "no change" : `${d > 0 ? "+" : "−"}${Math.abs(d)} points`; };
  const q = (sel) => document.querySelector(sel);
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  async function waitFor(test, timeout = 120000) {
    const start = Date.now();
    while (Date.now() - start < timeout) { const v = test(); if (v) return v; await sleep(150); }
    throw new Error("timed out");
  }
  const go = async (page) => { if (location.hash !== `#${page}`) { location.hash = page; await sleep(250); } };

  /* ------------------------------------------------ results tour */
  const site = () => window.tpsSite;
  const kpi = () => site().preset().kpis;
  const sec = (id) => `.rx-sec:has(#${id})`;
  const RESULTS = [
    { page: "overview", target: ".lp-found", title: "The finding first",
      text: () => `On the example, ${pct(kpi().sortie_compliance)} of sorties fly, yet only ${pct(kpi().weeks_meeting_every_requirement)} of weeks fly the schedule as published. The rest of the tour shows where that comes from.` },
    { page: "results", action: async () => { await site().pick(site().defaultPick()); }, target: sec("rx-answer"), title: "1 · The answer",
      text: () => `${pct(kpi().weeks_meeting_every_requirement)} of simulated weeks meet every requirement. The grid is 100 weeks; each coloured square is a week that fails, and the rows below say how.` },
    { page: "results", target: sec("rx-why"), title: "2 · Why weeks fail",
      text: "Jets ready each day against what the day needs, and every lost sortie with its cause. The cause list is the same on every run, so you can compare runs." },
    { page: "results", target: sec("rx-fix"), title: "3 · What to change",
      text: "Each change runs on six seeds against the plan. Dots show where it lands against today and the 85% bar; the Risk line says what it costs. Open the Deeper dive under any section for the analyst tools, starting with the sensitivity lab." },
    { page: "results", target: sec("rx-risk"), title: "4 · Risk",
      text: "Each way a week fails as a hazard on the Air Force risk matrix, for the plan as written and with the best change. Print decision brief turns this page into one sheet for a commander." },
    { page: "results", target: sec("rx-sure"), title: "5 · How sure",
      text: "The range on the headline, how much it moves across seeds, and what hasn’t been checked yet." },
    { page: "results", target: ".rx-ex", title: "Try another example",
      action: async (ctx) => { ctx.base = kpi().weeks_meeting_every_requirement; await site().pick({ recovery: "flex" }); },
      text: (ctx) => `Losses covered by 2407 adds instead: ${pct(kpi().weeks_meeting_every_requirement)} of weeks (${pts(ctx.base, kpi().weeks_meeting_every_requirement)}). Every number on the page updates.` },
    { page: "results", action: async () => { await site().pick(site().defaultPick()); }, target: ".rx-sec:has(#rx-fix) details.dd", title: "Deeper dives",
      text: "Every analyst tool sits in the Deeper dive under its section: the sensitivity lab, sweeps, the pattern explorer, watch a week, all the numbers and the downloads." },
    { page: "run", target: ".run-intro [data-tour=planner]", title: "Try it yourself",
      text: "The planner tour builds a run on the same example, then edits it. Use public or synthetic values only.", next: "planner" },
  ];

  /* ------------------------------------------------ planner tour */
  const record = () => (typeof liveRecord !== "undefined" ? liveRecord : null);
  const planner = () => window.TPSPlanner;
  async function runPlanner(ctx, change) {
    planner().openFull(false);
    const cfg = structuredClone(ctx.original);
    if (change) change(cfg);
    loadConfig(cfg);
    await sleep(300);
    planner().goStep(4, false);
    q("#seed").value = "42";
    q("#iterations").value = "1000";
    const before = record();
    await waitFor(() => !q("#run").disabled);
    q("#run").click();
    await waitFor(() => record() && record() !== before && !q("#run").disabled, 180000);
    await sleep(400);
    return record().metrics;
  }
  // Put back the plan, the seed and the run length the tour changed.
  function restorePlan(ctx) {
    loadConfig(ctx.original);
    if (ctx.seed !== undefined) q("#seed").value = ctx.seed;
    if (ctx.weeks) { q("#iterations").value = ctx.weeks; q("#iterations").dispatchEvent(new Event("change")); }
  }
  const PLANNER = [
    { page: "run", target: "#stepper", title: "Four steps",
      action: async (ctx) => { await waitFor(() => !q("#run").disabled, 120000); ctx.original = formToConfig(); ctx.seed = q("#seed").value; ctx.weeks = q("#iterations").value; planner().goStep(1, false); },
      text: "Unit, week, rates and fixes, covering losses. Each step shows a one-line summary, and you can jump to any of them." },
    { page: "run", target: "#grid-body", title: "The week",
      action: async () => { planner().goStep(2, false); },
      text: "Sorties per go for each flying day. The footer checks each day against the commit and the aircraft it needs." },
    { page: "run", target: ".plan .step[data-step='4']", title: "Covering losses",
      action: async () => { planner().goStep(4, false); },
      text: "How a lost sortie gets covered: spares prepared ahead of time, or 2407 adds. Run from here." },
    { page: "run", target: "#run-side", title: "Run it",
      action: async (ctx) => { ctx.m0 = await runPlanner(ctx); },
      text: (ctx) => `1,000 weeks, seed 42: ${pct(ctx.m0.probability_success)} of weeks meet every requirement. The result sits beside the plan.` },
    { page: "run", target: "#run-side", title: "Add 1 spare a day",
      action: async (ctx) => { ctx.m1 = await runPlanner(ctx, (cfg) => { cfg.rules.spare_rate = 0.10; }); },
      text: (ctx) => `10% spares: ${pct(ctx.m1.probability_success)} of weeks (${pts(ctx.m0.probability_success, ctx.m1.probability_success)}), same seed, one run.` },
    { page: "run", target: "#run-side", title: "Out of date",
      action: async () => { const i = q("#spare_rate"); i.value = "20"; i.dispatchEvent(new Event("input", { bubbles: true })); await sleep(400); },
      text: "Change any input and the result dims and says it’s out of date until you run again." },
    { page: "run", target: "#run-full", title: "The full result",
      action: async (ctx) => { await runPlanner(ctx, (cfg) => { cfg.rules.spare_rate = 0.10; }); planner().openFull(true); await sleep(400); },
      text: "Your run in the same five sections as the Results page, each with its Deeper dive. Test the changes runs each lever on your week." },
    { page: "run", target: ".run-intro", title: "Your turn",
      action: async (ctx) => { planner().openFull(false); restorePlan(ctx); planner().goStep(1, false); await sleep(300); },
      text: "The plan is back as it was. Change any input and run it again." },
  ];

  /* ------------------------------------------------ the tour box */
  const TOURS = { results: RESULTS, planner: PLANNER };
  let tour = null;

  function box() {
    let el = q("#tour-box");
    if (!el) {
      el = document.createElement("div");
      el.id = "tour-box"; el.className = "tour-box"; el.setAttribute("role", "dialog"); el.setAttribute("aria-live", "polite"); el.setAttribute("aria-label", "Guided tour");
      el.innerHTML = '<p class="tour-count"></p><h3 class="tour-title"></h3><p class="tour-text"></p>' +
        '<div class="tour-buttons"><button type="button" class="secondary small" data-act="back">← Back</button>' +
        '<button type="button" class="primary small" data-act="next">Next →</button><button type="button" class="link-button" data-act="close">Close</button></div>';
      el.addEventListener("click", (e) => { const act = e.target.dataset.act; if (act === "next") step(1); if (act === "back") step(-1); if (act === "close") end(); });
      document.body.append(el);
    }
    return el;
  }
  function clearFocus() { document.querySelectorAll(".tour-target").forEach((n) => n.classList.remove("tour-target")); }

  async function show(i) {
    const steps = TOURS[tour.name];
    tour.i = Math.max(0, Math.min(steps.length - 1, i));
    const s = steps[tour.i], el = box();
    el.querySelector(".tour-count").textContent = `${tour.name === "results" ? "Results" : "Planner"} tour · ${tour.i + 1} of ${steps.length}`;
    el.querySelector(".tour-title").textContent = s.title;
    el.querySelector(".tour-text").textContent = "Working…";
    el.querySelectorAll("button").forEach((b) => { b.disabled = true; });
    clearFocus();
    const token = (tour.token = (tour.token || 0) + 1);
    try {
      await go(s.page);
      if (s.action) await s.action(tour.ctx);
      if (!tour || tour.token !== token) return;
      const target = q(s.target);
      if (target) { target.classList.add("tour-target"); target.scrollIntoView({ behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth", block: "center" }); }
      el.querySelector(".tour-text").textContent = typeof s.text === "function" ? s.text(tour.ctx) : s.text;
    } catch (error) {
      el.querySelector(".tour-text").textContent = `This step couldn't finish (${error.message}). Use Next to keep going.`;
    }
    el.querySelectorAll("button").forEach((b) => { b.disabled = false; });
    el.querySelector("[data-act=back]").disabled = tour.i === 0;
    const last = tour.i === steps.length - 1;
    el.querySelector("[data-act=next]").textContent = last ? (s.next ? "Start the planner tour →" : "Finish") : "Next →";
  }
  function step(d) {
    const steps = TOURS[tour.name];
    if (d > 0 && tour.i === steps.length - 1) { const next = steps[tour.i].next; end(); if (next) start(next); return; }
    show(tour.i + d);
  }
  function start(name) { end(); tour = { name, i: 0, ctx: {} }; show(0); }
  function end() {
    if (!tour) return;
    const { name, ctx } = tour;
    tour = null; clearFocus();
    const el = q("#tour-box"); if (el) el.remove();
    // Put back what the tour changed.
    if (name === "results" && site() && site().ready()) site().pick(site().defaultPick());
    if (name === "planner" && ctx.original && typeof loadConfig === "function") { if (window.TPSPlanner) window.TPSPlanner.openFull(false); restorePlan(ctx); }
  }
  document.addEventListener("keydown", (e) => {
    if (!tour || e.target.closest("input, select, textarea, .rx-col")) return;
    if (q("#tour-box [data-act=next]") && q("#tour-box [data-act=next]").disabled && e.key !== "Escape") return;   // a step is still working
    if (e.key === "ArrowRight") step(1);
    if (e.key === "ArrowLeft" && tour.i > 0) step(-1);
    if (e.key === "Escape") end();
  });
  document.addEventListener("click", (e) => { const b = e.target.closest("[data-tour]"); if (b) start(b.dataset.tour); });
  window.tpsTour = { start, end };
})();
