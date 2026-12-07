/* global window -- these callbacks run inside the browser page. */
/**
 * Captures the endless loop's joins (src/shared/sim/zones.ts LOOP) at 390 x 844
 * in full Chromium: the view held (window.__moe.peek) on the Edge into the
 * Beyond bridge, the bridge into the loop's first zone, the plane seam inside
 * the second bridge, and a zone of the second loop. Needs a dev server:
 * npm run dev:local -- --port 5194. Run: npx tsx scripts/loop-shots.ts
 * Writes docs/shots/loop/<name>.png.
 */
import { mkdirSync } from 'node:fs';
import { chromium } from 'playwright';
import { LOOP } from '../src/shared/sim/zones';

const BASE = process.env.LOOP_URL ?? 'http://localhost:5194/game.html';
const OUT = 'docs/shots/loop';
const VIEWS: [string, number, number?][] = [
  ['edge-to-bridge', LOOP.start],
  ['bridge-to-loop', LOOP.start + LOOP.bridge],
  ['bridge-to-loop-high', LOOP.start + LOOP.bridge, 30],
  ['seam', LOOP.start + LOOP.period + 300],
  ['loop2-bridge-to-loop', LOOP.start + LOOP.period + LOOP.bridge],
  ['loop3-zone', LOOP.start + 2 * LOOP.period + 1400],
];

async function main(): Promise<void> {
  mkdirSync(OUT, { recursive: true });
  const browser = await chromium.launch({ channel: 'chromium', headless: true, args: ['--enable-gpu', '--ignore-gpu-blocklist', '--use-angle=metal'] });
  const page = await browser.newPage({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2 });
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(String(e)));
  await page.goto(`${BASE}?nostart&day=${process.env.LOOP_DAY ?? '2026-11-20'}`);
  await page.waitForFunction("window.__moe !== undefined && window.__moe?.phase() === 'angle'", undefined, { timeout: 60000 });
  for (const [name, m, alt] of VIEWS) {
    await page.evaluate(([mm, aa]) => (window as unknown as { __moe: { peek(m: number, alt?: number): void } }).__moe.peek(mm as number, aa as number | undefined), [m, alt] as const);
    // Let the tiles load and the camera settle.
    await page.waitForTimeout(2500);
    await page.screenshot({ path: `${OUT}/${name}.png` });
  }
  console.log(`loop shots: ${VIEWS.length}; errors: ${errors.length === 0 ? 'none' : errors.join(' | ')}`);
  await browser.close();
}

void main();
