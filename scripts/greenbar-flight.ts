/* global window -- these callbacks run inside the browser page. */
/**
 * Captures a real flight at height (?demo=cloud, or GB_DEMO) as a strip of frames, and logs the knight's altitude at
 * each, so the bottom edge can be checked while the ground leaves the view and comes back. Full Chromium on the GPU.
 * Needs a dev server: npm run dev:local -- --port 5221.
 * Run: npx tsx scripts/greenbar-flight.ts <tag> [w h]
 * Writes docs/shots/greenbar/<tag>-flight-<demo>-<w>x<h>-<i>.png.
 */
import { mkdirSync } from 'node:fs';
import { chromium } from 'playwright';

const BASE = process.env.GB_URL ?? 'http://localhost:5221/game.html';
const OUT = 'docs/shots/greenbar';
type Moe = { pause(): void; step(n: number): void; stepsLeft(): number; phase(): string; tick(): number };

async function main(): Promise<void> {
  const tag = process.argv[2] ?? 'shot';
  const w = Number(process.argv[3] ?? 390);
  const h = Number(process.argv[4] ?? 664);
  const demo = process.env.GB_DEMO ?? 'cloud';
  const every = Number(process.env.GB_EVERY ?? 40);
  const count = Number(process.env.GB_COUNT ?? 14);
  mkdirSync(OUT, { recursive: true });
  const browser = await chromium.launch({ channel: 'chromium', headless: true, args: ['--enable-gpu', '--ignore-gpu-blocklist', '--use-angle=metal'] });
  const page = await browser.newPage({ viewport: { width: w, height: h }, deviceScaleFactor: 2 });
  await page.goto(`${BASE}?nostart&demo=${demo}`);
  await page.waitForFunction(`window.__moe !== undefined && window.__moe?.phase() === 'flight'`, undefined, { timeout: 60000, polling: 20 });
  await page.evaluate(() => (window as unknown as { __moe: Moe }).__moe.pause());
  const skip = Number(process.env.GB_SKIP ?? 0);
  if (skip > 0) {
    await page.evaluate((n) => (window as unknown as { __moe: Moe }).__moe.step(n), skip);
    await page.waitForFunction('window.__moe.stepsLeft() === 0', undefined, { timeout: 30000, polling: 20 });
  }
  for (let i = 0; i < count; i++) {
    await page.evaluate((n) => (window as unknown as { __moe: Moe }).__moe.step(n), every);
    await page.waitForFunction('window.__moe.stepsLeft() === 0', undefined, { timeout: 30000, polling: 20 });
    await page.waitForTimeout(150);
    const info = await page.evaluate(() => {
      const d = (window as unknown as { greybox?: { height(): number } }).greybox;
      return { tick: (window as unknown as { __moe: Moe }).__moe.tick(), y: Math.round(d?.height?.() ?? -1) };
    });
    await page.screenshot({ path: `${OUT}/${tag}-flight-${demo}-${w}x${h}-${String(i).padStart(2, '0')}.png` });
    console.log(i, JSON.stringify(info));
  }
  await browser.close();
}

void main();
