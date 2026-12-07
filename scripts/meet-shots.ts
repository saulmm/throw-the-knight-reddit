/* global window -- these callbacks run inside the browser page. */
/**
 * A creature meet inside its own zone, at 390 x 664, DPR 3, in full Chromium: plays demos meet-<biome> (found by
 * scripts/find-meets.ts and added to src/client/demos.json for the capture) and shoots the contact, +400 and +1200 ms.
 * Also the forge's high sky (HIGH=1): 2026-11-26 peeked at 1090 m, 40/80/120 m up.
 * Needs a dev server: npx vite --config vite.local.config.ts --port 5198. Run: npx tsx scripts/meet-shots.ts forge,ember,edge
 */
import { mkdirSync } from 'node:fs';
import { chromium, type Page } from 'playwright';
const BASE = process.env.BASE ?? 'http://localhost:5198/game.html';
const OUT = process.env.OUT ?? 'docs/shots/zones5a';
const call = (page: Page, fn: string, ...args: unknown[]): Promise<unknown> =>
  page.evaluate(([f, a]) => ((window as unknown as { __moe: Record<string, (...x: unknown[]) => unknown> }).__moe[f as string] ?? (() => null))(...(a as unknown[])), [fn, args] as const);
async function wait(page: Page, cond: string, timeout = 90000): Promise<boolean> {
  try { await page.waitForFunction(cond, undefined, { timeout, polling: 20 }); return true; } catch { return false; }
}
async function steps(page: Page, n: number): Promise<void> { await call(page, 'step', n); await wait(page, 'window.__moe.stepsLeft() === 0'); }
mkdirSync(OUT, { recursive: true });
const b = await chromium.launch({ channel: 'chromium', headless: true, args: ['--enable-gpu', '--ignore-gpu-blocklist', '--use-angle=metal'] });
const errors: string[] = [];
if (process.env.HIGH === '1') {
  const page = await b.newPage({ viewport: { width: 390, height: 664 }, deviceScaleFactor: 3 });
  page.on('pageerror', (e) => errors.push(String(e)));
  await page.goto(`${BASE}?nostart&day=2026-11-26`);
  await wait(page, "window.__moe !== undefined && window.__moe?.phase() === 'angle'");
  for (const alt of [40, 80, 120]) {
    await call(page, 'peek', 1090, alt);
    await page.waitForTimeout(2500);
    await page.screenshot({ path: `${OUT}/forge-sky-${alt}m.png` });
  }
  await page.close();
}
for (const biome of (process.argv[2] ?? 'forge,ember,edge').split(',').filter((x) => x !== '')) {
  const page = await b.newPage({ viewport: { width: 390, height: 664 }, deviceScaleFactor: 3 });
  page.on('pageerror', (e) => errors.push(String(e)));
  await page.goto(`${BASE}?nostart&demo=meet-${biome}`);
  await wait(page, "window.__moe !== undefined && window.__moe?.phase() === 'flight'");
  // The meet's tick and event (MEET_TICKS=forge:1234:creatureRide,...; from find-meets.ts): earlier rides of the throw are passed over.
  const spec = (process.env.MEET_TICKS ?? '').split(',').find((p) => p.startsWith(`${biome}:`))?.split(':') ?? [];
  const target = Number(spec[1] ?? 0);
  const type = spec[2] ?? 'creatureRide';
  let ok = false;
  for (let guard = 0; guard < 6; guard++) {
    await call(page, 'pauseBefore', type, 1);
    ok = await wait(page, 'window.__moe.paused()', 90000);
    if (!ok) break;
    if (((await call(page, 'tick')) as number) >= target - 3) break;
    await call(page, 'resume');
    await page.waitForTimeout(200);
  }
  if (!ok) { console.log(biome, 'no meet'); await page.close(); continue; }
  for (let i = 0; i < 6 && ((await call(page, 'tick')) as number) < target; i++) await steps(page, 1);
  await page.screenshot({ path: `${OUT}/meet-${biome}-0ms.png` });
  await steps(page, 24);
  await page.screenshot({ path: `${OUT}/meet-${biome}-400ms.png` });
  await steps(page, 48);
  await page.screenshot({ path: `${OUT}/meet-${biome}-1200ms.png` });
  console.log(biome, 'ok');
  await page.close();
}
console.log('errors', errors.length ? errors.join(' | ') : 'none');
await b.close();
