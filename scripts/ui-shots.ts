/* global window, document -- these callbacks run inside the browser page. */
/**
 * Frame strips of the presentation modules (celebrate.ts, result.ts,
 * transitions.ts) in full Chromium on the GPU, written to docs/shots/ui/.
 * Needs a dev server: npm run dev:local -- --port 5182.
 * Run: npx tsx scripts/ui-shots.ts <scenario> [--desktop] [--small]
 * Scenarios: record, best, combo, ticket, result, reload, load, flier, return, perf.
 */
import { mkdirSync, writeFileSync } from 'node:fs';
import { PNG } from 'pngjs';
import { chromium, type Page } from 'playwright';

const URL = process.env.SHOTS_URL ?? 'http://localhost:5182/game.html';
const OUT = 'docs/shots/ui';
const args = process.argv.slice(2);
const scenario = args[0] ?? 'record';
const desktop = args.includes('--desktop');
const small = args.includes('--small');
const SIZE = desktop ? { w: 1408, h: 840, dpr: 1, tag: 'desk' } : small ? { w: 320, h: 568, dpr: 2, tag: '320' } : { w: 390, h: 700, dpr: 3, tag: 'phone' };

type Moe = {
  phase(): string;
  distances(): number[];
  tap(): void;
  setInput(i: { power?: number; angle?: number }): void;
  pause(): void;
  resume(): void;
  step(n?: number): void;
  paused(): boolean;
  stepsLeft(): number;
  frameTimes(): number[];
  workTimes(): number[];
  combo(): { combo: number; fever: boolean };
};
type Ui = { pauseOn(name: string): void; work(): number[]; emit(type: string, payload: unknown): void };
type W = typeof window & { __moe: Moe; __ui: Ui };

async function wait(page: Page, cond: string, timeout = 60000): Promise<void> {
  try {
    await page.waitForFunction(cond, undefined, { timeout, polling: 30 });
  } catch (e) {
    const state = await page.evaluate(() => ((window as W).__moe === undefined ? 'no hook' : `${(window as W).__moe.phase()} ${JSON.stringify((window as W).__moe.distances())} paused ${(window as W).__moe.paused()}`));
    throw new Error(`timed out on ${cond}: ${state}`, { cause: e });
  }
}

/** One throw with fixed inputs, from the aim to the stop. */
async function aimAndFire(page: Page, angle: number, power: number): Promise<void> {
  await wait(page, "window.__moe && window.__moe?.phase() === 'angle'");
  await page.waitForTimeout(900);
  await page.evaluate(([a, p]) => (window as W).__moe.setInput({ angle: a, power: p }), [angle, power] as const);
  await page.evaluate(() => (window as W).__moe.tap());
  await page.waitForTimeout(250);
  await page.evaluate(() => (window as W).__moe.tap());
  await page.waitForTimeout(250);
  await page.evaluate(() => (window as W).__moe.tap());
}

async function shot(page: Page): Promise<PNG> {
  return PNG.sync.read(await page.screenshot());
}

/** Frames side by side, each scaled down by `k` (nearest), with a 4 px gap. */
function strip(frames: PNG[], k: number, cols = frames.length): PNG {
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
        const si = ((y * k) * f.width + x * k) * 4;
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

/** Steps `every` frames between captures, `n` captures, from a paused scene. */
async function capture(page: Page, n: number, every: number): Promise<PNG[]> {
  const out: PNG[] = [];
  for (let i = 0; i < n; i++) {
    out.push(await shot(page));
    await page.evaluate((e) => (window as W).__moe.step(e), every);
    await wait(page, 'window.__moe.stepsLeft() === 0', 10000);
    await page.waitForTimeout(40);
  }
  return out;
}

async function setup(page: Page, store: Record<string, string>): Promise<void> {
  await page.goto(URL);
  await wait(page, 'window.__moe !== undefined');
  await page.evaluate((s) => {
    localStorage.clear();
    localStorage.setItem('moe:throws', '9');
    for (const [k, v] of Object.entries(s)) localStorage.setItem(k, v);
  }, store);
  await page.goto(URL);
  await wait(page, 'window.__moe !== undefined');
}

const yesterday = new Date(Date.now() - 864e5).toISOString().slice(0, 10);
const k = SIZE.dpr === 3 ? 3 : SIZE.dpr === 2 ? 2 : 1;

async function run(): Promise<void> {
  const browser = await chromium.launch({ channel: 'chromium', args: ['--enable-gpu', '--use-angle=metal', '--ignore-gpu-blocklist'] });
  const page = await browser.newPage({ viewport: { width: SIZE.w, height: SIZE.h }, deviceScaleFactor: SIZE.dpr, isMobile: !desktop, hasTouch: !desktop });
  page.on('console', (m) => {
    if (m.type() === 'error') console.log('console error:', m.text());
  });
  page.on('pageerror', (e) => console.log('page error:', e.message));
  const tag = SIZE.tag;
  if (scenario === 'record' || scenario === 'best') {
    // Throw 1 weak, then throw 2 strong: it passes the best (and, for "record", a record from yesterday in between).
    await setup(page, scenario === 'record' ? { 'moe:record': JSON.stringify({ distance: 228, day: yesterday }) } : { 'moe:record': JSON.stringify({ distance: 4000, day: yesterday }) });
    await aimAndFire(page, 420, 300);
    await wait(page, "window.__moe?.phase() === 'landed'");
    const d1 = await page.evaluate(() => (window as W).__moe.distances());
    console.log('throw 1', d1);
    await page.evaluate(() => (window as W).__moe.tap());
    await page.evaluate((s) => (window as W).__ui.pauseOn(s), scenario === 'record' ? 'record:record' : 'record:best');
    await aimAndFire(page, 420, 960);
    await wait(page, 'window.__moe.paused()');
    save(`${scenario}-${tag}.png`, strip(await capture(page, 12, 6), k, 6));
    // The stop.
    await page.evaluate(() => (window as W).__ui.pauseOn('throwEnded'));
    await page.evaluate(() => (window as W).__moe.resume());
    await wait(page, 'window.__moe.paused()');
    save(`${scenario}-stop-${tag}.png`, strip(await capture(page, 8, 8), k, 4));
  } else if (scenario === 'combo') {
    await page.goto(`${URL}?demo=fever`);
    await wait(page, 'window.__ui !== undefined');
    for (const n of [2, 3, 4, 5, 6, 8]) {
      await page.evaluate((s) => (window as W).__ui.pauseOn(s), `combo:${n}`);
      try {
        await wait(page, 'window.__moe.paused()', 40000);
      } catch {
        console.log(`no combo ${n}`);
        break;
      }
      save(`combo-x${n}-${tag}.png`, strip(await capture(page, 6, 4), k, 6));
      await page.evaluate(() => (window as W).__moe.resume());
    }
  } else if (scenario === 'ladder') {
    // Every rung of the combo ladder on a real flight: the bus events are played by the dev hook, 4 frames per capture.
    await setup(page, {});
    await page.evaluate(() => (window as W).__ui.pauseOn('phase:flight'));
    await aimAndFire(page, 420, 960);
    await wait(page, 'window.__moe.paused()');
    await page.evaluate(() => (window as W).__moe.step(50));
    await wait(page, 'window.__moe.stepsLeft() === 0');
    const frames: PNG[] = [];
    for (const n of [2, 3, 4, 5, 6, 8, 12]) {
      await page.evaluate((c) => (window as W).__ui.emit('comboStep', { combo: c, fever: c >= 5 }), n);
      frames.push(...(await capture(page, 4, 5)));
    }
    await page.evaluate(() => (window as W).__ui.emit('comboBroken', { combo: 12 }));
    frames.push(...(await capture(page, 4, 5)));
    save(`ladder-${tag}.png`, strip(frames, k, 8));
  } else if (scenario === 'ticket') {
    await setup(page, {});
    await aimAndFire(page, 420, 700);
    await page.evaluate(() => (window as W).__ui.pauseOn('throwEnded'));
    await wait(page, 'window.__moe.paused()');
    save(`ticket-${tag}.png`, strip(await capture(page, 8, 8), k, 4));
  } else if (scenario === 'result') {
    await setup(page, { 'moe:record': JSON.stringify({ distance: 160, day: yesterday }), [`moe:day:${yesterday}`]: JSON.stringify({ scored: [{ record: {} }], practiceDistances: [], crowned: false }) });
    for (const [a, p] of [[420, 520], [420, 960], [380, 800]] as const) {
      await aimAndFire(page, a, p);
      await wait(page, "window.__moe?.phase() === 'landed'", 90000);
      await page.waitForTimeout(300);
      await page.evaluate(() => (window as W).__moe.tap());
    }
    await wait(page, "window.__moe?.phase() === 'result'");
    const frames: PNG[] = [];
    for (let i = 0; i < 8; i++) {
      frames.push(await shot(page));
      await page.waitForTimeout(200);
    }
    save(`result-strip-${tag}.png`, strip(frames, k, 4));
    save(`result-${tag}.png`, await shot(page));
    console.log('card numeral', await page.evaluate(() => (document.querySelector('.uc-num') as HTMLCanvasElement | null)?.dataset.value), 'distances', await page.evaluate(() => (window as W).__moe.distances()));
    // A reload after the day: the card at rest at once, with no flash of the aim screen.
    const again: PNG[] = [];
    void page.reload();
    for (let i = 0; i < 8; i++) {
      await page.waitForTimeout(120);
      again.push(await shot(page));
    }
    save(`reload-${tag}.png`, strip(again, k, 8));
  } else if (scenario === 'reload') {
    // A reload after the day: the card at rest at once, no flash of the aim screen.
    const frames: PNG[] = [];
    await page.goto(URL);
    for (let i = 0; i < 6; i++) {
      frames.push(await shot(page));
      await page.waitForTimeout(150);
    }
    save(`reload-${tag}.png`, strip(frames, k, 6));
  } else if (scenario === 'load') {
    await setup(page, {});
    await page.goto(URL);
    const frames: PNG[] = [];
    await wait(page, 'window.__moe !== undefined');
    for (let i = 0; i < 8; i++) {
      frames.push(await shot(page));
      await page.waitForTimeout(90);
    }
    save(`load-${tag}.png`, strip(frames, k, 8));
  } else if (scenario === 'return') {
    await setup(page, {});
    await aimAndFire(page, 420, 960);
    await wait(page, "window.__moe?.phase() === 'landed'", 90000);
    await page.waitForTimeout(700);
    const frames: PNG[] = [];
    for (let i = 0; i < 10; i++) {
      frames.push(await shot(page));
      await page.waitForTimeout(110);
    }
    save(`return-${tag}.png`, strip(frames, k, 5));
  } else if (scenario === 'perf') {
    // Real-time frame times: a record celebration, then the fever demo's chain.
    await setup(page, { 'moe:record': JSON.stringify({ distance: 228, day: yesterday }) });
    await aimAndFire(page, 420, 300);
    await wait(page, "window.__moe?.phase() === 'landed'");
    await page.evaluate(() => (window as W).__moe.tap());
    await aimAndFire(page, 420, 960);
    await page.evaluate(() => ((window as W).__moe.frameTimes(), (window as W).__ui.work()));
    await wait(page, "window.__moe?.phase() === 'landed'", 90000);
    const rec = await page.evaluate(() => ({ f: (window as W).__moe.frameTimes(), w: (window as W).__ui.work() }));
    // A full ladder in real time on a scored flight: x2 to x12 with fever, one rung each 180 ms (played on the bus by the dev hook).
    await wait(page, "window.__moe?.phase() === 'landed'", 90000);
    await page.evaluate(() => (window as W).__moe.tap());
    await aimAndFire(page, 420, 960);
    await wait(page, "window.__moe?.phase() === 'flight'");
    await page.waitForTimeout(600);
    await page.evaluate(() => ((window as W).__moe.frameTimes(), (window as W).__ui.work()));
    for (let n = 2; n <= 12; n++) {
      await page.evaluate((c) => (window as W).__ui.emit('comboStep', { combo: c, fever: c >= 5 }), n);
      await page.waitForTimeout(180);
    }
    await page.evaluate(() => (window as W).__ui.emit('comboBroken', { combo: 12 }));
    await page.waitForTimeout(1200);
    const fev = await page.evaluate(() => ({ f: (window as W).__moe.frameTimes(), w: (window as W).__ui.work() }));
    const stat = (a: number[]): string => {
      const s = [...a].sort((x, y) => x - y);
      return `n ${s.length}, median ${(s[Math.floor(s.length / 2)] ?? 0).toFixed(1)}, p95 ${(s[Math.floor(s.length * 0.95)] ?? 0).toFixed(1)}, worst ${(s[s.length - 1] ?? 0).toFixed(1)} ms`;
    };
    console.log(`record throw frames: ${stat(rec.f.slice(5))}; ui work: ${stat(rec.w)}`);
    console.log(`ladder x2-x12 frames: ${stat(fev.f.slice(5))}; ui work: ${stat(fev.w)}`);
  } else if (scenario === 'flier') {
    await setup(page, {});
    await wait(page, "window.__moe?.phase() === 'angle'");
    await page.waitForTimeout(1200);
    const frames: PNG[] = [];
    await page.click('.fliers button:nth-child(2)');
    for (let i = 0; i < 8; i++) {
      frames.push(await shot(page));
      await page.waitForTimeout(40);
    }
    save(`flier-${tag}.png`, strip(frames, k, 8));
  }
  await browser.close();
}

void run();
