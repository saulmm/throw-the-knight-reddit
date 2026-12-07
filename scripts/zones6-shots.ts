/* global window -- these callbacks run inside the browser page. */
/**
 * zones6 captures at 390 x 664, DPR 3, in full Chromium on the GPU.
 *   sweep  on days that hold the four new biomes: a camera sweep 0 to 3200 m (every 100 m) with every HTTP 400+
 *          reported, then the join in and the middle of each new zone in its natural place.
 *   meets  natural casual throws (scripts/zones6-find.ts; add its records to src/client/demos.json for the capture):
 *          the creature, the special bomb and the element of each new zone, at contact, +400 ms and +1200 ms.
 * Needs a dev server: npx vite --config vite.local.config.ts --port 5199.
 * Run: npx tsx scripts/zones6-shots.ts [sweep] [meets]   (MEETS=name:tick:type,... from zones6-find.ts)
 */
import { mkdirSync } from 'node:fs';
import { chromium, type Page } from 'playwright';
import { FIELD_LENGTH } from '../src/shared/sim/field';
import { dayZones } from '../src/shared/sim/zones';

const BASE = process.env.BASE ?? 'http://localhost:5199/game.html';
const OUT = process.env.OUT ?? 'docs/shots/zones6';
const want = process.argv.slice(2);
const NEW = ['reef', 'forge', 'banquet', 'temple'];
const DAYS = (process.env.DAYS ?? '2026-11-28,2026-11-29,2026-11-30,2026-12-24,2026-12-25').split(',');

const call = (page: Page, fn: string, ...args: unknown[]): Promise<unknown> =>
  page.evaluate(([f, a]) => ((window as unknown as { __moe: Record<string, (...x: unknown[]) => unknown> }).__moe[f as string] ?? (() => null))(...(a as unknown[])), [fn, args] as const);
async function wait(page: Page, cond: string, timeout = 90000): Promise<boolean> {
  try {
    await page.waitForFunction(cond, undefined, { timeout, polling: 20 });
    return true;
  } catch {
    return false;
  }
}
async function steps(page: Page, n: number): Promise<void> {
  await call(page, 'step', n);
  await wait(page, 'window.__moe.stepsLeft() === 0');
}

mkdirSync(OUT, { recursive: true });
const b = await chromium.launch({ channel: 'chromium', headless: true, args: ['--enable-gpu', '--ignore-gpu-blocklist', '--use-angle=metal'] });
const errors: string[] = [];
const watch = (page: Page, tag: string): void => {
  page.on('pageerror', (e) => errors.push(`${tag} pageerror: ${String(e)}`));
  page.on('response', (r) => {
    if (r.status() >= 400) errors.push(`${tag} http ${r.status()}: ${r.url()}`);
  });
};

if (want.length === 0 || want.includes('sweep')) {
  for (const day of DAYS) {
    const ctx = await b.newContext({ viewport: { width: 390, height: 664 }, deviceScaleFactor: 3 });
    const page = await ctx.newPage();
    watch(page, day);
    await page.goto(`${BASE}?nostart&day=${day}`);
    await wait(page, "window.__moe !== undefined && window.__moe?.phase() === 'angle'");
    for (let x = 0; x <= 3200; x += 100) {
      await call(page, 'peek', x, 0);
      await page.waitForTimeout(350);
    }
    const zs = dayZones(day, FIELD_LENGTH).filter((z) => z.startM < 2800 && NEW.includes(z.id));
    for (const z of zs) {
      for (const [name, m] of [['join-in', z.startM], ['middle', Math.round((z.startM + z.endM) / 2)]] as const) {
        await call(page, 'peek', m, 0);
        await page.waitForTimeout(2500);
        await page.screenshot({ path: `${OUT}/${z.id}-${name}-${day}.png` });
        console.log(day, z.id, name, m);
      }
    }
    console.log(day, 'sweep done', zs.map((z) => z.id).join(','));
    await ctx.close();
  }
}

if (want.length === 0 || want.includes('meets')) {
  for (const spec of (process.env.MEETS ?? '').split(',').filter((x) => x !== '')) {
    const [name, tickS, type] = spec.split(':') as [string, string, string];
    const target = Number(tickS);
    const ctx = await b.newContext({ viewport: { width: 390, height: 664 }, deviceScaleFactor: 3 });
    const page = await ctx.newPage();
    watch(page, name);
    await page.goto(`${BASE}?nostart&demo=${name}`);
    await wait(page, "window.__moe !== undefined && window.__moe?.phase() === 'flight'");
    let ok = false;
    for (let guard = 0; guard < 12; guard++) {
      await call(page, 'pauseBefore', type, 1);
      ok = await wait(page, 'window.__moe.paused()', 120000);
      if (!ok) break;
      if (((await call(page, 'tick')) as number) >= target - 3) break;
      await call(page, 'resume');
      await page.waitForTimeout(150);
    }
    if (!ok) {
      console.log(name, 'no meet');
      await ctx.close();
      continue;
    }
    for (let i = 0; i < 6 && ((await call(page, 'tick')) as number) < target; i++) await steps(page, 1);
    await page.screenshot({ path: `${OUT}/${name}-0ms.png` });
    await steps(page, 24);
    await page.screenshot({ path: `${OUT}/${name}-400ms.png` });
    await steps(page, 48);
    await page.screenshot({ path: `${OUT}/${name}-1200ms.png` });
    console.log(name, 'ok at tick', await call(page, 'tick'));
    await ctx.close();
  }
}
console.log('errors', errors.length ? errors.join(' | ') : 'none');
await b.close();
