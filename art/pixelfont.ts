import type { Img } from './image';

/** A 3 x 5 pixel font for numerals and a few letters of the UI. */
const GLYPHS: Record<string, readonly string[]> = {
  '0': ['###', '#.#', '#.#', '#.#', '###'],
  '1': ['.#.', '##.', '.#.', '.#.', '###'],
  '2': ['##.', '..#', '.#.', '#..', '###'],
  '3': ['##.', '..#', '.#.', '..#', '##.'],
  '4': ['#.#', '#.#', '###', '..#', '..#'],
  '5': ['###', '#..', '##.', '..#', '##.'],
  '6': ['.##', '#..', '###', '#.#', '###'],
  '7': ['###', '..#', '.#.', '.#.', '.#.'],
  '8': ['###', '#.#', '.#.', '#.#', '###'],
  '9': ['###', '#.#', '###', '..#', '##.'],
  m: ['...', '...', '##.', '###', '#.#'],
};

export function text(
  img: Img,
  s: string,
  x: number,
  y: number,
  fg: readonly [number, number, number],
  shadow?: readonly [number, number, number]
): void {
  let cx = x;
  for (const ch of s) {
    const g = GLYPHS[ch];
    if (g !== undefined) {
      g.forEach((row, ry) => {
        for (let rx = 0; rx < row.length; rx++) {
          if (row[rx] !== '#') continue;
          if (shadow !== undefined) img.set(cx + rx + 1, y + ry + 1, shadow);
          img.set(cx + rx, y + ry, fg);
        }
      });
    }
    cx += 4;
  }
}
