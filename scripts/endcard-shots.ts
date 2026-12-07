/* global window, document -- these callbacks run inside the browser page. */
/**
 * Captures the end card in full Chromium on the GPU: a scored throw short of the best, a new best, the 5th scored
 * throw's end card (See results) and the full result card after it, the thanks row, a practice throw after it, and a
 * practice stop just short of a bomb. It also checks that a tap on the landed scene never closes the card, and that
 * Space throws again.
 * Needs a dev server: npm run dev:local -- --port 5191.
 * Run: npx tsx scripts/endcard-shots.ts [--desktop | --se]   Writes docs/shots/endcard/<name>-<phone|desk|se>.png
 * (phone 390x664, se 375x667, desk 1440x900).
 */
import { mkdirSync } from 'node:fs';
import { chromium, type Page } from 'playwright';

const BASE = process.env.ENDCARD_URL ?? 'http://localhost:5191/game.html';
const OUT = 'docs/shots/endcard';
const DAY = process.env.ENDCARD_DAY; // another day's field shows a "day is closed" note
const desktop = process.argv.includes('--desktop');
const small = process.argv.includes('--se');
const SIZE = desktop ? { w: 1440, h: 900, dpr: 1, tag: 'desk' } : small ? { w: 375, h: 667, dpr: 2, tag: 'se' } : { w: 390, h: 664, dpr: 3, tag: 'phone' };

type Moe = {
  phase(): string;
  tap(): void;
  again(): void;
  setInput(i: { power?: number; angle?: number }): void;
  distances(): number[];
  almostInputs(max?: number): { power: number; angle: number; gap: number }[];
};
type Win = typeof window & { __moe: Moe };

const phase = (page: Page): Promise<string> => page.evaluate(() => (window as Win).__moe.phase());

/** One throw with fixed inputs, up to the stop ('landed'). */
async function throwOnce(page: Page, power: number, angle: number): Promise<void> {
  await page.waitForFunction("window.__moe?.phase() === 'angle'", undefined, { timeout: 60000 });
  await page.evaluate(([p, a]) => (window as Win).__moe.setInput({ power: p, angle: a }), [power, angle] as const);
  // The aim is not live while the camera returns: tap until the phase moves on.
  for (let i = 0; i < 200 && (await phase(page)) === 'angle'; i++) {
    await page.evaluate(() => (window as Win).__moe.tap());
    await page.waitForTimeout(50);
  }
  await page.waitForFunction("window.__moe?.phase() === 'power'", undefined, { timeout: 10000 });
  await page.waitForTimeout(300);
  await page.evaluate(() => (window as Win).__moe.tap());
  await page.waitForFunction("window.__moe?.phase() === 'landed'", undefined, { timeout: 120000 });
}

/** Waits for the end card to be in and at rest. */
async function cardUp(page: Page): Promise<void> {
  await page.waitForFunction("document.querySelector('.ue:not(.ue-wait):not(.ue-out)') !== null", undefined, { timeout: 15000 });
  await page.waitForTimeout(700);
}

async function shot(page: Page, name: string): Promise<void> {
  const path = `${OUT}/${name}-${SIZE.tag}.png`;
  await page.screenshot({ path });
  const box = await page.evaluate(() => {
    const r = document.querySelector('.ue')?.getBoundingClientRect();
    const b = [...document.querySelectorAll('.ue .uc-btn')].map((e) => {
      const q = e.getBoundingClientRect();
      return `${Math.round(q.width)}x${Math.round(q.height)}`;
    });
    return r === undefined ? 'no card' : `card ${Math.round(r.left)},${Math.round(r.top)} ${Math.round(r.width)}x${Math.round(r.height)} buttons ${b.join(' ')}`;
  });
  console.log(path, box);
}

/** Throw again with the card's main button (a real click). */
async function again(page: Page): Promise<void> {
  await page.click('.ue .uc-main');
  await page.waitForFunction("window.__moe?.phase() === 'angle'", undefined, { timeout: 10000 });
}

async function main(): Promise<void> {
  mkdirSync(OUT, { recursive: true });
  const browser = await chromium.launch({ channel: 'chromium', args: ['--enable-gpu', '--ignore-gpu-blocklist', '--use-angle=metal'] });
  const errors: string[] = [];
  const open = async (): Promise<Page> => {
    const ctx = await browser.newContext({ viewport: { width: SIZE.w, height: SIZE.h }, deviceScaleFactor: SIZE.dpr, isMobile: !desktop, hasTouch: !desktop });
    // A returning player: no first-time hints.
    await ctx.addInitScript(() => {
      if (localStorage.getItem('moe:throws') === null) localStorage.setItem('moe:throws', '9');
    });
    const page = await ctx.newPage();
    page.on('pageerror', (e) => errors.push(String(e)));
    await page.goto(`${BASE}?nostart${DAY !== undefined ? `&day=${DAY}` : ''}`);
    await page.waitForFunction("window.__moe !== undefined && window.__moe?.phase() === 'angle'", undefined, { timeout: 60000 });
    return page;
  };

  // 1. Scored throw 2, short of throw 1. A scene tap with the card up throws again; so does Space.
  // Throw 1 (power 950, angle 340) blasts the local fake's sample bombs on 2026-11-16: the card's thanks row.
  let page = await open();
  await throwOnce(page, 950, 340);
  await cardUp(page);
  await shot(page, 'thanks');
  const t0 = Date.now();
  await page.mouse.click(SIZE.w / 2, SIZE.h * 0.25);
  await page.waitForFunction("window.__moe?.phase() === 'angle'", undefined, { timeout: 10000 });
  console.log(`scene tap with the card up: aim again after ${Date.now() - t0} ms`);
  await throwOnce(page, 500, 400);
  await cardUp(page);
  await shot(page, 'scored');
  await page.keyboard.press('Space');
  await page.waitForFunction("window.__moe?.phase() === 'angle'", undefined, { timeout: 10000 });
  console.log('Space: phase angle');
  await page.context().close();

  // 2. A new best on throw 2, then on to the 5th throw and the result card, then practice.
  page = await open();
  await throwOnce(page, 500, 400);
  await cardUp(page);
  await again(page);
  await throwOnce(page, 1000, 520);
  await cardUp(page);
  await shot(page, 'new-best');
  for (let i = 0; i < 3; i++) {
    await again(page);
    await throwOnce(page, 300, 400);
    await cardUp(page);
  }
  // The 5th scored throw holds on the same end card; its main button, See results, opens the result card.
  console.log('5th throw: main button', await page.textContent('.ue .uc-main'));
  await shot(page, 'fifth-end');
  await page.click('.ue .uc-main');
  await page.waitForFunction("window.__moe?.phase() === 'result'", undefined, { timeout: 15000 });
  await page.waitForTimeout(2600);
  await shot(page, 'fifth-result');
  await page.click('.uc .uc-btn:has-text("Practice")');
  await throwOnce(page, 900, 480);
  await cardUp(page);
  await shot(page, 'practice');
  // Share in practice copies a text line.
  await page.context().grantPermissions(['clipboard-read', 'clipboard-write']);
  await page.click('.ue .uc-btn:not(.uc-main)');
  await page.waitForTimeout(300);
  console.log('share label', await page.textContent('.ue .uc-btn:not(.uc-main)'), 'clipboard', await page.evaluate(() => navigator.clipboard.readText()));
  console.log('distances', await page.evaluate(() => (window as Win).__moe.distances()));
  // A practice throw that stops just short of a bomb: the card's gap line, and the scene's gap label faded out.
  const almost = (await page.evaluate(() => (window as Win).__moe.almostInputs(1)))[0];
  if (almost !== undefined) {
    await again(page);
    await throwOnce(page, almost.power, almost.angle);
    await cardUp(page);
    await shot(page, 'almost');
  } else console.log('no almost inputs on this field');
  await browser.close();
  if (errors.length > 0) console.log('page errors:', errors);
}

void main();
