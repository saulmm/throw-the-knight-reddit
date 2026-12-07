/* global window, document -- these callbacks run inside the browser page. */
/**
 * What a first-time judge sees on an empty day inside Reddit (docs/review/JUDGE-1.md). The page runs as a Reddit post
 * (globalThis.devvit.context with a postId), and every /api call goes to the real Hono server over the fake Redis and
 * fake Reddit of the server tests, so the day has no other players, no placed objects and no snoovatars. Logged in and
 * logged out, on a phone and on desktop: the splash, the first throw with its tutorial, five throws, the end card, the
 * result card, the leaderboard and the place screen.
 * Needs a dev server: npm run dev:local -- --port 5192.
 * Run: npx tsx scripts/judge-shots.ts [in|out] [phone|small|desktop] [empty|one]
 *   Writes docs/review/judge2/<scenario>-<profile>-<size>-<n>.png (JUDGE_OUT for another folder).
 */
import { mkdirSync } from 'node:fs';
import { chromium, type Page } from 'playwright';
import { createApp } from '../src/server/app';
import { logOut, makeHarness, playAs } from '../src/server/test/harness';
import { addDays, utcDay } from '../src/shared/days';
import { crewSigns } from '../src/shared/crew';
import { crewPlacements } from '../src/shared/placements';
import { generateField } from '../src/shared/sim/field';
import { LAUNCH } from '../src/shared/sim/tuning';

const BASE = process.env.JUDGE_URL ?? 'http://localhost:5192';
const OUT = process.env.JUDGE_OUT ?? 'docs/review/judge2';
const SIZES = {
  phone: { w: 390, h: 664, dpr: 3, mobile: true },
  small: { w: 375, h: 667, dpr: 3, mobile: true },
  desktop: { w: 1280, h: 800, dpr: 1, mobile: false },
} as const;
type SizeName = keyof typeof SIZES;

type Moe = { phase(): string; tap(): void; again(): void; setInput(i: { power?: number; angle?: number }): void };
type Win = typeof window & { __moe: Moe };

const phase = (page: Page): Promise<string> => page.evaluate(() => (window as Win).__moe?.phase() ?? 'none');

/** Fixed throws: a decent spread so the five distances differ. */
const THROWS = [
  { power: 900, angle: 380 },
  { power: 950, angle: 340 },
  { power: 700, angle: 420 },
  { power: 1000, angle: 360 },
  { power: 850, angle: 400 },
];

/**
 * `scenario`: 'empty' (nobody played today or yesterday) or 'one' (three test players yesterday, one today before the
 * judge). JUDGE_DAY sets the post's day (default today, UTC); the server's clock is noon of it.
 */
async function run(profile: 'in' | 'out', sizeName: SizeName, scenario: 'empty' | 'one'): Promise<void> {
  const size = SIZES[sizeName];
  const day = process.env.JUDGE_DAY ?? utcDay(new Date());
  const h = makeHarness(`${day}T12:00:00Z`);
  const ghostAt: number[] = [];
  if (scenario === 'one') {
    // Test accounts only, on the local fake: yesterday's three players, then one player today.
    const yday = addDays(day, -1);
    h.clock.now = Date.parse(`${yday}T12:00:00Z`);
    const throwAs = async (uid: string, name: string, d: string, power: number, angle: number): Promise<void> => {
      playAs(h, uid, name, d);
      const r = await h.request('POST', '/api/throw', { record: { day: d, flier: 'balanced', power, angle, inputs: [] } });
      if (r.status !== 200) console.log('seed throw', name, r.status, JSON.stringify(r.body).slice(0, 120));
    };
    await throwAs('t2_ya', 'test_player_a', yday, 950, 340);
    await throwAs('t2_yb', 'test_player_b', yday, 900, 380);
    await throwAs('t2_yc', 'test_player_c', yday, 700, 420);
    h.clock.now = Date.parse(`${day}T12:00:00Z`);
    await throwAs('t2_td', 'test_player_d', day, 800, 400);
    const yb = (await h.request('GET', `/api/leaderboard?day=${yday}`)).body as { rows: { name: string; distance: number }[] };
    ghostAt.push(...yb.rows.slice(0, 3).map((r) => r.distance));
    console.log('yesterday', yb.rows.map((r) => `${r.name} ${r.distance}`).join(', '));
    logOut(h);
  }
  h.ctx.subredditName = 'ThrowTheKnight';
  const post = (await h.request('POST', '/internal/scheduler/daily-post', {})) as { body: unknown };
  const postId = (h.reddit.calls.find((c) => c.fn === 'submitDailyPost') !== undefined ? 't3_post1' : 't3_daily') as string;
  h.ctx.postId = postId;
  h.ctx.postData = { kind: 'daily', day };
  if (profile === 'in') {
    h.ctx.userId = 't2_judge';
    h.ctx.username = 'judge_test';
  }
  const app = createApp(h.deps);
  const prefix = `${OUT}/${scenario}-${profile}-${sizeName}`;
  let n = 0;
  const notes: string[] = [];
  const shot = async (page: Page, what: string): Promise<void> => {
    n++;
    const path = `${prefix}-${String(n).padStart(2, '0')}-${what}.png`;
    await page.screenshot({ path });
    console.log(path);
  };

  const browser = await chromium.launch({ channel: 'chromium', args: ['--enable-gpu', '--ignore-gpu-blocklist', '--use-angle=metal'] });
  const ctx = await browser.newContext({ viewport: { width: size.w, height: size.h }, deviceScaleFactor: size.dpr, isMobile: size.mobile, hasTouch: size.mobile });
  const devvitCtx = { seen: process.env.JUDGE_SEEN === '1', postId, postData: { kind: 'daily', day }, subredditName: 'ThrowTheKnight', ...(profile === 'in' ? { userId: 't2_judge', username: 'judge_test' } : {}) };
  await ctx.addInitScript((c) => {
    (globalThis as { devvit?: unknown }).devvit = { context: c };
    // The start screen counts as having shown the day's Today card: a feed player (from=splash) never saw it.
    if (window.location.search.includes('from=splash')) localStorage.removeItem('moe:todayToast');
    // JUDGE_SEEN=1 (peek captures): a returning player, so the first aim has the Today toast, not the tutorial.
    if (c.seen === true && localStorage.getItem('moe:throws') === null) {
      localStorage.setItem('moe:throws', '9');
      localStorage.setItem('moe:tutorial', 'done');
    }
    // Other worktrees' asset changes make the shared dev server reload every page; a capture run ignores the dev
    // server's reload socket (an open socket that never speaks).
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
    const text = await res.text();
    notes.push(`${req.method()} ${u.pathname} -> ${res.status}`);
    await route.fulfill({ status: res.status, body: text, headers: { 'content-type': res.headers.get('content-type') ?? 'application/json' } });
  });
  const page = await ctx.newPage();
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(String(e)));
  page.on('console', (m) => {
    if (m.type() === 'error') errors.push(m.text());
  });

  try {
    await flow();
  } catch (e) {
    console.log('FAILED at phase', await phase(page).catch(() => '?'), String(e).slice(0, 300));
    console.log('api:', [...new Set(notes)].join(' | '));
    console.log('errors:', errors.slice(0, 8).join(' || ') || 'none');
    await shot(page, 'failed').catch(() => undefined);
  }
  await browser.close();

  /** The quiet field's own: the crew's signs and bombs and yesterday's signs, the view held on each. */
  async function peeks(): Promise<void> {
    const field = generateField(day);
    const spots = [
      ...crewSigns(day, scenario === 'one' ? 1 : 0).map((c) => ({ what: `crew-sign-${c.member.id}`, m: LAUNCH.x + c.dist })),
      ...crewPlacements(day, field).map((p, i) => ({ what: `crew-bomb-${i + 1}`, m: p.x })),
    ];
    ghostAt.forEach((d, i) => spots.push({ what: `ghost-sign-${i + 1}`, m: LAUNCH.x + d }));
    for (const sp of spots) {
      await page.evaluate((m) => (window as unknown as { __moe: { peek(m: number | null): void } }).__moe.peek(m), sp.m);
      await page.waitForTimeout(1200);
      await shot(page, sp.what);
  }
  await page.evaluate(() => (window as unknown as { __moe: { peek(m: number | null): void } }).__moe.peek(null));
  await page.waitForTimeout(800);
  }

  async function flow(): Promise<void> {
  // 1. The feed splash.
  await page.goto(`${BASE}/splash.html`);
  await page.waitForTimeout(2500);
  await shot(page, 'splash');

  // 2. The start screen of a direct open (inside Reddit the splash's Launch skips it).
  await page.goto(`${BASE}/game.html`);
  await page.waitForFunction("window.__moe !== undefined && window.__moe?.phase() === 'angle'", undefined, { timeout: 90000 });
  await page.waitForTimeout(2500);
  await shot(page, 'start');
  const lbBtn = page.locator('.st-lb-btn');
  if (await lbBtn.isVisible()) {
    await lbBtn.click();
    await page.waitForTimeout(1500);
    await shot(page, 'board-empty');
    await page.locator('.st-close').first().click();
    await page.waitForTimeout(800);
  }

  // 3. From the splash's Launch: straight to the aim, the first throw with the tutorial.
  await page.goto(`${BASE}/game.html?from=splash`);
  await page.waitForFunction("window.__moe !== undefined && window.__moe?.phase() === 'angle'", undefined, { timeout: 90000 });
  await page.waitForTimeout(2000);
  await shot(page, 'aim-first');
  // JUDGE_PEEK_ONLY=1: the field captures at the first aim, and no throws.
  if (process.env.JUDGE_PEEK_ONLY === '1') return void (await peeks());

  for (let t = 0; t < THROWS.length; t++) {
    const th = THROWS[t] ?? THROWS[0]!;
    await page.waitForFunction("window.__moe?.phase() === 'angle'", undefined, { timeout: 60000 });
    await page.evaluate((i) => (window as Win).__moe.setInput(i), th);
    for (let i = 0; i < 200 && (await phase(page)) === 'angle'; i++) {
      await page.evaluate(() => (window as Win).__moe.tap());
      await page.waitForTimeout(60);
    }
    await page.waitForFunction("window.__moe?.phase() === 'power'", undefined, { timeout: 10000 });
    await page.waitForTimeout(300);
    await page.evaluate(() => (window as Win).__moe.tap());
    if (t === 0) {
      // The tutorial's moments: a few frames of the first flight.
      for (let k = 0; k < 6 && (await phase(page)) !== 'landed'; k++) {
        await page.waitForTimeout(1300);
        await shot(page, `first-flight-${k}`);
      }
    }
    await page.waitForFunction("window.__moe?.phase() === 'landed'", undefined, { timeout: 180000 });
    await page.waitForTimeout(2600);
    if (t === 0 || t === THROWS.length - 1) await shot(page, `endcard-${t + 1}`);
    await page.evaluate(() => (window as Win).__moe.again());
    await page.waitForTimeout(800);
    // The second aim: the Today toast (the first throw ever has the tutorial's labels instead).
    if (t === 0) {
      await page.waitForFunction("window.__moe?.phase() === 'angle'", undefined, { timeout: 60000 });
      await page.waitForTimeout(1500);
      await shot(page, 'aim-2-today');
      await peeks();
    }
  }

  // 4. The result card.
  await page.waitForFunction("window.__moe?.phase() === 'result'", undefined, { timeout: 20000 }).catch(() => undefined);
  await page.waitForTimeout(3000);
  await shot(page, 'result');
  const cardText = await page.evaluate(() => (document.querySelector('.uc') as HTMLElement | null)?.innerText.replace(/\s+/g, ' ') ?? 'no card');
  console.log('result card text:', cardText);

  // 5. The leaderboard from the result card.
  const board = page.locator('.uc button', { hasText: 'Board' });
  if (await board.isVisible()) {
    await board.click();
    await page.waitForTimeout(1500);
    await shot(page, 'board');
    const boardText = await page.evaluate(() => (document.querySelector('.st-board') as HTMLElement | null)?.innerText.replace(/\s+/g, ' ') ?? 'no board');
    console.log('board text:', boardText);
    await page.locator('.st-close').first().click();
    await page.waitForTimeout(800);
  }

  // 6. Place my bomb.
  const place = page.locator('.pl-entry');
  if (await place.isVisible()) {
    await place.click();
    await page.waitForTimeout(2500);
    await shot(page, 'place');
  } else console.log('no place entry');

  // 7. Post my throw (comment) and Share, as a judge would tap them.
  console.log('reddit calls:', h.reddit.calls.map((c) => c.fn).join(', '));
  console.log('api:', [...new Set(notes)].join(' | '));
  console.log('errors:', errors.slice(0, 8).join(' || ') || 'none');
  console.log('post', JSON.stringify(post.body));
  }
}

const profile = (process.argv[2] ?? 'in') as 'in' | 'out';
const sizeName = (process.argv[3] ?? 'phone') as SizeName;
const scenario = (process.argv[4] ?? 'empty') as 'empty' | 'one';
mkdirSync(OUT, { recursive: true });
run(profile, sizeName, scenario).catch((e: unknown) => {
  console.error(e);
  process.exit(1);
});
