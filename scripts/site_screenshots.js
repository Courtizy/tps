// Screenshots for the Overview page, taken from the built site so they show the real app.
// Usage: build the site (python scripts/export_site.py), serve it (cd site && python -m http.server 8765),
// then: node scripts/site_screenshots.js [http://localhost:8765]. Needs Playwright with Chromium.
const { chromium } = require("playwright");
const BASE = process.argv[2] || "http://localhost:8765";
const OUT = `${__dirname}/../site/img`;

(async () => {
  const browser = await chromium.launch();
  const desk = await browser.newPage({ viewport: { width: 1280, height: 800 }, deviceScaleFactor: 1.5, colorScheme: "dark" });
  const shot = async (page, name, sel, height) => {
    // Sticky bars would land in the middle of a full-page clip.
    await page.addStyleTag({ content: ".app-tabs, .rx-side, .run-side { position: static !important; }" });
    const el = await page.$(sel);
    await el.scrollIntoViewIfNeeded();
    const box = await el.boundingBox();
    const y = box.y + (await page.evaluate(() => window.scrollY));
    await page.screenshot({ path: `${OUT}/${name}.png`, fullPage: true,
      clip: { x: box.x, y, width: box.width, height: Math.min(box.height, height || box.height) } });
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
  await desk.screenshot({ path: `${OUT}/results.png` });
  await shot(desk, "why", ".rx-sec:has(#rx-why)", 760);
  await shot(desk, "change", ".rx-sec:has(#rx-fix)", 760);

  await planner(desk, null, 0);
  await desk.click('[data-goto="2"]'); await desk.waitForTimeout(300);
  await shot(desk, "planner", "main.layout", 760);
  await planner(desk, 10, 10000);
  await desk.evaluate(() => window.scrollTo(0, 0));
  await shot(desk, "run", "main.layout", 760);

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
