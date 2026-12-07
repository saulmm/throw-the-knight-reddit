/* global window -- these callbacks run inside the browser page. */
/**
 * Captures the comedy gags (src/client/scene/comedy.ts) at 390 x 844 in full
 * Chromium on the GPU, each frame paused on the gag, plus a 3x crop round
 * the knight. Needs a dev server: npm run dev:local -- --port 5190.
 * Run: npx tsx scripts/comedy-shots.ts [scenario ...]   (COMEDY_URL overrides the address)
 * Writes docs/shots/comedy/<scenario>.png and <scenario>-zoom.png.
 */
import { mkdirSync, writeFileSync } from 'node:fs';
import { PNG } from 'pngjs';
import { chromium, type Page } from 'playwright';

const BASE = process.env.COMEDY_URL ?? 'http://localhost:5190/game.html';
const OUT = 'docs/shots/comedy';
const INPUT = { angle: 420, power: 960 };

type Ctx = { page: Page };
type Scenario = { query?: string; run: (c: Ctx) => Promise<void>; focus?: 'knight' | 'commander' | 'none' };

async function wait(page: Page, cond: string, timeout = 30000): Promise<boolean> {
  try {
    await page.waitForFunction(cond, undefined, { timeout, polling: 30 });
    return true;
  } catch {
    return false;
  }
}

/** Taps through the aim with the fixed input, so the throw flies. */
async function throwNow(page: Page): Promise<void> {
  await page.evaluate((i) => (window as unknown as { __moe: { setInput(i: object): void } }).__moe.setInput(i), INPUT);
  await page.evaluate(() => (window as unknown as { __moe: { tap(): void } }).__moe.tap());
  await wait(page, "window.__moe?.phase() === 'power'");
  await page.waitForTimeout(400);
  await page.evaluate(() => (window as unknown as { __moe: { tap(): void } }).__moe.tap());
}

async function pausedOrEnd(page: Page, timeout = 40000): Promise<boolean> {
  return wait(page, 'window.__moe.paused()', timeout);
}

const comedy = (name: string, ms: number) => async (page: Page) => page.evaluate(([n, m]) => (window as unknown as { __comedy: { pauseOn(n: string, m: number): void } }).__comedy.pauseOn(n as string, m as number), [name, ms] as const);

const SCENARIOS: Record<string, Scenario> = {
  salute: {
    run: async ({ page }) => {
      await page.waitForTimeout(250);
      await page.evaluate(() => (window as unknown as { __moe: { pause(): void } }).__moe.pause());
    },
  },
  scream: {
    run: async ({ page }) => {
      await page.evaluate((i) => (window as unknown as { __moe: { setInput(i: object): void } }).__moe.setInput(i), INPUT);
      await page.evaluate(() => (window as unknown as { __moe: { tap(): void } }).__moe.tap());
      await wait(page, "window.__moe?.phase() === 'power'");
      await page.waitForTimeout(400);
      await page.evaluate(() => (window as unknown as { __moe: { tap(): void } }).__moe.tap());
      await wait(page, "window.__moe?.phase() === 'flight'");
      await page.waitForTimeout(160);
      await page.evaluate(() => (window as unknown as { __moe: { pause(): void } }).__moe.pause());
    },
  },
  daze: {
    query: 'gag=faceplant',
    run: async ({ page }) => {
      await comedy('faceplant', 450)(page);
      await throwNow(page);
      await pausedOrEnd(page);
    },
  },
  stuck: {
    query: 'gag=stuck',
    run: async ({ page }) => {
      await comedy('stuck', 500)(page);
      await throwNow(page);
      await pausedOrEnd(page);
    },
  },
  pop: {
    query: 'gag=stuck',
    run: async ({ page }) => {
      await comedy('stuck', 1080)(page);
      await throwNow(page);
      await pausedOrEnd(page);
    },
  },
  pancake: {
    query: 'gag=pancake',
    run: async ({ page }) => {
      await comedy('pancake', 200)(page);
      await throwNow(page);
      await pausedOrEnd(page);
    },
  },
  boing: {
    query: 'gag=pancake',
    run: async ({ page }) => {
      await comedy('pancake', 470)(page);
      await throwNow(page);
      await pausedOrEnd(page);
    },
  },
  moustache: {
    run: async ({ page }) => {
      await comedy('slide', 500)(page);
      await throwNow(page);
      await pausedOrEnd(page, 60000);
    },
  },
  tap: {
    focus: 'commander',
    run: async ({ page }) => {
      await page.waitForTimeout(5200);
      await page.evaluate(() => (window as unknown as { __moe: { pause(): void } }).__moe.pause());
    },
  },
  sneeze: {
    query: 'gag=sneeze',
    focus: 'commander',
    run: async ({ page }) => {
      await comedy('sneeze', 560)(page);
      await pausedOrEnd(page, 10000);
    },
  },
  dust: {
    query: 'gag=dust',
    focus: 'commander',
    run: async ({ page }) => {
      await comedy('dust', 420)(page);
      await pausedOrEnd(page, 10000);
    },
  },
  'cover-eyes': {
    focus: 'commander',
    run: async ({ page }) => {
      await page.evaluate(() => (window as unknown as { __moe: { setInput(i: object): void } }).__moe.setInput({ angle: 150, power: 200 }));
      await page.evaluate(() => (window as unknown as { __moe: { tap(): void } }).__moe.tap());
      await wait(page, "window.__moe?.phase() === 'power'");
      await page.waitForTimeout(300);
      await page.evaluate(() => (window as unknown as { __moe: { tap(): void } }).__moe.tap());
      await wait(page, "window.__moe?.phase() === 'flight'");
      await page.waitForTimeout(1100);
      await page.evaluate(() => (window as unknown as { __moe: { pause(): void } }).__moe.pause());
    },
  },
  'helmet-toss': {
    focus: 'commander',
    run: async ({ page }) => {
      // A weak first throw, then a good one: a new best.
      await page.evaluate(() => (window as unknown as { __moe: { setInput(i: object): void } }).__moe.setInput({ angle: 420, power: 200 }));
      await page.evaluate(() => (window as unknown as { __moe: { tap(): void } }).__moe.tap());
      await wait(page, "window.__moe?.phase() === 'power'");
      await page.waitForTimeout(300);
      await page.evaluate(() => (window as unknown as { __moe: { tap(): void } }).__moe.tap());
      await wait(page, "window.__moe?.phase() === 'angle'", 60000);
      await page.waitForTimeout(1500);
      await comedy('dance', 380)(page);
      await throwNow(page);
      await pausedOrEnd(page, 60000);
    },
  },
  thumbs: {
    query: 'gag=crater',
    run: async ({ page }) => {
      await comedy('thumbs', 500)(page);
      await throwNow(page);
      await pausedOrEnd(page, 60000);
    },
  },
};

async function shoot(name: string, sc: Scenario): Promise<void> {
  const browser = await chromium.launch({ channel: 'chromium', headless: true, args: ['--enable-gpu', '--ignore-gpu-blocklist', '--use-angle=metal'] });
  const page = await browser.newPage({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2 });
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(String(e)));
  page.on('console', (m) => {
    if (m.type() === 'error') errors.push(m.text());
  });
  await page.goto(`${BASE}?nostart${sc.query !== undefined ? `&${sc.query}` : ''}`);
  if (!(await wait(page, 'window.__moe !== undefined && window.__comedy !== undefined', 20000))) throw new Error('game did not start');
  await wait(page, 'window.__moe.timing().ready !== undefined', 20000);
  await page.waitForTimeout(500);
  await sc.run({ page });
  await page.waitForTimeout(120);
  const png = await page.screenshot({ path: `${OUT}/${name}.png` });
  // A 3x crop round the knight (or the commander) for judging the pixels.
  const box = await page.evaluate((f) => {
    const g = (window as unknown as { __comedy: { box(f: string): number[] | null } }).__comedy;
    return g.box(f);
  }, sc.focus ?? 'knight');
  if (box !== null) {
    const img = PNG.sync.read(png);
    const dpr = 2;
    const [cx, cy] = box as [number, number];
    const half = 60;
    const k = 3;
    const out = new PNG({ width: half * 2 * k, height: half * 2 * k });
    for (let y = 0; y < out.height; y++)
      for (let x = 0; x < out.width; x++) {
        const sx = Math.round((cx - half + x / k) * dpr);
        const sy = Math.round((cy - half + y / k) * dpr);
        const si = (Math.max(0, Math.min(img.height - 1, sy)) * img.width + Math.max(0, Math.min(img.width - 1, sx))) * 4;
        const di = (y * out.width + x) * 4;
        for (let c = 0; c < 4; c++) out.data[di + c] = img.data[si + c] ?? 0;
      }
    writeFileSync(`${OUT}/${name}-zoom.png`, PNG.sync.write(out));
  }
  console.log(`${name}: ${errors.length === 0 ? 'ok' : errors.join(' | ')}`);
  await browser.close();
}

mkdirSync(OUT, { recursive: true });
const want = process.argv.slice(2);
for (const [name, sc] of Object.entries(SCENARIOS)) if (want.length === 0 || want.includes(name)) await shoot(name, sc);
