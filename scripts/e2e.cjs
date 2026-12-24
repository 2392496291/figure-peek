/**
 * End-to-end smoke test for FigurePeek.
 * Requires the Playwright devDependency (browsers installed via `npx playwright install chromium`).
 *   node scripts/e2e.cjs
 */
const path = require("path");
const fs = require("fs");
const { chromium } = require("playwright");

const BASE = process.env.FP_BASE || "http://127.0.0.1:5178/";
const OUT = "/tmp/fp-e2e";
const SAMPLE = path.resolve(__dirname, "..", "public", "sample.pdf");

function attachLogs(page, logs) {
  page.on("console", (m) => logs.push(`[${m.type()}] ${m.text()}`));
  page.on("pageerror", (e) => logs.push(`[pageerror] ${e.message}`));
}

async function waitReader(page) {
  await page.waitForSelector(".topbar", { timeout: 30000 });
  await page.waitForSelector("[data-ref-label]", { timeout: 30000 });
  await page.waitForFunction(
    () => document.querySelector(".index-status")?.textContent?.includes("已找到"),
    null,
    { timeout: 30000 },
  );
}

async function clickRef(page, label, expectedPins) {
  const el = page.locator(`[data-ref-label="${label}"]`).first();
  await el.scrollIntoViewIfNeeded();
  await el.click();
  await page.waitForFunction(
    (n) => document.querySelectorAll('[data-testid="pin-card"]').length >= n,
    expectedPins,
    { timeout: 30000 },
  );
  await page.waitForTimeout(1000);
}

async function scrollPageToTop(page, pageIndex) {
  await page.evaluate((idx) => {
    const scroller = document.querySelector(".viewer-scroll");
    const el = document.querySelector(`[data-page-index="${idx}"]`);
    if (!scroller || !el) return;
    scroller.scrollTop += el.getBoundingClientRect().top - scroller.getBoundingClientRect().top;
  }, pageIndex);
  await page.waitForTimeout(900);
}

(async () => {
  fs.mkdirSync(OUT, { recursive: true });
  const browser = await chromium.launch();
  const logs = [];

  // ------------------------------------------------------------------ //
  // 1) URL doc: figure previews + persistence across "首页" and reload
  // ------------------------------------------------------------------ //
  {
    const context = await browser.newContext({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 2 });
    const page = await context.newPage();
    attachLogs(page, logs);
    await page.goto(BASE, { waitUntil: "networkidle" });
    await page.screenshot({ path: path.join(OUT, "01-landing.png") });

    await page.getByRole("button", { name: /示例 PDF/ }).click();
    await waitReader(page);
    console.log("STATUS:", await page.locator(".index-status").innerText());
    const refs = await page.$$eval("[data-ref-label]", (els) => els.map((e) => e.getAttribute("data-ref-label")));
    console.log("REFS:", JSON.stringify(refs));
    await page.waitForTimeout(900);

    await clickRef(page, "figure:1", 1);
    await clickRef(page, "table:1", 2);
    await clickRef(page, "figure:2", 3);
    await clickRef(page, "equation:3", 4);

    const pins = await page.$$eval('[data-testid="pin-card"]', (els) =>
      els.map((e) => ({
        label: e.getAttribute("data-pin-label"),
        title: e.querySelector(".pin-title")?.textContent,
        meta: e.querySelector(".pin-meta")?.textContent,
        canvas: (() => {
          const c = e.querySelector("canvas");
          return c ? `${c.width}x${c.height}` : null;
        })(),
      })),
    );
    console.log("PINS:", JSON.stringify(pins));
    await page.screenshot({ path: path.join(OUT, "02-four-pins.png") });

    // Scroll to page 5 (index 4) and wait for the position to be persisted.
    await scrollPageToTop(page, 4);
    const savedVisible = await page.locator(".saved-chip").isVisible().catch(() => false);
    console.log("SAVED CHIP:", savedVisible);

    // 首页 -> history shows the document with position and pins.
    await page.getByRole("button", { name: "首页" }).click();
    await page.waitForSelector(".history-item", { timeout: 10000 });
    const meta1 = await page.locator(".history-meta").first().innerText();
    const name1 = await page.locator(".history-name").first().innerText();
    console.log("HISTORY:", name1, "|", meta1);
    await page.screenshot({ path: path.join(OUT, "03-landing-history.png") });

    // Continue -> position, zoom and pins restored.
    await page.locator(".history-open").first().click();
    await waitReader(page);
    await page.waitForFunction(() => document.querySelectorAll('[data-testid="pin-card"]').length === 4, null, {
      timeout: 30000,
    });
    await page.waitForTimeout(900);
    const restored = await page.evaluate(() => {
      const scroller = document.querySelector(".viewer-scroll");
      const el = document.querySelector('[data-page-index="4"]');
      const top = scroller && el ? el.getBoundingClientRect().top - scroller.getBoundingClientRect().top : null;
      return { scrollTop: scroller?.scrollTop, page5Top: top };
    });
    console.log("RESTORED after 首页:", JSON.stringify(restored));
    console.log("TOAST:", await page.locator(".toast").innerText().catch(() => "(none)"));
    await page.screenshot({ path: path.join(OUT, "04-restored.png") });

    // Reload the whole page -> landing history still there; cached bytes reopen offline.
    await page.goto(BASE, { waitUntil: "networkidle" });
    await page.waitForSelector(".history-item", { timeout: 10000 });
    console.log("HISTORY after reload:", await page.locator(".history-meta").first().innerText());
    await page.locator(".history-open").first().click();
    await waitReader(page);
    await page.waitForFunction(() => document.querySelectorAll('[data-testid="pin-card"]').length === 4, null, {
      timeout: 30000,
    });
    await page.waitForTimeout(900);
    const restored2 = await page.evaluate(() => {
      const scroller = document.querySelector(".viewer-scroll");
      const el = document.querySelector('[data-page-index="4"]');
      return {
        scrollTop: scroller?.scrollTop,
        page5Top: scroller && el ? el.getBoundingClientRect().top - scroller.getBoundingClientRect().top : null,
      };
    });
    console.log("RESTORED after reload:", JSON.stringify(restored2));

    // Delete history item.
    page.once("dialog", (d) => d.accept());
    await page.getByRole("button", { name: "首页" }).click();
    await page.waitForSelector(".history-item", { timeout: 10000 });
    await page.locator(".history-del").first().click();
    await page.waitForTimeout(600);
    console.log("HISTORY items after delete:", await page.locator(".history-item").count());
    await context.close();
  }

  // ------------------------------------------------------------------ //
  // 2) Local file: upload -> pin -> position saved -> re-open from history
  // ------------------------------------------------------------------ //
  {
    const context = await browser.newContext({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 2 });
    const page = await context.newPage();
    attachLogs(page, logs);
    await page.goto(BASE, { waitUntil: "networkidle" });
    await page.setInputFiles('input[type="file"]', SAMPLE);
    await waitReader(page);
    console.log("LOCAL STATUS:", await page.locator(".index-status").innerText());
    await clickRef(page, "figure:1", 1);
    await scrollPageToTop(page, 2);
    await page.getByRole("button", { name: "首页" }).click();
    await page.waitForSelector(".history-item", { timeout: 10000 });
    console.log("LOCAL HISTORY:", await page.locator(".history-name").first().innerText(), "|", await page.locator(".history-meta").first().innerText());
    await page.locator(".history-open").first().click();
    await waitReader(page);
    await page.waitForFunction(() => document.querySelectorAll('[data-testid="pin-card"]').length === 1, null, {
      timeout: 30000,
    });
    await page.waitForTimeout(900);
    const localRestored = await page.evaluate(() => {
      const scroller = document.querySelector(".viewer-scroll");
      const el = document.querySelector('[data-page-index="2"]');
      return {
        scrollTop: scroller?.scrollTop,
        page3Top: scroller && el ? el.getBoundingClientRect().top - scroller.getBoundingClientRect().top : null,
      };
    });
    console.log("LOCAL RESTORED:", JSON.stringify(localRestored));
    await page.screenshot({ path: path.join(OUT, "05-local-restored.png") });
    await context.close();
  }

  // ------------------------------------------------------------------ //
  // 3) Online PDF URL input (same-origin sample URL)
  // ------------------------------------------------------------------ //
  {
    const context = await browser.newContext({ viewport: { width: 1440, height: 900 } });
    const page = await context.newPage();
    attachLogs(page, logs);
    await page.goto(BASE, { waitUntil: "networkidle" });
    await page.fill(".url-input", `${BASE}sample.pdf`);
    await page.getByRole("button", { name: "打开链接" }).click();
    await waitReader(page);
    console.log("URL STATUS:", await page.locator(".index-status").innerText());
    await page.getByRole("button", { name: "首页" }).click();
    await page.waitForSelector(".history-item", { timeout: 10000 });
    console.log("URL HISTORY:", await page.locator(".history-name").first().innerText(), "|", await page.locator(".history-meta").first().innerText());
    await context.close();
  }

  console.log("CONSOLE:", logs.filter((l) => !l.includes("[vite]") && !l.includes("React DevTools")).join("\n") || "(none)");
  await browser.close();
})().catch((e) => {
  console.error("E2E FAILED:", e);
  process.exit(1);
});
