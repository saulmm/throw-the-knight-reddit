import { readFileSync } from 'node:fs';
import opentype, { type Font } from 'opentype.js';
import type { Img } from './image';
import type { RGB } from './palette';

const fonts = new Map<string, Font>();

function load(path: string): Font {
  let f = fonts.get(path);
  if (f === undefined) {
    const buf = readFileSync(path);
    f = opentype.parse(
      buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength)
    );
    fonts.set(path, f);
  }
  return f;
}

type Edge = [number, number, number, number];

/** Flattens a glyph path to line edges. Quadratic and cubic curves become 8 segments each. */
function edges(
  font: Font,
  text: string,
  x: number,
  y: number,
  size: number
): Edge[] {
  const out: Edge[] = [];
  let cx = 0;
  let cy = 0;
  let sx = 0;
  let sy = 0;
  for (const c of font.getPath(text, x, y, size).commands) {
    if (c.type === 'M') {
      [cx, cy, sx, sy] = [c.x, c.y, c.x, c.y];
    } else if (c.type === 'L') {
      out.push([cx, cy, c.x, c.y]);
      [cx, cy] = [c.x, c.y];
    } else if (c.type === 'Q' || c.type === 'C') {
      for (let i = 1; i <= 8; i++) {
        const t = i / 8;
        const u = 1 - t;
        const nx =
          c.type === 'Q'
            ? u * u * cx + 2 * u * t * c.x1 + t * t * c.x
            : u * u * u * cx +
              3 * u * u * t * c.x1 +
              3 * u * t * t * c.x2 +
              t * t * t * c.x;
        const ny =
          c.type === 'Q'
            ? u * u * cy + 2 * u * t * c.y1 + t * t * c.y
            : u * u * u * cy +
              3 * u * u * t * c.y1 +
              3 * u * t * t * c.y2 +
              t * t * t * c.y;
        out.push([cx, cy, nx, ny]);
        [cx, cy] = [nx, ny];
      }
    } else {
      out.push([cx, cy, sx, sy]);
      [cx, cy] = [sx, sy];
    }
  }
  return out;
}

/**
 * Draws text from a TrueType font into pixels, filled at pixel centres with
 * the non-zero rule: no anti-aliasing. A pixel font such as Jacquard 12 lands
 * on its own grid at its design size.
 */
export function drawText(
  img: Img,
  path: string,
  text: string,
  x: number,
  baseline: number,
  size: number,
  fill: RGB
): { w: number } {
  const font = load(path);
  const es = edges(font, text, x, baseline, size);
  const w = Math.ceil(font.getAdvanceWidth(text, size));
  for (
    let py = Math.floor(baseline - size * 1.2);
    py < baseline + size * 0.4;
    py++
  ) {
    for (let px = Math.floor(x); px < x + w + 2; px++) {
      const cx = px + 0.5;
      const cy = py + 0.5;
      let winding = 0;
      for (const [x0, y0, x1, y1] of es) {
        if (
          y0 <= cy &&
          y1 > cy &&
          (x1 - x0) * (cy - y0) - (cx - x0) * (y1 - y0) > 0
        )
          winding++;
        else if (
          y0 > cy &&
          y1 <= cy &&
          (x1 - x0) * (cy - y0) - (cx - x0) * (y1 - y0) < 0
        )
          winding--;
      }
      if (winding !== 0) img.set(px, py, fill);
    }
  }
  return { w };
}
