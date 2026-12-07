/**
 * The push gem: a bright magenta faceted gem that gives the knight a push.
 *
 * Design:
 * - What: a cut gem seen from the side, 11 x 13 px: a flat table on top, a
 *   crown band, and a pointed pavilion below. The exaggerated features are
 *   the big white glint and a four-point sparkle that travels around it.
 * - Colours: purple 4 (body, distinct from the gold stars), ink white
 *   (glint, sparkle).
 * - Read test at 1x: "a shiny gem".
 */
import type { Img } from '../image';
import { compose, Layer, type Patch, type Tone } from './draw';

const W = 15;
const H = 17;

const KEY: Readonly<Record<string, Tone>> = {
  W: ['ink', 2],
  p: ['purple', 3],
  d: ['purple', 1],
};

/** One frame: `spark` places the travelling sparkle (0..3), `flash` whitens the gem. */
function gemFrame(spark: number, flash = false, sx = 1, glint = -1): Img {
  const cx = 7;
  const top = 3;
  const k = Math.max(0.2, Math.abs(sx));
  const crown = new Layer('crown', W, H, flash ? 'ink' : 'purple', 2, 1);
  crown.poly([
    [cx - 3 * k, top],
    [cx + 3 * k, top],
    [cx + 6 * k + 0.4, top + 3.5],
    [cx - 6 * k - 0.4, top + 3.5],
  ]);
  const pav = new Layer('pav', W, H, flash ? 'ink' : 'purple', 1, 1);
  pav.poly([
    [cx - 6 * k - 0.4, top + 3.5],
    [cx + 6 * k + 0.4, top + 3.5],
    [cx, top + 12.5],
  ]);
  const patches: Patch[] = [];
  if (!flash && k < 0.95) {
    // Turning: one facet line that slides across, and a light flank on the side turned to the light.
    const fx = Math.round(cx + (sx > 0 ? -1 : 1) * 2 * k);
    patches.push({ x: fx, y: top + 1, rows: ['d', 'd', 'd', 'd', 'd', 'd', '.', 'd'].slice(0, 7), key: KEY });
    if (glint >= 0) patches.push({ x: Math.round(cx - 4 * k + glint * 8 * k), y: top + 1, rows: ['W', 'W'], key: KEY });
  } else if (!flash) {
    // Facet lines and the glint.
    patches.push({ x: cx - 3, y: top + 4, rows: ['d.....d', '.d...d.', '..d.d..', '...d...'], key: KEY });
    patches.push({ x: cx - 3, y: top + 1, rows: ['WW.', 'W..'], key: KEY });
    patches.push({ x: cx + 1, y: top + 1, rows: ['pp'], key: KEY });
  }
  const sparks: readonly (readonly [number, number])[] = [
    [cx + 5, top - 1],
    [cx + 6, top + 6],
    [cx - 6, top + 7],
    [cx - 5, top - 2],
  ];
  const sp = sparks[spark % 4] ?? [0, 0];
  patches.push({ x: sp[0] - 1, y: sp[1] - 1, rows: ['.W.', 'WWW', '.W.'], key: KEY });
  return compose({ w: W, h: H, layers: [crown, pav], patches });
}

export type FrameSet = { name: string; frames: Img[]; holds: number[] };

export function gemAnims(): FrameSet[] {
  return [
    { name: 'idle', frames: [gemFrame(0), gemFrame(1), gemFrame(2), gemFrame(3)], holds: [9, 9, 9, 9] },
    { name: 'flash', frames: [gemFrame(0, true), gemFrame(1)], holds: [3, 3] },
    // A full turn with a glint that runs across the face: wide, narrow, edge, narrow (turned), wide, and a star flash.
    {
      name: 'turn',
      frames: [gemFrame(0), gemFrame(1, false, 0.72, 0.2), gemFrame(2, false, 0.42), gemFrame(3, false, -0.42), gemFrame(0, false, -0.72, 0.8), gemFrame(1)],
      holds: [10, 4, 3, 3, 4, 10],
    },
  ];
}
