/* global window -- these callbacks run inside the browser page. */
/**
 * FRENZY (src/client/scene/frenzy.ts) in full Chromium on the GPU, written to docs/shots/frenzy/:
 * x10 (UNREAL! first), its start (the gold BOOST button and the FRENZY! word), a free push (the gold burst), and its last second.
 * Needs a dev server: npm run dev:local -- --port 5219.
 * Run: npx tsx scripts/frenzy-shots.ts [--reduced]
 */
import { mkdirSync, writeFileSync } from 'node:fs';
import { chromium, type Page } from 'playwright';

const URL = process.env.SHOTS_URL ?? 'http://localhost:5219/game.html';
const OUT = process.env.SHOTS_OUT ?? 'docs/shots/frenzy';
const reduced = process.argv.includes('--reduced');
const tag = `phone${reduced ? '-reduced' : ''}`;

type Moe = {
  phase(): string;
  tap(): void;
  setInput(i: { power?: number; angle?: number }): void;
  step(n?: number): void;
  paused(): boolean;
  stepsLeft(): number;
  press(ms: number): void;
  forceCombo(n: number): boolean;
  charges(): number;
  frenzy(): number;
  inputs(): { tick: number; kind: string }[];
  motion(): { vx: number; grounded: boolean } | null;
};
type W = typeof window & { __moe: Moe; __ui: { pauseOn(name: string): void } };

async function wait(page: Page, cond: string, timeout = 60000): Promise<void> {
  await page.waitForFunction(cond, undefined, { timeout, polling: 30 });
}

async function steps(page: Page, n: number): Promise<void> {
  await page.evaluate((e) => (window as W).__moe.step(e), n);
  await wait(page, 'window.__moe.stepsLeft() === 0', 10000);
}

async function save(page: Page, name: string): Promise<void> {
  mkdirSync(OUT, { recursive: true });
  writeFileSync(`${OUT}/${name}`, await page.screenshot());
  const st = await page.evaluate(() => ({ frenzy: (window as W).__moe.frenzy(), charges: (window as W).__moe.charges(), inputs: (window as W).__moe.inputs().length }));
  console.log(`${OUT}/${name}`, JSON.stringify(st));
}

/** A fresh strong throw, paused high in its first arc. */
async function flight(page: Page): Promise<void> {
  await page.goto(URL);
  await wait(page, 'window.__moe !== undefined');
  await page.evaluate(() => {
    localStorage.clear();
    localStorage.setItem('moe:throws', '9');
  });
  await page.goto(`${URL}?nostart`);
  await wait(page, 'window.__ui !== undefined');
  await page.evaluate(() => (window as W).__ui.pauseOn('phase:flight'));
  await wait(page, "window.__moe && window.__moe?.phase() === 'angle'");
  await page.waitForTimeout(900);
  await page.evaluate(() => (window as W).__moe.setInput({ angle: 420, power: 960 }));
  for (let i = 0; i < 3; i++) {
    await page.evaluate(() => (window as W).__moe.tap());
    await page.waitForTimeout(250);
  }
  await wait(page, 'window.__moe.paused()');
  await steps(page, 70);
}

/** A free push now, then `after` frames. */
async function push(page: Page, after: number): Promise<void> {
  await page.evaluate(() => (window as W).__moe.press(40));
  await steps(page, after);
}

async function run(): Promise<void> {
  const browser = await chromium.launch({ channel: 'chromium', args: ['--enable-gpu', '--use-angle=metal', '--ignore-gpu-blocklist'] });
  const page = await browser.newPage({ viewport: { width: 390, height: 664 }, deviceScaleFactor: 3, isMobile: true, hasTouch: true, reducedMotion: reduced ? 'reduce' : 'no-preference' });
  page.on('console', (m) => {
    if (m.type() === 'error') console.log('console error:', m.text());
  });
  page.on('pageerror', (e) => console.log('page error:', e.message));
  await flight(page);
  // The start: x10 forced. UNREAL! shows first; FRENZY! follows 0.6 s later (frenzy.ts WORD_DELAY, real time).
  await page.evaluate(() => (window as W).__moe.forceCombo(10));
  await steps(page, 10);
  await save(page, `unreal-${tag}.png`);
  await page.waitForTimeout(700);
  await steps(page, 6);
  await save(page, `start-${tag}.png`);
  // A free push: the gold burst a few frames after it.
  await push(page, 4);
  await save(page, `push-${tag}.png`);
  // Free pushes every 0.25 s (as a player taps) until the last second.
  for (let i = 0; i < 40; i++) {
    const left = await page.evaluate(() => (window as W).__moe.frenzy());
    if (left <= 100) break;
    await push(page, 15);
  }
  await steps(page, 8);
  await save(page, `last-${tag}.png`);
  await browser.close();
}

void run();
