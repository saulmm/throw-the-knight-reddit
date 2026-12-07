import { FONTS, INTERNAL, LAYOUT_B } from '../config';
import { drawText } from '../font';
import { Img } from '../image';
import { colour, type RGB } from '../palette';
import { text } from '../pixelfont';
import { armAngles, cupPoint } from '../sprites/catapult';
import { BAR_TOP, borderBar } from './bar';
import { pageBackdrop } from './page';
import { frameOf, type ScreenParts } from './screen';

const SHADOW = colour('earth', 3);

/** A 1 px contact shadow under a sprite's feet: a short line in the parchment shadow tone. */
function contact(img: Img, x0: number, x1: number, y: number): void {
  for (let x = x0; x <= x1; x++) img.set(x, y, SHADOW);
  img.set(x0 + 1, y + 1, SHADOW);
  for (let x = x0 + 2; x <= x1 - 2; x++) img.set(x, y + 1, SHADOW);
}

/** The power meter as a border bar of the page: a blue channel that fills with gold leaf, with cusps and an ivy finial. */
function meter(img: Img): void {
  const { x, top, level } = LAYOUT_B.meter;
  const bottom = LAYOUT_B.barTop;
  const out = colour('robe', 0);
  const fillTop = Math.round(bottom - (bottom - top) * level);
  for (let y = top; y <= bottom; y++) {
    img.set(x, y, out);
    img.set(x + 5, y, out);
    for (let k = 1; k <= 4; k++) {
      let c: RGB;
      if (y >= fillTop)
        c = colour(
          'wood',
          k === 1 ? 5 : k === 4 ? 3 : (y * 5 + k) % 19 === 0 ? 2 : 4
        );
      else
        c =
          k === 2 && y % 11 < 3
            ? colour('stone', 4)
            : colour('blue', k === 1 ? 3 : k === 4 ? 1 : 2);
      img.set(x + k, y, c);
    }
  }
  for (let k = 0; k <= 5; k++) {
    img.set(x + k, top, out);
    img.set(x + k, fillTop, out);
  }
  // Gold cusps on both sides at two knots, like the page borders.
  const cusp = ['o....', 'Go...', 'GGo..', 'Gggoo', 'GGo..', 'Go...', 'o....'];
  for (const cy of [top + 40, top + 100]) {
    cusp.forEach((row, ry) => {
      for (let rx = 0; rx < row.length; rx++) {
        const ch = row[rx];
        const c =
          ch === 'o'
            ? out
            : ch === 'G'
              ? colour('wood', 5)
              : ch === 'g'
                ? colour('wood', 3)
                : undefined;
        if (c === undefined) continue;
        img.set(x + 6 + rx, cy - 3 + ry, c);
        img.set(x - 1 - rx, cy - 3 + ry, c);
      }
    });
  }
  // Ivy finial at the top.
  const leaf = ['.ll.ll.', 'lLLlLLl', 'lLLlLLl', '.llLll.', '..lll..'];
  for (let s = 1; s <= 4; s++) img.set(x + 2, top - s, colour('earth', 2));
  leaf.forEach((row, ry) => {
    for (let rx = 0; rx < row.length; rx++) {
      const ch = row[rx];
      if (ch === 'l') img.set(x - 1 + rx, top - 10 + ry, colour('green', 2));
      if (ch === 'L') img.set(x - 1 + rx, top - 10 + ry, colour('green', 4));
    }
  });
}

/** The day number as a framed decorated capital: gold frame, blue field with white penwork, gold numerals. */
export function capital(
  img: Img,
  day: string,
  at: { x: number; y: number; w: number; h: number } = LAYOUT_B.capital
): void {
  const { x, y, w, h } = at;
  const out = colour('robe', 0);
  for (let yy = y; yy < y + h; yy++) {
    for (let xx = x; xx < x + w; xx++) {
      const edge = xx === x || yy === y || xx === x + w - 1 || yy === y + h - 1;
      const frame =
        xx <= x + 2 || yy <= y + 2 || xx >= x + w - 3 || yy >= y + h - 3;
      const inner =
        xx === x + 3 || yy === y + 3 || xx === x + w - 4 || yy === y + h - 4;
      if (edge || inner) img.set(xx, yy, out);
      else if (frame)
        img.set(
          xx,
          yy,
          colour(
            'wood',
            xx + yy < x + y + 6 ? 5 : (xx * 3 + yy) % 7 === 0 ? 3 : 4
          )
        );
      else {
        // Blue field with a diaper of white dots and red pin points.
        const dot = (xx - x) % 4 === 2 && (yy - y) % 4 === 2;
        const pin = (xx - x) % 4 === 0 && (yy - y) % 4 === 0;
        img.set(
          xx,
          yy,
          dot ? colour('stone', 4) : pin ? colour('red', 3) : colour('blue', 2)
        );
      }
    }
  }
  // Numerals: a dark outline drawn first, offset in four directions, then the gold.
  const base = y + h - 7;
  const nx = x + 6;
  for (const [dx, dy] of [
    [-1, 0],
    [1, 0],
    [0, -1],
    [0, 1],
  ] as const) {
    drawText(
      img,
      FONTS.capital.path,
      day,
      nx + dx,
      base + dy,
      FONTS.capital.size,
      out
    );
  }
  drawText(
    img,
    FONTS.capital.path,
    day,
    nx,
    base,
    FONTS.capital.size,
    colour('wood', 5)
  );
}

/** Variant B: the aim moment on a manuscript page. */
export function screenB(p: ScreenParts): Img {
  const img = pageBackdrop();
  const gy = LAYOUT_B.barTop;
  const bar = borderBar();
  img.blit(bar, -14, gy - BAR_TOP);

  // Scribe's ruling under the bar: a red ruled line, ticks, numerals in ink.
  const ink = colour('robe', 1);
  for (let x = 6; x < INTERNAL.w - 6; x++)
    img.set(x, LAYOUT_B.rulingY, colour('red', 3));
  for (let x = 38; x < INTERNAL.w - 6; x += 10) {
    const major = (x - 38) % 50 === 0;
    for (let k = 1; k <= (major ? 3 : 1); k++)
      img.set(x, LAYOUT_B.rulingY + k, ink);
    if (major)
      text(img, String(((x - 38) / 50) * 25), x - 2, LAYOUT_B.rulingY + 5, ink);
  }

  const deg = armAngles()[3] ?? 40;
  const cx = 30;
  const catTop = gy - (84 - 2);
  contact(img, cx + 4, cx + 52, gy);
  img.blit(frameOf(p.catapult, 'frame', 0), cx, catTop);
  const [kx, ky] = cupPoint(deg);
  img.blit(
    frameOf(p.knight, 'idle', 0),
    Math.round(cx + kx - 14),
    Math.round(catTop + ky - 17)
  );
  img.blit(frameOf(p.catapult, 'arm', 3), cx, catTop);
  contact(img, 6, 24, gy);
  img.blit(frameOf(p.monk, 'idle', 0), -14, gy - 80);
  contact(img, 84, 96, gy);
  img.blit(frameOf(p.pot, 'idle', 0), 82, gy - 22);
  contact(img, 98, 110, gy);
  img.blit(frameOf(p.pot, 'lit', 1), 96, gy - 22);
  img.blit(frameOf(p.blastInk, 's1-seed7', 9), 102, gy - 67);

  meter(img);
  capital(img, '12');
  return img;
}
