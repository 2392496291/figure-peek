/**
 * Capture README screenshots from the running local dev server.
 *   npm run dev   (in one terminal)
 *   node scripts/capture-screenshots.cjs
 */
const path = require("path");
const fs = require("fs");
const { chromium } = require("playwright");

const BASE = process.env.FP_BASE || "http://127.0.0.1:5178/";
const OUT = path.resolve(__dirname, "..", "example_img");

async function waitReader(page) {
  await page.waitForSelector(".topbar", { timeout: 30000 });
  await page.waitForSelector("[data-ref-label]", { timeout: 30000 });
  await page.waitForFunction(
    () => document.querySelector(".index-status")?.textContent?.includes("已找到"),
    null,
    { timeout: 30000 },
  );
  await page.waitForTimeout(900);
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
  await page.waitForTimeout(1100);
}

(async () => {
  fs.mkdirSync(OUT, { recursive: true });
  const browser = await chromium.launch();
  const context = await browser.newContext({
    viewport: { width: 1440, height: 900 },
    deviceScaleFactor: 2,
  });
  const page = await context.newPage();
  await page.goto(BASE, { waitUntil: "networkidle" });

  await page.getByRole("button", { name: /示例 PDF/ }).click();
  await waitReader(page);
  await page.screenshot({ path: path.join(OUT, "reader.png") });

  await clickRef(page, "figure:1", 1);
  await page.screenshot({ path: path.join(OUT, "figure.png") });

  const card = page.locator('[data-testid="pin-card"]').first();
  await card.getByRole("button", { name: "放大图片" }).click();
  await page.waitForTimeout(200);
  await card.getByRole("button", { name: "放大图片" }).click();
  await page.waitForTimeout(400);
  const hThumb = await card.locator(".pin-hscroll-thumb").boundingBox();
  if (hThumb) {
    await page.mouse.move(hThumb.x + hThumb.width / 2, hThumb.y + hThumb.height / 2);
    await page.mouse.down();
    await page.mouse.move(hThumb.x + hThumb.width / 2 + 60, hThumb.y + hThumb.height / 2, { steps: 6 });
    await page.mouse.up();
    await page.waitForTimeout(300);
  }
  await page.screenshot({ path: path.join(OUT, "zoom-pan.png") });
  await card.getByRole("button", { name: "缩小图片" }).click();
  await page.waitForTimeout(150);
  await card.getByRole("button", { name: "缩小图片" }).click();
  await page.waitForTimeout(300);

  await clickRef(page, "table:1", 2);
  await clickRef(page, "figure:2", 3);
  await clickRef(page, "equation:3", 4);
  await page.screenshot({ path: path.join(OUT, "pins.png") });

  await page.getByRole("button", { name: "首页" }).click();
  await page.waitForSelector(".history-item", { timeout: 10000 });
  await page.setViewportSize({ width: 1440, height: 1000 });
  await page.waitForTimeout(500);
  await page.screenshot({ path: path.join(OUT, "landing.png") });

  await browser.close();
  console.log("saved screenshots to", OUT);
})().catch((e) => {
  console.error(e);
  process.exit(1);
});
