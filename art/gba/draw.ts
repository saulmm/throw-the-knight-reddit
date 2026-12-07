/**
 * Drawing helpers for hand-made pixel sprites (the pixel-drawing skill):
 * masses as named layers built from shapes, automatic outline, light, and
 * shadow passes, then small hand-typed patches for faces and details.
 */
import { Img, hex } from '../image';
import { GBA, OUTLINE, SHADE, BASE, LIGHT, type Ramp } from './style';

/** A tone: a ramp and a step, or a raw palette key. */
export type Tone = readonly [Ramp, number];

export class Layer {
  readonly mask: Uint8Array;
  constructor(
    readonly name: string,
    readonly w: number,
    readonly h: number,
    readonly ramp: Ramp,
    /** Higher draws in front. */
    readonly z: number,
    /** Light band width in px: 1 on small parts, 2 on parts wider than 12 px. 0 for flat parts. */
    readonly band = 1,
    /** No outline on this layer (glints, marks inside another layer). */
    readonly noOutline = false
  ) {
    this.mask = new Uint8Array(w * h);
  }

  has(x: number, y: number): boolean {
    return x >= 0 && y >= 0 && x < this.w && y < this.h && this.mask[y * this.w + x] === 1;
  }

  set(x: number, y: number, on = true): void {
    if (x < 0 || y < 0 || x >= this.w || y >= this.h) return;
    this.mask[y * this.w + x] = on ? 1 : 0;
  }

  /** Filled ellipse centred on (cx, cy) with radii rx, ry; pixel centres inside are set. */
  ellipse(cx: number, cy: number, rx: number, ry: number): this {
    for (let y = 0; y < this.h; y++)
      for (let x = 0; x < this.w; x++) {
        const dx = (x + 0.5 - cx) / rx;
        const dy = (y + 0.5 - cy) / ry;
        if (dx * dx + dy * dy <= 1) this.set(x, y);
      }
    return this;
  }

  /** Rectangle with rounded corners of radius r. */
  roundRect(x0: number, y0: number, w: number, h: number, r: number): this {
    // Pixel centres inside the rectangle [x0, x0 + w) x [y0, y0 + h) with corners rounded by r.
    for (let y = 0; y < this.h; y++)
      for (let x = 0; x < this.w; x++) {
        const px = x + 0.5;
        const py = y + 0.5;
        if (px < x0 || py < y0 || px > x0 + w || py > y0 + h) continue;
        const cx = Math.min(Math.max(px, x0 + r), x0 + w - r);
        const cy = Math.min(Math.max(py, y0 + r), y0 + h - r);
        if ((px - cx) ** 2 + (py - cy) ** 2 <= r * r) this.set(x, y);
      }
    return this;
  }

  /** A thick line with round ends from (x0, y0) to (x1, y1), radius r. */
  capsule(x0: number, y0: number, x1: number, y1: number, r: number): this {
    const dx = x1 - x0;
    const dy = y1 - y0;
    const len2 = dx * dx + dy * dy || 1;
    for (let y = 0; y < this.h; y++)
      for (let x = 0; x < this.w; x++) {
        const px = x + 0.5;
        const py = y + 0.5;
        const t = Math.max(0, Math.min(1, ((px - x0) * dx + (py - y0) * dy) / len2));
        const qx = x0 + t * dx - px;
        const qy = y0 + t * dy - py;
        if (qx * qx + qy * qy <= r * r) this.set(x, y);
      }
    return this;
  }

  /** Filled polygon (even-odd rule on pixel centres). */
  poly(points: readonly (readonly [number, number])[]): this {
    for (let y = 0; y < this.h; y++)
      for (let x = 0; x < this.w; x++) {
        let inside = false;
        const px = x + 0.5;
        const py = y + 0.5;
        for (let i = 0, j = points.length - 1; i < points.length; j = i++) {
          const a = points[i];
          const b = points[j];
          if (a === undefined || b === undefined) continue;
          if (a[1] > py !== b[1] > py && px < ((b[0] - a[0]) * (py - a[1])) / (b[1] - a[1]) + a[0]) inside = !inside;
        }
        if (inside) this.set(x, y);
      }
    return this;
  }

  /** Clears pixels inside another shape built on a scratch layer. */
  cut(other: Layer): this {
    for (let i = 0; i < this.mask.length; i++) if (other.mask[i] === 1) this.mask[i] = 0;
    return this;
  }

  /** Mirrors the left half onto the right half about the vertical line x = axis. */
  mirrorX(axis: number): this {
    for (let y = 0; y < this.h; y++)
      for (let x = 0; x < this.w; x++) if (this.has(x, y)) this.set(Math.round(2 * axis - x - 1), y);
    return this;
  }

  /** A copy moved by (dx, dy), for frames built by offsets. */
  shifted(dx: number, dy: number): Layer {
    const out = new Layer(this.name, this.w, this.h, this.ramp, this.z, this.band, this.noOutline);
    for (let y = 0; y < this.h; y++) for (let x = 0; x < this.w; x++) if (this.has(x, y)) out.set(x + dx, y + dy);
    return out;
  }
}

/** A hand-typed patch: rows of characters over the sprite at (x, y); `.` keeps what is there, `_` clears to transparent. */
export type Patch = { x: number; y: number; rows: readonly string[]; key: Readonly<Record<string, Tone>> };

export type SpriteSpec = {
  w: number;
  h: number;
  layers: readonly Layer[];
  patches?: readonly Patch[];
  /** Ground shadow: centre x, row, half width. Drawn first, under everything. */
  shadow?: { cx: number; y: number; rx: number };
};

type Cell = { layer: number; tone: number } | null;

/**
 * Composes the layers with the automatic passes:
 * 1. outline on outer edges and where a front layer meets a back layer,
 * 2. light band on upper-left inner edges and shade band on lower-right ones,
 * then the patches, then the ground shadow under empty pixels.
 */
/** Removes one-pixel bumps: pixels with at most one 4-neighbour in their own layer. */
function cleanBumps(l: Layer): void {
  const drop: number[] = [];
  for (let y = 0; y < l.h; y++)
    for (let x = 0; x < l.w; x++) {
      if (!l.has(x, y)) continue;
      const n = (l.has(x + 1, y) ? 1 : 0) + (l.has(x - 1, y) ? 1 : 0) + (l.has(x, y + 1) ? 1 : 0) + (l.has(x, y - 1) ? 1 : 0);
      if (n <= 1) drop.push(y * l.w + x);
    }
  for (const i of drop) l.mask[i] = 0;
}

export function compose(spec: SpriteSpec): Img {
  const { w, h } = spec;
  for (const l of spec.layers) if (l.band > 0) cleanBumps(l);
  const order = spec.layers.map((l, i) => ({ l, i })).sort((a, b) => a.l.z - b.l.z);
  const top = new Int16Array(w * h).fill(-1);
  for (const { l, i } of order) for (let p = 0; p < w * h; p++) if (l.mask[p] === 1) top[p] = i;
  const at = (x: number, y: number): number => (x < 0 || y < 0 || x >= w || y >= h ? -1 : (top[y * w + x] ?? -1));
  const cells: Cell[] = new Array<Cell>(w * h).fill(null);
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      const id = at(x, y);
      if (id < 0) continue;
      const l = spec.layers[id];
      if (l === undefined) continue;
      let tone = BASE;
      // Outline: next to transparency, or next to a layer behind this one.
      let edge = false;
      for (const [dx, dy] of [
        [1, 0],
        [-1, 0],
        [0, 1],
        [0, -1],
      ] as const) {
        const n = at(x + dx, y + dy);
        const nl = n < 0 ? undefined : spec.layers[n];
        if (n < 0 || (nl !== undefined && nl.z < l.z && !l.noOutline)) edge = true;
      }
      if (edge && !l.noOutline) tone = OUTLINE;
      else if (l.band > 0) {
        const b = l.band;
        // Diagonal test only: clean bands along the upper-left and lower-right edges.
        const lit = !l.has(x - b, y - b);
        const dark = !l.has(x + b, y + b);
        if (lit && !dark) tone = LIGHT;
        else if (dark && !lit) tone = SHADE;
      }
      cells[y * w + x] = { layer: id, tone };
    }
  const img = new Img(w, h);
  if (spec.shadow !== undefined) {
    const s = spec.shadow;
    for (let x = Math.floor(s.cx - s.rx); x <= Math.ceil(s.cx + s.rx); x++) {
      const k = Math.abs(x + 0.5 - s.cx) / s.rx;
      if (k > 1) continue;
      img.set(x, s.y, hex(GBA.grass[0]));
    }
  }
  for (let p = 0; p < w * h; p++) {
    const c = cells[p];
    if (c === null || c === undefined) continue;
    const l = spec.layers[c.layer];
    if (l === undefined) continue;
    img.set(p % w, Math.floor(p / w), hex(GBA[l.ramp][c.tone] ?? GBA[l.ramp][BASE]));
  }
  for (const pt of spec.patches ?? []) applyPatch(img, pt);
  return img;
}

export function applyPatch(img: Img, pt: Patch): void {
  const width = pt.rows[0]?.length ?? 0;
  pt.rows.forEach((row, ry) => {
    if (row.length !== width) throw new Error(`patch row ${ry} has ${row.length} chars, expected ${width}: ${JSON.stringify(row)}`);
    for (let rx = 0; rx < row.length; rx++) {
      const ch = row[rx] ?? '.';
      if (ch === '.') continue;
      const x = pt.x + rx;
      const y = pt.y + ry;
      if (ch === '_') {
        if (x >= 0 && y >= 0 && x < img.w && y < img.h) img.data.fill(0, (y * img.w + x) * 4, (y * img.w + x) * 4 + 4);
        continue;
      }
      const t = pt.key[ch];
      if (t === undefined) throw new Error(`patch character ${JSON.stringify(ch)} has no tone`);
      img.set(x, y, hex(GBA[t[0]][t[1]] ?? '#ff00ff'));
    }
  });
}

/** The grid as text with row numbers, for reading a sprite back. */
export function printGrid(img: Img): string {
  const legend = new Map<string, string>();
  const chars = 'abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789';
  const lines: string[] = [];
  for (let y = 0; y < img.h; y++) {
    let row = '';
    for (let x = 0; x < img.w; x++) {
      const i = (y * img.w + x) * 4;
      if ((img.data[i + 3] ?? 0) === 0) {
        row += '.';
        continue;
      }
      const key = `${img.data[i]},${img.data[i + 1]},${img.data[i + 2]}`;
      if (!legend.has(key)) legend.set(key, chars[legend.size % chars.length] ?? '?');
      row += legend.get(key);
    }
    lines.push(`${String(y).padStart(2)} ${row}`);
  }
  return lines.join('\n');
}

/**
 * The three review views side by side: 8x with a pixel grid, 1x and 3x on
 * the game's grass and sky, and the flat silhouette at 8x.
 */
export function reviewSheet(frames: readonly Img[], scale = 8): Img {
  const fw = Math.max(...frames.map((f) => f.w));
  const fh = Math.max(...frames.map((f) => f.h));
  const gap = 4;
  const rowW = frames.length * (fw * scale + gap) + gap;
  const out = new Img(Math.max(rowW, frames.length * (fw * 3 + gap) + gap), fh * scale * 2 + fh * 3 + gap * 4);
  out.fill(hex('#2a2840'));
  frames.forEach((f, i) => {
    const ox = gap + i * (fw * scale + gap);
    // 8x with grid.
    for (let y = 0; y < fh * scale; y++)
      for (let x = 0; x < fw * scale; x++) {
        const sx = Math.floor(x / scale);
        const sy = Math.floor(y / scale);
        const j = (sy * f.w + sx) * 4;
        const grid = x % scale === 0 || y % scale === 0;
        if (sx < f.w && sy < f.h && (f.data[j + 3] ?? 0) > 0) out.set(ox + x, gap + y, [f.data[j] ?? 0, f.data[j + 1] ?? 0, f.data[j + 2] ?? 0]);
        else out.set(ox + x, gap + y, grid ? [70, 68, 96] : [52, 50, 74]);
      }
    // Silhouette at 8x.
    for (let y = 0; y < fh * scale; y++)
      for (let x = 0; x < fw * scale; x++) {
        const sx = Math.floor(x / scale);
        const sy = Math.floor(y / scale);
        const j = (sy * f.w + sx) * 4;
        const on = sx < f.w && sy < f.h && (f.data[j + 3] ?? 0) > 0;
        out.set(ox + x, gap * 2 + fh * scale + y, on ? [20, 18, 30] : [235, 235, 240]);
      }
    // 3x on the game background: sky over grass.
    const bx = gap + i * (fw * 3 + gap);
    const by = gap * 3 + fh * scale * 2;
    for (let y = 0; y < fh * 3; y++)
      for (let x = 0; x < fw * 3; x++) {
        const sx = Math.floor(x / 3);
        const sy = Math.floor(y / 3);
        const j = (sy * f.w + sx) * 4;
        const bg = sy > fh * 0.8 ? hex(GBA.grass[2]) : hex(GBA.sky[2]);
        out.set(bx + x, by + y, sx < f.w && sy < f.h && (f.data[j + 3] ?? 0) > 0 ? [f.data[j] ?? 0, f.data[j + 1] ?? 0, f.data[j + 2] ?? 0] : bg);
      }
  });
  return out;
}

export { OUTLINE, SHADE, BASE, LIGHT };
