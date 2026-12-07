/* global window, document -- these callbacks run inside the browser page. */
/**
 * The end card must show after every throw but the day's last scored one, in a row in one session (user,
 * 2026-11-16: "appeared once but again is not appearing"). Plays the five scored throws and then practice throws
 * in full Chromium on the GPU, and throws again each time in a different way: the card's button, Space, Enter, a
 * tap on the dim. Every other throw also gets a Space press or a tap right at the stop, before the card is in (that
 * brings the card at once; it used to leave it hidden for good). It fails (exit code 1) when a card does not show
 * within 2 s of the stop.
 * Needs a dev server: npm run dev:local -- --port 5191.
 * Run: npx tsx scripts/endcard-repeat.ts [--phone] [--practice N]
 */
import { chromium, type Page } from 'playwright';

const BASE = process.env.ENDCARD_URL ?? 'http://localhost:5191/game.html';
const phone = process.argv.includes('--phone');
const SIZE = phone ? { w: 390, h: 664, dpr: 3 } : { w: 1444, h: 1148, dpr: 1 };
const PRACTICE = Number(process.argv[process.argv.indexOf('--practice') + 1] ?? 6) || 6;

type Moe = { phase(): string; tap(): void; setInput(i: { power?: number; angle?: number }): void };
type Win = typeof window & { __moe: Moe };

const phase = (page: Page): Promise<string> => page.evaluate(() => (window as Win).__moe.phase());

async function throwOnce(page: Page, power: number, angle: number): Promise<void> {
  await page.waitForFunction("window.__moe?.phase() === 'angle'", undefined, { timeout: 60000 });
  await page.evaluate(([p, a]) => (window as Win).__moe.setInput({ power: p, angle: a }), [power, angle] as const);
  for (let i = 0; i < 200 && (await phase(page)) === 'angle'; i++) {
    await page.evaluate(() => (window as Win).__moe.tap());
    await page.waitForTimeout(50);
  }
  await page.waitForFunction("window.__moe?.phase() === 'power'", undefined, { timeout: 10000 });
  await page.waitForTimeout(300);
  await page.evaluate(() => (window as Win).__moe.tap());
  await page.waitForFunction("window.__moe?.phase() === 'landed'", undefined, { timeout: 120000 });
}

/** True when a visible end card is on screen within 2 s of the stop. */
async function cardShows(page: Page): Promise<boolean> {
  const up = "(() => { const c = document.querySelector('.ue:not(.ue-wait):not(.ue-out)'); if (c === null) return false; const r = c.getBoundingClientRect(); return getComputedStyle(c).visibility === 'visible' && r.width > 0 && r.top >= 0 && r.bottom <= window.innerHeight; })()";
  return page
    .waitForFunction(up, undefined, { timeout: 2000 })
    .then(() => true)
    .catch(() => false);
}

/** Throw again, by the n-th way: the main button, Space, Enter, a tap on the dim above the card. */
async function again(page: Page, n: number): Promise<string> {
  await page.waitForTimeout(400);
  const way = ['button', 'Space', 'Enter', 'tap'][n % 4] as string;
  if (way === 'button') await page.click('.ue .uc-main');
  else if (way === 'tap') await page.mouse.click(SIZE.w / 2, SIZE.h * 0.12);
  else await page.keyboard.press(way);
  await page.waitForFunction("window.__moe?.phase() === 'angle'", undefined, { timeout: 10000 });
  return way;
}

async function main(): Promise<void> {
  const browser = await chromium.launch({ channel: 'chromium', args: ['--enable-gpu', '--ignore-gpu-blocklist', '--use-angle=metal'] });
  const ctx = await browser.newContext({ viewport: { width: SIZE.w, height: SIZE.h }, deviceScaleFactor: SIZE.dpr, isMobile: phone, hasTouch: phone });
  await ctx.addInitScript(() => {
    if (localStorage.getItem('moe:throws') === null) localStorage.setItem('moe:throws', '9');
  });
  const page = await ctx.newPage();
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(String(e)));
  page.on('console', (m) => {
    if (m.type() === 'error') errors.push(`console: ${m.text()}`);
  });
  await page.goto(`${BASE}?nostart`);
  await page.waitForFunction("window.__moe !== undefined && window.__moe?.phase() === 'angle'", undefined, { timeout: 60000 });
  let fails = 0;
  let n = 0;
  const check = async (label: string): Promise<void> => {
    // An early press at the stop, before the card is in: Space, then a tap on the scene, on alternate throws.
    const early = n % 2 === 1 ? (n % 4 === 1 ? 'Space' : 'tap') : null;
    if (early === 'Space') await page.keyboard.press('Space');
    else if (early === 'tap') await page.mouse.click(SIZE.w / 2, SIZE.h * 0.12);
    if (early !== null) label += ` (early ${early})`;
    const ok = await cardShows(page);
    if (!ok) fails++;
    console.log(`${label}: ${ok ? 'card' : 'NO CARD'}${errors.length > 0 ? `  errors: ${errors.splice(0).join(' | ')}` : ''}`);
  };
  const scored: [number, number][] = [[950, 340], [300, 400], [1000, 520], [700, 300], [300, 400]];
  for (let i = 0; i < scored.length; i++) {
    const [p, a] = scored[i] as [number, number];
    await throwOnce(page, p, a);
    if (i === scored.length - 1) break;
    await check(`scored ${i + 1}`);
    console.log(`  again by ${await again(page, n++)}`);
  }
  await page.waitForFunction("window.__moe?.phase() === 'result'", undefined, { timeout: 15000 });
  await page.waitForTimeout(2600);
  await page.click('.uc .uc-btn:has-text("Practice")');
  for (let i = 0; i < PRACTICE; i++) {
    await throwOnce(page, [950, 600, 1000, 450, 800, 300][i % 6] as number, [340, 350, 520, 600, 250, 400][i % 6] as number);
    await check(`practice ${i + 1}`);
    console.log(`  again by ${await again(page, n++)}`);
  }
  await browser.close();
  console.log(fails === 0 ? 'PASS: a card after every throw' : `FAIL: ${fails} throws with no card`);
  process.exit(fails === 0 ? 0 : 1);
}

void main();
