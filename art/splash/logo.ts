/**
 * The game's pixel logo, "Throw the Knight": baked here once and used by the
 * feed splash (art/splash/build.ts) and the start screen (art/start/build.ts).
 * The design notes are at the top of glyphs.ts.
 *
 * Layout: THROW on the first line with a small "the" beside it, KNIGHT on the
 * second. The O of THROW is a lit bomb whose fuse rises above the line; the
 * T of THROW wears the knight's red plume.
 */
import { Img, hex } from '../image';
import type { RGB } from '../palette';
import { BOMB_KEY, BOMB_O, BOMB_O_RISE, LETTERS, PLUME, PLUME_KEY, SMALL } from './glyphs';

const GOLD_LIGHT = hex('#fff58c');
const GOLD = hex('#fac832');
const GOLD_SHADE = hex('#d97d21');
const RED = hex('#b2243c');
const RED_DEEP = hex('#731d48');
const INK = hex('#1b192e');
const CREAM = hex('#fffae6');
const CREAM_SHADE = hex('#f2d08d');

const LETTER_H = 9;
const GAP = 1;
const DEPTH = 2;
/** Rows above the first line: room for the fuse and the plume. */
const TOP = 3;
const LINE_GAP = 3;

function pixel(img: Img, x: number, y: number): RGB | null {
  if (x < 0 || y < 0 || x >= img.w || y >= img.h) return null;
  const i = (y * img.w + x) * 4;
  if ((img.data[i + 3] ?? 0) === 0) return null;
  return [img.data[i] ?? 0, img.data[i + 1] ?? 0, img.data[i + 2] ?? 0];
}

/** A hand-typed grid to an image. Unknown keys and '.' stay transparent. */
export function grid(rows: readonly string[], key: Readonly<Record<string, string>>, name: string): Img {
  const w = rows[0]?.length ?? 0;
  rows.forEach((r, i) => {
    if (r.length !== w) throw new Error(`${name}: row ${i} has ${r.length} columns, expected ${w}`);
  });
  const img = new Img(w, rows.length);
  rows.forEach((r, y) => {
    for (let x = 0; x < w; x++) {
      const k = key[r[x] ?? '.'];
      if (k !== undefined) img.set(x, y, hex(k));
    }
  });
  return img;
}

/** Adds a 1 px outline (4-neighbour) around the opaque pixels, growing the image by 1 px on each side. */
export function outlined(src: Img, c: RGB): Img {
  const out = new Img(src.w + 2, src.h + 2);
  for (let y = -1; y <= src.h; y++)
    for (let x = -1; x <= src.w; x++) {
      if (pixel(src, x, y) !== null) continue;
      if (pixel(src, x + 1, y) || pixel(src, x - 1, y) || pixel(src, x, y + 1) || pixel(src, x, y - 1)) out.set(x + 1, y + 1, c);
    }
  out.blit(src, 1, 1);
  return out;
}

const glyphW = (ch: string): number => (ch === 'O' ? 8 : (LETTERS[ch]?.[0]?.length ?? 0));
const wordW = (text: string): number => [...text].reduce((s, ch) => s + glyphW(ch) + GAP, -GAP);
const SMALL_W = 'THE'.length * 4 - 1;

export type Logo = { img: Img; sparkAt: [number, number] };

export function bakeLogo(): Logo {
  // Line 1: THROW + 2 px + the small "the". Line 2: KNIGHT.
  const w1 = wordW('THROW') + 2 + SMALL_W;
  const w2 = wordW('KNIGHT');
  const faceW = Math.max(w1, w2);
  const pad = 1;
  const W = faceW + 2 * pad;
  const H = TOP + 2 * LETTER_H + LINE_GAP + DEPTH + 2 * pad;
  const face = new Img(W, H);
  const shelf = new Img(W, H);
  let sparkAt: [number, number] = [0, 0];
  /** The extrusion is a shelf under the glyph's own bottom edge only, so counters stay clean. */
  const addShelf = (px: number, py: number, ry: number, h: number): void => {
    for (let d = 1; d <= DEPTH; d++) if (ry + d >= h) shelf.set(px, py + d, d === DEPTH ? RED_DEEP : RED);
  };
  const lines: [string, number][] = [
    ['THROW', pad + Math.floor((faceW - w1) / 2)],
    ['KNIGHT', pad + Math.floor((faceW - w2) / 2)],
  ];
  lines.forEach(([text, x0], li) => {
    let x = x0;
    const y = pad + TOP + li * (LETTER_H + LINE_GAP);
    [...text].forEach((ch, ci) => {
      if (li === 0 && ch === 'O') {
        // The bomb: its body box is the letter box, its fuse rises above the line.
        const b = grid(BOMB_O, BOMB_KEY, 'bomb-o');
        const bx = x - 1;
        const by = y - BOMB_O_RISE;
        for (let yy = 0; yy < b.h; yy++)
          for (let xx = 0; xx < b.w; xx++) {
            const c = pixel(b, xx, yy);
            if (c === null) continue;
            face.set(bx + xx, by + yy, c);
            addShelf(bx + xx, by + yy, yy - BOMB_O_RISE, LETTER_H);
          }
        sparkAt = [bx + 7, by];
        x += 8 + GAP;
        return;
      }
      const g = LETTERS[ch];
      if (g === undefined) throw new Error(`no glyph ${ch}`);
      g.forEach((row, ry) => {
        if (row.length !== g[0]?.length) throw new Error(`glyph ${ch}: row ${ry} has ${row.length} columns`);
        for (let rx = 0; rx < row.length; rx++) {
          if (row[rx] !== '#') continue;
          // Face: one light row, base, and a shade band on the lowest three rows.
          const c = ry === 0 ? GOLD_LIGHT : ry <= 5 ? GOLD : GOLD_SHADE;
          face.set(x + rx, y + ry, c);
          addShelf(x + rx, y + ry, ry, LETTER_H);
        }
      });
      // A white glint on the top-left pixel of each letter.
      face.set(x + (g[0]?.indexOf('#') ?? 0), y, [255, 255, 255]);
      if (li === 0 && ci === 0) {
        // The plume on the T of THROW.
        const p = grid(PLUME, PLUME_KEY, 'plume');
        face.blit(p, x - 1, y - p.h);
      }
      x += (g[0]?.length ?? 0) + GAP;
    });
    if (li === 0) {
      // The small "the": cream capitals, centred on the line, with their own thin shelf.
      let sx = x + 1;
      const sy = y + 2;
      for (const ch of 'THE') {
        const g = SMALL[ch] ?? [];
        g.forEach((row, ry) => {
          for (let rx = 0; rx < row.length; rx++) {
            if (row[rx] !== '#') continue;
            face.set(sx + rx, sy + ry, ry === g.length - 1 ? CREAM_SHADE : CREAM);
            if (ry === g.length - 1 || g[ry + 1]?.[rx] !== '#') shelf.set(sx + rx, sy + ry + 1, RED);
          }
        });
        sx += 4;
      }
    }
  });
  const out = new Img(W, H);
  out.blit(shelf, 0, 0);
  out.blit(face, 0, 0);
  return { img: outlined(out, INK), sparkAt: [sparkAt[0] + 1, sparkAt[1] + 1] };
}
