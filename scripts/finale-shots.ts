/* global window -- these callbacks run inside the browser page. */
/**
 * Captures the three endings of a throw (finale.ts) as frame sequences in full Chromium on the GPU, at 390 x 664
 * and 1440 x 900: a near miss, a CLUTCH!, and a plain stop. Needs a dev server: npm run dev:local -- --port 5213.
 * Run: npx tsx scripts/finale-shots.ts [tag] [case,case]   (FINALE_URL overrides the address)
 * Writes docs/shots/finale/<tag>-<case>-<w>x<h>-<nn>.png, one frame each FRAME_MS of real time, from the tension's
 * start to about 1.4 s after the stop (or the CLUTCH! blast).
 */
import { mkdirSync } from 'node:fs';
import { chromium, type Page } from 'playwright';

const BASE = process.env.FINALE_URL ?? 'http://localhost:5213/game.html';
const OUT = process.env.FINALE_OUT ?? 'docs/shots/finale';
const TAG = process.argv[2] ?? 'v1';
const CASES = (process.argv[3] ?? 'near,clutch,plain').split(',') as ('near' | 'clutch' | 'plain')[];
const DAY = process.env.FINALE_DAY ?? '2026-11-16';
const FRAME_MS = 160;
const SIZES = process.env.FINALE_PHONE === '1' ? [{ w: 390, h: 664 }] : [
  { w: 390, h: 664 },
  { w: 1440, h: 900 },
];

type Win = { __moe: { setInput(i: { power: number; angle: number }): void }; __finale: { find(kind: string, max: number, from?: number): { power: number; angle: number }[] } };
const ev = <T>(page: Page, f: string): Promise<T> => page.evaluate(f) as Promise<T>;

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
  const browser = await chromium.launch({ channel: 'chromium', args: ['--enable-gpu', '--ignore-gpu-blocklist'] });
  for (const kind of CASES) {
    for (const { w, h } of SIZES) {
      const ctx = await browser.newContext({ viewport: { width: w, height: h }, deviceScaleFactor: w < 600 ? 2 : 1 });
      await ctx.addInitScript(() => {
        if (localStorage.getItem('moe:throws') === null) localStorage.setItem('moe:throws', '9');
      });
      const page = await ctx.newPage();
      page.on('pageerror', (e) => console.log('page error', e.message));
      await page.goto(`${BASE}?nostart&day=${DAY}`);
      await wait(page, 'window.__finale !== undefined && window.__moe !== undefined');
      await wait(page, "window.__moe?.phase() === 'angle'", 15000);
      const hit = await page.evaluate(([k, from]) => (window as unknown as Win).__finale.find(k, 1, from)[0], [kind, Number(process.env.FINALE_FROM ?? 0)] as const);
      if (hit === undefined) {
        console.log(`${kind}: no input found on ${DAY}`);
        await ctx.close();
        continue;
      }
      await page.evaluate((i) => (window as unknown as Win).__moe.setInput(i), hit);
      await ev(page, 'window.__moe.tap()');
      await wait(page, "window.__moe?.phase() === 'power'");
      await page.waitForTimeout(300);
      await ev(page, 'window.__moe.tap()');
      await wait(page, "window.__moe?.phase() === 'flight'");
      // For a clutch the tension that matters is the one that ends in the CLUTCH! blast.
      const started = await wait(page, 'window.__finale.state().active', 90000);
      if (!started) console.log(`${kind} ${w}x${h}: the tension never started`);
      let n = 0;
      let endAt = -1;
      const t0 = Date.now();
      while (Date.now() - t0 < 14000) {
        const st = await ev<{ active: boolean; zoom: number; k: number; payoff: string | null; slow: number }>(page, 'window.__finale.state()');
        const phase = await ev<string>(page, 'window.__moe?.phase()');
        if (kind === 'clutch' && st.payoff !== 'clutch' && !st.active && endAt < 0) {
          // A tension that let go without the payoff (a push, a crest): wait for the next one.
          await wait(page, "window.__finale.state().active || window.__finale.state().payoff === 'clutch' || window.__moe?.phase() === 'landed'", 30000);
          continue;
        }
        if (endAt < 0 && ((kind === 'clutch' && st.payoff === 'clutch') || (kind !== 'clutch' && phase === 'landed'))) endAt = Date.now();
        const file = `${OUT}/${TAG}-${kind}-${w}x${h}-${String(n).padStart(2, '0')}.png`;
        await page.screenshot({ path: file });
        console.log(`${file} t=${Date.now() - t0}ms phase=${phase} zoom=${st.zoom.toFixed(2)} k=${st.k.toFixed(2)} slow=${st.slow.toFixed(2)} payoff=${st.payoff ?? '-'}`);
        n++;
        if (endAt > 0 && Date.now() - endAt > 1400) break;
        await page.waitForTimeout(FRAME_MS);
      }
      await ctx.close();
    }
  }
  await browser.close();
}

void main();
