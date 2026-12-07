/* global window -- these callbacks run inside the browser page. */
/**
 * Captures the view at height (the bottom edge of the screen while the ground is out of view or coming back) on
 * 2026-11-12 (Camp, Mushroom Grove, Frost Ridge, the Edge) at 390x664, 375x667 and 1440x900, in full Chromium.
 * Needs a dev server: npm run dev:local -- --port 5221.
 * Run: npx tsx scripts/greenbar-shots.ts <tag> [alt ...]   (GB_URL overrides the address)
 * Writes docs/shots/greenbar/<tag>-<place>-<alt>-<w>x<h>.png.
 */
import { mkdirSync } from 'node:fs';
import { chromium } from 'playwright';

const BASE = process.env.GB_URL ?? 'http://localhost:5221/game.html';
const OUT = 'docs/shots/greenbar';
const PLACES: [string, number][] = [
  ['camp', 120],
  ['grove', 760],
  ['ridge', 1050],
  ['edge', 2100],
];
const SIZES: [number, number][] = [
  [390, 664],
  [375, 667],
  [1440, 900],
];

async function main(): Promise<void> {
  const tag = process.argv[2] ?? 'shot';
  const alts = process.argv.slice(3).map(Number);
  const altList = alts.length > 0 ? alts : [40, 80, 150];
  const only = process.env.GB_PLACES?.split(',');
  const sizes = process.env.GB_SIZES === undefined ? SIZES : SIZES.filter((s) => process.env.GB_SIZES?.split(',').includes(`${s[0]}`));
  mkdirSync(OUT, { recursive: true });
  const browser = await chromium.launch({ channel: 'chromium', headless: true, args: ['--enable-gpu', '--ignore-gpu-blocklist', '--use-angle=metal'] });
  for (const [w, h] of sizes) {
    const page = await browser.newPage({ viewport: { width: w, height: h }, deviceScaleFactor: 2 });
    page.on('pageerror', (e) => console.log('pageerror', String(e)));
    await page.goto(`${BASE}?nostart&day=2026-11-12`);
    await page.waitForFunction('window.__moe !== undefined', undefined, { timeout: 60000 });
    await page.waitForTimeout(1500);
    for (const [name, m] of PLACES) {
      if (only !== undefined && !only.includes(name)) continue;
      for (const alt of altList) {
        await page.evaluate(([mm, aa]) => (window as unknown as { __moe: { peek(m: number, a: number): void } }).__moe.peek(mm as number, aa as number), [m, alt]);
        await page.waitForTimeout(2500);
        await page.screenshot({ path: `${OUT}/${tag}-${name}-${alt}-${w}x${h}.png` });
      }
    }
    await page.close();
  }
  await browser.close();
}

void main();
