/**
 * The catalog tile: no text, the game in one look.
 *
 * Design in words:
 * - What: a ground blast at the lower left has just kicked the knight up;
 *   he rises across the middle with a puff trail behind him; a bomb on
 *   the ground ahead looks up at him, and a second bomb hangs in the sky
 *   where he is going.
 * - The one exaggerated feature: the knight's size. The tile is shown
 *   small, so the box is tight and the knight takes a quarter of its
 *   height.
 * - Box: 100 x 100 native for the squares (x12 and x6), 160 x 90 for the
 *   wide tile (x8).
 * - Colours: game sheets and the camp zone.
 * - Read test: "a knight blown into the air by a bomb".
 */
import { Img } from './lib';
import { backdrop, bomb, bombAir, boomGround, curve, knight, skyThing, speedLines, trail } from './scene';

export function tileArt(w: number, h: number): Img {
  const gy = h - 16;
  const cxm = Math.round(w / 2);
  const img = backdrop('camp', w, h, gy, { far: 300, mid: 40, ground: 600 });
  skyThing(img, 'camp/cloud-mid.png', cxm - 46, 6);
  skyThing(img, 'camp/cloud-small.png', cxm + 22, 30);
  const bx = cxm - Math.round(w * 0.24);
  boomGround(img, 'ground2', 4, bx, gy);
  bomb(img, 'small', 'look', 1, cxm + 30, gy);
  bombAir(img, 'golden', 'idle', 0, cxm + 34, 20);
  const kx = cxm + 2;
  const ky = Math.round(h * 0.32);
  const path = curve([bx + 4, gy - 34], [bx + 6, ky + 4], [kx - 4, ky + 2]);
  trail(img, path.slice(0, -10), 8);
  speedLines(img, kx, ky);
  knight(img, 'boost', 0, kx, ky);
  return img;
}
