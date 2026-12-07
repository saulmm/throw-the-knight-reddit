/* global window -- these callbacks run inside the browser page. */
/**
 * Captures the screens with the most text at 390 x 664, DPR 3, in full Chromium on the GPU, to check the patch
 * font's glyphs (scripts/digit-font.py): the feed splash, the leaderboard sheet before and after a throw, and the
 * end card of one throw.
 * Needs a dev server: npx vite --config vite.local.config.ts --port 5191.
 * Run: npx tsx scripts/glyph-shots.ts   (GLYPH_URL overrides the address, GLYPH_OUT the folder)
 */
import { mkdirSync } from 'node:fs';
import { chromium } from 'playwright';

const BASE = process.env.GLYPH_URL ?? 'http://localhost:5191';
const OUT = process.env.GLYPH_OUT ?? 'docs/shots/glyphs';
type Moe = { phase(): string; tap(): void; setInput(i: { power?: number; angle?: number }): void };

async function main(): Promise<void> {
  mkdirSync(OUT, { recursive: true });
  const browser = await chromium.launch({ channel: 'chromium', headless: true, args: ['--enable-gpu', '--ignore-gpu-blocklist', '--use-angle=metal'] });
  const page = await browser.newPage({ viewport: { width: 390, height: 664 }, deviceScaleFactor: 3 });
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(String(e)));
  await page.goto(`${BASE}/splash.html`);
  await page.waitForTimeout(3000);
  await page.screenshot({ path: `${OUT}/splash.png` });
  await page.goto(`${BASE}/game.html`);
  await page.waitForFunction('window.__moe !== undefined', undefined, { timeout: 90000 });
  await page.waitForTimeout(4000);
  await page.click('.st-lb-btn', { force: true });
  await page.waitForTimeout(2500);
  await page.screenshot({ path: `${OUT}/board.png` });
  await page.click('.st-close', { force: true });
  await page.waitForTimeout(1000);
  await page.click('.st-throw', { force: true });
  await page.waitForTimeout(1500);
  await page.evaluate(() => (window as unknown as { __moe: Moe }).__moe.setInput({ power: 900, angle: 420 }));
  await page.waitForFunction("window.__moe?.phase() === 'angle'", undefined, { timeout: 30000 });
  await page.evaluate(() => (window as unknown as { __moe: Moe }).__moe.tap());
  await page.waitForFunction("window.__moe?.phase() === 'power'", undefined, { timeout: 10000 });
  await page.waitForTimeout(300);
  await page.evaluate(() => (window as unknown as { __moe: Moe }).__moe.tap());
  await page.waitForFunction("window.__moe?.phase() === 'landed' || window.__moe?.phase() === 'result'", undefined, { timeout: 180000 });
  await page.waitForTimeout(4000);
  await page.screenshot({ path: `${OUT}/endcard.png` });
  await page.goto(`${BASE}/game.html`);
  await page.waitForFunction('window.__moe !== undefined', undefined, { timeout: 90000 });
  await page.waitForTimeout(4000);
  await page.click('.st-lb-btn', { force: true });
  await page.waitForTimeout(2500);
  await page.screenshot({ path: `${OUT}/board-after.png` });
  console.log(errors.length === 0 ? 'errors: none' : errors.join('\n'));
  await browser.close();
}

void main();
