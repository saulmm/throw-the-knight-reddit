/**
 * The featuring asset: the launch moment.
 *
 * Design in words:
 * - What: the castle at the left, the commander right after his hammer
 *   strike, the catapult arm thrown up, the small knight leaving the bucket
 *   with a puff trail, a bomb blowing up ahead, and the logo in clear sky.
 * - The one exaggerated feature: the knight's open-mouthed launch face,
 *   high in the air, with a long trail from the bucket.
 * - Box: 320 x 180 native px, enlarged x6 to 1920 x 1080.
 * - Colours: the game sheets and the camp zone, no new colour.
 * - Read test: "a knight shot from a catapult at a bomb".
 */
import { bakeLogo } from '../splash/logo';
import { Img, hex, rect } from './lib';
import {
  backdrop,
  boomGround,
  bomb,
  castle,
  catapult,
  commander,
  cup,
  curve,
  knight,
  put,
  skyThing,
  trail,
  boom,
  speedLines,
} from './scene';

export const FEAT_W = 240;
export const FEAT_H = 135;

/** The logo at twice the scene grain, as in key art: titles read larger than the world. */
export function logo2x(): Img {
  return bakeLogo().img.scaled(2);
}

export type LaunchOpts = {
  w: number;
  h: number;
  /** Shift of the whole cast and backdrop to the right, for crops. */
  dx?: number;
  dy?: number;
  logo?: boolean;
  logoAt?: [number, number];
};

/** The launch still at w x h. The cast is laid out for 240 x 135 and shifted by (dx, dy). */
export function launchStill(o: LaunchOpts): Img {
  const dx = o.dx ?? 0;
  const dy = o.dy ?? 0;
  const gy = 112 + dy;
  const img = backdrop('camp', o.w, o.h, gy, { far: 60 - dx, mid: 120 - dx, ground: 40 - dx });
  skyThing(img, 'camp/cloud-mid.png', 112 + dx, 6 + dy);
  skyThing(img, 'camp/cloud-small.png', 8 + dx, 2 + dy);

  const pivotX = 92 + dx;
  castle(img, 'cheer', 1, 40 + dx, gy);
  // The blast ahead, and the next bomb in line, panicking.
  boomGround(img, 'ground2', 4, 182 + dx, gy);
  bomb(img, 'small', 'panic', 1, 220 + dx, gy);
  commander(img, 'strike', 2, pivotX - 46, gy);
  catapult(img, pivotX, gy, 8, false);

  // The flight: up out of the bucket, then bending right towards the knight.
  const [cx, cy] = cup(pivotX, gy, 8);
  const kx = 146 + dx;
  const ky = 82 + dy;
  const path = curve([cx, cy - 3], [cx + 14, 14 + dy], [kx - 2, ky - 2]);
  trail(img, path.slice(0, -9), 10);
  speedLines(img, kx + 2, ky);
  knight(img, 'launch', 0, kx, ky);

  if (o.logo !== false) {
    const l = logo2x();
    const [lx, ly] = o.logoAt ?? [o.w - l.w - 6, 4 + dy];
    put(img, l, lx, ly);
  }
  return img;
}

/** Fills a frame border, used by the review sheet only. */
export function frameBorder(img: Img): void {
  const c = hex('#1b192e');
  rect(img, 0, 0, img.w, 1, c);
}

export { boom };
