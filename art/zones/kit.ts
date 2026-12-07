/** Shared prop helpers: shadows, outlines, signposts, the sun. */
import { Canvas, Mask, outlineOf, paint, text, textWidth } from './canvas';
import { blush, eyes } from './common';
import { c, ramp, WHITE, CREAM } from './pal';

const W = ramp('wood');
const B = ramp('blue');
const GO = ramp('gold');
const F = ramp('fire');

/** Ground shadow ellipse under a prop. */
export function shadowUnder(cv: Canvas, x: number, y: number, rx: number, col: number): void {
  const m = new Mask(cv.w, cv.h).ellipse(x, y, rx, 2);
  cv.mask(m, col);
}

/** Outer outline on every frame, in each colour's ramp dark. */
export function outlineFrames(frames: Canvas[]): void {
  for (const f of frames) f.outline(outlineOf);
}

export function signpost(label: string, shadow: number): Canvas[] {
  const frames: Canvas[] = [];
  for (let f = 0; f < 2; f++) {
    const cv = new Canvas(44, 46);
    const base = 43;
    shadowUnder(cv, 12, base + 1, 7, shadow);
    const post = new Mask(cv.w, cv.h).rect(10, 14, 4, base - 13);
    paint(cv, post, { base: W[2], light: W[3], shadow: W[1], outline: W[0] }, { light: 1, shadow: 1 });
    // Arrow board pointing right.
    const board = new Mask(cv.w, cv.h).poly([
      [2, 16],
      [33, 16],
      [41, 22],
      [33, 28],
      [2, 28],
    ]);
    paint(cv, board, { base: W[3], light: CREAM, shadow: W[2], outline: W[0] }, { light: 1, shadow: 1 });
    text(cv, label, Math.round(19 - textWidth(label) / 2), 20, W[0]);
    // A bluebird on top of the board.
    const hop = f === 1 ? 1 : 0;
    cv.patch(22, 7 - hop, [
      '..bbb...',
      '.bBBBb..',
      'bBBKBBo.',
      'bBBBBBoo',
      '.bWWWb..',
      '..b.b...',
      '..o.o...',
    ], { b: B[1], B: B[2], K: c('ink', 0), W: B[3], o: GO[1] });
    if (f === 1) cv.patch(24, 11, ['BB'], { B: B[3] });
    frames.push(cv);
  }
  outlineFrames(frames);
  return frames;
}

/** A smiling sun with chunky rays, fixed in the sky. */
export function sun(expr: 'happy' | 'wink' | 'grin' | 'sleepy'): Canvas {
  const cv = new Canvas(48, 48);
  const cx = 24;
  const cy = 24;
  // Rays: 8 short wedges.
  for (let k = 0; k < 8; k++) {
    const a = (k / 8) * Math.PI * 2 + 0.2;
    const m = new Mask(48, 48).poly([
      [cx + Math.cos(a - 0.16) * 15, cy + Math.sin(a - 0.16) * 15],
      [cx + Math.cos(a) * 22, cy + Math.sin(a) * 22],
      [cx + Math.cos(a + 0.16) * 15, cy + Math.sin(a + 0.16) * 15],
    ]);
    cv.mask(m, GO[3]);
  }
  const disc = new Mask(48, 48).circle(cx, cy, 14);
  paint(cv, disc, { base: GO[2], light: GO[3], shadow: F[2], outline: F[2] }, { light: 3, shadow: 3 });
  if (expr === 'happy') eyes(cv, 17, 22, 7, GO[0], 'happy');
  else if (expr === 'sleepy') eyes(cv, 17, 21, 7, GO[0], 'sleepy');
  else if (expr === 'grin') eyes(cv, 17, 20, 7, GO[0], 'open');
  else {
    // Wink: left eye an arc, right eye open.
    cv.patch(16, 22, ['.KK.', 'K..K'], { K: GO[0] });
    cv.patch(26, 21, ['KW', 'KK', 'KK'], { K: GO[0], W: WHITE });
  }
  blush(cv, 15, 26, 16);
  blush(cv, 16, 26, 14);
  if (expr === 'grin') cv.patch(20, 27, ['OOOOOOO', '.OwwwO.', '..OOO..'], { O: GO[0], w: WHITE });
  else cv.patch(21, 28, ['O...O', '.OOO.'], { O: GO[0] });
  return cv;
}

