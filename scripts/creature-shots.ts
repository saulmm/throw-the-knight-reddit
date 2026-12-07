/* global window -- these callbacks run inside the browser page. */
/**
 * Captures the zone creatures (src/client/scene/creatures.ts) in full
 * Chromium at 390 x 664: each one idle, noticing the knight, and launching
 * him, from the demo ?demo=lava with ?creature=<kind> (one creature of that
 * kind on the throw's path). Needs a dev server: npm run dev:local -- --port 5225.
 * Run: npx tsx scripts/creature-shots.ts [kind ...]   (CREATURE_URL overrides the address)
 * Writes docs/shots/creatures/<kind>-<moment>.png.
 */
import { mkdirSync } from 'node:fs';
import { chromium, type Page } from 'playwright';
import { CREATURE_KINDS } from '../src/shared/sim/creatures';
import { CREATURES } from '../src/shared/sim/tuning';

const BASE = process.env.CREATURE_URL ?? 'http://localhost:5225/game.html';
const OUT = 'docs/shots/creatures';

async function wait(page: Page, cond: string, timeout = 60000): Promise<boolean> {
  try {
    await page.waitForFunction(cond, undefined, { timeout, polling: 20 });
    return true;
  } catch {
    return false;
  }
}

const call = (page: Page, fn: string, ...args: unknown[]): Promise<unknown> =>
  page.evaluate(([f, a]) => ((window as unknown as { __moe: Record<string, (...x: unknown[]) => unknown> }).__moe[f as string] ?? (() => null))(...(a as unknown[])), [fn, args] as const);

async function steps(page: Page, n: number): Promise<void> {
  await call(page, 'step', n);
  await wait(page, 'window.__moe.stepsLeft() === 0');
}

async function main(): Promise<void> {
  mkdirSync(OUT, { recursive: true });
  const want = process.argv.slice(2);
  const kinds = want.length > 0 ? CREATURE_KINDS.filter((k) => want.includes(k)) : CREATURE_KINDS;
  const browser = await chromium.launch({ channel: 'chromium', headless: true, args: ['--enable-gpu', '--ignore-gpu-blocklist', '--use-angle=metal'] });
  for (const kind of kinds) {
    const page = await browser.newPage({ viewport: { width: 390, height: 664 }, deviceScaleFactor: 2 });
    const errors: string[] = [];
    page.on('pageerror', (e) => errors.push(String(e)));
    page.on('console', (m) => {
      if (m.type() === 'error') errors.push(m.text());
    });
    await page.goto(`${BASE}?nostart&demo=lava&creature=${kind}`);
    await wait(page, "window.__moe !== undefined && window.__moe?.phase() === 'flight'");
    await call(page, 'pause');
    const list = (await call(page, 'creatures')) as { kind: string; x: number }[];
    const c = list[0];
    if (c !== undefined) {
      // Idle: the view held on it at the flight camera's zoom for a knight 3 m up.
      await call(page, 'peek', c.x, 3);
      await steps(page, 24);
      await page.screenshot({ path: `${OUT}/${kind}-idle.png` });
      await call(page, 'peek', null);
    }
    const grab = CREATURES.kinds[kind].hold > 0;
    await call(page, 'resume');
    await call(page, 'pauseBefore', grab ? 'creatureGrab' : 'creature', 40);
    await wait(page, 'window.__moe.paused()');
    await steps(page, 3);
    await page.screenshot({ path: `${OUT}/${kind}-notice.png` });
    await call(page, 'resume');
    await call(page, 'pauseBefore', grab ? 'creatureGrab' : 'creature', 1);
    await wait(page, 'window.__moe.paused()');
    await steps(page, 1);
    await page.screenshot({ path: `${OUT}/${kind}-touch.png` });
    if (grab) {
      await steps(page, 5);
      await page.screenshot({ path: `${OUT}/${kind}-grab.png` });
      await call(page, 'resume');
      await call(page, 'pauseBefore', 'creature', 1);
      await wait(page, 'window.__moe.paused()');
    }
    await steps(page, 4);
    await page.screenshot({ path: `${OUT}/${kind}-launch.png` });
    await steps(page, 10);
    await page.screenshot({ path: `${OUT}/${kind}-after.png` });
    console.log(`${kind}: errors: ${errors.length === 0 ? 'none' : errors.join(' | ')}`);
    await page.close();
  }
  await browser.close();
}

void main();
