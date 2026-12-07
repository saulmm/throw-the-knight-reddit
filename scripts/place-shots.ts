/* global window, document -- these callbacks run inside the browser page. */
/**
 * Captures the placement screen and the aim screen's twist chip in full Chromium on the GPU, at 390x664 and 375x667.
 * The placement screen: five short scored throws on the local fake, then the result card opens it (?place=open):
 * the first-time explainer, the placing screen, a drag, and the confirmation.
 * The twist: the aim screen of a fresh day on ?twist=lowGravity, with the rule line (0.6 s) and after it (4 s).
 * Needs a dev server: npm run dev:local -- --port 5217.
 * Run: npx tsx scripts/place-shots.ts [tag]   Writes docs/shots/place/<name>-<w>x<h>[-tag].png.
 */
import { mkdirSync } from 'node:fs';
import { chromium, type Browser, type Page } from 'playwright';

const BASE = process.env.PLACE_URL ?? 'http://localhost:5217/game.html';
const OUT = 'docs/shots/place';
const TAG = process.argv[2] ? `-${process.argv[2]}` : '';
const SIZES = [
  { w: 390, h: 664 },
  { w: 375, h: 667 },
];

type Moe = { phase(): string; tap(): void; again(): void; setInput(i: { power?: number; angle?: number }): void };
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
  await page.waitForTimeout(200);
  await page.evaluate(() => (window as Win).__moe.tap());
  await page.waitForFunction("window.__moe?.phase() === 'landed'", undefined, { timeout: 180000 });
}

/** Tap targets under 44 CSS px inside a selector. */
async function smallTargets(page: Page, sel: string): Promise<string[]> {
  return page.evaluate((s) => {
    const out: string[] = [];
    for (const b of document.querySelectorAll(`${s} button, ${s} [role="button"]`)) {
      const r = b.getBoundingClientRect();
      if (r.width === 0 || (b as HTMLElement).hidden) continue;
      if (r.width < 44 || r.height < 44) out.push(`${(b as HTMLElement).innerText || b.getAttribute('aria-label')}: ${Math.round(r.width)}x${Math.round(r.height)}`);
    }
    const panel = document.querySelector(s)?.getBoundingClientRect();
    if (panel !== undefined && (panel.top < 0 || panel.bottom > window.innerHeight || panel.left < 0 || panel.right > window.innerWidth))
      out.push(`panel outside the viewport: ${Math.round(panel.left)},${Math.round(panel.top)} to ${Math.round(panel.right)},${Math.round(panel.bottom)}`);
    return out;
  }, sel);
}

async function newPage(browser: Browser, w: number, h: number, errors: string[]): Promise<Page> {
  const ctx = await browser.newContext({ viewport: { width: w, height: h }, deviceScaleFactor: 3, isMobile: true, hasTouch: true });
  await ctx.addInitScript(() => {
    if (localStorage.getItem('moe:throws') === null) localStorage.setItem('moe:throws', '9');
  });
  const page = await ctx.newPage();
  page.on('pageerror', (e) => errors.push(String(e)));
  return page;
}

async function placeShots(browser: Browser, w: number, h: number, errors: string[]): Promise<void> {
  const page = await newPage(browser, w, h, errors);
  await page.goto(`${BASE}?nostart&place=open`);
  await page.waitForFunction("window.__moe !== undefined && window.__moe?.phase() === 'angle'", undefined, { timeout: 60000 });
  for (let i = 0; i < 5; i++) {
    await throwOnce(page, 260, 420);
    if (i < 4) {
      await page.waitForTimeout(400);
      await page.evaluate(() => (window as Win).__moe.again());
    }
  }
  await page.waitForSelector('.pl', { timeout: 30000 });
  await page.waitForTimeout(1500);
  // The first time: the three-picture explainer, then its main button goes on to placing.
  if (await page.isVisible('.pl-explain')) {
    await page.screenshot({ path: `${OUT}/place-how-${w}x${h}${TAG}.png` });
    console.log(`explainer ${w}x${h}`, (await smallTargets(page, '.pl')).join('; ') || 'all targets >= 44 px');
    await page.click('.pl .uc-main');
    await page.waitForTimeout(1200);
  }
  await page.screenshot({ path: `${OUT}/place-${w}x${h}${TAG}.png` });
  console.log(`place ${w}x${h}`, (await smallTargets(page, '.pl')).join('; ') || 'all targets >= 44 px');
  // Drag the field a little, then place.
  const strip = await page.$('.pl-view, .pl-strip');
  const box = await strip?.boundingBox();
  if (box) {
    await page.mouse.move(box.x + box.width * 0.5, box.y + box.height * 0.5);
    await page.mouse.down();
    await page.mouse.move(box.x + box.width * 0.62, box.y + box.height * 0.5, { steps: 6 });
    await page.mouse.up();
    await page.waitForTimeout(600);
    await page.screenshot({ path: `${OUT}/place-drag-${w}x${h}${TAG}.png` });
  }
  const main = await page.$('.pl .uc-main');
  if (main) {
    await main.click();
    await page.waitForTimeout(1600);
    await page.screenshot({ path: `${OUT}/place-done-${w}x${h}${TAG}.png` });
    console.log(`placed ${w}x${h}`, (await smallTargets(page, '.pl')).join('; ') || 'all targets >= 44 px');
  }
  await page.context().close();
}

async function twistShots(browser: Browser, w: number, h: number, errors: string[]): Promise<void> {
  const page = await newPage(browser, w, h, errors);
  await page.goto(`${BASE}?nostart&twist=lowGravity`);
  await page.waitForFunction("window.__moe !== undefined && window.__moe?.phase() === 'angle'", undefined, { timeout: 60000 });
  await page.waitForTimeout(600);
  await page.screenshot({ path: `${OUT}/twist-rule-${w}x${h}${TAG}.png` });
  await page.waitForTimeout(3600);
  await page.screenshot({ path: `${OUT}/twist-chip-${w}x${h}${TAG}.png` });
  const chip = await page.$('.twist-tag');
  const r = await chip?.boundingBox();
  console.log(`twist chip ${w}x${h}`, r ? `${Math.round(r.width)}x${Math.round(r.height)}` : 'none');
  if (chip && r) {
    await chip.tap({ timeout: 2000 }).catch(() => console.log("the chip takes no tap"));
    await page.waitForTimeout(500);
    await page.screenshot({ path: `${OUT}/twist-tap-${w}x${h}${TAG}.png` });
    console.log('phase after the chip tap (must stay angle):', await phase(page));
  }
  await page.context().close();
}

async function main(): Promise<void> {
  mkdirSync(OUT, { recursive: true });
  const browser = await chromium.launch({ channel: 'chromium', args: ['--enable-gpu', '--ignore-gpu-blocklist', '--use-angle=metal'] });
  const errors: string[] = [];
  const only = process.env.ONLY;
  for (const { w, h } of SIZES) {
    if (only !== 'twist') await placeShots(browser, w, h, errors);
    if (only !== 'place') await twistShots(browser, w, h, errors);
  }
  await browser.close();
  if (errors.length > 0) console.log('page errors:', errors);
}

void main();
