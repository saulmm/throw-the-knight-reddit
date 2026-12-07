import { LIGHT, SHADING, SUPERSAMPLE, type MaterialName } from './config';
import { Img } from './image';
import { colour, rampLength } from './palette';
import type { Sdf } from './sdf';

/** One shape of a sprite, already posed in sprite pixel space. */
export type Part = {
  name: string;
  sdf: Sdf;
  material: MaterialName;
  /** Higher draws in front. */
  z: number;
  /** Width in pixels of the rounded edge that bends the normal. Large gives a round form, small a flat one. */
  bevel?: number;
  /** Tones added to the whole part: negative darker, positive lighter. */
  tone?: number;
  /** Intensity offset for this part, so tone bands of neighbouring parts do not line up. */
  bias?: number;
  /** Extra highlight for metal, 0 to 1. */
  specular?: number;
  /** One tone for the whole part, no light. */
  flat?: boolean;
  /** 'none' draws no outline around this part (for highlights and small marks). */
  outline?: 'full' | 'none';
  /** Optional extra height added on top of the bevel, for grooves and ridges. */
  relief?: (x: number, y: number) => number;
};

/**
 * Hand-typed pixels drawn after the render, for faces, eyes, hands, and small
 * props where shapes fail. Each character maps to a material tone; '.' and
 * spaces are transparent (leave the render as it is).
 */
export type Overlay = {
  x: number;
  y: number;
  rows: readonly string[];
  key: Readonly<Record<string, readonly [MaterialName, number]>>;
};

type Grid = {
  w: number;
  h: number;
  id: Int16Array;
  tone: Int8Array;
  edge: Uint8Array;
};

const L = (() => {
  const n = Math.hypot(LIGHT.x, LIGHT.y, LIGHT.z);
  return { x: LIGHT.x / n, y: LIGHT.y / n, z: LIGHT.z / n };
})();

function partAt(
  parts: readonly Part[],
  order: readonly number[],
  x: number,
  y: number
): number {
  for (const i of order) {
    const p = parts[i];
    if (p !== undefined && p.sdf(x, y) < 0) return i;
  }
  return -1;
}

function height(p: Part, x: number, y: number): number {
  const t = Math.max(0, Math.min(1, -p.sdf(x, y) / (p.bevel ?? 3)));
  return Math.sqrt(1 - (1 - t) * (1 - t)) + (p.relief?.(x, y) ?? 0);
}

function shadeTone(p: Part, x: number, y: number): number {
  const steps = rampLength(p.material);
  if (p.flat === true)
    return Math.max(0, Math.min(steps - 1, p.tone ?? Math.floor(steps / 2)));
  const e = 0.5;
  const s = SHADING.bevelStrength * (p.bevel ?? 3) * 0.5;
  const gx = (height(p, x + e, y) - height(p, x - e, y)) / (2 * e);
  const gy = (height(p, x, y + e) - height(p, x, y - e)) / (2 * e);
  let nx = -gx * s;
  let ny = -gy * s;
  let nz = 1;
  const k = Math.hypot(nx, ny, nz);
  nx /= k;
  ny /= k;
  nz /= k;
  const lambert = Math.max(0, nx * L.x + ny * L.y + nz * L.z);
  // Specular towards a viewer straight in front: reflection of L about n, z component.
  const rz = 2 * lambert * nz - L.z;
  const spec = (p.specular ?? 0) * Math.pow(Math.max(0, rz), 12);
  const intensity =
    SHADING.ambient + SHADING.diffuse * lambert * 0.85 + spec + (p.bias ?? 0);
  const tone = toneFor(intensity, steps) + (p.tone ?? 0);
  return Math.max(0, Math.min(steps - 1, tone));
}

/** Steps an intensity into a ramp with the fixed thresholds of the style. */
function toneFor(intensity: number, steps: number): number {
  const t5 = SHADING.thresholds5;
  const lo = t5[0];
  const hi = t5[t5.length - 1] ?? 1;
  const thresholds: readonly number[] =
    steps === 5
      ? t5
      : Array.from(
          { length: steps - 1 },
          (_, i) => lo + ((hi - lo) * i) / Math.max(1, steps - 2)
        );
  let tone = 0;
  for (const th of thresholds) if (intensity >= th) tone++;
  return tone;
}

function idx(g: Grid, x: number, y: number): number {
  return y * g.w + x;
}

function idAt(g: Grid, x: number, y: number): number {
  if (x < 0 || y < 0 || x >= g.w || y >= g.h) return -1;
  return g.id[idx(g, x, y)] ?? -1;
}

const N4: readonly (readonly [number, number])[] = [
  [0, -1],
  [-1, 0],
  [1, 0],
  [0, 1],
];

/** Removes one-pixel bumps and notches from the silhouette, the main source of jagged steps. */
function cleanSilhouette(g: Grid): void {
  const next = g.id.slice();
  for (let y = 0; y < g.h; y++) {
    for (let x = 0; x < g.w; x++) {
      const me = idAt(g, x, y);
      const ids = N4.map(([dx, dy]) => idAt(g, x + dx, y + dy));
      const opaque = ids.filter((v) => v >= 0);
      if (me >= 0 && opaque.length <= 1) next[idx(g, x, y)] = -1;
      if (me < 0 && opaque.length >= 3) {
        const counts = new Map<number, number>();
        for (const v of opaque) counts.set(v, (counts.get(v) ?? 0) + 1);
        let best = -1;
        let bestN = 0;
        for (const [v, n] of counts) if (n > bestN) [best, bestN] = [v, n];
        next[idx(g, x, y)] = best;
      }
    }
  }
  g.id.set(next);
}

/**
 * Renders posed parts to pixels: majority coverage per pixel from a
 * supersampled grid, stepped light from the upper left, then the clean-up
 * passes: inner and outer outlines, rim light, orphan removal, and overlays.
 */
export function render(
  parts: readonly Part[],
  w: number,
  h: number,
  overlays: readonly Overlay[] = []
): Img {
  const order = parts
    .map((_, i) => i)
    .sort((a, b) => (parts[b]?.z ?? 0) - (parts[a]?.z ?? 0));
  const g: Grid = {
    w,
    h,
    id: new Int16Array(w * h).fill(-1),
    tone: new Int8Array(w * h),
    edge: new Uint8Array(w * h),
  };
  const ss = SUPERSAMPLE;
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const counts = new Map<number, number>();
      for (let sy = 0; sy < ss; sy++) {
        for (let sx = 0; sx < ss; sx++) {
          const id = partAt(
            parts,
            order,
            x + (sx + 0.5) / ss,
            y + (sy + 0.5) / ss
          );
          counts.set(id, (counts.get(id) ?? 0) + 1);
        }
      }
      let best = -1;
      let bestN = -1;
      for (const [id, n] of counts) {
        // Ties go to the shape, so thin details survive.
        if (n > bestN || (n === bestN && id >= 0)) [best, bestN] = [id, n];
      }
      g.id[idx(g, x, y)] = best;
    }
  }
  cleanSilhouette(g);

  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const p = parts[idAt(g, x, y)];
      if (p !== undefined)
        g.tone[idx(g, x, y)] = shadeTone(p, x + 0.5, y + 0.5);
    }
  }

  // Inner outlines: where a part meets a part in front of it, its own pixel darkens.
  const tone2 = g.tone.slice();
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const me = idAt(g, x, y);
      const p = parts[me];
      if (p === undefined) continue;
      for (const [dx, dy] of N4) {
        const other = parts[idAt(g, x + dx, y + dy)];
        if (
          other === undefined ||
          other === p ||
          other.z <= p.z ||
          other.outline === 'none'
        )
          continue;
        const t = g.tone[idx(g, x, y)] ?? 0;
        tone2[idx(g, x, y)] =
          other.material === p.material ? Math.max(0, t - 2) : 0;
      }
    }
  }
  g.tone.set(tone2);

  // Outer outline: the outermost pixels take the darkest tone of their own material.
  // On the lit side (only up or left is open) the line is one step lighter: a selective outline.
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const p = parts[idAt(g, x, y)];
      if (p === undefined || p.outline === 'none') continue;
      const open = N4.map(([dx, dy]) => idAt(g, x + dx, y + dy) < 0);
      if (!open.some(Boolean)) continue;
      g.edge[idx(g, x, y)] = 1;
      const litOnly =
        (open[0] === true || open[1] === true) &&
        open[2] !== true &&
        open[3] !== true;
      const fill = g.tone[idx(g, x, y)] ?? 0;
      g.tone[idx(g, x, y)] = litOnly ? Math.min(1, fill) : 0;
    }
  }

  // Rim light: the pixel just inside the outline on the shadow side gets lighter.
  const tone3 = g.tone.slice();
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const p = parts[idAt(g, x, y)];
      if (p === undefined || g.edge[idx(g, x, y)] === 1 || p.flat === true)
        continue;
      const r =
        x + 1 < w && g.edge[idx(g, x + 1, y)] === 1 && idAt(g, x + 2, y) < 0;
      const d =
        y + 1 < h && g.edge[idx(g, x, y + 1)] === 1 && idAt(g, x, y + 2) < 0;
      if (r || d)
        tone3[idx(g, x, y)] = Math.min(
          rampLength(p.material) - 1,
          (g.tone[idx(g, x, y)] ?? 0) + SHADING.rimLight
        );
    }
  }
  g.tone.set(tone3);

  // Orphans: an inner pixel whose tone no neighbour of the same part shares takes the common neighbour tone.
  const tone4 = g.tone.slice();
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const me = idAt(g, x, y);
      if (me < 0 || g.edge[idx(g, x, y)] === 1) continue;
      const t = g.tone[idx(g, x, y)] ?? 0;
      const counts = new Map<number, number>();
      let same = false;
      for (let dy = -1; dy <= 1; dy++) {
        for (let dx = -1; dx <= 1; dx++) {
          if ((dx === 0 && dy === 0) || idAt(g, x + dx, y + dy) !== me)
            continue;
          const nt = g.tone[idx(g, x + dx, y + dy)] ?? 0;
          if (nt === t) same = true;
          counts.set(nt, (counts.get(nt) ?? 0) + 1);
        }
      }
      if (same || counts.size === 0) continue;
      let best = t;
      let bestN = 0;
      for (const [v, n] of counts) if (n > bestN) [best, bestN] = [v, n];
      tone4[idx(g, x, y)] = best;
    }
  }
  g.tone.set(tone4);

  const img = new Img(w, h);
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const p = parts[idAt(g, x, y)];
      if (p !== undefined)
        img.set(x, y, colour(p.material, g.tone[idx(g, x, y)] ?? 0));
    }
  }
  for (const o of overlays) drawOverlay(img, o);
  return img;
}

export function drawOverlay(img: Img, o: Overlay): void {
  o.rows.forEach((row, ry) => {
    for (let rx = 0; rx < row.length; rx++) {
      const ch = row[rx];
      if (ch === undefined || ch === '.' || ch === ' ') continue;
      const k = o.key[ch];
      if (k === undefined) throw new Error(`overlay key missing for '${ch}'`);
      img.set(Math.round(o.x) + rx, Math.round(o.y) + ry, colour(k[0], k[1]));
    }
  });
}
