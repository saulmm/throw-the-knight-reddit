/**
 * Proof for the ligature fix (scripts/pixelify-noliga.py) and the copy pass: at 390 x 664, DPR 3, full Chromium on
 * the GPU. liga.png draws "first fire fly offer" as DOM text (with a `font:` shorthand, which resets
 * font-variant-ligatures), a button, a raw 2D canvas, and a Phaser Text; howto.png is How to play's "Every day"
 * list; words.png shows the in-flight words "BOOSTS FULL" and "STAR LINE! +1 BOOST" as the scene draws them.
 * Needs a dev server: npx vite --config vite.local.config.ts --port 5229.
 * Run: npx tsx scripts/liga-shots.ts   (LIGA_URL overrides the address, LIGA_OUT the folder)
 */
import { mkdirSync } from 'node:fs';
import { homedir } from 'node:os';
import { chromium } from 'playwright';

const BASE = process.env.LIGA_URL ?? 'http://localhost:5229';
const OUT = process.env.LIGA_OUT ?? `${homedir()}/Desktop/ThrowTheKnight-assets/copyfix`;
const W = 'first fire fly offer';

const PROBE = `(() => {
  const add = (tag, text, css) => { const d = document.createElement(tag); d.textContent = text; d.style.cssText = 'position:fixed;z-index:99999;' + css; document.body.appendChild(d); };
  add('div', 'DOM: ${W}', 'left:8px;top:120px;font:700 26px "Pixelify Sans";color:#fff;background:#1b192e;padding:6px');
  add('button', 'BTN: ${W}', 'left:8px;top:170px;font:700 22px "Pixelify Sans"');
  const c = document.createElement('canvas'); c.width = 380; c.height = 50;
  c.style.cssText = 'position:fixed;left:4px;top:220px;z-index:99999;background:#1b192e';
  const g = c.getContext('2d'); g.font = '700 26px "Pixelify Sans"'; g.fillStyle = '#ffd75a'; g.fillText('2D: ${W}', 6, 34);
  document.body.appendChild(c);
  const s = window.__moe.scene();
  s.add.text(s.cameras.main.width / 2, s.cameras.main.height * 0.55, 'PHASER: ${W}', { fontFamily: '"Pixelify Sans", monospace', fontSize: '26px', fontStyle: '700', color: '#ffd75a', stroke: '#1b192e', strokeThickness: 7 }).setOrigin(0.5).setDepth(999).setScrollFactor(0);
})()`;

const WORDS = `(() => {
  const s = window.__moe.scene(); const w = s.cameras.main.width; const h = s.cameras.main.height;
  const sc = (t) => t.setOrigin(0.5).setDepth(999).setScrollFactor(0).setScale(0.6);
  sc(s.add.text(w / 2, h * 0.54, 'BOOSTS FULL', { fontSize: '40px', fontStyle: '700', fontFamily: '"Pixelify Sans", monospace', color: '#fff3c4', stroke: '#1b192e', strokeThickness: 9 }));
  sc(s.add.text(w / 2, h * 0.6, 'STAR LINE! +1 BOOST', { fontSize: '40px', fontStyle: '700', fontFamily: '"Pixelify Sans", monospace', color: '#fff58c', stroke: '#943b1e', strokeThickness: 8 }));
})()`;

async function main(): Promise<void> {
  mkdirSync(OUT, { recursive: true });
  const browser = await chromium.launch({ channel: 'chromium', headless: true, args: ['--enable-gpu', '--ignore-gpu-blocklist', '--use-angle=metal'] });
  const page = await browser.newPage({ viewport: { width: 390, height: 664 }, deviceScaleFactor: 3 });
  page.on('pageerror', (e) => console.log('page error:', String(e)));
  const open = async (): Promise<void> => {
    await page.goto(`${BASE}/game.html`);
    await page.waitForFunction('window.__moe !== undefined', undefined, { timeout: 90000 });
    await page.waitForTimeout(3500);
  };
  await open();
  await page.evaluate(PROBE);
  await page.waitForTimeout(400);
  await page.screenshot({ path: `${OUT}/liga.png` });
  await open();
  await page.evaluate(WORDS);
  await page.waitForTimeout(400);
  await page.screenshot({ path: `${OUT}/words.png` });
  await open();
  await page.click('.st-how-btn', { force: true });
  await page.waitForTimeout(1500);
  await page.evaluate(`document.querySelector('.td-every')?.scrollIntoView({ block: 'start' })`);
  await page.waitForTimeout(500);
  await page.screenshot({ path: `${OUT}/howto.png` });
  await browser.close();
}

void main();
