/* global window, document, location, getComputedStyle, matchMedia -- these callbacks run inside the browser page. */
/**
 * Smoke test of the PRODUCTION build (dist/client: the trimmed Phaser of phaserLite.cjs, no __moe hook) on one day.
 * The API answers from the server's own app on the server tests' fake Redis and Reddit (src/server/test/harness, as
 * judgeday-shots.ts), with the post's clock at noon of the day; the build is served by a small static server here.
 * Drives the game only as a player would: real taps and clicks on the DOM and the canvas.
 *
 * Build first: npx vite build
 * Run: SMOKE_DAY=2026-12-09 npx tsx scripts/smoke1.ts --flows=a,b,c [--desktop] [--port=5181]
 *   Flows: a splash, b tutorial throw, c four more throws to the result card, d Done for today on throw 2 (fresh
 *   guest profile), e board, f watch a row, g Throw again reaches the aim, h sound toggle, i reduced motion.
 *   Prints one JSON line per flow: { flow, day, view, pass, fails[], notes[] }. Captures go to SMOKE_OUT.
 */
import { createReadStream, existsSync, mkdirSync, statSync, writeFileSync } from 'node:fs';
import { createServer, type Server } from 'node:http';
import path from 'node:path';
import { chromium, type Browser, type BrowserContext, type Page } from 'playwright';
import { PNG } from 'pngjs';
import { createApp } from '../src/server/app';
import { makeHarness } from '../src/server/test/harness';

const arg = (k: string): string | undefined => process.argv.find((a) => a.startsWith(`--${k}=`))?.slice(k.length + 3);
const DAY = process.env.SMOKE_DAY ?? '2026-12-09';
const DESK = process.argv.includes('--desktop');
const [W, H] = DESK ? [1280, 800] : [390, 664];
const VIEW = `${W}x${H}`;
const PORT = Number(arg('port') ?? 5181);
const FLOWS = (arg('flows') ?? 'a,b,c').split(',');
const OUT = `${process.env.SMOKE_OUT ?? '/private/tmp/claude-501/s/449201485197/scratchpad/smoke1'}/${DAY}-${VIEW}`;
const DIST = path.resolve('dist/client');
const BASE = `http://localhost:${PORT}`;

type Result = { flow: string; day: string; view: string; pass: boolean; fails: string[]; notes: string[] };

const MIME: Record<string, string> = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.png': 'image/png', '.json': 'application/json', '.ttf': 'font/ttf', '.map': 'application/json', '.svg': 'image/svg+xml', '.webp': 'image/webp' };

function serve(): Promise<Server> {
  const s = createServer((req, res) => {
    const p = decodeURIComponent(new URL(req.url ?? '/', 'http://x').pathname);
    const f = path.join(DIST, p === '/' ? 'game.html' : p);
    if (!f.startsWith(DIST) || !existsSync(f) || !statSync(f).isFile()) {
      res.statusCode = 404;
      res.end('not found');
      return;
    }
    res.setHeader('content-type', MIME[path.extname(f)] ?? 'application/octet-stream');
    createReadStream(f).pipe(res);
  });
  return new Promise((ok) => s.listen(PORT, () => ok(s)));
}

/** A fresh server world for the day: the daily post exists, the clock is noon of the day. */
async function world(loggedIn: boolean): Promise<{ app: ReturnType<typeof createApp>; dctx: Record<string, unknown> }> {
  const h = makeHarness(`${DAY}T12:00:00Z`);
  h.ctx.subredditName = 'ThrowTheKnight';
  await h.request('POST', '/internal/scheduler/daily-post', {});
  h.ctx.postId = 't3_post1';
  h.ctx.postData = { kind: 'daily', day: DAY };
  const dctx: Record<string, unknown> = { postId: 't3_post1', postData: { kind: 'daily', day: DAY }, subredditName: 'ThrowTheKnight' };
  if (loggedIn) {
    h.ctx.userId = 't2_smoke';
    h.ctx.username = 'smoke_test';
    dctx.userId = 't2_smoke';
    dctx.username = 'smoke_test';
  }
  return { app: createApp(h.deps), dctx };
}

type Run = { ctx: BrowserContext; page: Page; errors: string[]; r: Result; api: string[]; shot: (what: string) => Promise<Buffer> };

let shotN = 0;
async function open(browser: Browser, flow: string, opts: { loggedIn?: boolean; reduced?: boolean } = {}): Promise<Run> {
  const { app, dctx } = await world(opts.loggedIn ?? true);
  const ctx = await browser.newContext({
    viewport: { width: W, height: H },
    ...(DESK ? { deviceScaleFactor: 1 } : { deviceScaleFactor: 2, isMobile: true, hasTouch: true }),
    ...(opts.reduced ? { reducedMotion: 'reduce' as const } : {}),
  });
  await ctx.addInitScript((c) => {
    (globalThis as { devvit?: unknown }).devvit = { context: c, entrypoints: { default: `${location.origin}/splash.html`, game: `${location.origin}/game.html` } };
    const w = window as unknown as { __smoke: { long: { t: number; d: number }[]; aimAt: number; msgs: string[] } };
    w.__smoke = { long: [], aimAt: -1, msgs: [] };
    try {
      new PerformanceObserver((l) => {
        for (const e of l.getEntries()) w.__smoke.long.push({ t: e.startTime, d: e.duration });
      }).observe({ type: 'longtask', buffered: true });
    } catch {
      /* no longtask support */
    }
    window.addEventListener('message', (e) => w.__smoke.msgs.push(JSON.stringify(e.data).slice(0, 600)));
  }, dctx);
  const api: string[] = [];
  const apiErrors: string[] = [];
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
    api.push(`${req.method()} ${u.pathname}`);
    if (res.status >= 400) {
      const txt = await res.clone().text();
      apiErrors.push(`${req.method()} ${u.pathname} -> ${res.status} ${txt.slice(0, 160)}`);
    }
    await route.fulfill({ status: res.status, body: await res.text(), headers: { 'content-type': res.headers.get('content-type') ?? 'application/json' } });
  });
  const page = await ctx.newPage();
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(`pageerror: ${e.message} @ ${page.url().replace(BASE, '')} ${(e.stack ?? '').split('\n').slice(1, 4).join(' <- ').replace(/\s+/g, ' ')}`));
  page.on('console', (m) => {
    if (m.type() === 'error') errors.push(`console: ${m.text()}`);
  });
  const r: Result = { flow, day: DAY, view: VIEW, pass: true, fails: [], notes: [] };
  mkdirSync(OUT, { recursive: true });
  const shot = async (what: string): Promise<Buffer> => {
    shotN++;
    const file = `${OUT}/${flow}-${String(shotN).padStart(3, '0')}-${what}.png`;
    const buf = await page.screenshot({ path: file });
    const blank = blankness(buf);
    if (blank > 0.985) fail(r, `blank frame at ${what} (${(blank * 100).toFixed(1)}% one colour) ${file}`);
    return buf;
  };
  return { ctx, page, errors: Object.assign(errors, { api: apiErrors }), r, api, shot };
}

/** The share of sampled pixels that equal the most common colour (1 = one flat colour). */
function blankness(buf: Buffer): number {
  const png = PNG.sync.read(buf);
  const counts = new Map<number, number>();
  let n = 0;
  for (let y = 0; y < png.height; y += 7)
    for (let x = 0; x < png.width; x += 7) {
      const i = (y * png.width + x) * 4;
      const k = ((png.data[i] ?? 0) >> 3) * 1024 + ((png.data[i + 1] ?? 0) >> 3) * 32 + ((png.data[i + 2] ?? 0) >> 3);
      counts.set(k, (counts.get(k) ?? 0) + 1);
      n++;
    }
  return Math.max(...counts.values()) / n;
}

function fail(r: Result, why: string): void {
  r.pass = false;
  r.fails.push(why);
}

async function tapAt(page: Page, x: number, y: number): Promise<void> {
  if (DESK) await page.mouse.click(x, y);
  else await page.touchscreen.tap(x, y);
}

async function tapEl(page: Page, sel: string): Promise<boolean> {
  const b = await visibleBox(page, sel);
  if (b === null) return false;
  await tapAt(page, b.x + b.w / 2, b.y + b.h / 2);
  return true;
}

/** The text of the first match plus every aria-label inside it (the numerals are drawn on canvases). */
async function allText(page: Page, sel: string): Promise<string> {
  return page.evaluate((q) => {
    const e = document.querySelector(q);
    if (e === null) return '';
    const labels = [e, ...e.querySelectorAll('[aria-label]')].map((x) => x.getAttribute('aria-label') ?? '').filter((x) => x !== '');
    return `${e.textContent ?? ''} ${labels.join(' ')}`.replace(/\s+/g, ' ');
  }, sel);
}

async function visibleBox(page: Page, sel: string): Promise<{ x: number; y: number; w: number; h: number } | null> {
  return page.evaluate((s) => {
    const els = [...document.querySelectorAll(s)];
    for (const e of els) {
      const r = e.getBoundingClientRect();
      const cs = getComputedStyle(e);
      if (r.width > 0 && r.height > 0 && cs.visibility !== 'hidden' && cs.display !== 'none') return { x: r.left, y: r.top, w: r.width, h: r.height };
    }
    return null;
  }, sel);
}

async function waitVisible(page: Page, sel: string, ms: number): Promise<boolean> {
  const end = Date.now() + ms;
  while (Date.now() < end) {
    if ((await visibleBox(page, sel)) !== null) return true;
    await page.waitForTimeout(200);
  }
  return false;
}

/** HUD and card elements with any part outside the viewport (1 px slack). */
async function outside(page: Page): Promise<string[]> {
  return page.evaluate(
    ([vw = 0, vh = 0]) => {
      const out: string[] = [];
      const sel = '#hud *, .ue *, .uc-actions *, .rp-badge, .rp-bar, .rp-bar *, .st-root button, [aria-label^="Sound"]';
      for (const e of document.querySelectorAll(sel)) {
        const r = e.getBoundingClientRect();
        const cs = getComputedStyle(e);
        if (r.width < 2 || r.height < 2 || cs.visibility === 'hidden' || cs.display === 'none' || Number(cs.opacity) < 0.05) continue;
        // Skip things inside a hidden or faded parent, and scrollers' children.
        let p: Element | null = e.parentElement;
        let hidden = false;
        while (p !== null) {
          const ps = getComputedStyle(p);
          if (ps.display === 'none' || ps.visibility === 'hidden' || Number(ps.opacity) < 0.05 || ps.overflowY === 'auto' || ps.overflowY === 'scroll' || ps.overflow === 'hidden') {
            hidden = true;
            break;
          }
          p = p.parentElement;
        }
        if (hidden) continue;
        if (r.left < -1 || r.top < -1 || r.right > vw + 1 || r.bottom > vh + 1)
          out.push(`${e.tagName.toLowerCase()}.${String(e.className).replace(/\s+/g, '.')}[${Math.round(r.left)},${Math.round(r.top)},${Math.round(r.right)},${Math.round(r.bottom)}] "${(e.textContent ?? '').trim().slice(0, 20)}"`);
      }
      return out;
    },
    [W, H],
  );
}

async function checkHud(run: Run, where: string): Promise<void> {
  const o = await outside(run.page);
  if (o.length > 0) fail(run.r, `HUD outside viewport at ${where}: ${o.slice(0, 4).join(' | ')}`);
}

async function longAfterAim(page: Page): Promise<{ t: number; d: number }[]> {
  return page.evaluate(() => {
    const s = (window as unknown as { __smoke: { long: { t: number; d: number }[]; aimAt: number } }).__smoke;
    return s.aimAt < 0 ? [] : s.long.filter((l) => l.t >= s.aimAt).map((l) => ({ t: l.t - s.aimAt, d: l.d }));
  });
}

function apiErrors(run: Run): string[] {
  return (run.errors as string[] & { api?: string[] }).api ?? [];
}

/** Reads the session's errors into the result (missing Phaser features named apart). */
function closeErrors(run: Run): void {
  for (const a of apiErrors(run)) run.r.notes.push(`api error: ${a}`);
  for (const e of run.errors) {
    if (/is not a function|is not a constructor|undefined \(reading|Cannot read prop/.test(e)) fail(run.r, `possible missing Phaser feature: ${e}`);
    else fail(run.r, e);
  }
  run.errors.length = 0;
}

const AT_AIM = "!document.querySelector('.ue') && !document.querySelector('.uc-best') && !document.querySelector('.st-root:not(.st-out)') && !!document.querySelector('#hud .push-meter')";

/**
 * One throw from the aim: two taps (angle, power), then BOOST taps about each 0.9 s until the end card. Returns the
 * end card's distance text, or null when stuck (no end card within 90 s).
 */
async function oneThrow(run: Run, label: string, opts: { snapEvery?: number } = {}): Promise<string | null> {
  const { page } = run;
  await page.waitForFunction(AT_AIM, undefined, { timeout: 30000 }).catch(() => fail(run.r, `${label}: aim not reached in 30 s`));
  await page.waitForTimeout(1300);
  await run.shot(`${label}-aim`);
  await checkHud(run, `${label} aim`);
  await page.evaluate(() => {
    (window as unknown as { __smoke: { aimAt: number } }).__smoke.aimAt = performance.now();
  });
  await tapAt(page, W / 2, H * 0.5);
  await page.waitForTimeout(900);
  await tapAt(page, W / 2, H * 0.5);
  const t0 = Date.now();
  let lastTap = Date.now();
  let lastSnap = Date.now();
  let snaps = 0;
  while (Date.now() - t0 < 90000) {
    if ((await visibleBox(page, '.ue .uc-main')) !== null) break;
    // Once the end card exists (even before it shows), stop: a tap on the landed scene throws again by design
    // (GameScene onTap 'landed', result.ts END_GUARD 0.25 s), and a late BOOST tap here would play an extra throw.
    if (Date.now() - lastTap > 900 && Date.now() - t0 > 1200 && !(await page.evaluate(() => !!document.querySelector('.ue')))) {
      lastTap = Date.now();
      if (!(await tapEl(page, '#hud .push-meter'))) await tapAt(page, W / 2, H * 0.45);
    }
    if (Date.now() - lastSnap > (opts.snapEvery ?? 4000) && snaps < 6) {
      lastSnap = Date.now();
      snaps++;
      await run.shot(`${label}-flight${snaps}`);
      if (snaps === 1) await checkHud(run, `${label} flight`);
    }
    await page.waitForTimeout(150);
  }
  if ((await visibleBox(page, '.ue .uc-main')) === null) {
    fail(run.r, `${label}: stuck, no end card within 90 s`);
    await run.shot(`${label}-stuck`);
    return null;
  }
  run.r.notes.push(`${label}: end card after ${((Date.now() - t0) / 1000).toFixed(1)} s, throw POSTs so far ${run.api.filter((x) => x === 'POST /api/throw').length}`);
  await page.waitForTimeout(1800);
  await run.shot(`${label}-endcard`);
  await checkHud(run, `${label} end card`);
  const long = await longAfterAim(page);
  const big = long.filter((l) => l.d > 500);
  if (big.length > 0) fail(run.r, `${label}: long task over 500 ms after the aim: ${big.map((l) => `${Math.round(l.d)} ms at +${(l.t / 1000).toFixed(1)} s`).join(', ')}`);
  const worst = long.reduce((m, l) => Math.max(m, l.d), 0);
  run.r.notes.push(`${label}: worst long task after aim ${Math.round(worst)} ms (${long.length} over 50 ms${long.length > 0 ? `: ${long.map((l) => `${Math.round(l.d)} ms at +${(l.t / 1000).toFixed(1)} s`).join(', ')}` : ''})`);
  return page.evaluate(() => (document.querySelector('.ue')?.textContent ?? '').replace(/\s+/g, ' ').slice(0, 60));
}

/** Opens the game from a fresh profile and taps THROW on the start screen. */
async function startGame(run: Run): Promise<void> {
  await run.page.goto(`${BASE}/game.html?from=splash`);
  // A first run may go straight to the aim (the tutorial); else the start screen's THROW.
  const which = await run.page
    .waitForFunction(`(${AT_AIM}) ? 'aim' : (() => { const b = document.querySelector('.st-throw'); return b && b.getBoundingClientRect().width > 0 ? 'start' : false; })()`, undefined, { timeout: 60000 })
    .then((h) => h.jsonValue() as Promise<string>, () => 'none');
  run.r.notes.push(`game opened at: ${which}`);
  if (which === 'none') {
    fail(run.r, 'neither the start screen nor the aim within 60 s');
    return;
  }
  if (which === 'start') {
    await run.page.waitForTimeout(1200);
    await run.shot('start');
    await tapEl(run.page, '.st-throw');
  }
}

async function flowA(browser: Browser): Promise<Result> {
  const run = await open(browser, 'a');
  const { page } = run;
  const t0 = Date.now();
  await page.goto(`${BASE}/splash.html`);
  const play = await waitVisible(page, 'button', 10000);
  run.r.notes.push(`splash first button after ${Date.now() - t0} ms`);
  await page.waitForTimeout(1500);
  await run.shot('splash');
  await checkHud(run, 'splash');
  if (!play) fail(run.r, 'splash: no THROW button');
  const sel = (await visibleBox(page, '#play')) !== null ? '#play' : 'button';
  await page.click(sel);
  await page.waitForTimeout(800);
  const msgs = await page.evaluate(() => (window as unknown as { __smoke: { msgs: string[] } }).__smoke.msgs);
  const asked = msgs.some((m) => /game\.html/.test(m));
  if (!asked) fail(run.r, `splash THROW: no expanded-mode request posted (messages: ${msgs.join(' ; ').slice(0, 200)})`);
  else run.r.notes.push('THROW posted the expanded-mode request for entry "game"');
  await run.shot('splash-tapped');
  // Outside Reddit nothing swaps the web view: open the game entry as Reddit would.
  await page.goto(`${BASE}/game.html?from=splash`);
  const st = await page.waitForFunction(`(${AT_AIM}) || !!document.querySelector('.st-throw')`, undefined, { timeout: 60000 }).then(() => true, () => false);
  if (!st) fail(run.r, 'game entry: neither start screen nor aim shown');
  await page.waitForTimeout(1500);
  await run.shot('game-start');
  await checkHud(run, 'start screen');
  closeErrors(run);
  await run.ctx.close();
  return run.r;
}

/** b: the tutorial throw; c: then four more to the result card. */
async function flowBC(browser: Browser, withC: boolean, reduced = false, flow = withC ? 'bc' : 'b'): Promise<Result> {
  const run = await open(browser, flow, { reduced });
  await startGame(run);
  const d1 = await oneThrow(run, 't1', { snapEvery: 3000 });
  run.r.notes.push(`t1 card: ${d1}`);
  if (reduced && d1 !== null) {
    const still = await run.page.evaluate(() => matchMedia('(prefers-reduced-motion: reduce)').matches && !!document.querySelector('.ue.ue-still'));
    if (!still) fail(run.r, 'reduced motion: the end card is not in its still form (.ue-still)');
    else run.r.notes.push('reduced motion: media query matches, end card still');
  }
  if (withC && d1 !== null) {
    for (let n = 2; n <= 5; n++) {
      if (!(await tapEl(run.page, '.ue .uc-main'))) {
        fail(run.r, `t${n}: no main button on the end card`);
        break;
      }
      const d = await oneThrow(run, `t${n}`, { snapEvery: 6000 });
      run.r.notes.push(`t${n} card: ${d}`);
      if (d === null) break;
    }
    const label = await run.page.evaluate(() => document.querySelector('.ue .uc-main')?.textContent ?? '');
    if (!/result/i.test(label)) fail(run.r, `after 5 throws the main button reads "${label}", not See results`);
    await tapEl(run.page, '.ue .uc-main');
    const rc = await waitVisible(run.page, '.uc-best', 10000);
    await run.page.waitForTimeout(3500);
    await run.shot('result-card');
    await checkHud(run, 'result card');
    if (!rc) fail(run.r, 'result card (.uc-best) not shown after See results');
    else run.r.notes.push(`result: ${(await run.page.evaluate(() => document.querySelector('.uc-best')?.textContent ?? '')).trim()}`);
  }
  closeErrors(run);
  await run.ctx.close();
  return run.r;
}

/** d: Done for today on throw 2, fresh logged-out profile (guest API). */
async function flowD(browser: Browser): Promise<Result> {
  const run = await open(browser, 'd', { loggedIn: false });
  await startGame(run);
  if ((await oneThrow(run, 't1')) !== null) {
    await tapEl(run.page, '.ue .uc-main');
    if ((await oneThrow(run, 't2')) !== null) {
      const done = await tapEl(run.page, '.ue-done');
      if (!done) fail(run.r, 'no "Done for today" on the throw-2 end card');
      const rc = await waitVisible(run.page, '.uc-best', 10000);
      await run.page.waitForTimeout(3500);
      await run.shot('done-result');
      await checkHud(run, 'done result card');
      if (!rc) fail(run.r, 'Done for today did not open the result card');
      else run.r.notes.push(`result: ${(await run.page.evaluate(() => document.querySelector('.uc-best')?.textContent ?? '')).trim()}`);
    }
  }
  closeErrors(run);
  await run.ctx.close();
  return run.r;
}

/** e, f, g, h in one session: one scored throw, Throw again (g), sound (h), reload, board (e), watch (f). */
async function flowEFGH(browser: Browser, which: string[]): Promise<Result[]> {
  const run = await open(browser, 'efgh');
  const res = (flow: string): Result => ({ flow, day: DAY, view: VIEW, pass: true, fails: [], notes: [] });
  const g = res('g');
  const h = res('h');
  const e = res('e');
  const f = res('f');
  await startGame(run);
  const d1 = await oneThrow(run, 't1');
  if (d1 !== null) {
    // g: Throw again reaches the aim.
    await tapEl(run.page, '.ue .uc-main');
    const aim = await run.page.waitForFunction(AT_AIM, undefined, { timeout: 15000 }).then(() => true, () => false);
    await run.page.waitForTimeout(1200);
    await run.shot('g-again-aim');
    if (!aim) fail(g, 'Throw again did not reach the aim in 15 s');
    // h: the sound toggle flips its label and back.
    const lab = (): Promise<string> => run.page.evaluate(() => document.querySelector('[aria-label^="Sound"]')?.getAttribute('aria-label') ?? 'none');
    const before = await lab();
    const throwsBefore = run.api.filter((x) => x === 'POST /api/throw').length;
    const t = await tapEl(run.page, '[aria-label^="Sound"]');
    await run.page.waitForTimeout(1000);
    const mid = await lab();
    await run.shot('h-sound-toggled');
    await tapEl(run.page, '[aria-label^="Sound"]');
    await run.page.waitForTimeout(1000);
    const after = await lab();
    await run.shot('h-sound-back');
    // The toggle is a HUD button: it must not lock the aim or fire. Wait long enough for a fired throw to land.
    await run.page.waitForTimeout(25000);
    await run.shot('h-sound-after-25s');
    const throwsAfter = run.api.filter((x) => x === 'POST /api/throw').length;
    const endShown = (await visibleBox(run.page, '.ue .uc-main')) !== null;
    if (throwsAfter > throwsBefore || endShown) fail(h, `two taps on the sound toggle at the aim started a throw (throw POSTs ${throwsBefore} -> ${throwsAfter}, end card ${endShown})`);
    h.notes.push(`sound label: ${before} -> ${mid} -> ${after}`);
    if (!t || before === mid || before !== after) fail(h, `sound toggle did not flip: ${before} -> ${mid} -> ${after}`);
    // A second scored throw, so the board has a best.
    await oneThrow(run, 't2');
  }
  if (which.includes('e') || which.includes('f')) {
    await run.page.reload();
    const st = await waitVisible(run.page, '[aria-label="Leaderboard"]', 60000);
    await run.page.waitForTimeout(1500);
    if (!st) fail(e, 'Leaderboard button (start screen or HUD chip) not shown after reload');
    await tapEl(run.page, '[aria-label="Leaderboard"]');
    await run.page.waitForTimeout(1200);
    await run.shot('e-board');
    await checkHud(run, 'board');
    const rows = await run.page.locator('.st-watch').count();
    e.notes.push(`board watch buttons: ${rows}`);
    const boardText = (await run.page.evaluate(() => { const r = document.querySelector('.st-watch')?.parentElement; if (!r) return ''; const l = [r, ...r.querySelectorAll('[aria-label]')].map((x) => x.getAttribute('aria-label') ?? ''); return `${r.textContent ?? ''} ${l.join(' ')}`; })).replace(/\s+/g, ' ').slice(0, 160);
    e.notes.push(`first row: ${boardText}`);
    if (rows === 0) fail(e, 'board has no row to watch');
    if (which.includes('f') && rows > 0) {
      const rowDist = boardText.match(/(\d[\d,]*(?:\.\d)?)\s*m/)?.[1] ?? '';
      // f1: badge, bar, 2x, Skip -> the watch card with the board's distance, Back.
      await tapEl(run.page, '.st-watch');
      const badge = await waitVisible(run.page, '.rp-badge', 8000);
      const bar = await waitVisible(run.page, '.rp-bar', 8000);
      await run.page.waitForTimeout(1500);
      await run.shot('f-replay');
      await checkHud(run, 'replay');
      if (!badge) fail(f, 'REPLAY badge not shown');
      if (!bar) fail(f, 'replay bar not shown');
      f.notes.push(`badge: ${(await run.page.evaluate(() => document.querySelector('.rp-badge')?.textContent ?? '')).trim()}`);
      await tapEl(run.page, '.rp-speed');
      await run.page.waitForTimeout(500);
      const sp = (await run.page.evaluate(() => document.querySelector('.rp-speed')?.textContent ?? '')).trim();
      await run.shot('f-2x');
      if (!/2x/.test(sp)) fail(f, `Speed button reads "${sp}" after one tap, not 2x`);
      await run.page.waitForTimeout(1500);
      await tapEl(run.page, '.rp-skip');
      const card = await waitVisible(run.page, '.uc-watch', 15000);
      await run.page.waitForTimeout(2500);
      await run.shot('f-skip-card');
      const cardText = (await allText(run.page, '.uc-watch')).slice(0, 160);
      f.notes.push(`watch card: ${cardText}; board row distance: ${rowDist}`);
      if (!card) fail(f, 'Skip did not reach the watch card in 15 s');
      else if (rowDist !== '' && !cardText.includes(rowDist)) fail(f, `watch card distance does not match the board (${rowDist}): ${cardText}`);
      // Back from the card.
      const back = await tapEl(run.page, '.uc-watch .uc-main');
      await run.page.waitForTimeout(2000);
      await run.shot('f-back');
      const restored = (await visibleBox(run.page, '.st-root')) !== null || (await run.page.evaluate(AT_AIM));
      if (!back || !restored) fail(f, 'Back from the watch card did not restore the day (no start screen or aim)');
      // f2: Back on the bar mid-flight, then Escape mid-flight.
      for (const how of ['bar-back', 'escape']) {
        if ((await visibleBox(run.page, '.st-watch')) === null) {
          await tapEl(run.page, '[aria-label="Leaderboard"]');
          await run.page.waitForTimeout(1200);
        }
        if (!(await tapEl(run.page, '.st-watch'))) {
          fail(f, `${how}: no watch button to start a replay`);
          continue;
        }
        await waitVisible(run.page, '.rp-bar', 8000);
        await run.page.waitForTimeout(1500);
        if (how === 'bar-back') await tapEl(run.page, '.rp-back');
        else await run.page.keyboard.press('Escape');
        await run.page.waitForTimeout(2000);
        await run.shot(`f-${how}`);
        const gone = (await visibleBox(run.page, '.rp-badge')) === null;
        const ok = (await visibleBox(run.page, '.st-root')) !== null || (await run.page.evaluate(AT_AIM));
        if (!gone || !ok) fail(f, `${how}: replay not left or the day not restored (badge gone ${gone}, start/aim ${ok})`);
      }
      // The day stays: THROW from here reaches the aim with the throws left.
      {
        if ((await visibleBox(run.page, '.st-throw')) !== null) await tapEl(run.page, '.st-throw');
        const aim = await run.page.waitForFunction(AT_AIM, undefined, { timeout: 15000 }).then(() => true, () => false);
        await run.page.waitForTimeout(1000);
        await run.shot('f-day-aim');
        if (!aim) fail(f, 'after leaving the replay, THROW did not reach the aim');
      }
    }
  }
  for (const a of apiErrors(run)) e.notes.push(`api error: ${a}`);
  e.notes.push(`throw POSTs in the session: ${run.api.filter((x) => x === 'POST /api/throw').length}`);
  // Session errors count against every flow of the session.
  const errs = [...run.errors];
  for (const x of [e, f, g, h]) for (const er of errs) fail(x, er);
  for (const x of run.r.fails) for (const y of [e, f, g, h]) fail(y, x);
  await run.ctx.close();
  return [e, f, g, h].filter((x) => which.includes(x.flow));
}

async function main(): Promise<void> {
  const server = await serve();
  const browser = await chromium.launch({ channel: 'chromium', args: ['--enable-gpu', '--ignore-gpu-blocklist', '--use-angle=metal'] });
  const out: Result[] = [];
  try {
    if (FLOWS.includes('a')) out.push(await flowA(browser));
    if (FLOWS.includes('c')) out.push(await flowBC(browser, true));
    else if (FLOWS.includes('b')) out.push(await flowBC(browser, false));
    if (FLOWS.includes('d')) out.push(await flowD(browser));
    const efgh = FLOWS.filter((x) => 'efgh'.includes(x));
    if (efgh.length > 0) out.push(...(await flowEFGH(browser, efgh)));
    if (FLOWS.includes('i')) out.push(await flowBC(browser, false, true, 'i'));
  } finally {
    await browser.close();
    server.close();
  }
  for (const r of out) console.log(JSON.stringify(r));
  writeFileSync(`${OUT}/results-${FLOWS.join('')}.json`, JSON.stringify(out, null, 1));
}

main().catch((e: unknown) => {
  console.error(e);
  process.exit(1);
});
