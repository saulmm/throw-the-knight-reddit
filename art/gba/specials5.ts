/**
 * The zone elements of the Giant's Banquet and the Vine Temple (zones5b, 2026-11-25), on the method of specials.ts.
 * The bombs (bomb-pudding, bomb-coconut) are in specials.ts with the other themed bombs.
 *
 * Design (pixel-drawing skill, section 1):
 * - special-spoon (84 x 48, the sim's drawn box 5 m each side, 5 m tall): a giant silver spoon lying across a wine
 *   cork like a seesaw, its bowl down on the cloth, the handle up to the right. A big face on the bowl's back. Flip: the
 *   handle slams down (anticipation: the bowl dips, eyes wide), the bowl snaps up with streaks, then rocks back.
 *   Read test at 1x: "a giant spoon catapult".
 * - special-idol (48 x 76, 3 m each side, 9.5 m tall): a squat golden idol on a stepped stone plinth, a big round head
 *   with a carved crown, gem eyes, and puffed cheeks. Gust: it inhales (cheeks swell), then blows a long gust forward
 *   (white streaks to the right), then settles with a grin. Read test: "a golden idol blowing wind".
 * Points: `base` (the ground row), `cx` (the column the sim's x stands on); both are enlarged 4x (points.upscale).
 */
import type { Img } from '../image';
import { compose, Layer, type Patch, type Tone } from './draw';
import type { FrameSet } from './sheet';

const KEY: Readonly<Record<string, Tone>> = {
  K: ['ink', 0],
  W: ['ink', 2],
  M: ['ink', 1],
  L: ['steel', 0],
  G: ['gold', 0],
  r: ['red', 2],
  c: ['red', 3],
  t: ['teal', 2],
  T: ['teal', 3],
  s: ['sky', 3],
};

type Mood = 'calm' | 'blink' | 'wide' | 'joy';
const EYES: Record<Mood, readonly string[]> = {
  calm: ['.LLL.', 'LWWWL', 'LKKWL', 'LKKWL', '.LLL.'],
  blink: ['.....', '.....', '.....', 'LLLLL', '.....'],
  wide: ['.LLL.', 'LWWWL', 'LWKWL', 'LWWWL', '.LLL.'],
  joy: ['.....', '.LLL.', 'L...L', '.....', '.....'],
};
const MOUTHS: Record<Mood, readonly string[]> = {
  calm: ['L....L', '.LLLL.'],
  blink: ['L....L', '.LLLL.'],
  wide: ['.LL.', 'LMML', '.LL.'],
  joy: ['LLLLLL', 'LMMMML', '.LMcL.', '..LL..'],
};

// ------------------------------------------------------------------ spoon ----

const SP_W = 84;
const SP_H = 48;
const SP_BASE = 47;
/** The cork's top, where the spoon pivots. */
const PIVOT: [number, number] = [48, 33];
/** The bowl's centre at rest: the sim's x stands under it. */
const BOWL_AT = 25;

/** One spoon frame: the spoon turned `deg` from rest (positive lifts the bowl), a face, streaks. */
function spoonFrame(deg: number, mood: Mood, streak = 0): Img {
  const w = SP_W;
  const h = SP_H;
  // At rest the handle rises to the right at 17 degrees and the bowl lies on the cloth at the left.
  const a = ((-17 + deg) * Math.PI) / 180;
  const d: [number, number] = [Math.cos(a), Math.sin(a)];
  const at = (t: number, n = 0): [number, number] => [PIVOT[0] + d[0] * t - d[1] * n, PIVOT[1] + d[1] * t + d[0] * n];
  const cork = new Layer('cork', w, h, 'earth', 1, 1);
  cork.roundRect(PIVOT[0] - 5, PIVOT[1] + 1, 10, SP_BASE - PIVOT[1], 2);
  const handle = new Layer('handle', w, h, 'steel', 2, 1);
  handle.capsule(...at(-6), ...at(30), 2.2).capsule(...at(28), ...at(34), 3.2);
  const bowl = new Layer('bowl', w, h, 'steel', 3, 2);
  const [bx, by] = at(-25);
  bowl.ellipse(bx, by, 11, 7);
  bowl.capsule(...at(-14), ...at(-6), 3);
  const patches: Patch[] = [];
  // The face on the bowl's back, the shine on the handle, the cork's rings.
  const fx = Math.round(bx - 7);
  const fy = Math.round(by - 4);
  patches.push({ x: fx, y: fy, rows: EYES[mood], key: KEY }, { x: fx + 7, y: fy, rows: EYES[mood], key: KEY });
  const mouth = MOUTHS[mood];
  patches.push({ x: Math.round(fx + 6 - (mouth[0]?.length ?? 4) / 2), y: fy + 5, rows: mouth, key: KEY });
  patches.push({ x: fx - 2, y: fy + 4, rows: ['cc'], key: KEY }, { x: fx + 12, y: fy + 4, rows: ['cc'], key: KEY });
  const [hx, hy] = at(16, -1);
  patches.push({ x: Math.round(hx), y: Math.round(hy), rows: ['W'], key: KEY });
  patches.push({ x: PIVOT[0] - 4, y: PIVOT[1] + 5, rows: ['GGGGGGGG'], key: KEY }, { x: PIVOT[0] - 4, y: PIVOT[1] + 10, rows: ['GGGGGGGG'], key: KEY });
  const streaks = new Layer('streaks', w, h, 'ink', 0.5, 0, true);
  for (let j = 0; j < streak; j++)
    for (let k = 4; k < 18; k++) {
      const [sx, sy] = at(-22 - j * 4, 8 + k * 0.6);
      streaks.set(Math.round(sx), Math.round(sy + k));
    }
  return compose({ w, h, layers: [cork, handle, bowl, streaks], patches, shadow: { cx: 44, y: h - 1, rx: 30 } });
}

function spoonAnims(): FrameSet[] {
  return [
    // A gentle rock on the cork, a blink.
    { name: 'idle', frames: [spoonFrame(0, 'calm'), spoonFrame(1.5, 'calm'), spoonFrame(0, 'blink'), spoonFrame(-1, 'calm')], holds: [16, 12, 6, 12] },
    // The flip: the bowl dips under him (eyes wide), the handle slams down and the bowl snaps up, then rocks back.
    { name: 'flip', frames: [spoonFrame(-4, 'wide'), spoonFrame(30, 'joy', 2), spoonFrame(22, 'joy', 1), spoonFrame(8, 'joy'), spoonFrame(-3, 'calm')], holds: [5, 5, 6, 8, 10] },
  ];
}

// ------------------------------------------------------------------- idol ----

const ID_W = 48;
const ID_H = 76;
const ID_BASE = 75;

/** One idol frame: cheeks puffed `puff` (0 to 2), a gust of `gust` streak rows, a mood. */
function idolFrame(mood: Mood, puff = 0, gust = 0, bob = 0): Img {
  const w = ID_W;
  const h = ID_H;
  const plinth = new Layer('plinth', w, h, 'tstone', 1, 1);
  plinth.roundRect(4, 60, 40, 16, 1).roundRect(8, 52, 32, 9, 1);
  const moss = new Layer('moss', w, h, 'lime', 1.5, 0);
  moss.ellipse(10, 53, 4, 1.6).ellipse(36, 61, 5, 1.6);
  const body = new Layer('body', w, h, 'gold', 2, 2);
  body.ellipse(24, 44 + bob, 12, 9);
  body.roundRect(14, 47 + bob, 20, 6, 2);
  const arms = new Layer('arms', w, h, 'gold', 2.5, 1);
  arms.ellipse(12, 45 + bob, 3.5, 5).ellipse(36, 45 + bob, 3.5, 5);
  const head = new Layer('head', w, h, 'gold', 3, 2);
  head.ellipse(24, 24 + bob, 15 + puff * 0.8, 14);
  const crown = new Layer('crown', w, h, 'gold', 3.5, 1);
  crown.poly([
    [12, 13 + bob],
    [14, 3 + bob],
    [19, 9 + bob],
    [24, 1 + bob],
    [29, 9 + bob],
    [34, 3 + bob],
    [36, 13 + bob],
  ]);
  const cheeks = new Layer('cheeks', w, h, 'gold', 3.4, 1);
  if (puff > 0) cheeks.ellipse(13 - puff * 0.5, 29 + bob, 3 + puff, 3 + puff * 0.6).ellipse(35 + puff * 0.5, 29 + bob, 3 + puff, 3 + puff * 0.6);
  const patches: Patch[] = [];
  // Gem eyes in carved sockets, a gem on the crown, the mouth.
  const ey = 19 + bob;
  if (mood === 'blink') patches.push({ x: 15, y: ey + 3, rows: ['GGGGG'], key: KEY }, { x: 28, y: ey + 3, rows: ['GGGGG'], key: KEY });
  else if (mood === 'joy') patches.push({ x: 15, y: ey + 1, rows: ['.GGG.', 'G...G'], key: KEY }, { x: 28, y: ey + 1, rows: ['.GGG.', 'G...G'], key: KEY });
  else {
    const eye = mood === 'wide' ? ['.GGG.', 'GTTtG', 'GTWtG', 'GtttG', '.GGG.'] : ['.GGG.', 'GTWtG', 'GTttG', '.GGG.'];
    patches.push({ x: 15, y: ey, rows: eye, key: KEY }, { x: 28, y: ey, rows: eye, key: KEY });
  }
  patches.push({ x: 22, y: 5 + bob, rows: ['.r.', 'rcr', '.r.'], key: KEY });
  const mouth =
    puff >= 2 ? ['.GG.', 'GMMG', 'GMMG', '.GG.'] : puff === 1 ? ['.GG.', 'GMMG', '.GG.'] : mood === 'joy' ? ['GGGGGG', 'GMMMMG', '.GMMG.'] : ['G....G', '.GGGG.'];
  patches.push({ x: Math.round(24 - (mouth[0]?.length ?? 4) / 2) + (puff >= 2 ? 3 : 0), y: 30 + bob, rows: mouth, key: KEY });
  // The gust: long white and pale blue streaks blown forward (to the right) from the mouth.
  const gustL = new Layer('gust', w, h, 'ink', 4, 0, true);
  const rows: readonly [number, number, number][] = [
    [31, 28, 47],
    [28, 30, 44],
    [34, 31, 46],
    [25, 34, 40],
    [37, 33, 42],
  ];
  for (let k = 0; k < Math.min(gust, rows.length); k++) {
    const [y, x0, x1] = rows[k] ?? [0, 0, 0];
    for (let x = x0; x < x1; x++) if ((x + k) % 7 !== 0) gustL.set(x, y + bob);
  }
  return compose({ w, h, layers: [plinth, moss, body, arms, head, crown, cheeks, gustL], patches, shadow: { cx: 24, y: h - 1, rx: 21 } });
}

function idolAnims(): FrameSet[] {
  return [
    // A slow golden shimmer: the head bobs a pixel, a blink.
    { name: 'idle', frames: [idolFrame('calm'), idolFrame('calm', 0, 0, 1), idolFrame('blink', 0, 0, 1), idolFrame('calm')], holds: [18, 12, 6, 12] },
    // The gust: an inhale (cheeks swell, eyes wide), the blow with streaks, a grin.
    { name: 'gust', frames: [idolFrame('wide', 1, 0, -1), idolFrame('wide', 2, 0, -1), idolFrame('calm', 2, 5), idolFrame('calm', 2, 3), idolFrame('joy', 0, 1)], holds: [5, 5, 8, 6, 12] },
  ];
}

export type Special5Sheet = { name: string; sets: FrameSet[]; points: Record<string, unknown> };

export function specialSheets5(): Special5Sheet[] {
  return [
    { name: 'special-spoon', sets: spoonAnims(), points: { base: SP_BASE, cx: BOWL_AT, upscale: 4 } },
    { name: 'special-idol', sets: idolAnims(), points: { base: ID_BASE, cx: 24, upscale: 4 } },
  ];
}
