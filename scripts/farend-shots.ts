/* global window -- these callbacks run inside the browser page. */
/**
 * The far end of a long throw in flight (farend): one throw is moved to
 * FAREND_FROM metres (default 1650, before the Edge; window.__moe.setMotion)
 * and kicked on through the Edge, the Beyond bridge, the first loop, and the
 * second bridge into the second loop, to FAREND_TO. A capture every 2 s, and
 * every 0.4 s over the rim (2780 to 2960 m), at 390x664, DPR 3, full Chromium.
 * FAREND_PEEK=1 holds the view on the far gates instead; FAREND_RM=1 asks for
 * reduced motion. The moved throw fails the client replay check at its stop
 * (expected: the hook is for captures only).
 * Needs a dev server on 5174. Run: npx tsx scripts/farend-shots.ts <label> [day]
 * Writes ~/Desktop/ThrowTheKnight-assets/farend-<label>/.
 */
import { mkdirSync, writeFileSync } from 'node:fs';
import { chromium, type Page } from 'playwright';

const BASE = process.env.FAREND_URL ?? 'http://localhost:5174/game.html';
const LABEL = process.argv[2] ?? 'before';
const DAY = process.argv[3] ?? '2026-11-25';
const FROM = Number(process.env.FAREND_FROM ?? 1650);
const TO = Number(process.env.FAREND_TO ?? 7000);
const OUT = `${process.env.HOME}/Desktop/ThrowTheKnight-assets/farend-${LABEL}`;

const ev = <T>(page: Page, f: string): Promise<T> => page.evaluate(f) as Promise<T>;
async function wait(page: Page, cond: string, ms: number): Promise<boolean> {
  try {
    await page.waitForFunction(cond, null, { timeout: ms, polling: 200 });
    return true;
  } catch {
    return false;
  }
}

async function main(): Promise<void> {
  mkdirSync(OUT, { recursive: true });
  const browser = await chromium.launch({ channel: 'chromium', args: ['--enable-gpu', '--ignore-gpu-blocklist', '--use-angle=metal', '--autoplay-policy=no-user-gesture-required'] });
  const ctx = await browser.newContext({ viewport: { width: 390, height: 664 }, deviceScaleFactor: 3, hasTouch: true, isMobile: true, reducedMotion: process.env.FAREND_RM === undefined ? 'no-preference' : 'reduce' });
  await ctx.addInitScript(() => {
    try {
      localStorage.setItem('moe:throws', '20');
      localStorage.setItem('moe:tutorial', '1');
    } catch {
      /* private mode */
    }
  });
  const page = await ctx.newPage();
  const errors: string[] = [];
  page.on('pageerror', (e) => {
    errors.push(String(e));
    console.log('pageerror', String(e));
  });
  await page.goto(`${BASE}?nostart&day=${DAY}`);
  await wait(page, "performance.getEntriesByName('moe:ready').length > 0 && window.__moe !== undefined", 60000);
  if (process.env.FAREND_PEEK !== undefined) {
    // The gates: the view held on each far zone start (the Edge, the Beyond bridges, the loop's first zones).
    for (const m of [1800, 2800, 3405, 6000, 6605]) {
      await page.evaluate((mm) => (window as unknown as { __moe: { peek(m: number): void } }).__moe.peek(mm - 2), m);
      await page.waitForTimeout(2500);
      await page.screenshot({ path: `${OUT}/gate-${m}.png` });
    }
    await browser.close();
    return;
  }
  await page.evaluate(() => (window as unknown as { __moe: { setInput: (i: object) => void } }).__moe.setInput({ power: 1000, angle: 420 }));
  await wait(page, "window.__moe.phase() === 'angle'", 20000);
  await ev(page, 'window.__moe.tap()');
  await wait(page, "window.__moe.phase() === 'power'", 10000);
  await ev(page, 'window.__moe.tap()');
  await wait(page, "window.__moe.phase() === 'flight'", 10000);
  await page.waitForTimeout(1500);
  await ev(page, `window.__moe.setMotion({ x: ${FROM}, y: 25, vx: 45, vy: 8 })`);
  await page.waitForTimeout(1500);
  const log: string[] = [];
  let n = 0;
  let next = Date.now();
  let lastX = 0;
  let nextRim = 0;
  let still = Date.now();
  while ((await ev<string>(page, 'window.__moe.phase()')) === 'flight') {
    const st = await ev<{ x: number; y: number; vx: number; vy: number; grounded: boolean; tick: number; atRest: boolean }>(page, 'window.__moe.simState().state');
    if (Math.abs(st.x - lastX) > 0.01) {
      lastX = st.x;
      still = Date.now();
    } else if (Date.now() - still > 6000) {
      log.push(`stuck at ${st.x.toFixed(1)} tick=${st.tick} atRest=${st.atRest} phase=${await ev<string>(page, 'window.__moe.phase()')}`);
      break;
    }
    if (st.x < TO && (st.vx < 38 || (st.y < 6 && st.vy < 0) || st.grounded)) await ev(page, 'window.__moe.setMotion({ vx: 48, vy: 16 })');
    if (st.x > TO + 150) break;
    // The rim of the world (LOOP.start, 2800 m): the BEYOND! moment, a capture every 0.4 s.
    if (st.x > 2780 && st.x < 2960 && Date.now() >= nextRim) {
      nextRim = Date.now() + 400;
      await page.screenshot({ path: `${OUT}/rim-${Math.round(st.x)}m.png` });
    }
    if (Date.now() >= next) {
      next += 2000;
      const name = `${String(n++).padStart(3, '0')}-${Math.round(st.x)}m`;
      await page.screenshot({ path: `${OUT}/${name}.png` });
      const b = await ev<{ text: string }>(page, 'window.__moe.banner()');
      log.push(`${name} y=${st.y.toFixed(1)} banner=${b.text}`);
    }
    await page.waitForTimeout(150);
  }
  await page.waitForTimeout(2500);
  await page.screenshot({ path: `${OUT}/zz-end.png` });
  writeFileSync(`${OUT}/log.txt`, log.join('\n') + `\nerrors: ${errors.join(' | ')}\n`);
  console.log(log.join('\n'));
  console.log('errors', errors);
  await browser.close();
}
void main();
