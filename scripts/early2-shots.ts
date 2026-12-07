/* global window -- these callbacks run inside the browser page. */
/**
 * The early branch's final capture sheet (2026-11-26): a bell and a firework in their new places on wet ground (field.ts
 * inEveryZone from EARLY_SINCE), an early creature's leap (crouch, spring, catch) and an Ice Day slide lure, each on
 * the field the first throw flies. Full Chromium at 390 x 664, DPR 3; needs a dev server on 5200.
 * Run: npx tsx scripts/early2-shots.ts   Writes docs/shots/early2/*.png.
 */
import { mkdirSync } from 'node:fs';
import { chromium, type Browser, type Page } from 'playwright';

const BASE = process.env.EARLY_URL ?? 'http://localhost:5200/game.html';
const OUT = 'docs/shots/early2';
type Moe = Record<string, (...a: unknown[]) => unknown>;
const call = (page: Page, fn: string, ...args: unknown[]): Promise<unknown> =>
  page.evaluate(([f, a]) => ((window as unknown as { __moe: Moe }).__moe[f as string] ?? (() => null))(...(a as unknown[])), [fn, args] as const);

async function throwOn(browser: Browser, day: string, power: number, angle: number): Promise<Page> {
  const page = await browser.newPage({ viewport: { width: 390, height: 664 }, deviceScaleFactor: 3 });
  await page.addInitScript(() => {
    try {
      localStorage.setItem('moe:tutorial', 'done');
    } catch {
      // No storage.
    }
  });
  await page.goto(`${BASE}?day=${day}&flier=knight`);
  await page.waitForFunction('window.__moe !== undefined', undefined, { timeout: 90000 });
  await page.waitForTimeout(3000);
  await page.click('.st-throw', { force: true });
  await page.waitForTimeout(1200);
  await call(page, 'setInput', { power, angle });
  await page.waitForFunction("window.__moe.phase() === 'angle'");
  await call(page, 'tap');
  await page.waitForFunction("window.__moe.phase() === 'power'");
  await page.waitForTimeout(300);
  await call(page, 'tap');
  await page.waitForFunction("window.__moe.phase() === 'flight'");
  return page;
}

async function peekShot(page: Page, x: number, file: string): Promise<void> {
  // After the launch words fade.
  await page.waitForTimeout(2600);
  await call(page, 'pause');
  await call(page, 'peek', x, 3);
  await call(page, 'step', 20);
  await page.waitForFunction('window.__moe.stepsLeft() === 0');
  await page.waitForTimeout(300);
  await page.screenshot({ path: `${OUT}/${file}.png` });
}

/** The first object of `kind` past `from` m on the scene's field (the field this throw flies). */
const firstOf = (page: Page, kind: string, from: number, lure = false): Promise<number> =>
  page.evaluate(([k, f, l]) => (window as unknown as { __moe: { scene(): { field: { objects: { kind: string; x: number; lure?: boolean }[] } } } }).__moe.scene().field.objects.find((o) => o.kind === k && o.x > (f as number) && (!l || o.lure === true))?.x ?? -1, [kind, from, lure] as const);

async function main(): Promise<void> {
  mkdirSync(OUT, { recursive: true });
  const browser = await chromium.launch({ channel: 'chromium', headless: true, args: ['--enable-gpu', '--ignore-gpu-blocklist', '--use-angle=metal'] });
  // Bell Day 2026-12-07: the bell at the near end of the dry stretch from 1301 m. Firework Night 2026-12-03: the firework at 1320 m.
  let page = await throwOn(browser, '2026-12-07', 950, 380);
  await peekShot(page, await firstOf(page, 'bell', 1290), 'bell');
  await page.close();
  page = await throwOn(browser, '2026-12-03', 950, 380);
  await peekShot(page, await firstOf(page, 'firework', 1300), 'firework');
  await page.close();
  // Ice Day 2026-11-30: the first slide lure.
  page = await throwOn(browser, '2026-11-30', 950, 380);
  await peekShot(page, await firstOf(page, 'pot', 0, true), 'ice-lure');
  await page.close();
  // The bear's leap on 2026-12-02 (scripts/early-find.ts): the crouch, the spring, the catch.
  page = await throwOn(browser, '2026-12-02', 860, 370);
  const frames: [number, number][] = [[42, 0], [10, 0], [1, 6]];
  for (const [n, [before, after]] of frames.entries()) {
    await call(page, 'pauseBefore', 'creatureRide', before);
    await page.waitForFunction('window.__moe.paused()', undefined, { timeout: 60000 });
    if (after > 0) {
      await call(page, 'step', after);
      await page.waitForFunction('window.__moe.stepsLeft() === 0');
    }
    await page.waitForTimeout(250);
    await page.screenshot({ path: `${OUT}/leap-${n + 1}.png` });
    if (n < frames.length - 1) await call(page, 'resume');
  }
  await browser.close();
}
void main();
