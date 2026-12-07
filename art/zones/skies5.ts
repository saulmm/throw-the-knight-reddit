/**
 * The skies of the Giant's Banquet and the Vine Temple (zones5b, 2026-11-25), on the method of skies.ts.
 *
 * Banquet: indoors at night. The "sky" is the upper hall: warm candle-lit sandstone at the horizon line, darkening up
 * into the walnut timber ceiling. Floating candles drift slowly (the giant's hall is a little magic), with warm steam
 * puffs from the food and dust motes in the candle light. No sun.
 * Temple: under the canopy. A chartreuse glow at the horizon (light through the trees far off), deep emerald overhead.
 * Fireflies, a drifting leaf, a magenta butterfly, a pair of parrots, and lime-lit mist. No sun.
 */
import { Canvas, Mask, paint } from './canvas';
import { cloud, type CloudTones } from './common';
import { CREAM, WHITE, ramp } from './pal';
import { capTop, skyPicture, spores, streaks, type SkySet } from './skies';

const HA = ramp('hall');
const WA = ramp('walnut');
const GO = ramp('gold');
const F = ramp('fire');
const R = ramp('red');
const B = ramp('blue');
const PU = ramp('purple');
const JG = ramp('jungle');
const LI = ramp('lime');

/* ---------------------------------------------------------------- banquet */

/**
 * A floating candle: a cream stick with drips, a wick, and a teardrop flame with a warm halo of dots.
 * Box 12 x 30; rows 0-11 flame and halo, 10-29 candle. Read test: "a floating candle".
 */
function floatCandle(h = 18): Canvas {
  const cv = new Canvas(12, h + 12);
  const top = 11;
  const body = new Mask(cv.w, cv.h).rect(3, top, 6, h);
  paint(cv, body, { base: CREAM, light: WHITE, shadow: HA[3], outline: HA[1] }, { light: 1, shadow: 1, right: true });
  cv.patch(3, top, ['.WW...', 'W..W..', 'W.....'], { W: WHITE });
  cv.patch(7, top + 1, ['W', 'W', 'W'], { W: CREAM });
  cv.set(6, top - 1, WA[0]);
  cv.patch(4, 2, ['..o..', '.oyo.', '.oyo.', 'oyWyo', 'oyWyo', '.oyo.', '..o..'], { o: F[1], y: F[2], W: F[3] });
  for (const [x, y] of [
    [1, 4],
    [10, 3],
    [0, 8],
    [11, 8],
  ] as const)
    cv.set(x, y, GO[3]);
  return cv;
}

/** Three floating candles at different heights, a little apart. */
function candleTrio(): Canvas {
  const cv = new Canvas(40, 44);
  cv.blit(floatCandle(16), 0, 8);
  cv.blit(floatCandle(22), 14, 0);
  cv.blit(floatCandle(12), 28, 14);
  return cv;
}

/** Warm motes in the candle light: gold and cream pixels, one four-point twinkle. */
function warmMotes(): Canvas {
  const cv = new Canvas(30, 24);
  for (const [x, y, col] of [
    [2, 4, GO[3]],
    [13, 2, CREAM],
    [24, 8, GO[2]],
    [7, 15, CREAM],
    [19, 19, GO[3]],
  ] as const) {
    cv.set(x, y, col);
    cv.set(x + 1, y, col);
  }
  cv.patch(14, 10, ['.w.', 'wWw', '.w.'], { w: GO[3], W: WHITE });
  return cv;
}

export function banquetSky(): SkySet {
  const sky = capTop(
    skyPicture({
      h: 768,
      seed: 5401,
      bands: [
        // Candle-lit sandstone at the line where the far wall meets the view, then the hall's dark upper reaches.
        { col: HA[3], from: 0 },
        { col: HA[2], from: 40 },
        { col: HA[1], from: 140 },
        { col: WA[3], from: 260 },
        { col: WA[2], from: 380 },
        { col: WA[1], from: 520 },
        { col: WA[0], from: 660 },
      ],
      amp: 5,
    })
  );
  // Long drifts of warm smoke from the candles below: darker bodies with a candle-lit underside.
  streaks(sky, 5411, [
    [70, 160, 2, HA[2], HA[3]],
    [120, 130, 2, HA[1], HA[2]],
    [200, 190, 3, HA[1], HA[2]],
    [300, 150, 2, WA[2], WA[3]],
    [430, 170, 3, WA[1], WA[2]],
    [580, 140, 2, WA[0], WA[1]],
  ]);
  spores(sky, 5412, 40, 700, 60, [GO[3], CREAM, GO[2], F[2]]);
  const steam: CloudTones = { base: HA[3], light: CREAM, shadow: HA[2], under: HA[1] };
  return {
    sky,
    high: WA[0],
    clouds: [
      { name: 'cloud-steam', cv: cloud([[12, 14, 9], [28, 10, 11], [44, 14, 8]], 56, 23, steam, 3), count: 2, parallax: 0.06, speed: 1.5 },
      { name: 'cloud-candles', cv: candleTrio(), count: 2, parallax: 0.12, speed: 0.5 },
      { name: 'cloud-candle', cv: floatCandle(), count: 3, parallax: 0.18, speed: 0.4 },
      { name: 'cloud-motes', cv: warmMotes(), count: 6, parallax: 0.22, speed: 1 },
    ],
  };
}

/* ---------------------------------------------------------------- temple */

/** Fireflies under the canopy: lime and gold lights, two px each with a white heart. */
function jungleFlies(): Canvas {
  const cv = new Canvas(30, 24);
  for (const [x, y, col] of [
    [3, 5, LI[3]],
    [14, 2, GO[3]],
    [24, 9, LI[3]],
    [8, 16, GO[3]],
    [19, 19, LI[2]],
  ] as const) {
    cv.set(x, y, col);
    cv.set(x + 1, y, col);
    cv.set(x, y + 1, col);
    cv.set(x + 1, y + 1, WHITE);
  }
  return cv;
}

/** A drifting leaf: a lime blade with a midrib, lit on its upper edge. Box 12 x 7. */
function leaf(): Canvas {
  const cv = new Canvas(12, 7);
  cv.patch(0, 0, ['......kkk...', '...kkkLLLk..', '.kkLLLlllLk.', 'kllllmmmmmlk', '.kmmmmmmmkk.', '..kkkkkk....', '............'], { k: JG[1], L: LI[3], l: LI[2], m: LI[1] });
  return cv;
}

/** A magenta butterfly, wings up. Box 9 x 7. */
function butterfly(): Canvas {
  const cv = new Canvas(9, 7);
  cv.patch(0, 0, ['.kk...kk.', 'kPPk.kPPk', 'kPpkkkpPk', '.kppkppk.', '..kpkpk..', '..kk.kk..', '.........'], { k: PU[0], P: PU[3], p: PU[2] });
  return cv;
}

/** Two small parrots, red and blue, wings out. Box 26 x 10. */
function parrots(): Canvas {
  const cv = new Canvas(26, 10);
  cv.patch(0, 2, ['r.....r', '.rr.rr.', '..rYr..', '...r...'], { r: R[2], Y: GO[3] });
  cv.patch(15, 0, ['b.....b', '.bb.bb.', '..bYb..', '...b...'], { b: B[2], Y: GO[3] });
  return cv;
}

export function templeSky(): SkySet {
  const sky = capTop(
    skyPicture({
      h: 768,
      seed: 5501,
      bands: [
        // A chartreuse glow at the horizon (light through the trees far off), then the canopy's emerald dusk.
        { col: LI[3], from: 0 },
        { col: LI[2], from: 30 },
        { col: LI[1], from: 90 },
        { col: JG[3], from: 180 },
        { col: JG[2], from: 300 },
        { col: JG[1], from: 450 },
        { col: JG[0], from: 620 },
      ],
      amp: 7,
    })
  );
  // Mist veils lit lime from below, and spores of light.
  streaks(sky, 5511, [
    [60, 90, 2, LI[2], LI[3]],
    [150, 110, 2, JG[3], LI[1]],
    [330, 100, 2, JG[2], JG[3]],
    [520, 90, 2, JG[1], JG[2]],
  ]);
  spores(sky, 5512, 40, 720, 70, [LI[3], GO[3], LI[2], CREAM]);
  const mist: CloudTones = { base: LI[2], light: LI[3], shadow: LI[1], under: JG[3] };
  return {
    sky,
    high: JG[0],
    clouds: [
      { name: 'cloud-mist', cv: cloud([[14, 16, 10], [32, 11, 13], [52, 15, 10], [70, 18, 8]], 80, 27, mist, 3), count: 2, parallax: 0.06, speed: 1.5 },
      { name: 'cloud-flies', cv: jungleFlies(), count: 5, parallax: 0.14, speed: 1 },
      { name: 'cloud-leaf', cv: leaf(), count: 3, parallax: 0.2, speed: 2 },
      { name: 'cloud-butterfly', cv: butterfly(), count: 2, parallax: 0.24, speed: 3 },
      { name: 'birds', cv: parrots(), count: 1, parallax: 0.3, speed: 9 },
    ],
  };
}
