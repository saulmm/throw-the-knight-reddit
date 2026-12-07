/* global window -- these callbacks run inside the browser page. */
/**
 * REVIEW-12 client fixes, captured in full Chromium (DPR 3) at 390 x 664 and 375 x 667:
 * - ribbon: every frame of the theme ribbon after the first launch, as strips (no ribbon without its word);
 * - aim: the second throw's aim screen (the theme mark clear of the flier cards);
 * - kite: the low sky with kites at a few places (no stray string);
 * - gate: a zone gate in view (the name with no box);
 * - armed: a BOOST before a set piece (the gold trail, FULL POWER!) and the first throw's unarmed one (the hint);
 * - ending: a plain ending with charges left (SAVE!, TAP!, the ring) and its end card ("2 boosts unused").
 * Needs a dev server: npm run dev:local -- --port 5197 --strictPort.
 * Run: npx tsx scripts/r12-shots.ts [ribbon|aim|kite|gate|armed|ending ...]   (R12_URL, R12_OUT override)
 */
import { mkdirSync } from 'node:fs';
import { homedir } from 'node:os';
import { chromium, type Browser, type Page } from 'playwright';
import { generateField, simulate } from '../src/shared/sim/index';
import { twistForDay } from '../src/shared/sim/twist';
import { ALT_BANDS, LAUNCH } from '../src/shared/sim/tuning';
import { dayZones } from '../src/shared/sim/zones';
import type { SimEvent } from '../src/shared/sim/types';

const BASE = process.env.R12_URL ?? 'http://localhost:5197';
const OUT = process.env.R12_OUT ?? `${homedir()}/Desktop/ThrowTheKnight-assets/r12client`;
const SIZES = [
  { name: '390', width: 390, height: 664 },
  { name: '375', width: 375, height: 667 },
];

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

async function open(browser: Browser, size: (typeof SIZES)[number], url: string, store: Record<string, string> = { 'moe:tutorial': 'done' }): Promise<{ page: Page; close: () => Promise<void>; errors: string[] }> {
  const ctx = await browser.newContext({ viewport: { width: size.width, height: size.height }, deviceScaleFactor: 3, hasTouch: true, isMobile: true });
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

/** Grabs a band of the canvas on every animation frame for `ms`, then saves every `every`-th frame as one strip. */
async function strip(page: Page, ms: number, y0: number, h: number, file: string, every = 2): Promise<number> {
  await page.evaluate(`{
    window.__grabs = [];
    const cv = document.querySelector('canvas');
    const off = document.createElement('canvas');
    const t0 = performance.now();
    const tick = () => {
      if (performance.now() - t0 > ${ms}) return;
      const H = cv.height;
      const top = Math.round(H * ${y0});
      const hh = Math.round(H * ${h});
      off.width = Math.round(cv.width / 3);
      off.height = Math.round(hh / 3);
      off.getContext('2d').drawImage(cv, 0, top, cv.width, hh, 0, 0, off.width, off.height);
      window.__grabs.push(off.toDataURL('image/png'));
      requestAnimationFrame(tick);
    };
    requestAnimationFrame(tick);
  }`);
  await page.waitForTimeout(ms + 200);
  const grabs = (await page.evaluate(() => (window as unknown as { __grabs: string[] }).__grabs)) as string[];
  const html = `<body style="margin:0;background:#000">${grabs
    .filter((_, i) => i % every === 0)
    .map((g, i) => `<div style="display:inline-block;position:relative;margin:1px"><img src="${g}" style="display:block;width:180px"><span style="position:absolute;left:2px;top:0;color:#f0f;font:10px monospace">${i * every}</span></div>`)
    .join('')}</body>`;
  const sp = await page.context().newPage();
  await sp.setViewportSize({ width: 1480, height: 800 });
  await sp.setContent(html);
  await sp.screenshot({ path: file, fullPage: true });
  await sp.close();
  return grabs.length;
}

function themeDay(): string {
  for (let i = 0; i < 40; i++) {
    const d = new Date(Date.UTC(2026, 11, 8 + i)).toISOString().slice(0, 10);
    if (twistForDay(d) !== null) return d;
  }
  return '2026-12-08';
}

async function ribbon(browser: Browser): Promise<void> {
  const day = themeDay();
  for (const size of SIZES) {
    const { page, close, errors } = await open(browser, size, `${BASE}/game.html?day=${day}&nostart`);
    await launch(page, 960, 420);
    // The theme ribbon comes 1.1 s after the launch.
    await page.waitForTimeout(900);
    const n = await strip(page, 2600, 0.15, 0.3, `${OUT}/ribbon-${size.name}-strip.png`, 2);
    console.log(`ribbon ${size.name} ${day}: ${n} frames, errors ${errors.length === 0 ? 'none' : errors.slice(0, 3).join(' | ')}`);
    await close();
  }
}

async function aim(browser: Browser): Promise<void> {
  const day = themeDay();
  for (const size of SIZES) {
    const { page, close, errors } = await open(browser, size, `${BASE}/game.html?day=${day}&nostart`);
    await launch(page, 500, 300);
    await wait(page, "window.__moe?.phase() === 'landed'", 120000);
    await page.waitForTimeout(2600);
    await call(page, 'again');
    await wait(page, "window.__moe?.phase() === 'angle'");
    await page.waitForTimeout(1500);
    await page.screenshot({ path: `${OUT}/aim2-${size.name}.png` });
    const boxes = (await page.evaluate(`({ mark: [...document.querySelectorAll('#hud .theme-mark:not([hidden])')].map((e) => e.getBoundingClientRect().toJSON()), fliers: [...document.querySelectorAll('#hud .fliers button')].map((e) => e.getBoundingClientRect().toJSON()) })`)) as { mark: DOMRect[]; fliers: DOMRect[] };
    const hit = boxes.mark.some((m) => boxes.fliers.some((f) => m.left < f.right && m.right > f.left && m.top < f.bottom && m.bottom > f.top));
    console.log(`aim ${size.name}: mark ${boxes.mark.map((m) => `${m.left.toFixed(0)},${m.top.toFixed(0)}`).join(' ')} overlaps cards: ${hit}; errors ${errors.length === 0 ? 'none' : errors.slice(0, 3).join(' | ')}`);
    await close();
  }
}

async function kite(browser: Browser): Promise<void> {
  const size = SIZES[0]!;
  const { page, close } = await open(browser, size, `${BASE}/game.html?day=2026-11-24&nostart`);
  await wait(page, "window.__moe !== undefined && window.__moe?.phase() === 'angle'");
  for (const m of [150, 260, 400, 520]) {
    for (const alt of [ALT_BANDS.low + 2, ALT_BANDS.low + 14]) {
      await call(page, 'peek', m, alt);
      await page.waitForTimeout(700);
      await page.screenshot({ path: `${OUT}/kite-${m}-${alt}.png` });
    }
  }
  console.log('kite: done');
  await close();
}

async function gate(browser: Browser): Promise<void> {
  const day = '2026-12-08';
  const zones = dayZones(day, generateField(day).length);
  for (const size of SIZES) {
    const { page, close } = await open(browser, size, `${BASE}/game.html?day=${day}&nostart`);
    await wait(page, "window.__moe !== undefined && window.__moe?.phase() === 'angle'");
    for (const z of zones.slice(1, 4)) {
      await call(page, 'peek', LAUNCH.x + z.startM - 12);
      await page.waitForTimeout(800);
      await page.screenshot({ path: `${OUT}/gate-${size.name}-${z.startM}.png` });
    }
    console.log(`gate ${size.name}: done`);
    await close();
  }
}

const KICKS = new Set(['hero', 'vent', 'mirror', 'lava', 'windmill', 'towerRing', 'padBounce', 'bellRing', 'cannonFire', 'creature']);

/** A no-tap aim whose throw meets a set piece after 1.5 s, still met with a tap 36 to 44 ticks before it. */
function kickAim(day: string): { power: number; angle: number; type: string } | null {
  const field = generateField(day);
  for (let power = 600; power <= 1000; power += 20)
    for (let angle = 280; angle <= 560; angle += 20) {
      const rec = { day, flier: 'knight' as const, power, angle, inputs: [] };
      const r = simulate(rec, field);
      const blasts = (e: SimEvent): boolean => e.type === 'blast';
      const k = r.events.find((e) => KICKS.has(e.type) && e.tick >= 180);
      if (k === undefined || r.events.some((e) => blasts(e) && e.tick < k.tick && e.tick > k.tick - 40)) continue;
      let ok = true;
      for (let off = 36; off <= 44 && ok; off++) {
        const t = simulate({ ...rec, inputs: [{ tick: k.tick - off, kind: 'flap' as const }] }, field);
        const hit = t.events.find((e) => e.type === k.type && Math.abs(e.tick - k.tick) < 60);
        ok = hit !== undefined && !t.events.some((e) => blasts(e) && e.tick >= k.tick - off && e.tick <= hit.tick);
      }
      if (ok) return { power, angle, type: k.type };
    }
  return null;
}

async function armed(browser: Browser): Promise<void> {
  let day = '';
  let a: ReturnType<typeof kickAim> = null;
  for (let i = 0; i < 20 && a === null; i++) {
    day = new Date(Date.UTC(2026, 11, 1 + i)).toISOString().slice(0, 10);
    a = kickAim(day);
  }
  if (a === null) throw new Error('no kick aim');
  console.log(`armed: ${day} ${JSON.stringify(a)}`);
  for (const size of SIZES) {
    // Armed: a later player (no hint), BOOST 12 ticks before the set piece.
    {
      const { page, close, errors } = await open(browser, size, `${BASE}/game.html?day=${day}&nostart`, { 'moe:tutorial': 'done', 'moe:throws': '20' });
      await launch(page, a.power, a.angle);
      await call(page, 'pauseBefore', a.type, 40);
      await wait(page, 'window.__moe.paused()', 60000);
      await call(page, 'tap');
      await call(page, 'step', 14);
      await page.waitForTimeout(400);
      await page.screenshot({ path: `${OUT}/armed-${size.name}-trail.png` });
      await call(page, 'resume');
      await page.waitForTimeout(250);
      await page.screenshot({ path: `${OUT}/armed-${size.name}-full1.png` });
      await page.waitForTimeout(350);
      await page.screenshot({ path: `${OUT}/armed-${size.name}-full2.png` });
      console.log(`armed ${size.name}: errors ${errors.length === 0 ? 'none' : errors.slice(0, 3).join(' | ')}`);
      await close();
    }
    // Unarmed on the first throw: the hint.
    {
      const { page, close, errors } = await open(browser, size, `${BASE}/game.html?day=${day}&nostart`);
      await launch(page, a.power, a.angle);
      await call(page, 'pauseBefore', a.type, 0);
      await wait(page, 'window.__moe.paused()', 60000);
      await call(page, 'resume');
      await page.waitForTimeout(400);
      await page.screenshot({ path: `${OUT}/hint-${size.name}-1.png` });
      await page.waitForTimeout(800);
      await page.screenshot({ path: `${OUT}/hint-${size.name}-2.png` });
      console.log(`hint ${size.name}: errors ${errors.length === 0 ? 'none' : errors.slice(0, 3).join(' | ')}`);
      await close();
    }
  }
}

async function ending(browser: Browser): Promise<void> {
  const day = '2026-11-26';
  for (const size of SIZES) {
    const { page, close, errors } = await open(browser, size, `${BASE}/game.html?day=${day}&nostart&ending=plain`, { 'moe:tutorial': 'done', 'moe:throws': '20' });
    await wait(page, "window.__moe !== undefined && window.__moe?.phase() === 'angle'");
    await page.waitForTimeout(600);
    await call(page, 'tap');
    await page.waitForTimeout(300);
    await call(page, 'tap');
    await wait(page, "window.__moe?.phase() === 'flight'");
    const saw = await wait(page, 'window.__finale?.state().save === true', 90000);
    await page.waitForTimeout(250);
    await page.screenshot({ path: `${OUT}/ending-${size.name}-tap1.png` });
    await page.waitForTimeout(500);
    await page.screenshot({ path: `${OUT}/ending-${size.name}-tap2.png` });
    await wait(page, "window.__moe?.phase() === 'landed'", 60000);
    await page.waitForTimeout(3500);
    await page.screenshot({ path: `${OUT}/ending-${size.name}-card.png` });
    const lines = await page.evaluate("[...document.querySelectorAll('.ue [data-pri]')].map((e) => e.textContent)");
    console.log(`ending ${size.name}: save ${saw}, lines ${JSON.stringify(lines)}, errors ${errors.length === 0 ? 'none' : errors.slice(0, 3).join(' | ')}`);
    await close();
  }
}

/** The gold trail alone: a BOOST in open air on the way down, then a few frames. */
async function trail(browser: Browser): Promise<void> {
  for (const size of SIZES) {
    const { page, close } = await open(browser, size, `${BASE}/game.html?day=2026-11-24&nostart`, { 'moe:tutorial': 'done', 'moe:throws': '20' });
    await launch(page, 700, 520);
    await page.waitForTimeout(2200);
    await call(page, 'pause');
    await call(page, 'tap');
    for (const n of [12, 24, 40]) {
      await call(page, 'step', n === 12 ? 12 : n === 24 ? 12 : 16);
      await page.waitForTimeout(300);
      await page.screenshot({ path: `${OUT}/trail-${size.name}-${n}.png` });
    }
    await close();
  }
  console.log('trail: done');
}

const MODES: Record<string, (b: Browser) => Promise<void>> = { ribbon, aim, kite, gate, armed, ending, trail };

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
