/* global window -- these callbacks run inside the browser page. */
/**
 * Captures Ice Day's slide lures (iceLure.ts): the view held on the first lures of the first throw's field, at the
 * flight camera's zoom for a knight 3 m up. Full Chromium at 390 x 664, DPR 3. Needs a dev server on 5200.
 * Run: npx tsx scripts/ice-shots.ts   Writes docs/shots/early/ice-lure-<n>.png.
 */
import { mkdirSync } from 'node:fs';
import { chromium, type Page } from 'playwright';

const BASE = process.env.EARLY_URL ?? 'http://localhost:5200/game.html';
type Moe = Record<string, (...a: unknown[]) => unknown>;
const call = (page: Page, fn: string, ...args: unknown[]): Promise<unknown> =>
  page.evaluate(([f, a]) => ((window as unknown as { __moe: Moe }).__moe[f as string] ?? (() => null))(...(a as unknown[])), [fn, args] as const);

async function main(): Promise<void> {
  mkdirSync('docs/shots/early', { recursive: true });
  const browser = await chromium.launch({ channel: 'chromium', headless: true, args: ['--enable-gpu', '--ignore-gpu-blocklist', '--use-angle=metal'] });
  const page = await browser.newPage({ viewport: { width: 390, height: 664 }, deviceScaleFactor: 3 });
  await page.addInitScript(() => {
    try {
      localStorage.setItem('moe:tutorial', 'done');
    } catch {
      // No storage.
    }
  });
  await page.goto(`${BASE}?day=2026-11-30&flier=knight`);
  await page.waitForFunction('window.__moe !== undefined', undefined, { timeout: 90000 });
  await page.waitForTimeout(3000);
  await page.click('.st-throw', { force: true });
  await page.waitForTimeout(1200);
  await call(page, 'setInput', { power: 950, angle: 380 });
  await page.waitForFunction("window.__moe.phase() === 'angle'");
  await call(page, 'tap');
  await page.waitForFunction("window.__moe.phase() === 'power'");
  await page.waitForTimeout(300);
  await call(page, 'tap');
  await page.waitForFunction("window.__moe.phase() === 'flight'");
  await page.waitForTimeout(600);
  await call(page, 'pause');
  const xs = (await page.evaluate(() => ((window as unknown as { __moe: { scene(): { field: { objects: { x: number; lure?: boolean }[] } } } }).__moe.scene().field.objects.filter((o) => o.lure === true).map((o) => o.x)))) as number[];
  for (const [n, x] of xs.slice(0, 2).entries()) {
    await call(page, 'peek', x, 3);
    await call(page, 'step', 20);
    await page.waitForFunction('window.__moe.stepsLeft() === 0');
    await page.waitForTimeout(300);
    await page.screenshot({ path: `docs/shots/early/ice-lure-${n + 1}.png` });
  }
  console.log('lures', xs.slice(0, 6).join(', '));
  await browser.close();
}
void main();
