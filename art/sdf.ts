/**
 * Signed distance functions in sprite pixel space: negative inside, positive
 * outside, in pixels. Parts are built from these at full precision and posed
 * by transforms before rasterising, so a rotation never touches finished pixels.
 */

export type Sdf = (x: number, y: number) => number;
export type Pt = readonly [number, number];

export function circle(cx: number, cy: number, r: number): Sdf {
  return (x, y) => Math.hypot(x - cx, y - cy) - r;
}

/** Ellipse, approximate distance (exact on the axes, good enough for 1 px decisions). */
export function ellipse(cx: number, cy: number, rx: number, ry: number): Sdf {
  return (x, y) => {
    const dx = (x - cx) / rx;
    const dy = (y - cy) / ry;
    const k = Math.hypot(dx, dy);
    return (k - 1) * Math.min(rx, ry);
  };
}

/** Axis-aligned box with rounded corners: centre, half sizes, corner radius. */
export function roundBox(
  cx: number,
  cy: number,
  hw: number,
  hh: number,
  r: number
): Sdf {
  return (x, y) => {
    const qx = Math.abs(x - cx) - hw + r;
    const qy = Math.abs(y - cy) - hh + r;
    return (
      Math.hypot(Math.max(qx, 0), Math.max(qy, 0)) +
      Math.min(Math.max(qx, qy), 0) -
      r
    );
  };
}

/** A segment with round ends, radius r0 at a and r1 at b. */
export function capsule(
  ax: number,
  ay: number,
  bx: number,
  by: number,
  r0: number,
  r1 = r0
): Sdf {
  return (x, y) => {
    const px = x - ax;
    const py = y - ay;
    const vx = bx - ax;
    const vy = by - ay;
    const len2 = vx * vx + vy * vy;
    const t =
      len2 === 0 ? 0 : Math.max(0, Math.min(1, (px * vx + py * vy) / len2));
    return Math.hypot(px - vx * t, py - vy * t) - (r0 + (r1 - r0) * t);
  };
}

/** A tube along a polyline, radius interpolated from r0 to r1 along its length. */
export function tube(points: readonly Pt[], r0: number, r1 = r0): Sdf {
  const segs: Sdf[] = [];
  const n = points.length - 1;
  for (let i = 0; i < n; i++) {
    const a = points[i];
    const b = points[i + 1];
    if (a === undefined || b === undefined)
      throw new Error('tube needs points');
    segs.push(
      capsule(
        a[0],
        a[1],
        b[0],
        b[1],
        r0 + ((r1 - r0) * i) / n,
        r0 + ((r1 - r0) * (i + 1)) / n
      )
    );
  }
  return union(...segs);
}

/** Polygon, exact distance, any winding. */
export function polygon(points: readonly Pt[]): Sdf {
  return (x, y) => {
    let d = Infinity;
    let inside = false;
    for (let i = 0, j = points.length - 1; i < points.length; j = i++) {
      const pi = points[i];
      const pj = points[j];
      if (pi === undefined || pj === undefined)
        throw new Error('polygon index');
      const ex = pj[0] - pi[0];
      const ey = pj[1] - pi[1];
      const wx = x - pi[0];
      const wy = y - pi[1];
      const t = Math.max(
        0,
        Math.min(1, (wx * ex + wy * ey) / (ex * ex + ey * ey))
      );
      d = Math.min(d, Math.hypot(wx - ex * t, wy - ey * t));
      if (pi[1] > y !== pj[1] > y && x < (ex * (y - pi[1])) / ey + pi[0])
        inside = !inside;
    }
    return inside ? -d : d;
  };
}

/** Points along a cubic Bezier, for building smooth polygon outlines and tubes. */
export function bezier(p0: Pt, p1: Pt, p2: Pt, p3: Pt, steps = 12): Pt[] {
  const out: Pt[] = [];
  for (let i = 0; i <= steps; i++) {
    const t = i / steps;
    const u = 1 - t;
    out.push([
      u * u * u * p0[0] +
        3 * u * u * t * p1[0] +
        3 * u * t * t * p2[0] +
        t * t * t * p3[0],
      u * u * u * p0[1] +
        3 * u * u * t * p1[1] +
        3 * u * t * t * p2[1] +
        t * t * t * p3[1],
    ]);
  }
  return out;
}

export function union(...s: Sdf[]): Sdf {
  return (x, y) => {
    let d = Infinity;
    for (const f of s) d = Math.min(d, f(x, y));
    return d;
  };
}

export function subtract(a: Sdf, b: Sdf): Sdf {
  return (x, y) => Math.max(a(x, y), -b(x, y));
}

export function intersect(a: Sdf, b: Sdf): Sdf {
  return (x, y) => Math.max(a(x, y), b(x, y));
}

/** Smooth union with blend radius k, for organic joins. */
export function smoothUnion(k: number, ...s: Sdf[]): Sdf {
  return (x, y) => {
    let d = Infinity;
    for (const f of s) {
      const e = f(x, y);
      if (d === Infinity) {
        d = e;
        continue;
      }
      const h = Math.max(0, Math.min(1, 0.5 + (0.5 * (e - d)) / k));
      d = e * (1 - h) + d * h - k * h * (1 - h);
    }
    return d;
  };
}

export type Pose = {
  x?: number;
  y?: number;
  rot?: number;
  sx?: number;
  sy?: number;
  ox?: number;
  oy?: number;
};

/**
 * Poses a shape: scale (sx, sy) and rotate (degrees) about its origin (ox, oy),
 * then move it to (x, y). Works on the distance function, at full precision.
 */
export function pose(s: Sdf, p: Pose): Sdf {
  const ox = p.ox ?? 0;
  const oy = p.oy ?? 0;
  const sx = p.sx ?? 1;
  const sy = p.sy ?? 1;
  const a = ((p.rot ?? 0) * Math.PI) / 180;
  const c = Math.cos(a);
  const sn = Math.sin(a);
  const tx = p.x ?? ox;
  const ty = p.y ?? oy;
  const k = Math.min(Math.abs(sx), Math.abs(sy));
  return (x, y) => {
    const dx = x - tx;
    const dy = y - ty;
    const lx = (dx * c + dy * sn) / sx + ox;
    const ly = (-dx * sn + dy * c) / sy + oy;
    return s(lx, ly) * k;
  };
}

/** The point (x, y) of a shape's local space, after the same pose. */
export function posePoint(px: number, py: number, p: Pose): Pt {
  const ox = p.ox ?? 0;
  const oy = p.oy ?? 0;
  const a = ((p.rot ?? 0) * Math.PI) / 180;
  const lx = (px - ox) * (p.sx ?? 1);
  const ly = (py - oy) * (p.sy ?? 1);
  return [
    (p.x ?? ox) + lx * Math.cos(a) - ly * Math.sin(a),
    (p.y ?? oy) + lx * Math.sin(a) + ly * Math.cos(a),
  ];
}
