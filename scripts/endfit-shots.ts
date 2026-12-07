/* global window, document -- these callbacks run inside the browser page. */
/**
 * The end card's fit (result.ts fitEnd) at 375 x 667, DPR 3, in full Chromium: one throw, then the card is filled
 * with every middle line (near miss, post, boosts, crew, tip, and a thanks row when the throw had none) and fitted
 * again. Saves the filled card before and after the fit and prints where the buttons end.
 * Needs a dev server: npx vite --config vite.local.config.ts --port 5189.
 * Run: npx tsx scripts/endfit-shots.ts   (ENDFIT_URL overrides the address, ENDFIT_OUT the folder, ENDFIT_VIEW=WxH)
 */
import { mkdirSync } from 'node:fs';
import { chromium } from 'playwright';

const BASE = process.env.ENDFIT_URL ?? 'http://localhost:5189';
const OUT = process.env.ENDFIT_OUT ?? 'docs/shots/endfit';
const [W, H] = (process.env.ENDFIT_VIEW ?? '375x667').split('x').map(Number) as [number, number];
type Moe = { phase(): string; tap(): void; setInput(i: { power?: number; angle?: number }): void };

async function main(): Promise<void> {
  mkdirSync(OUT, { recursive: true });
  const browser = await chromium.launch({ channel: 'chromium', headless: true, args: ['--enable-gpu', '--ignore-gpu-blocklist', '--use-angle=metal'] });
  const page = await browser.newPage({ viewport: { width: W, height: H }, deviceScaleFactor: 3 });
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(String(e)));
  await page.addInitScript(() => {
    try {
      localStorage.setItem('moe:tutorial', 'done');
    } catch {
      // No storage.
    }
  });
  await page.goto(`${BASE}/game.html`);
  await page.waitForFunction('window.__moe !== undefined', undefined, { timeout: 90000 });
  await page.waitForTimeout(4000);
  await page.click('.st-throw', { force: true });
  await page.waitForTimeout(1500);
  await page.evaluate(() => (window as unknown as { __moe: Moe }).__moe.setInput({ power: 700, angle: 400 }));
  await page.waitForFunction("window.__moe?.phase() === 'angle'", undefined, { timeout: 30000 });
  await page.evaluate(() => (window as unknown as { __moe: Moe }).__moe.tap());
  await page.waitForFunction("window.__moe?.phase() === 'power'", undefined, { timeout: 10000 });
  await page.waitForTimeout(300);
  await page.evaluate(() => (window as unknown as { __moe: Moe }).__moe.tap());
  await page.waitForFunction("document.querySelector('.ue:not(.ue-wait)') !== null", undefined, { timeout: 120000 });
  await page.waitForTimeout(1500);
  const report = async (tag: string): Promise<void> => {
    const r = await page.evaluate(() => {
      const a = document.querySelector('.ue-actions')!.getBoundingClientRect();
      return { bottom: Math.round(a.bottom), view: window.innerHeight, lines: [...document.querySelectorAll('.ue [data-pri]')].map((e) => e.textContent) };
    });
    console.log(tag, JSON.stringify(r));
    await page.screenshot({ path: `${OUT}/endfit-${W}x${H}-${tag}.png` });
  };
  await report('as-built');
  // A string, not a function: tsx would wrap the inner helper in a __name() the page does not have.
  await page.evaluate(`(() => {
    const card = document.querySelector('.ue');
    const actions = card.querySelector('.ue-actions');
    card.querySelectorAll('[data-pri]').forEach((e) => e.remove());
    for (const [cls, text, pri] of [
      ['ue-close', '3.2 m short of u/CatapultCarla!', '1'],
      ['ue-close', 'Just made 700 m', '1'],
      ['ue-close ue-crew', 'You beat the crew!', '3'],
      ['ue-tip', 'Save one for the finish: BOOST hops you on.', '4'],
      ['ue-line ue-boosts', 'Your boosts +188m', '2'],
    ]) {
      const d = document.createElement('div');
      d.className = cls;
      d.textContent = text;
      d.dataset.pri = pri;
      actions.before(d);
    }
    if (card.querySelector('[class*="thanks"]') === null) {
      const row = document.createElement('div');
      row.className = 'ue-close';
      row.style.height = '52px';
      row.textContent = "u/sample_cy's bomb launched you!  [Thanks!]";
      actions.before(row);
    }
  })()`);
  await report('filled');
  await page.evaluate(() => (window as unknown as { __fitEnd: (c: HTMLElement) => void }).__fitEnd(document.querySelector<HTMLElement>('.ue')!));
  await report('fitted');
  console.log(errors.length === 0 ? 'errors: none' : errors.join('\n'));
  await browser.close();
}

void main();
