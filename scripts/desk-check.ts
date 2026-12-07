/* global window, document -- these callbacks run inside the browser page. */
/**
 * Layout check at desktop, tablet and small-phone sizes in full Chromium: start screen, aim, flight HUD, end card
 * (with Done for today) and result card, on today and on Ice Day. At each step it lists small tap targets (under
 * 44 CSS px), elements outside the viewport, rows that spill out of a card's frame, and visible buttons that overlap,
 * and saves a screenshot. Writes a contact sheet per size.
 * Needs a dev server: npm run dev:local -- --port 5231 --strictPort
 * Run: npx tsx scripts/desk-check.ts [--size=1280x800] [--desktop]   (DC_URL, DC_OUT override)
 */
import { mkdirSync, readFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { chromium, type Browser, type Page } from 'playwright';

const BASE = process.env.DC_URL ?? 'http://localhost:5231';
const OUT = process.env.DC_OUT ?? `${homedir()}/Desktop/ThrowTheKnight-assets/desk`;
const arg = (k: string): string | undefined => process.argv.find((a) => a.startsWith(`--${k}=`))?.slice(k.length + 3);
const SIZES = (arg('size') ?? '1280x800,1440x900,820x1180,320x568').split(',');
const DAYS = (arg('days') ?? 'today,2026-11-30').split(',');
const TAG = arg('tag') ?? 'dc';

const ev = <T>(page: Page, f: string): Promise<T> => page.evaluate(f) as Promise<T>;
async function wait(page: Page, cond: string, timeout = 60000): Promise<boolean> {
  try {
    await page.waitForFunction(cond, undefined, { timeout, polling: 50 });
    return true;
  } catch {
    return false;
  }
}

const SCAN = `(() => {
  const W = innerWidth, H = innerHeight, out = [];
  const vis = (e) => { const s = getComputedStyle(e); if (s.display === 'none' || s.visibility === 'hidden' || Number(s.opacity) < 0.1) return false; const r = e.getBoundingClientRect(); return r.width > 0 && r.height > 0; };
  const name = (e) => (e.className && typeof e.className === 'string' ? '.' + e.className.trim().split(/\\s+/).join('.') : e.tagName) + ' "' + (e.innerText || e.getAttribute('aria-label') || '').trim().replace(/\\s+/g, ' ').slice(0, 30) + '"';
  const all = [...document.querySelectorAll('body *')].filter((e) => e.tagName !== 'CANVAS' && e.tagName !== 'SCRIPT' && e.tagName !== 'STYLE' && vis(e));
  let hidden = (e) => { for (let p = e; p; p = p.parentElement) { const s = getComputedStyle(p); if (Number(s.opacity) < 0.1 || s.visibility === 'hidden' || p.hidden) return true; } return false; };
  const live = all.filter((e) => !hidden(e));
  const taps = live.filter((e) => e.tagName === 'BUTTON' || e.tagName === 'A' || e.getAttribute('role') === 'button');
  for (const b of taps) { const r = b.getBoundingClientRect(); if (getComputedStyle(b).pointerEvents === 'none') continue; if (r.width < 43.5 || r.height < 43.5) out.push('SMALL ' + name(b) + ' ' + r.width.toFixed(0) + 'x' + r.height.toFixed(0)); }
  for (const e of live) { const r = e.getBoundingClientRect(); if (r.left < -1 || r.top < -1 || r.right > W + 1 || r.bottom > H + 1) { const s = getComputedStyle(e); if (s.position === 'fixed' && r.width >= W) continue; out.push('OUT ' + name(e) + ' ' + [r.left, r.top, r.right, r.bottom].map((v) => v.toFixed(0)).join(',')); } }
  for (const c of live.filter((e) => e.matches('.ue, .uc'))) {
    const cr = c.getBoundingClientRect(), fr = parseFloat(getComputedStyle(c).borderBottomWidth) || 0;
    const sc = c.scrollHeight > c.clientHeight + 1 ? ' (card scrolls ' + c.scrollHeight + '/' + c.clientHeight + ')' : '';
    out.push('CARD ' + name(c).slice(0, 12) + ' ' + cr.left.toFixed(0) + ',' + cr.top.toFixed(0) + ' ' + cr.width.toFixed(0) + 'x' + cr.height.toFixed(0) + sc);
    for (const k of c.querySelectorAll('*')) { if (!vis(k)) continue; const r = k.getBoundingClientRect(); if (r.bottom > cr.bottom - fr + 1) { out.push('SPILL ' + name(k) + ' ' + r.top.toFixed(0) + '-' + r.bottom.toFixed(0) + ' card ' + cr.top.toFixed(0) + '-' + cr.bottom.toFixed(0) + sc); break; } }
  }
  for (let i = 0; i < taps.length; i++) for (let j = i + 1; j < taps.length; j++) {
    const a = taps[i].getBoundingClientRect(), b = taps[j].getBoundingClientRect();
    if (taps[i].contains(taps[j]) || taps[j].contains(taps[i])) continue;
    const ox = Math.min(a.right, b.right) - Math.max(a.left, b.left), oy = Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top);
    if (ox > 2 && oy > 2) out.push('OVERLAP ' + name(taps[i]) + ' x ' + name(taps[j]));
  }
  return [...new Set(out)];
})()`;

type Shot = { file: string; label: string };

async function step(page: Page, shots: Shot[], dir: string, label: string, report: string[]): Promise<void> {
  const file = `${dir}/${String(shots.length).padStart(2, '0')}-${label}.png`;
  await page.screenshot({ path: file });
  shots.push({ file, label });
  const issues = await ev<string[]>(page, SCAN);
  report.push(`  ${label}: ${issues.length === 0 ? 'ok' : ''}`);
  for (const i of issues) report.push(`    ${i}`);
}

async function sheet(browser: Browser, list: Shot[], out: string, title: string, w: number): Promise<void> {
  const ctx = await browser.newContext({ viewport: { width: 1600, height: 900 } });
  const sp = await ctx.newPage();
  const cw = w >= 700 ? 380 : 190;
  const cells = list.map((s) => `<div style="display:inline-block;margin:3px;vertical-align:top;width:${cw}px"><img src="data:image/png;base64,${readFileSync(s.file).toString('base64')}" style="display:block;width:${cw}px"><div style="color:#fff;font:11px monospace">${s.label}</div></div>`).join('');
  await sp.setContent(`<body style="margin:0;background:#222"><div style="color:#ff0;font:14px monospace;padding:4px">${title}</div>${cells}</body>`);
  await sp.screenshot({ path: out, fullPage: true });
  await ctx.close();
}

async function run(browser: Browser, size: string, day: string, shots: Shot[], dir: string, report: string[]): Promise<void> {
  const [W, H] = size.split('x').map(Number) as [number, number];
  const desk = W >= 1000;
  const ctx = await browser.newContext(desk ? { viewport: { width: W, height: H } } : { viewport: { width: W, height: H }, deviceScaleFactor: 2, hasTouch: true, isMobile: true });
  // A returning player: the tutorial is done, so the end card shows its full set of rows.
  await ctx.addInitScript(`localStorage.setItem('moe:tutorial', 'done'); localStorage.setItem('moe:throws', '20');`);
  const page = await ctx.newPage();
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(String(e)));
  const q = day === 'today' ? '' : `?day=${day}`;
  const d = day === 'today' ? 'today' : 'ice';
  report.push(`${size} ${day}`);
  await page.goto(`${BASE}/game.html${q}`);
  await wait(page, "!!document.querySelector('.st-throw')");
  await page.waitForTimeout(1500);
  await step(page, shots, dir, `${d}-start`, report);
  await page.click('.st-throw', { force: true });
  await wait(page, "window.__moe !== undefined && window.__moe.phase() === 'angle'");
  await page.waitForTimeout(900);
  await step(page, shots, dir, `${d}-aim`, report);
  await ev(page, `window.__moe.setInput({ power: 820, angle: 420 })`);
  await ev(page, 'window.__moe.tap()');
  await page.waitForTimeout(300);
  await ev(page, 'window.__moe.tap()');
  await wait(page, "window.__moe.phase() === 'flight'");
  await page.waitForTimeout(2500);
  await step(page, shots, dir, `${d}-flight`, report);
  await wait(page, "!!document.querySelector('.ue .uc-main')", 120000);
  await page.waitForTimeout(1500);
  await step(page, shots, dir, `${d}-endcard`, report);
  await page.click('.ue-done', { force: true });
  await page.waitForTimeout(2500);
  await step(page, shots, dir, `${d}-result`, report);
  if (errors.length > 0) report.push(`  errors: ${errors.join(' / ')}`);
  await ctx.close();
}

async function main(): Promise<void> {
  const browser = await chromium.launch({ channel: 'chromium', headless: true, args: ['--enable-gpu', '--ignore-gpu-blocklist', '--use-angle=metal'] });
  const all: string[] = [];
  await Promise.all(
    SIZES.map(async (size) => {
      const dir = `${OUT}/${TAG}-${size}`;
      mkdirSync(dir, { recursive: true });
      const shots: Shot[] = [];
      const report: string[] = [];
      for (const day of DAYS) await run(browser, size, day, shots, dir, report);
      await sheet(browser, shots, `${OUT}/${TAG}-${size}-sheet.png`, `${TAG} ${size}`, Number(size.split('x')[0]));
      all.push(report.join('\n'));
    })
  );
  console.log(all.join('\n'));
  await browser.close();
}

void main();
