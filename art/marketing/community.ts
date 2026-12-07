/**
 * Community post images, 180 x 180 native (x6 = 1080 x 1080).
 *
 * - howTo: four wordless panels, numbered with the game's large digits:
 *   1 aim (the arm and a dotted arc), 2 power (the hammer up and a full
 *   gauge), 3 push (the knight flaps, chevrons under him), 4 dive (the
 *   knight drops onto a bomb, chevrons over him).
 * - todaysField: the loaded catapult at the left and a fresh field of
 *   bombs waiting, with the logo in the sky. Read test: "a new field of
 *   bombs, ready".
 * - hallOfFame: a cream panel with a big crown and three ranked rows left
 *   empty, so a moderator can type the names in any image editor. The
 *   knight and the commander cheer under it.
 * Colours: game sheets, zone art, and palette ramps only.
 */
import { GBA } from '../gba/style';
import { logo2x } from './featuring';
import { Img, frame, hex, rect, type RGB } from './lib';
import { backdrop, bomb, bombAir, catapult, commander, cup, knight, put, skyThing } from './scene';

const N = 180;
const INK = hex(GBA.ink[0]);
const CREAM = hex(GBA.ink[3]);

/** A large game digit in a cream badge with an ink outline. */
function badge(dst: Img, n: number, x: number, y: number): void {
  const d = frame('digits', 'large', n);
  roundBox(dst, x, y, d.w + 6, d.h + 6, CREAM, INK);
  put(dst, d, x + 3, y + 3);
}

/** A rounded box: fill with a 1 px outline, corners cut by one pixel. */
function roundBox(dst: Img, x: number, y: number, w: number, h: number, fill: RGB, line: RGB): void {
  rect(dst, x + 1, y, w - 2, h, line);
  rect(dst, x, y + 1, w, h - 2, line);
  rect(dst, x + 1, y + 1, w - 2, h - 2, fill);
}

/** Chevrons pointing up (dir -1) or down (dir 1), cream with an ink outline, stacked. */
function chevrons(dst: Img, cx: number, y: number, dir: 1 | -1, count: number): void {
  for (let k = 0; k < count; k++) {
    const yy = y + k * 7 * dir;
    // Up chevrons have their tip on top: the centre column sits highest.
    for (let i = -5; i <= 5; i++) {
      const row = yy + Math.abs(i) * -dir;
      dst.set(cx + i, row - 1, INK);
      dst.set(cx + i, row, CREAM);
      dst.set(cx + i, row + 1, CREAM);
      dst.set(cx + i, row + 2, INK);
    }
  }
}

function dots(dst: Img, pts: readonly [number, number][]): void {
  for (const [x, y] of pts) {
    rect(dst, Math.round(x) - 1, Math.round(y) - 1, 3, 3, INK);
    dst.set(Math.round(x), Math.round(y), CREAM);
  }
}

function panel(draw: (p: Img, gy: number) => void, zoneId = 'camp', off = 0): Img {
  const P = 87;
  const gy = 74;
  const p = backdrop(zoneId, P, P, gy, { far: off, mid: off * 2, ground: off * 3 });
  draw(p, gy);
  return p;
}

export function howTo(): Img {
  const img = new Img(N, N);
  img.fill(INK);
  const panels = [
    panel((p, gy) => {
      // 1. Aim: the arm stopped at an angle, the dotted arc of the first second.
      catapult(p, 30, gy, 3, true);
      const [cx, cy] = cup(30, gy, 3);
      knight(p, 'loaded', 0, cx, cy - 3);
      catapult(p, 30, gy, 3, true);
      const arc: [number, number][] = [];
      for (let t = 1; t <= 6; t++) arc.push([cx + 6 + t * 5, cy - 8 - t * 4 + t * t * 0.45]);
      dots(p, arc);
    }, 'camp', 0),
    panel((p, gy) => {
      // 2. Power: hammer up, the gauge beside him full.
      commander(p, 'raise', 4, 34, gy);
      catapult(p, 80, gy, 0, true);
      const gx = 8;
      roundBox(p, gx, gy - 46, 9, 44, hex(GBA.stone[1]), INK);
      rect(p, gx + 2, gy - 40, 5, 36, hex(GBA.fire[1]));
      rect(p, gx + 2, gy - 40, 5, 10, hex(GBA.fire[2]));
      rect(p, gx + 2, gy - 40, 1, 36, hex(GBA.fire[3]));
    }, 'camp', 200),
    panel((p) => {
      // 3. Push: he flaps in the air, chevrons under him.
      skyThing(p, 'fields/cloud-small.png', 6, 10);
      knight(p, 'flap', 1, 46, 30);
      chevrons(p, 46, 50, -1, 2);
    }, 'fields', 300),
    panel((p, gy) => {
      // 4. Dive: he drops onto a bomb.
      bomb(p, 'small', 'panic', 1, 50, gy);
      knight(p, 'fly', 3, 48, 18);
      chevrons(p, 48, 32, 1, 2);
    }, 'village', 120),
  ];
  panels.forEach((p, i) => {
    const x = 2 + (i % 2) * 89;
    const y = 2 + Math.floor(i / 2) * 89;
    img.blit(p, x, y);
    badge(img, i + 1, x + 3, y + 3);
  });
  return img;
}

export function todaysField(): Img {
  const gy = 150;
  const img = backdrop('fields', N, N, gy, { far: 120, mid: 260, ground: 300 });
  skyThing(img, 'fields/cloud-small.png', 10, 70);
  const l = logo2x();
  put(img, l, Math.floor((N - l.w) / 2), 6);
  commander(img, 'idle', 0, 6, gy);
  catapult(img, 52, gy, 0, true);
  const [cx, cy] = cup(52, gy, 0);
  knight(img, 'loaded', 0, cx, cy - 3);
  catapult(img, 52, gy, 0, true);
  bomb(img, 'small', 'sleep', 1, 108, gy);
  bomb(img, 'big', 'look', 0, 140, gy);
  bombAir(img, 'small', 'look', 1, 124, 96);
  bombAir(img, 'golden', 'idle', 0, 160, 80);
  bomb(img, 'spring', 'idle', 0, 172, gy);
  return img;
}

export function hallOfFame(): Img {
  const gy = 160;
  const img = backdrop('village', N, N, gy, { far: 40, mid: 500, ground: 100 });
  // The panel.
  roundBox(img, 18, 22, 144, 116, CREAM, INK);
  rect(img, 19, 128, 142, 9, hex(GBA.earth[3]));
  const crown = frame('ui/ui', 'crown-big', 0);
  put(img, crown.scaled(2), 90 - crown.w, 8);
  // Three ranked rows: medal colours on a badge, an empty line for the name.
  const medal: RGB[] = [hex(GBA.gold[2]), hex(GBA.stone[2]), hex(GBA.wood[2])];
  for (let r = 0; r < 3; r++) {
    const y = 44 + r * 28;
    const d = frame('digits', 'large', r + 1);
    roundBox(img, 28, y, d.w + 6, d.h + 6, medal[r] ?? CREAM, INK);
    put(img, d, 31, y + 3);
    rect(img, 50, y + 19, 100, 2, hex(GBA.earth[2]));
  }
  // The cast cheers under the board.
  const fw = (anim: string, i: number, x: number, y: number): void => {
    const f = frame('ui/ui', anim, i);
    put(img, f, x - Math.floor(f.w / 2), y - Math.floor(f.h / 2));
  };
  fw('firework-gold', 5, 12, 14);
  fw('firework-red', 4, 170, 18);
  commander(img, 'celebrate', 1, 30, gy);
  knight(img, 'cheer', 1, 96, gy - 12);
  bomb(img, 'small', 'relieved', 2, 128, gy);
  return img;
}
