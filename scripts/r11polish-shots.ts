/* global window -- these callbacks run inside the browser page. */
/**
 * r11polish captures in full Chromium (DPR 3): the big-word lane crossfade frame by frame on King's Day (the hero word
 * "ROYAL CROWN!" over the launch ribbon and the combo word), the aim screen's flier toast at 375 x 667 and 390 x 664,
 * and the zone gate signs in flight.
 * Needs a dev server: npm run dev:local -- --port 5191 --strictPort.
 * Run: npx tsx scripts/r11polish-shots.ts [fade|aim|gate ...]   (R11_URL, R11_OUT override the address and the folder)
 */
import { mkdirSync } from 'node:fs';
import { chromium, type Browser, type Page } from 'playwright';
import { generateField, simulate } from '../src/shared/sim/index';
import { twistForDay, type TwistId } from '../src/shared/sim/twist';
import { createState, step } from '../src/shared/sim/sim';
import { LAUNCH } from '../src/shared/sim/tuning';
import { dayZones } from '../src/shared/sim/zones';

const BASE = process.env.R11_URL ?? 'http://localhost:5191';
const OUT = process.env.R11_OUT ?? 'docs/shots/r11polish';
const SIZES = [
  { name: '390', width: 390, height: 664 },
  { name: '375', width: 375, height: 667 },
];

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

async function open(browser: Browser, size: (typeof SIZES)[number], url: string, tutorialDone = true): Promise<{ page: Page; close: () => Promise<void>; errors: string[] }> {
  const ctx = await browser.newContext({ viewport: { width: size.width, height: size.height }, deviceScaleFactor: 3, hasTouch: true });
  if (tutorialDone) await ctx.addInitScript(() => localStorage.setItem('moe:tutorial', 'done'));
  // Keep the WebGL buffer after each frame, so a canvas grab in any animation frame sees the last drawn frame.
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

/**
 * The lane crossfade in real time: a canvas grab on every animation frame for 900 ms around the hero word, so a frame
 * with an old box and no word cannot hide between steps. Saved as a strip of lane crops.
 */
async function fade(browser: Browser): Promise<void> {
  const day = dayOf('kingsDay');
  const aim = heroInputs(day);
  if (aim === null) throw new Error('no hero aim');
  for (const size of SIZES) {
    const { page, close, errors } = await open(browser, size, `${BASE}/game.html?day=${day}&nostart`);
    await launch(page, aim.power, aim.angle);
    await call(page, 'pauseBefore', 'hero', 0);
    await wait(page, 'window.__moe.paused()', 60000);
    // Grab the canvas on each frame from here (WebGL: copy in the same frame the scene drew).
    await page.evaluate(`{
      window.__grabs = [];
      const cv = document.querySelector('canvas');
      const off = document.createElement('canvas');
      const t0 = performance.now();
      const tick = () => {
        if (performance.now() - t0 > 1400) return;
        const H = cv.height;
        const y0 = Math.round(H * 0.18);
        const h = Math.round(H * 0.32);
        off.width = Math.round(cv.width / 2);
        off.height = Math.round(h / 2);
        off.getContext('2d').drawImage(cv, 0, y0, cv.width, h, 0, 0, off.width, off.height);
        window.__grabs.push(off.toDataURL('image/png'));
        requestAnimationFrame(tick);
      };
      requestAnimationFrame(tick);
    }`);
    await call(page, 'resume');
    await page.waitForTimeout(1600);
    const grabs = (await page.evaluate(() => (window as unknown as { __grabs: string[] }).__grabs)) as string[];
    // One strip: every second frame stacked.
    const html = `<body style="margin:0;background:#000">${grabs.filter((_, i) => i % 2 === 0).map((g, i) => `<div style="display:inline-block;position:relative"><img src="${g}" style="display:block;width:300px"><span style="position:absolute;left:2px;top:0;color:#f0f;font:10px monospace">${i * 2}</span></div>`).join('')}</body>`;
    const sp = await page.context().newPage();
    await sp.setViewportSize({ width: 1200, height: 800 });
    await sp.setContent(html);
    await sp.screenshot({ path: `${OUT}/fade-${size.name}-strip.png`, fullPage: true });
    console.log(`fade ${size.name}: ${grabs.length} frames, errors ${errors.length === 0 ? 'none' : errors.slice(0, 3).join(' | ')}`);
    await close();
  }
}

/** The aim screen with a guest flier picked: the "Try the X this throw!" toast against the Today card and the charges. */
async function aimToast(browser: Browser): Promise<void> {
  const day = dayOf('kingsDay');
  for (const size of SIZES) {
    const { page, close, errors } = await open(browser, size, `${BASE}/game.html?day=${day}&nostart`);
    await wait(page, "window.__moe !== undefined && window.__moe?.phase() === 'angle'");
    // The second throw's aim screen (the shot REVIEW-11 flagged): a quick no-tap throw, then again.
    await launch(page, 600, 300);
    await wait(page, "window.__moe?.phase() === 'landed'", 120000);
    await page.waitForTimeout(2600);
    await call(page, 'again');
    await wait(page, "window.__moe?.phase() === 'angle'");
    const t0 = Date.now();
    for (const ms of [300, 1200, 2400, 4000]) {
      await page.waitForTimeout(Math.max(0, ms - (Date.now() - t0)));
      await page.screenshot({ path: `${OUT}/aim2-${size.name}-${ms}.png` });
    }
    console.log(`aim ${size.name}: errors ${errors.length === 0 ? 'none' : errors.slice(0, 3).join(' | ')}`);
    await close();
  }
}

/**
 * Zone gate signs in flight on two theme days: a real no-tap throw paused 0.4 s before and at each gate the knight
 * passes (the sign must read solid unless he is right at it), plus one with the camera held at each gate (peek).
 */
async function gates(browser: Browser): Promise<void> {
  const size = SIZES[0]!;
  for (const id of ['kingsDay', 'giantDay'] as TwistId[]) {
    const day = dayOf(id);
    const field = generateField(day);
    const aim = heroInputs(day) ?? { power: 960, angle: 400 };
    const st = createState({ day, flier: 'knight', ...aim, inputs: [] }, field);
    const zones = dayZones(day, field.length).slice(1);
    const cross: { name: string; tick: number }[] = [];
    let zi = 0;
    while (!st.atRest && zi < zones.length) {
      step(st, { input: null });
      const z = zones[zi]!;
      if (st.x >= LAUNCH.x + z.startM) {
        cross.push({ name: z.name.replace(/\W+/g, ''), tick: st.tick });
        zi++;
      }
    }
    const { page, close, errors } = await open(browser, size, `${BASE}/game.html?day=${day}&nostart`);
    await launch(page, aim.power, aim.angle);
    for (const c of cross.slice(0, 4))
      for (const [tag, dt] of [['a', -48], ['b', 0]] as const) {
        if (!(await wait(page, `window.__moe.tick() >= ${c.tick + dt - 2}`, 60000))) break;
        await call(page, 'pause');
        await page.screenshot({ path: `${OUT}/gate-${id}-${c.name}-${tag}.png` });
        await call(page, 'resume');
      }
    console.log(`gates ${id} ${cross.map((c) => `${c.name}@${c.tick}`).join(' ')}: errors ${errors.length === 0 ? 'none' : errors.slice(0, 3).join(' | ')}`);
    await close();
  }
}

async function main(): Promise<void> {
  mkdirSync(OUT, { recursive: true });
  const only = process.argv.slice(2);
  const want = (k: string): boolean => only.length === 0 || only.includes(k);
  const browser = await chromium.launch({ channel: 'chromium', headless: true, args: ['--enable-gpu', '--ignore-gpu-blocklist', '--use-angle=metal'] });
  if (want('fade')) await fade(browser);
  if (want('aim')) await aimToast(browser);
  if (want('gate')) await gates(browser);
  await browser.close();
}

void main();
