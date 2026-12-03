/* Deeper dives: the analyst tools, inside each Results section.
   Display only. Every number comes from the engine (tps.L3_levers.deeper, .risk, the run record);
   this file draws it, adds hover/tap/keyboard readouts, and downloads each chart as CSV or PNG. */
(() => {
  const NS = "http://www.w3.org/2000/svg";
  const BAR = 0.85;
  const DAY = { Mon: "Monday", Tue: "Tuesday", Wed: "Wednesday", Thu: "Thursday", Fri: "Friday", Sat: "Saturday", Sun: "Sunday" };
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
  const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const pct = (v, d = 1) => (v === null || v === undefined || Number.isNaN(v) ? "—" : `${(v * 100).toFixed(d)}%`);
  const pts = (v) => `${v >= 0 ? "+" : "−"}${Math.abs(v * 100).toFixed(1)} pts`;
  const css = (name) => getComputedStyle(document.documentElement).getPropertyValue(name).trim() || "#888";
  const C = () => ({ s1: css("--series-1"), s2: css("--series-2"), s3: css("--series-3"), ink: css("--ink"), ink2: css("--ink-secondary"),
    line: css("--line"), panel: css("--panel"), bar: css("--status-warning-text"), bad: css("--status-critical"), good: css("--status-good"), warn: css("--status-warning") });

  /* ------------------------------------------------------------ tooltip: hover, tap or keyboard focus */
  let tip = null, pinned = null;
  function ensureTip() {
    if (tip) return;
    tip = h("div", { class: "dd-tip", role: "status", "aria-live": "polite" });
    document.body.append(tip);
    const place = (x, y) => { const r = tip.getBoundingClientRect(); tip.style.left = `${Math.max(8, Math.min(innerWidth - r.width - 8, x + 14))}px`; tip.style.top = `${y - r.height - 12 < 8 ? y + 18 : y - r.height - 12}px`; };
    const show = (el, x, y) => { tip.innerHTML = el.getAttribute("data-tip"); tip.style.display = "block"; place(x, y); mark(el); };
    const hide = () => { tip.style.display = "none"; mark(null); };
    function mark(el) {
      document.querySelectorAll(".dd-pt.on").forEach((p) => p.classList.remove("on"));
      const svg = el && el.closest("svg");
      if (svg && el.dataset.x !== undefined) svg.querySelectorAll(`.dd-pt[data-x="${el.dataset.x}"]`).forEach((p) => p.classList.add("on"));
    }
    document.addEventListener("pointermove", (e) => { if (e.pointerType !== "mouse" || pinned) return; const el = e.target.closest && e.target.closest("[data-tip]"); if (el) show(el, e.clientX, e.clientY); else hide(); });
    document.addEventListener("click", (e) => { const el = e.target.closest && e.target.closest("[data-tip]");
      if (el && e.pointerType !== "mouse") { pinned = el; show(el, e.clientX, e.clientY); } else if (!el) { pinned = null; hide(); } });
    document.addEventListener("focusin", (e) => { const el = e.target.closest && e.target.closest("[data-tip]"); if (!el) return; const r = el.getBoundingClientRect(); show(el, r.left + r.width / 2, r.top); });
    document.addEventListener("focusout", () => { if (!pinned) hide(); });
    addEventListener("scroll", () => { if (!pinned) hide(); }, { passive: true });
  }

  /* ------------------------------------------------------------ downloads */
  function saveBlob(blob, name) {
    const a = h("a", { href: URL.createObjectURL(blob), download: name });
    document.body.append(a); a.click(); setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 500);
  }
  function csv(rows) { return rows.map((r) => r.map((v) => (/[",\n]/.test(String(v)) ? `"${String(v).replace(/"/g, '""')}"` : v)).join(",")).join("\n"); }
  function png(svg, name) {
    const clone = svg.cloneNode(true), r = svg.getBoundingClientRect(), k = 2;
    clone.setAttribute("xmlns", NS); clone.setAttribute("width", r.width); clone.setAttribute("height", r.height);
    clone.querySelectorAll("[data-tip]").forEach((n) => n.removeAttribute("data-tip"));
    const style = document.createElementNS(NS, "style");
    style.textContent = `text{font:12px ${css("--font-sans") || "sans-serif"};fill:${css("--ink-secondary")}}.dd-pt{opacity:0}`;
    clone.prepend(style);
    const bg = document.createElementNS(NS, "rect"); bg.setAttribute("width", "100%"); bg.setAttribute("height", "100%"); bg.setAttribute("fill", css("--panel"));
    clone.insertBefore(bg, style.nextSibling);
    const img = new Image();
    img.onload = () => { const c = document.createElement("canvas"); c.width = r.width * k; c.height = r.height * k; const g = c.getContext("2d"); g.scale(k, k); g.drawImage(img, 0, 0); c.toBlob((b) => saveBlob(b, name)); };
    img.src = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(new XMLSerializer().serializeToString(clone))}`;
  }
  function downloads(name, rows, getSvg) {
    return h("div", { class: "dd-dl no-print" },
      rows ? h("button", { type: "button", class: "secondary small", onclick: () => saveBlob(new Blob([csv(typeof rows === "function" ? rows() : rows)], { type: "text/csv" }), `${name}.csv`), text: "⬇ CSV" }) : null,
      getSvg ? h("button", { type: "button", class: "secondary small", onclick: () => { const s = getSvg(); if (s) png(s, `${name}.png`); }, text: "⬇ PNG" }) : null);
  }

  /* ------------------------------------------------------------ an SVG that redraws to its width */
  function figure(height, draw) {
    const box = h("div", { class: "dd-fig", style: `height:${height}px` });
    const svg = document.createElementNS(NS, "svg");
    svg.setAttribute("role", "img");
    box.append(svg);
    let last = 0;
    const ro = new ResizeObserver(() => { const w = Math.round(svg.clientWidth); if (w && w !== last) { last = w; draw(svg, w, svg.clientHeight); } });
    ro.observe(svg);
    box.redraw = () => { if (svg.clientWidth) draw(svg, svg.clientWidth, svg.clientHeight); };
    box.svg = svg;
    return box;
  }
  const tx = (x, y, s, a = "start", cls = "") => `<text x="${x}" y="${y}" text-anchor="${a}"${cls ? ` class="${cls}"` : ""}>${s}</text>`;

  /* ------------------------------------------------------------ the tools */
  // [K-1] rate sensitivity: a step worse and better for each input
  function sensitivity(p) {
    const d = p.insights.deeper.sensitivity, base = d.base;
    const fmt = (r, v) => (r.input === "fix_speed" ? `${Math.round(v * 100)}% speed` : r.input === "mc_rate" ? `MC ${pct(v, 0)}` : pct(v, 1));
    const rows = d.rows;
    const fig = figure(rows.length * 58 + 40, (svg, W, H) => {
      const c = C(), m = { l: W < 520 ? 8 : 190, r: 50, t: 24 };
      const lo = Math.min(...rows.map((r) => Math.min(r.at_lo, r.at_hi)), base) - 0.05, hi = Math.max(...rows.map((r) => Math.max(r.at_lo, r.at_hi)), BAR, base) + 0.03;
      const X = (v) => m.l + (v - lo) / (hi - lo) * (W - m.l - m.r);
      let g = "";
      rows.forEach((r, i) => {
        const y = m.t + i * 58 + (W < 520 ? 18 : 0);
        const worse = Math.min(r.at_lo, r.at_hi), better = Math.max(r.at_lo, r.at_hi);
        const wv = r.at_lo <= r.at_hi ? r.lo : r.hi, bv = wv === r.lo ? r.hi : r.lo;
        g += W < 520 ? tx(m.l, y - 6, `${esc(r.label)} · ${fmt(r, r.now)} today`, "start", "dd-lab") : tx(m.l - 10, y + 14, esc(r.label), "end", "dd-lab") + tx(m.l - 10, y + 30, `${fmt(r, r.lo)} → ${fmt(r, r.hi)}`, "end");
        g += `<rect x="${X(worse)}" y="${y}" width="${Math.max(1, X(base) - X(worse))}" height="22" rx="3" fill="${c.s2}" tabindex="0" data-tip="<b>${esc(r.label)}: ${fmt(r, wv)}</b><br>${pct(worse)} of weeks hold (${pts(worse - base)})"/>`;
        g += `<rect x="${X(base)}" y="${y}" width="${Math.max(1, X(better) - X(base))}" height="22" rx="3" fill="${c.s1}" tabindex="0" data-tip="<b>${esc(r.label)}: ${fmt(r, bv)}</b><br>${pct(better)} of weeks hold (${pts(better - base)})${better >= BAR ? "<br>clears the 85% bar" : ""}"/>`;
        g += tx(X(worse) - 4, y + 15, pct(worse, 0), "end") + tx(X(better) + 4, y + 15, pct(better, 0));
      });
      g += `<line x1="${X(base)}" x2="${X(base)}" y1="${m.t - 10}" y2="${H - 6}" stroke="${c.ink}" stroke-width="2"/>${tx(X(base), m.t - 12, `today ${pct(base)}`, "middle")}`;
      if (BAR < hi) g += `<line x1="${X(BAR)}" x2="${X(BAR)}" y1="${m.t - 10}" y2="${H - 6}" stroke="${c.bar}" stroke-dasharray="4 3" stroke-width="1.5"/>`;
      svg.innerHTML = g;
    });
    const top = rows[0];
    return { name: "Rate sensitivity", q: "Which rate moves the answer most?",
      note: `<b>${esc(top.label)} moves it most:</b> ${pct(Math.min(top.at_lo, top.at_hi))} to ${pct(Math.max(top.at_lo, top.at_hi))} across one step either way. Orange is a step worse, the series colour a step better; each runs ${d.iterations.toLocaleString("en-US")} weeks on the plan's seed.`,
      body: [legend([["s2", "a step worse"], ["s1", "a step better"], ["ink", "today"], ["bar", "85% bar", true]]), fig],
      dl: downloads("tps_rate_sensitivity", [["input", "today", "low", "high", "success_at_low", "success_at_high"], ...rows.map((r) => [r.input, r.now, r.lo, r.hi, r.at_lo, r.at_hi])], () => fig.svg) };
  }

  function legend(items) {
    return h("div", { class: "dd-legend" }, items.map(([k, label, dashed]) => h("span", {}, h("i", { class: `dd-key dd-key--${k}${dashed ? " is-dash" : ""}` }), label)));
  }

  // [K-2] one input across a range, for this plan and its siblings
  function sweep(p, sib) {
    const own = p.insights.deeper.sweep;
    const series = [{ name: p.recovery_text || "This plan", x: own.x, y: own.y, own: true }];
    for (const s of sib) if (s.insights && s.insights.deeper && s.id !== p.id) series.push({ name: s.recovery_text, x: s.insights.deeper.sweep.x, y: s.insights.deeper.sweep.y });
    const keys = ["s1", "s2", "s3", "s4", "s5"];
    const off = new Set();
    const fig = figure(320, (svg, W, H) => {
      const c = C(), col = (i) => css(`--series-${i + 1}`);
      const m = { l: 40, r: W < 560 ? 12 : 130, t: 14, b: 38 }, xs = own.x, x0 = xs[0], x1 = xs[xs.length - 1];
      const X = (v) => m.l + (v - x0) / (x1 - x0) * (W - m.l - m.r), Y = (v) => m.t + (1 - v) * (H - m.t - m.b);
      let g = "";
      for (let v = 0; v <= 1.0001; v += 0.2) g += `<line x1="${m.l}" x2="${W - m.r}" y1="${Y(v)}" y2="${Y(v)}" stroke="${c.line}"/>${tx(m.l - 6, Y(v) + 4, Math.round(v * 100), "end")}`;
      const step = W < 560 ? Math.ceil(xs.length / 5) : Math.ceil(xs.length / 10);
      xs.forEach((x, i) => { if (i % step === 0) g += tx(X(x), H - m.b + 16, `${(x * 100).toFixed(x * 100 % 1 ? 1 : 0)}`, "middle"); });
      g += tx((m.l + W - m.r) / 2, H - 4, "Ground abort rate (%)", "middle");
      g += `<line x1="${m.l}" x2="${W - m.r}" y1="${Y(BAR)}" y2="${Y(BAR)}" stroke="${c.bar}" stroke-dasharray="5 4" stroke-width="1.5"/>${tx(m.l + 4, Y(BAR) - 5, "85% bar")}`;
      g += `<line x1="${X(own.now)}" x2="${X(own.now)}" y1="${m.t}" y2="${H - m.b}" stroke="${c.ink}" stroke-dasharray="2 3"/>${tx(X(own.now) + 4, m.t + 10, "today")}`;
      series.forEach((s, i) => { if (off.has(i)) return;
        g += `<polyline fill="none" stroke="${col(i)}" stroke-width="${s.own ? 3 : 2}" points="${s.x.map((x, j) => `${X(x)},${Y(s.y[j])}`).join(" ")}"/>`;
        g += s.x.map((x, j) => `<circle class="dd-pt" data-x="${j}" cx="${X(x)}" cy="${Y(s.y[j])}" r="4" fill="${col(i)}"/>`).join("");
        if (W >= 560) g += `<text x="${W - m.r + 6}" y="${Y(s.y[s.y.length - 1]) + 4}" class="dd-lab" style="fill:${col(i)}">${esc(s.name)}</text>`; });
      const cw = (W - m.l - m.r) / (xs.length - 1);
      xs.forEach((x, j) => { const t = `<b>Ground aborts ${(x * 100).toFixed(1)}%</b>` + series.map((s, i) => (off.has(i) ? "" : `<br><i style="background:${col(i)}"></i>${esc(s.name)}: ${pct(s.y[j])}`)).join("");
        g += `<rect data-x="${j}" x="${X(x) - cw / 2}" y="${m.t}" width="${cw}" height="${H - m.t - m.b}" fill="transparent" data-tip="${esc(t)}"/>`; });
      svg.innerHTML = g;
    });
    const toggles = h("div", { class: "dd-legend dd-toggles" }, series.map((s, i) => h("button", { type: "button", "aria-pressed": "true",
      onclick: (e) => { off.has(i) ? off.delete(i) : off.add(i); e.currentTarget.setAttribute("aria-pressed", String(!off.has(i))); fig.redraw(); } },
      h("i", { class: `dd-key dd-key--${keys[i]}` }), s.name)), h("span", { class: "dd-hint", text: "Tap a plan to hide or show it." }));
    const edge = (() => { const i = own.y.findIndex((v) => v < BAR); if (i <= 0) return null; const [xa, xb, ya, yb] = [own.x[i - 1], own.x[i], own.y[i - 1], own.y[i]]; return xa + (ya - BAR) / (ya - yb) * (xb - xa); })();
    return { name: "Sweep one input", q: "Across abort rates, where does each plan fall below 85%?",
      note: edge !== null ? `<b>This plan holds the bar up to about ${(edge * 100).toFixed(1)}% ground aborts</b>; today is ${(own.now * 100).toFixed(1)}%.` : own.y[0] < BAR ? "<b>This plan is under the bar even with no ground aborts.</b>" : "<b>This plan holds the bar across the whole range.</b>",
      body: [toggles, fig],
      dl: downloads("tps_sweep_ground_abort", () => [["ground_abort_rate", ...series.map((s) => s.name)], ...own.x.map((x, j) => [x, ...series.map((s) => s.y[j])])], () => fig.svg) };
  }

  // [K-3] break rate against fix speed
  function grid(p) {
    const g0 = p.insights.deeper.grid, { z } = g0;
    const bi = g0.break.findIndex((b) => Math.abs(b - g0.now.break) < 1e-6), fi = g0.fix.indexOf(1);
    const today = bi >= 0 && fi >= 0 ? z[bi][fi] : null;
    // Shade against this map's own range, so a plan that stays far below 85% still shows which corner helps.
    const flat = z.flat(), lo = Math.min(...flat), hi = Math.max(...flat), span = Math.max(hi - lo, 0.05);
    const shade = (v) => 0.1 + 0.85 * (v - lo) / span;
    let best = { v: -1 };
    z.forEach((r, i) => r.forEach((v, j) => { if (v > best.v) best = { v, b: g0.break[i], f: g0.fix[j] }; }));
    const anyOk = flat.some((v) => v >= BAR);
    const fig = figure(g0.break.length * 40 + 60, (svg, W, H) => {
      const c = C(), m = { l: 52, r: 4, t: 44, b: 6 }, cw = (W - m.l - m.r) / g0.fix.length, ch = (H - m.t - m.b) / g0.break.length;
      let g = tx(4, 14, "break ↓  fix speed →") ;
      g0.fix.forEach((f, j) => { g += tx(m.l + j * cw + cw / 2, m.t - 6, `${Math.round(f * 100)}%`, "middle"); });
      g0.break.forEach((b, i) => { g += tx(m.l - 6, m.t + i * ch + ch / 2 + 4, pct(b, 0), "end");
        z[i].forEach((v, j) => { const now = i === bi && j === fi, ok = v >= BAR;
          g += `<rect x="${m.l + j * cw + 1}" y="${m.t + i * ch + 1}" width="${cw - 2}" height="${ch - 2}" rx="3" fill="${c.s1}" fill-opacity="${shade(v).toFixed(3)}" stroke="${now ? c.bar : ok ? c.ink : "none"}" stroke-width="${now ? 3 : 1.5}" tabindex="0" data-tip="${esc(`<b>Break ${pct(b, 1)}, fix speed ${Math.round(g0.fix[j] * 100)}%</b><br>${pct(v)} of weeks hold${ok ? " (meets 85%)" : ""}${today !== null ? `<br>${pts(v - today)} vs today` : ""}`)}"/>`;
          g += `<text x="${m.l + j * cw + cw / 2}" y="${m.t + i * ch + ch / 2 + 4}" text-anchor="middle" class="dd-cell${shade(v) > 0.6 ? " is-dark" : ""}" pointer-events="none">${Math.round(v * 100)}</text>`; }); });
      svg.innerHTML = g;
    });
    return { name: "Two-lever map", q: "What if break rate and fix speed both change?",
      note: `${anyOk ? "<b>Outlined cells meet 85%.</b>" : `<b>No cell reaches 85%.</b> The best is ${pct(best.v)} (break ${pct(best.b, 1)}, fix speed ${Math.round(best.f * 100)}%), so these two levers alone won't get this plan there.`} Stronger color holds more often; shading runs from this map's low (${pct(lo)}) to its high (${pct(hi)}). Today (break ${pct(g0.now.break, 1)}, fix speed 100%) is ringed${today !== null ? ` at ${pct(today)}` : ""}. Each cell runs ${g0.iterations.toLocaleString("en-US")} weeks on the plan's seed.`,
      body: [fig],
      dl: downloads("tps_two_lever_map", () => [["break_rate \\ fix_speed", ...g0.fix], ...g0.break.map((b, i) => [b, ...z[i]])], () => fig.svg) };
  }

  // [K-4] outcome spread
  function spread(p) {
    const s = p.insights.deeper.spread, m = p.record.metrics, req = m.plan.required_sorties, target = m.recovery.target;
    const panel = (title, rows, bad, unit) => {
      const tot = rows.reduce((a, [, n]) => a + n, 0), max = Math.max(...rows.map(([, n]) => n));
      const fig = figure(190, (svg, W, H) => { const c = C(), mm = { l: 4, r: 4, t: 8, b: 22 }, bw = (W - mm.l - mm.r) / rows.length;
        let g = "";
        rows.forEach(([x, n], i) => { const hgt = Math.max(1.5, n / max * (H - mm.t - mm.b));
          g += `<rect x="${mm.l + i * bw + 1}" y="${H - mm.b - hgt}" width="${Math.max(1, bw - 2)}" height="${hgt}" rx="2" fill="${bad(x) ? c.s2 : c.s1}" tabindex="0" data-tip="${esc(`<b>${x} ${unit}</b><br>${pct(n / tot)} of weeks (${n.toLocaleString("en-US")})`)}"/>`;
          if (rows.length <= 14 || i % Math.ceil(rows.length / 10) === 0) g += tx(mm.l + i * bw + bw / 2, H - 6, x, "middle"); });
        svg.innerHTML = g; });
      return { el: h("div", { class: "dd-hist" }, h("strong", { class: "dd-hist__t", text: title }), fig), fig };
    };
    const a = panel("Sorties flown a week", s.flown, (x) => x < req, "sorties"), b = panel("Lost sorties a week", s.lost, (x) => x > 0, "lost"),
      c2 = panel(`Ready next Monday (needs ${target})`, s.ready, (x) => x < target, "ready");
    const none = (s.lost.find(([x]) => x === 0) || [0, 0])[1] / s.weeks;
    return { name: "Outcome spread", q: "How bad are the bad weeks?",
      note: `<b>${pct(none, 0)} of weeks lose no sortie</b>, yet ${pct(m.probability_success)} meet every requirement: the rest fail on recovery next Monday or a short day. Orange marks weeks short of a requirement.`,
      body: [h("div", { class: "dd-hists" }, a.el, b.el, c2.el), legend([["s2", "short of a requirement"], ["s1", "meets it"]])],
      dl: downloads("tps_outcome_spread", () => [["measure", "value", "weeks"], ...s.flown.map(([x, n]) => ["sorties_flown", x, n]), ...s.lost.map(([x, n]) => ["lost_sorties", x, n]), ...s.ready.map(([x, n]) => ["ready_next_monday", x, n])], () => a.fig.svg) };
  }

  // Through the year: the seasonality analysis [R-8] (configs with a season profile only)
  const MONTH = { Jan: "January", Feb: "February", Mar: "March", Apr: "April", May: "May", Jun: "June", Jul: "July", Aug: "August", Sep: "September", Oct: "October", Nov: "November", Dec: "December" };
  const CAUSE_SHORT = { lost_abort_uncovered: "ground abort, no spare left", lost_turn_short: "not fixed in time for a later go", lost_first_go_short: "not ready for the first go" };
  const ptsShort = (v) => `${v >= 0 ? "+" : "−"}${Math.abs(v * 100).toFixed(0)}`;
  function year(p) {
    const A = p.insights.season;
    if (!A || !Array.isArray(A.months)) return null;   // an older record's month list
    const S = A.months, bar = A.bar || BAR, base = A.base_week.success;
    const fixText = (r) => !r.fix ? "Holds as judged"
      : r.fix.cleared ? `${r.fix.label} → ${pct(r.fix.success, 0)}`
      : r.fix.steps && r.fix.steps.length ? `Nothing tested clears ${pct(bar, 0)}. Best: ${r.fix.label} → ${pct(r.fix.success, 0)}` : `Nothing tested clears ${pct(bar, 0)}`;
    const drvText = (r) => r.drivers.length ? r.drivers.map((d) => `${d.label} ${ptsShort(d.effect)}`).join(", ") : (r.changed ? "No measurable effect" : "Base week");
    const fig = figure(260, (svg, W, H) => { const c = C(), m = { l: 40, r: 12, t: 12, b: 40 }, n = S.length;
      const lo = Math.max(0, Math.floor(Math.min(base, ...S.map((d) => d.ci95[0])) * 10) / 10 - 0.05);
      const X = (i) => m.l + (i + 0.5) / n * (W - m.l - m.r), Y = (v) => m.t + (1 - (v - lo) / (1 - lo)) * (H - m.t - m.b);
      let g = "";
      for (let v = Math.ceil(lo * 10) / 10; v <= 1.0001; v += 0.1) g += `<line x1="${m.l}" x2="${W - m.r}" y1="${Y(v)}" y2="${Y(v)}" stroke="${c.line}"/>${tx(m.l - 6, Y(v) + 4, Math.round(v * 100), "end")}`;
      g += `<polygon fill="${c.s1}" fill-opacity=".16" points="${S.map((d, i) => `${X(i)},${Y(d.ci95[1])}`).join(" ")} ${S.map((d, i) => `${X(i)},${Y(d.ci95[0])}`).reverse().join(" ")}"/>`;
      g += `<line x1="${m.l}" x2="${W - m.r}" y1="${Y(base)}" y2="${Y(base)}" stroke="${c.ink2}" stroke-width="1.5"/>`;
      g += `<line x1="${m.l}" x2="${W - m.r}" y1="${Y(bar)}" y2="${Y(bar)}" stroke="${c.bar}" stroke-dasharray="5 4" stroke-width="1.5"/>`;
      g += `<polyline fill="none" stroke="${c.s1}" stroke-width="2.5" points="${S.map((d, i) => `${X(i)},${Y(d.success)}`).join(" ")}"/>`;
      S.forEach((d, i) => { const below = d.success < bar;
        const t = esc(`<b>${MONTH[d.month]}</b><br>${pct(d.success)} of weeks hold (95% range ${pct(d.ci95[0], 0)} to ${pct(d.ci95[1], 0)})<br>${pts(d.vs_base)} against the base week` +
          (d.drivers.length ? `<br>${d.drivers.map((x) => `${x.label}: ${pts(x.effect)}`).join("<br>")}` : "") + (d.note ? `<br><i></i>${d.note}` : "") + `<br><b>To clear ${pct(bar, 0)}:</b> ${fixText(d)}`);
        g += `<circle class="dd-pt is-on" cx="${X(i)}" cy="${Y(d.success)}" r="${below ? 4.5 : 3.5}" fill="${below ? c.panel : c.s1}" stroke="${c.s1}" stroke-width="2"/>`;
        g += tx(X(i), H - 22, W < 520 ? d.month[0] : d.month, "middle");
        if (d.flags.length) g += tx(X(i), H - 6, d.flags.map((f) => (f === "holiday" ? "Hol" : "Surge")).join(" "), "middle", "dd-flag");
        g += `<rect x="${X(i) - (W - m.l - m.r) / n / 2}" y="${m.t}" width="${(W - m.l - m.r) / n}" height="${H - m.t - m.b}" fill="transparent" tabindex="0" data-tip="${t}"/>`; });
      svg.innerHTML = g; });
    const rows = h("div", { class: "dd-yr", role: "table", "aria-label": "What each month needs" },
      h("div", { class: "dd-yr__r dd-yr__r--h", role: "row" }, ["Month", "Holds", "What moves it from the base week", `To clear ${pct(bar, 0)}`].map((t) => h("span", { role: "columnheader", text: t }))),
      S.map((r) => h("div", { class: `dd-yr__r${r.success < bar ? " is-below" : ""}${r.fix && !r.fix.cleared ? " is-unfixed" : ""}`, role: "row" },
        h("span", { role: "cell", class: "dd-yr__m" }, h("b", { text: r.month }), r.flags.length ? h("small", { text: r.flags.map((f) => (f === "holiday" ? "holiday" : "surge")).join(", ") }) : null),
        h("span", { role: "cell", class: "num" }, h("b", { text: pct(r.success, 0) }), h("small", { text: r.changed ? ` ${ptsShort(r.vs_base)} pts` : "" })),
        h("span", { role: "cell", class: "dd-yr__d" }, drvText(r), r.success < bar && r.main_cause ? h("small", { text: `Most losses: ${CAUSE_SHORT[r.main_cause] || r.main_cause}` }) : null),
        h("span", { role: "cell", class: "dd-yr__f" }, fixText(r), r.fix && r.fix.steps && r.fix.steps.length === 1 && r.fix.steps[0].cost ? h("small", { text: r.fix.steps[0].cost }) : null))));
    const below = S.filter((r) => r.success < bar), unfixed = S.filter((r) => r.fix && !r.fix.cleared);
    const worst = [...S].sort((a, b) => a.success - b.success)[0];
    const top = worst.drivers[0];
    const list = (xs) => xs.length <= 2 ? xs.join(" and ") : `${xs.slice(0, -1).join(", ")} and ${xs[xs.length - 1]}`;
    const judged = A.plan && A.plan !== "As planned" ? `with ${esc(A.plan.charAt(0).toLowerCase() + A.plan.slice(1))}` : "as planned";
    let note = !below.length ? `<b>Every month holds at ${pct(bar, 0)} or better</b> ${judged}. The tightest is ${MONTH[worst.month]} at ${pct(worst.success, 0)}.`
      : `<b>${below.length} of 12 months fall below ${pct(bar, 0)}</b> ${judged}: ${list(below.map((r) => r.month))}. ${MONTH[worst.month]} is tightest at ${pct(worst.success, 0)}, ${Math.abs(worst.vs_base * 100).toFixed(0)} pts below the base week${top ? `, mostly from ${esc(top.label.toLowerCase())}` : ""}.`;
    if (unfixed.length) note += ` No single change or short stack of changes tested clears the bar in ${list(unfixed.map((r) => r.month))}: plan fewer sorties or more aircraft for ${unfixed.length > 1 ? "those months" : "that month"}.`;
    note += `<br><br><span class="rx-small">Profile: ${esc(A.source || "entered in the plan")}. Seasons enter only as each month's rates, a holiday week or a surge; weather cancellations are not modeled. The base week is ${pct(base, 0)}.</span>`;
    return { wide: true, name: "Through the year", q: "Which months need more, what would fix them, and why?",
      note,
      body: [legend([["s1", "each month, with its 95% range"], ["ink", "the base week"], ["bar", `${pct(bar, 0)} bar`, true]]), fig, rows,
        h("p", { class: "rx-small", text: `Every month is judged ${A.plan && A.plan !== "As planned" ? `with Results' recommended change (${A.plan})` : "with the plan as written"}, on the same ${A.runs.toLocaleString("en-US")} simulated weeks (seed ${A.seed}). Changes are the ones Results tests plus a lighter start to the week, screened at up to 250 weeks, cheapest first: schedule, then maintenance, then 2407 adds. Driver effects are one at a time and need not add up.` })],
      dl: downloads("tps_through_the_year", () => [["month", "success", "ci95_low", "ci95_high", "vs_base_week", "drivers", "to_clear_bar", "success_with_it", "clears_bar", "note"],
        ...S.map((r) => [r.month, r.success, r.ci95[0], r.ci95[1], r.vs_base, r.drivers.map((d) => `${d.driver}:${d.effect.toFixed(3)}`).join(" "), r.fix ? r.fix.label : "", r.fix ? r.fix.success : "", r.fix ? r.fix.cleared : "", r.note || ""])], () => fig.svg) };
  }

  // Week anatomy: each day and go, from the run record
  function anatomy(p) {
    const m = p.record.metrics, days = Object.keys(m.daily).filter((d) => m.daily[d].planned_by_go && m.daily[d].planned_by_go.some((n) => n));
    const goes = Math.max(...days.map((d) => m.daily[d].planned_by_go.filter((n) => n).length));
    const maxMiss = Math.max(0.01, ...days.flatMap((d) => (m.daily[d].go_miss_share || []).filter((v) => v !== null)));
    const table = h("div", { class: "dd-anat", style: `grid-template-columns: 4.5rem repeat(${goes}, minmax(0, 1fr)) minmax(0, 1.2fr)` },
      h("span", {}), Array.from({ length: goes }, (_, g) => h("span", { class: "dd-anat__h", text: `Go ${g + 1} misses` })), h("span", { class: "dd-anat__h", text: "Spares used" }),
      days.map((d) => { const r = m.daily[d];
        return [h("span", { class: "dd-anat__day" }, h("b", { text: d }), h("small", { text: r.planned_by_go.slice(0, goes).join("/") })),
          Array.from({ length: goes }, (_, g) => { const v = (r.go_miss_share || [])[g];
            return v === null || v === undefined || !r.planned_by_go[g]
              ? h("span", { class: "dd-anat__c is-none", text: "no go" })
              : h("span", { class: "dd-anat__c num", tabindex: "0", style: `--a:${Math.min(1, v / maxMiss)}`,
                "data-tip": `<b>${DAY[d] || d}, go ${g + 1}</b><br>misses its plan in ${pct(v)} of weeks<br>${r.planned_by_go[g]} sorties planned`, text: pct(v) }); }),
          h("span", { class: "dd-anat__sp", tabindex: "0", "data-tip": `<b>${DAY[d] || d} spares</b><br>${(r.mean_spares_used || 0).toFixed(2)} used of ${r.spares_planned || 0} a week on average` },
            h("span", { class: "dd-anat__bar" }, h("i", { style: `width:${r.spares_planned ? Math.min(100, (r.mean_spares_used || 0) / r.spares_planned * 100) : 0}%` })),
            h("small", { class: "num", text: r.spares_planned ? `${(r.mean_spares_used || 0).toFixed(2)} of ${r.spares_planned}` : "none" }))]; }));
    const worst = days.flatMap((d) => (m.daily[d].go_miss_share || []).map((v, g) => [v, d, g])).filter(([v]) => v !== null && v !== undefined).sort((a, b) => b[0] - a[0])[0];
    return { wide: true, name: "Week anatomy", q: "On which day and go are sorties lost?",
      note: worst ? `<b>${DAY[worst[1]] || worst[1]}'s go ${worst[2] + 1} misses most</b> (${pct(worst[0])} of weeks). Darker cells miss more often.` : "No go missed its plan.",
      body: [table],
      dl: downloads("tps_week_anatomy", () => [["day", ...Array.from({ length: goes }, (_, g) => `go${g + 1}_miss_share`), "spares_used", "spares_planned"], ...days.map((d) => [d, ...Array.from({ length: goes }, (_, g) => (m.daily[d].go_miss_share || [])[g] ?? ""), m.daily[d].mean_spares_used, m.daily[d].spares_planned])], null) };
  }

  // Watch a week: one replayed week, aircraft by aircraft
  function watch(p) {
    const reps = p.insights.replays || {}, weeks = p.record.replay_weeks || {};
    const choices = [["typical_failure", "A typical failure"], ["worst", "The worst week"], ["recovery_only", "Failed only on recovery"], ["typical", "A typical week"]]
      .filter(([k], i, all) => weeks[k] !== null && weeks[k] !== undefined && reps[String(weeks[k])] && all.findIndex(([j]) => weeks[j] === weeks[k]) === i);
    if (!choices.length) return null;
    let cur = choices[0][0];
    const KIND = { fly: "flying", fix: "in fix", wait: "waiting", down: "down for the week" };
    const box = h("div", {});
    const chips = h("div", { class: "dd-tabs" });
    const note = h("p", { class: "dd-note-inline" });
    let fig;
    function paint() {
      const R = reps[String(weeks[cur])];
      chips.replaceChildren(...choices.map(([k, label]) => h("button", { type: "button", class: "dd-tab", "aria-selected": String(k === cur), onclick: () => { cur = k; paint(); }, text: `${label} (week ${reps[String(weeks[k])].week})` })));
      note.innerHTML = `<b>Week ${R.week}:</b> ${esc(R.why.join(" "))}`;
      const T = Math.min(R.week_hours || 168, 168), DN = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun", "Mon"];
      const at = (t) => `${DN[Math.floor(t / 24)]} ${String(Math.floor(t % 24)).padStart(2, "0")}:${String(Math.round((t % 1) * 60)).padStart(2, "0")}`;
      fig = figure(Math.max(220, R.tails.length * 26 + 44), (svg, W, H) => { const c = C(), m = { l: 54, r: 8, t: 24, b: 6 };
        const X = (t) => m.l + Math.min(t, T) / T * (W - m.l - m.r), rh = (H - m.t - m.b) / R.tails.length;
        const col = { fly: c.s1, fix: c.s2, wait: c.line, down: c.bad };
        let g = "";
        ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"].forEach((d, i) => { g += `<line x1="${X(i * 24)}" x2="${X(i * 24)}" y1="${m.t - 6}" y2="${H - m.b}" stroke="${c.line}"/>${tx(X(i * 24 + 12), m.t - 10, W < 520 ? d[0] : d, "middle")}`; });
        R.tails.forEach((t, i) => { const y = m.t + i * rh; g += tx(m.l - 8, y + rh / 2 + 4, `Tail ${t.tail}`, "end");
          t.bars.forEach((b) => { if (b.start >= T) return;
            g += `<rect x="${X(b.start)}" y="${y + 4}" width="${Math.max(1.5, X(Math.min(b.end, T)) - X(b.start))}" height="${rh - 8}" rx="2" fill="${col[b.kind] || c.line}" data-tip="${esc(`<b>Tail ${t.tail}: ${KIND[b.kind] || b.kind}</b><br>${at(b.start)} to ${at(Math.min(b.end, T))}${b.go ? `<br>go ${b.go}` : ""}`)}"/>`; }); });
        (R.lost || []).forEach((l) => { g += `<path d="M${X(l.t)} ${m.t - 4} l5 -8 h-10 z" fill="${c.bad}" data-tip="${esc(`<b>Lost sortie</b><br>${DAY[l.day] || l.day}, go ${l.go}`)}"/>`; });
        svg.innerHTML = g; });
      box.replaceChildren(chips, fig, legend([["s1", "flying"], ["s2", "in fix"], ["bad", "down for the week"]]), note);
    }
    paint();
    return { name: "Watch a week", q: "What happened in one week, aircraft by aircraft?",
      note: "Each row is one aircraft. Hover or tap a bar for its times; ▼ marks a lost sortie. The week replays exactly from the run's seed.",
      body: [box], dl: downloads("tps_watch_a_week", () => { const R = reps[String(weeks[cur])]; return [["tail", "kind", "start_hour", "end_hour"], ...R.tails.flatMap((t) => t.bars.map((b) => [t.tail, b.kind, b.start, b.end]))]; }, () => fig && fig.svg) };
  }

  // Risk of the plan and of each change [D-4]
  function risk(p) {
    const R = p.insights.risk;
    if (!R) return null;
    const name = (l) => (window.TPSResults ? window.TPSResults.changeName({ label: l, kind: l.includes(" + ") ? "combined" : "lever", parts: l.split(" + ") }, p.record.config).name : l);
    let pick = R.recommended || (R.changes[0] && R.changes[0].label);
    const LV = { L: "Low", M: "Medium", H: "High", EH: "Extremely high" };
    const box = h("div", { class: "dd-risk" });
    function paint() {
      const ch = R.changes.find((c) => c.label === pick);
      const mx = h("div", { class: "rx-mx rx-mx--sm" }, h("span", {}), R.matrix.columns.map((c) => h("span", { class: "rx-mx__hd", text: c })),
        R.matrix.rows.map((row) => [h("span", { class: "rx-mx__rh", text: `${row} ${R.matrix.severity[row]}` }),
          R.matrix.cells[row].map((lvl, i) => { const col = R.matrix.columns[i];
            const here = R.hazards.map((hz, k) => [hz, k, ch && ch.hazards[hz.id]]).filter(([hz, , r]) => hz.severity === row && (hz.initial.category === col || (r && r.category === col)));
            const pins = here.flatMap(([hz, k, r]) => [hz.initial.category === col ? h("span", { class: "rx-pin rx-pin--i", text: String(k + 1) }) : null, r && r.category === col ? h("span", { class: "rx-pin rx-pin--r", text: String(k + 1) }) : null]).filter(Boolean);
            return h("span", { class: `rx-mx__c rx-lvl--${lvl}`, tabindex: "0", "data-tip": `<b>${LV[lvl]}</b><br>${R.matrix.severity[row]}, ${R.matrix.probability[i].name}${here.map(([hz, k]) => `<br>${k + 1}. ${hz.label}`).join("")}` },
              pins.length ? h("span", { class: "rx-mx__pins" }, pins) : lvl); })]));
      const rows = [...R.changes].sort((a, b) => b.gain - a.gain);
      const table = h("table", { class: "data-table dd-risk-table" },
        h("thead", {}, h("tr", {}, h("th", { text: "Change" }), h("th", { text: "Holds" }), h("th", { text: "Gain, pts" }), h("th", { text: "Risk" }))),
        h("tbody", {}, h("tr", {}, h("td", { text: "As written" }), h("td", { class: "num", text: pct(p.record.metrics.probability_success) }), h("td", { text: "—" }), h("td", {}, h("span", { class: `rx-lvl rx-lvl--${R.initial_overall}`, text: R.initial_overall }))),
          rows.map((c) => h("tr", { class: c.label === pick ? "is-sel" : "", tabindex: "0", role: "button", "aria-pressed": String(c.label === pick),
            onclick: () => { pick = c.label; paint(); }, onkeydown: (e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); pick = c.label; paint(); } } },
            h("td", { text: name(c.label) }), h("td", { class: "num", text: pct(c.probability_success) }), h("td", { class: "num", text: pts(c.gain / 100).replace(" pts", "") }),
            h("td", {}, h("span", { class: `rx-lvl rx-lvl--${c.overall}`, text: c.overall }))))));
      const hz = h("table", { class: "data-table dd-risk-hz" }, h("tbody", {}, R.hazards.map((x, k) => { const r = ch && ch.hazards[x.id];
        return h("tr", {}, h("td", { text: String(k + 1) }), h("td", { text: x.label }), h("td", { class: "num", text: `${pct(x.initial.share)} → ${r ? pct(r.share) : "—"}` })); })));
      box.replaceChildren(h("div", { class: "dd-risk__l" }, h("p", { class: "rx-small rx-muted", text: `○ as written · ● ${ch ? name(ch.label) : ""}` }), mx, hz), h("div", { class: "dd-risk__r table-wrap" }, table));
    }
    paint();
    return { wide: true, name: "Risk of each change", q: "How does each change move the risk, not just the odds?",
      note: "Tap a change to place its hazards on the matrix next to the plan as written. Changes are ranked by gain; risk informs the choice.",
      body: [box], dl: downloads("tps_risk_by_change", () => [["change", "holds", "gain_pts", "overall_risk", ...R.hazards.map((x) => `${x.id}_share`)],
        ["As written", p.record.metrics.probability_success, 0, R.initial_overall, ...R.hazards.map((x) => x.initial.share)],
        ...R.changes.map((c) => [c.label, c.probability_success, c.gain, c.overall, ...R.hazards.map((x) => (c.hazards[x.id] || {}).share ?? "")])], null) };
  }

  // Compare runs: six seeds for this plan and its siblings [L-3]
  function compare(p, sib) {
    const list = [p, ...sib.filter((s) => s.id !== p.id)].filter((s) => s.insights && s.insights.paired && s.insights.paired.baseline);
    if (!list.length) return null;
    const fig = figure(list.length * 46 + 34, (svg, W, H) => { const c = C(), m = { l: W < 520 ? 96 : 170, r: 64, t: 6, b: 24 };
      const X = (v) => m.l + v / 100 * (W - m.l - m.r);
      let g = `<line x1="${X(85)}" x2="${X(85)}" y1="${m.t}" y2="${H - m.b}" stroke="${c.bar}" stroke-dasharray="4 3"/>`;
      [0, 25, 50, 75, 100].forEach((v) => { g += tx(X(v), H - 6, v, "middle"); });
      list.forEach((s, i) => { const y = m.t + i * 46 + 20, seeds = s.insights.paired.baseline, mean = seeds.reduce((a, b) => a + b, 0) / seeds.length, col = css(`--series-${i + 1}`);
        g += `<line x1="${m.l}" x2="${W - m.r}" y1="${y}" y2="${y}" stroke="${c.line}"/>${tx(m.l - 8, y + 4, esc(s.recovery_text || s.id), "end", "dd-lab")}`;
        seeds.forEach((v, k) => { g += `<circle cx="${X(v)}" cy="${y}" r="5" fill="${col}" fill-opacity=".75" tabindex="0" data-tip="${esc(`<b>${s.recovery_text}, seed ${s.insights.paired.seeds[k]}</b><br>${v.toFixed(2)}% of weeks hold`)}"/>`; });
        g += `<line x1="${X(mean)}" x2="${X(mean)}" y1="${y - 11}" y2="${y + 11}" stroke="${c.ink}" stroke-width="2.5" pointer-events="none"/>${tx(W - m.r + 6, y + 4, `${mean.toFixed(1)}%`)}`; });
      svg.innerHTML = g; });
    const spreadPts = (s) => Math.max(...s.insights.paired.baseline) - Math.min(...s.insights.paired.baseline);
    return { name: "Compare runs", q: "Do six seeds agree, plan by plan?",
      note: `<b>Each dot is one seed of ${p.insights.paired.runs.toLocaleString("en-US")} weeks.</b> This plan's seeds sit within ${spreadPts(p).toFixed(1)} points, so gaps between plans larger than that are real.`,
      body: [fig], dl: downloads("tps_compare_runs", () => [["plan", ...list[0].insights.paired.seeds.map((s) => `seed_${s}`)], ...list.map((s) => [s.recovery_text, ...s.insights.paired.baseline])], () => fig.svg) };
  }

  // [K-5] The sensitivity lab: sliders rerun the engine in this browser. Only the lab's headline and
  // the chart beside it change; the rest of Results stays on the plan as run until "Rerun Results".
  const LAB_INPUTS = [
    ["mc_rate", "MC rate"], ["break_rate", "Break rate"], ["ground_abort_rate", "Ground abort rate"], ["fix_speed", "Fix speed, share of today"]];
  const labState = new WeakMap();
  function labTool(p) {
    const model = window.tpsModel;
    if (!model) return null;
    const cfg = p.record.config, seed = p.record.seed, pai = Number((cfg.inventory || {}).pai) || 1;
    const runs = 2000;
    const st = labState.get(p) || { values: {}, last: null, res: null, curve: null };
    labState.set(p, st);
    const fmt = (k, v) => (k === "fix_speed" ? `${Math.round(v * 100)}%` : k === "mc_rate" ? `${pct(v, 0)} · ${Math.round(v * pai)} of ${pai} jets` : pct(v, 1));
    const step = (k) => (k === "mc_rate" ? 1 / pai : k === "fix_speed" ? 0.05 : 0.005);
    const root = h("div", { class: "dd-lab" });
    const head = h("div", { class: "dd-lab__head", "aria-live": "polite" });
    const ctrls = h("div", { class: "dd-lab__ctrls" });
    const near = h("div", { class: "dd-lab__near" });
    const actions = h("div", { class: "dd-lab__actions" });
    let seq = 0, timer = null, fig = null;

    function paintHead(busyText) {
      const r = st.res;
      if (!r) { head.replaceChildren(h("p", { class: "rx-muted", text: busyText || "" })); return; }
      const base = p.record.metrics.probability_success, d = r.success - base, moved = LAB_INPUTS.some(([k]) => Math.abs((st.values[k] ?? r.today[k]) - r.today[k]) > 1e-9);
      head.replaceChildren(
        h("div", { class: `dd-lab__big num${busyText ? " is-busy" : ""}`, text: pct(r.success) }),
        h("div", { class: "rx-small rx-muted", text: `of weeks meet every requirement · 95% range ${pct(r.ci95[0])} to ${pct(r.ci95[1])}` }),
        h("div", { class: "rx-small" }, moved ? h("strong", { text: `${pts(d)} vs the plan as run` }) : "The plan as run, at " + runs.toLocaleString("en-US") + " weeks.",
          r.success >= BAR ? h("span", { class: "dd-lab__ok", text: " ✓ meets 85%" }) : h("span", { class: "dd-lab__no", text: " ▲ below 85%" })),
        busyText ? h("div", { class: "rx-small rx-muted", text: busyText }) : null);
    }
    function paintCtrls() {
      const r = st.res;
      ctrls.replaceChildren(...LAB_INPUTS.map(([k, label]) => {
        const [lo, hi] = r.ranges[k], now = r.today[k], v = st.values[k] ?? now;
        const out = h("output", { class: "num", text: fmt(k, v) });
        const input = h("input", { type: "range", min: lo, max: hi, step: step(k), value: v, "aria-label": label,
          oninput: (e) => { st.values[k] = Number(e.target.value); out.textContent = fmt(k, st.values[k]); st.last = k; schedule(); } });
        const mark = h("span", { class: "dd-lab__today", style: `left:${((now - lo) / (hi - lo)) * 100}%`, title: `Today: ${fmt(k, now)}` });
        return h("label", { class: "dd-lab__ctl" }, h("span", { class: "dd-lab__lbl" }, h("span", { text: label }), out),
          h("span", { class: "dd-lab__track" }, input, mark), h("small", { class: "rx-muted", text: `today ${fmt(k, now)}` }));
      }));
      actions.replaceChildren(
        h("button", { type: "button", class: "secondary small", onclick: () => { st.values = {}; paintCtrls(); schedule(); }, text: "Reset to the plan" }),
        window.tpsRunWith ? h("button", { type: "button", class: "primary small", onclick: () => window.tpsRunWith(st.res.config, seed, p.record.iterations), text: "Rerun Results with these rates" }) : null);
    }
    function paintNear() {
      const c = st.curve;
      if (!c) return;
      const label = (LAB_INPUTS.find(([k]) => k === c.input) || [0, c.input])[1];
      fig = figure(260, (svg, W, H) => {
        const col = C(), m = { l: 40, r: 14, t: 14, b: 38 }, x0 = c.x[0], x1 = c.x[c.x.length - 1];
        const X = (v) => m.l + (v - x0) / (x1 - x0) * (W - m.l - m.r), Y = (v) => m.t + (1 - v) * (H - m.t - m.b);
        let g = "";
        for (let v = 0; v <= 1.0001; v += 0.2) g += `<line x1="${m.l}" x2="${W - m.r}" y1="${Y(v)}" y2="${Y(v)}" stroke="${col.line}"/>${tx(m.l - 6, Y(v) + 4, Math.round(v * 100), "end")}`;
        c.x.forEach((x, i) => { if (i % 2 === 0) g += tx(X(x), H - m.b + 16, c.input === "fix_speed" ? `${Math.round(x * 100)}%` : pct(x, c.input === "mc_rate" ? 0 : 1), "middle"); });
        g += tx((m.l + W - m.r) / 2, H - 4, esc(label), "middle");
        g += `<line x1="${m.l}" x2="${W - m.r}" y1="${Y(BAR)}" y2="${Y(BAR)}" stroke="${col.bar}" stroke-dasharray="5 4" stroke-width="1.5"/>${tx(m.l + 4, Y(BAR) - 5, "85% bar")}`;
        g += `<line x1="${X(c.now)}" x2="${X(c.now)}" y1="${m.t}" y2="${H - m.b}" stroke="${col.ink}" stroke-dasharray="2 3"/>${tx(X(c.now) + 4, m.t + 10, "today")}`;
        g += `<polyline fill="none" stroke="${col.s1}" stroke-width="2.5" points="${c.x.map((x, i) => `${X(x)},${Y(c.y[i])}`).join(" ")}"/>`;
        g += c.x.map((x, i) => `<circle class="dd-pt" data-x="${i}" cx="${X(x)}" cy="${Y(c.y[i])}" r="4" fill="${col.s1}"/>`).join("");
        if (st.res) g += `<circle cx="${X(Math.min(x1, Math.max(x0, c.at)))}" cy="${Y(st.res.success)}" r="6.5" fill="${col.s2}" stroke="${col.panel}" stroke-width="2" tabindex="0" data-tip="${esc(`<b>Lab: ${fmt(c.input, c.at)}</b><br>${pct(st.res.success)} of weeks hold with every slider as set`)}"/>`;
        const cw = (W - m.l - m.r) / (c.x.length - 1);
        c.x.forEach((x, i) => { g += `<rect data-x="${i}" x="${X(x) - cw / 2}" y="${m.t}" width="${cw}" height="${H - m.t - m.b}" fill="transparent" data-tip="${esc(`<b>${label}: ${fmt(c.input, x)}</b><br>${pct(c.y[i])} of weeks hold, other sliders as set<br>${c.iterations.toLocaleString("en-US")} weeks a point`)}"/>`; });
        svg.innerHTML = g;
      });
      near.replaceChildren(h("strong", { class: "rx-small", text: `${label} across its range` }),
        h("p", { class: "rx-small rx-muted", text: "The line runs this input from end to end with the other sliders where you set them. The orange dot is the lab's headline." }), fig,
        downloads("tps_lab_" + c.input, [[c.input, "success"], ...c.x.map((x, i) => [x, c.y[i]])], () => fig.svg));
    }
    function schedule() { clearTimeout(timer); timer = setTimeout(run, 300); paintHead("Running…"); }
    async function run() {
      const my = ++seq, curve = st.last || st.curve?.input || (p.insights.deeper ? p.insights.deeper.sensitivity.rows[0].input : "ground_abort_rate");
      try {
        const r = await model.request("lab", { config: JSON.stringify(cfg), values: JSON.stringify(st.values), seed, iterations: runs, curve });
        if (my !== seq) return;
        const first = !st.res;
        st.res = r; st.curve = r.curve;
        if (first) paintCtrls();
        paintHead(); paintNear();
      } catch (err) { if (my === seq) paintHead(`The lab could not run: ${err.message}`); }
    }
    if (st.res) { paintCtrls(); paintHead(); paintNear(); }
    else {
      head.replaceChildren(h("p", { class: "rx-muted", text: `Move a rate and the model reruns ${runs.toLocaleString("en-US")} weeks here, in this browser. The first start loads the model (about 10 seconds).` }),
        h("button", { type: "button", class: "primary", onclick: (e) => { e.currentTarget.disabled = true; paintHead("Starting the model in this browser…"); run(); }, text: "Start the lab" }));
    }
    root.append(h("div", { class: "dd-lab__side" }, head, ctrls, actions), near);
    return { name: "Sensitivity lab", q: "What if the rates were different?", wide: true,
      note: "Only the lab's headline and the chart beside it change. The rest of Results stays on the plan as run until you press <b>Rerun Results with these rates</b>, which runs the changed plan in full in the Planner.",
      body: [root], dl: null };
  }

  // Pattern explorer: every week shape the pattern search screened, by size and odds.
  function patterns(p) {
    const S = p.insights.search;
    if (!S || !S.results || !S.results.length) return null;
    const DN = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];
    const P = S.results.map((r, i) => ({ ...r, i, p: r.record.metrics.probability_success }));
    const cur = P.find((r) => r.is_current) || P[0];
    const fams = [...new Set(P.filter((r) => !r.is_current).map((r) => r.family))].sort();
    let on = new Set(fams), frontier = true;
    // A confirmed shape was rerun at full length on the plan's seed, so it compares with today's run on the same weeks.
    // Diagnostic families (late-week pushes) are shown for comparison but never named as the better shape [P-6].
    const sameSize = P.filter((r) => r.weekly_sorties === cur.weekly_sorties && !r.is_current && !r.diagnostic);
    const ranked = (list) => list.sort((a, b) => (b.confirmed ? 1 : 0) - (a.confirmed ? 1 : 0) || b.p - a.p)[0];
    let sel = ranked([...sameSize]) || cur;
    // The goal is the engine's weekly requirement (patterns.analyze → required_sorties), drawn as a line to fly at or above.
    const ins = p.simulation && p.simulation.inputs ? p.simulation.inputs : {};
    const goal = (S.analysis && S.analysis.required_sorties) || ins.required_sorties || null;
    // The success targets [M-8] as shaded bands, floors from the engine. Yellow and Orange share the warning hue at two strengths.
    const bands = (S.analysis && S.analysis.risk_bands) || [];
    const BAND_LOOK = { Green: ["good", 0.10, "\u2713"], Yellow: ["warn", 0.12, "!"], Orange: ["warn", 0.26, "!"], Red: ["bad", 0.08, "\u2715"] };
    const xs = P.map((r) => r.weekly_sorties).concat(goal ? [goal] : []), x0 = Math.min(...xs) - 1, x1 = Math.max(...xs) + 1;
    const fullWeeks = (S.confirmWeeks || p.record.metrics.iterations || 0).toLocaleString("en-US");
    const screenWeeks = S.screenWeeks ? S.screenWeeks.toLocaleString("en-US") : null;
    const est = screenWeeks ? ` (screened at ${screenWeeks} weeks; the leaders rerun at ${fullWeeks})` : "";
    const spares = S.spares !== undefined ? S.spares : (ins.spare_rate || 0);
    const adds = S.adds !== undefined ? S.adds : p.recovery === "flex";
    const cover = `Every shape is tested with this plan's ${spares ? `${Math.round(spares * 100)}% spares` : "spares (none scheduled)"} and ${adds ? "2407 adds allowed" : "no 2407 adds"}; the search changes the shape of the week, not how losses are covered.`;
    const how = (r) => (r.confirmed ? `confirmed at ${fullWeeks} weeks` : `estimate, ${screenWeeks || "short"} weeks`);
    const chips = h("div", { class: "dd-tabs dd-chips" });
    function paintChips() {
      chips.replaceChildren(
        h("button", { type: "button", class: "dd-tab", "aria-selected": String(on.size === fams.length), onclick: () => { on = on.size === fams.length ? new Set() : new Set(fams); paintChips(); fig.redraw(); }, text: "All families" }),
        ...fams.map((f) => h("button", { type: "button", class: "dd-tab", "aria-selected": String(on.has(f) && on.size !== fams.length),
          onclick: () => { if (on.size === fams.length) on = new Set([f]); else if (on.has(f)) on.delete(f); else on.add(f); paintChips(); fig.redraw(); } },
          f, h("span", { class: "rx-muted num", text: ` ${P.filter((r) => r.family === f).length}` }))),
        h("button", { type: "button", class: "dd-tab", "aria-selected": String(frontier), onclick: () => { frontier = !frontier; paintChips(); fig.redraw(); }, text: "Best at each size" }));
    }
    const fig = figure(320, (svg, W, H) => {
      const c = C(), m = { l: 40, r: 14, t: goal ? 26 : 12, b: 36 };
      const X = (v) => m.l + (v - x0) / (x1 - x0) * (W - m.l - m.r), Y = (v) => m.t + (1 - v) * (H - m.t - m.b);
      let g = "", bandText = "";
      bands.forEach((b, i) => {
        const top = i ? bands[i - 1].floor : 1, [hue, op, icon] = BAND_LOOK[b.name] || ["line", 0.1, ""];
        const range = b.floor > 0 ? `${Math.round(b.floor * 100)}\u2013${Math.round(top * 100)}%` : `below ${Math.round(top * 100)}%`;
        g += `<rect x="${m.l}" y="${Y(top)}" width="${W - m.l - m.r}" height="${Y(b.floor) - Y(top)}" fill="${c[hue]}" fill-opacity="${op}"><title>${b.name}: ${range} of weeks hold</title></rect>`;
        bandText += tx(W - m.r - 4, Y(top) + 15, `${icon} ${b.name} ${range}`, "end", "dd-band");
      });
      for (let v = 0; v <= 1.0001; v += 0.2) g += `<line x1="${m.l}" x2="${W - m.r}" y1="${Y(v)}" y2="${Y(v)}" stroke="${c.line}"/>${tx(m.l - 6, Y(v) + 4, Math.round(v * 100), "end")}`;
      g += bandText;   // labels over the grid lines
      for (let v = Math.ceil(x0 / 2) * 2; v <= x1; v += W < 520 ? 4 : 2) g += tx(X(v), H - m.b + 16, v, "middle");
      g += tx((m.l + W - m.r) / 2, H - 4, "Sorties a week", "middle");
      g += `<line x1="${m.l}" x2="${W - m.r}" y1="${Y(BAR)}" y2="${Y(BAR)}" stroke="${c.bar}" stroke-dasharray="5 4" stroke-width="1.5"/>${tx(m.l + 4, Y(BAR) - 5, "85% bar")}`;
      if (goal) {
        const gx = X(goal), nearRight = gx > W - m.r - 120;
        g += `<line x1="${gx}" x2="${gx}" y1="${m.t - 8}" y2="${H - m.b}" stroke="${c.ink}" stroke-width="1.5"/>` +
          tx(nearRight ? gx - 5 : gx + 5, m.t - 10, `Goal ${goal} a week`, nearRight ? "end" : "start", "dd-lab");
      }
      const vis = P.filter((r) => on.has(r.family) || r.is_current);
      if (frontier) {
        const best = {};
        vis.forEach((r) => { if (!best[r.weekly_sorties] || r.p > best[r.weekly_sorties].p) best[r.weekly_sorties] = r; });
        g += `<polyline fill="none" stroke="${c.s3}" stroke-width="1.5" stroke-dasharray="4 3" points="${Object.values(best).sort((a, b) => a.weekly_sorties - b.weekly_sorties).map((r) => `${X(r.weekly_sorties)},${Y(r.p)}`).join(" ")}"/>`;
      }
      vis.forEach((r) => {
        const isSel = r === sel, jit = ((r.i * 7) % 9 - 4) * (W < 520 ? 0.6 : 1);
        const tip = `<b>${r.is_current ? "Today's plan" : r.label}</b><br>${r.family}${r.diagnostic ? " (diagnostic only, not recommended)" : ""} · ${r.weekly_sorties} sorties a week${r.sute ? ` · SUTE ${r.sute.toFixed(2)}` : ""}<br>${pct(r.p)} of weeks hold${r.is_current ? "" : ` (${pts(r.p - cur.p)} vs today, ${how(r)})`}${r.fails_short ? `<br>Fails: ${r.fails_short}` : ""}<br>Click to compare`;
        g += `<circle cx="${X(r.weekly_sorties) + jit}" cy="${Y(r.p)}" r="${r.is_current ? 7 : isSel ? 6 : 4.5}" fill="${r.is_current ? "transparent" : c.s1}" stroke="${r.is_current ? c.bar : isSel ? c.ink : "none"}" stroke-width="2.5" fill-opacity="${isSel ? 1 : 0.65}" data-i="${r.i}" tabindex="0" role="button" data-tip="${esc(tip)}"/>`;
      });
      svg.innerHTML = g;
      detail();
    });
    const choose = (el) => { sel = P[Number(el.dataset.i)]; fig.redraw(); };
    fig.addEventListener("click", (e) => { const el = e.target.closest("circle[data-i]"); if (el) choose(el); });
    fig.addEventListener("keydown", (e) => { const el = e.target.closest("circle[data-i]"); if (el && (e.key === "Enter" || e.key === " ")) { e.preventDefault(); choose(el); } });
    const box = h("div", { class: "dd-pat" });
    function week(r, color) {
      const max = Math.max(...cur.totals, ...sel.totals, 1);
      return h("div", { class: "dd-wk" }, r.totals.map((n, i) => h("div", { class: "dd-wk__d", tabindex: "0", "data-tip": `<b>${DAY[DN[i]] || DN[i]}</b>: ${n} sorties${r.detail ? ` (${r.detail.split("-")[i] || ""})` : ""}` },
        h("div", { class: "dd-wk__t" }, h("div", { class: "dd-wk__b", style: `height:${n / max * 100}%;background:var(${color})` })), h("span", { class: "num", text: String(n) }), h("small", { text: DN[i] }))));
    }
    function detail() {
      const diff = sel === cur ? "" : pts(sel.p - cur.p);
      const size = sel.weekly_sorties === cur.weekly_sorties ? "Same sorties a week as today, shaped differently." : sel.weekly_sorties < cur.weekly_sorties ? `${cur.weekly_sorties - sel.weekly_sorties} fewer sorties a week than today.` : `${sel.weekly_sorties - cur.weekly_sorties} more sorties a week than today.`;
      const patch = sel.patch ? sel.patch.schedule : sel.schedule_patch;
      const load = sel !== cur && patch && window.tpsModel && window.tpsRunWith ? h("button", { type: "button", class: "primary small", onclick: async (e) => {
        e.currentTarget.disabled = true; e.currentTarget.textContent = "Loading…";
        try {
          const jobs = await window.tpsModel.request("sweep_jobs", { config: JSON.stringify(p.record.config), variants: JSON.stringify([{ label: sel.label, kind: "pattern", patch: { schedule: patch } }]), seed: p.record.seed });
          window.tpsRunWith(jobs.jobs[0].config, p.record.seed, p.record.iterations);
        } catch (err) { e.currentTarget.textContent = `Could not load: ${err.message}`; }
      }, text: "Run this pattern in the Planner" }) : null;
      box.replaceChildren(
        h("div", {}, h("div", { class: "rx-small rx-muted", text: `Today's plan · ${cur.family}` }), h("div", { class: "dd-pat__v num", text: pct(cur.p) }), week(cur, "--status-warning-text")),
        h("div", {}, h("div", { class: "rx-small rx-muted", text: sel === cur ? "Click a dot to compare" : `${sel.family}${sel.diagnostic ? " (diagnostic only)" : ""} · ${sel.weekly_sorties} sorties · ${how(sel)}` }),
          h("div", { class: "dd-pat__v num dd-pat__v--sel" }, pct(sel.p), h("span", { class: "rx-small", text: ` ${diff}` })), week(sel, "--series-1")),
        sel === cur ? null : h("p", { class: "rx-small dd-pat__foot" }, `${sel.label}. ${size}${sel.fails_short ? ` Fails most: ${sel.fails_short}.` : ""} `, load));
    }
    paintChips();
    const same = ranked([...sameSize]);
    const headline = same ? (same.confirmed && same.p - cur.p < 0.01
      ? `<b>No shape at ${cur.weekly_sorties} sorties a week beats today's plan by a point or more</b>: the best is ${esc(same.label)} at ${pct(same.p)} against ${pct(cur.p)}, on the same ${fullWeeks} weeks. `
      : same.confirmed
      ? `<b>At ${cur.weekly_sorties} sorties a week, the best shape found is ${esc(same.label)} at ${pct(same.p)}</b>, against ${pct(cur.p)} for today's plan, on the same ${fullWeeks} weeks. `
      : `<b>At ${cur.weekly_sorties} sorties a week, the best shape screened is ${esc(same.label)} at about ${pct(same.p)}</b>, against ${pct(cur.p)} for today's plan; a short screen can't separate gaps of a point or two. `) : "";
    return { name: "Pattern explorer", q: "Is there a better shape for the week?",
      note: `${headline}Each dot is one week shape${est}.${goal ? ` The solid line marks the goal of ${goal} sorties a week; shapes to its right fly at least the goal.` : ""}${bands.length ? " The shaded bands are the model's set success targets (Green, Yellow, Orange, Red), not a published standard." : ""} ${esc(cover)} Filter by family, hover any dot, and click one to see its week beside today's.`,
      body: [chips, fig, box],
      dl: downloads("tps_patterns", () => [["label", "family", "weekly_sorties", "success", "is_current", "totals"], ...P.map((r) => [r.label, r.family, r.weekly_sorties, r.p, r.is_current ? 1 : 0, r.totals.join("-")])], () => fig.svg) };
  }

  // All the numbers: every measure the run recorded, in plain words. The answer leads; spreads fold into one
  // percentile table; counts show their share with a thin bar. The CSV keeps one row per measure.
  function numbers(p) {
    const m = p.record.metrics, rows = [];
    const add = (group, label, value) => rows.push([group, label, value]);
    const n = (v, d = 2) => (Number.isInteger(v) ? v.toLocaleString("en-US") : Number(v).toFixed(d));
    const REQ = { full_schedule: "Every planned sortie flies", meets_required_sorties: `At least ${m.plan.required_sorties} sorties in the week`, every_day_flown: "Every day flies its schedule",
      aircraft_ready_every_day: "Enough aircraft for each day's lines and spares", plan_within_commit: "Each day within commit", next_monday_recovery: "Enough aircraft ready next Monday", backlog_within_limit: "Repair backlog within its limit" };
    const MODE = { "Daily Schedule Miss": "A day missed its schedule", "Full Schedule Not Flown": "Not every planned sortie flew", "Sortie Shortfall": `Under ${m.plan.required_sorties} sorties for the week`,
      "Aircraft Availability": "Too few aircraft for a day's lines and spares", "TTP Commit": "A day planned above commit", "Recovery": "Too few aircraft ready next Monday", "Repair Backlog": "Repair backlog over its limit" };
    const CAUSE = { lost_abort_uncovered: "Ground abort with no spare left", lost_turn_short: "Not fixed in time for a later go", lost_first_go_short: "Not ready for the first go" };
    const DIST = { sorties_flown: "Sorties flown", next_monday_ready: "Aircraft ready next Monday", repair_backlog: "Repair backlog at week's end" };
    const SHORT = { sorties_flown: "Sorties flown", next_monday_ready: "Ready next Monday", repair_backlog: "Repair backlog" };
    const STATS = [["min", "Min"], ["p10", "10th"], ["p50", "Median"], ["mean", "Mean"], ["p90", "90th"], ["max", "Max"]];
    const share = (v) => (v > 0 && v < 0.005 ? "<1%" : pct(v, 0));
    const STAT_WORD = { min: "min", p10: "10th percentile", p50: "median", mean: "mean", p90: "90th percentile", max: "max" };

    // Small builders: a group card, a row with an optional share bar, a plain key-value row.
    const group = (title, sub, ...kids) => h("section", { class: "dd-nums__g" }, h("h4", { class: "dd-nums__h" }, title, sub ? h("span", { class: "dd-nums__sub", text: ` · ${sub}` }) : null), ...kids);
    const barRow = (label, value, share, opts = {}) => h("div", { class: `dd-nums__r${opts.flag ? " is-flag" : ""}` },
      h("span", { class: "dd-nums__l" }, label, opts.flag ? h("span", { class: "dd-nums__tag", text: opts.flag }) : null),
      h("span", { class: "dd-nums__v num", text: value }),
      share === null ? null : h("span", { class: "dd-nums__bar", "aria-hidden": "true" }, h("i", { style: `width:${Math.max(0, Math.min(1, share)) * 100}%` })));

    // 1. The answer, as one line.
    add("The answer", "Weeks that meet every requirement", m.probability_success);
    add("The answer", "95% range, low", m.ci95_low); add("The answer", "95% range, high", m.ci95_high);
    add("The answer", "Weeks simulated", m.iterations);
    const head = h("div", { class: "dd-nums__ans" },
      h("span", { class: "dd-nums__big num", text: pct(m.probability_success) }),
      h("span", {}, h("span", { class: "dd-nums__ans-t", text: "of weeks meet every requirement" }),
        h("span", { class: "rx-small dd-nums__ans-s", text: `95% range ${pct(m.ci95_low)} to ${pct(m.ci95_high)} · ${n(m.iterations)} weeks simulated` })));

    // 2. Each requirement, weakest first; the weakest one is what holds the answer down.
    const comps = Object.entries(m.components || {}).sort((a, b) => a[1] - b[1]);
    for (const [k, v] of Object.entries(m.components || {})) add("Each requirement, share of weeks met", REQ[k] || k, v);
    const reqs = comps.length ? group("Each requirement", "share of weeks met, weakest first",
      comps.map(([k, v], i) => barRow(REQ[k] || k, pct(v), v, { flag: i === 0 && v < 1 ? "weakest" : null }))) : null;

    // 3. Spreads across the weeks: one row per measure, one column per statistic.
    const dists = Object.entries(m.distributions || {});
    for (const [k, d] of dists) for (const [s] of [["mean"], ["p10"], ["p50"], ["p90"], ["min"], ["max"]]) if (d[s] !== undefined) add("Across the weeks", `${DIST[k] || k}, ${STAT_WORD[s]}`, d[s]);
    const spread = dists.length ? group("Across the weeks", "per week, from the lowest to the highest week",
      h("div", { class: "table-wrap" }, h("table", { class: "data-table dd-nums__t" },
        h("thead", {}, h("tr", {}, h("th", { text: "" }), STATS.map(([, t]) => h("th", { scope: "col", text: t })))),
        h("tbody", {}, dists.map(([k, d]) => h("tr", {}, h("th", { scope: "row", title: DIST[k] || k, text: SHORT[k] || DIST[k] || k }),
          STATS.map(([s]) => h("td", { class: `num${s === "p50" ? " is-mid" : ""}`, text: d[s] === undefined ? "—" : n(d[s], s === "mean" ? 1 : 0) })))))))) : null;

    // 4. Lost sorties by cause, as shares of all lost sorties.
    const all = (m.causes || {}).all_weeks;
    let lost = null;
    if (all) {
      add("Lost sorties", "Lost sorties in all weeks", all.lost_sorties);
      const cs = Object.entries(all.counts || {}).sort((a, b) => b[1] - a[1]);
      for (const [k, v] of cs) add("Lost sorties", CAUSE[k] || k, v);
      lost = group("Lost sorties", `${n(all.lost_sorties)} in all, ${n(all.lost_sorties / m.iterations, 2)} a week`,
        cs.map(([k, v]) => barRow(CAUSE[k] || k, `${n(v)} · ${share(all.shares[k])}`, all.shares[k])));
    }

    // 5. How failed weeks fail, and the day they first fail, as shares of failed weeks.
    const fw = (m.failures || {}).failed_weeks || 0;
    const modes = Object.entries((m.failures || {}).failure_mode_counts || {}).sort((a, b) => b[1] - a[1]);
    for (const [k, v] of modes) add("How failed weeks fail (a week can fail several ways)", MODE[k] || k, v);
    const how = modes.length ? group("How failed weeks fail", `${n(fw)} failed weeks; one can fail several ways`,
      modes.map(([k, v]) => barRow(MODE[k] || k, `${n(v)} · ${fw ? share(v / fw) : "—"}`, fw ? v / fw : null))) : null;
    const days = Object.entries((m.failures || {}).first_failure_day_counts || {});
    for (const [k, v] of days) add("Day each failed week first fails", DAY[k] || k, v);
    const peak = days.reduce((a, d) => (d[1] > a[1] ? d : a), ["", -1])[0];
    const when = days.length ? group("Day a failed week first fails", "share of failed weeks",
      days.map(([k, v]) => barRow(DAY[k] || (k === "Next Mon" ? "Next Monday" : k), `${n(v)} · ${fw ? share(v / fw) : "—"}`, fw ? v / fw : null, { flag: k === peak ? "most" : null }))) : null;

    // 6. Spares, adds and repairs: plain values.
    const REP = { mean_2407_adds_per_week: ["2407 adds a week", 2], share_weeks_with_2407_adds: ["Weeks with a 2407 add", "%"], mean_spare_sorties_per_week: ["Spares flown a week", 2],
      share_weeks_with_spare_flown: ["Weeks with a spare flown", "%"], mean_days_over_commit_in_practice: ["Days over commit a week, in practice", 2], first_go_need: ["Aircraft the first go needs", 0],
      share_next_monday_below_first_go: ["Weeks next Monday is below the first go", "%"], mean_repeat_recur_breaks_per_week: ["Repeat or recurring breaks a week", 2], mean_new_beyond_24hr_per_week: ["Fixes still open after 24 h, a week", 2] };
    const rep = Object.entries(m.reported || {});
    for (const [k, v] of rep) add("Spares, adds and repairs", (REP[k] || [k])[0], v);
    const spares = rep.length ? group("Spares, adds and repairs", null,
      rep.map(([k, v]) => { const [label, d] = REP[k] || [k, 2]; return barRow(label, d === "%" ? pct(v) : n(v, d), null); })) : null;

    const box = h("div", { class: "dd-nums" }, head,
      h("div", { class: "dd-nums__cols" }, h("div", { class: "dd-nums__col" }, reqs, spread, spares), h("div", { class: "dd-nums__col" }, lost, how, when)));
    return { wide: true, name: "All the numbers", q: "Every measure this run recorded.", note: `Seed ${p.record.seed}, ${m.iterations.toLocaleString("en-US")} weeks, model ${p.record.model_version}. The same numbers are in the CSV and the JSON download.`,
      body: [box], dl: downloads("tps_all_the_numbers", () => [["group", "measure", "value"], ...rows], null) };
  }

  function exportsTool(p) {
    const box = h("div", {},
      h("p", { class: "rx-small" }, "Every chart in these drawers has CSV and PNG buttons. CSV opens in Excel on any computer. ",
        p.id ? h("a", { href: `data/preset_${p.id}.json`, download: `tps_${p.id}.json`, text: "Download everything behind this page (JSON)" }) : null),
      h("div", { class: "dd-warn" }, h("strong", { text: "⚠ Python: personal computers only. " }),
        "Python is usually not allowed on government computers. The notebook ", h("a", { href: "https://github.com/Courtizy/tps/blob/main/notebooks/deep_dive.ipynb", text: "notebooks/deep_dive.ipynb" }), " runs these same tools on a personal machine, with public or synthetic inputs only. Everything it gives is also in these drawers."));
    return { name: "Downloads and notebook", q: "Take the numbers elsewhere.", note: "", body: [box], dl: null };
  }

  /* ------------------------------------------------------------ the drawer */
  const SECTIONS = {
    answer: (p, sib) => [p.insights.deeper && spread(p), p.insights.season && year(p)],
    why: (p) => [anatomy(p), watch(p)],
    change: (p, sib) => [labTool(p), p.insights.deeper && sensitivity(p), p.insights.deeper && sweep(p, sib), p.insights.deeper && grid(p), patterns(p)],
    risk: (p) => [risk(p)],
    sure: (p, sib) => [compare(p, sib), numbers(p), exportsTool(p)],
  };

  function drawer(section, p, opts = {}) {
    ensureTip();
    let sib = [];
    const needs = !p.insights.deeper && (section === "answer" || section === "change") && opts.onCompute;
    const search = section === "change" && !(p.insights.search && p.insights.search.results) && opts.onSearch ? {
      name: "Pattern explorer", q: "Is there a better shape for the week?", note: "",
      body: [h("p", { class: "rx-muted", text: "Builds about 90 week shapes around this plan's weekly total, screens each at 1,000 weeks, then reruns the leaders at this run's full length on the same seed. It keeps this plan's spares and 2407 setting. Takes a minute or more in this browser." }),
        h("button", { type: "button", class: "primary", "data-needs-idle": "", onclick: opts.onSearch, text: "Search week shapes" })], dl: null } : null;
    const list = () => [...SECTIONS[section](p, sib).filter(Boolean), search, needs ? {
      name: section === "change" ? "More tools" : "Outcome spread", q: "Compute the rest of the analyst tools for this run.", note: "",
      body: [h("p", { class: "rx-muted", text: "Rate sensitivity, the abort-rate sweep, the two-lever map and the outcome spread take about 80 short runs. They run in this browser in about 10 seconds." }),
        h("button", { type: "button", class: "primary", "data-needs-idle": "", onclick: opts.onCompute, text: "Compute the deeper dive" })], dl: null } : null].filter(Boolean);
    let tools = list();
    if (!tools.length) return null;
    const det = h("details", { class: "dd no-print" });
    const sum = h("summary", { class: "dd-sum" }, h("span", { class: "dd-sum__t", text: "Deeper dive" }),
      h("span", { class: "dd-sum__n", text: tools.map((t) => t.name).join(" · ") }));
    det.append(sum);
    let cur = 0;
    const body = h("div", { class: "dd-body" });
    const tabs = h("div", { class: "dd-tabs", role: "tablist" });
    function paint() {
      tabs.replaceChildren(...(tools.length > 1 ? tools.map((t, i) => h("button", { type: "button", role: "tab", class: "dd-tab", "aria-selected": String(i === cur), onclick: () => { cur = i; paint(); }, text: t.name })) : []));
      const t = tools[cur];
      body.replaceChildren(h("div", { class: `dd-tool${t.wide ? " dd-tool--wide" : ""}` },
        h("div", { class: "dd-main" }, h("h3", { class: "dd-name", text: t.name }), h("p", { class: "rx-muted dd-q", text: t.q }), t.body, t.dl),
        t.note ? h("aside", { class: "dd-note" }) : null));
      const aside = body.querySelector(".dd-note"); if (aside) aside.innerHTML = t.note;
    }
    det.addEventListener("toggle", async () => {
      if (!det.open) return;
      paint();
      if (typeof opts.siblings === "function" && (section === "change" || section === "sure")) {
        sib = await opts.siblings();
        const name = tools[cur] && tools[cur].name;
        tools = list();
        cur = Math.max(0, tools.findIndex((t) => t.name === name));
        paint();
      }
    }, { once: true });
    det.append(tabs, body);
    return det;
  }

  window.TPSDeeper = { drawer };
})();
