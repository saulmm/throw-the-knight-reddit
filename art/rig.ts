import type { Part } from './raster';
import { pose, posePoint, type Pose, type Pt } from './sdf';

/**
 * Poses a whole part, its shape and its relief, at full precision. Rigs
 * build parts in a local frame and pose them here; the renderer only ever
 * sees posed shapes, so no finished pixel is rotated.
 */
export function posePart(p: Part, ps: Pose): Part {
  const relief = p.relief;
  const out: Part = { ...p, sdf: pose(p.sdf, ps) };
  if (relief !== undefined) {
    // pose() returns distances scaled by the pose scale; relief is a height, so divide the scale back out.
    const k = Math.min(Math.abs(ps.sx ?? 1), Math.abs(ps.sy ?? 1));
    const posed = pose(relief, ps);
    out.relief = (x, y) => posed(x, y) / k;
  }
  return out;
}

export function poseAll(parts: readonly Part[], ps: Pose): Part[] {
  return parts.map((p) => posePart(p, ps));
}

/** Composes two poses: first `inner`, then `outer`. Returns a function for points. */
export function chain(outer: Pose, inner: Pose): (x: number, y: number) => Pt {
  return (x, y) => {
    const [ix, iy] = posePoint(x, y, inner);
    return posePoint(ix, iy, outer);
  };
}

/** Linear interpolation. */
export function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

/** Ease in and out, for anticipation and settle curves. */
export function ease(t: number): number {
  return t * t * (3 - 2 * t);
}

/** Element i of a key table; a missing key is a bug in the table. */
export function key<T>(table: readonly T[], i: number): T {
  const v = table[i];
  if (v === undefined)
    throw new Error(`no key ${i} in a table of ${table.length}`);
  return v;
}
