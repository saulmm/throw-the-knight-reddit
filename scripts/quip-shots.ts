/* global window -- these callbacks run inside the browser page. */
/**
 * Captures the commander's remark (src/client/scene/quip.ts) on the aim after a throw, in full Chromium on the GPU.
 * Needs a dev server: npm run dev:local -- --port 5192.
 * Run: npx tsx scripts/quip-shots.ts [outDir]   (QUIP_URL overrides the address)
 * Writes <outDir>/<case>-<w>x<h>.png and a 3x crop round the bubble.
 */
import { mkdirSync, writeFileSync } from 'node:fs';
import { PNG } from 'pngjs';
import { chromium, type Page } from 'playwright';

const BASE = process.env.QUIP_URL ?? 'http://localhost:5192/game.html';
const OUT = process.argv[2] ?? 'docs/shots/quip';
type W = Window & { __moe: { phase(): string; tap(): void; again(): void; setInput(i: object): void }; __quip: { state(): { text: string | null; box: number[] | null } } };

async function wait(page: Page, cond: string, timeout = 60000): Promise<boolean> {
  try {
    await page.waitForFunction(cond, undefined, { timeout, polling: 50 });
    return true;
  } catch {
    return false;
  }
}

async function throwOnce(page: Page, input: { angle: number; power: number }, last: boolean): Promise<void> {
  await page.evaluate((i) => (window as unknown as W).__moe.setInput(i), input);
  await page.evaluate(() => (window as unknown as W).__moe.tap());
  await wait(page, "window.__moe?.phase() === 'power'");
  await page.waitForTimeout(300);
  await page.evaluate(() => (window as unknown as W).__moe.tap());
  await wait(page, "window.__moe?.phase() === 'landed'", 90000);
  await page.waitForTimeout(1500);
  await page.evaluate(() => (window as unknown as W).__moe.again());
  await wait(page, "window.__moe?.phase() === 'angle'");
  // Before a next throw: let the remark pass and the aim settle. After the last one: capture the remark.
  if (!last) await page.waitForTimeout(3500);
}

async function shoot(name: string, w: number, h: number, query: string, throws: { angle: number; power: number }[], motion = true): Promise<void> {
  const browser = await chromium.launch({ channel: 'chromium', headless: true, args: ['--enable-gpu', '--ignore-gpu-blocklist', '--use-angle=metal'] });
  const ctx = await browser.newContext({ viewport: { width: w, height: h }, deviceScaleFactor: 3, hasTouch: true, reducedMotion: motion ? 'no-preference' : 'reduce' });
  // Not a first-time player: skip the tutorial.
  await ctx.addInitScript(() => {
    try {
      if (localStorage.getItem('moe:throws') === null) localStorage.setItem('moe:throws', '9');
    } catch {
      /* none */
    }
  });
  const page = await ctx.newPage();
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(String(e)));
  page.on('console', (m) => {
    if (m.type() === 'error') errors.push(m.text());
  });
  await page.goto(`${BASE}?nostart${query !== '' ? `&${query}` : ''}`);
  if (!(await wait(page, 'window.__moe !== undefined && window.__quip !== undefined', 30000))) throw new Error('game did not start');
  await page.waitForTimeout(800);
  for (const [i, t] of throws.entries()) await throwOnce(page, t, i === throws.length - 1);
  const ok = await wait(page, 'window.__quip.state().text !== null', 8000);
  await page.waitForTimeout(400);
  const st = await page.evaluate(() => (window as unknown as W).__quip.state());
  const file = `${OUT}/${name}-${w}x${h}.png`;
  const png = await page.screenshot({ path: file });
  if (st.box !== null) {
    const img = PNG.sync.read(png);
    const [bx, by, bw, bh] = st.box as [number, number, number, number];
    const x0 = Math.max(0, bx - 20);
    const y0 = Math.max(0, by - 10);
    const cw = Math.min(w - x0, bw + 40);
    const ch = Math.min(h - y0, bh + 90);
    const out = new PNG({ width: cw * 3, height: ch * 3 });
    for (let y = 0; y < out.height; y++)
      for (let x = 0; x < out.width; x++) {
        const si = ((y0 * 3 + y) * img.width + (x0 * 3 + x)) * 4;
        const di = (y * out.width + x) * 4;
        for (let c = 0; c < 4; c++) out.data[di + c] = img.data[si + c] ?? 0;
      }
    writeFileSync(`${OUT}/${name}-${w}x${h}-zoom.png`, PNG.sync.write(out));
  }
  console.log(`${name} ${w}x${h}: ${ok ? `"${st.text}" at ${JSON.stringify(st.box)}` : 'no bubble'}${errors.length > 0 ? ` errors: ${errors.join(' | ')}` : ''}`);
  await browser.close();
}

mkdirSync(OUT, { recursive: true });
const sizes: [number, number][] = [
  [390, 664],
  [375, 667],
];
const only = process.env.QUIP_ONLY;
const cases: [string, string, { angle: number; power: number }[], boolean?][] = [
  ['after-throw', '', [{ angle: 420, power: 300 }]],
  ['best', '', [{ angle: 420, power: 150 }, { angle: 420, power: 900 }]],
  ['streak', 'quip=streak', []],
  ['yesterday', 'quip=yesterday', []],
  ['tip-reduced', 'quip=tip', [], false],
];
for (const [name, q, t, motion] of cases) if (only === undefined || only.split(',').includes(name)) for (const [w, h] of sizes) await shoot(name, w, h, q, t, motion ?? true);
