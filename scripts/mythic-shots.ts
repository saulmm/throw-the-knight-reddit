/* global window -- these callbacks run inside the browser page. */
/**
 * The top of the combo ladder (src/client/scene/mythic.ts) in full Chromium on the GPU, written to docs/shots/mythic/:
 * stills of x9, x10, x11, x12 and the break from x12, and a frame strip of the x10 beat in real time.
 * Needs a dev server: npm run dev:local -- --port 5205.
 * Run: npx tsx scripts/mythic-shots.ts [--desktop] [--reduced]
 */
import { mkdirSync, writeFileSync } from 'node:fs';
import { PNG } from 'pngjs';
import { chromium, type Page } from 'playwright';

const URL = process.env.SHOTS_URL ?? 'http://localhost:5205/game.html';
const OUT = process.env.SHOTS_OUT ?? 'docs/shots/mythic';
const args = process.argv.slice(2);
const desktop = args.includes('--desktop');
const reduced = args.includes('--reduced');
const SIZE = desktop ? { w: 1440, h: 900, dpr: 1, tag: 'desk' } : { w: 390, h: 664, dpr: 3, tag: 'phone' };
const tag = `${SIZE.tag}${reduced ? '-reduced' : ''}`;

type Moe = {
  phase(): string;
  tap(): void;
  setInput(i: { power?: number; angle?: number }): void;
  pause(): void;
  resume(): void;
  step(n?: number): void;
  paused(): boolean;
  stepsLeft(): number;
  forceCombo(n: number): boolean;
  combo(): { combo: number; fever: boolean };
  motion(): { vx: number; grounded: boolean } | null;
  frameTimes(): number[];
  workTimes(): number[];
};
type Ui = { pauseOn(name: string): void; work(): number[] };
type W = typeof window & { __moe: Moe; __ui: Ui };

async function wait(page: Page, cond: string, timeout = 60000): Promise<void> {
  await page.waitForFunction(cond, undefined, { timeout, polling: 30 });
}

async function aimAndFire(page: Page, angle: number, power: number): Promise<void> {
  await wait(page, "window.__moe && window.__moe?.phase() === 'angle'");
  await page.waitForTimeout(900);
  await page.evaluate(([a, p]) => (window as W).__moe.setInput({ angle: a, power: p }), [angle, power] as const);
  for (let i = 0; i < 3; i++) {
    await page.evaluate(() => (window as W).__moe.tap());
    await page.waitForTimeout(250);
  }
}

async function shot(page: Page): Promise<PNG> {
  return PNG.sync.read(await page.screenshot());
}

/** Frames side by side, each scaled down by `k` (nearest), with a 4 px gap. */
function strip(frames: PNG[], k: number, cols: number): PNG {
  const fw = Math.floor((frames[0]?.width ?? 1) / k);
  const fh = Math.floor((frames[0]?.height ?? 1) / k);
  const rows = Math.ceil(frames.length / cols);
  const out = new PNG({ width: cols * (fw + 4) + 4, height: rows * (fh + 4) + 4 });
  out.data.fill(40);
  frames.forEach((f, i) => {
    const ox = 4 + (i % cols) * (fw + 4);
    const oy = 4 + Math.floor(i / cols) * (fh + 4);
    for (let y = 0; y < fh; y++)
      for (let x = 0; x < fw; x++) {
        const si = (y * k * f.width + x * k) * 4;
        const di = ((oy + y) * out.width + ox + x) * 4;
        out.data[di] = f.data[si] ?? 0;
        out.data[di + 1] = f.data[si + 1] ?? 0;
        out.data[di + 2] = f.data[si + 2] ?? 0;
        out.data[di + 3] = 255;
      }
  });
  return out;
}

function save(name: string, png: PNG): void {
  mkdirSync(OUT, { recursive: true });
  writeFileSync(`${OUT}/${name}`, PNG.sync.write(png));
  console.log(`${OUT}/${name}`);
}

async function steps(page: Page, n: number): Promise<void> {
  await page.evaluate((e) => (window as W).__moe.step(e), n);
  await wait(page, 'window.__moe.stepsLeft() === 0', 10000);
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
  await aimAndFire(page, 420, 960);
  await wait(page, 'window.__moe.paused()');
  await steps(page, 70);
}

async function run(): Promise<void> {
  const browser = await chromium.launch({ channel: 'chromium', args: ['--enable-gpu', '--use-angle=metal', '--ignore-gpu-blocklist'] });
  const page = await browser.newPage({ viewport: { width: SIZE.w, height: SIZE.h }, deviceScaleFactor: SIZE.dpr, isMobile: !desktop, hasTouch: !desktop, reducedMotion: reduced ? 'reduce' : 'no-preference' });
  page.on('console', (m) => {
    if (m.type() === 'error') console.log('console error:', m.text());
  });
  page.on('pageerror', (e) => console.log('page error:', e.message));
  const k = SIZE.dpr;
  // Stills: each rung forced on a paused flight, then 22 frames (about 0.37 s) on.
  await flight(page);
  for (const n of [9, 10, 11, 12]) {
    await page.evaluate((c) => (window as W).__moe.forceCombo(c), n);
    await steps(page, 22);
    const st = await page.evaluate(() => ({ c: (window as W).__moe.combo(), m: (window as W).__moe.motion() }));
    console.log(`x${n}`, JSON.stringify(st));
    save(`x${n}-${tag}.png`, await shot(page));
    if (n === 11) {
      // The constellations finish drawing about 1.2 s after the rung.
      await steps(page, 60);
      save(`x11-late-${tag}.png`, await shot(page));
    }
  }
  // The break from x12: frames at 0, 8, 16, 26 steps.
  await page.evaluate(() => (window as W).__moe.forceCombo(0));
  const brk: PNG[] = [];
  for (const n of [2, 8, 10, 12]) {
    await steps(page, n);
    brk.push(await shot(page));
  }
  save(`break-${tag}.png`, await shot(page));
  save(`break-strip-${tag}.png`, strip(brk, k, 4));
  // The x10 beat in real time: a new throw, x9 forced, then x10 and screenshots as fast as the browser gives them.
  await flight(page);
  await page.evaluate(() => (window as W).__moe.forceCombo(9));
  await steps(page, 30);
  await page.evaluate(() => (window as W).__moe.resume());
  await page.evaluate(() => (window as W).__moe.frameTimes());
  const t0 = Date.now();
  await page.evaluate(() => (window as W).__moe.forceCombo(10));
  const frames: PNG[] = [];
  const times: number[] = [];
  while (frames.length < 12) {
    times.push(Date.now() - t0);
    frames.push(await shot(page));
  }
  const ft = await page.evaluate(() => (window as W).__moe.frameTimes());
  console.log('strip ms', times.join(' '));
  const sorted = [...ft].sort((a, b) => a - b);
  console.log('frames', ft.length, 'median', sorted[Math.floor(sorted.length / 2)]?.toFixed(1), 'worst', sorted[sorted.length - 1]?.toFixed(1));
  save(`x10-beat-${tag}.png`, strip(frames, desktop ? 2 : k, 4));
  // Work per frame at the peak, with no screenshots: x12 on a fresh flight for 2 s of real time.
  await flight(page);
  await page.evaluate(() => (window as W).__moe.resume());
  await page.evaluate(() => [(window as W).__moe.workTimes(), (window as W).__ui.work()]);
  await page.evaluate(() => (window as W).__moe.forceCombo(12));
  await page.waitForTimeout(2000);
  const [scene, ui] = await page.evaluate(() => [(window as W).__moe.workTimes(), (window as W).__ui.work()]);
  const stat = (a: number[]): string => {
    const q = [...a].sort((x, y) => x - y);
    return `n ${q.length} median ${(q[Math.floor(q.length / 2)] ?? 0).toFixed(2)} ms, p95 ${(q[Math.floor(q.length * 0.95)] ?? 0).toFixed(2)} ms, worst ${(q[q.length - 1] ?? 0).toFixed(2)} ms`;
  };
  console.log('x12 scene work', stat(scene ?? []));
  console.log('x12 presentation work (celebrate + mythic + result)', stat(ui ?? []));
  await browser.close();
}

void run();
