/* global window */
/**
 * Captures the aim screen, mid flight, and landed on a Low Gravity day, in full Chromium on the GPU,
 * at 390x664 (phone) and 1440x900 (desktop). Needs a dev server: npm run dev:local -- --port 5196.
 * Run: npx tsx scripts/hudfix-shots.ts <tag>   Writes docs/shots/hudfix/<tag>-<aim|flight|stop|landed>-<phone|desk>.png.
 */
import { mkdirSync } from 'node:fs';
import { chromium, type Page } from 'playwright';

const BASE = process.env.HUDFIX_URL ?? 'http://localhost:5196/game.html';
const OUT = 'docs/shots/hudfix';
const TAG = process.argv[2] ?? 'shot';
const SIZES = [
  { w: 390, h: 664, dpr: 3, tag: 'phone', mobile: true },
  { w: 1440, h: 900, dpr: 1, tag: 'desk', mobile: false },
];
type Moe = { phase(): string; tap(): void; setInput(i: { power?: number; angle?: number }): void };
type Win = typeof window & { __moe: Moe };
const phase = (page: Page): Promise<string> => page.evaluate(() => (window as Win).__moe.phase());

async function main(): Promise<void> {
  mkdirSync(OUT, { recursive: true });
  const browser = await chromium.launch({ channel: 'chromium', args: ['--enable-gpu', '--ignore-gpu-blocklist', '--use-angle=metal'] });
  for (const s of SIZES) {
    const ctx = await browser.newContext({ viewport: { width: s.w, height: s.h }, deviceScaleFactor: s.dpr, isMobile: s.mobile, hasTouch: s.mobile });
    await ctx.addInitScript(() => {
      if (localStorage.getItem('moe:throws') === null) localStorage.setItem('moe:throws', '9');
    });
    const page = await ctx.newPage();
    page.on('pageerror', (e) => console.log('pageerror', String(e)));
    await page.goto(`${BASE}?nostart&twist=lowGravity`);
    await page.waitForFunction("window.__moe !== undefined && window.__moe?.phase() === 'angle'", undefined, { timeout: 60000 });
    await page.waitForTimeout(1500);
    const out = (n: string): string => `${OUT}/${TAG}-${n}-${s.tag}.png`;
    await page.screenshot({ path: out('aim') });
    await page.evaluate(() => (window as Win).__moe.setInput({ power: 1000, angle: 520 }));
    for (let i = 0; i < 200 && (await phase(page)) === 'angle'; i++) {
      await page.evaluate(() => (window as Win).__moe.tap());
      await page.waitForTimeout(50);
    }
    await page.waitForTimeout(300);
    await page.evaluate(() => (window as Win).__moe.tap());
    await page.waitForFunction("window.__moe?.phase() === 'flight'", undefined, { timeout: 10000 }).catch(() => undefined);
    await page.waitForTimeout(2500);
    await page.screenshot({ path: out('flight') });
    await page.waitForFunction("window.__moe?.phase() === 'landed'", undefined, { timeout: 120000 });
    // 0.7 s after the stop: when the commander's framed inset used to show (0.28 to 1.5 s).
    await page.waitForTimeout(700);
    await page.screenshot({ path: out('stop') });
    await page.waitForTimeout(800);
    await page.screenshot({ path: out('landed') });
    console.log(s.tag, 'done');
    await ctx.close();
  }
  await browser.close();
}
void main();
