/* global window -- these callbacks run inside the browser page. */
/**
 * Surveys the zone gates on throw 1 of each day, in full Chromium on the GPU: the view is held (window.__moe.peek) on
 * each gate under 3000 m, and the banner's height is read back (window.__moe.gateLifts). A moved banner (a bomb sat
 * where the name hangs) and a blocked one (no clear height) are captured, plus the first `CLEAR` clear gates.
 * Needs a dev server: npx vite --config vite.local.config.ts --port 5194.
 * Run: npx tsx scripts/gatebanner-shots.ts <outDir> <firstDay> <days>   (GATE_URL overrides the address)
 */
import { mkdirSync } from 'node:fs';
import { chromium, type Page } from 'playwright';
import { FIELD_LENGTH } from '../src/shared/sim/field';
import { dayZones } from '../src/shared/sim/zones';

const BASE = process.env.GATE_URL ?? 'http://localhost:5194/game.html';
const OUT = process.argv[2] ?? 'docs/shots/gatebanner';
const FIRST = process.argv[3] ?? '2026-11-21';
const DAYS = Number(process.argv[4] ?? '72');
const CLEAR = 4;
type W = Window & { __moe: { phase(): string; peek(m: number | null): void; gateLifts(): [number, number][] } };

async function wait(page: Page, cond: string, timeout = 60000): Promise<boolean> {
  try {
    await page.waitForFunction(cond, undefined, { timeout, polling: 50 });
    return true;
  } catch {
    return false;
  }
}

mkdirSync(OUT, { recursive: true });
const browser = await chromium.launch({ channel: 'chromium', headless: true, args: ['--enable-gpu', '--ignore-gpu-blocklist', '--use-angle=metal'] });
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
let moved = 0;
let blocked = 0;
let clearShots = 0;
const t0 = Date.parse(`${FIRST}T00:00:00Z`);
for (let i = 0; i < DAYS; i++) {
  const day = new Date(t0 + i * 86400000).toISOString().slice(0, 10);
  await page.goto(`${BASE}?nostart&day=${day}`);
  if (!(await wait(page, "window.__moe !== undefined && window.__moe.phase() === 'angle'", 90000))) {
    console.log(`${day}: game did not start`);
    continue;
  }
  await page.waitForTimeout(500);
  for (const z of dayZones(day, FIELD_LENGTH)) {
    if (z.startM <= 0 || z.startM > 3000) continue;
    await page.evaluate((m) => (window as unknown as W).__moe.peek(m), z.startM);
    await page.waitForTimeout(600);
    const lift = (await page.evaluate(() => (window as unknown as W).__moe.gateLifts())).find(([m]) => m === z.startM)?.[1];
    const tag = lift === undefined ? 'unseen' : lift < 0 ? 'blocked' : lift !== 52 ? `moved${lift}` : 'clear';
    if (tag.startsWith('moved')) moved++;
    if (tag === 'blocked') blocked++;
    if (tag !== 'clear' || clearShots++ < CLEAR) await page.screenshot({ path: `${OUT}/${day}-t1-${z.startM}m-${tag}.png` });
    if (tag !== 'clear') console.log(`${day} ${z.startM}m ${z.name}: ${tag}`);
  }
}
console.log(`moved ${moved}, blocked ${blocked}`);
await browser.close();
