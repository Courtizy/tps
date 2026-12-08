/* The Results screen: one page, six sections (answer, why, best week, what to change, risk, how sure).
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
    // A variant group's change names the group, then the change as a pooled unit would say it [V-7]
    if (fix.kind !== "combined" && (m = L.match(/^(.+?): (.)(.*)$/)) && cfg.variant_groups && cfg.variant_groups[m[1]]) {
      const inner = changeName({ label: m[2].toUpperCase() + m[3] }, { ...cfg, ...cfg.variant_groups[m[1]] });
      const planned = inner.sub.match(/^(\d+) planned/);
      return { name: `${m[1]}: ${inner.name}`, sub: planned ? `${planned[1]} ${m[1]} sorties planned` : inner.sub };
    }
    if (fix.kind === "combined" && fix.parts) {
      // spares first, 2407 adds to cover the rest [D-4]
      const [a, b] = [...fix.parts].sort((x, y) => /2407/.test(x) - /2407/.test(y)).map((label) => changeName({ label }, cfg).name);
      return { name: /2407/.test(b) ? `${a}, then 2407 adds` : `${a} and ${b}`, sub: /2407/.test(b) ? "Spares first, 2407 adds for the rest" : "The two best changes together" };
    }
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
    const groups = p.variant_groups || [];
    const opts = (p.record.config || {}).options || {};
    const lastGo = opts.last_go_break_factor;   // [E-6]
    return h("div", { class: "card rx-ki" },
      h("h2", { class: "rx-card-title", text: "Key inputs" }),
      h("div", { class: "rx-ki__grid" },
        group("FLEET"),
        row("Aircraft (PAI)", String(inp.pai)),
        row("Ready Monday", `${Math.round(mon.ready_p50)} of ${inp.pai}`, `${pct(inp.mc_rate)} MC rate`),
        group("LOSSES"),
        row("Break rate", pct(inp.break_rate, 1)),
        row("Abort rate", pct(inp.ground_abort_rate, 1), "ground aborts"),
        lastGo && lastGo !== 1 ? row("Last go breaks", `${lastGo}×`, "earlier goes' rate") : null,
        longest ? row(`Fixed in ${longest.hours} h`, pct(longest.rate), fix.slice(0, -1).map((w) => `${w.hours} h ${pct(w.rate)}`).join(" · ")) : null,
        group("WEEK · SORTIES"),
        row("Planned", String(inp.weekly_sorties)),
        row("Required", String(inp.required_sorties)),
        row("Spares", spares),
        p.recovery === "flex" ? row("2407 adds", "allowed", [opts.adds_per_week_limit != null ? `at most ${opts.adds_per_week_limit} a week` : "", opts.add_refusal_rate ? `${pct(opts.add_refusal_rate)} refused` : ""].filter(Boolean).join(" · ") || null) : null,
        groups.length ? [group("VARIANT GROUPS"), groups.map((g) => row(g.name, `${g.pai} aircraft`, `${g.weekly_sorties} sorties a week`))] : null),
      groups.length
        ? h("p", { class: "rx-small rx-ki__run", text: "Variant groups run from a config file for now; the Planner form edits one pooled fleet." })
        : h("a", { class: "button secondary rx-ki__run", href: "#planner", text: "Run this example myself", onclick: () => { window.tpsPendingConfig = { config: p.record.config, result: p.kpis.weeks_meeting_every_requirement, seed: p.simulation.seed, weeks: p.simulation.runs_used }; } }));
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

  // Sorties flown and lost a week, beside the strict week share: a week can fly most of its sorties and still fail.
  function sortieLine(p) {
    const m = p.record.metrics, planned = p.simulation.inputs.weekly_sorties;
    const flown = m.distributions.sorties_flown.mean, lost = m.causes ? m.causes.mean_lost_per_week : null;
    if (!planned || flown === undefined) return null;
    return h("p", { class: "rx-sorties" },
      h("span", { class: "num rx-sorties__num", text: flown.toFixed(1) }), ` of ${planned} planned sorties fly in an average week`,
      lost !== null ? [" · ", h("span", { class: "num rx-sorties__num", text: lost.toFixed(1) }), " lost"] : null);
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
          sortieLine(p),
          h("p", { class: "rx-muted", text: `Simulation noise only: ${Math.floor(k.ci95[0] * 100)} to ${Math.ceil(k.ci95[1] * 100)}% with these inputs exactly. The input rates are the bigger uncertainty (see the sensitivity lab). About ${plural(failPerYear, "week")} a year fail.` }),
          h("span", { class: `pill rx-bar-pill ${below ? "is-below" : "is-above"}`, text: below ? "▲ Below the 85% bar" : "✓ Meets the 85% bar" }),
          h("p", { class: "rx-small rx-muted rx-bar-src", text: "The 85% bar is a set target carried over from the original TPS, not a published Air Force standard." })),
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
        p.insights && p.insights.season ? ["Weather", "Cancellations aren't modeled; seasonal abort, break and fix rates are (Through the year)", "Overscheduling · move sorties", null, "rates only"]
          : ["Weather", "", "Overscheduling · move sorties", null],
        ["Operations", "Aircrew, range or mission changes", "Overscheduling · spares", null],
        ["Other", "ATC, higher headquarters", "Overscheduling", null]]],
    ];
    const r = m.reported;
    return h("div", { class: "rx-causes" },
      h("div", { class: "rx-crow rx-crow--head" }, h("span", { text: `Lost sorties by cause · about ${m.causes.mean_lost_per_week.toFixed(1)} a week` }),
        h("span", { text: "Changes to try (section 3)" }), h("span", { text: "share" })),
      rows.map(([group, list]) => [h("div", { class: "rx-sep", text: group }),
        list.map(([name, sub, tryText, v, pill]) => h("div", { class: `rx-crow${v === null ? " is-dim" : ""}` },
          h("span", { class: "rx-crow__name" }, h("span", { text: name }), sub ? h("span", { class: "rx-small", text: sub }) : null),
          h("span", { class: "rx-small", text: tryText }),
          v === null ? h("span", { class: "pill rx-pill-sm", text: pill || "not modeled yet" }) : h("span", { class: "num", text: v })))]),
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
      byGroup(p),
      causes(p));
  }

  // [V-6] Which variant group the failed weeks come from. Each group flies only its own lines.
  function byGroup(p) {
    const vg = p.record.metrics.variant_groups;
    if (!vg) return null;
    const CAUSE = { lost_abort_uncovered: "aborts, no spare left", lost_turn_short: "not turned in time", lost_first_go_short: "too few ready for the first go" };
    const worst = vg.groups.find((g) => g.name === vg.bottleneck);
    return h("div", { class: "rx-causes rx-groups" },
      h("div", { class: "rx-sep", text: "By variant group · aircraft can’t stand in for another group’s lines" }),
      worst ? h("p", { class: "rx-muted", text: `${worst.name} (${worst.pai} aircraft) is the bottleneck: it falls short in ${pct(worst.share_of_failed_weeks)} of the weeks that fail, and holds its own lines in ${pct(worst.probability_success)} of weeks.` }) : null,
      h("div", { class: "rx-crow rx-crow--head" }, h("span", { text: "Group" }), h("span", { text: "Weakest day · main loss" }), h("span", { text: "in failed weeks" })),
      vg.groups.map((g) => h("div", { class: `rx-crow${g.name === vg.bottleneck ? " is-bottleneck" : ""}` },
        h("span", { class: "rx-crow__name" }, h("span", { text: g.name }),
          h("span", { class: "rx-small", text: `${g.pai} aircraft, ${g.ready_at_start} ready Monday · ${g.planned_sorties} sorties a week · holds its own lines in ${pct(g.probability_success)} of weeks` })),
        h("span", { class: "rx-small", text: g.weakest_day ? `${DAY[g.weakest_day]} · ${CAUSE[g.causes.main_cause] || "no losses"}` : "No day at risk" }),
        h("span", { class: "num", text: pct(g.share_of_failed_weeks) }))));
  }

  /* ------------------------------------------------------------ 3 · the best week [P-8] */
  // Display only: every number comes from the pattern search the engine ran (tps.L3_levers.patterns).
  function shape(p) {
    const S = p.insights.search, cfg = p.record.config;
    const head = [h("span", { class: "rx-step", text: "3 · THE BEST WEEK" }),
      h("h2", { id: "rx-shape", class: "rx-title", text: "The best week this unit can fly" })];
    const sec = (...kids) => h("section", { class: "card rx-sec", "aria-labelledby": "rx-shape" }, head, kids);
    if (cfg.variant_groups) return sec(h("p", { class: "rx-muted", text: "The pattern search moves a pooled fleet's lines only, so it isn't offered for a mixed fleet yet." }));
    if (!S || !S.analysis) return p.live ? sec(h("p", { class: "rx-muted", text: "How many sorties can this unit schedule, and how should they spread across the week? Search week shapes in the Deeper dive below." })) : null;
    const A = S.analysis, bar = A.success_target, cur = A.current;
    const cover = `${S.spares ? `${pct(S.spares)} spares` : "no spares"}${S.adds ? ", 2407 adds allowed" : ""}`;
    const rate = (i) => (i.confirmed ? pct(i.success) : `about ${pct(i.success)}`);
    const name = (i) => `${i.detail}`;
    const cap = A.max_sustained;
    const capLine = cap
      ? h("p", { class: "rx-shape__cap" }, "With today's cover (", cover, "), this unit can sustain up to ",
          h("strong", { class: "num", text: `${cap.weekly_sorties} sorties a week` }), ` at the ${pct(bar)} bar. Its best shape at that size is `,
          h("strong", { text: name(cap.best) }), ` (${cap.best.family}), holding ${rate(cap.best)} of weeks.`,
          cap.weekly_sorties < A.required_sorties ? ` That is ${A.required_sorties - cap.weekly_sorties} short of the ${A.required_sorties} required.` : ` The requirement is ${A.required_sorties}.`)
      : h("p", { class: "rx-shape__cap" }, `No week shape tested holds ${pct(bar)} at any size from ${Math.min(...A.per_target.map((t) => t.weekly_sorties))} to ${Math.max(...A.per_target.map((t) => t.weekly_sorties))} sorties with today's cover (${cover}). Shape alone can't close the gap; cover can (see What to change).`);
    // the best shape at today's weekly total, against today, both at full length on the same seed
    const row = cur && A.per_target.find((t) => t.weekly_sorties === cur.weekly_sorties);
    const alt = row && row.best;
    const gain = alt && cur ? (alt.success - cur.success) * 100 : 0;
    const todayLine = cur ? h("p", {},
      alt && alt.confirmed && gain >= 1
        ? [`At today's ${cur.weekly_sorties} sorties, `, h("strong", { text: name(alt) }), ` holds ${rate(alt)} of weeks against today's ${rate(cur)}. Today fails ${cur.fails_where}; that shape fails ${alt.fails_where}.`]
        : `At today's ${cur.weekly_sorties} sorties, no shape tested beats today's (${rate(cur)}) by a point. Today fails ${cur.fails_where}.`) : null;
    // trade-offs: today and the confirmed leaders
    const leaders = [cur, ...A.per_target.map((t) => t.best).filter((b) => b && b.confirmed)]
      .filter(Boolean).filter((x, i, all) => all.findIndex((y) => y.index === x.index) === i)
      .sort((a, b) => a.weekly_sorties - b.weekly_sorties || b.success - a.success).slice(0, 8);
    const notes = A.family_notes || Object.fromEntries((A.families || []).map((f) => [f.family, f.family_note]));
    const table = h("div", { class: "table-wrap" }, h("table", { class: "data-table rx-shape__t" },
      h("thead", {}, h("tr", {}, ["Week (sorties a day)", "Shape", "A week", "Holds", "Flown", "Short next Mon", "Spares", "Adds"].map((t) => h("th", { text: t })))),
      h("tbody", {}, leaders.map((i) => h("tr", { class: i.is_current ? "is-today" : (cap && i.index === cap.best.index ? "is-cap" : "") },
        h("td", { class: "num", text: `${i.detail}${i.is_current ? " (today)" : ""}` }),
        h("td", { title: notes[i.family] || "", text: i.family }),
        h("td", { class: "num", text: String(i.weekly_sorties) }),
        h("td", { class: `num${i.success >= bar ? " is-ok" : ""}`, text: rate(i) }),
        h("td", { class: "num", text: i.sorties_flown !== undefined ? i.sorties_flown.toFixed(1) : "—" }),
        h("td", { class: "num", text: i.short_next_monday !== undefined ? pct(i.short_next_monday, 1) : "—" }),
        h("td", { class: "num", text: (i.spares_per_week || 0).toFixed(1) }),
        h("td", { class: "num", text: (i.adds_per_week || 0).toFixed(1) }))))));
    const famNote = [...new Set(leaders.map((i) => i.family))].filter((f) => notes[f]).map((f) => `${f}: ${notes[f]}`).join(" ");
    return sec(capLine, todayLine, table,
      h("p", { class: "rx-small rx-muted", text: `Each row is the best shape tested at that size, rerun at ${S.confirmWeeks.toLocaleString("en-US")} weeks on this run's seed; "about" marks a ${S.screenWeeks.toLocaleString("en-US")}-week screen. Every shape keeps today's cover. Spares and adds are per week. ${famNote}` }));
  }

  /* ------------------------------------------------------------ 4 · what to change */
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

  // [S-4] If the plan leans on 2407 adds: what it holds when 1 add in 4 is refused.
  function refusedText(p) {
    const a = p.insights.risk && p.insights.risk.add_refused;
    if (!a) return "";
    const n = Math.round(1 / a.refusal_rate);
    return `if 1 add in ${n} is refused, it holds ${pct(a.probability_success_refused)} of weeks instead of ${pct(a.probability_success)}`;
  }
  function refusedNote(p, cfg) {
    const t = refusedText(p);
    if (!t) return null;
    const rec = p.insights.risk.recommended;
    const who = rec ? changeName((p.insights.fixes || []).find((f) => f.label === rec) || { label: rec }, cfg).name : "The plan as written";
    return h("p", { class: "rx-small rx-muted rx-noeffect" }, h("strong", { text: `Leaning on adds: ` }), `${who}: ${t}. Each add needs ops and maintenance approval, so a refused one is a lost sortie.`);
  }

  // [L-7] Changes that moved no simulated week are tested but not ranked; say which and why.
  function noEffectNote(p, cfg) {
    const list = p.insights.no_effect || [];
    if (!list.length) return null;
    const hours = list.map((d) => (d.label.match(/^Weekend recovery, (\d+) h$/) || [])[1]).filter(Boolean);
    const names = [...(hours.length ? [`Weekend recovery at ${hours.join(", ").replace(/, (\d+)$/, " and $1")} h`] : []),
      ...list.filter((d) => !/^Weekend recovery/.test(d.label)).map((d) => changeName(d, cfg).name)];
    const reasons = [...new Set(list.map((d) => d.reason))];
    return h("p", { class: "rx-small rx-muted rx-noeffect" },
      h("strong", { text: `Tested, no effect on any result: ${names.join(", ")}. ` }), reasons.join(" "));
  }

  // [L-6] Two changes together can score below one of them alone; say why instead of leaving it to look broken.
  function comboNote(fixes, cfg) {
    const combo = fixes.find((f) => f.kind === "combined" && f.parts);
    if (!combo) return null;
    const better = fixes.filter((f) => combo.parts.includes(f.label) && f._rate > combo._rate + 0.05);
    if (!better.length) return null;
    const alone = better.sort((a, b) => b._rate - a._rate)[0];
    const other = combo.parts.find((x) => x !== alone.label);
    const spare = /spare/i.test(other || "");
    return h("p", { class: "rx-small rx-muted rx-combo-note" },
      h("strong", { text: `Why ${changeName(combo, cfg).name} scores below ${changeName(alone, cfg).name} alone (${Math.round(combo._rate)}% vs ${Math.round(alone._rate)}%): ` }),
      spare
        ? "the extra spare is one more aircraft committed each day, so it isn't free to cover a loss as an add" +
          (/raises next Monday's recovery target/.test(combo.cost || "") ? ", and it raises next Monday's recovery target, so the week has a higher bar to clear." : ".")
        : "the two changes draw on the same aircraft, so together they cover fewer losses than the better one alone.");
  }

  function change(p) {
    const { b0, fixes } = fixRows(p);
    const base = p.record.metrics;
    const cfg = p.record.config;
    const paired = p.insights.paired;
    const PLOT = 420;
    const X = (v) => (v / 100) * PLOT;
    const best = fixes.filter((f) => f.label !== "Allow 2407 adds" && !(f.parts || []).includes("Allow 2407 adds") && f._group === "helps")[0];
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
          h("span", { class: "rx-small" }, h("span", { class: "rx-risk", text: "Risk: " }), riskText(f, base)),
          levelOf(p, f.label) ? h("span", { class: "rx-small" }, "Overall risk ", badge(levelOf(p, f.label)), " (today ", badge(p.insights.risk.initial_overall), ")") : null),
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
      h("span", { class: "rx-step", text: "4 · WHAT TO CHANGE" }),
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
      refusedNote(p, cfg),
      noEffectNote(p, cfg),
      comboNote(fixes, cfg),
      margins.length && b0 < BAR * 100 ? h("div", { class: "rx-take" },
        h("strong", { text: "To reach 85% by changing one rate" }),
        h("ul", {},
          one.map((m) => m.input === "fix_speed"
            ? h("li", {}, "Fix rates: ", h("strong", { class: "num", text: `${Math.round(m.value * 100)}%` }), " of today’s speed.")
            : h("li", {}, `${m.label}: `, h("strong", { class: "num", text: pct(m.current, 1) }), m.value > m.current ? " up to " : " down to ", h("strong", { class: "num", text: pct(m.value, 1) }), ".")),
          none.length ? h("li", { text: `${none.map(label).join(", ").replace(/, ([^,]*)$/, " or $1")} rates: none.`.replace(/^./, (c) => c.toUpperCase()) }) : null,
          h("li", { text: "What works: an aircraft ready to cover a loss." }))) : null);
  }

  /* ------------------------------------------------------------ 4 · risk [D-1..D-5] */
  // Display only: hazards, categories, levels and exposure come from the engine (tps.L3_levers.risk).
  const LEVEL = { L: "Low", M: "Medium", H: "High", EH: "Extremely high" };
  const badge = (lvl, long) => h("span", { class: `rx-lvl rx-lvl--${lvl}`, text: long ? LEVEL[lvl].toUpperCase() : lvl, title: LEVEL[lvl] });
  function levelOf(p, label) {
    const r = p.insights.risk;
    const c = r && r.changes.find((x) => x.label === label);
    return c ? c.overall : null;
  }
  function recFix(p) {
    const r = p.insights.risk;
    return r && r.recommended ? (p.insights.fixes || []).find((f) => f.label === r.recommended) : null;
  }

  function matrix(r, compact) {
    const pins = {};
    r.hazards.forEach((hz, i) => {
      const add = (cat, kind) => { (pins[`${hz.severity}${cat}`] ||= []).push(h("span", { class: `rx-pin rx-pin--${kind}`, text: String(i + 1), title: `${hz.label}: ${kind === "i" ? "today" : "with the change"}` })); };
      add(hz.initial.category, "i");
      if (hz.residual) add(hz.residual.category, "r");
    });
    return h("div", { class: `rx-mx${compact ? " rx-mx--sm" : ""}`, role: "img", "aria-label": "Risk matrix: severity by probability, with each hazard placed today and with the change" },
      h("span", {}), r.matrix.columns.map((c, i) => h("span", { class: "rx-mx__hd", title: r.matrix.probability[i].name, text: c })),
      r.matrix.rows.map((row) => [
        h("span", { class: "rx-mx__rh", text: `${row} ${r.matrix.severity[row]}` }),
        r.matrix.cells[row].map((lvl, i) => {
          const here = pins[`${row}${r.matrix.columns[i]}`];
          return h("span", { class: `rx-mx__c rx-lvl--${lvl}` }, here ? h("span", { class: "rx-mx__pins" }, here) : lvl);
        })]));
  }

  // [D-6] Which mission the severities assume, and why, so a reviewer can disagree with the right thing.
  function severityNote(r) {
    if (!r.mission_name) return null;
    return h("p", { class: "rx-small rx-sev-note" }, h("b", { text: `Severity assumes: ${r.mission_name}. ` }), `${r.severity_basis} `,
      h("span", { class: "rx-muted", text: "Severity is the unit's call: change the week type in the planner (step 4), or set a hazard's own severity in the config." }));
  }
  // [D-5] exposure over a year says something only about a rare hazard
  const rare = (x) => x.share < 0.01;
  function yearText(hz, rec) {
    const one = (x) => (rare(x) ? pct(x.year) : "—");
    return rec ? (rare(hz.initial) || rare(hz.residual) ? `${one(hz.initial)} → ${one(hz.residual)}` : "—") : one(hz.initial);
  }

  function riskSection(p) {
    const r = p.insights.risk;
    if (!r) return null;
    const rec = recFix(p), cfg = p.record.config;
    const recName = rec ? changeName(rec, cfg).name : null;
    const share = (x) => (x === 0 ? "0%" : x < 0.001 ? `${(x * 100).toFixed(2)}%` : pct(x, 1));
    return h("section", { class: "card rx-sec", "aria-labelledby": "rx-risk" },
      h("div", { class: "rx-sec__top" },
        h("span", { class: "rx-step", text: "5 · RISK" }),
        h("button", { type: "button", class: "secondary small no-print", onclick: () => printBrief(p), text: "Print decision brief" })),
      h("h2", { id: "rx-risk", class: "rx-title", text: rec ? "Risk today, and with the best change" : "Risk today" }),
      h("div", { class: "rx-risk-shift" },
        badge(r.initial_overall, true),
        rec ? [h("span", { "aria-hidden": "true", text: "→" }), badge(r.residual_overall, true)] : null,
        h("span", { class: "rx-muted", text: rec ? `with ${recName}, the recommended change. ${r.recommended_reason || ""} Risk is shown to inform; changes are listed by gain.` : "No tested change helps by a point or more, so there is no residual column." })),
      h("div", { class: "rx-risk-grid" },
        h("div", {}, matrix(r),
          h("p", { class: "rx-small rx-muted", text: "○ today · ● with the change. Columns: probability, the share of simulated weeks (DAFPAM 90-803 bands): A Frequent, above 10%; B Likely, above 1%; C Occasional, above 0.1%; D Seldom, above 0.0001%; E Unlikely." }),
          severityNote(r)),
        h("div", { class: "table-wrap" }, h("table", { class: "data-table rx-risk-table stack-table" },
          h("thead", {}, h("tr", {}, h("th", { text: "#" }), h("th", { text: "Hazard, per week" }), h("th", { text: "Today" }), rec ? h("th", { text: "With the change" }) : null, h("th", { text: "In a year" }))),
          h("tbody", {}, r.hazards.map((hz, i) => h("tr", {},
            h("td", { "data-label": "#", text: String(i + 1) }),
            h("td", { "data-label": "Hazard" }, h("span", {}, hz.label, h("span", { class: "rx-small rx-muted", text: ` · ${hz.severity_name}${hz.severity_set_by === "unit" ? ", set by the unit" : ""}` }))),
            h("td", { class: "num", "data-label": "Today" }, h("span", {}, `${share(hz.initial.share)} `, badge(hz.initial.level), ` ${hz.initial.category}`)),
            rec ? h("td", { class: "num", "data-label": "With the change" }, h("span", {}, `${share(hz.residual.share)} `, badge(hz.residual.level), ` ${hz.residual.category}`)) : null,
            h("td", { class: "num", "data-label": "In a year", text: yearText(hz, rec) }))))))),
      h("p", { class: "rx-small rx-muted", text: `"In a year": the chance it happens at least once in ${r.weeks_a_year} weeks, shown only for hazards rarer than 1 week in 100; a more common one happens most years anyway. Matrix: the standard joint risk assessment matrix in DAFI 90-802; check it against your MAJCOM or wing supplement.` }));
  }

  /* ------------------------------------------------------------ the decision brief (one Letter page) */
  function briefSheet(p) {
    const r = p.insights.risk, cfg = p.record.config, m = p.record.metrics;
    const b0 = m.probability_success;
    const { fixes } = fixRows(p);
    const helping = r ? r.changes.filter((c) => c.helps).sort((a, b) => b.gain - a.gain) : [];
    const rec = r && r.recommended ? fixes.find((f) => f.label === r.recommended) : null;
    // Escalation order (schedule, spares, adds) [D-4]: which step each change belongs to.
    const steps = r && r.escalation ? r.escalation : ["schedule", "maintenance", "adds"];
    const stepOf = (label) => { const c = r && r.changes.find((x) => x.label === label); return c ? steps.indexOf(c.escalation) : 1; };
    const helpingFix = (f) => f.label !== (rec && rec.label) && helping.some((c) => c.label === f.label);
    const earlier = rec ? helping.filter((c) => stepOf(c.label) < stepOf(rec.label)).map((c) => fixes.find((f) => f.label === c.label)).filter(Boolean)[0] : null;
    const other = rec ? earlier || fixes.find((f) => helpingFix(f) && f.kind !== "combined") : null;
    const share = (x) => (x === 0 ? "0%" : x < 0.001 ? `${(x * 100).toFixed(2)}%` : pct(x, 1));
    // ---- the turn pattern: as written vs the plan put up for sign-off
    const recM = rec ? rec.record.metrics : null;
    const flyDays = p.days.filter((d) => d.day !== "Next Mon").map((d) => d.day);
    const goesUsed = Math.max(1, ...flyDays.flatMap((d) => [m, recM].filter(Boolean).map((x) => {
      const g = (x.daily[d] || {}).planned_by_go || []; let n = 0; g.forEach((v, i) => { if (v) n = i + 1; }); return n; })));
    const byGo = (x, d) => ((x.daily[d] || {}).planned_by_go || []).slice(0, goesUsed).join("/");
    const missOf = (x, d) => (x.daily[d] || {}).share_missing_schedule || 0;
    const sparesOf = (x, d) => (x.daily[d] || {}).spares_planned || 0;
    const jetsOf = (x, d) => (x.daily[d] || {}).aircraft_needed || 0;
    const addsAllowed = (x) => x.reported && x.reported.mean_2407_adds_per_week > 0;
    const cell = (text, changed, cls = "") => h("td", { class: `brief-mono brief-c${changed ? " brief-chg" : ""}${cls ? ` ${cls}` : ""}`, text });
    const side = (x, d, other) => [
      cell(byGo(x, d), other && byGo(x, d) !== byGo(other, d)),
      cell(String(sparesOf(x, d)), other && sparesOf(x, d) !== sparesOf(other, d)),
      cell(String(jetsOf(x, d)), other && jetsOf(x, d) !== jetsOf(other, d)),
      cell(share(missOf(x, d)), false, missOf(x, d) >= 0.1 ? "brief-bad" : "")];
    const head2 = ["Sorties by go", "Spares", "Jets committed", "Day misses"];
    const weekly = (x) => (x.plan || {}).planned_sorties;
    const patternTable = h("table", { class: "brief-table brief-pat" },
      h("thead", {},
        h("tr", {}, h("th", {}), h("th", { colspan: 4, class: "brief-grp", text: `As written · ${pct(b0, 1)} of weeks hold` }),
          recM ? h("th", { colspan: 4, class: "brief-grp brief-grp--rec", text: `Proposed · ${pct(recM.probability_success, 1)} of weeks hold` }) : null),
        h("tr", {}, h("th", { text: "Day" }), head2.map((t) => h("th", { text: t })), recM ? head2.map((t) => h("th", { text: t })) : null)),
      h("tbody", {},
        flyDays.map((d) => h("tr", {}, h("td", { text: d }), side(m, d, null), recM ? side(recM, d, m) : null)),
        h("tr", { class: "brief-tot" }, h("td", { text: "Week" }),
          cell(`${weekly(m)} sorties`), cell(`${m.plan.required_sorties} req.`), cell(""), cell(""),
          recM ? [cell(`${weekly(recM)} sorties`, weekly(recM) !== weekly(m)), cell(""), cell(""), cell("")] : null),
        h("tr", {}, h("td", { text: "Next Mon" }),
          cell(`${m.recovery.target} ready`), cell(""), cell(""), cell(share(m.recovery.share_short), false, m.recovery.share_short >= 0.1 ? "brief-bad" : ""),
          recM ? [cell(`${recM.recovery.target} ready`, recM.recovery.target !== m.recovery.target), cell(""), cell(""), cell(share(recM.recovery.share_short), false, recM.recovery.share_short >= 0.1 ? "brief-bad" : "")] : null),
        h("tr", {}, h("td", { text: "2407 adds" }),
          h("td", { colspan: 4, class: "brief-small", text: addsAllowed(m) ? `allowed · in ${pct(m.reported.share_weeks_with_2407_adds)} of weeks` : "not used" }),
          recM ? h("td", { colspan: 4, class: `brief-small${addsAllowed(recM) !== addsAllowed(m) ? " brief-chg" : ""}`,
            text: addsAllowed(recM) ? `pre-coordinated · needed in ${pct(recM.reported.share_weeks_with_2407_adds)} of weeks (about ${recM.reported.mean_2407_adds_per_week.toFixed(1)} a week)` : "not used" }) : null)));

    // ---- gaps as written, what the plan does about each, and what is left
    const CAUSE = { mean_lost_abort_uncovered: "ground aborts with no spare", mean_lost_turn_short: "jets not turned or fixed for a later go", mean_lost_first_go_short: "too few jets for the 1st go" };
    const causeOf = (x, d) => { const dd = x.daily[d] || {}; const k = Object.keys(CAUSE).sort((a, b) => (dd[b] || 0) - (dd[a] || 0))[0]; return dd[k] > 0 ? CAUSE[k] : ""; };
    const worstGo = (x, d) => { const g = (x.daily[d] || {}).go_miss_share || []; let i = -1; g.forEach((v, k) => { if (v !== null && (i < 0 || v > g[i])) i = k; }); return i >= 0 ? `go ${i + 1}` : ""; };
    const changesOn = (d) => {
      if (!recM) return [];
      const out = [], ds = sparesOf(recM, d) - sparesOf(m, d), a = (m.daily[d] || {}).planned_by_go || [], b = (recM.daily[d] || {}).planned_by_go || [];
      if (ds) out.push(`${ds > 0 ? "+" : "−"}${Math.abs(ds)} spare${Math.abs(ds) > 1 ? "s" : ""}`);
      b.forEach((v, i) => { const dv = v - (a[i] || 0); if (dv) out.push(`${dv > 0 ? "+" : "−"}${Math.abs(dv)} sortie${Math.abs(dv) > 1 ? "s" : ""}, go ${i + 1}`); });
      return out;
    };
    // Days with the same gap and the same fix share one row ("Mon–Thu go 1 ... +1 spare").
    const range = (a, b) => (share(a) === share(b) ? share(a) : `${share(a)}–${share(b)}`);
    const dayList = (ds) => { const idx = ds.map((d) => flyDays.indexOf(d)); return ds.length > 2 && idx.every((v, i) => !i || v === idx[i - 1] + 1) ? `${ds[0]}–${ds[ds.length - 1]}` : ds.join(", "); };
    const groups = [];
    flyDays.filter((d) => missOf(m, d) >= 0.05 || changesOn(d).length).forEach((d) => {
      const key = `${worstGo(m, d)}|${causeOf(m, d)}|${changesOn(d).join(" · ")}`;
      const g = groups.find((x) => x.key === key);
      if (g) g.days.push(d); else groups.push({ key, days: [d] });
    });
    const gapRows = groups.map(({ days: ds }) => {
      const before = ds.map((d) => missOf(m, d)), after = recM ? ds.map((d) => missOf(recM, d)) : [];
      return h("tr", {},
        h("td", {}, h("b", { text: `${dayList(ds)} ${worstGo(m, ds[0])}` }), ` ${ds.length > 1 ? "miss" : "misses"} in ${range(Math.min(...before), Math.max(...before))} of weeks${causeOf(m, ds[0]) ? `: ${causeOf(m, ds[0])}` : ""}`),
        h("td", { text: changesOn(ds[0]).join(" · ") || "no change" }),
        h("td", { class: "brief-mono brief-r", text: recM ? range(Math.min(...after), Math.max(...after)) : "—" }));
    });
    if (recM && addsAllowed(recM) && !addsAllowed(m)) gapRows.push(h("tr", {},
      h("td", {}, h("b", { text: "A day's spare already used" }), ", or a later-go loss"),
      h("td", { text: "2407 add, pre-coordinated with Ops and MX" }),
      h("td", { class: "brief-mono brief-r", text: `${pct(recM.reported.share_weeks_with_2407_adds)} of weeks` })));
    if (recM && recM.recovery.target !== m.recovery.target) gapRows.push(h("tr", { class: "brief-new" },
      h("td", {}, h("b", { text: "Next Monday" }), ` short of ${m.recovery.target} ready in ${share(m.recovery.share_short)} of weeks`),
      h("td", { text: `New with the plan: ${recM.recovery.target - m.recovery.target} more committed jet a day raises the target to ${recM.recovery.target}` }),
      h("td", { class: "brief-mono brief-r", text: `${share(recM.recovery.share_short)} short of ${recM.recovery.target}` })));
    const gapsTable = gapRows.length ? h("table", { class: "brief-table brief-gaps" },
      h("thead", {}, h("tr", {}, h("th", { text: "Gap as written" }), h("th", { text: "How the plan closes it" }), h("th", { class: "brief-r", text: "After" }))),
      h("tbody", {}, gapRows)) : null;
    const left = recM ? (() => {
      const c = recM.components || {}, parts = [];
      if (recM.recovery.share_short >= 0.001) parts.push(`next Monday short of ${recM.recovery.target} ready in ${share(recM.recovery.share_short)}`);
      if (1 - (c.every_day_flown ?? 1) >= 0.001) parts.push(`a day misses its schedule in ${share(1 - c.every_day_flown)}`);
      if (1 - (c.meets_required_sorties ?? 1) >= 0.0005) parts.push(`fewer than ${m.plan.required_sorties} sorties fly in ${share(1 - c.meets_required_sorties)}`);
      return `With the plan, ${share(1 - recM.probability_success)} of weeks still fail${parts.length ? `: ${parts.join("; ")} (a week can fail more than one way)` : ""}.`;
    })() : null;

    // ---- why this plan, in plain words, and what else was considered
    const adds = fixes.find((f) => f.label === "Allow 2407 adds");
    const why = rec ? [
      other && other !== rec ? `${changeName(other, cfg).name} alone reaches ${pct(other.record.metrics.probability_success, 1)}${other.record.metrics.probability_success < BAR ? ", short of the 85% bar" : ""}.` : "",
      recM.probability_success >= BAR ? `This plan clears 85%${addsAllowed(recM) ? ` with a 2407 add in ${pct(recM.reported.share_weeks_with_2407_adds)} of weeks` : " without 2407 adds"}.` : `No tested plan clears 85%; this is the largest gain before relying on 2407 adds.`,
      adds && adds !== rec ? `Adds alone hold ${pct(adds.record.metrics.probability_success, 1)} but need one in ${pct(adds.record.metrics.reported.share_weeks_with_2407_adds)} of weeks; units keep adds as a last resort.` : "",
    ].filter(Boolean).join(" ") : "No tested change gains a point, so the schedule stands as written.";
    const flat = fixes.filter((f) => f._group === "little").map((f) => changeName(f, cfg).name);
    const wk = flat.filter((n) => /^Weekend recovery/.test(n));
    const flatText = (wk.length > 1 ? [...flat.filter((n) => !wk.includes(n)), `weekend shifts (${wk.map((n) => n.match(/(\d+) h/)[1]).join(", ")} h)`] : flat).join("; ");
    const cost = rec ? (() => {
      const extra = flyDays.filter((d) => jetsOf(recM, d) > jetsOf(m, d)), items = [];
      if (extra.length) items.push(`${Math.max(...extra.map((d) => jetsOf(recM, d) - jetsOf(m, d)))} more committed jet ${extra.length === flyDays.length ? "every flying day" : `on ${dayList(extra)}`}`);
      if (recM.recovery.target !== m.recovery.target) items.push(`next Monday's target rises from ${m.recovery.target} to ${recM.recovery.target} ready`);
      if (addsAllowed(recM)) items.push(`a 2407 add in ${pct(recM.reported.share_weeks_with_2407_adds)} of weeks (about ${recM.reported.mean_2407_adds_per_week.toFixed(1)} a week), each approved and counted against commit`);
      const ar = refusedText(p);
      if (ar) items.push(ar);
      return items.length ? `${items.join("; ").replace(/^./, (c) => c.toUpperCase())}.` : rec.cost.replace(/\.?$/, ".");
    })() : "";

    const title = p.live ? "Approve the weekly flying schedule" : `Approve the ${p.unit_name}'s weekly flying schedule`;
    const recName = rec ? changeName(rec, cfg).name : null;
    const bluf = rec
      ? [h("b", { text: stepOf(rec.label) === 0 ? `Approve the proposed plan: the reshaped turn pattern below (${recName}).` : `Approve the proposed plan: today's turn pattern with ${recName.replace(/^\+1/, "1")}.` }),
        ` It holds ${pct(recM.probability_success, 1)} of weeks against ${pct(b0, 1)} as written${recM.probability_success >= BAR ? ", clearing the 85% bar" : ", still under the 85% bar"}. Risk goes from `, badge(r.initial_overall, true), " to ", badge(r.residual_overall, true), ". Not yet checked against real past weeks."]
      : [h("b", { text: "Approve the schedule as written." }), ` It holds ${pct(b0, 1)} of weeks; no tested change gains a point. Not yet checked against real past weeks.`];

    const seeds = p.insights.paired ? p.insights.paired.baseline : null;
    const margin = (p.insights.margins || []).find((x) => x.status === "reaches_at");
    const sure = (seeds ? `Six seeds agree within ${(Math.max(...seeds) - Math.min(...seeds)).toFixed(1)} points. ` : `The 95% range is ${(m.ci95_low * 100).toFixed(1)} to ${(m.ci95_high * 100).toFixed(1)}% from simulation alone. `) +
      `The rates entered matter more than the simulation${margin ? `: as written, it ${margin.sentence.replace(/\.$/, "").replace(/^./, (c) => c.toLowerCase())}` : ""}. Re-run if break, abort or MC rates move.`;
    const inp = p.simulation.inputs, fw = inp.fix_windows || (cfg.rates || {}).fix_windows || [];
    const inputs = `Inputs: PAI ${inp.pai} · MC ${pct(inp.mc_rate)} · break ${pct(inp.break_rate, 1)} · abort ${pct(inp.ground_abort_rate, 1)}` +
      (fw.length ? ` · fixed ${fw.map((w) => `${w.hours} h ${pct(w.rate)}`).join(", ")}` : "") + ` · ${inp.weekly_sorties} planned, ${inp.required_sorties} required`;
    const date = new Date(p.record.created_at || Date.now()).toLocaleDateString("en-US", { day: "numeric", month: "short", year: "numeric" });
    return h("article", { class: "brief-sheet" },
      h("div", { class: "brief-cls", text: p.live ? "PERSONAL PROJECT · PUBLIC OR SYNTHETIC INPUTS ONLY" : "SYNTHETIC EXAMPLE · NOT UNIT DATA" }),
      h("header", { class: "brief-top" },
        h("div", {}, h("div", { class: "brief-small", text: `Decision brief · Group Commander · ${date}${p.live ? ` · ${p.unit_name}` : ""}` }), h("div", { class: "brief-title", text: title })),
        h("div", { class: "brief-small brief-mono brief-right" }, `TPS ${p.model_version}`, h("br"), `${p.simulation.runs_used.toLocaleString("en-US")} weeks · seed ${p.simulation.seed}`)),
      h("div", { class: "brief-bluf" }, bluf),
      h("h3", { text: rec ? "The turn pattern: as written and proposed" : "The turn pattern" }),
      patternTable,
      h("div", { class: "brief-small", text: `5/2 = 5 sorties on the 1st go, 2 on the 2nd. Jets committed = 1st go + spares. Day misses = share of weeks the day flies short. Shaded: what the plan changes.` }),
      gapsTable ? [h("h3", { text: "Gaps, and how the plan closes them" }), gapsTable] : null,
      h("div", { class: "brief-grid" },
        h("div", {},
          left ? [h("h3", { text: "What's left" }), h("p", { text: left })] : null,
          h("h3", { text: "Why this plan" }), h("p", { text: why }),
          rec ? [h("h3", { text: "What it costs" }), h("p", { text: cost }), flatText ? h("p", { class: "brief-small", text: `Also tested, little or no effect: ${flatText}.` }) : null] : null,
          h("h3", { text: "How sure" }), h("p", { text: sure })),
        r ? h("div", {},
          h("h3", { text: rec ? "Risk, as written ○ to proposed ●" : "Risk today" }),
          matrix(r, true),
          h("div", { class: "brief-small", text: `Columns: probability per week (A above 10%, B 1–10%, C 0.1–1%, D 0.0001–0.1%, E below). Rows: severity${r.mission_name ? ` (${r.mission_name}). ${r.severity_basis}` : ", set by the unit."}${r.hazards.some((hz) => hz.severity_set_by === "unit") ? " Some severities were set by the unit." : ""}` }),
          h("table", { class: "brief-table" }, h("tbody", {}, r.hazards.map((hz, i) => h("tr", {},
            h("td", {}, h("span", { class: "rx-pin rx-pin--i", text: String(i + 1) })),
            h("td", { text: hz.label }),
            h("td", { class: "brief-mono brief-r", text: hz.residual ? `${share(hz.initial.share)} → ${share(hz.residual.share)}` : share(hz.initial.share) })))))) : null),
      h("footer", { class: "brief-foot" }, h("span", { text: inputs }), h("span", { text: "Personal project · public or synthetic data only · not endorsed by DoD or the U.S. Air Force" })));
  }

  // Printing from Results or a planner result always gives the one-page brief, whether from the
  // button or the browser's own Print. The choice is made on beforeprint, not undone on afterprint,
  // because some browsers (Safari on iPhone and iPad) fire afterprint before the page is captured.
  const shown = { results: null, live: null };
  function briefTarget() {
    const results = document.getElementById("page-results"), run = document.getElementById("page-run"), full = document.getElementById("run-full");
    if (results && !results.hidden) return shown.results;
    if (run && !run.hidden && full && !full.hidden) return shown.live;
    return null;
  }
  function stageBrief(p) {
    let host = document.getElementById("tps-brief-print");
    if (!host) { host = h("div", { id: "tps-brief-print" }); document.body.append(host); }
    host.replaceChildren(p ? briefSheet(p) : "");
    document.body.classList.toggle("print-brief", !!p);
  }
  window.addEventListener("beforeprint", () => stageBrief(briefTarget()));
  // The button prints the brief from its own small frame, so the browser's print preview lays out
  // one page instead of the whole app (Chrome and Edge re-render the preview on every setting change).
  let frame = null;
  function printBrief(p) {
    stageBrief(p);   // Ctrl+P afterwards still gives the brief
    if (frame) frame.remove();
    const links = [...document.querySelectorAll('link[rel="stylesheet"]')].map((l) => `<link rel="stylesheet" href="${l.href}">`).join("");
    frame = h("iframe", { title: "Decision brief for printing", "aria-hidden": "true", tabindex: "-1",
      style: "position:fixed;left:-10000px;top:0;width:8.5in;height:11in;border:0;visibility:hidden" });
    frame.srcdoc = `<!doctype html><html lang="en" data-app="tps" data-theme="light"><head><meta charset="utf-8"><title>Decision brief</title>${links}</head>` +
      `<body class="print-brief"><div id="tps-brief-print">${briefSheet(p).outerHTML}</div></body></html>`;
    frame.addEventListener("load", async () => {
      const win = frame.contentWindow;
      try { await win.document.fonts.ready; } catch { /* print with fallback fonts */ }
      win.focus();
      win.print();
    }, { once: true });
    document.body.append(frame);
  }

  /* ------------------------------------------------------------ 5 · how sure */
  function howSure(p) {
    const k = p.kpis, paired = p.insights.paired, sim = p.simulation;
    const seeds = paired ? paired.baseline : null;
    return h("section", { class: "card rx-sec", "aria-labelledby": "rx-sure" },
      h("span", { class: "rx-step", text: "6 · HOW SURE" }),
      h("h2", { id: "rx-sure", class: "rx-title", text: "How much to trust the number" }),
      h("div", { class: "rx-rows" },
        h("div", { class: "rx-row" }, h("span", { text: "95% range, simulation noise only" }), h("span", { class: "num", text: `${(k.ci95[0] * 100).toFixed(1)} to ${(k.ci95[1] * 100).toFixed(1)}%` })),
        seeds ? h("div", { class: "rx-row" }, h("span", { text: `Same week on ${seeds.length} seeds` }), h("span", { class: "num", text: `${Math.min(...seeds).toFixed(1)} to ${Math.max(...seeds).toFixed(1)}%` })) : null,
        h("div", { class: "rx-row" }, h("span", { text: "Weeks simulated" }), h("span", { class: "num", text: sim.runs_used.toLocaleString("en-US") })),
        h("div", { class: "rx-row" }, h("span", { text: "Checked against real past weeks" }), h("span", { class: "pill rx-pill-sm", text: p.live ? "Not yet" : "Not yet: example inputs only" })),
        h("div", { class: "rx-row" }, h("span", { text: "Model" }), h("span", { class: "num", text: `${p.model_version} · build ${String(p.commit).slice(0, 7)}` }))),
      h("p", { class: "rx-muted rx-small", text: (p.live ? "The answer is only as good as the rates entered. Each" : "Inputs are synthetic, so this shows the method, not any unit’s readiness. Each")+" simulated week starts fresh from the MC rate; wear that carries from one week to the next isn’t modeled yet." }));
  }

  /* ------------------------------------------------------------ page */
  function render(target, p, index, pick, onPick) {
    shown.results = p;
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
      h("div", { class: "rx-main" }, withDeeper(p, { siblings: () => siblings(p, index) }))));
  }

  /* ------------------------------------------------------------ deeper dives */
  // Each section gets its analyst tools in a "Deeper dive" drawer (site/deeper.js).
  function withDeeper(p, opts, live = {}) {
    const secs = [["answer", answer(p)], ["why", why(p)], ["shape", shape(p)], ["change", live.testCard || change(p)], ["risk", live.testCard ? null : riskSection(p)], ["sure", howSure(p)]];
    return secs.filter(([, el]) => el).map(([key, el]) => {
      const d = window.TPSDeeper && window.TPSDeeper.drawer(key, p, opts);
      if (d) el.append(d);
      return el;
    });
  }
  // The same unit and week with the other ways of covering losses, for the sweep and seed comparisons.
  const sibCache = {};
  function siblings(p, index) {
    const ids = (index.recovery || []).map((r) => `${p.unit}__${p.scenario}__${r.id}`);
    return Promise.all(ids.map((id) => sibCache[id] || (sibCache[id] = fetch(`data/preset_${id}.json`).then((r) => (r.ok ? r.json() : null)).catch(() => null))))
      .then((list) => list.filter(Boolean).map((s) => ({ ...s, recovery_text: s.recovery === "flex" ? "2407 adds" : s.simulation.inputs.spare_rate ? `${pct(s.simulation.inputs.spare_rate)} spares` : "no spares scheduled" })));
  }

  /* ------------------------------------------------------------ live runs (Planner) */
  // A planner run in the same shape as an exported preset, so the six sections read it the same way.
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
      insights: { fixes: extra.fixes || null, no_effect: extra.no_effect || null, margins: extra.margins || null, risk: extra.risk || null, deeper: extra.deeper || null, season: extra.season || null, search: extra.search && extra.search.results ? extra.search : null, paired: null },
      model_version: record.model_version, commit: record.build_commit,
    };
  }

  // The planner's full result: the same six sections, without the example pickers.
  function renderLive(target, p, onTest, opts = {}) {
    shown.live = p;
    const fixes = p.insights.fixes;
    const testCard = h("section", { class: "card rx-sec" },
      h("span", { class: "rx-step", text: "4 · WHAT TO CHANGE" }),
      h("h2", { class: "rx-title", text: "Test changes against this week" }),
      h("p", { class: "rx-muted", text: "Runs each change once, with your run’s seed. Takes a minute or two in this browser. One run each can’t separate small changes from chance." }),
      h("button", { type: "button", class: "primary", "data-needs-idle": "", onclick: onTest, text: "Test the changes" }));
    target.replaceChildren(h("div", { class: "rx-main rx-live" }, withDeeper(p, { onCompute: opts.onDeeper, onSearch: opts.onSearch }, { testCard: fixes ? null : testCard })));
  }

  window.TPSResults = { render, renderLive, fromRecord, riskOf, changeName, riskText, printBrief, briefSheet };
})();
