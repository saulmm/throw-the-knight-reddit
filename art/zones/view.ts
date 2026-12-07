/**
 * Review renders that copy src/client/gba/world.ts: the sky picture on the
 * ground line with the high-sky bands above it, the seeded cloud layers,
 * the fixed sky object, the baked far and mid strips, the hazed landmark
 * props, the ground strip in slices, and the Storm Coast's weather. One
 * landscape pixel is one sprite texel; the screen is 260 texels tall at
 * zoom 1 (CAMERA.spriteTexelsPerHeight). Keep the constants in step with
 * world.ts and src/client/tuning.ts.
 */
import { savePNG, type Canvas } from './canvas';
import { RGB } from './pal';
import type { ZoneArt } from './types';
import { placeholder } from './compose';
import { loadStripRGBA, type StripInfo } from './strips';

const TEXELS_H = 260;
const PXM = 8;
const GROUND_FRAC = 0.78;
const TOP_MARGIN = 0.42;
const SKY_BAND_M = 22;
const SKY_DEEP: Rgb = [0x32, 0x3b, 0xa6];
const SKY_BLEND = 150;
const SKY_LAYERS = [
  { name: 'far', bands: 10, low: 18, step: 14, gap: 22, parallax: 0.8, scale: 1, alpha: 1, skip: 0.3, front: false, salt: 0 },
  { name: 'near', bands: 6, low: 30, step: 26, gap: 55, parallax: 1.15, scale: 1.6, alpha: 0.75, skip: 0.45, front: true, salt: 7919 },
] as const;
const SKY_TINT: Record<string, number> = { fen: 0xffc8dc, coast: 0x9a96b8, edge: 0xc8c0ff };
const LANDMARKS = new Set(['tent-small', 'banner', 'windmill', 'church', 'cottage', 'well', 'log', 'stump', 'stilt-hut', 'cattails', 'cairn', 'ship', 'lighthouse', 'lantern-tree', 'rim']);
const PROP_SCALE = 0.55;
const PROP_PARALLAX = 0.6;
const PROP_HILL = 26;
const PROP_GAP = 110;

type Rgb = readonly [number, number, number];

export interface StripImg {
  w: number;
  h: number;
  d: Uint8Array;
  parallax: number;
  originPx: number;
  baseline: number;
}

export function loadStrip(dir: string, info: StripInfo): StripImg {
  const { w, h, d } = loadStripRGBA(dir, info);
  return { w, h, d, parallax: info.parallax, originPx: info.originPx, baseline: info.baseline };
}

export interface World {
  zones: { art: ZoneArt; startM: number; endM: number }[];
  far: StripImg;
  mid: StripImg;
  ground: StripImg;
}

export interface Shot {
  /** Device pixels. */
  w: number;
  h: number;
  zoom: number;
  /** World metre at the screen centre. */
  centreM: number;
  /** Knight altitude in metres (the camera rises to keep him in view). */
  altM: number;
  time?: number;
  /** Terrain height in metres at a world x. */
  terrain?: (m: number) => number;
}

class Frame {
  readonly d: Float32Array;
  constructor(
    readonly w: number,
    readonly h: number
  ) {
    this.d = new Float32Array(w * h * 3);
  }
  put(x: number, y: number, c: Rgb, a = 1): void {
    if (x < 0 || y < 0 || x >= this.w || y >= this.h) return;
    const i = (y * this.w + x) * 3;
    if (a >= 1) {
      this.d[i] = c[0];
      this.d[i + 1] = c[1];
      this.d[i + 2] = c[2];
    } else {
      this.d[i] = (this.d[i] ?? 0) * (1 - a) + c[0] * a;
      this.d[i + 1] = (this.d[i + 1] ?? 0) * (1 - a) + c[1] * a;
      this.d[i + 2] = (this.d[i + 2] ?? 0) * (1 - a) + c[2] * a;
    }
  }
  fill(x0: number, y0: number, x1: number, y1: number, c: Rgb, a = 1): void {
    for (let y = Math.max(0, Math.floor(y0)); y < Math.min(this.h, Math.ceil(y1)); y++)
      for (let x = Math.max(0, Math.floor(x0)); x < Math.min(this.w, Math.ceil(x1)); x++) this.put(x, y, c, a);
  }
  rgba(): Uint8Array {
    const o = new Uint8Array(this.w * this.h * 4);
    for (let i = 0; i < this.w * this.h; i++) {
      o[i * 4] = Math.round(this.d[i * 3] ?? 0);
      o[i * 4 + 1] = Math.round(this.d[i * 3 + 1] ?? 0);
      o[i * 4 + 2] = Math.round(this.d[i * 3 + 2] ?? 0);
      o[i * 4 + 3] = 255;
    }
    return o;
  }
}

const mixC = (a: Rgb, b: Rgb, t: number): Rgb => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
const hexRgb = (v: number): Rgb => [(v >> 16) & 255, (v >> 8) & 255, v & 255];
const idxRgb = (i: number): Rgb => RGB[i] ?? [255, 0, 255];

function tierAt(zones: World['zones'], m: number): number {
  let t = 0;
  zones.forEach((z, i) => {
    if (i > 0 && m >= z.startM) t = i;
  });
  return t;
}

/** Draws a palette canvas scaled by s with its top-left at (x, y). */
function blitCanvas(f: Frame, cv: Canvas, x: number, y: number, s: number, alpha = 1, tint?: Rgb, haze?: { t: number; c: Rgb }): void {
  const x0 = Math.floor(x);
  const y0 = Math.floor(y);
  const w = Math.ceil(cv.w * s);
  const h = Math.ceil(cv.h * s);
  for (let yy = Math.max(0, y0); yy < Math.min(f.h, y0 + h); yy++)
    for (let xx = Math.max(0, x0); xx < Math.min(f.w, x0 + w); xx++) {
      const v = cv.get(Math.floor((xx - x) / s), Math.floor((yy - y) / s));
      if (v < 0) continue;
      let c = idxRgb(v);
      if (haze !== undefined) c = mixC(c, haze.c, haze.t);
      if (tint !== undefined) c = [(c[0] * tint[0]) / 255, (c[1] * tint[1]) / 255, (c[2] * tint[2]) / 255];
      f.put(xx, yy, c, alpha);
    }
}

function stripPx(s: StripImg, u: number, row: number): Rgb | null {
  if (u < 0 || u >= s.w || row < 0 || row >= s.h) return null;
  const i = (row * s.w + u) * 4;
  if ((s.d[i + 3] ?? 0) === 0) return null;
  return [s.d[i] ?? 0, s.d[i + 1] ?? 0, s.d[i + 2] ?? 0];
}

/** Renders one view of the world as the game would. */
export function render(world: World, shot: Shot): { rgba: Uint8Array; w: number; h: number; groundY: number } {
  const { w: Wd, h: Hd } = shot;
  const k = (shot.zoom * Hd) / TEXELS_H;
  const scale = k * PXM;
  let groundY = Hd * GROUND_FRAC;
  const flierY = groundY - shot.altM * scale;
  if (flierY < Hd * TOP_MARGIN) groundY = Hd * TOP_MARGIN + shot.altM * scale;
  const f = new Frame(Wd, Hd);
  const zones = world.zones;
  const centreM = shot.centreM;
  const here = tierAt(zones, centreM);
  const time = shot.time ?? 3;

  // Sky: the blend pair, the top fill, and the bands above the picture.
  const t = here;
  const next = zones[t + 1];
  const toNext = next === undefined ? 1 : Math.max(0, Math.min(1, (centreM - (next.startM - SKY_BLEND / 2)) / SKY_BLEND));
  const fromPrev = t === 0 ? 1 : Math.max(0, Math.min(1, (centreM - ((zones[t]?.startM ?? 0) - SKY_BLEND / 2)) / SKY_BLEND));
  const a = fromPrev < 1 ? t - 1 : t;
  const b = fromPrev < 1 ? t : t + 1;
  const mix = fromPrev < 1 ? fromPrev : toNext;
  const topZ = zones[mix > 0.5 ? b : a] ?? zones[t];
  if (topZ === undefined) throw new Error('no zone');
  const topCol = idxRgb(topZ.art.sky.get(0, 0));
  f.fill(0, 0, Wd, Hd, topCol);
  const tileTop = groundY - topZ.art.sky.h * k;
  const bandPx = SKY_BAND_M * scale;
  const dot = Math.max(1, Math.round(k * 2));
  for (let i = 0; i < 40; i++) {
    const y1 = tileTop - i * bandPx;
    const y0 = y1 - bandPx;
    if (y1 < 0) break;
    if (y0 > Hd) continue;
    f.fill(0, Math.max(0, y0), Wd, Math.min(Hd, y1) + 1, mixC(topCol, SKY_DEEP, Math.min(0.6, (i + 1) * 0.07)));
    const below = i === 0 ? topCol : mixC(topCol, SKY_DEEP, Math.min(0.6, i * 0.07));
    for (let x = (i % 2) * dot; x < Wd; x += dot * 2) f.fill(x, y1 - dot, x + dot, y1, below);
  }
  for (const [zi, alpha] of [
    [a, 1],
    [b, mix],
  ] as const) {
    const Z = zones[zi];
    if (Z === undefined || alpha <= 0) continue;
    const s = Z.art.sky;
    const top = groundY - s.h * k;
    for (let y = Math.max(0, Math.floor(top)); y < Math.min(Hd, Math.ceil(groundY)); y++)
      for (let x = 0; x < Wd; x++) {
        const v = s.get(Math.floor(x / k) % s.w, Math.floor((y - top) / k));
        if (v >= 0) f.put(x, y, idxRgb(v), alpha);
      }
  }
  const Z = zones[here];
  if (Z === undefined) throw new Error('no zone');
  const tintV = SKY_TINT[Z.art.id];
  const tint = tintV === undefined ? undefined : hexRgb(tintV);
  // High streaks.
  const halfM = Wd / 2 / scale;
  for (let band = 0; band < 6; band++) {
    const alt = 120 + band * 22;
    const y = groundY - alt * scale;
    if (y < -20 || y > Hd + 20) continue;
    const camU = centreM * 0.7;
    for (let j = Math.floor((camU - halfM / 0.7) / 30) - 1; j <= Math.ceil((camU + halfM / 0.7) / 30) + 1; j++) {
      const seed = (((j * 2246822519 + band * 3266489917) >>> 0) % 1000) / 1000;
      if (seed < 0.5) continue;
      const x = Wd / 2 + (j * 30 + seed * 18 - camU) * scale;
      const len = (8 + seed * 14) * scale;
      f.fill(x, y + seed * 4 * scale, x + len, y + seed * 4 * scale + Math.max(1, 0.4 * scale), tint ?? [255, 255, 255], 0.35);
    }
  }
  // Fixed sky object, then the far cloud layer (both behind the planes).
  const fixed = Z.art.clouds.filter((c) => c.parallax === 0 && c.speed === 0);
  // As in world.ts: the sun or planet in one screen place, 24% across and 27% down.
  for (const c of fixed) blitCanvas(f, c.cv, Wd * 0.24 - (c.cv.w * k) / 2, Hd * 0.27 - (c.cv.h * k) / 2, k);
  const files = Z.art.clouds.filter((c) => (c.parallax !== 0 || c.speed !== 0) && /cloud|island|stars/.test(c.name));
  const birds = Z.art.clouds.find((c) => /birds/.test(c.name));
  const cloudsOf = (front: boolean): void => {
    for (const layer of SKY_LAYERS) {
      if (layer.front !== front || files.length === 0) continue;
      const camU = centreM * layer.parallax;
      for (let band = 0; band < layer.bands; band++) {
        const alt = layer.low + band * layer.step;
        const y = groundY - alt * scale;
        if (y < -120 * k || y > Hd + 120 * k) continue;
        const drift = time * 3 * 0.05 * (band % 2 === 0 ? 1 : -1);
        const first = Math.floor((camU - halfM / layer.parallax - layer.gap) / layer.gap);
        const last = Math.ceil((camU + halfM / layer.parallax + layer.gap) / layer.gap);
        for (let j = first; j <= last; j++) {
          const seed = (((j * 2654435761 + band * 40503 + layer.salt) >>> 0) % 1000) / 1000;
          if (seed < layer.skip) continue;
          const u = j * layer.gap + seed * layer.gap * 0.6 + drift;
          const x = Wd / 2 + (u - camU) * scale;
          const isBird = birds !== undefined && layer.name === 'near' && seed > 0.93;
          const cv = isBird ? birds.cv : (files[Math.floor(seed * 997) % files.length] ?? files[0])?.cv;
          if (cv === undefined) continue;
          const s = k * layer.scale;
          const yy = y + (seed - 0.5) * 6 * scale;
          blitCanvas(f, cv, x - (cv.w * s) / 2, yy - (cv.h * s) / 2, s, isBird ? 1 : layer.alpha, isBird ? undefined : tint);
        }
      }
    }
  };
  cloudsOf(false);
  // The Storm Coast's cloud bank (no lightning in reviews).
  const coastI = zones.findIndex((z) => z.art.id === 'coast');
  const cs = zones[coastI]?.startM ?? Infinity;
  const ce = zones[coastI + 1]?.startM ?? Infinity;
  const inside = Math.min(1, Math.max(0, (centreM - cs + SKY_BLEND / 2) / SKY_BLEND), Math.max(0, (ce + SKY_BLEND / 2 - centreM) / SKY_BLEND));
  if (inside > 0) {
    const bands = [0x4a4466, 0x5d5880, 0x77739c];
    const belly = [0x6e6a92, 0x8a86ad, 0xa3a0c4];
    const top = Math.min(groundY * 0.5, Hd * 0.45);
    for (let bb = 0; bb < 3; bb++) {
      const base = top * (0.45 + bb * 0.25);
      for (let x = 0; x < Wd; x += 6) {
        const wave = Math.sin((x + bb * 97 + centreM * 3) / 37) * 10 + Math.sin((x + bb * 53) / 13) * 4;
        const y = base + wave;
        f.fill(x, 0, x + 6, y, hexRgb(bands[bb] ?? 0), inside);
        f.fill(x, y - 4, x + 6, y, hexRgb(belly[bb] ?? 0), inside);
      }
    }
  }
  // The far and mid strips.
  for (const s of [world.far, world.mid]) {
    const camU = centreM * PXM * s.parallax;
    const bottom = groundY + s.baseline * k;
    const top = bottom - s.h * k;
    for (let x = 0; x < Wd; x++) {
      const u = Math.floor((x - Wd / 2) / k + camU + s.originPx);
      for (let y = Math.max(0, Math.floor(top)); y < Math.min(Hd, Math.ceil(bottom)); y++) {
        const c = stripPx(s, u, Math.floor((y - top) / k));
        if (c !== null) f.put(x, y, c);
      }
    }
  }
  // Landmark props in the mid plane, hazed like the mid strip.
  zones.forEach((zz) => {
    const hz = idxRgb(zz.art.sky.get(0, zz.art.sky.h - 1));
    const order = zz.art.props.flatMap((p) => p.at.map((xM) => ({ p, xM }))).sort((p, q) => p.xM - q.xM);
    let last = -1e9;
    for (const { p, xM } of order) {
      if (!LANDMARKS.has(p.name) || xM - last < PROP_GAP) continue;
      last = xM;
      const x = Wd / 2 + (xM - centreM) * scale * PROP_PARALLAX;
      if (x < -300 || x > Wd + 300) continue;
      const fr = p.frames[0];
      if (fr === undefined) continue;
      const pk = k * PROP_SCALE;
      const yb = groundY - PROP_HILL * k + p.baseline * pk;
      blitCanvas(f, fr, x - (fr.w * pk) / 2, yb - fr.h * pk, pk, 1, undefined, { t: 0.45, c: hz });
    }
  });
  cloudsOf(true);
  // Ground slices lifted by the terrain, the soil colour under them.
  const g = world.ground;
  const camU = centreM * PXM;
  const baseBottom = groundY + g.baseline * k;
  const terrain = shot.terrain ?? (() => 0);
  for (let x = 0; x < Wd; x++) {
    const u = Math.floor((x - Wd / 2) / k + camU + g.originPx);
    const m = (u - g.originPx + 2) / PXM;
    const lift = terrain(m) * scale;
    const bottom = baseBottom - lift;
    const top = bottom - g.h * k;
    for (let y = Math.max(0, Math.floor(top)); y < Math.min(Hd, Math.ceil(bottom)); y++) {
      const c = stripPx(g, u, Math.floor((y - top) / k));
      if (c !== null) f.put(x, y, c);
    }
    const zg = zones[tierAt(zones, m)]?.art.ground.cv;
    if (zg !== undefined) {
      const c = idxRgb(zg.get(0, zg.h - 1));
      for (let y = Math.max(0, Math.floor(bottom)); y < Hd; y++) f.put(x, y, c);
    }
  }
  // Rain in front, on the coast.
  if (inside > 0)
    for (let depth = 0; depth < 2; depth++) {
      const n = depth === 0 ? 40 : 24;
      const len = (depth === 0 ? 10 : 18) * (Hd / 700);
      const sp = depth === 0 ? 260 : 420;
      const col = hexRgb(depth === 0 ? 0xc7c4e0 : 0xe6e4f5);
      for (let i = 0; i < n; i++) {
        const seed = (i * 0.618 + depth * 0.31) % 1;
        const x = ((((seed * Wd * 1.3 - time * sp * 0.35) % (Wd * 1.3)) + Wd * 1.3) % (Wd * 1.3)) - Wd * 0.15;
        const y = (seed * 7.7 * Hd + time * sp) % Hd;
        for (let s = 0; s < len; s++) f.put(Math.round(x - s * 0.4), Math.round(y + s), col, (depth === 0 ? 0.35 : 0.5) * inside);
      }
    }
  // The knight stand-in, on the flier's spot.
  const pl = placeholder();
  const fy = groundY - shot.altM * scale;
  blitCanvas(f, pl, Wd * 0.3 - (pl.w * k) / 2, fy - 29 * k, k);
  return { rgba: f.rgba(), w: Wd, h: Hd, groundY };
}

/** Saves a render, optionally downscaled by an integer factor (nearest). */
export function saveShot(path: string, r: { rgba: Uint8Array; w: number; h: number }, down = 1): void {
  if (down === 1) return savePNG(path, r.w, r.h, r.rgba);
  const w = Math.floor(r.w / down);
  const h = Math.floor(r.h / down);
  const o = new Uint8Array(w * h * 4);
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      const si = (y * down * r.w + x * down) * 4;
      const di = (y * w + x) * 4;
      for (let ch = 0; ch < 4; ch++) o[di + ch] = r.rgba[si + ch] ?? 0;
    }
  savePNG(path, w, h, o);
}

/** Longest run of rows that are one exact colour across the full width, as a share of the height. */
export function flatBand(r: { rgba: Uint8Array; w: number; h: number }): number {
  let best = 0;
  let run = 0;
  for (let y = 0; y < r.h; y++) {
    const i0 = y * r.w * 4;
    let flat = true;
    for (let x = 1; x < r.w && flat; x++) {
      const i = i0 + x * 4;
      if (r.rgba[i] !== r.rgba[i0] || r.rgba[i + 1] !== r.rgba[i0 + 1] || r.rgba[i + 2] !== r.rgba[i0 + 2]) flat = false;
    }
    run = flat ? run + 1 : 0;
    best = Math.max(best, run);
  }
  return best / r.h;
}

/** Puts several renders side by side (same height) with a gap. */
export function row(shots: { rgba: Uint8Array; w: number; h: number }[], gap: number): { rgba: Uint8Array; w: number; h: number } {
  const h = Math.max(...shots.map((s) => s.h));
  const w = shots.reduce((a, s) => a + s.w, 0) + gap * (shots.length - 1);
  const o = new Uint8Array(w * h * 4);
  for (let i = 3; i < o.length; i += 4) o[i] = 255;
  let x0 = 0;
  for (const s of shots) {
    for (let y = 0; y < s.h; y++) o.set(s.rgba.subarray(y * s.w * 4, (y + 1) * s.w * 4), (y * w + x0) * 4);
    x0 += s.w + gap;
  }
  return { rgba: o, w, h };
}
