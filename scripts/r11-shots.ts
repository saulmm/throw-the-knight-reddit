/* global window -- these callbacks run inside the browser page. */
/**
 * REVIEW-11 client fixes, captured in full Chromium at 390 x 664 and 375 x 667 (DPR 3): per theme day the launch
 * ribbon (first throw, 1.3 s), the hero moment (its word in the lane), the end card, the next aim screen (the goal
 * line), and on King's Day a no-tap throw that stops under a crown (the crown must not sit behind the readout).
 * Needs a dev server: npx vite --config vite.local.config.ts --port 5186.
 * Run: npx tsx scripts/r11-shots.ts [themeId ...]   (R11_URL, R11_OUT override the address and the folder)
 */
import { mkdirSync } from 'node:fs';
import { chromium, type Page } from 'playwright';
import { generateField, simulate } from '../src/shared/sim/index';
import { twistForDay, type TwistId } from '../src/shared/sim/twist';

const BASE = process.env.R11_URL ?? 'http://localhost:5186';
const OUT = process.env.R11_OUT ?? 'docs/shots/r11';
const SIZES = [
  { name: '390', width: 390, height: 664 },
  { name: '375', width: 375, height: 667 },
];
const THEMES: TwistId[] = ['kingsDay', 'giantDay', 'stampede', 'starShower', 'redDragon'];

function dayOf(id: TwistId): string {
  for (let i = 0; i < 40; i++) {
    const d = new Date(Date.UTC(2026, 10, 21 + i)).toISOString().slice(0, 10);
    if (twistForDay(d)?.id === id) return d;
  }
  throw new Error(`no day for ${id}`);
}

/** No-tap aim inputs that meet a hero thing from 1.5 s on. */
function heroInputs(day: string): { power: number; angle: number } | null {
  const field = generateField(day);
  for (let power = 900; power <= 1000; power += 10)
    for (let angle = 300; angle <= 520; angle += 10) {
      const r = simulate({ day, flier: 'knight', power, angle, inputs: [] }, field);
      if (r.events.some((e) => e.type === 'hero' && e.tick >= 180)) return { power, angle };
    }
  return null;
}

async function wait(page: Page, cond: string, timeout = 60000): Promise<boolean> {
  try {
    await page.waitForFunction(cond, undefined, { timeout, polling: 20 });
    return true;
  } catch {
    return false;
  }
}

const call = (page: Page, fn: string, ...args: unknown[]): Promise<unknown> =>
  page.evaluate(([f, a]) => ((window as unknown as { __moe: Record<string, (...x: unknown[]) => unknown> }).__moe[f as string] ?? (() => null))(...(a as unknown[])), [fn, args] as const);

async function launch(page: Page, power: number, angle: number): Promise<void> {
  await wait(page, "window.__moe !== undefined && window.__moe?.phase() === 'angle'");
  await page.waitForTimeout(400);
  await call(page, 'setInput', { power, angle });
  await call(page, 'tap');
  await page.waitForTimeout(300);
  await call(page, 'tap');
  await wait(page, "window.__moe?.phase() === 'flight'");
}

async function endCard(page: Page, path: string): Promise<void> {
  await wait(page, "window.__moe?.phase() === 'landed'", 120000);
  await page.waitForTimeout(2600);
  await page.screenshot({ path });
}

async function main(): Promise<void> {
  mkdirSync(OUT, { recursive: true });
  const only = process.argv.slice(2);
  const browser = await chromium.launch({ channel: 'chromium', headless: true, args: ['--enable-gpu', '--ignore-gpu-blocklist', '--use-angle=metal'] });
  for (const id of THEMES.filter((t) => only.length === 0 || only.includes(t))) {
    const day = dayOf(id);
    const aim = heroInputs(day);
    for (const size of SIZES) {
      const ctx = await browser.newContext({ viewport: { width: size.width, height: size.height }, deviceScaleFactor: 3, hasTouch: true });
      await ctx.addInitScript(() => localStorage.setItem('moe:tutorial', 'done'));
      const page = await ctx.newPage();
      const errors: string[] = [];
      page.on('pageerror', (e) => errors.push(String(e)));
      await page.goto(`${BASE}/game.html?day=${day}&nostart`);
      const p = `${OUT}/${id}-${size.name}`;
      // Throw 1: the launch ribbon (once a session), the hero moment, the end card.
      await launch(page, aim?.power ?? 960, aim?.angle ?? 400);
      await wait(page, 'window.__moe.tick() >= 156');
      await call(page, 'pause');
      await page.screenshot({ path: `${p}-ribbon.png` });
      await call(page, 'resume');
      if (aim !== null) {
        await call(page, 'pauseBefore', 'hero', 0);
        if (await wait(page, 'window.__moe.paused()', 60000)) {
          await call(page, 'step', 12);
          await wait(page, 'window.__moe.stepsLeft() === 0');
          await page.screenshot({ path: `${p}-hero.png` });
          await call(page, 'step', 60);
          await wait(page, 'window.__moe.stepsLeft() === 0');
          await page.screenshot({ path: `${p}-hero2.png` });
        }
        await call(page, 'resume');
      }
      await endCard(page, `${p}-end.png`);
      await call(page, 'again');
      // Throw 2: the aim screen's goal line; on King's Day a no-tap throw that stops under a crown.
      await wait(page, "window.__moe?.phase() === 'angle'");
      await page.waitForTimeout(1200);
      await page.screenshot({ path: `${p}-aim2.png` });
      console.log(`${id} ${size.name}: errors ${errors.length === 0 ? 'none' : errors.slice(0, 3).join(' | ')}`);
      await ctx.close();
      if (id === 'kingsDay') {
        // A fresh day: the first throw (the knight, no craters) with no taps stops under a crown hanging 25 m up.
        const c2 = await browser.newContext({ viewport: { width: size.width, height: size.height }, deviceScaleFactor: 3, hasTouch: true });
        await c2.addInitScript(() => localStorage.setItem('moe:tutorial', 'done'));
        const pg = await c2.newPage();
        await pg.goto(`${BASE}/game.html?day=${day}&nostart`);
        await launch(pg, 700, 260);
        await wait(pg, 'window.__moe.tick() >= 360');
        await pg.screenshot({ path: `${p}-crown-air.png` });
        await wait(pg, "(() => { const m = window.__moe.motion(); return m !== null && m.grounded && Math.abs(m.vx) < 6; })()", 60000);
        await pg.screenshot({ path: `${p}-crown-slide.png` });
        await endCard(pg, `${p}-crown-end.png`);
        await c2.close();
      }
    }
  }
  await browser.close();
}

void main();
