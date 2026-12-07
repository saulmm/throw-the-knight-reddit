/**
 * Captures the feed splash for 20 days (2026-11-21 .. 2026-12-10) at 390x664 and 375x667 in full Chromium and joins
 * them into one contact sheet per size. SPLASH_URL sets the dev server, SPLASH_OUT the folder, SPLASH_TAG the name.
 * Run: npx tsx scripts/splash9-shots.ts
 */
import { mkdirSync } from 'node:fs';
import { chromium } from 'playwright';
import { twistForDay } from '../src/shared/sim/twist';

const BASE = process.env.SPLASH_URL ?? 'http://localhost:5198';
const OUT = process.env.SPLASH_OUT ?? 'docs/shots/splash9';
const TAG = process.env.SPLASH_TAG ?? 'after';
const SIZES = [
  { name: '390', width: 390, height: 664 },
  { name: '375', width: 375, height: 667 },
];

async function main(): Promise<void> {
  mkdirSync(OUT, { recursive: true });
  const browser = await chromium.launch({ channel: 'chromium', headless: true, args: ['--enable-gpu', '--ignore-gpu-blocklist', '--use-angle=metal'] });
  const days = Array.from({ length: 20 }, (_, i) => new Date(Date.UTC(2026, 10, 21 + i)).toISOString().slice(0, 10));
  for (const size of SIZES) {
    const ctx = await browser.newContext({ viewport: { width: size.width, height: size.height }, deviceScaleFactor: 2 });
    const shots: { day: string; b64: string; label: string }[] = [];
    for (const day of days) {
      const p = await ctx.newPage();
      p.on('pageerror', (e) => console.log(day, 'ERROR', String(e)));
      await p.goto(`${BASE}/splash.html?day=${day}`);
      await p.waitForTimeout(1500);
      const buf = await p.screenshot({ path: `${OUT}/${TAG}-${size.name}-${day}.png` });
      shots.push({ day, b64: buf.toString('base64'), label: `${day} ${twistForDay(day)?.id ?? '-'}` });
      await p.close();
    }
    // Contact sheet: 5 columns x 4 rows, each cell at half size.
    const cw = Math.round(size.width / 2);
    const ch = Math.round(size.height / 2);
    const sheet = await ctx.newPage();
    await sheet.setViewportSize({ width: cw * 5 + 24, height: (ch + 16) * 4 + 20 });
    const html = `<body style="margin:0;background:#222;font:11px monospace;color:#fff;display:flex;flex-wrap:wrap;gap:4px;padding:4px;width:${cw * 5 + 24}px">${shots
      .map((s) => `<div style="width:${cw}px"><img src="data:image/png;base64,${s.b64}" style="width:${cw}px;height:${ch}px;display:block"><div>${s.label}</div></div>`)
      .join('')}</body>`;
    await sheet.setContent(html);
    await sheet.waitForTimeout(300);
    await sheet.screenshot({ path: `${OUT}/${TAG}-sheet-${size.name}.png`, fullPage: true });
    await ctx.close();
  }
  await browser.close();
}
void main();
