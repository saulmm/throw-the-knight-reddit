/* global window -- these callbacks run inside the browser page. */
/**
 * Captures the opening's moved set pieces (src/shared/sim/vary.ts) on throws 2 to 5 of a day, in full Chromium on the
 * GPU: after k short throws the view is held (window.__moe.peek) on each zone element's slot.
 * Needs a dev server: npm run dev:local -- --port 5199.
 * Run: npx tsx scripts/vary-shots.ts <outDir> [day ...]   (VARY_URL overrides the address)
 * Writes <outDir>/<day>-t<k+1>-<x>m-<kind>.png at 390x664.
 */
import { mkdirSync } from 'node:fs';
import { chromium, type Page } from 'playwright';
import { generateField } from '../src/shared/sim/field';
import { throwField } from '../src/shared/sim/vary';
import { VARY } from '../src/shared/sim/tuning';

const BASE = process.env.VARY_URL ?? 'http://localhost:5199/game.html';
const OUT = process.argv[2] ?? 'docs/shots/vary';
const DAYS = process.argv.slice(3).length > 0 ? process.argv.slice(3) : ['2026-11-28', '2026-12-05', '2026-12-13'];
type W = Window & { __moe: { phase(): string; tap(): void; again(): void; setInput(i: object): void; peek(m: number | null): void } };
const ELEMENTS = new Set(['windmill', 'bellTower', 'ballista']);

async function wait(page: Page, cond: string, timeout = 60000): Promise<boolean> {
  try {
    await page.waitForFunction(cond, undefined, { timeout, polling: 50 });
    return true;
  } catch {
    return false;
  }
}

async function shortThrow(page: Page): Promise<void> {
  await page.evaluate(() => (window as unknown as W).__moe.setInput({ angle: 300, power: 40 }));
  await page.evaluate(() => (window as unknown as W).__moe.tap());
  await wait(page, "window.__moe?.phase() === 'power'");
  await page.waitForTimeout(200);
  await page.evaluate(() => (window as unknown as W).__moe.tap());
  await wait(page, "window.__moe?.phase() === 'landed'", 90000);
  await page.waitForTimeout(800);
  await page.evaluate(() => (window as unknown as W).__moe.again());
  await wait(page, "window.__moe?.phase() === 'angle'");
  await page.waitForTimeout(600);
}

mkdirSync(OUT, { recursive: true });
const browser = await chromium.launch({ channel: 'chromium', headless: true, args: ['--enable-gpu', '--ignore-gpu-blocklist', '--use-angle=metal'] });
for (const day of DAYS) {
  const base = generateField(day);
  const ctx = await browser.newContext({ viewport: { width: 390, height: 664 }, deviceScaleFactor: 3, hasTouch: true });
  await ctx.addInitScript(() => {
    try {
      localStorage.clear();
      localStorage.setItem('moe:throws', '9');
    } catch {
      /* none */
    }
  });
  const page = await ctx.newPage();
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.stack ?? String(e)));
  // A Vite full reload (a source file changed under the dev server) restarts the game at throw 1: the hook is gone
  // until the scene is up again, and the later captures are not of throws 2 to 5.
  let loads = 0;
  page.on('load', () => loads++);
  await page.goto(`${BASE}?nostart&day=${day}`);
  if (!(await wait(page, 'window.__moe !== undefined', 30000))) throw new Error('game did not start');
  await page.waitForTimeout(800);
  for (let k = 0; k < 5; k++) {
    if (k > 0) await shortThrow(page);
    const f = throwField(base, k);
    const slots = f.objects.filter((o) => o.owner === null && o.x < VARY.until && ELEMENTS.has(o.kind));
    for (const o of slots) {
      await page.evaluate((m) => (window as unknown as W).__moe.peek(m), o.x);
      await page.waitForTimeout(700);
      await page.screenshot({ path: `${OUT}/${day}-t${k + 1}-${Math.round(o.x)}m-${o.kind}.png` });
    }
    await page.evaluate(() => (window as unknown as W).__moe.peek(null));
    console.log(`${day} throw ${k + 1}: ${slots.map((o) => `${o.kind}@${Math.round(o.x)}`).join(' ')}`);
  }
  if (loads > 1) console.log(`${day}: the page reloaded ${loads - 1} time(s) during the run; capture it again`);
  if (errors.length > 0) console.log(`${day} errors: ${errors.join(' | ')}`);
  await ctx.close();
}
await browser.close();
