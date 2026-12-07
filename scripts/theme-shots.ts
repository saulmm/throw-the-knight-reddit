/* global window -- these callbacks run inside the browser page. */
/**
 * Captures the daily themes (docs/themes.md) in full Chromium: for each built theme, on its first cycle day, the
 * splash, the aim screen with the chip, a frame about 2 s into a throw, and the hero moment in three frames (approach
 * contact, 0.4 s after; a no-tap throw whose inputs the sim picks so it meets the hero thing early), at 390 x 664 DPR 3
 * and the 700 x 512 desktop card. THEME_OUT sets the folder, THEME_SIZES=phone the sizes.
 * Needs a dev server: npx vite --config vite.local.config.ts --port 5196.
 * Run: npx tsx scripts/theme-shots.ts   (THEME_URL overrides the address)
 * Writes docs/shots/themes/<theme>-<size>-<moment>.png (THEME_OUT).
 */
import { mkdirSync } from 'node:fs';
import { chromium, type Page } from 'playwright';
import { generateField, simulate } from '../src/shared/sim/index';
import { THEME_IDS, twistForDay, type TwistId } from '../src/shared/sim/twist';

const BASE = process.env.THEME_URL ?? 'http://localhost:5196';
const OUT = process.env.THEME_OUT ?? 'docs/shots/themes';
/** THEME_SIZES=phone: the phone size only. */
const SIZES = [
  { name: 'phone', width: 390, height: 664, dpr: 3 },
  { name: 'desktop', width: 700, height: 512, dpr: 1 },
].filter((z) => process.env.THEME_SIZES === undefined || process.env.THEME_SIZES.split(',').includes(z.name));

/** The first day on or after 2026-11-21 with this theme. */
function dayOf(id: TwistId): string {
  for (let i = 0; i < 40; i++) {
    const d = new Date(Date.UTC(2026, 10, 21 + i)).toISOString().slice(0, 10);
    if (twistForDay(d)?.id === id) return d;
  }
  throw new Error(`no day for ${id}`);
}

/** Aim inputs whose no-tap knight throw meets a hero thing earliest (by tick), from 1.5 s on when one does. */
function heroInputs(day: string): { power: number; angle: number; tick: number } {
  const field = generateField(day);
  let best = { power: 960, angle: 380, tick: Infinity };
  for (let power = 860; power <= 1000; power += 10)
    for (let angle = 250; angle <= 520; angle += 10) {
      const r = simulate({ day, flier: 'knight', power, angle, inputs: [] }, field);
      const h = r.events.find((e) => e.type === 'hero');
      // The earliest from 1.5 s on, so the approach frame shows the thing ahead; else the earliest at all.
      const later = (t: number): boolean => t >= 180;
      if (h !== undefined && (later(h.tick) === later(best.tick) ? h.tick < best.tick : later(h.tick) && !later(best.tick) ? true : !Number.isFinite(best.tick))) best = { power, angle, tick: h.tick };
    }
  return best;
}

async function wait(page: Page, cond: string, timeout = 60000): Promise<boolean> {
  try {
    await page.waitForFunction(cond, undefined, { timeout, polling: 10 });
    return true;
  } catch {
    return false;
  }
}

const call = (page: Page, fn: string, ...args: unknown[]): Promise<unknown> =>
  page.evaluate(([f, a]) => ((window as unknown as { __moe: Record<string, (...x: unknown[]) => unknown> }).__moe[f as string] ?? (() => null))(...(a as unknown[])), [fn, args] as const);

async function main(): Promise<void> {
  mkdirSync(OUT, { recursive: true });
  const only = process.argv.slice(2);
  const browser = await chromium.launch({ channel: 'chromium', headless: true, args: ['--enable-gpu', '--ignore-gpu-blocklist', '--use-angle=metal'] });
  for (const id of THEME_IDS.filter((t) => only.length === 0 || only.includes(t))) {
    const day = dayOf(id);
    const aim = heroInputs(day);
    console.log(`${id}: ${day}, power ${aim.power} angle ${aim.angle}, hero at ${(aim.tick / 120).toFixed(2)} s`);
    for (const size of SIZES) {
      const ctx = await browser.newContext({ viewport: { width: size.width, height: size.height }, deviceScaleFactor: size.dpr });
      // Past the tutorial, so the throw plays plain.
      await ctx.addInitScript(() => localStorage.setItem('moe:tutorial', 'done'));
      const errors: string[] = [];
      // The splash.
      const sp = await ctx.newPage();
      sp.on('pageerror', (e) => errors.push(String(e)));
      await sp.goto(`${BASE}/splash.html?day=${day}`);
      await sp.waitForTimeout(1800);
      await sp.screenshot({ path: `${OUT}/${id}-${size.name}-splash.png` });
      await sp.close();
      // The game: the aim screen with the chip, then the throw.
      const page = await ctx.newPage();
      page.on('pageerror', (e) => errors.push(String(e)));
      page.on('console', (m) => {
        if (m.type() === 'error') errors.push(m.text());
      });
      await page.goto(`${BASE}/game.html?day=${day}&nostart`);
      await wait(page, "window.__moe !== undefined && window.__moe?.phase() === 'angle'");
      await page.waitForTimeout(900);
      await page.screenshot({ path: `${OUT}/${id}-${size.name}-aim.png` });
      // The first hero thing, the view held on it.
      const h = generateField(day).heroes?.[0];
      if (h !== undefined) {
        await call(page, 'pause');
        await call(page, 'peek', h.x, Math.max(2, h.y - 2));
        await call(page, 'step', 30);
        await wait(page, 'window.__moe.stepsLeft() === 0');
        await page.screenshot({ path: `${OUT}/${id}-${size.name}-thing.png` });
        await call(page, 'peek', null);
        await call(page, 'resume');
      }
      await call(page, 'setInput', { power: aim.power, angle: aim.angle });
      await call(page, 'tap');
      await page.waitForTimeout(300);
      await call(page, 'tap');
      await wait(page, "window.__moe?.phase() === 'flight'");
      const early = aim.tick < 240;
      const twoSeconds = async (): Promise<void> => {
        await wait(page, 'window.__moe.tick() >= 240');
        await call(page, 'pause');
        await page.screenshot({ path: `${OUT}/${id}-${size.name}-2s.png` });
        await call(page, 'resume');
      };
      if (!early) await twoSeconds();
      if (Number.isFinite(aim.tick)) {
        // Three frames of the hero moment: the approach (0.25 s of sim before), the contact, and 0.4 s after it.
        await call(page, 'pauseBefore', 'hero', 30);
        await wait(page, 'window.__moe.paused()', 90000);
        await page.screenshot({ path: `${OUT}/${id}-${size.name}-approach.png` });
        await call(page, 'pauseBefore', 'hero', 0);
        await call(page, 'resume');
        await wait(page, 'window.__moe.paused()', 30000);
        await call(page, 'step', 3);
        await wait(page, 'window.__moe.stepsLeft() === 0');
        await page.screenshot({ path: `${OUT}/${id}-${size.name}-contact.png` });
        await call(page, 'step', 24);
        await wait(page, 'window.__moe.stepsLeft() === 0');
        await page.screenshot({ path: `${OUT}/${id}-${size.name}-after.png` });
        await call(page, 'resume');
      }
      if (early) await twoSeconds();
      // The end card.
      await wait(page, "window.__moe?.phase() === 'landed'", 120000);
      await page.waitForTimeout(2600);
      await page.screenshot({ path: `${OUT}/${id}-${size.name}-end.png` });
      console.log(`  ${size.name}: errors: ${errors.length === 0 ? 'none' : errors.slice(0, 3).join(' | ')}`);
      await ctx.close();
    }
  }
  await browser.close();
}

void main();
