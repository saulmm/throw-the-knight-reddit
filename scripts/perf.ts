/* global window, document, requestAnimationFrame, WebGLRenderingContext, WebGL2RenderingContext -- these callbacks run inside the browser page. */
/**
 * Performance audit (docs/perf.md): full Chromium on the GPU (channel 'chromium') at 390x664, a phone's
 * touch and DPR 3, with CDP CPU throttling standing in for a mid (4x) and a low (6x) phone.
 *
 * Scenarios:
 *   splash  splash first paint and time to interactive
 *   load    game load to the aim screen on "Fast 4G": time, transferred bytes, requests
 *   aim     the aim screen idle for 10 s
 *   throw   a normal throw with pushes
 *   launch  the last aim tap, the hit and the first 5 s: frames, the launch freeze, the air time scale
 *   ride    a throw with a creature ride on its path (?creature=cow)
 *   rideplay  a natural ride: an aim that meets a rideable creature on today's field, no hook (not in the default set)
 *   dragon  a throw with the dragon on its path (?dragon)
 *           Both hooks place the creature or dragon by simulating at the release (a long task there), and the changed
 *           field makes the local fake's replay check heavier at the stop: read their frames in flight, not those two.
 *   far     the `beyond` demo: past 2000 m into the far zones and the Beyond loop
 *   combo   x12 combo peak (__moe.forceCombo(12)) for 6 s
 *   sky     a sky-band demo (--sky-demo, default sky-stream: geese and a tail-wind stream)
 *   ember   a throw on an Ember day (--ember-day, ?day= in a VITE_PERF build)
 *   themes  one throw on each of --days (theme days; not in the default set)
 *   glide   the long glide to rest: the slide, the ending, the stop and the end card
 *   leak    15 throws in a row: JS heap (after GC), texture memory, DOM nodes, display objects after each
 * Each records frame time (rAF interval) median, p95, p99, long tasks over 50 ms, peak JS heap, peak texture
 * memory (level-0 RGBA bytes of all live WebGL textures, mip levels counted), and the display object count.
 *
 * Needs a server with the (window as unknown as W).__moe hook:
 *   dev:   npm run dev:local -- --port 5211
 *   build: VITE_PERF=1 npx vite build --config vite.local.config.ts --outDir ../../dist-perf --emptyOutDir
 *          npx vite preview --config vite.local.config.ts --outDir ../../dist-perf --port 5212
 * Run: npx tsx scripts/perf.ts [--url http://localhost:5211] [--only aim,throw] [--rates 4,6] [--out file.json]
 */
import { mkdtempSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { createServer, type IncomingMessage, type ServerResponse } from 'node:http';
import { createSecureServer, type Http2ServerRequest, type Http2ServerResponse } from 'node:http2';
import { tmpdir } from 'node:os';
import { extname, join, normalize } from 'node:path';
import { gzipSync } from 'node:zlib';
import { chromium, type Browser, type CDPSession, type Page } from 'playwright';
import type { InitResponse } from '../src/shared/api';
import { dateLabel, dayNumber, utcDay } from '../src/shared/days';
import { dailyMissions, evaluateMissions } from '../src/shared/missions';
import { crewPlacements, fieldForDay, publicPlacements } from '../src/shared/placements';

const argv = process.argv.slice(2);
const arg = (name: string, def: string): string => {
  const i = argv.indexOf(`--${name}`);
  return i >= 0 && argv[i + 1] !== undefined ? argv[i + 1]! : def;
};
const SERVE = arg('serve', '');
/** --h2: serve the build over HTTP/2 with TLS (a self-signed certificate), as a CDN would; else HTTP/1.1. */
const H2 = argv.includes('--h2');
/** The static server's port (--port, default 5212): agents sharing a machine each take their own. */
const PORT = Number(arg('port', '5212'));
const BASE = (SERVE !== '' ? `${H2 ? 'https' : 'http'}://localhost:${PORT}` : arg('url', 'http://localhost:5211')).replace(/\/$/, '');
const ONLY = arg('only', 'splash,load,aim,throw,far,combo,leak').split(',');
const RATES = arg('rates', '4,6').split(',').map(Number);
const OUT = arg('out', '');
const LEAK_THROWS = Number(arg('throws', '15'));
const LOAD_RUNS = Number(arg('load-runs', '3'));
/** --profile: CPU-profile each recorded window and print the functions with the most self time. */
const PROFILE = argv.includes('--profile');
/** --view WxH: the viewport (default a phone, 390x664). */
/** --incl N: how many functions the profile's inclusive table lists (default 40). */
const INCL_TOP = Number(arg('incl', '40'));
/** --query k=v&...: added to every game URL. */
const EXTRA_QUERY = arg('query', '');
/** --dpr N: the device pixel ratio (default 3). */
const DPR = Number(arg('dpr', '3'));
/** The day the `ember` scenario plays (?day=, honoured by a VITE_PERF build): the Ember Foothills are its 5th zone. */
const EMBER_DAY = arg('ember-day', '2026-11-22');
/** The demo the `sky` scenario plays: a climb into the sky bands (geese, a tail-wind stream). */
const SKY_DEMO = arg('sky-demo', 'sky-stream');
/** The days the `themes` scenario throws on, one throw each (theme days, docs/themes.md; 2026-11-21 is slot 0). */
const THEME_DAYS = arg('days', '2026-11-20,2026-11-21,2026-11-23,2026-11-28,2026-12-02,2026-12-03,2026-12-05,2026-12-10').split(',');
/**
 * --reddit (load3): the Reddit path. The page gets a Devvit context with a post and a user (so the game picks the
 * server api) and the static server answers /api/init with a canned answer: today's field with the catapult crew's
 * bombs, no throws yet. The field is then built in the worker (fieldEarly.ts), as inside Reddit; without it the local
 * stand-in builds fields on the main thread, work that a real load never does.
 */
const REDDIT = argv.includes('--reddit');
/** --reddit-day YYYY-MM-DD (perf12): the day the canned init answers with (default today), e.g. a day from EARLY_SINCE. */
const REDDIT_DAY = arg('reddit-day', '');
function cannedInit(): string {
  const day = REDDIT_DAY !== '' ? REDDIT_DAY : utcDay(new Date());
  const placements = publicPlacements(crewPlacements(day, fieldForDay(day, [])));
  const r: InitResponse = {
    day, dayNumber: dayNumber(day), dateLabel: dateLabel(day), postKind: 'daily',
    user: { loggedIn: true, id: 't2_perf', name: 'perf_user' },
    throws: [], throwsLeft: 5, best: null, streak: 3, players: 120,
    top: [{ rank: 1, name: 'sample_ann', distance: 1234, flier: 'balanced' }],
    missions: evaluateMissions(dailyMissions(day), []),
    commented: false, shared: false, serverTime: new Date().toISOString(), placements,
  };
  return JSON.stringify(r);
}
const VIEW = ((v: string) => ({ width: Number(v.split('x')[0]) || 390, height: Number(v.split('x')[1]) || 664 }))(arg('view', '390x664'));
/** DevTools' "Fast 4G" preset (Chrome 120+): 9 Mbps down, 1.5 Mbps up, 60 ms x 2.75 latency, at 90% throughput. */
const FAST_4G = { offline: false, latency: 165, downloadThroughput: (9e6 / 8) * 0.9, uploadThroughput: (1.5e6 / 8) * 0.9 };

type FrameStats = { n: number; median: number; p95: number; p99: number; worst: number; longTasks: number; longest: number };
type Row = Record<string, string | number>;

type W = Window & {
    __perf: { slowAt: { start: number; dur: number; what: string }[]; slow: string[]; t0: number; frames: number[]; longs: number[]; tex: number; texPeak: number; texTop: () => string[]; reset: () => void; renderer: string; canvas: () => number };
    __moe: {
      phase(): string;
      tap(): void;
      again(): void;
      setInput(i: { power?: number; angle?: number }): void;
      press(ms: number): void;
      charges(): number;
      motion(): { vx: number; grounded: boolean } | null;
      forceCombo(n: number): void;
      distances(): number[];
      perf(): { top: number; objects: number; tweens: number; textures: number };
      findRide(): { power: number; angle: number; kind: string; x: number } | null;
      perfDetail(): { gpu: [string, number][]; gpuTop: string[]; tex: string[]; byKind: [string, number][]; types: [string, number][] };
    };
};

/** Runs in the page before any script: frame intervals, long tasks, and live WebGL texture bytes. */
function instrument(): void {
  const p = {
    frames: [] as number[],
    slow: [] as string[],
    slowAt: [] as { start: number; dur: number; what: string }[],
    t0: 0,
    longs: [] as number[],
    tex: 0,
    texPeak: 0,
    renderer: '',
    canvas: (): number => 0,
    texTop: (): string[] => [],
    reset(): void {
      this.frames.length = 0;
      this.slow.length = 0;
      this.slowAt.length = 0;
      this.t0 = performance.now();
      this.longs.length = 0;
      this.texPeak = this.tex;
    },
  };
  (window as unknown as W).__perf = p;
  let last = 0;
  const loop = (t: number): void => {
    if (last > 0) {
      p.frames.push(t - last);
      // The slow frames, with when (ms since reset) and the game phase, for --profile.
      if (t - last > 50) {
        p.slow.push(`${Math.round(t - last)}ms@${Math.round(t - p.t0)} ${(window as unknown as { __moe?: { phase(): string; tick(): number } }).__moe?.phase() ?? ''}`);
        p.slowAt.push({ start: last - p.t0, dur: t - last, what: 'frame' });
      }
    }
    last = t;
    requestAnimationFrame(loop);
  };
  requestAnimationFrame(loop);
  try {
    new PerformanceObserver((l) => {
      for (const e of l.getEntries()) {
        p.longs.push(e.duration);
        p.slow.push(`task ${Math.round(e.duration)}ms@${Math.round(e.startTime - p.t0)} ${(window as unknown as { __moe?: { phase(): string } }).__moe?.phase() ?? ''}`);
        p.slowAt.push({ start: e.startTime - p.t0, dur: e.duration, what: 'task' });
      }
    }).observe({ type: 'longtask', buffered: true });
  } catch {
    // No long task timing.
  }
  // Canvas backing stores (a canvas texture keeps its canvas next to the WebGL copy): the live ones, by weak reference.
  const canvases: WeakRef<HTMLCanvasElement>[] = [];
  const create = document.createElement.bind(document);
  document.createElement = ((tag: string, opts?: ElementCreationOptions) => {
    const el = create(tag, opts);
    if (tag.toLowerCase() === 'canvas') canvases.push(new WeakRef(el as HTMLCanvasElement));
    return el;
  }) as typeof document.createElement;
  p.canvas = () => {
    let b = 0;
    for (const r of canvases) {
      const c = r.deref();
      if (c !== undefined) b += c.width * c.height * 4;
    }
    return b;
  };
  const sizes = new Map<WebGLTexture, number>();
  const names = new Map<WebGLTexture, string>();
  p.texTop = () => [...sizes.entries()].sort((a, b) => b[1] - a[1]).slice(0, 15).map(([t, b]) => `${(b / 1048576).toFixed(2)} MB ${names.get(t) ?? ''}`);
  const bound = new WeakMap<object, WebGLTexture | null>();
  const set = (gl: object, bytes: number, name: string, level: number): void => {
    const t = bound.get(gl);
    if (!t) return;
    // Level 0 sets the size; other levels add a third (a full mip chain is 4/3 of level 0).
    const prev = sizes.get(t) ?? 0;
    const next = level === 0 ? bytes : prev + bytes;
    p.tex += next - prev;
    sizes.set(t, next);
    if (level === 0) names.set(t, name);
    p.texPeak = Math.max(p.texPeak, p.tex);
  };
  for (const C of [WebGLRenderingContext, WebGL2RenderingContext]) {
    const proto = C.prototype as unknown as Record<string, (...a: unknown[]) => unknown>;
    const o = { tex: proto.texImage2D!, bind: proto.bindTexture!, del: proto.deleteTexture!, store: proto.texStorage2D };
    proto.bindTexture = function (this: object, ...a: unknown[]) {
      if (a[0] === 0x0de1) bound.set(this, a[1] as WebGLTexture | null);
      return o.bind.apply(this, a);
    };
    proto.texImage2D = function (this: WebGLRenderingContext, ...a: unknown[]) {
      if (p.renderer === '') {
        const ext = this.getExtension('WEBGL_debug_renderer_info');
        p.renderer = String(ext === null ? this.getParameter(this.RENDERER) : this.getParameter(ext.UNMASKED_RENDERER_WEBGL));
      }
      if (a[0] === 0x0de1) {
        let w = 0;
        let h = 0;
        let name = '';
        if (a.length >= 9 && typeof a[3] === 'number') {
          w = a[3];
          h = a[4] as number;
          name = 'buffer';
        } else {
          const s = a[a.length - 1] as { naturalWidth?: number; width?: number; naturalHeight?: number; height?: number; src?: string; constructor?: { name?: string } } | null;
          if (s !== null && typeof s === 'object') {
            w = s.naturalWidth || s.width || 0;
            h = s.naturalHeight || s.height || 0;
            name = typeof s.src === 'string' ? s.src.slice(-48) : (s.constructor?.name ?? '');
          }
        }
        set(this, w * h * 4, `${w}x${h} ${name}`, a[1] as number);
      }
      return o.tex.apply(this, a);
    };
    if (o.store !== undefined) {
      proto.texStorage2D = function (this: object, ...a: unknown[]) {
        const [, levels, , w, h] = a as number[];
        set(this, (w ?? 0) * (h ?? 0) * 4 * ((levels ?? 1) > 1 ? 4 / 3 : 1), `${w}x${h} storage`, 0);
        return o.store!.apply(this, a);
      };
    }
    proto.deleteTexture = function (this: object, ...a: unknown[]) {
      const t = a[0] as WebGLTexture;
      p.tex -= sizes.get(t) ?? 0;
      sizes.delete(t);
      names.delete(t);
      return o.del.apply(this, a);
    };
  }
}

const q = (s: number[], f: number): number => s[Math.min(s.length - 1, Math.floor(s.length * f))] ?? 0;
function stats(frames: number[], longs: number[]): FrameStats {
  const s = [...frames].sort((a, b) => a - b);
  return { n: s.length, median: q(s, 0.5), p95: q(s, 0.95), p99: q(s, 0.99), worst: s[s.length - 1] ?? 0, longTasks: longs.length, longest: Math.max(0, ...longs) };
}

const MB = (b: number): number => Math.round((b / 1048576) * 10) / 10;
const r1 = (x: number): number => Math.round(x * 10) / 10;

async function metrics(cdp: CDPSession): Promise<{ heap: number; nodes: number }> {
  const m = (await cdp.send('Performance.getMetrics')).metrics;
  const get = (n: string): number => m.find((x) => x.name === n)?.value ?? 0;
  return { heap: get('JSHeapUsedSize'), nodes: get('Nodes') };
}

async function wait(page: Page, cond: string, timeout = 30000): Promise<boolean> {
  try {
    await page.waitForFunction(cond, undefined, { timeout, polling: 100 });
    return true;
  } catch {
    return false;
  }
}

async function newPage(browser: Browser): Promise<{ page: Page; cdp: CDPSession }> {
  const ctx = await browser.newContext({ viewport: VIEW, deviceScaleFactor: DPR, isMobile: true, hasTouch: true, ignoreHTTPSErrors: H2 });
  const page = await ctx.newPage();
  // tsx keeps function names with a __name helper that the page lacks: define it first.
  await page.addInitScript({ content: `var __name = (f) => f; (${instrument.toString()})();` });
  if (REDDIT) await page.addInitScript({ content: `globalThis.devvit = { context: { postId: 't3_perf', userId: 't2_perf', username: 'perf_user', subredditName: 'ThrowTheKnight', postData: { kind: 'daily' } } };` });
  page.on('pageerror', (e) => console.log('  page error:', e.message));
  page.on('console', (m) => {
    if (m.type() === 'error') console.log('  console error:', m.text().slice(0, 200));
    // The field's own notes (fieldCache.ts: an early field still on its way is built on the main thread).
    else if (m.text().startsWith('[moe] early')) console.log('  console:', m.text().slice(0, 200));
  });
  const cdp = await ctx.newCDPSession(page);
  await cdp.send('Performance.enable');
  return { page, cdp };
}

/** Records a window: frame stats, peak heap (sampled each 500 ms), peak textures, and the largest object count. */
async function record(page: Page, cdp: CDPSession, body: () => Promise<void>): Promise<Row> {
  if (PROFILE) {
    // Starting the profiler stalls the page for 0.4 to 0.9 s at 4x (V8 logs all compiled code): start it first, so
    // the stall stays out of the frame numbers.
    await cdp.send('Profiler.enable');
    await cdp.send('Profiler.setSamplingInterval', { interval: 500 });
    await cdp.send('Profiler.start');
    await page.waitForTimeout(1500);
  }
  await page.evaluate(() => (window as unknown as W).__perf.reset());
  // A marker in the profile: a 4 ms spin in a named function, at a known page time, aligns the slow frames to samples.
  const syncAt = PROFILE
    ? Number(await page.evaluate('(() => { const at = performance.now() - window.__perf.t0; (function perfSyncMarker() { const t = performance.now(); while (performance.now() - t < 4); })(); return at; })()'))
    : 0;
  let heapPeak = 0;
  let objPeak = 0;
  let canvasPeak = 0;
  let on = true;
  const sampler = (async () => {
    while (on) {
      heapPeak = Math.max(heapPeak, (await metrics(cdp)).heap);
      objPeak = Math.max(objPeak, await page.evaluate(() => (window as unknown as W).__moe?.perf?.().objects ?? 0).catch(() => 0));
      canvasPeak = Math.max(canvasPeak, await page.evaluate(() => (window as unknown as W).__perf.canvas()).catch(() => 0));
      await page.waitForTimeout(500);
    }
  })();
  await body();
  on = false;
  await sampler;
  if (PROFILE) {
    const prof = (await cdp.send('Profiler.stop')).profile as Profile;
    printProfile(prof);
    printSlow(prof, syncAt, await page.evaluate(() => (window as unknown as W).__perf.slowAt));
    console.log(`  slow frames: ${(await page.evaluate(() => (window as unknown as W).__perf.slow.join(', ')))}`);
  }
  const { frames, longs, texPeak } = await page.evaluate(() => ({ frames: [...(window as unknown as W).__perf.frames], longs: [...(window as unknown as W).__perf.longs], texPeak: (window as unknown as W).__perf.texPeak }));
  const st = stats(frames, longs);
  // Texture bakes inside the window over 8 ms (bake.ts measures, a DEV or VITE_PERF build): paint and upload apart.
  const bakes = await page.evaluate(() => {
    const t0 = (window as unknown as W).__perf.t0;
    return performance
      .getEntriesByType('measure')
      .filter((e) => e.name.startsWith('moe:') && e.startTime >= t0 && e.duration > 8 && e.name !== 'moe:resim')
      .map((e) => `${e.name.slice(4)} ${Math.round(e.duration)}ms@${Math.round(e.startTime - t0)}`);
  });
  if (bakes.length > 0) console.log(`  bakes over 8 ms: ${bakes.join(', ')}`);
  // The end card's re-simulations (result.ts idleSlice, perf11): slices, their sum, the longest, and the span.
  const resim = await page.evaluate(() => {
    const t0 = (window as unknown as W).__perf.t0;
    const m = performance.getEntriesByType('measure').filter((e) => e.name === 'moe:resim' && e.startTime >= t0);
    if (m.length === 0) return '';
    const sum = m.reduce((a, e) => a + e.duration, 0);
    const last = m[m.length - 1]!;
    return `${m.length} slices, ${Math.round(sum)} ms in all, longest ${Math.round(Math.max(...m.map((e) => e.duration)))} ms, over ${Math.round(last.startTime + last.duration - m[0]!.startTime)} ms from ${Math.round(m[0]!.startTime - t0)}`;
  });
  if (resim !== '') console.log(`  end card re-sims: ${resim}`);
  // Long tasks with their start (ms in the window), to line up with the bakes.
  const longAt = await page.evaluate(() => (window as unknown as W).__perf.slowAt.filter((x) => x.what === 'task').map((x) => `${Math.round(x.dur)}ms@${Math.round(x.start)}`));
  if (longAt.length > 0) console.log(`  long tasks: ${longAt.join(', ')}`);
  // The low-end guard's state at the end of the window (absent in builds before perf5).
  const ql = await page.evaluate(() => (window as unknown as { __moe?: { quality?: () => { low: boolean; upscale: number } } }).__moe?.quality?.() ?? null).catch(() => null);
  return {
    ...(ql === null ? {} : { low: ql.low ? 'yes' : 'no', upscale: ql.upscale }),
    frames: st.n,
    'median ms': r1(st.median),
    'p95 ms': r1(st.p95),
    'p99 ms': r1(st.p99),
    'worst ms': r1(st.worst),
    'long tasks': st.longTasks,
    'bakes>8ms': bakes.length,
    'longest ms': Math.round(st.longest),
    'heap MB': MB(heapPeak),
    'tex MB': MB(texPeak),
    'canvas MB': MB(canvasPeak),
    objects: objPeak,
  };
}

/** For each slow frame and long task: the functions with the most self and inclusive time inside it. */
function printSlow(p: Profile & { startTime?: number }, syncAt: number, slow: { start: number; dur: number; what: string }[]): void {
  const par = new Map<number, number>();
  for (const n of p.nodes) for (const c of n.children ?? []) par.set(c, n.id);
  const nd = new Map(p.nodes.map((n) => [n.id, n]));
  const name = (id: number): string => {
    const f = nd.get(id)!.callFrame;
    return `${f.functionName || '(anon)'}:${f.lineNumber + 1}`;
  };
  const stack = (id: number): number[] => {
    const out: number[] = [];
    for (let cur: number | undefined = id; cur !== undefined; cur = par.get(cur)) out.push(cur);
    return out;
  };
  let t = p.startTime ?? 0;
  const ts = p.timeDeltas.map((d) => (t += d));
  const si = p.samples.findIndex((id) => stack(id).some((x) => nd.get(x)!.callFrame.functionName === 'perfSyncMarker'));
  if (si < 0) return console.log('  (no sync marker in the profile)');
  const base = (ts[si] ?? 0) - syncAt * 1000;
  for (const sl of slow.slice(0, 12)) {
    const a = base + sl.start * 1000;
    const b = a + sl.dur * 1000;
    const self = new Map<string, number>();
    const incl = new Map<string, number>();
    p.samples.forEach((id, i) => {
      const at = ts[i] ?? 0;
      if (at < a || at > b) return;
      const d = (p.timeDeltas[i] ?? 0) / 1000;
      self.set(name(id), (self.get(name(id)) ?? 0) + d);
      const seen = new Set<string>();
      for (const x of stack(id)) {
        if (nd.get(x)!.callFrame.url === '') continue;
        const k = name(x);
        if (!seen.has(k)) incl.set(k, (incl.get(k) ?? 0) + d);
        seen.add(k);
      }
    });
    const top = (m: Map<string, number>, n: number): string => [...m.entries()].sort((x, y) => y[1] - x[1]).slice(0, n).map(([k, v]) => `${k} ${v.toFixed(1)}`).join(', ');
    console.log(`  ${sl.what} ${Math.round(sl.dur)} ms at ${Math.round(sl.start)}: self ${top(self, 5)}\n      incl ${top(incl, 14)}`);
  }
}

type Profile = { nodes: { id: number; callFrame: { functionName: string; url: string; lineNumber: number }; children?: number[] }[]; samples: number[]; timeDeltas: number[] };

/** The 25 functions with the most self time in a CPU profile, and the heaviest single stretches (ms). */
function printProfile(p: Profile): void {
  const self = new Map<number, number>();
  p.samples.forEach((id, i) => self.set(id, (self.get(id) ?? 0) + (p.timeDeltas[i] ?? 0) / 1000));
  const byFn = new Map<string, number>();
  let total = 0;
  for (const n of p.nodes) {
    const t = self.get(n.id) ?? 0;
    total += t;
    const f = n.callFrame;
    const k = `${f.functionName || '(anon)'} ${f.url.split('/').pop()?.split('?')[0] ?? ''}:${f.lineNumber + 1}`;
    byFn.set(k, (byFn.get(k) ?? 0) + t);
  }
  console.log(`  profile: ${Math.round(total)} ms sampled`);
  for (const [k, t] of [...byFn.entries()].sort((a, b) => b[1] - a[1]).slice(0, 25)) console.log(`    ${t.toFixed(0).padStart(6)} ms  ${k}`);
  // Inclusive time per function (each function once per sample, wherever it sits on the stack): with an unminified
  // build (vite build --minify false) the game's own functions show by name, whatever file they are bundled in.
  {
    const par = new Map<number, number>();
    for (const n of p.nodes) for (const c of n.children ?? []) par.set(c, n.id);
    const nd = new Map(p.nodes.map((n) => [n.id, n]));
    const incl = new Map<string, number>();
    p.samples.forEach((id, i) => {
      const seen = new Set<string>();
      for (let cur: number | undefined = id; cur !== undefined; cur = par.get(cur)) {
        const f = nd.get(cur)!.callFrame;
        if (f.url === '') continue;
        const k = `${f.functionName || '(anon)'} ${f.url.split('/').pop()?.split('?')[0] ?? ''}:${f.lineNumber + 1}`;
        if (seen.has(k)) continue;
        seen.add(k);
        incl.set(k, (incl.get(k) ?? 0) + (p.timeDeltas[i] ?? 0) / 1000);
      }
    });
    console.log('  inclusive:');
    for (const [k, t] of [...incl.entries()].sort((x, y) => y[1] - x[1]).slice(0, INCL_TOP)) console.log(`    ${t.toFixed(0).padStart(6)} ms  ${k}`);
  }
  // Each sample charged to the game function nearest the leaf (outside Phaser and the browser): who causes the cost.
  const parent = new Map<number, number>();
  for (const n of p.nodes) for (const c of n.children ?? []) parent.set(c, n.id);
  const node = new Map(p.nodes.map((n) => [n.id, n]));
  const own = (u: string): boolean => u !== '' && !/phaser|node_modules|\/game\.js/.test(u);
  const byOwn = new Map<string, number>();
  p.samples.forEach((id, i) => {
    let cur: number | undefined = id;
    while (cur !== undefined && !own(node.get(cur)?.callFrame.url ?? '')) cur = parent.get(cur);
    if (cur === undefined) return;
    const f = node.get(cur)!.callFrame;
    const k = `${f.functionName || '(anon)'} ${f.url.split('/').pop()?.split('?')[0] ?? ''}:${f.lineNumber + 1}`;
    byOwn.set(k, (byOwn.get(k) ?? 0) + (p.timeDeltas[i] ?? 0) / 1000);
  });
  // Busy stretches (no idle sample) over 50 ms: the long tasks, each with its heaviest leaf and game functions.
  const key = (id: number): string => {
    const f = node.get(id)!.callFrame;
    return `${f.functionName || '(anon)'} ${f.url.split('/').pop()?.split('?')[0] ?? ''}:${f.lineNumber + 1}`;
  };
  const ownOf = (id: number): string => {
    let cur: number | undefined = id;
    while (cur !== undefined && !own(node.get(cur)?.callFrame.url ?? '')) cur = parent.get(cur);
    return cur === undefined ? '(phaser/browser)' : key(cur);
  };
  const stretches: { ms: number; leaf: Map<string, number>; game: Map<string, number> }[] = [];
  let curS: (typeof stretches)[number] | null = null;
  p.samples.forEach((id, i) => {
    const dt = (p.timeDeltas[i] ?? 0) / 1000;
    if (node.get(id)?.callFrame.functionName === '(idle)') {
      if (curS !== null && curS.ms > 50) stretches.push(curS);
      curS = null;
      return;
    }
    curS ??= { ms: 0, leaf: new Map(), game: new Map() };
    curS.ms += dt;
    curS.leaf.set(key(id), (curS.leaf.get(key(id)) ?? 0) + dt);
    const g = ownOf(id);
    curS.game.set(g, (curS.game.get(g) ?? 0) + dt);
  });
  const top3 = (m: Map<string, number>): string => [...m.entries()].sort((a, b) => b[1] - a[1]).slice(0, 4).map(([k, t]) => `${k} ${t.toFixed(0)}`).join(', ');
  for (const st of stretches.sort((a, b) => b.ms - a.ms).slice(0, 6)) console.log(`  busy ${st.ms.toFixed(0)} ms: leaf ${top3(st.leaf)}\n      game ${top3(st.game)}`);
  console.log('  by game function (inclusive of Phaser and browser work below it):');
  for (const [k, t] of [...byOwn.entries()].sort((a, b) => b[1] - a[1]).slice(0, 25)) console.log(`    ${t.toFixed(0).padStart(6)} ms  ${k}`);
}

async function openGame(browser: Browser, query = ''): Promise<{ page: Page; cdp: CDPSession }> {
  const g = await newPage(browser);
  // --query adds to every game URL (for example lowend=1, the low-end guard's level forced from the start).
  const q = [query.replace(/^\?/, ''), EXTRA_QUERY].filter((x) => x !== '').join('&');
  await g.page.goto(`${BASE}/game.html${q === '' ? '' : `?${q}`}`);
  if (!(await wait(g.page, "performance.getEntriesByName('moe:ready').length > 0 && window.__moe !== undefined", 60000))) throw new Error('game did not reach the aim');
  // The rest of the art loads after the first frame.
  await g.page.waitForTimeout(3000);
  // The start screen's THROW! leads to the aim (a demo has none).
  if (!query.includes('demo=') && (await g.page.locator('.st-throw').count()) > 0) {
    await g.page.click('.st-throw', { force: true });
    await g.page.waitForTimeout(1500);
  }
  return g;
}

async function throttle(cdp: CDPSession, rate: number): Promise<void> {
  await cdp.send('Emulation.setCPUThrottlingRate', { rate });
}

/** Aims and fires at fixed inputs; resolves in flight. */
async function fire(page: Page, input = { angle: 420, power: 960 }): Promise<void> {
  await page.evaluate((i) => (window as unknown as W).__moe.setInput(i), input);
  await wait(page, "window.__moe?.phase() === 'angle'", 20000);
  await page.evaluate(() => (window as unknown as W).__moe.tap());
  await wait(page, "window.__moe?.phase() === 'power'", 10000);
  await page.waitForTimeout(300);
  await page.evaluate(() => (window as unknown as W).__moe.tap());
  await wait(page, "window.__moe?.phase() === 'flight'", 10000);
}

/** Pushes each ~1.1 s while charges last, until he lands (or `maxMs`). */
/** Flies with a push each 1.1 s while charges last; returns the most theme hero touches the forecast held. */
async function flyWithPushes(page: Page, maxMs = 45000): Promise<number> {
  const t0 = Date.now();
  let heroes = 0;
  while (Date.now() - t0 < maxMs) {
    const ph = await page.evaluate(() => (window as unknown as W).__moe.phase());
    if (ph !== 'flight') break;
    const h = await page.evaluate(() => {
      const g = (window as unknown as { greybox?: { events?: () => { type: string }[] } }).greybox;
      return g?.events?.().filter((e) => e.type === 'hero').length ?? 0;
    });
    heroes = Math.max(heroes, h);
    if ((await page.evaluate(() => (window as unknown as W).__moe.charges())) > 0) await page.evaluate(() => (window as unknown as W).__moe.press(60));
    await page.waitForTimeout(1100);
  }
  return heroes;
}

// ---------- scenarios ----------

async function splash(browser: Browser, rate: number): Promise<Row> {
  const { page, cdp } = await newPage(browser);
  // The feed splash on the same "Fast 4G" link as the game load (load3).
  await cdp.send('Network.enable');
  await cdp.send('Network.emulateNetworkConditions', FAST_4G);
  await throttle(cdp, rate);
  // --query reaches the splash too (?day= picks a theme day's picture, splash.ts).
  await page.goto(`${BASE}/splash.html${EXTRA_QUERY !== '' ? `?${EXTRA_QUERY}` : ''}`);
  await page.waitForTimeout(5000);
  const r = await page.evaluate(() => {
    const fcp = performance.getEntriesByName('first-contentful-paint')[0]?.startTime ?? -1;
    const nav = performance.getEntriesByType('navigation')[0] as PerformanceNavigationTiming | undefined;
    const lt = (performance.getEntriesByType('longtask') as PerformanceEntry[]).map((e) => e.startTime + e.duration);
    // moe:splash-drawn: the first frame of the full picture (atlas and land drawn), splash.ts.
    const drawn = performance.getEntriesByName('moe:splash-drawn')[0]?.startTime ?? -1;
    return { fcp, drawn, dcl: nav?.domContentLoadedEventEnd ?? -1, lastLong: Math.max(0, ...lt), longs: (window as unknown as W).__perf.longs.length };
  });
  // Time to interactive (simplified): after DOMContentLoaded and the last long task of the first 5 s.
  const tti = Math.max(r.dcl, r.lastLong);
  const f = await record(page, cdp, () => page.waitForTimeout(3000));
  await page.context().close();
  return { 'FCP ms': Math.round(r.fcp), 'drawn ms': Math.round(r.drawn), 'TTI ms': Math.round(tti), 'load long tasks': r.longs, 'idle median ms': f['median ms']!, 'idle p95 ms': f['p95 ms']!, 'heap MB': f['heap MB']!, 'tex MB': f['tex MB']! };
}

async function load(browser: Browser, rate: number, net: boolean): Promise<Row> {
  const { page, cdp } = await newPage(browser);
  await cdp.send('Network.enable');
  if (net) await cdp.send('Network.emulateNetworkConditions', FAST_4G);
  await throttle(cdp, rate);
  let bytes = 0;
  let reqs = 0;
  cdp.on('Network.loadingFinished', (e) => {
    bytes += e.encodedDataLength;
    reqs++;
  });
  if (PROFILE) {
    await cdp.send('Profiler.enable');
    await cdp.send('Profiler.setSamplingInterval', { interval: 500 });
    await cdp.send('Profiler.start');
  }
  const t0 = Date.now();
  await page.goto(`${BASE}/game.html`);
  await wait(page, "performance.getEntriesByName('moe:ready').length > 0", 90000);
  if (PROFILE) {
    const prof = (await cdp.send('Profiler.stop')).profile as Profile;
    // PERF_PROFILE_OUT=file.json keeps the raw load profile (open it in DevTools' Performance panel).
    if (process.env.PERF_PROFILE_OUT) writeFileSync(process.env.PERF_PROFILE_OUT, JSON.stringify(prof));
    printProfile(prof);
  }
  const readyBytes = bytes;
  const readyReqs = reqs;
  const ready = await page.evaluate(() => performance.getEntriesByName('moe:ready')[0]?.startTime ?? -1);
  // Long tasks that start before the aim's first frame (load3): count and the longest.
  const longs = await page.evaluate((r) => (window as unknown as W).__perf.slowAt.filter((e) => e.what === 'task' && e.start < r).map((e) => Math.round(e.dur)), ready);
  // The timeline to the aim: the script's arrival, the first and last image started before the aim, and their bytes.
  const tl = await page.evaluate((r) => {
    const res = performance.getEntriesByType('resource') as PerformanceResourceTiming[];
    const js = res.filter((e) => /\.js(\?|$)/.test(e.name));
    const img = res.filter((e) => /\.png(\?|$)/.test(e.name) && e.startTime < r);
    return {
      jsEnd: Math.max(0, ...js.map((e) => e.responseEnd)),
      imgFirst: Math.min(1e9, ...img.map((e) => e.startTime)),
      imgEnd: Math.max(0, ...img.map((e) => e.responseEnd)),
      imgN: img.length,
      imgKB: img.reduce((a, e) => a + e.decodedBodySize, 0) / 1024,
      jsKB: js.reduce((a, e) => a + e.encodedBodySize, 0) / 1024,
    };
  }, ready);
  if (process.env.PERF_LOAD_DETAIL) {
    const rows = await page.evaluate((r) => (performance.getEntriesByType('resource') as PerformanceResourceTiming[]).filter((e) => e.startTime < r).map((e) => `${Math.round(e.startTime)}-${Math.round(e.responseEnd)} ${Math.round(e.encodedBodySize / 1024)}KB ${e.name.split('/').pop()}`), ready);
    const marks = await page.evaluate(() => performance.getEntriesByType('mark').map((m) => `${m.name}@${Math.round(m.startTime)}`).join(' '));
    console.log(`  ${marks}\n  ${rows.join('\n  ')}`);
  }
  // What loads after the first frame (the rest of the art and the landscape tiles).
  await page.waitForTimeout(8000);
  // perf12: the field worker's field and its first gold band, from the ask (fieldEarly.ts), and any throw band asked of
  // the band worker (band.ts).
  const workerMs = await page.evaluate(() => ['moe:field-worker', 'moe:band-early', 'moe:band'].map((n) => Math.round(performance.getEntriesByName(n)[0]?.duration ?? -1)));
  // Long tasks in the 5 s after the aim's first frame, while the start screen waits for a tap (load3).
  const after = await page.evaluate((r) => (window as unknown as W).__perf.slowAt.filter((e) => e.what === 'task' && e.start >= r && e.start < r + 5000).map((e) => Math.round(e.dur)), ready);
  const m = await metrics(cdp);
  const tex = await page.evaluate(() => (window as unknown as W).__perf.tex);
  const canvas = await page.evaluate(() => (window as unknown as W).__perf.canvas());
  await page.context().close();
  return {
    'ready ms': Math.round(ready),
    'long tasks before ready': longs.length,
    'longest before ready ms': Math.max(0, ...longs),
    'long tasks list': longs.join('/'),
    'tasks 5 s after': after.join('/'),
    'field worker ms': workerMs[0]!,
    'early band ms': workerMs[1]!,
    'band worker ms': workerMs[2]!,
    wall: Date.now() - t0,
    'js end ms': Math.round(tl.jsEnd),
    'js KB (wire)': Math.round(tl.jsKB),
    'first img ms': Math.round(tl.imgFirst),
    'imgs end ms': Math.round(tl.imgEnd),
    'imgs before ready': tl.imgN,
    'img KB before ready': Math.round(tl.imgKB),
    'KB to ready': Math.round(readyBytes / 1024),
    'requests to ready': readyReqs,
    'KB after 8 s': Math.round(bytes / 1024),
    'requests after 8 s': reqs,
    'heap MB': MB(m.heap),
    'tex MB': MB(tex),
    'canvas MB': MB(canvas),
  };
}

async function aim(browser: Browser, rate: number): Promise<Row> {
  const { page, cdp } = await openGame(browser);
  await throttle(cdp, rate);
  const r = await record(page, cdp, () => page.waitForTimeout(10000));
  await page.context().close();
  return r;
}

async function throwOnce(browser: Browser, rate: number, query = ''): Promise<Row> {
  const { page, cdp } = await openGame(browser, query);
  await throttle(cdp, rate);
  let heroes = 0;
  const r = await record(page, cdp, async () => {
    await fire(page);
    heroes = await flyWithPushes(page);
    // The stop and the end card (its build was the throw's last long task, perf3).
    await page.waitForTimeout(3500);
  });
  const d = await page.evaluate(() => (window as unknown as W).__moe.distances());
  await page.context().close();
  return { ...r, 'distance m': Math.round(d[d.length - 1] ?? -1), heroes };
}

/**
 * A natural ride: an aim found on today's real field (__moe.findRide, before the measured window) whose throw meets a
 * rideable creature, fired with no hook and no pushes, so the ride is measured as a player gets it.
 */
async function rideNatural(browser: Browser, rate: number): Promise<Row> {
  const { page, cdp } = await openGame(browser);
  const aim = await page.evaluate(() => (window as unknown as W).__moe.findRide());
  if (aim === null) {
    await page.context().close();
    return { note: 'no aim meets a ride today' };
  }
  await throttle(cdp, rate);
  const r = await record(page, cdp, async () => {
    await fire(page, { angle: aim.angle, power: aim.power });
    await wait(page, "window.__moe?.phase() !== 'flight'", 90000);
    await page.waitForTimeout(3500);
  });
  const d = await page.evaluate(() => (window as unknown as W).__moe.distances());
  await page.context().close();
  return { ...r, 'distance m': Math.round(d[d.length - 1] ?? -1), ride: `${aim.kind} at ${aim.x} m` };
}

/**
 * The launch: the aim's last tap, the hit, and the first 5 s of flight. Besides the frame stats: the launch hit-stop
 * (real ms with the sim frozen after the release), the median presentation time scale in the air from 0.5 to 3 s,
 * and the sim seconds played in the first 3 real seconds (how fast the launch looks).
 */
async function launch(browser: Browser, rate: number): Promise<Row> {
  const { page, cdp } = await openGame(browser);
  // A returning player's launch: no tutorial slow motion (--tutorial keeps the first-ever throw).
  if (!argv.includes('--tutorial')) {
    await page.evaluate(() => localStorage.setItem('moe:tutorial', 'done'));
    await page.reload();
    await wait(page, "performance.getEntriesByName('moe:ready').length > 0 && window.__moe !== undefined", 60000);
    await page.waitForTimeout(3000);
    if ((await page.locator('.st-throw').count()) > 0) {
      await page.click('.st-throw', { force: true });
      await page.waitForTimeout(1500);
    }
  }
  await throttle(cdp, rate);
  let probe: { stop: number; scale: number; sim3: number } = { stop: -1, scale: -1, sim3: -1 };
  const r = await record(page, cdp, async () => {
    await fire(page);
    probe = await page.evaluate(async () => {
      const moe = (window as unknown as { __moe: { simState: () => { state: { tick: number; grounded: boolean }; timeScale: number } | null } }).__moe;
      const t0 = performance.now();
      const rows: { t: number; tick: number; ts: number; g: boolean }[] = [];
      while (performance.now() - t0 < 5000) {
        await new Promise((res) => requestAnimationFrame(res));
        const st = moe.simState();
        if (st === null) break;
        rows.push({ t: performance.now() - t0, tick: st.state.tick, ts: st.timeScale, g: st.state.grounded });
      }
      const firstMove = rows.find((x) => x.tick > 0);
      const air = rows.filter((x) => x.t > 500 && x.t < 3000 && !x.g).map((x) => x.ts).sort((a, b) => a - b);
      const at3 = rows.filter((x) => x.t <= 3000).at(-1);
      return { stop: firstMove?.t ?? -1, scale: air[Math.floor(air.length / 2)] ?? -1, sim3: (at3?.tick ?? 0) / 120 };
    });
  });
  await page.context().close();
  return { ...r, 'launch freeze ms': Math.round(probe.stop), 'air scale 0.5-3 s': Number(probe.scale.toFixed(2)), 'sim s in 3 s': Number(probe.sim3.toFixed(2)) };
}

/** A sky-band throw: the SKY_DEMO record (the geese band and a tail-wind stream) from the hammer to the stop. */
async function sky(browser: Browser, rate: number): Promise<Row> {
  const { page, cdp } = await openGame(browser, `?demo=${SKY_DEMO}`);
  await throttle(cdp, rate);
  const r = await record(page, cdp, async () => {
    await wait(page, "window.__moe?.phase() === 'landed' || window.__moe?.phase() === 'result'", 240000);
  });
  const d = await page.evaluate(() => (window as unknown as W).__moe.distances());
  await page.context().close();
  return { ...r, 'distance m': Math.round(d[d.length - 1] ?? -1), demo: SKY_DEMO };
}

/**
 * The long glide to rest: a throw with pushes until he is on the ground for good (1 s with no air), then the measured
 * window is the slide, the ending (zoom, vignette, slow motion), the stop and the end card.
 */
async function glide(browser: Browser, rate: number): Promise<Row> {
  const { page, cdp } = await openGame(browser);
  await throttle(cdp, rate);
  await fire(page);
  let groundSince = -1;
  const t0 = Date.now();
  while (Date.now() - t0 < 90000) {
    const m = await page.evaluate(() => (window as unknown as W).__moe.motion());
    if (m === null) break;
    if (!m.grounded) groundSince = -1;
    else if (groundSince < 0) groundSince = Date.now();
    else if (Date.now() - groundSince > 1000) break;
    if (!m.grounded && (await page.evaluate(() => (window as unknown as W).__moe.charges())) > 0 && Date.now() % 1100 < 120) await page.evaluate(() => (window as unknown as W).__moe.press(60));
    await page.waitForTimeout(100);
  }
  const t1 = Date.now();
  const r = await record(page, cdp, async () => {
    await wait(page, "window.__moe?.phase() !== 'flight'", 90000);
    await page.waitForTimeout(3500);
  });
  const d = await page.evaluate(() => (window as unknown as W).__moe.distances());
  await page.context().close();
  return { ...r, 'distance m': Math.round(d[d.length - 1] ?? -1), 'glide s': r1((Date.now() - t1 - 3500) / 1000) };
}

/**
 * The stop alone (with --profile, the profile covers only it): a throw with pushes until he is on the ground for good,
 * then the window runs from 1.5 s before the stop to 2.5 s after it (the end card, the stop party, the score).
 */
async function stopMoment(browser: Browser, rate: number): Promise<Row> {
  const { page, cdp } = await openGame(browser);
  await throttle(cdp, rate);
  await fire(page);
  await page.waitForTimeout(1500);
  await wait(page, "window.__moe?.phase() !== 'flight' || (window.__moe.motion() !== null && window.__moe.motion().grounded && Math.abs(window.__moe.motion().vx) < 4)", 90000);
  const r = await record(page, cdp, async () => {
    await wait(page, "window.__moe?.phase() !== 'flight'", 90000);
    await page.waitForTimeout(2500);
  });
  await page.context().close();
  return r;
}

/** The largest live textures at the aim and after the far demo (not in the default set: run with --only top). */
async function top(browser: Browser): Promise<void> {
  const { page } = await openGame(browser, '?demo=beyond');
  const show = async (when: string): Promise<void> => {
    const t = await page.evaluate(() => ({ canvas: (window as unknown as W).__perf.canvas(), tex: (window as unknown as W).__perf.tex, peak: (window as unknown as W).__perf.texPeak, top: (window as unknown as W).__perf.texTop(), pf: (window as unknown as W).__moe.perf() }));
    const d = await page.evaluate(() => (window as unknown as W).__moe.perfDetail());
    console.log(`${when}: canvases ${MB(t.canvas)} MB, live ${MB(t.tex)} MB, peak ${MB(t.peak)} MB, ${JSON.stringify(t.pf)}\n  ${t.top.join('\n  ')}`);
    console.log(`  MB by kind: ${d.byKind.map(([k, v]) => `${k} ${v.toFixed(1)}`).join(', ')}`);
    console.log(`  GPU MB by kind (Phaser sources with a WebGL copy): ${d.gpu.map(([k, v]) => `${k} ${v}`).join(', ')}`);
    console.log(`  GPU top: ${d.gpuTop.join(', ')}`);
  };
  await show('start');
  await wait(page, "window.__moe?.phase() === 'landed' || window.__moe?.phase() === 'result'", 240000);
  await show('after the far demo');
  await page.context().close();
}

/**
 * The texture peak of one throw on each of --days (--only texpeak): GPU MB by kind and the largest textures, sampled
 * each 250 ms in flight, printed for the sample with the most live GPU bytes.
 */
async function texPeak(browser: Browser, rate: number): Promise<void> {
  for (const day of THEME_DAYS) {
    const { page, cdp } = await openGame(browser, `?day=${day}`);
    await throttle(cdp, rate);
    let best = { tex: 0, at: 0, d: null as null | ReturnType<W['__moe']['perfDetail']> };
    let done = false;
    const t0 = Date.now();
    const sampler = (async () => {
      while (!done) {
        const s = await page.evaluate(() => ({ tex: (window as unknown as W).__perf.tex, d: (window as unknown as W).__moe.perfDetail() })).catch(() => null);
        if (s !== null && s.tex > best.tex) best = { tex: s.tex, at: Date.now() - t0, d: s.d };
        await page.waitForTimeout(250);
      }
    })();
    await fire(page);
    await flyWithPushes(page);
    await page.waitForTimeout(3500);
    done = true;
    await sampler;
    const peak = await page.evaluate(() => (window as unknown as W).__perf.texPeak);
    console.log(`${day}: peak ${MB(peak)} MB, best sample ${MB(best.tex)} MB at ${best.at} ms`);
    if (best.d !== null) {
      console.log(`  GPU MB by kind: ${best.d.gpu.map(([k, v]) => `${k} ${v}`).join(', ')}`);
      console.log(`  GPU top: ${best.d.gpuTop.join(', ')}`);
    }
    await page.context().close();
  }
}

async function far(browser: Browser, rate: number): Promise<Row> {
  // PERF_FAR_DEMO plays another demo (sky-high: a climb through every altitude band to the edge of space).
  const { page, cdp } = await openGame(browser, `?demo=${process.env.PERF_FAR_DEMO ?? 'beyond'}`);
  await throttle(cdp, rate);
  const r = await record(page, cdp, async () => {
    await wait(page, "window.__moe?.phase() === 'landed' || window.__moe?.phase() === 'result'", 240000);
  });
  const d = await page.evaluate(() => (window as unknown as W).__moe.distances());
  await page.context().close();
  return { ...r, 'distance m': Math.round(d[d.length - 1] ?? -1) };
}

async function combo(browser: Browser, rate: number): Promise<Row> {
  const { page, cdp } = await openGame(browser);
  await throttle(cdp, rate);
  await fire(page);
  await page.waitForTimeout(800);
  const r = await record(page, cdp, async () => {
    for (const n of [10, 11, 12]) {
      await page.evaluate((c) => (window as unknown as W).__moe.forceCombo(c), n);
      await page.waitForTimeout(1500);
    }
    await page.waitForTimeout(2500);
  });
  await page.context().close();
  return r;
}

async function leak(browser: Browser, rate: number): Promise<Row[]> {
  const { page, cdp } = await openGame(browser);
  await throttle(cdp, rate);
  await cdp.send('HeapProfiler.enable');
  const rows: Row[] = [];
  for (let i = 1; i <= LEAK_THROWS; i++) {
    await page.evaluate(() => (window as unknown as W).__perf.reset());
    await fire(page, { angle: 380 + (i % 4) * 30, power: 900 + (i % 3) * 30 });
    await flyWithPushes(page, 60000);
    await wait(page, "window.__moe?.phase() !== 'flight'", 60000);
    await page.waitForTimeout(2500);
    await cdp.send('HeapProfiler.collectGarbage');
    const m = await metrics(cdp);
    const { frames, longs, tex, canvas } = await page.evaluate(() => ({ frames: [...(window as unknown as W).__perf.frames], longs: [...(window as unknown as W).__perf.longs], tex: (window as unknown as W).__perf.tex, canvas: (window as unknown as W).__perf.canvas() }));
    const st = stats(frames, longs);
    const pf = await page.evaluate(() => (window as unknown as W).__moe.perf());
    const d = await page.evaluate(() => (window as unknown as W).__moe.distances());
    const ql = await page.evaluate(() => (window as unknown as { __moe?: { quality?: () => { low: boolean } } }).__moe?.quality?.() ?? null).catch(() => null);
    rows.push({ throw: i, 'distance m': Math.round(d[d.length - 1] ?? -1), 'p95 ms': r1(st.p95), 'worst ms': r1(st.worst), 'long tasks': st.longTasks, low: ql === null ? '?' : ql.low ? 'yes' : 'no', 'heap MB': MB(m.heap), 'tex MB': MB(tex), 'canvas MB': MB(canvas), nodes: m.nodes, objects: pf.objects, top: pf.top, tweens: pf.tweens, textures: pf.textures });
    console.log('  ', JSON.stringify(rows[rows.length - 1]));
    // Next throw: the end card's main step, or Practice after the day's last scored throw.
    const ph = await page.evaluate(() => (window as unknown as W).__moe.phase());
    if (ph === 'landed') {
      // perf12: Throw again to the aim drawn (the second frame after the tap), and the long tasks in the 2 s after it
      // (the next throw's field, its gold band, the ghost).
      await page.evaluate(() => (window as unknown as W).__perf.reset());
      // --profile: the again window's CPU profile, printed when it holds a task over 200 ms.
      if (PROFILE) {
        await cdp.send('Profiler.enable');
        await cdp.send('Profiler.setSamplingInterval', { interval: 500 });
        await cdp.send('Profiler.start');
      }
      const ms = await page.evaluate(
        () =>
          new Promise<number>((done) => {
            const t0 = performance.now();
            (window as unknown as W).__moe.again();
            requestAnimationFrame(() => requestAnimationFrame(() => done(performance.now() - t0)));
          })
      );
      await page.waitForTimeout(2000);
      const al = await page.evaluate(() => [...(window as unknown as W).__perf.longs]);
      if (PROFILE) {
        const prof = (await cdp.send('Profiler.stop')).profile as Profile;
        if (al.some((x) => x > 200)) printProfile(prof);
      }
      const bw = await page.evaluate(() => performance.getEntriesByName('moe:band').map((e) => Math.round(e.duration)));
      const row = rows[rows.length - 1]!;
      row['again ms'] = r1(ms);
      row['again long tasks'] = al.length === 0 ? '-' : al.map((x) => Math.round(x)).join('/');
      row['band worker ms'] = bw.length === 0 ? '-' : String(bw[bw.length - 1]);
      console.log('   again', row['again ms'], 'ms, long tasks', row['again long tasks']);
    } else if (ph === 'result') {
      const b = page.getByRole('button', { name: /practi/i }).first();
      if ((await b.count()) > 0) await b.click({ force: true });
      else await page.keyboard.press('Space');
    }
    if (ph !== 'landed') await page.waitForTimeout(500);
  }
  await page.context().close();
  return rows;
}

function table(title: string, rows: Row[]): void {
  console.log(`\n## ${title}`);
  if (rows.length === 0) return;
  const cols = Object.keys(rows[0]!);
  console.log(`| ${cols.join(' | ')} |`);
  console.log(`| ${cols.map(() => '---').join(' | ')} |`);
  for (const r of rows) console.log(`| ${cols.map((c) => String(r[c] ?? '')).join(' | ')} |`);
}

const TYPES: Record<string, string> = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.png': 'image/png', '.ttf': 'font/ttf', '.woff': 'font/woff', '.woff2': 'font/woff2', '.map': 'application/json' };

/** A static server for a production build on port PORT (5212 by default): text gzipped (as a CDN would), /api answers 404 (the offline path). */
function serve(dir: string): () => void {
  const init = REDDIT ? cannedInit() : '';
  const handler = (req: IncomingMessage | Http2ServerRequest, res: ServerResponse | Http2ServerResponse): void => {
    if (REDDIT && (req.url ?? '').split('?')[0] === '/api/init') {
      // As a server would: after about one round trip of work (the network profile adds its own latency).
      res.setHeader('content-type', 'application/json');
      setTimeout(() => res.end(init), 30);
      return;
    }
    const path = normalize(decodeURIComponent((req.url ?? '/').split('?')[0] ?? '/'));
    const file = join(dir, path === '/' ? 'game.html' : path);
    try {
      if (!file.startsWith(normalize(dir)) || !statSync(file).isFile()) throw new Error('none');
      const type = TYPES[extname(file)] ?? 'application/octet-stream';
      let body = readFileSync(file);
      res.setHeader('content-type', type);
      // Cacheable like a CDN's files; each scenario opens a new browser context, so every load is cold.
      res.setHeader('cache-control', 'public, max-age=3600');
      if (/^(text|application\/json)/.test(type) && /gzip/.test(String(req.headers['accept-encoding']))) {
        body = gzipSync(body);
        res.setHeader('content-encoding', 'gzip');
      }
      res.end(body);
    } catch {
      res.statusCode = 404;
      res.end('{}');
    }
  };
  let server: { listen(port: number): unknown; close(): unknown };
  if (H2) {
    const dirTmp = mkdtempSync(join(tmpdir(), 'perf-tls-'));
    execFileSync('openssl', ['req', '-x509', '-newkey', 'rsa:2048', '-nodes', '-keyout', join(dirTmp, 'key.pem'), '-out', join(dirTmp, 'cert.pem'), '-days', '2', '-subj', '/CN=localhost'], { stdio: 'ignore' });
    server = createSecureServer({ key: readFileSync(join(dirTmp, 'key.pem')), cert: readFileSync(join(dirTmp, 'cert.pem')), allowHTTP1: true }, handler as never);
  } else server = createServer(handler as never);
  server.listen(PORT);
  return () => server.close();
}

async function main(): Promise<void> {
  const stop = SERVE !== '' ? serve(SERVE) : () => {};
  const browser = await chromium.launch({ channel: 'chromium', headless: true, args: ['--enable-gpu', '--ignore-gpu-blocklist', '--use-angle=metal', '--enable-precise-memory-info', ...(H2 ? ['--ignore-certificate-errors'] : [])] });
  const out: Record<string, Row[]> = {};
  const add = (k: string, r: Row): void => {
    (out[k] ??= []).push(r);
    console.log(`${k}: ${JSON.stringify(r)}`);
  };
  {
    const { page } = await newPage(browser);
    // --query reaches the splash too (?day= picks a theme day's picture, splash.ts).
  await page.goto(`${BASE}/splash.html${EXTRA_QUERY !== '' ? `?${EXTRA_QUERY}` : ''}`);
    await page.waitForTimeout(500);
    const gl = await page.evaluate(() => {
      const c = document.createElement('canvas').getContext('webgl');
      const e = c?.getExtension('WEBGL_debug_renderer_info');
      return c && e ? String(c.getParameter(e.UNMASKED_RENDERER_WEBGL)) : 'none';
    });
    console.log(`renderer: ${gl}; url ${BASE}`);
    await page.context().close();
  }
  if (ONLY.includes('top')) await top(browser);
  for (const rate of RATES) {
    const tag = `${rate}x`;
    if (ONLY.includes('splash')) {
      const runs: Row[] = [];
      for (let i = 0; i < LOAD_RUNS; i++) runs.push(await splash(browser, rate));
      runs.sort((x, y) => Number(x['drawn ms']) - Number(y['drawn ms']));
      add('splash', { cpu: tag, net: 'Fast 4G', runs: LOAD_RUNS, ...runs[Math.floor(LOAD_RUNS / 2)]!, 'FCP all': runs.map((r) => r['FCP ms']).join('/'), 'drawn all': runs.map((r) => r['drawn ms']).join('/') });
    }
    if (ONLY.includes('load')) {
      // Load times vary run to run: the median of LOAD_RUNS cold loads (by time to the aim).
      const runs: Row[] = [];
      for (let i = 0; i < LOAD_RUNS; i++) runs.push(await load(browser, rate, true));
      runs.sort((x, y) => Number(x['ready ms']) - Number(y['ready ms']));
      add('load', { cpu: tag, net: 'Fast 4G', runs: LOAD_RUNS, ...runs[Math.floor(LOAD_RUNS / 2)]!, 'ready min-max': `${runs[0]!['ready ms']}-${runs[LOAD_RUNS - 1]!['ready ms']}` });
    }
    if (ONLY.includes('aim')) add('aim', { cpu: tag, ...(await aim(browser, rate)) });
    if (ONLY.includes('throw')) add('throw', { cpu: tag, ...(await throwOnce(browser, rate)) });
    // A throw with a creature ride on its path, and one with the dragon (dev hooks, also in a VITE_PERF build).
    if (ONLY.includes('ride')) add('ride', { cpu: tag, ...(await throwOnce(browser, rate, '?creature=cow')) });
    if (ONLY.includes('rideplay')) add('rideplay', { cpu: tag, ...(await rideNatural(browser, rate)) });
    if (ONLY.includes('dragon')) add('dragon', { cpu: tag, ...(await throwOnce(browser, rate, '?dragon')) });
    if (ONLY.includes('launch')) add('launch', { cpu: tag, ...(await launch(browser, rate)) });
    if (ONLY.includes('sky')) add('sky', { cpu: tag, ...(await sky(browser, rate)) });
    if (ONLY.includes('ember')) add('ember', { cpu: tag, ...(await throwOnce(browser, rate, `?day=${EMBER_DAY}`)) });
    if (ONLY.includes('themes')) for (const day of THEME_DAYS) add('themes', { cpu: tag, day, ...(await throwOnce(browser, rate, `?day=${day}`)) });
    if (ONLY.includes('texpeak')) await texPeak(browser, rate);
    if (ONLY.includes('glide')) add('glide', { cpu: tag, ...(await glide(browser, rate)) });
    if (ONLY.includes('stop')) add('stop', { cpu: tag, ...(await stopMoment(browser, rate)) });
    if (ONLY.includes('far')) add('far', { cpu: tag, ...(await far(browser, rate)) });
    if (ONLY.includes('combo')) add('combo', { cpu: tag, ...(await combo(browser, rate)) });
  }
  if (ONLY.includes('leak')) out.leak = await leak(browser, RATES[0] ?? 4);
  await browser.close();
  stop();
  for (const [k, rows] of Object.entries(out)) table(k, rows);
  if (OUT !== '') writeFileSync(OUT, JSON.stringify(out, null, 2));
}

void main();
