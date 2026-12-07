/* global window -- these callbacks run inside the browser page. */
/**
 * Captures the ground's near tufts and slick patches in every biome at 390 x 664 in full Chromium on the GPU:
 * for each biome, a day whose order holds it, the view held (window.__moe.peek) at the closest zoom in the middle
 * of its slot, and on the first slick patch inside it (when the slot holds one).
 * Needs a dev server: npm run dev:local -- --port 5199.
 * Run: npx tsx scripts/grass-shots.ts [biome ...]   (GRASS_URL overrides the address, GRASS_OUT the folder)
 */
import { mkdirSync } from 'node:fs';
import { chromium } from 'playwright';
import { FIELD_LENGTH, generateField } from '../src/shared/sim/field';
import { BIOMES, dayZones, zoneOrder, type BiomeId } from '../src/shared/sim/zones';

const BASE = process.env.GRASS_URL ?? 'http://localhost:5199/game.html';
const OUT = process.env.GRASS_OUT ?? 'docs/shots/grass';
const WANT = (process.argv.slice(2).length > 0 ? process.argv.slice(2) : BIOMES.map((b) => b.id)) as BiomeId[];

/** The first day from 2026-11-16 whose order holds the biome. */
function dayWith(id: BiomeId): string {
  for (let i = 0; i < 400; i++) {
    const day = new Date(Date.UTC(2026, 10, 16 + i)).toISOString().slice(0, 10);
    if (zoneOrder(day).includes(id)) return day;
  }
  throw new Error(`no day with ${id}`);
}

async function main(): Promise<void> {
  mkdirSync(OUT, { recursive: true });
  const browser = await chromium.launch({ channel: 'chromium', headless: true, args: ['--enable-gpu', '--ignore-gpu-blocklist', '--use-angle=metal'] });
  const page = await browser.newPage({ viewport: { width: 390, height: 664 }, deviceScaleFactor: 2 });
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(String(e)));
  for (const id of WANT) {
    const day = dayWith(id);
    const z = dayZones(day, FIELD_LENGTH).find((d) => d.id === id);
    if (z === undefined) continue;
    const views: [string, number][] = [['near', id === 'camp' ? 120 : (z.startM + z.endM) / 2]];
    const slick = generateField(day).slicks.find((s) => s.x1 - s.x0 < 1000 && s.x0 >= z.startM + 6 && s.x1 <= z.endM - 6);
    if (slick !== undefined) views.push(['slick', (slick.x0 + slick.x1) / 2]);
    await page.goto(`${BASE}?nostart&day=${day}`);
    await page.waitForFunction("window.__moe !== undefined && window.__moe?.phase() === 'angle'", undefined, { timeout: 60000 });
    for (const [name, m] of views) {
      await page.evaluate((mm) => (window as unknown as { __moe: { peek(m: number): void } }).__moe.peek(mm), m);
      await page.waitForTimeout(2500);
      await page.screenshot({ path: `${OUT}/${id}-${name}.png` });
    }
    console.log(`${id}: ${day}; slot ${z.startM}-${z.endM} m; slick ${slick === undefined ? 'none' : `${slick.x0.toFixed(0)}-${slick.x1.toFixed(0)}`}`);
  }
  console.log(`grass shots: ${WANT.length} biomes; errors: ${errors.length === 0 ? 'none' : errors.join(' | ')}`);
  await browser.close();
}

void main();
