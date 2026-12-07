/**
 * Review renders: a zone composed at phone size, and the whole journey.
 * The layout follows zones.json: sky fixed with its bottom on the ground line,
 * layers placed by baseline on the ground line, ground strip by topEdge,
 * props centred on xM. The game may differ in details such as vertical
 * parallax; these renders judge the art, not the camera.
 */
import { Canvas, Mask, bayer, paint, rng, savePNG } from './canvas';
import { RGB, c, WHITE } from './pal';
import type { ZoneArt } from './types';

const mod = (a: number, n: number): number => ((a % n) + n) % n;

interface View {
  w: number;
  h: number;
  groundY: number;
  /** Layer x for screen column sx at parallax p. */
  src: (sx: number, p: number) => number;
  /** Should this zone draw at (sx, y)? */
  include: (sx: number, y: number) => boolean;
  /** Ground ownership is a hard cut, not a dither. */
  groundInclude: (sx: number) => boolean;
  /** World metres at screen column sx (ground plane). */
  m: (sx: number) => number;
}

function drawSky(t: Canvas, z: ZoneArt, v: View): void {
  const s = z.sky;
  const top = v.groundY - s.h;
  for (let y = 0; y < v.h; y++)
    for (let x = 0; x < v.w; x++) {
      if (!v.include(x, y)) continue;
      const sy = Math.max(0, Math.min(s.h - 1, y - top));
      t.set(x, y, s.get(mod(x, s.w), sy));
    }
}

function drawClouds(t: Canvas, z: ZoneArt, v: View): void {
  z.clouds.forEach((cl, i) => {
    const r = rng(1000 + i * 77);
    for (let k = 0; k < cl.count; k++) {
      const span = 1400;
      const bx = r() * span;
      if (cl.parallax === 0 && cl.speed === 0) {
        // A fixed sky object (the sun or a planet): upper right of the screen.
        const x = Math.round(v.w * 0.68);
        const y = Math.round(Math.max(8, v.groundY - 170 - cl.cv.h));
        blitIf(t, cl.cv, x, y, v);
        continue;
      }
      const yy = v.groundY - 110 - r() * Math.max(140, v.groundY * 0.8) - cl.cv.h;
      const x = mod(bx - v.src(0, cl.parallax), span) - cl.cv.w;
      for (let rep = x; rep < v.w; rep += span) blitIf(t, cl.cv, Math.round(rep), Math.round(yy), v);
    }
  });
}

function blitIf(t: Canvas, src: Canvas, dx: number, dy: number, v: View): void {
  for (let y = 0; y < src.h; y++)
    for (let x = 0; x < src.w; x++) {
      const col = src.get(x, y);
      const sx = dx + x;
      const sy = dy + y;
      if (col < 0 || sx < 0 || sx >= v.w || sy < 0 || sy >= v.h) continue;
      if (!v.include(sx, sy)) continue;
      t.set(sx, sy, col);
    }
}

function drawLayers(t: Canvas, z: ZoneArt, v: View): void {
  for (const l of z.layers) {
    const top = v.groundY + l.baseline - l.cv.h;
    for (let x = 0; x < v.w; x++) {
      const lx = mod(Math.floor(v.src(x, l.parallax)), l.cv.w);
      for (let y = Math.max(0, top); y < v.h; y++) {
        const ly = y - top;
        if (ly >= l.cv.h) break;
        const col = l.cv.get(lx, ly);
        if (col >= 0 && v.include(x, y)) t.set(x, y, col);
      }
    }
  }
}

/** The world ends at the rim prop of the last zone; no ground after it. */
export const GROUND_END_M = 2024;

function drawGround(t: Canvas, z: ZoneArt, v: View): void {
  const g = z.ground.cv;
  const top = v.groundY - z.ground.topEdge;
  for (let x = 0; x < v.w; x++) {
    if (!v.groundInclude(x)) continue;
    if (v.m(x) >= GROUND_END_M) continue;
    const gx = mod(Math.floor(v.src(x, 1)), g.w);
    for (let y = Math.max(0, top); y < v.h; y++) {
      const gy = Math.min(g.h - 1, y - top);
      const col = g.get(gx, gy);
      if (col >= 0) t.set(x, y, col);
    }
  }
}

function drawProps(t: Canvas, z: ZoneArt, v: View, frame = 0): void {
  for (const p of z.props) {
    const f = p.frames[frame % p.frames.length] as Canvas;
    for (const xm of p.at) {
      const x = Math.round(xm * 2 - v.src(0, p.parallax) - f.w / 2);
      const y = v.groundY + p.baseline - f.h;
      if (x > v.w || x + f.w < 0) continue;
      t.blit(f, x, y);
    }
  }
}

/** A bright 28 px placeholder character: a round body with eyes. */
export function placeholder(): Canvas {
  const cv = new Canvas(24, 30);
  const body = new Mask(24, 30).ellipse(12, 16, 10, 12);
  paint(cv, body, { base: c('fire', 1), light: c('fire', 2), shadow: c('red', 1), outline: c('red', 0) }, { light: 2, shadow: 2 });
  const hat = new Mask(24, 30).ellipse(12, 6, 6, 5);
  paint(cv, hat, { base: c('purple', 2), light: c('purple', 3), shadow: c('purple', 1), outline: c('purple', 0) }, { light: 1, shadow: 1 });
  cv.patch(13, 13, ['KW.KW', 'KK.KK', 'KK.KK'], { K: c('ink', 0), W: WHITE });
  return cv;
}

function drawChar(t: Canvas, v: View, x: number): void {
  const p = placeholder();
  // 28 px tall from the top of the hat to the feet; feet on the ground line.
  t.blit(p, x, v.groundY - 29);
}

/** Composes one zone alone at a camera centre (metres) and internal view size. */
export function zoneView(z: ZoneArt, camM: number, w: number, h: number): Canvas {
  const groundY = Math.round(h * 0.78);
  const camLeft = camM * 2 - w / 2;
  const v: View = {
    w,
    h,
    groundY,
    src: (sx, p) => camLeft * p + sx,
    include: () => true,
    groundInclude: () => true,
    m: (sx) => (camLeft + sx) / 2,
  };
  const t = new Canvas(w, h);
  drawSky(t, z, v);
  drawClouds(t, z, v);
  drawLayers(t, z, v);
  drawGround(t, z, v);
  drawProps(t, z, v);
  drawChar(t, v, Math.round(w / 2 - 30));
  return t;
}

/**
 * The journey: one long strip with every layer at 1:1 (no parallax stretch),
 * props at their world positions. Zones blend over 40 m (20 m each
 * side of a start) with an ordered dither; the ground cuts at the start.
 */
export function journey(
  zones: { art: ZoneArt; startM: number; endM: number }[],
  fromM: number,
  toM: number,
  h: number
): Canvas {
  const w = Math.round((toM - fromM) * 2);
  const groundY = Math.round(h * 0.8);
  const t = new Canvas(w, h);
  const x0 = fromM * 2;
  const mAt = (sx: number): number => (x0 + sx) / 2;
  const weight = (i: number, sx: number): number => {
    const z = zones[i];
    if (z === undefined) return 0;
    const m = mAt(sx);
    const inA = Math.min(1, Math.max(0, (m - (z.startM - 20)) / 40));
    const outA = i === zones.length - 1 ? 1 : 1 - Math.min(1, Math.max(0, (m - (z.endM - 20)) / 40));
    return i === 0 ? outA : Math.min(inA, outA);
  };
  const views = zones.map((z, i) => {
    const v: View = {
      w,
      h,
      groundY,
      // Layers at 1:1 so the strip shows the art itself, not a 5x stretch.
      src: (sx) => x0 + sx + 400,
      include: (sx, y) => {
        const a = weight(i, sx);
        if (a <= 0) return false;
        if (a >= 1) return true;
        // The later zone dithers in over the earlier one.
        return bayer(sx, y) < a * 16;
      },
      groundInclude: (sx) => {
        const m = mAt(sx);
        return m >= (i === 0 ? -1e9 : z.startM) && m < (i === zones.length - 1 ? 1e9 : z.endM);
      },
      m: mAt,
    };
    return v;
  });
  zones.forEach((z, i) => {
    const v = views[i] as View;
    drawSky(t, z.art, v);
    drawClouds(t, z.art, v);
    drawLayers(t, z.art, v);
  });
  zones.forEach((z, i) => drawGround(t, z.art, views[i] as View));
  for (const z of zones) {
    const v: View = {
      w,
      h,
      groundY,
      src: (sx, p) => x0 * p + sx,
      include: () => true,
      groundInclude: () => true,
      m: mAt,
    };
    drawProps(t, z.art, v);
  }
  return t;
}

/** Writes a canvas resampled to an exact size with nearest neighbour. */
export function saveScaled(cv: Canvas, path: string, ow: number, oh: number): void {
  const out = new Uint8Array(ow * oh * 4);
  for (let y = 0; y < oh; y++)
    for (let x = 0; x < ow; x++) {
      const sx = Math.floor((x * cv.w) / ow);
      const sy = Math.floor((y * cv.h) / oh);
      const col = cv.get(sx, sy);
      const i = (y * ow + x) * 4;
      const p = col >= 0 ? RGB[col] : undefined;
      if (p === undefined) {
        out[i + 3] = 255;
        continue;
      }
      out[i] = p[0];
      out[i + 1] = p[1];
      out[i + 2] = p[2];
      out[i + 3] = 255;
    }
  savePNG(path, ow, oh, out);
}

/** A contact sheet of frames at an integer scale on a checker background. */
export function sheet(rows: Canvas[][], scale: number, bg: number): Canvas {
  const pad = 4;
  const w = Math.max(...rows.map((r) => r.reduce((a, f) => a + f.w + pad, pad)));
  const h = rows.reduce((a, r) => a + Math.max(...r.map((f) => f.h)) + pad, pad);
  const cv = new Canvas(w, h);
  cv.fill(bg);
  let y = pad;
  for (const r of rows) {
    let x = pad;
    for (const f of r) {
      cv.blit(f, x, y);
      x += f.w + pad;
    }
    y += Math.max(...r.map((f) => f.h)) + pad;
  }
  return scale === 1 ? cv : upscale(cv, scale);
}

export function upscale(cv: Canvas, k: number): Canvas {
  const o = new Canvas(cv.w * k, cv.h * k);
  for (let y = 0; y < o.h; y++)
    for (let x = 0; x < o.w; x++) o.set(x, y, cv.get(Math.floor(x / k), Math.floor(y / k)));
  return o;
}
