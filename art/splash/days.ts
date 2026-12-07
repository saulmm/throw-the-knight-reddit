/* global window, document -- the callbacks run inside the browser page. */
/**
 * Consecutive days side by side, for the "each day looks different" review.
 * Full Chromium on the GPU (channel: 'chromium'): one sheet per card size (the
 * phone at 390x664 under Reddit's top bar, and the wide feed card), and one
 * contact sheet with both.
 * Needs the local server: npm run dev:local -- --port 5191
 * Run: npx tsx art/splash/days.ts [first-day] [count]
 * SPLASH_REF=<url of splash.html at e3f2121> adds the approved reference to the contact sheet.
 */
import { mkdirSync } from 'node:fs';
import { chromium } from 'playwright';
import { PNG } from 'pngjs';
import { Img } from '../image';

const BASE = process.env.SPLASH_URL ?? 'http://localhost:5191/splash.html';
const OUT = process.env.SPLASH_OUT ?? 'docs/splash';
const SIZES = [
  { w: 390, h: 664 },
  { w: 1400, h: 1020 },
];

function addDays(day: string, n: number): string {
  const d = new Date(`${day}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}

function fromPng(buf: Buffer): Img {
  const png = PNG.sync.read(buf);
  const img = new Img(png.width, png.height);
  img.data.set(png.data);
  return img;
}

async function main(): Promise<void> {
  const first = process.argv[2] ?? '2026-11-16';
  const count = Number(process.argv[3] ?? 6);
  const sheets: Img[] = [];
  mkdirSync(OUT, { recursive: true });
  const browser = await chromium.launch({ channel: 'chromium' });
  for (const size of SIZES) {
    const ctx = await browser.newContext({ viewport: { width: size.w, height: size.h }, deviceScaleFactor: 1 });
    await ctx.addInitScript('window.__name = (f) => f;');
    const page = await ctx.newPage();
    const shots: Img[] = [];
    for (let i = 0; i < count; i++) {
      const day = addDays(first, i);
      await page.goto(`${BASE}?day=${day}&data=played${process.env.SPLASH_Q ?? ''}`, { waitUntil: 'load' });
      await page.waitForTimeout(700);
      const problems = await page.evaluate(() => {
        const out: string[] = [];
        for (const id of ['logo', 'play', 'challenge', 'tag', 'day', 'by', 'tagline']) {
          const r = document.getElementById(id)?.getBoundingClientRect();
          if (r === undefined || r.width === 0) continue;
          if (r.left < 0 || r.top < 0 || r.right > window.innerWidth + 0.5 || r.bottom > window.innerHeight + 0.5) out.push(`${id} outside`);
        }
        return out.concat(((window as unknown as { __splashComp?: string }).__splashComp ?? '?').toString());
      });
      console.log(`${size.w}x${size.h} ${day}: ${problems.join(', ')}`);
      shots.push(fromPng(await page.screenshot()));
    }
    await ctx.close();
    const gap = 8;
    const sheet = new Img(shots.reduce((s, im) => s + im.w + gap, gap), size.h + gap * 2);
    sheet.fill([40, 38, 60]);
    let x = gap;
    for (const im of shots) {
      sheet.blit(im, x, gap);
      x += im.w + gap;
    }
    sheet.save(`${OUT}/days-${size.w}x${size.h}.png`);
    sheets.push(sheet);
  }
  // The reference: the approved splash of e3f2121, served by SPLASH_REF (a worktree of that commit),
  // at the feed card's size on a 2x screen (700 x 510 CSS px), which is the same 1400 x 1020 picture.
  let ref: Img | null = null;
  if (process.env.SPLASH_REF !== undefined) {
    const ctx = await browser.newContext({ viewport: { width: 700, height: 510 }, deviceScaleFactor: 2 });
    await ctx.addInitScript('window.__name = (f) => f;');
    const page = await ctx.newPage();
    await page.goto(`${process.env.SPLASH_REF}?day=${first}&data=played`, { waitUntil: 'load' });
    await page.waitForTimeout(900);
    ref = fromPng(await page.screenshot());
    await ctx.close();
  }
  await browser.close();
  // The contact sheet: the phone row over the wide cards at half size, the reference first, four per row.
  const [phone, wide] = sheets;
  if (phone === undefined || wide === undefined) return;
  const big = SIZES[1] ?? { w: 1400, h: 1020 };
  const half = { w: Math.round(big.w / 2), h: Math.round(big.h / 2) };
  const gap = 8;
  const halve = (src: Img, x0: number, y0: number): Img => {
    const cell = new Img(half.w, half.h);
    for (let y = 0; y < half.h; y++)
      for (let x = 0; x < half.w; x++) {
        const si = ((y0 + y * 2) * src.w + x0 + x * 2) * 4;
        cell.set(x, y, [src.data[si] ?? 0, src.data[si + 1] ?? 0, src.data[si + 2] ?? 0]);
      }
    return cell;
  };
  const cells: Img[] = [];
  if (ref !== null) cells.push(halve(ref, 0, 0));
  for (let i = 0; i < count; i++) cells.push(halve(wide, gap + i * (big.w + gap), gap));
  const cols = 4;
  const rows = Math.ceil(cells.length / cols);
  const width = Math.max(phone.w, cols * (half.w + gap) + gap);
  const contact = new Img(width, phone.h + rows * (half.h + gap) + gap);
  contact.fill([40, 38, 60]);
  contact.blit(phone, 0, 0);
  cells.forEach((cell, i) => contact.blit(cell, gap + (i % cols) * (half.w + gap), phone.h + gap + Math.floor(i / cols) * (half.h + gap)));
  if (ref !== null) {
    // A gold frame marks the reference.
    const x0 = gap - 3;
    const y0 = phone.h + gap - 3;
    for (let x = x0; x < x0 + half.w + 6; x++)
      for (const y of [y0, y0 + 1, y0 + half.h + 4, y0 + half.h + 5]) contact.set(x, y, [250, 200, 50]);
    for (let y = y0; y < y0 + half.h + 6; y++) for (const x of [x0, x0 + 1, x0 + half.w + 4, x0 + half.w + 5]) contact.set(x, y, [250, 200, 50]);
  }
  contact.save(`${OUT}/days-contact.png`);
}

void main();
