/* The Results screen: one page, four questions (answer, why, what to change, how sure).
   It only displays JSON written by scripts/export_site.py; no model math here. */
(() => {
  const BAR = 0.85;                       // the success bar the page is judged against
  const NS = "http://www.w3.org/2000/svg";
  const DAY = { Mon: "Monday", Tue: "Tuesday", Wed: "Wednesday", Thu: "Thursday", Fri: "Friday", Sat: "Saturday", Sun: "Sunday", "Next Mon": "Next Monday" };
  const GO = ["1st", "2nd", "3rd", "4th"];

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
  function s(tag, attrs = {}, ...kids) {
    const node = document.createElementNS(NS, tag);
    for (const [k, v] of Object.entries(attrs)) node.setAttribute(k, String(v));
    for (const kid of kids.flat(Infinity)) if (kid) node.append(typeof kid === "string" ? document.createTextNode(kid) : kid);
    return node;
  }
  const pct = (v, d = 0) => (v === null || v === undefined ? "—" : `${(v * 100).toFixed(d)}%`);
  const pts = (v) => `${v > 0 ? "+" : v < 0 ? "−" : ""}${Math.abs(v) < 0.05 && v !== 0 ? Math.abs(v).toFixed(2) : Math.abs(v).toFixed(1)}`;
  const inHundred = (share) => `about ${Math.round(share * 100)} in 100`;
  const plural = (n, word) => `${n} ${word}${n === 1 ? "" : "s"}`;

  /* ------------------------------------------------------------ labels */
  // The engine's lever labels, said the way a scheduler would say them.
  function changeName(fix, cfg) {
    const L = fix.label;
    let m;
    if ((m = L.match(/^One more spare on (\w+)$/))) return { name: `+1 spare on ${DAY[m[1]] || m[1]}`, sub: "" };
    if (L === "One more spare every day") return { name: "+1 spare each day", sub: "One more spare on every flying day" };
    if (L === "One more spare where commit allows") return { name: "+1 spare where commit allows", sub: "Days already at commit are left as they are" };
    if ((m = L.match(/^One fewer sortie on (\w+)'s last go$/))) {
      const plan = (cfg.schedule || {})[m[1]] || {};
      const goes = ["first_go", "second_go", "third_go", "fourth_go"].map((k) => plan[k] || 0);
      const last = goes.reduce((acc, g, i) => (g ? i : acc), 0);
      const planned = Object.values(cfg.schedule || {}).reduce((t, d) => t + ["first_go", "second_go", "third_go", "fourth_go"].reduce((a, k) => a + (d[k] || 0), 0), 0);
      return { name: `−1 sortie on ${DAY[m[1]]} ${GO[last]} go`, sub: `${planned - 1} planned, ${cfg.required_sorties ?? "—"} required` };
    }
    if (L === "Allow 2407 adds") return { name: "Allow 2407 adds", sub: "Ops and MX approval each time" };
    if ((m = L.match(/^Move one sortie from (\w+) go (\d) to (\w+) go (\d)$/)))
      return { name: `Move a sortie: ${m[1]} to ${m[3]}`, sub: `${GO[m[2] - 1]} go to ${GO[m[4] - 1]} go` };
    if ((m = L.match(/^Weekend recovery, (\d+) h$/))) {
      const shifts = { 8: "One 8 h shift", 12: "One 12 h shift", 24: "Two 12 h shifts" }[m[1]] || `${m[1]} h`;
      return { name: L, sub: `${shifts} Sat and Sun` };
    }
    return { name: L, sub: "" };
  }

  // Risk, in % of weeks [L-5]. Only what the run measured.
  // What a plan costs the fleet, in % of weeks [L-5]; mirrors risk_of() in scripts/export_site.py.
  function riskOf(m) {
    const r = m.reported || {};
    return { adds_2407_per_week: r.mean_2407_adds_per_week, share_weeks_with_2407_adds: r.share_weeks_with_2407_adds,
      spares_flown_per_week: r.mean_spare_sorties_per_week, share_weeks_with_spare_flown: r.share_weeks_with_spare_flown,
      first_go_need: r.first_go_need, share_next_monday_short: r.share_next_monday_below_first_go,
      recovery_target: m.recovery.target, share_below_recovery_target: m.recovery.share_short,
      next_monday_ready_mean: m.distributions.next_monday_ready.mean };
  }

  function riskText(fix, base) {
    const r = fix.risk || riskOf(fix.record.metrics);
    const parts = [];
    if (r.share_weeks_with_2407_adds > 0) parts.push(`${pct(r.share_weeks_with_2407_adds)} of weeks need an add`);
    const hours = (fix.cost || "").match(/(\d+) more repair hours/);
    if (hours) return `+${hours[1]} shift hours, ${Math.abs(fix._gain) < 0.05 ? "no gain" : "for " + pts(fix._gain) + " pts"}`;
    if (/fewer sortie/.test(fix.label)) {
      const flown = fix.record.metrics.distributions.sorties_flown.mean - base.distributions.sorties_flown.mean;
      parts.push(`${Math.abs(flown).toFixed(1)} fewer sorties flown a week`);
    }
    if (r.share_next_monday_short !== undefined) parts.push(`short next Mon ${pct(r.share_next_monday_short, 1)}`);
    if (r.recovery_target > r.first_go_need && r.share_below_recovery_target > r.share_next_monday_short)
      parts.push(`no spare ready ${pct(r.share_below_recovery_target - r.share_next_monday_short)}`);
    return parts.join(" · ") || "none";
  }

  /* ------------------------------------------------------------ sidebar */
  function picker(label, key, options, pick, onPick) {
    return h("label", { class: "rx-pick" },
      h("span", { class: "rx-pick__label", text: label }),
      h("select", { onchange: (e) => onPick({ [key]: e.target.value }) },
        options.map((o) => h("option", { value: o.id, selected: pick[key] === o.id, text: o.label || o.name }))));
  }

  function keyInputs(p) {
    const inp = p.simulation.inputs, m = p.record.metrics, mon = m.daily.Mon || Object.values(m.daily)[0];
    const fix = inp.fix_windows || [];
    const longest = fix[fix.length - 1];
    const row = (label, value, sub) => [h("span", { class: "rx-ki__label", text: label }), h("span", { class: "rx-ki__value num", text: value }),
      sub ? h("span", { class: "rx-ki__sub", text: sub }) : null];
    const group = (t) => h("span", { class: "rx-ki__group", text: t });
    const spares = inp.spare_rate ? `${pct(inp.spare_rate)}` : "none";
    return h("div", { class: "card rx-ki" },
      h("h2", { class: "rx-card-title", text: "Key inputs" }),
      h("div", { class: "rx-ki__grid" },
        group("FLEET"),
        row("Aircraft (PAI)", String(inp.pai)),
        row("Ready Monday", `${Math.round(mon.ready_p50)} of ${inp.pai}`, `${pct(inp.mc_rate)} MC rate`),
        group("LOSSES"),
        row("Break rate", pct(inp.break_rate, 1)),
        row("Abort rate", pct(inp.ground_abort_rate, 1), "ground aborts"),
        longest ? row(`Fixed in ${longest.hours} h`, pct(longest.rate), fix.slice(0, -1).map((w) => `${w.hours} h ${pct(w.rate)}`).join(" · ")) : null,
        group("WEEK · SORTIES"),
        row("Planned", String(inp.weekly_sorties)),
        row("Required", String(inp.required_sorties)),
        row("Spares", spares),
        p.recovery === "flex" ? row("2407 adds", "allowed") : null),
      h("a", { class: "button secondary rx-ki__run", href: "#planner", text: "Run this example myself", onclick: () => { window.tpsPendingConfig = { config: p.record.config, result: p.kpis.weeks_meeting_every_requirement, seed: p.simulation.seed, weeks: p.simulation.runs_used }; } }));
  }

  /* ------------------------------------------------------------ 1 · the answer */
  // 100 weeks, failing ones spread the same way every time so the grid doesn't jump between visits.
  function weekGrid(share) {
    const pass = Math.round(share * 100);
    const order = Array.from({ length: 100 }, (_, i) => i).sort((a, b) => ((a * 37) % 101) - ((b * 37) % 101));
    const passing = new Set(order.slice(0, pass));
    return h("div", { class: "rx-grid-wrap" },
      h("div", { class: "rx-grid", role: "img", "aria-label": `100 simulated weeks: ${pass} pass, ${100 - pass} fail` },
        Array.from({ length: 100 }, (_, i) => h("i", { class: passing.has(i) ? "pass" : "fail" }))),
      h("span", { class: "rx-grid__key" }, h("i", { class: "fail" }), ` a week that fails: ${100 - pass} of every 100 (${pass} pass)`));
  }

  function answer(p) {
    const m = p.record.metrics, k = p.kpis, c = m.components;
    const share = k.weeks_meeting_every_requirement;
    const below = share < BAR;
    const failPerYear = Math.round(52 * (1 - share));
    const required = p.simulation.inputs.required_sorties;
    const ways = [
      ["A day falls short of its schedule", 1 - c.every_day_flown, true],
      [`Fewer than ${required} sorties flown in the week`, 1 - c.meets_required_sorties, false],
      ["Too few jets ready next Monday", m.recovery.share_short, false],
      ["Too few jets ready for a day's lines and spares", 1 - (c.aircraft_ready_every_day ?? 1), false],
      ["A day planned above commit", 1 - (c.plan_within_commit ?? 1), false],
      ["Repair backlog over the limit", 1 - (c.backlog_within_limit ?? 1), false],
    ].filter((w, i) => i < 3 || w[1] >= 0.005);
    const worst = Math.max(...ways.map((w) => w[1]));
    return h("section", { class: "card rx-sec", "aria-labelledby": "rx-answer" },
      h("div", { class: "rx-sec__top" },
        h("span", { class: "rx-step", text: "1 · THE ANSWER" }),
        h("span", { class: "rx-pills" },
          h("span", { class: "pill", text: p.live ? "Your run · live" : "Example · precomputed" }),
          h("span", { class: "pill num", text: `${p.simulation.runs_used.toLocaleString("en-US")} weeks · seed ${p.simulation.seed}` }))),
      h("h1", { id: "rx-answer", class: "rx-answer__title", text: p.live ? `Your plan, ${p.recovery_text}` : `${p.unit_name}, ${p.scenario_label.toLowerCase()}, ${p.recovery_text}` }),
      h("div", { class: "rx-answer__body" },
        h("div", { class: "rx-answer__main" },
          h("div", { class: "rx-headline" },
            h("span", { class: "rx-headline__num num", text: pct(share, 1) }),
            h("span", { class: "rx-headline__text" }, "of simulated weeks", h("br"), "meet every requirement")),
          h("p", { class: "rx-muted", text: `With these inputs, very likely ${(k.ci95[0] * 100).toFixed(1)} to ${(k.ci95[1] * 100).toFixed(1)}% · about ${plural(failPerYear, "week")} a year fail` }),
          h("span", { class: `pill rx-bar-pill ${below ? "is-below" : "is-above"}`, text: below ? "▲ Below the 85% bar" : "✓ Meets the 85% bar" })),
        weekGrid(share)),
      h("div", { class: "rx-rows" },
        h("h2", { class: "rx-sub" }, "Ways a week fails ", h("span", { class: "rx-muted", text: `(of the ${100 - Math.round(share * 100)} in 100)` })),
        ways.map(([label, v, isDay]) => h("div", { class: `rx-row${v === worst && v > 0.05 ? " is-top" : ""}` },
          h("span", {}, v === worst && v > 0.05 ? h("span", { class: "rx-warn", text: "▲ " }) : null, label),
          h("span", { class: "num", text: inHundred(v) }))),
        h("p", { class: "rx-small rx-muted", text: "One week can fail in more than one way, so these can add up to more than the total." })),
      h("p", { class: "rx-plain" },
        `${pct(m.goes.sortie_generation_effectiveness)} of planned sorties fly. The unit flies its ${required} required sorties in ${Math.round(c.meets_required_sorties * 100)} weeks of 100, but flies every planned sortie in only ${Math.round(c.every_day_flown * 100)}.`));
  }

  /* ------------------------------------------------------------ 2 · why weeks fail */
  // What one day looks like, for the panel under the chart.
  function dayDetail(p, d) {
    const m = p.record.metrics;
    if (d.day === "Next Mon") {
      const nm = m.distributions.next_monday_ready;
      return [h("strong", { text: "Next Monday" }),
        h("span", { text: `Needs ${d.needed} ready to start the next week. Typically ${nm.p50} are; ${nm.p10} to ${nm.p90} in the middle 80% of weeks.` }),
        h("span", { class: "num", text: `Short in ${pct(1 - d.p_day_met, 1)} of weeks` })];
    }
    const x = m.daily[d.day] || {};
    const lost = [["ground abort, no spare", x.mean_lost_abort_uncovered], ["not fixed for a later go", x.mean_lost_turn_short], ["no jet for the 1st go", x.mean_lost_first_go_short]]
      .filter(([, v]) => v > 0.005).sort((a, b) => b[1] - a[1]);
    const planned = (x.planned_by_go || []).reduce((t, v) => t + v, 0);
    return [h("strong", { text: DAY[d.day] || d.day }),
      h("span", { text: `${planned} sorties planned (${(x.planned_by_go || []).filter((v, i) => v || i < 2).join("/")} by go). Needs ${d.needed} ready for the 1st go; typically ${d.available_p50} are, ${d.available_p10} to ${d.available_p90} in the middle 80% of weeks.` }),
      h("span", { class: "num", text: `Misses its schedule in ${pct(1 - d.p_day_met, 1)} of weeks · ${(x.mean_sorties_flown || 0).toFixed(1)} sorties flown on average` }),
      lost.length ? h("span", { text: `Lost a day: ${lost.map(([k, v]) => `${v.toFixed(2)} to ${k}`).join(", ")}.` }) : h("span", { text: "Almost never loses a sortie." }),
      x.mean_spares_used ? h("span", { text: `Spares flown: ${x.mean_spares_used.toFixed(2)} a day.` }) : null,
      x.mean_2407_adds ? h("span", { text: `2407 adds: ${x.mean_2407_adds.toFixed(2)} a day.` }) : null];
  }

  function dayChart(p) {
    const days = p.days;
    // Phones get a narrower drawing so every day fits the width at a readable size, with no sideways scroll.
    const narrow = window.matchMedia("(max-width: 600px)").matches;
    const W = narrow ? 340 : 640, H = narrow ? 250 : 230, left = narrow ? 30 : 34, right = narrow ? 4 : 10, top = 12, bottom = 44;
    const yMax = Math.max(4, Math.ceil(Math.max(...days.map((d) => Math.max(d.available_p90, d.needed))) + 1));
    const step = (W - left - right) / days.length;
    const x = (i) => left + step * (i + 0.5);
    const y = (v) => top + (H - top - bottom) * (1 - v / yMax);
    const ticks = []; for (let v = 0; v <= yMax; v += yMax > 12 ? 2 : 1) ticks.push(v);
    const worst = days.reduce((a, d) => (d.p_day_met < a.p_day_met ? d : a), days[0]);
    const panel = h("div", { class: "rx-daypanel", "aria-live": "polite" });
    const cols = [];
    const pick = (i) => {
      cols.forEach((c, k) => { c.classList.toggle("is-on", k === i); c.setAttribute("aria-pressed", String(k === i)); });
      panel.replaceChildren(...dayDetail(p, days[i]).filter(Boolean));
    };
    const svgEl = s("svg", { viewBox: `0 0 ${W} ${H}`, role: "group", "aria-label": `Jets ready each day against what the day needs. Choose a day for its detail.` },
        ticks.map((v) => s("g", {}, s("line", { x1: left, x2: W - right, y1: y(v), y2: y(v), class: "rx-gridline" }),
          s("text", { x: left - 6, y: y(v) + 4, "text-anchor": "end", class: "rx-axis" }, String(v)))),
        narrow ? s("text", { x: left - 4, y: H - 8, "text-anchor": "end", class: "rx-axis" }, "miss") : null,
        days.map((d, i) => {
          const g = s("g", { class: "rx-col", tabindex: "0", role: "button", "aria-pressed": "false",
            "aria-label": `${d.day}: ${d.available_p50} ready typically, ${d.needed} needed, misses its schedule in ${Math.round((1 - d.p_day_met) * 100)}% of weeks` },
            s("rect", { x: x(i) - step / 2 + 2, y: top - 8, width: step - 4, height: H - top + 6, rx: 8, class: "rx-col__hit" }),
            s("rect", { x: x(i) - step * 0.17, y: y(d.available_p90), width: step * 0.34, height: Math.max(2, y(d.available_p10) - y(d.available_p90)), rx: 3, class: "rx-range" }),
            s("circle", { cx: x(i), cy: y(d.available_p50), r: 4, class: "rx-mid" }),
            s("line", { x1: x(i) - step * 0.36, x2: x(i) + step * 0.36, y1: y(d.needed), y2: y(d.needed), class: "rx-need" }),
            s("text", { x: x(i), y: H - 24, "text-anchor": "middle", class: `${d === worst ? "rx-day is-worst" : "rx-day"}${narrow && d.day === "Next Mon" ? " rx-day--sm" : ""}` }, d.day),
            s("text", { x: x(i), y: H - 8, "text-anchor": "middle", class: d === worst ? "rx-miss is-worst" : "rx-miss" },
              narrow ? `${Math.round((1 - d.p_day_met) * 100)}%` : d.day === "Next Mon" ? `${Math.round((1 - d.p_day_met) * 100)}% short` : `${Math.round((1 - d.p_day_met) * 100)}% miss`));
          g.addEventListener("mouseenter", () => pick(i));
          g.addEventListener("focus", () => pick(i));
          g.addEventListener("click", () => pick(i));
          g.addEventListener("keydown", (e) => {
            if (e.key === "ArrowRight" || e.key === "ArrowLeft") { e.preventDefault(); const k = (i + (e.key === "ArrowRight" ? 1 : days.length - 1)) % days.length; cols[k].focus(); }
          });
          cols.push(g);
          return g;
        }));
    pick(days.indexOf(worst));
    return h("figure", { class: "rx-chart" }, svgEl,
      h("figcaption", { class: "rx-legend" },
        h("span", {}, h("i", { class: "k-range" }), "Jets ready, middle 80% of weeks"),
        h("span", {}, h("i", { class: "k-mid" }), "Typical"),
        h("span", {}, h("i", { class: "k-need" }), "Needed (first go + spares; next Monday: recovery)"),
        h("span", { class: "rx-hint", text: "Point at or tap a day for its detail" })),
      panel);
  }

  // One cause list, the same on every run: shares move, rows never do.
  function causes(p) {
    const m = p.record.metrics, sh = (m.causes.all_weeks || {}).shares || {};
    const share = (k) => (sh[k] === undefined ? 0 : sh[k]);
    const val = (v) => (v < 0.005 && v > 0 ? "under 1%" : pct(v));
    const rows = [
      ["Maintenance", [
        ["Ground abort, no spare left", "A prepared jet can’t launch and nothing covers it", "Spares · 2407 adds", val(share("lost_abort_uncovered"))],
        ["MND, 1st go: not ready in time", "No jet ready for a first-go line", "Fewer 1st-go lines · MC rate · a spare", val(share("lost_first_go_short"))],
        ["MND, later go: not fixed in time", "The jet wasn’t turned or fixed for its next go", "Fewer later-go sorties · move a sortie · fix rates", val(share("lost_turn_short"))]]],
      ["Maintenance · next model update", [
        ["Air abort", "Launches, then breaks in flight", "Break rate · a spare on a later go", null],
        ["Supply (parts)", "Inside the fix rates today", "Fix rates · cannibalization", null]]],
      ["Non-maintenance · next model update", [
        ["Weather", "", "Overscheduling · move sorties", null],
        ["Operations", "Aircrew, range or mission changes", "Overscheduling · spares", null],
        ["Other", "ATC, higher headquarters", "Overscheduling", null]]],
    ];
    const r = m.reported;
    return h("div", { class: "rx-causes" },
      h("div", { class: "rx-crow rx-crow--head" }, h("span", { text: `Lost sorties by cause · about ${m.causes.mean_lost_per_week.toFixed(1)} a week` }),
        h("span", { text: "Changes to try (section 3)" }), h("span", { text: "share" })),
      rows.map(([group, list]) => [h("div", { class: "rx-sep", text: group }),
        list.map(([name, sub, tryText, v]) => h("div", { class: `rx-crow${v === null ? " is-dim" : ""}` },
          h("span", { class: "rx-crow__name" }, h("span", { text: name }), sub ? h("span", { class: "rx-small", text: sub }) : null),
          h("span", { class: "rx-small", text: tryText }),
          v === null ? h("span", { class: "pill rx-pill-sm", text: "not modeled yet" }) : h("span", { class: "num", text: v })))]),
      h("div", { class: "rx-sep", text: "Spares used" }),
      h("div", { class: "rx-crow" }, h("span", { class: "rx-crow__name" }, h("span", { text: "Spares flown to cover a loss" }), h("span", { class: "rx-small", text: "How hard the plan leans on its spares" })),
        h("span", { class: "rx-small", text: "Spares (section 3)" }),
        h("span", { class: "num", text: p.simulation.inputs.spare_rate ? `${r.mean_spare_sorties_per_week.toFixed(1)} a week` : "none scheduled" })),
      h("div", { class: "rx-crow" }, h("span", { class: "rx-crow__name" }, h("span", { text: "2407 adds used" })),
        h("span", { class: "rx-small", text: "2407 adds (section 3)" }),
        h("span", { class: "num", text: p.recovery === "flex" ? `${r.mean_2407_adds_per_week.toFixed(1)} a week` : "not allowed" })));
  }

  function why(p) {
    const days = p.days.filter((d) => d.day !== "Next Mon");
    const worst = days.reduce((a, d) => (d.p_day_met < a.p_day_met ? d : a), days[0]);
    const cause = (p.record.metrics.causes.main_cause || "").replace("lost_", "");
    const line = worst ? `${DAY[worst.day]} misses its schedule in ${Math.round((1 - worst.p_day_met) * 100)}% of weeks, with ${worst.available_p50} jets ready to fly ${worst.needed}.` : "";
    return h("section", { class: "card rx-sec", "aria-labelledby": "rx-why" },
      h("span", { class: "rx-step", text: "2 · WHY WEEKS FAIL" }),
      h("h2", { id: "rx-why", class: "rx-title", text: "Where the week slips, and why" }),
      h("p", { class: "rx-muted", text: `${line} ${cause === "abort_uncovered" ? "Most lost sorties are aborts with no spare to cover them." : cause === "turn_short" ? "Most lost sorties are jets not turned in time for a later go." : ""}` }),
      dayChart(p),
      causes(p));
  }

  /* ------------------------------------------------------------ 3 · what to change */
  const GROUPS = [["helps", "✓ Clearly helps"], ["little", "≈ Little or no effect"], ["more", "? Needs more runs"], ["worse", "✕ Makes it worse"]];
  // One run per change (a Planner run) has no interval, so it can't say "clearly" [L-4].
  const ONE_RUN_GROUPS = [["helps", "▲ Higher on this run"], ["little", "≈ Within a point on this run"], ["more", "? Needs more runs"], ["worse", "▼ Lower on this run"]];

  function fixRows(p) {
    const base = p.record.metrics, b0 = base.probability_success * 100;
    const fixes = (p.insights.fixes || []).filter((f) => f.kind !== "baseline").map((f) => {
      const single = f.record.metrics.probability_success * 100 - b0;
      const pr = f.paired;
      const gain = pr ? pr.mean : single;
      let group = pr ? pr.group : (Math.abs(single) < 1 ? "little" : single > 0 ? "helps" : "worse");
      return { ...f, _gain: gain, _low: pr ? pr.low : null, _high: pr ? pr.high : null, _group: group, _rate: Math.min(100, Math.max(0, b0 + gain)) };
    });
    fixes.sort((a, b) => b._gain - a._gain);
    return { b0, fixes };
  }

  function change(p) {
    const { b0, fixes } = fixRows(p);
    const base = p.record.metrics;
    const cfg = p.record.config;
    const paired = p.insights.paired;
    const PLOT = 420;
    const X = (v) => (v / 100) * PLOT;
    const best = fixes.filter((f) => f.label !== "Allow 2407 adds" && f._group === "helps")[0];
    const row = (f) => {
      const n = changeName(f, cfg);
      const goal = b0 < BAR * 100 && f._rate >= BAR * 100;
      const iv = f._low === null ? "one seed" : (f._low === f._high ? "0 on every run" : `95%: ${pts(f._low)} to ${pts(f._high)}`);
      const lo = X(Math.min(b0, f._rate)), wid = Math.abs(X(f._rate) - X(b0));
      const deltas = f.paired && f.paired.deltas ? f.paired.deltas : null;
      const r = f.risk || riskOf(f.record.metrics);
      const detail = h("div", { class: "rx-lev__more", hidden: true },
        f.cost ? h("p", {}, h("strong", { text: "What it takes: " }), f.cost) : null,
        deltas ? h("p", {}, h("strong", { text: `Gain on each of ${deltas.length} seeds: ` }), h("span", { class: "num", text: deltas.map((d) => pts(d)).join(" · ") }), " points.") : h("p", { text: "One seed only: test it on more seeds before relying on the size of the gain." }),
        h("p", {}, h("strong", { text: "With this change: " }),
          `short next Monday in ${pct(r.share_next_monday_short, 1)} of weeks (today ${pct(base.reported.share_next_monday_below_first_go, 1)})` +
          (r.share_weeks_with_spare_flown > 0 ? `; a spare flies in ${pct(r.share_weeks_with_spare_flown)} of weeks` : "") +
          (r.share_weeks_with_2407_adds > 0 ? `; ${pct(r.share_weeks_with_2407_adds)} of weeks need a 2407 add, ${r.adds_2407_per_week.toFixed(1)} a week on average` : "") + "."));
      const rowEl = h("div", { class: `rx-lev g-${f._group}${goal ? " is-goal" : ""}`, tabindex: "0", role: "button", "aria-expanded": "false",
        onclick: () => toggle(), onkeydown: (e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); toggle(); } } },
        h("div", { class: "rx-lev__text" },
          h("span", { class: "rx-lev__name", text: n.name }),
          n.sub ? h("span", { class: "rx-small", text: n.sub }) : null,
          goal ? h("span", { class: "pill rx-goal-pill", text: "★ Reaches 85%" }) : null,
          r.share_weeks_with_2407_adds > 0 ? h("span", { class: "rx-small", text: `About ${r.adds_2407_per_week.toFixed(1)} adds a week` }) : null,
          h("span", { class: "rx-small" }, h("span", { class: "rx-risk", text: "Risk: " }), riskText(f, base))),
        h("span", { class: "rx-lev__plot", "aria-hidden": "true" },
          h("span", { class: "rx-lev__line", style: `left:${lo}px;width:${wid}px` }),
          f._low !== null && f._high > f._low ? h("span", { class: "rx-lev__ci", style: `left:${X(b0 + f._low)}px;width:${Math.max(3, X(f._high - f._low))}px` }) : null,
          deltas ? deltas.map((d) => h("span", { class: "rx-lev__seed", style: `left:${X(Math.min(100, Math.max(0, b0 + d)))}px` })) : null,
          h("span", { class: "rx-lev__dot", style: `left:${X(f._rate)}px` }),
          h("span", { class: "rx-lev__tip num", style: `left:${X(f._rate)}px`, text: `${Math.round(b0)}% → ${Math.round(f._rate)}%` })),
        h("span", { class: "rx-lev__num" },
          h("span", { class: "num rx-lev__rate", text: `${Math.round(f._rate)}%` }),
          h("span", { class: "num rx-small", text: `${pts(f._gain)} pts` }),
          h("span", { class: "num rx-tiny", text: iv }),
          h("span", { class: "rx-lev__chev", "aria-hidden": "true", text: "▾" })));
      function toggle() {
        const open = detail.hidden;
        detail.hidden = !open;
        rowEl.setAttribute("aria-expanded", String(open));
        rowEl.classList.toggle("is-open", open);
      }
      return [rowEl, detail];
    };
    const margins = p.insights.margins || [];
    const one = margins.filter((m) => m.status === "reaches_at");
    const none = margins.filter((m) => m.status !== "reaches_at" && m.status !== "already");
    const label = (m) => ({ break_rate: "Break", mc_rate: "MC", fix_speed: "fix", ground_abort_rate: "ground abort" })[m.input] || m.label;
    return h("section", { class: "card rx-sec", "aria-labelledby": "rx-fix" },
      h("span", { class: "rx-step", text: "3 · WHAT TO CHANGE" }),
      h("h2", { id: "rx-fix", class: "rx-title", text: "Changes tested against this week" }),
      h("p", { class: "rx-muted", text: paired
        ? "Dot: weeks that pass with the change. Line: gain over today. Number: 95% interval from 6 paired runs. Tap a change for each seed and what it takes."
        : "Dot: weeks that pass with the change. Line: gain over today. One run each; the example shows intervals." }),
      h("p", { class: "rx-muted rx-small" }, h("span", { class: "rx-risk", text: "Risk" }),
        `, in % of weeks. Short next Mon: fewer jets ready than Monday’s first go needs (${pct(base.reported.share_next_monday_below_first_go, 1)} today).`),
      h("div", { class: "rx-lev rx-lev--axis" },
        h("span", { class: "rx-small" }, h("i", { class: "k-today" }), ` today ${Math.round(b0)}%  `, h("i", { class: "k-bar" }), " bar 85%"),
        h("span", { class: "rx-lev__plot rx-lev__ticks num" }, [0, 25, 50, 75, 100].map((v) => h("span", { style: `left:${X(v)}px`, text: String(v) }))),
        h("span", { class: "rx-small rx-right", text: "% of weeks" })),
      h("div", { class: "rx-levs", style: `--today:${X(b0)}px;--bar:${X(85)}px` },
        (paired ? GROUPS : ONE_RUN_GROUPS).map(([g, title]) => {
          const list = fixes.filter((f) => f._group === g);
          if (!list.length) return null;
          return h("div", { class: "rx-group" }, h("strong", { class: `rx-group__title g-${g}`, text: title }), list.map(row),
            g === "helps" && best ? h("p", { class: "rx-small rx-best" }, "Best within the unit’s control: ", h("strong", { text: changeName(best, cfg).name }), ` (${Math.round(best._rate)}%).`) : null);
        })),
      margins.length && b0 < BAR * 100 ? h("div", { class: "rx-take" },
        h("strong", { text: "To reach 85% by changing one rate" }),
        h("ul", {},
          one.map((m) => m.input === "fix_speed"
            ? h("li", {}, "Fix rates: ", h("strong", { class: "num", text: `${Math.round(m.value * 100)}%` }), " of today’s speed.")
            : h("li", {}, `${m.label}: `, h("strong", { class: "num", text: pct(m.current, 1) }), m.value > m.current ? " up to " : " down to ", h("strong", { class: "num", text: pct(m.value, 1) }), ".")),
          none.length ? h("li", { text: `${none.map(label).join(", ").replace(/, ([^,]*)$/, " or $1")} rates: none.`.replace(/^./, (c) => c.toUpperCase()) }) : null,
          h("li", { text: "What works: an aircraft ready to cover a loss." }))) : null);
  }

  /* ------------------------------------------------------------ 4 · how sure */
  function howSure(p) {
    const k = p.kpis, paired = p.insights.paired, sim = p.simulation;
    const seeds = paired ? paired.baseline : null;
    return h("section", { class: "card rx-sec", "aria-labelledby": "rx-sure" },
      h("span", { class: "rx-step", text: "4 · HOW SURE" }),
      h("h2", { id: "rx-sure", class: "rx-title", text: "How much to trust the number" }),
      h("div", { class: "rx-rows" },
        h("div", { class: "rx-row" }, h("span", { text: "95% range for the headline" }), h("span", { class: "num", text: `${(k.ci95[0] * 100).toFixed(1)} to ${(k.ci95[1] * 100).toFixed(1)}%` })),
        seeds ? h("div", { class: "rx-row" }, h("span", { text: `Same week on ${seeds.length} seeds` }), h("span", { class: "num", text: `${Math.min(...seeds).toFixed(1)} to ${Math.max(...seeds).toFixed(1)}%` })) : null,
        h("div", { class: "rx-row" }, h("span", { text: "Weeks simulated" }), h("span", { class: "num", text: sim.runs_used.toLocaleString("en-US") })),
        h("div", { class: "rx-row" }, h("span", { text: "Checked against real past weeks" }), h("span", { class: "pill rx-pill-sm", text: p.live ? "Not yet" : "Not yet: example inputs only" })),
        h("div", { class: "rx-row" }, h("span", { text: "Model" }), h("span", { class: "num", text: `${p.model_version} · build ${String(p.commit).slice(0, 7)}` }))),
      h("p", { class: "rx-muted rx-small", text: (p.live ? "The answer is only as good as the rates entered. Each" : "Inputs are synthetic, so this shows the method, not any unit’s readiness. Each")+" simulated week starts fresh from the MC rate; wear that carries from one week to the next isn’t modeled yet." }));
  }

  /* ------------------------------------------------------------ page */
  function render(target, p, index, pick, onPick) {
    p.recovery_text = p.recovery === "flex" ? "2407 adds" : p.simulation.inputs.spare_rate ? `${pct(p.simulation.inputs.spare_rate)} spares` : "no spares scheduled";
    const losses = index.recovery.map((r) => ({ ...r, label: r.id === "spares" && p.recovery === "spares" && !p.simulation.inputs.spare_rate ? "No spares scheduled" : r.label }));
    target.replaceChildren(h("div", { class: "rx" },
      h("aside", { class: "rx-side" },
        h("div", { class: "card rx-ex" },
          h("h2", { class: "rx-card-title", text: "Example" }),
          picker("Unit", "unit", index.units, pick, onPick),
          picker("Week", "scenario", index.scenarios, pick, onPick),
          picker("Losses covered by", "recovery", losses, pick, onPick)),
        keyInputs(p)),
      h("div", { class: "rx-main" }, answer(p), why(p), change(p), howSure(p))));
  }

  /* ------------------------------------------------------------ live runs (Planner) */
  // A planner run in the same shape as an exported preset, so the four sections read it the same way.
  function fromRecord(record, extra = {}) {
    const m = record.metrics, cfg = record.config, rates = cfg.rates || {}, rules = cfg.rules || {}, opts = cfg.options || {};
    const flying = (rules.flying_days || Object.keys(m.daily)).filter((d) => m.daily[d]);
    const days = flying.map((d) => ({ day: d, needed: m.daily[d].aircraft_needed, p_day_met: 1 - m.daily[d].share_missing_schedule,
      available_p10: m.daily[d].ready_p10, available_p50: m.daily[d].ready_p50, available_p90: m.daily[d].ready_p90 }));
    const nm = m.distributions.next_monday_ready;
    days.push({ day: "Next Mon", needed: m.recovery.target, p_day_met: 1 - m.recovery.share_short,
      available_p10: nm.p10, available_p50: nm.p50, available_p90: nm.p90 });
    const spare = rules.spare_rate || 0;
    return {
      live: true, unit_name: record.name || cfg.name || "Your plan", scenario_label: "Your week",
      recovery: opts.allow_2407_adds ? "flex" : "spares",
      recovery_text: opts.allow_2407_adds ? "2407 adds allowed" : spare ? `${pct(spare)} spares` : "no spares scheduled",
      simulation: { runs_used: m.iterations, seed: record.seed,
        inputs: { pai: (cfg.inventory || {}).pai, mc_rate: rates.mc_rate, break_rate: rates.break_rate, ground_abort_rate: rates.ground_abort_rate,
          spare_rate: spare, commit_rate: rules.commit_rate, weekly_sorties: m.plan.planned_sorties, required_sorties: m.plan.required_sorties } },
      kpis: { weeks_meeting_every_requirement: m.probability_success, ci95: [m.ci95_low, m.ci95_high] },
      risk: riskOf(m), days, record,
      insights: { fixes: extra.fixes || null, margins: extra.margins || null, paired: null },
      model_version: record.model_version, commit: record.build_commit,
    };
  }

  // The planner's full result: the same four sections, without the example pickers.
  function renderLive(target, p, onTest) {
    const fixes = p.insights.fixes;
    const testCard = h("section", { class: "card rx-sec" },
      h("span", { class: "rx-step", text: "3 · WHAT TO CHANGE" }),
      h("h2", { class: "rx-title", text: "Test changes against this week" }),
      h("p", { class: "rx-muted", text: "Runs each change once, with your run’s seed. Takes a minute or two in this browser. One run each can’t separate small changes from chance." }),
      h("button", { type: "button", class: "primary", "data-needs-idle": "", onclick: onTest, text: "Test the changes" }));
    target.replaceChildren(h("div", { class: "rx-main rx-live" }, answer(p), why(p), fixes ? change(p) : testCard, howSure(p)));
  }

  window.TPSResults = { render, renderLive, fromRecord, riskOf, changeName, riskText };
})();
