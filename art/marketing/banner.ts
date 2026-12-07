/**
 * The subreddit banners: the journey panorama with the cast on top.
 *
 * Design in words:
 * - What: the castle and the catapult at the far left (the left 20 % is
 *   covered by the community icon on new Reddit, so only scenery stands
 *   there), a puff trail arcing high over the centre, and the knight in
 *   flight at about 70 % of the width, just kicked by a blast, with a bomb
 *   ahead that looks up at him.
 * - The one exaggerated feature: the length of the throw, a single trail
 *   that crosses all eight zones.
 * - Box: native size of each banner (see build.ts), enlarged by an integer.
 * - Colours: game sheets and zone art only.
 * - Read test: "a knight flying over a long landscape full of bombs".
 */
import { Img } from './lib';
import { panorama } from './panorama';
import { bomb, boom, boomGround, castle, catapult, cup, curve, knight, speedLines, trail } from './scene';

export type BannerOpts = {
  w: number;
  h: number;
  /** Ground row. */
  gy: number;
  /** Knight position as a fraction of the width, and its row. */
  knightAt: [number, number];
  /** Highest row of the trail's arc. */
  arcTop: number;
  /** Leave out the castle and catapult (narrow banners). */
  noCastle?: boolean;
  dither?: number;
};

export function banner(o: BannerOpts): Img {
  const { img } = panorama(o.w, o.h, o.gy, { band: o.dither ?? 12 });
  const gy = o.gy;
  const pivotX = 70;
  if (o.noCastle !== true) {
    castle(img, 'cheer', 1, 40, gy);
    catapult(img, pivotX, gy, 8, false);
  }
  const kx = Math.round(o.w * o.knightAt[0]);
  const ky = o.knightAt[1];
  // The blast that just kicked him, behind and below.
  boomGround(img, 'ground2', 4, kx - 30, gy);
  // Bombs ahead: one on the ground looking up, one later on.
  bomb(img, 'small', 'look', 1, kx + 44, gy);
  bomb(img, 'big', 'idle', 0, Math.min(o.w - 16, kx + 110), gy);
  // The trail from the bucket over the whole journey to the knight.
  const [cx, cy] = o.noCastle === true ? [-10, gy - 30] : cup(pivotX, gy, 8);
  const mid: [number, number] = [(cx + kx) / 2, o.arcTop];
  const path = curve([cx, cy - 2], mid, [kx - 6, ky + 2]);
  trail(img, path.slice(0, -12), 13);
  speedLines(img, kx, ky);
  knight(img, 'fly', 2, kx, ky);
  return img;
}

export { boom };
