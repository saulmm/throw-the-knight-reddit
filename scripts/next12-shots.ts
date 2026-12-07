/* global window, document -- these callbacks run inside the browser page. */
/**
 * next12 combined endings check: six throws over three days at 390 x 664 in full Chromium with touch taps and
 * different BOOST styles (mash every 90 ms, SAVE!-only, slow-only, none). Logs every frame (bomb share, camera, SAVE!,
 * visible texts), captures the ending frame by frame, checks the end card lines fit, and reads the Share clipboard.
 * Needs a dev server: npm run dev:local -- --port 5223 --strictPort.
 * Run: npx tsx scripts/next12-shots.ts   (N12_URL, N12_OUT override)
 */
import { mkdirSync, readFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { chromium, type Browser, type Page } from 'playwright';

const BASE = process.env.N12_URL ?? 'http://localhost:5223';
const OUT = process.env.N12_OUT ?? `${homedir()}/Desktop/ThrowTheKnight-assets/next12`;

type Style = 'mash' | 'lazy' | 'slow' | 'none';
type Run = { day: string; style: Style; near: boolean; power?: number; angle?: number };
const RUNS: Run[] = [
  { day: '2026-11-28', style: 'mash', near: false, power: 820, angle: 420 },
  { day: '2026-11-28', style: 'lazy', near: true },
  { day: '2026-12-01', style: 'none', near: true },
  { day: '2026-12-01', style: 'slow', near: false, power: 900, angle: 450 },
  { day: '2026-12-04', style: 'mash', near: true },
  { day: '2026-12-04', style: 'lazy', near: false, power: 760, angle: 380 },
];

async function wait(page: Page, cond: string, timeout = 60000): Promise<boolean> {
  try {
    await page.waitForFunction(cond, undefined, { timeout, polling: 20 });
    return true;
  } catch {
    return false;
  }
}
const ev = <T>(page: Page, f: string): Promise<T> => page.evaluate(f) as Promise<T>;

async function tapBoost(page: Page): Promise<void> {
  const r = await ev<{ x: number; y: number } | null>(page, "(() => { const b = document.querySelector('#hud .push-meter'); if (!b || b.hidden) return null; const r = b.getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2 }; })()");
  if (r !== null) await page.touchscreen.tap(r.x, r.y);
}

async function sheet(browser: Browser, files: string[], out: string): Promise<void> {
  const ctx = await browser.newContext({ viewport: { width: 1215, height: 800 } });
  const sp = await ctx.newPage();
  await sp.setContent(`<body style="margin:0;background:#222">${files.map((f, i) => `<div style="display:inline-block;position:relative;margin:2px"><img src="data:image/png;base64,${readFileSync(f).toString('base64')}" style="display:block;width:195px"><span style="position:absolute;left:3px;top:0;color:#f0f;font:12px monospace">${i}</span></div>`).join('')}</body>`);
  await sp.screenshot({ path: out, fullPage: true });
  await ctx.close();
}

type Frame = { t: number; ph: string; v: { active: boolean; lead: boolean; grounded: boolean; speed: number; gap: number | null; bomb: number | null; knight: number; zoom: number } | null; save: boolean; tg: { x: number; edge: number; post?: number; lava?: boolean } | null; sx: number | null; ts: number; texts: { t: string; a: number; d: number }[] };

async function one(browser: Browser, run: Run, n: number): Promise<void> {
  const tag = `${n}-${run.day}-${run.style}`;
  const ctx = await browser.newContext({ viewport: { width: 390, height: 664 }, deviceScaleFactor: 2, hasTouch: true, isMobile: true, permissions: ['clipboard-read', 'clipboard-write'] });
  await ctx.addInitScript(`localStorage.setItem('moe:tutorial', 'done'); localStorage.setItem('moe:throws', '20');`);
  const page = await ctx.newPage();
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(String(e)));
  await page.goto(`${BASE}/game.html?day=${run.day}&nostart`);
  await wait(page, "window.__moe !== undefined && window.__finale !== undefined && window.__moe.phase() === 'angle'");
  await page.waitForTimeout(400);
  let input = { power: run.power ?? 800, angle: run.angle ?? 420 };
  if (run.near) {
    const h = await ev<{ power: number; angle: number } | undefined>(page, `window.__finale.find('near', 1, ${n * 40})[0]`);
    if (h !== undefined) input = { power: h.power, angle: h.angle };
  }
  await ev(page, `window.__moe.setInput(${JSON.stringify(input)})`);
  await ev(page, 'window.__moe.tap()');
  await page.waitForTimeout(300);
  await ev(page, 'window.__moe.tap()');
  await wait(page, "window.__moe.phase() === 'flight'");
  await ev(page, 'window.__moe.camLog()');
  // Every frame, in the page.
  await ev(page, `(() => { window.__log = []; const f = () => { const ph = window.__moe.phase(); if (ph === 'flight' || ph === 'landed') window.__log.push({ t: performance.now(), ph, v: window.__finale.view(), save: window.__finale.state().save, tg: window.__finale.state().target, sx: window.__moe.simState()?.state.x ?? null, ts: window.__moe.camera().scale, texts: window.__moe.texts() }); if (window.__log.length < 20000) requestAnimationFrame(f); }; requestAnimationFrame(f); })()`);
  const t0 = Date.now();
  let lastTap = 0;
  let wasSave = false;
  const frames: string[] = [];
  let shooting = false;
  let episode = 0;
  while (Date.now() - t0 < 90000) {
    const ph = await ev<string>(page, 'window.__moe.phase()');
    if (ph !== 'flight') break;
    const st = await ev<{ active: boolean; save: boolean }>(page, 'window.__finale.state()');
    const m = await ev<{ vx: number; grounded: boolean }>(page, 'window.__moe.motion()');
    const now = Date.now();
    if (run.style === 'mash' && now - lastTap >= 90) {
      await tapBoost(page);
      lastTap = now;
    }
    if (run.style === 'lazy' && st.save && !wasSave) {
      await page.waitForTimeout(250);
      await tapBoost(page);
    }
    if (run.style === 'slow' && Math.abs(m.vx) < 14 && now - lastTap > 1200 && (await ev<number>(page, 'window.__moe.charges()')) > 0) {
      await tapBoost(page);
      lastTap = now;
    }
    wasSave = st.save;
    const v = await ev<Frame['v']>(page, 'window.__finale.view()');
    const on = v !== null && (v.lead || v.active);
    // Each new ending start (lead-in or tension) starts a new set: the last ending's frames are kept.
    if (on && !shooting) {
      episode++;
      frames.length = 0;
    }
    shooting = on || (shooting && v !== null && v.grounded && v.speed < 12);
    if (shooting && frames.length < 80) {
      const f = `${OUT}/${tag}-e${episode}-f${String(frames.length).padStart(2, '0')}.png`;
      await page.screenshot({ path: f });
      frames.push(f);
    } else if (run.style !== 'mash') await page.waitForTimeout(16);
  }
  await wait(page, "window.__moe.phase() === 'landed'", 60000);
  for (let i = 0; i < 6; i++) {
    const f = `${OUT}/${tag}-l${i}.png`;
    await page.screenshot({ path: f });
    frames.push(f);
    await page.waitForTimeout(250);
  }
  await page.waitForTimeout(3500);
  await page.screenshot({ path: `${OUT}/${tag}-card.png` });
  const fit = await ev<{ over: string[]; lines: string[]; out: string[] }>(page, `(() => { const c = document.querySelector('.ue'); if (!c) return { over: ['no card'], lines: [], out: [] }; const all = [...c.querySelectorAll('*')]; const over = all.filter((e) => e.scrollWidth > e.clientWidth + 1 && getComputedStyle(e).overflow !== 'visible').map((e) => e.className + ':' + e.textContent); const out = all.filter((e) => { const r = e.getBoundingClientRect(); return r.width > 0 && (r.left < 0 || r.right > innerWidth || r.top < 0 || r.bottom > innerHeight); }).map((e) => e.className); const lines = [...c.children].map((e) => e.className + '=' + e.textContent); return { over, lines, out }; })()`);
  // Share: tap and read the clipboard.
  let share = '';
  const sb = await page.$('.ue .uc-share');
  if (sb !== null) {
    await sb.tap();
    await page.waitForTimeout(400);
    share = await ev<string>(page, 'navigator.clipboard.readText()').catch((e: unknown) => `read failed ${String(e)}`);
  }
  const log = await ev<Frame[]>(page, 'window.__log');
  const cam = await ev<{ dt: number; x: number; y: number; s: number; sx: number; sy: number; ts: number }[]>(page, 'window.__moe.camLog()');
  const inputs = await ev<unknown[]>(page, 'window.__moe.inputs()');
  const ds = await ev<number[]>(page, 'window.__moe.distances()');

  // Tension starts: the bomb ahead's share at the first frame of each, and the worst over the next second.
  const starts: string[] = [];
  for (let i = 1; i < log.length; i++) {
    const a = log[i]!, b = log[i - 1]!;
    if (a.v?.active === true && b.v?.active !== true) {
      const win = log.slice(i, i + 60).map((f) => f.v?.bomb ?? null).filter((x): x is number => x !== null && x < 1.2);
      starts.push(`${a.tg ? `TARGET x=${a.tg.x.toFixed(0)} post=${a.tg.post ?? '-'} knight=${(a.sx ?? 0).toFixed(0)}` : 'plain'} b0=${a.v.bomb?.toFixed(2) ?? 'none'} gap=${a.v.gap?.toFixed(1) ?? '-'} max1s=${win.length ? Math.max(...win).toFixed(2) : '-'}`);
    }
  }
  // Camera steps: the largest jump in x speed, zoom rate between frames (in the second half of the throw, the ending).
  let dv = 0, dz = 0, at = -1;
  const half = Math.floor(cam.length * 0.4);
  for (let i = Math.max(2, half); i < cam.length; i++) {
    const c = cam[i]!, b = cam[i - 1]!, a = cam[i - 2]!;
    if (c.dt <= 0 || b.dt <= 0) continue;
    const v1 = (c.x - b.x) / c.dt, v0 = (b.x - a.x) / b.dt;
    const z1 = Math.log(c.s / b.s) / c.dt, z0 = Math.log(b.s / a.s) / b.dt;
    if (Math.abs(v1 - v0) > dv) { dv = Math.abs(v1 - v0); at = i; }
    dz = Math.max(dz, Math.abs(z1 - z0));
  }
  // Steps seen from the knight: the second difference of his screen share and of the zoom per frame, ending part.
  const steps: { i: number; k: number; z: number }[] = [];
  for (let i = 2; i < log.length; i++) {
    const a = log[i]!.v, b = log[i - 1]!.v, c = log[i - 2]!.v;
    if (a === null || b === null || c === null || !(a.active || a.lead || b.active || b.lead)) continue;
    steps.push({ i, k: Math.abs(a.knight - 2 * b.knight + c.knight), z: Math.abs(Math.log(a.zoom) - 2 * Math.log(b.zoom) + Math.log(c.zoom)) });
  }
  const topK = [...steps].sort((p, q) => q.k - p.k).slice(0, 3).map((s) => `${s.k.toFixed(4)}@${s.i}${log[s.i]!.v!.active ? 'T' : 'L'}`);
  const topZ = [...steps].sort((p, q) => q.z - p.z).slice(0, 3).map((s) => `${s.z.toFixed(4)}@${s.i}${log[s.i]!.v!.active ? 'T' : 'L'}`);
  if (process.env.TRACE === '1') {
    const top = [...steps].sort((p, q) => q.k - p.k)[0];
    if (top !== undefined) for (let i = top.i - 6; i <= top.i + (Number(process.env.TRACE_N ?? 4)); i += i > top.i + 4 ? 5 : 1) { const f = log[i]; if (f?.v) console.log(`    ${i} ${f.ph} x=${f.sx?.toFixed(2)} k=${f.v.knight.toFixed(3)} z=${f.v.zoom.toFixed(3)} sc=${f.ts.toFixed(3)} g=${f.v.grounded ? 1 : 0} sp=${f.v.speed.toFixed(1)} ${f.v.active ? 'T' : f.v.lead ? 'L' : '-'} dt=${(f.t - (log[i - 1]?.t ?? f.t)).toFixed(1)}`); }
  }
  console.log(`  ending knight-share 2nd diff top ${topK.join(' ')}; log-zoom 2nd diff top ${topZ.join(' ')}`);
  // Labels: frames with two or more ending labels (texts over 0.3 alpha at depth 3.39 to 3.46) at once.
  const lab = (f: Frame): string[] => f.texts.filter((x) => x.d >= 3.39 && x.d <= 3.46).map((x) => x.t);
  const multi = log.filter((f) => lab(f).length > 1);
  const tapFrames = log.map((f) => f.texts.some((x) => x.t === 'TAP!'));
  let taps = 0;
  for (let i = 0; i < tapFrames.length; i++) if (tapFrames[i] && !tapFrames[i - 1]) taps++;
  let saves = 0;
  const saveAt: string[] = [];
  for (let i = 1; i < log.length; i++) if (log[i]!.save && !log[i - 1]!.save) { saves++; saveAt.push(`${(log[i]!.v?.speed ?? -1).toFixed(1)}m/s`); }
  console.log(`${tag} input ${JSON.stringify(input)} dist ${ds[ds.length - 1]} boosts ${inputs.length} frames ${log.length} errors ${errors.length ? errors.slice(0, 2).join(' | ') : 'none'}`);
  console.log(`  tension starts: ${starts.join('; ') || 'none'}`);
  console.log(`  camera: largest x-speed change ${dv.toFixed(1)} px/s per frame at ${at}/${cam.length}, largest zoom-rate change ${dz.toFixed(3)}/s`);
  console.log(`  labels: frames with 2+ ${multi.length}${multi.length ? ' e.g. ' + JSON.stringify(lab(multi[0]!)) : ''}; TAP! shows ${taps}; SAVE! episodes ${saves} at ${saveAt.join(',')}`);
  console.log(`  card: ${fit.lines.join(' | ')}; overflow ${JSON.stringify(fit.over)}; off-screen ${JSON.stringify(fit.out)}`);
  console.log(`  share: ${JSON.stringify(share)}`);
  await sheet(browser, frames.slice(-36), `${OUT}/${tag}-sheet.png`);
  await ctx.close();
}

async function main(): Promise<void> {
  mkdirSync(OUT, { recursive: true });
  const browser = await chromium.launch({ channel: 'chromium', headless: true, args: ['--enable-gpu', '--ignore-gpu-blocklist', '--use-angle=metal'] });
  const only = process.argv[2];
  try {
    for (let i = 0; i < RUNS.length; i++) if (only === undefined || only.split(',').includes(String(i))) await one(browser, RUNS[i]!, i);
  } finally {
    await browser.close();
  }
}

void main();
