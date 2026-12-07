/* global window -- these callbacks run inside the browser page. */
/**
 * Captures the robins of the 100 m posts held in view at the aim (window.__moe.peek), with ?flags=sample so other
 * players' name signs stand near some posts, and zone gates replace others (scene/perch.ts, flags.ts).
 * Needs a dev server: npm run dev:local -- --port 5205.
 * Run: npx tsx scripts/perch-sign-shots.ts <outdir> [metre ...]   (PERCH_URL overrides the address, PERCH_DAY the day)
 */
import { mkdirSync } from 'node:fs';
import { chromium } from 'playwright';

const BASE = process.env.PERCH_URL ?? 'http://localhost:5205/game.html';
const OUT = process.argv[2] ?? 'docs/shots/perch-signs';
const DAY = process.env.PERCH_DAY ?? '2026-11-23';
const METRES = process.argv.slice(3).map(Number);

async function main(): Promise<void> {
  mkdirSync(OUT, { recursive: true });
  const browser = await chromium.launch({ channel: 'chromium', args: ['--enable-gpu', '--ignore-gpu-blocklist'] });
  const ctx = await browser.newContext({ viewport: { width: 390, height: 664 }, deviceScaleFactor: 2 });
  await ctx.addInitScript(() => {
    if (localStorage.getItem('moe:throws') === null) localStorage.setItem('moe:throws', '9');
  });
  const page = await ctx.newPage();
  await page.goto(`${BASE}?nostart&day=${DAY}&flags=sample`);
  await page.waitForFunction("window.__moe?.phase() === 'angle'", undefined, { timeout: 60000 });
  await page.waitForTimeout(1500);
  for (const m of METRES.length > 0 ? METRES : [200, 300, 400, 500, 600, 700, 800, 900]) {
    await page.evaluate((x) => (window as unknown as { __moe: { peek(m: number): void } }).__moe.peek(x), m);
    await page.waitForTimeout(900);
    await page.screenshot({ path: `${OUT}/peek-${m}.png` });
  }
  await browser.close();
}

void main();
