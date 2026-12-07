/**
 * The Frost Ridge (band B, a cold clear late afternoon). Snowy peaks over
 * slopes of snow-capped pines.
 * Landmark: a log lodge with a snowy roof and a warm window (mid plane, no face).
 * Far (scenery.ts ridgeFar): tall pale peaks with deep snow caps.
 * Mid (scenery.ts ridgeMid): rounded snow slopes with groves of pines.
 * Ground: a snow crust over frozen grey rock; slick patches are blue ice.
 * Critter (the feed card): a snowman with a carrot nose and a red scarf.
 */
import { Canvas, Mask, paint, rng, wave } from './canvas';
import { ground, mountains, pine, type Decor } from './common';
import { outlineFrames, shadowUnder, signpost } from './kit';
import { c, ramp, WHITE, CREAM } from './pal';
import type { ZoneArt } from './types';
import { ridgeSky, skyFields } from './skies';

const G = ramp('grass');
const S = ramp('sky');
const ST = ramp('stone');
const W = ramp('wood');
const B = ramp('blue');
const E = ramp('earth');
const GO = ramp('gold');
const F = ramp('fire');
const R = ramp('red');

/* ------------------------------------------------------- feed card layers */

function farLayer(): Canvas {
  const w = 1024;
  const h = 320;
  const hz = 256;
  const cv = new Canvas(w, h, true);
  mountains(
    cv,
    hz - 10,
    [
      [80, 150, 100],
      [260, 190, 120],
      [450, 130, 90],
      [640, 200, 130],
      [860, 160, 110],
    ],
    { lit: S[2], dark: S[1], snow: WHITE, snowDark: ST[3] },
    0.42
  );
  const front = new Mask(w, h, true).profile((x) => hz - 20 + wave(x, w, [[3, 8, 0.2], [8, 3, 0.6]]));
  front.belowInside = true;
  paint(cv, front, { base: ST[3], light: WHITE }, { light: 2, shadow: 0 });
  return cv;
}

function midLayer(): Canvas {
  const w = 1024;
  const h = 256;
  const gy = 200;
  const cv = new Canvas(w, h, true);
  const top = (x: number): number => gy - 40 + wave(x, w, [[2, 14, 0.5], [5, 6, 0.2], [12, 2, 0.7]]);
  const slope = new Mask(w, h, true).profile(top);
  slope.belowInside = true;
  paint(cv, slope, { base: ST[3], light: WHITE, shadow: S[2] }, { light: 2, shadow: 3, right: true });
  const r = rng(1311);
  for (let x = 20; x < w; x += 18 + Math.floor(r() * 40)) {
    if (r() < 0.25) continue;
    pine(cv, x, Math.round(top(x)) + 6, 22 + Math.floor(r() * 18), { base: G[1], light: G[2], shadow: G[0] }, WHITE);
  }
  cv.rect(0, gy, w, h - gy, ST[2]);
  return cv;
}

/* ---------------------------------------------------------------- ground */

function saplingDecor(): Decor {
  return {
    rows: ['..w..', '.wgw.', '.ggg.', 'wgggw', 'ggdgg', '..t..'],
    legend: { w: WHITE, g: G[1], d: G[0], t: W[1] },
    weight: 2,
  };
}

function snowRock(): Decor {
  return {
    rows: ['.www.', 'wwwss', 'sss22'],
    legend: { w: WHITE, s: ST[2], '2': ST[1] },
    weight: 2,
  };
}

function iceCrystal(): Decor {
  return {
    rows: ['.i.', 'iIi', '.i.', '.i.'],
    legend: { i: S[2], I: WHITE },
    weight: 1,
  };
}

function frostTuft(): Decor {
  return {
    rows: ['w...w', '.s.s.', 'sw.ws', '.sss.'],
    legend: { w: WHITE, s: ST[2] },
    weight: 2,
  };
}

function ridgeGround(): Canvas {
  return ground({
    w: 2560,
    h: 160,
    top: 14,
    seed: 117,
    // A thick snow crust over frozen grey rock and deep blue-grey bedrock.
    surface: { outline: ST[1], light: WHITE, base: ST[3], shadow: S[2] },
    depth: 11,
    blades: false,
    soil: [
      { y: 0, col: E[1], speck: E[2] },
      { y: 54, col: W[0], speck: E[1], amp: 4 },
      { y: 106, col: B[0], speck: W[0], amp: 5 },
    ],
    rocks: { y: 48, tones: { base: ST[2], light: ST[3], shadow: ST[1], outline: ST[0] }, every: 15 },
    pebble: { base: S[2], light: WHITE, shadow: S[1], outline: B[1] },
    pebbles: 10,
    top_decor: [saplingDecor(), snowRock(), iceCrystal(), frostTuft(), frostTuft()],
    decorCount: 40,
    buried: [],
    surfaceDetail: (cv) => {
      // Soft blue drifts: short shade dashes on the snow, never noise.
      const r = rng(1171);
      for (let x = 0; x < cv.w; x += 11 + Math.floor(r() * 12)) cv.patch(x, 14 + 4 + Math.floor(r() * 4), ['.ss.', 's..s'], { s: S[3] });
    },
  });
}

/* ---------------------------------------------------------------- props */

/**
 * The lodge (a mid-plane landmark: no face, no motion).
 * - A log cabin under a thick, rounded snow roof with a chimney; the snow roof is the feature.
 * - Box 58 x 50; rows 0-10 chimney, 8-24 roof, 22-46 log walls, 46-50 snow.
 * - Colours: wood ramp logs, white and sky snow, gold window light.
 * - Read test: "a snowy cabin".
 */
function lodge(): Canvas[] {
  const cv = new Canvas(58, 50);
  const base = 47;
  const walls = new Mask(cv.w, cv.h).rect(8, 24, 42, base - 24);
  paint(cv, walls, { base: W[2], light: W[3], shadow: W[1], outline: W[0] }, { light: 1, shadow: 2, right: true });
  for (let y = 27; y < base; y += 4) for (let x = 9; x < 49; x++) cv.set(x, y, W[1]);
  cv.patch(14, 30, ['KKKKK', 'KyyyK', 'KyKyK', 'KyyyK', 'KKKKK'], { K: W[0], y: GO[3] });
  cv.patch(36, base - 13, ['.KKKK.', 'KkkkkK', 'KkkkkK', 'KkkkkK', 'KkkykK', 'KkkkkK', 'KkkkkK', 'KkkkkK', 'KkkkkK', 'KkkkkK', 'KkkkkK', 'KkkkkK', 'KkkkkK'], { K: W[0], k: W[1], y: GO[2] });
  const chimney = new Mask(cv.w, cv.h).rect(38, 6, 7, 14);
  paint(cv, chimney, { base: ST[2], light: ST[3], shadow: ST[1], outline: ST[0] }, { light: 1, shadow: 1 });
  cv.patch(37, 3, ['wwwwwwwww', '.wwwwwww.'], { w: WHITE });
  const roof = new Mask(cv.w, cv.h).poly([
    [2, 26],
    [29, 9],
    [56, 26],
  ]);
  paint(cv, roof, { base: W[1], light: W[2], shadow: W[0], outline: W[0] }, { light: 1, shadow: 1 });
  // The thick snow blanket on the roof, rounded and overhanging, with icicles.
  const snow = new Mask(cv.w, cv.h).poly([
    [0, 24],
    [29, 6],
    [58, 24],
    [56, 27],
    [29, 11],
    [2, 27],
  ]);
  paint(cv, snow, { base: WHITE, light: CREAM, shadow: S[3], outline: S[1] }, { light: 1, shadow: 1 });
  for (const x of [6, 12, 19, 40, 47, 52]) cv.patch(x, 27, ['i', 'i', x % 2 === 0 ? 'i' : '.'], { i: S[2] });
  const drift = new Mask(cv.w, cv.h).ellipse(29, base, 30, 3);
  paint(cv, drift, { base: WHITE, light: CREAM, shadow: S[3] }, { light: 1, shadow: 1 });
  return [cv];
}

/**
 * The snowman (the feed card's critter).
 * - Two round snowballs, a big head with a long carrot nose, a red scarf with a tail: the scarf tail is the feature.
 * - Mood: jolly; the scarf tail flutters, frame 3 blinks.
 * - Box 28 x 36; rows 0-5 hat, 4-17 head, 15-34 body.
 * - Colours: white and sky snow, red scarf, fire carrot, ink eyes and buttons.
 * - Read test: "a snowman with a scarf".
 */
function snowman(): Canvas[] {
  const frames: Canvas[] = [];
  for (let f = 0; f < 3; f++) {
    const cv = new Canvas(28, 36);
    const base = 34;
    shadowUnder(cv, 13, base + 1, 11, S[2]);
    const t = { base: WHITE, light: CREAM, shadow: S[3] };
    const body = new Mask(cv.w, cv.h).circle(13, base - 9, 9.5);
    paint(cv, body, t, { light: 2, shadow: 3 });
    const head = new Mask(cv.w, cv.h).circle(13, 12, 7.5);
    paint(cv, head, t, { light: 2, shadow: 2 });
    cv.patch(12, base - 13, ['K', '.', '.', 'K', '.', '.', 'K'], { K: c('ink', 1) });
    // Hat.
    cv.patch(8, 1, ['..KKKKK...', '..KkkkK...', '..KkkkK...', 'KKKKKKKKK.'], { K: c('ink', 0), k: c('ink', 1) });
    // Face: eyes with glints, a long carrot nose, a smile of coal dots, cheeks.
    if (f === 2) cv.patch(9, 11, ['KK..KK'], { K: c('ink', 1) });
    else cv.patch(9, 9, ['WK..WK', 'KK..KK', 'KK..KK'], { K: c('ink', 1), W: WHITE });
    cv.patch(13, 13, ['oooo', 'Oo..'], { o: F[2], O: F[1] });
    cv.patch(8, 12, ['p......p'], { p: R[3] });
    cv.patch(10, 16, ['K.K.K'], { K: c('ink', 1) });
    // The scarf, with a tail that flutters.
    cv.patch(6, 19, ['RRRRRRRRRRRRRR', 'rrrrrrrrrrrrrr'], { R: R[2], r: R[1] });
    const tail = [
      ['RR..', 'Rr..', '.Rr.', '.Rr.'],
      ['RR..', '.Rr.', '.Rr.', '..Rr'],
      ['RR..', 'Rr..', 'Rr..', '.Rr.'],
    ][f] as string[];
    cv.patch(17, 21, tail, { R: R[2], r: R[1] });
    // Stick arms.
    cv.patch(0, 22, ['W...', '.W..', '..WW'], { W: W[1] });
    cv.patch(22, 21, ['...W', '..W.', 'WW..'], { W: W[1] });
    frames.push(cv);
  }
  for (const fr of frames) fr.outline((col) => (col === WHITE || col === CREAM || col === S[3] ? S[1] : Math.floor(col / 4) * 4));
  return frames;
}

/* ---------------------------------------------------------------- zone */

export function ridge(): ZoneArt {
  return {
    id: 'ridge',
    drama: 0.65,
    shadow: S[2],
    ...skyFields(ridgeSky(), 'sun'),
    layers: [
      { name: 'far', cv: farLayer(), parallax: 0.35, baseline: 64 },
      { name: 'mid', cv: midLayer(), parallax: 0.6, baseline: 56 },
    ],
    ground: { cv: ridgeGround(), topEdge: 14 },
    props: [
      { name: 'lodge', frames: lodge(), at: [720, 840], parallax: 1, baseline: 3 },
      { name: 'snowman', frames: snowman(), at: [690, 790], parallax: 1, baseline: 2 },
      { name: 'sign-ridge', frames: signpost('ON', S[2]), at: [876], parallax: 1, baseline: 2 },
    ],
  };
}

void outlineFrames;
