/* global window, document -- these callbacks run inside the browser page. */
/**
 * Checks the leaderboard's Watch path end to end with the local fake: one
 * scored throw, a reload, the start screen, the leaderboard, Watch on the
 * player's row, the watch card, and Back to the start screen. Captures each
 * step to docs/shots/start/watch-*.png.
 *
 * Needs a dev server: npm run dev:local -- --port 5184
 * Run: npx tsx scripts/start-watch.ts
 */
import { mkdirSync } from 'node:fs';
import { chromium } from 'playwright';

const URL = process.env.START_URL ?? 'http://localhost:5184/game.html';
const OUT = 'docs/shots/start';
type Moe = { phase(): string; tap(): void; setInput(i: { power?: number; angle?: number }): void; distances(): number[] };
const phase = "(window.__moe ? window.__moe?.phase() : 'none')";

async function main(): Promise<void> {
  mkdirSync(OUT, { recursive: true });
  const browser = await chromium.launch({ channel: 'chromium', headless: true, args: ['--enable-gpu', '--ignore-gpu-blocklist', '--use-angle=metal'] });
  const ctx = await browser.newContext({ viewport: { width: 390, height: 700 }, deviceScaleFactor: 2, hasTouch: true });
  const page = await ctx.newPage();
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.goto(URL);
  await page.evaluate(() => localStorage.clear());
  await page.reload();
  await page.waitForSelector('.st-root', { timeout: 15000 });
  await page.waitForTimeout(800);
  await page.click('.st-throw', { force: true });
  await page.waitForTimeout(600);
  await page.evaluate(() => {
    const m = (window as unknown as { __moe: Moe }).__moe;
    m.setInput({ power: 1000, angle: 450 });
    m.tap();
  });
  await page.waitForTimeout(300);
  await page.evaluate(() => (window as unknown as { __moe: Moe }).__moe.tap());
  await page.waitForTimeout(300);
  await page.evaluate(() => (window as unknown as { __moe: Moe }).__moe.tap());
  await page.waitForFunction(`${phase} === 'landed' || ${phase} === 'result'`, undefined, { timeout: 90000 });
  const scored = await page.evaluate(() => (window as unknown as { __moe: Moe }).__moe.distances());
  await page.waitForTimeout(1500);
  await page.reload();
  await page.waitForSelector('.st-root', { timeout: 15000 });
  await page.waitForTimeout(1200);
  await page.screenshot({ path: `${OUT}/watch-1-start.png` });
  const reloaded = await page.evaluate(() => (window as unknown as { __moe: Moe }).__moe.distances());
  await page.click('.st-lb-btn');
  await page.waitForTimeout(700);
  await page.screenshot({ path: `${OUT}/watch-2-board.png` });
  const watchButtons = await page.locator('.st-watch').count();
  await page.click('.st-watch');
  await page.waitForTimeout(1200);
  await page.screenshot({ path: `${OUT}/watch-3-flight.png` });
  const during = await page.evaluate(phase);
  await page.waitForSelector('.uc-watch', { timeout: 90000 });
  await page.waitForTimeout(1500);
  await page.screenshot({ path: `${OUT}/watch-4-card.png` });
  const shown = await page.locator('.uc-watch .uc-num').count();
  await page.click('.uc-watch button.uc-main, .uc-watch .uc-actions > button');
  await page.waitForTimeout(1000);
  await page.screenshot({ path: `${OUT}/watch-5-back.png` });
  const back = { start: await page.locator('.st-root').count(), phase: await page.evaluate(phase), distances: await page.evaluate(() => (window as unknown as { __moe: Moe }).__moe.distances()) };
  console.log(JSON.stringify({ scored, reloaded, watchButtons, during, shown, back, errors }));
  await browser.close();
}

void main();
