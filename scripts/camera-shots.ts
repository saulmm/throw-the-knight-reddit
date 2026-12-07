/* global window -- these callbacks run inside the browser page. */
/**
 * The follow camera in real time (full Chromium on the GPU, 390 x 664 and 1440 x 900): normal flight, fast flight,
 * the dragon, rocket and comet rides, the aim hand-over, and the landing. It logs the knight's share of the width
 * from the left every SAMPLE_MS (median, spread, the right-edge frames), the frames where he left the safe area
 * (__moe.offLog), and saves a frame every SHOT_EVERY samples. Needs a dev server: npm run dev:local -- --port 5213.
 * Run: npx tsx scripts/camera-shots.ts [tag] [case,case]   (CAM_URL overrides the address)
 * Writes docs/shots/camera/<tag>-<case>-<w>x<h>-<nn>.png.
 */
import { mkdirSync } from 'node:fs';
import { chromium, type Page } from 'playwright';

const BASE = process.env.CAM_URL ?? 'http://localhost:5213/game.html';
const OUT = 'docs/shots/camera';
const TAG = process.argv[2] ?? 'after';
const SAMPLE_MS = 120;
const SHOT_EVERY = 5;
type Case = { name: string; query: string; input?: { power: number; angle: number } };
const ALL: Case[] = [
  { name: 'normal', query: '?nostart&day=2026-11-16', input: { power: 600, angle: 420 } },
  { name: 'fast', query: '?demo=far' },
  { name: 'dragon', query: '?nostart&dragon', input: { power: 1000, angle: 380 } },
  { name: 'rocket', query: '?demo=rocket' },
  { name: 'comet', query: '?nostart&day=2026-11-16&cometAt=150&cometY=60', input: { power: 1000, angle: 380 } },
];
const PICK = process.argv[3]?.split(',');
const CASES = PICK === undefined ? ALL : ALL.filter((c) => PICK.includes(c.name));
const SIZES = [
  { w: 390, h: 664, dpr: 2 },
  { w: 1440, h: 900, dpr: 1 },
];

type Moe = { phase(): string; tap(): void; setInput(i: { power: number; angle: number }): void; offLog(): unknown[]; tick(): number; camLog(): { dt: number; x: number; s: number }[] };
type Win = { __moe: Moe; __comedy: { box(f: string): [number, number] } };

async function wait(page: Page, cond: string, timeout = 30000): Promise<boolean> {
  try {
    await page.waitForFunction(cond, undefined, { timeout, polling: 'raf' });
    return true;
  } catch {
    return false;
  }
}

function q(v: number[], p: number): number {
  const s = [...v].sort((a, b) => a - b);
  return s[Math.min(s.length - 1, Math.floor(p * s.length))] ?? NaN;
}

async function main(): Promise<void> {
  mkdirSync(OUT, { recursive: true });
  const browser = await chromium.launch({ channel: 'chromium', args: ['--enable-gpu', '--ignore-gpu-blocklist'] });
  for (const c of CASES) {
    for (const { w, h, dpr } of SIZES) {
      const ctx = await browser.newContext({ viewport: { width: w, height: h }, deviceScaleFactor: dpr });
      await ctx.addInitScript(() => {
        if (localStorage.getItem('moe:throws') === null) localStorage.setItem('moe:throws', '9');
      });
      const page = await ctx.newPage();
      const errors: string[] = [];
      page.on('pageerror', (e) => errors.push(e.message));
      await page.goto(`${BASE}${c.query}`);
      await wait(page, 'window.__moe !== undefined && window.__comedy !== undefined');
      if (c.input !== undefined) {
        await wait(page, "window.__moe?.phase() === 'angle'", 15000);
        await page.evaluate((i) => (window as unknown as Win).__moe.setInput(i), c.input);
        await page.evaluate(() => (window as unknown as Win).__moe.tap());
        await wait(page, "window.__moe?.phase() === 'power'");
        await page.waitForTimeout(300);
        await page.evaluate(() => (window as unknown as Win).__moe.tap());
      }
      await wait(page, "window.__moe?.phase() === 'flight'", 30000);
      const shares: number[] = [];
      let n = 0;
      let i = 0;
      let landedAt = -1;
      const t0 = Date.now();
      while (Date.now() - t0 < 40000) {
        const [ph, share] = await page.evaluate(() => {
          const win = window as unknown as Win;
          return [win.__moe.phase(), win.__comedy.box('knight')[0] / window.innerWidth] as const;
        });
        if (ph === 'flight') shares.push(share);
        if (ph !== 'flight' && landedAt < 0) landedAt = Date.now();
        if (i % SHOT_EVERY === 0 || (landedAt > 0 && Date.now() - landedAt < SAMPLE_MS * 2)) {
          await page.screenshot({ path: `${OUT}/${TAG}-${c.name}-${w}x${h}-${String(n).padStart(2, '0')}.png` });
          n++;
        }
        i++;
        if (landedAt > 0 && Date.now() - landedAt > 1500) break;
        await page.waitForTimeout(SAMPLE_MS);
      }
      const off = await page.evaluate(() => (window as unknown as Win).__moe.offLog().length);
      // Smoothness: the view's horizontal speed in widths per second, frame to frame; its largest change in one frame.
      const log = await page.evaluate(() => (window as unknown as Win).__moe.camLog());
      const vel: number[] = [];
      for (let k = 1; k < log.length; k++) {
        const a = log[k - 1];
        const b = log[k];
        if (a !== undefined && b !== undefined && b.dt > 0) vel.push(((b.x - a.x) * b.s) / (w * dpr) / b.dt);
      }
      const jumps = vel.slice(1).map((v, k) => Math.abs(v - (vel[k] ?? v)));
      const right = shares.filter((s) => s > 0.75).length;
      console.log(`${c.name} ${w}x${h}: ${shares.length} samples, share p10 ${q(shares, 0.1).toFixed(2)} median ${q(shares, 0.5).toFixed(2)} p90 ${q(shares, 0.9).toFixed(2)}, over 0.75: ${right}, off-safe frames ${off}, view speed change per frame p99 ${q(jumps, 0.99).toFixed(3)} max ${Math.max(0, ...jumps).toFixed(3)} widths/s, shots ${n}${errors.length > 0 ? `, errors ${errors.join(' | ')}` : ''}`);
      await ctx.close();
    }
  }
  await browser.close();
}

void main();
