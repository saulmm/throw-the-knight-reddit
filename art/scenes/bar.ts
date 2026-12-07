import { BAR } from '../config';
import { Img } from '../image';
import { colour, type RGB } from '../palette';

/** Rows of the bar, from its top outline (row 0) down to its bottom outline. */
const ROWS = 13;
/** Room above for cusps and below for ivy. */
const ABOVE = 7;
const BELOW = 12;

const OUT = colour('robe', 0);

function segmentAt(
  x: number,
  offset: number
): { blue: boolean; start: boolean } {
  let pos = (((x + offset) % BAR.w) + BAR.w) % BAR.w;
  for (const [i, len] of BAR.segments.entries()) {
    if (pos < len) return { blue: i % 2 === 0, start: pos === 0 };
    pos -= len;
  }
  return { blue: true, start: false };
}

/** Fill of one strip row: blue with white hairlines, or gold leaf with dark specks. */
function stripColour(blue: boolean, row: number, x: number): RGB {
  if (blue) {
    if (row === 1 && x % 13 >= 3 && x % 13 <= 6) return colour('stone', 4);
    if (row === 2 && x % 13 === 9) return colour('stone', 4);
    return colour('blue', row === 0 ? 3 : row === 3 ? 1 : 2);
  }
  // Gold leaf: a light top row, a mid body with dark specks where the leaf is worn.
  if ((row === 1 || row === 2) && (x * 7 + row * 3) % 17 === 0)
    return colour('wood', 2);
  return colour('wood', row === 0 ? 5 : row === 3 ? 3 : 4);
}

/** Hand-typed ivy trefoils hanging under the bar: green and orange-red. */
const LEAF = ['.ll.ll.', 'lLLlLLl', 'lLLlLLl', '.llLll.', '..lll..', '...s...'];
/** A gold cusp: a spike of gold leaf with an outline, pointing away from the bar. */
const CUSP = [
  '...o...',
  '...o...',
  '..oGo..',
  '..oGo..',
  '.oGGgo.',
  '.oGggo.',
  'oGGgggo',
];

/**
 * The border bar, tileable on BAR.w: two strips of alternating blue and gold
 * segments, offset like the scan, with a rose line between them, outlined;
 * gold cusps above and ivy trefoils below at regular knots.
 */
export function borderBar(): Img {
  const img = new Img(BAR.w, ABOVE + ROWS + BELOW);
  const top = ABOVE;
  for (let x = 0; x < BAR.w; x++) {
    img.set(x, top, OUT);
    const a = segmentAt(x, 0);
    for (let r = 0; r < 4; r++)
      img.set(x, top + 1 + r, a.start ? OUT : stripColour(a.blue, r, x));
    img.set(x, top + 5, OUT);
    img.set(x, top + 6, colour('earth', 4));
    img.set(x, top + 7, OUT);
    const b = segmentAt(x, Math.floor(BAR.segments[0] / 2) + 3);
    for (let r = 0; r < 4; r++)
      img.set(x, top + 8 + r, b.start ? OUT : stripColour(!b.blue, r, x + 5));
    img.set(x, top + 12, OUT);
  }
  for (let k = 0; k * BAR.ornamentEvery < BAR.w; k++) {
    const x0 = k * BAR.ornamentEvery + 8;
    if (k % 2 === 0) {
      // Cusps above and below at a knot.
      CUSP.forEach((row, ry) => {
        for (let rx = 0; rx < row.length; rx++) {
          const c = row[rx];
          const col =
            c === 'o'
              ? OUT
              : c === 'G'
                ? colour('wood', 5)
                : c === 'g'
                  ? colour('wood', 3)
                  : undefined;
          if (col === undefined) continue;
          img.set(x0 + rx, top - CUSP.length + ry + 1, col);
          img.set(x0 + rx, top + ROWS + CUSP.length - ry - 2, col);
        }
      });
    } else {
      const red = k % 4 === 3;
      for (let s = 0; s < 3; s++)
        img.set(x0 + 3, top + ROWS + s, colour('earth', 2));
      LEAF.forEach((row, ry) => {
        for (let rx = 0; rx < row.length; rx++) {
          const c = row[rx];
          if (c === 'l')
            img.set(
              x0 + rx,
              top + ROWS + 3 + ry,
              red ? colour('red', 3) : colour('green', 2)
            );
          if (c === 'L')
            img.set(
              x0 + rx,
              top + ROWS + 3 + ry,
              red ? colour('red', 5) : colour('green', 4)
            );
          if (c === 's')
            img.set(x0 + rx, top + ROWS + 3 + ry, colour('earth', 2));
        }
      });
    }
  }
  return img;
}

/** Pixels from the top of the bar image to the bar's top outline, where feet stand. */
export const BAR_TOP = ABOVE;
