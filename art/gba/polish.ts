/**
 * Before-and-after review images for the second art pass
 * (docs/gba/polish/<name>-before-after.png): the sheet on `main` against the
 * sheet in the working tree, frame by frame at 8x, then both at 1x and 3x in
 * a camp scene (sky, far hills, mid plane, ground) at the game's one scale.
 * Animations that are new have no "before" row.
 * Run: npx tsx art/gba/polish.ts            (every family)
 *      npx tsx art/gba/polish.ts knight     (one family)
 */
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { PNG } from 'pngjs';
import { Img } from '../image';
import { label } from './tiny';
import { loadStripRGBA, orderStrips } from '../zones/strips';
import { animFrames, drawBig, loadSheet, type Sheet, type SheetJson } from './look';

const OUT = 'docs/gba/polish';

/** A sheet as it is on the main branch, or null when it did not exist there. */
export function mainSheet(name: string): Sheet | null {
  try {
    const png = execFileSync('git', ['show', `main:assets/sprites/gba/${name}.png`], { maxBuffer: 1 << 26, stdio: ['ignore', 'pipe', 'ignore'] });
    const json = execFileSync('git', ['show', `main:assets/sprites/gba/${name}.json`], { maxBuffer: 1 << 26, stdio: ['ignore', 'pipe', 'ignore'] }).toString('utf8');
    const p = PNG.sync.read(png);
    const img = new Img(p.width, p.height);
    img.data.set(p.data);
    return { img, json: JSON.parse(json) as SheetJson };
  } catch {
    return null;
  }
}

/** The camp scene behind the 1x and 3x strips: sky, far hills, the mid plane, the ground, `w` x `h`, ground line at `h - 22`. */
export function campScene(w: number, h: number, x0 = 0): Img {
  const out = new Img(w, h);
  const ground = h - 22;
  // The baked journey strips (assets/landscape/zones.json): far and mid stand on a baseline 64 px above
  // their bottom, the ground strip's surface is its row 14; the camp starts at x = 2600.
  const strips = orderStrips(JSON.parse(readFileSync('assets/landscape/zones.json', 'utf8')));
  const layer = (kind: 'far' | 'mid' | 'ground', rowAtGround: number, parallax: number): void => {
    const s = loadStripRGBA('assets/landscape', strips[kind]);
    const l = { w: s.w, h: s.h, data: s.d };
    const oy = ground - rowAtGround;
    const ox = Math.round(2600 + x0 * parallax);
    for (let y = 0; y < h; y++)
      for (let x = 0; x < w; x++) {
        const sx = (x + ox) % l.w;
        const sy = y - oy;
        if (sy < 0 || sy >= l.h) continue;
        const i = (sy * l.w + sx) * 4;
        if ((l.data[i + 3] ?? 0) === 0) continue;
        out.set(x, y, [l.data[i] ?? 0, l.data[i + 1] ?? 0, l.data[i + 2] ?? 0]);
      }
  };
  // Sky: the camp sky's lower rows, pale near the horizon.
  const sky = Img.load('assets/landscape/camp/sky.png');
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      const sy = Math.max(0, sky.h - 1 - (ground - y) - 40);
      const i = (Math.min(sky.h - 1, sy) * sky.w + (x % sky.w)) * 4;
      out.set(x, y, [sky.data[i] ?? 0, sky.data[i + 1] ?? 0, sky.data[i + 2] ?? 0]);
    }
  layer('far', 384 - 64, 0.35);
  layer('mid', 288 - 64, 0.6);
  layer('ground', 14, 1);
  return out;
}

type Row = { name: string; before: Img[] | null; after: Img[] };

/** Where a frame stands in the scene: its bottom on the ground line, or `air` px above it. */
export type Placement = { air?: number };

export function beforeAfter(name: string, sheet: string, anims: readonly string[], opts: { scale?: number; air?: Record<string, number>; extra?: Sheet | null; extraAnims?: readonly string[] } = {}): string {
  const k = opts.scale ?? 8;
  const now = loadSheet(sheet);
  const old = mainSheet(sheet);
  const rows: Row[] = anims.map((a) => ({
    name: a,
    before: old !== null && old.json.anims[a] !== undefined ? animFrames(old, a) : null,
    after: animFrames(now, a),
  }));
  if (opts.extra != null) for (const a of opts.extraAnims ?? Object.keys(opts.extra.json.anims)) rows.push({ name: a, before: null, after: animFrames(opts.extra, a) });
  const gap = 6;
  const width = (fs: Img[], s: number): number => fs.reduce((t, f) => t + f.w * s + gap, gap);
  let W = 0;
  let H = gap;
  for (const r of rows) {
    const fh = Math.max(...r.after.map((f) => f.h), ...(r.before ?? []).map((f) => f.h));
    W = Math.max(W, width(r.after, k) + 60, width(r.before ?? [], k) + 60);
    H += 8 + (r.before !== null ? fh * k + gap : 0) + fh * k + gap * 2;
  }
  // The scene strips: every first frame, before then after, at 1x and 3x.
  const strip = (fs: Img[]): number => fs.reduce((t, f) => t + f.w + 4, 4);
  const firsts = rows.flatMap((r) => (r.after[0] === undefined ? [] : [{ b: r.before?.[0] ?? null, a: r.after[0], air: opts.air?.[r.name] ?? 0 }]));
  const sceneW = Math.max(strip(firsts.map((f) => f.a)), strip(firsts.flatMap((f) => (f.b === null ? [] : [f.b]))), 60);
  const tallest = Math.max(...firsts.map((f) => f.a.h + f.air));
  const sceneH = tallest + 30;
  W = Math.max(W, sceneW * 3 + gap * 2);
  H += 12 + (sceneH + gap) * 2 + 12 + (sceneH * 3 + gap) * 2;
  const out = new Img(W, H);
  out.fill([36, 34, 52]);
  const ink: [number, number, number] = [230, 230, 240];
  const dim: [number, number, number] = [150, 148, 170];
  let y = gap;
  for (const r of rows) {
    label(out, r.name, gap, y, ink);
    y += 8;
    const fh = Math.max(...r.after.map((f) => f.h), ...(r.before ?? []).map((f) => f.h));
    if (r.before !== null) {
      label(out, 'before', gap, y + 2, dim);
      let x = 60;
      for (const f of r.before) {
        drawBig(out, f, x, y, k, () => [52, 50, 74], true);
        x += f.w * k + gap;
      }
      y += fh * k + gap;
    }
    label(out, r.before === null ? 'new' : 'after', gap, y + 2, ink);
    let x = 60;
    for (const f of r.after) {
      drawBig(out, f, x, y, k, () => [52, 50, 74], true);
      x += f.w * k + gap;
    }
    y += fh * k + gap * 2;
  }
  const scene = (fs: { f: Img; air: number }[], s: number, title: string): void => {
    label(out, title, gap, y, ink);
    y += 8;
    const bg = campScene(sceneW, sceneH, 300);
    let x = 4;
    for (const { f, air } of fs) {
      bg.blit(f, x, sceneH - 22 - f.h - air + 1);
      x += f.w + 4;
    }
    drawBig(out, bg, gap, y, s, () => null);
    y += sceneH * s + gap;
  };
  scene(firsts.flatMap((f) => (f.b === null ? [] : [{ f: f.b, air: f.air }])), 1, 'before 1x camp');
  scene(firsts.map((f) => ({ f: f.a, air: f.air })), 1, 'after 1x camp');
  scene(firsts.flatMap((f) => (f.b === null ? [] : [{ f: f.b, air: f.air }])), 3, 'before 3x');
  scene(firsts.map((f) => ({ f: f.a, air: f.air })), 3, 'after 3x');
  const path = `${OUT}/${name}-before-after.png`;
  out.save(path);
  return path;
}

/**
 * A short strip of one animation in the camp scene at the game's scale,
 * every frame side by side, enlarged `s` times (3 is about a phone at zoom 1).
 */
export function inScene(sheet: string, anims: readonly string[], path: string, s = 3, air = 0): string {
  const sh = loadSheet(sheet);
  const fs = anims.flatMap((a) => animFrames(sh, a));
  const w = fs.reduce((t, f) => t + f.w + 2, 4);
  const h = Math.max(...fs.map((f) => f.h)) + air + 30;
  const bg = campScene(w, h, 120);
  let x = 4;
  for (const f of fs) {
    bg.blit(f, x, h - 22 - f.h - air + 1);
    x += f.w + 2;
  }
  bg.scaled(s).save(path);
  return path;
}

const isMain = process.argv[1]?.endsWith('polish.ts') === true;
if (isMain) {
  const want = process.argv.slice(2);
  const on = (n: string): boolean => want.length === 0 || want.includes(n);
  const KNIGHT = ['loaded', 'launch', 'fly', 'flap', 'boost', 'bonk', 'dizzy', 'land-face', 'land-belly', 'land-back', 'ride', 'clamp', 'squish', 'cheer'];
  const FLY_AIR = { launch: 20, fly: 20, flap: 20, boost: 20, ride: 20, clamp: 20, scream: 20, panic: 20, brace: 20, smug: 20 };
  if (on('knight'))
    for (const v of ['balanced', 'heavy', 'light']) console.log(beforeAfter(`knight-${v}`, `knight-${v}`, KNIGHT, { air: FLY_AIR, extra: loadSheet(`gags-${v}`) }));
}

if (isMain) {
  const want = process.argv.slice(2);
  const on = (n: string): boolean => want.length === 0 || want.includes(n);
  if (on('boom')) {
    for (const look of ['fire', 'gold']) console.log(beforeAfter(`boom-${look}`, `boom-${look}`, ['size0', 'size1', 'size2'], { scale: 3, air: { size0: 12, size1: 12, size2: 12 }, ...(look === 'fire' ? { extra: loadSheet('boom-ground') } : {}) }));
    console.log(beforeAfter('fx', 'fx', Object.keys(loadSheet('fx').json.anims), { scale: 6, air: { sparkle: 10, 'star-burst': 10, 'gem-burst': 10, speed: 14, coin: 10, fever: 10 } }));
    console.log(beforeAfter('crater', 'crater', ['idle'], { scale: 10 }));
  }
}

if (isMain) {
  const want = process.argv.slice(2);
  const on = (n: string): boolean => want.length === 0 || want.includes(n);
  if (on('bombs')) {
    for (const b of ['bomb-small', 'bomb-big', 'bomb-giant', 'bomb-golden', 'bomb-rocket', 'bomb-spring', 'balloon']) console.log(beforeAfter(b, b, Object.keys(loadSheet(b).json.anims), { scale: 6 }));
    console.log(beforeAfter('rocket-ride', 'rocket-ride', ['ride', 'grab', 'cough'], { scale: 4, air: { ride: 10, grab: 10, cough: 10 } }));
  }
}

if (isMain && (process.argv.length === 2 || process.argv.includes('gem'))) console.log(beforeAfter('gem', 'gem', ['idle', 'flash', 'turn'], { scale: 8, air: { idle: 10, flash: 10, turn: 10 } }));

if (isMain && (process.argv.length === 2 || process.argv.includes('commander'))) {
  console.log(beforeAfter('commander', 'monk', ['idle', 'crank', 'take', 'raise', 'strike', 'celebrate', 'facepalm'], { scale: 6, extra: loadSheet('commander-extra') }));
}
if (isMain && (process.argv.length === 2 || process.argv.includes('catapult'))) {
  console.log(beforeAfter('catapult', 'launcher', ['base', 'arm', 'front'], { scale: 4 }));
}

if (isMain && (process.argv.length === 2 || process.argv.includes('castle'))) console.log(beforeAfter('castle', 'castle', ['idle', 'cheer', 'look', 'duck'], { scale: 3 }));
