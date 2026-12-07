import { readFileSync } from 'node:fs';
import jpeg from 'jpeg-js';
import { INTERNAL, PAGE } from '../config';
import { Img } from '../image';
import { colour, type RGB } from '../palette';

/** 4 x 4 Bayer matrix, values 0..15. */
const BAYER = [0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5];

type Hsv = { h: number; s: number; v: number };

function hsv(r: number, g: number, b: number): Hsv {
  const mx = Math.max(r, g, b);
  const mn = Math.min(r, g, b);
  const d = mx - mn;
  let h = 0;
  if (d > 0) {
    if (mx === r) h = 60 * (((g - b) / d) % 6);
    else if (mx === g) h = 60 * ((b - r) / d + 2);
    else h = 60 * ((r - g) / d + 4);
  }
  return { h: (h + 360) % 360, s: mx === 0 ? 0 : d / mx, v: mx / 255 };
}

/** Picks a tone of a class by value: darker input gives a darker step. Thresholds are in value units. */
function byValue(
  v: number,
  steps: readonly RGB[],
  cuts: readonly number[]
): RGB {
  let i = 0;
  for (const c of cuts) if (v > c) i++;
  const t = steps[Math.min(i, steps.length - 1)];
  if (t === undefined) throw new Error('empty tone class');
  return t;
}

const PARCHMENT = [colour('earth', 3), colour('earth', 4), colour('earth', 5)];
// Backdrop ink is one to two steps lighter than sprite outlines, so the page never competes with the action.
const INK = [colour('robe', 2), colour('earth', 1), colour('earth', 2)];
const RED = [colour('red', 3), colour('red', 4)];
const BLUE = [colour('blue', 1), colour('blue', 2), colour('blue', 3)];
const GOLD = [colour('wood', 3), colour('wood', 4), colour('wood', 5)];

/**
 * Classifies a scan colour into a page class by hue and saturation, then
 * picks a tone in that class by value. This keeps the blank parchment calm
 * and gives gold leaf its own ramp instead of beige.
 */
function pageTone(r: number, g: number, b: number): RGB {
  const c = hsv(r, g, b);
  if (c.v < 0.42) return byValue(c.v, INK, [0.25, 0.36]);
  if (c.s > 0.3 && (c.h < 20 || c.h > 330) && c.v < 0.85)
    return byValue(c.v, RED, [0.62]);
  if (c.h > 180 && c.h < 260 && c.s > 0.18)
    return byValue(c.v, BLUE, [0.45, 0.62]);
  if (c.h >= 30 && c.h <= 62 && c.s > 0.36 && c.v > 0.5)
    return byValue(c.v, GOLD, [0.68, 0.82]);
  if (c.v < 0.6) return byValue(c.v, INK, [0.47, 0.54]);
  return byValue(c.v, PARCHMENT, [0.74, 0.8]);
}

/**
 * The manuscript page as pixels: a region of the real scan, box-filtered to
 * the internal resolution, then each pixel snapped to the nearest page tone
 * after a light ordered dither. Script, initials, and line fillers survive as
 * shapes because the region is chosen so a script line is about 30 px apart.
 */
export function pageBackdrop(): Img {
  const raw = jpeg.decode(readFileSync(PAGE.source), { useTArray: true });
  const [rx, ry, rw, rh] = PAGE.region;
  const out = new Img(INTERNAL.w, INTERNAL.h);
  const sx = rw / out.w;
  const sy = rh / out.h;
  for (let y = 0; y < out.h; y++) {
    for (let x = 0; x < out.w; x++) {
      // Area filter: the mean of the source pixels under this output pixel.
      let r = 0;
      let g = 0;
      let b = 0;
      let n = 0;
      for (
        let yy = Math.floor(ry + y * sy);
        yy < Math.floor(ry + (y + 1) * sy);
        yy++
      ) {
        for (
          let xx = Math.floor(rx + x * sx);
          xx < Math.floor(rx + (x + 1) * sx);
          xx++
        ) {
          const i = (yy * raw.width + xx) * 4;
          r += raw.data[i] ?? 0;
          g += raw.data[i + 1] ?? 0;
          b += raw.data[i + 2] ?? 0;
          n++;
        }
      }
      const d = ((BAYER[(y % 4) * 4 + (x % 4)] ?? 0) / 15 - 0.5) * PAGE.dither;
      out.set(x, y, pageTone(r / n + d, g / n + d, b / n + d));
    }
  }
  ageing(out);
  return out;
}

/** One parchment step darker, for edges and stains. Ink and colour are left alone. */
function darken(img: Img, x: number, y: number): void {
  const i = (y * img.w + x) * 4;
  const c: RGB = [img.data[i] ?? 0, img.data[i + 1] ?? 0, img.data[i + 2] ?? 0];
  const same = (a: RGB): boolean =>
    a[0] === c[0] && a[1] === c[1] && a[2] === c[2];
  const [p3, p4, p5] = PARCHMENT;
  if (p5 !== undefined && p4 !== undefined && same(p5)) img.set(x, y, p4);
  else if (p4 !== undefined && p3 !== undefined && same(p4)) img.set(x, y, p3);
}

/** Page edge darkening, stains, and faint scribe ruling in the blank margin. */
function ageing(img: Img): void {
  const bayer = (x: number, y: number): number =>
    (BAYER[(y % 4) * 4 + (x % 4)] ?? 0) / 16;
  for (let y = 0; y < img.h; y++) {
    for (let x = 0; x < img.w; x++) {
      const edge = Math.min(x, img.w - 1 - x);
      if (edge < PAGE.edge && bayer(x, y) < 1 - edge / PAGE.edge)
        darken(img, x, y);
      for (const [cx, cy, r] of PAGE.stains) {
        // Irregular rim: the radius wobbles with the angle, so stains are not stamped circles.
        const ang = Math.atan2(y - cy, x - cx);
        const d =
          Math.hypot(x - cx, (y - cy) * 1.3) /
          (1 + 0.22 * Math.sin(3 * ang + cx) + 0.14 * Math.sin(5 * ang + cy));
        // A stain is darker at its rim than inside, as water stains are.
        if (d < r && bayer(x + 1, y + 2) < (d > r - 2 ? 0.75 : 0.3))
          darken(img, x, y);
      }
    }
  }
  for (const ry of PAGE.ruling)
    for (let x = 6; x < img.w - 6; x += 2) darken(img, x, ry);
}
