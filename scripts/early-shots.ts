/* global window -- these callbacks run inside the browser page. */
/**
 * Captures the early creatures' leap (EARLY, sim creatures.ts; client creatures.ts): for each band A biome, a passive
 * throw (from scripts/early-find.ts) that meets its creature in a leap, three frames: the crouch, the spring, the catch.
 * Full Chromium at 390 x 664, DPR 3. Needs a dev server: npx vite --config vite.local.config.ts --port 5200.
 * Run: npx tsx scripts/early-shots.ts   (EARLY_URL overrides the address). Writes docs/shots/early/<biome>-<n>.png.
 */
import { mkdirSync } from 'node:fs';
import { chromium, type Page } from 'playwright';

const BASE = process.env.EARLY_URL ?? 'http://localhost:5200/game.html';
const OUT = 'docs/shots/early';
/** biome, creature, day, flier, power, angle, the touch's event. */
const SHOTS: [string, string, string, string, number, number, string][] = [
  ['fields', 'cow', '2026-11-30', 'knight', 860, 440, 'creatureRide'],
  ['village', 'rooster', '2026-12-03', 'knight', 860, 320, 'creatureRide'],
  ['wood', 'bear', '2026-11-29', 'knight', 860, 310, 'creatureRide'],
  ['dunes', 'worm', '2026-12-03', 'knight', 860, 260, 'creatureRide'],
  ['temple', 'monkey', '2026-11-30', 'knight', 860, 450, 'creatureRide'],
];
type Moe = Record<string, (...a: unknown[]) => unknown>;
const call = (page: Page, fn: string, ...args: unknown[]): Promise<unknown> =>
  page.evaluate(([f, a]) => ((window as unknown as { __moe: Moe }).__moe[f as string] ?? (() => null))(...(a as unknown[])), [fn, args] as const);
const moe = '(window as any).__moe'.replace('(window as any)', 'window');

async function main(): Promise<void> {
  mkdirSync(OUT, { recursive: true });
  const only = process.argv.slice(2);
  const browser = await chromium.launch({ channel: 'chromium', headless: true, args: ['--enable-gpu', '--ignore-gpu-blocklist', '--use-angle=metal'] });
  for (const [biome, kind, day, flier, power, angle, touch] of SHOTS) {
    if (only.length > 0 && !only.includes(biome)) continue;
    const page = await browser.newPage({ viewport: { width: 390, height: 664 }, deviceScaleFactor: 3 });
    const errors: string[] = [];
    page.on('pageerror', (e) => errors.push(String(e)));
    await page.addInitScript(() => {
      try {
        localStorage.setItem('moe:tutorial', 'done');
      } catch {
        // No storage.
      }
    });
    await page.goto(`${BASE}?day=${day}&flier=${flier}`);
    await page.waitForFunction(`${moe} !== undefined`, undefined, { timeout: 90000 });
    await page.waitForTimeout(3000);
    await page.click('.st-throw', { force: true });
    await page.waitForTimeout(1200);
    await call(page, 'setInput', { power, angle });
    await page.waitForFunction(`${moe}.phase() === 'angle'`, undefined, { timeout: 30000 });
    await call(page, 'tap');
    await page.waitForFunction(`${moe}.phase() === 'power'`, undefined, { timeout: 10000 });
    await page.waitForTimeout(300);
    await call(page, 'tap');
    await page.waitForFunction(`${moe}.phase() === 'flight'`, undefined, { timeout: 10000 });
    // 1: the crouch (about 0.35 s before the touch); 2: the spring (about 0.08 s before); 3: the catch (just after).
    const frames: [number, number][] = [[42, 0], [10, 0], [1, 6]];
    for (const [n, [before, after]] of frames.entries()) {
      await call(page, 'pauseBefore', touch, before);
      await page.waitForFunction(`${moe}.paused()`, undefined, { timeout: 60000 });
      if (after > 0) {
        await call(page, 'step', after);
        await page.waitForFunction(`${moe}.stepsLeft() === 0`, undefined, { timeout: 10000 });
      }
      await page.waitForTimeout(250);
      await page.screenshot({ path: `${OUT}/${biome}-${n + 1}.png` });
      if (n < frames.length - 1) await call(page, 'resume');
    }
    console.log(biome, kind, errors.length > 0 ? errors.slice(0, 3).join(' | ') : 'ok');
    await page.close();
  }
  await browser.close();
}
void main();
