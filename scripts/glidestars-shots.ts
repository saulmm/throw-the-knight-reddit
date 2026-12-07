/* global window -- these callbacks run inside the browser page. */
/**
 * Captures a glide through a glide trail (GLIDE_STARS) in full Chromium on the GPU at 390 x 664, DPR 3: a passive
 * throw whose final glide runs along a trail, paused before its first trail star, then stepped one frame at a time;
 * a shot after the trail stars named in SHOTS (their order in the throw), with the star counter in view.
 * Needs a dev server: npx vite --config vite.local.config.ts --port 5197.
 * Run: npx tsx scripts/glidestars-shots.ts   (GS_URL overrides the address)
 * Writes docs/shots/glidestars/<GS_PREFIX or glidestars>-NN.png; GS_SHOTS=k:ticks,... picks the moments.
 */
import { mkdirSync } from 'node:fs';
import { chromium, type Page } from 'playwright';
import { generateField, simulate } from '../src/shared/sim/index';

const BASE = process.env.GS_URL ?? 'http://localhost:5197/game.html';
const OUT = 'docs/shots/glidestars';
const INPUT = { day: process.env.GS_DAY ?? '2026-11-16', angle: Number(process.env.GS_ANGLE ?? 420), power: Number(process.env.GS_POWER ?? 860) };
/** Which trail stars of the throw to shoot at (0-based) and how many ticks from its pick-up: the first one ahead of him. */
const SHOTS: [number, number][] = process.env.GS_SHOTS !== undefined
  ? process.env.GS_SHOTS.split(',').map((p) => p.split(':').map(Number) as [number, number])
  : [
      [6, -40],
      [8, 6],
      [11, 6],
    ];
/** The file name prefix (GS_PREFIX). */
const PREFIX = process.env.GS_PREFIX ?? 'glidestars';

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
  const r = simulate({ day: INPUT.day, flier: 'knight', power: INPUT.power, angle: INPUT.angle, inputs: [] }, generateField(INPUT.day));
  const trail = r.events.filter((e) => e.type === 'star' && e.ground === true).map((e) => e.tick);
  console.log(`distance ${r.distance} m, trail stars at ticks ${trail.join(' ')}, rest ${r.ticks}`);
  const browser = await chromium.launch({ channel: 'chromium', args: ['--enable-gpu', '--ignore-gpu-blocklist'] });
  const ctx = await browser.newContext({ viewport: { width: 390, height: 664 }, deviceScaleFactor: 3, isMobile: true, hasTouch: true });
  await ctx.addInitScript(() => {
    if (localStorage.getItem('moe:throws') === null) localStorage.setItem('moe:throws', '9');
  });
  const page = await ctx.newPage();
  await page.goto(`${BASE}?nostart&day=${INPUT.day}`);
  await wait(page, 'window.__moe !== undefined', 20000);
  await wait(page, "window.__moe?.phase() === 'angle'", 15000);
  await call(page, 'setInput', { angle: INPUT.angle, power: INPUT.power });
  await call(page, 'tap');
  await wait(page, "window.__moe?.phase() === 'power'");
  await page.waitForTimeout(300);
  await call(page, 'tap');
  await wait(page, "window.__moe?.phase() === 'flight'");
  const first = SHOTS[0]?.[0] ?? 0;
  await call(page, 'pauseBefore', 'rest', r.ticks - ((trail[Math.max(0, first - 2)] ?? 0) - 10));
  await wait(page, 'window.__moe.paused()', 90000);
  let n = 0;
  for (const [k, off] of SHOTS) {
    const t0 = trail[k];
    if (t0 === undefined) continue;
    const at = t0 + off;
    for (let guard = 0; guard < 2000; guard++) {
      const t = Number(await call(page, 'tick'));
      if (t >= at) break;
      await call(page, 'step', 1);
      await wait(page, 'window.__moe.paused()', 10000);
    }
    const file = `${OUT}/${PREFIX}-${String(n++).padStart(2, '0')}.png`;
    await page.screenshot({ path: file });
    console.log(`${file}: tick ${String(await call(page, 'tick'))} readout ${String(await call(page, 'shownDistance'))}`);
  }
  await browser.close();
}

void main();
