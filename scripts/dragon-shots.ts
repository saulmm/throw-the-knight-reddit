/* global window -- these callbacks run inside the browser page. */
/**
 * Captures the dragon ride (src/client/scene/dragonRide.ts) in full Chromium
 * on the GPU, at 390 x 664 and 1440 x 900: the dragon cruising ahead, the
 * boarding, mid-ride, the fire dash, and the toss. The dev hook ?dragon puts
 * the day's dragon on the throw's path. Needs a dev server:
 * npm run dev:local -- --port 5209.
 * Run: npx tsx scripts/dragon-shots.ts   (DRAGON_URL overrides the address, DRAGON_DAY the day, DRAGON_OUT the folder)
 * Writes docs/shots/dragon/<size>-<moment>.png.
 */
import { mkdirSync } from 'node:fs';
import { chromium, type Page } from 'playwright';

const BASE = process.env.DRAGON_URL ?? 'http://localhost:5209/game.html';
// DRAGON_OUT: another folder; DRAGON_DAY: a day (2026-11-27: Red Dragon Day, the fire ride).
const OUT = process.env.DRAGON_OUT ?? 'docs/shots/dragon';
const DAY = process.env.DRAGON_DAY;
type Moe = {
  pauseBefore(t: string, n: number): void;
  paused(): boolean;
  resume(): void;
  step(n: number): void;
  stepsLeft(): number;
  phase(): string;
  tap(): void;
  setInput(i: { power?: number; angle?: number }): void;
  forecast(): string[];
};
const M = 'window.__moe';
const moe = (page: Page, fn: (m: Moe) => unknown): Promise<unknown> => page.evaluate(`(${fn.toString()})(window.__moe)`);

async function wait(page: Page, cond: string, timeout = 60000): Promise<boolean> {
  try {
    await page.waitForFunction(cond, undefined, { timeout, polling: 20 });
    return true;
  } catch {
    return false;
  }
}

async function steps(page: Page, n: number): Promise<void> {
  await page.evaluate((k) => (window as unknown as { __moe: Moe }).__moe.step(k), n);
  await wait(page, `${M}.stepsLeft() === 0`);
}

async function pauseBefore(page: Page, type: string, ticks: number): Promise<boolean> {
  await page.evaluate(([t, n]) => (window as unknown as { __moe: Moe }).__moe.pauseBefore(t as string, n as number), [type, ticks]);
  await page.evaluate(() => (window as unknown as { __moe: Moe }).__moe.resume());
  return wait(page, `${M}.paused()`, 30000);
}

async function main(): Promise<void> {
  mkdirSync(OUT, { recursive: true });
  const browser = await chromium.launch({ channel: 'chromium', headless: true, args: ['--enable-gpu', '--ignore-gpu-blocklist', '--use-angle=metal'] });
  for (const size of [
    { name: 'phone', w: 390, h: 664, dpr: 2 },
    { name: 'desktop', w: 1440, h: 900, dpr: 1 },
  ]) {
    const page = await browser.newPage({ viewport: { width: size.w, height: size.h }, deviceScaleFactor: size.dpr });
    const errors: string[] = [];
    page.on('pageerror', (e) => errors.push(String(e)));
    page.on('console', (m) => {
      if (m.type() === 'error') errors.push(m.text());
    });
    // Not a first-ever throw: the HUD markers (and so the dragon's) are off on the very first one.
    await page.addInitScript(() => window.localStorage.setItem('moe:throws', '6'));
    await page.goto(`${BASE}?nostart&dragon${DAY === undefined ? '' : `&day=${DAY}`}`);
    await wait(page, `${M} !== undefined && ${M}.phase() === 'angle'`);
    await page.waitForTimeout(600);
    await page.evaluate(() => (window as unknown as { __moe: Moe }).__moe.setInput({ power: 1000, angle: 380 }));
    await page.evaluate(() => (window as unknown as { __moe: Moe }).__moe.tap());
    await wait(page, `${M}.phase() === 'power'`);
    await page.waitForTimeout(300);
    await page.evaluate(() => (window as unknown as { __moe: Moe }).__moe.tap());
    await wait(page, `${M}.phase() === 'flight'`);
    const shot = (n: string): Promise<Buffer> => page.screenshot({ path: `${OUT}/${size.name}-${n}.png` });
    if (!(await pauseBefore(page, 'dragonBoard', 110))) throw new Error(`${size.name}: no dragon ahead (forecast ${String(await moe(page, (m) => m.forecast().join(',')))})`);
    await shot('ahead');
    await pauseBefore(page, 'dragonBoard', 60);
    await shot('marker');
    await pauseBefore(page, 'dragonBoard', 8);
    await shot('swoop');
    await steps(page, 8);
    await shot('board');
    await steps(page, 50);
    await shot('ride');
    // BOOST on its back: the fire dash.
    await page.evaluate(() => (window as unknown as { __moe: Moe }).__moe.tap());
    await steps(page, 14);
    await shot('dash');
    await pauseBefore(page, 'dragonToss', 14);
    await shot('toss-wind');
    await pauseBefore(page, 'dragonToss', 0);
    await steps(page, 7);
    await shot('toss');
    await steps(page, 30);
    await shot('after');
    console.log(`${size.name}: errors ${errors.length === 0 ? 'none' : errors.join(' | ')}`);
    await page.close();
  }
  await browser.close();
}

void main();
