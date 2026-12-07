/* global window -- these callbacks run inside the browser page. */
/**
 * Captures the zone gate of each biome named on the command line (default: the long names) at 390 x 664, DPR 3,
 * in full Chromium on the GPU: the view held (window.__moe.peek) on the gate at the closest zoom.
 * Needs a dev server: npx vite --config vite.local.config.ts --port 5177.
 * Run: npx tsx scripts/gate-shots.ts [biome ...]   (GATE_URL overrides the address, GATE_OUT the folder)
 */
import { mkdirSync } from 'node:fs';
import { chromium } from 'playwright';
import { FIELD_LENGTH } from '../src/shared/sim/field';
import { dayZones, zoneOrder, type BiomeId } from '../src/shared/sim/zones';

const BASE = process.env.GATE_URL ?? 'http://localhost:5177/game.html';
const OUT = process.env.GATE_OUT ?? 'docs/shots/gates';
const WANT = (process.argv.slice(2).length > 0 ? process.argv.slice(2) : ['crystal', 'edge', 'grove', 'ember', 'coast', 'fen']) as BiomeId[];

function dayWith(id: BiomeId): string {
  for (let i = 0; i < 200; i++) {
    const day = new Date(Date.UTC(2026, 10, 16 + i)).toISOString().slice(0, 10);
    if (zoneOrder(day).slice(1, 8).includes(id)) return day;
  }
  throw new Error(`no day with ${id}`);
}

async function main(): Promise<void> {
  mkdirSync(OUT, { recursive: true });
  const browser = await chromium.launch({ channel: 'chromium', headless: true, args: ['--enable-gpu', '--ignore-gpu-blocklist', '--use-angle=metal'] });
  const page = await browser.newPage({ viewport: { width: 390, height: 664 }, deviceScaleFactor: 3 });
  for (const id of WANT) {
    const day = dayWith(id);
    const z = dayZones(day, FIELD_LENGTH).find((d) => d.id === id);
    if (z === undefined) continue;
    await page.goto(`${BASE}?nostart&day=${day}`);
    await page.waitForFunction("window.__moe !== undefined && window.__moe?.phase() === 'angle'", undefined, { timeout: 90000 });
    await page.evaluate((m) => (window as unknown as { __moe: { peek(m: number): void } }).__moe.peek(m), z.startM);
    await page.waitForTimeout(3000);
    await page.screenshot({ path: `${OUT}/gate-${id}.png` });
    console.log(`${OUT}/gate-${id}.png`, day, z.name);
  }
  await browser.close();
}

void main();
