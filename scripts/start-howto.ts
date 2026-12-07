/**
 * Captures the how-to-play strip eight times over four seconds, to judge the
 * loops frame by frame. Writes docs/shots/start/howto-seq-<n>.png.
 *
 * Needs a dev server: npm run dev:local -- --port 5184
 * Run: npx tsx scripts/start-howto.ts
 */
import { chromium } from 'playwright';

const URL = process.env.START_URL ?? 'http://localhost:5184/game.html';

async function main(): Promise<void> {
  const browser = await chromium.launch({ channel: 'chromium', headless: true, args: ['--enable-gpu', '--ignore-gpu-blocklist', '--use-angle=metal'] });
  const page = await browser.newPage({ viewport: { width: 430, height: 932 }, deviceScaleFactor: 2 });
  await page.goto(URL);
  await page.waitForSelector('.st-root', { timeout: 15000 });
  await page.waitForTimeout(800);
  await page.click('.st-how-btn');
  await page.waitForTimeout(400);
  const strip = page.locator('.st-how-strip');
  for (let i = 0; i < 8; i++) {
    await strip.screenshot({ path: `docs/shots/start/howto-seq-${i}.png` });
    await page.waitForTimeout(500);
  }
  await browser.close();
}

void main();
