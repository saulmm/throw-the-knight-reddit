/* global window, document -- these callbacks run inside the browser page. */
/**
 * Judging-window audit of one day: what a first-time judge sees inside Reddit on that day (the post's server clock is
 * noon of the day, so the day is open and scored). The splash, the first aim (tutorial), two active throws with BOOST
 * taps (frames, the theme's hero moment when met), the end cards, the Today toast, and a look at the day's themed
 * objects. Uses the server tests' fake Redis and Reddit, as judge-shots.ts.
 * Needs a dev server: npx vite --config vite.local.config.ts --port 5174.
 * Run: JUDGE_DAY=2026-12-07 npx tsx scripts/judgeday-shots.ts   (JUDGE_URL, JUDGE_OUT)
 *   Writes <out>/judge-<day>-<n>-<what>.png and prints the facts it checked.
 */
import { mkdirSync } from 'node:fs';
import { chromium, type Page } from 'playwright';
import { createApp } from '../src/server/app';
import { makeHarness } from '../src/server/test/harness';
import { generateField } from '../src/shared/sim/field';
import { twistForDay, themeName } from '../src/shared/sim/twist';

const BASE = process.env.JUDGE_URL ?? 'http://localhost:5174';
const OUT = process.env.JUDGE_OUT ?? 'docs/review/judgeday';
const DAY = process.env.JUDGE_DAY ?? '2026-12-07';
/** JUDGE_VEIL=creatureRide: pause at that event instead of the hero, and stand another player's sign under its big word (signs.ts veil). */
const VEIL = process.env.JUDGE_VEIL;

type Ev = { type: string; tick: number; x: number; hero?: number };
type Moe = {
  phase(): string;
  tap(): void;
  again(): void;
  setInput(i: { power?: number; angle?: number }): void;
  pauseBefore(type: string, ticks?: number): void;
  paused(): boolean;
  resume(): void;
  step(n?: number): void;
  charges(): number;
  peek(m: number | null, alt?: number): void;
  simInputs(): { events: Ev[] } | null;
  distances(): number[];
};
type Win = typeof window & { __moe: Moe };

/**
 * JUDGE_THROWS='[{"power":950,"angle":380,"taps":[73,194]}]': the throws to play; with `taps`, BOOST at those sim ticks
 * (a bot record, e.g. scripts/bot.ts playCasual) in place of a tap every 1.1 s.
 */
const THROWS: { power: number; angle: number; taps?: number[] }[] = process.env.JUDGE_THROWS !== undefined ? JSON.parse(process.env.JUDGE_THROWS) : [
  { power: 900, angle: 380 },
  { power: 1000, angle: 350 },
];

async function main(): Promise<void> {
  const h = makeHarness(`${DAY}T12:00:00Z`);
  h.ctx.subredditName = 'ThrowTheKnight';
  await h.request('POST', '/internal/scheduler/daily-post', {});
  const sub = h.reddit.calls.find((c) => c.fn === 'submitDailyPost' || c.fn === 'submitCustomPost');
  console.log('post call:', JSON.stringify(sub ?? h.reddit.calls.map((c) => c.fn)).slice(0, 400));
  const postId = 't3_post1';
  h.ctx.postId = postId;
  h.ctx.postData = { kind: 'daily', day: DAY };
  h.ctx.userId = 't2_judge';
  h.ctx.username = 'judge_test';
  const app = createApp(h.deps);

  const tw = twistForDay(DAY);
  console.log('theme:', tw?.id, tw ? themeName(tw.id) : 'none');
  const field = generateField(DAY);
  const kinds = new Map<string, number>();
  for (const o of field.objects) kinds.set(o.kind, (kinds.get(o.kind) ?? 0) + 1);
  console.log('objects:', [...kinds].map(([k, n]) => `${k}:${n}`).join(' '));
  console.log('heroes:', (field.heroes ?? []).map((x) => Math.round(x.x)).join(' '));

  mkdirSync(OUT, { recursive: true });
  let n = 0;
  const shot = async (page: Page, what: string): Promise<void> => {
    n++;
    const path = `${OUT}/judge-${DAY}-${String(n).padStart(2, '0')}-${what}.png`;
    await page.screenshot({ path });
    console.log(path);
  };

  const browser = await chromium.launch({ channel: 'chromium', args: ['--enable-gpu', '--ignore-gpu-blocklist', '--use-angle=metal'] });
  const ctx = await browser.newContext({ viewport: { width: 390, height: 664 }, deviceScaleFactor: 3, isMobile: true, hasTouch: true });
  const devvitCtx = { postId, postData: { kind: 'daily', day: DAY }, subredditName: 'ThrowTheKnight', userId: 't2_judge', username: 'judge_test' };
  await ctx.addInitScript((c) => {
    (globalThis as { devvit?: unknown }).devvit = { context: c };
    if (window.location.search.includes('from=splash')) localStorage.removeItem('moe:todayToast');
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
  page.on('console', (m) => {
    if (m.type() === 'error') errors.push(m.text());
  });
  const moe = <T>(f: (m: Moe) => T): Promise<T> => page.evaluate(`(${f.toString()})(window.__moe)`) as Promise<T>;
  const phase = (): Promise<string> => page.evaluate(() => (window as Win).__moe?.phase() ?? 'none');
  const text = (): Promise<string> => page.evaluate(() => document.body.innerText.replace(/\s+/g, ' ').slice(0, 400));

  await page.goto(`${BASE}/splash.html`);
  await page.waitForTimeout(3000);
  await shot(page, 'splash');
  console.log('splash text:', await text());

  await page.goto(`${BASE}/game.html?from=splash`);
  await page.waitForFunction("window.__moe !== undefined && window.__moe?.phase() === 'angle'", undefined, { timeout: 120000 });
  await page.waitForTimeout(2500);
  await shot(page, 'aim-first');
  console.log('aim text:', await text());

  for (let t = 0; t < THROWS.length; t++) {
    const th = THROWS[t]!;
    await page.waitForFunction("window.__moe?.phase() === 'angle'", undefined, { timeout: 60000 });
    if (t === 1) {
      await page.waitForTimeout(1500);
      await shot(page, 'aim-2-today');
      console.log('aim 2 text:', await text());
    }
    await page.evaluate((i) => (window as Win).__moe.setInput(i), th);
    for (let i = 0; i < 200 && (await phase()) === 'angle'; i++) {
      await page.evaluate(() => (window as Win).__moe.tap());
      await page.waitForTimeout(60);
    }
    await page.waitForFunction("window.__moe?.phase() === 'power'", undefined, { timeout: 10000 });
    await page.waitForTimeout(300);
    await page.evaluate((v) => (window as Win).__moe.pauseBefore(v ?? 'hero', 0), VEIL);
    await page.evaluate(() => (window as Win).__moe.tap());
    // A recorded throw: an in-page loop taps on the frame its sim tick reaches each recorded tick.
    // (A string, so the bundler adds no helper names inside the page.)
    if (th.taps !== undefined)
      await page.evaluate(`(() => {
        const m = window.__moe;
        const left = ${JSON.stringify(th.taps)};
        function loop() {
          const tk = m.tick();
          while (left.length > 0 && tk >= 0 && left[0] <= tk + 1) { m.tap(); left.shift(); }
          if (left.length > 0 && m.phase() !== 'landed') requestAnimationFrame(loop);
        }
        requestAnimationFrame(loop);
      })()`);
    await page.waitForTimeout(400);
    console.log(`throw ${t + 1}: charges after launch`, await moe((m) => m.charges()));
    let lastTap = Date.now();
    let lastShot = Date.now();
    let frames = 0;
    let heroShots = 0;
    const until = Date.now() + 150000;
    while (Date.now() < until) {
      const ph = await phase();
      if (ph !== 'flight') break;
      if (VEIL !== undefined && (await moe((m) => m.paused()))) {
        await moe((m) => m.step(20));
        await page.waitForTimeout(600);
        await page.evaluate(() => {
          const m = (window as unknown as { __moe: { simState(): { state: { x: number } } | null; setOthers(l: { name: string; distance: number; rank: number }[]): void } }).__moe;
          const x = m.simState()?.state.x ?? 0;
          m.setOthers([{ name: 'sign_check', distance: Math.round(x * 10) / 10 + 3, rank: 4 }]);
        });
        await moe((m) => m.step(2));
        await page.waitForTimeout(300);
        await shot(page, `t${t + 1}-veil-a`);
        // Keep the sign 3 m ahead of him for 14 frames (about 230 ms), so it stays under the word while the fade runs.
        for (let i = 0; i < 14; i++) {
          await page.evaluate(`(() => { const m = window.__moe; const x = m.simState()?.state.x ?? 0; m.setOthers([{ name: 'sign_check', distance: Math.round(x * 10) / 10 + 3, rank: 4 }]); m.step(1); })()`);
          await page.waitForTimeout(60);
        }
        await page.waitForTimeout(300);
        await shot(page, `t${t + 1}-veil-b`);
        await moe((m) => m.resume());
        continue;
      }
      if (await moe((m) => m.paused())) {
        heroShots++;
        await shot(page, `t${t + 1}-hero-${heroShots}-pre`);
        await moe((m) => m.step(8));
        await page.waitForTimeout(400);
        await shot(page, `t${t + 1}-hero-${heroShots}-hit`);
        await moe((m) => m.step(30));
        await page.waitForTimeout(600);
        await shot(page, `t${t + 1}-hero-${heroShots}-word`);
        await moe((m) => m.resume());
        if (heroShots < 2) await page.evaluate(() => (window as Win).__moe.pauseBefore('hero', 0));
        lastShot = Date.now();
        continue;
      }
      if (th.taps === undefined && Date.now() - lastTap > 1100) {
        await page.evaluate(() => (window as Win).__moe.tap());
        lastTap = Date.now();
      }
      if (frames < 6 && Date.now() - lastShot > 1800) {
        frames++;
        await shot(page, `t${t + 1}-flight-${frames}`);
        lastShot = Date.now();
      }
      await page.waitForTimeout(100);
    }
    await page.waitForFunction("window.__moe?.phase() === 'landed'", undefined, { timeout: 180000 });
    const evs = await moe((m) => (m.simInputs()?.events ?? []).map((e) => e.type));
    if (th.taps !== undefined) console.log(`throw ${t + 1} tap ticks:`, JSON.stringify(await moe((m) => (m.simInputs()?.events ?? []).filter((e) => e.type === 'tap').map((e) => e.tick))), 'heroes met at', JSON.stringify(await moe((m) => (m.simInputs()?.events ?? []).filter((e) => e.type === 'hero').map((e) => Math.round(e.x)))));
    const count = new Map<string, number>();
    for (const e of evs) count.set(e, (count.get(e) ?? 0) + 1);
    console.log(`throw ${t + 1} events:`, [...count].map(([k, v]) => `${k}:${v}`).join(' '));
    await page.waitForTimeout(2800);
    await shot(page, `t${t + 1}-endcard`);
    console.log(`throw ${t + 1} end card:`, await text(), 'distances', await moe((m) => m.distances()));
    await page.evaluate(() => (window as Win).__moe.again());
    await page.waitForTimeout(800);
  }

  // The day's themed objects, held in view from the aim: the first themed bomb and the first two hero things.
  await page.waitForFunction("window.__moe?.phase() === 'angle'", undefined, { timeout: 60000 });
  const themedKind = tw?.overrides.everyZone ?? null;
  const spots: { what: string; m: number }[] = [];
  if (themedKind !== null) {
    const firsts = field.objects.filter((o) => o.kind === themedKind).slice(0, 2);
    firsts.forEach((o, i) => spots.push({ what: `peek-${themedKind}-${i + 1}`, m: o.x }));
  }
  (field.heroes ?? []).slice(0, 2).forEach((x, i) => spots.push({ what: `peek-hero-${i + 1}`, m: x.x }));
  for (const sp of spots) {
    await page.evaluate((m) => (window as Win).__moe.peek(m), sp.m);
    await page.waitForTimeout(1300);
    await shot(page, sp.what);
  }
  await page.evaluate(() => (window as Win).__moe.peek(null));
  console.log('errors:', errors.slice(0, 8).join(' || ') || 'none');
  await browser.close();
}

main().catch((e: unknown) => {
  console.error(e);
  process.exit(1);
});
