/* global window -- these callbacks run inside the browser page. */
/**
 * REVIEW-13 client fixes (#2, #3, #4, #10), captured in full Chromium (DPR 3) at 390 x 664 with touch taps:
 * - mash: taps on BOOST every 90 ms from the launch (no boost in the first 0.6 s; the button fills in), then taps at
 *   zero charges (the soft shake and the dim);
 * - lazy: three throws that tap only when SAVE! asks (at most two prompts a throw, each within 3 s of the stop), with a
 *   contact sheet of each ending (one label over the knight at a time);
 * - perfect: a BOOST just before a set piece (PERFECT! FULL POWER!);
 * - card: a "when slow" throw with several boosts and its end card ("Your boosts: +N m · best +M m").
 * Needs a dev server: npm run dev:local -- --port 5215 --strictPort.
 * Run: npx tsx scripts/r13a-shots.ts [mash|lazy|perfect|card ...]   (R13_URL, R13_OUT override)
 */
import { mkdirSync } from 'node:fs';
import { homedir } from 'node:os';
import { chromium, type Browser, type Page } from 'playwright';
import { generateField, simulate } from '../src/shared/sim/index';
import type { SimEvent } from '../src/shared/sim/types';
import { LAUNCH } from '../src/shared/sim/tuning';

const BASE = process.env.R13_URL ?? 'http://localhost:5215';
const OUT = process.env.R13_OUT ?? `${homedir()}/Desktop/ThrowTheKnight-assets/r13a`;
const SIZE = { width: 390, height: 664 };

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

async function open(browser: Browser, url: string, store: Record<string, string> = { 'moe:tutorial': 'done', 'moe:throws': '20' }): Promise<{ page: Page; close: () => Promise<void>; errors: string[] }> {
  const ctx = await browser.newContext({ viewport: SIZE, deviceScaleFactor: 3, hasTouch: true, isMobile: true });
  await ctx.addInitScript(`for (const [k, v] of Object.entries(${JSON.stringify(store)})) localStorage.setItem(k, v);`);
  await ctx.addInitScript(`{
    const get = HTMLCanvasElement.prototype.getContext;
    HTMLCanvasElement.prototype.getContext = function (type, attrs) {
      return get.call(this, type, type.startsWith('webgl') ? { ...(attrs || {}), preserveDrawingBuffer: true } : attrs);
    };
  }`);
  const page = await ctx.newPage();
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(String(e)));
  await page.goto(url);
  return { page, close: () => ctx.close(), errors };
}

/** A real touch tap on the BOOST button's centre. */
async function tapBoost(page: Page): Promise<void> {
  const r = (await page.evaluate("(() => { const b = document.querySelector('#hud .push-meter'); if (!b || b.hidden) return null; const r = b.getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2 }; })()")) as { x: number; y: number } | null;
  if (r !== null) await page.touchscreen.tap(r.x, r.y);
}

async function sheet(page: Page, files: string[], out: string): Promise<void> {
  const { readFileSync } = await import('node:fs');
  const html = `<body style="margin:0;background:#222">${files.map((f, i) => `<div style="display:inline-block;position:relative;margin:2px"><img src="data:image/png;base64,${readFileSync(f).toString('base64')}" style="display:block;width:195px"><span style="position:absolute;left:3px;top:0;color:#f0f;font:12px monospace">${i}</span></div>`).join('')}</body>`;
  const sp = await page.context().newPage();
  await sp.setViewportSize({ width: 1215, height: 800 });
  await sp.setContent(html);
  await sp.screenshot({ path: out, fullPage: true });
  await sp.close();
}

async function mash(browser: Browser): Promise<void> {
  const { page, close, errors } = await open(browser, `${BASE}/game.html?day=2026-11-27&nostart`);
  await launch(page, 820, 420);
  const t0 = Date.now();
  const shots: [number, boolean][] = [
    [120, false],
    [330, false],
    [700, false],
  ];
  const real: number[] = [];
  let refillShot = 0;
  while (Date.now() - t0 < 2200) {
    const ms = Date.now() - t0;
    const s = shots.find((x) => !x[1] && ms >= x[0]);
    if (s !== undefined) {
      s[1] = true;
      await page.screenshot({ path: `${OUT}/mash-${s[0]}ms.png` });
    }
    await tapBoost(page);
    const n = ((await call(page, 'inputs')) as unknown[]).length;
    if (n > real.length) {
      real.push(ms);
      if (n === 1) refillShot = ms + 150;
    }
    if (refillShot > 0 && ms >= refillShot) {
      refillShot = -1;
      await page.screenshot({ path: `${OUT}/mash-refill.png` });
    }
    await page.waitForTimeout(90);
  }
  console.log(`mash: boosts at real ms after flight start ${real.join(', ')}`);
  const inputs = (await call(page, 'inputs')) as { tick: number; kind: string }[];
  const charges = await call(page, 'charges');
  console.log(`mash: boosts at ticks ${inputs.map((i) => i.tick).join(', ')} (sim s ${inputs.map((i) => (i.tick / 120).toFixed(2)).join(', ')}), charges now ${String(charges)}`);
  // At zero charges: one tap, then the shake and the dim.
  if (charges === 0) {
    await page.waitForTimeout(600);
    await tapBoost(page);
    await page.waitForTimeout(40);
    await page.screenshot({ path: `${OUT}/mash-empty-40ms.png` });
    const cls = await page.evaluate("document.querySelector('#hud .push-meter').className");
    console.log(`empty tap: button class "${String(cls)}"`);
  }
  console.log(`mash errors: ${errors.length === 0 ? 'none' : errors.slice(0, 3).join(' | ')}`);
  await close();
}

/** Plays one throw: `style` lazy (tap only on SAVE!) or slow (tap under 14 m/s, at most every 1.2 s). Ending frames go to a sheet. */
async function play(page: Page, tag: string, style: 'lazy' | 'slow'): Promise<{ prompts: number[]; dist: unknown; lines: unknown }> {
  const prompts: number[] = [];
  let was = false;
  let lastTap = 0;
  const frames: string[] = [];
  let lastShot = 0;
  for (let i = 0; i < 4000; i++) {
    const ph = await call(page, 'phase');
    if (ph !== 'flight') break;
    const st = (await page.evaluate('window.__finale?.state()')) as { save: boolean; active: boolean } | undefined;
    const m = (await call(page, 'motion')) as { vx: number; grounded: boolean };
    const sim = (await call(page, 'simState')) as { state: { x: number } } | null;
    const save = st?.save === true;
    if (save && !was) prompts.push(Math.round((sim?.state.x ?? 0) - LAUNCH.x));
    was = save;
    const now = Date.now();
    if (style === 'lazy' && save && now - lastTap > 1200) {
      await page.waitForTimeout(300);
      await tapBoost(page);
      lastTap = now;
    }
    if (style === 'slow' && Math.abs(m.vx) < 14 && now - lastTap > 1200 && (await call(page, 'charges')) !== 0) {
      await tapBoost(page);
      lastTap = now;
    }
    if (m.grounded && Math.abs(m.vx) < 9 && now - lastShot > 300 && frames.length < 30) {
      lastShot = now;
      const f = `${OUT}/${tag}-f${String(frames.length).padStart(2, '0')}.png`;
      await page.screenshot({ path: f });
      frames.push(f);
    }
    await page.waitForTimeout(40);
  }
  await wait(page, "window.__moe?.phase() === 'landed'", 60000);
  await page.waitForTimeout(1200);
  frames.push(`${OUT}/${tag}-land.png`);
  await page.screenshot({ path: frames[frames.length - 1]! });
  await page.waitForTimeout(3500);
  await page.screenshot({ path: `${OUT}/${tag}-card.png` });
  const lines = await page.evaluate("[...document.querySelectorAll('.ue [data-pri]')].map((e) => e.textContent)");
  const ds = (await call(page, 'distances')) as number[];
  await sheet(page, frames.slice(-24), `${OUT}/${tag}-sheet.png`);
  return { prompts, dist: ds[ds.length - 1], lines };
}

async function lazy(browser: Browser): Promise<void> {
  const runs: [string, number, number][] = [
    ['2026-11-27', 760, 380],
    ['2026-11-30', 900, 450],
    ['2026-12-09', 640, 330],
  ];
  for (const [day, power, angle] of runs) {
    const { page, close, errors } = await open(browser, `${BASE}/game.html?day=${day}&nostart`);
    await launch(page, power, angle);
    const r = await play(page, `lazy-${day}`, 'lazy');
    console.log(`lazy ${day}: SAVE! prompts at sim x ${r.prompts.join(', ') || 'none'} (${r.prompts.length}); distance ${String(r.dist)}; card ${JSON.stringify(r.lines)}; errors ${errors.length === 0 ? 'none' : errors.slice(0, 2).join(' | ')}`);
    await close();
  }
}

async function card(browser: Browser): Promise<void> {
  for (const [day, power, angle] of [
    ['2026-12-04', 880, 420],
    ['2026-11-27', 940, 470],
  ] as const) {
    const { page, close, errors } = await open(browser, `${BASE}/game.html?day=${day}&nostart`);
    await launch(page, power, angle);
    const r = await play(page, `slow-${day}`, 'slow');
    const inputs = (await call(page, 'inputs')) as unknown[];
    console.log(`slow ${day}: ${inputs.length} boosts, prompts ${r.prompts.length}, distance ${String(r.dist)}; card ${JSON.stringify(r.lines)}; errors ${errors.length === 0 ? 'none' : errors.slice(0, 2).join(' | ')}`);
    await close();
  }
}

const KICKS = new Set(['hero', 'vent', 'mirror', 'lava', 'windmill', 'towerRing', 'padBounce', 'bellRing', 'cannonFire', 'creature']);

function kickAim(day: string): { power: number; angle: number; type: string } | null {
  const field = generateField(day);
  for (let power = 600; power <= 1000; power += 20)
    for (let angle = 280; angle <= 560; angle += 20) {
      const rec = { day, flier: 'knight' as const, power, angle, inputs: [] };
      const r = simulate(rec, field);
      const k = r.events.find((e: SimEvent) => KICKS.has(e.type) && e.tick >= 180);
      if (k === undefined || r.events.some((e: SimEvent) => e.type === 'blast' && e.tick < k.tick && e.tick > k.tick - 40)) continue;
      const t = simulate({ ...rec, inputs: [{ tick: k.tick - 40, kind: 'flap' as const }] }, field);
      if (t.events.some((e: SimEvent) => e.type === k.type && Math.abs(e.tick - k.tick) < 60)) return { power, angle, type: k.type };
    }
  return null;
}

async function perfect(browser: Browser): Promise<void> {
  let day = '';
  let a: ReturnType<typeof kickAim> = null;
  for (let i = 0; i < 20 && a === null; i++) {
    day = new Date(Date.UTC(2026, 11, 1 + i)).toISOString().slice(0, 10);
    a = kickAim(day);
  }
  if (a === null) throw new Error('no kick aim');
  const { page, close, errors } = await open(browser, `${BASE}/game.html?day=${day}&nostart`);
  await launch(page, a.power, a.angle);
  await call(page, 'pauseBefore', a.type, 16);
  await wait(page, 'window.__moe.paused()', 60000);
  await call(page, 'tap');
  await call(page, 'step', 2);
  await page.waitForTimeout(300);
  console.log(`perfect: inputs after the tap ${JSON.stringify(await call(page, 'inputs'))}, tick ${String(await call(page, 'tick'))}`);
  await call(page, 'resume');
  for (const ms of [250, 550]) {
    await page.waitForTimeout(ms === 250 ? 250 : 300);
    await page.screenshot({ path: `${OUT}/perfect-${ms}ms.png` });
  }
  console.log(`perfect ${day} ${JSON.stringify(a)}: errors ${errors.length === 0 ? 'none' : errors.slice(0, 3).join(' | ')}`);
  await close();
}

const MODES: Record<string, (b: Browser) => Promise<void>> = { mash, lazy, perfect, card };

async function main(): Promise<void> {
  mkdirSync(OUT, { recursive: true });
  const want = process.argv.slice(2);
  const browser = await chromium.launch({ channel: 'chromium', headless: true, args: ['--enable-gpu', '--ignore-gpu-blocklist', '--use-angle=metal'] });
  try {
    for (const [k, f] of Object.entries(MODES)) if (want.length === 0 || want.includes(k)) await f(browser);
  } finally {
    await browser.close();
  }
}

void main();
