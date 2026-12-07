/* global window -- the callbacks run inside the browser page. */
/**
 * The splash next to the game's own view of the same land, for the "art as good as the game" review.
 * For each day: the splash, then the game on that day (?day=) with the camera at the middle of the
 * splash's land (window.__moe.peek), the Camp's aim screen when the land is the Camp. Wide card
 * (700 x 510 on a 2x screen) and phone (390 x 664 on a 2x screen), full Chromium on the GPU.
 * Needs the local server: npm run dev:local -- --port 5191
 * Run: npx tsx art/splash/compare.ts 2026-11-16:dunes:380 2026-11-18:edge:2300 2026-11-20:camp:0
 */
import { chromium } from 'playwright';
import { PNG } from 'pngjs';
import { Img } from '../image';

const BASE = process.env.SPLASH_BASE ?? 'http://localhost:5191';
const OUT = process.env.SPLASH_OUT ?? 'docs/splash/compare.png';
const SIZES = [
  { w: 700, h: 510 },
  { w: 390, h: 664 },
];

function fromPng(buf: Buffer): Img {
  const png = PNG.sync.read(buf);
  const img = new Img(png.width, png.height);
  img.data.set(png.data);
  return img;
}

async function main(): Promise<void> {
  const days = process.argv.slice(2).map((a) => {
    const [day = '', land = '', m = '0'] = a.split(':');
    return { day, land, m: Number(m) };
  });
  const browser = await chromium.launch({ channel: 'chromium' });
  const rows: Img[][] = [];
  for (const size of SIZES) {
    const ctx = await browser.newContext({ viewport: { width: size.w, height: size.h }, deviceScaleFactor: 2 });
    await ctx.addInitScript('window.__name = (f) => f;');
    const page = await ctx.newPage();
    const row: Img[] = [];
    for (const d of days) {
      await page.goto(`${BASE}/splash.html?day=${d.day}&data=played`, { waitUntil: 'load' });
      await page.waitForTimeout(900);
      row.push(fromPng(await page.screenshot()));
      await page.goto(`${BASE}/game.html?day=${d.day}&from=splash`, { waitUntil: 'load' });
      await page.waitForTimeout(5000);
      if (d.m > 0) {
        await page.evaluate((m) => (window as unknown as { __moe?: { peek: (m: number) => void } }).__moe?.peek(m), d.m);
        await page.waitForTimeout(2500);
      }
      row.push(fromPng(await page.screenshot()));
      console.log(`${size.w}x${size.h} ${d.day} ${d.land}`);
    }
    rows.push(row);
    await ctx.close();
  }
  await browser.close();
  // Wide rows at half size: splash, game, splash, game...; the phone row under them.
  const gap = 8;
  const half = (src: Img): Img => {
    const out = new Img(Math.floor(src.w / 2), Math.floor(src.h / 2));
    for (let y = 0; y < out.h; y++)
      for (let x = 0; x < out.w; x++) {
        const i = (y * 2 * src.w + x * 2) * 4;
        out.set(x, y, [src.data[i] ?? 0, src.data[i + 1] ?? 0, src.data[i + 2] ?? 0]);
      }
    return out;
  };
  const cells = rows.map((r) => r.map(half));
  const width = Math.max(...cells.map((r) => r.reduce((s, c) => s + c.w + gap, gap)));
  const height = cells.reduce((s, r) => s + Math.max(...r.map((c) => c.h)) + gap, gap);
  const sheet = new Img(width, height);
  sheet.fill([40, 38, 60]);
  let y = gap;
  for (const r of cells) {
    let x = gap;
    r.forEach((c, i) => {
      sheet.blit(c, x, y);
      x += c.w + (i % 2 === 1 ? gap * 3 : gap);
    });
    y += Math.max(...r.map((c) => c.h)) + gap;
  }
  sheet.save(OUT);
}

void main();
