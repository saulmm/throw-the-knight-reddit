/* global window -- these callbacks run inside the browser page. */
/**
 * Captures the sky bombs (src/client/scene/sky.ts) at 390 x 844 in full
 * Chromium on the GPU, from the demos ?demo=gull, mine, cloud: for each, a
 * frame with the marker over the view (or the bomb waking), a frame just
 * before the hit, and frames just after it. Needs a dev server:
 * npm run dev:local -- --port 5194.
 * Run: npx tsx scripts/sky-shots.ts [kind ...]   (SKY_URL overrides the address)
 * Writes docs/shots/sky/<kind>-<moment>.png.
 */
import { mkdirSync, readFileSync } from 'node:fs';
import { chromium, type Page } from 'playwright';
import { generateField, simulate } from '../src/shared/sim/index';
import type { ThrowRecord } from '../src/shared/sim/index';

const BASE = process.env.SKY_URL ?? 'http://localhost:5194/game.html';
const OUT = 'docs/shots/sky';
type Moe = { pauseBefore(t: string, n: number): void; paused(): boolean; resume(): void; step(n: number): void; stepsLeft(): number; shownDistance(): number | string; phase(): string };
const moe = (_page: Page): string => 'window.__moe';

async function wait(page: Page, cond: string, timeout = 60000): Promise<boolean> {
  try {
    await page.waitForFunction(cond, undefined, { timeout, polling: 20 });
    return true;
  } catch {
    return false;
  }
}

async function steps(page: Page, n: number): Promise<void> {
  await page.evaluate((k) => (window as unknown as { __moe: Moe }).__moe.step(k), n);
  await wait(page, `${moe(page)}.stepsLeft() === 0`);
}

const tickNow = (page: Page): Promise<number> => page.evaluate(() => (window as unknown as { __moe: { tick(): number } }).__moe.tick());

/** Pauses just before each blast until the one at `prevTick` (the blast before the hit) is passed, then `ticks` sim ticks before the hit. */
async function pauseBeforeHit(page: Page, prevTick: number, ticks: number): Promise<boolean> {
  for (let k = 0; k < 80 && prevTick > 0; k++) {
    await page.evaluate(() => (window as unknown as { __moe: Moe }).__moe.pauseBefore('blast', 1));
    await page.evaluate(() => (window as unknown as { __moe: Moe }).__moe.resume());
    if (!(await wait(page, `${moe(page)}.paused()`))) return false;
    // Step until the sim is past this blast (hit-stop and slow motion hold the sim for a while).
    const at = await tickNow(page);
    while ((await tickNow(page)) <= at + 3) await steps(page, 4);
    if (at >= prevTick - 3) break;
  }
  await page.evaluate(([t]) => (window as unknown as { __moe: Moe }).__moe.pauseBefore('blast', t as number), [ticks]);
  await page.evaluate(() => (window as unknown as { __moe: Moe }).__moe.resume());
  return wait(page, `${moe(page)}.paused()`);
}

async function main(): Promise<void> {
  mkdirSync(OUT, { recursive: true });
  const kinds = process.argv.slice(2).length > 0 ? process.argv.slice(2) : ['gull', 'mine', 'cloud'];
  const browser = await chromium.launch({ channel: 'chromium', headless: true, args: ['--enable-gpu', '--ignore-gpu-blocklist', '--use-angle=metal'] });
  for (const kind of kinds) {
    const demos = JSON.parse(readFileSync('src/client/demos.json', 'utf8')) as Record<string, { record: ThrowRecord } | undefined>;
    const demo = demos[kind];
    if (demo === undefined) throw new Error(`no demo ${kind}`);
    const field = generateField(demo.record.day);
    const r = simulate(demo.record, field);
    const hit = r.events.find((e) => e.type === 'blast' && field.objects[e.object]?.kind === kind);
    if (hit === undefined) throw new Error(`demo ${kind} never hits a ${kind}`);
    const page = await browser.newPage({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2 });
    const errors: string[] = [];
    page.on('pageerror', (e) => errors.push(String(e)));
    page.on('console', (m) => {
      if (m.type() === 'error') errors.push(m.text());
    });
    await page.goto(`${BASE}?nostart&demo=${kind}`);
    await wait(page, `${moe(page)} !== undefined && ${moe(page)}.phase() === 'flight'`);
    // Marker: about 2.5 s of sim before the hit (the bomb is usually off screen then).
    const blasts = r.events.filter((e) => e.type === 'blast');
    const n = blasts.findIndex((e) => e.tick === hit.tick);
    const gap = hit.tick - (blasts[n - 1]?.tick ?? 0);
    const ok = await pauseBeforeHit(page, blasts[n - 1]?.tick ?? 0, Math.max(60, Math.min(300, gap - 20)));
    if (!ok) throw new Error(`${kind}: never paused near the hit at ${hit.x.toFixed(0)} m`);
    await page.screenshot({ path: `${OUT}/${kind}-ahead.png` });
    await page.evaluate(() => (window as unknown as { __moe: Moe }).__moe.pauseBefore('blast', 50));
    await page.evaluate(() => (window as unknown as { __moe: Moe }).__moe.resume());
    await wait(page, `${moe(page)}.paused()`);
    await page.screenshot({ path: `${OUT}/${kind}-near.png` });
    // Step to just before the hit, then through it.
    await page.evaluate(() => (window as unknown as { __moe: Moe }).__moe.pauseBefore('blast', 6));
    await page.evaluate(() => (window as unknown as { __moe: Moe }).__moe.resume());
    await wait(page, `${moe(page)}.paused()`);
    await page.screenshot({ path: `${OUT}/${kind}-before.png` });
    await steps(page, 14);
    await page.screenshot({ path: `${OUT}/${kind}-hit.png` });
    await steps(page, 30);
    await page.screenshot({ path: `${OUT}/${kind}-after.png` });
    console.log(`${kind}: hit at ${hit.x.toFixed(0)} m, ${hit.y.toFixed(0)} m up; errors: ${errors.length === 0 ? 'none' : errors.join(' | ')}`);
    await page.close();
  }
  await browser.close();
}

void main();
