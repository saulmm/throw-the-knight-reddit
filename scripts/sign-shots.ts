/* global window */
/**
 * Captures the name signs where other players' best throws ended (signs.ts), in full Chromium on the GPU, with the
 * local sample players (?flags=sample): the aim screen, the leader and the close pair of ranks 2 and 3 seen from the
 * ground, a flight past a sign, and the player's own sign after a throw.
 * Needs a dev server: npm run dev:local -- --port 5231.
 * Run: npx tsx scripts/sign-shots.ts   Writes docs/shots/signs/<name>-<size>.png.
 */
import { mkdirSync } from 'node:fs';
import { chromium, type Page } from 'playwright';

const BASE = process.env.SIGNS_URL ?? 'http://localhost:5231/game.html';
const OUT = 'docs/shots/signs';
const SIZES = [
  { name: '390x664', w: 390, h: 664 },
  { name: '375x667', w: 375, h: 667 },
];
const ONLY = process.env.SIGNS_ONLY?.split(',');

type Moe = {
  phase(): string;
  tap(): void;
  again(): void;
  setInput(i: { power?: number; angle?: number }): void;
  peek(m: number | null, alt?: number): void;
  pause(): void;
  resume(): void;
  distances(): number[];
  simState(): { state: Record<string, number | boolean | null> } | null;
  tags(): string[];
};
type Win = typeof window & { __moe: Moe };

const phase = (page: Page): Promise<string> => page.evaluate(() => (window as Win).__moe.phase());

async function aimTaps(page: Page, power: number, angle: number): Promise<void> {
  await page.waitForFunction("window.__moe?.phase() === 'angle'", undefined, { timeout: 60000 });
  await page.evaluate(([p, a]) => (window as Win).__moe.setInput({ power: p, angle: a }), [power, angle] as const);
  for (let i = 0; i < 200 && (await phase(page)) === 'angle'; i++) {
    await page.evaluate(() => (window as Win).__moe.tap());
    await page.waitForTimeout(50);
  }
  await page.waitForFunction("window.__moe?.phase() === 'power'", undefined, { timeout: 10000 });
  await page.waitForTimeout(300);
  await page.evaluate(() => (window as Win).__moe.tap());
}

async function main(): Promise<void> {
  mkdirSync(OUT, { recursive: true });
  const browser = await chromium.launch({ channel: 'chromium', args: ['--enable-gpu', '--ignore-gpu-blocklist', '--use-angle=metal'] });
  const errors: string[] = [];
  for (const size of SIZES) {
    const ctx = await browser.newContext({ viewport: { width: size.w, height: size.h }, deviceScaleFactor: 3, isMobile: true, hasTouch: true });
    await ctx.addInitScript(() => {
      if (localStorage.getItem('moe:throws') === null) localStorage.setItem('moe:throws', '9');
    });
    const page = await ctx.newPage();
    page.on('pageerror', (e) => errors.push(String(e)));
    page.on('console', (m) => {
      if (m.type() === 'error') errors.push(m.text());
    });
    const shot = async (name: string): Promise<void> => {
      if (ONLY !== undefined && !ONLY.includes(name)) return;
      const path = `${OUT}/${name}-${size.name}.png`;
      await page.screenshot({ path });
      console.log(path);
    };
    await page.goto(`${BASE}?nostart&flags=sample`);
    await page.waitForFunction("window.__moe !== undefined && window.__moe?.phase() === 'angle'", undefined, { timeout: 60000 });
    await page.waitForTimeout(1500);
    await shot('aim');
    // The leader and the close pair, from the ground at the aim's zoom.
    for (const [name, m] of [['pair', 284], ['leader', 412], ['long', 146]] as const) {
      await page.evaluate((x) => (window as Win).__moe.peek(x), m);
      await page.waitForTimeout(900);
      await shot(name);
    }
    // From the flight camera's height: the same places as a flier sees them.
    await page.evaluate(() => (window as Win).__moe.peek(150, 30));
    await page.waitForTimeout(900);
    await shot('high');
    await page.evaluate(() => (window as Win).__moe.peek(null));
    await page.waitForTimeout(500);
    // A throw: pause as the knight passes the sign at 140 m, and again when he stops.
    await aimTaps(page, 950, 340);
    // The first moment a sign stands on screen with the knight low enough to see the ground.
    await page.waitForFunction(
      () => {
        const m = (window as Win).__moe;
        const s = m.simState();
        return m.phase() === 'flight' && s !== null && typeof s.state.y === 'number' && s.state.y < 20 && typeof s.state.x === 'number' && s.state.x > 100 && m.tags().some((t) => t.startsWith('o:'));
      },
      undefined,
      { timeout: 60000, polling: 16 }
    );
    await shot('pass');
    await page.waitForTimeout(350);
    await shot('pass2');
    await page.waitForFunction("window.__moe?.phase() === 'landed'", undefined, { timeout: 180000 });
    await page.waitForTimeout(1200);
    await shot('own-landed');
    const dist = await page.evaluate(() => Math.max(...(window as Win).__moe.distances()));
    console.log(`own best ${dist} m`);
    await page.evaluate(() => (window as Win).__moe.again());
    await page.waitForFunction("window.__moe?.phase() === 'angle'", undefined, { timeout: 30000 });
    await page.evaluate((x) => (window as Win).__moe.peek(x), dist);
    await page.waitForTimeout(900);
    await shot('own');
    await ctx.close();
  }
  await browser.close();
  if (errors.length > 0) console.log('page errors:', errors.slice(0, 10));
}

void main();
