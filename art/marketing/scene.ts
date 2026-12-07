/**
 * Scene parts for the store art: a zone backdrop at any size, and the cast
 * placed by their anchor points. Everything is composed at the game's
 * native pixel size (1 px = one art pixel) and enlarged later by an integer
 * factor with nearest neighbour.
 *
 * The backdrop copies the calm hazed look of the feed splash
 * (art/splash/build.ts): the far and mid layers lean toward the sky's
 * horizon colour, so the cast stands out.
 */
import { readFileSync } from 'node:fs';
import { Img, hex, pixel, frame, points, crop, type RGB } from './lib';

const L = 'assets/landscape';
const HAZE_FAR = 0.45;
const HAZE_MID = 0.38;

export type Zone = {
  id: string;
  startM: number;
  endM: number;
  sky: { file: string };
  clouds: { file: string; parallax: number; speed: number }[];
  layers: { file: string; baseline: number }[];
  ground: { file: string; topEdge: number };
  props: { file: string; frames: number; baseline: number; xM?: number }[];
  skyHigh?: string;
};

export const ZONES = (JSON.parse(readFileSync(`${L}/zones.json`, 'utf8')) as { zones: Zone[] }).zones;

export function zone(id: string): Zone {
  const z = ZONES.find((q) => q.id === id);
  if (z === undefined) throw new Error(`no zone ${id}`);
  return z;
}

const imgCache = new Map<string, Img>();
export function land(file: string): Img {
  let i = imgCache.get(file);
  if (i === undefined) {
    i = Img.load(`${L}/${file}`);
    imgCache.set(file, i);
  }
  return i;
}

export const mix = (c: RGB, d: RGB, k: number): RGB =>
  [0, 1, 2].map((i) => Math.round((c[i] ?? 0) * (1 - k) + (d[i] ?? 0) * k)) as unknown as RGB;

/** One column of a layer: the colour at row y of the destination, or null. */
type Sampler = (x: number, y: number) => RGB | null;

/** The four layers of a zone as samplers, aligned on the ground row gy. */
export function zoneLayers(z: Zone, gy: number, off: { far: number; mid: number; ground: number }): {
  sky: Sampler;
  far: Sampler;
  mid: Sampler;
  ground: Sampler;
  horizon: RGB;
} {
  const sky = land(z.sky.file);
  const top = pixel(sky, 0, 0) ?? hex('#77aee6');
  const horizon = pixel(sky, 0, sky.h - 1) ?? hex('#e0faff');
  const strip = (src: Img, baseline: number, o: number, haze: number): Sampler => {
    const t = gy - (src.h - baseline);
    return (x, y) => {
      const sy = Math.min(src.h - 1, y - t);
      if (sy < 0) return null;
      const c = pixel(src, (((x + o) % src.w) + src.w) % src.w, sy);
      return c === null ? null : haze > 0 ? mix(c, horizon, haze) : c;
    };
  };
  const [far, mid] = z.layers;
  const ground = land(z.ground.file);
  return {
    sky: (x, y) => {
      const sy = sky.h - gy + y;
      if (sy < 0) return top;
      return pixel(sky, ((x % sky.w) + sky.w) % sky.w, Math.min(sky.h - 1, sy)) ?? top;
    },
    far: far === undefined ? () => null : strip(land(far.file), far.baseline, off.far, HAZE_FAR),
    mid: mid === undefined ? () => null : strip(land(mid.file), mid.baseline, off.mid, HAZE_MID),
    ground: strip(ground, ground.h - z.ground.topEdge, off.ground, 0),
    horizon,
  };
}

/** A full backdrop of one zone, w x h, with the walking line on row gy. */
export function backdrop(id: string, w: number, h: number, gy: number, off = { far: 0, mid: 0, ground: 0 }): Img {
  const s = zoneLayers(zone(id), gy, off);
  const out = new Img(w, h);
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      const c = s.ground(x, y) ?? s.mid(x, y) ?? s.far(x, y) ?? s.sky(x, y);
      if (c !== null) out.set(x, y, c);
    }
  return out;
}

/** Draws img with its anchor pixel (ax, ay) on (x, y). */
export function put(dst: Img, img: Img, x: number, y: number, ax = 0, ay = 0): void {
  dst.blit(img, Math.round(x - ax), Math.round(y - ay));
}

/** The catapult at one arm frame (0 = loaded, 8 = past upright), its pivot on (x, y_ground). */
export function catapult(dst: Img, x: number, gy: number, arm: number, seated: boolean, crank = 0): void {
  const p = points('launcher');
  const [px] = p['pivot'] as [number, number];
  const ground = p['ground'] as number;
  const ox = x - px;
  const oy = gy - ground - 1;
  put(dst, frame('launcher', 'base', crank), ox, oy);
  put(dst, frame('launcher', 'arm', arm), ox, oy);
  if (seated) put(dst, frame('launcher', 'front', arm), ox, oy);
}

/** The bucket centre of an arm frame, in scene coordinates. */
export function cup(x: number, gy: number, arm: number): [number, number] {
  const p = points('launcher');
  const [px] = p['pivot'] as [number, number];
  const ground = p['ground'] as number;
  const c = (p['cups'] as number[][])[arm] ?? [0, 0];
  return [x - px + (c[0] ?? 0), gy - ground - 1 + (c[1] ?? 0)];
}

/** The commander (the monk sheet) with his feet on (x, gy). */
export function commander(dst: Img, anim: string, i: number, x: number, gy: number): void {
  const [fx, fy] = points('monk')['feet'] as [number, number];
  put(dst, frame('monk', anim, i), x, gy, fx, fy);
}

/** The castle, its right edge at x and its ground row on gy. */
export function castle(dst: Img, anim: string, i: number, right: number, gy: number): void {
  const f = frame('castle', anim, i);
  put(dst, f, right - f.w, gy - 119);
}

/** The flier knight centred on (x, y). */
export function knight(dst: Img, anim: string, i: number, x: number, y: number, sheet = 'knight-balanced'): void {
  put(dst, frame(sheet, anim, i), x, y, 12, 13);
}

/** A bomb standing on the ground row gy, centred on x. Frames have a 1 px ground line at the bottom. */
export function bomb(dst: Img, kind: string, anim: string, i: number, x: number, gy: number): void {
  const f = frame(`bomb-${kind}`, anim, i);
  put(dst, f, x, gy, Math.floor(f.w / 2), f.h - 1);
}

/** A bomb hanging in the air, centred on (x, y), without its ground line. */
export function bombAir(dst: Img, kind: string, anim: string, i: number, x: number, y: number): void {
  const f = frame(`bomb-${kind}`, anim, i);
  put(dst, crop(f, 0, 0, f.w, f.h - 2), x, y, Math.floor(f.w / 2), Math.floor((f.h - 2) / 2));
}

/** A blast centred on (x, y). */
export function boom(dst: Img, sheet: string, anim: string, i: number, x: number, y: number): void {
  const f = frame(sheet, anim, i);
  put(dst, f, x, y, Math.floor(f.w / 2), Math.floor(f.h / 2));
}

/** A ground blast sitting on row gy, centred on x. */
export function boomGround(dst: Img, anim: string, i: number, x: number, gy: number): void {
  const f = frame('boom-ground', anim, i);
  put(dst, f, x, gy + 1, Math.floor(f.w / 2), f.h);
}

/** A sky object (sun, cloud) from a zone folder. */
export function skyThing(dst: Img, file: string, x: number, y: number): void {
  put(dst, land(file), x, y);
}

/**
 * The flight trail: soft puffs of cartoon smoke along a quadratic path,
 * small and pale at the old end, bigger near the knight. Drawn as round
 * pixel discs in the smoke ramp with a 1 px outline.
 */
export function trail(dst: Img, pts: readonly [number, number][], gap = 6): void {
  const OUT = hex('#7a7d99');
  const BASE = hex('#dde5eb');
  const LIGHT = hex('#fffae6');
  const SHADE = hex('#afb7c7');
  const n = pts.length;
  pts.forEach(([cx, cy], i) => {
    if (i % gap !== 0) return;
    const r = 1 + Math.round((i / Math.max(1, n - 1)) * 2.4);
    disc(dst, cx, cy, r, OUT, SHADE, BASE, LIGHT);
  });
}

export function disc(dst: Img, cx: number, cy: number, r: number, out: RGB, shade: RGB, base: RGB, light: RGB): void {
  const x0 = Math.round(cx);
  const y0 = Math.round(cy);
  const inside = (x: number, y: number, rr: number): boolean => x * x + y * y <= rr * rr + rr * 0.8;
  for (let y = -r - 1; y <= r + 1; y++)
    for (let x = -r - 1; x <= r + 1; x++) {
      if (inside(x, y, r)) {
        let c = base;
        if (r >= 2 && inside(x + 1, y + 1, r) === false) c = shade;
        if (r >= 2 && x < 0 && y < 0 && inside(x - 1, y - 1, r) === false) c = light;
        dst.set(x0 + x, y0 + y, c);
      } else if (inside(x + 1, y, r) || inside(x - 1, y, r) || inside(x, y + 1, r) || inside(x, y - 1, r)) {
        dst.set(x0 + x, y0 + y, out);
      }
    }
}

/** Points of a quadratic Bezier from a through b to c, one per pixel step. */
export function curve(a: [number, number], b: [number, number], c: [number, number]): [number, number][] {
  const len = Math.hypot(b[0] - a[0], b[1] - a[1]) + Math.hypot(c[0] - b[0], c[1] - b[1]);
  const out: [number, number][] = [];
  const n = Math.max(2, Math.round(len));
  for (let i = 0; i <= n; i++) {
    const t = i / n;
    const u = 1 - t;
    out.push([u * u * a[0] + 2 * u * t * b[0] + t * t * c[0], u * u * a[1] + 2 * u * t * b[1] + t * t * c[1]]);
  }
  return out;
}

/** Speed lines: short horizontal streaks behind a point, cream with a light shade. */
export function speedLines(dst: Img, x: number, y: number, seed = 0): void {
  const C = hex('#fffae6');
  const S = hex('#dde5eb');
  const rows = [-7, -3, 2, 6, 9];
  rows.forEach((dy, i) => {
    const len = 6 + ((i * 7 + seed * 3) % 9);
    const start = x - 14 - ((i * 5 + seed) % 7);
    for (let k = 0; k < len; k++) dst.set(start - k, y + dy, k < len - 3 ? C : S);
  });
}
