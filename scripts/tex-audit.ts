/* global window, document -- these callbacks run inside the browser page. */
/**
 * Texture audit in full Chromium on the GPU (Playwright channel 'chromium'):
 * logs the WebGL renderer and MAX_TEXTURE_SIZE, every texture upload wider or
 * taller than PHONE_LIMIT, every WebGL error in the console, the time to the
 * first interactive aim frame, and the peak of live texture memory (level-0
 * RGBA bytes of all live textures) over the `far` demo.
 * Needs a server: npm run dev:local -- --port 5186 (or a served build).
 * Run: npx tsx scripts/tex-audit.ts [url] [--slow]   (default http://localhost:5186/game.html)
 * Exits 1 when any upload exceeds PHONE_LIMIT or a WebGL error shows.
 */
import { chromium } from 'playwright';

const URL = process.argv.slice(2).find((a) => !a.startsWith('--')) ?? 'http://localhost:5186/game.html';
/** The texture size every phone GPU supports. */
const PHONE_LIMIT = 4096;
/** How long the far demo runs, for a build with no dev hook (ms). */
const FAR_DEMO_MS = 40000;

type Audit = { renderer: string; max: number; over: string[]; live: number; peak: number; uploads: number; top(): string[] };

declare global {
  interface Window {
    __texAudit: Audit;
  }
}

/** Runs in the page before any script: wraps the WebGL texture calls. */
function instrument(limit: number): void {
  const names = new Map<WebGLTexture, string>();
  const sizes = new Map<WebGLTexture, number>();
  const a: Audit = {
    renderer: '',
    max: 0,
    over: [],
    live: 0,
    peak: 0,
    uploads: 0,
    // The largest live textures, by level-0 bytes.
    top: () => [...sizes.entries()].sort((x, y) => y[1] - x[1]).slice(0, 12).map(([t, b]) => `${(b / 1048576).toFixed(1)} MB ${names.get(t) ?? ''}`),
  };
  window.__texAudit = a;
  const bound = new WeakMap<object, WebGLTexture | null>();
  const dims = (args: unknown[]): [number, number] | null => {
    // texImage2D(target, level, internalformat, width, height, border, format, type, pixels) or (target, level, internalformat, format, type, source).
    if (args.length >= 9 && typeof args[3] === 'number') return [args[3], args[4] as number];
    const s = args[args.length - 1] as { naturalWidth?: number; width?: number; videoWidth?: number; naturalHeight?: number; height?: number } | null;
    if (s === null || typeof s !== 'object') return null;
    return [s.naturalWidth || s.videoWidth || s.width || 0, s.naturalHeight || s.height || 0];
  };
  for (const C of [WebGLRenderingContext, WebGL2RenderingContext]) {
    const p = C.prototype as unknown as Record<string, (...args: unknown[]) => unknown>;
    const orig = { tex: p.texImage2D, bind: p.bindTexture, del: p.deleteTexture, gp: p.getParameter };
    p.bindTexture = function (this: object, ...args: unknown[]) {
      bound.set(this, args[1] as WebGLTexture | null);
      return orig.bind?.apply(this, args);
    };
    p.texImage2D = function (this: WebGLRenderingContext, ...args: unknown[]) {
      const d = dims(args);
      if (a.max === 0) {
        a.max = this.getParameter(this.MAX_TEXTURE_SIZE) as number;
        const ext = this.getExtension('WEBGL_debug_renderer_info');
        a.renderer = String(ext === null ? this.getParameter(this.RENDERER) : this.getParameter(ext.UNMASKED_RENDERER_WEBGL));
      }
      if (d !== null && args[1] === 0) {
        a.uploads++;
        const [w, h] = d;
        if (w > limit || h > limit) {
          const src = args[args.length - 1] as { src?: string; id?: string } | null;
          a.over.push(`${w}x${h} ${src?.src ?? src?.id ?? (src?.constructor?.name ?? '')}`.slice(0, 160));
        }
        const t = bound.get(this);
        if (t) {
          a.live += w * h * 4 - (sizes.get(t) ?? 0);
          sizes.set(t, w * h * 4);
          const src = args[args.length - 1] as { src?: string; constructor?: { name?: string } } | null;
          names.set(t, `${w}x${h} ${typeof src?.src === 'string' ? src.src.slice(-40) : (src?.constructor?.name ?? '')}`);
          a.peak = Math.max(a.peak, a.live);
        }
      }
      return orig.tex?.apply(this, args);
    };
    p.deleteTexture = function (this: object, ...args: unknown[]) {
      const t = args[0] as WebGLTexture | null;
      if (t) {
        a.live -= sizes.get(t) ?? 0;
        sizes.delete(t);
        names.delete(t);
      }
      return orig.del?.apply(this, args);
    };
  }
}

async function main(): Promise<void> {
  const browser = await chromium.launch({ channel: 'chromium', headless: true, args: ['--enable-gpu', '--ignore-gpu-blocklist'] });
  const page = await browser.newPage({ viewport: { width: 390, height: 700 } });
  const webgl: string[] = [];
  page.on('console', (m) => {
    if (m.type() !== 'log' && /webgl|texImage|GL_|GL ERROR/i.test(m.text())) webgl.push(`${m.type()}: ${m.text()}`.slice(0, 200));
  });
  page.on('pageerror', (e) => webgl.push(`pageerror: ${String(e)}`.slice(0, 200)));
  // tsx names functions with __name; the page has no such helper, so the script brings one.
  // --slow: a phone on a weak mobile link (1.6 Mbit/s down, 150 ms latency), to see tiles arrive late.
  if (process.argv.includes('--slow')) {
    const cdp = await page.context().newCDPSession(page);
    await cdp.send('Network.emulateNetworkConditions', { offline: false, latency: 150, downloadThroughput: 200000, uploadThroughput: 90000 });
  }
  await page.addInitScript({ content: `var __name = (f) => f; (${instrument.toString()})(${PHONE_LIMIT});` });
  await page.goto(URL);
  await page.waitForFunction(() => performance.getEntriesByName('moe:ready').length > 0, undefined, { timeout: 30000, polling: 50 });
  const ready = Math.round(await page.evaluate(() => performance.getEntriesByName('moe:ready')[0]?.startTime ?? -1));
  await page.waitForTimeout(1500);
  const atAim = await page.evaluate(() => ({ ...window.__texAudit, list: window.__texAudit.top() }));
  // The far demo: the whole journey, for the peak texture memory.
  await page.goto(URL.includes('?') ? `${URL}&demo=far` : `${URL}?demo=far`);
  await page.waitForFunction(() => performance.getEntriesByName('moe:ready').length > 0, undefined, { timeout: 30000, polling: 50 });
  const demoReady = Math.round(await page.evaluate(() => performance.getEntriesByName('moe:ready')[0]?.startTime ?? -1));
  // A production build has no window.__moe: then the demo simply runs for FAR_DEMO_MS.
  const dev = await page.evaluate(() => '__moe' in window);
  const start = Date.now();
  if (dev) {
    await page.waitForFunction(() => (window as unknown as { __moe?: { timing(): Record<string, number>; phase(): string } }).__moe?.phase() === 'flight', undefined, { timeout: 20000, polling: 100 }).catch(() => undefined);
    await page.waitForFunction(() => (window as unknown as { __moe?: { timing(): Record<string, number>; phase(): string } }).__moe?.phase() !== 'flight', undefined, { timeout: 120000, polling: 250 }).catch(() => undefined);
  } else await page.waitForTimeout(FAR_DEMO_MS);
  const far = await page.evaluate(() => ({ ...window.__texAudit, misses: (window as unknown as { __stripMisses?: () => number }).__stripMisses?.() ?? -1, list: window.__texAudit.top() }));
  await browser.close();
  const mb = (b: number): string => `${(b / 1048576).toFixed(1)} MB`;
  console.log(`renderer: ${far.renderer || atAim.renderer}`);
  console.log(`MAX_TEXTURE_SIZE: ${far.max || atAim.max}`);
  console.log(`first interactive (aim ready): ${ready} ms; far demo ready: ${demoReady} ms; far demo ran ${((Date.now() - start) / 1000).toFixed(1)} s`);
  console.log(`texture memory at aim: live ${mb(atAim.live)}, peak ${mb(atAim.peak)}; far demo: live ${mb(far.live)}, peak ${mb(far.peak)}; uploads ${atAim.uploads} + ${far.uploads}`);
  console.log(`strip chunks not drawn while their tile loaded (far demo, dev builds only): ${far.misses}`);
  console.log('largest live textures at aim:');
  for (const t of atAim.list) console.log(`  ${t}`);
  console.log('largest live textures at the end of the far demo:');
  for (const t of far.list) console.log(`  ${t}`);
  const over = [...new Set([...atAim.over, ...far.over])];
  console.log(`uploads over ${PHONE_LIMIT} px: ${over.length === 0 ? 'none' : ''}`);
  for (const o of over) console.log(`  ${o}`);
  console.log(`WebGL errors: ${webgl.length === 0 ? 'none' : ''}`);
  for (const w of [...new Set(webgl)]) console.log(`  ${w}`);
  if (over.length > 0 || webgl.length > 0) process.exitCode = 1;
}

void main();
