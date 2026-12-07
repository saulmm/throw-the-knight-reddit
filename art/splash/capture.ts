/* global window, document -- these callbacks run inside the browser page. */
/**
 * Captures the inline splash for review: card sizes x days x data states x
 * colour schemes, plus a thumbnail sheet of the days and a timing report.
 * Needs the local server: npm run dev:local -- --port 5180
 * Run: npx tsx art/splash/capture.ts [--quick]
 */
import { mkdirSync, writeFileSync } from 'node:fs';
import { chromium, type Page } from 'playwright';
import { PNG } from 'pngjs';
import { Img } from '../image';

function fromPng(buf: Buffer): Img {
  const png = PNG.sync.read(buf);
  const img = new Img(png.width, png.height);
  img.data.set(png.data);
  return img;
}

const BASE = process.env.SPLASH_URL ?? 'http://localhost:5180/splash.html';
const OUT = 'docs/splash';
const QUICK = process.argv.includes('--quick');
const SIZES = [
  { w: 320, h: 320 },
  { w: 360, h: 480 },
  { w: 400, h: 520 },
  { w: 720, h: 512 },
];
const DAYS = ['2026-11-14', '2026-11-15', '2026-11-16', '2026-11-17'];
const STATES = ['played', 'empty', 'logged-out'];

type Check = { name: string; problems: string[]; button: { w: number; h: number }; firstPaintMs: number };

/** Layout checks inside the page: everything in the viewport, the button tall enough, nothing overflowing. */
async function check(page: Page): Promise<{ problems: string[]; button: { w: number; h: number } }> {
  return page.evaluate(() => {
    const problems: string[] = [];
    const W = window.innerWidth;
    const H = window.innerHeight;
    const ids = ['logo', 'tagline', 'play', 'challenge', 'tag', 'day', 'by'];
    for (const id of ids) {
      const el = document.getElementById(id);
      if (el === null) continue;
      const r = el.getBoundingClientRect();
      if (r.width === 0) continue;
      if (r.left < 0 || r.top < 0 || r.right > W + 0.5 || r.bottom > H + 0.5) problems.push(`${id} outside: ${r.left},${r.top},${r.right},${r.bottom}`);
    }
    for (const el of Array.from(document.querySelectorAll('.challenge .txt'))) {
      if (el.scrollWidth > el.clientWidth + 1) problems.push(`badge text cut: ${el.textContent ?? ''}`);
    }
    // Overlaps between the header parts and the logo.
    const box = (id: string): DOMRect | null => document.getElementById(id)?.getBoundingClientRect() ?? null;
    const hit = (a: DOMRect | null, b: DOMRect | null): boolean => a !== null && b !== null && a.width > 0 && b.width > 0 && a.left < b.right && b.left < a.right && a.top < b.bottom && b.top < a.bottom;
    if (hit(box('day'), box('logo'))) problems.push('day overlaps logo');
    if (hit(box('by'), box('logo'))) problems.push('attribution overlaps logo');
    if (hit(box('tag'), box('logo'))) problems.push('tag overlaps logo');
    const doc = document.documentElement;
    if (doc.scrollHeight > H + 1 || doc.scrollWidth > W + 1) problems.push('page scrolls');
    const b = document.getElementById('play')?.getBoundingClientRect();
    return { problems, button: { w: Math.round(b?.width ?? 0), h: Math.round(b?.height ?? 0) } };
  });
}

async function main(): Promise<void> {
  mkdirSync(OUT, { recursive: true });
  const launched = await chromium.launch();
  // tsx keeps function names with a __name helper that the page does not have.
  const browser = {
    newContext: async (o: Parameters<typeof launched.newContext>[0]) => {
      const c = await launched.newContext(o);
      await c.addInitScript('window.__name = (f) => f;');
      return c;
    },
    close: () => launched.close(),
  };
  const checks: Check[] = [];
  const thumbs: { day: string; png: Buffer }[] = [];
  for (const scheme of ['light', 'dark'] as const) {
    for (const size of SIZES) {
      const ctx = await browser.newContext({ viewport: { width: size.w, height: size.h }, colorScheme: scheme, deviceScaleFactor: 1 });
      const page = await ctx.newPage();
      for (const day of QUICK ? DAYS.slice(0, 2) : DAYS) {
        for (const state of STATES) {
          if (scheme === 'dark' && state !== 'played') continue;
          if (QUICK && state !== 'played') continue;
          const url = `${BASE}?day=${day}&data=${state}`;
          const t0 = Date.now();
          await page.goto(url, { waitUntil: 'load' });
          const firstPaintMs = await page.evaluate(() => {
            const paints = performance.getEntriesByType('paint');
            const e = paints.find((p) => p.name === 'first-contentful-paint') ?? paints[0];
            return e === undefined ? -1 : Math.round(e.startTime);
          });
          await page.waitForTimeout(state === 'empty' ? 300 : 400);
          const name = `${size.w}x${size.h}-${day}-${state}-${scheme}`;
          const png = await page.screenshot();
          // Every combination is checked; only a review set is written, to keep the repo small:
          // per size, each day once and each data state at least once, and one dark capture.
          const di = DAYS.indexOf(day);
          const keep = (di === 0 && state === 'played') || (scheme === 'light' && ((di === 1 && state === 'empty') || (di === 2 && state === 'logged-out') || (di === 3 && state === 'played')));
          if (keep) writeFileSync(`${OUT}/${name}.png`, png);
          const c = await check(page);
          checks.push({ name, ...c, firstPaintMs });
          if (scheme === 'light' && state === 'played' && size.w === 360) thumbs.push({ day, png });
          void t0;
        }
      }
      await ctx.close();
    }
  }
  // Reduced motion: one static picture.
  {
    const ctx = await browser.newContext({ viewport: { width: 360, height: 480 }, reducedMotion: 'reduce' });
    const page = await ctx.newPage();
    await page.goto(`${BASE}?day=${DAYS[0]}`, { waitUntil: 'load' });
    await page.waitForTimeout(400);
    writeFileSync(`${OUT}/reduced-motion-360x480.png`, await page.screenshot());
    await ctx.close();
  }
  // Press: the commander swings and the knight leaves while expanded mode is requested.
  {
    const ctx = await browser.newContext({ viewport: { width: 400, height: 520 } });
    const page = await ctx.newPage();
    await page.goto(`${BASE}?day=${DAYS[1]}`, { waitUntil: 'load' });
    await page.waitForTimeout(400);
    await page.click('#play');
    const frames: Buffer[] = [];
    for (let i = 0; i < 4; i++) {
      await page.waitForTimeout(110);
      frames.push(await page.screenshot());
    }
    const expanded = await page.evaluate(() => (window as unknown as { __splashExpanded?: unknown[] }).__splashExpanded ?? []);
    console.log('expanded requests', JSON.stringify(expanded));
    strip(frames, `${OUT}/press-strip.png`, 0.5);
    await ctx.close();
  }
  // Network: image requests and bytes for one cold load.
  {
    const ctx = await browser.newContext({ viewport: { width: 360, height: 480 } });
    const page = await ctx.newPage();
    const reqs: { url: string; type: string; bytes: number }[] = [];
    page.on('response', (res) => {
      void res
        .body()
        .then((b) => reqs.push({ url: res.url(), type: res.request().resourceType(), bytes: b.length }))
        .catch(() => undefined);
    });
    await page.goto(`${BASE}?day=${DAYS[0]}`, { waitUntil: 'networkidle' });
    const images = reqs.filter((r) => r.type === 'image');
    console.log(`image requests: ${images.length}, ${images.reduce((s, r) => s + r.bytes, 0)} bytes`);
    for (const r of images) console.log(`  ${r.url.replace(/^.*\//, '')} ${r.bytes}`);
    await ctx.close();
  }
  await browser.close();
  strip(
    thumbs.map((t) => t.png),
    `${OUT}/days-thumbs.png`,
    0.5
  );
  writeFileSync(`${OUT}/checks.json`, JSON.stringify(checks, null, 1) + '\n');
  const bad = checks.filter((c) => c.problems.length > 0 || c.button.h < 44);
  for (const c of bad) console.log(`${c.name}: ${c.problems.join('; ')} button ${c.button.w}x${c.button.h}`);
  const fp = checks.map((c) => c.firstPaintMs).filter((v) => v >= 0);
  console.log(`${checks.length} captures, ${bad.length} with problems; first paint median ${fp.sort((a, b) => a - b)[Math.floor(fp.length / 2)] ?? -1} ms, max ${Math.max(...fp)} ms`);
}

/** Side-by-side strip of screenshots, scaled by a factor (nearest neighbour). */
function strip(pngs: readonly Buffer[], path: string, k: number): void {
  const imgs = pngs.map(fromPng);
  const gap = 8;
  const w = imgs.reduce((s, i) => s + Math.floor(i.w * k) + gap, gap);
  const h = Math.max(...imgs.map((i) => Math.floor(i.h * k))) + 2 * gap;
  const out = new Img(w, h);
  out.fill([40, 38, 60]);
  let x = gap;
  for (const im of imgs) {
    const sw = Math.floor(im.w * k);
    const sh = Math.floor(im.h * k);
    for (let y = 0; y < sh; y++)
      for (let xx = 0; xx < sw; xx++) {
        const si = (Math.floor(y / k) * im.w + Math.floor(xx / k)) * 4;
        out.set(x + xx, gap + y, [im.data[si] ?? 0, im.data[si + 1] ?? 0, im.data[si + 2] ?? 0]);
      }
    x += sw + gap;
  }
  out.save(path);
}

void main();
