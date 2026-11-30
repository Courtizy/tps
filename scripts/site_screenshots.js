// Screenshots for the Overview page, taken from the built site so they show the real app.
// Usage: build the site (python scripts/export_site.py), serve it (cd site && python -m http.server 8765),
// then: node scripts/site_screenshots.js [http://localhost:8765]. Needs Playwright with Chromium.
const { chromium } = require("playwright");
const BASE = process.argv[2] || "http://localhost:8765";
const OUT = `${__dirname}/../site/img`;

(async () => {
  const browser = await chromium.launch();
  const desk = await browser.newPage({ viewport: { width: 1280, height: 800 }, deviceScaleFactor: 1.5, colorScheme: "dark" });
  // Clip from the top of `sel` down to the bottom of `until` (default: all of `sel`), so a shot ends at a
  // clean edge instead of halfway through a row.
  const shot = async (page, name, sel, until) => {
    // Sticky bars would land in the middle of a full-page clip.
    await page.addStyleTag({ content: ".app-tabs, .rx-side, .run-side, .brand-header { position: static !important; }" });
    await page.waitForTimeout(200);
    const box = await page.evaluate(([sel, until]) => {
      const el = document.querySelector(sel), r = el.getBoundingClientRect();
      const nodes = !until ? [el] : until.startsWith("(") ? [].concat(eval(until)()) : [...document.querySelectorAll(until)];
      const ends = nodes.map((n) => n.getBoundingClientRect().bottom);
      return { x: r.x, y: r.y + window.scrollY, width: r.width, bottom: Math.max(...ends) + window.scrollY };
    }, [sel, typeof until === "function" ? until.toString() : until || null]);
    await page.screenshot({ path: `${OUT}/${name}.png`, fullPage: true,
      clip: { x: box.x, y: box.y, width: box.width, height: Math.ceil(box.bottom - box.y + 18) } });
  };
  const planner = async (page, spare, weeks) => {
    await page.goto(`${BASE}/#results`); await page.waitForSelector(".rx-ki__run");
    await page.click(".rx-ki__run");
    await page.waitForFunction(() => !document.getElementById("run").disabled, null, { timeout: 180000 });
    await page.click('[data-goto="4"]');
    if (spare !== null) { await page.fill("#spare_rate", String(spare)); await page.dispatchEvent("#spare_rate", "input"); }
    if (weeks) {
      await page.selectOption("#iterations", String(weeks)); await page.fill("#seed", "20261004");
      await page.click("#run");
      await page.waitForFunction(() => typeof liveRecord !== "undefined" && liveRecord && !document.getElementById("run").disabled, null, { timeout: 300000 });
      await page.waitForTimeout(500);
    }
  };

  await desk.goto(`${BASE}/#results`); await desk.waitForSelector(".rx-sec"); await desk.waitForTimeout(800);
  // Only the answer beside the example and key inputs; hide the sections below for this one shot.
  const later = await desk.addStyleTag({ content: ".rx-main > .rx-sec:not(:has(#rx-answer)), .rx-main > :not(.rx-sec) { display: none !important; }" });
  await shot(desk, "results", "body", ".rx-sec:has(#rx-answer), .rx-side");
  await later.evaluate((n) => n.remove());
  await shot(desk, "why", ".rx-sec:has(#rx-why)", ".rx-daypanel");
  // The first group of changes, ending after its last row.
  await shot(desk, "change", ".rx-sec:has(#rx-fix)", () => document.querySelector(".rx-sec:has(#rx-fix) .rx-group"));
  // Risk: the matrix and table, without the drawer below.
  await shot(desk, "risk", ".rx-sec:has(#rx-risk)", () => [...document.querySelectorAll(".rx-sec:has(#rx-risk) > :not(details)")].pop());
  // The sensitivity lab, started and with fix speed moved up 20%.
  await desk.evaluate(() => { const d = document.querySelector(".rx-sec:has(#rx-fix) details.dd"); d.open = true; });
  await desk.waitForTimeout(500);
  await desk.click(".rx-sec:has(#rx-fix) details.dd .dd-lab button.primary");
  await desk.waitForFunction(() => document.querySelector(".dd-lab__big") && !document.querySelector(".dd-lab__big.is-busy") && document.querySelector(".dd-lab__near svg"), null, { timeout: 180000 });
  await desk.evaluate(() => { const i = document.querySelectorAll(".dd-lab__ctl input")[3]; i.value = String(Number(i.value) + 0.2); i.dispatchEvent(new Event("input", { bubbles: true })); });
  await desk.waitForTimeout(500);
  await desk.waitForFunction(() => !document.querySelector(".dd-lab__big.is-busy"), null, { timeout: 120000 });
  await desk.waitForTimeout(400);
  await shot(desk, "deeper", ".rx-sec:has(#rx-fix) details.dd");

  await planner(desk, null, 0);
  await desk.click('[data-goto="2"]'); await desk.waitForTimeout(300);
  await shot(desk, "planner", "main.layout", ".plan, #run-side, #run-advanced");
  await planner(desk, 10, 10000);
  await desk.evaluate(() => window.scrollTo(0, 0));
  await shot(desk, "run", "main.layout", ".plan, #run-side, #run-advanced");

  // Scroll so the element sits just under the sticky tab bar.
  const top = async (page, find) => { await page.evaluate((src) => { const el = eval(src)(); window.scrollTo({ top: el.getBoundingClientRect().top + window.scrollY - 12, behavior: "instant" }); }, find.toString()); await page.waitForTimeout(400); };
  const phone = await browser.newPage({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, colorScheme: "dark", isMobile: true, hasTouch: true });
  await phone.goto(`${BASE}/#results`); await phone.waitForSelector(".rx-sec"); await phone.waitForTimeout(800);
  await top(phone, () => document.querySelector(".rx-sec"));
  await phone.screenshot({ path: `${OUT}/p-read.png` });
  await planner(phone, 10, 0);
  await top(phone, () => document.getElementById("stepper"));
  await phone.screenshot({ path: `${OUT}/p-plan.png` });
  await planner(phone, 10, 10000);
  await top(phone, () => document.getElementById("run-side"));
  await phone.screenshot({ path: `${OUT}/p-run.png` });
  await browser.close();
})();
// After taking them, convert to WebP (about a quarter of the size), e.g.:
// python3 -c "from PIL import Image; import glob; [Image.open(f).save(f[:-4]+'.webp', 'WEBP', quality=82, method=6) for f in glob.glob('site/img/*.png')]"
// then delete the PNGs.
