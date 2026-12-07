/* global window, document, getComputedStyle -- these callbacks run inside the browser page. */
/**
 * Captures the start screen, the leaderboard, and the how-to-play screen at
 * four sizes in full Chromium on the GPU, plus a frame-time sample while each
 * screen is open. Writes to docs/shots/start/.
 *
 * Needs a dev server: npm run dev:local -- --port 5184
 * Run: npx tsx scripts/start-shots.ts [--only=390x700] [--state=new|returning|done]
 * START_URL overrides the address.
 */
import { mkdirSync, writeFileSync } from 'node:fs';
import { chromium, type Page } from 'playwright';

const URL = process.env.START_URL ?? 'http://localhost:5184/game.html';
const OUT = 'docs/shots/start';
const arg = (k: string): string | undefined => process.argv.find((a) => a.startsWith(`--${k}=`))?.slice(k.length + 3);
const SIZES = [
  { w: 320, h: 568, dpr: 2 },
  { w: 390, h: 700, dpr: 3 },
  { w: 430, h: 932, dpr: 3 },
  { w: 1440, h: 900, dpr: 1 },
].filter((s) => arg('only') === undefined || arg('only') === `${s.w}x${s.h}`);
const STATE = arg('state') ?? 'new';

type Probe = { problems: string[]; small: string[]; fonts: string[] };

/** Layout checks: everything inside the viewport, tap targets 44 px or more, no system fonts, no scroll. */
async function probe(page: Page, sel: string): Promise<Probe> {
  return page.evaluate((root) => {
    const problems: string[] = [];
    const small: string[] = [];
    const fonts = new Set<string>();
    const W = window.innerWidth;
    const H = window.innerHeight;
    const scope = document.querySelector(root);
    if (scope === null) return { problems: [`no ${root}`], small, fonts: [] };
    for (const el of Array.from(scope.querySelectorAll<HTMLElement>('*'))) {
      const r = el.getBoundingClientRect();
      if (r.width === 0 || r.height === 0) continue;
      const cs = getComputedStyle(el);
      if (cs.visibility === 'hidden' || cs.opacity === '0') continue;
      if (r.left < -0.5 || r.top < -0.5 || r.right > W + 0.5 || r.bottom > H + 0.5) problems.push(`${el.className || el.tagName} outside ${Math.round(r.left)},${Math.round(r.top)},${Math.round(r.right)},${Math.round(r.bottom)}`);
      if (el.tagName === 'BUTTON' && (r.width < 44 || r.height < 44)) small.push(`${el.className} ${Math.round(r.width)}x${Math.round(r.height)}`);
      if ((el.textContent ?? '').trim() !== '' && el.children.length === 0) fonts.add(cs.fontFamily);
    }
    const doc = document.documentElement;
    if (doc.scrollHeight > H + 1 || doc.scrollWidth > W + 1) problems.push('page scrolls');
    return { problems, small, fonts: [...fonts] };
  }, sel);
}

/** Frame times (ms) over `ms` of real time, from requestAnimationFrame. */
async function frames(page: Page, ms: number): Promise<{ worst: number; median: number; n: number }> {
  // A string: the bundler's name helpers do not exist inside the page.
  return page.evaluate(`new Promise((done) => {
    const t = [];
    let last = performance.now();
    const end = last + ${ms};
    function step(now) {
      t.push(now - last);
      last = now;
      if (now < end) requestAnimationFrame(step);
      else {
        const s = t.slice(2).sort((a, b) => a - b);
        done({ worst: Math.round((s[s.length - 1] || 0) * 10) / 10, median: Math.round((s[Math.floor(s.length / 2)] || 0) * 10) / 10, n: s.length });
      }
    }
    requestAnimationFrame(step);
  })`);
}

type Moe = { phase(): string; tap(): void; setInput(i: { power?: number; angle?: number }): void };
const PHASE = "(window.__moe ? window.__moe.phase() : 'none')";

/** Plays `n` scored throws from a fresh day: start screen, three taps each, until it lands. */
async function playThrows(page: Page, n: number): Promise<void> {
  await page.evaluate(() => localStorage.clear());
  await page.reload();
  await page.waitForSelector('.st-root', { timeout: 15000 });
  await page.waitForTimeout(600);
  await page.click('.st-throw', { force: true });
  for (let i = 0; i < n; i++) {
    await page.waitForFunction(`${PHASE} === 'angle'`, undefined, { timeout: 30000 });
    await page.waitForTimeout(700);
    await page.evaluate((a) => {
      const m = (window as unknown as { __moe: Moe }).__moe;
      m.setInput({ power: 1000, angle: a });
      m.tap();
    }, 420 + i * 30);
    await page.waitForTimeout(300);
    await page.evaluate(() => (window as unknown as { __moe: Moe }).__moe.tap());
    await page.waitForTimeout(300);
    await page.evaluate(() => (window as unknown as { __moe: Moe }).__moe.tap());
    await page.waitForFunction(`${PHASE} === 'landed' || ${PHASE} === 'result'`, undefined, { timeout: 120000 });
    if (i < n - 1) {
      await page.waitForTimeout(400);
      await page.evaluate(() => (window as unknown as { __moe: Moe }).__moe.tap());
    }
  }
  await page.waitForTimeout(1200);
}

async function main(): Promise<void> {
  mkdirSync(OUT, { recursive: true });
  const browser = await chromium.launch({ channel: 'chromium', headless: true, args: ['--enable-gpu', '--ignore-gpu-blocklist', '--use-angle=metal'] });
  const report: Record<string, unknown> = {};
  for (const size of SIZES) {
    const tag = `${size.w}x${size.h}`;
    const ctx = await browser.newContext({ viewport: { width: size.w, height: size.h }, deviceScaleFactor: size.dpr, hasTouch: size.w < 900 });
    const page = await ctx.newPage();
    const errors: string[] = [];
    page.on('pageerror', (e) => errors.push(e.message));
    page.on('console', (m) => m.type() === 'error' && errors.push(m.text()));
    await page.goto(`${URL}?lb=${STATE === 'empty' ? 'empty' : 'sample'}`);
    await page.waitForSelector('.st-root', { timeout: 15000 });
    if (STATE === 'returning') await playThrows(page, 1);
    if (STATE === 'done') {
      // Three throws: the result card is the landing screen; its Leaderboard button opens the sheet.
      await playThrows(page, 3);
      await page.reload();
      await page.waitForSelector('.uc', { timeout: 20000 });
      await page.waitForTimeout(2500);
      await page.screenshot({ path: `${OUT}/done-result-${tag}.png` });
      const res = await probe(page, '.uc');
      await page.click('.uc-row button:has-text("Board")');
      await page.waitForTimeout(700);
      await page.screenshot({ path: `${OUT}/done-leaderboard-${tag}.png` });
      const board = await probe(page, '.st-sheet');
      await page.click('.st-close');
      await page.waitForTimeout(400);
      await page.click('.uc-home');
      await page.waitForTimeout(1200);
      await page.screenshot({ path: `${OUT}/done-home-${tag}.png` });
      report[tag] = { result: res, leaderboard: board, home: await probe(page, '.st-root'), errors };
      console.log(tag, JSON.stringify(report[tag]));
      await ctx.close();
      continue;
    }
    if (STATE === 'returning') {
      await page.reload();
      await page.waitForSelector('.st-root', { timeout: 15000 });
    }
    await page.waitForTimeout(1600);
    const out: Record<string, unknown> = {};
    await page.screenshot({ path: `${OUT}/${STATE}-start-${tag}.png` });
    out['start'] = { ...(await probe(page, '.st-root')), frames: await frames(page, 2000) };
    // The leaderboard.
    await page.click('.st-lb-btn');
    await page.waitForTimeout(700);
    await page.screenshot({ path: `${OUT}/${STATE}-leaderboard-${tag}.png` });
    out['leaderboard'] = { ...(await probe(page, '.st-sheet')), frames: await frames(page, 1500) };
    await page.click('.st-close');
    await page.waitForTimeout(500);
    // How to play.
    await page.click('.st-how-btn');
    await page.waitForTimeout(1300);
    await page.screenshot({ path: `${OUT}/${STATE}-howto-${tag}.png` });
    out['howto'] = { ...(await probe(page, '.st-sheet')), frames: await frames(page, 1500) };
    await page.click('.st-close');
    await page.waitForTimeout(500);
    // Start: the screen slides away and the aim begins.
    await page.click('.st-throw', { force: true });
    await page.waitForTimeout(150);
    await page.screenshot({ path: `${OUT}/${STATE}-leaving-${tag}.png` });
    await page.waitForTimeout(600);
    await page.screenshot({ path: `${OUT}/${STATE}-aim-${tag}.png` });
    out['chip'] = await page.locator('.st-chip:not([hidden])').count();
    out['phase'] = await page.evaluate(() => (window as unknown as { __moe?: { phase(): string } }).__moe?.phase());
    out['errors'] = errors;
    report[tag] = out;
    console.log(tag, JSON.stringify(out));
    await ctx.close();
  }
  writeFileSync(`${OUT}/report-${STATE}.json`, JSON.stringify(report, null, 2));
  await browser.close();
}

void main();
