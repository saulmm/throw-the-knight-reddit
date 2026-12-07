/* global window -- these callbacks run inside the browser page. */
/**
 * Ember captures the zone shots lack, at 390 x 664 in full Chromium: Ember under the sky bands (40, 70, 100 m up, on
 * 2026-11-22, where Ember holds slot 5) and the salamander ride (?demo=lava&creature=salamander).
 * Needs a dev server: npm run dev:local -- --port 5197. Run: npx tsx scripts/ember-shots.ts [height|ride]
 */
import { chromium, type Page } from 'playwright';
const BASE = 'http://localhost:5197/game.html';
const OUT = process.env.OUT ?? 'docs/shots/ember';
const DAY = '2026-11-22';
const call = (page: Page, fn: string, ...args: unknown[]): Promise<unknown> =>
  page.evaluate(([f, a]) => ((window as unknown as { __moe: Record<string, (...x: unknown[]) => unknown> }).__moe[f as string] ?? (() => null))(...(a as unknown[])), [fn, args] as const);
async function wait(page: Page, cond: string, timeout = 60000): Promise<boolean> {
  try { await page.waitForFunction(cond, undefined, { timeout, polling: 20 }); return true; } catch { return false; }
}
async function steps(page: Page, n: number): Promise<void> { await call(page, 'step', n); await wait(page, 'window.__moe.stepsLeft() === 0'); }
const b = await chromium.launch({ channel: 'chromium', headless: true, args: ['--enable-gpu', '--ignore-gpu-blocklist', '--use-angle=metal'] });
const page = await b.newPage({ viewport: { width: 390, height: 664 }, deviceScaleFactor: 2 });
const errors: string[] = [];
page.on('pageerror', (e) => errors.push(String(e)));
const mode = process.argv[2] ?? 'height';
if (mode === 'height') {
  await page.goto(`${BASE}?nostart&day=${DAY}`);
  await wait(page, "window.__moe !== undefined && window.__moe?.phase() === 'angle'");
  for (const alt of [40, 70, 100]) {
    await call(page, 'peek', 765, alt);
    await page.waitForTimeout(2500);
    await page.screenshot({ path: `${OUT}/ember-height-${alt}.png` });
  }
} else {
  await page.goto(`${BASE}?nostart&demo=lava&creature=salamander`);
  await wait(page, "window.__moe !== undefined && window.__moe?.phase() === 'flight'");
  await call(page, 'pauseBefore', 'creatureRide', 1);
  const ok = await wait(page, 'window.__moe.paused()', 40000);
  console.log('ride paused', ok);
  await steps(page, 30);
  await page.screenshot({ path: `${OUT}/ember-ride.png` });
  await steps(page, 60);
  await page.screenshot({ path: `${OUT}/ember-ride-2.png` });
}
console.log('errors', errors.length ? errors.join(' | ') : 'none');
await b.close();
