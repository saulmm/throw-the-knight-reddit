/* global window -- these callbacks run inside the browser page. */
/**
 * Before/after captures for texture memory work (perf10): the aim screen and three zones of a day (the middle of the
 * slot at the closest zoom and at a flight zoom, 30 m up), at 390 x 664 and 3x density in full Chromium on the GPU,
 * from a dev server (window.__moe.peek is a DEV hook), with the tutorial marked done.
 * Run: npx tsx scripts/tex-shots.ts <url of game.html> <out folder> [day] [zone slot | lava ...]
 * `lava` holds the view on the day's first lava pool (the streamed lava sheet).
 */
import { mkdirSync } from 'node:fs';
import { chromium } from 'playwright';
import { FIELD_LENGTH, generateField } from '../src/shared/sim/field';
import { dayZones } from '../src/shared/sim/zones';

const [URL = 'http://localhost:5393/game.html', OUT = 'tex-shots', DAY = '2026-12-10', ...SLOTS] = process.argv.slice(2);

async function main(): Promise<void> {
  mkdirSync(OUT, { recursive: true });
  const browser = await chromium.launch({ channel: 'chromium', headless: true, args: ['--enable-gpu', '--ignore-gpu-blocklist', '--use-angle=metal'] });
  const page = await browser.newPage({ viewport: { width: 390, height: 664 }, deviceScaleFactor: 3, isMobile: true, hasTouch: true });
  const errors: string[] = [];
  await page.addInitScript(() => localStorage.setItem('moe:tutorial', 'done'));
  page.on('pageerror', (e) => errors.push(String(e.stack ?? e)));
  await page.goto(`${URL}?nostart&day=${DAY}`);
  await page.waitForFunction("window.__moe !== undefined && window.__moe?.phase() === 'angle'", undefined, { timeout: 90000 });
  await page.waitForTimeout(3000);
  await page.screenshot({ path: `${OUT}/aim.png` });
  const zones = dayZones(DAY, FIELD_LENGTH);
  const pool = (generateField(DAY).lavas ?? [])[0];
  if (SLOTS.includes('lava') && pool !== undefined) {
    await page.evaluate((m) => (window as unknown as { __moe: { peek(m: number): void } }).__moe.peek(m), (pool.x0 + pool.x1) / 2);
    await page.waitForTimeout(3000);
    await page.screenshot({ path: `${OUT}/lava.png` });
  }
  const nums = SLOTS.filter((s) => s !== 'lava').map(Number);
  const slots = SLOTS.length > 0 ? nums : [1, 3, 5];
  for (const s of slots) {
    const z = zones[s];
    if (z === undefined) continue;
    const mid = (z.startM + z.endM) / 2;
    for (const [name, alt] of [
      ['near', undefined],
      ['flight', 30],
    ] as const) {
      await page.evaluate(([m, a]) => (window as unknown as { __moe: { peek(m: number, alt?: number): void } }).__moe.peek(m as number, a as number | undefined), [mid, alt] as const);
      await page.waitForTimeout(3000);
      await page.screenshot({ path: `${OUT}/${s}-${z.id}-${name}.png` });
    }
  }
  console.log(`${DAY}: ${zones.map((z) => z.id).join(' ')}; errors: ${errors.length === 0 ? 'none' : errors.join(' | ')}`);
  await browser.close();
}

void main();
