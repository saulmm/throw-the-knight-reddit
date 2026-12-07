/* global window -- these callbacks run inside the browser page. */
/**
 * Captures for the polish3 pass at 390 x 844 in full Chromium: each trait puff with its word on a first throw
 * (?flier=pig|jester|monk). Needs a dev server: npm run dev:local -- --port 5199.
 * Run: npx tsx scripts/polish3-shots.ts [pig jester monk]   (P3_URL overrides the address)
 * Writes docs/shots/polish3/trait-<flier>.png.
 * `pause`: two throws for a new player; logs each landed pause (stop to next aim) and writes landed-throw2.png
 * 2.0 s after the second stop.
 * `combo`: steps the demos ?demo=fever and ?demo=combo8 frame by frame while a combo label shows, counts frames
 * where its box meets a bomb or a post board, and writes combo-<demo>-<n>.png on frames with a board or bomb near it.
 */
import { mkdirSync } from 'node:fs';
import { chromium, type Page } from 'playwright';

const BASE = process.env.P3_URL ?? 'http://localhost:5199/game.html';
const OUT = 'docs/shots/polish3';

async function wait(page: Page, cond: string, timeout = 60000): Promise<boolean> {
  try {
    await page.waitForFunction(cond, undefined, { timeout, polling: 'raf' });
    return true;
  } catch {
    return false;
  }
}

const call = (page: Page, fn: string, ...args: unknown[]): Promise<unknown> =>
  page.evaluate(([f, a]) => ((window as unknown as { __moe: Record<string, (...x: unknown[]) => unknown> }).__moe[f as string] ?? (() => null))(...(a as unknown[])), [fn, args] as const);

async function main(): Promise<void> {
  mkdirSync(OUT, { recursive: true });
  const args = process.argv.slice(2);
  const fliers = (args.length > 0 ? args : ['pig', 'jester', 'monk']).filter((a) => a !== 'pause' && a !== 'combo');
  const browser = await chromium.launch({ channel: 'chromium', headless: true, args: ['--enable-gpu', '--ignore-gpu-blocklist', '--use-angle=metal'] });
  const errors: string[] = [];
  for (const id of fliers) {
    const page = await browser.newPage({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2 });
    page.on('pageerror', (e) => errors.push(`${id}: ${String(e)}`));
    await page.addInitScript(() => window.localStorage.setItem('moe:throws', '0'));
    await page.goto(`${BASE}?nostart&flier=${id}&day=2026-11-18`);
    await wait(page, "window.__moe !== undefined && window.__moe?.phase() === 'angle'");
    await page.waitForTimeout(900);
    await call(page, 'setInput', { power: 960, angle: 420 });
    await call(page, 'tap');
    await page.waitForTimeout(400);
    await call(page, 'tap');
    await wait(page, "window.__moe?.phase() === 'flight'");
    const ok = await wait(page, 'window.__moe.traitFired() !== null', 40000);
    // A beat into the puff, so the ring has opened and the word has popped.
    await page.waitForTimeout(170);
    await call(page, 'pause');
    await page.waitForTimeout(100);
    await page.screenshot({ path: `${OUT}/trait-${id}.png` });
    console.log(id, ok ? JSON.stringify(await call(page, 'traitFired')) : 'no trait fired');
    await page.close();
  }
  if (args.length === 0 || args.includes('pause')) {
    const page = await browser.newPage({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2 });
    page.on('pageerror', (e) => errors.push(`pause: ${String(e)}`));
    await page.addInitScript(() => window.localStorage.setItem('moe:throws', '0'));
    await page.goto(`${BASE}?nostart&day=2026-11-18`);
    await wait(page, "window.__moe !== undefined && window.__moe?.phase() === 'angle'");
    for (let n = 1; n <= 2; n++) {
      await page.waitForTimeout(900);
      await call(page, 'setInput', { power: 700, angle: 420 });
      await call(page, 'tap');
      await page.waitForTimeout(400);
      await call(page, 'tap');
      await wait(page, "window.__moe?.phase() === 'flight'");
      await wait(page, "window.__moe?.phase() === 'landed'", 90000);
      const t0 = Date.now();
      if (n === 2) {
        await page.waitForTimeout(2000);
        await page.screenshot({ path: `${OUT}/landed-throw2.png` });
      }
      await wait(page, "window.__moe?.phase() === 'angle'", 20000);
      console.log(`throw ${n}: landed pause ${((Date.now() - t0) / 1000).toFixed(2)} s`);
    }
    await page.close();
  }
  if (args.length === 0 || args.includes('combo'))
    for (const demo of ['fever', 'combo8']) {
      const page = await browser.newPage({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2 });
      page.on('pageerror', (e) => errors.push(`${demo}: ${String(e)}`));
      await page.goto(`${BASE}?nostart&demo=${demo}`);
      await wait(page, "window.__moe !== undefined && window.__moe?.phase() === 'flight'");
      await wait(page, 'window.__moe.combo().combo >= 2', 60000);
      await call(page, 'pause');
      type Box = { l: number; r: number; t: number; b: number };
      type Info = { c: { x: number; y: number; w: number; h: number } | null; s: Box[]; b: Box[] };
      let frames = 0;
      let hits = 0;
      let shots = 0;
      let lastShot = -99;
      for (let i = 0; i < 2400 && shots < 4; i++) {
        await call(page, 'step', 1);
        await wait(page, 'window.__moe.stepsLeft() === 0', 5000);
        const phase = await call(page, 'phase');
        if (phase !== 'flight') break;
        const info = (await call(page, 'comboBox')) as Info;
        const c = info.c;
        if (c === null) continue;
        frames++;
        const meets = (b: Box, m: number): boolean => b.r > c.x - m && b.l < c.x + c.w + m && b.b > c.y - m && b.t < c.y + c.h + m;
        if ([...info.s, ...info.b].some((b) => meets(b, 0))) hits++;
        // Something within 40 px of the label: worth a look.
        if (i - lastShot > 20 && [...info.s, ...info.b].some((b) => meets(b, 40))) {
          lastShot = i;
          await page.screenshot({ path: `${OUT}/combo-${demo}-${shots++}.png` });
        }
      }
      console.log(`${demo}: ${frames} frames with a combo label, ${hits} meet a bomb or a board, ${shots} captures`);
      await page.close();
    }
  await browser.close();
  console.log(errors.length === 0 ? 'no page errors' : errors.join('\n'));
}

void main();
