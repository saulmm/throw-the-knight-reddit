/**
 * Small tools shared by the cosmetic generators: compose a part in the
 * padded knight box, recolour a ramp inside a region (patterns that keep
 * the light and shade), and quad mapping for capes.
 */
import { Img, hex } from '../image';
import { compose, Layer, type Patch } from '../gba/draw';
import { GBA, type Ramp } from '../gba/style';
import { BOX_H, BOX_W } from './rig';

/** A part built from layers and patches, in the padded box. */
export function part(layers: readonly Layer[], patches: readonly Patch[] = [], w = BOX_W, h = BOX_H): Img {
  return compose({ w, h, layers, patches });
}

/** A new empty layer in the padded box. */
export function layer(name: string, ramp: Ramp, z: number, band = 1, noOutline = false, w = BOX_W, h = BOX_H): Layer {
  return new Layer(name, w, h, ramp, z, band, noOutline);
}

function same(img: Img, i: number, c: readonly [number, number, number]): boolean {
  return img.data[i + 3] === 255 && img.data[i] === c[0] && img.data[i + 1] === c[1] && img.data[i + 2] === c[2];
}

/**
 * Recolours the pixels where `where(x, y)` is true from one ramp to another,
 * step for step. `steps` limits which steps change (the outline usually
 * stays, so a pattern never breaks the silhouette's edge).
 */
export function recolour(img: Img, from: Ramp, to: Ramp, where: (x: number, y: number) => boolean, steps: readonly number[] = [1, 2, 3]): void {
  const src = GBA[from].map(hex);
  const dst = GBA[to].map(hex);
  for (let y = 0; y < img.h; y++)
    for (let x = 0; x < img.w; x++) {
      if (!where(x, y)) continue;
      const i = (y * img.w + x) * 4;
      for (const s of steps) {
        const c = src[s];
        const d = dst[s];
        if (c !== undefined && d !== undefined && same(img, i, c)) {
          img.set(x, y, d);
          break;
        }
      }
    }
}

/** Like recolour, but each step of `from` goes to any tone (for white cloth: base to ink white, shade to stone). */
export function recolourTo(img: Img, from: Ramp, to: (step: number) => readonly [Ramp, number], where: (x: number, y: number) => boolean, steps: readonly number[] = [1, 2, 3]): void {
  const src = GBA[from].map(hex);
  for (let y = 0; y < img.h; y++)
    for (let x = 0; x < img.w; x++) {
      if (!where(x, y)) continue;
      const i = (y * img.w + x) * 4;
      for (const s of steps) {
        const c = src[s];
        if (c === undefined || !same(img, i, c)) continue;
        const [r, k] = to(s);
        img.set(x, y, hex(GBA[r][k] ?? GBA[r][2]));
        break;
      }
    }
}

/** Sets one pixel to a ramp step, only where the image already has a pixel (or anywhere with `force`). */
export function dot(img: Img, x: number, y: number, ramp: Ramp, step: number, force = false): void {
  if (!force && !img.opaque(x, y)) return;
  img.set(x, y, hex(GBA[ramp][step] ?? GBA[ramp][2]));
}

export type Pt = readonly [number, number];

/**
 * Inverse bilinear mapping (after Inigo Quilez): the (u, v) of point p in the
 * quad a-b-c-d, where p(u, v) = a + (b - a) u + (d - a) v + (a - b + c - d) u v.
 * Returns null when there is no real solution.
 */
export function invBilinear(p: Pt, a: Pt, b: Pt, c: Pt, d: Pt): [number, number] | null {
  const e: Pt = [b[0] - a[0], b[1] - a[1]];
  const f: Pt = [d[0] - a[0], d[1] - a[1]];
  const g: Pt = [a[0] - b[0] + c[0] - d[0], a[1] - b[1] + c[1] - d[1]];
  const h: Pt = [p[0] - a[0], p[1] - a[1]];
  const cross = (u: Pt, v: Pt): number => u[0] * v[1] - u[1] * v[0];
  const k2 = cross(g, f);
  const k1 = cross(e, f) + cross(h, g);
  const k0 = cross(h, e);
  let v: number;
  if (Math.abs(k2) < 1e-6) {
    if (Math.abs(k1) < 1e-9) return null;
    v = -k0 / k1;
  } else {
    let w = k1 * k1 - 4 * k0 * k2;
    if (w < 0) return null;
    w = Math.sqrt(w);
    const v1 = (-k1 - w) / (2 * k2);
    const v2 = (-k1 + w) / (2 * k2);
    // Take the root that gives a sensible u; prefer the one inside [0, 1].
    v = v1 >= -0.5 && v1 <= 1.5 ? v1 : v2;
  }
  const den = e[0] + g[0] * v;
  const den2 = e[1] + g[1] * v;
  const u = Math.abs(den) > Math.abs(den2) ? (h[0] - f[0] * v) / den : (h[1] - f[1] * v) / den2;
  return [u, v];
}

/** Total opaque pixels, for checks. */
export function area(img: Img): number {
  let n = 0;
  for (let i = 3; i < img.data.length; i += 4) if ((img.data[i] ?? 0) > 0) n++;
  return n;
}
