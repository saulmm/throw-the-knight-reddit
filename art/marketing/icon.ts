/**
 * The app icon and the subreddit icon: the flier knight's helmet with its
 * red plume, big, on a sky disc.
 *
 * Design in words:
 * - What: the knight's round steel helmet seen a little from the right,
 *   the dark visor slit with two wide white eyes, and the red plume swept
 *   back by the flight. The one exaggerated feature: the plume, as long as
 *   the helmet is wide, streaming to the upper left.
 * - Mood: a blank, wide-eyed stare. He has just been thrown and is fine
 *   with it.
 * - Box: 32 x 32. Rows 1-12 plume, 9-29 helmet, 17-22 visor.
 * - Colours: steel ramp (helmet), red ramp (plume), gold (plume holder),
 *   ink (visor), sky ramp (background). 11 colours.
 * - Read test at 48 px: "a knight's helmet with a red feather".
 *
 * The art keeps inside a centred circle of radius 15, so a round crop
 * (the subreddit icon) cuts only sky.
 */
import { Layer, compose, type Tone } from '../gba/draw';
import { GBA } from '../gba/style';
import { Img, hex } from './lib';

export const ICON = 32;

const T = (r: keyof typeof GBA, i: number): Tone => [r, i];

/** A tapered strand along a quadratic curve from b through c to t, radius r0 at b to r1 at t. */
function strand(l: Layer, b: [number, number], c: [number, number], t: [number, number], r0: number, r1: number): Layer {
  const n = 24;
  let prev = b;
  for (let i = 1; i <= n; i++) {
    const k = i / n;
    const u = 1 - k;
    const p: [number, number] = [u * u * b[0] + 2 * u * k * c[0] + k * k * t[0], u * u * b[1] + 2 * u * k * c[1] + k * k * t[1]];
    l.capsule(prev[0], prev[1], p[0], p[1], r0 + (r1 - r0) * k);
    prev = p;
  }
  return l;
}

function helmet(): Img {
  const W = ICON;
  const dome = new Layer('helmet', W, W, 'steel', 3, 2).ellipse(17, 20.5, 10, 9);
  // A short neck guard under the dome, so the shape reads as a helmet, not a ball.
  dome.roundRect(9.5, 24, 15.5, 4.5, 2);
  // The plume: three strands swept back by the flight, the top one longest and lit.
  const low = strand(new Layer('plume-low', W, W, 'red', 0, 1), [16, 11], [9, 8], [4.5, 11], 2.4, 1);
  const mid = strand(new Layer('plume-mid', W, W, 'red', 1, 1), [17, 10], [12, 4], [6, 6.5], 2.9, 1.1);
  const top = strand(new Layer('plume-top', W, W, 'red', 2, 2), [18, 10], [17, 2], [11, 3], 3.2, 1.2);
  const holder = new Layer('holder', W, W, 'gold', 4, 0).roundRect(16, 9, 4, 3, 1);
  return compose({
    w: W,
    h: W,
    layers: [low, mid, top, dome, holder],
    patches: [
      // The visor: a dark slit across the face, a little right of centre (he faces right).
      {
        x: 9,
        y: 18,
        rows: [
          '.KKKKKKKKKKKKKKKK.',
          'KKKKKKWWKKKWWKKKKK',
          'KKKKKKWWKKKWWKKKKK',
          'KKKKKKWPKKKWPKKKKK',
          '.KKKKKKKKKKKKKKKK.',
        ],
        key: { K: T('ink', 0), W: T('ink', 2), P: T('ink', 1) },
      },
      // A raised ridge down the dome, lit on the left.
      { x: 18, y: 12, rows: ['L', 'L', 'L', 'L', 'L'], key: { L: T('steel', 3) } },
      // Rivets on the neck guard.
      { x: 12, y: 26, rows: ['R.....R.....R'], key: { R: T('steel', 3) } },
      // A white glint on the dome, upper left.
      { x: 11, y: 14, rows: ['.W', 'W.'], key: { W: T('ink', 2) } },
    ],
  });
}

/** Throws if any art pixel (not sky) lies outside the centred circle of radius r. */
export function roundSafe(img: Img, r = 15.5): void {
  const bg = new Set([GBA.sky[1], GBA.sky[2], GBA.sky[3]].map((h) => hex(h).join(',')));
  for (let y = 0; y < img.h; y++)
    for (let x = 0; x < img.w; x++) {
      const i = (y * img.w + x) * 4;
      const k = `${img.data[i]},${img.data[i + 1]},${img.data[i + 2]}`;
      if (!bg.has(k) && Math.hypot(x + 0.5 - img.w / 2, y + 0.5 - img.h / 2) > r) throw new Error(`icon art outside the round crop at ${x},${y}`);
    }
}

/** The full square icon at native size: sky with a pale disc, the helmet on top. */
export function iconArt(): Img {
  const img = new Img(ICON, ICON);
  const top = hex(GBA.sky[1]);
  const pale = hex(GBA.sky[2]);
  const glow = hex(GBA.sky[3]);
  img.fill(top);
  for (let y = 0; y < ICON; y++)
    for (let x = 0; x < ICON; x++) {
      const d = Math.hypot(x + 0.5 - 16, y + 0.5 - 17);
      if (d <= 13.5) img.set(x, y, pale);
      if (d <= 9) img.set(x, y, glow);
    }
  img.blit(helmet(), 0, 0);
  roundSafe(img);
  return img;
}
