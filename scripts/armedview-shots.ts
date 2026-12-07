/* global window, document -- these callbacks run inside the browser page. */
/**
 * Captures the end card's "Your boosts" line (result.ts) at 390 x 664, DPR 3, in full Chromium on the GPU: casual
 * throws (three early taps, then a hop when slow on the ground) until one gains 20 m or more over no taps.
 * Needs a dev server: npx vite --config vite.local.config.ts --port 5193.
 * Run: npx tsx scripts/armedview-shots.ts   (ARMED_URL overrides the address, ARMED_OUT the folder)
 */
import { mkdirSync } from 'node:fs';
import { chromium } from 'playwright';

const BASE = process.env.ARMED_URL ?? 'http://localhost:5193';
const OUT = process.env.ARMED_OUT ?? 'docs/shots/armed';
type Moe = {
  phase(): string;
  tap(): void;
  press(ms: number): void;
  setInput(i: { power?: number; angle?: number }): void;
  pauseBefore(type: string, ticks?: number): void;
  pause(): void;
  resume(): void;
  step(n?: number): void;
  paused(): boolean;
  tick(): number;
  simState(): { state: Record<string, unknown> } | null;
};
const moe = 'window.__moe';

async function main(): Promise<void> {
  mkdirSync(OUT, { recursive: true });
  const browser = await chromium.launch({ channel: 'chromium', headless: true, args: ['--enable-gpu', '--ignore-gpu-blocklist', '--use-angle=metal'] });
  const page = await browser.newPage({ viewport: { width: 390, height: 664 }, deviceScaleFactor: 3 });
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(String(e)));
  page.on('console', (m) => {
    if (m.text().includes('BOOSTSDBG')) console.log(m.text());
  });
  // The tutorial has its own callouts: skip it, so the first throws' label shows as on a second visit.
  await page.addInitScript(() => {
    try {
      localStorage.setItem('moe:tutorial', 'done');
    } catch {
      // No storage.
    }
  });
  await page.goto(`${BASE}/game.html`);
  await page.waitForFunction(`${moe} !== undefined`, undefined, { timeout: 90000 });
  await page.waitForTimeout(4000);
  await page.click('.st-throw', { force: true });
  await page.waitForTimeout(1500);
  // (c) The end card with "Your boosts": casual throws (three early taps, then a hop when slow on the ground) until
  // one gains 20 m or more over the same throw with no taps.
  let line: string | null = null;
  const aims: [number, number][] = [[960, 380], [900, 330], [1000, 440], [880, 300]];
  for (const [power, angle] of aims) {
    if (await page.evaluate(() => document.querySelector('.ue-actions button') !== null)) {
      await page.click('.ue-actions button', { force: true });
      await page.waitForTimeout(1500);
    }
    await page.evaluate(([p, a]) => (window as unknown as { __moe: Moe }).__moe.setInput({ power: p, angle: a }), [power, angle] as const);
    await page.waitForFunction(`${moe}.phase() === 'angle'`, undefined, { timeout: 30000 });
    await page.evaluate(() => (window as unknown as { __moe: Moe }).__moe.tap());
    await page.waitForFunction(`${moe}.phase() === 'power'`, undefined, { timeout: 10000 });
    await page.waitForTimeout(300);
    await page.evaluate(() => (window as unknown as { __moe: Moe }).__moe.tap());
    await page.waitForFunction(`${moe}.phase() === 'flight'`, undefined, { timeout: 10000 });
    let lastTap = -1e9;
    for (let k = 0; k < 4000; k++) {
      const r = await page.evaluate((last) => {
        const m = (window as unknown as { __moe: Moe & { charges(): number } }).__moe;
        if (m.phase() !== 'flight') return { done: true, tap: false };
        const st = m.simState();
        if (st === null) return { done: false, tap: false };
        const t = Number(st.state.tick) / 120;
        const v = Math.hypot(Number(st.state.vx), Number(st.state.vy));
        const want = t - last >= 1 && m.charges() > 0 && ((t >= 0.6 && t < 4 && st.state.grounded === false) || (t >= 4 && st.state.grounded === true && v < 18));
        if (want) m.press(60);
        return { done: false, tap: want, t };
      }, lastTap);
      if (r.done) break;
      if (r.tap && 't' in r) lastTap = r.t as number;
      await page.waitForTimeout(50);
    }
    await page.waitForTimeout(6000);
    line = await page.evaluate(() => document.querySelector('.ue-boosts')?.textContent ?? null);
    if (line !== null) break;
  }
  await page.screenshot({ path: `${OUT}/armedview-endcard.png` });
  console.log('boosts line:', line);
  console.log(errors.length === 0 ? 'errors: none' : errors.join('\n'));
  await browser.close();
}

void main();
