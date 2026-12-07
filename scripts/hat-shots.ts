/* global window -- these callbacks run inside the browser page. */
/**
 * Captures the streak party hat (src/client/scene/partyHat.ts) at 390 x 664 in full Chromium on the GPU: the aim
 * (crank), the power (hammer raised), and the commander's reaction after a throw, each with a 3x crop round him.
 * Needs a dev server: npm run dev:local -- --port 5241. Run: npx tsx scripts/hat-shots.ts [outDir]
 */
import { mkdirSync, writeFileSync } from 'node:fs';
import { PNG } from 'pngjs';
import { chromium, type Page } from 'playwright';

const BASE = process.env.HAT_URL ?? 'http://localhost:5241/game.html';
const OUT = process.argv[2] ?? 'docs/shots/hat';
type W = { __moe: { setInput(i: object): void; tap(): void; phase(): string; pause(): void; resume?(): void; timing(): { ready?: number } }; __comedy: { box(f: string): number[] | null } };

async function wait(page: Page, cond: string, timeout = 30000): Promise<boolean> {
  try {
    await page.waitForFunction(cond, undefined, { timeout, polling: 30 });
    return true;
  } catch {
    return false;
  }
}

async function snap(page: Page, name: string): Promise<void> {
  const png = await page.screenshot({ path: `${OUT}/${name}.png` });
  const box = await page.evaluate(() => (window as unknown as W).__comedy.box('commander'));
  if (box === null) return;
  const img = PNG.sync.read(png);
  const dpr = 2;
  const [cx, cy] = box as [number, number];
  const half = 50;
  const k = 3;
  const out = new PNG({ width: half * 2 * k, height: half * 2 * k });
  for (let y = 0; y < out.height; y++)
    for (let x = 0; x < out.width; x++) {
      const sx = Math.round((cx - half + x / k) * dpr);
      const sy = Math.round((cy - half + y / k) * dpr);
      const si = (Math.max(0, Math.min(img.height - 1, sy)) * img.width + Math.max(0, Math.min(img.width - 1, sx))) * 4;
      const di = (y * out.width + x) * 4;
      for (let c = 0; c < 4; c++) out.data[di + c] = img.data[si + c] ?? 0;
    }
  writeFileSync(`${OUT}/${name}-zoom.png`, PNG.sync.write(out));
}

mkdirSync(OUT, { recursive: true });
const browser = await chromium.launch({ channel: 'chromium', headless: true, args: ['--enable-gpu', '--ignore-gpu-blocklist', '--use-angle=metal'] });
const page = await browser.newPage({ viewport: { width: 390, height: 664 }, deviceScaleFactor: 2 });
const errors: string[] = [];
page.on('pageerror', (e) => errors.push(String(e)));
page.on('console', (m) => {
  if (m.type() === 'error') errors.push(m.text());
});
await page.goto(`${BASE}?nostart&hat=1`);
if (!(await wait(page, 'window.__moe !== undefined && window.__comedy !== undefined', 20000))) throw new Error('game did not start');
await wait(page, 'window.__moe.timing().ready !== undefined', 20000);
await page.waitForTimeout(900);
await snap(page, 'aim');
// The idle loop's watch check (commander-extra, the taller box) about 7.5 s into the aim.
await page.waitForTimeout(7000);
await snap(page, 'watch');
await page.evaluate(() => (window as unknown as W).__moe.setInput({ angle: 420, power: 960 }));
await page.evaluate(() => (window as unknown as W).__moe.tap());
await wait(page, "window.__moe?.phase() === 'power'");
await page.waitForTimeout(700);
await snap(page, 'power');
await page.evaluate(() => (window as unknown as W).__moe.tap());
await wait(page, "window.__moe?.phase() === 'landed' || window.__moe?.phase() === 'result'", 60000);
await wait(page, "window.__moe?.phase() === 'result'", 60000);
await page.waitForTimeout(1200);
await snap(page, 'result');
// Throw again: the reaction at the next aim (a cheer or a facepalm).
await page.evaluate(() => (window as unknown as W).__moe.tap());
await wait(page, "window.__moe?.phase() === 'angle'", 20000);
for (const ms of [300, 500, 500]) {
  await page.waitForTimeout(ms);
  await snap(page, `react-${ms}-${Date.now() % 1000}`);
}
console.log(errors.length === 0 ? 'ok' : errors.join(' | '));
await browser.close();
