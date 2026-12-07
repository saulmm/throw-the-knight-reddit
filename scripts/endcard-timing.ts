/* global window, document -- these callbacks run inside the browser page. */
/**
 * Measures how long after the knight stops the end card appears, in full Chromium on the GPU: five scored throws
 * (short ones), then practice throws with several inputs. For each throw it logs the time from the visible stop
 * (ground speed under 1 m/s, never above it again) to the landed phase and to the card being shown.
 * Needs a dev server: npm run dev:local -- --port 5191.
 * Run: npx tsx scripts/endcard-timing.ts [--phone] [--sweep | --almost] [--nosettle]
 */
import { chromium, type Page } from 'playwright';

const BASE = process.env.ENDCARD_URL ?? 'http://localhost:5191/game.html';
const phone = process.argv.includes('--phone');
const SIZE = phone ? { w: 390, h: 664, dpr: 3 } : { w: 1444, h: 1148, dpr: 1 };

type Moe = {
  phase(): string;
  tap(): void;
  setInput(i: { power?: number; angle?: number }): void;
  motion(): { vx: number; grounded: boolean } | null;
  shortGap(): number;
  almostInputs(max?: number): { power: number; angle: number; gap: number }[];
};
type Win = typeof window & { __moe: Moe; __log: { t: number; ph: string; vx: number; g: boolean; card: boolean }[] };


const phase = (page: Page): Promise<string> => page.evaluate(() => (window as Win).__moe.phase());

async function throwOnce(page: Page, power: number, angle: number): Promise<void> {
  await page.waitForFunction("window.__moe?.phase() === 'angle'", undefined, { timeout: 60000 });
  await page.evaluate(([p, a]) => (window as Win).__moe.setInput({ power: p, angle: a }), [power, angle] as const);
  for (let i = 0; i < 200 && (await phase(page)) === 'angle'; i++) {
    await page.evaluate(() => (window as Win).__moe.tap());
    await page.waitForTimeout(50);
  }
  await page.waitForFunction("window.__moe?.phase() === 'power'", undefined, { timeout: 10000 });
  await page.waitForTimeout(300);
  // A string, not a function: the bundler's name helper does not exist in the page.
  await page.evaluate(`(() => {
    const w = window;
    w.__log = [];
    const t0 = performance.now();
    const tick = () => {
      const m = w.__moe.motion();
      const c = document.querySelector('.ue');
      const card = c !== null && !c.classList.contains('ue-wait') && getComputedStyle(c).visibility === 'visible';
      w.__log.push({ t: performance.now() - t0, ph: w.__moe.phase(), vx: m ? m.vx : 0, g: m ? m.grounded : true, card });
      if (w.__log.length < 20000 && (!card || w.__log.length < 5)) requestAnimationFrame(tick);
    };
    requestAnimationFrame(tick);
    w.__moe.tap();
  })()`);
  await page.waitForFunction("window.__moe?.phase() === 'landed'", undefined, { timeout: 120000 });
}

async function report(page: Page, label: string): Promise<void> {
  await page.waitForFunction("document.querySelector('.ue:not(.ue-wait)') !== null", undefined, { timeout: 15000 }).catch(() => undefined);
  await page.waitForTimeout(200);
  const log = await page.evaluate(() => (window as Win).__log);
  // The visible stop: the last frame in flight with ground speed at or over `v` m/s (or in the air), plus one frame.
  const stopAt = (v: number): number => {
    for (let i = log.length - 1; i >= 0; i--) {
      const e = log[i]!;
      if (e.ph === 'flight' && (Math.abs(e.vx) >= v || !e.g)) return log[i + 1]?.t ?? e.t;
    }
    return -1;
  };
  const stop = stopAt(1);
  const slow = stopAt(2.5);
  const landed = log.find((e) => e.ph === 'landed')?.t ?? -1;
  const card = log.find((e) => e.card)?.t ?? -1;
  const gap = await page.evaluate(() => (window as Win).__moe.shortGap());
  const r = (x: number): string => (x < 0 ? 'never' : `${((x - stop) / 1000).toFixed(2)} s`);
  const box = await page.evaluate(() => {
    const q = document.querySelector('.ue')?.getBoundingClientRect();
    return q === undefined ? 'no card' : `${Math.round(q.left)},${Math.round(q.top)} ${Math.round(q.width)}x${Math.round(q.height)} of ${window.innerWidth}x${window.innerHeight}`;
  });
  console.log(`${label}: under 1 m/s -> landed ${r(landed)}, card ${r(card)}; under 2.5 m/s -> card ${((card - slow) / 1000).toFixed(2)} s; gap ${gap.toFixed(1)}  [${box}]`);
}

async function main(): Promise<void> {
  const browser = await chromium.launch({ channel: 'chromium', args: ['--enable-gpu', '--ignore-gpu-blocklist', '--use-angle=metal'] });
  const ctx = await browser.newContext({ viewport: { width: SIZE.w, height: SIZE.h }, deviceScaleFactor: SIZE.dpr, isMobile: phone, hasTouch: phone });
  await ctx.addInitScript(() => {
    if (localStorage.getItem('moe:throws') === null) localStorage.setItem('moe:throws', '9');
  });
  const page = await ctx.newPage();
  page.on('pageerror', (e) => console.log('page error', String(e)));
  await page.goto(`${BASE}?nostart${process.argv.includes('--nosettle') ? '&nosettle' : ''}`);
  await page.waitForFunction("window.__moe !== undefined && window.__moe?.phase() === 'angle'", undefined, { timeout: 60000 });
  const scored: [number, number][] = [[1000, 520], [300, 400], [700, 300], [300, 400], [300, 400]];
  for (let i = 0; i < scored.length; i++) {
    const [p, a] = scored[i]!;
    await throwOnce(page, p, a);
    if (i < scored.length - 1) {
      await report(page, `scored ${i + 1} (${p}/${a})`);
      await page.click('.ue .uc-main');
    }
  }
  await page.waitForFunction("window.__moe?.phase() === 'result'", undefined, { timeout: 15000 });
  await page.waitForTimeout(2600);
  await page.click('.uc .uc-btn:has-text("Practice")');
  const list: [number, number][] = process.argv.includes('--sweep') ? Array.from({ length: 30 }, (_, i) => [Number(process.env.P0 ?? 60) + i * 6, 300 + (i % 4) * 100]) : [[624, 500], [900, 480], [600, 350], [1000, 520], [450, 600], [800, 250]];
  if (process.argv.includes('--almost')) {
    // Throws that stop just short of a bomb (found from this field and today's craters), each twice.
    const found = await page.evaluate(() => (window as Win).__moe.almostInputs(3));
    console.log('almost inputs', JSON.stringify(found));
    list.splice(0, list.length, ...found.map((f): [number, number] => [f.power, f.angle]));
  }
  for (const [p, a] of list) {
    await throwOnce(page, p, a);
    await report(page, `practice (${p}/${a})`);
    await page.click('.ue .uc-main');
  }
  await browser.close();
}

void main();
