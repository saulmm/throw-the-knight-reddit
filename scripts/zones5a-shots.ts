/* global window -- these callbacks run inside the browser page. */
/**
 * The Sunken Reef and the Clockwork Forge strips at 390 x 664, DPR 3, in full Chromium: on each listed day the camera
 * peeks at metres along the ground (the join in, the middle, the join out), and every 404 is reported, so a missing
 * strip tile shows. Needs a dev server: npx vite --config vite.local.config.ts --port 5198.
 * Run: npx tsx scripts/zones5a-shots.ts   (OUT overrides the folder)
 */
import { mkdirSync } from 'node:fs';
import { chromium, type Page } from 'playwright';
const BASE = process.env.BASE ?? 'http://localhost:5198/game.html';
const OUT = process.env.OUT ?? 'docs/shots/zones5a';
/** [day, name, metres, altitude]: 2026-11-26 runs fields, reef (650), forge (880), fen (1300). */
const SHOTS: [string, string, number, number][] = [
  ['2026-11-26', 'reef-join-in', 650, 0],
  ['2026-11-26', 'reef-middle', 770, 0],
  ['2026-11-26', 'reef-high', 770, 60],
  ['2026-11-26', 'forge-join-in', 880, 0],
  ['2026-11-26', 'forge-middle', 1090, 0],
  ['2026-11-26', 'forge-high', 1090, 60],
  ['2026-11-26', 'forge-join-out', 1300, 0],
  ['2026-12-03', 'ember-reef-join', 880, 0],
  ['2026-12-04', 'crystal-forge-join', 880, 0],
  ['2026-12-05', 'reef-fen-join', 880, 0],
  ['2026-12-06', 'forge-moor-join', 880, 0],
];
const call = (page: Page, fn: string, ...args: unknown[]): Promise<unknown> =>
  page.evaluate(([f, a]) => ((window as unknown as { __moe: Record<string, (...x: unknown[]) => unknown> }).__moe[f as string] ?? (() => null))(...(a as unknown[])), [fn, args] as const);
async function wait(page: Page, cond: string, timeout = 90000): Promise<boolean> {
  try { await page.waitForFunction(cond, undefined, { timeout, polling: 20 }); return true; } catch { return false; }
}
mkdirSync(OUT, { recursive: true });
const b = await chromium.launch({ channel: 'chromium', headless: true, args: ['--enable-gpu', '--ignore-gpu-blocklist', '--use-angle=metal'] });
const errors: string[] = [];
let day = '';
let page: Page | null = null;
for (const [d, name, m, alt] of SHOTS) {
  if (d !== day || page === null) {
    await page?.context().close();
    const ctx = await b.newContext({ viewport: { width: 390, height: 664 }, deviceScaleFactor: 3 });
    page = await ctx.newPage();
    page.on('pageerror', (e) => errors.push(`pageerror: ${String(e)}`));
    page.on('response', (r) => { if (r.status() >= 400) errors.push(`http ${r.status()}: ${r.url()}`); });
    await page.goto(`${BASE}?nostart&day=${d}`);
    await wait(page, "window.__moe !== undefined && window.__moe?.phase() === 'angle'");
    day = d;
    if (process.env.SWEEP === '1') for (let x = 0; x <= 3200; x += 100) { await call(page, 'peek', x, 0); await page.waitForTimeout(400); }
  }
  await call(page, 'peek', m, alt);
  await page.waitForTimeout(2500);
  await page.screenshot({ path: `${OUT}/${name}.png` });
  console.log(name, 'ok');
}
console.log('errors', errors.length ? errors.join(' | ') : 'none');
await b.close();
