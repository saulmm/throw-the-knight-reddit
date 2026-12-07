/**
 * The distance numerals: 0-9, '.', 'm', '!', 'x' (for the combo), and ',' (thousands), typed by hand.
 *
 * Design:
 * - What: chunky digits that never look alike at a glance. The 0 has a
 *   slash (so it is not an 8), the 2 has a flat base and a straight
 *   diagonal, the 5 has a square top-left corner and a flat top, the 6 and
 *   the 9 have open tails.
 * - Two sizes: small is the 5 x 7 grid; large doubles it and adds a light
 *   top half and a shade on the bottom rows.
 * - Each glyph has a 1 px dark outline, so it reads on sky, grass, and wood.
 * - Read test at 1x: "2 5 6 8 9 0" side by side read as six different digits.
 */
import { Img, hex } from '../image';
import { GBA } from './style';

/** The glyph order in each animation: digits, then '.', 'm', '!', 'x', and ','. */
export const DIGIT_CHARS = '0123456789.m!x,';

const GLYPHS: Record<string, readonly string[]> = {
  '0': ['.###.', '#...#', '#..##', '#.#.#', '##..#', '#...#', '.###.'],
  '1': ['..#..', '.##..', '#.#..', '..#..', '..#..', '..#..', '#####'],
  '2': ['.###.', '#...#', '....#', '...#.', '..#..', '.#...', '#####'],
  '3': ['####.', '....#', '....#', '.###.', '....#', '....#', '####.'],
  '4': ['...#.', '..##.', '.#.#.', '#..#.', '#####', '...#.', '...#.'],
  '5': ['#####', '#....', '####.', '....#', '....#', '#...#', '.###.'],
  '6': ['..##.', '.#...', '#....', '####.', '#...#', '#...#', '.###.'],
  '7': ['#####', '....#', '...#.', '..#..', '.#...', '.#...', '.#...'],
  '8': ['.###.', '#...#', '#...#', '.###.', '#...#', '#...#', '.###.'],
  '9': ['.###.', '#...#', '#...#', '.####', '....#', '...#.', '.##..'],
  '.': ['..', '..', '..', '..', '..', '##', '##'],
  m: ['.....', '.....', '##.#.', '#.#.#', '#.#.#', '#.#.#', '#.#.#'],
  '!': ['##', '##', '##', '##', '..', '##', '##'],
  x: ['.....', '.....', '#...#', '.#.#.', '..#..', '.#.#.', '#...#'],
  // The thousands comma: the period's dot one row up with a tail down to the left, so it never reads as the decimal point.
  ',': ['..', '..', '..', '..', '##', '##', '#.'],
};

/** A glyph grid enlarged by `k`, with a 1 px outline around the filled cells. */
function glyph(rows: readonly string[], k: number): Img {
  const gw = (rows[0]?.length ?? 0) * k;
  const gh = rows.length * k;
  const w = gw + 2;
  const h = gh + 2;
  const filled = (x: number, y: number): boolean => {
    if (x < 0 || y < 0 || x >= gw || y >= gh) return false;
    return rows[Math.floor(y / k)]?.[Math.floor(x / k)] === '#';
  };
  const ink = hex(GBA.ink[0]);
  const cream = hex(GBA.ink[3]);
  const white = hex(GBA.ink[2]);
  const shade = hex(GBA.gold[3]);
  const img = new Img(w, h);
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      const gx = x - 1;
      const gy = y - 1;
      if (filled(gx, gy)) {
        // Large digits: white top half, cream middle, a warm shade on the last rows.
        img.set(x, y, k === 1 ? cream : gy < gh / 2 ? white : gy >= gh - k ? shade : cream);
        continue;
      }
      let near = false;
      for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) if (filled(gx + dx, gy + dy)) near = true;
      if (near) img.set(x, y, ink);
    }
  return img;
}

export type FrameSet = { name: string; frames: Img[]; holds: number[] };

export function digitAnims(): FrameSet[] {
  const chars = [...DIGIT_CHARS];
  return [
    { name: 'small', frames: chars.map((ch) => glyph(GLYPHS[ch] ?? [], 1)), holds: chars.map(() => 1) },
    { name: 'large', frames: chars.map((ch) => glyph(GLYPHS[ch] ?? [], 2)), holds: chars.map(() => 1) },
  ];
}

/**
 * The fine numerals for the large HUD readouts: a small stroke font on a
 * 16 x 24 grid with round strokes (radius 2.6 px), drawn at half the HUD
 * texel, so they keep the old size on screen at twice the grain: smooth
 * curves, even strokes, open counters in 6, 8, 9, and 0, a flagged 1, and a
 * straight 7. Fill: white top half, cream middle, warm gold on the last rows;
 * a 2 px dark outline (one HUD texel).
 */
type Seg = readonly [number, number, number, number];
const R = 1.9;
function arc(cx: number, cy: number, rx: number, ry: number, a0: number, a1: number, n = 18): Seg[] {
  const out: Seg[] = [];
  for (let i = 0; i < n; i++) {
    const t0 = a0 + ((a1 - a0) * i) / n;
    const t1 = a0 + ((a1 - a0) * (i + 1)) / n;
    const d = Math.PI / 180;
    out.push([cx + rx * Math.cos(t0 * d), cy + ry * Math.sin(t0 * d), cx + rx * Math.cos(t1 * d), cy + ry * Math.sin(t1 * d)]);
  }
  return out;
}
const FINE: Record<string, { w: number; segs: Seg[] }> = {
  '0': { w: 16, segs: arc(8, 12, 5.4, 9, 0, 360, 32) },
  '1': { w: 16, segs: [[8.5, 3, 8.5, 21], [8.5, 3, 4.5, 7], [4.5, 21, 12.5, 21]] },
  '2': { w: 16, segs: [...arc(8, 8, 5, 5, 200, 360, 12), ...arc(8, 8, 5, 5, 0, 40, 4), [11.8, 11.2, 3.2, 21], [3.2, 21, 13, 21]] },
  '3': { w: 16, segs: [...arc(7.6, 7.6, 4.6, 4.6, 210, 450, 16), ...arc(7.6, 16, 5.2, 5, 270, 510, 18)] },
  '4': { w: 16, segs: [[11, 3, 3, 15.5], [3, 15.5, 13.5, 15.5], [11, 3, 11, 21]] },
  '5': { w: 16, segs: [[13, 3, 4.2, 3], [4.2, 3, 3.8, 11], ...arc(8, 15.4, 5.4, 5.6, 230, 500, 18)] },
  '6': { w: 16, segs: [...arc(8, 15.6, 5.2, 5.4, 0, 360, 24), ...arc(12.4, 15, 9.4, 11.6, 255, 180, 10)] },
  '7': { w: 16, segs: [[3, 3, 13.4, 3], [13.4, 3, 6.6, 21]] },
  '8': { w: 16, segs: [...arc(8, 7.6, 4.4, 4.4, 0, 360, 22), ...arc(8, 16.2, 5.3, 5, 0, 360, 24)] },
  '9': { w: 16, segs: [...arc(8, 8.4, 5.2, 5.4, 0, 360, 24), ...arc(3.6, 9, 9.4, 11.6, 75, 0, 10)] },
  '.': { w: 7, segs: [[3.5, 20, 3.5, 20.2]] },
  m: { w: 18, segs: [[2.6, 21, 2.6, 11], ...arc(5.9, 13.4, 3.3, 3.4, 180, 360, 8), [9.2, 13.4, 9.2, 21], ...arc(12.5, 13.4, 3.3, 3.4, 180, 360, 8), [15.8, 13.4, 15.8, 21]] },
  '!': { w: 7, segs: [[3.5, 3, 3.5, 14.5], [3.5, 20, 3.5, 20.2]] },
  x: { w: 16, segs: [[3.5, 10, 12.5, 21], [12.5, 10, 3.5, 21]] },
  ',': { w: 8, segs: [[4.4, 19.6, 4.4, 19.8], [4.6, 19.8, 2.6, 23.4]] },
};

function fineGlyph(ch: string): Img {
  const g = FINE[ch];
  if (g === undefined) throw new Error(`no fine glyph for ${ch}`);
  const pad = 2;
  const w = g.w + pad * 2;
  const h = 24 + pad * 2;
  const inside = (px: number, py: number): boolean => {
    for (const [x0, y0, x1, y1] of g.segs) {
      const dx = x1 - x0;
      const dy = y1 - y0;
      const l2 = dx * dx + dy * dy || 1;
      const t = Math.max(0, Math.min(1, ((px - x0) * dx + (py - y0) * dy) / l2));
      const qx = x0 + t * dx - px;
      const qy = y0 + t * dy - py;
      if (qx * qx + qy * qy <= R * R) return true;
    }
    return false;
  };
  const fill = new Array<boolean>(w * h).fill(false);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) fill[y * w + x] = inside(x - pad + 0.5, y - pad + 0.5);
  const ink = hex(GBA.ink[0]);
  const white = hex(GBA.ink[2]);
  const cream = hex(GBA.ink[3]);
  const shade = hex(GBA.gold[3]);
  const img = new Img(w, h);
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      if (fill[y * w + x]) {
        img.set(x, y, y - pad < 10 ? white : y - pad >= 19 ? shade : cream);
        continue;
      }
      // A 2 px outline: any filled pixel within 2.
      let near = false;
      for (let dy = -2; dy <= 2 && !near; dy++)
        for (let dx = -2; dx <= 2; dx++) {
          if (dx * dx + dy * dy > 5) continue;
          const xx = x + dx;
          const yy = y + dy;
          if (xx >= 0 && yy >= 0 && xx < w && yy < h && fill[yy * w + xx]) {
            near = true;
            break;
          }
        }
      if (near) img.set(x, y, ink);
    }
  return img;
}

/** The fine glyphs in DIGIT_CHARS order (sheet `digits-fine`, animation `fine`). */
export function fineDigitAnims(): FrameSet[] {
  const chars = [...DIGIT_CHARS];
  return [{ name: 'fine', frames: chars.map((ch) => fineGlyph(ch)), holds: chars.map(() => 1) }];
}
