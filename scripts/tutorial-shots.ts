/* global window, document -- these callbacks run inside the browser page. */
/**
 * Captures the first-play tutorial step by step and the start screen's Today card, in full Chromium on the GPU.
 * Writes to docs/shots/tutorial/.
 *
 * Needs a dev server: npm run dev:local -- --port 5229
 * Run: npx tsx scripts/tutorial-shots.ts [--size=390x664] [--reduced] [--keyboard]
 * TUT_URL overrides the address.
 */
import { mkdirSync, writeFileSync } from 'node:fs';
import { chromium, type Page } from 'playwright';

const URL = process.env.TUT_URL ?? 'http://localhost:5229/game.html';
const OUT = 'docs/shots/tutorial';
const arg = (k: string): string | undefined => process.argv.find((a) => a.startsWith(`--${k}=`))?.slice(k.length + 3);
const [W, H] = (arg('size') ?? '390x664').split('x').map(Number) as [number, number];
const REDUCED = process.argv.includes('--reduced');
const tag = `${W}x${H}${REDUCED ? '-reduced' : ''}${process.argv.includes('--notut') ? '-notut' : ''}`;

type TutState = { on: boolean; step: string | null; scale: number };
const moe = (page: Page, js: string): Promise<unknown> => page.evaluate(`window.__moe.${js}`);
const tut = (page: Page): Promise<TutState> => page.evaluate('window.__tutorial.state()') as Promise<TutState>;
const phase = (page: Page): Promise<string> => moe(page, 'phase()') as Promise<string>;

/** Fresh first throws until one meets a bomb in its first seconds (the forecast, window.greybox.events): the bomb step shows then. */
async function findBombThrow(page: Page): Promise<{ power: number; angle: number }> {
  for (const power of [1000, 900, 800, 700])
    for (const angle of [380, 430, 480, 530, 330, 580]) {
      await page.evaluate(() => localStorage.clear());
      await page.reload();
      await page.waitForSelector('.st-root', { timeout: 15000 });
      await page.waitForTimeout(500);
      await page.click('.st-throw', { force: true });
      await page.waitForFunction("window.__moe?.phase() === 'angle'");
      await page.waitForTimeout(500);
      await moe(page, `setInput({ power: ${power}, angle: ${angle} })`);
      await moe(page, 'tap()');
      await page.waitForFunction("window.__moe?.phase() === 'power'");
      await moe(page, 'tap()');
      await page.waitForFunction("window.__moe?.phase() === 'flight'", undefined, { timeout: 10000 });
      const first = (await page.evaluate("(window.greybox.events() || []).find((e) => e.type === 'blast')")) as { tick: number } | undefined;
      if (first !== undefined && first.tick < 120 * 7) return { power, angle };
    }
  return { power: 1000, angle: 430 };
}

async function main(): Promise<void> {
  mkdirSync(OUT, { recursive: true });
  const browser = await chromium.launch({ channel: 'chromium', headless: true, args: ['--enable-gpu', '--ignore-gpu-blocklist', '--use-angle=metal'] });
  const ctx = await browser.newContext({ viewport: { width: W, height: H }, deviceScaleFactor: 3, hasTouch: true, reducedMotion: REDUCED ? 'reduce' : 'no-preference' });
  const page = await ctx.newPage();
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('console', (m) => m.type() === 'error' && !m.text().includes('404') && errors.push(m.text()));
  await page.goto(`${URL}?lb=sample`);
  const input = arg('angle') !== undefined ? { power: Number(arg('power') ?? 1000), angle: Number(arg('angle')) } : await findBombThrow(page);
  console.log('input', input);
  await page.evaluate(() => localStorage.clear());
  // --notut: the same first throw with the tutorial off, to compare its distance (the tutorial must not change it).
  if (process.argv.includes('--notut')) await page.evaluate(() => localStorage.setItem('moe:tutorial', 'done'));
  await page.reload();
  await page.waitForSelector('.st-root', { timeout: 15000 });
  await page.waitForTimeout(1800);
  await page.screenshot({ path: `${OUT}/${tag}-0-start.png` });
  const card = await page.evaluate(() => {
    const r = document.querySelector('.td-card')?.getBoundingClientRect();
    return r === undefined ? null : { top: Math.round(r.top), bottom: Math.round(r.bottom), left: Math.round(r.left), right: Math.round(r.right) };
  });
  // How to play, top and bottom.
  await page.click('.st-how-btn');
  await page.waitForTimeout(900);
  await page.screenshot({ path: `${OUT}/${tag}-1-howto.png` });
  await page.evaluate(() => {
    const s = document.querySelector('.st-how-strip');
    if (s !== null) s.scrollTop = s.scrollHeight;
  });
  await page.waitForTimeout(400);
  await page.screenshot({ path: `${OUT}/${tag}-2-howto-everyday.png` });
  await page.click('.st-close');
  await page.waitForTimeout(400);
  // The tutorial throw.
  await page.click('.st-throw', { force: true });
  await page.waitForFunction("window.__moe?.phase() === 'angle'");
  await page.waitForTimeout(1200);
  await page.screenshot({ path: `${OUT}/${tag}-3-aim-angle.png` });
  await moe(page, `setInput({ power: ${input.power}, angle: ${input.angle} })`);
  await moe(page, 'tap()');
  await page.waitForFunction("window.__moe?.phase() === 'power'");
  await page.waitForTimeout(700);
  await page.screenshot({ path: `${OUT}/${tag}-4-aim-power.png` });
  await moe(page, 'tap()');
  const seen = new Set<string>();
  const log: unknown[] = [];
  const t0 = Date.now();
  let boostAt = 0;
  while (Date.now() - t0 < 60000) {
    const p = await phase(page);
    if (p === 'landed' || p === 'result') break;
    const s = await tut(page);
    if (process.argv.includes('--debug')) log.push({ t: Date.now() - t0, tick: await page.evaluate('window.greybox.tick()'), blasts: await page.evaluate("(window.greybox.events() || []).filter((e) => e.type === 'blast').map((e) => e.tick)"), s });
    const step = s.step;
    if (step !== null && !seen.has(step)) {
      seen.add(step);
      log.push({ step, at: Date.now() - t0, scale: s.scale });
      await page.waitForTimeout(step === 'dive' ? 300 : 650);
      const s2 = await tut(page);
      log.push({ step, after: true, scale: s2.scale });
      await page.screenshot({ path: `${OUT}/${tag}-5-${step}.png` });
      if (step === 'boost') boostAt = Date.now();
    }
    // Press BOOST a moment after its step shows, as a player would.
    if (boostAt > 0 && Date.now() - boostAt > 500 && !process.argv.includes('--nopush')) {
      boostAt = 0;
      await moe(page, 'tap()');
      log.push({ pushed: Date.now() - t0 });
    }
    await page.waitForTimeout(60);
  }
  await page.waitForSelector('.ue', { timeout: 30000 });
  await page.waitForTimeout(1800);
  await page.screenshot({ path: `${OUT}/${tag}-6-endcard.png` });
  const tip = await page.evaluate(() => document.querySelector('.tut-tip')?.textContent ?? null);
  const done = await page.evaluate(() => localStorage.getItem('moe:tutorial'));
  const distances = await moe(page, 'distances()');
  const report = { tag, card, log, tip, done, distances, errors };
  writeFileSync(`${OUT}/${tag}-report.json`, JSON.stringify(report, null, 2));
  console.log(JSON.stringify(report, null, 2));
  await browser.close();
}

void main();
