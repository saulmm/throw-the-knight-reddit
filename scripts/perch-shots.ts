/* global window -- these callbacks run inside the browser page. */
/**
 * Captures the robins on the 100 m posts (scene/perch.ts) in full Chromium on the GPU at 390 x 664: the throw is
 * stepped frame by frame until the knight is near a post with a robin while low (sliding or a low hop), then
 * 60 Hz frames are shot (alert, take-off, flight away). PERCH_ANGLE and PERCH_POWER set the throw.
 * Needs a dev server: npm run dev:local -- --port 5203.
 * Run: npx tsx scripts/perch-shots.ts <outdir>   (PERCH_URL overrides the address, PERCH_DAY the day)
 */
import { mkdirSync } from 'node:fs';
import { chromium, type Page } from 'playwright';
import { LAUNCH } from '../src/shared/sim/tuning';

const BASE = process.env.PERCH_URL ?? 'http://localhost:5203/game.html';
const OUT = process.argv[2] ?? 'docs/shots/perch';
const DAY = process.env.PERCH_DAY ?? '2026-11-23';

/** perchAt in src/client/scene/perch.ts (scripts cannot import client files): keep the two the same. */
function perchAt(day: string, m: number): boolean {
  let seed = 0;
  for (let i = 0; i < day.length; i++) seed = (seed * 31 + day.charCodeAt(i)) >>> 0;
  return (((m * 2654435761) ^ ((seed % 9973) * 40503)) >>> 0) / 4294967296 < 0.68;
}

type Moe = { __moe: Record<string, (...a: unknown[]) => unknown> };
const call = (page: Page, fn: string, ...args: unknown[]): Promise<unknown> =>
  page.evaluate(([f, a]) => (window as unknown as Moe).__moe[f as string]?.(...(a as unknown[])), [fn, args] as const);

async function wait(page: Page, cond: string, timeout = 30000): Promise<boolean> {
  try {
    await page.waitForFunction(cond, undefined, { timeout, polling: 'raf' });
    return true;
  } catch {
    return false;
  }
}

async function main(): Promise<void> {
  mkdirSync(OUT, { recursive: true });
  const robins = [100, 200, 300, 400, 500, 600, 700, 800, 900, 1000].filter((m) => perchAt(DAY, m) && m >= Number(process.env.PERCH_MIN ?? 100));
  console.log(`robins at ${robins.join(', ')} m`);
  const browser = await chromium.launch({ channel: 'chromium', args: ['--enable-gpu', '--ignore-gpu-blocklist'] });
  const ctx = await browser.newContext({ viewport: { width: 390, height: 664 }, deviceScaleFactor: 2 });
  await ctx.addInitScript(() => {
    if (localStorage.getItem('moe:throws') === null) localStorage.setItem('moe:throws', '9');
  });
  const page = await ctx.newPage();
  await page.goto(`${BASE}?nostart&day=${DAY}`);
  await wait(page, 'window.__moe !== undefined', 20000);
  await wait(page, "window.__moe?.phase() === 'angle'", 15000);
  await page.waitForTimeout(800);
  await page.screenshot({ path: `${OUT}/aim.png` });
  // A robin waiting on its post, held in view.
  await call(page, 'peek', (robins[0] ?? 300) + 100);
  await page.waitForTimeout(600);
  await page.screenshot({ path: `${OUT}/perched.png` });
  await call(page, 'peek', null);
  await page.waitForTimeout(300);
  await call(page, 'setInput', { angle: Number(process.env.PERCH_ANGLE ?? 260), power: Number(process.env.PERCH_POWER ?? 420) });
  await call(page, 'tap');
  await wait(page, "window.__moe?.phase() === 'power'");
  await page.waitForTimeout(300);
  await call(page, 'tap');
  await wait(page, "window.__moe?.phase() === 'flight'");
  await call(page, 'pause');
  for (let n = 0; n < 4000; n++) {
    const st = (await call(page, 'simState')) as { state: { x: number; y: number; atRest: boolean } } | null;
    if (st === null || st.state.atRest) break;
    const d = Math.min(...robins.map((m) => (LAUNCH.x + m - st.state.x < -2 ? 1e9 : LAUNCH.x + m - st.state.x)));
    if (d < 26 && st.state.y < 14) {
      console.log(`near a robin: ${d.toFixed(1)} m ahead, y ${st.state.y.toFixed(1)}`);
      for (let i = 0; i < 12; i++) {
        await page.screenshot({ path: `${OUT}/pass-${String(i).padStart(2, '0')}.png` });
        await call(page, 'step', i < 6 ? 4 : 8);
        await wait(page, 'window.__moe.paused()', 10000);
      }
      break;
    }
    await call(page, 'step', 2);
    await wait(page, 'window.__moe.paused()', 10000);
  }
  await browser.close();
}

void main();
