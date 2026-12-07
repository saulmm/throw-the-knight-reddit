/* global window -- these callbacks run inside the browser page. */
/**
 * Captures a frame strip of a typical last landing and slide in full Chromium
 * on the GPU at 390 x 664: the throw is simulated here first to find the
 * ticks from the last landing to rest, then the game pauses just before that
 * landing and steps a fixed number of 60 Hz frames between shots.
 * Needs a dev server: npm run dev:local -- --port 5202.
 * Run: npx tsx scripts/slide-shots.ts <tag>   (SLIDE_URL overrides the address)
 * Writes docs/shots/slide/<tag>-frame-NN.png.
 */
import { mkdirSync } from 'node:fs';
import { chromium, type Page } from 'playwright';
import { createState, generateField, step } from '../src/shared/sim/index';

const BASE = process.env.SLIDE_URL ?? 'http://localhost:5202/game.html';
const OUT = 'docs/shots/slide';
const TAG = process.argv[2] ?? 'after';
const INPUT = { day: process.env.SLIDE_DAY ?? '2026-11-16', angle: Number(process.env.SLIDE_ANGLE ?? 420), power: Number(process.env.SLIDE_POWER ?? 900) };
const FRAMES = 12;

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

/** Ticks from the last landing (the last time he stuck to the ground) to rest, and the slide length. */
function lastSlide(): { ticks: number; metres: number } {
  const s = createState({ day: INPUT.day, flier: 'knight', power: INPUT.power, angle: INPUT.angle, inputs: [] }, generateField(INPUT.day));
  let landTick = 0;
  let landX = s.x;
  let was = false;
  while (!s.atRest) {
    step(s, { input: null });
    if (s.grounded && !was) {
      landTick = s.tick;
      landX = s.x;
    }
    was = s.grounded;
  }
  return { ticks: s.tick - landTick, metres: s.x - landX };
}

async function main(): Promise<void> {
  mkdirSync(OUT, { recursive: true });
  const slide = lastSlide();
  console.log(`last slide: ${(slide.ticks / 120).toFixed(2)} s of sim time, ${slide.metres.toFixed(2)} m`);
  const browser = await chromium.launch({ channel: 'chromium', args: ['--enable-gpu', '--ignore-gpu-blocklist'] });
  const ctx = await browser.newContext({ viewport: { width: 390, height: 664 }, deviceScaleFactor: 2 });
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
  // Pause a short moment before the last landing.
  await call(page, 'pauseBefore', 'rest', slide.ticks + 20);
  await wait(page, 'window.__moe.paused()', 60000);
  // Spread the frames over the slide and a little past rest; on the ground one 60 Hz frame runs about 3 ticks.
  const every = Math.max(2, Math.ceil((slide.ticks + 40) / FRAMES / 3));
  for (let i = 0; i < FRAMES; i++) {
    await page.screenshot({ path: `${OUT}/${TAG}-frame-${String(i).padStart(2, '0')}.png` });
    const m = (await call(page, 'motion')) as { vx: number; grounded: boolean } | null;
    console.log(`frame ${i}: tick ${String(await call(page, 'tick'))} vx ${m?.vx.toFixed(2) ?? '-'} grounded ${String(m?.grounded)} readout ${String(await call(page, 'shownDistance'))}`);
    await call(page, 'step', every);
    await wait(page, 'window.__moe.paused()', 10000);
  }
  await browser.close();
}

void main();
