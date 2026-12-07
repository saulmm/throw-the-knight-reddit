/* global window -- these callbacks run inside the browser page. */
/**
 * The ground camera check (REVIEW-9 item 2): one throw with a long last slide, stepped one 60 Hz frame at a time in
 * full Chromium on the GPU at 390 x 664, DPR 3. Captures the slide at ground speeds of about 30, 15, 8 and 3 m/s and
 * logs every frame's camera zoom, raise and ground line with the knight's on-screen height.
 * Needs a dev server: npx vite --config vite.local.config.ts --port 5188.
 * Run: npx tsx scripts/groundcam-shots.ts <tag> [power|near|clutch|plain] [angle] [fromTick]   (GC_URL, GC_DAY override)
 * (near, clutch and plain take the first aim of that ending kind from window.__finale.find).
 * Writes docs/shots/groundcam/<tag>-v<speed>.png and <tag>-log.json.
 */
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { PNG } from 'pngjs';
import { chromium, type Page } from 'playwright';

const BASE = process.env.GC_URL ?? 'http://localhost:5188/game.html';
const DAY = process.env.GC_DAY ?? '2026-11-19';
const OUT = 'docs/shots/groundcam';
const TAG = process.argv[2] ?? 'after';
const KIND = ['near', 'clutch', 'plain'].includes(process.argv[3] ?? '') ? (process.argv[3] as string) : null;
const POWER = Number(KIND === null ? (process.argv[3] ?? 700) : 0);
const ANGLE = Number(process.argv[4] ?? 400);
const FROM = Number(process.argv[5] ?? 0);
/** GC_SPEEDS=60,45,30: the ground speeds captured (default 30, 15, 8, 3). GC_FROMX=m: start stepping once he passes metre m. */
const SPEEDS = (process.env.GC_SPEEDS ?? '30,15,8,3').split(',').map(Number);
const FROMX = Number(process.env.GC_FROMX ?? 0);
/** GC_VIEW=WxH: another viewport (DPR 1 when wider than 600 px). */
const [VW, VH] = (process.env.GC_VIEW ?? '390x664').split('x').map(Number) as [number, number];

/** The dev hooks this script calls (GameScene's window.__moe and finale.ts's window.__finale), loosely typed. */
// eslint-disable-next-line @typescript-eslint/no-explicit-any -- a capture script over the dev hooks' many shapes
type Win = { __moe: Record<'simState' | 'camera' | 'camLog' | 'groundLine' | 'knightBox' | 'phase' | 'setInput' | 'tap' | 'tick' | 'pause' | 'step' | 'paused', (...a: any[]) => any>; __finale: { find(kind: string, max: number): { power: number; angle: number }[] } };

async function wait(page: Page, cond: string, timeout = 30000): Promise<boolean> {
  try {
    await page.waitForFunction(cond, undefined, { timeout, polling: 'raf' });
    return true;
  } catch {
    return false;
  }
}

/** The share of a frame's rows that hold opaque pixels (what the eye reads as his height), from the sheet's PNG. */
const sheets = new Map<string, { png: PNG; frames: Record<string, { x: number; y: number; w: number; h: number }> }>();
function opaqueShare(tex: string, frame: string): number {
  const name = /knight-[a-z]+/.exec(tex)?.[0];
  if (name === undefined) return 0;
  let sh = sheets.get(name);
  if (sh === undefined) {
    const dir = 'assets/sprites/gba';
    sh = { png: PNG.sync.read(readFileSync(`${dir}/${name}.png`)), frames: (JSON.parse(readFileSync(`${dir}/${name}.json`, 'utf8')) as { frames: Record<string, { x: number; y: number; w: number; h: number }> }).frames };
    sheets.set(name, sh);
  }
  const f = sh.frames[frame];
  if (f === undefined) return 0;
  let rows = 0;
  for (let y = 0; y < f.h; y++) {
    let any = false;
    for (let x = 0; x < f.w && !any; x++) any = (sh.png.data[((f.y + y) * sh.png.width + f.x + x) * 4 + 3] ?? 0) > 0;
    if (any) rows++;
  }
  return rows / f.h;
}

type Row = { i: number; tick: number; x: number; y: number; v: number; g: boolean; zoom: number; lift: number; camX: number; ground: number; kh: number; kv: number; tex: string; frame: string; ky: number; ph: string; gw: number; gf: number; scale: number; fin: boolean; kx: number };

async function main(): Promise<void> {
  mkdirSync(OUT, { recursive: true });
  const browser = await chromium.launch({ channel: 'chromium', args: ['--enable-gpu', '--ignore-gpu-blocklist'] });
  const ctx = await browser.newContext({ viewport: { width: VW, height: VH }, deviceScaleFactor: VW > 600 ? 1 : 3 });
  await ctx.addInitScript(() => {
    if (localStorage.getItem('moe:throws') === null) localStorage.setItem('moe:throws', '9');
  });
  const page = await ctx.newPage();
  page.on('pageerror', (e) => console.log('page error', e.message));
  await page.goto(`${BASE}?nostart&day=${DAY}`);
  await wait(page, 'window.__moe !== undefined', 20000);
  await wait(page, "window.__moe?.phase() === 'angle'", 15000);
  const input = KIND === null ? { power: POWER, angle: ANGLE } : await page.evaluate((k) => (window as unknown as Win).__finale.find(k, 1)[0] as { power: number; angle: number }, KIND);
  console.log('input', JSON.stringify(input));
  await page.evaluate((i) => (window as unknown as Win).__moe.setInput(i), input);
  await page.evaluate(() => (window as unknown as Win).__moe.tap());
  await wait(page, "window.__moe?.phase() === 'power'");
  await page.waitForTimeout(300);
  await page.evaluate(() => (window as unknown as Win).__moe.tap());
  await wait(page, "window.__moe?.phase() === 'flight'");
  await wait(page, `window.__moe.tick() >= ${FROM}`, 60000);
  if (FROMX > 0) await wait(page, `(window.__moe.simState()?.state.x ?? 0) >= ${FROMX}`, 90000);
  await page.evaluate(() => (window as unknown as Win).__moe.pause());
  const zoomOne = await page.evaluate(() => (window as unknown as Win).__moe.camera().max as number);
  const rows: Row[] = [];
  let next = 0;
  for (let i = 0; i < 6000; i++) {
    const r = await page.evaluate((n) => {
      const m = (window as unknown as Win).__moe;
      const st = m.simState();
      const cam = m.camera();
      const log = m.camLog();
      const last = log[log.length - 1];
      const gl = m.groundLine();
      const kb = m.knightBox();
      const s = st?.state ?? {};
      return { i: n, tick: s.tick ?? -1, x: s.x ?? 0, y: s.y ?? 0, v: Math.hypot(s.vx ?? 0, s.vy ?? 0), g: s.grounded === true, zoom: cam.scale, lift: last?.y ?? 0, camX: last?.x ?? 0, ground: gl.y, kh: kb.h, kv: 0, tex: kb.tex, frame: kb.frame, ky: (kb.y + kb.h) / window.innerHeight, ph: m.phase(), gw: cam.gw, gf: cam.gf, scale: cam.scale, fin: cam.fin, kx: (kb.x + kb.w / 2) / window.innerWidth };
    }, i);
    r.zoom /= zoomOne;
    r.kv = r.kh * opaqueShare(r.tex, r.frame);
    rows.push(r);
    const sp = SPEEDS[next];
    if (sp !== undefined && r.g && r.ph === 'flight' && r.v <= sp && r.v > 0.3) {
      await page.screenshot({ path: `${OUT}/${TAG}-v${sp}.png` });
      console.log(`v${sp}: x ${r.x.toFixed(1)} v ${r.v.toFixed(1)} zoom ${r.zoom.toFixed(3)} ground ${r.ground.toFixed(3)} knight frame ${r.kh.toFixed(1)} visible ${r.kv.toFixed(1)} css px`);
      next++;
    }
    if (r.ph === 'landed' && rows.filter((q) => q.ph === 'landed').length > 90) break;
    await page.evaluate(() => (window as unknown as Win).__moe.step(1));
    await wait(page, 'window.__moe.paused()', 10000);
  }
  writeFileSync(`${OUT}/${TAG}-log.json`, JSON.stringify(rows));
  // Smoothness: the largest per-frame change of log zoom and of the ground line, and the largest change of that change.
  let dz = 0, dg = 0, ddz = 0, ddg = 0, pz = 0, pg = 0;
  for (let i = 1; i < rows.length; i++) {
    const a = rows[i - 1]!, b = rows[i]!;
    if (a.ph !== 'flight' || b.ph !== 'flight') continue;
    const z = Math.log(b.zoom / a.zoom), gl = b.ground - a.ground;
    dz = Math.max(dz, Math.abs(z));
    dg = Math.max(dg, Math.abs(gl));
    if (i > 1) {
      ddz = Math.max(ddz, Math.abs(z - pz));
      ddg = Math.max(ddg, Math.abs(gl - pg));
    }
    pz = z;
    pg = gl;
  }
  console.log(`frames ${rows.length}; max per-frame |dlog zoom| ${dz.toFixed(4)}, |d ground| ${dg.toFixed(4)}; max per-frame change of those ${ddz.toFixed(4)}, ${ddg.toFixed(4)}`);
  await browser.close();
}

void main();
