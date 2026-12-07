/* global window, document -- these callbacks run inside the browser page. */
/**
 * Captures the end card's thanks row in full Chromium on the GPU: a throw (the knight, power 950, angle 340) that
 * blasts three of the local fake's sample bombs on 2026-11-16, so the row shows the biggest kick and "+2 more"; then
 * the row after a tap on Thanks!. Other days need other inputs (find them with thanksPick over the local field).
 * Needs a dev server: npm run dev:local -- --port 5189.
 * Run: npx tsx scripts/thanks-shots.ts   Writes docs/shots/thanks/<name>-phone.png.
 */
import { mkdirSync } from 'node:fs';
import { chromium, type Page } from 'playwright';

const BASE = process.env.THANKS_URL ?? 'http://localhost:5189/game.html';
const OUT = 'docs/shots/thanks';
const SIZE = { w: 390, h: 664, dpr: 3 };

type Moe = { phase(): string; tap(): void; setInput(i: { power?: number; angle?: number }): void };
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
  await page.waitForFunction("window.__moe?.phase() === 'landed'", undefined, { timeout: 180000 });
}

async function shot(page: Page, name: string): Promise<void> {
  const path = `${OUT}/${name}-phone.png`;
  await page.screenshot({ path });
  const info = await page.evaluate(() => {
    const row = document.querySelector('.ue-thanks');
    const r = row?.getBoundingClientRect();
    const b = row?.querySelector('button')?.getBoundingClientRect();
    const card = document.querySelector('.ue')?.getBoundingClientRect();
    return row === null || r === undefined
      ? 'no thanks row'
      : `row "${(row as HTMLElement).innerText.replace(/\s+/g, ' ')}" ${Math.round(r.width)}x${Math.round(r.height)}, button ${Math.round(b?.width ?? 0)}x${Math.round(b?.height ?? 0)}, card top ${Math.round(card?.top ?? 0)} bottom ${Math.round(card?.bottom ?? 0)}`;
  });
  console.log(path, info);
}

async function main(): Promise<void> {
  mkdirSync(OUT, { recursive: true });
  const browser = await chromium.launch({ channel: 'chromium', args: ['--enable-gpu', '--ignore-gpu-blocklist', '--use-angle=metal'] });
  const errors: string[] = [];
  const ctx = await browser.newContext({ viewport: { width: SIZE.w, height: SIZE.h }, deviceScaleFactor: SIZE.dpr, isMobile: true, hasTouch: true });
  await ctx.addInitScript(() => {
    if (localStorage.getItem('moe:throws') === null) localStorage.setItem('moe:throws', '9');
  });
  const page = await ctx.newPage();
  page.on('pageerror', (e) => errors.push(String(e)));
  await page.goto(`${BASE}?nostart`);
  await page.waitForFunction("window.__moe !== undefined && window.__moe?.phase() === 'angle'", undefined, { timeout: 60000 });
  await throwOnce(page, 950, 340);
  await page.waitForFunction("document.querySelector('.ue:not(.ue-wait):not(.ue-out)') !== null", undefined, { timeout: 15000 });
  await page.waitForTimeout(700);
  await shot(page, 'row');
  await page.click('.ue-thanks .uc-btn');
  await page.waitForFunction("document.querySelector('.ue-thanks .uc-btn')?.textContent?.startsWith('Thanked') === true", undefined, { timeout: 5000 });
  await page.waitForTimeout(300);
  await shot(page, 'thanked');
  await browser.close();
  if (errors.length > 0) console.log('page errors:', errors);
}

void main();
