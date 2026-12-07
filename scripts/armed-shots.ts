/* global window, document -- these callbacks run inside the browser page. */
/**
 * Captures the armed look (sim ARMED, client armed.ts) at 390 x 664, DPR 3, in full Chromium on the GPU: the first
 * throws' BOOST label while he falls, the armed knight and button just after a tap, an aimed blast with its line and
 * "AIMED!", and the end card's "Your boosts" line.
 * Needs a dev server: npx vite --config vite.local.config.ts --port 5193.
 * Run: npx tsx scripts/armed-shots.ts   (ARMED_URL overrides the address, ARMED_OUT the folder)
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
  await page.evaluate(() => (window as unknown as { __moe: Moe }).__moe.setInput({ power: 930, angle: 400 }));
  await page.waitForFunction(`${moe}.phase() === 'angle'`, undefined, { timeout: 30000 });
  await page.evaluate(() => (window as unknown as { __moe: Moe }).__moe.tap());
  await page.waitForFunction(`${moe}.phase() === 'power'`, undefined, { timeout: 10000 });
  await page.waitForTimeout(300);
  await page.evaluate(() => (window as unknown as { __moe: Moe }).__moe.tap());
  await page.waitForFunction(`${moe}.phase() === 'flight'`, undefined, { timeout: 10000 });
  // (d) Falling with charges on a first throw: the BOOST label.
  await page.waitForFunction(`(() => { const s = ${moe}.simState(); return s !== null && s.state.vy < -6 && s.state.tick > 150; })()`, undefined, { timeout: 30000 });
  await page.evaluate(() => (window as unknown as { __moe: Moe }).__moe.pause());
  await page.waitForTimeout(500);
  await page.screenshot({ path: `${OUT}/armed-d-hint.png` });
  await page.evaluate(() => (window as unknown as { __moe: Moe }).__moe.resume());
  // (a) A tap: armed.
  await page.evaluate(() => (window as unknown as { __moe: Moe }).__moe.press(60));
  await page.waitForTimeout(250);
  await page.evaluate(() => (window as unknown as { __moe: Moe }).__moe.pause());
  await page.waitForTimeout(500);
  await page.screenshot({ path: `${OUT}/armed-a-armed.png` });
  // (b) A tapping player: BOOST whenever not armed and a charge is left, until an aimed blast or toss; then hold.
  await page.evaluate(() => (window as unknown as { __moe: Moe }).__moe.resume());
  let found = false;
  for (let k = 0; k < 3000 && !found; k++) {
    const r = await page.evaluate(() => {
      const m = (window as unknown as { __moe: Moe & { simInputs(): { events: { type: string; aimed?: boolean }[] } | null; charges(): number } }).__moe;
      const ev = m.simInputs()?.events ?? [];
      if (ev.some((e) => (e.type === 'blast' || e.type === 'creatureToss' || e.type === 'dragonToss') && e.aimed === true)) return { found: true, phase: m.phase() };
      const st = m.simState();
      if (st !== null && st.state.armed === false && m.charges() > 0) m.press(60);
      return { found: false, phase: m.phase() };
    });
    found = r.found;
    if (r.phase !== 'flight') break;
    await page.waitForTimeout(40);
  }
  console.log('aimed found:', found, JSON.stringify(await page.evaluate(() => (window as unknown as { __armed?: unknown }).__armed ?? null)));
  await page.waitForTimeout(Number(process.env.ARMED_LAG ?? 260));
  await page.evaluate(() => (window as unknown as { __moe: Moe }).__moe.pause());
  await page.waitForTimeout(600);
  await page.screenshot({ path: `${OUT}/armed-b-aimed.png` });
  await page.evaluate(() => (window as unknown as { __moe: Moe }).__moe.step(30));
  await page.waitForTimeout(500);
  await page.screenshot({ path: `${OUT}/armed-b2-aimed.png` });
  await page.evaluate(() => (window as unknown as { __moe: Moe }).__moe.resume());
  if (process.env.ARMED_ONLY_B !== undefined) {
    await browser.close();
    return;
  }
  // (c) The end card with "Your boosts": casual throws (three early taps, then a hop when slow on the ground) until
  // one gains 20 m or more over the same throw with no taps.
  await page.waitForFunction(`${moe}.phase() === 'landed' || ${moe}.phase() === 'result'`, undefined, { timeout: 240000 });
  let line: string | null = null;
  const aims: [number, number][] = [[960, 380], [900, 330], [1000, 440], [880, 300]];
  for (const [power, angle] of aims) {
    await page.waitForTimeout(3000);
    await page.click('.ue-actions button', { force: true });
    await page.waitForTimeout(1500);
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
  await page.screenshot({ path: `${OUT}/armed-c-endcard.png` });
  console.log('boosts line:', line);
  console.log(errors.length === 0 ? 'errors: none' : errors.join('\n'));
  await browser.close();
}

void main();
