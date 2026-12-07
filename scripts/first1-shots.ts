/* global window, document -- these callbacks run inside the browser page. */
/**
 * A judge's first run on one day: logged out, fresh storage, the post's server clock at noon of the day (the server
 * tests' fake Redis and Reddit, as judgeday-shots.ts). Feed splash -> start screen (Today card) -> tutorial throw with
 * real taps that follow the prompts -> end card -> second throw -> Done for today -> result card.
 * Named shots at each step, one shot per second in flight, and shots at each hero moment (paused there).
 * Needs a dev server: npx vite --config vite.local.config.ts --port 5176
 * Run: JUDGE_DAY=2026-12-09 npx tsx scripts/first1-shots.ts --size=390x664 [--desktop] [--tag=before]   (FR_URL, FR_OUT)
 *   --aim=power,angle sets the tutorial aim (sim units) in place of the taps' own timing.
 */
import { mkdirSync, readFileSync } from 'node:fs';
import { chromium, type Browser, type Page } from 'playwright';
import { createApp } from '../src/server/app';
import { makeHarness } from '../src/server/test/harness';
import { generateField } from '../src/shared/sim/field';
import { twistForDay, themeName } from '../src/shared/sim/twist';

const BASE = process.env.FR_URL ?? 'http://localhost:5176';
const arg = (k: string): string | undefined => process.argv.find((a) => a.startsWith(`--${k}=`))?.slice(k.length + 3);
const DAY = process.env.JUDGE_DAY ?? '2026-12-09';
const [W, H] = (arg('size') ?? '390x664').split('x').map(Number) as [number, number];
const DESK = process.argv.includes('--desktop');
const TAG = `${arg('tag') ?? 'before'}-${DAY}-${W}x${H}`;
const OUT = `${process.env.FR_OUT ?? 'docs/review/first1/shots'}/${TAG}`;
/**
 * FR_PAUSE=creatureRide: pause at that sim event (default the hero thing); FR_THROWS=1 stops after the tutorial throw.
 * FR_NOTAP=1: no BOOST taps in flight (with --aim, a throw the sim can forecast). FR_SEARCH=1: at the first aim, print
 * the no-tap aims whose first launch is a hero thing (FR_SEARCH=290-310: that meet one between those metres), on the
 * page's own field. FR_PROBE=1: texts, toasts, the field's first creatures and the sim state at each pause.
 */
const PAUSE = process.env.FR_PAUSE ?? 'hero';
const AIM = arg('aim')?.split(',').map(Number) as [number, number] | undefined;

type Shot = { file: string; label: string };
const shots: Shot[] = [];
const ev = <T>(page: Page, f: string): Promise<T> => page.evaluate(f) as Promise<T>;
const phase = (page: Page): Promise<string> => ev<string>(page, 'window.__moe?.phase?.() ?? "none"').catch(() => 'none');

async function snap(page: Page, label: string): Promise<void> {
  const file = `${OUT}/${String(shots.length).padStart(3, '0')}-${label.replace(/[^a-z0-9]+/gi, '_')}.png`;
  await page.screenshot({ path: file });
  shots.push({ file, label });
}

async function tapAt(page: Page, x: number, y: number): Promise<void> {
  if (DESK) await page.mouse.click(x, y);
  else await page.touchscreen.tap(x, y);
}

async function tapEl(page: Page, sel: string): Promise<boolean> {
  const r = await ev<{ x: number; y: number } | null>(page, `(() => { const b = document.querySelector(${JSON.stringify(sel)}); if (!b) return null; const r = b.getBoundingClientRect(); if (r.width === 0) return null; return { x: r.left + r.width / 2, y: r.top + r.height / 2 }; })()`);
  if (r === null) return false;
  await tapAt(page, r.x, r.y);
  return true;
}

async function oneThrow(page: Page, n: number): Promise<void> {
  await page.waitForFunction("window.__moe?.phase() === 'angle'", undefined, { timeout: 60000 });
  await page.waitForTimeout(1200);
  await snap(page, `t${n}-aim`);
  if (process.env.FR_SEARCH) console.log('probe search', await page.evaluate(`(async () => {
    const m = await import('/@fs${process.cwd()}/src/shared/sim/sim.ts'); const gs = window.__moe.scene(); const f = gs.field; const out = [];
    const L = new Set(['blast','jackpot','clusterPop','hero','creature','creatureGrab','creatureRide','lava','vent','mirror','spring','padBounce','rocketStart','cannonIn','bellRing','windmill','towerRing','piston','spoon','idol','formStart','dragonBoard','bounce','lift']);
    for (let p = 500; p <= 1000; p += 20) for (let a = 200; a <= 600; a += 20) {
      const r = m.simulate({ day: f.day, flier: gs.flier, power: p, angle: a, inputs: [] }, f);
      const hx = '${process.env.FR_SEARCH}'.split('-').map(Number);
      const e = hx.length === 2 ? r.events.find((x) => x.type === 'hero' && x.x >= hx[0] && x.x <= hx[1]) : r.events.find((x) => L.has(x.type));
      if (e && e.type === 'hero') out.push(p + ',' + a + '@' + e.tick + ':' + Math.round(e.x));
    }
    return out.length + ' ' + out.slice(0, 10).join(' ');
  })()`));
  if (process.env.FR_PROBE) console.log('probe field', JSON.stringify(await ev(page, "(() => { const f = window.__moe.scene().field; return { c: (f.creatures ?? []).slice(0, 4).map((c) => [c.kind, Math.round(c.x)]), h: (f.heroes ?? []).map((v) => Math.round(v.x)), n: f.objects.length }; })()")));
  if (process.env.FR_PROBE) console.log('probe toasts', JSON.stringify(await ev(page, "[...document.querySelectorAll('.toast')].map((t) => { const r = t.getBoundingClientRect(); return [t.textContent, Math.round(r.left), Math.round(r.top), Math.round(r.width), Math.round(r.height), getComputedStyle(t).opacity]; })")), JSON.stringify(await ev(page, "(() => { const r = document.querySelector('.fliers').getBoundingClientRect(); const c = document.querySelector('.toasts').getBoundingClientRect(); return [r.top, r.left, r.height, c.top, c.height, c.width]; })()")));
  if (AIM !== undefined) await ev(page, `window.__moe.setInput({ power: ${AIM[0]}, angle: ${AIM[1]} })`);
  await page.waitForTimeout(400);
  await tapAt(page, W / 2, H * 0.55);
  await page.waitForTimeout(700);
  await snap(page, `t${n}-power`);
  await ev(page, `window.__moe.pauseBefore('${PAUSE}', 0)`);
  await tapAt(page, W / 2, H * 0.55);
  await page.waitForFunction("window.__moe?.phase() === 'flight' || window.__moe?.paused()", undefined, { timeout: 10000 });
  let lastShot = 0;
  let askedAt = 0;
  let heroShots = 0;
  let tutShots = 0;
  let lastTut = '';
  const end = Date.now() + 90000;
  while (Date.now() < end) {
    if (await ev<boolean>(page, 'window.__moe.paused()')) {
      heroShots++;
      await snap(page, `t${n}-hero${heroShots}-pre`);
      if (process.env.FR_PROBE) console.log('probe state', JSON.stringify(await ev(page, "(() => { const ph = window.__moe.scene().phase; const s = ph.runner?.state; return s ? { tick: s.tick, x: Math.round(s.x), y: Math.round(s.y), cride: s.cride, mount: s.mount, ride: s.ride, ev: s.events.slice(-6).map((e) => [e.type, e.tick, e.kind ?? e.hero ?? '']) } : ph.kind; })()")));
      await ev(page, 'window.__moe.step(8)');
      await page.waitForTimeout(400);
      await snap(page, `t${n}-hero${heroShots}-hit`);
      if (process.env.FR_PROBE) console.log('probe hit', JSON.stringify(await ev(page, "window.__moe.scene().children.list.filter((o) => o.type === 'Text' && o.visible && o.alpha > 0.005 && o.text !== '').map((o) => [o.text.slice(0, 24), Math.round(o.alpha * 1000) / 1000, o.depth, Math.round(o.y)])")));
      await ev(page, 'window.__moe.step(30)');
      await page.waitForTimeout(500);
      await snap(page, `t${n}-hero${heroShots}-word`);
      await ev(page, 'window.__moe.step(40)');
      await page.waitForTimeout(500);
      await snap(page, `t${n}-hero${heroShots}-after`);
      await ev(page, 'window.__moe.resume()');
      if (heroShots < 2) await ev(page, `window.__moe.pauseBefore('${PAUSE}', 0)`);
      continue;
    }
    if ((await phase(page)) !== 'flight') break;
    const tut = await ev<string>(page, 'window.__tutorial?.state?.()?.step ?? ""').catch(() => '');
    if (tut !== lastTut && tut !== '' && tutShots < 6) {
      tutShots++;
      await page.waitForTimeout(150);
      await snap(page, `t${n}-tut-${tut}`);
      if (process.env.FR_PROBE) console.log('probe', tut, JSON.stringify(await ev(page, "window.__moe.scene().children.list.filter((o) => o.type === 'Text' && o.visible && o.alpha > 0.005 && o.text !== '').map((o) => [o.text.slice(0, 24), Math.round(o.alpha * 1000) / 1000, o.depth, Math.round(o.y)])")));
    }
    lastTut = tut;
    const txt = await ev<string>(page, "(window.__moe?.texts?.() ?? []).map((x) => x.t).join(' ')").catch(() => '');
    const asks = tut === 'boost' || /TAP|BOOST!|SAVE/.test(txt);
    if (asks && askedAt === 0) askedAt = Date.now();
    if (askedAt > 0 && Date.now() - askedAt > 450 && process.env.FR_NOTAP === undefined) {
      askedAt = 0;
      if (!(await tapEl(page, '#hud .push-meter'))) await tapAt(page, W / 2, H * 0.5);
    }
    if (Date.now() - lastShot >= 1000) {
      lastShot = Date.now();
      await snap(page, `t${n}-flight`);
    }
    await page.waitForTimeout(100);
  }
  await page.waitForFunction("!!document.querySelector('.ue .uc-main')", undefined, { timeout: 30000 });
  await page.waitForTimeout(2500);
  await snap(page, `t${n}-endcard`);
}

async function sheet(browser: Browser, list: Shot[], out: string, title: string): Promise<void> {
  const ctx = await browser.newContext({ viewport: { width: 1600, height: 900 } });
  const sp = await ctx.newPage();
  const wpx = W > H ? 300 : 156;
  const cells = list
    .map((s) => `<div style="display:inline-block;margin:2px;vertical-align:top;width:${wpx}px"><img src="data:image/png;base64,${readFileSync(s.file).toString('base64')}" style="display:block;width:${wpx}px"><div style="color:#fff;font:10px monospace">${s.label}</div></div>`)
    .join('');
  await sp.setContent(`<body style="margin:0;background:#222"><div style="color:#ff0;font:14px monospace;padding:4px">${title}</div>${cells}</body>`);
  await sp.screenshot({ path: out, fullPage: true });
  await ctx.close();
}

async function main(): Promise<void> {
  const h = makeHarness(`${DAY}T12:00:00Z`);
  h.ctx.subredditName = 'ThrowTheKnight';
  await h.request('POST', '/internal/scheduler/daily-post', {});
  const postId = 't3_post1';
  h.ctx.postId = postId;
  h.ctx.postData = { kind: 'daily', day: DAY };
  const app = createApp(h.deps);
  const tw = twistForDay(DAY);
  console.log('theme:', tw?.id, tw ? themeName(tw.id) : 'none');
  console.log('heroes:', (generateField(DAY).heroes ?? []).map((x) => Math.round(x.x)).join(' '));

  mkdirSync(OUT, { recursive: true });
  const browser = await chromium.launch({ channel: 'chromium', args: ['--enable-gpu', '--ignore-gpu-blocklist', '--use-angle=metal'] });
  const ctx = await browser.newContext(DESK ? { viewport: { width: W, height: H }, deviceScaleFactor: 1 } : { viewport: { width: W, height: H }, deviceScaleFactor: 3, isMobile: true, hasTouch: true });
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
    if (res.status >= 400) console.log(`api ${req.method()} ${u.pathname} -> ${res.status}`);
    await route.fulfill({ status: res.status, body: await res.text(), headers: { 'content-type': res.headers.get('content-type') ?? 'application/json' } });
  });
  const page = await ctx.newPage();
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(String(e)));
  page.on('console', (m) => m.type() === 'error' && !m.text().includes('404') && errors.push(m.text()));

  await page.goto(`${BASE}/splash.html`);
  await page.waitForTimeout(3000);
  await snap(page, 'splash');
  await page.goto(`${BASE}/game.html?from=splash`);
  await page.waitForFunction("!!document.querySelector('.st-throw') || window.__moe?.phase() === 'angle'", undefined, { timeout: 120000 });
  await page.waitForTimeout(2500);
  await snap(page, 'start-today');
  await tapEl(page, '.st-throw');
  await oneThrow(page, 1);
  if (process.env.FR_THROWS === '1') {
    await sheet(browser, shots, `${OUT}-sheet.png`, `${TAG} ${tw ? themeName(tw.id) : ''}`);
    await browser.close();
    return;
  }
  await tapEl(page, '.ue .uc-main');
  await oneThrow(page, 2);
  const done = await tapEl(page, '.ue-done');
  console.log('Done for today tapped:', done);
  await page.waitForTimeout(3500);
  await snap(page, 'result');
  console.log('errors:', errors.slice(0, 8).join(' || ') || 'none');
  await sheet(browser, shots, `${OUT}-sheet.png`, `${TAG} ${tw ? themeName(tw.id) : ''}`);
  console.log(`${OUT}-sheet.png`);
  await browser.close();
}

main().catch((e: unknown) => {
  console.error(e);
  process.exit(1);
});
