/**
 * The Mushroom Grove (band B, dusk). A candy twilight under giant toadstools.
 * Landmark: a toadstool cottage (mid plane, no face).
 * Far (scenery.ts groveFar): hazed lilac hills with a few low mushroom-tree
 * silhouettes, a pale mint ridge, and a few firefly lights.
 * Mid (scenery.ts groveMid): lone toadstools in a deeper candy ramp, wide
 * gaps between them, over a mint moss bank.
 * Ground: a mint moss crust over plum soil with glowing spores; slick patches
 * are golden honeydew.
 * Critter (the feed card): a little mushroom with a spotted cap, smiling.
 */
import { Canvas, Mask, paint, rng, wave } from './canvas';
import { ground, grassDecor, type Decor } from './common';
import { outlineFrames, shadowUnder, signpost } from './kit';
import { c, ramp, WHITE, CREAM } from './pal';
import type { ZoneArt } from './types';
import { groveSky, skyFields } from './skies';

const G = ramp('grass');
const S = ramp('sky');
const W = ramp('wood');
const GO = ramp('gold');
const SK = ramp('skin');
const R = ramp('red');
const P = ramp('purple');

/* ------------------------------------------------------- feed card layers */

/** A toadstool on a canvas: a stem and a domed cap with white spots. */
function toadstool(cv: Canvas, x: number, base: number, h: number, capR: number, cap: { base: number; light: number; shadow: number }, stemTones = { base: CREAM, light: WHITE, shadow: SK[3] }): void {
  const stem = new Mask(cv.w, cv.h, cv.wrapX).roundRect(x - Math.max(2, capR * 0.22), base - h, Math.max(4, capR * 0.44), h, 2);
  paint(cv, stem, stemTones, { light: 1, shadow: 2, right: true });
  const dome = new Mask(cv.w, cv.h, cv.wrapX).ellipse(x, base - h, capR, capR * 0.62);
  dome.rect(x - capR - 1, base - h + 2, capR * 2 + 2, capR, false);
  paint(cv, dome, cap, { light: 2, shadow: 2 });
  const r = rng(Math.round(x * 13 + h));
  for (let k = 0; k < Math.max(2, Math.round(capR / 4)); k++) {
    const sx = Math.round(x + (r() - 0.5) * capR * 1.3);
    const sy = Math.round(base - h - 2 - r() * capR * 0.4);
    if (dome.has(sx, sy) && dome.has(sx + 1, sy + 1)) cv.patch(sx, sy, ['ww', 'ww'], { w: WHITE });
  }
}

function farLayer(): Canvas {
  const w = 1024;
  const h = 320;
  const hz = 256;
  const cv = new Canvas(w, h, true);
  const top = (x: number): number => hz - 40 + wave(x, w, [[2, 14, 0.4], [5, 7, 0.1], [13, 3, 0.6]]);
  const hills = new Mask(w, h, true).profile(top);
  hills.belowInside = true;
  paint(cv, hills, { base: P[3], light: CREAM }, { light: 2, shadow: 0 });
  const r = rng(1201);
  for (let x = 30; x < w; x += 70 + Math.floor(r() * 90)) toadstool(cv, x, Math.round(top(x)) + 6, 18 + Math.floor(r() * 18), 12 + Math.floor(r() * 8), { base: SK[2], light: SK[3], shadow: P[3] });
  const front = new Mask(w, h, true).profile((x) => hz - 16 + wave(x, w, [[4, 5, 0.2], [9, 3, 0.5]]));
  front.belowInside = true;
  paint(cv, front, { base: S[2], light: S[3] }, { light: 2, shadow: 0 });
  return cv;
}

function midLayer(): Canvas {
  const w = 1024;
  const h = 256;
  const gy = 200;
  const cv = new Canvas(w, h, true);
  const top = (x: number): number => gy - 24 + wave(x, w, [[3, 8, 0.2], [7, 4, 0.6]]);
  // The deep ramp of the strips' mid plane (scenery.ts groveTones): caps one step darker, peach stems.
  const caps = [
    { base: R[1], light: R[2], shadow: R[0] },
    { base: P[1], light: P[2], shadow: P[0] },
    { base: GO[1], light: GO[2], shadow: GO[0] },
  ];
  const stem = { base: SK[2], light: SK[3], shadow: SK[1] };
  const r = rng(1211);
  for (let x = 60, k = 0; x < w; x += 200 + Math.floor(r() * 140), k++) toadstool(cv, x, Math.round(top(x)) + 4, 34 + Math.floor(r() * 22), 16 + Math.floor(r() * 6), caps[k % 3] ?? caps[0]!, stem);
  const moss = new Mask(w, h, true).profile(top);
  moss.belowInside = true;
  paint(cv, moss, { base: G[1], light: G[2], shadow: G[0] }, { light: 2, shadow: 0 });
  cv.rect(0, gy, w, h - gy, G[0]);
  return cv;
}

/* ---------------------------------------------------------------- ground */

/** A tiny candy mushroom on the moss: c cap, C cap light, w spot, s stem. */
function tinyShroom(cap: number, light: number): Decor {
  return {
    rows: ['.CCc.', 'CwCcc', 'ccccc', '.ss..', '.ss..'],
    legend: { C: light, c: cap, w: WHITE, s: CREAM },
    weight: 2,
  };
}

function sporeDecor(): Decor {
  return {
    rows: ['.y...', 'yYy.y', '.y.yY', '...y.'],
    legend: { y: GO[2], Y: GO[3] },
    outline: false,
    weight: 1,
  };
}

function groveGround(): Canvas {
  return ground({
    w: 2560,
    h: 160,
    top: 14,
    seed: 107,
    // A mint moss crust with a dark teal edge over plum soil: the strongest tones in the view.
    surface: { outline: G[0], light: G[3], base: G[2], shadow: G[1] },
    depth: 11,
    fringe: [G[2], P[3]],
    soil: [
      { y: 0, col: P[1], speck: P[2] },
      { y: 54, col: W[0], speck: P[1], amp: 4 },
      { y: 106, col: P[0], speck: W[0], amp: 5 },
    ],
    pebble: { base: P[2], light: P[3], shadow: P[1], outline: P[0] },
    pebbles: 10,
    roots: { col: G[1], light: G[2], count: 12 },
    top_decor: [...grassDecor(G).slice(1, 3), tinyShroom(R[2], R[3]), tinyShroom(S[1], S[2]), tinyShroom(GO[2], GO[3]), sporeDecor()],
    decorCount: 60,
    buried: [],
  });
}

/* ---------------------------------------------------------------- props */

/**
 * The toadstool cottage (a mid-plane landmark: no face, no motion).
 * - A fat white stem with a round door and a window, under a huge red spotted cap: the cap is the feature.
 * - Box 56 x 62; rows 0-26 cap, 26-58 stem house, 58-62 moss.
 * - Colours: red cap, cream stem, wood door, gold window.
 * - Read test: "a mushroom house".
 */
function toadstoolHouse(): Canvas[] {
  const cv = new Canvas(56, 62);
  const base = 59;
  const stem = new Mask(cv.w, cv.h).roundRect(15, 22, 26, base - 22, 6);
  paint(cv, stem, { base: CREAM, light: WHITE, shadow: SK[3], outline: SK[1] }, { light: 2, shadow: 4, right: true });
  cv.patch(23, base - 14, ['..KKKK..', '.KkkkkK.', 'KkkkkkkK', 'KkkkkkkK', 'KkkkykkK', 'KkkkkkkK', 'KkkkkkkK', 'KkkkkkkK', 'KkkkkkkK', 'KkkkkkkK', 'KkkkkkkK', 'KkkkkkkK', 'KkkkkkkK', 'KkkkkkkK'], { K: W[0], k: W[1], y: GO[3] });
  cv.patch(31, 30, ['KKK', 'KyK', 'KKK'], { K: W[0], y: GO[3] });
  const cap = new Mask(cv.w, cv.h).ellipse(28, 24, 27, 19);
  cap.rect(0, 26, cv.w, 40, false);
  paint(cv, cap, { base: R[2], light: R[3], shadow: R[1], outline: R[0] }, { light: 3, shadow: 3 });
  for (const [x, y, s] of [
    [14, 12, 3],
    [27, 7, 4],
    [40, 14, 3],
    [21, 19, 2],
    [36, 21, 2],
  ] as const) {
    const m = new Mask(cv.w, cv.h).circle(x, y, s);
    cv.mask(m, WHITE);
  }
  // A frill under the cap.
  for (let x = 6; x < 50; x += 3) cv.patch(x, 26, ['ss', '.s'], { s: SK[3] });
  const moss = new Mask(cv.w, cv.h).ellipse(28, base, 24, 3);
  paint(cv, moss, { base: SK[2], light: SK[3], shadow: SK[1] }, { light: 1, shadow: 1 });
  return [cv];
}

/**
 * The little mushroom (the feed card's critter).
 * - A small toadstool person: a big spotted red cap (60% of the height) over a short cream body.
 * - Mood: shy and cheerful; it bounces 1 px, blinks on frame 3.
 * - Box 26 x 28; rows 0-15 cap, 15-26 body, 26-28 feet.
 * - Colours: red cap with white spots, cream body, ink eyes, pink cheeks.
 * - Read test: "a cute mushroom".
 */
function shroom(): Canvas[] {
  const frames: Canvas[] = [];
  for (let f = 0; f < 3; f++) {
    const cv = new Canvas(26, 28);
    const base = 26;
    shadowUnder(cv, 13, base + 1, 9, P[1]);
    const sq = f === 1 ? 1 : 0;
    const body = new Mask(cv.w, cv.h).roundRect(7 - sq, 13 + sq, 12 + sq * 2, base - 13 - sq, 5);
    paint(cv, body, { base: CREAM, light: WHITE, shadow: SK[3] }, { light: 1, shadow: 2 });
    cv.patch(8, base - 1, ['ss....ss'], { s: SK[2] });
    const cap = new Mask(cv.w, cv.h).ellipse(13, 12 + sq, 12, 10);
    cap.rect(0, 13 + sq, cv.w, 20, false);
    paint(cv, cap, { base: R[2], light: R[3], shadow: R[1] }, { light: 2, shadow: 2 });
    for (const [x, y] of [
      [6, 7],
      [13, 4],
      [19, 8],
    ] as const)
      cv.patch(x, y + sq, ['ww', 'ww'], { w: WHITE });
    const ey = 16 + sq;
    if (f === 2) cv.patch(9, ey + 1, ['KK..KK'], { K: c('ink', 1) });
    else cv.patch(9, ey, ['WK..WK', 'KK..KK', 'KK..KK'], { K: c('ink', 1), W: WHITE });
    cv.patch(8, ey + 3, ['p......p'], { p: R[3] });
    cv.patch(12, ey + 4, ['KK'], { K: c('ink', 1) });
    frames.push(cv);
  }
  outlineFrames(frames);
  return frames;
}

/* ---------------------------------------------------------------- zone */

export function grove(): ZoneArt {
  return {
    id: 'grove',
    drama: 0.6,
    shadow: P[1],
    ...skyFields(groveSky(), 'moon'),
    layers: [
      { name: 'far', cv: farLayer(), parallax: 0.35, baseline: 64 },
      { name: 'mid', cv: midLayer(), parallax: 0.6, baseline: 56 },
    ],
    ground: { cv: groveGround(), topEdge: 14 },
    props: [
      { name: 'toadstool', frames: toadstoolHouse(), at: [960, 1180], parallax: 1, baseline: 3 },
      { name: 'shroom', frames: shroom(), at: [920, 1060, 1240], parallax: 1, baseline: 2 },
      { name: 'sign-grove', frames: signpost('ON', P[1]), at: [1292], parallax: 1, baseline: 2 },
    ],
  };
}
