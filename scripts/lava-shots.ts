/* global window -- these callbacks run inside the browser page. */
/**
 * Captures the lava lakes (src/client/scene/lava.ts) in full Chromium from the
 * demo ?demo=lava: the pool idle, its HUD edge marker, the knight hitting it (the
 * splash), and the singed launch, at 390 x 664 and 1440 x 900.
 * Needs a dev server: npm run dev:local -- --port 5207.
 * Run: npx tsx scripts/lava-shots.ts   (LAVA_URL overrides the address)
 * Writes docs/shots/lava/<size>-<moment>.png.
 */
import { mkdirSync } from 'node:fs';
import { chromium, type Page } from 'playwright';
import { generateField } from '../src/shared/sim/index';

const BASE = process.env.LAVA_URL ?? 'http://localhost:5207/game.html';
const OUT = 'docs/shots/lava';
const SIZES = [
  { name: 'phone', width: 390, height: 664, dpr: 2 },
  { name: 'desktop', width: 1440, height: 900, dpr: 1 },
];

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

async function steps(page: Page, n: number): Promise<void> {
  await call(page, 'step', n);
  await wait(page, 'window.__moe.stepsLeft() === 0');
}

async function main(): Promise<void> {
  mkdirSync(OUT, { recursive: true });
  const browser = await chromium.launch({ channel: 'chromium', headless: true, args: ['--enable-gpu', '--ignore-gpu-blocklist', '--use-angle=metal'] });
  for (const size of SIZES) {
    const page = await browser.newPage({ viewport: { width: size.width, height: size.height }, deviceScaleFactor: size.dpr });
    const errors: string[] = [];
    page.on('pageerror', (e) => errors.push(String(e)));
    page.on('console', (m) => {
      if (m.type() === 'error') errors.push(m.text());
    });
    await page.goto(`${BASE}?nostart&demo=lava`);
    await wait(page, "window.__moe !== undefined && window.__moe?.phase() === 'flight'");
    // The pool idle: the view held on it (flight camera at 2 m up), then on with the throw.
    const pool = generateField('2026-11-21').lavas?.find((l) => l.x0 > 400);
    if (pool !== undefined) {
      await call(page, 'pause');
      await call(page, 'peek', (pool.x0 + pool.x1) / 2, 2);
      await steps(page, 20);
      await page.screenshot({ path: `${OUT}/${size.name}-idle.png` });
      await call(page, 'peek', null);
      await call(page, 'resume');
    }
    // The HUD edge marker: the pool is the next thing ahead and still off screen.
    await call(page, 'pauseBefore', 'lava', 150);
    await wait(page, 'window.__moe.paused()');
    await page.screenshot({ path: `${OUT}/${size.name}-marker.png` });
    await call(page, 'resume');
    await call(page, 'pauseBefore', 'lava', 50);
    await wait(page, 'window.__moe.paused()');
    await steps(page, 12);
    await page.screenshot({ path: `${OUT}/${size.name}-approach.png` });
    // Frames around the hit: the splash, then the singed launch with smoke.
    for (const [n, label] of [[8, 'hit'], [6, 'splash'], [10, 'launch'], [20, 'rise']] as const) {
      await steps(page, n);
      await page.screenshot({ path: `${OUT}/${size.name}-${label}.png` });
    }
    console.log(`${size.name}: errors: ${errors.length === 0 ? 'none' : errors.join(' | ')}`);
    await page.close();
  }
  await browser.close();
}

void main();
