/* global window, document -- these callbacks run inside the browser page. */
/**
 * Captures the Reddit layer at 390x664 in full Chromium: the splash (played, new day, logged out), the start screen,
 * and the end card of a scored throw with the local fake community (?crowd).
 * Needs a dev server: npm run dev:local -- --port 5195. Run: npx tsx scripts/reddity-shots.ts [tag]
 * Writes to REDDITY_OUT (default docs/shots/reddity).
 */
import { mkdirSync } from 'node:fs';
import { chromium, type Page } from 'playwright';

const BASE = process.env.REDDITY_URL ?? 'http://localhost:5195';
const OUT = process.env.REDDITY_OUT ?? 'docs/shots/reddity';
const TAG = process.argv[2] ?? 'now';
/** Extra query for the game pages, for example `&day=2026-11-16&placed=none`. */
const Q = process.env.REDDITY_Q ?? '';

type Moe = { phase(): string; tap(): void; setInput(i: { power?: number; angle?: number }): void };
type Win = typeof window & { __moe: Moe };
const phase = (page: Page): Promise<string> => page.evaluate(() => (window as Win).__moe.phase());

async function throwOnce(page: Page, power: number, angle: number): Promise<void> {
  await page.waitForFunction("window.__moe.phase() === 'angle'", undefined, { timeout: 60000 });
  await page.evaluate(([p, a]) => (window as Win).__moe.setInput({ power: p, angle: a }), [power, angle] as const);
  for (let i = 0; i < 200 && (await phase(page)) === 'angle'; i++) {
    await page.evaluate(() => (window as Win).__moe.tap());
    await page.waitForTimeout(50);
  }
  await page.waitForFunction("window.__moe.phase() === 'power'", undefined, { timeout: 10000 });
  await page.waitForTimeout(300);
  await page.evaluate(() => (window as Win).__moe.tap());
  await page.waitForFunction("window.__moe.phase() === 'landed'", undefined, { timeout: 120000 });
}

async function main(): Promise<void> {
  mkdirSync(OUT, { recursive: true });
  const browser = await chromium.launch({ channel: 'chromium', args: ['--enable-gpu', '--ignore-gpu-blocklist', '--use-angle=metal'] });
  const ctx = await browser.newContext({ viewport: { width: 390, height: 664 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true });
  await ctx.addInitScript(() => {
    if (localStorage.getItem('moe:throws') === null) localStorage.setItem('moe:throws', '9');
  });
  const page = await ctx.newPage();
  page.on('pageerror', (e) => console.log('pageerror', String(e)));
  for (const [state, day] of [['played', '2026-11-24'], ['played', '2026-11-25'], ['new-day', '2026-11-24'], ['logged-out', '2026-11-26']] as const) {
    await page.goto(`${BASE}/splash.html?day=${day}&data=${state}`);
    await page.waitForTimeout(1500);
    await page.screenshot({ path: `${OUT}/${TAG}-splash-${state}-${day}.png` });
  }
  const only = process.env.REDDITY_ONLY;
  if (only === 'splash') return void (await browser.close());
  // Local review data only: ?flags=sample (other players' signs) and ?lb=sample (the board); the server sends real ones.
  await page.goto(`${BASE}/game.html?flags=sample&lb=sample${Q}`);
  await page.waitForSelector('.st-root', { timeout: 60000 });
  await page.waitForTimeout(2500);
  await page.screenshot({ path: `${OUT}/${TAG}-start.png` });
  await page.goto(`${BASE}/game.html?nostart&flags=sample${Q}`);
  await page.waitForFunction("window.__moe !== undefined && window.__moe.phase() === 'angle'", undefined, { timeout: 60000 });
  const throws: [number, number][] = (process.env.REDDITY_THROWS ?? '300:400,1000:520,300:400,300:400,300:400').split(',').map((t) => t.split(':').map(Number) as [number, number]);
  for (let i = 0; i < throws.length; i++) {
    const [p, a] = throws[i] ?? [300, 400];
    await throwOnce(page, p, a);
    await page.waitForFunction("document.querySelector('.ue:not(.ue-wait):not(.ue-out)') !== null", undefined, { timeout: 15000 });
    await page.waitForTimeout(900);
    if (i < 2) await page.screenshot({ path: `${OUT}/${TAG}-end-${i + 1}.png` });
    await page.click('.ue .uc-main', { force: true });
    if (i < throws.length - 1) await page.waitForFunction("window.__moe.phase() === 'angle'", undefined, { timeout: 15000 });
  }
  await page.waitForFunction("window.__moe.phase() === 'result'", undefined, { timeout: 15000 });
  await page.waitForTimeout(2800);
  await page.screenshot({ path: `${OUT}/${TAG}-result.png` });
  await browser.close();
}
void main();
