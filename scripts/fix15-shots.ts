/* global window, document -- these callbacks run inside the browser page. */
/**
 * fix15: before/after captures for the REVIEW-15 client fixes. A first-time player (logged out, fresh storage, the post's
 * clock at noon of the day; the server tests' fake Redis and Reddit, as review15-shots.ts) plays N throws with the
 * review's BOOST styles. Throw 1 (the tutorial) is shot every 150 ms for its first 9 s; the rest every 0.8 s. Each loop
 * logs the BOOST label and the tutorial label against his state, so a "Falling?" on the ground or on a ride shows in
 * the log as BAD-FALL. Optionally the result card and the board.
 * Needs: npx vite --config vite.local.config.ts --port 5187 --strictPort
 * Run: F15_DAY=2026-12-08 F15_TAG=-before npx tsx scripts/fix15-shots.ts [--throws=2] [--board]
 */
import { mkdirSync, writeFileSync } from 'node:fs';
import { chromium, type Page } from 'playwright';
import { createApp } from '../src/server/app';
import { makeHarness, playAs, logOut } from '../src/server/test/harness';
import { generateField } from '../src/shared/sim/field';
import { simulate } from '../src/shared/sim/sim';

const BASE = `http://localhost:${process.env.F15_PORT ?? 5187}`;
const DAY = process.env.F15_DAY ?? '2026-12-08';
const NT = Number(process.argv.find((a) => a.startsWith('--throws='))?.slice(9) ?? 2);
const BOARD = process.argv.includes('--board');
const W = Number(process.env.F15_W ?? 390);
const H = 664;
const OUT = `${process.env.F15_OUT ?? '/private/tmp/claude-501/s/449201485197/scratchpad/fix15'}/${DAY}${process.env.F15_TAG ?? ''}`;
const STYLES = ['prompts', 'lazy', 'tappy', 'slow', 'mash'] as const;
let seed = [...DAY].reduce((a, c) => a * 31 + c.charCodeAt(0), 7) >>> 0;
const rnd = (): number => (seed = (seed * 1664525 + 1013904223) >>> 0) / 2 ** 32;

let n = 0;
const log: string[] = [];
const say = (s: string): void => {
  console.log(s);
  log.push(s);
};
const ev = <T>(page: Page, f: string): Promise<T> => page.evaluate(f) as Promise<T>;
const phase = (page: Page): Promise<string> => ev<string>(page, 'window.__moe?.phase?.() ?? "none"').catch(() => 'none');
async function snap(page: Page, label: string): Promise<string> {
  n++;
  const name = `${String(n).padStart(3, '0')}-${label.replace(/[^a-z0-9.]+/gi, '_')}.png`;
  await page.screenshot({ path: `${OUT}/${name}`, scale: 'css' });
  return name;
}
async function tapAt(page: Page, x: number, y: number): Promise<void> {
  await page.touchscreen.tap(x, y);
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
const bodyText = (page: Page): Promise<string> => ev<string>(page, `document.body.innerText.replace(/\\s+/g, ' ').slice(0, 600)`);
const LABELS = `(() => {
  const vis = (e) => !!e && !e.hidden && e.getBoundingClientRect().width > 0 && getComputedStyle(e).visibility !== 'hidden' && Number(getComputedStyle(e).opacity) > 0.2;
  const b = document.querySelector('#hud .boost-label');
  const t = document.querySelector('.tut-label');
  const st = window.__moe?.simState?.()?.state;
  return { boost: vis(b) ? b.textContent : '', tut: vis(t) ? t.textContent : '', g: !!st?.grounded, y: st ? Math.round(st.y * 10) / 10 : 0, vy: st ? Math.round(st.vy) : 0, mount: st?.mount ?? 0, cride: st?.cride?.left ?? 0, ride: st?.ride ?? 0, step: window.__tutorial?.state?.()?.step ?? '' };
})()`;

async function boostTap(page: Page): Promise<void> {
  if (!(await tapEl(page, '#hud .push-meter'))) await tapAt(page, W / 2, H * 0.5);
}

async function oneThrow(page: Page, t: number): Promise<void> {
  const style = STYLES[t % 5]!;
  await page.waitForFunction("window.__moe?.phase() === 'angle'", undefined, { timeout: 60000 });
  await page.waitForTimeout(600);
  await page.waitForTimeout(300 + rnd() * 1500);
  await tapAt(page, W / 2, H * 0.55);
  await page.waitForTimeout(300 + rnd() * 1500);
  await tapAt(page, W / 2, H * 0.55);
  await page.waitForFunction("window.__moe?.phase() === 'flight'", undefined, { timeout: 10000 });
  const t0 = Date.now();
  let lastShot = 0;
  let lastTap = 0;
  let askedAt = 0;
  let bad = 0;
  let lastG = -1e9;
  while (Date.now() - t0 < 120000) {
    if ((await phase(page)) !== 'flight') break;
    const now = Date.now() - t0;
    const L = await ev<{ boost: string; tut: string; g: boolean; y: number; vy: number; mount: number; cride: number; ride: number; step: string }>(page, LABELS);
    const ch = await ev<number>(page, 'window.__moe.charges()');
    const m = await ev<{ vx: number; grounded: boolean } | null>(page, 'window.__moe.motion()');
    const falling = /Falling/i.test(L.boost) || /Falling/i.test(L.tut);
    if (L.g) lastG = now;
    // On the ground, on a ride, or in a low skim (a slow hop within 0.7 s of a ground touch).
    if (falling && (L.g || L.mount > 0 || L.cride > 0 || (now - lastG < 700 && Math.abs(L.vy) < 8))) {
      bad++;
      say(`  BAD-FALL t${t + 1} ${(now / 1000).toFixed(1)}s ${JSON.stringify(L)}`);
      if (bad <= 3) await snap(page, `t${t + 1}-BADFALL-${(now / 1000).toFixed(1)}s`);
    }
    let tap = false;
    if (style === 'prompts' || style === 'mash') {
      const asks = L.step === 'boost' || /TAP|BOOST!|SAVE|hop/i.test(L.boost + L.tut);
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
      await boostTap(page);
    }
    const every = t === 0 && now < 9000 ? 150 : 800;
    if (now - lastShot >= every) {
      lastShot = now;
      const name = await snap(page, `t${t + 1}-f${(now / 1000).toFixed(2)}s`);
      if (t === 0 && now < 9000) {
        const txt = await ev<string>(page, "(window.__moe?.texts?.() ?? []).map((x) => x.t + '@' + x.a).join(' | ')").catch(() => '');
        say(`  ${name} tut="${L.tut}" boost="${L.boost}" step=${L.step} texts: ${txt}`);
      }
    }
    await page.waitForTimeout(40);
  }
  const d = await ev<number[]>(page, 'window.__moe.distances()').catch(() => []);
  say(`T${t + 1} style=${style} dist=${d[d.length - 1]} badFall=${bad}`);
  await page.waitForFunction("!!document.querySelector('.ue .uc-main')", undefined, { timeout: 30000 }).catch(() => say('no end card'));
  await page.waitForTimeout(1800);
  await snap(page, `t${t + 1}-endcard`);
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
    simulate(rec, field);
    await h.request('POST', '/api/throw', { record: rec });
  }
  logOut(h);
  h.ctx.postId = postId;
  h.ctx.postData = { kind: 'daily', day: DAY };
  const app = createApp(h.deps);
  const browser = await chromium.launch({ channel: 'chromium', args: ['--enable-gpu', '--ignore-gpu-blocklist', '--use-angle=metal'] });
  const ctx = await browser.newContext({ viewport: { width: W, height: H }, deviceScaleFactor: 3, isMobile: true, hasTouch: true });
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
    await route.fulfill({ status: res.status, body: await res.text(), headers: { 'content-type': res.headers.get('content-type') ?? 'application/json' } });
  });
  const page = await ctx.newPage();
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(String(e)));
  page.on('console', (m) => m.type() === 'error' && !m.text().includes('404') && errors.push(m.text()));
  await page.goto(`${BASE}/game.html?from=splash`);
  await page.waitForFunction("!!document.querySelector('.st-throw') || window.__moe?.phase() === 'angle'", undefined, { timeout: 120000 });
  await page.waitForTimeout(2500);
  if ((await phase(page)) !== 'angle') await tapEl(page, '.st-throw');
  for (let t = 0; t < NT; t++) {
    if (t > 0 && !(await tapEl(page, '.ue .uc-main'))) say('no main button');
    await oneThrow(page, t);
  }
  if (BOARD) {
    // Done for today opens the result card; its Board button opens the board.
    if ((await tapText(page, 'done for today')) === null) await tapEl(page, '.ue .uc-main');
    await page.waitForTimeout(3000);
    await snap(page, 'result');
    const b = await tapText(page, 'board|leaderboard|ranks|see all|top ');
    say(`board via: ${b}`);
    await page.waitForTimeout(2000);
    await snap(page, 'board');
    say(`board: ${await bodyText(page)}`);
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
