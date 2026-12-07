/**
 * The start screen art: the logo, the icons of the start screen, the
 * leaderboard medals, and the 9-slice frames of its buttons, badges, and
 * panels. Palette from art/gba/style.ts. Run: npx tsx art/start/build.ts
 *
 * Outputs in assets/sprites/gba/start/:
 * - start.png + start.json: logo, spark, trophy, scroll, medals, play, close.
 * - btn-throw.png, btn-throw-down.png: the big start button (6 px corners, 4 px lip; the down state has no lip).
 * - btn-small.png: the secondary buttons (cream face, 4 px corners, 3 px lip).
 * - badge.png: the stat badges (cream, 3 px corners, 2 px lip).
 * - cap.png: the framed capital of the day number (gold band).
 * - panel.png: the leaderboard and how-to sheets (blue band, 8 px corners).
 * Review views go to docs/shots/start/art-*.png.
 *
 * Design notes (the pixel-drawing skill, part 1):
 * - logo: shared with the feed splash (art/splash/logo.ts). Read test: "Throw the Knight".
 * - trophy: a fat gold cup with two ring handles on a wood foot, 13 x 12.
 *   Read test: "a trophy". Exaggerated feature: the wide bowl.
 * - scroll: a cream parchment with rolled ends, ink lines, and a red seal,
 *   12 x 13. Read test: "instructions on a scroll".
 * - medal-<1|2|3>: a disc on a V ribbon, gold, silver, bronze, with its rank
 *   stamped in, 11 x 15. Read test: "first, second, third".
 * - play: a gold triangle for "watch this throw", 6 x 7.
 * - close: a cream X, 9 x 9, drawn on a red button.
 */
import { mkdirSync } from 'node:fs';
import { Img, hex } from '../image';
import { GBA, type Ramp } from '../gba/style';
import { writeGbaSheet } from '../gba/sheet';
import { bakeLogo, grid } from '../splash/logo';
import { SPARKS, SPARK_KEY } from '../splash/glyphs';

const DIR = 'assets/sprites/gba/start';
const REVIEW = 'docs/shots/start';
mkdirSync(DIR, { recursive: true });
mkdirSync(REVIEW, { recursive: true });

const tone = (r: Ramp, i: number): [number, number, number] => {
  const c = hex(GBA[r][i] ?? GBA[r][2]);
  return [c[0], c[1], c[2]];
};

// ---------------------------------------------------------------- icons
const INK = GBA.ink[0];

const TROPHY = grid(
  [
    '..KKKKKKKKK..',
    'KKKwyyyyysKKK',
    'K.KwWyyyysK.K',
    'K.KwyyyyysK.K',
    'KK.KwyyysK.KK',
    '..KKwyyysKK..',
    '...KKwysKK...',
    '.....KyK.....',
    '.....KsK.....',
    '...KKKKKKK...',
    '...KBbbbbK...',
    '..KKKKKKKKK..',
  ],
  { K: INK, w: GBA.gold[3], y: GBA.gold[2], s: GBA.gold[1], W: GBA.ink[2], b: GBA.wood[2], B: GBA.wood[3] },
  'trophy'
);

const SCROLL = grid(
  [
    '.KKKKKKKKKK.',
    'KlWllllllllK',
    'KssssssssssK',
    '.KppppppppK.',
    '.KpLLLLLLqK.',
    '.KppppppppK.',
    '.KpLLLLppqK.',
    '.KppppppppK.',
    '.KpLLLLRRqK.',
    '.KppppppRqK.',
    'KlllllllllsK',
    'KssssssssssK',
    '.KKKKKKKKKK.',
  ],
  { K: INK, l: GBA.earth[3], W: GBA.ink[2], s: GBA.earth[2], p: GBA.ink[3], q: GBA.earth[3], L: GBA.stone[1], R: GBA.red[2] },
  'scroll'
);

const MEDAL_RAMP: Record<number, Ramp> = { 1: 'gold', 2: 'steel', 3: 'wood' };
const MEDAL_DIGITS: Record<number, readonly string[]> = {
  1: ['.#.', '##.', '.#.', '.#.', '###'],
  2: ['##.', '..#', '.#.', '#..', '###'],
  3: ['##.', '..#', '.#.', '..#', '##.'],
};

function medal(rank: number): Img {
  const ramp = MEDAL_RAMP[rank] ?? 'gold';
  const rows = [
    'KKK.....KKK',
    'KrrK...KbbK',
    '.KrrK.KbbK.',
    '..KrrKbbK..',
    '...KKKKK...',
    '..KlllmmK..',
    '.KlWmmmmsK.',
    'KlmmmmmmmsK',
    'KlmmmmmmmsK',
    'KmmmmmmmmsK',
    'KmmmmmmmmsK',
    'KmmmmmmmmsK',
    '.KmmmmmmsK.',
    '..KsssssK..',
    '...KKKKK...',
  ].map((r) => r.split(''));
  const d = MEDAL_DIGITS[rank] ?? [];
  d.forEach((row, y) => {
    for (let x = 0; x < row.length; x++) {
      const line = rows[7 + y];
      if (row[x] === '#' && line !== undefined) line[4 + x] = 'N';
    }
  });
  return grid(
    rows.map((r) => r.join('')),
    { K: INK, r: GBA.red[2], b: GBA.blue[2], l: GBA[ramp][3], m: GBA[ramp][2], s: GBA[ramp][1], N: GBA[ramp][0], W: GBA.ink[2] },
    `medal-${rank}`
  );
}

const PLAY = grid(['KK....', 'KyKK..', 'KyyyKK', 'KyyyyK', 'KyyyKK', 'KyKK..', 'KK....'], { K: INK, y: GBA.gold[2] }, 'play');
const CLOSE = grid(
  ['KK.....KK', 'KWK...KWK', '.KWK.KWK.', '..KWKWK..', '...KWK...', '..KWKWK..', '.KWK.KWK.', 'KWK...KWK', 'KK.....KK'],
  { K: GBA.red[0], W: GBA.ink[3] },
  'close'
);

/** A castle tower with a red roof (the start castle's), for "back to the start screen", 13 x 12. Read test: "home". */
const HOME = grid(
  [
    '......KRRK...',
    '......KRK....',
    '.....KKK.....',
    '....KrRRK....',
    '...KrRRRRK...',
    '..KrRRRRRdK..',
    '.KKKKKKKKKKK.',
    '..KlllllllK..',
    '..KllKKKlsK..',
    '..KlKbbbKsK..',
    '..KlKbBbKsK..',
    '..KKKKKKKKK..',
  ],
  { K: INK, l: GBA.stone[3], s: GBA.stone[1], b: GBA.wood[2], B: GBA.gold[2], R: GBA.red[2], r: GBA.red[3], d: GBA.red[1] },
  'home'
);

/**
 * The round frame of a leaderboard avatar, 16 x 16: an ink ring with a lit
 * inner ring (light top left, shade bottom right); the inside stays clear for
 * the snoovatar or the helmet drawn under it.
 */
function ring(): Img {
  const img = new Img(16, 16);
  const c = 7.5;
  for (let y = 0; y < 16; y++)
    for (let x = 0; x < 16; x++) {
      const d = Math.hypot(x - c, y - c);
      if (d > 8) continue;
      if (d > 6.9) img.set(x, y, tone('ink', 0));
      else if (d > 5.9) img.set(x, y, tone('gold', x + y < 15 ? 3 : 1));
    }
  return img;
}
const RING = ring();

// ---------------------------------------------------------------- 9-slices
/** A rounded frame: ink outline, a lit band (light top-left, shade bottom-right), a face, and a hard ink lip under it. */
function slice(size: number, r: number, ramp: Ramp, bandW: number, lip: number, face: [number, number, number]): Img {
  const W = size;
  const H = size + lip;
  const img = new Img(W, H);
  const inside = (x: number, y: number, x0: number, y0: number, w: number, h: number, rr: number): boolean => {
    const px = x + 0.5;
    const py = y + 0.5;
    if (px < x0 || py < y0 || px > x0 + w || py > y0 + h) return false;
    const cx = Math.min(Math.max(px, x0 + rr), x0 + w - rr);
    const cy = Math.min(Math.max(py, y0 + rr), y0 + h - rr);
    return (px - cx) ** 2 + (py - cy) ** 2 <= rr * rr;
  };
  const ink = tone('ink', 0);
  const h0 = H - lip;
  for (let y = 0; y < H; y++)
    for (let x = 0; x < W; x++) {
      if (lip > 0 && inside(x, y, 0, lip, W, h0, r) && !inside(x, y, 0, 0, W, h0, r)) img.set(x, y, ink);
      if (!inside(x, y, 0, 0, W, h0, r)) continue;
      if (!inside(x, y, 1, 1, W - 2, h0 - 2, r - 1)) img.set(x, y, ink);
      else if (bandW > 0 && !inside(x, y, 1 + bandW, 1 + bandW, W - 2 - 2 * bandW, h0 - 2 - 2 * bandW, Math.max(1, r - 1 - bandW))) {
        const top = y < 1 + bandW || (x < 1 + bandW && y < h0 - 1 - bandW);
        img.set(x, y, tone(ramp, top ? 3 : 1));
      } else img.set(x, y, face);
    }
  return img;
}

/** The big button: red face, a 2 px light rim on top, a shade band at the bottom, a 4 px lip. */
function throwButton(lip: number): Img {
  const img = slice(20, 6, 'red', 2, lip, tone('red', 2));
  return img;
}

throwButton(4).save(`${DIR}/btn-throw.png`);
throwButton(0).save(`${DIR}/btn-throw-down.png`);
slice(14, 4, 'stone', 1, 3, tone('ink', 3)).save(`${DIR}/btn-small.png`);
slice(14, 4, 'stone', 1, 0, tone('ink', 3)).save(`${DIR}/btn-small-down.png`);
slice(10, 3, 'stone', 1, 2, tone('ink', 3)).save(`${DIR}/badge.png`);
slice(14, 4, 'gold', 2, 2, tone('ink', 3)).save(`${DIR}/cap.png`);
{
  // The sheet panel: a 3 px blue band with gold rivets in the corners, cream inside.
  const p = slice(24, 7, 'blue', 3, 3, tone('ink', 3));
  for (const [x, y] of [
    [4, 4],
    [19, 4],
    [4, 19],
    [19, 19],
  ] as const)
    p.set(x, y, tone('gold', 3));
  p.save(`${DIR}/panel.png`);
}

// ---------------------------------------------------------------- the sheet
const logo = bakeLogo();
writeGbaSheet(
  'start',
  [
    { name: 'logo', frames: [logo.img], holds: [1] },
    { name: 'spark', frames: SPARKS.map((s, i) => grid(s, SPARK_KEY, `spark-${i}`)), holds: [4, 3, 5] },
    { name: 'trophy', frames: [TROPHY], holds: [1] },
    { name: 'scroll', frames: [SCROLL], holds: [1] },
    { name: 'medal', frames: [medal(1), medal(2), medal(3)], holds: [1, 1, 1] },
    { name: 'play', frames: [PLAY], holds: [1] },
    { name: 'close', frames: [CLOSE], holds: [1] },
    { name: 'home', frames: [HOME], holds: [1] },
    { name: 'ring', frames: [RING], holds: [1] },
  ],
  { logoSpark: logo.sparkAt },
  DIR
);

// ---------------------------------------------------------------- review
{
  const items = [TROPHY, SCROLL, medal(1), medal(2), medal(3), PLAY, CLOSE, HOME, RING];
  const pad = 3;
  const w = items.reduce((s, i) => s + i.w + pad, pad);
  const h = Math.max(...items.map((i) => i.h)) + 2 * pad;
  const sheet = new Img(w, h * 2);
  sheet.fill(tone('ink', 3));
  for (let y = h; y < 2 * h; y++) for (let x = 0; x < w; x++) sheet.set(x, y, tone('sky', 2));
  let x = pad;
  for (const i of items) {
    sheet.blit(i, x, pad);
    sheet.blit(i, x, h + pad);
    x += i.w + pad;
  }
  sheet.scaled(8).save(`${REVIEW}/art-icons.png`);
  const frames = ['btn-throw', 'btn-throw-down', 'btn-small', 'badge', 'cap', 'panel'].map((n) => Img.load(`${DIR}/${n}.png`));
  const fw = frames.reduce((s, i) => s + i.w + pad, pad);
  const fs = new Img(fw, Math.max(...frames.map((f) => f.h)) + 2 * pad);
  fs.fill(tone('sky', 2));
  x = pad;
  for (const f of frames) {
    fs.blit(f, x, pad);
    x += f.w + pad;
  }
  fs.scaled(8).save(`${REVIEW}/art-frames.png`);
}
console.log('start art baked');
