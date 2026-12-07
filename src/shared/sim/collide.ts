/**
 * Swept tests of a moving point against a shape grown by the flier radius.
 * Each returns the fraction t in [0, 1] along the segment of the first
 * contact, or -1 for no contact. A start inside the shape is a contact at 0.
 */

export function sweepCircle(
  x0: number,
  y0: number,
  dx: number,
  dy: number,
  cx: number,
  cy: number,
  r: number
): number {
  const fx = x0 - cx;
  const fy = y0 - cy;
  const c = fx * fx + fy * fy - r * r;
  if (c <= 0) return 0;
  const a = dx * dx + dy * dy;
  if (a === 0) return -1;
  const b = 2 * (fx * dx + fy * dy);
  if (b >= 0) return -1;
  const disc = b * b - 4 * a * c;
  if (disc < 0) return -1;
  const t = (-b - Math.sqrt(disc)) / (2 * a);
  return t <= 1 ? t : -1;
}

/** Slab test against an axis-aligned box with centre (cx, cy) and half sizes hw, hh. */
export function sweepBox(
  x0: number,
  y0: number,
  dx: number,
  dy: number,
  cx: number,
  cy: number,
  hw: number,
  hh: number
): number {
  let tMin = 0;
  let tMax = 1;
  const axes: [number, number, number][] = [
    [x0 - cx, dx, hw],
    [y0 - cy, dy, hh],
  ];
  for (const [p, d, h] of axes) {
    if (d === 0) {
      if (p < -h || p > h) return -1;
      continue;
    }
    let t1 = (-h - p) / d;
    let t2 = (h - p) / d;
    if (t1 > t2) {
      const tmp = t1;
      t1 = t2;
      t2 = tmp;
    }
    tMin = Math.max(tMin, t1);
    tMax = Math.min(tMax, t2);
    if (tMin > tMax) return -1;
  }
  return tMin;
}

/** Closest distance from the segment to the point, and the segment fraction where it happens. */
export function closestOnSegment(
  x0: number,
  y0: number,
  dx: number,
  dy: number,
  px: number,
  py: number
): { dist: number; t: number } {
  const a = dx * dx + dy * dy;
  const fx = px - x0;
  const fy = py - y0;
  const t = a === 0 ? 0 : Math.min(1, Math.max(0, (fx * dx + fy * dy) / a));
  const ex = fx - t * dx;
  const ey = fy - t * dy;
  return { dist: Math.sqrt(ex * ex + ey * ey), t };
}
