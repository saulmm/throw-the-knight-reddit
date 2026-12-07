/* global window -- these callbacks run inside the browser page. */
/**
 * Captures biomes and their joins at 390 x 844 in full Chromium on the GPU:
 * for each biome named on the command line (default: the three added on
 * 2026-11-16 and the two calmed skies), a day whose order holds it, the view
 * held (window.__moe.peek) in the middle of its slot at the closest zoom and
 * at a flight zoom (a knight 30 m up), and on the joins into and out of it.
 * Needs a dev server: npm run dev:local -- --port 5197.
 * Run: npx tsx scripts/zone-shots.ts [biome ...]   (ZONE_URL overrides the address)
 * Writes docs/shots/zones2/<biome>-<view>.png. ZONE_DAY picks the day (when its order holds the biome). ZONE_OUT sets the folder and ZONE_VIEW the viewport (default 390x844).
 * Where the biome's slot holds a lava vent, a mirror crystal, or a zone creature, it also holds the view on the first of each.
 */
import { mkdirSync } from 'node:fs';
import { chromium } from 'playwright';
import { FIELD_LENGTH, generateField } from '../src/shared/sim/field';
import { dayZones, zoneOrder, type BiomeId } from '../src/shared/sim/zones';

const BASE = process.env.ZONE_URL ?? 'http://localhost:5197/game.html';
const OUT = process.env.ZONE_OUT ?? 'docs/shots/zones2';
const [VIEW_W, VIEW_H] = (process.env.ZONE_VIEW ?? '390x844').split('x').map(Number);
const WANT = (process.argv.slice(2).length > 0 ? process.argv.slice(2) : ['dunes', 'grove', 'ridge', 'moor', 'edge']) as BiomeId[];

/** The first day from 2026-11-16 whose order holds the biome on a slot past the Camp. */
function dayWith(id: BiomeId): string {
  const forced = process.env.ZONE_DAY;
  if (forced !== undefined && zoneOrder(forced).slice(1, 8).includes(id)) return forced;
  for (let i = 0; i < 200; i++) {
    const day = new Date(Date.UTC(2026, 10, 16 + i)).toISOString().slice(0, 10);
    if (zoneOrder(day).slice(1, 8).includes(id)) return day;
  }
  throw new Error(`no day with ${id}`);
}

async function main(): Promise<void> {
  mkdirSync(OUT, { recursive: true });
  const browser = await chromium.launch({ channel: 'chromium', headless: true, args: ['--enable-gpu', '--ignore-gpu-blocklist', '--use-angle=metal'] });
  const page = await browser.newPage({ viewport: { width: VIEW_W ?? 390, height: VIEW_H ?? 844 }, deviceScaleFactor: Number(process.env.ZONE_DPR ?? 2) });
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(String(e)));
  for (const id of WANT) {
    const day = dayWith(id);
    const z = dayZones(day, FIELD_LENGTH).find((d) => d.id === id);
    if (z === undefined) continue;
    const mid = (z.startM + z.endM) / 2;
    const views: [string, number, number?][] = [
      ['near', mid],
      ['flight', mid, 30],
      ['join-in', z.startM],
      ['join-out', z.endM],
      ['join-in-flight', z.startM, 30],
    ];
    const field = generateField(day);
    const vent = (field.vents ?? []).find((v) => v.x >= z.startM && v.x < z.endM);
    if (vent !== undefined) views.push(['vent', vent.x + 1.5]);
    const mirror = (field.mirrors ?? []).find((v) => v.x >= z.startM && v.x < z.endM);
    if (mirror !== undefined) views.push(['mirror', mirror.x + 1.5]);
    const crit = (field.creatures ?? []).find((c) => c.x >= z.startM && c.x < z.endM);
    if (crit !== undefined) views.push(['creature', crit.x + 4]);
    await page.goto(`${BASE}?nostart&day=${day}`);
    await page.waitForFunction("window.__moe !== undefined && window.__moe?.phase() === 'angle'", undefined, { timeout: 60000 });
    for (const [name, m, alt] of views) {
      await page.evaluate(([mm, aa]) => (window as unknown as { __moe: { peek(m: number, alt?: number): void } }).__moe.peek(mm as number, aa as number | undefined), [m, alt] as const);
      // Let the tiles load and the camera settle.
      await page.waitForTimeout(2500);
      await page.screenshot({ path: `${OUT}/${id}-${name}.png` });
      if (name === 'vent' && vent !== undefined) {
        // The vent firing: the jet at its full height (RISE_S 0.12 s into the blow).
        const vi = (field.vents ?? []).indexOf(vent);
        await page.evaluate((i) => (window as unknown as { __moe: { ventBlow(i: number): void } }).__moe.ventBlow(i), vi);
        await page.waitForTimeout(220);
        await page.screenshot({ path: `${OUT}/${id}-vent-fire.png` });
      }
      if (name === 'mirror' && mirror !== undefined) {
        // The mirror's bounce: the face flashing and the rings opening (about 0.1 s in).
        const mi = (field.mirrors ?? []).indexOf(mirror);
        await page.evaluate((i) => (window as unknown as { __moe: { mirrorBounce(i: number): void } }).__moe.mirrorBounce(i), mi);
        await page.waitForTimeout(110);
        await page.screenshot({ path: `${OUT}/${id}-mirror-bounce.png` });
      }
    }
    console.log(`${id}: ${day} ${zoneOrder(day).join(' ')}; slot ${z.startM}-${z.endM} m`);
  }
  console.log(`zone shots: ${WANT.length} biomes; errors: ${errors.length === 0 ? 'none' : errors.join(' | ')}`);
  await browser.close();
}

void main();
