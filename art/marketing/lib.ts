/**
 * Shared helpers for the store and community art (art/marketing/). They
 * read the game's baked sheets and the zone strips, and compose them at
 * native pixel size. Nothing here writes into assets/sprites/ or
 * assets/landscape/.
 */
import { readFileSync } from 'node:fs';
import { Img, hex } from '../image';
import type { RGB } from '../palette';

export type SheetJson = {
  frames: Record<string, { x: number; y: number; w: number; h: number }>;
  anims: Record<string, { frames: string[]; holds: number[] }>;
  points: Record<string, unknown>;
};

export function pixel(img: Img, x: number, y: number): RGB | null {
  if (x < 0 || y < 0 || x >= img.w || y >= img.h) return null;
  const i = (y * img.w + x) * 4;
  if ((img.data[i + 3] ?? 0) === 0) return null;
  return [img.data[i] ?? 0, img.data[i + 1] ?? 0, img.data[i + 2] ?? 0];
}

export function crop(src: Img, x: number, y: number, w: number, h: number): Img {
  const out = new Img(w, h);
  for (let yy = 0; yy < h; yy++)
    for (let xx = 0; xx < w; xx++) {
      const c = pixel(src, x + xx, y + yy);
      if (c !== null) out.set(xx, yy, c);
    }
  return out;
}

/** Mirror left to right. */
export function flipX(src: Img): Img {
  const out = new Img(src.w, src.h);
  for (let y = 0; y < src.h; y++)
    for (let x = 0; x < src.w; x++) {
      const c = pixel(src, x, y);
      if (c !== null) out.set(src.w - 1 - x, y, c);
    }
  return out;
}

/** Quarter turns clockwise, exact on the pixel grid. */
export function rot90(src: Img, turns: number): Img {
  let cur = src;
  for (let t = 0; t < ((turns % 4) + 4) % 4; t++) {
    const out = new Img(cur.h, cur.w);
    for (let y = 0; y < cur.h; y++)
      for (let x = 0; x < cur.w; x++) {
        const c = pixel(cur, x, y);
        if (c !== null) out.set(cur.h - 1 - y, x, c);
      }
    cur = out;
  }
  return cur;
}

const sheetCache = new Map<string, { img: Img; json: SheetJson }>();

function sheet(name: string): { img: Img; json: SheetJson } {
  let s = sheetCache.get(name);
  if (s === undefined) {
    s = {
      img: Img.load(`assets/sprites/gba/${name}.png`),
      json: JSON.parse(readFileSync(`assets/sprites/gba/${name}.json`, 'utf8')) as SheetJson,
    };
    sheetCache.set(name, s);
  }
  return s;
}

/** One frame of an animation of a game sheet, as baked (sheets are at 1x). */
export function frame(name: string, anim: string, index = 0): Img {
  const { img, json } = sheet(name);
  const a = json.anims[anim];
  if (a === undefined) throw new Error(`${name}: no anim ${anim}`);
  const key = a.frames[Math.min(index, a.frames.length - 1)];
  const f = key === undefined ? undefined : json.frames[key];
  if (f === undefined) throw new Error(`${name}: no frame ${anim}[${index}]`);
  return crop(img, f.x, f.y, f.w, f.h);
}

export function frameCount(name: string, anim: string): number {
  return sheet(name).json.anims[anim]?.frames.length ?? 0;
}

export function points(name: string): Record<string, unknown> {
  return sheet(name).json.points;
}

/** Fills a rectangle. */
export function rect(dst: Img, x: number, y: number, w: number, h: number, c: RGB): void {
  for (let yy = y; yy < y + h; yy++) for (let xx = x; xx < x + w; xx++) dst.set(xx, yy, c);
}

/** Converts to greyscale (Rec. 601 luma), for the contrast check. */
export function grey(src: Img): Img {
  const out = new Img(src.w, src.h);
  for (let y = 0; y < src.h; y++)
    for (let x = 0; x < src.w; x++) {
      const c = pixel(src, x, y);
      if (c === null) continue;
      const l = Math.round(0.299 * c[0] + 0.587 * c[1] + 0.114 * c[2]);
      out.set(x, y, [l, l, l]);
    }
  return out;
}

/** Box-filtered reduction, only for review views (never for delivered art). */
export function shrink(src: Img, k: number): Img {
  const out = new Img(Math.floor(src.w / k), Math.floor(src.h / k));
  for (let y = 0; y < out.h; y++)
    for (let x = 0; x < out.w; x++) {
      let r = 0, g = 0, b = 0, n = 0;
      for (let yy = 0; yy < k; yy++)
        for (let xx = 0; xx < k; xx++) {
          const c = pixel(src, x * k + xx, y * k + yy);
          if (c === null) continue;
          r += c[0]; g += c[1]; b += c[2]; n++;
        }
      if (n > 0) out.set(x, y, [Math.round(r / n), Math.round(g / n), Math.round(b / n)]);
    }
  return out;
}

export { Img, hex };
export type { RGB };
