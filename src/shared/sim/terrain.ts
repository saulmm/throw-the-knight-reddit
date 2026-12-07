/**
 * The ground's shape: a seeded height profile of smooth hills and dips, and
 * the craters that blasts dig into it.
 *
 * The profile is a list of control points; between two points the height
 * follows a smoothstep, so the slope is zero at every point and the steepest
 * slope is 1.5 times the mean slope. The generator keeps every mean slope at
 * or under TERRAIN.maxMeanSlope, so no slope is steeper than about 20
 * degrees. Each tier has its own hill length and height range: the terrain
 * stays with the distance, whatever biome the day shows there.
 *
 * A crater is a smooth bowl with a low rim: depth * (1 - q^2)^2 below the
 * profile for |q| < 1 (q = offset / half width), and a small rim bump just
 * outside. Slopes come from a central difference, which is deterministic.
 * Only + - * / are used, as everywhere in the sim.
 */
import { dailyRng, nextFloat, nextRange } from './rng';
import { TERRAIN } from './tuning';
import { tierAt } from './zones';

export type Terrain = {
  /** Control point x positions in metres, increasing. */
  xs: number[];
  /** Heights at the control points in metres. */
  hs: number[];
};

export type Crater = {
  x: number;
  /** Half the bowl's width in metres. */
  half: number;
  depth: number;
};

/** A zone's span past VARY.until turned round by `turn` m on a later throw of the day (vary.ts turnBands). */
export type Band = { x0: number; span: number; turn: number };

const inBand = (b: Band, x: number): boolean => x >= b.x0 && x < b.x0 + b.span;

/**
 * The day's craters (kept where they were dug on the generated field) as they lie on a throw's field: a crater in a
 * turned band moves with the band, so it stays under the bomb that dug it (REVIEW-12 #6: a hole left on bare ground
 * caught later slides). The same list when there are no bands.
 */
export function cratersOn(bands: readonly Band[] | undefined, craters: readonly Crater[]): Crater[] {
  if (bands === undefined || bands.length === 0) return craters.slice();
  return craters.map((c) => {
    const b = bands.find((q) => inBand(q, c.x));
    return b === undefined ? c : { ...c, x: b.x0 + ((c.x - b.x0 + b.turn) % b.span) };
  });
}

/** The reverse of cratersOn: a throw's craters back where they lie on the generated field. */
export function cratersOff(bands: readonly Band[] | undefined, craters: readonly Crater[]): Crater[] {
  if (bands === undefined || bands.length === 0) return craters.slice();
  return craters.map((c) => {
    const b = bands.find((q) => inBand(q, c.x));
    return b === undefined ? c : { ...c, x: b.x0 + ((((c.x - b.x0 - b.turn) % b.span) + b.span) % b.span) };
  });
}

/** The day's profile: flat up to TERRAIN.flatUntil, then hills by tier. */
export function generateTerrain(day: string): Terrain {
  const rng = dailyRng(day, 'terrain');
  const xs: number[] = [TERRAIN.flatUntil];
  const hs: number[] = [0];
  let x = TERRAIN.flatUntil;
  let h = 0;
  let up = true;
  while (x < TERRAIN.length) {
    const z = TERRAIN.zones[Math.min(tierAt(x), TERRAIN.zones.length - 1)];
    if (z === undefined) throw new Error('TERRAIN.zones is empty');
    const len = nextRange(rng, z.minLen, z.maxLen);
    // Heights alternate up and down within the zone's range, so hills and dips follow each other.
    const target = up ? nextRange(rng, (z.minH + z.maxH) / 2, z.maxH) : nextRange(rng, z.minH, (z.minH + z.maxH) / 2);
    const maxStep = TERRAIN.maxMeanSlope * len;
    const step = Math.max(-maxStep, Math.min(maxStep, target - h));
    x += len;
    h += step;
    xs.push(x);
    hs.push(h);
    up = !up;
    // Rarely two rises in a row, so a long climb or a long descent happens now and then.
    if (nextFloat(rng) < TERRAIN.repeatShare) up = !up;
  }
  return { xs, hs };
}

/** The profile's height at x, before craters. */
export function profileHeight(t: Terrain, x: number): number {
  const xs = t.xs;
  const hs = t.hs;
  const n = xs.length;
  if (n === 0) return 0;
  if (x <= (xs[0] ?? 0)) return hs[0] ?? 0;
  if (x >= (xs[n - 1] ?? 0)) return hs[n - 1] ?? 0;
  // Binary search for the segment that holds x.
  let lo = 0;
  let hi = n - 1;
  while (hi - lo > 1) {
    const mid = (lo + hi) >>> 1;
    if ((xs[mid] ?? 0) <= x) lo = mid;
    else hi = mid;
  }
  const x0 = xs[lo] ?? 0;
  const x1 = xs[hi] ?? 0;
  const h0 = hs[lo] ?? 0;
  const h1 = hs[hi] ?? 0;
  const u = (x - x0) / (x1 - x0);
  return h0 + (h1 - h0) * u * u * (3 - 2 * u);
}

/** A crater's change to the height at x: the bowl below, the rim above. */
function craterOffset(c: Crater, x: number): number {
  const q = (x - c.x) / c.half;
  const a = q < 0 ? -q : q;
  if (a >= TERRAIN.rimOuter) return 0;
  let off = 0;
  if (a < 1) {
    const k = 1 - q * q;
    off -= c.depth * k * k;
  }
  // The rim: a low bump centred just outside the bowl's edge.
  const r = (a - TERRAIN.rimCentre) / TERRAIN.rimHalf;
  if (r > -1 && r < 1) {
    const k = 1 - r * r;
    off += c.depth * TERRAIN.rimShare * k * k;
  }
  return off;
}

/** The ground height at x: the profile plus every crater. */
export function heightAt(t: Terrain, craters: readonly Crater[], x: number): number {
  let h = profileHeight(t, x);
  for (const c of craters) {
    const reach = c.half * TERRAIN.rimOuter;
    if (x > c.x - reach && x < c.x + reach) h += craterOffset(c, x);
  }
  return h;
}

/** The ground's slope (dh/dx) at x, by a central difference. */
export function slopeAt(t: Terrain, craters: readonly Crater[], x: number): number {
  const d = TERRAIN.slopeStep;
  return (heightAt(t, craters, x + d) - heightAt(t, craters, x - d)) / (2 * d);
}
