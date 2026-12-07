/**
 * Review views for one baked sheet: every animation on its own row, each
 * frame enlarged with a pixel grid, the same frames at 1x and 3x on the
 * camp ground and sky, and the flat silhouettes. For the look-list-fix
 * rounds of the pixel-drawing skill.
 * Run: npx tsx art/gba/look.ts <sheet> [anim ...] [--scale N] [--dir D] [--out file.png]
 */
import { readFileSync } from 'node:fs';
import { Img, hex } from '../image';
import { GBA } from './style';
import type { RGB } from '../palette';
import { label } from './tiny';

export type SheetJson = {
  image: string;
  frames: Record<string, { x: number; y: number; w: number; h: number }>;
  anims: Record<string, { frames: string[]; holds: number[] }>;
  points: Record<string, unknown>;
};

export type Sheet = { img: Img; json: SheetJson };

export function loadSheet(name: string, dir = 'assets/sprites/gba'): Sheet {
  return { img: Img.load(`${dir}/${name}.png`), json: JSON.parse(readFileSync(`${dir}/${name}.json`, 'utf8')) as SheetJson };
}

/** One frame of a sheet as its own image. */
export function cutFrame(s: Sheet, key: string): Img {
  const r = s.json.frames[key];
  if (r === undefined) throw new Error(`no frame ${key}`);
  const out = new Img(r.w, r.h);
  for (let y = 0; y < r.h; y++)
    for (let x = 0; x < r.w; x++) {
      const i = ((r.y + y) * s.img.w + r.x + x) * 4;
      if ((s.img.data[i + 3] ?? 0) === 0) continue;
      out.set(x, y, [s.img.data[i] ?? 0, s.img.data[i + 1] ?? 0, s.img.data[i + 2] ?? 0]);
    }
  return out;
}

export function animFrames(s: Sheet, anim: string): Img[] {
  const a = s.json.anims[anim];
  if (a === undefined) throw new Error(`no animation ${anim}`);
  return a.frames.map((k) => cutFrame(s, k));
}

/** Draws f at (ox, oy) enlarged k times, with a grid on empty cells when `grid`. */
export function drawBig(out: Img, f: Img, ox: number, oy: number, k: number, bg: (x: number, y: number) => RGB | null, grid = false): void {
  for (let y = 0; y < f.h * k; y++)
    for (let x = 0; x < f.w * k; x++) {
      const sx = Math.floor(x / k);
      const sy = Math.floor(y / k);
      const j = (sy * f.w + sx) * 4;
      if ((f.data[j + 3] ?? 0) > 0) out.set(ox + x, oy + y, [f.data[j] ?? 0, f.data[j + 1] ?? 0, f.data[j + 2] ?? 0]);
      else {
        const c = bg(sx, sy);
        if (c !== null) out.set(ox + x, oy + y, grid && k >= 4 && (x % k === 0 || y % k === 0) ? [c[0] + 14, c[1] + 14, c[2] + 18] : c);
      }
    }
}

const DARK: RGB = [52, 50, 74];
const SKY = hex(GBA.sky[2]);
const GRASS = hex(GBA.grass[2]);

/** One row per animation: 8x (or `scale`) frames with a grid, then 3x and 1x on sky and grass, then silhouettes. */
export function lookSheet(s: Sheet, anims: readonly string[], scale: number): Img {
  const rows = anims.map((a) => ({ name: a, frames: animFrames(s, a) }));
  const gap = 6;
  const lineH = (fs: Img[]): number => Math.max(...fs.map((f) => f.h));
  const widthOf = (fs: Img[], k: number): number => fs.reduce((t, f) => t + f.w * k + gap, 0);
  let W = 0;
  let H = gap;
  for (const r of rows) {
    W = Math.max(W, widthOf(r.frames, scale) + gap, widthOf(r.frames, 3) + widthOf(r.frames, 1) + gap * 3, widthOf(r.frames, 2) + gap);
    H += 8 + lineH(r.frames) * (scale + 3 + 2) + gap * 4;
  }
  const out = new Img(W, H);
  out.fill([36, 34, 52]);
  let y = gap;
  for (const r of rows) {
    label(out, `${r.name} ${r.frames.length}`, gap, y, [230, 230, 240]);
    y += 8;
    const lh = lineH(r.frames);
    let x = gap;
    for (const f of r.frames) {
      drawBig(out, f, x, y, scale, () => DARK, true);
      x += f.w * scale + gap;
    }
    y += lh * scale + gap;
    x = gap;
    const ground = (h: number) => (_x: number, sy: number) => (sy >= h - 2 ? GRASS : SKY);
    for (const f of r.frames) {
      drawBig(out, f, x, y, 3, ground(f.h));
      x += f.w * 3 + gap;
    }
    x += gap;
    for (const f of r.frames) {
      drawBig(out, f, x, y, 1, ground(f.h));
      x += f.w + gap;
    }
    y += lh * 3 + gap;
    x = gap;
    for (const f of r.frames) {
      const sil = new Img(f.w, f.h);
      for (let yy = 0; yy < f.h; yy++) for (let xx = 0; xx < f.w; xx++) if (f.opaque(xx, yy)) sil.set(xx, yy, [20, 18, 30]);
      drawBig(out, sil, x, y, 2, () => [235, 235, 240]);
      x += f.w * 2 + gap;
    }
    y += lh * 2 + gap * 2;
  }
  return out;
}

const isMain = process.argv[1]?.endsWith('look.ts') === true;
if (isMain) {
  const args = process.argv.slice(2);
  const opt = (k: string): string | undefined => {
    const i = args.indexOf(k);
    if (i < 0) return undefined;
    const v = args[i + 1];
    args.splice(i, 2);
    return v;
  };
  const scale = Number(opt('--scale') ?? '8');
  const dir = opt('--dir') ?? 'assets/sprites/gba';
  const outPath = opt('--out');
  const [name, ...want] = args;
  if (name === undefined) throw new Error('usage: look.ts <sheet> [anim ...]');
  const s = loadSheet(name, dir);
  const anims = want.length > 0 ? want : Object.keys(s.json.anims);
  lookSheet(s, anims, scale).save(outPath ?? `/tmp/look-${name}.png`);
  console.log(outPath ?? `/tmp/look-${name}.png`);
}
