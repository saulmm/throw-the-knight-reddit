/* global window -- these callbacks run inside the browser page. */
/**
 * Captures the transformations (src/client/scene/forms.ts) at 390 x 844 in
 * full Chromium, from the demos ?demo=cannonball, bouncy, bird, rocketknight:
 * the bubble just ahead, the poof, and the knight in his form.
 * Needs a dev server: npm run dev:local -- --port 5194.
 * Run: npx tsx scripts/form-shots.ts [demo ...]   (FORM_URL overrides the address)
 * Writes docs/shots/forms/<demo>-<moment>.png.
 */
import { mkdirSync, readFileSync } from 'node:fs';
import { chromium, type Page } from 'playwright';
import { generateField, simulate } from '../src/shared/sim/index';
import type { ThrowRecord } from '../src/shared/sim/index';

const BASE = process.env.FORM_URL ?? 'http://localhost:5194/game.html';
const OUT = 'docs/shots/forms';
const FORM: Record<string, string> = { cannonball: 'ball', bouncy: 'bouncy', bird: 'bird', rocketknight: 'rocket' };
type Moe = { pauseBefore(t: string, n: number): void; paused(): boolean; resume(): void; step(n: number): void; stepsLeft(): number; tick(): number };
const moe = (page: Page): Promise<Moe> => Promise.resolve(page as unknown as Moe);
void moe;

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
  const names = process.argv.slice(2).length > 0 ? process.argv.slice(2) : Object.keys(FORM);
  const demos = JSON.parse(readFileSync('src/client/demos.json', 'utf8')) as Record<string, { record: ThrowRecord } | undefined>;
  const browser = await chromium.launch({ channel: 'chromium', headless: true, args: ['--enable-gpu', '--ignore-gpu-blocklist', '--use-angle=metal'] });
  for (const name of names) {
    const demo = demos[name];
    if (demo === undefined) throw new Error(`no demo ${name}`);
    const r = simulate(demo.record, generateField(demo.record.day));
    const start = r.events.find((e) => e.type === 'formStart' && e.form === FORM[name]);
    if (start === undefined) throw new Error(`demo ${name} never transforms`);
    const page = await browser.newPage({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2 });
    const errors: string[] = [];
    page.on('pageerror', (e) => errors.push(String(e)));
    await page.goto(`${BASE}?nostart&demo=${name}`);
    await wait(page, "window.__moe !== undefined && window.__moe?.phase() === 'flight'");
    // Pause before each formStart until the one we want is next.
    for (let k = 0; k < 20; k++) {
      await call(page, 'pauseBefore', 'formStart', 40);
      await call(page, 'resume');
      await wait(page, 'window.__moe.paused()');
      const t = (await call(page, 'tick')) as number;
      if (t >= start.tick - 50) break;
      while (((await call(page, 'tick')) as number) <= t + 45) await steps(page, 6);
    }
    await page.screenshot({ path: `${OUT}/${name}-before.png` });
    await steps(page, 22);
    await page.screenshot({ path: `${OUT}/${name}-poof.png` });
    await steps(page, 50);
    await page.screenshot({ path: `${OUT}/${name}-as.png` });
    console.log(`${name}: becomes ${FORM[name]} at ${start.x.toFixed(0)} m; errors: ${errors.length === 0 ? 'none' : errors.join(' | ')}`);
    await page.close();
  }
  await browser.close();
}

void main();
