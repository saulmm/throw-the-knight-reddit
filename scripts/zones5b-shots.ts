/* global window -- these callbacks run inside the browser page. */
/**
 * Captures the Giant's Banquet and the Vine Temple pieces (zones5b) at 390 x 664 in full Chromium on the GPU: each
 * creature ride (?creature=cat|monkey: mount, then every 0.4 s of the ride), each special (?special=pudding|coconut|
 * spoon|idol: just before contact, contact, +0.3 s, +0.8 s). Needs a dev server: npx vite --config vite.local.config.ts
 * --port 5211. Run: npx tsx scripts/zones5b-shots.ts [rides] [specials]   (SHOT_URL, SHOT_OUT override)
 */
import { mkdirSync } from 'node:fs';
import { chromium, type Page } from 'playwright';

const BASE = process.env.SHOT_URL ?? 'http://localhost:5211/game.html';
const OUT = process.env.SHOT_OUT ?? 'docs/shots/zones5b';
const want = process.argv.slice(2);
/** A stored demo with no inputs: the capture hooks place the creature or special on the no-input path, so taps would miss it. */
const DEMO = process.env.SHOT_DEMO ?? 'short';
const doRides = want.length === 0 || want.includes('rides');
const doSpecials = want.length === 0 || want.includes('specials');

const call = (page: Page, fn: string, ...args: unknown[]): Promise<unknown> =>
  page.evaluate(([f, a]) => ((window as unknown as { __moe: Record<string, (...x: unknown[]) => unknown> }).__moe[f as string] ?? (() => null))(...(a as unknown[])), [fn, args] as const);

async function wait(page: Page, cond: string, timeout = 60000): Promise<boolean> {
  try {
    await page.waitForFunction(cond, undefined, { timeout, polling: 20 });
    return true;
  } catch {
    return false;
  }
}

async function steps(page: Page, n: number): Promise<void> {
  await call(page, 'step', n);
  await wait(page, 'window.__moe.stepsLeft() === 0');
}

async function open(browser: Awaited<ReturnType<typeof chromium.launch>>, q: string): Promise<{ page: Page; errors: string[] }> {
  const page = await browser.newPage({ viewport: { width: 390, height: 664 }, deviceScaleFactor: 2 });
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(String(e)));
  page.on('console', (m) => {
    if (m.type() === 'error') errors.push(m.text());
  });
  await page.goto(`${BASE}?nostart&demo=${DEMO}&${q}`);
  await wait(page, "window.__moe !== undefined && window.__moe?.phase() === 'flight'");
  return { page, errors };
}

async function main(): Promise<void> {
  mkdirSync(OUT, { recursive: true });
  const browser = await chromium.launch({ channel: 'chromium', headless: true, args: ['--enable-gpu', '--ignore-gpu-blocklist', '--use-angle=metal'] });
  if (doRides)
    for (const kind of ['cat', 'monkey']) {
      const { page, errors } = await open(browser, `creature=${kind}`);
      const ok = (await call(page, 'pauseBefore', 'creatureRide', 2)) !== null;
      await wait(page, 'window.__moe.paused()', 20000);
      await steps(page, 2);
      await page.screenshot({ path: `${OUT}/ride-${kind}-0-mount.png` });
      for (let i = 1; i <= 6; i++) {
        await steps(page, 24);
        await page.screenshot({ path: `${OUT}/ride-${kind}-${i}.png` });
      }
      console.log(`ride ${kind}: ${ok ? '' : 'no pause hook; '}errors: ${errors.length === 0 ? 'none' : errors.join(' | ')}`);
      await page.close();
    }
  if (doSpecials)
    for (const kind of ['pudding', 'coconut', 'spoon', 'idol']) {
      const ground = kind === 'spoon' || kind === 'idol' ? '&ground' : '';
      const { page, errors } = await open(browser, `special=${kind}${ground}`);
      const ev = kind === 'spoon' ? 'spoon' : kind === 'idol' ? 'idol' : 'blast';
      await call(page, 'pauseBefore', ev, 12);
      await wait(page, 'window.__moe.paused()', 20000);
      await page.screenshot({ path: `${OUT}/special-${kind}-0-before.png` });
      await steps(page, 12);
      await page.screenshot({ path: `${OUT}/special-${kind}-1-contact.png` });
      await steps(page, 18);
      await page.screenshot({ path: `${OUT}/special-${kind}-2.png` });
      await steps(page, 30);
      await page.screenshot({ path: `${OUT}/special-${kind}-3.png` });
      if (kind === 'pudding')
        for (let i = 4; i <= 6; i++) {
          await steps(page, 40);
          await page.screenshot({ path: `${OUT}/special-${kind}-${i}.png` });
        }
      console.log(`special ${kind}: errors: ${errors.length === 0 ? 'none' : errors.join(' | ')}`);
      await page.close();
    }
  await browser.close();
}

void main();
