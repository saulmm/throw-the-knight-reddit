/* global window, document -- these callbacks run inside the browser page. */
/**
 * REVIEW-14 client checks: the tutorial throw's callouts (first launch, BOOST only in the air), the labels at the
 * peak moments, the HUD collisions, and the Share text. Full Chromium on the GPU, 390x664 at DPR 3, touch.
 * Needs a dev server: npm run dev:local -- --port 5237 --strictPort
 * Run: npx tsx scripts/r14client-shots.ts tut [--day=2026-11-28] [--power=700 --angle=430] [--tag=x]
 *      npx tsx scripts/r14client-shots.ts run --day=2026-11-29 [--power --angle] [--boost=slow|tappy|none] [--every=0.5]
 */
import { mkdirSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { chromium, type Page } from 'playwright';

const BASE = process.env.R14_URL ?? 'http://localhost:5237/game.html';
const arg = (k: string): string | undefined => process.argv.find((a) => a.startsWith(`--${k}=`))?.slice(k.length + 3);
const MODE = process.argv[2] ?? 'tut';
const DAY = arg('day') ?? '2026-11-28';
const TAG = arg('tag') ?? MODE;
const OUT = `${homedir()}/Desktop/ThrowTheKnight-assets/r14client/${TAG}-${DAY}`;
const moe = (page: Page, js: string): Promise<unknown> => page.evaluate(`window.__moe.${js}`);

async function main(): Promise<void> {
  mkdirSync(OUT, { recursive: true });
  const browser = await chromium.launch({ channel: 'chromium', headless: true, args: ['--enable-gpu', '--ignore-gpu-blocklist', '--use-angle=metal'] });
  const ctx = await browser.newContext({ viewport: { width: 390, height: 664 }, deviceScaleFactor: 3, hasTouch: true, isMobile: true });
  await ctx.grantPermissions(['clipboard-read', 'clipboard-write'], { origin: new URL(BASE).origin });
  const page = await ctx.newPage();
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('console', (m) => m.type() === 'error' && !m.text().includes('404') && errors.push(m.text()));
  const q = `?day=${DAY}${MODE === 'run' ? '&flags=sample&lb=sample' : ''}`;
  await page.goto(`${BASE}${q}`);
  await page.evaluate(() => localStorage.clear());
  if (MODE !== 'tut') await page.evaluate(() => localStorage.setItem('moe:tutorial', 'done'));
  const throws = Number(arg('throws') ?? (MODE === 'tut' ? 1 : 1));
  const log: unknown[] = [];
  const every = Number(arg('every') ?? 0.5) * 1000;
  for (let n = 0; n < throws; n++) {
    if (n === 0) {
      await page.reload();
      await page.waitForSelector('.st-root', { timeout: 15000 });
      await page.waitForTimeout(800);
      await page.click('.st-throw', { force: true });
    } else {
      await moe(page, 'again()');
    }
    await page.waitForFunction("window.__moe?.phase() === 'angle'", undefined, { timeout: 15000 });
    await page.waitForTimeout(600);
    const power = Number(arg('power') ?? 800);
    const angle = Number(arg('angle') ?? 430);
    await moe(page, `setInput({ power: ${power}, angle: ${angle} })`);
    await moe(page, 'tap()');
    await page.waitForFunction("window.__moe?.phase() === 'power'");
    await page.waitForTimeout(400);
    await moe(page, 'tap()');
    const t0 = Date.now();
    let lastShot = 0;
    let lastBoost = 0;
    let prevStep: string | null = null;
    let prevLabel = '';
    let k = 0;
    const boost = arg('boost') ?? 'none';
    while (Date.now() - t0 < 90000) {
      const p = (await moe(page, 'phase()')) as string;
      if (p === 'landed' || p === 'result') break;
      const s = (await page.evaluate(`(() => {
        const t = window.__tutorial?.state?.() ?? {};
        const st = window.__moe.simState?.();
        const l = document.querySelector('.tut-label');
        const m = window.__moe.motion();
        return { step: t.step ?? null, x: st?.x ?? 0, tick: window.__moe.tick(), label: l && !l.hidden ? l.innerText : '', grounded: m?.grounded ?? null, vx: m?.vx ?? 0, charges: window.__moe.charges() };
      })()`)) as { step: string | null; x: number; tick: number; label: string; grounded: boolean | null; vx: number; charges: number };
      if (s.step !== prevStep || s.label !== prevLabel) {
        log.push({ t: (Date.now() - t0) / 1000, ...s });
        prevStep = s.step;
        prevLabel = s.label;
        if (s.label !== '') await page.screenshot({ path: `${OUT}/t${n}-lab-${String(k++).padStart(3, '0')}-${s.label.replace(/[^a-z]+/gi, '_')}.png` });
      }
      if (Date.now() - lastShot > every) {
        lastShot = Date.now();
        if (arg('cam') !== undefined) log.push({ cam: await page.evaluate("(() => { const c = window.__moe.camera(); const m = window.__moe.motion(); const k = window.__moe.knightBox(); return { zoom: +(c.scale / c.max).toFixed(2), gw: +c.gw.toFixed(2), fin: c.fin, vx: m ? +m.vx.toFixed(1) : null, g: m?.grounded, kh: Math.round(k.h) }; })()"), shot: k });
        await page.screenshot({ path: `${OUT}/t${n}-f${String(k++).padStart(3, '0')}.png` });
      }
      const slow = boost === 'slow' && Math.abs(s.vx) < 14 && s.charges > 0;
      const tappy = boost === 'tappy' && s.charges > 0;
      if ((slow || tappy || (MODE === 'tut' && s.step === 'boost')) && Date.now() - lastBoost > (tappy ? 900 : 700) && Date.now() - t0 > 1500) {
        lastBoost = Date.now();
        await moe(page, 'tap()');
      }
      await page.waitForTimeout(40);
    }
    await page.waitForSelector('.ue', { timeout: 40000 }).catch(() => undefined);
    await page.waitForTimeout(1800);
    await page.screenshot({ path: `${OUT}/t${n}-end.png` });
    const events = (await page.evaluate("(() => { const s = window.__moe.scene(); const r = s.phase.runner; return r ? r.forecast().events.filter((e) => ['blast','jackpot','creature','creatureRide','creatureToss','lava','spring','rocketStart','cannonFire','hero','groundHit','rest'].includes(e.type)).map((e) => ({ type: e.type, tick: e.tick, x: Math.round(e.x) })) : []; })()")) as unknown[];
    log.push({ throw: n, distances: await moe(page, 'distances()'), events });
    if (arg('share') !== undefined) {
      await page.evaluate(() => (document.querySelector('.uc-share') as HTMLElement | null)?.click());
      await page.waitForTimeout(400);
      log.push({ share: await page.evaluate(() => navigator.clipboard.readText().catch((e) => String(e))) });
    }
  }
  writeFileSync(`${OUT}/report.json`, JSON.stringify({ log, errors }, null, 2));
  console.log(JSON.stringify({ log, errors }, null, 1).slice(0, 6000));
  await browser.close();
}

void main();
