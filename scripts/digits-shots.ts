/* global window, document -- these callbacks run inside the browser page. */
/**
 * Big distances on every surface (digits): one throw is moved to about D metres (window.__moe.setMotion) past two
 * other players' signs at 4 or 5 digits (window.__moe.setOthers), and captured in flight (readout, posts, signs, edge
 * markers), at the stop (callout), on the end card, and on the result card (window.__moe.showResult). Prints the share
 * line and any element of the card wider than the viewport.
 * Needs a dev server on 5174. Run: npx tsx scripts/digits-shots.ts <label> [D,D,...] [WxH@dpr,...]
 * Writes ~/Desktop/ThrowTheKnight-assets/digits-<label>/.
 */
import { mkdirSync } from 'node:fs';
import { chromium, type Page } from 'playwright';
import { group1 } from '../src/shared/format';

const BASE = process.env.DIGITS_URL ?? 'http://localhost:5174/game.html';
// DIGITS_OUT: the output folder (default ~/Desktop/ThrowTheKnight-assets/digits-<label>).
const LABEL = process.argv[2] ?? 'before';
const DISTS = (process.argv[3] ?? '2452.8,9999.9,12345.6,99999.9').split(',').map(Number);
const VIEWS = (process.argv[4] ?? '375x667@3,390x664@3,320x568@3,1280x800@2').split(',').map((v) => {
  const [wh, dpr] = v.split('@');
  const [w, h] = (wh ?? '').split('x').map(Number);
  return { w: w ?? 390, h: h ?? 664, dpr: Number(dpr ?? 3) };
});
const OUT = process.env.DIGITS_OUT ?? `${process.env.HOME}/Desktop/ThrowTheKnight-assets/digits-${LABEL}`;

const ev = <T>(page: Page, f: string): Promise<T> => page.evaluate(f) as Promise<T>;
async function wait(page: Page, cond: string, ms: number): Promise<boolean> {
  try {
    await page.waitForFunction(cond, null, { timeout: ms, polling: 100 });
    return true;
  } catch {
    return false;
  }
}

/** Elements under the HUD root whose box leaves the viewport, or text that overflows its own box. */
const OVERFLOW = `(() => {
  const out = [];
  const W = window.innerWidth, H = window.innerHeight;
  for (const e of document.querySelectorAll('#hud .ue *, #hud .uc *, #hud .ue, #hud .uc')) {
    const r = e.getBoundingClientRect();
    if (r.width === 0 || r.height === 0) continue;
    const cs = getComputedStyle(e);
    if (cs.visibility === 'hidden' || cs.display === 'none' || Number(cs.opacity) === 0) continue;
    const cls = (e.className && e.className.baseVal === undefined ? e.className : e.tagName) + '';
    if (r.left < -0.5 || r.right > W + 0.5 || r.top < -0.5 || r.bottom > H + 0.5) out.push('off ' + cls + ' ' + [r.left, r.top, r.right, r.bottom].map(Math.round).join(','));
    if (e.scrollWidth > e.clientWidth + 1 && e.clientWidth > 0 && cs.overflow !== 'visible' && e.children.length === 0) out.push('clip ' + cls);
  }
  return out.slice(0, 12);
})()`;

async function run(view: { w: number; h: number; dpr: number }, D: number): Promise<void> {
  const tag = `${view.w}x${view.h}-${D}`;
  const browser = await chromium.launch({ channel: 'chromium', args: ['--enable-gpu', '--ignore-gpu-blocklist', '--use-angle=metal'] });
  const phone = view.w < 700;
  const ctx = await browser.newContext({ viewport: { width: view.w, height: view.h }, deviceScaleFactor: view.dpr, hasTouch: phone, isMobile: phone });
  await ctx.addInitScript(() => {
    try {
      localStorage.setItem('moe:throws', '20');
      localStorage.setItem('moe:tutorial', '1');
    } catch {
      /* private mode */
    }
  });
  const page = await ctx.newPage();
  page.on('pageerror', (e) => console.log(tag, 'pageerror', String(e)));
  await page.goto(`${BASE}?nostart&day=2026-11-25`);
  await wait(page, "performance.getEntriesByName('moe:ready').length > 0 && window.__moe !== undefined", 60000);
  // Two players' signs just before the stop, and one far behind (an edge tab), with long names.
  await ev(page, `window.__moe.setOthers([{ name: 'CatapultCarla_99', distance: ${D - 35}, rank: 1 }, { name: 'sir_flingsalot', distance: ${D - 12}, rank: 2 }, { name: 'tiny', distance: ${D + 3}, rank: 4 }])`);
  await ev(page, 'window.__moe.setInput({ power: 1000, angle: 420 })');
  await wait(page, "window.__moe.phase() === 'angle'", 20000);
  await ev(page, 'window.__moe.tap()');
  await wait(page, "window.__moe.phase() === 'power'", 10000);
  await ev(page, 'window.__moe.tap()');
  await wait(page, "window.__moe.phase() === 'flight'", 10000);
  await page.waitForTimeout(1200);
  await ev(page, `window.__moe.setMotion({ x: ${D - 75}, y: 14, vx: 22, vy: 3 })`);
  // DIGITS_STARS: the star counter's total (it shows for 2 s after a change), to test a wide count beside the readout.
  if (process.env.DIGITS_STARS !== undefined) await ev(page, `window.__moe.setDayStars(${Number(process.env.DIGITS_STARS)})`);
  await page.waitForTimeout(900);
  await page.screenshot({ path: `${OUT}/${tag}-1flight.png` });
  await page.waitForTimeout(1300);
  await page.screenshot({ path: `${OUT}/${tag}-2flight.png` });
  await wait(page, "window.__moe.phase() === 'landed'", 40000);
  await page.waitForTimeout(500);
  await page.screenshot({ path: `${OUT}/${tag}-3stop.png` });
  const card = await wait(page, "document.querySelector('.ue:not(.ue-wait)') !== null", 20000);
  await page.waitForTimeout(1400);
  await page.screenshot({ path: `${OUT}/${tag}-4end.png` });
  const endOver = await ev<string[]>(page, OVERFLOW);
  const shown = await ev<number[]>(page, 'window.__moe.distances()');
  // The result card for a day whose throws are all this big.
  await ev(page, `window.__moe.showResult([${D}, ${D * 0.91}, ${D * 0.72}, ${D * 0.999}, ${D * 0.5}])`);
  await page.waitForTimeout(5000);
  await page.screenshot({ path: `${OUT}/${tag}-5result.png` });
  const resOver = await ev<string[]>(page, OVERFLOW);
  // The share line's number, as result.ts shareLine writes it (shareCard.ts, on another branch, may change it).
  const share = `${group1(D)} m`;
  // Practice after that day: the aim's "Practice · beat" tag, then the "to beat" line under the readout in flight.
  let practice = false;
  try {
    await page.getByRole('button', { name: 'Practice' }).click({ force: true, timeout: 5000 });
    practice = await wait(page, "window.__moe.phase() === 'angle'", 20000);
    await page.waitForTimeout(800);
    await page.screenshot({ path: `${OUT}/${tag}-6practice.png` });
    await ev(page, 'window.__moe.tap()');
    await wait(page, "window.__moe.phase() === 'power'", 10000);
    await ev(page, 'window.__moe.tap()');
    await wait(page, "window.__moe.phase() === 'flight'", 10000);
    await page.waitForTimeout(1200);
    await ev(page, `window.__moe.setMotion({ x: ${D - 95}, y: 14, vx: 22, vy: 3 })`);
    await page.waitForTimeout(900);
    await page.screenshot({ path: `${OUT}/${tag}-7practice.png` });
  } catch (e) {
    console.log(tag, 'practice failed', String(e).slice(0, 120));
  }
  console.log(tag, JSON.stringify({ card, shown, endOver, resOver, share, practice }));
  await browser.close();
}

async function main(): Promise<void> {
  mkdirSync(OUT, { recursive: true });
  for (const v of VIEWS) for (const d of DISTS) await run(v, d);
}

void main();
