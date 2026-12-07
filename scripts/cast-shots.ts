/* global window -- these callbacks run inside the browser page. */
/**
 * Captures the daily cast at 390 x 844 in full Chromium: the flier row at
 * the aim on three days (?cast&day=), and each roster flier in the cup and
 * in flight (?flier=). Needs a dev server: npm run dev:local -- --port 5196.
 * Run: npx tsx scripts/cast-shots.ts   (CAST_URL overrides the address)
 * Writes docs/shots/cast/picker-<day>.png, <flier>-cup.png, <flier>-flight.png.
 */
import { mkdirSync } from 'node:fs';
import { chromium, type Page } from 'playwright';
import { ROSTER } from '../src/shared/sim/fliers';

const BASE = process.env.CAST_URL ?? 'http://localhost:5196/game.html';
const OUT = 'docs/shots/cast';
const DAYS = ['2026-11-16', '2026-11-17', '2026-11-19'];

async function wait(page: Page, cond: string, timeout = 60000): Promise<boolean> {
  try {
    await page.waitForFunction(cond, undefined, { timeout, polling: 20 });
    return true;
  } catch {
    return false;
  }
}

const call = (page: Page, fn: string, ...args: unknown[]): Promise<unknown> =>
  page.evaluate(([f, a]) => ((window as unknown as { __moe: Record<string, (...x: unknown[]) => unknown> }).__moe[f as string] ?? (() => null))(...(a as unknown[])), [fn, args] as const);

async function main(): Promise<void> {
  mkdirSync(OUT, { recursive: true });
  const only = process.argv.slice(2);
  const browser = await chromium.launch({ channel: 'chromium', headless: true, args: ['--enable-gpu', '--ignore-gpu-blocklist', '--use-angle=metal'] });
  const errors: string[] = [];
  const open = async (q: string): Promise<Page> => {
    const page = await browser.newPage({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2 });
    page.on('pageerror', (e) => errors.push(`${q}: ${String(e)}`));
    // A returning player (throws seen): the flier row shows at the aim; on the very first throw it stays away (start.css st-first-throw).
    await page.addInitScript(() => window.localStorage.setItem('moe:throws', '12'));
    await page.goto(`${BASE}?nostart&${q}`);
    await wait(page, "window.__moe !== undefined && window.__moe?.phase() === 'angle'");
    await page.waitForTimeout(900);
    return page;
  };
  if (only.length === 0 || only.includes('picker'))
    for (const day of DAYS) {
      const page = await open(`cast&day=${day}`);
      await page.screenshot({ path: `${OUT}/picker-${day}.png` });
      await page.close();
    }
  for (const id of ROSTER) {
    if (only.length > 0 && !only.includes(id)) continue;
    const page = await open(`flier=${id}&day=2026-11-18`);
    await page.screenshot({ path: `${OUT}/${id}-cup.png` });
    // A good launch, then a frame in the first climb and one on the way down.
    await call(page, 'setInput', { power: 960, angle: 420 });
    await call(page, 'tap');
    await page.waitForTimeout(400);
    await call(page, 'tap');
    await wait(page, "window.__moe?.phase() === 'flight'");
    await call(page, 'pauseBefore', 'groundHit', 50);
    await wait(page, 'window.__moe.paused()', 20000);
    await page.screenshot({ path: `${OUT}/${id}-flight.png` });
    await page.close();
  }
  await browser.close();
  console.log(errors.length === 0 ? 'no page errors' : errors.join('\n'));
}

void main();
