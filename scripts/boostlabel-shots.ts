/* global window -- these callbacks run inside the browser page. */
/**
 * Captures the BOOST button's states (always the word BOOST): a creature ride's tag, the dragon ride, the ending's
 * light-up with "TAP!" over the knight, a gem's "+1 BOOST", and a mission toast in flight. Full Chromium on the GPU at
 * 390 x 664 and 375 x 667. Needs a dev server: npm run dev:local -- --port 5201.
 * Run: npx tsx scripts/boostlabel-shots.ts [outDir]   (BL_URL overrides the address)
 */
import { mkdirSync } from 'node:fs';
import { homedir } from 'node:os';
import { chromium, type Page } from 'playwright';

const BASE = process.env.BL_URL ?? 'http://localhost:5201/game.html';
const OUT = process.argv[2] ?? `${homedir()}/Desktop/ThrowTheKnight-assets/boostlabel`;
const DAY = '2026-11-16';
const SIZES = [
  { w: 390, h: 664 },
  { w: 375, h: 667 },
];

const call = (page: Page, fn: string, ...args: unknown[]): Promise<unknown> =>
  page.evaluate(([f, a]) => ((window as unknown as { __moe: Record<string, (...x: unknown[]) => unknown> }).__moe[f as string] ?? (() => null))(...(a as unknown[])), [fn, args] as const);

async function wait(page: Page, cond: string, timeout = 30000): Promise<boolean> {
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

async function launch(page: Page, input: { power: number; angle: number }): Promise<void> {
  await call(page, 'setInput', input);
  await call(page, 'tap');
  await wait(page, "window.__moe?.phase() === 'power'");
  await page.waitForTimeout(250);
  await call(page, 'tap');
  await wait(page, "window.__moe?.phase() === 'flight'");
}

async function open(page: Page, query = ''): Promise<void> {
  await page.goto(`${BASE}?nostart&day=${DAY}${query}`);
  await wait(page, "window.__moe !== undefined && window.__moe?.phase() === 'angle'", 30000);
}

async function main(): Promise<void> {
  mkdirSync(OUT, { recursive: true });
  const browser = await chromium.launch({ channel: 'chromium', args: ['--enable-gpu', '--ignore-gpu-blocklist', '--use-angle=metal'] });
  for (const { w, h } of SIZES) {
    const tag = `${w}x${h}`;
    const ctx = await browser.newContext({ viewport: { width: w, height: h }, deviceScaleFactor: 2 });
    await ctx.addInitScript(() => {
      if (localStorage.getItem('moe:throws') === null) localStorage.setItem('moe:throws', '9');
    });
    const page = await ctx.newPage();
    const errors: string[] = [];
    page.on('pageerror', (e) => errors.push(String(e)));

    // A creature ride: the tag with its action word on the button.
    await open(page);
    const ride = (await call(page, 'findRide')) as { power: number; angle: number; kind: string } | null;
    if (ride !== null) {
      await launch(page, ride);
      await call(page, 'pauseBefore', 'creatureRide', 0);
      await wait(page, 'window.__moe.paused()', 60000);
      await steps(page, 30);
      await page.screenshot({ path: `${OUT}/ride-${ride.kind}-${tag}.png` });
      console.log(`ride ${ride.kind} ${tag}`);
      await call(page, 'resume');
    } else console.log('no ride found');

    // A gem: "+1 BOOST" at the pick-up, then the gem on its way to the button.
    await open(page);
    const gem = (await call(page, 'findEvent', 'gem', true)) as { power: number; angle: number } | null;
    if (gem !== null) {
      await launch(page, gem);
      await call(page, 'pauseBefore', 'gem', 0);
      await wait(page, 'window.__moe.paused()', 60000);
      await steps(page, 8);
      await page.screenshot({ path: `${OUT}/gem-a-${tag}.png` });
      await steps(page, 16);
      await page.screenshot({ path: `${OUT}/gem-b-${tag}.png` });
      console.log(`gem ${tag}`);
      await call(page, 'resume');
    } else console.log('no gem found');

    // A mission toast in flight: at the top edge, never over the knight.
    await open(page);
    await launch(page, { power: 900, angle: 500 });
    await page.waitForTimeout(1200);
    await call(page, 'toast', 'Hit 3 bombs in one throw');
    await page.waitForTimeout(450);
    await page.screenshot({ path: `${OUT}/toast-${tag}.png` });

    // The ending: the button lights up, still BOOST, "TAP!" over the knight.
    await open(page);
    const plain = (await page.evaluate(() => (window as unknown as { __finale: { find(k: string, n: number): { power: number; angle: number }[] } }).__finale.find('plain', 1)[0])) ?? null;
    if (plain !== null) {
      await launch(page, plain);
      const saved = await wait(page, 'window.__finale.state().save', 90000);
      await page.waitForTimeout(200);
      await page.screenshot({ path: `${OUT}/save-${tag}.png` });
      console.log(`save ${tag} lit=${saved}`);
    } else console.log('no plain ending found');

    console.log(`${tag} errors: ${errors.length === 0 ? 'none' : errors.join(' | ')}`);
    await ctx.close();
  }
  await browser.close();
}

void main();
