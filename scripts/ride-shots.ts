/* global window -- these callbacks run inside the browser page. */
/**
 * Three frames of a creature ride (src/client/scene/creatureRides.ts) at 390 x 664, DPR 3, in full Chromium on the
 * GPU: a creature of `kind` on the throw's path (?creature=<kind>) on a day whose order holds its zone, captured
 * RIDE_AT ms after the mount (default 250, 1400, 2900: the mount, the ride, near the toss).
 * Needs a dev server: npx vite --config vite.local.config.ts --port 5198.
 * Run: npx tsx scripts/ride-shots.ts <kind> <day>   (RIDE_URL, RIDE_OUT, RIDE_PREFIX override the address, folder, names)
 */
import { mkdirSync } from 'node:fs';
import { chromium, type Page } from 'playwright';

const BASE = process.env.RIDE_URL ?? 'http://localhost:5198/game.html';
const OUT = process.env.RIDE_OUT ?? 'docs/shots/rides';
const PREFIX = process.env.RIDE_PREFIX ?? 'ride';
const KIND = process.argv[2] ?? 'turtle';
const DAY = process.argv[3] ?? '2026-11-17';
const AT = (process.env.RIDE_AT ?? '250,1400,2900').split(',').map(Number);

type Moe = { phase(): string; tap(): void; setInput(i: { power?: number; angle?: number }): void; simInputs(): { events: { type: string; kind?: string }[] } | null };

async function until(page: Page, fn: string, ms: number): Promise<boolean> {
  try {
    await page.waitForFunction(fn, undefined, { timeout: ms, polling: 10 });
    return true;
  } catch {
    return false;
  }
}

async function main(): Promise<void> {
  mkdirSync(OUT, { recursive: true });
  const browser = await chromium.launch({ channel: 'chromium', headless: true, args: ['--enable-gpu', '--ignore-gpu-blocklist', '--use-angle=metal'] });
  const page = await browser.newPage({ viewport: { width: 390, height: 664 }, deviceScaleFactor: 3 });
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(`pageerror: ${String(e)}`));
  page.on('response', (r) => {
    if (r.status() >= 400) errors.push(`http ${r.status()}: ${r.url()}`);
  });
  page.on('console', (m) => {
    if (m.type() === 'error' && !m.text().startsWith('Failed to load resource')) errors.push(`console: ${m.text()}`);
  });
  await page.goto(`${BASE}?nostart&day=${DAY}&creature=${KIND}`);
  await until(page, "window.__moe !== undefined && window.__moe?.phase() === 'angle'", 90000);
  await page.evaluate(() => (window as unknown as { __moe: Moe }).__moe.setInput({ power: 900, angle: 420 }));
  await page.evaluate(() => (window as unknown as { __moe: Moe }).__moe.tap());
  await until(page, "window.__moe?.phase() === 'power'", 10000);
  await page.waitForTimeout(300);
  await page.evaluate(() => (window as unknown as { __moe: Moe }).__moe.tap());
  await until(page, "window.__moe?.phase() === 'flight'", 10000);
  const rode = await until(page, "(window.__moe.simInputs()?.events ?? []).some((e) => e.type === 'creatureRide')", 60000);
  if (!rode) console.log(`${KIND}: no ride on this throw`);
  else {
    let last = 0;
    for (const ms of AT) {
      await page.waitForTimeout(ms - last);
      last = ms;
      await page.screenshot({ path: `${OUT}/${PREFIX}-${KIND}-${ms}ms.png` });
    }
    console.log(`${KIND}: ride captured on ${DAY}`);
  }
  console.log(errors.length === 0 ? 'errors: none' : `errors:\n  ${errors.join('\n  ')}`);
  await browser.close();
}

void main();
