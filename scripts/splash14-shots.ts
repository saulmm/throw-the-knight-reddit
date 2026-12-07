/**
 * Captures the feed splash for every day from SPLASH_FROM (2026-11-28) for SPLASH_DAYS days (40) at 390x664 in full
 * Chromium and joins them into one contact sheet, 8 columns, labelled with the day, the theme and the featured land.
 * SPLASH_URL sets the dev server, SPLASH_OUT the folder, SPLASH_TAG the name. Run: npx tsx scripts/splash14-shots.ts
 */
import { mkdirSync } from 'node:fs';
import { chromium } from 'playwright';
import { twistForDay } from '../src/shared/sim/twist';

const BASE = process.env.SPLASH_URL ?? 'http://localhost:5239';
const OUT = process.env.SPLASH_OUT ?? 'docs/shots/splash14';
const TAG = process.env.SPLASH_TAG ?? 'after';
const FROM = process.env.SPLASH_FROM ?? '2026-11-28';
const COUNT = Number(process.env.SPLASH_DAYS ?? 40);
const W = 390;
const H = 664;
const COLS = 8;

async function main(): Promise<void> {
  mkdirSync(OUT, { recursive: true });
  const browser = await chromium.launch({ channel: 'chromium', headless: true, args: ['--enable-gpu', '--ignore-gpu-blocklist', '--use-angle=metal'] });
  const [y, m, d] = FROM.split('-').map(Number);
  const days = Array.from({ length: COUNT }, (_, i) => new Date(Date.UTC(y ?? 2026, (m ?? 1) - 1, (d ?? 1) + i)).toISOString().slice(0, 10));
  const ctx = await browser.newContext({ viewport: { width: W, height: H }, deviceScaleFactor: 1 });
  const shots: { b64: string; label: string }[] = [];
  for (const day of days) {
    const p = await ctx.newPage();
    p.on('pageerror', (e) => console.log(day, 'ERROR', String(e)));
    await p.goto(`${BASE}/splash.html?day=${day}`);
    await p.waitForTimeout(1500);
    const comp = await p.evaluate(() => (globalThis as unknown as { __splashComp?: string }).__splashComp ?? '');
    const zone = comp.split(' ').at(-2) ?? '?';
    const buf = await p.screenshot();
    shots.push({ b64: buf.toString('base64'), label: `${day.slice(5)} ${twistForDay(day)?.id ?? '-'} <b>${zone}</b>` });
    console.log(day, zone);
    await p.close();
  }
  const cw = Math.round(W / 2);
  const ch = Math.round(H / 2);
  const sheet = await ctx.newPage();
  const width = (cw + 4) * COLS + 4;
  await sheet.setViewportSize({ width, height: 800 });
  const html = `<body style="margin:0;background:#222;font:11px monospace;color:#fff;display:flex;flex-wrap:wrap;gap:4px;padding:4px;width:${width}px">${shots
    .map((s) => `<div style="width:${cw}px"><img src="data:image/png;base64,${s.b64}" style="width:${cw}px;height:${ch}px;display:block"><div>${s.label}</div></div>`)
    .join('')}</body>`;
  await sheet.setContent(html);
  await sheet.waitForTimeout(300);
  await sheet.screenshot({ path: `${OUT}/${TAG}-sheet-390.png`, fullPage: true });
  await ctx.close();
  await browser.close();
}
void main();
