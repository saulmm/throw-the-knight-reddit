/**
 * The ending camera's first frames (endcam): plays a "near" ending on each day at 390x664 in full Chromium, logs every
 * frame's bomb-ahead and knight screen shares (window.__finale.view), and captures frames from the lead-in or the
 * tension's start. `npx tsx scripts/endcam-shots.ts <tag> [days] [endcam=1|0]`.
 */
import { mkdirSync } from 'node:fs';
import { chromium, type Page } from 'playwright';

const BASE = process.env.FINALE_URL ?? 'http://localhost:5221/game.html';
const OUT = process.env.FINALE_OUT ?? `${process.env.HOME}/Desktop/ThrowTheKnight-assets/endcam`;
const TAG = process.argv[2] ?? 'v1';
const DAYS = (process.argv[3] ?? '2026-11-30,2026-12-04,2026-11-16').split(',');
const ENDCAM = process.argv[4] ?? '1';
const KIND = process.env.FINALE_KIND ?? 'near';

type View = { active: boolean; lead: boolean; grounded: boolean; speed: number; gap: number | null; bomb: number | null; knight: number; zoom: number };
const ev = <T>(page: Page, f: string): Promise<T> => page.evaluate(f) as Promise<T>;

async function wait(page: Page, cond: string, timeout = 30000): Promise<boolean> {
  try {
    await page.waitForFunction(cond, undefined, { timeout, polling: 16 });
    return true;
  } catch {
    return false;
  }
}

async function main(): Promise<void> {
  mkdirSync(OUT, { recursive: true });
  const browser = await chromium.launch({ channel: 'chromium', args: ['--enable-gpu', '--ignore-gpu-blocklist'] });
  for (const day of DAYS) {
    const ctx = await browser.newContext({ viewport: { width: 390, height: 664 }, deviceScaleFactor: 2 });
    await ctx.addInitScript(() => {
      if (localStorage.getItem('moe:throws') === null) localStorage.setItem('moe:throws', '9');
    });
    const page = await ctx.newPage();
    page.on('pageerror', (e) => console.log('page error', e.message));
    await page.goto(`${BASE}?nostart&day=${day}&endcam=${ENDCAM}`);
    await wait(page, 'window.__finale !== undefined && window.__moe !== undefined');
    await wait(page, "window.__moe?.phase() === 'angle'", 15000);
    const hit = await ev<{ power: number; angle: number; gap: number } | undefined>(page, `window.__finale.find('${KIND}', 1, ${Number(process.env.FINALE_FROM ?? 0)})[0]`);
    if (hit === undefined) {
      console.log(`${day}: no ${KIND} input`);
      await ctx.close();
      continue;
    }
    await ev(page, `window.__moe.setInput(${JSON.stringify({ power: hit.power, angle: hit.angle })})`);
    await ev(page, 'window.__moe.tap()');
    await wait(page, "window.__moe?.phase() === 'power'");
    await page.waitForTimeout(300);
    await ev(page, 'window.__moe.tap()');
    await wait(page, "window.__moe?.phase() === 'flight'");
    // Every frame's view, in the page (screenshots are too slow to see each frame).
    await ev(page, `(() => { window.__log = []; const f = () => { const v = window.__finale.view(); if (v !== null) window.__log.push({ t: performance.now(), ...v }); requestAnimationFrame(f); }; requestAnimationFrame(f); })()`);
    // The last start of the ending camera (lead-in or tension) before the stop: capture from the first one seen.
    await wait(page, 'window.__finale.view()?.lead || window.__finale.state().active', 90000);
    let n = 0;
    const t0 = Date.now();
    while (Date.now() - t0 < 2200) {
      await page.screenshot({ path: `${OUT}/${TAG}-${day}-${String(n).padStart(2, '0')}.png` });
      n++;
    }
    await wait(page, "window.__moe?.phase() !== 'flight'", 20000);
    const log = await ev<(View & { t: number })[]>(page, 'window.__log');
    // From the last frame before the final tension started with a bomb ahead: the share of the bomb's right edge.
    let startI = -1;
    for (let i = log.length - 1; i > 0; i--) if ((log[i]?.active ?? false) && !(log[i - 1]?.active ?? false)) { startI = i; break; }
    let leadI = startI;
    while (leadI > 0 && (log[leadI - 1]?.lead ?? false)) leadI--;
    const after = log.slice(startI, startI + 60);
    const worst = Math.max(...after.map((v) => v.bomb ?? 0));
    const out = after.filter((v) => (v.bomb ?? 0) > 0.97).length;
    const t = (i: number): number => (log[i]?.t ?? 0) - (log[startI]?.t ?? 0);
    console.log(`${day} power=${hit.power} angle=${hit.angle} frames=${log.length} lead-in ${(-t(leadI)).toFixed(0)} ms; tension start: bomb at ${(log[startI]?.bomb ?? -1).toFixed(3)} gap ${(log[startI]?.gap ?? -1).toFixed(1)} speed ${(log[startI]?.speed ?? -1).toFixed(1)}; worst over 1 s ${worst.toFixed(3)}, frames past 0.97: ${out}`);
    // The pan's smoothness: the bomb's screen share step per frame, largest.
    const win = log.slice(Math.max(0, leadI - 30), startI + 90);
    let step = 0;
    let acc = 0;
    for (let i = 2; i < win.length; i++) {
      const a = win[i]?.bomb, b = win[i - 1]?.bomb, c = win[i - 2]?.bomb;
      if (a == null || b == null || c == null) continue;
      if (Math.abs((win[i]?.gap ?? 0) - (win[i - 1]?.gap ?? 0)) > 2 || Math.abs((win[i - 1]?.gap ?? 0) - (win[i - 2]?.gap ?? 0)) > 2) continue;
      step = Math.max(step, Math.abs(a - b));
      acc = Math.max(acc, Math.abs(a - 2 * b + c));
    }
    // A bomb too far to frame at the widest zoom enters from the right: how long it shows cut at the edge.
    const cut = log.slice(startI).filter((v) => v.bomb !== null && v.bomb > 0.97 && v.bomb < 1.08 && Math.abs((v.gap ?? 0) - (log[startI]?.gap ?? 0)) < 30);
    console.log(`   frames with the bomb cut at the right edge after the start: ${cut.length} (about ${(cut.length * 16.7).toFixed(0)} ms)`);
    console.log(`   largest per-frame bomb shift ${step.toFixed(4)} of the width, largest second difference ${acc.toFixed(4)}`);
    const pick = [leadI - 10, leadI, startI - 1, startI, startI + 15, startI + 30];
    console.log('   ' + pick.map((i) => { const v = log[i]; return v === undefined ? '-' : `[${t(i).toFixed(0)}ms b=${(v.bomb ?? -1).toFixed(2)} k=${v.knight.toFixed(2)} z=${v.zoom.toFixed(2)} ${v.active ? 'T' : v.lead ? 'L' : '-'}]`; }).join(' '));
    if (process.env.TRACE === '1') for (let i = Math.max(0, leadI - 200); i < startI + 5; i += 6) { const v = log[i]; if (v !== undefined) console.log(`     ${t(i).toFixed(0)} g=${v.grounded ? 1 : 0} sp=${v.speed.toFixed(1)} gap=${(v.gap ?? -1).toFixed(1)} b=${(v.bomb ?? -1).toFixed(2)} ${v.active ? 'T' : v.lead ? 'L' : '-'}`); }
    await ctx.close();
  }
  await browser.close();
}

void main();
