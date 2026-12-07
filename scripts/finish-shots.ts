/* global window, document -- these callbacks run inside the browser page. */
/**
 * Done for today: throw 1's end card with the link, the result card after it (Best of 1, Keep throwing), and back to
 * the aim for throw 2. Full Chromium on the GPU at 390x664, 375x667 and 1280x800.
 * Needs a dev server: npm run dev:local -- --port 5209. Run: npx tsx scripts/finish-shots.ts <out dir>
 */
import { mkdirSync } from 'node:fs';
import { chromium, type Page } from 'playwright';

const BASE = process.env.FINISH_URL ?? 'http://localhost:5209/game.html';
const OUT = process.argv[2] ?? 'docs/shots/finish';
const SIZES = [
  { w: 390, h: 664, dpr: 3, tag: 'phone', mobile: true },
  { w: 375, h: 667, dpr: 2, tag: 'se', mobile: true },
  { w: 1280, h: 800, dpr: 1, tag: 'desk', mobile: false },
];
type Moe = { phase(): string; tap(): void; setInput(i: { power?: number; angle?: number }): void; distances(): number[] };
type Win = typeof window & { __moe: Moe };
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
  await page.evaluate(() => (window as Win).__moe.tap());
  await page.waitForFunction("window.__moe?.phase() === 'landed'", undefined, { timeout: 120000 });
}

async function boxes(page: Page, sel: string): Promise<string> {
  return page.evaluate((s) => {
    return [...document.querySelectorAll(s)]
      .map((e) => {
        const q = e.getBoundingClientRect();
        return `${(e.textContent ?? '').trim().slice(0, 32)} ${Math.round(q.left)},${Math.round(q.top)} ${Math.round(q.width)}x${Math.round(q.height)}`;
      })
      .join(' | ');
  }, sel);
}

async function main(): Promise<void> {
  mkdirSync(OUT, { recursive: true });
  const browser = await chromium.launch({ channel: 'chromium', args: ['--enable-gpu', '--ignore-gpu-blocklist', '--use-angle=metal'] });
  for (const S of SIZES) {
    const errors: string[] = [];
    const ctx = await browser.newContext({ viewport: { width: S.w, height: S.h }, deviceScaleFactor: S.dpr, isMobile: S.mobile, hasTouch: S.mobile });
    await ctx.addInitScript(() => {
      if (localStorage.getItem('moe:throws') === null) localStorage.setItem('moe:throws', '9');
    });
    const page = await ctx.newPage();
    page.on('pageerror', (e) => errors.push(String(e)));
    await page.goto(`${BASE}?nostart`);
    await page.waitForFunction("window.__moe?.phase() === 'angle'", undefined, { timeout: 60000 });
    await throwOnce(page, 1000, 520);
    await page.waitForFunction("document.querySelector('.ue:not(.ue-wait):not(.ue-out)') !== null", undefined, { timeout: 15000 });
    await page.waitForTimeout(900);
    await page.screenshot({ path: `${OUT}/endcard-${S.tag}.png` });
    console.log(S.tag, 'end card', await boxes(page, '.ue, .ue .uc-btn, .ue .ue-done, .ue .ue-line'));
    await page.click('.ue .ue-done');
    await page.waitForFunction("document.querySelector('.uc') !== null", undefined, { timeout: 10000 });
    await page.waitForTimeout(2500);
    await page.screenshot({ path: `${OUT}/result-${S.tag}.png` });
    const scroll = await page.evaluate(() => `${document.documentElement.scrollWidth}x${document.documentElement.scrollHeight}`);
    console.log(S.tag, 'result', phase.name, await phase(page), 'scroll', scroll, await boxes(page, '.uc, .uc-claim, .uc-btn, .uc-keep'));
    await page.click('.uc .uc-keep');
    await page.waitForFunction("window.__moe?.phase() === 'angle'", undefined, { timeout: 10000 });
    await page.waitForTimeout(1200);
    await page.screenshot({ path: `${OUT}/back-to-aim-${S.tag}.png` });
    console.log(S.tag, 'back at aim; distances', await page.evaluate(() => (window as Win).__moe.distances()), 'errors', errors);
    await ctx.close();
  }
  await browser.close();
}
void main();
