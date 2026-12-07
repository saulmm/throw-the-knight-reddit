/* global window, document -- these callbacks run inside the browser page. */
/**
 * First-run walk: a brand-new player with fresh storage, real touch taps, full Chromium on the GPU.
 * Feed splash -> THROW -> start screen -> tutorial throw -> end card -> throws 2 and 3 -> Done for today -> result card.
 * One screenshot per second plus one at each step, a text log of what appears on screen and when, and a contact sheet.
 * Needs a dev server: npm run dev:local -- --port 5225 --strictPort
 * Run: npx tsx scripts/firstrun-shots.ts [--size=390x664] [--tag=before]   (FR_URL, FR_OUT override)
 */
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { chromium, type Browser, type Page } from 'playwright';

const BASE = process.env.FR_URL ?? 'http://localhost:5225';
const arg = (k: string): string | undefined => process.argv.find((a) => a.startsWith(`--${k}=`))?.slice(k.length + 3);
const [W, H] = (arg('size') ?? '390x664').split('x').map(Number) as [number, number];
const TAG = `${arg('tag') ?? 'before'}-${W}x${H}`;
const OUT = `${process.env.FR_OUT ?? `${homedir()}/Desktop/ThrowTheKnight-assets/firstrun`}/${TAG}`;
const DAY = arg('day') ?? '';
/** --desktop: a mouse, no touch screen, device scale 1 (desktop and tablet-in-browser checks). */
const DESK = process.argv.includes('--desktop');
const Q = DAY === '' ? '' : `?day=${DAY}`;

const ev = <T>(page: Page, f: string): Promise<T> => page.evaluate(f) as Promise<T>;

type Shot = { file: string; t: number; label: string };
const shots: Shot[] = [];
const log: string[] = [];
let t0 = Date.now();
const now = (): number => (Date.now() - t0) / 1000;
const note = (s: string): void => {
  const line = `${now().toFixed(1)}s ${s}`;
  log.push(line);
  console.log(line);
};

async function snap(page: Page, label: string): Promise<void> {
  const t = now();
  const file = `${OUT}/${String(shots.length).padStart(3, '0')}-${t.toFixed(1)}s-${label.replace(/[^a-z0-9]+/gi, '_')}.png`;
  await page.screenshot({ path: file });
  shots.push({ file, t, label });
}

/** Visible DOM text (buttons, hints, cards) plus Phaser texts, as one string, to log what changes. */
const SCREEN_TEXT = `(() => {
  const out = [];
  const walk = (n) => {
    for (const c of n.children) {
      const st = getComputedStyle(c);
      if (st.display === 'none' || st.visibility === 'hidden' || Number(st.opacity) < 0.2 || c.hidden) continue;
      if (c.children.length === 0 || c.tagName === 'BUTTON') { const t = (c.innerText || '').trim().replace(/\\s+/g, ' '); if (t) out.push(t); if (c.tagName === 'BUTTON') continue; }
      walk(c);
    }
  };
  walk(document.body);
  const ph = window.__moe?.texts?.() ?? [];
  return [...new Set(out)].join(' | ') + (ph.length ? ' || canvas: ' + ph.map((x) => x.t.replace(/\\s+/g, ' ')).join(' | ') : '');
})()`;

/** A per-frame poll in the page: labels on boards (GameScene labelsOnBoards) and the loader over the start screen. */
const POLL = `(() => {
  const fr = (window.__fr = { hits: {}, both: 0 });
  const tick = () => {
    for (const n of window.__moe?.labelsOnBoards?.() ?? []) fr.hits[n] = (fr.hits[n] || 0) + 1;
    const ld = document.getElementById('loader');
    const top = document.querySelector('.st-root .st-top');
    if (ld && top && Number(getComputedStyle(ld).opacity) > 0.05 && Number(getComputedStyle(top).opacity) > 0.05) fr.both++;
    requestAnimationFrame(tick);
  };
  requestAnimationFrame(tick);
})()`;

async function tapEl(page: Page, sel: string): Promise<boolean> {
  const r = await ev<{ x: number; y: number } | null>(page, `(() => { const b = document.querySelector(${JSON.stringify(sel)}); if (!b) return null; const r = b.getBoundingClientRect(); if (r.width === 0) return null; return { x: r.left + r.width / 2, y: r.top + r.height / 2 }; })()`);
  if (r === null) return false;
  if (DESK) await page.mouse.click(r.x, r.y);
  else await page.touchscreen.tap(r.x, r.y);
  return true;
}

/** Watches the screen while waiting: one shot per second, text changes logged. */
async function watch(page: Page, ms: number, until: (() => Promise<boolean>) | null, label: string): Promise<boolean> {
  const end = Date.now() + ms;
  let lastShot = 0;
  let lastText = '';
  while (Date.now() < end) {
    const txt = await ev<string>(page, SCREEN_TEXT).catch(() => '');
    if (txt !== lastText) {
      note(`[${label}] ${txt.slice(0, 400)}`);
      lastText = txt;
    }
    if (Date.now() - lastShot >= 1000) {
      lastShot = Date.now();
      await snap(page, label);
    }
    if (until !== null && (await until())) return true;
    await page.waitForTimeout(120);
  }
  return false;
}

const phase = (page: Page): Promise<string> => ev<string>(page, 'window.__moe?.phase?.() ?? "none"').catch(() => 'none');

async function oneThrow(page: Page, n: number): Promise<void> {
  // Aim: a first-timer reads for about a second, then taps the screen for the angle and again for the power.
  await watch(page, 15000, async () => (await phase(page)) === 'angle', `t${n}-wait-aim`);
  const aimAt = now();
  await watch(page, 1400, null, `t${n}-angle`);
  await (DESK ? page.mouse.click(W / 2, H * 0.55) : page.touchscreen.tap(W / 2, H * 0.55));
  note(`tap angle (${(now() - aimAt).toFixed(1)}s after aim)`);
  await watch(page, 900, null, `t${n}-power`);
  await (DESK ? page.mouse.click(W / 2, H * 0.55) : page.touchscreen.tap(W / 2, H * 0.55));
  note('tap power');
  await watch(page, 5000, async () => (await phase(page)) === 'flight', `t${n}-launch`);
  note('flight');
  // Flight: tap BOOST when the game asks (tutorial step, TAP hint, SAVE!), like a player who follows the prompts.
  const fEnd = Date.now() + 70000;
  let lastShot = 0;
  let lastText = '';
  let askedAt = 0;
  while (Date.now() < fEnd) {
    const ph = await phase(page);
    if (ph !== 'flight') break;
    const txt = await ev<string>(page, SCREEN_TEXT).catch(() => '');
    if (txt !== lastText) {
      note(`[t${n}-flight] ${txt.slice(0, 400)}`);
      lastText = txt;
    }
    const tut = await ev<{ step: string | null } | null>(page, 'window.__tutorial?.state?.() ?? null').catch(() => null);
    const asks = tut?.step === 'boost' || /TAP|BOOST!|SAVE/.test(txt);
    if (asks && askedAt === 0) askedAt = Date.now();
    if (askedAt > 0 && Date.now() - askedAt > 450) {
      askedAt = 0;
      const ok = await tapEl(page, '#hud .push-meter');
      if (!ok) await (DESK ? page.mouse.click(W / 2, H * 0.5) : page.touchscreen.tap(W / 2, H * 0.5));
      note('tap BOOST');
    }
    if (Date.now() - lastShot >= 1000) {
      lastShot = Date.now();
      await snap(page, `t${n}-flight`);
    }
    await page.waitForTimeout(100);
  }
  note(`phase ${await phase(page)}`);
  const cardAt = now();
  await watch(page, 15000, async () => (await ev<boolean>(page, "!!document.querySelector('.ue .uc-main')")), `t${n}-to-card`);
  note(`end card after ${(now() - cardAt).toFixed(1)}s`);
  await watch(page, 3000, null, `t${n}-card`);
}

async function sheet(browser: Browser, list: Shot[], out: string, title: string): Promise<void> {
  const ctx = await browser.newContext({ viewport: { width: 1600, height: 900 } });
  const sp = await ctx.newPage();
  const cells = list
    .map((s) => `<div style="display:inline-block;margin:2px;vertical-align:top;width:156px"><img src="data:image/png;base64,${readFileSync(s.file).toString('base64')}" style="display:block;width:156px"><div style="color:#fff;font:10px monospace">${s.t.toFixed(1)}s ${s.label}</div></div>`)
    .join('');
  await sp.setContent(`<body style="margin:0;background:#222"><div style="color:#ff0;font:14px monospace;padding:4px">${title}</div>${cells}</body>`);
  await sp.screenshot({ path: out, fullPage: true });
  await ctx.close();
}

async function main(): Promise<void> {
  mkdirSync(OUT, { recursive: true });
  const browser = await chromium.launch({ channel: 'chromium', headless: true, args: ['--enable-gpu', '--ignore-gpu-blocklist', '--use-angle=metal'] });
  const ctx = await browser.newContext(DESK ? { viewport: { width: W, height: H }, deviceScaleFactor: 1 } : { viewport: { width: W, height: H }, deviceScaleFactor: 2, hasTouch: true, isMobile: true });
  const page = await ctx.newPage();
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(String(e)));
  page.on('console', (m) => m.type() === 'error' && !m.text().includes('404') && errors.push(m.text()));
  // 1. Feed splash.
  t0 = Date.now();
  await page.goto(`${BASE}/splash.html${Q}`);
  note('splash loaded');
  await watch(page, 2500, null, 'splash');
  const tapped = await ev<boolean>(page, `(() => { const b = [...document.querySelectorAll('button, a, [role=button]')].find((x) => /THROW|PLAY/i.test(x.innerText)); if (!b) return false; b.setAttribute('data-fr', '1'); return true; })()`);
  if (tapped) await tapEl(page, '[data-fr="1"]');
  note(`splash THROW tapped: ${tapped}`);
  // 2. The expanded game, fresh storage.
  await page.goto(`${BASE}/game.html${Q}`);
  note('game.html opened');
  await page.evaluate(POLL);
  await watch(page, 20000, async () => ev<boolean>(page, "!!document.querySelector('.st-throw')"), 'loading');
  note('start screen');
  await watch(page, 3000, null, 'start');
  await tapEl(page, '.st-throw');
  note('tap start THROW');
  await oneThrow(page, 1);
  for (const n of [2, 3]) {
    await tapEl(page, '.ue .uc-main');
    note(`tap Throw again (throw ${n})`);
    await oneThrow(page, n);
  }
  const done = await tapEl(page, '.ue-done');
  note(`tap Done for today: ${done}`);
  await watch(page, 5000, null, 'result');
  // Each frame of the walk: hint labels on boards, and frames with the loader and the start screen both showing.
  const polled = await ev<{ hits: Record<string, number>; both: number }>(page, 'window.__fr');
  note(`labels on boards (frames): ${Object.keys(polled.hits).length ? JSON.stringify(polled.hits) : 'none'}`);
  note(`loader and start screen both visible: ${polled.both} frames`);
  note(`errors: ${errors.length ? errors.join(' / ') : 'none'}`);
  writeFileSync(`${OUT}/log.txt`, log.join('\n'));
  await sheet(browser, shots, `${OUT}/../${TAG}-sheet.png`, `${TAG} ${DAY || 'today'}`);
  await browser.close();
}

void main();
