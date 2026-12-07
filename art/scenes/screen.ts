import { BACKGROUND, INTERNAL } from '../config';
import { Img } from '../image';
import { colour } from '../palette';
import type { Anim } from '../sheet';
import { text } from '../pixelfont';
import { capital } from './screen-b';
import { armAngles, cupPoint } from '../sprites/catapult';

export function frameOf(anims: readonly Anim[], name: string, i: number): Img {
  const a = anims.find((x) => x.name === name);
  const f = a?.frames[i];
  if (f === undefined) throw new Error(`no frame ${name}[${i}]`);
  return f;
}

export type ScreenParts = {
  background: readonly Anim[];
  monk: readonly Anim[];
  catapult: readonly Anim[];
  knight: readonly Anim[];
  knightBig: readonly Anim[];
  pot: readonly Anim[];
  blast: readonly Anim[];
  blastInk: readonly Anim[];
};

/** The aim moment at the internal resolution: background, monk, catapult with the knight, pots, a blast, scale, power meter. */
export function screen(p: ScreenParts): Img {
  const img = new Img(INTERNAL.w, INTERNAL.h);
  const gy = BACKGROUND.groundY;
  img.blit(frameOf(p.background, 'sky', 0), 0, 0);
  img.blit(frameOf(p.background, 'clouds', 0), -30, 40);
  const mid = frameOf(p.background, 'mid', 0);
  const far = frameOf(p.background, 'far', 0);
  // Frame the castle: find its flag (the red pixels) and put it right of centre.
  let flagX = 0;
  for (let x = 0; x < far.w && flagX === 0; x++) {
    for (let y = 0; y < far.h; y++) {
      const i = (y * far.w + x) * 4;
      const red = colour('red', 3);
      if (
        far.data[i] === red[0] &&
        far.data[i + 1] === red[1] &&
        far.data[i + 2] === red[2]
      ) {
        flagX = x;
        break;
      }
    }
  }
  img.blit(far, 128 - flagX, gy - far.h + 8);
  // The camp stands on a meadow line 14 px above the play ground.
  img.blit(mid, -250, gy - 58);
  img.blit(frameOf(p.background, 'near', 0), -20, gy - 3);

  // Catapult with the arm at the fourth angle step, the knight in the cup.
  const armIndex = 3;
  const deg = armAngles()[armIndex] ?? 40;
  const cx = 30;
  const catTop = gy - (84 - 2);
  img.blit(frameOf(p.catapult, 'frame', 0), cx, catTop);
  const [kx, ky] = cupPoint(deg);
  img.blit(
    frameOf(p.knight, 'idle', 0),
    Math.round(cx + kx - 14),
    Math.round(catTop + ky - 17)
  );
  img.blit(frameOf(p.catapult, 'arm', armIndex), cx, catTop);
  img.blit(frameOf(p.monk, 'idle', 0), -14, gy - 80);

  // Two cold pots, and a blast at its fourth frame further right.
  img.blit(frameOf(p.pot, 'idle', 0), 82, gy - 22);
  img.blit(frameOf(p.pot, 'lit', 1), 96, gy - 22);
  img.blit(frameOf(p.blast, 's1-seed7', 7), 102, gy - 67);

  // Distance scale along the bottom: a tick per 5 m, a numeral per 25 m (1 px is 0.5 m here).
  const ink = colour('earth', 5);
  const shade = colour('earth', 0);
  for (let x = 38; x < INTERNAL.w; x += 10) {
    const major = (x - 38) % 50 === 0;
    for (let k = 0; k < (major ? 4 : 2); k++) img.set(x, 334 + k, ink);
    if (major) text(img, String(((x - 38) / 50) * 25), x - 2, 340, ink, shade);
  }
  for (let x = 38; x < INTERNAL.w; x++) img.set(x, 333, ink);

  // Power meter: a banner pole at the right edge; the pennant rises with the power. Notches mark tenths, a gold knob the top.
  const px = 186;
  const top = gy - 132;
  const level = 0.68;
  for (let y = top; y <= gy; y++) {
    img.set(px - 1, y, colour('timber', 0));
    img.set(px, y, colour('timber', 4));
    img.set(px + 1, y, colour('timber', 2));
    img.set(px + 2, y, colour('timber', 0));
    if ((gy - y) % 13 === 0 && y < gy) {
      img.set(px - 2, y, colour('timber', 0));
      img.set(px + 3, y, colour('timber', 0));
    }
  }
  for (const [dx, dy, t] of [
    [0, -2, 5],
    [1, -2, 4],
    [-1, -1, 3],
    [0, -1, 5],
    [1, -1, 4],
    [2, -1, 3],
    [0, -3, 3],
    [1, -3, 3],
  ] as const)
    img.set(px + dx, top + dy, colour('wood', t));
  const fy = Math.round(gy - (gy - top) * level);
  const pennant = [
    'oooooooooooo',
    'orrrrrrrrrRo',
    'orrrrrrrRRo.',
    'orrrrrrRRo..',
    'orrrrrRRo...',
    'orrrrRRo....',
    'oooooo......',
  ];
  pennant.forEach((row, ry) => {
    for (let rx = 0; rx < row.length; rx++) {
      const ch = row[rx];
      const c =
        ch === 'o'
          ? colour('red', 0)
          : ch === 'r'
            ? colour('red', 3)
            : ch === 'R'
              ? colour('red', 4)
              : undefined;
      if (c !== undefined)
        img.set(px - 12 + rx - (row.length - 12), fy + ry, c);
    }
  });

  // Day number: the same framed capital as variant B, top left.
  capital(img, '12', { x: 5, y: 5, w: 32, h: 28 });
  return img;
}
