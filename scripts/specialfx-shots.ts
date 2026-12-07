/* global window -- these callbacks run inside the browser page. */
/**
 * The special bombs' blast looks (src/client/scene/specialFx.ts) at 390 x 664, DPR 3, in full Chromium: for the
 * firework, hay and bell bombs (?special=<kind>) and a plain small bomb, the frame of contact and +150, +400, +900 ms
 * (fixed 60 Hz steps of the dev hook), and one contact sheet (rows: kinds; columns: times).
 * GROUND=1 stands the bombs on the ground (&ground); REDUCED=1 emulates prefers-reduced-motion; PREFIX names the files.
 * Needs a dev server: npx vite --config vite.local.config.ts --port 5190. Run: npx tsx scripts/specialfx-shots.ts
 */
import { mkdirSync, readFileSync } from 'node:fs';
import { chromium, type Page } from 'playwright';
const BASE = process.env.BASE ?? 'http://localhost:5190/game.html';
const OUT = process.env.OUT ?? 'docs/shots/specialfx';
const GROUND = process.env.GROUND === '1';
const REDUCED = process.env.REDUCED === '1';
const PREFIX = process.env.PREFIX ?? 'specialfx';
/** The sim event that marks contact: 'blast' for the bombs, the element's own event for an element (EVENT=piston). */
const EVENT = process.env.EVENT ?? 'blast';
/** `pot` is a normal small bomb forced at the same place (?special=pot), for comparison. */
const KINDS = (process.argv[2] ?? 'firework,hay,bell,pot').split(',');
/** Offsets after contact in 60 Hz steps: 0, 150, 400, 900 ms. */
const AT = [0, 9, 24, 54];
const call = (page: Page, fn: string, ...args: unknown[]): Promise<unknown> =>
  page.evaluate(([f, a]) => ((window as unknown as { __moe: Record<string, (...x: unknown[]) => unknown> }).__moe[f as string] ?? (() => null))(...(a as unknown[])), [fn, args] as const);
async function wait(page: Page, cond: string, timeout = 60000): Promise<boolean> {
  try {
    await page.waitForFunction(cond, undefined, { timeout, polling: 20 });
    return true;
  } catch {
    return false;
  }
}
async function steps(page: Page, n: number): Promise<void> {
  await call(page, 'step', n);
  await wait(page, 'window.__moe.stepsLeft() === 0');
}
/** The tick of the throw's first blast at an object of `kind`, or -1. */
const blastTick = (page: Page, kind: string): Promise<number> =>
  page.evaluate(([k, ev]) => {
    const w = window as unknown as { greybox: { events(): { type: string; tick: number; object?: number }[] }; __moe: { simInputs(): { field: { objects: { kind: string }[] } } | null } };
    const objs = w.__moe.simInputs()?.field.objects ?? [];
    const e = w.greybox.events().find((q) => q.type === ev && q.object !== undefined && objs[q.object]?.kind === k);
    return e === undefined ? -1 : e.tick;
  }, [kind, EVENT] as const);

const b = await chromium.launch({ channel: 'chromium', headless: true, args: ['--enable-gpu', '--ignore-gpu-blocklist', '--use-angle=metal'] });
const errors: string[] = [];
const shots: Record<string, string[]> = {};
mkdirSync(OUT, { recursive: true });
for (const kind of KINDS) {
  // A fresh context per kind: no craters or throw counts carried over from the kind before.
  const ctx = await b.newContext({ viewport: { width: 390, height: 664 }, deviceScaleFactor: 3, reducedMotion: REDUCED ? 'reduce' : 'no-preference' });
  const page = await ctx.newPage();
  page.on('pageerror', (e) => errors.push(String(e)));
  const special = `&special=${kind}${GROUND ? '&ground' : ''}`;
  await page.goto(`${BASE}?nostart${special}${process.env.DAY !== undefined ? `&day=${process.env.DAY}` : ''}`);
  await wait(page, "window.__moe !== undefined && window.__moe?.phase() === 'angle'");
  await call(page, 'setInput', { power: 850, angle: 450 });
  for (let i = 0; i < 200 && (await call(page, 'phase')) === 'angle'; i++) {
    await call(page, 'tap');
    await page.waitForTimeout(50);
  }
  await wait(page, "window.__moe?.phase() === 'power'", 10000);
  await page.waitForTimeout(300);
  await call(page, 'tap');
  await wait(page, "window.__moe?.phase() === 'flight'");
  await call(page, 'pause');
  const tick = await blastTick(page, kind);
  if (tick < 0) {
    console.log(kind, 'no blast on this throw');
    await ctx.close();
    continue;
  }
  // Run to just before the blast, then a frame at a time to the frame that shows it.
  await call(page, 'resume');
  await call(page, 'pauseBefore', EVENT, 1);
  for (let guard = 0; guard < 40; guard++) {
    await wait(page, 'window.__moe.paused()', 60000);
    const now = (await call(page, 'tick')) as number;
    if (now >= tick - 4) break;
    await call(page, 'resume');
    await call(page, 'pauseBefore', EVENT, 1);
    await page.waitForTimeout(30);
  }
  for (let i = 0; i < 20 && ((await call(page, 'tick')) as number) < tick; i++) await steps(page, 1);
  shots[kind] = [];
  let done = 0;
  for (const s of AT) {
    await steps(page, s - done);
    done = s;
    const path = `${OUT}/${PREFIX}-${kind}-${Math.round((s * 1000) / 60)}ms.png`;
    await page.screenshot({ path });
    shots[kind].push(path);
  }
  console.log(kind, 'blast tick', tick, 'ok');
  await ctx.close();
}
// The contact sheet: each kind's four frames in a row, at half size.
const rows = Object.entries(shots);
const html = `<body style="margin:0;background:#1b192e;font:14px monospace;color:#fff">${rows
  .map(([k, ps]) => `<div style="display:flex;gap:4px;padding:4px"><div style="width:70px">${k === 'pot' ? 'normal' : k}</div>${ps.map((p) => `<img src="data:image/png;base64,${readFileSync(p).toString('base64')}" style="width:390px;height:664px">`).join('')}</div>`)
  .join('')}<div style="padding:4px 78px">contact &nbsp; +150 ms &nbsp; +400 ms &nbsp; +900 ms</div></body>`;
const sheet = await b.newPage({ viewport: { width: 78 + 4 * 394, height: rows.length * 672 + 30 }, deviceScaleFactor: 1 });
await sheet.setContent(html);
await sheet.waitForTimeout(500);
await sheet.screenshot({ path: `${OUT}/${PREFIX}-sheet.png`, fullPage: true });
console.log('errors', errors.length ? errors.join(' | ') : 'none');
await b.close();
