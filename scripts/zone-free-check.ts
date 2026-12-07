/* global window -- these callbacks run inside the browser page. */
/**
 * Checks the zone-only sheet freeing (GbaArt.tendZones) across a ride: on a Crystal Canyon day, a gem mole on the
 * throw's path (?creature=mole) is ridden, the next aim waits until the mole's sheets are freed, and the next throw
 * rides a mole again on rebuilt sheets. Captures each ride at 390 x 664, DPR 3, in full Chromium on the GPU, and
 * reports page errors, console errors, and the built creature sheet count at each step.
 * Needs a dev server: npx vite --config vite.local.config.ts --port 5191.
 * Run: npx tsx scripts/zone-free-check.ts   (FREE_URL, FREE_DAY, FREE_OUT override the address, day, and folder)
 */
import { mkdirSync } from 'node:fs';
import { chromium, type Page } from 'playwright';

const BASE = process.env.FREE_URL ?? 'http://localhost:5191/game.html';
const DAY = process.env.FREE_DAY ?? '2026-11-13';
const OUT = process.env.FREE_OUT ?? 'docs/shots/zone-free';

type Moe = {
  phase(): string;
  tap(): void;
  again(): void;
  setInput(i: { power?: number; angle?: number }): void;
  art(): { built: number; creatures: number; zone: string[] };
  simInputs(): { events: { type: string; kind?: string }[] } | null;
};

async function until(page: Page, fn: string, ms: number): Promise<boolean> {
  try {
    await page.waitForFunction(fn, undefined, { timeout: ms });
    return true;
  } catch {
    return false;
  }
}

async function throwAndRide(page: Page, tag: string): Promise<string> {
  await page.evaluate(() => (window as unknown as { __moe: Moe }).__moe.setInput({ power: 900, angle: 420 }));
  await until(page, "window.__moe?.phase() === 'angle'", 30000);
  await page.evaluate(() => (window as unknown as { __moe: Moe }).__moe.tap());
  await until(page, "window.__moe?.phase() === 'power'", 10000);
  await page.waitForTimeout(300);
  await page.evaluate(() => (window as unknown as { __moe: Moe }).__moe.tap());
  await until(page, "window.__moe?.phase() === 'flight'", 10000);
  const rode = await until(page, "(window.__moe.simInputs()?.events ?? []).some((e) => e.type === 'creatureRide')", 60000);
  if (rode) {
    await page.waitForTimeout(700);
    await page.screenshot({ path: `${OUT}/${tag}-ride.png` });
  }
  const kind = await page.evaluate(() => (window as unknown as { __moe: Moe }).__moe.simInputs()?.events.find((e) => e.type === 'creatureRide')?.kind ?? 'none');
  await until(page, "window.__moe?.phase() === 'landed' || window.__moe?.phase() === 'result'", 120000);
  return `${tag}: ride ${rode ? kind : 'none'}, built sheets ${JSON.stringify(await page.evaluate(() => (window as unknown as { __moe: Moe }).__moe.art()))}`;
}

async function main(): Promise<void> {
  mkdirSync(OUT, { recursive: true });
  const browser = await chromium.launch({ channel: 'chromium', headless: true, args: ['--enable-gpu', '--ignore-gpu-blocklist', '--use-angle=metal'] });
  const page = await browser.newPage({ viewport: { width: 390, height: 664 }, deviceScaleFactor: 3 });
  const errors: string[] = [];
  page.on('response', (r) => {
    if (r.status() >= 400) errors.push(`http ${r.status()}: ${r.url()}`);
  });
  page.on('pageerror', (e) => errors.push(`pageerror: ${String(e)}`));
  page.on('console', (m) => {
    if (m.type() === 'error' || /texture|frame/i.test(m.text())) errors.push(`console ${m.type()}: ${m.text()}`);
  });
  await page.goto(`${BASE}?nostart&day=${DAY}&creature=mole`);
  await until(page, "window.__moe !== undefined && window.__moe?.phase() === 'angle'", 90000);
  console.log(await throwAndRide(page, 'throw1'));
  await page.evaluate(() => (window as unknown as { __moe: Moe }).__moe.again());
  // At the aim the view is far from the canyon: the mole's sheets go after ZONE_FREE_MS (3 s).
  await page.waitForTimeout(6000);
  console.log(`aim after 6 s: built sheets ${JSON.stringify(await page.evaluate(() => (window as unknown as { __moe: Moe }).__moe.art()))}`);
  await page.screenshot({ path: `${OUT}/aim-after-free.png` });
  console.log(await throwAndRide(page, 'throw2'));
  console.log(errors.length === 0 ? 'errors: none' : `errors:\n  ${errors.join('\n  ')}`);
  await browser.close();
}

void main();
