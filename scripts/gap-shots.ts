/* global window -- these callbacks run inside the browser page. */
/**
 * Captures the slow final slide toward a bomb (the "almost!" creep) in full
 * Chromium on the GPU, at 390 x 664 and 1440 x 900: one frame while the gap
 * is about 10 m, and one in the last few metres. Needs a dev server:
 * npm run dev:local -- --port 5201.
 * Run: npx tsx scripts/gap-shots.ts <tag>   (GAP_URL overrides the address)
 * Writes docs/shots/gap/<tag>-<w>x<h>-far.png and -near.png.
 */
import { mkdirSync } from 'node:fs';
import { chromium, type Page } from 'playwright';

const BASE = process.env.GAP_URL ?? 'http://localhost:5201/game.html';
const OUT = 'docs/shots/gap';
const TAG = process.argv[2] ?? 'after';
const SIZES = [
  { w: 390, h: 664 },
  { w: 1440, h: 900 },
];
// Short throws: low power at a few angles, so some slide slowly into a bomb.
const DAYS = ['2026-11-16', '2026-11-15', '2026-11-17'];
// The first input is a known slow slide into a bomb on 2026-11-16 (found by the search below).
const INPUTS = [{ day: '2026-11-16', angle: 600, power: 60 }, ...DAYS.flatMap((day) => [60, 110, 160, 220, 300].flatMap((power) => [250, 420, 600].map((angle) => ({ day, angle, power }))))];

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

/** One throw: pauses when the slide gap first falls in [lo, hi]; true if it did. */
async function attempt(page: Page, input: { day: string; angle: number; power: number }, lo: number, hi: number): Promise<boolean> {
  await wait(page, "window.__moe?.phase() === 'angle'", 15000);
  await call(page, 'setInput', { angle: input.angle, power: input.power });
  await call(page, 'tap');
  await wait(page, "window.__moe?.phase() === 'power'");
  await page.waitForTimeout(300);
  await call(page, 'tap');
  await wait(page, "window.__moe?.phase() === 'flight'");
  const hit = await wait(page, `(() => { const g = window.__moe.slideGap(); if (g >= ${lo} && g <= ${hi}) { window.__moe.pause(); return true; } return window.__moe?.phase() === 'landed'; })()`, 40000);
  const ok = hit && (await call(page, 'phase')) === 'flight';
  if (!ok) console.log(`  ${JSON.stringify(input)}: ${hit ? 'landed' : 'timeout'} at ${String(await call(page, 'distances'))}`);
  return ok;
}

async function main(): Promise<void> {
  mkdirSync(OUT, { recursive: true });
  const browser = await chromium.launch({ channel: 'chromium', args: ['--enable-gpu', '--ignore-gpu-blocklist'] });
  for (const { w, h } of SIZES) {
    for (const [name, lo, hi] of [
      ['far', 6, 14],
      ['near', 1, 2.5],
    ] as const) {
      let done = false;
      for (const input of INPUTS) {
        const ctx = await browser.newContext({ viewport: { width: w, height: h }, deviceScaleFactor: w < 600 ? 2 : 1 });
        // A returning player: no first-time hints.
        await ctx.addInitScript(() => {
          if (localStorage.getItem('moe:throws') === null) localStorage.setItem('moe:throws', '9');
        });
        const page = await ctx.newPage();
        await page.goto(`${BASE}?nostart&day=${input.day}`);
        await wait(page, 'window.__moe !== undefined', 20000);
        const ok = await attempt(page, input, lo, hi);
        if (ok) {
          await page.waitForTimeout(250);
          const gap = (await call(page, 'slideGap')) as number;
          const file = `${OUT}/${TAG}-${w}x${h}-${name}.png`;
          await page.screenshot({ path: file });
          console.log(`${file}: input ${JSON.stringify(input)}, gap ${gap.toFixed(2)} m, readout ${String(await call(page, 'shownDistance'))}`);
          done = true;
        }
        await ctx.close();
        if (done) break;
      }
      if (!done) console.log(`${w}x${h} ${name}: no slide found`);
    }
  }
  await browser.close();
}

void main();
