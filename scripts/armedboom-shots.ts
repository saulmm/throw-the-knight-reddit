/* global window -- these callbacks run inside the browser page. */
/**
 * Captures a plain blast and an armed one (a BOOST before it: sim ARMED, client FX.armedBoomScale) at 390 x 664,
 * DPR 3, in full Chromium on the GPU, from the same aim: the first blast of the throw, BOOM_STEP frames after it.
 * Needs a dev server: npx vite --config vite.local.config.ts --port 5194.
 * Run: npx tsx scripts/armedboom-shots.ts   (BOOM_URL overrides the address, BOOM_OUT the folder)
 */
import { mkdirSync } from 'node:fs';
import { chromium, type Page } from 'playwright';

const BASE = process.env.BOOM_URL ?? 'http://localhost:5194';
const OUT = process.env.BOOM_OUT ?? 'docs/shots/armedboom';
const STEP = Number(process.env.BOOM_STEP ?? 10);
type Moe = {
  phase(): string;
  tap(): void;
  press(ms: number): void;
  setInput(i: { power?: number; angle?: number }): void;
  pauseBefore(type: string, ticks?: number): void;
  resume(): void;
  step(n?: number): void;
  paused(): boolean;
  simState(): { state: Record<string, unknown> } | null;
  simInputs(): { events: { type: string; armed?: boolean; aimed?: boolean }[] } | null;
};
const m = (): Moe => (window as unknown as { __moe: Moe }).__moe;

async function aim(page: Page, power: number, angle: number): Promise<void> {
  await page.evaluate(([p, a]) => (window as unknown as { __moe: Moe }).__moe.setInput({ power: p, angle: a }), [power, angle] as const);
  await page.waitForFunction(() => (window as unknown as { __moe: Moe }).__moe.phase() === 'angle', undefined, { timeout: 30000 });
  await page.evaluate(() => (window as unknown as { __moe: Moe }).__moe.tap());
  await page.waitForFunction(() => (window as unknown as { __moe: Moe }).__moe.phase() === 'power', undefined, { timeout: 10000 });
  await page.waitForTimeout(300);
  await page.evaluate(() => (window as unknown as { __moe: Moe }).__moe.tap());
  await page.waitForFunction(() => (window as unknown as { __moe: Moe }).__moe.phase() === 'flight', undefined, { timeout: 10000 });
}

/** Pauses BOOM_STEP frames after the next blast, saves the frame, and logs that blast's event. */
async function shoot(page: Page, name: string): Promise<void> {
  const before = await page.evaluate(() => ((window as unknown as { __moe: Moe }).__moe.simInputs()?.events ?? []).filter((e) => e.type === 'blast').length);
  await page.evaluate(() => (window as unknown as { __moe: Moe }).__moe.pauseBefore('blast', 0));
  await page.waitForFunction(() => (window as unknown as { __moe: Moe }).__moe.paused(), undefined, { timeout: 60000 });
  await page.evaluate((n) => (window as unknown as { __moe: Moe }).__moe.step(n), STEP);
  await page.waitForFunction(() => (window as unknown as { __moe: Moe }).__moe.paused(), undefined, { timeout: 10000 });
  await page.waitForTimeout(400);
  const ev = await page.evaluate((k) => ((window as unknown as { __moe: Moe }).__moe.simInputs()?.events ?? []).filter((e) => e.type === 'blast')[k], before);
  console.log(name, JSON.stringify(ev));
  await page.screenshot({ path: `${OUT}/${name}.png` });
  await page.evaluate(() => (window as unknown as { __moe: Moe }).__moe.resume());
}

async function main(): Promise<void> {
  mkdirSync(OUT, { recursive: true });
  const browser = await chromium.launch({ channel: 'chromium', headless: true, args: ['--enable-gpu', '--ignore-gpu-blocklist', '--use-angle=metal'] });
  const errors: string[] = [];
  const page = await browser.newPage({ viewport: { width: 390, height: 664 }, deviceScaleFactor: 3, isMobile: true, hasTouch: true });
  page.on('pageerror', (e) => errors.push(String(e)));
  await page.addInitScript(() => {
    try {
      localStorage.setItem('moe:tutorial', 'done');
    } catch {
      // No storage.
    }
  });
  await page.goto(`${BASE}/game.html${process.env.BOOM_DAY !== undefined ? `?day=${process.env.BOOM_DAY}` : ''}`);
  await page.waitForFunction(() => (window as unknown as { __moe?: Moe }).__moe !== undefined, undefined, { timeout: 90000 });
  await page.waitForTimeout(4000);
  await page.click('.st-throw', { force: true });
  await page.waitForTimeout(1500);
  await aim(page, Number(process.env.BOOM_POWER ?? 930), Number(process.env.BOOM_ANGLE ?? 400));
  // A BOOST on the first fall: the next blast is armed; the one after it, with no BOOST between, is plain.
  await page.waitForFunction(() => { const s = (window as unknown as { __moe: Moe }).__moe.simState(); return s !== null && Number(s.state.vy) < -4 && Number(s.state.tick) > 100; }, undefined, { timeout: 30000 });
  await page.evaluate(() => (window as unknown as { __moe: Moe }).__moe.press(60));
  await page.waitForTimeout(150);
  await shoot(page, 'armed-blast');
  await shoot(page, 'plain-blast');
  void m;
  console.log(errors.length === 0 ? 'errors: none' : errors.join('\n'));
  await browser.close();
}

void main();
