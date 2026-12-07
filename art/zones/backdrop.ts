/**
 * A painter for the baked backdrop strips (far and mid planes).
 *
 * The strips hold palette colours blended toward each zone's horizon (the
 * haze method of strips.ts), so a plane is an RGBA buffer, not an indexed
 * canvas. Painters work in a zone's local frame: x is layer pixels from the
 * zone's start in the plane, h is pixels above the baseline (the ground
 * line), up positive. Every write is clipped to the zone's span, so each
 * zone owns its stretch of the strip; join pieces are drawn last, unclipped.
 */
import { RGB } from './pal';

export type Rgb = readonly [number, number, number];

const lerp = (a: number, b: number, t: number): number => a + (b - a) * t;

/** A palette colour blended `haze` (0..1) toward `hz`. */
export function hazed(idx: number, haze: number, hz: Rgb): Rgb {
  const p = RGB[idx] ?? [255, 0, 255];
  return [Math.round(lerp(p[0], hz[0], haze)), Math.round(lerp(p[1], hz[1], haze)), Math.round(lerp(p[2], hz[2], haze))];
}

/** RGB of a palette index. */
export function rgbOf(idx: number): Rgb {
  return RGB[idx] ?? [255, 0, 255];
}

/** 4x4 Bayer threshold 0..15. */
export function bayer4(x: number, y: number): number {
  const B = [0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5];
  return B[(((y % 4) + 4) % 4) * 4 + (((x % 4) + 4) % 4)] ?? 0;
}

/** Seeded hash of an integer to 0..1. */
export function hash1(n: number, seed: number): number {
  let h = (Math.imul(n | 0, 374761393) + Math.imul(seed | 0, 668265263)) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  h ^= h >>> 16;
  return (h >>> 0) / 4294967296;
}

/** Smooth 1D value noise in -1..1 with lattice spacing `period` px; never repeats. */
export function noise(seed: number, period: number): (x: number) => number {
  return (x: number) => {
    const t = x / period;
    const i = Math.floor(t);
    const f = t - i;
    const s = f * f * (3 - 2 * f);
    return lerp(hash1(i, seed), hash1(i + 1, seed), s) * 2 - 1;
  };
}

/** Sum of noises: [period, amplitude] pairs. */
export function fbm(seed: number, octaves: readonly (readonly [number, number])[]): (x: number) => number {
  const fs = octaves.map(([p], i) => noise(seed * 31 + i * 7, p));
  return (x: number) => octaves.reduce((a, [, amp], i) => a + amp * (fs[i]?.(x) ?? 0), 0);
}

/** Smoothstep of t from 0..1. */
export function smooth01(t: number): number {
  const x = Math.max(0, Math.min(1, t));
  return x * x * (3 - 2 * x);
}

export class Plane {
  readonly d: Uint8Array;
  /** Absolute strip x of the local origin. */
  ox = 0;
  /** Absolute clip range [x0, x1). */
  x0 = 0;
  x1: number;
  /** Horizon colour of the zone being painted (for hazed tones). */
  hz: Rgb = [255, 255, 255];
  /** Every write is blended this share (0..1) toward hz: one paler step for a loud zone (strips.ts PALE). */
  pale = 0;

  constructor(
    readonly W: number,
    readonly H: number,
    /** Rows under the ground line. */
    readonly base: number,
    /** Layer pixels per world metre. */
    readonly ppm: number,
    /** Strip x of world metre 0. */
    readonly origin: number
  ) {
    this.d = new Uint8Array(W * H * 4);
    this.x1 = W;
  }

  /** Highest height a pixel can have. */
  get top(): number {
    return this.H - this.base;
  }

  /** Local x of a world metre. */
  m(metres: number): number {
    return this.origin + metres * this.ppm - this.ox;
  }

  /** Sets the local frame and clip for a zone. */
  frame(ox: number, x0: number, x1: number, hz: Rgb): void {
    this.ox = Math.round(ox);
    this.x0 = Math.max(0, Math.floor(x0));
    this.x1 = Math.min(this.W, Math.ceil(x1));
    this.hz = hz;
  }

  /** Clip to the whole strip (for join pieces). */
  unclip(): void {
    this.x0 = 0;
    this.x1 = this.W;
  }

  /** A palette tone hazed toward the current horizon. */
  t(idx: number, haze: number): Rgb {
    return hazed(idx, haze, this.hz);
  }

  /** Row index of the pixel whose top edge is at height h. */
  row(h: number): number {
    return this.H - this.base - Math.round(h);
  }

  /** Is local x inside the clip? Returns the absolute column or -1. */
  col(x: number): number {
    const ax = Math.round(x) + this.ox;
    return ax < this.x0 || ax >= this.x1 ? -1 : ax;
  }

  setAbs(ax: number, r: number, c: Rgb): void {
    if (r < 0 || r >= this.H || ax < 0 || ax >= this.W) return;
    const i = (r * this.W + ax) * 4;
    const k = this.pale;
    this.d[i] = k > 0 ? Math.round(lerp(c[0], this.hz[0], k)) : c[0];
    this.d[i + 1] = k > 0 ? Math.round(lerp(c[1], this.hz[1], k)) : c[1];
    this.d[i + 2] = k > 0 ? Math.round(lerp(c[2], this.hz[2], k)) : c[2];
    this.d[i + 3] = 255;
  }

  clearAbs(ax: number, r: number): void {
    if (r < 0 || r >= this.H || ax < 0 || ax >= this.W) return;
    this.d[(r * this.W + ax) * 4 + 3] = 0;
  }

  /** Is the pixel at local (x, h) painted? */
  has(x: number, h: number): boolean {
    const ax = Math.round(x) + this.ox;
    const r = this.row(h) - 1;
    if (r < 0 || r >= this.H || ax < 0 || ax >= this.W) return false;
    return (this.d[(r * this.W + ax) * 4 + 3] ?? 0) > 0;
  }

  /** One pixel at local x, the pixel just under height h. */
  px(x: number, h: number, c: Rgb): void {
    const ax = this.col(x);
    if (ax < 0) return;
    this.setAbs(ax, this.row(h) - 1, c);
  }

  /** Fills column x from height hTop down to height hBot (default: the strip bottom). */
  vspan(x: number, hTop: number, c: Rgb, hBot = -Infinity): void {
    const ax = this.col(x);
    if (ax < 0) return;
    const r0 = Math.max(0, this.row(hTop));
    const r1 = hBot === -Infinity ? this.H : Math.min(this.H, this.row(hBot));
    for (let r = r0; r < r1; r++) this.setAbs(ax, r, c);
  }

  /** Clears column x from height hTop down to hBot (punches sky through). */
  vclear(x: number, hTop: number, hBot: number): void {
    const ax = this.col(x);
    if (ax < 0) return;
    const r0 = Math.max(0, this.row(hTop));
    const r1 = Math.min(this.H, this.row(hBot));
    for (let r = r0; r < r1; r++) this.clearAbs(ax, r);
  }

  /** Fills each column in [xa, xb) from f(x) down to floor (default: the bottom). */
  profile(xa: number, xb: number, f: (x: number) => number, c: Rgb | ((x: number, h: number) => Rgb | null), floor = -Infinity): void {
    for (let x = Math.floor(xa); x < xb; x++) {
      const h = f(x);
      if (!Number.isFinite(h)) continue;
      if (typeof c === 'function') {
        const ax = this.col(x);
        if (ax < 0) continue;
        const r0 = Math.max(0, this.row(h));
        const r1 = floor === -Infinity ? this.H : Math.min(this.H, this.row(floor));
        for (let r = r0; r < r1; r++) {
          const hh = this.H - this.base - r;
          const cc = c(x, hh);
          if (cc !== null) this.setAbs(ax, r, cc);
        }
      } else this.vspan(x, h, c, floor);
    }
  }

  /** Polygon in local (x, h); even-odd at pixel centres. */
  poly(pts: readonly (readonly [number, number])[], c: Rgb | ((x: number, h: number) => Rgb | null)): void {
    // Work in rows: y = row index.
    const P = pts.map(([x, h]) => [x, this.H - this.base - h] as const);
    const ys = P.map((p) => p[1]);
    const y0 = Math.max(0, Math.floor(Math.min(...ys)));
    const y1 = Math.min(this.H - 1, Math.ceil(Math.max(...ys)));
    for (let y = y0; y <= y1; y++) {
      const sy = y + 0.5;
      const xs: number[] = [];
      for (let i = 0; i < P.length; i++) {
        const a = P[i];
        const b = P[(i + 1) % P.length];
        if (a === undefined || b === undefined) continue;
        if (a[1] <= sy !== b[1] <= sy) xs.push(a[0] + ((sy - a[1]) / (b[1] - a[1])) * (b[0] - a[0]));
      }
      xs.sort((p, q) => p - q);
      for (let k = 0; k + 1 < xs.length; k += 2) {
        for (let x = Math.ceil((xs[k] ?? 0) - 0.5); x + 0.5 <= (xs[k + 1] ?? 0); x++) {
          const ax = this.col(x);
          if (ax < 0) continue;
          if (typeof c === 'function') {
            const cc = c(x, this.H - this.base - y);
            if (cc !== null) this.setAbs(ax, y, cc);
          } else this.setAbs(ax, y, c);
        }
      }
    }
  }

  /** Filled ellipse centred at local (cx, ch). */
  ellipse(cx: number, ch: number, rx: number, rh: number, c: Rgb | ((x: number, h: number) => Rgb | null)): void {
    for (let x = Math.floor(cx - rx - 1); x <= cx + rx + 1; x++) {
      const dx = (x + 0.5 - cx) / rx;
      if (Math.abs(dx) > 1) continue;
      const half = rh * Math.sqrt(1 - dx * dx);
      const ax = this.col(x);
      if (ax < 0) continue;
      const r0 = Math.max(0, Math.round(this.row(ch + half)));
      const r1 = Math.min(this.H, Math.round(this.row(ch - half)));
      for (let r = r0; r < r1; r++) {
        if (typeof c === 'function') {
          const cc = c(x, this.H - this.base - r);
          if (cc !== null) this.setAbs(ax, r, cc);
        } else this.setAbs(ax, r, c);
      }
    }
  }

  /** A filled rectangle from (x, h) going right w and down to h - hh. */
  rect(x: number, h: number, w: number, hh: number, c: Rgb): void {
    for (let i = 0; i < w; i++) this.vspan(x + i, h, c, h - hh);
  }

  /** A line of thickness 1..n between two local points. */
  line(xa: number, ha: number, xb: number, hb: number, c: Rgb, thick = 1): void {
    const n = Math.max(1, Math.ceil(Math.max(Math.abs(xb - xa), Math.abs(hb - ha))));
    for (let i = 0; i <= n; i++) {
      const x = lerp(xa, xb, i / n);
      const h = lerp(ha, hb, i / n);
      for (let dx = 0; dx < thick; dx++) for (let dh = 0; dh < thick; dh++) this.px(Math.round(x) + dx, Math.round(h) + dh, c);
    }
  }
}
