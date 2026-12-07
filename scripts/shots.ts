/* global window, document -- these callbacks run inside the browser page. */
/**
 * Plays scripted days in headless Chromium and writes screenshots, frame
 * strips, and a report to docs/shots/, for judging the game by eye (the
 * playtest skill). Needs a dev server: npm run dev:local -- --port 5174.
 * Run: npm run shots   (SHOTS_URL overrides the address)
 *
 * The game exposes window.__moe in dev builds: pause before an event, step
 * single 60 Hz frames, tap, and fix the throw inputs.
 */
import { mkdirSync, writeFileSync } from 'node:fs';
import { PNG } from 'pngjs';
import { chromium, type Page } from 'playwright';

const URL = process.env.SHOTS_URL ?? 'http://localhost:5174/game.html';
/** --quick: one size and one throw, no result panel, for a check after each step. */
const QUICK = process.argv.includes('--quick');
const OUT = 'docs/shots';
const SIZES = [
  { name: '390x700', w: 390, h: 700, dpr: 1 },
  { name: '320x568', w: 320, h: 568, dpr: 1 },
  { name: '1280x800', w: 1280, h: 800, dpr: 1 },
  { name: '1456x869@2', w: 1456, h: 869, dpr: 2 },
] as const;
/** A frame with more than this share of one exact colour is broken (nothing drawn but a fill); a high flight shows a lot of plain sky. */
const MAX_FLAT_SHARE = 0.75;
/** In flight frames the sky must have content: at most this share of one flat colour. */
const MAX_FLIGHT_FLAT = 0.55;

/** The share of pixels that have the most common exact colour. */
function flatShare(png: Buffer): number {
  const img = PNG.sync.read(png);
  const counts = new Map<number, number>();
  let best = 0;
  for (let i = 0; i < img.data.length; i += 4) {
    const c = ((img.data[i] ?? 0) << 16) | ((img.data[i + 1] ?? 0) << 8) | (img.data[i + 2] ?? 0);
    const n = (counts.get(c) ?? 0) + 1;
    counts.set(c, n);
    best = Math.max(best, n);
  }
  return best / (img.width * img.height);
}
/** A good throw, so the flight meets pots, combos, and a new zone. */
const INPUT = { angle: 420, power: 960 };

type Moe = {
  phase(): string;
  distances(): number[];
  tap(): void;
  setInput(i: { power?: number; angle?: number }): void;
  pauseBefore(type: string, ticks?: number): void;
  pause(): void;
  resume(): void;
  step(n?: number): void;
  paused(): boolean;
  stepsLeft(): number;
  shownDistance(): string;
  timing(): Record<string, number>;
  scales(): { knight: number; bomb: number; sign: number; ground: number };
  knightOnScreen(): boolean;
  offLog(): { t: number; x: number; box: number[] }[];
  texLog(): string[];
  knightUnderReadout(): boolean;
  combo(): { combo: number; fever: boolean };
  tier(): number;
  forecast(): string[];
  frameTimes(): number[];
  workTimes(): number[];
};

declare global {
  interface Window {
    __moe: Moe;
  }
}

async function wait(page: Page, cond: string, timeout = 30000): Promise<boolean> {
  try {
    await page.waitForFunction(cond, undefined, { timeout, polling: 50 });
    return true;
  } catch {
    return false;
  }
}

/** Steps one frame at a time and screenshots each. */
async function stepFrames(page: Page, n: number): Promise<Buffer[]> {
  const out: Buffer[] = [];
  for (let i = 0; i < n; i++) {
    await page.evaluate(() => window.__moe.step(1));
    await wait(page, 'window.__moe.stepsLeft() === 0', 5000);
    await page.waitForTimeout(30);
    out.push(await page.screenshot());
  }
  return out;
}

/** Puts screenshots side by side, scaled down by `shrink`, as one PNG. */
function strip(frames: readonly Buffer[], shrink: number): Buffer {
  const imgs = frames.map((b) => PNG.sync.read(b));
  const first = imgs[0];
  if (first === undefined) throw new Error('empty strip');
  const fw = Math.floor(first.width / shrink);
  const fh = Math.floor(first.height / shrink);
  const out = new PNG({ width: fw * imgs.length + (imgs.length - 1) * 2, height: fh });
  out.data.fill(40);
  imgs.forEach((img, k) => {
    for (let y = 0; y < fh; y++)
      for (let x = 0; x < fw; x++) {
        const si = ((y * shrink) * img.width + x * shrink) * 4;
        const di = (y * out.width + k * (fw + 2) + x) * 4;
        for (let c = 0; c < 4; c++) out.data[di + c] = img.data[si + c] ?? 255;
      }
  });
  return PNG.sync.write(out);
}

async function runSize(size: (typeof SIZES)[number], strips: boolean): Promise<Record<string, unknown>> {
  const browser = await chromium.launch({ headless: true });
  const page = await browser.newPage({ viewport: { width: size.w, height: size.h }, deviceScaleFactor: size.dpr });
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(String(e)));
  page.on('console', (m) => {
    // WebGL reports a failed texture upload ("texImage2D: width or height out of range") as a warning: it fails the run too.
    if (m.type() === 'error' || (m.type() === 'warning' && /WebGL|GL_INVALID|texImage/.test(m.text()))) errors.push(m.text());
  });
  await page.goto(URL);
  if (!(await wait(page, 'window.__moe !== undefined', 20000))) throw new Error(`game did not start at ${URL}`);
  // Navigation start to the first interactive aim frame.
  await wait(page, 'window.__moe.timing().ready !== undefined', 20000);
  const readyMs = (await page.evaluate(() => window.__moe.timing())).ready ?? -1;
  // The GPU's texture limit: the game must stay within 4096 px (src/client/gba/textures.test.ts) whatever this says.
  const maxTexture = await page.evaluate(() => {
    const gl = document.createElement('canvas').getContext('webgl');
    return gl === null ? -1 : (gl.getParameter(gl.MAX_TEXTURE_SIZE) as number);
  });
  console.log(`${size.name}: MAX_TEXTURE_SIZE ${maxTexture}`);
  await page.waitForTimeout(600);
  const dir = `${OUT}/${size.name}`;
  mkdirSync(dir, { recursive: true });
  const flat: Record<string, number> = {};
  const scaleBad: string[] = [];
  const offScreen: string[] = [];
  const smallKnight: string[] = [];
  const underReadout: string[] = [];
  const flightFlat: string[] = [];
  const shot = async (name: string): Promise<void> => {
    const png = await page.screenshot({ path: `${dir}/${name}.png` });
    flat[name] = Math.round(flatShare(png) * 1000) / 1000;
    // One scale: the knight, a bomb, the signs, and the ground draw one art texel at the same size.
    const sc = await page.evaluate(() => window.__moe.scales());
    const vals = [sc.knight, sc.sign, sc.ground, sc.bomb].filter((v) => v > 0);
    if (Math.max(...vals) / Math.min(...vals) > 1.01) scaleBad.push(`${name}:${vals.map((v) => v.toFixed(3)).join('/')}`);
    if (['flight', 'combo', 'zone-entry', 'blast'].includes(name)) {
      if (!(await page.evaluate(() => window.__moe.knightOnScreen()))) offScreen.push(name);
      if (await page.evaluate(() => window.__moe.knightUnderReadout())) underReadout.push(name);
      // In flight the knight is at least 6% of the view height, and at most 55% of the frame is one flat colour.
      const knightShare = (24 * sc.knight) / (size.h * size.dpr);
      if (knightShare < 0.06) smallKnight.push(`${name}:${(knightShare * 100).toFixed(1)}%`);
      if ((flat[name] ?? 0) > MAX_FLIGHT_FLAT) flightFlat.push(`${name}:${flat[name]}`);
    }
  };
  await page.evaluate((i) => window.__moe.setInput(i), INPUT);
  await page.evaluate(() => window.__moe.frameTimes());
  await page.evaluate(() => window.__moe.workTimes());
  await shot('aim-angle');
  await page.evaluate(() => window.__moe.tap());
  await wait(page, "window.__moe?.phase() === 'power'");
  await page.waitForTimeout(500);
  await shot('aim-power');
  // The launch: pause in the power phase, step 3 frames, tap, step 9 more.
  await page.evaluate(() => window.__moe.pause());
  const before = await stepFrames(page, 3);
  await page.evaluate(() => window.__moe.tap());
  const after = await stepFrames(page, 9);
  if (strips) writeFileSync(`${OUT}/launch-strip.png`, strip([...before, ...after], 2));
  writeFileSync(`${dir}/launch.png`, after[2] ?? after[0] ?? Buffer.alloc(0));
  // The blast: pause a few frames before the first one and step through it.
  const hasBlast = await page.evaluate(() => window.__moe.forecast().includes('blast'));
  await page.evaluate(() => window.__moe.pauseBefore('blast', 8));
  await page.evaluate(() => window.__moe.resume());
  await page.waitForTimeout(700);
  await shot('flight');
  let blastFrames: Buffer[] = [];
  if (hasBlast && (await wait(page, 'window.__moe.paused()', 20000))) {
    blastFrames = await stepFrames(page, 12);
    writeFileSync(`${dir}/blast.png`, blastFrames[5] ?? blastFrames[0] ?? Buffer.alloc(0));
    if (strips) writeFileSync(`${OUT}/blast-strip.png`, strip(blastFrames, 2));
    await page.evaluate(() => window.__moe.resume());
  }
  // A combo of three, then the first zone entry, if this throw gets there.
  await page.evaluate(() => window.__moe.pauseBefore('blast', 0));
  if (await wait(page, 'window.__moe.paused() || window.__moe?.phase() !== "flight"', 15000)) {
    if (await page.evaluate(() => window.__moe.paused())) {
      await stepFrames(page, 4);
      await shot('combo');
      await page.evaluate(() => window.__moe.resume());
    }
  }
  if (await wait(page, 'window.__moe.tier() >= 1 || window.__moe?.phase() !== "flight"', 20000)) {
    await page.waitForTimeout(250);
    await shot('zone-entry');
  }
  await wait(page, "window.__moe?.phase() === 'landed'", 45000);
  // Read the readout at once: the next throw starts about a second after the landing.
  const shown = await page.evaluate(() => window.__moe.shownDistance());
  await page.waitForTimeout(300);
  await shot('rest');
  const scored = await page.evaluate(() => window.__moe.distances());
  // Two quick throws to the result panel (not in quick mode).
  for (let n = 0; n < (QUICK ? 0 : 2); n++) {
    await wait(page, "window.__moe?.phase() === 'angle'", 10000);
    await page.evaluate(() => window.__moe.tap());
    await wait(page, "window.__moe?.phase() === 'power'");
    await page.waitForTimeout(300);
    await page.evaluate(() => window.__moe.tap());
    await wait(page, "window.__moe?.phase() === 'landed' || window.__moe?.phase() === 'result'", 45000);
  }
  if (!QUICK) {
    await wait(page, "window.__moe?.phase() === 'result'", 10000);
    await page.waitForTimeout(400);
    await shot('result');
  }
  const frames = (await page.evaluate(() => window.__moe.frameTimes())).sort((a, b) => a - b);
  const work = (await page.evaluate(() => window.__moe.workTimes())).sort((a, b) => a - b);
  const scroll = await page.evaluate(() => ({
    scrollW: document.documentElement.scrollWidth,
    scrollH: document.documentElement.scrollHeight,
    viewW: window.innerWidth,
    viewH: window.innerHeight,
  }));
  await browser.close();
  const q = (l: number[], p: number): number => l[Math.min(l.length - 1, Math.floor(p * l.length))] ?? 0;
  return {
    size: size.name,
    readyMs,
    maxTexture,
    errors,
    scroll,
    noScroll: scroll.scrollW <= scroll.viewW && scroll.scrollH <= scroll.viewH,
    frameMs: { median: q(frames, 0.5), p99: q(frames, 0.99), worst: q(frames, 1) },
    workMs: { median: q(work, 0.5), p99: q(work, 0.99), worst: q(work, 1) },
    firstThrow: { shown, scored: scored[0] ?? null, matches: shown.startsWith((scored[0] ?? -1).toFixed(1)) },
    blastCaptured: blastFrames.length > 0,
    flat,
    flatOk: Object.values(flat).every((v) => v <= MAX_FLAT_SHARE),
    scaleBad,
    offScreen,
    smallKnight,
    flightFlat,
    underReadout,
  };
}

/**
 * Demo captures (game.html?demo=<name>, scripts/find-demos.ts): combo.png and
 * fever.png from the fever demo, and strips of the slam and far demos.
 */
async function demoShots(): Promise<void> {
  const dir = `${OUT}/demos`;
  mkdirSync(dir, { recursive: true });
  const browser = await chromium.launch({ headless: true });
  const open = async (name: string): Promise<Page> => {
    const page = await browser.newPage({ viewport: { width: 390, height: 700 }, deviceScaleFactor: 2 });
    await page.goto(`${URL}?demo=${name}`);
    if (!(await wait(page, 'window.__moe !== undefined', 20000))) throw new Error(`demo ${name} did not start`);
    return page;
  };
  const fever = await open('fever');
  let combo = false;
  let feverShot = false;
  while ((await fever.evaluate(() => window.__moe?.phase())) !== 'landed' && !(combo && feverShot)) {
    const c = await fever.evaluate(() => window.__moe.combo());
    if (!combo && c.combo >= 3) {
      await fever.waitForTimeout(120);
      const png = await fever.screenshot({ path: `${dir}/combo.png` });
      if (flatShare(png) > MAX_FLIGHT_FLAT) throw new Error(`demo combo.png is ${flatShare(png).toFixed(2)} one flat colour`);
      combo = true;
    }
    if (!feverShot && c.fever) {
      await fever.waitForTimeout(250);
      const png = await fever.screenshot({ path: `${dir}/fever.png` });
      if (flatShare(png) > MAX_FLIGHT_FLAT) throw new Error(`demo fever.png is ${flatShare(png).toFixed(2)} one flat colour`);
      feverShot = true;
    }
    await fever.waitForTimeout(30);
  }
  await fever.close();
  for (const [name, every] of [['slam', 250], ['far', 600]] as const) {
    const page = await open(name);
    const frames: Buffer[] = [];
    while ((await page.evaluate(() => window.__moe?.phase())) !== 'landed' && frames.length < 60) {
      frames.push(await page.screenshot());
      await page.waitForTimeout(every);
    }
    const step = Math.max(1, Math.floor(frames.length / 10));
    writeFileSync(`${dir}/${name}-strip.png`, strip(frames.filter((_, i) => i % step === 0).slice(0, 10), 2));
    await page.close();
  }
  await browser.close();
  if (!combo || !feverShot) throw new Error('demo shots: the fever demo showed no combo or no fever');
}

/**
 * Every flight frame of the slam, rocket, spring, and fever demos, at a
 * phone and a wide size: the whole knight must stay in the safe area (10%
 * margins at the sides and the bottom, below the readout at the top).
 */
async function safetyRun(): Promise<string[]> {
  const browser = await chromium.launch({ headless: true });
  const failures: string[] = [];
  for (const [w, h] of [
    [390, 700],
    [1408, 840],
  ] as const) {
    for (const name of ['slam', 'rocket', 'spring', 'fever']) {
      const page = await browser.newPage({ viewport: { width: w, height: h } });
      await page.goto(`${URL}?demo=${name}`);
      if (!(await wait(page, 'window.__moe !== undefined', 20000))) throw new Error(`demo ${name} did not start`);
      await wait(page, "window.__moe?.phase() === 'flight'", 30000);
      await wait(page, "window.__moe?.phase() !== 'flight'", 240000);
      const log = await page.evaluate(() => window.__moe.offLog());
      if (log.length > 0) failures.push(`${name} ${w}x${h}: ${log.length} frames, first at ${log[0]?.x.toFixed(0)} m box ${JSON.stringify(log[0]?.box)}`);
      const tex = await page.evaluate(() => window.__moe.texLog());
      if (tex.length > 0) failures.push(`${name} ${w}x${h}: sprites off the world texel: ${[...new Set(tex)].slice(0, 6).join(', ')}`);
      await page.close();
    }
  }
  await browser.close();
  return failures;
}

async function main(): Promise<void> {
  // --demos: only the demo captures and the per-frame safe-area run.
  if (process.argv.includes('--demos')) {
    await demoShots();
    const unsafe = await safetyRun();
    if (unsafe.length > 0) throw new Error(`knight outside the safe area: ${unsafe.join('; ')}`);
    return;
  }
  mkdirSync(OUT, { recursive: true });
  const report: Record<string, unknown>[] = [];
  for (const [i, size] of (QUICK ? SIZES.slice(0, 1) : SIZES).entries()) {
    const r = await runSize(size, i === 0);
    report.push(r);
    console.log(JSON.stringify(r));
  }
  writeFileSync(`${OUT}/${QUICK ? 'report-quick' : 'report'}.json`, JSON.stringify(report, null, 2) + '\n');
  if (!QUICK) await demoShots();
  const unsafe = QUICK ? [] : await safetyRun();
  if (unsafe.length > 0) throw new Error(`knight outside the safe area: ${unsafe.join('; ')}`);
  // A page error or a frame of one flat colour fails the run.
  const bad = report.filter(
    (r) =>
      r.flatOk !== true ||
      (Array.isArray(r.errors) && r.errors.length > 0) ||
      (Array.isArray(r.scaleBad) && r.scaleBad.length > 0) ||
      (Array.isArray(r.offScreen) && r.offScreen.length > 0) ||
      (Array.isArray(r.smallKnight) && r.smallKnight.length > 0) ||
      (Array.isArray(r.flightFlat) && r.flightFlat.length > 0) ||
      (Array.isArray(r.underReadout) && r.underReadout.length > 0)
  );
  if (bad.length > 0) throw new Error(`shots failed: ${bad.map((r) => String(r.size)).join(', ')} (page errors, a flat frame, mixed scales, or the knight off screen)`);
}

main().catch((e: unknown) => {
  console.error(e);
  process.exit(1);
});
