/* global window -- these callbacks run inside the browser page. */
/**
 * Frame-time cost of the zone music: full Chromium on the GPU (channel 'chromium') at 390x664, DPR 3, touch,
 * CDP CPU throttling at 4x. Each run opens the game with music on or off (localStorage `moe:music`), taps
 * THROW (which unlocks the sound), records 6 s of the aim screen, then a throw with pushes. Runs alternate
 * on/off to spread any drift. Prints median and p95 frame times per condition and the music engine's own
 * main-thread time (window.__music.stats(), dev builds only).
 * Needs a dev server: npm run dev:local -- --port 5223
 * Run: npx tsx scripts/music-perf.ts [--url http://localhost:5223] [--runs 3] [--rate 4]
 */
import { chromium, type Browser } from 'playwright';

const argv = process.argv.slice(2);
const arg = (name: string, def: string): string => {
  const i = argv.indexOf(`--${name}`);
  return i >= 0 && argv[i + 1] !== undefined ? argv[i + 1]! : def;
};
const BASE = arg('url', 'http://localhost:5223').replace(/\/$/, '');
const RUNS = Number(arg('runs', '3'));
const RATE = Number(arg('rate', '4'));

type W = Window & {
  __frames: number[];
  __moe: { phase(): string; tap(): void; setInput(i: { power?: number; angle?: number }): void; press(ms: number): void; charges(): number };
  __music?: { stats(): { notes: number; ms: number; ticks: number; live: number } };
};

const q = (s: number[], f: number): number => s[Math.min(s.length - 1, Math.floor(s.length * f))] ?? 0;

async function run(browser: Browser, music: boolean): Promise<{ aim: number[]; flight: number[]; notes: number; ms: number; ticks: number }> {
  const ctx = await browser.newContext({ viewport: { width: 390, height: 664 }, deviceScaleFactor: 3, isMobile: true, hasTouch: true });
  const page = await ctx.newPage();
  await page.addInitScript({
    content: `var __name = (f) => f;
      localStorage.setItem('moe:sound', '1');
      localStorage.setItem('moe:music', '${music ? '1' : '0'}');
      window.__frames = [];
      (() => { let last = 0; const loop = (t) => { if (last > 0) window.__frames.push(t - last); last = t; requestAnimationFrame(loop); }; requestAnimationFrame(loop); })();`,
  });
  page.on('pageerror', (e) => console.log('  page error:', e.message));
  await page.goto(`${BASE}/game.html`);
  await page.waitForFunction("performance.getEntriesByName('moe:ready').length > 0 && window.__moe !== undefined", undefined, { timeout: 90000 });
  await page.waitForTimeout(3000);
  if ((await page.locator('.st-throw').count()) > 0) await page.click('.st-throw', { force: true });
  await page.waitForTimeout(1500);
  const cdp = await ctx.newCDPSession(page);
  await cdp.send('Emulation.setCPUThrottlingRate', { rate: RATE });
  const take = (): Promise<number[]> => page.evaluate(() => (window as unknown as W).__frames.splice(0));
  await take();
  await page.waitForTimeout(6000);
  const aim = await take();
  await page.evaluate(() => (window as unknown as W).__moe.setInput({ angle: 420, power: 960 }));
  await page.evaluate(() => (window as unknown as W).__moe.tap());
  await page.waitForFunction("window.__moe?.phase() === 'power'", undefined, { timeout: 15000 });
  await page.waitForTimeout(300);
  await page.evaluate(() => (window as unknown as W).__moe.tap());
  await page.waitForFunction("window.__moe?.phase() === 'flight'", undefined, { timeout: 15000 });
  await take();
  const t0 = Date.now();
  while (Date.now() - t0 < 25000) {
    if ((await page.evaluate(() => (window as unknown as W).__moe.phase())) !== 'flight') break;
    if ((await page.evaluate(() => (window as unknown as W).__moe.charges())) > 0) await page.evaluate(() => (window as unknown as W).__moe.press(60));
    await page.waitForTimeout(1100);
  }
  const flight = await take();
  const st = await page.evaluate(() => (window as unknown as W).__music?.stats() ?? { notes: 0, ms: 0, ticks: 0, live: 0 });
  await ctx.close();
  return { aim, flight, notes: st.notes, ms: st.ms, ticks: st.ticks };
}

async function main(): Promise<void> {
  const browser = await chromium.launch({
    channel: 'chromium',
    headless: true,
    args: ['--enable-gpu', '--ignore-gpu-blocklist', '--use-angle=metal', '--autoplay-policy=no-user-gesture-required'],
  });
  const acc = { on: { aim: [] as number[], flight: [] as number[] }, off: { aim: [] as number[], flight: [] as number[] } };
  for (let i = 0; i < RUNS * 2; i++) {
    const on = i % 2 === 0;
    const r = await run(browser, on);
    const k = on ? 'on' : 'off';
    acc[k].aim.push(...r.aim);
    acc[k].flight.push(...r.flight);
    const s = [...r.flight].sort((a, b) => a - b);
    console.log(`run ${i + 1} music ${k}: aim ${r.aim.length} frames, flight ${r.flight.length} frames, flight p95 ${q(s, 0.95).toFixed(1)} ms; music notes ${r.notes}, engine ${r.ms.toFixed(1)} ms over ${r.ticks} ticks`);
  }
  await browser.close();
  console.log('| Music | Aim median ms | Aim p95 ms | Flight median ms | Flight p95 ms | Flight p99 ms | Frames |');
  console.log('|---|---|---|---|---|---|---|');
  for (const k of ['on', 'off'] as const) {
    const a = [...acc[k].aim].sort((x, y) => x - y);
    const f = [...acc[k].flight].sort((x, y) => x - y);
    console.log(`| ${k} | ${q(a, 0.5).toFixed(1)} | ${q(a, 0.95).toFixed(1)} | ${q(f, 0.5).toFixed(1)} | ${q(f, 0.95).toFixed(1)} | ${q(f, 0.99).toFixed(1)} | ${a.length + f.length} |`);
  }
}

void main();
