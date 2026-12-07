import { mkdirSync, writeFileSync } from 'node:fs';
import { deflateSync } from 'node:zlib';
import { dirname } from 'node:path';
import { PNG } from 'pngjs';
import { RGB, c } from './pal';

const mod = (a: number, n: number): number => ((a % n) + n) % n;

/**
 * An indexed image. Each pixel holds a palette index or -1 (transparent).
 * With wrapX, drawing past the right edge continues at the left edge, so a
 * layer drawn this way tiles horizontally with no seam.
 */
export class Canvas {
  readonly px: Int16Array;
  constructor(
    readonly w: number,
    readonly h: number,
    readonly wrapX = false
  ) {
    this.px = new Int16Array(w * h).fill(-1);
  }

  private ix(x: number, y: number): number {
    x = Math.floor(x);
    y = Math.floor(y);
    if (y < 0 || y >= this.h) return -1;
    if (this.wrapX) x = mod(x, this.w);
    else if (x < 0 || x >= this.w) return -1;
    return y * this.w + x;
  }

  set(x: number, y: number, col: number): void {
    const i = this.ix(x, y);
    if (i >= 0) this.px[i] = col;
  }

  get(x: number, y: number): number {
    const i = this.ix(x, y);
    return i < 0 ? -1 : (this.px[i] ?? -1);
  }

  rect(x: number, y: number, w: number, h: number, col: number): void {
    for (let j = 0; j < h; j++)
      for (let i = 0; i < w; i++) this.set(x + i, y + j, col);
  }

  fill(col: number): void {
    this.px.fill(col);
  }

  /** Paints each pixel of the mask with one colour. */
  mask(m: Mask, col: number): void {
    m.each((x, y) => this.set(x, y, col));
  }

  /** Draws src at (dx, dy), skipping transparent pixels. */
  blit(src: Canvas, dx: number, dy: number, flip = false): void {
    for (let y = 0; y < src.h; y++)
      for (let x = 0; x < src.w; x++) {
        const v = src.px[y * src.w + (flip ? src.w - 1 - x : x)] ?? -1;
        if (v >= 0) this.set(dx + x, dy + y, v);
      }
  }

  /**
   * Hand-typed pixel grid. '.' and ' ' are skipped. Every row must have the
   * same length; a wrong row throws with its number, so typos cannot slip in.
   */
  patch(
    x: number,
    y: number,
    rows: readonly string[],
    legend: Record<string, number>
  ): void {
    const w = rows[0]?.length ?? 0;
    rows.forEach((row, ry) => {
      if (row.length !== w)
        throw new Error(`patch row ${ry} has ${row.length} px, expected ${w}`);
      for (let rx = 0; rx < row.length; rx++) {
        const ch = row[rx] ?? '.';
        if (ch === '.' || ch === ' ') continue;
        const col = legend[ch];
        if (col === undefined) throw new Error(`patch: no legend for '${ch}'`);
        this.set(x + rx, y + ry, col);
      }
    });
  }

  /** Outer outline: each transparent pixel next to an opaque one takes pick(neighbour). */
  outline(pick: (col: number) => number): void {
    const add: [number, number, number][] = [];
    for (let y = 0; y < this.h; y++)
      for (let x = 0; x < this.w; x++) {
        if (this.get(x, y) >= 0) continue;
        for (const [dx, dy] of N4) {
          const n = this.get(x + dx, y + dy);
          if (n >= 0) {
            add.push([x, y, pick(n)]);
            break;
          }
        }
      }
    for (const [x, y, col] of add) this.set(x, y, col);
  }

  /** Replaces colour a by b everywhere. */
  swap(a: number, b: number): void {
    for (let i = 0; i < this.px.length; i++) if (this.px[i] === a) this.px[i] = b;
  }

  clone(): Canvas {
    const o = new Canvas(this.w, this.h, this.wrapX);
    o.px.set(this.px);
    return o;
  }

  /** Cuts a sub-image. */
  crop(x: number, y: number, w: number, h: number): Canvas {
    const o = new Canvas(w, h);
    for (let j = 0; j < h; j++)
      for (let i = 0; i < w; i++) o.set(i, j, this.get(x + i, y + j));
    return o;
  }

  toRGBA(): Uint8Array {
    const out = new Uint8Array(this.w * this.h * 4);
    for (let i = 0; i < this.px.length; i++) {
      const v = this.px[i] ?? -1;
      if (v < 0) continue;
      const p = RGB[v];
      if (p === undefined) continue;
      out[i * 4] = p[0];
      out[i * 4 + 1] = p[1];
      out[i * 4 + 2] = p[2];
      out[i * 4 + 3] = 255;
    }
    return out;
  }

  save(path: string): void {
    savePNG(path, this.w, this.h, this.toRGBA());
  }
}

/**
 * Writes an RGBA image as a PNG. An image of 256 colours or fewer (every
 * landscape file: palette art, hazed by a few blends) is stored as an indexed
 * PNG, lossless and about a quarter of the size; the browser decodes it to
 * the same RGBA, so the texture memory does not change.
 */
export function savePNG(
  path: string,
  w: number,
  h: number,
  rgba: Uint8Array
): void {
  mkdirSync(dirname(path), { recursive: true });
  const indexed = indexedPNG(w, h, rgba);
  if (indexed !== null) {
    writeFileSync(path, indexed);
    return;
  }
  const png = new PNG({ width: w, height: h });
  png.data = Buffer.from(rgba);
  writeFileSync(path, PNG.sync.write(png, { colorType: 6 }));
}

const CRC_TABLE = (() => {
  const t = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    t[n] = c >>> 0;
  }
  return t;
})();

function crc32(buf: Uint8Array): number {
  let c = 0xffffffff;
  for (const b of buf) c = (CRC_TABLE[(c ^ b) & 255] ?? 0) ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

function chunk(type: string, data: Uint8Array): Buffer {
  const out = Buffer.alloc(12 + data.length);
  out.writeUInt32BE(data.length, 0);
  out.write(type, 4, 'ascii');
  out.set(data, 8);
  out.writeUInt32BE(crc32(out.subarray(4, 8 + data.length)), 8 + data.length);
  return out;
}

/**
 * The image as an indexed PNG (colour type 3) at the smallest bit depth that
 * holds its colours, or null when it has more than 256. Colours with alpha
 * below 255 come first in the palette, so the tRNS chunk stays short. The
 * palette order is fixed by the pixels, so the bytes are the same on each bake.
 */
function indexedPNG(w: number, h: number, rgba: Uint8Array): Buffer | null {
  const n = w * h;
  const view = new DataView(rgba.buffer, rgba.byteOffset, rgba.byteLength);
  const seen = new Map<number, number>();
  for (let i = 0; i < n; i++) {
    const v = view.getUint32(i * 4);
    if (!seen.has(v)) {
      if (seen.size === 256) return null;
      seen.set(v, seen.size);
    }
  }
  const colours = [...seen.keys()].sort((a, b) => Number((a & 255) === 255) - Number((b & 255) === 255) || (seen.get(a) ?? 0) - (seen.get(b) ?? 0));
  const index = new Map(colours.map((v, i) => [v, i]));
  const depth = colours.length <= 2 ? 1 : colours.length <= 4 ? 2 : colours.length <= 16 ? 4 : 8;
  const perByte = 8 / depth;
  const stride = Math.ceil(w / perByte);
  const raw = new Uint8Array((stride + 1) * h);
  for (let y = 0; y < h; y++) {
    const row = y * (stride + 1);
    for (let x = 0; x < w; x++) {
      const p = index.get(view.getUint32((y * w + x) * 4)) ?? 0;
      const at = row + 1 + Math.floor(x / perByte);
      raw[at] = (raw[at] ?? 0) | (p << (8 - depth * ((x % perByte) + 1)));
    }
  }
  const plte = new Uint8Array(colours.length * 3);
  colours.forEach((v, i) => plte.set([(v >>> 24) & 255, (v >>> 16) & 255, (v >>> 8) & 255], i * 3));
  const translucent = colours.filter((v) => (v & 255) !== 255).map((v) => v & 255);
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(w, 0);
  ihdr.writeUInt32BE(h, 4);
  ihdr.set([depth, 3, 0, 0, 0], 8);
  return Buffer.concat([
    Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
    chunk('IHDR', ihdr),
    chunk('PLTE', plte),
    ...(translucent.length > 0 ? [chunk('tRNS', Uint8Array.from(translucent))] : []),
    chunk('IDAT', deflateSync(raw, { level: 9 })),
    chunk('IEND', new Uint8Array(0)),
  ]);
}

export const N4: readonly [number, number][] = [
  [1, 0],
  [-1, 0],
  [0, 1],
  [0, -1],
];

/**
 * A shape mask. Shapes are added with code helpers; each mass is then painted
 * with its ramp by paint(). belowInside makes rows under the image count as
 * inside, for masses (hills, ground) that continue below the layer.
 */
export class Mask {
  readonly bits: Uint8Array;
  belowInside = false;
  constructor(
    readonly w: number,
    readonly h: number,
    readonly wrapX = false
  ) {
    this.bits = new Uint8Array(w * h);
  }

  private ix(x: number, y: number): number {
    x = Math.floor(x);
    y = Math.floor(y);
    if (y < 0 || y >= this.h) return -1;
    if (this.wrapX) x = mod(x, this.w);
    else if (x < 0 || x >= this.w) return -1;
    return y * this.w + x;
  }

  set(x: number, y: number, on = true): void {
    const i = this.ix(x, y);
    if (i >= 0) this.bits[i] = on ? 1 : 0;
  }

  has(x: number, y: number): boolean {
    if (this.belowInside && y >= this.h) {
      return this.wrapX || (x >= 0 && x < this.w);
    }
    const i = this.ix(x, y);
    return i >= 0 && this.bits[i] === 1;
  }

  each(f: (x: number, y: number) => void): void {
    for (let y = 0; y < this.h; y++)
      for (let x = 0; x < this.w; x++) if (this.bits[y * this.w + x]) f(x, y);
  }

  rect(x: number, y: number, w: number, h: number, on = true): this {
    for (let j = 0; j < h; j++)
      for (let i = 0; i < w; i++) this.set(x + i, y + j, on);
    return this;
  }

  /** Filled ellipse tested at pixel centres. */
  ellipse(cx: number, cy: number, rx: number, ry: number, on = true): this {
    for (let y = Math.floor(cy - ry - 1); y <= cy + ry + 1; y++)
      for (let x = Math.floor(cx - rx - 1); x <= cx + rx + 1; x++) {
        const dx = (x + 0.5 - cx) / rx;
        const dy = (y + 0.5 - cy) / ry;
        if (dx * dx + dy * dy <= 1) this.set(x, y, on);
      }
    return this;
  }

  circle(cx: number, cy: number, r: number, on = true): this {
    return this.ellipse(cx, cy, r, r, on);
  }

  roundRect(
    x: number,
    y: number,
    w: number,
    h: number,
    r: number,
    on = true
  ): this {
    for (let j = 0; j < h; j++)
      for (let i = 0; i < w; i++) {
        const qx = Math.max(r - (i + 0.5), i + 0.5 - (w - r), 0);
        const qy = Math.max(r - (j + 0.5), j + 0.5 - (h - r), 0);
        if (qx * qx + qy * qy <= r * r) this.set(x + i, y + j, on);
      }
    return this;
  }

  /** Polygon, even-odd rule at pixel centres. */
  poly(pts: readonly (readonly [number, number])[], on = true): this {
    const ys = pts.map((p) => p[1]);
    const y0 = Math.floor(Math.min(...ys));
    const y1 = Math.ceil(Math.max(...ys));
    for (let y = y0; y <= y1; y++) {
      const sy = y + 0.5;
      const xs: number[] = [];
      for (let i = 0; i < pts.length; i++) {
        const a = pts[i];
        const b = pts[(i + 1) % pts.length];
        if (a === undefined || b === undefined) continue;
        if (a[1] <= sy !== b[1] <= sy) {
          xs.push(a[0] + ((sy - a[1]) / (b[1] - a[1])) * (b[0] - a[0]));
        }
      }
      xs.sort((p, q) => p - q);
      for (let k = 0; k + 1 < xs.length; k += 2) {
        const xa = xs[k] ?? 0;
        const xb = xs[k + 1] ?? 0;
        for (let x = Math.ceil(xa - 0.5); x + 0.5 <= xb; x++) this.set(x, y, on);
      }
    }
    return this;
  }

  /** Fills each column from the profile height down to the bottom. */
  profile(top: (x: number) => number, x0 = 0, x1 = this.w): this {
    for (let x = x0; x < x1; x++) {
      const t = Math.round(top(x));
      for (let y = Math.max(0, t); y < this.h; y++) this.set(x, y);
    }
    return this;
  }

  union(o: Mask, dx = 0, dy = 0): this {
    o.each((x, y) => this.set(x + dx, y + dy));
    return this;
  }

  subtract(o: Mask, dx = 0, dy = 0): this {
    o.each((x, y) => this.set(x + dx, y + dy, false));
    return this;
  }

  count(): number {
    let n = 0;
    for (const b of this.bits) n += b;
    return n;
  }
}

export interface Tones {
  base: number;
  light?: number;
  shadow?: number;
  outline?: number;
  /** Outline tone on the lit top-left edge (one step lighter). */
  outlineLit?: number;
  /** Highest light, in a thin band inside the light band. */
  hi?: number;
}

export interface Shade {
  /** Light band width in px, from the upper left. */
  light?: number;
  /** Shadow band width in px, toward the lower right. */
  shadow?: number;
  /** Also light the flat top (not only the upper-left diagonal). */
  top?: boolean;
  /** Also shade the right side (not only the lower-right diagonal). */
  right?: boolean;
  /** Shade the bottom edge. */
  bottom?: boolean;
}

/**
 * Paints a mass: inner outline, then light band upper-left, shadow band
 * lower-right, base elsewhere. Light from the upper left as the research asks.
 */
export function paint(cv: Canvas, m: Mask, t: Tones, s: Shade = {}): void {
  const o = t.outline !== undefined ? 1 : 0;
  const lb = s.light ?? 2;
  const sb = s.shadow ?? 3;
  const top = s.top ?? true;
  const right = s.right ?? false;
  const bottom = s.bottom ?? true;
  m.each((x, y) => {
    let col = t.base;
    const edge =
      o === 1 &&
      (!m.has(x - 1, y) ||
        !m.has(x + 1, y) ||
        !m.has(x, y - 1) ||
        !m.has(x, y + 1));
    if (edge) {
      const lit = !m.has(x, y - 1) || !m.has(x - 1, y);
      const shadowSide = !m.has(x + 1, y) || !m.has(x, y + 1);
      col =
        lit && !shadowSide && t.outlineLit !== undefined
          ? t.outlineLit
          : (t.outline ?? t.base);
    } else {
      const l = lb + o;
      const sh = sb + o;
      let isLight = false;
      if (t.light !== undefined && lb > 0) {
        for (let k = 1; k <= l && !isLight; k++)
          if (!m.has(x - k, y - k) || (top && !m.has(x, y - k))) isLight = true;
      }
      let isShadow = false;
      if (t.shadow !== undefined && sb > 0 && !isLight) {
        for (let k = 1; k <= sh && !isShadow; k++)
          if (
            !m.has(x + k, y + k) ||
            (right && !m.has(x + k, y)) ||
            (bottom && !m.has(x, y + k))
          )
            isShadow = true;
      }
      if (isLight) {
        col = t.light ?? t.base;
        if (
          t.hi !== undefined &&
          (!m.has(x - 1 - o, y - 1 - o) || !m.has(x, y - 1 - o)) &&
          !m.has(x - 2 - o, y - 2 - o)
        )
          col = t.hi;
      } else if (isShadow) col = t.shadow ?? t.base;
    }
    cv.set(x, y, col);
  });
}

/** 4x4 Bayer threshold 0..15 at a pixel. */
export function bayer(x: number, y: number): number {
  const B = [0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5];
  return B[mod(y, 4) * 4 + mod(x, 4)] ?? 0;
}

/** Seeded PRNG (mulberry32). */
export function rng(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Smooth periodic wave over a tile width, so profiles tile. */
export function wave(
  x: number,
  w: number,
  terms: readonly (readonly [number, number, number])[]
): number {
  let v = 0;
  for (const [cycles, amp, phase] of terms)
    v += amp * Math.sin(((x / w) * cycles + phase) * Math.PI * 2);
  return v;
}

/** Outline colour for a fill: step 0 of its ramp; whites use the stone outline. */
export function outlineOf(col: number): number {
  const r = Math.floor(col / 4);
  if (r === 11) return c('stone', 0);
  return r * 4;
}

/** A tiny 3x5 capital font for signs. */
const GLYPH: Record<string, readonly string[]> = {
  A: ['.#.', '#.#', '###', '#.#', '#.#'],
  B: ['##.', '#.#', '##.', '#.#', '##.'],
  C: ['.##', '#..', '#..', '#..', '.##'],
  D: ['##.', '#.#', '#.#', '#.#', '##.'],
  E: ['###', '#..', '##.', '#..', '###'],
  F: ['###', '#..', '##.', '#..', '#..'],
  G: ['.##', '#..', '#.#', '#.#', '.##'],
  H: ['#.#', '#.#', '###', '#.#', '#.#'],
  I: ['###', '.#.', '.#.', '.#.', '###'],
  K: ['#.#', '#.#', '##.', '#.#', '#.#'],
  L: ['#..', '#..', '#..', '#..', '###'],
  M: ['#...#', '##.##', '#.#.#', '#...#', '#...#'],
  N: ['#..#', '##.#', '#.##', '#..#', '#..#'],
  O: ['.#.', '#.#', '#.#', '#.#', '.#.'],
  P: ['##.', '#.#', '##.', '#..', '#..'],
  R: ['##.', '#.#', '##.', '#.#', '#.#'],
  S: ['.##', '#..', '.#.', '..#', '##.'],
  T: ['###', '.#.', '.#.', '.#.', '.#.'],
  U: ['#.#', '#.#', '#.#', '#.#', '###'],
  V: ['#.#', '#.#', '#.#', '#.#', '.#.'],
  W: ['#...#', '#...#', '#.#.#', '##.##', '#...#'],
  Y: ['#.#', '#.#', '.#.', '.#.', '.#.'],
  '!': ['#', '#', '#', '.', '#'],
  '?': ['##.', '..#', '.#.', '...', '.#.'],
  '>': ['#..', '.#.', '..#', '.#.', '#..'],
  ' ': ['..', '..', '..', '..', '..'],
};

export function textWidth(s: string): number {
  let w = 0;
  for (const ch of s) w += (GLYPH[ch]?.[0]?.length ?? 3) + 1;
  return w - 1;
}

export function text(cv: Canvas, s: string, x: number, y: number, col: number): void {
  let cx = x;
  for (const ch of s) {
    const g = GLYPH[ch];
    if (g === undefined) throw new Error(`no glyph ${ch}`);
    g.forEach((row, ry) => {
      for (let rx = 0; rx < row.length; rx++)
        if (row[rx] === '#') cv.set(cx + rx, y + ry, col);
    });
    cx += (g[0]?.length ?? 3) + 1;
  }
}
