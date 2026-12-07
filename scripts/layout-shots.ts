/* global window, document -- these callbacks run inside the browser page. */
/**
 * Layout audit at desktop, tablet and small-phone sizes in full Chromium on the GPU. For each size it captures the
 * screens and checks the DOM: elements outside the viewport, tap targets under 44 CSS px, clipped text, and overlaps
 * of visible text or buttons. Then it joins one contact sheet per size.
 * - splash: /splash.html at 552x368 and 640x480 (Reddit desktop feed, inline) and 320x568;
 * - game: /game.html at 1280x800, 1440x900, 820x1180, 360x640, 320x568: start screen (Today card), aim, a ride in
 *   flight, the ending's TAP!, the end card with the rival row, the next aim (commander, mission chips), the result card.
 * Needs a dev server: npm run dev:local -- --port 5204 --strictPort.
 * Run: npx tsx scripts/layout-shots.ts [tag] [size-name ...]   (LAYOUT_URL, LAYOUT_OUT override)
 */
import { mkdirSync, readFileSync, writeFileSync, existsSync } from 'node:fs';
import { homedir } from 'node:os';
import { chromium, type Browser, type Page } from 'playwright';

const BASE = process.env.LAYOUT_URL ?? 'http://localhost:5204';
const OUT = process.env.LAYOUT_OUT ?? `${homedir()}/Desktop/ThrowTheKnight-assets/layout`;
const TAG = process.argv[2] ?? 'before';
const ONLY = process.argv.slice(3);
// Today (UTC): another day's throws are not scored, so the result card would not come.
const DAY = new Date().toISOString().slice(0, 10);

type Size = { name: string; w: number; h: number; dpr: number; touch: boolean; kind: 'splash' | 'game' };
const SIZES: Size[] = [
  { name: 'feed552', w: 552, h: 368, dpr: 2, touch: false, kind: 'splash' },
  { name: 'feed640', w: 640, h: 480, dpr: 2, touch: false, kind: 'splash' },
  { name: 'splash320', w: 320, h: 568, dpr: 2, touch: true, kind: 'splash' },
  { name: 'd1280', w: 1280, h: 800, dpr: 1, touch: false, kind: 'game' },
  { name: 'd1440', w: 1440, h: 900, dpr: 1, touch: false, kind: 'game' },
  { name: 't820', w: 820, h: 1180, dpr: 2, touch: true, kind: 'game' },
  { name: 'p390', w: 390, h: 664, dpr: 3, touch: true, kind: 'game' },
  { name: 'p375', w: 375, h: 667, dpr: 2, touch: true, kind: 'game' },
  { name: 'p360', w: 360, h: 640, dpr: 3, touch: true, kind: 'game' },
  { name: 'p320', w: 320, h: 568, dpr: 2, touch: true, kind: 'game' },
];

async function wait(page: Page, cond: string, timeout = 60000): Promise<boolean> {
  try {
    await page.waitForFunction(cond, undefined, { timeout, polling: 30 });
    return true;
  } catch {
    return false;
  }
}

const call = (page: Page, fn: string, ...args: unknown[]): Promise<unknown> =>
  page.evaluate(([f, a]) => ((window as unknown as { __moe: Record<string, (...x: unknown[]) => unknown> }).__moe[f as string] ?? (() => null))(...(a as unknown[])), [fn, args] as const);

/** DOM checks in the page: returns one line per defect. */
const AUDIT = `(() => {
  const W = innerWidth, H = innerHeight, out = [];
  const vis = (e) => { const s = getComputedStyle(e); if (s.display === 'none' || s.visibility === 'hidden' || Number(s.opacity) < 0.05) return false; for (let p = e; p; p = p.parentElement) { const ps = getComputedStyle(p); if (ps.display === 'none' || Number(ps.opacity) < 0.05) return false; } const r = e.getBoundingClientRect(); return r.width > 1 && r.height > 1; };
  const name = (e) => (e.id ? '#' + e.id : '') + (e.className && typeof e.className === 'string' ? '.' + e.className.trim().split(/\\s+/).slice(0, 2).join('.') : '') + ' "' + (e.textContent || e.getAttribute('aria-label') || '').trim().slice(0, 24) + '"';
  const all = [...document.querySelectorAll('body *')].filter((e) => e.tagName !== 'CANVAS' || e.closest('button')).filter(vis);
  for (const e of all) {
    const r = e.getBoundingClientRect();
    if (e.tagName === 'SCRIPT' || e.tagName === 'STYLE') continue;
    const hasText = [...e.childNodes].some((n) => n.nodeType === 3 && n.textContent.trim() !== '');
    if ((hasText || e.tagName === 'BUTTON') && (r.left < -1 || r.top < -1 || r.right > W + 1 || r.bottom > H + 1)) out.push('OFFSCREEN ' + name(e) + ' ' + [r.left, r.top, r.right, r.bottom].map(Math.round).join(','));
    if (hasText && (e.scrollWidth > e.clientWidth + 2 || e.scrollHeight > e.clientHeight + 2) && getComputedStyle(e).overflow !== 'visible' && e.clientWidth > 0) out.push('CLIPPED ' + name(e) + ' ' + e.scrollWidth + '>' + e.clientWidth);
  }
  const taps = all.filter((e) => e.matches('button, a[href], [role=button], input, select') && getComputedStyle(e).pointerEvents !== 'none');
  for (const e of taps) { const r = e.getBoundingClientRect(); if (r.width < 44 || r.height < 44) out.push('SMALL ' + name(e) + ' ' + Math.round(r.width) + 'x' + Math.round(r.height)); }
  const texty = all.filter((e) => e.matches('button') || ([...e.childNodes].some((n) => n.nodeType === 3 && n.textContent.trim() !== '') && !e.closest('button')));
  for (let i = 0; i < texty.length; i++) for (let j = i + 1; j < texty.length; j++) {
    const a = texty[i], b = texty[j];
    if (a.contains(b) || b.contains(a)) continue;
    const p = a.getBoundingClientRect(), q = b.getBoundingClientRect();
    const ox = Math.min(p.right, q.right) - Math.max(p.left, q.left), oy = Math.min(p.bottom, q.bottom) - Math.max(p.top, q.top);
    if (ox > 3 && oy > 3) out.push('OVERLAP ' + name(a) + ' x ' + name(b) + ' ' + Math.round(ox) + 'x' + Math.round(oy));
  }
  return [...new Set(out)];
})()`;

type Shot = { label: string; file: string; issues: string[] };

async function snap(page: Page, size: Size, label: string, shots: Shot[]): Promise<void> {
  const file = `${OUT}/${TAG}-${size.name}-${label}.png`;
  await page.screenshot({ path: file });
  const issues = (await page.evaluate(AUDIT)) as string[];
  shots.push({ label, file, issues });
  console.log(`${size.name} ${label}: ${issues.length === 0 ? 'clean' : '\n  ' + issues.join('\n  ')}`);
}

async function open(browser: Browser, size: Size, url: string, store: Record<string, string>): Promise<{ page: Page; close: () => Promise<void>; errors: string[] }> {
  const ctx = await browser.newContext({ viewport: { width: size.w, height: size.h }, deviceScaleFactor: size.dpr, hasTouch: size.touch, isMobile: size.touch });
  await ctx.addInitScript(`if (!sessionStorage.getItem('layout:init')) { sessionStorage.setItem('layout:init', '1'); for (const [k, v] of Object.entries(${JSON.stringify(store)})) localStorage.setItem(k, v); }`);
  const page = await ctx.newPage();
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(String(e)));
  await page.goto(url);
  return { page, close: () => ctx.close(), errors };
}

const RETURNING = { 'moe:tutorial': 'done', 'moe:throws': '20' };

async function launch(page: Page, power: number, angle: number): Promise<void> {
  await wait(page, "window.__moe !== undefined && window.__moe?.phase() === 'angle'");
  await page.waitForTimeout(400);
  await call(page, 'setInput', { power, angle });
  for (let i = 0; i < 200 && (await call(page, 'phase')) === 'angle'; i++) {
    await call(page, 'tap');
    await page.waitForTimeout(50);
  }
  await page.waitForTimeout(300);
  await call(page, 'tap');
  await wait(page, "window.__moe?.phase() === 'flight'");
}

/** The local store after the day's 5 scored throws, made once and reused for each size's result card. */
async function doneStore(browser: Browser): Promise<Record<string, string>> {
  const path = `${OUT}/done-store.json`;
  if (existsSync(path)) return JSON.parse(readFileSync(path, 'utf8')) as Record<string, string>;
  const { page, close } = await open(browser, SIZES.find((s) => s.name === 'p360')!, `${BASE}/game.html?day=${DAY}&nostart`, RETURNING);
  for (let i = 0; i < 5; i++) {
    await launch(page, 400 + i * 100, 400);
    await wait(page, "window.__moe?.phase() === 'landed'", 120000);
    await page.waitForTimeout(2500);
    if (i === 0) await page.screenshot({ path: `${OUT}/done-store-1.png` });
    if (i < 4) {
      await call(page, 'again');
      await wait(page, "window.__moe?.phase() === 'angle'");
    }
  }
  const store = (await page.evaluate('Object.fromEntries(Object.entries(localStorage))')) as Record<string, string>;
  writeFileSync(path, JSON.stringify(store));
  await close();
  return store;
}

async function splash(browser: Browser, size: Size): Promise<Shot[]> {
  const shots: Shot[] = [];
  for (const day of ['2026-11-26', '2026-12-03']) {
    const { page, close, errors } = await open(browser, size, `${BASE}/splash.html?day=${day}`, {});
    await page.waitForTimeout(1800);
    await snap(page, size, `splash-${day}`, shots);
    if (errors.length > 0) console.log('  errors', errors.slice(0, 3));
    await close();
  }
  return shots;
}

async function game(browser: Browser, size: Size, done: Record<string, string>): Promise<Shot[]> {
  const shots: Shot[] = [];
  const q = `day=${DAY}&flags=sample&lb=sample`;
  {
    const { page, close, errors } = await open(browser, size, `${BASE}/game.html?${q}`, RETURNING);
    await page.waitForTimeout(5500);
    await snap(page, size, 'start', shots);
    if (errors.length > 0) console.log('  errors', errors.slice(0, 3));
    await close();
  }
  {
    const { page, close } = await open(browser, size, `${BASE}/game.html?nostart&dragon&${q}`, RETURNING);
    await launch(page, 960, 420);
    await call(page, 'pauseBefore', 'dragonBoard', 1);
    if (await wait(page, 'window.__moe.paused()', 60000)) {
      await call(page, 'resume');
      await page.waitForTimeout(700);
      await snap(page, size, 'ride', shots);
      await page.waitForTimeout(900);
      await snap(page, size, 'ride2', shots);
    } else console.log('  no ride');
    await close();
  }
  {
    const { page, close, errors } = await open(browser, size, `${BASE}/game.html?nostart&ending=plain&${q}`, RETURNING);
    await wait(page, "window.__moe !== undefined && window.__moe?.phase() === 'angle'");
    await page.waitForTimeout(1500);
    await snap(page, size, 'aim', shots);
    await launch(page, 960, 420);
    if (await wait(page, 'window.__finale?.state().save === true', 90000)) {
      await page.waitForTimeout(500);
      await snap(page, size, 'tap', shots);
    } else console.log('  no TAP! ending');
    await wait(page, "window.__moe?.phase() === 'landed'", 60000);
    await wait(page, "document.querySelector('.ue:not(.ue-wait):not(.ue-out)') !== null", 15000);
    await page.waitForTimeout(1500);
    await snap(page, size, 'endcard', shots);
    await page.click('.ue .uc-main', { force: true });
    await wait(page, "window.__moe?.phase() === 'angle'");
    await page.waitForTimeout(1800);
    await snap(page, size, 'aim2', shots);
    if (errors.length > 0) console.log('  errors', errors.slice(0, 3));
    await close();
  }
  {
    const { page, close } = await open(browser, size, `${BASE}/game.html?${q}`, { ...done, ...RETURNING });
    await wait(page, "window.__moe !== undefined && window.__moe?.phase() === 'result'");
    await page.waitForTimeout(3000);
    await snap(page, size, 'result', shots);
    await close();
  }
  return shots;
}

async function sheet(browser: Browser, size: Size, shots: Shot[]): Promise<void> {
  const scale = Math.min(1, 360 / size.w, 420 / size.h);
  const cw = Math.round(size.w * scale);
  const ch = Math.round(size.h * scale);
  const cols = Math.min(shots.length, Math.max(1, Math.floor(1600 / (cw + 8))));
  const page = await browser.newPage({ viewport: { width: cols * (cw + 8) + 8, height: 400 } });
  const html = `<body style="margin:0;background:#222;font:11px monospace;color:#fff;display:flex;flex-wrap:wrap;gap:8px;padding:8px">${shots
    .map((s) => `<div style="width:${cw}px"><img src="data:image/png;base64,${readFileSync(s.file).toString('base64')}" style="width:${cw}px;height:${ch}px;display:block;outline:1px solid #555"><div>${s.label} ${s.issues.length === 0 ? '<span style="color:#7f7">ok</span>' : `<span style="color:#f77">${s.issues.length} flags</span>`}</div></div>`)
    .join('')}<div style="width:100%">${TAG} ${size.name} ${size.w}x${size.h}</div></body>`;
  await page.setContent(html);
  await page.waitForTimeout(300);
  await page.screenshot({ path: `${OUT}/sheet-${TAG}-${size.name}.png`, fullPage: true });
  await page.close();
}

async function main(): Promise<void> {
  mkdirSync(OUT, { recursive: true });
  const browser = await chromium.launch({ channel: 'chromium', headless: true, args: ['--enable-gpu', '--ignore-gpu-blocklist', '--use-angle=metal'] });
  try {
    const want = SIZES.filter((s) => ONLY.length === 0 || ONLY.includes(s.name));
    const done = want.some((s) => s.kind === 'game') ? await doneStore(browser) : {};
    for (const size of want) {
      const shots = size.kind === 'splash' ? await splash(browser, size) : await game(browser, size, done);
      await sheet(browser, size, shots);
    }
  } finally {
    await browser.close();
  }
}

void main();
