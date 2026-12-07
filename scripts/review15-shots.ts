/* global window, document -- these callbacks run inside the browser page. */
/**
 * REVIEW-15: a first-time judge plays one day. Logged out, fresh storage, the post's clock at noon of the day (the
 * server tests' fake Redis and Reddit, as first1-shots.ts). Four other players are seeded on the board first.
 * Splash -> start -> five throws with real taps (aim taps at random delays; BOOST styles: follow prompts, lazy, tappy,
 * when slow, mash) -> result card -> board -> watch one row.
 * Needs: npx vite --config vite.local.config.ts --port 5186 --strictPort
 * Run: R15_DAY=2026-12-09 npx tsx scripts/review15-shots.ts [--desktop] [--throws=3] [--video]
 */
import { mkdirSync, writeFileSync } from 'node:fs';
import { chromium, type Page } from 'playwright';
import { createApp } from '../src/server/app';
import { makeHarness, playAs, logOut } from '../src/server/test/harness';
import { generateField } from '../src/shared/sim/field';
import { twistForDay, themeName } from '../src/shared/sim/twist';
import { simulate } from '../src/shared/sim/sim';

const BASE = 'http://localhost:5186';
const DAY = process.env.R15_DAY ?? '2026-12-09';
const DESK = process.argv.includes('--desktop');
const VIDEO = process.argv.includes('--video');
const NT = Number(process.argv.find((a) => a.startsWith('--throws='))?.slice(9) ?? 5);
const [W, H] = DESK ? [1280, 800] : [390, 664];
const OUT = `/private/tmp/claude-501/s/449201485197/scratchpad/review15/${DAY}${DESK ? "-desk" : ""}${process.env.R15_TAG ?? ""}`;
const STYLES = ['prompts', 'lazy', 'tappy', 'slow', 'mash'] as const;
let seed = [...DAY].reduce((a, c) => a * 31 + c.charCodeAt(0), 7) >>> 0;
const rnd = (): number => ((seed = (seed * 1664525 + 1013904223) >>> 0) / 2 ** 32);

let n = 0;
const log: string[] = [];
const say = (s: string): void => {
  console.log(s);
  log.push(s);
};
const ev = <T>(page: Page, f: string): Promise<T> => page.evaluate(f) as Promise<T>;
const phase = (page: Page): Promise<string> => ev<string>(page, 'window.__moe?.phase?.() ?? "none"').catch(() => 'none');
async function snap(page: Page, label: string): Promise<void> {
  n++;
  await page.screenshot({ path: `${OUT}/${String(n).padStart(3, '0')}-${label.replace(/[^a-z0-9]+/gi, '_')}.png`, scale: 'css' });
}
async function tapAt(page: Page, x: number, y: number): Promise<void> {
  if (DESK) await page.mouse.click(x, y);
  else await page.touchscreen.tap(x, y);
}
async function tapEl(page: Page, sel: string): Promise<boolean> {
  const r = await ev<{ x: number; y: number } | null>(page, `(() => { const b = [...document.querySelectorAll(${JSON.stringify(sel)})].find((e) => e.getBoundingClientRect().width > 0); if (!b) return null; const r = b.getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2 }; })()`);
  if (r === null) return false;
  await tapAt(page, r.x, r.y);
  return true;
}
async function tapText(page: Page, re: string): Promise<string | null> {
  const r = await ev<{ x: number; y: number; t: string } | null>(page, `(() => { const re = new RegExp(${JSON.stringify(re)}, 'i'); const b = [...document.querySelectorAll('button, [role=button], .st-row, li, a')].filter((e) => e.getBoundingClientRect().width > 0 && re.test((e.textContent || '') + ' ' + (e.getAttribute('aria-label') || ''))).pop(); if (!b) return null; const r = b.getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2, t: (b.textContent || b.getAttribute('aria-label') || '').trim().slice(0, 60) }; })()`);
  if (r === null) return null;
  await tapAt(page, r.x, r.y);
  return r.t;
}
const buttons = (page: Page): Promise<string> =>
  ev<string>(page, `[...document.querySelectorAll('button')].filter((b) => b.getBoundingClientRect().width > 0).map((b) => '[' + b.className + '] ' + ((b.textContent || '').trim() || b.getAttribute('aria-label') || '')).join(' | ')`);
const bodyText = (page: Page): Promise<string> => ev<string>(page, `document.body.innerText.replace(/\\s+/g, ' ').slice(0, 600)`);

async function boostTap(page: Page): Promise<void> {
  if (DESK) {
    await page.keyboard.press('Space');
    return;
  }
  if (!(await tapEl(page, '#hud .push-meter'))) await tapAt(page, W / 2, H * 0.5);
}

async function oneThrow(page: Page, t: number): Promise<void> {
  const style = STYLES[t % 5]!;
  await page.waitForFunction("window.__moe?.phase() === 'angle'", undefined, { timeout: 60000 });
  await page.waitForTimeout(600);
  await snap(page, `t${t + 1}-aim`);
  await page.waitForTimeout(300 + rnd() * 1500);
  if (DESK) await page.keyboard.press('Space');
  else await tapAt(page, W / 2, H * 0.55);
  await page.waitForTimeout(300 + rnd() * 1500);
  await snap(page, `t${t + 1}-power`);
  if (DESK) await page.keyboard.press('Space');
  else await tapAt(page, W / 2, H * 0.55);
  await page.waitForFunction("window.__moe?.phase() === 'flight'", undefined, { timeout: 10000 });
  const t0 = Date.now();
  let lastShot = 0;
  let lastTap = 0;
  let taps = 0;
  let askedAt = 0;
  let slowSince = 0;
  let groundAt = 0;
  while (Date.now() - t0 < 120000) {
    if ((await phase(page)) !== 'flight') break;
    const now = Date.now() - t0;
    const m = await ev<{ vx: number; grounded: boolean } | null>(page, 'window.__moe.motion()');
    const ch = await ev<number>(page, 'window.__moe.charges()');
    if (m && m.grounded && Math.abs(m.vx) < 8 && slowSince === 0) slowSince = now;
    if (m && m.grounded && groundAt === 0) groundAt = now;
    const txt = await ev<string>(page, "(window.__moe?.texts?.() ?? []).map((x) => x.t).join(' ')").catch(() => '');
    let tap = false;
    if (style === 'prompts' || style === 'mash') {
      const tut = await ev<string>(page, 'window.__tutorial?.state?.()?.step ?? ""').catch(() => '');
      const asks = tut === 'boost' || /TAP|BOOST!|SAVE|hop/i.test(txt);
      if (asks && askedAt === 0) askedAt = now;
      if (askedAt > 0 && now - askedAt > 500) {
        askedAt = 0;
        tap = true;
      }
      if (style === 'mash' && now > 2500 && now < 5500 && now - lastTap > 100) tap = true;
    } else if (style === 'tappy') {
      if (ch > 0 && now > 800 && now - lastTap > 800 + rnd() * 600) tap = true;
    } else if (style === 'slow') {
      const sp = m ? Math.abs(m.vx) : 99;
      if (ch > 0 && now > 600 && sp < 14 && now - lastTap > 700) tap = true;
    }
    if (tap) {
      lastTap = now;
      taps++;
      await boostTap(page);
    }
    if (now - lastShot >= 800) {
      lastShot = now;
      await snap(page, `t${t + 1}-f${Math.round(now / 100) / 10}s`);
    }
    await page.waitForTimeout(60);
  }
  const flightMs = Date.now() - t0;
  const facts = await ev<{ d: number[]; inputs: number; ev: [string, number, number][]; tick: number } | null>(
    page,
    "(() => { const s = window.__moe.simInputs(); const st = window.__moe.simState(); if (!s) return null; return { d: window.__moe.distances(), inputs: window.__moe.inputs().length, tick: st.state.tick, ev: s.events.map((e) => [e.type, e.tick, Math.round(e.x)]) }; })()"
  );
  await page.waitForTimeout(700);
  await snap(page, `t${t + 1}-landed`);
  await page.waitForFunction("!!document.querySelector('.ue .uc-main')", undefined, { timeout: 30000 }).catch(() => say('no end card'));
  const cardMs = Date.now() - t0;
  await page.waitForTimeout(1800);
  await snap(page, `t${t + 1}-endcard`);
  if (facts) {
    const hist = new Map<string, number>();
    for (const [k] of facts.ev) hist.set(k, (hist.get(k) ?? 0) + 1);
    const quiet = new Set(['bounce', 'tap', 'flap', 'land', 'star', 'stars', 'gem', 'zone', 'band', 'pass', 'flag', 'post', 'rest', 'skid', 'combo', 'comboEnd', 'touch', 'slide', 'record', 'best', 'near']);
    const kicks = facts.ev.filter((e) => !quiet.has(e[0]));
    const last = kicks[kicks.length - 1];
    say(`T${t + 1} style=${style} dist=${facts.d[facts.d.length - 1]} taps=${taps} inputs=${facts.inputs} simSec=${(facts.tick / 120).toFixed(1)} wallFlight=${(flightMs / 1000).toFixed(1)}s toCard=${(cardMs / 1000).toFixed(1)}s firstGround=${(groundAt / 1000).toFixed(1)}s slow<8@${(slowSince / 1000).toFixed(1)}s lastKick=${last ? `${last[0]}@${last[2]}m ${((facts.tick - last[1]) / 120).toFixed(1)}s before rest` : 'none'}`);
    say(`   events: ${[...hist].map(([k, v]) => `${k}:${v}`).join(' ')}`);
  }
  say(`   card: ${(await bodyText(page)).slice(0, 300)}`);
  say(`   buttons: ${await buttons(page)}`);
}

async function main(): Promise<void> {
  mkdirSync(OUT, { recursive: true });
  const h = makeHarness(`${DAY}T12:00:00Z`);
  h.ctx.subredditName = 'ThrowTheKnight';
  await h.request('POST', '/internal/scheduler/daily-post', {});
  const postId = 't3_post1';
  const field = generateField(DAY);
  const others: [string, number, number][] = [['t2_a', 820, 380], ['t2_b', 940, 330], ['t2_c', 700, 450], ['t2_d', 1000, 400]];
  const names = ['crumpet_queen', 'sir_lagalot', 'moatdiver', 'pixel_pete'];
  for (let i = 0; i < others.length; i++) {
    const [id, power, angle] = others[i]!;
    playAs(h, id, names[i]!, DAY, postId);
    const rec = { day: DAY, flier: 'knight' as const, power, angle, inputs: [] };
    const r = simulate(rec, field);
    const res = await h.request('POST', '/api/throw', { record: rec });
    say(`seed ${names[i]} ${r.distance} -> ${res.status}`);
  }
  logOut(h);
  h.ctx.postId = postId;
  h.ctx.postData = { kind: 'daily', day: DAY };
  const app = createApp(h.deps);
  const tw = twistForDay(DAY);
  say(`day ${DAY} theme ${tw?.id} ${tw ? themeName(tw.id) : ''}`);

  const browser = await chromium.launch({ channel: 'chromium', args: ['--enable-gpu', '--ignore-gpu-blocklist', '--use-angle=metal'] });
  const vid = VIDEO ? { recordVideo: { dir: `${OUT}/video`, size: { width: W, height: H } } } : {};
  const ctx = await browser.newContext(DESK ? { viewport: { width: W, height: H }, deviceScaleFactor: 1, ...vid } : { viewport: { width: W, height: H }, deviceScaleFactor: 3, isMobile: true, hasTouch: true, ...vid });
  const devvitCtx = { postId, postData: { kind: 'daily', day: DAY }, subredditName: 'ThrowTheKnight' };
  await ctx.addInitScript((c) => {
    (globalThis as { devvit?: unknown }).devvit = { context: c };
    const Real = window.WebSocket;
    window.WebSocket = function (url: string | URL, protocols?: string | string[]) {
      if (String(protocols ?? '').includes('vite')) {
        const fake = new EventTarget() as EventTarget & { readyState: number; send(): void; close(): void };
        fake.readyState = 1;
        fake.send = () => undefined;
        fake.close = () => undefined;
        setTimeout(() => fake.dispatchEvent(new Event('open')), 0);
        return fake;
      }
      return new Real(url, protocols);
    } as unknown as typeof WebSocket;
  }, devvitCtx);
  await ctx.route((url) => url.pathname.startsWith('/api/') && !/\.[a-z]+$/.test(url.pathname), async (route) => {
    const req = route.request();
    const u = new URL(req.url());
    const init: RequestInit = { method: req.method() };
    const body = req.postData();
    if (body !== null && req.method() !== 'GET') {
      init.body = body;
      init.headers = { 'content-type': 'application/json' };
    }
    const res = await app.request(u.pathname + u.search, init);
    if (res.status >= 400) say(`api ${req.method()} ${u.pathname} -> ${res.status}`);
    await route.fulfill({ status: res.status, body: await res.text(), headers: { 'content-type': res.headers.get('content-type') ?? 'application/json' } });
  });
  const page = await ctx.newPage();
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(String(e)));
  page.on('console', (m) => m.type() === 'error' && !m.text().includes('404') && errors.push(m.text()));

  await page.goto(`${BASE}/splash.html`);
  await page.waitForTimeout(3000);
  await snap(page, 'splash');
  say(`splash: ${await bodyText(page)}`);
  await page.goto(`${BASE}/game.html?from=splash`);
  await page.waitForFunction("!!document.querySelector('.st-throw') || window.__moe?.phase() === 'angle'", undefined, { timeout: 120000 });
  await page.waitForTimeout(2500);
  await snap(page, 'start');
  say(`start: ${await bodyText(page)}`);
  if ((await phase(page)) !== 'angle') {
    if (DESK) await page.keyboard.press('Enter');
    else await tapEl(page, '.st-throw');
  }
  for (let t = 0; t < NT; t++) {
    if (t > 0) {
      if (DESK) await page.keyboard.press('Space');
      else if (!(await tapEl(page, '.ue .uc-main'))) say('no main button');
    }
    await oneThrow(page, t);
  }
  if (!DESK) {
    await tapEl(page, '.ue .uc-main');
    await page.waitForTimeout(3000);
    await snap(page, 'result');
    say(`result: ${await bodyText(page)}`);
    say(`result buttons: ${await buttons(page)}`);
    // Close the card if needed and open the board.
    await page.evaluate(() => window.scrollTo(0, 0));
    await snap(page, 'result2');
    let b = await tapText(page, 'board|leaderboard|ranks|see all|top ');
    if (b === null) {
      await tapText(page, 'close|keep|back|practi');
      await page.waitForTimeout(1500);
      await snap(page, 'after-result');
      say(`after result buttons: ${await buttons(page)}`);
      b = (await tapEl(page, '.st-chip')) ? 'st-chip' : await tapText(page, 'board');
    }
    say(`board via: ${b}`);
    await page.waitForTimeout(2000);
    await snap(page, 'board');
    say(`board: ${await bodyText(page)}`);
    say(`board buttons: ${await buttons(page)}`);
    const w = await tapText(page, 'watch|replay|▶|crumpet|lagalot|moatdiver|pixel_pete');
    say(`watch via: ${w}`);
    await page.waitForTimeout(800);
    for (let i = 0; i < 40 && (await phase(page)) !== 'angle'; i++) {
      await snap(page, `replay-${i}`);
      await page.waitForTimeout(700);
      if (i === 30) say(`replay late text: ${await bodyText(page)}`);
    }
    await snap(page, 'replay-end');
    say(`replay end: ${(await bodyText(page)).slice(0, 300)} | ${await buttons(page)}`);
  }
  say(`errors: ${errors.slice(0, 8).join(' || ') || 'none'}`);
  writeFileSync(`${OUT}/log.txt`, log.join('\n'));
  await ctx.close();
  await browser.close();
}

main().catch((e: unknown) => {
  console.error(e);
  writeFileSync(`${OUT}/log.txt`, log.join('\n'));
  process.exit(1);
});
